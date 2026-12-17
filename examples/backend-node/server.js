// Minimal Node.js customer backend demonstrating:
//   1. Authenticating your own user
//   2. Requesting a short-lived playback authorization from VerifyFlux
//   3. Verifying incoming VerifyFlux webhook signatures

import http from 'http';
import crypto from 'crypto';

const API_URL = (process.env.VERIFYFLUX_API_URL || 'http://localhost:3000/api').replace(/\/$/, '');
const SECRET_KEY = process.env.VERIFYFLUX_SECRET_KEY || '';
const WEBHOOK_SECRET = process.env.VERIFYFLUX_WEBHOOK_SECRET || '';
const PORT = Number(process.env.PORT) || 4000;

function verifyWebhookSignature(rawBody, header, secret) {
  if (!header || !secret) return false;
  const parts = Object.fromEntries(header.split(',').map((s) => s.split('=')));
  const ts = Number(parts.t);
  if (!Number.isFinite(ts) || Math.abs(Date.now() / 1000 - ts) > 300) return false;
  const expected = crypto.createHmac('sha256', secret).update(`${ts}.${rawBody}`).digest('hex');
  const a = Buffer.from(parts.v1 || '', 'hex');
  const b = Buffer.from(expected, 'hex');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

const server = http.createServer(async (req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  if (req.method === 'OPTIONS') return res.writeHead(204).end();

  if (req.url === '/api/authorize-lesson' && req.method === 'POST') {
    const chunks = [];
    for await (const c of req) chunks.push(c);
    const body = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}');

    // 1. Authenticate your own student/user here
    const studentId = body.userId || 'student_demo_01';
    const assetId = body.assetId || process.env.VERIFYFLUX_ASSET_ID;

    // 2. Request short-lived playback authorization from VerifyFlux
    const vfRes = await fetch(`${API_URL}/v1/playback/authorize`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${SECRET_KEY}`
      },
      body: JSON.stringify({ assetId, externalUserId: studentId, ttlSeconds: 300 })
    });
    const data = await vfRes.json();
    res.writeHead(vfRes.status, { 'Content-Type': 'application/json' });
    return res.end(JSON.stringify(data));
  }

  if (req.url === '/webhooks/verifyflux' && req.method === 'POST') {
    const chunks = [];
    for await (const c of req) chunks.push(c);
    const raw = Buffer.concat(chunks).toString('utf8');
    const valid = verifyWebhookSignature(raw, req.headers['x-verifyflux-signature'], WEBHOOK_SECRET);
    if (!valid) {
      res.writeHead(401, { 'Content-Type': 'application/json' });
      return res.end(JSON.stringify({ error: 'Invalid signature' }));
    }
    console.log('[Webhook Verified]', JSON.parse(raw).type);
    res.writeHead(200, { 'Content-Type': 'application/json' });
    return res.end(JSON.stringify({ received: true }));
  }

  res.writeHead(404).end('Not Found');
});

server.listen(PORT, () => console.log(`Customer backend listening on http://localhost:${PORT}`));
