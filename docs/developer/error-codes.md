# Error Codes

| HTTP | Code | Meaning |
|---|---|---|
| 400 | `invalid_request` / `missing_publishable_key` | Missing or malformed input |
| 401 | `missing_api_key` / `invalid_api_key` / `revoked_api_key` / `invalid_authorization` | Authentication failed |
| 403 | `secret_key_required` / `forbidden` / `asset_revoked` / `session_revoked` | Insufficient scope or revoked resource |
| 404 | `asset_not_found` / `session_not_found` | Resource not found for organization |
| 409 | `authorization_replayed` | `vf_auth_*` token already redeemed |
| 429 | `rate_limit_exceeded` | Rate limit exceeded; inspect `X-RateLimit-Reset` |
