# CaptureGuard

CaptureGuard runs inside the player to detect browser-observable capture vectors (`getDisplayMedia`, `beforeprint`/`afterprint`, `video.remote`), pauses playback, conceals video & watermark surfaces, displays a warning overlay, and requires manual user resume when cleared.

**Honest Browser Limitation:** Browser JavaScript cannot detect or block external OS/hardware recorders (OBS, Windows Game Bar, QuickTime, HDMI capture cards, phone cameras). Forensic watermarking provides attribution for those leaks. See [../capture-guard.md](../capture-guard.md).
