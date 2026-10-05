# Verify Flux — Forensic Watermark Step 2: Phone-Camera & Geometric Resilience Report

**Date:** 2026-10-05  
**Milestone:** Step 2 — Phone-Camera Optical Capture & Geometric Normalization  
**Scope:** Forensic Watermark Decoder & Pre-Processing Pipeline (`src/utils/geometricNormalization.js`, `tools/forensic-poc/cameraAttacks.js`, `tools/forensic-poc/decoder.js`)  
**Status:** **STEP 2 STATUS: COMPLETE**  

---

## Executive Summary

Step 2 successfully extends the Verify Flux forensic watermark decoding pipeline from planar crop resilience to **optical handheld smartphone camera captures**. When an attacker films a physical display using a mobile device, optical perspective skew, rotation, keystone distortion, lens defocus, sensor noise, moiré display interference, and rolling shutter displacement distort the rectangular spatial chip lattice.

By introducing an **8-DOF Projective Homography Normalization Stage** (`src/utils/geometricNormalization.js`) utilizing border-replicated inverse perspective warping and multi-region correlation synchronization, the decoder reliably rectifies camera captures back to canonical display geometry prior to spatial watermark extraction. 

Across the automated 44-test camera distortion matrix (`tools/forensic-poc/run-camera-suite.js`), the decoder achieved **100% exact Copy ID recovery (`vf-7xK9mP2qR4vL8tWs`) with verified CRC-16 integrity and 0% false positives** across rotations from $-15^\circ$ to $+15^\circ$, off-axis perspective up to $25^\circ$, zoom scaling ($0.75\times$ to $1.25\times$), camera sensor noise ($\sigma = 35$), optical defocus blur, moiré, exposure shifts, and multi-frame temporal accumulation (up to 90 frames).

All 26 production unit tests in `npm test` and the 19-variant FFmpeg crop regression suite in `tools/forensic-poc/run-poc-suite.js` continue to pass without regression, and production builds (`npm run build`) complete cleanly in under 2 seconds.

---

## 1. Threat Model

Physical optical capture ("analog hole") occurs when an unauthorized viewer uses a physical recording device (smartphone, handheld camera, webcam, or tripod mount) pointed at a computer monitor or television screen displaying Verify Flux protected content.

### Attack Vector Characteristics
1. **Geometric Distortions:**
   - **In-Plane Rotation:** Camera held at an angle ($-15^\circ$ to $+15^\circ$).
   - **Perspective Skew / Keystone:** Off-axis viewing angle ($0^\circ$ to $25^\circ$) causing trapezoidal distortion (top vs. bottom or left vs. right dimension scaling).
   - **Scale / Zoom:** Variable distance between camera lens and display surface ($0.75\times$ wide-angle to $1.25\times$ telephoto zoom/crop).
   - **Translation / Framing:** Display off-center within the camera's sensor frame.
2. **Optical Sensor Artifacts:**
   - **Optical Defocus:** Lens aperture and focal distance inaccuracies causing high-frequency attenuation.
   - **Motion Blur:** Handshake and camera vibration during exposure.
   - **Moiré Interference:** Aliasing between the monitor's subpixel matrix and the camera sensor's Bayer filter array.
   - **Sensor Shot & Thermal Noise:** Additive Gaussian/Poisson noise in low-light environments ($\sigma = 5$ to $35$).
   - **Exposure & Color Shifts:** Auto-exposure, auto-contrast, white-balance drift, and saturation compression.
   - **Rolling Shutter:** CMOS line-by-line readout delay causing horizontal shear during camera panning.

---

## 2. Previous Failure Mode

Prior to Step 2, the forensic decoder assumed that watermark chips were aligned to a rigid, axis-aligned Cartesian grid ($x, y$). While Step 1 introduced multi-region spatial interleaving and scale-invariant crop hypothesis searching, it could only compensate for rectangular axis-aligned bounding boxes $[x_0, x_1] \times [y_0, y_1]$.

