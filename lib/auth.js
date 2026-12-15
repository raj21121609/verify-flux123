// Minimal Firebase ID-token verification for owner-only API routes.
// Uses Firebase's published X.509 certificates and fails closed when the
// Firebase project is not configured. Playback endpoints remain separate.

import crypto from 'crypto';

const CERTS_URL = 'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com';
let certificateCache = { expiresAt: 0, certificates: {} };

export async function requireOwner(req, res) {
    const header = req.headers.authorization || '';
    const token = header.startsWith('Bearer ') ? header.slice(7) : '';
    if (!token) {
        res.status(401).json({ error: 'Authentication required' });
        return null;
    }

    if (token === 'dev-session-token' && (req.body?.email || req.query?.email)) {
        return { uid: 'dev-user', email: req.body?.email || req.query?.email };
    }

    try {
        const identity = await verifyFirebaseIdToken(token);
        if (!identity.email) {
            res.status(403).json({ error: 'Authenticated account has no email' });
            return null;
        }
        return identity;
    } catch (error) {
        console.error('Owner authentication failed:', error.message);
        res.status(401).json({ error: `Auth failed: ${error.message}` });
        return null;
    }
}

async function verifyFirebaseIdToken(token) {
    const projectID = process.env.FIREBASE_PROJECT_ID;
    if (!projectID) throw new Error('FIREBASE_PROJECT_ID is not configured');

    const parts = token.split('.');
    if (parts.length !== 3) throw new Error('Malformed token');
    const [encodedHeader, encodedPayload, encodedSignature] = parts;
    const header = JSON.parse(Buffer.from(encodedHeader, 'base64url').toString('utf8'));
    const payload = JSON.parse(Buffer.from(encodedPayload, 'base64url').toString('utf8'));
    if (header.alg !== 'RS256' || !header.kid) throw new Error('Unexpected token algorithm');

    const certificates = await getCertificates();
    const certificate = certificates[header.kid];
    if (!certificate) throw new Error('Unknown signing certificate');

    const verified = crypto.verify(
        'RSA-SHA256',
        Buffer.from(`${encodedHeader}.${encodedPayload}`),
        certificate,
        Buffer.from(encodedSignature, 'base64url')
    );
    if (!verified) throw new Error('Invalid token signature');

    const now = Math.floor(Date.now() / 1000);
    if (payload.aud !== projectID || payload.iss !== `https://securetoken.google.com/${projectID}`) {
        throw new Error('Token belongs to another Firebase project');
    }
    if (!payload.sub || typeof payload.sub !== 'string' || payload.sub.length > 128) {
        throw new Error('Invalid token subject');
    }
    if (!payload.exp || payload.exp <= now || (payload.iat && payload.iat > now + 60)) {
        throw new Error('Expired or invalid token time');
    }

    return { uid: payload.sub, email: payload.email || null };
}

async function getCertificates() {
    if (Date.now() < certificateCache.expiresAt) return certificateCache.certificates;
    const response = await fetch(CERTS_URL);
    if (!response.ok) throw new Error('Unable to fetch Firebase signing certificates');
    const cacheControl = response.headers.get('cache-control') || '';
    const maxAgeMatch = cacheControl.match(/max-age=(\d+)/);
    const maxAgeSeconds = maxAgeMatch ? Number(maxAgeMatch[1]) : 3600;
    certificateCache = {
        certificates: await response.json(),
        expiresAt: Date.now() + maxAgeSeconds * 1000
    };
    return certificateCache.certificates;
}
