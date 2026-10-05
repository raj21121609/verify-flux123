# Capture Guard Audit Report: Verify Flux Video Player

**Date:** 2026-10-05  
**Scope:** Verify Flux player architecture, browser capture signal boundaries, and forensic event integration.

---

## 1. Executive Summary

Verify Flux provides client-side encrypted video distribution using fragmented MP4 chunks (`.bin`), AES-CTR segment encryption, an RSA/AES-GCM vault handshake (`/api/unlock`), and an MSE-based player generated statically as HTML (`generateHtmlPlayer()`).

This audit evaluates the feasibility, mechanics, and security boundaries of introducing a **Capture Guard / Capture Response Layer** to protect video playback against unauthorized recording and display capture, without altering existing cryptographic or media streaming components.

---

## 2. Audit of Existing Functionality

### 2.1 Video Element Creation
* **Location:** `src/utils/verifyFluxEngine.js` -> `generateHtmlPlayer()` (lines 685–966).
* **Implementation:** The player is embedded in a standalone HTML template with a standard HTML5 `<video id="player" playsinline disableRemotePlayback></video>` tag nested inside `#player-container`.
* **Attributes:** `disableRemotePlayback` is present, which disables AirPlay/Chromecast remote casting in supporting browsers.

### 2.2 MSE Initialization & Decryption Pipeline
* **Location:** `src/utils/verifyFluxEngine.js` -> `initPlayback()` (lines 1251–1373).
* **Implementation:**
  1. The client performs an RSA-OAEP / AES-GCM handshake with `/api/unlock` to obtain the asset `brain` (init box / `moov`), segment count, and `transportKey`.
  2. The client uses `transportKey` to decrypt `ENC_KEYS_B64` using AES-256-GCM, yielding `tempKeys[]` (one unique key per segment).
  3. `MediaSource` (or `ManagedMediaSource` where supported) is instantiated:
     ```js
     var ms = new MSC();
     player.src = URL.createObjectURL(ms);
     ```
  4. On `sourceopen`, a `SourceBuffer` is created with codec MIME type (e.g. `video/mp4; codecs="avc1..., mp4a.40.2"`).
  5. Segment 0 is fetched via HTTP Range request from `<name>.bin`, decrypted with AES-CTR, prepended with `brainBytes`, and pushed into the buffer:
     ```js
     initBuf = [brainBytes + decryptedSeg0];
     await appendBuffer(sb, initBuf);
     ```
  6. Subsequent segments are fetched incrementally, decrypted, and appended to maintain a ~30-second target buffer forward while evicting played segments.

### 2.3 Playback Lifecycle (Start / Pause / Stop / Error)
* **Start:** User clicks `#center-play-btn`, `#play-btn`, or presses Space/K.
  - If uninitialized, `initPlayback()` runs. Once initialized, `player.play()` is invoked.
* **Pause:** `player.pause()` toggles playhead state.
* **Stop / Teardown:**
  - Revocation: If `/api/checkpoint` returns HTTP 403, `player.pause()` is called and `player.src = ''`.
  - Kill Switch: Polled every 30s via `/api/unlock`; if HTTP 403, `player.pause()` and `player.src = ''`.
  - Error state: `showError(title, desc, allowRetry)` displays `#error-screen` and hides controls/watermarks.

### 2.4 Copy ID Generation & Passing
* **Location:** `api/checkpoint.js` (lines 86, 153–158).
* **Generation:** Derived deterministically on the server via HMAC-SHA256 from the master key, asset ID, and session ID:
  ```js
  createCopyID(assetID, sessionID) = 'vf-' + HMAC_SHA256(SEGMENT_MASTER_KEY, 'copy:' + assetID + ':' + sessionID).slice(0, 16)
  ```
* **Passing to Player:** When `startSession()` executes during `initPlayback()`, `/api/checkpoint` responds with `{ sessionID, sessionToken, copyID, watermark }`. The player sets `window.VF_COPY_ID` and `window.VF_SESSION_ID`.

### 2.5 Heartbeat / Checkpoint Reporting
* **Location:** `src/utils/verifyFluxEngine.js` -> `pingSession(cp)` (lines 1176–1188).
* **Schedule:** A timer runs every 15 seconds while playback is active:
  ```js
  setInterval(function() { if (!player.paused) pingSession(Math.floor(player.currentTime)); }, 15000);
  ```
* **Payload:** `{ assetID, sessionID, sessionToken, checkpoint }`.
* **Revocation enforcement:** The server queries `revoked_copies`. If revoked, returns 403, causing the player to immediately halt playback.

### 2.6 Forensic Event Recording
* **Location:** `lib/forensicEvents.js` and `supabase/migrations/202609120001_forensic_events.sql`.
* **Storage:** PostgreSQL table `public.forensic_events` with fields:
  `id, asset_id, session_id, copy_id, event_type, event_time, risk_score, metadata_json`.
* **Event Constraint:**
  Allowed types: `unlock_attempt`, `unlock_allowed`, `unlock_denied`, `session_started`, `session_heartbeat`, `session_ended`, `segment_requested`, `watermark_issued`, `watermark_verified`, `suspicious_behavior`, `copy_revoked`, `asset_killed`.
* **Reliability:** Writes are non-blocking (`.catch(err => ...)`), ensuring telemetry failures never interrupt cryptographic playback.

### 2.7 Watermark Implementation (`wm-s` & `wm-d`)
* **Location:** `src/utils/verifyFluxEngine.js` -> `initWatermarks()` (lines 1123–1156).
* **DOM Elements:**
  - `#wm-s`: Static overlay covering 100% viewport with faint text (opacity ~0.014–0.026).
  - `#wm-d`: Dynamic moving overlay repositioned every 18 seconds to random `vw`/`vh` coordinates (opacity ~0.022–0.038).
