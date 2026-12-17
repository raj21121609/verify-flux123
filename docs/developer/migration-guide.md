# Migration Guide

Existing single-user VerifyFlux assets (`owner_email`) continue working without changes:
1. Run `supabase/migrations/202612170001_developer_platform.sql` in Supabase.
2. Open `/app/developers` while signed in — VerifyFlux automatically provisions an `organizations` row and a default `vf_test_*` publishable key for your `owner_email`.
3. Existing `/api/save`, `/api/unlock`, `/api/checkpoint`, `/api/kill`, and `/api/dashboard` endpoints remain intact.
