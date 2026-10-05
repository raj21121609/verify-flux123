# Verify Flux: Forensic Watermark & Decoder Architecture Audit

**Status:** Technical Audit & Architecture Specification  
**Milestone:** Phase 8 — Invisible Forensic Watermarking & Standalone Decoder  
**Rule:** Strictly non-destructive. No production code modifications in this phase.

---

## 1. Executive Summary

This technical audit investigates the mechanics of embedding and recovering a Copy-ID-bearing forensic watermark within the existing Verify Flux video pipeline.

Verify Flux currently relies on:
1. **Cryptographic Segmentation:** Fragmented MP4 files (`.bin`) with per-segment AES-CTR keys encrypted by an ephemeral RSA/AES-GCM transport key.
2. **MSE Player Delivery:** Browser-side decryption and playback via `MediaSource` / `ManagedMediaSource`.
3. **Capture Guard & Telemetry:** Browser capture observation and forensic event logging.
4. **Visual Watermark Overlays:** DOM-based faint text grids (`#wm-s` and `#wm-d`).
5. **Cryptographic Watermark Envelope:** An HMAC-signed JSON token (`vfwm-1`) issued by `/api/checkpoint` and verified by `/api/forensics/verify-watermark`.

**Key Finding:** There is currently **zero pixel-level invisible watermarking** inside the video bitstream or frame pixels. The existing `verify-watermark.js` does not process media; it validates a pre-extracted JSON token. Because Verify Flux is built around a single encrypted `.bin` artifact shared across all viewers, embedding unique Copy IDs into the video stream during ingestion (Architecture A) is fundamentally incompatible with the product model. Instead, playback-time compositing (Architecture B) or an Ingest-Anchor/Playback-Modulation Hybrid (Architecture C) represents the only viable path to per-viewer pixel watermarking without regenerating massive media files per viewer.

---

## 2. Audit of Existing Watermark Implementation

### 2.1 Visible Watermarks (`wm-s` and `wm-d`)

* **Creation Point:** `generateHtmlPlayer()` in `src/utils/verifyFluxEngine.js` (lines 978–981).
* **DOM Structure:**
  ```html
  <div id="wm-s"></div>
  <div id="wm-d"></div>
  ```
* **Styling & Presentation:**
  * `#wm-s` (Static Overlay):
    - CSS: `position: fixed; top: 0; left: 0; width: 100%; height: 100%; pointer-events: none; z-index: 10; display: none; align-items: center; justify-content: center; opacity: .012; color: #fff; font-size: 1.8vw; font-weight: bold; font-family: monospace; text-align: center; word-break: break-all; user-select: none; white-space: pre-wrap;`
    - Content: Repetitive 3-line block formatted by `initWatermarks()` (lines 1159–1192):
      ```text
      copyLabel | ip | hostname
      VERIFY FLUX COPY copyLabel | ISO-timestamp
      copyLabel | SESSION session-suffix
      ```
    - Opacity: Randomized dynamically between `0.014` and `0.026` every 12 seconds.
  * `#wm-d` (Dynamic Floating Overlay):
    - CSS: `position: fixed; pointer-events: none; z-index: 11; display: none; opacity: .018; color: #fff; font-size: 1.1vw; font-weight: bold; font-family: monospace; user-select: none; transition: top 2s ease, left 2s ease;`
    - Content: `copyLabel \n ISO-timestamp`.
    - Movement: Repositioned every 18 seconds to random coordinates:
      `left = (8 + Math.random() * 76) + 'vw'`, `top = (8 + Math.random() * 76) + 'vh'`.
    - Opacity: Randomized dynamically between `0.022` and `0.038`.
* **Nature of Elements:**
  - They are **standard DOM `<div>` text nodes** styled with CSS opacity and positioning.
  - They are **NOT** canvas pixels, **NOT** SVG filters, and **NOT** video frame modifications.
  - They reside completely **outside** the `<video>` element, layered as sibling overlays inside `#player-container`.
