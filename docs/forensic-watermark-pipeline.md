# VerifyFlux Invisible Video Forensic Fingerprinting

**Core Engine:** `src/utils/forensicWatermark.js`  
**Video File Pipeline:** `src/utils/videoWatermarkPipeline.js`  
**Verification API:** `api/forensics/verify-watermark.js`  
**Security Lab UI:** `src/components/ForensicWatermarkLab.jsx` (`/app/security`)

---

## 1. Algorithm & Pixel-Level Embedding
VerifyFlux uses a **5-region Direct-Sequence Spread-Spectrum (DSSS) luminance watermark** operating directly on RGBA frame pixels (`modulateWatermark`):
- **Payload (144 bits):** 16-bit SYNC (`0xB44B`), 8-bit Version (`0x01`), 96-bit opaque Copy ID (`vf-...`), 16-bit CRC-16-CCITT, 8-bit padding. No PII (email, IP, passwords) or decryption keys are embedded.
- **Spatial Redundancy:** 5 regions (`TL`, `TR`, `BL`, `BR`, `Center`) with coprime permutations (`REGION_PERMUTATIONS`) and a zero-mean 12×8 block lattice per cell (`generateCellChip`) for resolution and crop invariance.
- **Temporal Accumulation & Error Correction:** `extractWatermarkFromFrames()` samples frames across the leaked video, runs blind crop search (`findBestCropHypothesis`), averages soft correlations across frames to suppress compression noise, and applies Chase-1 soft-decision single-bit error correction when SYNC matches above the noise floor.

## 2. Client-Owned Storage Architecture
VerifyFlux does **not** host, store, or proxy client videos:
1. The client selects a sample video in **Forensic Watermark Lab** (`/app/security`).
2. `POST /api/forensics/verify-watermark` (`action: 'issue'`) issues a server-derived `Copy ID` bound to the owner's `assetID`.
3. `embedWatermarkInVideoFile()` processes frames locally in the browser (`<video>` + `<canvas>` + `MediaRecorder`) and exports a playable watermarked `.webm`/`.mp4` for the client to store on their own storage/CDN.
4. `extractWatermarkFromVideoFile()` decodes frames from an uploaded leaked recording locally in the browser and sends only the recovered `Copy ID` + extraction metrics to `POST /api/forensics/verify-watermark` (`action: 'verify'`) for server-side cryptographic & tenant-isolated attribution.

## 3. Performance & Resource Characteristics
- **Embedding:** Streams frames in `O(1)` memory via `<canvas>` + `MediaRecorder` at `5 Mbps` (capped at `1280px` max dimension by default). Processing time ≈ video duration (real-time `MediaRecorder` capture).
- **Extraction:** Samples up to `20` frames (`960px` max dimension by default) and runs high-pass residual + 26-hypothesis SYNC search; typically completes in `1–4 seconds` on a modern desktop browser.
- **Serverless Memory:** Video bytes are **never** uploaded to Vercel serverless functions; only JSON extraction results are verified server-side.

## 4. Known Limitations
- **Severe attacks:** Heavy re-encoding at very low bitrates, extreme cropping (>30% or non-axis-aligned without geometric rectification), frame-rate/temporal attacks, or deliberate adversarial watermark-removal filters can degrade recovery.
- **Browser `MediaRecorder` codec support:** Output container/codec depends on browser support (`video/webm` VP9/VP8 in Chrome/Edge/Firefox; `video/mp4` in Safari where supported).
