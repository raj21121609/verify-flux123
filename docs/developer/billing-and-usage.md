# Billing & Usage

Retrieve real-time monthly usage via `GET /api/v1/usage` or `/app/developers` → **Usage**:
- `authorizedSessions` — total playback sessions created
- `activeConcurrentSessions` — sessions with heartbeat within 35s
- `apiRequests` — monthly API v1 calls tracked in `usage_records`
- `forensicVerifications` — verified watermark attributions
