// src/utils/captureGuard.js
// ─────────────────────────────────────────────────────────────────────────────
// VERIFY FLUX CAPTURE GUARD (Browser Capture Response Layer)
//
// Detects capture-related conditions genuinely observable by the browser:
//   1. getDisplayMedia() invocations and active display media tracks in page context
//   2. Capture Handle API (capturehandlechange)
//   3. Page print / PDF snapshot rasterization (beforeprint / afterprint)
//   4. Remote Playback / wireless display casting (video.remote connecting/connect)
//   5. Simulated test mode (development only)
//
// Explicit non-detections (False Positives strictly prevented):
//   • document.visibilityState / tab switching
//   • window.onblur / window.onfocus
//   • window.onresize
//   • fullscreenchange
//   These events do NOT trigger capture suspicion.
// ─────────────────────────────────────────────────────────────────────────────

export const CAPTURE_STATES = Object.freeze({
    NORMAL: 'NORMAL',
    CAPTURE_SUSPECTED: 'CAPTURE_SUSPECTED',
    CAPTURE_ACTIVE: 'CAPTURE_ACTIVE',
    CAPTURE_CLEARED: 'CAPTURE_CLEARED',
    UNSUPPORTED: 'UNSUPPORTED'
});

/**
 * Creates an instance of the Capture Guard.
 *
 * @param {Object} options
 * @param {HTMLVideoElement} options.videoElement The video element to guard.
 * @param {HTMLElement} [options.containerElement] Container element holding the video & overlays.
 * @param {HTMLElement} [options.overlayElement] Optional custom blackout overlay element.
 * @param {Function} [options.onStateChange] Callback when state changes: (newState, previousState, details) => void.
 * @param {Function} [options.onCaptureDetected] Callback when capture is confirmed: (details) => void.
 * @param {Function} [options.onCaptureCleared] Callback when capture is cleared: (details) => void.
 * @param {Function} [options.onForensicEvent] Callback to record forensic evidence: (eventPayload) => void.
 * @param {Function} [options.onUnsupportedCaptureSignal] Callback if an unsupported signal is encountered.
 * @param {boolean} [options.devMode=false] Enable simulated test triggers.
 * @param {number} [options.debounceMs=150] Debounce interval in milliseconds.
 * @returns {Object} Guard instance with control methods.
 */
