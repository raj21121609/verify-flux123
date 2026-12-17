import React, { useEffect, useState } from 'react';
import { VerifyFluxPlayer } from '../../packages/react/src/index.js';

export default function CourseLesson({ assetId, backendUrl = 'http://localhost:4000' }) {
  const [authorization, setAuthorization] = useState('');

  useEffect(() => {
    fetch(`${backendUrl}/api/authorize-lesson`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ assetId, userId: 'student_react_01' })
    })
      .then((r) => r.json())
      .then((d) => setAuthorization(d.authorizationToken || ''));
  }, [assetId, backendUrl]);

  if (!authorization) return <div>Authorizing protected stream...</div>;

  return (
    <VerifyFluxPlayer
      publishableKey={import.meta.env.VITE_VERIFYFLUX_PUBLISHABLE_KEY}
      apiBaseUrl={import.meta.env.VITE_VERIFYFLUX_API_URL}
      playerOrigin={import.meta.env.VITE_VERIFYFLUX_PLAYER_ORIGIN}
      assetId={assetId}
      authorization={authorization}
      onReady={() => console.log('Ready')}
      onError={(err) => console.error(err)}
      onSessionRevoked={() => alert('Session revoked')}
    />
  );
}
