import React, { useEffect, useRef, useState } from 'react';
import VerifyFlux from '../../sdk/src/index.js';

export function useVerifyFlux({ publishableKey, apiBaseUrl, playerOrigin } = {}) {
    const [client, setClient] = useState(null);
    const [error, setError] = useState(null);
    const [ready, setReady] = useState(false);

    useEffect(() => {
        if (!publishableKey) return undefined;
        let active = true;
        try {
            const vf = new VerifyFlux({ publishableKey, apiBaseUrl, playerOrigin });
            vf.initialize()
                .then(() => {
                    if (active) {
                        setClient(vf);
                        setReady(true);
                    }
                })
                .catch((err) => {
                    if (active) setError(err);
                });
        } catch (err) {
            setError(err);
        }
        return () => {
            active = false;
        };
    }, [publishableKey, apiBaseUrl, playerOrigin]);

    return { client, ready, error };
}

export function VerifyFluxPlayer({
    publishableKey,
    assetId,
    authorization,
    apiBaseUrl,
    playerOrigin,
    mode = 'iframe',
    src = null,
    className = '',
    style = {},
    onReady,
    onPlay,
    onPause,
    onEnded,
    onError,
    onSecurityWarning,
    onSessionRevoked
}) {
    const containerRef = useRef(null);
    const playerRef = useRef(null);
    const mountedAuthRef = useRef(null);

    useEffect(() => {
        if (!publishableKey || !assetId || !authorization || !containerRef.current) {
            return undefined;
        }

        // Strict Mode guard: avoid duplicate playback sessions for the same token
        let cancelled = false;
        if (mountedAuthRef.current === authorization && playerRef.current) {
            return undefined;
        }
        mountedAuthRef.current = authorization;

        const vf = new VerifyFlux({ publishableKey, apiBaseUrl, playerOrigin });
        vf.createPlayer({
            assetId,
            authorization,
            container: containerRef.current,
            mode,
            src
        })
            .then((player) => {
                if (cancelled) {
                    player.destroy();
                    return;
                }
                playerRef.current = player;
                if (onReady) player.on('ready', onReady);
                if (onPlay) player.on('play', onPlay);
                if (onPause) player.on('pause', onPause);
                if (onEnded) player.on('ended', onEnded);
                if (onError) player.on('error', onError);
                if (onSecurityWarning) player.on('security_warning', onSecurityWarning);
                if (onSessionRevoked) player.on('session_revoked', onSessionRevoked);
            })
            .catch((err) => {
                if (!cancelled && onError) onError(err);
            });

        return () => {
            cancelled = true;
            if (playerRef.current) {
                const p = playerRef.current;
                playerRef.current = null;
                p.destroy();
            }
        };
    }, [publishableKey, assetId, authorization, apiBaseUrl, playerOrigin, mode, src]);

    return React.createElement('div', {
        ref: containerRef,
        className,
        style: { width: '100%', minHeight: '360px', ...style }
    });
}

export default VerifyFluxPlayer;
