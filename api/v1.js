// api/v1.js
// Versioned VerifyFlux Public REST API (/api/v1/*)
// Handles:
//   - /api/v1/keys*
//   - /api/v1/assets*
//   - /api/v1/playback/*
//   - /api/v1/forensics/*
//   - /api/v1/webhooks*
//   - /api/v1/logs
//   - /api/v1/usage

import crypto from 'crypto';
import { requireOwner } from '../lib/auth.js';
import {
    getSupabaseAdmin,
    checkRateLimit,
    generateApiKeyPair,
    ensureOrganizationForOwner,
    authenticateApiKey,
    signPlaybackAuthorization,
    verifyPlaybackAuthorizationToken,
    recordApiRequestLog
} from '../lib/developerAuth.js';
import { createCopyID, resolveIpGeolocation } from '../lib/geoTrace.js';
import { recordForensicEvent } from '../lib/forensicEvents.js';
import { dispatchWebhookEvent, ALLOWED_WEBHOOK_EVENTS } from '../lib/webhooks.js';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function getRouteSegments(req) {
    if (typeof req.query?.__path === 'string' && req.query.__path.length > 0) {
        return req.query.__path.replace(/^\/+|\/+$/g, '').split('/').filter(Boolean);
    }
    const rawPath = (req.url || '').split('?')[0];
    const trimmed = rawPath.replace(/^\/api\/v1\/?/, '').replace(/^\/+|\/+$/g, '');
    return trimmed ? trimmed.split('/').filter(Boolean) : [];
}

function sendError(res, status, code, message, requestId) {
    return res.status(status).json({
        error: { code, message, requestId }
    });
}

function signSessionToken(assetID, sessionID) {
    const master = process.env.SEGMENT_MASTER_KEY;
    const key = Buffer.from(master, 'hex');
    const expiresAt = Math.floor(Date.now() / 1000) + 12 * 3600;
    const payload = `${assetID}.${sessionID}.${expiresAt}`;
    const sig = crypto.createHmac('sha256', key).update(payload).digest('base64url');
    return `${payload}.${sig}`;
}

function verifySessionToken(token, assetID, sessionID) {
    if (typeof token !== 'string' || !process.env.SEGMENT_MASTER_KEY) return false;
    const parts = token.split('.');
    if (parts.length !== 4) return false;
    const [a, s, exp, sig] = parts;
    if (a !== assetID || s !== sessionID) return false;
    if (!/^\d+$/.test(exp) || Number(exp) < Math.floor(Date.now() / 1000)) return false;
    const expected = crypto.createHmac('sha256', Buffer.from(process.env.SEGMENT_MASTER_KEY, 'hex'))
        .update(`${a}.${s}.${exp}`)
        .digest();
    const provided = Buffer.from(sig, 'base64url');
    return provided.length === expected.length && crypto.timingSafeEqual(provided, expected);
}

async function resolveCallerContext(req, res, { allowOwnerAuth = true, requiredKeyType = null } = {}) {
    const authHeader = req.headers?.authorization || '';
    const xApiKey = req.headers?.['x-api-key'] || '';
    const rawBearer = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    const looksLikeApiKey = rawBearer.startsWith('vf_') || String(xApiKey).startsWith('vf_');

    if (looksLikeApiKey) {
        const auth = await authenticateApiKey(req, { requiredType: requiredKeyType });
        if (!auth.ok) {
            return { ok: false, status: auth.status, code: auth.code, error: auth.error };
        }
        return {
            ok: true,
            mode: 'api_key',
            organization: auth.organization,
            key: auth.key,
            environment: auth.environment
        };
    }

    if (!allowOwnerAuth) {
        return { ok: false, status: 401, code: 'missing_api_key', error: 'API key required' };
    }

    // Dashboard owner authentication fallback
    let capturedStatus = 200;
    let capturedError = null;
    const mockRes = {
        status(code) { capturedStatus = code; return this; },
        json(obj) { capturedError = obj?.error || 'Unauthorized'; return this; }
    };
    const owner = await requireOwner(req, mockRes);
    if (!owner) {
        return { ok: false, status: capturedStatus, code: 'unauthorized', error: capturedError || 'Unauthorized' };
    }
    const org = await ensureOrganizationForOwner(owner.email);
    if (!org) {
        return { ok: false, status: 500, code: 'org_unavailable', error: 'Organization could not be loaded' };
    }
    return {
        ok: true,
        mode: 'owner',
        owner,
        organization: org,
        key: { key_prefix: 'owner_session' },
        environment: 'live'
    };
}

