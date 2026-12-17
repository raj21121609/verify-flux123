# Forensic Watermarking

VerifyFlux binds each playback session to a server-derived `Copy ID` (`vf-...`) and embeds a 144-bit invisible DSSS luminance fingerprint into video frames (`src/utils/forensicWatermark.js`, `src/utils/videoWatermarkPipeline.js`).

- `GET /api/v1/forensics/events` — List tenant-isolated forensic events.
- `POST /api/forensics/verify-watermark` — Verify a pixel-extracted `Copy ID` against your organization's sessions/issued copies.
- `GET /api/v1/forensics/attributions` — List verified attribution records.