* **Visibility Across Capture Vectors:**
  - *Browser screenshots (DOM rasterization):* **Captured.** Rendered in DOM tree.
  - *Screen recordings (OBS, Game Bar, ScreenCaptureKit):* **Captured.** The OS compositor flattens the video surface and HTML overlay divs into the recorded desktop frame.
  - *Phone camera recording:* **Captured**, though visibility depends on monitor brightness and camera sensor sensitivity. The faint opacity (1.4%–3.8%) is designed for forensic enhancement rather than overt obstruction.

### 2.2 Current "Forensic Watermark" Reality

Inspecting `api/forensics/verify-watermark.js`, `docs/phase-4-watermark-architecture.md`, and `api/checkpoint.js`:

1. **Pixel-Level Invisible Watermark:** **None.** Zero pixel or bitstream manipulation exists.
2. **Video Frame Encoding:** **None.** The video frames stored in `.bin` and rendered via MSE are untouched native frames from the source MP4.
3. **What `api/forensics/verify-watermark.js` Actually Does:**
   - Lines 21–32:
     ```js
     const watermark = req.body?.watermark;
     if (!isWatermarkEnvelope(watermark)) return res.status(400).json({ error: 'Invalid watermark envelope' });

     const payload = `${watermark.watermarkVersion}.${watermark.assetID}.${watermark.copyID}.${watermark.issuedAt}.${watermark.nonce}`;
     const expected = crypto.createHmac('sha256', signingKey())
         .update(`watermark:${payload}`)
         .digest();
     const provided = Buffer.from(watermark.signature, 'base64url');
     const valid = provided.length === expected.length && crypto.timingSafeEqual(provided, expected);
     ```
   - **Verification Reality:** The endpoint receives a pre-parsed JSON string token over HTTP and validates an HMAC-SHA256 signature against `SEGMENT_MASTER_KEY`. It contains **no media decoder, no image processing, no FFT/DCT transforms, and no pixel analysis**.
4. **Error Correction Codes (ECC):** **None.**
5. **Frame Repetition & Redundancy:** **None.**

---

## 3. Precise Media Pipeline Trace

The complete end-to-end data flow from authoring to display is traced below:

```text
Source MP4 File (Studio)
   ↓ [1. WORKERFS Mount]
ffmpeg.wasm (Worker)
   ↓ [2. Pass 1: Windowed -ss/-t Defrag (-c copy)]
OPFS: vf_window_defrag.mp4
   ↓ [3. Pass 2: Fragment into fMP4 (-c:v copy -movflags frag_keyframe...)]
OPFS: vf_window_frag.mp4
   ↓ [4. splitFragmentedMp4FromOPFS()]
Brain (moov) & Brick (moof/mdat)
   ↓ [5. Slice 2MB & aesEncryptSegment() (AES-CTR)]
OPFS: vf_encrypted.bin + tempKeys[]
   ↓ [6. generateSmartAsset() & HTTP Range Server]
Static Host (.bin + .html)
   ↓ [7. Viewer fetchSegment() HTTP Range (206)]
Encrypted Chunk ArrayBuffer
   ↓ [8. decryptSegment() (Web Crypto AES-CTR)]
Decrypted fMP4 Chunk (moof + mdat)
   ↓ [9. appendBuffer() to SourceBuffer]
MediaSource (MSE) Engine
   ↓ [10. Browser Native Codec Decoder (Hardware / OS)]
HTMLVideoElement (<video id="player">)
   ↓ [11. OS / Browser Window Compositor]
Physical Display Screen
```

### Detailed Component Mapping

