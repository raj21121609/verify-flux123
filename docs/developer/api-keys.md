# API Keys

Manage keys in `/app/developers` or via `/api/v1/keys`:

- **Generate Key:** `POST /api/v1/keys` with `{ name, environment: 'live'|'test', keyType: 'publishable'|'secret' }`. Secret keys are hashed with SHA-256 on the server and returned in plaintext **once**.
- **Validate Key:** `GET /api/v1/keys/validate` returns `{ valid, organizationId, environment, keyType }`.
- **Rotate Key:** `POST /api/v1/keys/:id/rotate` immediately revokes the old key and issues a new one.
- **Revoke Key:** `POST /api/v1/keys/:id/revoke` disables the key immediately.
