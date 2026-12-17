// Multi-tenant API key, organization provisioning, rate limiting, and
// short-lived signed playback authorization helpers for VerifyFlux v1 API.

import crypto from 'crypto';
import { createClient } from '@supabase/supabase-js';

let _supabase = null;
export function getSupabaseAdmin() {
    if (!_supabase && process.env.SUPABASE_URL && process.env.SUPABASE_KEY) {
        _supabase = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_KEY);
    }
    return _supabase;
}

const RATE_WINDOW_MS = 60 * 1000;
const RATE_LIMIT_DEFAULT = 120;
const rateBuckets = new Map();

export function checkRateLimit(bucketKey, limit = RATE_LIMIT_DEFAULT) {
    const now = Date.now();
    const entry = rateBuckets.get(bucketKey);
    if (!entry || now >= entry.resetAt) {
        const fresh = { count: 1, resetAt: now + RATE_WINDOW_MS };
        if (rateBuckets.size > 2000) {
            const oldest = rateBuckets.keys().next().value;
            if (oldest) rateBuckets.delete(oldest);
        }
        rateBuckets.set(bucketKey, fresh);
        return { allowed: true, limit, remaining: limit - 1, resetAt: fresh.resetAt };
    }
    entry.count += 1;
    const remaining = Math.max(0, limit - entry.count);
    return {
        allowed: entry.count <= limit,
        limit,
        remaining,
        resetAt: entry.resetAt
    };
}

export function hashApiKey(rawKey) {
    return crypto.createHash('sha256').update(String(rawKey)).digest('hex');
}

export function generateApiKeyPair({ environment = 'test', keyType = 'secret' } = {}) {
    const env = environment === 'live' ? 'live' : 'test';
    const type = keyType === 'publishable' ? 'publishable' : 'secret';
    const prefix = type === 'publishable' ? `vf_${env}_` : `vf_sk_${env}_`;
    const secretPart = crypto.randomBytes(24).toString('base64url');
    const plaintextKey = `${prefix}${secretPart}`;
    return {
        plaintextKey,
        keyPrefix: plaintextKey.slice(0, 16) + '…',
        keyHash: hashApiKey(plaintextKey),
        environment: env,
        keyType: type
    };
}

export async function ensureOrganizationForOwner(ownerEmail, supabase = getSupabaseAdmin()) {
    if (!ownerEmail || !supabase) return null;

    const { data: existing } = await supabase
        .from('organizations')
        .select('*')
        .eq('owner_email', ownerEmail)
        .order('created_at', { ascending: true })
        .limit(1)
        .maybeSingle();

    if (existing) return existing;

    const slugBase = ownerEmail.split('@')[0].toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'org';
    const slug = `${slugBase}-${crypto.randomBytes(3).toString('hex')}`;
    const name = `${ownerEmail.split('@')[0]}'s Organization`;

    const { data: created, error } = await supabase
        .from('organizations')
        .insert([{ name, owner_email: ownerEmail, slug }])
        .select('*')
        .single();

    if (error) {
        throw new Error(`Failed to provision organization: ${error.message}`);
    }

    await supabase.from('organization_members').insert([{
        organization_id: created.id,
        email: ownerEmail,
        role: 'owner'
    }]).then(() => {}, () => {});

    // Provision default test publishable & secret keys (secret returned only on explicit create/rotate)
    const testPub = generateApiKeyPair({ environment: 'test', keyType: 'publishable' });
    await supabase.from('api_keys').insert([{
        organization_id: created.id,
        name: 'Default Test Publishable',
        environment: 'test',
        key_type: 'publishable',
        key_prefix: testPub.plaintextKey,
        key_hash: testPub.keyHash
    }]);

    return created;
}

export async function authenticateApiKey(req, { requiredType = null, supabase = getSupabaseAdmin() } = {}) {
    const authHeader = req.headers?.authorization || '';
    const xApiKey = req.headers?.['x-api-key'] || '';
    const rawKey = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : String(xApiKey).trim();

    if (!rawKey) {
        return { ok: false, status: 401, code: 'missing_api_key', error: 'API key required' };
    }
    if (!rawKey.startsWith('vf_')) {
        return { ok: false, status: 401, code: 'invalid_api_key', error: 'Invalid VerifyFlux API key format' };
    }
    if (!supabase) {
        return { ok: false, status: 500, code: 'db_unconfigured', error: 'Database not configured' };
    }

    const keyHash = hashApiKey(rawKey);
    const { data: keyRecord, error } = await supabase
        .from('api_keys')
        .select('id, organization_id, environment, key_type, key_prefix, revoked_at')
        .eq('key_hash', keyHash)
        .maybeSingle();

    if (error || !keyRecord) {
        return { ok: false, status: 401, code: 'invalid_api_key', error: 'Invalid API key' };
    }
    if (keyRecord.revoked_at) {
        return { ok: false, status: 401, code: 'revoked_api_key', error: 'API key has been revoked' };
    }
    if (requiredType && keyRecord.key_type !== requiredType) {
        return {
            ok: false,
            status: 403,
            code: 'insufficient_key_scope',
            error: `This endpoint requires a ${requiredType} API key`
        };
    }

    const { data: org } = await supabase
        .from('organizations')
        .select('id, name, owner_email, slug')
        .eq('id', keyRecord.organization_id)
        .maybeSingle();

    if (!org) {
        return { ok: false, status: 401, code: 'organization_not_found', error: 'Organization not found' };
    }

    supabase.from('api_keys')
        .update({ last_used_at: new Date().toISOString() })
        .eq('id', keyRecord.id)
        .then(() => {}, () => {});

    return {
        ok: true,
        key: keyRecord,
        organization: org,
        environment: keyRecord.environment
    };
}

