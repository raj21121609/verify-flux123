# JavaScript SDK (`@verifyflux/sdk`)

```javascript
import VerifyFlux from '@verifyflux/sdk';

const vf = new VerifyFlux({
  publishableKey: 'vf_live_xxxxx',
  apiBaseUrl: 'https://verify-flux123.vercel.app/api',
  playerOrigin: 'https://verify-flux123.vercel.app'
});

await vf.initialize();

const player = await vf.createPlayer({
  assetId: 'YOUR_ASSET_UUID',
  authorization: 'vf_auth_...',
  container: '#video-player'
});

player.on('ready', () => console.log('Player ready'));
player.on('security_warning', (w) => console.warn('CaptureGuard:', w));
player.on('session_revoked', () => console.error('Session revoked'));
player.play();
```

## Methods
- `vf.initialize()` — Validates `publishableKey` via `GET /v1/keys/validate`.
- `vf.createPlayer({ assetId, authorization, container, mode, src })` — Exchanges `authorization` for a playback session, mounts the player, and starts 15s heartbeats.
- `player.play()`, `player.pause()`, `player.destroy()`
- `player.on(event, fn)`, `player.once(event, fn)`, `player.off(event, fn)`