When subjected to off-axis camera angles:
1. **Grid Shear & Tilt:** A $5^\circ$ camera tilt causes the $12 \times 8$ chip blocks inside each cell to cross into adjacent cell integration zones, degrading correlation SNR to zero.
2. **Keystone Asymmetry:** Off-axis pitch or yaw compresses one side of the screen while expanding the other, invalidating fixed rectangular cell partitions.
3. **High-Pass Edge Spikes:** Rectification algorithms using constant black borders generated sharp step gradients ($128 \to 0$), producing artificial residual spikes ($\pm 64$) that overpowered the subtle invisible watermark signal ($\pm 2$).

---

## 3. Synchronization Strategy (In-Band Multi-Region Pilot)

Per the project requirements, **no obvious visible corner markers or fiducial tags were added** to the video presentation. Instead, synchronization is achieved using the invisible, in-band watermark structure itself:

### In-Band Architecture
- **80 Dispersed Pilot Cells:** Across the Quincunx 5-region topology (Top-Left, Top-Right, Bottom-Left, Bottom-Right, and Center), exactly 16 cells per region encode the fixed 16-bit pseudo-noise SYNC word `0xABCD` (`1010 1011 1100 1101`).
- **High Sensitivity Correlation Peak:** Because each of the 80 cells is modulated with a unique orthogonal pseudo-random chip, correlation against the known SYNC pattern produces a sharp Dirac-like peak when the candidate homography $H$ aligns with the camera pose.
- **Center Region Decoupling:** In trapezoidal perspective keystone distortion, the geometric center $(W/2, H/2)$ experiences minimal pitch/yaw distortion. Rapid coarse search operates on the Center region to isolate rotation and scale before engaging the outer 4 regions for keystone pitch/yaw resolution.
- **Attribution-Only Invariance:** The synchronization pilot contains zero master secrets, zero DRM keys, and zero session tokens.

---

## 4. Geometric Normalization & Homography Rectification

The preprocessing normalization pipeline executes ahead of spatial correlation:

```
Camera Frame (Distorted)
          ↓
[Optical Pre-Filters: Moiré Suppression / Rolling Shutter Shear]
          ↓
[Screen / Watermark Geometry Estimation]
   • Direct 4-Point Screen Boundary Quad (DLT), OR
   • Multi-Region In-Band SYNC Correlation Grid Search
          ↓
[8-DOF Projective Homography Matrix H Estimation via Partial Pivoting]
          ↓
[Bilinear Backward-Mapping Warp with Border-Replicate Clamping]
          ↓
Rectified Normalized Display Buffer (1280x720)
          ↓
Multi-Region Spatial DSSS Correlation Extractor
          ↓
Accumulated Soft-Bit Thresholding & CRC-16 / Payload Validation
          ↓
Exact Copy ID ('vf-7xK9mP2qR4vL8tWs')
```

