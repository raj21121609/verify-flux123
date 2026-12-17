// POST /api/forensics/verify-watermark
// Supports:
//   1. action: 'issue'  -> authenticated owner issues a unique cryptographic Copy ID
//   2. action: 'verify' -> authenticated owner verifies a pixel-extracted Copy ID
//   3. legacy { watermark } envelope verification

import crypto from 'crypto';
import { createClient } from '@supabase/supabase-js';
import { requireOwner } from '../../lib/auth.js';
import { createCopyID } from '../../lib/geoTrace.js';
import { recordForensicEvent } from '../../lib/forensicEvents.js';
import { detectWatermarkVerificationAnomalies } from '../../lib/forensicAnomalies.js';

const MAX_VIDEO_FILE_BYTES = 500 * 1024 * 1024; // 500 MB client-side extraction limit
const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const COPY_ID_REGEX = /^vf-[A-Za-z0-9_-]{16}$/;

let _supabase = null;
function getSupabase() {
    if (!_supabase && process.env.SUPABASE_URL && process.env.SUPABASE_KEY) {
        _supabase = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_KEY);
    }
    return _supabase;
}

export default async function handler(req, res) {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
    if (req.method === 'OPTIONS') return res.status(204).end();
    if (req.method !== 'POST') return res.status(405).json({ error: 'Method Not Allowed' });

    try {
        if (!process.env.SEGMENT_MASTER_KEY) {
            return res.status(500).json({ error: 'Server configuration error' });
        }

        const { action } = req.body || {};

        if (action === 'issue') {
            return await handleIssueCopy(req, res);
        }

        if (action === 'verify') {
            return await handleVerifyExtractedCopy(req, res);
        }

        // Legacy signed-envelope verification
        const watermark = req.body?.watermark;
        if (!isWatermarkEnvelope(watermark)) {
            return res.status(400).json({ error: 'Invalid watermark envelope' });
        }

        const payload = `${watermark.watermarkVersion}.${watermark.assetID}.${watermark.copyID}.${watermark.issuedAt}.${watermark.nonce}`;
        const expected = crypto.createHmac('sha256', signingKey())
            .update(`watermark:${payload}`)
            .digest();
        const provided = Buffer.from(watermark.signature, 'base64url');
        const valid = provided.length === expected.length && crypto.timingSafeEqual(provided, expected);

        if (valid) {
            recordForensicEvent({
                assetID: watermark.assetID,
                copyID: watermark.copyID,
                eventType: 'watermark_verified',
                metadata: {
                    watermarkVersion: watermark.watermarkVersion,
                    issuedAt: watermark.issuedAt
                }
            }).catch(err => console.error('Forensic verification event error:', err));
            detectWatermarkVerificationAnomalies({
                assetID: watermark.assetID,
                copyID: watermark.copyID
            }).catch(err => console.error('Forensic watermark anomaly error:', err));
        }

        return res.status(200).json({
            valid,
            attribution: valid ? {
                assetID: watermark.assetID,
                copyID: watermark.copyID,
                watermarkVersion: watermark.watermarkVersion,
                issuedAt: watermark.issuedAt
            } : null
        });
    } catch (err) {
        console.error('Watermark verification error:', err);
        return res.status(500).json({ error: 'Internal server error' });
    }
}

async function handleIssueCopy(req, res) {
    const owner = await requireOwner(req, res);
    if (!owner) return;

    const supabase = getSupabase();
    if (!supabase) return res.status(500).json({ error: 'Database not configured' });

    const { assetID } = req.body || {};
    if (!assetID || !UUID_REGEX.test(assetID)) {
        return res.status(400).json({ error: 'Valid assetID is required to issue a watermark copy' });
    }

    const { data: asset, error: assetErr } = await supabase
        .from('assets')
        .select('id, file_name, owner_email')
        .eq('id', assetID)
        .eq('owner_email', owner.email)
        .maybeSingle();

    if (assetErr) {
        return res.status(500).json({ error: 'Database error verifying asset ownership' });
    }
    if (!asset) {
        return res.status(404).json({ error: 'Asset not found or not owned by authenticated user' });
    }

    const issuedAt = new Date().toISOString();
    const nonce = crypto.randomBytes(12).toString('base64url');
    const digest = crypto.createHmac('sha256', signingKey())
        .update(`lab-copy:${asset.id}:${owner.email}:${issuedAt}:${nonce}`)
        .digest('base64url');
    const copyID = `vf-${digest.slice(0, 16)}`;
    const watermarkVersion = 'vfwm-1';
    const tokenPayload = `${watermarkVersion}.${asset.id}.${copyID}.${issuedAt}.${nonce}`;
    const signature = crypto.createHmac('sha256', signingKey())
        .update(`watermark:${tokenPayload}`)
        .digest('base64url');

    await recordForensicEvent({
        assetID: asset.id,
        copyID,
        eventType: 'watermark_issued',
        metadata: {
            watermarkVersion,
            issuedAt,
            nonce,
            source: 'forensic_watermark_lab'
        }
    });

    return res.status(200).json({
        copyID,
        assetID: asset.id,
        fileName: asset.file_name,
        watermarkVersion,
        issuedAt,
        nonce,
        signature
    });
}

