// POST /api/forensics/verify-watermark
// Verifies a decoded forensic-watermark envelope. It never accepts media,
// segment keys, session tokens, or anything that can authorize playback.

import crypto from 'crypto';
import { recordForensicEvent } from '../../lib/forensicEvents.js';
import { detectWatermarkVerificationAnomalies } from '../../lib/forensicAnomalies.js';

export default async function handler(req, res) {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    if (req.method === 'OPTIONS') return res.status(204).end();
    if (req.method !== 'POST') return res.status(405).json({ error: 'Method Not Allowed' });

    try {
        if (!process.env.SEGMENT_MASTER_KEY) {
            return res.status(500).json({ error: 'Server configuration error' });
        }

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
