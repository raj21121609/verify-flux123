// src/utils/captureGuard.js
// ─────────────────────────────────────────────────────────────────────────────
// VERIFY FLUX CAPTURE GUARD (Browser Capture Detection & Protection Engine)
//
// Observable browser signals:
//   1. Display-media capture (navigator.mediaDevices.getDisplayMedia + tracks)
//   2. Capture Handle API metadata on display tracks where supported
//   3. Print / PDF rasterization (beforeprint / afterprint)
//   4. Remote Playback / wireless display casting (video.remote)
//   5. Contextual telemetry (visibilitychange, blur/focus, fullscreen, resize)
//      — NEVER triggers confirmed screen-recording protection
//   6. Development-only simulation (never reported as genuine capture)
// ─────────────────────────────────────────────────────────────────────────────

function __vfCaptureGuardBundle() {
const CAPTURE_STATES = Object.freeze({
    IDLE: 'IDLE',
    NORMAL: 'NORMAL',
    CAPTURE_SUSPECTED: 'CAPTURE_SUSPECTED',
    CAPTURE_ACTIVE: 'CAPTURE_ACTIVE',
    CAPTURE_CLEARED: 'CAPTURE_CLEARED',
    UNSUPPORTED: 'UNSUPPORTED',
    DESTROYED: 'DESTROYED'
});

const DETECTION_EVENT_TYPES = Object.freeze({
    DISPLAY_CAPTURE_DETECTED: 'display_capture_detected',
    DISPLAY_CAPTURE_ENDED: 'display_capture_ended',
    PRINT_ATTEMPT: 'print_attempt',
    REMOTE_PLAYBACK_STARTED: 'remote_playback_started',
    REMOTE_PLAYBACK_ENDED: 'remote_playback_ended',
    CONTEXTUAL_VISIBILITY_CHANGE: 'contextual_visibility_change',
    CONTEXTUAL_FOCUS_CHANGE: 'contextual_focus_change',
    SIMULATED_OS_CAPTURE: 'simulated_os_capture'
});

const OS_SIMULATION_STATES = Object.freeze({
    READY: 'Ready',
    SIMULATING: 'Simulating OS recording',
    PROTECTION_ACTIVE: 'Protection active',
    STOPPED: 'Simulation stopped'
});

const SIGNAL_CLASSIFICATIONS = Object.freeze({
    CONFIRMED_BROWSER_SIGNAL: 'confirmed_browser_signal',
    RISK_SIGNAL: 'risk_signal',
    CONTEXTUAL_SIGNAL: 'contextual_signal',
    SIMULATED_EVENT: 'simulated_event'
});

const DEFAULT_PROTECTION_POLICY = Object.freeze({
    pauseOnCapture: true,
    concealOnCapture: true,
    showWarning: true,
    reportSecurityEvents: true,
    protectDuringPrint: true,
    remotePlaybackPolicy: 'block' // 'block' | 'warn' | 'monitor'
});

/**
 * Shared global hook manager for navigator.mediaDevices.getDisplayMedia.
 * Ensures multiple CaptureGuard instances share one wrapper and never
 * overwrite another component's newer wrapper on teardown.
 */
function getDisplayMediaHookManager() {
    const root = typeof globalThis !== 'undefined' ? globalThis : {};
    const KEY = '__VF_CAPTURE_GUARD_DISPLAY_MEDIA_MANAGER__';

    if (!root[KEY]) {
        root[KEY] = {
            mediaDevicesRef: null,
            originalFn: null,
            wrapperFn: null,
            subscribers: new Set(),

            subscribe(onStream) {
                if (typeof navigator === 'undefined' || !navigator.mediaDevices ||
                    typeof navigator.mediaDevices.getDisplayMedia !== 'function') {
                    return null;
                }

                const md = navigator.mediaDevices;

                if (this.mediaDevicesRef && this.mediaDevicesRef !== md) {
                    this.mediaDevicesRef = null;
                    this.originalFn = null;
                    this.wrapperFn = null;
                    this.subscribers.clear();
                }

                if (!this.wrapperFn) {
                    const mgr = this;
                    this.mediaDevicesRef = md;
                    this.originalFn = md.getDisplayMedia;
                    this.wrapperFn = async function vfDisplayMediaWrapper(constraints) {
                        const stream = await mgr.originalFn.call(this, constraints);
                        mgr.subscribers.forEach((cb) => {
                            try {
                                cb(stream);
                            } catch (err) {
                                console.warn('[CaptureGuard] DisplayMedia subscriber error:', err);
                            }
                        });
                        return stream;
                    };

                    try {
                        md.getDisplayMedia = this.wrapperFn;
                    } catch (err) {
                        this.mediaDevicesRef = null;
                        this.originalFn = null;
                        this.wrapperFn = null;
                        throw err;
                    }
                }

                this.subscribers.add(onStream);
                return onStream;
            },

            unsubscribe(token) {
                if (!token) return;
                this.subscribers.delete(token);

                if (this.subscribers.size === 0 && this.mediaDevicesRef && this.wrapperFn) {
                    try {
                        if (this.mediaDevicesRef.getDisplayMedia === this.wrapperFn) {
                            this.mediaDevicesRef.getDisplayMedia = this.originalFn;
                        }
                    } catch (e) { /* ignore read-only environments */ }
                    this.mediaDevicesRef = null;
                    this.originalFn = null;
                    this.wrapperFn = null;
                }
            }
        };
    }

    return root[KEY];
}

/**
 * Creates a CaptureGuard instance for a <video> element and optional watermark surfaces.
 */
function createCaptureGuard({
    videoElement,
    containerElement = null,
    overlayElement = null,
    watermarkElements = [],
    policy = {},
    getSessionInfo = null,
    onStateChange = null,
    onDetectionEvent = null,
    onContextualSignal = null,
    onCaptureDetected = null,
    onCaptureCleared = null,
    onForensicEvent = null,
    onUnsupportedCaptureSignal = null,
    devMode = false,
    debounceMs = 150
} = {}) {
    const p = policy && typeof policy === 'object' ? policy : {};
    const resolvedPolicy = Object.freeze({
        pauseOnCapture: typeof p.pauseOnCapture === 'boolean' ? p.pauseOnCapture : DEFAULT_PROTECTION_POLICY.pauseOnCapture,
        concealOnCapture: typeof p.concealOnCapture === 'boolean' ? p.concealOnCapture : DEFAULT_PROTECTION_POLICY.concealOnCapture,
        showWarning: typeof p.showWarning === 'boolean' ? p.showWarning : DEFAULT_PROTECTION_POLICY.showWarning,
        reportSecurityEvents: typeof p.reportSecurityEvents === 'boolean' ? p.reportSecurityEvents : DEFAULT_PROTECTION_POLICY.reportSecurityEvents,
        protectDuringPrint: typeof p.protectDuringPrint === 'boolean' ? p.protectDuringPrint : DEFAULT_PROTECTION_POLICY.protectDuringPrint,
        remotePlaybackPolicy: ['block', 'warn', 'monitor'].includes(p.remotePlaybackPolicy)
            ? p.remotePlaybackPolicy
            : DEFAULT_PROTECTION_POLICY.remotePlaybackPolicy
    });

    const ALLOWED_TRANSITIONS = {
        [CAPTURE_STATES.IDLE]: new Set([CAPTURE_STATES.NORMAL, CAPTURE_STATES.DESTROYED]),
        [CAPTURE_STATES.NORMAL]: new Set([CAPTURE_STATES.CAPTURE_SUSPECTED, CAPTURE_STATES.IDLE, CAPTURE_STATES.DESTROYED]),
        [CAPTURE_STATES.CAPTURE_SUSPECTED]: new Set([CAPTURE_STATES.CAPTURE_ACTIVE, CAPTURE_STATES.CAPTURE_CLEARED, CAPTURE_STATES.NORMAL, CAPTURE_STATES.IDLE, CAPTURE_STATES.DESTROYED]),
        [CAPTURE_STATES.CAPTURE_ACTIVE]: new Set([CAPTURE_STATES.CAPTURE_CLEARED, CAPTURE_STATES.IDLE, CAPTURE_STATES.DESTROYED]),
        [CAPTURE_STATES.CAPTURE_CLEARED]: new Set([CAPTURE_STATES.CAPTURE_SUSPECTED, CAPTURE_STATES.NORMAL, CAPTURE_STATES.IDLE, CAPTURE_STATES.DESTROYED]),
        [CAPTURE_STATES.UNSUPPORTED]: new Set([CAPTURE_STATES.NORMAL, CAPTURE_STATES.IDLE, CAPTURE_STATES.DESTROYED]),
        [CAPTURE_STATES.DESTROYED]: new Set([CAPTURE_STATES.IDLE])
    };

    let currentState = CAPTURE_STATES.IDLE;
    let isRunning = false;
    let destroyed = false;

    const activeSignals = new Map();
    const trackCleanups = new Map();
    const savedStyles = new Map();
    const contextualThrottle = new Map();

    let displayMediaToken = null;
    let debounceTimer = null;
    let hasEmittedForensicEventForEpisode = false;
    let episodeCounter = 0;
    let currentEpisodeId = null;
    let printProtectionActive = false;

    let internalOverlay = overlayElement;
    let createdOwnOverlay = false;
    let enforcePauseHandler = null;
    let printListenersAttached = false;
    let remoteListenersAttached = false;
    let contextualListenersAttached = false;

    function detectCapabilities() {
        const hasMediaDevices = typeof navigator !== 'undefined' &&
            !!navigator.mediaDevices &&
            typeof navigator.mediaDevices.getDisplayMedia === 'function';
        const hasRemotePlayback = Boolean(
            videoElement &&
            typeof videoElement.remote === 'object' &&
            videoElement.remote !== null &&
            typeof videoElement.remote.addEventListener === 'function'
        );
        const hasCaptureHandle = typeof navigator !== 'undefined' &&
            !!navigator.mediaDevices &&
            typeof navigator.mediaDevices.setCaptureHandleConfig === 'function';
        return { hasMediaDevices, hasRemotePlayback, hasCaptureHandle };
    }

    function readSessionInfo() {
        if (typeof getSessionInfo === 'function') {
            try {
                return getSessionInfo() || {};
            } catch (e) {
                return {};
            }
        }
        return {};
    }

    function buildStructuredEvent(eventType, detectionSource, classification, extra = {}) {
        return {
            eventType,
            detectionSource,
            timestamp: new Date().toISOString(),
            classification,
            isSimulated: Boolean(extra.isSimulated),
            sessionInfo: readSessionInfo(),
            protectionResponse: Array.isArray(extra.protectionResponse) ? extra.protectionResponse : [],
            details: extra.details || {}
        };
    }

    function emitDetectionEvent(eventObj) {
        if (typeof onDetectionEvent === 'function') {
            try {
                onDetectionEvent(eventObj);
            } catch (err) {
                console.error('[CaptureGuard] onDetectionEvent error:', err);
            }
        }
    }

    function getConcealableTargets() {
        const targets = [];
        if (videoElement) targets.push(videoElement);
        if (Array.isArray(watermarkElements)) {
            watermarkElements.forEach((el) => {
                if (el && el.style && !targets.includes(el)) targets.push(el);
            });
        }
        return targets;
    }

    function concealTargets() {
        const targets = getConcealableTargets();
        targets.forEach((el) => {
            if (!el.style) return;
            if (!savedStyles.has(el)) {
                savedStyles.set(el, {
                    opacity: el.style.opacity ?? '',
                    visibility: el.style.visibility ?? '',
                    pointerEvents: el.style.pointerEvents ?? ''
                });
            }
            el.style.opacity = '0';
            el.style.visibility = 'hidden';
            el.style.pointerEvents = 'none';
        });
    }

    function restoreTargets() {
        savedStyles.forEach((orig, el) => {
            if (!el || !el.style) return;
            el.style.opacity = orig.opacity !== '' ? orig.opacity : '1';
            el.style.visibility = orig.visibility !== '' ? orig.visibility : 'visible';
            el.style.pointerEvents = orig.pointerEvents;
        });
        savedStyles.clear();

        // Ensure primary video element is visible if no saved entry existed
        if (videoElement && videoElement.style) {
            if (!videoElement.style.opacity || videoElement.style.opacity === '0') {
                videoElement.style.opacity = '1';
            }
            if (!videoElement.style.visibility || videoElement.style.visibility === 'hidden') {
                videoElement.style.visibility = 'visible';
            }
        }
    }

    function transitionTo(nextState, details = {}) {
        if (currentState === nextState) return false;
        const allowed = ALLOWED_TRANSITIONS[currentState];
        if (!allowed || !allowed.has(nextState)) return false;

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

        return true;
    }

    function getActiveResponseActions(details = {}) {
        const actions = [];
        if (details.signal === 'remote_playback_cast') {
            if (resolvedPolicy.remotePlaybackPolicy === 'monitor') return [];
            if (resolvedPolicy.remotePlaybackPolicy === 'warn') {
                if (resolvedPolicy.showWarning) actions.push('overlay');
                return actions;
            }
        }
        if (resolvedPolicy.pauseOnCapture) actions.push('pause');
        if (resolvedPolicy.concealOnCapture) actions.push('conceal');
        if (resolvedPolicy.showWarning) actions.push('overlay');
        return actions;
    }

    function handleCaptureActive(details) {
        const actions = getActiveResponseActions(details);

        if (actions.includes('pause') && videoElement && typeof videoElement.pause === 'function') {
            try { videoElement.pause(); } catch (err) {
                console.warn('[CaptureGuard] Failed to pause video:', err);
            }
        }

        if (actions.includes('conceal')) {
            concealTargets();
        }

        if (actions.includes('overlay')) {
            showWarningOverlay(
                details.message || 'Protected content detected. Playback has been temporarily paused for security.'
            );
        }

        if (actions.includes('pause') && videoElement && !enforcePauseHandler && typeof videoElement.addEventListener === 'function') {
            enforcePauseHandler = () => {
                if (currentState === CAPTURE_STATES.CAPTURE_ACTIVE) {
                    try { videoElement.pause(); } catch (e) {}
                }
            };
            videoElement.addEventListener('play', enforcePauseHandler, true);
        }

        const isSimulated = Boolean(details.isSimulated || details.signal === 'dev_simulation');
        const eventType = details.detectionEventType || DETECTION_EVENT_TYPES.DISPLAY_CAPTURE_DETECTED;
        const classification = isSimulated
            ? SIGNAL_CLASSIFICATIONS.SIMULATED_EVENT
            : (details.classification || SIGNAL_CLASSIFICATIONS.CONFIRMED_BROWSER_SIGNAL);

        emitDetectionEvent(
            buildStructuredEvent(eventType, details.detectionSource || details.signal || 'captureGuard', classification, {
                isSimulated,
                protectionResponse: actions,
                details: details.metadata || {}
            })
        );

        if (typeof onCaptureDetected === 'function') {
            try {
                onCaptureDetected(details);
            } catch (err) {
                console.error('[CaptureGuard] onCaptureDetected error:', err);
            }
        }

        if (resolvedPolicy.reportSecurityEvents && !hasEmittedForensicEventForEpisode && !details.skipForensicReport && typeof onForensicEvent === 'function') {
            hasEmittedForensicEventForEpisode = true;
            episodeCounter += 1;
            currentEpisodeId = `ep-${episodeCounter}-${Date.now()}`;
            try {
                onForensicEvent({
                    eventType: 'suspicious_behavior',
                    episodeId: currentEpisodeId,
                    captureEventType: eventType,
                    detectionSource: details.detectionSource || details.signal || 'unknown_signal',
                    classification,
                    protectionResponse: actions,
                    isSimulated,
                    riskScore: (isSimulated || classification === SIGNAL_CLASSIFICATIONS.CONFIRMED_BROWSER_SIGNAL) ? 80 : 50,
                    metadata: {
                        rule: 'screen_capture_detected',
                        episodeId: currentEpisodeId,
                        signal: details.signal || 'unknown_signal',
                        captureEventType: eventType,
                        classification,
                        protectionResponse: actions.join(','),
                        isSimulated,
                        timestamp: new Date().toISOString(),
                        details: details.metadata || {}
                    }
                });
            } catch (err) {
                console.error('[CaptureGuard] onForensicEvent error:', err);
            }
        }
    }

    function handleCaptureCleared(details) {
        if (!printProtectionActive) {
            hideWarningOverlay();
            restoreTargets();
        }

        if (videoElement && enforcePauseHandler && typeof videoElement.removeEventListener === 'function') {
            videoElement.removeEventListener('play', enforcePauseHandler, true);
            enforcePauseHandler = null;
        }

        if (resolvedPolicy.pauseOnCapture && videoElement && typeof videoElement.pause === 'function') {
            try { videoElement.pause(); } catch (e) {}
        }

        hasEmittedForensicEventForEpisode = false;

        const isSimulated = Boolean(details.isSimulated || details.clearedSignal === 'dev_simulation');
        const endedType = details.clearedSignal === 'remote_playback_cast'
            ? DETECTION_EVENT_TYPES.REMOTE_PLAYBACK_ENDED
            : DETECTION_EVENT_TYPES.DISPLAY_CAPTURE_ENDED;

        emitDetectionEvent(
            buildStructuredEvent(
                endedType,
                details.clearedSignal || 'captureGuard',
                isSimulated ? SIGNAL_CLASSIFICATIONS.SIMULATED_EVENT : SIGNAL_CLASSIFICATIONS.CONFIRMED_BROWSER_SIGNAL,
                { isSimulated, protectionResponse: ['restore_surface', 'await_user_resume'] }
            )
        );

        if (typeof onCaptureCleared === 'function') {
            try {
                onCaptureCleared(details);
            } catch (err) {
                console.error('[CaptureGuard] onCaptureCleared error:', err);
            }
        }
    }

    function handleNormalState() {
        if (!printProtectionActive) {
            hideWarningOverlay();
            restoreTargets();
        }
        hasEmittedForensicEventForEpisode = false;
    }

    function registerSignal(signalName, signalData = {}) {
        if (destroyed || !isRunning) return;

        activeSignals.set(signalName, signalData);
        clearTimeout(debounceTimer);

        if (currentState === CAPTURE_STATES.NORMAL || currentState === CAPTURE_STATES.CAPTURE_CLEARED) {
            transitionTo(CAPTURE_STATES.CAPTURE_SUSPECTED, { signal: signalName, ...signalData });
        }

        debounceTimer = setTimeout(() => {
            if (activeSignals.size > 0 && isRunning && !destroyed) {
                transitionTo(CAPTURE_STATES.CAPTURE_ACTIVE, {
                    signal: signalName,
                    activeSignals: Array.from(activeSignals.keys()),
                    ...signalData
                });
            }
        }, debounceMs);
    }

    function unregisterSignal(signalName, signalData = {}) {
        if (destroyed || !isRunning) return;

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

    // ─── A & B. Display Media & Capture Handle Detection ─────────────────────

    function handleDisplayMediaStream(stream) {
        if (destroyed || !isRunning || !stream) return;
        try {
            const videoTracks = typeof stream.getVideoTracks === 'function' ? stream.getVideoTracks() : [];
            videoTracks.forEach((track) => {
                if (trackCleanups.has(track)) return;

                const captureHandle = typeof track.getCaptureHandle === 'function' ? track.getCaptureHandle() : null;
                registerSignal('display_media_stream', {
                    detectionEventType: DETECTION_EVENT_TYPES.DISPLAY_CAPTURE_DETECTED,
                    detectionSource: 'getDisplayMedia',
                    classification: SIGNAL_CLASSIFICATIONS.CONFIRMED_BROWSER_SIGNAL,
                    message: 'Protected content detected. Playback has been temporarily paused for security.',
                    metadata: {
                        trackLabel: track.label || 'display_track',
                        displaySurface: track.getSettings?.().displaySurface || 'unknown',
                        captureHandleOrigin: captureHandle?.origin || null
                    }
                });

                const onCaptureHandleChange = () => {
                    const updated = typeof track.getCaptureHandle === 'function' ? track.getCaptureHandle() : null;
                    emitDetectionEvent(
                        buildStructuredEvent(
                            DETECTION_EVENT_TYPES.DISPLAY_CAPTURE_DETECTED,
                            'captureHandle',
                            SIGNAL_CLASSIFICATIONS.CONFIRMED_BROWSER_SIGNAL,
                            {
                                details: {
                                    trackLabel: track.label || 'display_track',
                                    captureHandleOrigin: updated?.origin || null
                                }
                            }
                        )
                    );
                };

                const cleanupTrack = () => {
                    if (typeof track.removeEventListener === 'function') {
                        track.removeEventListener('ended', onTrackEnded);
                        track.removeEventListener('mute', onTrackMuted);
                        track.removeEventListener('unmute', onTrackUnmuted);
                        track.removeEventListener('capturehandlechange', onCaptureHandleChange);
                    }
                    trackCleanups.delete(track);
                };

                const onTrackEnded = () => {
                    cleanupTrack();
                    if (trackCleanups.size === 0) {
                        unregisterSignal('display_media_stream');
                    }
                };

                const onTrackMuted = () => {};

                const onTrackUnmuted = () => {
                    registerSignal('display_media_stream', {
                        detectionEventType: DETECTION_EVENT_TYPES.DISPLAY_CAPTURE_DETECTED,
                        detectionSource: 'getDisplayMedia',
                        classification: SIGNAL_CLASSIFICATIONS.CONFIRMED_BROWSER_SIGNAL,
                        metadata: { trackLabel: track.label || 'display_track' }
                    });
                };

                trackCleanups.set(track, cleanupTrack);
                if (typeof track.addEventListener === 'function') {
                    track.addEventListener('ended', onTrackEnded);
                    track.addEventListener('mute', onTrackMuted);
                    track.addEventListener('unmute', onTrackUnmuted);
                    track.addEventListener('capturehandlechange', onCaptureHandleChange);
                }
            });
        } catch (e) {
            console.warn('[CaptureGuard] Error tracking media stream:', e);
        }
    }

    function attachDisplayMediaHook() {
        if (displayMediaToken) return;
        const { hasMediaDevices } = detectCapabilities();
        if (!hasMediaDevices) {
            if (typeof onUnsupportedCaptureSignal === 'function') {
                onUnsupportedCaptureSignal({ signal: 'getDisplayMedia', reason: 'API not supported in this browser' });
            }
            return;
        }
        try {
            displayMediaToken = getDisplayMediaHookManager().subscribe(handleDisplayMediaStream);
        } catch (err) {
            console.warn('[CaptureGuard] Could not wrap getDisplayMedia:', err);
        }
    }

    function detachDisplayMediaHook() {
        if (displayMediaToken) {
            getDisplayMediaHookManager().unsubscribe(displayMediaToken);
            displayMediaToken = null;
        }
        trackCleanups.forEach((cleanup) => {
            try { cleanup(); } catch (e) {}
        });
        trackCleanups.clear();
    }

    // ─── C. Print & PDF Protection (Separate from confirmed screen capture) ──

    const onBeforePrint = () => {
        if (destroyed || !isRunning || !resolvedPolicy.protectDuringPrint) return;
        printProtectionActive = true;
        if (videoElement && typeof videoElement.pause === 'function') {
            try { videoElement.pause(); } catch (e) {}
        }
        concealTargets();
        if (resolvedPolicy.showWarning) {
            showWarningOverlay('Protected content cannot be printed or exported to PDF.');
        }
        emitDetectionEvent(
            buildStructuredEvent(
                DETECTION_EVENT_TYPES.PRINT_ATTEMPT,
                'beforeprint',
                SIGNAL_CLASSIFICATIONS.RISK_SIGNAL,
                { protectionResponse: ['pause', 'conceal', 'overlay'] }
            )
        );
    };

    const onAfterPrint = () => {
        if (!printProtectionActive) return;
        printProtectionActive = false;
        if (currentState !== CAPTURE_STATES.CAPTURE_ACTIVE) {
            hideWarningOverlay();
            restoreTargets();
        }
    };

    function attachPrintListeners() {
        if (printListenersAttached) return;
        if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
            window.addEventListener('beforeprint', onBeforePrint);
            window.addEventListener('afterprint', onAfterPrint);
            printListenersAttached = true;
        }
    }

    function detachPrintListeners() {
        if (!printListenersAttached) return;
        if (typeof window !== 'undefined' && typeof window.removeEventListener === 'function') {
            window.removeEventListener('beforeprint', onBeforePrint);
            window.removeEventListener('afterprint', onAfterPrint);
        }
        printListenersAttached = false;
        printProtectionActive = false;
    }

    // ─── D. Remote Playback Monitoring ───────────────────────────────────────

    const onRemoteConnecting = () => {
        registerSignal('remote_playback_cast', {
            detectionEventType: DETECTION_EVENT_TYPES.REMOTE_PLAYBACK_STARTED,
            detectionSource: 'remotePlayback',
            classification: SIGNAL_CLASSIFICATIONS.RISK_SIGNAL,
            message: 'Playback is unavailable while streaming to external displays.'
        });
    };

    const onRemoteConnect = () => {
        registerSignal('remote_playback_cast', {
            detectionEventType: DETECTION_EVENT_TYPES.REMOTE_PLAYBACK_STARTED,
            detectionSource: 'remotePlayback',
            classification: SIGNAL_CLASSIFICATIONS.RISK_SIGNAL,
            message: 'Playback is unavailable while streaming to external displays.'
        });
    };

    const onRemoteDisconnect = () => {
        unregisterSignal('remote_playback_cast');
    };

    function attachRemotePlaybackListeners() {
        if (remoteListenersAttached) return;
        const { hasRemotePlayback } = detectCapabilities();
        if (!hasRemotePlayback) return;
        try {
            videoElement.remote.addEventListener('connecting', onRemoteConnecting);
            videoElement.remote.addEventListener('connect', onRemoteConnect);
            videoElement.remote.addEventListener('disconnect', onRemoteDisconnect);
            remoteListenersAttached = true;
        } catch (e) {
            console.warn('[CaptureGuard] Could not bind RemotePlayback listeners:', e);
        }
    }

    function detachRemotePlaybackListeners() {
        if (!remoteListenersAttached) return;
        if (videoElement && videoElement.remote && typeof videoElement.remote.removeEventListener === 'function') {
            try {
                videoElement.remote.removeEventListener('connecting', onRemoteConnecting);
                videoElement.remote.removeEventListener('connect', onRemoteConnect);
                videoElement.remote.removeEventListener('disconnect', onRemoteDisconnect);
            } catch (e) {}
        }
        remoteListenersAttached = false;
    }

    // ─── E. Contextual Telemetry (Never triggers confirmed capture) ──────────

    function emitContextual(eventType, source, details = {}) {
        if (destroyed || !isRunning) return;
        const now = Date.now();
        const last = contextualThrottle.get(eventType) || 0;
        if (now - last < 5000) return; // Prevent excessive reporting
        contextualThrottle.set(eventType, now);

        const eventObj = buildStructuredEvent(eventType, source, SIGNAL_CLASSIFICATIONS.CONTEXTUAL_SIGNAL, {
            details
        });
        emitDetectionEvent(eventObj);
        if (typeof onContextualSignal === 'function') {
            try {
                onContextualSignal(eventObj);
            } catch (e) {}
        }
    }

    const onVisibilityChange = () => {
        const state = typeof document !== 'undefined' ? document.visibilityState : 'unknown';
        emitContextual(DETECTION_EVENT_TYPES.CONTEXTUAL_VISIBILITY_CHANGE, 'visibilitychange', { visibilityState: state });
    };

    const onWindowBlur = () => {
        emitContextual(DETECTION_EVENT_TYPES.CONTEXTUAL_FOCUS_CHANGE, 'window.blur', { focused: false });
    };

    const onWindowFocus = () => {
        emitContextual(DETECTION_EVENT_TYPES.CONTEXTUAL_FOCUS_CHANGE, 'window.focus', { focused: true });
    };

    function attachContextualListeners() {
        if (contextualListenersAttached) return;
        if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
            document.addEventListener('visibilitychange', onVisibilityChange);
        }
        if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
            window.addEventListener('blur', onWindowBlur);
            window.addEventListener('focus', onWindowFocus);
        }
        contextualListenersAttached = true;
    }

    function detachContextualListeners() {
        if (!contextualListenersAttached) return;
        if (typeof document !== 'undefined' && typeof document.removeEventListener === 'function') {
            document.removeEventListener('visibilitychange', onVisibilityChange);
        }
        if (typeof window !== 'undefined' && typeof window.removeEventListener === 'function') {
            window.removeEventListener('blur', onWindowBlur);
            window.removeEventListener('focus', onWindowFocus);
        }
        contextualListenersAttached = false;
        contextualThrottle.clear();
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
                </svg>
            </div>
            <div class="vf-cg-title" style="font-size: 18px; font-weight: 600; color: #f9fafb; margin-bottom: 8px;">
                Playback Unavailable
            </div>
            <div class="vf-cg-msg" style="font-size: 14px; color: #9ca3af; max-width: 420px; line-height: 1.5;">
                Protected content detected. Playback has been temporarily paused for security.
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

        const msgEl = (typeof overlay.querySelector === 'function')
            ? (overlay.querySelector('.vf-cg-msg') || overlay.querySelector('#cg-desc'))
            : null;
        if (msgEl && message) {
            msgEl.textContent = message;
        }

        overlay.style.display = 'flex';
    }

    function hideWarningOverlay() {
        if (internalOverlay && internalOverlay.style) {
            internalOverlay.style.display = 'none';
        }
    }

    function releaseProtectionSurface() {
        if (videoElement && enforcePauseHandler && typeof videoElement.removeEventListener === 'function') {
            videoElement.removeEventListener('play', enforcePauseHandler, true);
            enforcePauseHandler = null;
        }
        hideWarningOverlay();
        restoreTargets();
    }

    // ─── Public API ──────────────────────────────────────────────────────────

    return {
        start() {
            if (destroyed || isRunning) return;
            isRunning = true;

            attachDisplayMediaHook();
            attachPrintListeners();
            attachRemotePlaybackListeners();
            attachContextualListeners();

            const { hasMediaDevices, hasRemotePlayback } = detectCapabilities();
            if (!hasMediaDevices && !hasRemotePlayback) {
                transitionTo(CAPTURE_STATES.NORMAL, { supportedSignals: ['beforeprint'] });
            } else {
                transitionTo(CAPTURE_STATES.NORMAL);
            }
        },

        stop() {
            if (destroyed || !isRunning) return;
            isRunning = false;

            clearTimeout(debounceTimer);
            debounceTimer = null;
            activeSignals.clear();

            detachDisplayMediaHook();
            detachPrintListeners();
            detachRemotePlaybackListeners();
            detachContextualListeners();

            if (currentState === CAPTURE_STATES.CAPTURE_ACTIVE) {
                transitionTo(CAPTURE_STATES.CAPTURE_CLEARED, { stopped: true });
            } else {
                releaseProtectionSurface();
                hasEmittedForensicEventForEpisode = false;
            }
            transitionTo(CAPTURE_STATES.IDLE, { stopped: true });
        },

        reinitialize() {
            if (isRunning) {
                this.stop();
            }
            if (destroyed) {
                destroyed = false;
                transitionTo(CAPTURE_STATES.IDLE, { reinitialized: true });
            }
            this.start();
        },

        destroy() {
            if (destroyed) return;
            isRunning = false;

            clearTimeout(debounceTimer);
            debounceTimer = null;
            activeSignals.clear();

            detachDisplayMediaHook();
            detachPrintListeners();
            detachRemotePlaybackListeners();
            detachContextualListeners();
            releaseProtectionSurface();

            if (createdOwnOverlay && internalOverlay && internalOverlay.parentElement) {
                internalOverlay.parentElement.removeChild(internalOverlay);
                internalOverlay = null;
                createdOwnOverlay = false;
            }

            hasEmittedForensicEventForEpisode = false;
            destroyed = true;
            transitionTo(CAPTURE_STATES.DESTROYED);
        },

        getState() {
            return currentState;
        },

        isRunning() {
            return isRunning;
        },

        getPolicy() {
            return resolvedPolicy;
        },

        getActiveSignals() {
            return Array.from(activeSignals.keys());
        },

        clearCapture() {
            if (destroyed || !isRunning) return;
            activeSignals.clear();
            clearTimeout(debounceTimer);
            debounceTimer = null;
            transitionTo(CAPTURE_STATES.CAPTURE_CLEARED, { manualClear: true });
        },

        simulateCapture(active, metadata = {}) {
            if (!devMode) {
                console.warn('[CaptureGuard] simulateCapture ignored: devMode is disabled.');
                return false;
            }
            if (destroyed || !isRunning) {
                return false;
            }

            if (active) {
                registerSignal('dev_simulation', {
                    isSimulated: true,
                    detectionEventType: DETECTION_EVENT_TYPES.DISPLAY_CAPTURE_DETECTED,
                    detectionSource: 'devSimulation',
                    classification: SIGNAL_CLASSIFICATIONS.SIMULATED_EVENT,
                    message: 'Playback is unavailable while screen capture is active. [DEV DEMO]',
                    metadata
                });
            } else {
                unregisterSignal('dev_simulation', { isSimulated: true, metadata });
            }

            return true;
        },

        /**
         * Controlled internal interface for OS Screen Recorder Simulation.
         * Never invokes genuine browser detection pathways and never emits
         * events to the genuine backend forensic pipeline (skipForensicReport: true).
         */
        triggerSimulatedOSCapture(active, simDetails = {}) {
            if (!devMode || destroyed || !isRunning) {
                return false;
            }
            const signalName = 'simulated_os_capture';
            if (active) {
                const payload = {
                    isSimulated: true,
                    skipForensicReport: true,
                    detectionEventType: DETECTION_EVENT_TYPES.SIMULATED_OS_CAPTURE,
                    detectionSource: 'security_lab_simulator',
                    classification: SIGNAL_CLASSIFICATIONS.SIMULATED_EVENT,
                    message: 'SIMULATED OS RECORDING — DEVELOPMENT DEMONSTRATION. Playback has been temporarily paused.',
                    metadata: {
                        episodeId: simDetails.episodeId || null,
                        simulatedLabel: 'SIMULATED OS RECORDING — DEVELOPMENT DEMONSTRATION',
                        ...(simDetails.metadata || {})
                    }
                };
                // If protection is already active from a genuine capture signal,
                // register ownership in activeSignals and emit the simulated event
                // without clearing or altering the genuine capture state.
                if (currentState === CAPTURE_STATES.CAPTURE_ACTIVE) {
                    activeSignals.set(signalName, payload);
                    emitDetectionEvent(
                        buildStructuredEvent(
                            DETECTION_EVENT_TYPES.SIMULATED_OS_CAPTURE,
                            'security_lab_simulator',
                            SIGNAL_CLASSIFICATIONS.SIMULATED_EVENT,
                            {
                                isSimulated: true,
                                protectionResponse: getActiveResponseActions(payload),
                                details: payload.metadata
                            }
                        )
                    );
                } else {
                    registerSignal(signalName, payload);
                }
            } else {
                if (!activeSignals.has(signalName)) {
                    return false;
                }
                unregisterSignal(signalName, {
                    isSimulated: true,
                    clearedSignal: signalName,
                    metadata: simDetails.metadata || {}
                });
            }
            return true;
        }
    };
}

