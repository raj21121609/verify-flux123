# Webhooks

VerifyFlux signs every webhook request with `X-VerifyFlux-Signature: t=<unix_ts>,v1=<hmac_sha256_hex>` using your endpoint's `whsec_*` secret.

## Events
`playback.started`, `playback.ended`, `playback.revoked`, `security.capture_detected`, `forensic.watermark_verified`, `asset.created`.

## Signature Verification (Node.js)
```javascript
import crypto from 'crypto';

function verifySignature(rawBody, header, secret) {
  const parts = Object.fromEntries(header.split(',').map(s => s.split('=')));
  if (Math.abs(Date.now() / 1000 - Number(parts.t)) > 300) return false;
  const expected = crypto.createHmac('sha256', secret).update(`${parts.t}.${rawBody}`).digest('hex');
  return crypto.timingSafeEqual(Buffer.from(parts.v1, 'hex'), Buffer.from(expected, 'hex'));
}
```
