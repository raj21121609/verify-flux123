# Security

- **Tenant Isolation:** Every `/api/v1` query filters by `organization_id` (or `owner_email` for legacy assets). Cross-tenant IDs return `403` / `404`.
- **Key Separation:** `vf_sk_*` secret keys are stored as SHA-256 hashes, never exposed in browser bundles, and rejected if passed to `@verifyflux/sdk`.
- **Replay Protection:** `playback_authorizations.token_jti` is marked `used_at` on first session creation; repeated redemption returns `409 authorization_replayed`.
- **Origin vs Auth:** `Origin`/`Referer` headers are never treated as authentication; only signed tokens and API keys authorize access.