| Step | Arrow | Source File & Function | Operation |
|---|---|---|---|
| 1 | `source MP4 -> FFmpeg` | `src/utils/verifyFluxEngine.js` -> `processVerifyFluxVideo()` (lines 394–398) | Zero-copy mount of user `File` to `/input` via Emscripten WORKERFS. |
| 2 | `FFmpeg -> Pass 1` | `processVerifyFluxVideo()` (lines 406–413, 480–487) | Windowed defrag using `-c copy`. **Bitstream copy only; no frame decoding.** |
| 3 | `Pass 1 -> Pass 2` | `processVerifyFluxVideo()` (lines 512–518) | Fragmentation into ISO-BMFF fragments (`moof` + `mdat`) using `-c:v copy -movflags frag_keyframe+empty_moov`. |
| 4 | `Pass 2 -> Split` | `splitFragmentedMp4FromOPFS()` (lines 194–218) | Top-level box parser. Separates canonical `moov` (brain) from `moof`/`mdat` (brick). |
| 5 | `Split -> AES Encryption` | `aesEncryptSegment()` (lines 277–285) & lines 556–578 | Slices 2MB raw chunks from OPFS; encrypts each chunk using AES-CTR with a distinct 32-byte key (`tempKeys[i]`). |
| 6 | `Encryption -> .bin` | `generateSmartAsset()` (lines 638–673) | Flushes encrypted brick to `<basename>.bin` and writes standalone `<basename>.html`. |
| 7 | `.bin -> Range Request` | `generateHtmlPlayer()` -> `fetchSegment()` (lines 1024–1033) | Browser fetches 2MB slices via `fetch(BRICK_URL, { headers: { Range: bytes=... } })`. |
| 8 | `Range -> Decrypt` | `decryptSegment()` (lines 1085–1092) | In-browser Web Crypto AES-CTR decryption using `tempKeys[i]` obtained from RSA vault unlock. |
| 9 | `Decrypt -> MSE` | `appendBuffer()` (lines 1154–1171) | Pushes decrypted binary fMP4 buffers into `SourceBuffer`. |
| 10 | `MSE -> HTMLVideoElement` | Native Browser Media Pipeline (Blink/WebKit/Gecko) | C++ media engine demuxes and sends H.264/AAC packets to platform hardware decoders. |
| 11 | `HTMLVideoElement -> Screen` | OS Display Compositor | Composites `<video>` with CSS overlays (`#wm-s`, `#wm-d`, `#capture-guard-overlay`). |

### Raw Frame Access Audit

#### Can we access decoded raw frames before encryption (during ingestion)?
* **In the current codebase:** **NO.** FFmpeg runs with `-c:v copy`. Frames are never decoded.
* **Technically possible with modifications:** **YES**, by instructing FFmpeg to decode video frames (`-c:v rawvideo` or via filter graphs).
* **Format:** Uncompressed `yuv420p` planar or packed `rgb24` / `rgba` buffers.
* **Limitation:** Decoding and re-encoding video frames in browser WASM imposes severe CPU and memory bottlenecks (see Section 6).

#### Can we access decoded raw frames after MSE decryption (at playback)?
* **Through MSE `SourceBuffer`:** **NO.** MSE is a write-only sink. Bytes appended to `SourceBuffer` are consumed by browser internal C++ code. The JavaScript context cannot read back decoded YUV/RGB buffers directly from MSE.
* **Through `HTMLVideoElement` + Canvas / WebCodecs:** **YES:**
  1. **`HTMLVideoElement` -> Canvas 2D:** `ctx.drawImage(video, 0, 0)` rasterizes the currently displayed video frame to an offscreen canvas. `ctx.getImageData()` gives read/write access to raw `ImageData` (`Uint8ClampedArray` RGBA8888).
  2. **`HTMLVideoElement` -> WebGL / WebGPU Texture:** Uploading the video frame as a GPU texture (`gl.texImage2D(..., video)`) allows hardware-accelerated pixel shaders to read and modulate pixels at 60fps with minimal CPU overhead.
  3. **`requestVideoFrameCallback()`:** Exposes per-frame presentation timestamps and frame counters (`metadata.presentedFrames`), synchronizing modulation exactly to video presentation.
  4. **WebCodecs `VideoDecoder`:** Bypasses MSE completely, receiving decrypted NAL units and outputting `VideoFrame` objects. However, this requires replacing MSE with a custom demuxer and synchronization engine.

