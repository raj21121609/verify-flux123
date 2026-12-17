# Iframe Integration

Embed the VerifyFlux player using a short-lived authorization token:

```html
<iframe
  src="https://verify-flux123.vercel.app/embed/ASSET_ID?auth=vf_auth_..."
  allow="autoplay; fullscreen"
  sandbox="allow-scripts allow-same-origin"
  allowfullscreen>
</iframe>
```

## `postMessage` Bridge & Cross-Origin Notes
- The iframe posts `{ source: 'verifyflux-player', type, assetId, sessionId, payload }` for `ready`, `play`, `pause`, `ended`, `error`, `security_warning`, and `session_revoked`.
- Always validate `event.origin`, `event.source === iframe.contentWindow`, and `sessionId` using `verifyIframeMessage()`.
- Cross-origin iframes cannot read parent DOM or cookies; `sandbox="allow-scripts allow-same-origin"` is required for WebCrypto/MSE inside the embed.
