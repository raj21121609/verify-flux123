// api/checkpoint.js
// Records viewer sessions and heartbeat pings for live tracking dashboard.
// Called twice per viewer:
//   1. On playback start (no sessionID) → creates session, returns sessionID
//   2. Every 15s during playback        → updates checkpoint + last_seen

import { createClient } from '@supabase/supabase-js';
import crypto from 'crypto';
import { recordForensicEvent } from '../lib/forensicEvents.js';
import { detectSessionStartAnomalies, detectGeographicalAnomalies } from '../lib/forensicAnomalies.js';
import { resolveIpGeolocation } from '../lib/geoTrace.js';

const supabase = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_KEY);

export default async function handler(req, res) {
    // CORS must be first
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    if (req.method === 'OPTIONS') return res.status(204).end();
    if (req.method !== 'POST')   return res.status(405).end();

    try {
        const { assetID, sessionID, sessionToken, checkpoint, viewerURL, captureEvent } = req.body || {};

        if (!assetID) return res.status(400).json({ error: 'Missing assetID' });
        if (!process.env.SEGMENT_MASTER_KEY) return res.status(500).json({ error: 'Server configuration error' });

        const ip = (req.headers['x-forwarded-for'] || '').split(',')[0].trim() || 'unknown';
        const ua = req.headers['user-agent'] || '';

        // Handle capture guard forensic notification before session creation
        if (!sessionID && captureEvent) {
            const signal = captureEvent.signal || 'unknown_signal';
            const riskScore = Number.isInteger(captureEvent.riskScore) ? captureEvent.riskScore : 80;
            recordForensicEvent({
                assetID,
                sessionID: null,
                copyID: null,
                eventType: 'suspicious_behavior',
                riskScore,
                metadata: {
                    rule: 'screen_capture_detected',
                    signal,
                    viewerURL: viewerURL || '',
                    viewer_ip: ip,
                    ...(captureEvent.metadata || {})
                }
            }).catch(err => console.error('Forensic pre-session capture error:', err));
            return res.status(200).json({ ok: true, recorded: 'capture_detected_presession' });
        }

        if (sessionID) {
            const token = verifySessionToken(sessionToken, assetID, sessionID);
            if (!token) return res.status(401).json({ error: 'Invalid or expired session token' });
            const copyID = createCopyID(assetID, sessionID);
            const { data: revokedCopy, error: revocationError } = await supabase
                .from('revoked_copies')
                .select('copy_id')
                .eq('asset_id', assetID)
                .eq('copy_id', copyID)
                .maybeSingle();
            if (revocationError) console.error('Copy revocation check failed:', revocationError.message);
            if (revokedCopy) return res.status(403).json({ error: 'This playback copy has been revoked' });

            // Handle capture guard forensic event during active session
            if (captureEvent) {
                const signal = captureEvent.signal || 'unknown_signal';
                const riskScore = Number.isInteger(captureEvent.riskScore) ? captureEvent.riskScore : 80;
                recordForensicEvent({
                    assetID,
                    sessionID,
                    copyID,
                    eventType: 'suspicious_behavior',
                    riskScore,
                    metadata: {
                        rule: 'screen_capture_detected',
                        signal,
                        checkpoint: Math.max(0, parseInt(checkpoint) || 0),
                        ...(captureEvent.metadata || {})
                    }
                }).catch(err => console.error('Forensic capture event error:', err));
                return res.status(200).json({ ok: true, recorded: 'capture_detected' });
            }

            // Heartbeat ping — update existing session
            const { error } = await supabase
                .from('sessions')
                .update({
                    checkpoint: Math.max(0, parseInt(checkpoint) || 0),
                    last_seen:  new Date().toISOString()
                })
                .eq('id', sessionID)
                .eq('asset_id', assetID);

            if (error) console.error('Session update error:', error);
            if (!error) {
                recordForensicEvent({
                    assetID,
                    sessionID,
                    copyID,
                    eventType: 'session_heartbeat',
                    metadata: { checkpoint: Math.max(0, parseInt(checkpoint) || 0) }
                }).catch(err => console.error('Forensic heartbeat error:', err));
            }
            return res.status(200).json({ ok: true });

        } else {
            // New session — resolve IP geolocation once on the backend (cached; never on heartbeats)
            const geo = await resolveIpGeolocation(ip, { supabase });
            const baseRow = {
                asset_id:   assetID,
                viewer_ip:  ip,
                viewer_ua:  ua,
                viewer_url: viewerURL || '',
                checkpoint: 0,
                last_seen:  new Date().toISOString()
            };
            const geoRow = geo.status === 'resolved'
                ? {
                    ...baseRow,
                    city:           geo.city,
                    region:         geo.region,
                    country:        geo.country,
                    latitude:       geo.latitude,
                    longitude:      geo.longitude,
                    geo_updated_at: geo.geo_updated_at,
                }
                : baseRow;

            let { data, error } = await supabase
                .from('sessions')
                .insert([geoRow])
                .select('id')
                .single();

            // Graceful fallback if geo columns migration has not been applied yet
            if (error && geo.status === 'resolved' && /column|schema cache/i.test(error.message || '')) {
                ({ data, error } = await supabase
                    .from('sessions')
                    .insert([baseRow])
                    .select('id')
                    .single());
            }

            if (error) {
                console.error('Session insert error:', error);
                return res.status(500).json({ error: 'Failed to create session' });
            }

            const copyID = createCopyID(assetID, data.id);
            const watermark = createWatermarkEnvelope(assetID, data.id);
            recordForensicEvent({
                assetID,
                sessionID: data.id,
                copyID,
                eventType: 'session_started',
                metadata: {
                    viewerURL: viewerURL || '',
                    city: geo.city || undefined,
                    region: geo.region || undefined,
                    country: geo.country || undefined,
                }
            }).catch(err => console.error('Forensic session-start error:', err));
            recordForensicEvent({
                assetID,
                sessionID: data.id,
                copyID,
                eventType: 'watermark_issued',
                metadata: { watermarkVersion: watermark.watermarkVersion }
            }).catch(err => console.error('Forensic watermark-issue error:', err));
            detectSessionStartAnomalies({
                assetID,
                sessionID: data.id,
                copyID,
                viewerIP: ip
            }).catch(err => console.error('Forensic session anomaly error:', err));
            if (geo.status === 'resolved') {
                detectGeographicalAnomalies({
                    assetID,
                    sessionID: data.id,
                    copyID,
                    viewerIP: ip,
                    city: geo.city,
                    region: geo.region,
                    country: geo.country,
                    latitude: geo.latitude,
                    longitude: geo.longitude,
                }).catch(err => console.error('Forensic geo anomaly error:', err));
            }

            return res.status(200).json({
                sessionID: data.id,
                sessionToken: createSessionToken(assetID, data.id),
                copyID,
                watermark
            });
        }

    } catch (err) {
        console.error('Checkpoint error:', err);
        return res.status(500).json({ error: err.message });
    }
}