function getSigningSecret() {
    const master = process.env.SEGMENT_MASTER_KEY;
    if (!master) throw new Error('SEGMENT_MASTER_KEY is not configured');
    return crypto.createHmac('sha256', Buffer.from(master, 'hex')).update('vf_playback_auth_v1').digest();
}

export function signPlaybackAuthorization({
    organizationId,
    assetId,
    externalUserId,
    allowedOrigin = null,
    ttlSeconds = 300,
    environment = 'live'
}) {
    const jti = crypto.randomUUID();
    const nowSec = Math.floor(Date.now() / 1000);
    const boundedTtl = Math.max(30, Math.min(3600, Number(ttlSeconds) || 300));
    const expSec = nowSec + boundedTtl;

    const payloadObj = {
        v: 1,
        jti,
        org: organizationId,
        asset: assetId,
        uid: String(externalUserId),
        env: environment,
        orig: allowedOrigin || null,
        iat: nowSec,
        exp: expSec
    };

    const encoded = Buffer.from(JSON.stringify(payloadObj), 'utf8').toString('base64url');
    const sig = crypto.createHmac('sha256', getSigningSecret()).update(encoded).digest('base64url');

    return {
        authorizationToken: `vf_auth_${encoded}.${sig}`,
        jti,
        expiresAt: new Date(expSec * 1000).toISOString(),
        expiresIn: boundedTtl
    };
}

export function verifyPlaybackAuthorizationToken(token) {
    if (typeof token !== 'string' || !token.startsWith('vf_auth_')) {
        return { valid: false, error: 'Malformed authorization token' };
    }
    const raw = token.slice('vf_auth_'.length);
    const parts = raw.split('.');
    if (parts.length !== 2) {
        return { valid: false, error: 'Malformed authorization token' };
    }
    const [encoded, sig] = parts;
    let expected;
    try {
        expected = crypto.createHmac('sha256', getSigningSecret()).update(encoded).digest();
    } catch (e) {
        return { valid: false, error: 'Server signing configuration error' };
    }
    const provided = Buffer.from(sig, 'base64url');
    if (provided.length !== expected.length || !crypto.timingSafeEqual(provided, expected)) {
        return { valid: false, error: 'Invalid authorization signature' };
    }

    let payload;
    try {
        payload = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8'));
    } catch {
        return { valid: false, error: 'Corrupted authorization payload' };
    }

    const nowSec = Math.floor(Date.now() / 1000);
    if (!payload.exp || payload.exp <= nowSec) {
        return { valid: false, error: 'Playback authorization expired' };
    }
    if (!payload.org || !payload.asset || !payload.jti || !payload.uid) {
        return { valid: false, error: 'Incomplete authorization claims' };
    }

    return { valid: true, claims: payload };
}

export async function recordApiRequestLog({
    organizationId,
    requestId,
    method,
    path,
    statusCode,
    keyPrefix = null,
    environment = null,
    rateLimitRemaining = null,
    durationMs = 0,
    errorMessage = null,
    supabase = getSupabaseAdmin()
}) {
    if (!organizationId || !supabase) return;
    await supabase.from('api_request_logs').insert([{
        organization_id: organizationId,
        request_id: requestId,
        method,
        path,
        status_code: statusCode,
        key_prefix: keyPrefix,
        environment,
        rate_limit_remaining: rateLimitRemaining,
        duration_ms: durationMs,
        error_message: errorMessage ? String(errorMessage).slice(0, 256) : null
    }]).then(() => {}, () => {});

    const periodMonth = new Date().toISOString().slice(0, 7);
    try {
        const { data: existing } = await supabase
            .from('usage_records')
            .select('id, api_requests_count')
            .eq('organization_id', organizationId)
            .eq('period_month', periodMonth)
            .maybeSingle();

        if (existing) {
            await supabase.from('usage_records').update({
                api_requests_count: (existing.api_requests_count || 0) + 1,
                updated_at: new Date().toISOString()
            }).eq('id', existing.id);
        } else {
            await supabase.from('usage_records').insert([{
                organization_id: organizationId,
                period_month: periodMonth,
                api_requests_count: 1
            }]);
        }
    } catch { /* non-fatal */ }
}