async function handleVerifyExtractedCopy(req, res) {
    const owner = await requireOwner(req, res);
    if (!owner) return;

    const {
        recoveredCopyId,
        syncMatch = false,
        crcMatch = false,
        confidence = 0,
        framesAnalyzed = 0,
        fileSize = 0,
        mimeType = ''
    } = req.body || {};

    if (typeof fileSize === 'number' && fileSize > MAX_VIDEO_FILE_BYTES) {
        return res.status(413).json({ error: 'Video file exceeds maximum size limit (500 MB)' });
    }
    if (mimeType && typeof mimeType === 'string' && !mimeType.startsWith('video/')) {
        return res.status(400).json({ error: 'Invalid file MIME type; expected video/*' });
    }

    if (!recoveredCopyId || !crcMatch) {
        return res.status(200).json({
            verified: false,
            status: syncMatch ? 'partial_recovery' : 'not_found',
            attribution: null
        });
    }

    if (typeof recoveredCopyId !== 'string' || !COPY_ID_REGEX.test(recoveredCopyId)) {
        return res.status(200).json({
            verified: false,
            status: 'authentication_failed',
            attribution: null
        });
    }

    const supabase = getSupabase();
    if (!supabase) return res.status(500).json({ error: 'Database not configured' });

    // Strict tenant isolation: only search assets owned by the authenticated owner
    const { data: ownedAssets, error: assetsErr } = await supabase
        .from('assets')
        .select('id, file_name, owner_email')
        .eq('owner_email', owner.email);

    if (assetsErr) {
        return res.status(500).json({ error: 'Database error loading owner assets' });
    }
    if (!ownedAssets || ownedAssets.length === 0) {
        return res.status(200).json({
            verified: false,
            status: 'authentication_failed',
            attribution: null
        });
    }

    const assetMap = new Map(ownedAssets.map(a => [a.id, a]));
    const assetIDs = ownedAssets.map(a => a.id);

    // 1. Check active/historical playback sessions (server-derived HMAC Copy ID)
    const { data: sessions } = await supabase
        .from('sessions')
        .select('id, asset_id, last_seen')
        .in('asset_id', assetIDs)
        .order('last_seen', { ascending: false })
        .limit(500);

    let matched = null;
    for (const s of (sessions || [])) {
        const expectedCopyID = createCopyID(s.asset_id, s.id);
        if (expectedCopyID === recoveredCopyId) {
            matched = {
                assetID: s.asset_id,
                fileName: assetMap.get(s.asset_id)?.file_name || null,
                sessionID: s.id,
                copyID: recoveredCopyId,
                issuedAt: s.last_seen,
                source: 'playback_session'
            };
            break;
        }
    }

    // 2. Check lab/issued watermark records for this owner's assets
    if (!matched) {
        const { data: issuedEvents } = await supabase
            .from('forensic_events')
            .select('asset_id, session_id, copy_id, event_time, metadata_json')
            .in('asset_id', assetIDs)
            .eq('event_type', 'watermark_issued')
            .eq('copy_id', recoveredCopyId)
            .order('event_time', { ascending: false })
            .limit(1);

        const issued = issuedEvents && issuedEvents[0];
        if (issued) {
            matched = {
                assetID: issued.asset_id,
                fileName: assetMap.get(issued.asset_id)?.file_name || null,
                sessionID: issued.session_id || null,
                copyID: recoveredCopyId,
                issuedAt: issued.metadata_json?.issuedAt || issued.event_time,
                source: issued.metadata_json?.source || 'watermark_issued'
            };
        }
    }

    if (!matched) {
        return res.status(200).json({
            verified: false,
            status: 'authentication_failed',
            attribution: null
        });
    }

    recordForensicEvent({
        assetID: matched.assetID,
        sessionID: matched.sessionID,
        copyID: matched.copyID,
        eventType: 'watermark_verified',
        metadata: {
            confidence: Number(confidence) || 0,
            framesAnalyzed: Number(framesAnalyzed) || 0,
            source: matched.source
        }
    }).catch(err => console.error('Forensic verification event error:', err));

    detectWatermarkVerificationAnomalies({
        assetID: matched.assetID,
        copyID: matched.copyID
    }).catch(err => console.error('Forensic watermark anomaly error:', err));

    return res.status(200).json({
        verified: true,
        status: 'verified',
        attribution: {
            ...matched,
            confidence: Number(confidence) || 0,
            framesAnalyzed: Number(framesAnalyzed) || 0
        }
    });
}

function signingKey() {
    return Buffer.from(process.env.SEGMENT_MASTER_KEY, 'hex');
}

function isWatermarkEnvelope(value) {
    return value &&
        value.watermarkVersion === 'vfwm-1' &&
        typeof value.assetID === 'string' &&
        typeof value.copyID === 'string' &&
        typeof value.issuedAt === 'string' &&
        !Number.isNaN(Date.parse(value.issuedAt)) &&
        typeof value.nonce === 'string' &&
        typeof value.signature === 'string';
}