export default async function handler(req, res) {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PATCH, DELETE, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-API-Key');
    if (req.method === 'OPTIONS') return res.status(204).end();

    const startMs = Date.now();
    const requestId = `req_${crypto.randomUUID().slice(0, 12)}`;
    const segs = getRouteSegments(req);
    const routePath = `/api/v1/${segs.join('/')}`;
    res.setHeader('X-Request-Id', requestId);

    if (!process.env.SEGMENT_MASTER_KEY) {
        return sendError(res, 500, 'server_misconfigured', 'SEGMENT_MASTER_KEY is not configured', requestId);
    }

    const supabase = getSupabaseAdmin();
    if (!supabase) {
        return sendError(res, 500, 'db_unconfigured', 'Database not configured', requestId);
    }

    const finalize = async (org, keyPrefix, env, statusCode, errMsg = null) => {
        if (org?.id) {
            await recordApiRequestLog({
                organizationId: org.id,
                requestId,
                method: req.method,
                path: routePath,
                statusCode,
                keyPrefix,
                environment: env,
                rateLimitRemaining: Number(res.getHeader?.('X-RateLimit-Remaining') ?? 0),
                durationMs: Date.now() - startMs,
                errorMessage: errMsg,
                supabase
            });
        }
    };

    try {
        // ── Public-facing / playback-token endpoints (can use publishable key OR authorizationToken) ──
        if (segs[0] === 'playback' && segs[1] === 'validate' && req.method === 'POST') {
            const caller = await resolveCallerContext(req, res, { allowOwnerAuth: true });
            if (!caller.ok) return sendError(res, caller.status, caller.code, caller.error, requestId);

            const { authorizationToken } = req.body || {};
            const check = verifyPlaybackAuthorizationToken(authorizationToken);
            if (!check.valid) {
                await finalize(caller.organization, caller.key?.key_prefix, caller.environment, 401, check.error);
                return sendError(res, 401, 'invalid_authorization', check.error, requestId);
            }
            if (check.claims.org !== caller.organization.id) {
                await finalize(caller.organization, caller.key?.key_prefix, caller.environment, 403, 'Tenant mismatch');
                return sendError(res, 403, 'forbidden', 'Authorization does not belong to this organization', requestId);
            }
            const { data: authRow } = await supabase
                .from('playback_authorizations')
                .select('id, revoked_at, expires_at')
                .eq('token_jti', check.claims.jti)
                .maybeSingle();

            if (authRow?.revoked_at) {
                return sendError(res, 403, 'authorization_revoked', 'Playback authorization was revoked', requestId);
            }
            await finalize(caller.organization, caller.key?.key_prefix, caller.environment, 200);
            return res.status(200).json({
                valid: true,
                assetId: check.claims.asset,
                externalUserId: check.claims.uid,
                expiresAt: new Date(check.claims.exp * 1000).toISOString(),
                requestId
            });
        }

        if (segs[0] === 'playback' && segs[1] === 'sessions' && segs.length === 2 && req.method === 'POST') {
            const caller = await resolveCallerContext(req, res, { allowOwnerAuth: true });
            if (!caller.ok) return sendError(res, caller.status, caller.code, caller.error, requestId);

            const { authorizationToken, viewerURL } = req.body || {};
            const check = verifyPlaybackAuthorizationToken(authorizationToken);
            if (!check.valid) {
                await finalize(caller.organization, caller.key?.key_prefix, caller.environment, 401, check.error);
                return sendError(res, 401, 'invalid_authorization', check.error, requestId);
            }
            if (check.claims.org !== caller.organization.id) {
                await finalize(caller.organization, caller.key?.key_prefix, caller.environment, 403, 'Tenant mismatch');
                return sendError(res, 403, 'forbidden', 'Cross-tenant playback authorization rejected', requestId);
            }

            const { data: asset } = await supabase
                .from('assets')
                .select('id, file_name, storage_url, segment_count, whitelist, killed, owner_email, organization_id')
                .eq('id', check.claims.asset)
                .maybeSingle();

            if (!asset || (asset.organization_id && asset.organization_id !== caller.organization.id)) {
                return sendError(res, 404, 'asset_not_found', 'Asset not found for organization', requestId);
            }
            if (asset.killed) {
                return sendError(res, 403, 'asset_revoked', 'Asset has been revoked by the owner', requestId);
            }

            const { data: authRow } = await supabase
                .from('playback_authorizations')
                .select('id, revoked_at, used_at')
                .eq('token_jti', check.claims.jti)
                .maybeSingle();
            if (authRow?.revoked_at) {
                return sendError(res, 403, 'authorization_revoked', 'Playback authorization was revoked', requestId);
            }
            if (authRow?.used_at) {
                return sendError(res, 409, 'authorization_replayed', 'Playback authorization token already redeemed', requestId);
            }

            const ip = (req.headers['x-forwarded-for'] || '').split(',')[0].trim() || 'unknown';
            const ua = req.headers['user-agent'] || '';
            const geo = await resolveIpGeolocation(ip, { supabase });

            const sessionInsert = {
                asset_id: asset.id,
                viewer_ip: ip,
                viewer_ua: ua,
                viewer_url: viewerURL || '',
                checkpoint: 0,
                last_seen: new Date().toISOString(),
                ...(geo.status === 'resolved' ? {
                    city: geo.city,
                    region: geo.region,
                    country: geo.country,
                    latitude: geo.latitude,
                    longitude: geo.longitude,
                    geo_updated_at: geo.geo_updated_at
                } : {})
            };

            const { data: session, error: sessErr } = await supabase
                .from('sessions')
                .insert([sessionInsert])
                .select('id')
                .single();

            if (sessErr) {
                return sendError(res, 500, 'session_create_failed', 'Failed to create playback session', requestId);
            }

            if (authRow?.id) {
                await supabase.from('playback_authorizations')
                    .update({ used_at: new Date().toISOString() })
                    .eq('id', authRow.id);
            }

            const copyId = createCopyID(asset.id, session.id);
            const sessionToken = signSessionToken(asset.id, session.id);

            recordForensicEvent({
                assetID: asset.id,
                sessionID: session.id,
                copyID: copyId,
                eventType: 'session_started',
                metadata: { externalUserId: check.claims.uid, source: 'sdk_v1' }
            }).catch(() => {});

            dispatchWebhookEvent({
                organizationId: caller.organization.id,
                eventType: 'playback.started',
                data: {
                    assetId: asset.id,
                    sessionId: session.id,
                    copyId,
                    externalUserId: check.claims.uid
                },
                supabase
            }).catch(() => {});

            await finalize(caller.organization, caller.key?.key_prefix, caller.environment, 200);
            return res.status(200).json({
                sessionId: session.id,
                sessionToken,
                copyId,
                asset: {
                    id: asset.id,
                    fileName: asset.file_name,
                    storageUrl: asset.storage_url || null,
                    segmentCount: asset.segment_count
                },
                requestId
            });
        }

        // Session heartbeat & end (requires publishable/secret key + sessionToken)
        if (segs[0] === 'playback' && segs[1] === 'sessions' && segs.length === 4 && req.method === 'POST') {
            const sessionId = segs[2];
            const action = segs[3];
            const caller = await resolveCallerContext(req, res, { allowOwnerAuth: true });
            if (!caller.ok) return sendError(res, caller.status, caller.code, caller.error, requestId);

            if (action === 'heartbeat' || action === 'end') {
                const { assetId, sessionToken, checkpoint = 0 } = req.body || {};
                if (!verifySessionToken(sessionToken, assetId, sessionId)) {
                    return sendError(res, 401, 'invalid_session_token', 'Invalid or expired session token', requestId);
                }
                const copyId = createCopyID(assetId, sessionId);
                const { data: revoked } = await supabase
                    .from('revoked_copies')
                    .select('copy_id')
                    .eq('asset_id', assetId)
                    .eq('copy_id', copyId)
                    .maybeSingle();
                if (revoked) {
                    return sendError(res, 403, 'session_revoked', 'Playback session has been revoked', requestId);
                }

                await supabase.from('sessions').update({
                    checkpoint: Math.max(0, parseInt(checkpoint, 10) || 0),
                    last_seen: new Date().toISOString()
                }).eq('id', sessionId).eq('asset_id', assetId);

                if (action === 'end') {
                    recordForensicEvent({
                        assetID: assetId,
                        sessionID: sessionId,
                        copyID: copyId,
                        eventType: 'session_ended',
                        metadata: { checkpoint: Math.max(0, parseInt(checkpoint, 10) || 0) }
                    }).catch(() => {});
                    dispatchWebhookEvent({
                        organizationId: caller.organization.id,
                        eventType: 'playback.ended',
                        data: { assetId, sessionId, copyId },
                        supabase
                    }).catch(() => {});
                }

                await finalize(caller.organization, caller.key?.key_prefix, caller.environment, 200);
                return res.status(200).json({ ok: true, requestId });
            }
        }

        // ── Authenticated caller required for all remaining endpoints ──────────
        const caller = await resolveCallerContext(req, res, { allowOwnerAuth: true });
        if (!caller.ok) {
            return sendError(res, caller.status, caller.code, caller.error, requestId);
        }

        const rate = checkRateLimit(`${caller.organization.id}:${caller.key?.key_prefix || 'owner'}`);
        res.setHeader('X-RateLimit-Limit', String(rate.limit));
        res.setHeader('X-RateLimit-Remaining', String(rate.remaining));
        res.setHeader('X-RateLimit-Reset', String(Math.ceil(rate.resetAt / 1000)));
        if (!rate.allowed) {
            await finalize(caller.organization, caller.key?.key_prefix, caller.environment, 429, 'Rate limit exceeded');
            return sendError(res, 429, 'rate_limit_exceeded', 'API rate limit exceeded. Retry shortly.', requestId);
        }

        const requireSecretOrOwner = () => {
            if (caller.mode === 'api_key' && caller.key.key_type !== 'secret') {
                return { ok: false, status: 403, code: 'secret_key_required', error: 'Publishable keys cannot perform privileged operations; use your secret API key.' };
            }
            return { ok: true };
        };

        // ── 1. KEYS ──────────────────────────────────────────────────────────
        if (segs[0] === 'keys') {
            if (segs[1] === 'validate' && req.method === 'GET') {
                await finalize(caller.organization, caller.key?.key_prefix, caller.environment, 200);
                return res.status(200).json({
                    valid: true,
                    organizationId: caller.organization.id,
                    organizationName: caller.organization.name,
                    environment: caller.environment,
                    keyType: caller.mode === 'api_key' ? caller.key.key_type : 'owner',
                    requestId
                });
            }

            const priv = requireSecretOrOwner();
            if (!priv.ok) return sendError(res, priv.status, priv.code, priv.error, requestId);

            if (segs.length === 1 && req.method === 'GET') {
                const { data: keys } = await supabase
                    .from('api_keys')
                    .select('id, name, environment, key_type, key_prefix, last_used_at, revoked_at, created_at')
                    .eq('organization_id', caller.organization.id)
                    .order('created_at', { ascending: false });
                await finalize(caller.organization, caller.key?.key_prefix, caller.environment, 200);
                return res.status(200).json({ organization: caller.organization, keys: keys || [], requestId });
            }

            if (segs.length === 1 && req.method === 'POST') {
                const { name = 'API Key', environment = 'test', keyType = 'secret' } = req.body || {};
                const generated = generateApiKeyPair({ environment, keyType });
                const storedPrefix = generated.keyType === 'publishable' ? generated.plaintextKey : generated.keyPrefix;
                const { data: created, error } = await supabase
                    .from('api_keys')
                    .insert([{
                        organization_id: caller.organization.id,
                        name: String(name).slice(0, 64),
                        environment: generated.environment,
                        key_type: generated.keyType,
                        key_prefix: storedPrefix,
                        key_hash: generated.keyHash
                    }])
                    .select('id, name, environment, key_type, key_prefix, created_at')
                    .single();
                if (error) return sendError(res, 500, 'key_create_failed', error.message, requestId);
                await finalize(caller.organization, caller.key?.key_prefix, caller.environment, 201);
                return res.status(201).json({
                    key: created,
                    plaintextKey: generated.plaintextKey, // One-time reveal
                    requestId
                });
            }

            if (segs.length === 3 && UUID_RE.test(segs[1]) && req.method === 'POST') {
                const keyId = segs[1];
                const action = segs[2];
                const { data: existing } = await supabase
                    .from('api_keys')
                    .select('*')
                    .eq('id', keyId)
                    .eq('organization_id', caller.organization.id)
                    .maybeSingle();
                if (!existing) return sendError(res, 404, 'key_not_found', 'API key not found', requestId);

                if (action === 'revoke') {
                    await supabase.from('api_keys').update({ revoked_at: new Date().toISOString() }).eq('id', keyId);
                    await finalize(caller.organization, caller.key?.key_prefix, caller.environment, 200);
                    return res.status(200).json({ ok: true, revoked: true, requestId });
                }

                if (action === 'rotate') {
                    await supabase.from('api_keys').update({ revoked_at: new Date().toISOString() }).eq('id', keyId);
                    const generated = generateApiKeyPair({ environment: existing.environment, keyType: existing.key_type });
                    const storedPrefix = generated.keyType === 'publishable' ? generated.plaintextKey : generated.keyPrefix;
                    const { data: rotated } = await supabase
                        .from('api_keys')
                        .insert([{
                            organization_id: caller.organization.id,
                            name: existing.name,
                            environment: generated.environment,
                            key_type: generated.keyType,
                            key_prefix: storedPrefix,
                            key_hash: generated.keyHash
                        }])
                        .select('id, name, environment, key_type, key_prefix, created_at')
                        .single();
                    await finalize(caller.organization, caller.key?.key_prefix, caller.environment, 200);
                    return res.status(200).json({ key: rotated, plaintextKey: generated.plaintextKey, requestId });
                }
            }
        }

        // ── 2. ASSETS ────────────────────────────────────────────────────────
        if (segs[0] === 'assets') {
            const priv = requireSecretOrOwner();
            if (!priv.ok) return sendError(res, priv.status, priv.code, priv.error, requestId);

            if (segs.length === 1 && req.method === 'POST') {
                const { brain, segmentCount = 0, whitelist = [], fileName, storageUrl = null } = req.body || {};
                if (!brain || !fileName) {
                    return sendError(res, 400, 'invalid_request', 'Missing required fields: brain, fileName', requestId);
                }
                const assetSecret = crypto.randomBytes(32).toString('hex');
                const { data: asset, error } = await supabase.from('assets').insert([{
                    brain,
                    asset_secret: assetSecret,
                    segment_count: Math.max(0, parseInt(segmentCount, 10) || 0),
                    whitelist: Array.isArray(whitelist) ? whitelist.filter(Boolean) : [],
                    owner_email: caller.organization.owner_email,
                    organization_id: caller.organization.id,
                    storage_url: storageUrl,
                    file_name: fileName,
                    killed: false
                }]).select('id, file_name, segment_count, whitelist, storage_url, killed, created_at').single();
                if (error) return sendError(res, 500, 'asset_create_failed', error.message, requestId);

                const masterKey = Buffer.from(process.env.SEGMENT_MASTER_KEY, 'hex');
                const assetKey = crypto.createHmac('sha256', masterKey).update(assetSecret).digest();
                const ingestToken = crypto.createHmac('sha256', assetKey).update('ingest').digest('hex');

                dispatchWebhookEvent({
                    organizationId: caller.organization.id,
                    eventType: 'asset.created',
                    data: { assetId: asset.id, fileName: asset.file_name },
                    supabase
                }).catch(() => {});

                await finalize(caller.organization, caller.key?.key_prefix, caller.environment, 201);
                return res.status(201).json({ asset, ingestToken, requestId });
            }

            if (segs.length >= 2 && UUID_RE.test(segs[1])) {
                const assetId = segs[1];
                const { data: asset } = await supabase
                    .from('assets')
                    .select('id, file_name, segment_count, whitelist, storage_url, killed, owner_email, organization_id, created_at')
                    .eq('id', assetId)
                    .maybeSingle();

                const owned = asset && (
                    asset.organization_id === caller.organization.id ||
                    (!asset.organization_id && asset.owner_email === caller.organization.owner_email)
                );
                if (!owned) return sendError(res, 404, 'asset_not_found', 'Asset not found', requestId);

                if (segs.length === 2 && req.method === 'GET') {
                    await finalize(caller.organization, caller.key?.key_prefix, caller.environment, 200);
                    return res.status(200).json({ asset, requestId });
                }

                if (segs.length === 2 && req.method === 'PATCH') {
                    const { whitelist, storageUrl, fileName } = req.body || {};
                    const updates = { updated_at: new Date().toISOString() };
                    if (Array.isArray(whitelist)) updates.whitelist = whitelist.filter(Boolean);
                    if (storageUrl !== undefined) updates.storage_url = storageUrl;
                    if (typeof fileName === 'string' && fileName.trim()) updates.file_name = fileName.trim();
                    const { data: updated, error } = await supabase
                        .from('assets')
                        .update(updates)
                        .eq('id', assetId)
                        .select('id, file_name, segment_count, whitelist, storage_url, killed, created_at')
                        .single();
                    if (error) return sendError(res, 500, 'asset_update_failed', error.message, requestId);
                    await finalize(caller.organization, caller.key?.key_prefix, caller.environment, 200);
                    return res.status(200).json({ asset: updated, requestId });
                }

                if (segs.length === 3 && segs[2] === 'revoke' && req.method === 'POST') {
                    await supabase.from('assets').update({ killed: true }).eq('id', assetId);
                    await finalize(caller.organization, caller.key?.key_prefix, caller.environment, 200);
                    return res.status(200).json({ ok: true, assetId, killed: true, requestId });
                }
            }
        }

        // ── 3. PLAYBACK AUTHORIZATION & SESSION REVOCATION ───────────────────
        if (segs[0] === 'playback') {
            const priv = requireSecretOrOwner();
            if (!priv.ok) return sendError(res, priv.status, priv.code, priv.error, requestId);

            if (segs[1] === 'authorize' && req.method === 'POST') {
                const { assetId, externalUserId, allowedOrigin = null, ttlSeconds = 300, metadata = {} } = req.body || {};
                if (!assetId || !UUID_RE.test(assetId) || !externalUserId) {
                    return sendError(res, 400, 'invalid_request', 'assetId (UUID) and externalUserId are required', requestId);
                }

                const { data: asset } = await supabase
                    .from('assets')
                    .select('id, killed, owner_email, organization_id')
                    .eq('id', assetId)
                    .maybeSingle();

                const owned = asset && (
                    asset.organization_id === caller.organization.id ||
                    (!asset.organization_id && asset.owner_email === caller.organization.owner_email)
                );
                if (!owned) return sendError(res, 404, 'asset_not_found', 'Asset not found', requestId);
                if (asset.killed) return sendError(res, 403, 'asset_revoked', 'Cannot authorize playback for a revoked asset', requestId);

                const signed = signPlaybackAuthorization({
                    organizationId: caller.organization.id,
                    assetId: asset.id,
                    externalUserId,
                    allowedOrigin,
                    ttlSeconds,
                    environment: caller.environment
                });

                await supabase.from('playback_authorizations').insert([{
                    organization_id: caller.organization.id,
                    asset_id: asset.id,
                    external_user_id: String(externalUserId).slice(0, 128),
                    token_jti: signed.jti,
                    allowed_origin: allowedOrigin,
                    expires_at: signed.expiresAt,
                    metadata_json: metadata && typeof metadata === 'object' ? metadata : {}
                }]);

                await finalize(caller.organization, caller.key?.key_prefix, caller.environment, 200);
                return res.status(200).json({ ...signed, assetId: asset.id, requestId });
            }

            if (segs[1] === 'sessions' && segs.length === 4 && segs[3] === 'revoke' && req.method === 'POST') {
                const sessionId = segs[2];
                const { data: sess } = await supabase
                    .from('sessions')
                    .select('id, asset_id')
                    .eq('id', sessionId)
                    .maybeSingle();
                if (!sess) return sendError(res, 404, 'session_not_found', 'Session not found', requestId);

                const { data: asset } = await supabase
                    .from('assets')
                    .select('id, owner_email, organization_id')
                    .eq('id', sess.asset_id)
                    .maybeSingle();
                const owned = asset && (
                    asset.organization_id === caller.organization.id ||
                    (!asset.organization_id && asset.owner_email === caller.organization.owner_email)
                );
                if (!owned) return sendError(res, 403, 'forbidden', 'Not authorized to revoke this session', requestId);

                const copyId = createCopyID(sess.asset_id, sess.id);
                await supabase.from('revoked_copies').upsert([{
                    asset_id: sess.asset_id,
                    copy_id: copyId,
                    revoked_by: caller.organization.owner_email,
                    reason: req.body?.reason || 'Revoked via API v1'
                }], { onConflict: 'asset_id,copy_id' });

                dispatchWebhookEvent({
                    organizationId: caller.organization.id,
                    eventType: 'playback.revoked',
                    data: { assetId: sess.asset_id, sessionId: sess.id, copyId },
                    supabase
                }).catch(() => {});

                await finalize(caller.organization, caller.key?.key_prefix, caller.environment, 200);
                return res.status(200).json({ ok: true, sessionId: sess.id, copyId, revoked: true, requestId });
            }
        }

        // ── 4. FORENSICS ─────────────────────────────────────────────────────
        if (segs[0] === 'forensics') {
            const priv = requireSecretOrOwner();
            if (!priv.ok) return sendError(res, priv.status, priv.code, priv.error, requestId);

            const { data: orgAssets } = await supabase
                .from('assets')
                .select('id, file_name')
                .or(`organization_id.eq.${caller.organization.id},owner_email.eq.${caller.organization.owner_email}`);
            const assetIds = (orgAssets || []).map(a => a.id);

            if (segs[1] === 'events' && req.method === 'GET') {
                if (assetIds.length === 0) return res.status(200).json({ events: [], requestId });
                const { data: events } = await supabase
                    .from('forensic_events')
                    .select('id, asset_id, session_id, copy_id, event_type, event_time, risk_score, metadata_json')
                    .in('asset_id', assetIds)
                    .order('event_time', { ascending: false })
                    .limit(100);
                await finalize(caller.organization, caller.key?.key_prefix, caller.environment, 200);
                return res.status(200).json({ events: events || [], requestId });
            }

            if (segs[1] === 'attributions' && req.method === 'GET') {
                if (assetIds.length === 0) return res.status(200).json({ attributions: [], requestId });
                const { data: events } = await supabase
                    .from('forensic_events')
                    .select('id, asset_id, session_id, copy_id, event_time, metadata_json')
                    .in('asset_id', assetIds)
                    .eq('event_type', 'watermark_verified')
                    .order('event_time', { ascending: false })
                    .limit(50);
                await finalize(caller.organization, caller.key?.key_prefix, caller.environment, 200);
                return res.status(200).json({ attributions: events || [], requestId });
            }
        }

        // ── 5. WEBHOOKS ──────────────────────────────────────────────────────
        if (segs[0] === 'webhooks') {
            const priv = requireSecretOrOwner();
            if (!priv.ok) return sendError(res, priv.status, priv.code, priv.error, requestId);

            if (segs.length === 1 && req.method === 'GET') {
                const { data: endpoints } = await supabase
                    .from('webhook_endpoints')
                    .select('id, url, events, active, created_at')
                    .eq('organization_id', caller.organization.id)
                    .order('created_at', { ascending: false });
                await finalize(caller.organization, caller.key?.key_prefix, caller.environment, 200);
                return res.status(200).json({ webhooks: endpoints || [], allowedEvents: ALLOWED_WEBHOOK_EVENTS, requestId });
            }

            if (segs.length === 1 && req.method === 'POST') {
                const { url, events = ALLOWED_WEBHOOK_EVENTS } = req.body || {};
                if (typeof url !== 'string' || !/^https?:\/\//i.test(url)) {
                    return sendError(res, 400, 'invalid_webhook_url', 'Valid http/https webhook URL is required', requestId);
                }
                const filteredEvents = Array.isArray(events)
                    ? events.filter(e => ALLOWED_WEBHOOK_EVENTS.includes(e))
                    : ALLOWED_WEBHOOK_EVENTS;
                const signingSecret = `whsec_${crypto.randomBytes(24).toString('base64url')}`;
                const { data: created, error } = await supabase
                    .from('webhook_endpoints')
                    .insert([{
                        organization_id: caller.organization.id,
                        url,
                        signing_secret: signingSecret,
                        events: filteredEvents.length ? filteredEvents : ALLOWED_WEBHOOK_EVENTS,
                        active: true
                    }])
                    .select('id, url, events, active, created_at')
                    .single();
                if (error) return sendError(res, 500, 'webhook_create_failed', error.message, requestId);
                await finalize(caller.organization, caller.key?.key_prefix, caller.environment, 201);
                return res.status(201).json({ webhook: created, signingSecret, requestId });
            }

            if (segs[1] === 'deliveries' && req.method === 'GET') {
                const { data: deliveries } = await supabase
                    .from('webhook_deliveries')
                    .select('id, webhook_id, event_id, event_type, status, http_status, attempts, last_error, delivered_at, created_at')
                    .eq('organization_id', caller.organization.id)
                    .order('created_at', { ascending: false })
                    .limit(50);
                await finalize(caller.organization, caller.key?.key_prefix, caller.environment, 200);
                return res.status(200).json({ deliveries: deliveries || [], requestId });
            }

            if (segs.length >= 2 && UUID_RE.test(segs[1])) {
                const whId = segs[1];
                if (req.method === 'DELETE') {
                    await supabase.from('webhook_endpoints')
                        .delete()
                        .eq('id', whId)
                        .eq('organization_id', caller.organization.id);
                    await finalize(caller.organization, caller.key?.key_prefix, caller.environment, 200);
                    return res.status(200).json({ ok: true, deleted: true, requestId });
                }
                if (segs[2] === 'test' && req.method === 'POST') {
                    const result = await dispatchWebhookEvent({
                        organizationId: caller.organization.id,
                        eventType: 'playback.started',
                        data: { test: true, message: 'VerifyFlux webhook delivery verification' },
                        supabase
                    });
                    await finalize(caller.organization, caller.key?.key_prefix, caller.environment, 200);
                    return res.status(200).json({ ok: true, ...result, requestId });
                }
            }
        }

        // ── 6. LOGS & USAGE ──────────────────────────────────────────────────
        if (segs[0] === 'logs' && req.method === 'GET') {
            const priv = requireSecretOrOwner();
            if (!priv.ok) return sendError(res, priv.status, priv.code, priv.error, requestId);
            const { data: logs } = await supabase
                .from('api_request_logs')
                .select('id, request_id, method, path, status_code, key_prefix, environment, rate_limit_remaining, duration_ms, error_message, created_at')
                .eq('organization_id', caller.organization.id)
                .order('created_at', { ascending: false })
                .limit(50);
            await finalize(caller.organization, caller.key?.key_prefix, caller.environment, 200);
            return res.status(200).json({ logs: logs || [], requestId });
        }

        if (segs[0] === 'usage' && req.method === 'GET') {
            const priv = requireSecretOrOwner();
            if (!priv.ok) return sendError(res, priv.status, priv.code, priv.error, requestId);

            const { data: orgAssets } = await supabase
                .from('assets')
                .select('id')
                .or(`organization_id.eq.${caller.organization.id},owner_email.eq.${caller.organization.owner_email}`);
            const assetIds = (orgAssets || []).map(a => a.id);

            let totalSessions = 0;
            let activeConcurrent = 0;
            let forensicVerifications = 0;

            if (assetIds.length > 0) {
                const { count: sessCount } = await supabase
                    .from('sessions')
                    .select('id', { count: 'exact', head: true })
                    .in('asset_id', assetIds);
                totalSessions = sessCount || 0;

                const liveSince = new Date(Date.now() - 35000).toISOString();
                const { count: liveCount } = await supabase
                    .from('sessions')
                    .select('id', { count: 'exact', head: true })
                    .in('asset_id', assetIds)
                    .gte('last_seen', liveSince);
                activeConcurrent = liveCount || 0;

                const { count: verifCount } = await supabase
                    .from('forensic_events')
                    .select('id', { count: 'exact', head: true })
                    .in('asset_id', assetIds)
                    .eq('event_type', 'watermark_verified');
                forensicVerifications = verifCount || 0;
            }

            const periodMonth = new Date().toISOString().slice(0, 7);
            const { data: usageRow } = await supabase
                .from('usage_records')
                .select('api_requests_count')
                .eq('organization_id', caller.organization.id)
                .eq('period_month', periodMonth)
                .maybeSingle();

            await finalize(caller.organization, caller.key?.key_prefix, caller.environment, 200);
            return res.status(200).json({
                periodMonth,
                usage: {
                    authorizedSessions: totalSessions,
                    activeConcurrentSessions: activeConcurrent,
                    apiRequests: usageRow?.api_requests_count || 0,
                    forensicVerifications
                },
                requestId
            });
        }

        return sendError(res, 404, 'not_found', `Unknown v1 endpoint: ${routePath}`, requestId);
    } catch (err) {
        console.error('[API v1 Error]', err);
        return sendError(res, 500, 'internal_error', err.message || 'Internal server error', requestId);
    }
}
