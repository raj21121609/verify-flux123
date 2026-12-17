# Troubleshooting

- **`secret_key_in_browser` error:** You passed `vf_sk_*` to `@verifyflux/sdk`. Use `vf_live_*` or `vf_test_*` in the browser and keep `vf_sk_*` on your backend.
- **`409 authorization_replayed`:** Each `vf_auth_*` token is single-use. Fetch a fresh token from your backend for each new playback session.
- **Iframe `ready` event not firing:** Ensure `playerOrigin` matches the iframe's `src` origin and `sandbox="allow-scripts allow-same-origin"` is set.