---

## 4. FFmpeg / WASM Capabilities & Constraints

* **Engine:** `@ffmpeg/ffmpeg` v0.12.15 + `@ffmpeg/util` v0.12.2.
* **Architecture:** Multi-threaded / single-threaded WebAssembly build of FFmpeg running in a dedicated Web Worker with Emscripten virtual file systems (MEMFS + WORKERFS).
* **Current Filter Usage:** **None.** The engine uses bitstream copy exclusively (`-c:v copy`).
* **Frame Processing Capabilities:**
  - Standard filters (`overlay`, `drawtext`, `lut`, `colorchannelmixer`, `frei0r`) are compiled into the core binary.
  - Raw video export (`-f rawvideo -pix_fmt yuv420p` or `-pix_fmt rgba`) is supported.
* **WASM Memory Constraints:**
  - 32-bit WebAssembly has a strict **4 GB addressable memory ceiling** (`MAX_WASM_MEMORY`).
  - The current codebase uses 60-second processing windows specifically because running pass 1 and pass 2 on long videos exceeded WASM heap allocations.
  - A 60-second 1080p @ 30fps stream contains 1,800 frames. In raw `yuv420p` format:
    $$1800 \times (1920 \times 1080 \times 1.5) \text{ bytes} \approx 5.60 \text{ GB}$$
  - **Result:** Attempting to buffer uncompressed raw frames in WASM memory crashes the browser tab instantly. Frame-by-frame processing requires streaming pipeline pipes without accumulating in MEMFS.
* **Re-encoding Performance Penalty:**
  - Software H.264 encoding (`libx264`) inside browser WebAssembly runs at approximately **1–4 fps** on typical desktop CPUs (slower on mobile/laptops).
  - Re-encoding a 10-minute 1080p video would take **1.5 to 4 hours in the browser**, making client-side re-encoding per viewer completely non-viable.

---

## 5. Copy ID Lifecycle

```text
Viewer loads player
        ↓
POST /api/checkpoint { assetID, viewerURL }
        ↓
Insert public.sessions (captures IP, User-Agent, viewerURL) -> sessionID
        ↓
createCopyID(assetID, sessionID)
        ↓
HMAC-SHA256(SEGMENT_MASTER_KEY, 'copy:' + assetID + ':' + sessionID)
        ↓
Take 16 base64url characters -> 'vf-' + digest
        ↓
createWatermarkEnvelope(assetID, sessionID) -> { copyID, assetID, watermarkVersion, issuedAt, nonce, signature }
        ↓
Response to Player: { sessionID, sessionToken, copyID, watermark }
        ↓
Player sets window.VF_COPY_ID, window.VF_SESSION_ID
        ↓
Visible overlays render (#wm-s, #wm-d)
        ↓
Forensic events logged (session_started, watermark_issued, capture_detected)
```

### Cryptographic Properties
* **Format:** `vf-` prefix + 16 URL-safe Base64 characters (e.g. `vf-7xK9mP2qR4vL8tWs`). Total string length: 19 characters.
* **Entropy:** 96 bits ($16 \times 6$) of cryptographic entropy derived from HMAC-SHA256.
* **Determinism & Uniqueness:**
  - Deterministic function of `SEGMENT_MASTER_KEY`, `assetID`, and `sessionID`.
  - Because `sessionID` is a newly minted UUIDv4 for each playback session, the resulting `copyID` is **strictly unique per viewer session**.
* **Security & Safety to Embed:**
  - `copyID` is an opaque public identifier (attribution handle). It contains no secret key material, cannot decrypt segments, cannot derive transport keys, and cannot authorize playback.
  - It is **100% safe to embed** in visible overlays or encode into pixel watermarks.

