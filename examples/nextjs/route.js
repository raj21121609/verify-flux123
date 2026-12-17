// Next.js App Router: Server Route Handler + Client Player
// File: app/api/video-auth/route.js
export async function POST(req) {
  const { assetId, userId } = await req.json();
  const res = await fetch(`${process.env.NEXT_PUBLIC_VERIFYFLUX_API_URL}/v1/playback/authorize`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${process.env.VERIFYFLUX_SECRET_KEY}`
    },
    body: JSON.stringify({ assetId, externalUserId: userId, ttlSeconds: 300 })
  });
  const data = await res.json();
  return Response.json(data, { status: res.status });
}
