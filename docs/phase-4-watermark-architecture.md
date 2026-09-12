# Phase 4: Invisible Forensic Watermark Architecture

Status: cryptographic envelope implemented; media embedding gated
Security posture: watermarking is outside the DRM authorization path

## Decision

Use client-side, per-viewer watermark variants. The browser will create a copy-specific media variant before segment encryption. The server will issue only an opaque, signed watermark payload and will never receive the source video, decrypted media, or segment keys.

The current static asset remains the default path until a viewer-specific variant is explicitly requested and successfully produced.

## Data flow

```text
source video in browser
  -> server-issued opaque watermark payload
  -> copy-specific watermark transform in browser
  -> FFmpeg segmentation / fragmentation
  -> per-segment encryption
  -> encrypted brick + encrypted key blob
  -> static player
```

The watermark payload must not be a bearer credential. It identifies a playback copy but cannot unlock the vault.

## Payload requirements

The server-issued payload should contain:

- `copy_id`
- `asset_id`
- `watermark_version`
- `issued_at`
- `expires_at`
- `nonce`
- `signature`

The signature is for watermark attribution and tamper detection only. `/api/unlock` must never accept it as authorization.

The current implementation issues the envelope from `/api/checkpoint` and verifies
decoded envelopes through `/api/forensics/verify-watermark`. Neither endpoint
accepts raw video, segment keys, or an unlock credential.

## Watermark design

The first invisible watermark codec should use a short, error-correcting payload distributed across selected time windows rather than one frame. It must be tested against:

- common re-encoding
- resizing
- moderate cropping
- screen recording
- audio/video remuxing
- partial leaks

The decoder must return both the decoded copy ID and a confidence/error report. A failed or ambiguous decode must not be presented as a positive attribution.

## Required implementation boundaries

1. The server never accepts raw source media for watermarking.
2. The server never receives plaintext segment keys.
3. Watermarking runs before `aesEncryptSegment()`.
4. A watermark transform failure aborts the personalized export; it falls back only to an explicit non-personalized export.
5. The existing DRM path remains unchanged for authorization and decryption.
6. The player must not treat a watermark ID as a session token.
7. The decoder is an offline/tooling path and is not exposed as an unlock endpoint.
8. Exported assets must carry `watermark_version` so decoder upgrades remain compatible.

## Performance controls

- Personalize selected watermark windows first; do not re-encode the entire source unnecessarily.
- Keep the transform inside the browser/OPFS pipeline.
- Report watermarking progress separately from encryption progress.
- Enforce a size/duration limit for the first release.
- Provide an explicit non-personalized export when the browser cannot support the transform.

## Release gates

Phase 4 runtime code cannot ship until all are true:

- A test confirms that no raw media request leaves the browser.
- A test confirms that no segment key is sent to the server.
- A test confirms that the watermark ID cannot unlock an asset.
- A decoder test recovers the correct copy ID from supported transformations.
- A tampered watermark is rejected or reported with low confidence.
- Kill switch, domain whitelist, and RSA/AES playback tests still pass.
- Memory and processing limits are enforced for large videos.