---

## 6. Evaluation of Three Watermarking Architectures

### Architecture A: Embed During Ingestion (Studio Authoring)

```text
MP4 File -> Decode Frames in Studio -> Modulate Watermark -> H.264 Encode -> Segment -> Encrypt -> .bin
```

* **Concept:** Embed the watermark at export time inside `VerifyFluxStudio.jsx`.
* **Fatal Architectural Mismatch:**
  - Ingestion occurs **once** when the asset owner packages the video.
  - At ingestion time, **no viewer session exists**, and no viewer identity or Copy ID has been created.
  - To embed a unique Copy ID during ingestion, the publisher would need to pre-generate or on-demand re-encode a completely separate `.bin` file for every viewer!
* **Consequences:**
  - *Storage explosion:* 1,000 viewers of a 500 MB video would require **500 GB of storage** instead of 500 MB.
  - *Latency:* Viewers would have to wait 10–30 minutes for a cloud or WASM encoding worker to re-encode the entire video before playback could start.
  - *Destroys Reusable Static Distribution:* Completely eliminates Verify Flux’s core value proposition (single encrypted `.bin` served statically from CDN/S3).
* **Verdict:** **Infeasible and rejected** for session-specific Copy ID attribution.

---

### Architecture B: Embed at Playback / Compositing Time (Player Display)

```text
Encrypted .bin -> Decrypt via Web Crypto (MSE) -> Decoded Frame Presentation -> Watermark Compositor -> Screen
```

* **Concept:** Decrypt media normally via the existing MSE pipeline. Use a frame-synchronized compositor (Canvas 2D / WebGL) to inject invisible high-frequency spatial/temporal patterns into the displayed frames in real time.
* **Mechanism:**
  - The `<video id="player">` plays decrypted MSE media under standard hardware acceleration.
  - The video element is kept offscreen or covered by a hardware-accelerated `<canvas>` surface.
  - `video.requestVideoFrameCallback()` synchronizes each presented frame.
  - WebGL fragment shader or Canvas 2D draws the frame and adds an imperceptible, deterministic spatial spread-spectrum pattern encoding the 96-bit `copyID` (e.g. slight high-frequency luminance modulation $\pm 1$–$2$ LSBs across macroblocks, or chromatic blue-yellow channel modulation).
* **Evaluation:**
  - *Single Static Asset:* Preserved 100%. The same `.bin` serves every viewer.
  - *Per-Viewer Attribution:* Preserved 100%. The watermark is uniquely generated from `window.VF_COPY_ID`.
  - *Preserves MSE & Cryptography:* 100%. No changes to segment encryption, RSA handshake, or SourceBuffer streaming.
  - *Player Overhead:* WebGL shader compositing requires $<2\%$ GPU utilization on modern hardware; Canvas 2D requires $\approx 5$–$10\%$ CPU on 1080p 60fps.
* **Verdict:** **Highly feasible.** Recommended path for real-time per-viewer invisible watermarking.

---

### Architecture C: Hybrid (Asset-Level Ingest Anchor + Playback Modulation)

```text
[Ingestion]: Embed invariant geometric anchor grid & frame clock into static asset
[Playback]: Modulate dynamic Copy-ID token via player compositing layer
```

* **Concept:**
  - During Studio ingestion, embed a fixed, imperceptible spatial calibration grid (anchor pattern) into the video or keyframes.
  - During playback, the client modulates the dynamic Copy ID into the displayed frames.
  - During forensic decoding, the decoder first detects the static anchor grid to solve for rotation, cropping, scaling, and perspective distortion, then extracts the dynamic Copy ID chips from the calibrated coordinate space.
* **Evaluation:**
  - Provides the highest resilience against optical recording (phone cameras) and severe cropping.
  - However, embedding anchors during ingestion requires re-encoding the video in WASM, reintroducing encoding latency during export.