const TOKEN_TTL_SECONDS = 60 * 60 * 12;

function signingKey() {
    return Buffer.from(process.env.SEGMENT_MASTER_KEY, 'hex');
}

function createSessionToken(assetID, sessionID) {
    const expiresAt = Math.floor(Date.now() / 1000) + TOKEN_TTL_SECONDS;
    const payload = `${assetID}.${sessionID}.${expiresAt}`;
    const signature = crypto.createHmac('sha256', signingKey()).update(payload).digest('base64url');
    return `${payload}.${signature}`;
}

function verifySessionToken(token, assetID, sessionID) {
    if (typeof token !== 'string') return false;
    const parts = token.split('.');
    if (parts.length !== 4) return false;
    const [tokenAssetID, tokenSessionID, expiresAt, signature] = parts;
    if (tokenAssetID !== assetID || tokenSessionID !== sessionID) return false;
    if (!/^\d+$/.test(expiresAt) || Number(expiresAt) < Math.floor(Date.now() / 1000)) return false;

    const payload = `${tokenAssetID}.${tokenSessionID}.${expiresAt}`;
    const expected = crypto.createHmac('sha256', signingKey()).update(payload).digest();
    const provided = Buffer.from(signature, 'base64url');
    return provided.length === expected.length && crypto.timingSafeEqual(provided, expected);
}

// The copy ID is an attribution handle, never an authorization credential.
// It is reproducible from the server secret and session identity without
// storing another secret in the database or exposing any DRM key material.
function createCopyID(assetID, sessionID) {
    const digest = crypto.createHmac('sha256', signingKey())
        .update(`copy:${assetID}:${sessionID}`)
        .digest('base64url');
    return `vf-${digest.slice(0, 16)}`;
}

// This envelope is an attribution artifact only. It is deliberately separate
// from session authorization and transport-key derivation, so possession of it
// cannot unlock or decrypt an asset.
function createWatermarkEnvelope(assetID, sessionID) {
    const copyID = createCopyID(assetID, sessionID);
    const watermarkVersion = 'vfwm-1';
    const issuedAt = new Date().toISOString();
    const nonce = crypto.randomBytes(12).toString('base64url');
    const payload = `${watermarkVersion}.${assetID}.${copyID}.${issuedAt}.${nonce}`;
    const signature = crypto.createHmac('sha256', signingKey())
        .update(`watermark:${payload}`)
        .digest('base64url');

    return { copyID, assetID, watermarkVersion, issuedAt, nonce, signature };
}