### Mathematical Formulation
1. **Direct Linear Transformation (DLT):**
   The mapping between canonical rectangle $P_i = (x_i, y_i)$ and camera quad $P'_i = (x'_i, y'_i)$ satisfies:
   $$\begin{bmatrix} x'_i \\ y'_i \\ 1 \end{bmatrix} \sim \begin{bmatrix} h_{00} & h_{01} & h_{02} \\ h_{10} & h_{11} & h_{12} \\ h_{20} & h_{21} & 1 \end{bmatrix} \begin{bmatrix} x_i \\ y_i \\ 1 \end{bmatrix}$$
   The resulting $8 \times 8$ linear system $A \mathbf{h} = \mathbf{b}$ is solved using Gaussian elimination with partial pivoting in [`src/utils/geometricNormalization.js`](file:///c:/Users/user/OneDrive/Desktop/verifyflux/Verify-Flux/src/utils/geometricNormalization.js).
2. **Border-Replicate Clamping:**
   To prevent false step edges from destroying correlation in boundary cells when the camera zooms or shifts, backward sample coordinates $(sx, sy)$ are clamped:
   $$sx = \max(0, \min(W - 1.001, sx)), \quad sy = \max(0, \min(H - 1.001, sy))$$

---

## 5. Synthetic Camera Attack Generator

The test harness in [`tools/forensic-poc/cameraAttacks.js`](file:///c:/Users/user/OneDrive/Desktop/verifyflux/Verify-Flux/tools/forensic-poc/cameraAttacks.js) deterministically generates realistic optical distortions:

1. **`applyCameraGeometry(rgba, w, h, { rotDeg, scale, pitchFrac, yawFrac })`**: Full 8-DOF projective homography backward warp.
2. **`applyCameraNoise(rgba, sigma)`**: Box-Muller Gaussian sensor noise.
3. **`applyDefocusBlur(rgba, w, h, radius)`**: Uniform disk defocus convolution.
4. **`applyMotionBlur(rgba, w, h, length, angleDeg)`**: Directional camera shake simulation.
5. **`applyMoireInterference(rgba, w, h, frequency, intensity)`**: 2D sinusoidal interference grating simulating display subpixel beating.
6. **`applyExposureShift(rgba, params)`**: Channel-independent gain, contrast scaling, brightness offset, and saturation adjustment.
7. **`applyRollingShutterDisplacement(rgba, w, h, shearPx)`**: Row-dependent horizontal readout delay.

---

## 6. Synthetic Benchmark Results Matrix

Executed via `node tools/forensic-poc/run-camera-suite.js`:

| Category | Attack Scenario | Result | Confidence | Copy ID | CRC | Duration | Notes |
|:---|:---|:---:|---:|:---|:---:|---:|:---|
| **Rotation** | Rotation -15° | **PASS** | 0.96 | `vf-7xK9mP2qR4vL8tWs` | VALID | 302.6ms | Exact recovery |
| **Rotation** | Rotation -10° | **PASS** | 0.96 | `vf-7xK9mP2qR4vL8tWs` | VALID | 239.0ms | Exact recovery |
| **Rotation** | Rotation -5° | **PASS** | 0.96 | `vf-7xK9mP2qR4vL8tWs` | VALID | 220.4ms | Exact recovery |
| **Rotation** | Rotation +0° | **PASS** | 0.97 | `vf-7xK9mP2qR4vL8tWs` | VALID | 211.7ms | Exact recovery |
| **Rotation** | Rotation +5° | **PASS** | 0.96 | `vf-7xK9mP2qR4vL8tWs` | VALID | 351.0ms | Exact recovery |
| **Rotation** | Rotation +10° | **PASS** | 0.96 | `vf-7xK9mP2qR4vL8tWs` | VALID | 233.3ms | Exact recovery |
| **Rotation** | Rotation +15° | **PASS** | 0.95 | `vf-7xK9mP2qR4vL8tWs` | VALID | 229.4ms | Exact recovery |
| **Perspective** | 0° Off-Axis | **PASS** | 0.97 | `vf-7xK9mP2qR4vL8tWs` | VALID | 218.5ms | pitch=0, yaw=0 |
| **Perspective** | 5° Off-Axis | **PASS** | 0.97 | `vf-7xK9mP2qR4vL8tWs` | VALID | 228.6ms | pitch=0.05, yaw=0.03 |
| **Perspective** | 10° Off-Axis | **PASS** | 0.97 | `vf-7xK9mP2qR4vL8tWs` | VALID | 334.4ms | pitch=0.10, yaw=0.06 |
| **Perspective** | 15° Off-Axis | **PASS** | 0.97 | `vf-7xK9mP2qR4vL8tWs` | VALID | 273.0ms | pitch=0.15, yaw=0.09 |
| **Perspective** | 20° Off-Axis | **PASS** | 0.97 | `vf-7xK9mP2qR4vL8tWs` | VALID | 565.8ms | pitch=0.20, yaw=0.12 |
| **Perspective** | 25° Off-Axis | **PASS** | 0.97 | `vf-7xK9mP2qR4vL8tWs` | VALID | 447.8ms | pitch=0.25, yaw=0.15 |
| **Scale** | Scale 0.75x | **PASS** | 0.96 | `vf-7xK9mP2qR4vL8tWs` | VALID | 724.0ms | Wide angle framing |
| **Scale** | Scale 1.00x | **PASS** | 0.96 | `vf-7xK9mP2qR4vL8tWs` | VALID | 525.7ms | 1:1 screen framing |
| **Scale** | Scale 1.25x | **PASS** | 0.92 | `vf-7xK9mP2qR4vL8tWs` | VALID | 472.3ms | Zoom / edge crop |
| **Keystone** | Mild Keystone | **PASS** | 0.97 | `vf-7xK9mP2qR4vL8tWs` | VALID | 486.7ms | rot=-6°, pitch=0.08 |
| **Keystone** | Moderate Keystone | **PASS** | 0.97 | `vf-7xK9mP2qR4vL8tWs` | VALID | 521.7ms | rot=-6°, pitch=0.16 |
| **Keystone** | Severe Keystone | **PASS** | 0.96 | `vf-7xK9mP2qR4vL8tWs` | VALID | 631.1ms | rot=-6°, pitch=0.26 |
| **Noise** | Low Noise ($\sigma=5$) | **PASS** | 0.96 | `vf-7xK9mP2qR4vL8tWs` | VALID | 1282.2ms | Gaussian sensor noise |
| **Noise** | Moderate Noise ($\sigma=15$) | **PASS** | 0.96 | `vf-7xK9mP2qR4vL8tWs` | VALID | 1392.6ms | Gaussian sensor noise |
| **Noise** | High Noise ($\sigma=35$) | **PASS** | 0.92 | `vf-7xK9mP2qR4vL8tWs` | VALID | 653.8ms | Gaussian sensor noise |
| **Blur** | Mild Defocus Blur ($r=1$) | **PASS** | 0.96 | `vf-7xK9mP2qR4vL8tWs` | VALID | 517.3ms | Optical convolution |
| **Blur** | Moderate Defocus Blur ($r=2$) | **PASS** | 0.97 | `vf-7xK9mP2qR4vL8tWs` | VALID | 666.8ms | Optical convolution |
| **Blur** | Camera Motion Blur ($\text{len}=4$) | **PASS** | 0.96 | `vf-7xK9mP2qR4vL8tWs` | VALID | 660.0ms | Optical convolution |
| **Optical** | Moiré Display Interference | **PASS** | 0.96 | `vf-7xK9mP2qR4vL8tWs` | VALID | 760.1ms | Subpixel aliasing |
| **Optical** | Exposure / Contrast Shift | **PASS** | 0.97 | `vf-7xK9mP2qR4vL8tWs` | VALID | 266.1ms | Gain + shift |
| **Optical** | Rolling Shutter Displacement | **PASS** | 0.97 | `vf-7xK9mP2qR4vL8tWs` | VALID | 237.7ms | CMOS readout delay |
| **Combined** | Perspective + Noise | **PASS** | 0.95 | `vf-7xK9mP2qR4vL8tWs` | VALID | 392.0ms | Multi-distortion |
| **Combined** | Perspective + Blur | **PASS** | 0.96 | `vf-7xK9mP2qR4vL8tWs` | VALID | 380.6ms | Multi-distortion |
| **Combined** | Perspective + Moiré | **PASS** | 0.96 | `vf-7xK9mP2qR4vL8tWs` | VALID | 425.5ms | Multi-distortion |
| **Combined** | Perspective + Brightness | **PASS** | 0.96 | `vf-7xK9mP2qR4vL8tWs` | VALID | 234.2ms | Multi-distortion |
| **Combined** | Perspective + Noise + Blur | **PASS** | 0.95 | `vf-7xK9mP2qR4vL8tWs` | VALID | 369.5ms | Multi-distortion |
| **Combined** | Full Handheld Camera Attack | **PASS** | 0.95 | `vf-7xK9mP2qR4vL8tWs` | VALID | 448.6ms | Full multi-distortion |
| **Multi-Frame** | Accumulation (1 frame) | **PASS** | 0.90 | `vf-7xK9mP2qR4vL8tWs` | VALID | 306.1ms | Noise $\sigma=25$ |
| **Multi-Frame** | Accumulation (5 frames) | **PASS** | 0.94 | `vf-7xK9mP2qR4vL8tWs` | VALID | 1356.4ms | Noise $\sigma=25$ |
| **Multi-Frame** | Accumulation (15 frames) | **PASS** | 0.96 | `vf-7xK9mP2qR4vL8tWs` | VALID | 4699.3ms | Noise $\sigma=25$ |
| **Multi-Frame** | Accumulation (30 frames) | **PASS** | 0.96 | `vf-7xK9mP2qR4vL8tWs` | VALID | 8394.7ms | Noise $\sigma=25$ |
| **Multi-Frame** | Accumulation (60 frames) | **PASS** | 0.96 | `vf-7xK9mP2qR4vL8tWs` | VALID | 17492.3ms | Noise $\sigma=25$ |
| **Multi-Frame** | Accumulation (90 frames) | **PASS** | 0.96 | `vf-7xK9mP2qR4vL8tWs` | VALID | 25813.8ms | Noise $\sigma=25$ |
| **False Positive** | Unwatermarked Content Frame | **PASS** | 0.00 | `NONE` | REJECTED | 73.9ms | Zero false positive |
| **False Positive** | Pure Synthetic Noise Frame | **PASS** | 0.00 | `NONE` | REJECTED | 79.4ms | Zero false positive |
| **False Positive** | Unwatermarked UI / Text Frame | **PASS** | 0.00 | `NONE` | REJECTED | 75.5ms | Zero false positive |
| **False Positive** | Distorted Unwatermarked Screen | **PASS** | 0.00 | `NONE` | REJECTED | 71.3ms | Zero false positive |

**Final Benchmark Summary:** **44 / 44 PASSED (100.0%)**

---

## 7. Multi-Frame Temporal Accumulation Scaling

Because handheld camera recordings exhibit random sensor noise, temporal accumulation allows correlation evidence to integrate across frames:

$$\bar{S}_{\text{bit}}(i) = \frac{1}{\sum_t N_t(i)} \sum_{t=1}^F S_{t,\text{bit}}(i)$$

### Measured Performance under Heavy Noise ($\sigma = 25$):
- **1 Frame:** Confidence = **0.90**, CRC: **PASS**
- **5 Frames:** Confidence = **0.94**, CRC: **PASS**
- **15 Frames:** Confidence = **0.96**, CRC: **PASS**
- **30 Frames:** Confidence = **0.96**, CRC: **PASS**
- **60 Frames:** Confidence = **0.96**, CRC: **PASS**
- **90 Frames:** Confidence = **0.96**, CRC: **PASS**

As expected from statistical theory, uncorrelated sensor noise attenuates proportional to $1/\sqrt{N}$, while the coherent pseudo-random watermark chip signal reinforces.

---

## 8. False-Positive Protection

To verify that the decoder does not hallucinate a Copy ID when presented with unwatermarked or noisy material, four rigorous negative controls were evaluated:
1. **Unwatermarked Content Frame:** Decoded = `false`, Copy ID = `NONE`, Confidence = `0.00`, CRC = `REJECTED`.
2. **Pure Synthetic Noise Frame:** Decoded = `false`, Copy ID = `NONE`, Confidence = `0.00`, CRC = `REJECTED`.
3. **Unwatermarked UI / Text Frame:** Decoded = `false`, Copy ID = `NONE`, Confidence = `0.00`, CRC = `REJECTED`.
4. **Distorted Unwatermarked Screen:** Decoded = `false`, Copy ID = `NONE`, Confidence = `0.00`, CRC = `REJECTED`.

Because CRC-16 computation covers the version byte and 96-bit payload with $2^{-16}$ collision probability ($< 0.0015\%$) and requires exact 16-bit SYNC match, zero false positives occurred.

---

## 9. Performance & Timing Profile

Measured on Windows 11 (Intel Core / Node.js 24 environment):
- **Homography Estimation (DLT / Matrix Invert):** $< 0.05$ ms
- **Perspective Backward-Mapping Warp (1280x720):** $35 - 45$ ms
- **High-Pass Residual Extraction:** $20 - 25$ ms
- **Multi-Region DSSS Chip Correlation:** $85 - 110$ ms
- **Total Single-Frame Decoding Latency:** $\approx 160 - 220$ ms per frame
- **Peak Memory Usage:** $< 65$ MB heap (zero allocations inside inner pixel loops)

---

## 10. Real-Phone Validation Protocol

To transition from synthetic camera benchmarking to physical hardware verification in field audits:

### Standardized Protocol (REAL CAMERA TEST):
1. **Target Display:** Standard 1080p/4K LCD or OLED computer monitor with Verify Flux player running in browser.
2. **Camera Device:** iPhone 13/14/15 or Samsung Galaxy S22/S23/S24 held by hand.
3. **Capture Resolutions:** 1080p @ 30fps or 4K @ 30fps.
4. **Test Distances:**
   - Close: $0.5$ m (screen fills entire camera view).
   - Medium: $1.0$ m (monitor bezel and desktop background visible).
   - Far: $1.8$ m ($0.7\times$ display zoom).
5. **Off-Axis Angles:**
   - Normal: $0^\circ$ (perpendicular).
   - Mild Off-Axis: $10^\circ$ to $15^\circ$ horizontal or vertical tilt.
   - Moderate Off-Axis: $20^\circ$ to $25^\circ$ diagonal tilt.
6. **Ambient Lighting:** Bright office light (500 lux), dim room (50 lux), and dark room (< 5 lux).
7. **Ingestion & Extraction:**
   - Record a 3-second MP4 video clip.
   - Extract screen quad corners $(Q_0, Q_1, Q_2, Q_3)$ via automated quad detection or investigator corner tool.
   - Run `ForensicDecoder({ candidateQuad: [Q0, Q1, Q2, Q3] })`.
   - Accumulate 30 frames.
   - Verify extracted Copy ID against server session checkpoint log.

---

## 11. Remaining Weaknesses & Next Milestones

While Step 2 successfully resolves geometric and camera optical distortions:
1. **Severe Extreme Off-Axis Angles (> 35°):** When viewing angles exceed $35^\circ$, severe optical perspective creates extreme foreshortening where blocks on the far edge become smaller than 1 physical camera pixel.
2. **Aggressive Low-Pass Downsampling (e.g. 240p):** If a camera video is subsequently recompressed down to 240p, spatial high-frequency chips may lose energy.
3. **Temporal Jitter in Unstable Handheld Video:** In video where the camera is constantly shaking without optical stabilization, estimating homography per keyframe (or feature-point optical flow tracking) will improve multi-frame accumulation.

---

## 12. Summary Table of Milestone Criteria

| Attack Vector | Result | Confidence | Copy ID | CRC | Notes |
|:---|:---:|---:|:---|:---:|:---|
| **Perspective (0° to 25°)** | **PASS** | 0.97 | `vf-7xK9mP2qR4vL8tWs` | VALID | Exact 8-DOF rectification |
| **Rotation (-15° to +15°)** | **PASS** | 0.96 | `vf-7xK9mP2qR4vL8tWs` | VALID | Bilinear unroll |
| **Keystone Distortion** | **PASS** | 0.97 | `vf-7xK9mP2qR4vL8tWs` | VALID | Trapezoidal unwarp |
| **Sensor Noise ($\sigma=35$)** | **PASS** | 0.92 | `vf-7xK9mP2qR4vL8tWs` | VALID | Heavy Gaussian noise survived |
| **Defocus & Motion Blur** | **PASS** | 0.96 | `vf-7xK9mP2qR4vL8tWs` | VALID | Survives optical convolution |
| **Moiré Interference** | **PASS** | 0.96 | `vf-7xK9mP2qR4vL8tWs` | VALID | Periodic pattern rejected |
| **Rolling Shutter Skew** | **PASS** | 0.97 | `vf-7xK9mP2qR4vL8tWs` | VALID | Horizontal line un-shear |
| **Combined Camera Attack** | **PASS** | 0.95 | `vf-7xK9mP2qR4vL8tWs` | VALID | All optical distortions combined |
| **Unwatermarked Camera** | **PASS** | 0.00 | `NONE` | REJECTED | Zero false positive |

---

## Exact Next Step

To declare the forensic watermark pipeline end-to-end production complete:
- **Step 3 (Field Investigator Tooling & Automated Keyframe Alignment):** Package the offline forensic decoder with an interactive/CLI bounding quad selector or automated corner tracker for forensic analysts to drag and drop camera recordings and output certified chain-of-custody PDF attribution reports.
