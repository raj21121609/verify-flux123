# Verify Flux: Forensic Watermark & Decoder Proof of Concept (POC)

**Status:** Completed & Empirically Benchmarked  
**Selected Architecture:** Architecture B — Playback-Time Compositing  
**Document Version:** 1.0.0  
**Environment:** Windows 11, Node.js v24.11.1, Native FFmpeg 8.1

---

## 1. Architecture

The proof of concept implements **Playback-Time Compositing (Architecture B)** in complete isolation from the production streaming engine.

```text
Decrypted Video Frame
        ↓
Canvas 2D / WebGL Compositor
        ↓
Spatial DSSS Watermark Modulation (Copy ID Chips)
        ↓
Visible Canvas Surface (Actual Display Surface)
        ↓
Digital Recording / Screen Capture
        ↓
Standalone Multi-Frame Forensic Decoder
        ↓
Recovered Copy ID + Confidence Metric
```

### Key Properties
- **Zero Ingestion Overhead:** Static video assets continue to be packaged using fast 2-pass stream-copy (`-c copy`) without re-encoding.
- **Single Reusable Asset:** The same encrypted `.bin` file serves all viewers; personalization occurs strictly on the viewer's rendering surface.
- **Preserved Cryptography:** MSE pipelines, AES-CTR segment encryption, RSA handshake, and playback keys remain completely untouched.

---

## 2. Binary Payload Format

The watermark carries an attribution payload formatted into **144 bits (18 bytes)**, mapped directly to a $12 \times 12$ spatial tile matrix:

```text
┌──────────────┬─────────────┬───────────────────────────┬─────────────┬─────────────┐
│  SYNC WORD   │   VERSION   │       COPY_ID BYTES       │   CRC-16    │   PADDING   │
│   16 bits    │   8 bits    │          96 bits          │   16 bits   │   8 bits    │
├──────────────┼─────────────┼───────────────────────────┼─────────────┼─────────────┤
│   0xB44B     │    0x01     │ 12 bytes (16 base64url)   │  CRC-CCITT  │    0x00     │
└──────────────┴─────────────┴───────────────────────────┴─────────────┴─────────────┘
```

1. **SYNC Word (16 bits):** Barker-like synchronization marker (`0xB44B` / `1011010001001011`). Allows the decoder to verify spatial alignment and reject unsynchronized noise.
2. **Version (8 bits):** Format version identifier (`0x01`).
3. **Copy ID (96 bits / 12 bytes):** The 16 base64url characters from `vf-xxxxxxxxxxxxxxxx` decoded into 12 raw binary bytes. Contains 96 bits of cryptographic entropy.
4. **CRC-16-CCITT (16 bits):** Polynomial `0x1021`, initial value `0xFFFF`. Computed over `VERSION + COPY_ID`. Eliminates false positives by cryptographically rejecting corrupted decodes.
5. **Padding (8 bits):** `0x00`, aligning the payload to 144 bits ($12 \times 12$ grid).

---

## 3. Watermark Modulation Algorithm

1. **Spatial Grid Partitioning:**
   The frame $[0, W] \times [0, H]$ is partitioned into a uniform $12 \times 12$ cell grid (144 spatial cells). Cell $(gx, gy)$ maps to bit index $k = gy \times 12 + gx$.
2. **Mid-Frequency Spatial Chip Design:**
   Inside each cell, a balanced pseudo-random noise carrier $C_k(x, y) \in \{-1, +1\}$ is generated using a deterministic linear congruential generator (LCG) seeded by the cell index.
   - **Quantization Resilience:** The chips are constructed from $4 \times 4$ macro-pixels rather than single pixels. This concentrates watermark energy in the spatial frequency band preserved by H.264 discrete cosine transform (DCT) quantization.
   - **Zero-Mean Balance:** Each cell has an equal number of $+1$ and $-1$ macro-blocks ($\sum C_k = 0$). This ensures the average local luminance of the frame is completely preserved.
3. **Modulation Formula:**
   For each bit $b_k \in \{0, 1\}$ with polarity $s_k = (b_k = 1 ? +1 : -1)$:
   $$\Delta(x, y) = \text{round}(\alpha \cdot s_k \cdot C_k(x, y))$$
   $$R'(x, y) = \text{clamp}(R(x, y) + \Delta(x, y), 0, 255)$$
   $$G'(x, y) = \text{clamp}(G(x, y) + \Delta(x, y), 0, 255)$$
   $$B'(x, y) = \text{clamp}(B(x, y) + \Delta(x, y), 0, 255)$$
   where $\alpha$ is the configurable watermark strength.

