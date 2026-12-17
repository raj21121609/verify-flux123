# Session Management

- `POST /api/v1/playback/sessions` — Exchange `vf_auth_*` for `{ sessionId, sessionToken, copyId }`.
- `POST /api/v1/playback/sessions/:id/heartbeat` — Update `checkpoint` and `last_seen` every 15s. Returns `403 session_revoked` if the copy was revoked.
- `POST /api/v1/playback/sessions/:id/end` — Close session and emit `playback.ended`.
- `POST /api/v1/playback/sessions/:id/revoke` — Revoke a single viewer copy without affecting other viewers.
