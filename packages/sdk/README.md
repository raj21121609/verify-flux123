# `@verifyflux/sdk`

Official JavaScript & TypeScript SDK for VerifyFlux client-side DRM playback, CaptureGuard, and forensic attribution.

## Installation

```bash
npm install @verifyflux/sdk
```

## Quick Start

```javascript
import VerifyFlux from '@verifyflux/sdk';

const vf = new VerifyFlux({
  publishableKey: 'vf_live_xxxxx',
  apiBaseUrl: 'https://verify-flux123.vercel.app/api'
});

await vf.initialize();

// Fetch short-lived authorization (`vf_auth_*`) from your own backend
const player = await vf.createPlayer({
  assetId: 'your-asset-uuid',
  authorization: 'vf_auth_...',
  container: '#video-player'
});

player.on('ready', () => console.log('Player ready'));
player.on('session_revoked', () => console.warn('Session revoked by owner'));
player.play();
```
