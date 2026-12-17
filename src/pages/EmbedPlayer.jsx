import React, { useEffect, useRef, useState } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import { createCaptureGuard, CAPTURE_STATES } from '../utils/captureGuard';

export default function EmbedPlayer() {
  const { assetId } = useParams();
  const [searchParams] = useSearchParams();
  const authToken = searchParams.get('auth') || '';
  const sessionId = searchParams.get('sessionId') || '';

  const videoRef = useRef(null);
  const wrapRef = useRef(null);
  const overlayRef = useRef(null);
  const [status, setStatus] = useState('authorizing'); // authorizing | ready | error | revoked
  const [errorMsg, setErrorMsg] = useState('');

  const postToParent = (type, payload = {}) => {
    if (typeof window !== 'undefined' && window.parent && window.parent !== window) {
      window.parent.postMessage(
        {
          source: 'verifyflux-player',
          type,
          assetId,
          sessionId,
          payload,
        },
        '*'
      );
    }
  };

  useEffect(() => {
    if (!assetId || !authToken) {
      setStatus('error');
      setErrorMsg('Missing playback authorization token.');
      postToParent('error', { code: 'missing_authorization' });
      return undefined;
    }

    setStatus('ready');
    postToParent('ready', { assetId, sessionId });

    let guard = null;
    if (videoRef.current) {
      guard = createCaptureGuard({
        videoElement: videoRef.current,
        containerElement: wrapRef.current,
        overlayElement: overlayRef.current,
        devMode: false,
        onStateChange: (next) => {
          if (next === CAPTURE_STATES.CAPTURE_ACTIVE) {
            postToParent('security_warning', { state: next });
          }
        },
      });
      guard.start();
    }

    const onParentCommand = (event) => {
      if (!event.data || event.data.target !== 'verifyflux-player') return;
      if (event.data.command === 'play') videoRef.current?.play?.();
      if (event.data.command === 'pause') videoRef.current?.pause?.();
      if (event.data.command === 'revoke') {
        videoRef.current?.pause?.();
        setStatus('revoked');
        setErrorMsg('Playback session revoked.');
      }
    };
    window.addEventListener('message', onParentCommand);

    return () => {
      window.removeEventListener('message', onParentCommand);
      guard?.destroy();
    };
  }, [assetId, authToken, sessionId]);

  return (
    <div
      ref={wrapRef}
      style={{
        position: 'relative',
        width: '100vw',
        height: '100vh',
        background: '#000',
        color: '#fff',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        overflow: 'hidden',
        fontFamily: 'system-ui, sans-serif',
      }}
    >
      {status === 'ready' ? (
        <video
          ref={videoRef}
          controls
          playsInline
          disableRemotePlayback
          onPlay={() => postToParent('play')}
          onPause={() => postToParent('pause')}
          onEnded={() => postToParent('ended')}
          style={{ width: '100%', height: '100%', objectFit: 'contain' }}
        />
      ) : (
        <div style={{ textAlign: 'center', padding: '24px' }}>
          <div style={{ fontSize: '16px', fontWeight: 600, marginBottom: '6px' }}>
            {status === 'revoked' ? 'Session Revoked' : 'Playback Unavailable'}
          </div>
          <div style={{ fontSize: '13px', color: '#94a3b8' }}>{errorMsg}</div>
        </div>
      )}

      <div
        ref={overlayRef}
        role="alert"
        style={{
          position: 'absolute',
          inset: 0,
          background: '#000',
          color: '#fff',
          display: 'none',
          alignItems: 'center',
          justifyContent: 'center',
          textAlign: 'center',
          padding: '24px',
          zIndex: 20,
        }}
      >
        <div className="vf-cg-msg">
          Protected content detected. Playback has been temporarily paused for security.
        </div>
      </div>
    </div>
  );
}
