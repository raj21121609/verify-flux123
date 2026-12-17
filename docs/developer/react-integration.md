# React Integration (`@verifyflux/react`)

```jsx
import { VerifyFluxPlayer } from '@verifyflux/react';

export function LessonPlayer({ authorization, assetId }) {
  return (
    <VerifyFluxPlayer
      publishableKey={import.meta.env.VITE_VERIFYFLUX_PUBLISHABLE_KEY}
      apiBaseUrl="https://verify-flux123.vercel.app/api"
      playerOrigin="https://verify-flux123.vercel.app"
      assetId={assetId}
      authorization={authorization}
      onReady={() => console.log('Ready')}
      onError={(err) => console.error(err)}
      onSessionRevoked={() => alert('Your session was revoked')}
    />
  );
}
```

`VerifyFluxPlayer` guards against React 18 Strict Mode double-effect mounting so duplicate playback sessions are not created, and automatically calls `player.destroy()` on unmount.
