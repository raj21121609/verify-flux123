# Getting Started

Integrate VerifyFlux into your EdTech, LMS, or video platform in 4 steps:

1. **Get your API Keys:** Open `/app/developers` in the VerifyFlux dashboard to copy your **Publishable Key** (`vf_live_...` / `vf_test_...`) and generate a **Secret Key** (`vf_sk_live_...` / `vf_sk_test_...`).
2. **Protect & Store Your Video:** Encrypt your video in Studio (or register via `POST /api/v1/assets`) and upload the encrypted `.bin` / `.html` output to your own S3, Cloudflare R2, or CDN.
3. **Authorize Viewers on Your Backend:** When an authenticated student requests a lesson, your backend calls `POST /api/v1/playback/authorize` with your Secret Key to obtain a short-lived `authorizationToken` (`vf_auth_...`).
4. **Mount the Player in Your Frontend:** Pass `publishableKey` and `authorization` to `@verifyflux/sdk`, `@verifyflux/react`, or `<iframe src=".../embed/ASSET_ID?auth=...">`.

## Environment Variables
| Variable | Where Used | Description |
|---|---|---|
| `VERIFYFLUX_SECRET_KEY` | Backend only | `vf_sk_live_*` or `vf_sk_test_*` |
| `VERIFYFLUX_PUBLISHABLE_KEY` | Frontend | `vf_live_*` or `vf_test_*` |
| `VERIFYFLUX_API_URL` | Both | e.g. `https://verify-flux123.vercel.app/api` |
| `VERIFYFLUX_WEBHOOK_SECRET` | Backend only | `whsec_*` for verifying `X-VerifyFlux-Signature` |