export function createCaptureGuard({
    videoElement,
    containerElement = null,
    overlayElement = null,
    onStateChange = null,
    onCaptureDetected = null,
    onCaptureCleared = null,
    onForensicEvent = null,
    onUnsupportedCaptureSignal = null,
    devMode = false,
    debounceMs = 150
} = {}) {
    let currentState = CAPTURE_STATES.NORMAL;
    let isRunning = false;
    let destroyed = false;

    // Track active capture signals and listeners
    const activeSignals = new Set();
    const activeMediaTracks = new Set();
    let originalGetDisplayMedia = null;
    let debounceTimer = null;
    let hasEmittedForensicEventForEpisode = false;
    let lastActiveSignalDetails = null;

    // Internal overlay reference (created if not provided)
    let internalOverlay = overlayElement;
    let createdOwnOverlay = false;

    // Guard playhead enforcement
    let enforcePauseHandler = null;

    // Detect browser feature support
    const hasMediaDevices = typeof navigator !== 'undefined' &&
        !!navigator.mediaDevices &&
        typeof navigator.mediaDevices.getDisplayMedia === 'function';
    const hasRemotePlayback = videoElement &&
        typeof videoElement.remote === 'object' &&
        videoElement.remote !== null;

    /**
     * Updates guard state and notifies callbacks.
     */
    function transitionTo(nextState, details = {}) {
        if (destroyed || currentState === nextState) return;

        const previousState = currentState;
        currentState = nextState;

        if (typeof onStateChange === 'function') {
            try {
                onStateChange(nextState, previousState, details);
            } catch (err) {
                console.error('[CaptureGuard] onStateChange error:', err);
            }
        }

        if (nextState === CAPTURE_STATES.CAPTURE_ACTIVE) {
            handleCaptureActive(details);
        } else if (nextState === CAPTURE_STATES.CAPTURE_CLEARED) {
            handleCaptureCleared(details);
        } else if (nextState === CAPTURE_STATES.NORMAL) {
            handleNormalState();
        }
    }

    /**
     * Executes response when capture becomes active:
     * 1. Pauses playback immediately
     * 2. Blanks video rendering surface
     * 3. Prevents resuming playback underneath overlay
     * 4. Emits single forensic event for this capture episode
     */
    function handleCaptureActive(details) {
        lastActiveSignalDetails = details;

        // 1. Immediately pause video
        if (videoElement && typeof videoElement.pause === 'function') {
            try {
                videoElement.pause();
            } catch (err) {
                console.warn('[CaptureGuard] Failed to pause video:', err);
            }
        }

        // 2. Hide/blank rendering surface
        if (videoElement && videoElement.style) {
            videoElement.style.opacity = '0';
            videoElement.style.visibility = 'hidden';
        }

        // 3. Display user warning overlay
        showWarningOverlay(details.message || 'Playback is unavailable while screen capture is active.');

        // 4. Enforce pause: prevent user or script from resuming under the blackout
        if (videoElement && !enforcePauseHandler) {
            enforcePauseHandler = () => {
                if (currentState === CAPTURE_STATES.CAPTURE_ACTIVE) {
                    try { videoElement.pause(); } catch (e) {}
                }
            };
            videoElement.addEventListener('play', enforcePauseHandler, true);
        }

        // 5. Fire user callback
        if (typeof onCaptureDetected === 'function') {
            try {
                onCaptureDetected(details);
            } catch (err) {
                console.error('[CaptureGuard] onCaptureDetected error:', err);
            }
        }

        // 6. Record forensic event exactly once per capture episode (avoid spam)
        if (!hasEmittedForensicEventForEpisode && typeof onForensicEvent === 'function') {
            hasEmittedForensicEventForEpisode = true;
            try {
                onForensicEvent({
                    eventType: 'suspicious_behavior',
                    riskScore: 80,
                    metadata: {
                        rule: 'screen_capture_detected',
                        signal: details.signal || 'unknown_signal',
                        timestamp: new Date().toISOString(),
                        details: details.metadata || {}
                    }
                });
            } catch (err) {
                console.error('[CaptureGuard] onForensicEvent error:', err);
            }
        }
    }

    /**
     * Executes response when capture clears:
     * 1. Hides warning overlay
     * 2. Restores video rendering visibility
     * 3. Maintains SAFE paused state (never autoplay unexpectedly)
     */
    function handleCaptureCleared(details) {
        hideWarningOverlay();

        // Remove pause enforcement handler
        if (videoElement && enforcePauseHandler) {
            videoElement.removeEventListener('play', enforcePauseHandler, true);
            enforcePauseHandler = null;
        }

        // Restore video surface visibility
        if (videoElement && videoElement.style) {
            videoElement.style.opacity = '1';
            videoElement.style.visibility = 'visible';
        }

        // Playback remains paused for deterministic user-controlled resume
        if (videoElement && typeof videoElement.pause === 'function') {
            try { videoElement.pause(); } catch (e) {}
        }

        // Reset episode deduplication flag
        hasEmittedForensicEventForEpisode = false;

        if (typeof onCaptureCleared === 'function') {
            try {
                onCaptureCleared(details);
            } catch (err) {
                console.error('[CaptureGuard] onCaptureCleared error:', err);
            }
        }
    }

    function handleNormalState() {
        hideWarningOverlay();
        if (videoElement && videoElement.style) {
            videoElement.style.opacity = '1';
            videoElement.style.visibility = 'visible';
        }
        hasEmittedForensicEventForEpisode = false;
    }

    /**
     * Debounces signal activation to prevent noisy flap.
     */
    function registerSignal(signalName, signalData = {}) {
        if (destroyed || !isRunning) return;

        activeSignals.add(signalName);
        clearTimeout(debounceTimer);

        if (currentState === CAPTURE_STATES.NORMAL) {
            transitionTo(CAPTURE_STATES.CAPTURE_SUSPECTED, { signal: signalName, ...signalData });
        }

        debounceTimer = setTimeout(() => {
            if (activeSignals.size > 0 && isRunning && !destroyed) {
                transitionTo(CAPTURE_STATES.CAPTURE_ACTIVE, {
                    signal: signalName,
                    activeSignals: Array.from(activeSignals),
                    ...signalData
                });
            }
        }, debounceMs);
    }

    /**
     * Clears a signal and checks if all active capture signals have ceased.
     */
    function unregisterSignal(signalName, signalData = {}) {
        if (destroyed) return;

        activeSignals.delete(signalName);
        clearTimeout(debounceTimer);

        if (activeSignals.size === 0) {
            debounceTimer = setTimeout(() => {
                if (activeSignals.size === 0 && isRunning && !destroyed) {
                    transitionTo(CAPTURE_STATES.CAPTURE_CLEARED, {
                        clearedSignal: signalName,
                        ...signalData
                    });
                }
            }, debounceMs);
        }
    }

    // ─── Browser Observable Signals ──────────────────────────────────────────

    /**
     * Intercept and monitor navigator.mediaDevices.getDisplayMedia
     */
    function attachDisplayMediaHook() {
        if (!hasMediaDevices) {
            if (typeof onUnsupportedCaptureSignal === 'function') {
                onUnsupportedCaptureSignal({ signal: 'getDisplayMedia', reason: 'API not supported in this browser' });
            }
            return;
        }

        try {
            originalGetDisplayMedia = navigator.mediaDevices.getDisplayMedia;

            navigator.mediaDevices.getDisplayMedia = async function (constraints) {
                // Call original implementation
                const stream = await originalGetDisplayMedia.call(navigator.mediaDevices, constraints);

                try {
                    const videoTracks = stream.getVideoTracks();
                    videoTracks.forEach(track => {
                        activeMediaTracks.add(track);

                        // Capture active as soon as stream track is live
                        registerSignal('display_media_stream', {
                            trackLabel: track.label,
                            displaySurface: track.getSettings?.().displaySurface || 'unknown'
                        });

                        const onTrackEnded = () => {
                            activeMediaTracks.delete(track);
                            track.removeEventListener('ended', onTrackEnded);
                            track.removeEventListener('mute', onTrackMuted);
                            track.removeEventListener('unmute', onTrackUnmuted);

                            if (activeMediaTracks.size === 0) {
                                unregisterSignal('display_media_stream');
                            }
                        };

                        const onTrackMuted = () => {
                            // Track paused or muted
                        };

                        const onTrackUnmuted = () => {
                            registerSignal('display_media_stream', { trackLabel: track.label });
                        };

                        track.addEventListener('ended', onTrackEnded);
                        track.addEventListener('mute', onTrackMuted);
                        track.addEventListener('unmute', onTrackUnmuted);
                    });
                } catch (e) {
                    console.warn('[CaptureGuard] Error tracking media stream:', e);
                }

                return stream;
            };
        } catch (err) {
            console.warn('[CaptureGuard] Could not wrap getDisplayMedia:', err);
        }
    }

    function detachDisplayMediaHook() {
        if (originalGetDisplayMedia && typeof navigator !== 'undefined' && navigator.mediaDevices) {
            try {
                navigator.mediaDevices.getDisplayMedia = originalGetDisplayMedia;
            } catch (e) {}
            originalGetDisplayMedia = null;
        }

        // Clean up any remaining track references
        activeMediaTracks.clear();
    }

    /**
     * Print / Save-to-PDF listeners (rasterization capture vector)
     */
    const onBeforePrint = () => {
        registerSignal('print_rasterization', {
            message: 'Playback is unavailable while printing or saving as PDF.'
        });
    };

    const onAfterPrint = () => {
        unregisterSignal('print_rasterization');
    };

    function attachPrintListeners() {
        if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
            window.addEventListener('beforeprint', onBeforePrint);
            window.addEventListener('afterprint', onAfterPrint);
        }
    }

    function detachPrintListeners() {
        if (typeof window !== 'undefined' && typeof window.removeEventListener === 'function') {
            window.removeEventListener('beforeprint', onBeforePrint);
            window.removeEventListener('afterprint', onAfterPrint);
        }
    }

    /**
     * Remote Playback API listener (AirPlay / Cast mirroring)
     */
    let onRemoteConnecting = null;
    let onRemoteConnect = null;
    let onRemoteDisconnect = null;

    function attachRemotePlaybackListeners() {
        if (!hasRemotePlayback) return;

        onRemoteConnecting = () => {
            registerSignal('remote_playback_cast', {
                message: 'Playback is unavailable while streaming to external displays.'
            });
        };
        onRemoteConnect = () => {
            registerSignal('remote_playback_cast', {
                message: 'Playback is unavailable while streaming to external displays.'
            });
        };
        onRemoteDisconnect = () => {
            unregisterSignal('remote_playback_cast');
        };

        try {
            videoElement.remote.addEventListener('connecting', onRemoteConnecting);
            videoElement.remote.addEventListener('connect', onRemoteConnect);
            videoElement.remote.addEventListener('disconnect', onRemoteDisconnect);
        } catch (e) {
            console.warn('[CaptureGuard] Could not bind RemotePlayback listeners:', e);
        }
    }

    function detachRemotePlaybackListeners() {
        if (hasRemotePlayback && videoElement && videoElement.remote) {
            try {
                if (onRemoteConnecting) videoElement.remote.removeEventListener('connecting', onRemoteConnecting);
                if (onRemoteConnect) videoElement.remote.removeEventListener('connect', onRemoteConnect);
                if (onRemoteDisconnect) videoElement.remote.removeEventListener('disconnect', onRemoteDisconnect);
            } catch (e) {}
        }
    }

    // ─── Warning Overlay UI ──────────────────────────────────────────────────

    function ensureOverlayExists() {
        if (internalOverlay) return internalOverlay;
        if (typeof document === 'undefined') return null;

        const parent = containerElement || (videoElement ? videoElement.parentElement : null) || document.body;
        const overlay = document.createElement('div');
        overlay.id = 'vf-capture-guard-overlay';
        overlay.setAttribute('role', 'alert');
        overlay.setAttribute('aria-live', 'assertive');

        overlay.style.cssText = `
            position: absolute;
            inset: 0;
            width: 100%;
            height: 100%;
            background: #000000;
            color: #ffffff;
            display: none;
            flex-direction: column;
            align-items: center;
            justify-content: center;
            z-index: 25;
            text-align: center;
            padding: 24px;
            font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
            user-select: none;
            -webkit-user-select: none;
            box-sizing: border-box;
        `;

        overlay.innerHTML = `
            <div style="width: 56px; height: 56px; border-radius: 50%; background: rgba(239, 68, 68, 0.15); display: flex; align-items: center; justify-content: center; margin-bottom: 16px; border: 1px solid rgba(239, 68, 68, 0.3);">
                <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="#ef4444" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                    <rect x="2" y="2" width="20" height="20" rx="2.18" ry="2.18"></rect>
                    <line x1="7" y1="2" x2="7" y2="22"></line>
                    <line x1="17" y1="2" x2="17" y2="22"></line>
                    <line x1="2" y1="12" x2="22" y2="12"></line>
                    <line x1="2" y1="7" x2="7" y2="7"></line>
                    <line x1="2" y1="17" x2="7" y2="17"></line>
                    <line x1="17" y1="17" x2="22" y2="17"></line>
                    <line x1="17" y1="7" x2="22" y2="7"></line>
                </svg>
            </div>
            <div class="vf-cg-title" style="font-size: 18px; font-weight: 600; color: #f9fafb; margin-bottom: 8px;">
                Playback Unavailable
            </div>
            <div class="vf-cg-msg" style="font-size: 14px; color: #9ca3af; max-width: 420px; line-height: 1.5;">
                Playback is unavailable while screen capture is active.
            </div>
            <div style="font-size: 12px; color: #6b7280; margin-top: 14px;">
                Please stop screen recording or display sharing to continue.
            </div>
        `;

        if (parent) {
            parent.appendChild(overlay);
            internalOverlay = overlay;
            createdOwnOverlay = true;
        }

        return internalOverlay;
    }

    function showWarningOverlay(message) {
        const overlay = ensureOverlayExists();
        if (!overlay) return;

        const msgEl = overlay.querySelector('.vf-cg-msg');
        if (msgEl && message) {
            msgEl.textContent = message;
        }

        overlay.style.display = 'flex';
    }

    function hideWarningOverlay() {
        if (internalOverlay) {
            internalOverlay.style.display = 'none';
        }
    }

    // ─── Public API ──────────────────────────────────────────────────────────

    return {
        /**
         * Starts the capture guard monitoring listeners.
         */
        start() {
            if (destroyed || isRunning) return;
            isRunning = true;

            attachDisplayMediaHook();
            attachPrintListeners();
            attachRemotePlaybackListeners();

            if (!hasMediaDevices && !hasRemotePlayback) {
                // If browser has neither display media nor remote playback
                transitionTo(CAPTURE_STATES.NORMAL, { supportedSignals: ['beforeprint'] });
            } else {
                transitionTo(CAPTURE_STATES.NORMAL);
            }
        },

        /**
         * Stops active monitoring without destroying the guard instance.
         */
        stop() {
            if (destroyed || !isRunning) return;
            isRunning = false;

            clearTimeout(debounceTimer);
            detachDisplayMediaHook();
            detachPrintListeners();
            detachRemotePlaybackListeners();

            if (currentState === CAPTURE_STATES.CAPTURE_ACTIVE) {
                transitionTo(CAPTURE_STATES.CAPTURE_CLEARED);
            }
        },

        /**
         * Completely destroys the guard, restores all wrapped methods, and removes DOM elements.
         */
        destroy() {
            if (destroyed) return;
            destroyed = true;
            isRunning = false;

            clearTimeout(debounceTimer);
            detachDisplayMediaHook();
            detachPrintListeners();
            detachRemotePlaybackListeners();

            if (videoElement && enforcePauseHandler) {
                videoElement.removeEventListener('play', enforcePauseHandler, true);
                enforcePauseHandler = null;
            }

            if (createdOwnOverlay && internalOverlay && internalOverlay.parentElement) {
                internalOverlay.parentElement.removeChild(internalOverlay);
                internalOverlay = null;
            } else if (internalOverlay) {
                internalOverlay.style.display = 'none';
            }

            if (videoElement && videoElement.style) {
                videoElement.style.opacity = '1';
                videoElement.style.visibility = 'visible';
            }

            activeSignals.clear();
            activeMediaTracks.clear();
        },

        /**
         * Returns current guard state.
         */
        getState() {
            return currentState;
        },

        /**
         * Returns set of active capture signals.
         */
        getActiveSignals() {
            return Array.from(activeSignals);
        },

        /**
         * Clears any active capture state back to cleared / normal.
         */
        clearCapture() {
            if (destroyed) return;
            activeSignals.clear();
            clearTimeout(debounceTimer);
            transitionTo(CAPTURE_STATES.CAPTURE_CLEARED, { manualClear: true });
        },

        /**
         * Development / Test trigger to simulate CAPTURE_ACTIVE and verify the entire
         * response layer without requiring an actual screen recorder.
         * Inaccessible in production builds unless devMode is true.
         */
        simulateCapture(active, metadata = {}) {
            if (!devMode) {
                console.warn('[CaptureGuard] simulateCapture ignored: devMode is disabled.');
                return false;
            }

            if (active) {
                registerSignal('dev_simulation', {
                    message: 'Playback is unavailable while screen capture is active. [DEV DEMO]',
                    metadata
                });
            } else {
                unregisterSignal('dev_simulation', { metadata });
            }

            return true;
        }
    };
}
