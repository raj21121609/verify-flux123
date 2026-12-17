# Playback Authorization

1. Customer backend calls `POST /api/v1/playback/authorize` with a Secret Key.
2. VerifyFlux verifies asset ownership and active (`killed: false`) status, generates a unique `token_jti`, records it in `playback_authorizations`, and returns `vf_auth_...` (default TTL 300s).
3. The frontend passes `vf_auth_...` to `POST /api/v1/playback/sessions`.
4. VerifyFlux verifies the HMAC signature, expiry, revocation status, and marks `used_at` on `token_jti` to prevent replay attacks.