/**
 * Checks whether the current host is an approved local development host.
 * Never allows query-parameter bypasses in production.
 */
function isApprovedDevHost(approvedHosts = ['localhost', '127.0.0.1', '::1']) {
    try {
        if (typeof window === 'undefined' || !window.location) return false;
        const h = String(window.location.hostname || '').toLowerCase();
        return approvedHosts.includes(h);
    } catch (e) {
        return false;
    }
}

/**
 * Development-only OS Screen Recorder Simulation Controller.
 * Refuses activation in production builds or unapproved hosts, maintains an
 * independent simulation episode ID and local-only history, and delegates all
 * playback/concealment protection to the existing CaptureGuard instance.
 */
function createOSRecorderSimulationController({
    captureGuard,
    enabled = false,
    isProd = false,
    approvedHosts = ['localhost', '127.0.0.1', '::1']
} = {}) {
    let simState = OS_SIMULATION_STATES.READY;
    let isActive = false;
    let episodeCounter = 0;
    let currentEpisodeId = null;
    let lastEvent = null;
    const history = [];
    const listeners = new Set();

    function notify() {
        const snapshot = getStatus();
        listeners.forEach((fn) => {
            try { fn(snapshot); } catch (e) {}
        });
    }

    function canActivate() {
        if (isProd) {
            return { allowed: false, reason: 'OS recorder simulation is disabled in production builds.' };
        }
        if (!enabled) {
            return { allowed: false, reason: 'Development simulation is not enabled.' };
        }
        if (!isApprovedDevHost(approvedHosts)) {
            return { allowed: false, reason: 'OS recorder simulation is restricted to approved development hosts.' };
        }
        if (!captureGuard || typeof captureGuard.triggerSimulatedOSCapture !== 'function') {
            return { allowed: false, reason: 'CaptureGuard instance is unavailable.' };
        }
        if (!captureGuard.isRunning || !captureGuard.isRunning()) {
            return { allowed: false, reason: 'CaptureGuard is not running.' };
        }
        return { allowed: true };
    }

    function getStatus() {
        return {
            state: simState,
            isActive,
            episodeId: currentEpisodeId,
            lastEvent,
            protectionState: captureGuard && typeof captureGuard.getState === 'function'
                ? captureGuard.getState()
                : CAPTURE_STATES.UNSUPPORTED,
            history: history.slice()
        };
    }

    return {
        startOSRecorderSimulation() {
            const check = canActivate();
            if (!check.allowed) {
                return { ok: false, reason: check.reason };
            }
            if (isActive) {
                return { ok: false, reason: 'Simulation is already active.', episodeId: currentEpisodeId };
            }

            episodeCounter += 1;
            currentEpisodeId = `sim-os-${episodeCounter}-${Date.now()}`;
            isActive = true;
            simState = OS_SIMULATION_STATES.SIMULATING;

            const event = {
                eventType: DETECTION_EVENT_TYPES.SIMULATED_OS_CAPTURE,
                classification: SIGNAL_CLASSIFICATIONS.SIMULATED_EVENT,
                detectionSource: 'security_lab_simulator',
                label: 'SIMULATED OS RECORDING — DEVELOPMENT DEMONSTRATION',
                isSimulated: true,
                episodeId: currentEpisodeId,
                timestamp: new Date().toISOString()
            };
            lastEvent = event;
            history.unshift(event);
            if (history.length > 20) history.pop();

            const triggered = captureGuard.triggerSimulatedOSCapture(true, { episodeId: currentEpisodeId });
            if (!triggered) {
                isActive = false;
                simState = OS_SIMULATION_STATES.READY;
                notify();
                return { ok: false, reason: 'Failed to activate CaptureGuard simulation.' };
            }

            simState = OS_SIMULATION_STATES.PROTECTION_ACTIVE;
            notify();
            return { ok: true, episodeId: currentEpisodeId, event };
        },

        stopOSRecorderSimulation() {
            if (!isActive) {
                return { ok: false, reason: 'Simulation is not active.' };
            }
            isActive = false;
            simState = OS_SIMULATION_STATES.STOPPED;

            if (captureGuard && typeof captureGuard.triggerSimulatedOSCapture === 'function') {
                captureGuard.triggerSimulatedOSCapture(false, { episodeId: currentEpisodeId });
            }
            notify();
            return { ok: true, episodeId: currentEpisodeId };
        },

        syncProtectionState() {
            if (isActive && captureGuard && captureGuard.getState() === CAPTURE_STATES.CAPTURE_ACTIVE) {
                simState = OS_SIMULATION_STATES.PROTECTION_ACTIVE;
            }
            notify();
        },

        subscribe(fn) {
            if (typeof fn !== 'function') return () => {};
            listeners.add(fn);
            return () => listeners.delete(fn);
        },

        destroy() {
            if (isActive) {
                this.stopOSRecorderSimulation();
            }
            listeners.clear();
        },

        getStatus
    };
}

    return {
        CAPTURE_STATES,
        DETECTION_EVENT_TYPES,
        OS_SIMULATION_STATES,
        SIGNAL_CLASSIFICATIONS,
        DEFAULT_PROTECTION_POLICY,
        getDisplayMediaHookManager,
        createCaptureGuard,
        isApprovedDevHost,
        createOSRecorderSimulationController
    };
}

