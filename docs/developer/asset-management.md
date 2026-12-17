# Asset Management

- `POST /api/v1/assets` — Register `{ brain, segmentCount, whitelist, fileName, storageUrl }`. Returns `{ asset, ingestToken }`.
- `GET /api/v1/assets/:id` — Retrieve metadata for an owned asset.
- `PATCH /api/v1/assets/:id` — Update `whitelist`, `storageUrl`, or `fileName`.
- `POST /api/v1/assets/:id/revoke` — Global kill switch (`killed = true`).