* **Attribution:** Displays Copy ID, IP address, session ID, hostname, and timestamp. Acts as visual/forensic attribution in case of physical or external capture.

### 2.8 Existing Capture / Screen-Sharing Detection
* **Current status:** None. Except for `disableRemotePlayback` on the `<video>` tag, there are currently **no** screen-capture guards, display-media monitors, or capture-state observers in the codebase.

---

## 3. Missing Functionality

1. **Dedicated Capture Guard Module:** No standalone module to track, debounce, and manage capture states.
2. **Observable Browser Capture Hooks:**
   - No monitoring/guarding of `navigator.mediaDevices.getDisplayMedia` when invoked in the page context.
   - No monitoring of `capturehandlechange` or Screen Capture Handle API events.
   - No listener for print/PDF snapshot generation (`beforeprint` / `afterprint`).
   - No Remote Playback API connection monitoring (`video.remote` connecting/connected).
3. **Capture Response Layer in Player:**
   - No immediate blanking/blackout overlay over the video rendering surface.
   - No pausing of media underneath the blackout without destroying the MSE buffer.
   - No user-facing notice: *"Playback is unavailable while screen capture is active."*
   - No deterministic unblank/restore policy upon capture clearing.
4. **Forensic Capture Event Emission:**
   - No client-to-server reporting of detected capture events into `lib/forensicEvents.js`.
   - No deduplication to avoid event flooding during prolonged capture.
5. **Dev / Test Mode:** No simulated trigger to verify blanking, pausing, and event logging during development without third-party recording tools.

---

## 4. Browser Capabilities & Hard Limitations

### 4.1 What the Browser Genuinely Exposes (Detectable)
* **`navigator.mediaDevices.getDisplayMedia`:** Invocations within the window/frame context can be detected and monitored. Active tracks can be observed for `ended` or muting.
* **Capture Handle API (`capturehandlechange`):** When supported and configured, exposes cross-tab display-capture events.
* **`beforeprint` / `afterprint` Events:** Triggered when a user initiates a print dialog or Save to PDF (a common vector for single-frame extraction).
* **Remote Playback API (`HTMLVideoElement.remote`):** Emits `connecting` / `connect` / `disconnect` when casting or mirroring to external displays via browser controls.

### 4.2 What Standard Browser JavaScript CANNOT Detect (Undetectable)
* **External OS-Level Recorders:** OBS Studio, Windows Game Bar (`Win + G`), macOS Screen Recording (`Cmd + Shift + 5`), QuickTime, Camtasia, GPU screen recorders (Nvidia ShadowPlay, AMD Relive).
* **OS-Level Screen Sharing:** Zoom, Microsoft Teams, Discord, Google Meet (when capturing via desktop app rather than within the specific browser tab context).
* **Hardware Capture Cards:** Elgato, HDMI splitters, external capture dongles.
* **Physical Recording:** Smartphones or optical cameras pointed at the screen.

### 4.3 Why False Heuristics Must NOT Be Used
* The following events are **NOT** proof of capture:
  - `document.visibilityState === "hidden"` (user switched tabs or minimized window)
  - `window.onblur` (user clicked outside browser, clicked address bar, or switched applications)
  - `window.onresize` (user adjusted window dimensions or split screen)
  - Fullscreen changes (user entered or exited fullscreen mode)
  - DevTools opening (developer inspecting or debugging)
* Treating normal window or visibility changes as "screen recording" produces unacceptable false positives and degrades legitimate viewer experience.
* **Platform Black-Screen Guarantee:** Complete hardware-level blackout against OS-level screen capture (OBS, Snipping Tool, etc.) requires Encrypted Media Extensions (EME) with hardware-backed Content Decryption Modules (CDM) such as Widevine L1 or FairPlay with Protected Media Path / HDCP enforcement. Standard unprivileged JavaScript cannot reproduce this hardware guarantee.

---

## 5. Proposed Implementation Plan

1. **`src/utils/captureGuard.js`:**
   - Factory function: `createCaptureGuard({ videoElement, containerElement, onStateChange, onForensicEvent, devMode })`.
   - States:
     - `NORMAL`: Playback allowed, no capture observed.
     - `CAPTURE_SUSPECTED`: Transient capture signal received, undergoing debounce verification.
     - `CAPTURE_ACTIVE`: Capture confirmed; video blanked, paused, forensic event queued.
     - `CAPTURE_CLEARED`: Capture stopped; blanking removed, playhead safely held paused until user interaction.
     - `UNSUPPORTED`: Platform does not support standard capture monitoring hooks.
   - Clean lifecycle methods: `start()`, `stop()`, `destroy()`, `simulateCapture(active)`.
   - Debounce window (150–300ms) and single-fire event deduplication.

2. **Player Integration in `generateHtmlPlayer()`:**
   - Wire Capture Guard to `#player` and `#player-container`.
   - Blackout overlay `#capture-guard-overlay` displaying: *"Playback is unavailable while screen capture is active."*
   - Safely pause the `<video>` element on capture; do **not** clear `ms` or destroy the SourceBuffer.
   - On capture cleared, remove overlay, keep player safely paused with play controls ready for user action.

3. **Forensic Event Pipeline:**
   - Add endpoint support in `/api/checkpoint.js` to accept `captureEvent`.
   - Route through `lib/forensicEvents.js` with `eventType: 'suspicious_behavior'`, risk score `80`, and metadata `{ rule: 'screen_capture_detected', signal: ... }`.
   - Emit exactly once per capture episode (no 1-second spam).

4. **Automated Test Suite:**
   - Validate normal state, capture detection, debounce deduplication, capture cleared, clean teardown (`destroy`), and verify that blur/visibility/resize do not trigger false positives.