const __vfRuntime = __vfCaptureGuardBundle();

export const CAPTURE_STATES = __vfRuntime.CAPTURE_STATES;
export const DETECTION_EVENT_TYPES = __vfRuntime.DETECTION_EVENT_TYPES;
export const OS_SIMULATION_STATES = __vfRuntime.OS_SIMULATION_STATES;
export const SIGNAL_CLASSIFICATIONS = __vfRuntime.SIGNAL_CLASSIFICATIONS;
export const DEFAULT_PROTECTION_POLICY = __vfRuntime.DEFAULT_PROTECTION_POLICY;
export const getDisplayMediaHookManager = __vfRuntime.getDisplayMediaHookManager;
export const createCaptureGuard = __vfRuntime.createCaptureGuard;
export const isApprovedDevHost = __vfRuntime.isApprovedDevHost;
export const createOSRecorderSimulationController = __vfRuntime.createOSRecorderSimulationController;

/**
 * Serializes the canonical CaptureGuard engine for embedding into standalone
 * HTML players generated by verifyFluxEngine.js without runtime imports.
 * Uses a self-contained bundle so Vite/esbuild minification cannot break symbol names.
 */
export function getCaptureGuardStandaloneScript() {
    return [
        `var __vfCG = (${__vfCaptureGuardBundle.toString()})();`,
        'var CAPTURE_STATES = __vfCG.CAPTURE_STATES;',
        'var DETECTION_EVENT_TYPES = __vfCG.DETECTION_EVENT_TYPES;',
        'var OS_SIMULATION_STATES = __vfCG.OS_SIMULATION_STATES;',
        'var SIGNAL_CLASSIFICATIONS = __vfCG.SIGNAL_CLASSIFICATIONS;',
        'var DEFAULT_PROTECTION_POLICY = __vfCG.DEFAULT_PROTECTION_POLICY;',
        'var isApprovedDevHost = __vfCG.isApprovedDevHost;',
        'var getDisplayMediaHookManager = __vfCG.getDisplayMediaHookManager;',
        'var createCaptureGuard = __vfCG.createCaptureGuard;',
        'var createOSRecorderSimulationController = __vfCG.createOSRecorderSimulationController;'
    ].join('\n');
}
