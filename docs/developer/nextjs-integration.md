# Next.js Integration

In Next.js App Router:
1. Fetch the short-lived `authorizationToken` in a **Server Component** or **Route Handler** (`app/api/video-auth/route.ts`) using `process.env.VERIFYFLUX_SECRET_KEY`.
2. Render `<VerifyFluxPlayer />` inside a `'use client'` component.

See [examples/nextjs](../../examples/nextjs) for a complete working example.
