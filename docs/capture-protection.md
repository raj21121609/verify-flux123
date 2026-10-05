# Verify Flux Capture Protection: Threat Model & Security Architecture

**Status:** Technical Specification & Reality Guide  
**Core Mission:** Reduce digital capture opportunities where the platform exposes protection mechanisms, and attribute captures that cannot be prevented.

---

## 1. Ground Truth & Core Security Posture

Commercial video protection systems frequently market themselves as "100% screen-recorder proof." In web security, such claims are mathematically and architecturally false when applied to standard web browsers running unprivileged JavaScript.

Verify Flux operates on a principled threat model:
- **Where the browser platform exposes capture signals:** We actively detect, immediately pause, black out the video surface, and emit forensic evidence to the ledger.
- **Where the browser sandbox cannot intercept the OS or physical environment:** We rely on multi-layered forensic watermarking (static `wm-s`, moving dynamic `wm-d`, and copy-level attribution) to ensure any recorded material can be traced back to the originating viewer session, IP address, timestamp, and Copy ID.
- **Do not make false claims:** Verify Flux does not claim that JavaScript can universally prevent OBS, Windows Game Bar, macOS screen recording, capture cards, or a mobile phone camera.

---

## 2. Threat Model Boundaries

```text
┌────────────────────────────────────────────────────────────────────────┐
│                        THREAT TAXONOMY SPECTRUM                        │
├──────────────────────────────┬───────────────────────────┬─────────────┤
│ 1. Browser-Observable        │ 2. OS-Level Recording     │ 3. Physical │
│    In-Page / Web Media API   │    Compositor / External  │    Optics   │
├──────────────────────────────┼───────────────────────────┼─────────────┤
│ • getDisplayMedia (web/ext)  │ • OBS Studio (Window/Disp)│ • Smartphone│
│ • Window print / PDF export  │ • Windows Game Bar / Snipp│ • Camcorder │
│ • Remote Playback / Casting  │ • macOS Cmd+Shift+5       │ • External  │
│ • Cross-tab capture handles  │ • GPU recorders (ShadowP) │   Mirroring │
├──────────────────────────────┼───────────────────────────┼─────────────┤
│       [ACTIONABLE]           │        [DEFENSE]          │  [DEFENSE]  │
│  Blanking & Pause Response   │    Forensic Watermarking  │  Forensic   │
│  + Immediate Forensic Event  │    + Copy Revocation      │  Watermark  │
└──────────────────────────────┴───────────────────────────┴─────────────┘
```

---

## 3. What Verify Flux Can Do

1. **Immediate Reaction to Detectable Capture:**
   When an observable browser signal (`getDisplayMedia`, `beforeprint`, Remote Playback cast) triggers:
   - `<video>` playback is paused instantly.
   - The video rendering surface is blanked (`opacity: 0`, `visibility: hidden`).
   - A persistent blackout shield (`#capture-guard-overlay`) is placed over the viewport.
   - Playhead pause is enforced (playback cannot continue underneath the blackout).
   - Clear viewer communication: *"Playback is unavailable while screen capture is active."*

2. **Preservation of Encrypted Media Pipeline:**
   The Media Source Extensions (MSE) pipeline, decrypted buffer chunks, and cryptographic keys are **not** wiped or destroyed upon capture detection. This avoids expensive re-handshakes and re-downloads once capture ceases.

3. **Deterministic Restitution:**
   When capture clears, the blackout shield is removed and the video element is unblanked, but playback remains safely **paused**. It does not unexpectedly start blaring audio or video without viewer intent.

4. **Forensic Attribution Ledger:**
   Every confirmed capture transition emits a single deduplicated forensic record into `public.forensic_events` via `lib/forensicEvents.js`:
   - `asset_id`: The canonical protected asset UUID.
   - `session_id`: Viewer's active session.
   - `copy_id`: Deterministic HMAC copy identity handle (`vf-...`).
   - `event_type`: `'suspicious_behavior'` (and/or `'capture_detected'`).
   - `risk_score`: 80.
   - `metadata_json`: Rule identifier, signal type, and timestamp.
   - **No Flooding:** Emits exactly once per capture episode, preventing telemetry spam.

5. **Visual Attribution Fallback:**
   Even if an external recorder captures the screen without emitting a browser signal:
   - Static overlay (`#wm-s`) embeds a faint repetition grid with Copy ID, viewer IP, and domain.
   - Dynamic overlay (`#wm-d`) wanders across the screen every 18 seconds with the Copy ID and timestamp.
   - Any leaked snippet or recording contains verifiable watermark attribution.
   - The asset owner can subsequently revoke that specific copy in `/api/forensics/revoke-copy` without disrupting other viewers.

---

## 4. What Requires Hardware DRM (Future Phase)

Standard browser JavaScript operates inside a strict sandbox. An external process (such as OBS reading the Windows Desktop Window Manager surface, or QuickTime reading macOS WindowServer) does not notify the browser process or dispatch DOM events.

To achieve an automatic hardware black-screen against OS-level screen capture tools:
- **Mechanism:** Encrypted Media Extensions (EME) coupled with a hardware-backed Content Decryption Module (CDM).
- **Standards:**
  - Google Widevine L1 (Android, Chromebooks) / L3 (Desktop Chrome).
  - Apple FairPlay Streaming (Safari, macOS, iOS).
  - Microsoft PlayReady SL3000 (Edge, Windows).
- **How Hardware Black-Screen Works:** The CDM decrypts video directly into a secure video path / protected memory surface (e.g. DirectComposition / Overlays). When the OS screen compositor or capture API queries the desktop surface, hardware DRM overlays return pure black frames to any unprivileged capture caller.
- **Scope Note:** Hardware DRM (Widevine / PlayReady / FairPlay) is explicitly deferred to later phases. The Capture Guard implemented in this release establishes the architectural boundary, response layer, and forensic event framework.