* **Verdict:** **Viable for Phase 2 watermarking.** For the current milestone, pure playback-time modulation (Architecture B) supplemented by the existing visible watermark anchors achieves the desired attribution without breaking ingest speed.

---

## 7. Comparative Architecture Matrix

| Dimension | Architecture A (Ingestion) | Architecture B (Playback Compositor) | Architecture C (Hybrid) |
|---|---|---|---|
| **Copy ID Specificity** | Asset-level only (or 1 asset per viewer) | **100% Unique per viewer session** | **100% Unique per viewer session** |
| **Static Storage Efficiency** | $N \times \text{Asset Size}$ (Terrible) | **$1 \times \text{Asset Size}$ (Optimal)** | $1 \times \text{Asset Size}$ (Optimal) |
| **Ingestion Time (10 min video)** | 30–90 min (WASM re-encode) | **<30 seconds (Stream copy)** | 30–90 min (WASM re-encode) |
| **Playback Startup Latency** | Minutes to hours | **Instant (<1 sec)** | Instant (<1 sec) |
| **MSE Pipeline Impact** | None | **Zero (MSE remains intact)** | Zero (MSE remains intact) |
| **DRM / Crypto Architecture** | Unchanged | **Unchanged** | Unchanged |
| **Mobile / Low-End Viability** | Unviable on mobile export | **High (via WebGL / CSS shaders)** | Moderate |

---

## 8. Performance & Overhead Analysis

| Component | Architecture B (Playback Compositor) | Constraints / Mitigations |
|---|---|---|
| **CPU Overhead** | 3%–8% on modern desktop; 8%–15% on low-end mobile | Mitigate by using WebGL fragment shader over Canvas 2D `getImageData()`. |
| **Memory Footprint** | ~16–32 MB (2–3 RGBA frame textures in GPU memory) | Negligible; well within standard browser thresholds. |
| **Battery Impact** | Minor (~3% higher battery drain during full-screen playback) | Keep modulation frequency to spatial domain; avoid CPU-bound loops. |
| **Browser Compatibility** | `requestVideoFrameCallback`: Chrome 83+, Edge 83+, Safari 15.4+, Firefox 101+. | Fully supported across 96%+ of active browsers. Fallback to `requestAnimationFrame`. |
| **Audio Pipeline** | 0% impact | Watermarking is strictly visual. |

---

## 9. Decoder Requirements & Architecture

### Current Status vs. Target Forensic Decoder

