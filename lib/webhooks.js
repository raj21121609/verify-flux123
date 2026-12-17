// VerifyFlux Webhook Delivery Engine
// Signs payloads with HMAC-SHA256 (t=<unix>,v1=<hex>), supports retries,
// idempotency via event_id, and replay verification helpers.

import crypto from 'crypto';
import { getSupabaseAdmin } from './developerAuth.js';

export const ALLOWED_WEBHOOK_EVENTS = Object.freeze([
    'playback.started',
    'playback.ended',
    'playback.revoked',
    'security.capture_detected',
    'forensic.watermark_verified',
    'asset.created'
]);

export function signWebhookPayload(payloadJsonString, secret, timestampSec = Math.floor(Date.now() / 1000)) {
    const signedContent = `${timestampSec}.${payloadJsonString}`;
    const signature = crypto.createHmac('sha256', secret).update(signedContent).digest('hex');
    return {
        timestamp: timestampSec,
        signature,
        header: `t=${timestampSec},v1=${signature}`
    };
}

export function verifyWebhookSignature(payloadJsonString, signatureHeader, secret, toleranceSeconds = 300) {
    if (typeof signatureHeader !== 'string' || !secret) return false;
    const parts = Object.fromEntries(
        signatureHeader.split(',').map((kv) => {
            const idx = kv.indexOf('=');
            return idx > 0 ? [kv.slice(0, idx).trim(), kv.slice(idx + 1).trim()] : ['', ''];
        })
    );
    const ts = Number(parts.t);
    const v1 = parts.v1;
    if (!Number.isFinite(ts) || !v1) return false;

    const now = Math.floor(Date.now() / 1000);
    if (Math.abs(now - ts) > toleranceSeconds) return false;

    const expectedHex = crypto.createHmac('sha256', secret).update(`${ts}.${payloadJsonString}`).digest('hex');
    const a = Buffer.from(v1, 'hex');
    const b = Buffer.from(expectedHex, 'hex');
    return a.length === b.length && crypto.timingSafeEqual(a, b);
}

export async function dispatchWebhookEvent({
    organizationId,
    eventType,
    data = {},
    eventId = `evt_${crypto.randomUUID()}`,
    supabase = getSupabaseAdmin(),
    fetchImpl = globalThis.fetch
}) {
    if (!organizationId || !ALLOWED_WEBHOOK_EVENTS.includes(eventType) || !supabase) {
        return { dispatched: 0 };
    }

    // Never dispatch simulated capture events or unverified forensic attributions
    if (data?.isSimulated || data?.classification === 'simulated_event') {
        return { dispatched: 0, skipped: 'simulated_event' };
    }

    const { data: endpoints, error } = await supabase
        .from('webhook_endpoints')
        .select('id, url, signing_secret, events, active')
        .eq('organization_id', organizationId)
        .eq('active', true);

    if (error || !endpoints || endpoints.length === 0) {
        return { dispatched: 0 };
    }

    const envelope = {
        id: eventId,
        type: eventType,
        created_at: new Date().toISOString(),
        organization_id: organizationId,
        data
    };
    const bodyStr = JSON.stringify(envelope);

    let dispatched = 0;
    for (const ep of endpoints) {
        if (Array.isArray(ep.events) && ep.events.length > 0 && !ep.events.includes(eventType)) {
            continue;
        }

        const { header } = signWebhookPayload(bodyStr, ep.signing_secret);
        let status = 'failed';
        let httpStatus = null;
        let lastError = null;
        let attempts = 0;

        for (let attempt = 1; attempt <= 3; attempt++) {
            attempts = attempt;
            try {
                const res = await fetchImpl(ep.url, {
                    method: 'POST',
                    headers: {
                        'Content-Type': 'application/json',
                        'X-VerifyFlux-Signature': header,
                        'X-VerifyFlux-Event': eventType,
                        'X-VerifyFlux-Event-Id': eventId
                    },
                    body: bodyStr,
                    signal: AbortSignal.timeout(4000)
                });
                httpStatus = res.status;
                if (res.ok) {
                    status = 'delivered';
                    lastError = null;
                    dispatched += 1;
                    break;
                }
                lastError = `HTTP ${res.status}`;
            } catch (err) {
                lastError = err?.message || 'Delivery request failed';
            }
        }

        await supabase.from('webhook_deliveries').upsert([{
            webhook_id: ep.id,
            organization_id: organizationId,
            event_id: eventId,
            event_type: eventType,
            payload_json: envelope,
            status,
            http_status: httpStatus,
            attempts,
            last_error: lastError,
            delivered_at: status === 'delivered' ? new Date().toISOString() : null
        }], { onConflict: 'webhook_id,event_id' }).then(() => {}, () => {});
    }

    return { dispatched, eventId };
}
