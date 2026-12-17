# Architecture

VerifyFlux separates **media storage** (customer-controlled) from **cryptographic authorization & forensics** (VerifyFlux):

1. **Customer Storage / CDN:** Encrypted video segments remain on S3, R2, GCS, or static hosting owned by the customer. VerifyFlux never proxies or hosts video files.
2. **Customer Backend:** Authenticates end-users (students/subscribers) and requests a short-lived `vf_auth_*` token from `/api/v1/playback/authorize` using a Secret API Key.
3. **VerifyFlux Vault & API (`/api/v1`):** Validates API keys, issues signed authorizations, tracks playback sessions, logs GeoTrace & CaptureGuard telemetry, and delivers webhooks.
4. **Player Runtime (`@verifyflux/sdk` / Iframe):** Exchanges `vf_auth_*` for a session (`sessionId`, `sessionToken`, `copyId`), streams encrypted segments from customer storage into MSE, runs CaptureGuard, and sends 15s heartbeats.
