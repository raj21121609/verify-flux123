# Backend Integration

Your backend must verify that the logged-in user is entitled to watch the video before calling VerifyFlux:

```javascript
const response = await fetch('https://verify-flux123.vercel.app/api/v1/playback/authorize', {
  method: 'POST',
  headers: {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${process.env.VERIFYFLUX_SECRET_KEY}`
  },
  body: JSON.stringify({
    assetId,
    externalUserId: req.user.id,
    ttlSeconds: 300
  })
});
const { authorizationToken, expiresAt } = await response.json();
```
