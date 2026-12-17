# VerifyFlux CaptureGuard

**Status:** Implemented & Integrated  
**Canonical Engine:** `src/utils/captureGuard.js`  
**Standalone Integration:** `src/utils/verifyFluxEngine.js` (`generateHtmlPlayer`)  
**Telemetry Endpoint:** `api/checkpoint.js`

---

## 1. Architecture
VerifyFlux does **not** host, store, or proxy client videos. Client-encrypted `.bin` segments remain on client-owned storage/CDNs, and VerifyFlux generates a standalone `.html` player that fetches encrypted segments directly via HTTP Range requests and plays them via MSE.

CaptureGuard executes **inside that standalone player** on the client's website:
- **Single source of truth:** `src/utils/captureGuard.js` exports `createCaptureGuard`, `CAPTURE_STATES`, `DETECTION_EVENT_TYPES`, `SIGNAL_CLASSIFICATIONS`, `DEFAULT_PROTECTION_POLICY`, and `getCaptureGuardStandaloneScript()`.
- **Shared global hook manager:** `getDisplayMediaHookManager()` installs a single reference-counted wrapper on `navigator.mediaDevices.getDisplayMedia` and never overwrites newer third-party wrappers on teardown.

## 2. Integration into the Generated Player
`generateHtmlPlayer()` in `src/utils/verifyFluxEngine.js` embeds `getCaptureGuardStandaloneScript()` directly inside the inline `<script>` (zero runtime ES module imports) and initializes `createCaptureGuard(...)` on:
- `<video id="player">`
- `#player-wrap` and `#capture-guard-overlay`
- Watermark surfaces (`#wm-s`, `#wm-d`, plus dynamic `compositorCanvas` / `forensicWatermark`)
- Session metadata (`getSessionInfo`) and `/api/checkpoint` reporting (`reportCaptureForensicEvent`)

## 3. Detection Signals & Classification
| Event Type | Source | Classification | Triggers Protection? |
|---|---|---|---|
| `display_capture_detected` / `display_capture_ended` | `getDisplayMedia` + `MediaStreamTrack` (`ended`, `mute`, `unmute`) | `confirmed_browser_signal` | Yes (policy-driven) |
| `display_capture_detected` (metadata) | `capturehandlechange` / `getCaptureHandle()` | `confirmed_browser_signal` | Enriches track metadata |
| `print_attempt` | `beforeprint` / `afterprint` | `risk_signal` | Separate print concealment |
| `remote_playback_started` / `remote_playback_ended` | `HTMLVideoElement.remote` (`connecting`, `connect`, `disconnect`) | `risk_signal` | Per `remotePlaybackPolicy` |
| `contextual_visibility_change` | `document.visibilitychange` | `contextual_signal` | **Never** |
| `contextual_focus_change` | `window.blur` / `window.focus` | `contextual_signal` | **Never** |
| `dev_simulation` | `window.VF_TRIGGER_CAPTURE_TEST` (localhost only) | `simulated_event` | Local demo only (never sent to backend) |

## 4. Protection Responses
When confirmed capture activates:
1. Pauses `<video>` and blocks `play` events while active.
2. Conceals `<video>`, `#wm-s`, `#wm-d`, and `compositorCanvas` while saving original inline `opacity`, `visibility`, and `pointerEvents`.
3. Displays the reusable `#capture-guard-overlay` warning (`"Protected content detected. Playback has been temporarily paused for security."`).
4. Leaves `MediaSource`, `SourceBuffer`, and decrypted segments intact.
5. On clear, removes the overlay, restores original inline styles, removes `play` enforcement, and keeps playback paused until explicit user interaction.

## 5. State Machine
`IDLE` → `NORMAL` → `CAPTURE_SUSPECTED` (150ms debounce) → `CAPTURE_ACTIVE` (1 forensic event per episode) → `CAPTURE_CLEARED` (awaiting user resume) → `CAPTURE_SUSPECTED` (subsequent episodes) or `IDLE` (`stop()`) / `DESTROYED` (`destroy()`).

## 6. Forensic Event Reporting
`reportCaptureForensicEvent()` posts genuine events to `POST /api/checkpoint`. The server validates `sessionToken` (for active sessions), derives `copyID` server-side, rejects simulated events (`isSimulated` / `dev_simulation`), validates payload shape, deduplicates rapid repeats (using `episodeId` with a 30s window, or 5s without `episodeId`), and persists to `forensic_events` (`event_type: 'suspicious_behavior'`).

*Note:* Deduplication in `api/checkpoint.js` uses a per-instance in-memory TTL map as lightweight flood protection; `forensic_events` in Supabase is the persistent ledger. VerifyFlux's `assets` table uses `owner_email` and does not store a `tenant_id`.

## 7. Configuration Options (`DEFAULT_PROTECTION_POLICY`)
Frozen per instance (`Object.freeze`) with type validation:
- `pauseOnCapture` (`true`)
- `concealOnCapture` (`true`)
- `showWarning` (`true` — disabling this hides the overlay but never disables pause/concealment)
- `reportSecurityEvents` (`true`)
- `protectDuringPrint` (`true`)
- `remotePlaybackPolicy` (`'block' | 'warn' | 'monitor'`, default `'block'`)

## 8. Browser Compatibility
| Feature | Chrome / Edge | Firefox | Safari (macOS) | iOS Safari |
|---|---|---|---|---|
| Display media detection (`getDisplayMedia`) | Verified (mocked) / Supported | Expected Supported | Expected Partial | Unsupported |
| Print protection (`beforeprint` / `afterprint`) | Verified (mocked) / Supported | Expected Supported | Expected Supported | Expected Partial |
| Remote Playback (`video.remote`) | Verified (mocked) / Supported | Unsupported | Expected Supported (AirPlay) | Expected Supported (AirPlay) |
| Capture Handle (`getCaptureHandle`) | Verified (mocked) / Supported | Unsupported | Unsupported | Unsupported |
| Video & watermark concealment | Verified | Expected Supported | Expected Supported | Expected Supported |
| Manual playback restoration | Verified | Expected Supported | Expected Supported | Expected Supported |

## 9. Known Limitations & Security Assumptions
- **No OS/Hardware Capture Blocking:** Browser JavaScript **cannot** reliably detect or block **OBS Studio**, **Windows Game Bar**, **macOS QuickTime**, **OS screenshots**, **external cameras**, or **HDMI capture cards**. Hardware DRM (Widevine/PlayReady/FairPlay with HDCP) is required for OS-level blackouts.
- **Forensic Watermarking:** VerifyFlux's static/dynamic and 144-bit resilient watermark layer provides leak attribution (`Copy ID`) for captures outside browser control.
- **Client-Side Tampering:** Because CaptureGuard runs in the browser, determined attackers with DevTools or modified clients can inspect client-side JS; server-side `sessionToken`, `copyID` derivation, and `revoked_copies` remain authoritative.

## 10. Manual Testing Instructions
1. Export a protected video from Studio (`http://localhost:5173/app/studio`) and host `.html` + `.bin` together (e.g. `http://localhost:8080`).
2. Start playback, then press `Ctrl+P` to verify print concealment and restoration.
3. On `localhost`, use the bottom-right **CaptureGuard [DEV DEMO]** panel (`Simulate Capture` / `Clear`) or `window.VF_TRIGGER_CAPTURE_TEST(true/false)` to verify pause, blackout, overlay, `play()` blocking, and manual resume.
4. Trigger `navigator.mediaDevices.getDisplayMedia({ video: true })` from the player page context to verify live stream detection and `/api/checkpoint` reporting.
