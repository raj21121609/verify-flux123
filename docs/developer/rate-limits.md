# Rate Limits

`/api/v1/*` endpoints enforce a sliding-window rate limit (default **120 requests/minute** per organization + key prefix) and return `X-RateLimit-Limit`, `X-RateLimit-Remaining`, and `X-RateLimit-Reset` headers. Exceeding the limit returns HTTP `429 rate_limit_exceeded`.
