# Verify Flux Capture Guard: Test Matrix & Observability Spectrum

**Document Version:** 1.0.0  
**Status:** Implemented & Verified  
**Principle:** Technical Honesty. We document exclusively what browser APIs genuinely support and acknowledge what cannot be intercepted without platform-level hardware DRM.

---

## 1. Capture Mechanism Matrix

| Environment / Host | Capture Mechanism | Browser Signal Available? | Guard Response | Result / Outcome |
|---|---|:---:|---|---|
| **Any Browser** | `navigator.mediaDevices.getDisplayMedia` (page/extension context) | **Yes** (`display_media_stream`) | Immediately pause `<video>`, blank rendering surface with blackout overlay, show warning, emit single forensic event to `/api/checkpoint`. | **Playback blocked / Blacked out.** Capture receives black frame; event logged in `forensic_events`. |
| **Any Browser** | Print / Save to PDF snapshot rasterization | **Yes** (`print_rasterization` via `beforeprint` / `afterprint`) | Immediately pause playback, blank video rendering surface, display warning overlay before print dialog renders. | **Rasterization blocked.** Print preview and exported PDF show blackout notice rather than video frame. |
| **Any Browser** | Wireless Display / Remote Playback casting | **Yes** (`remote_playback_cast` via `HTMLVideoElement.remote`) | Pause video, blank video surface, display warning notice. | **Casting blocked.** Stream to external display is suppressed. |
| **Any Browser** | Dev Mode Simulation Trigger (`devMode: true`) | **Yes** (`dev_simulation`) | Executes full capture response pipeline (pause, blank, overlay, deduplicated forensic event). | **Verified in automated tests.** Simulates full defense without physical recorder. Disabled in production. |
| **Chrome (Win/macOS)** | OS recorder (Xbox Game Bar `Win+G`, macOS `Cmd+Shift+5`, QuickTime) | **No** | Inactive (no Web API signal emitted by OS). | **Cannot block via unprivileged JS.** Watermarks (`wm-s`, `wm-d`) provide forensic attribution. Requires hardware DRM (Widevine) for OS black-screen. |
| **Edge (Windows)** | Windows Snipping Tool / Game Bar recording | **No** | Inactive (OS compositor level capture). | **Cannot block via unprivileged JS.** Watermark attribution provides copy identification. Requires PlayReady/Widevine hardware overlay. |
| **Safari (macOS/iOS)** | macOS Screen Recording / QuickTime / iOS screen record | **No** | Inactive (no DOM event exposed). | **Cannot block via unprivileged JS.** Watermark attribution provides copy identification. Requires FairPlay DRM. |
| **Firefox (Linux/Win/mac)** | OS screen recorder / SimpleScreenRecorder / OBS | **No** | Inactive (browser sandbox isolation). | **Cannot block via unprivileged JS.** Watermark attribution provides copy identification. |
| **OBS Studio** | Window Capture (Graphics Capture / BitBlt) | **No** | Inactive (OBS taps the window buffer at OS compositor/DWM level). | **Cannot block via unprivileged JS.** Watermark attribution provides copy identification. |
| **OBS Studio** | Display Capture (Desktop Duplication API / DXGI) | **No** | Inactive (OBS reads the GPU desktop output buffer directly). | **Cannot block via unprivileged JS.** Watermark attribution provides copy identification. |
| **External Capture Card** | HDMI / DisplayPort capture hardware (Elgato, Cam Link) | **No** | Inactive (physical digital video signal interception). | **Cannot block.** Requires HDCP handshaking via hardware DRM pipeline. Watermark attribution remains active. |
| **Phone Camera** | Physical camera pointed at monitor | **No** | Cannot block. | **Expected limitation of all display technology.** Static watermark (`wm-s`) and moving dynamic watermark (`wm-d`) identify copy ID, IP, and timestamp. |

---

## 2. False Positive Prevention Matrix

The Verify Flux Capture Guard explicitly rejects non-capture environmental telemetry to preserve legitimate viewing experience:

| User Action | Event Dispatched | Treated as Capture? | Justification |
|---|---|:---:|---|
| **Tab Switching** | `visibilitychange` (`hidden`) | **NO** | Legitimate user behavior (multitasking, switching windows). Treating as capture causes severe viewer friction. |
| **Window Blur** | `window.onblur` | **NO** | Fires when clicking address bar, devtools, or adjacent monitor. Not proof of recording. |
| **Window Resize** | `window.onresize` | **NO** | Occurs during tiling, split-screen, or monitor repositioning. Not proof of recording. |
| **Fullscreen Toggle** | `fullscreenchange` | **NO** | Standard player feature. Normal viewing behavior. |
| **DevTools Inspection** | `console`, window size shift | **NO** | Developer inspecting page context; does not indicate active screen recording. |

---

## 3. Signal Latency and Restitution Policy

1. **Detection Latency:** Debounced at 150ms to suppress micro-flapping while arresting playback before significant video buffer can be recorded.
2. **Restitution Policy (Post-Capture):**
   - When capture ceases (`CAPTURE_CLEARED`), the blackout overlay is dismissed and the `<video>` element surface is restored to full opacity.
   - **Crucial Rule:** The player does **NOT** automatically restart playback. It remains safely paused with play controls ready for the viewer to deliberately resume. This prevents unexpected audio/video playback.