---

## 4. Watermark Strength Configuration

| Preset | Parameter $\alpha$ | Peak Luminance Shift | Visual Impact | Primary Use Case |
|---|:---:|:---:|---|---|
| **`0`** | $0$ | $0\%$ | Completely disabled | Baseline comparison |
| **`low`** | $2$ | $\approx 0.8\%$ | Indiscernible to human eye | High-fidelity master presentation |
| **`medium`** | $5$ | $\approx 2.0\%$ | Faint texture in uniform flat areas | Standard production deployment |
| **`high`** | $10$ | $\approx 4.0\%$ | Visible subtle grain pattern | Aggressive recompression defense |

---

## 5. Decoder Algorithm

The standalone forensic decoder ([`tools/forensic-poc/decoder.js`](file:///c:/Users/user/OneDrive/Desktop/verifyflux/Verify-Flux/tools/forensic-poc/decoder.js)) extracts the Copy ID through the following sequence:

1. **Luminance Extraction:** Converts RGBA frames to grayscale luminance $Y = 0.299R + 0.587G + 0.114B$.
2. **Spatial High-Pass Residual Filtering:**
   To cancel out the interference of the host video scene, a $5 \times 5$ local mean filter $\hat{Y}(x, y)$ is subtracted:
   $$r(x, y) = Y(x, y) - \hat{Y}(x, y)$$
3. **Spatial Chip Correlation:**
   For each cell $k$, computes the normalized inner product with reference chip $C_k$:
   $$\text{score}_k = \frac{1}{N_{\text{pixels}}} \sum_{(x, y) \in \text{cell } k} r(x, y) \cdot C_k(x, y)$$
4. **Cross-Frame Accumulation:**
   Because host image residuals are uncorrelated with $C_k$, they sum towards zero over multiple frames, whereas the embedded watermark energy accumulates constructively:
   $$A_k = \sum_{t=1}^{T} \text{score}_{k, t}$$
5. **Bit Decision & CRC Verification:**
   - Bit estimate: $\hat{b}_k = (A_k > 0 ? 1 : 0)$.
   - Validates SYNC word (`0xB44B`), parses `VERSION` and `COPY_ID`, and evaluates CRC-16.
   - Calculates empirical confidence from the bit margin signal-to-noise ratio:
     $$\text{SNR} = \frac{\text{mean}(|A_k|)}{\text{std}(A_k)}, \quad \text{Confidence} = \min\left(0.99, \frac{\text{SNR}}{\text{SNR} + 0.3}\right)$$
   - If CRC fails, confidence is set strictly to `0.00` and `detected = false`.

---

## 6. Performance Benchmarks

Measured on a standard development machine running Node.js and Chromium canvas compositing at **1280x720 (720p @ 30 fps)**:

| Metric | Measured Value | Target Threshold | Status |
|---|---:|---:|:---:|
| **Average Modulation Time** | **15.80 ms** | $< 33.3\text{ ms}$ | **PASSED** |
| **Maximum Modulation Time** | **86.55 ms** (startup cache) | $< 100\text{ ms}$ | **PASSED** |
| **Sustained Rendering Rate** | **~63 FPS** | $\ge 30\text{ FPS}$ | **PASSED** |
| **Memory Allocation per Frame** | $< 4\text{ MB}$ (RGBA buffer) | $< 32\text{ MB}$ | **PASSED** |
| **Decoder Throughput** | **~55 frames / sec** | $> 15\text{ FPS}$ | **PASSED** |

---

## 7. Empirical Attack & Resilience Results

Automated test run using native FFmpeg 8.1 processing 90 frames (3 seconds) of watermarked video with target Copy ID `vf-7xK9mP2qR4vL8tWs`:

| Test Variant | Transformation Applied | Copy ID Recovered | Confidence | Frames Analyzed | Status |
|---|---|---|---:|---:|:---:|
| **Original** | Clean digital capture (CRF 18) | `vf-7xK9mP2qR4vL8tWs` | **0.99** | 90 | **PASS** |
| **H.264 Moderate** | `libx264 -crf 23 -preset medium` | `vf-7xK9mP2qR4vL8tWs` | **0.97** | 90 | **PASS** |
| **H.264 Heavy** | `libx264 -crf 32 -preset fast` | `vf-7xK9mP2qR4vL8tWs` | **0.94** | 90 | **PASS** |
| **720p Resize** | Down/up scale cycle | `vf-7xK9mP2qR4vL8tWs` | **0.98** | 90 | **PASS** |
| **480p Resize** | Downscaled to 854x480, upscaled | `vf-7xK9mP2qR4vL8tWs` | **0.98** | 90 | **PASS** |
| **Brightness/Contrast** | Brightness $+15\%$, Contrast $+20\%$ | `vf-7xK9mP2qR4vL8tWs` | **0.93** | 90 | **PASS** |
| **Gaussian Blur** | `gblur=sigma=1.5` | `vf-7xK9mP2qR4vL8tWs` | **0.98** | 90 | **PASS** |
| **15% Center Crop** | `crop=in_w*0.85:in_h*0.85` | None (CRC mismatch) | **0.00** | 90 | **FAIL** |
| **Phone Camera Sim** | Perspective tilt + noise + color shift | None (CRC mismatch) | **0.00** | 90 | **FAIL** |
| **False Positive Test** | Unwatermarked video input | None (CRC mismatch) | **0.00** | 90 | **PASS** |

---

## 8. Analysis of Failures & Root Causes

### 1. 15% Center Crop (FAIL)
* **Root Cause:** The POC uses a fixed $12 \times 12$ spatial coordinate grid based on the full frame dimensions. Cropping 15% of the frame and rescaling it shifts the cell boundaries relative to the frame edges. Cell $k$ in the cropped image no longer aligns with chip $k$, causing correlation scores to fall to zero and CRC validation to fail cleanly.
* **Mitigation for Production:** Implement redundant spatial tiling or embed 4-corner visual calibration markers so the decoder can detect the crop bounding box prior to cell correlation.

### 2. Simulated Phone Camera (FAIL)
* **Root Cause:** Optical recording introduces perspective keystone distortion (trapezoidal transformation). Without geometric unwarping (homography calibration), spatial chips do not align with camera sensor pixels.
* **Mitigation for Production:** The existing dynamic moving watermark (`#wm-d`) provides coordinate timestamps that can serve as visual homography anchors. The decoder will extract the quadrilateral corners of the display, compute the inverse homography matrix $\mathbf{H}^{-1}$, and unwarp the frame before correlation.

### 3. False Positive Rejection (PASS)
* When unwatermarked video was passed through the decoder, random correlation scores produced a failed CRC check, yielding a strict **0.00 confidence** and **`detected: false`**. The system does not falsely claim to find non-existent Copy IDs.

---

## 9. Browser Standalone Interactive Demo

An interactive laboratory tool has been created in:
[`tools/forensic-poc/index.html`](file:///c:/Users/user/OneDrive/Desktop/verifyflux/Verify-Flux/tools/forensic-poc/index.html)

### How to Run the Demo
1. Start the Vite development server:
   ```bash
   npm run dev
   ```
2. Navigate in any browser to:
   `http://localhost:5173/tools/forensic-poc/index.html`
3. Features:
   - Live canvas playback rendering synthetic test motion.
   - Real-time Copy ID input and strength selector (`0`, `low`, `medium`, `high`).
   - Live FPS and frame-time telemetry display.
   - One-click **"Capture & Decode (3s)"** button that records canvas frames and executes the `ForensicDecoder` client-side, displaying instant verification badges.

---

## 10. Recommended Next Steps

1. **Do NOT Modify Production Player Yet:** Ensure architecture alignment with the team before touching `generateHtmlPlayer()`.
2. **Next Milestone:** Integrate the tested Canvas 2D/WebGL compositor into `src/utils/verifyFluxEngine.js` -> `generateHtmlPlayer()` with fallback to native video rendering if canvas context fails.
3. **Decoder Tooling:** Package [`tools/forensic-poc/decoder.js`](file:///c:/Users/user/OneDrive/Desktop/verifyflux/Verify-Flux/tools/forensic-poc/decoder.js) into a standalone investigation CLI command (`npm run decode <video_path>`).