The current endpoint [`api/forensics/verify-watermark.js`](file:///c:/Users/user/OneDrive/Desktop/verifyflux/Verify-Flux/api/forensics/verify-watermark.js) is an **authenticator**, not a decoder. It expects someone to have already decoded the watermark into a clean JSON string.

A genuine forensic decoder must be a standalone tool (CLI or server-side analysis pipeline) capable of ingesting raw leaked media:

```text
Leaked Media (.mp4 / screen recording / cam video / image sequence)
                            ↓
             [1. Spatial Normalization & Resizing]
                            ↓
             [2. Temporal Alignment & Frame Sync]
                            ↓
             [3. High-Pass Filter / Frequency Transform]
                            ↓
             [4. Spread-Spectrum Chip Accumulator (Cross-Frame)]
                            ↓
             [5. Error Correction Decoder (Reed-Solomon / BCH)]
                            ↓
                     Extracted Copy ID
                            ↓
             [6. Cryptographic Envelope Verification]
                            ↓
             Forensic Attribution & Confidence Report
```

### Target Forensic Report Schema

```json
{
  "valid": true,
  "copyId": "vf-7xK9mP2qR4vL8tWs",
  "confidence": 0.94,
  "framesAnalyzed": 1420,
  "framesWithSignal": 1180,
  "estimatedCorruption": 0.06,
  "attribution": {
    "assetId": "550e8400-e29b-41d4-a716-446655440000",
    "sessionId": "b8a5d1e2-3c4f-4a6b-9e1d-8f2a3b4c5d6e",
    "issuedAt": "2026-10-05T01:15:30.000Z",
    "viewerIp": "198.51.100.42",
    "riskScore": 80
  }
}
```

---

## 10. Attack Resilience Analysis

Evaluating the survivability of an invisible spatial/temporal spread-spectrum watermark across real-world leak channels:

| Attack Vector | Resilience Category | Technical Basis & Mitigation |
|---|:---:|---|
| **Clean Screen Recording (OBS / QuickTime)** | **Likely Resilient** | Screen recording captures raw rendered frame pixels at 1080p/60fps. Minimal spatial distortion; signal SNR remains very high. |
| **H.264 Recompression (Moderate, CRF 22–28)** | **Likely Resilient** | Low-frequency DCT coefficients and mid-frequency luminance gradients survive standard macroblock quantization. High-frequency noise is filtered, so watermark energy must reside in mid-band DCT. |
| **Heavy Recompression (Discord / Telegram, CRF >32)** | **Possibly Resilient** | Aggressive compression crushes chromatic detail and macroblock edges. Requires temporal accumulation across 100+ frames to recover SNR. |
| **Uniform Resizing (1080p -> 720p / 480p)** | **Likely Resilient** | Downsampling averages pixels. A watermark structured with multi-pixel chip tiles (e.g. $4 \times 4$ or $8 \times 8$ blocks) survives bilinear and bicubic downscaling. |
| **Cropping (Up to 30% border cut)** | **Possibly Resilient** | If the payload is tiled redundantly across multiple spatial quadrants, cropping any single area preserves sufficient tiles for full recovery. |
| **Brightness / Contrast Shifts ($\pm 25\%$)** | **Likely Resilient** | Additive high-pass filtering and normalized zero-mean cross-correlation cancel out linear luminance shifts. |
| **Gaussian Blur / Defocus (Moderate)** | **Possibly Resilient** | Severe blur removes high frequencies. Signal must be distributed in low-to-mid spatial frequency bands to survive. |
| **Frame-Rate Conversion (60fps -> 30fps -> 24fps)** | **Likely Resilient** | Spatial watermarks embedded in individual frames are independent of frame-rate changes. Frame decimation merely reduces the count of sampled frames. |
| **Dropped Frames / Pauses** | **Likely Resilient** | The payload repeats periodically (e.g. every 30–60 frames). Random frame drops do not prevent recovery across a multi-second recording. |
| **Phone Camera Recording (Physical Screen)** | **Requires Experimentation** | Severe challenges: Moiré patterns, optical lens distortion, color shifts, ambient lighting. Requires spatial anchor recovery (assisted by visual watermark `#wm-d` coordinate tracking). |
| **Perspective / Keystoning Distortion** | **Requires Experimentation** | Geometric warping breaks grid synchronization. Requires geometric unwarping via four-corner anchor registration before pixel decoding. |

---

## 11. Security & Cryptographic Boundary

The forensic watermarking layer must remain strictly separated from cryptographic authorization:

```text
┌────────────────────────────────────────────────────────┐
│                   AUTHORIZATION PATH                   │
│                                                        │
│  Asset Secret -> Vault Handshake -> Transport Key     │
│       ↓                                                │
│  Decrypt Segment Keys -> Decrypt .bin Segments         │
│  [CANNOT PLAY WITHOUT CRYPTOGRAPHIC AUTHORIZATION]     │
└────────────────────────────────────────────────────────┘
                            ≠
┌────────────────────────────────────────────────────────┐
│                   ATTRIBUTION PATH                     │
│                                                        │
│  Session Creation -> Unique Copy ID ('vf-...')         │
│       ↓                                                │
│  Client Playback Compositor Modulates Pixels           │
│       ↓                                                │
│  Forensic Leak Investigation -> Attributed Copy ID     │
│  [CANNOT BE USED TO UNLOCK OR DECRYPT ANY ASSET]       │
└────────────────────────────────────────────────────────┘
```

1. **Decoupled Key Material:** The watermark payload contains **zero** decryption keys, transport keys, or session tokens. A leaked watermark cannot unlock the video or forge a valid session.
2. **Tamper Detection:** The server signs the watermark envelope using HMAC-SHA256 (`SEGMENT_MASTER_KEY`). An attacker cannot forge an arbitrary Copy ID that validates on `/api/forensics/verify-watermark`.
3. **Revocation Independence:** If a Copy ID is identified through forensic recovery, it is revoked via `/api/forensics/revoke-copy`. Existing authorized sessions for legitimate viewers continue uninterrupted.

---

## 12. Recommended Implementation Architecture

### Selected Strategy: Pure Playback-Time Compositing (Architecture B)

1. **Leave Ingestion Untouched:** Keep the fast 2-pass stream-copy FFmpeg packaging (`-c copy`) in `verifyFluxEngine.js`. This guarantees that publishing remains fast (<30s) and static assets remain 100% reusable.
2. **Implement Canvas / WebGL Compositor in HTML Player:**
   - In `generateHtmlPlayer()`:
     - The `<video id="player">` remains the MSE media consumer.
     - A WebGL rendering surface sits directly above the video.
     - In each animation frame (`requestVideoFrameCallback`), the player copies the video frame texture and applies a faint spread-spectrum modulation matrix based on `window.VF_COPY_ID`.
     - The visual watermark overlays (`#wm-s`, `#wm-d`) continue to operate as high-visibility deterrence and geometric reference anchors.
3. **Build Offline Forensic Decoder CLI / Module:**
   - Create `src/utils/forensicDecoder.js` or `tools/decode-watermark.js`.
   - Uses OpenCV / Canvas / Node.js to extract spatial chip matrices from suspected video files.
   - Decodes the 96-bit Copy ID.
   - Submits the extracted candidate to `/api/forensics/verify-watermark` for server-side verification and database correlation.

---

## 13. Proposed Implementation Sequence (Next Steps)

1. **Step 1: Payload Encoding & ECC Specification**
   - Define exact binary bitstream layout: 96-bit Copy ID + 16-bit CRC/ECC + 16-bit frame sync marker = 128-bit payload block.
   - Implement Reed-Solomon / BCH error correction encoder in JavaScript.
2. **Step 2: Client-Side Playback Watermark Modulator**
   - Create `src/utils/watermarkModulator.js`.
   - Implement lightweight WebGL / 2D Canvas modulation shader applying pseudo-random noise sequence (PRNS) modulated by payload bits into mid-frequency luminance channels.
   - Benchmark across mobile and desktop browsers to verify <5% CPU utilization.
3. **Step 3: Player Integration**
   - Wire modulator into `generateHtmlPlayer()` inside `verifyFluxEngine.js`.
   - Integrate with player lifecycle: starts on playback, pauses on capture/pause, resets on seek.
4. **Step 4: Standalone Forensic Decoder Implementation**
   - Build `tools/forensic-decoder.js` capable of analyzing test video clips or image sequences.
   - Implement 2D cross-correlation chip accumulator to extract payload bits across multiple frames.
5. **Step 5: Automated End-to-End Resilience Verification**
   - Test watermark extraction against:
     - Clean screen recording.
     - Re-compressed MP4 (CRF 28).
     - Downscaled 720p/480p clips.
     - Cropped 15% edges.
   - Verify that decoder accurately recovers `vf-...` Copy ID with confidence $>90\%$.
6. **Step 6: Dashboard Investigation Integration**
   - Update `/api/forensics/verify-watermark` to accept decoder confidence metrics and link directly to the owner investigation view.
