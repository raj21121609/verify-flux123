# Authentication

VerifyFlux uses two distinct credential types plus short-lived playback tokens:

- **Publishable Key (`vf_live_*`, `vf_test_*`):** Safe for browser code. Identifies your organization and environment (`live` or `test`). Cannot authorize playback, create/revoke assets, or read forensic logs.
- **Secret Key (`vf_sk_live_*`, `vf_sk_test_*`):** Server-side only. Passed as `Authorization: Bearer vf_sk_...` from your backend.
- **Playback Authorization (`vf_auth_*`):** Short-lived HMAC-SHA256 token (default 300s, max 3600s) bound to `organizationId`, `assetId`, `externalUserId`, and a unique single-use `jti`.

Browser SDKs explicitly reject `vf_sk_*` keys if accidentally passed to the frontend.
