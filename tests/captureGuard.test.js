// tests/captureGuard.test.js
// ─────────────────────────────────────────────────────────────────────────────
// Automated tests for Verify Flux Capture Guard
// ─────────────────────────────────────────────────────────────────────────────

import { test, describe, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {
    createCaptureGuard,
    CAPTURE_STATES,
    DETECTION_EVENT_TYPES,
    SIGNAL_CLASSIFICATIONS,
    OS_SIMULATION_STATES,
    createOSRecorderSimulationController,
    getCaptureGuardStandaloneScript
} from '../src/utils/captureGuard.js';
import { generateHtmlPlayer } from '../src/utils/verifyFluxEngine.js';
import checkpointHandler from '../api/checkpoint.js';

// DOM Mock Helpers for Node test environment
function createMockVideoElement() {
    const listeners = {};
    const styles = { opacity: '1', visibility: 'visible' };

    return {
        paused: false,
        ended: false,
        style: styles,
        parentElement: null,
        remote: {
            state: 'disconnected',
            listeners: {},
            addEventListener(event, fn) {
                this.listeners[event] = this.listeners[event] || [];
                this.listeners[event].push(fn);
            },
            removeEventListener(event, fn) {
                if (this.listeners[event]) {
                    this.listeners[event] = this.listeners[event].filter(cb => cb !== fn);
                }
            },
            dispatchEvent(event) {
                const fns = this.listeners[event.type] || [];
                fns.forEach(fn => fn(event));
            }
        },
        play() {
            this.paused = false;
            this.dispatchEvent({ type: 'play' });
            return Promise.resolve();
        },
        pause() {
            this.paused = true;
            this.dispatchEvent({ type: 'pause' });
        },
        addEventListener(event, fn) {
            listeners[event] = listeners[event] || [];
            listeners[event].push(fn);
        },
        removeEventListener(event, fn) {
            if (listeners[event]) {
                listeners[event] = listeners[event].filter(cb => cb !== fn);
            }
        },
        dispatchEvent(event) {
            const fns = listeners[event.type] || [];
            fns.forEach(fn => fn(event));
        }
    };
}

function setupGlobalEnvironment() {
    const windowListeners = {};
    const origWindowDesc = Object.getOwnPropertyDescriptor(globalThis, 'window');
    const origNavigatorDesc = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
    const origDocumentDesc = Object.getOwnPropertyDescriptor(globalThis, 'document');

    // Mock Window
    const mockWindow = {
        location: { hostname: 'localhost', search: '' },
        addEventListener(event, fn) {
            windowListeners[event] = windowListeners[event] || [];
            windowListeners[event].push(fn);
        },
        removeEventListener(event, fn) {
            if (windowListeners[event]) {
                windowListeners[event] = windowListeners[event].filter(cb => cb !== fn);
            }
        },
        dispatchEvent(event) {
            const fns = windowListeners[event.type] || [];
            fns.forEach(fn => fn(event));
        }
    };
    Object.defineProperty(globalThis, 'window', { value: mockWindow, configurable: true, writable: true });

    // Mock Document
    const docListeners = {};
    const mockDocument = {
        visibilityState: 'visible',
        body: { appendChild() {}, removeChild() {} },
        addEventListener(event, fn) {
            docListeners[event] = docListeners[event] || [];
            docListeners[event].push(fn);
        },
        removeEventListener(event, fn) {
            if (docListeners[event]) {
                docListeners[event] = docListeners[event].filter(cb => cb !== fn);
            }
        },
        dispatchEvent(event) {
            const fns = docListeners[event.type] || [];
            fns.forEach(fn => fn(event));
        },
        createElement(tag) {
            const elStyles = {};
            const childElements = [];
            return {
                tagName: tag.toUpperCase(),
                style: elStyles,
                parentElement: { removeChild() {} },
                setAttribute() {},
                innerHTML: '',
                querySelector(selector) {
                    return { textContent: '' };
                },
                appendChild(c) { childElements.push(c); }
            };
        },
        getElementById(id) {
            return null;
        }
    };
    Object.defineProperty(globalThis, 'document', { value: mockDocument, configurable: true, writable: true });

    // Mock Navigator with mediaDevices
    const originalGDM = async () => ({
        getVideoTracks: () => []
    });

    const mockNavigator = {
        mediaDevices: {
            getDisplayMedia: originalGDM
        }
    };
    Object.defineProperty(globalThis, 'navigator', { value: mockNavigator, configurable: true, writable: true });

    return {
        restore() {
            if (origWindowDesc) Object.defineProperty(globalThis, 'window', origWindowDesc);
            else delete globalThis.window;
            if (origNavigatorDesc) Object.defineProperty(globalThis, 'navigator', origNavigatorDesc);
            else delete globalThis.navigator;
            if (origDocumentDesc) Object.defineProperty(globalThis, 'document', origDocumentDesc);
            else delete globalThis.document;
        }
    };
}

const sleep = (ms) => new Promise(resolve => setTimeout(resolve, ms));

describe('Verify Flux Capture Guard Test Suite', () => {
    let env;
    let video;

    beforeEach(() => {
        env = setupGlobalEnvironment();
        video = createMockVideoElement();
    });

    afterEach(() => {
        if (env) env.restore();
    });

    test('1. Normal State: Player starts, video visible, no capture events', () => {
        let forensicCalled = false;
        const guard = createCaptureGuard({
            videoElement: video,
            devMode: false,
            onForensicEvent: () => { forensicCalled = true; }
        });

        guard.start();

        assert.equal(guard.getState(), CAPTURE_STATES.NORMAL);
        assert.equal(video.style.opacity, '1');
        assert.equal(video.style.visibility, 'visible');
        assert.equal(forensicCalled, false);

        guard.destroy();
    });

    test('2. Capture Detected: Video pauses, blanks rendering surface, warning displayed, forensic event fired once', async () => {
        const forensicEvents = [];
        let captureDetectedCalled = false;

        const guard = createCaptureGuard({
            videoElement: video,
            devMode: true,
            debounceMs: 10,
            onCaptureDetected: () => { captureDetectedCalled = true; },
            onForensicEvent: (payload) => { forensicEvents.push(payload); }
        });

        guard.start();
        assert.equal(guard.getState(), CAPTURE_STATES.NORMAL);

        // Start playing
        video.play();
        assert.equal(video.paused, false);

        // Trigger simulated capture
        const accepted = guard.simulateCapture(true, { scenario: 'test_screen_rec' });
        assert.equal(accepted, true);

        // Wait for debounce (10ms)
        await sleep(30);

        // Assert guard state
        assert.equal(guard.getState(), CAPTURE_STATES.CAPTURE_ACTIVE);
        assert.equal(captureDetectedCalled, true);

        // Assert video reaction
        assert.equal(video.paused, true, 'Video must be paused on capture');
        assert.equal(video.style.opacity, '0', 'Video surface must be blanked');
        assert.equal(video.style.visibility, 'hidden', 'Video surface must be hidden');

        // Assert forensic event
        assert.equal(forensicEvents.length, 1, 'Exactly one forensic event should be emitted');
        assert.equal(forensicEvents[0].eventType, 'suspicious_behavior');
        assert.equal(forensicEvents[0].riskScore, 80);
        assert.equal(forensicEvents[0].metadata.rule, 'screen_capture_detected');
        assert.equal(forensicEvents[0].metadata.signal, 'dev_simulation');

        guard.destroy();
    });

    test('3. Capture Continues: No forensic event spam during sustained capture', async () => {
        const forensicEvents = [];

        const guard = createCaptureGuard({
            videoElement: video,
            devMode: true,
            debounceMs: 10,
            onForensicEvent: (payload) => { forensicEvents.push(payload); }
        });

        guard.start();
        guard.simulateCapture(true);
        await sleep(30);

        assert.equal(guard.getState(), CAPTURE_STATES.CAPTURE_ACTIVE);
        assert.equal(forensicEvents.length, 1);

        // Simulate continuing capture signal updates over time
        guard.simulateCapture(true, { timestamp: Date.now() });
        await sleep(20);
        guard.simulateCapture(true, { timestamp: Date.now() + 100 });
        await sleep(20);

        // Verify still exactly 1 event (NO spam)
        assert.equal(forensicEvents.length, 1, 'Forensic events must not spam during sustained capture');

        guard.destroy();
    });

    test('4. Capture Clears: State transitions to CAPTURE_CLEARED, player safely held paused', async () => {
        let clearedCalled = false;

        const guard = createCaptureGuard({
            videoElement: video,
            devMode: true,
            debounceMs: 10,
            onCaptureCleared: () => { clearedCalled = true; }
        });

        guard.start();
        guard.simulateCapture(true);
        await sleep(30);
        assert.equal(guard.getState(), CAPTURE_STATES.CAPTURE_ACTIVE);

        // Clear capture
        guard.simulateCapture(false);
        await sleep(30);

        assert.equal(guard.getState(), CAPTURE_STATES.CAPTURE_CLEARED);
        assert.equal(clearedCalled, true);

        // Video surface restored
        assert.equal(video.style.opacity, '1');
        assert.equal(video.style.visibility, 'visible');

        // Deterministic safety: Video must NOT auto-play on clear; it must remain safely paused
        assert.equal(video.paused, true, 'Video must remain safely paused after capture clears');

        guard.destroy();
    });

    test('5. getDisplayMedia hook: Live media track detection and track ended cleanup', async () => {
        const forensicEvents = [];
        const trackListeners = {};
        const mockTrack = {
            label: 'Entire Screen Display 1',
            getSettings: () => ({ displaySurface: 'monitor' }),
            addEventListener(evt, fn) {
                trackListeners[evt] = trackListeners[evt] || [];
                trackListeners[evt].push(fn);
            },
            removeEventListener(evt, fn) {
                if (trackListeners[evt]) {
                    trackListeners[evt] = trackListeners[evt].filter(cb => cb !== fn);
                }
            }
        };

        const originalGDM = async () => ({
            getVideoTracks: () => [mockTrack]
        });
        global.navigator.mediaDevices.getDisplayMedia = originalGDM;

        const guard = createCaptureGuard({
            videoElement: video,
            debounceMs: 10,
            onForensicEvent: (payload) => { forensicEvents.push(payload); }
        });

        guard.start();

        // Simulate page or extension calling navigator.mediaDevices.getDisplayMedia
        const stream = await global.navigator.mediaDevices.getDisplayMedia({ video: true });
        assert.ok(stream);

        await sleep(30);

        assert.equal(guard.getState(), CAPTURE_STATES.CAPTURE_ACTIVE);
        assert.equal(video.paused, true);
        assert.equal(video.style.opacity, '0');
        assert.equal(forensicEvents.length, 1);
        assert.equal(forensicEvents[0].metadata.signal, 'display_media_stream');

        // Simulate track ended (user stopped screen sharing)
        const onEndFns = trackListeners['ended'] || [];
        onEndFns.forEach(fn => fn());

        await sleep(30);

        assert.equal(guard.getState(), CAPTURE_STATES.CAPTURE_CLEARED);
        assert.equal(video.style.opacity, '1');

        guard.destroy();
    });

    test('6. Print / PDF rasterization: beforeprint and afterprint handling', async () => {
        const guard = createCaptureGuard({
            videoElement: video,
            debounceMs: 10
        });

        guard.start();

        // User initiates Print or Save as PDF (separate print-protection response, not confirmed capture)
        global.window.dispatchEvent({ type: 'beforeprint' });
        await sleep(30);

        assert.equal(guard.getState(), CAPTURE_STATES.NORMAL);
        assert.equal(video.paused, true);
        assert.equal(video.style.opacity, '0');

        // Print dialog closed
        global.window.dispatchEvent({ type: 'afterprint' });
        await sleep(30);

        assert.equal(guard.getState(), CAPTURE_STATES.NORMAL);
        assert.equal(video.style.opacity, '1');

        guard.destroy();
    });

    test('7. Remote Playback / Casting: connecting and disconnect handling', async () => {
        const guard = createCaptureGuard({
            videoElement: video,
            debounceMs: 10
        });

        guard.start();

        // Remote playback begins connecting (AirPlay / Cast)
        video.remote.dispatchEvent({ type: 'connecting' });
        await sleep(30);

        assert.equal(guard.getState(), CAPTURE_STATES.CAPTURE_ACTIVE);
        assert.equal(video.paused, true);

        // Disconnect
        video.remote.dispatchEvent({ type: 'disconnect' });
        await sleep(30);

        assert.equal(guard.getState(), CAPTURE_STATES.CAPTURE_CLEARED);

        guard.destroy();
    });

    test('8. False Positives strictly prevented: Tab switch, blur, resize do NOT trigger capture', async () => {
        let captureTriggered = false;
        let forensicTriggered = false;

        const guard = createCaptureGuard({
            videoElement: video,
            debounceMs: 10,
            onCaptureDetected: () => { captureTriggered = true; },
            onForensicEvent: () => { forensicTriggered = true; }
        });

        guard.start();
        assert.equal(guard.getState(), CAPTURE_STATES.NORMAL);

        // 1. Tab switch (visibilitychange)
        global.document.visibilityState = 'hidden';
        global.window.dispatchEvent({ type: 'visibilitychange' });

        // 2. Window blur (click outside or switch app)
        global.window.dispatchEvent({ type: 'blur' });

        // 3. Window resize
        global.window.dispatchEvent({ type: 'resize' });

        // 4. Fullscreen change
        global.window.dispatchEvent({ type: 'fullscreenchange' });

        await sleep(40);

        assert.equal(guard.getState(), CAPTURE_STATES.NORMAL, 'False positive signals must not alter NORMAL state');
        assert.equal(captureTriggered, false, 'Capture must NOT be detected on window blur or visibility change');
        assert.equal(forensicTriggered, false, 'No forensic events should be fired for normal user interactions');

        guard.destroy();
    });

    test('9. Teardown & Cleanup: destroy() removes hooks, restores APIs, leaves no leaks', async () => {
        const initialGDM = global.navigator.mediaDevices.getDisplayMedia;

        const guard = createCaptureGuard({
            videoElement: video,
            devMode: true,
            debounceMs: 10
        });

        guard.start();
        // verify getDisplayMedia was wrapped
        assert.notEqual(global.navigator.mediaDevices.getDisplayMedia, initialGDM);

        guard.destroy();

        // verify getDisplayMedia restored to original
        assert.equal(global.navigator.mediaDevices.getDisplayMedia, initialGDM);

        // simulate action after destroy: should be completely inert
        guard.simulateCapture(true);
        await sleep(20);
        assert.notEqual(guard.getState(), CAPTURE_STATES.CAPTURE_ACTIVE);
    });

    test('10. Dev Mode protection: simulateCapture is disabled when devMode is false', () => {
        const guard = createCaptureGuard({
            videoElement: video,
            devMode: false
        });

        guard.start();
        const result = guard.simulateCapture(true);

        assert.equal(result, false, 'simulateCapture must return false when devMode is false');
        assert.equal(guard.getState(), CAPTURE_STATES.NORMAL);

        guard.destroy();
    });

    test('11. Lifecycle: IDLE before start(), stop() -> IDLE, reinitialize() -> NORMAL', async () => {
        const guard = createCaptureGuard({
            videoElement: video,
            devMode: true,
            debounceMs: 10
        });

        assert.equal(guard.getState(), CAPTURE_STATES.IDLE);
        assert.equal(guard.isRunning(), false);

        guard.start();
        assert.equal(guard.getState(), CAPTURE_STATES.NORMAL);
        assert.equal(guard.isRunning(), true);

        // Repeated start() is a safe no-op
        guard.start();
        assert.equal(guard.getState(), CAPTURE_STATES.NORMAL);

        guard.stop();
        assert.equal(guard.getState(), CAPTURE_STATES.IDLE);
        assert.equal(guard.isRunning(), false);

        guard.reinitialize();
        assert.equal(guard.getState(), CAPTURE_STATES.NORMAL);
        assert.equal(guard.isRunning(), true);

        guard.destroy();
        assert.equal(guard.getState(), CAPTURE_STATES.DESTROYED);
        assert.equal(guard.isRunning(), false);

        // start() after destroy() remains inert until explicit reinitialize()
        guard.start();
        assert.equal(guard.getState(), CAPTURE_STATES.DESTROYED);

        guard.reinitialize();
        assert.equal(guard.getState(), CAPTURE_STATES.NORMAL);
        guard.destroy();
    });

    test('12. Multiple instances share getDisplayMedia hook and restore safely', async () => {
        const initialGDM = global.navigator.mediaDevices.getDisplayMedia;
        const video2 = createMockVideoElement();

        const g1 = createCaptureGuard({ videoElement: video, debounceMs: 10 });
        const g2 = createCaptureGuard({ videoElement: video2, debounceMs: 10 });

        g1.start();
        const wrappedGDM = global.navigator.mediaDevices.getDisplayMedia;
        assert.notEqual(wrappedGDM, initialGDM);

        g2.start();
        // Shared hook manager reuses the single wrapper
        assert.equal(global.navigator.mediaDevices.getDisplayMedia, wrappedGDM);

        // Destroying g1 must NOT restore initialGDM while g2 is still active
        g1.destroy();
        assert.equal(global.navigator.mediaDevices.getDisplayMedia, wrappedGDM);

        // Destroying g2 (last subscriber) restores initialGDM
        g2.destroy();
        assert.equal(global.navigator.mediaDevices.getDisplayMedia, initialGDM);
    });

    test('13. Safe global API restoration: never clobbers another wrapper installed after ours', () => {
        const initialGDM = global.navigator.mediaDevices.getDisplayMedia;
        const guard = createCaptureGuard({ videoElement: video, debounceMs: 10 });

        guard.start();
        const ourWrapper = global.navigator.mediaDevices.getDisplayMedia;
        assert.notEqual(ourWrapper, initialGDM);

        // Another third-party component wraps getDisplayMedia after CaptureGuard
        const thirdPartyWrapper = async (...args) => ourWrapper(...args);
        global.navigator.mediaDevices.getDisplayMedia = thirdPartyWrapper;

        guard.destroy();
        // Must NOT overwrite thirdPartyWrapper with initialGDM
        assert.equal(global.navigator.mediaDevices.getDisplayMedia, thirdPartyWrapper);
    });

    test('14. Destroy during active capture restores video surface and removes track listeners', async () => {
        const trackListeners = {};
        const mockTrack = {
            label: 'Window',
            getSettings: () => ({ displaySurface: 'window' }),
            addEventListener(evt, fn) {
                trackListeners[evt] = trackListeners[evt] || [];
                trackListeners[evt].push(fn);
            },
            removeEventListener(evt, fn) {
                if (trackListeners[evt]) {
                    trackListeners[evt] = trackListeners[evt].filter(cb => cb !== fn);
                }
            }
        };
        global.navigator.mediaDevices.getDisplayMedia = async () => ({
            getVideoTracks: () => [mockTrack]
        });

        const guard = createCaptureGuard({ videoElement: video, debounceMs: 10 });
        guard.start();

        await global.navigator.mediaDevices.getDisplayMedia({ video: true });
        await sleep(30);
        assert.equal(guard.getState(), CAPTURE_STATES.CAPTURE_ACTIVE);
        assert.equal(video.style.opacity, '0');
        assert.equal((trackListeners.ended || []).length, 1);

        // Destroy mid-capture
        guard.destroy();
        assert.equal(guard.getState(), CAPTURE_STATES.DESTROYED);
        assert.equal(video.style.opacity, '1');
        assert.equal(video.style.visibility, 'visible');
        assert.equal((trackListeners.ended || []).length, 0, 'Track listeners must be cleaned up on destroy');
    });

    test('15. Unsupported browser APIs degrade gracefully without throwing', async () => {
        delete global.navigator.mediaDevices;
        const noRemoteVideo = createMockVideoElement();
        delete noRemoteVideo.remote;

        const unsupported = [];
        const guard = createCaptureGuard({
            videoElement: noRemoteVideo,
            debounceMs: 10,
            onUnsupportedCaptureSignal: (info) => unsupported.push(info)
        });

        guard.start();
        assert.equal(guard.getState(), CAPTURE_STATES.NORMAL);
        assert.equal(unsupported.length, 1);
        assert.equal(unsupported[0].signal, 'getDisplayMedia');

        // Print listener still works even without mediaDevices/remote
        global.window.dispatchEvent({ type: 'beforeprint' });
        await sleep(30);
        assert.equal(noRemoteVideo.paused, true);
        assert.equal(noRemoteVideo.style.opacity, '0');
        global.window.dispatchEvent({ type: 'afterprint' });
        assert.equal(noRemoteVideo.style.opacity, '1');

        guard.destroy();
    });

    test('16. Development simulation marks events as isSimulated and standalone script runs without imports', async () => {
        const events = [];
        const guard = createCaptureGuard({
            videoElement: video,
            devMode: true,
            debounceMs: 10,
            onForensicEvent: (payload) => events.push(payload)
        });
        guard.start();
        guard.simulateCapture(true, { scenario: 'unit_test' });
        await sleep(30);

        assert.equal(events.length, 1);
        assert.equal(events[0].isSimulated, true);
        assert.equal(events[0].metadata.isSimulated, true);
        guard.destroy();

        // Verify serialized standalone script executes in an isolated context with zero imports
        const script = getCaptureGuardStandaloneScript();
        const sandbox = {
            globalThis: {},
            window: global.window,
            document: global.document,
            navigator: global.navigator,
            console,
            setTimeout,
            clearTimeout
        };
        sandbox.globalThis = sandbox;
        vm.runInNewContext(script, sandbox);

        assert.equal(typeof sandbox.createCaptureGuard, 'function');
        assert.equal(sandbox.CAPTURE_STATES.NORMAL, 'NORMAL');
        const standaloneGuard = sandbox.createCaptureGuard({ videoElement: video, debounceMs: 10 });
        standaloneGuard.start();
        assert.equal(standaloneGuard.getState(), 'NORMAL');
        standaloneGuard.destroy();
        assert.equal(standaloneGuard.getState(), 'DESTROYED');
    });

    test('17. Multiple simultaneous display-media streams stay protected until all tracks end', async () => {
        const track1Listeners = {};
        const track2Listeners = {};
        const makeTrack = (label, map) => ({
            label,
            getSettings: () => ({ displaySurface: 'window' }),
            getCaptureHandle: () => ({ origin: 'https://recorder.example' }),
            addEventListener(evt, fn) { (map[evt] = map[evt] || []).push(fn); },
            removeEventListener(evt, fn) { if (map[evt]) map[evt] = map[evt].filter(cb => cb !== fn); }
        });
        const t1 = makeTrack('Window 1', track1Listeners);
        const t2 = makeTrack('Window 2', track2Listeners);

        let callIdx = 0;
        global.navigator.mediaDevices.getDisplayMedia = async () => ({
            getVideoTracks: () => [callIdx++ === 0 ? t1 : t2]
        });

        const forensicEvents = [];
        const guard = createCaptureGuard({
            videoElement: video,
            debounceMs: 10,
            onForensicEvent: (p) => forensicEvents.push(p)
        });
        guard.start();

        await global.navigator.mediaDevices.getDisplayMedia({ video: true });
        await global.navigator.mediaDevices.getDisplayMedia({ video: true });
        await sleep(30);

        assert.equal(guard.getState(), CAPTURE_STATES.CAPTURE_ACTIVE);
        assert.equal(forensicEvents.length, 1);

        // End first stream — second stream is still active, so protection must remain ACTIVE
        (track1Listeners.ended || []).forEach(fn => fn());
        await sleep(30);
        assert.equal(guard.getState(), CAPTURE_STATES.CAPTURE_ACTIVE);

        // End second stream — now protection clears
        (track2Listeners.ended || []).forEach(fn => fn());
        await sleep(30);
        assert.equal(guard.getState(), CAPTURE_STATES.CAPTURE_CLEARED);
        assert.equal(video.paused, true);

        guard.destroy();
    });

    test('18. Print protection conceals video & watermark elements, preserves original styles, and is classified as print_attempt', async () => {
        const wmStatic = { style: { opacity: '0.8', visibility: 'visible', pointerEvents: 'auto' } };
        const wmDynamic = { style: { opacity: '0.5', visibility: 'visible', pointerEvents: 'none' } };
        const events = [];
        let forensicCount = 0;

        const guard = createCaptureGuard({
            videoElement: video,
            watermarkElements: [wmStatic, wmDynamic],
            debounceMs: 10,
            onDetectionEvent: (e) => events.push(e),
            onForensicEvent: () => { forensicCount++; }
        });
        guard.start();

        global.window.dispatchEvent({ type: 'beforeprint' });
        assert.equal(wmStatic.style.opacity, '0');
        assert.equal(wmDynamic.style.visibility, 'hidden');
        assert.equal(video.style.opacity, '0');
        assert.equal(forensicCount, 0, 'Print attempt must not be misclassified as confirmed screen recording');

        const printEvt = events.find(e => e.eventType === DETECTION_EVENT_TYPES.PRINT_ATTEMPT);
        assert.ok(printEvt);
        assert.equal(printEvt.classification, SIGNAL_CLASSIFICATIONS.RISK_SIGNAL);

        global.window.dispatchEvent({ type: 'afterprint' });
        assert.equal(wmStatic.style.opacity, '0.8', 'Original watermark opacity must be restored');
        assert.equal(wmStatic.style.pointerEvents, 'auto');
        assert.equal(wmDynamic.style.opacity, '0.5');
        assert.equal(video.style.opacity, '1');

        guard.destroy();
    });

    test('19. Contextual visibility/focus events never trigger confirmed capture or pause video', async () => {
        const events = [];
        const guard = createCaptureGuard({
            videoElement: video,
            debounceMs: 10,
            onDetectionEvent: (e) => events.push(e)
        });
        guard.start();
        video.play();

        global.document.visibilityState = 'hidden';
        global.document.dispatchEvent({ type: 'visibilitychange' });
        global.window.dispatchEvent({ type: 'blur' });
        await sleep(30);

        assert.equal(guard.getState(), CAPTURE_STATES.NORMAL);
        assert.equal(video.paused, false);
        assert.ok(events.some(e => e.eventType === DETECTION_EVENT_TYPES.CONTEXTUAL_VISIBILITY_CHANGE));
        assert.ok(events.some(e => e.eventType === DETECTION_EVENT_TYPES.CONTEXTUAL_FOCUS_CHANGE));
        assert.ok(events.every(e => e.classification === SIGNAL_CLASSIFICATIONS.CONTEXTUAL_SIGNAL));

        guard.destroy();
    });

    test('20. Protection policy & play enforcement block resume during active capture', async () => {
        const guard = createCaptureGuard({
            videoElement: video,
            devMode: true,
            debounceMs: 10,
            policy: { remotePlaybackPolicy: 'monitor' }
        });
        assert.equal(Object.isFrozen(guard.getPolicy()), true);
        guard.start();

        // Remote playback with 'monitor' policy should not pause/blank video
        video.remote.dispatchEvent({ type: 'connecting' });
        await sleep(30);
        assert.equal(guard.getState(), CAPTURE_STATES.CAPTURE_ACTIVE);
        assert.equal(video.style.opacity, '1');
        video.remote.dispatchEvent({ type: 'disconnect' });
        await sleep(30);

        // Display capture pauses and blocks play() attempts until cleared
        guard.simulateCapture(true);
        await sleep(30);
        assert.equal(video.paused, true);
        await video.play();
        assert.equal(video.paused, true, 'Video must not resume while CAPTURE_ACTIVE');

        guard.simulateCapture(false);
        await sleep(30);
        assert.equal(guard.getState(), CAPTURE_STATES.CAPTURE_CLEARED);
        await video.play();
        assert.equal(video.paused, false, 'Manual user resume must work after capture clears');

        guard.destroy();
    });

    test('21. Backend /api/checkpoint rejects simulated events and deduplicates repeated capture reports', async () => {
        process.env.SEGMENT_MASTER_KEY = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';
        const makeRes = () => ({
            statusCode: 200,
            headers: {},
            body: null,
            setHeader(k, v) { this.headers[k] = v; },
            status(code) { this.statusCode = code; return this; },
            json(obj) { this.body = obj; return this; },
            end() { return this; }
        });

        // 1. Simulated event must be ignored
        const resSim = makeRes();
        await checkpointHandler({
            method: 'POST',
            headers: { 'x-forwarded-for': '8.8.8.8' },
            body: {
                assetID: '11111111-1111-4111-8111-111111111111',
                captureEvent: { signal: 'dev_simulation', isSimulated: true }
            }
        }, resSim);
        assert.equal(resSim.statusCode, 200);
        assert.equal(resSim.body.ignored, 'simulated_event');

        // 2. First real pre-session capture event accepted; second identical one within 30s deduplicated
        const res1 = makeRes();
        await checkpointHandler({
            method: 'POST',
            headers: { 'x-forwarded-for': '8.8.8.8' },
            body: {
                assetID: '11111111-1111-4111-8111-111111111111',
                captureEvent: { eventType: 'display_capture_detected', signal: 'display_media_stream' }
            }
        }, res1);
        assert.equal(res1.statusCode, 200);
        assert.equal(res1.body.recorded, 'capture_detected_presession');

        const res2 = makeRes();
        await checkpointHandler({
            method: 'POST',
            headers: { 'x-forwarded-for': '8.8.8.8' },
            body: {
                assetID: '11111111-1111-4111-8111-111111111111',
                captureEvent: { eventType: 'display_capture_detected', signal: 'display_media_stream' }
            }
        }, res2);
        assert.equal(res2.statusCode, 200);
        assert.equal(res2.body.deduplicated, true);
    });

    test('22. Generated standalone HTML player embeds CaptureGuard with zero ES module imports', () => {
        const html = generateHtmlPlayer({
            fileName: 'sample-protected.mp4',
            assetID: '11111111-1111-4111-8111-111111111111',
            vaultUrl: 'https://verify-flux123.vercel.app',
            codec: 'avc1.42E01E',
            audioCodec: 'mp4a.40.2',
            encKeysB64: 'dGVzdA==',
            segmentCount: 3,
            segmentSize: 2097152,
            brickFile: 'sample-protected.bin',
            brickTotalSize: 6291456
        });

        assert.ok(html.includes('<video id="player"'));
        assert.ok(html.includes('id="capture-guard-overlay"'));
        assert.ok(html.includes('id="wm-s"') && html.includes('id="wm-d"'));
        assert.ok(html.includes('CAPTURE_STATES'));
        assert.ok(html.includes('DETECTION_EVENT_TYPES'));
        assert.ok(html.includes('createCaptureGuard('));
        assert.ok(html.includes('captureGuard.start()'));
        assert.ok(html.includes('reportCaptureForensicEvent'));

        const scriptMatch = html.match(/<script>([\s\S]*?)<\/script>/);
        assert.ok(scriptMatch && scriptMatch[1], 'Generated HTML must contain inline script');
        assert.equal(/\bimport\s+[\w{*]/.test(scriptMatch[1]), false, 'Standalone player script must not contain ES module imports');
        // Verify valid JS syntax using vm.Script compilation
        assert.doesNotThrow(() => new vm.Script(scriptMatch[1]));
        assert.ok(scriptMatch[1].includes('episodeId'));
    });

    test('23. Policy validation & showWarning=false still enforces pause and concealment', async () => {
        const wm = { style: { opacity: '1', visibility: 'visible', pointerEvents: 'auto' } };
        const guard = createCaptureGuard({
            videoElement: video,
            watermarkElements: [wm],
            devMode: true,
            debounceMs: 10,
            policy: {
                pauseOnCapture: 'false', // invalid non-boolean -> must fall back to true
                remotePlaybackPolicy: 'invalid_mode', // invalid -> must fall back to 'block'
                showWarning: false
            }
        });
        const pol = guard.getPolicy();
        assert.equal(pol.pauseOnCapture, true);
        assert.equal(pol.remotePlaybackPolicy, 'block');
        assert.equal(pol.showWarning, false);

        guard.start();
        guard.simulateCapture(true);
        await sleep(30);
        assert.equal(guard.getState(), CAPTURE_STATES.CAPTURE_ACTIVE);
        assert.equal(video.paused, true);
        assert.equal(video.style.opacity, '0');
        assert.equal(wm.style.opacity, '0');

        guard.destroy();
    });

    test('24. Backend /api/checkpoint rejects malformed payloads and allows distinct episodes within 30s', async () => {
        process.env.SEGMENT_MASTER_KEY = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';
        const makeRes = () => ({
            statusCode: 200,
            headers: {},
            body: null,
            setHeader(k, v) { this.headers[k] = v; },
            status(code) { this.statusCode = code; return this; },
            json(obj) { this.body = obj; return this; },
            end() { return this; }
        });

        const badRes = makeRes();
        await checkpointHandler({
            method: 'POST',
            headers: { 'x-forwarded-for': '8.8.8.8' },
            body: {
                assetID: '11111111-1111-4111-8111-111111111111',
                captureEvent: 'not-an-object'
            }
        }, badRes);
        assert.equal(badRes.statusCode, 400);

        const ep1 = makeRes();
        await checkpointHandler({
            method: 'POST',
            headers: { 'x-forwarded-for': '8.8.4.4' },
            body: {
                assetID: '11111111-1111-4111-8111-111111111111',
                captureEvent: { episodeId: 'ep-1', eventType: 'display_capture_detected', signal: 'display_media_stream' }
            }
        }, ep1);
        assert.equal(ep1.body.recorded, 'capture_detected_presession');

        const ep2 = makeRes();
        await checkpointHandler({
            method: 'POST',
            headers: { 'x-forwarded-for': '8.8.4.4' },
            body: {
                assetID: '11111111-1111-4111-8111-111111111111',
                captureEvent: { episodeId: 'ep-2', eventType: 'display_capture_detected', signal: 'display_media_stream' }
            }
        }, ep2);
        assert.equal(ep2.body.recorded, 'capture_detected_presession');
    });

    test('25. OS Recorder Simulation: dev-only activation, protection response, no forensic leak, and manual resume', async () => {
        const wm = { style: { opacity: '0.9', visibility: 'visible', pointerEvents: 'auto' } };
        const detectionEvents = [];
        let forensicCalls = 0;

        const guard = createCaptureGuard({
            videoElement: video,
            watermarkElements: [wm],
            devMode: true,
            debounceMs: 10,
            onDetectionEvent: (e) => detectionEvents.push(e),
            onForensicEvent: () => { forensicCalls++; }
        });
        guard.start();

        const controller = createOSRecorderSimulationController({
            captureGuard: guard,
            enabled: true,
            isProd: false
        });

        assert.equal(controller.getStatus().state, OS_SIMULATION_STATES.READY);

        // Start playback, then start OS simulation
        await video.play();
        assert.equal(video.paused, false);

        const startRes = controller.startOSRecorderSimulation();
        assert.equal(startRes.ok, true);
        assert.ok(startRes.episodeId.startsWith('sim-os-'));
        assert.equal(startRes.event.eventType, DETECTION_EVENT_TYPES.SIMULATED_OS_CAPTURE);
        assert.equal(startRes.event.classification, SIGNAL_CLASSIFICATIONS.SIMULATED_EVENT);
        assert.equal(startRes.event.isSimulated, true);

        // Duplicate start prevented
        const dupStart = controller.startOSRecorderSimulation();
        assert.equal(dupStart.ok, false);

        await sleep(30);
        assert.equal(guard.getState(), CAPTURE_STATES.CAPTURE_ACTIVE);
        assert.equal(video.paused, true);
        assert.equal(video.style.opacity, '0');
        assert.equal(wm.style.opacity, '0');
        assert.equal(forensicCalls, 0, 'OS simulation must NEVER emit genuine forensic events');

        // Restarting playback while simulation is active must remain blocked
        await video.play();
        assert.equal(video.paused, true);

        // Stop simulation
        const stopRes = controller.stopOSRecorderSimulation();
        assert.equal(stopRes.ok, true);
        assert.equal(controller.getStatus().state, OS_SIMULATION_STATES.STOPPED);

        // Duplicate stop prevented
        const dupStop = controller.stopOSRecorderSimulation();
        assert.equal(dupStop.ok, false);

        await sleep(30);
        assert.equal(guard.getState(), CAPTURE_STATES.CAPTURE_CLEARED);
        assert.equal(video.style.opacity, '1');
        assert.equal(wm.style.opacity, '0.9');
        assert.equal(video.paused, true, 'Video must stay paused awaiting manual resume');

        // Manual resume works
        await video.play();
        assert.equal(video.paused, false);
        assert.equal(forensicCalls, 0);

        controller.destroy();
        guard.destroy();
    });

    test('26. OS Recorder Simulation: strictly rejected in production or unapproved hosts', () => {
        const guard = createCaptureGuard({ videoElement: video, devMode: true, debounceMs: 10 });
        guard.start();

        const prodCtrl = createOSRecorderSimulationController({
            captureGuard: guard,
            enabled: true,
            isProd: true
        });
        const prodRes = prodCtrl.startOSRecorderSimulation();
        assert.equal(prodRes.ok, false);
        assert.equal(guard.getState(), CAPTURE_STATES.NORMAL);

        // Unapproved host rejection
        global.window.location.hostname = 'client-prod.example.com';
        const hostCtrl = createOSRecorderSimulationController({
            captureGuard: guard,
            enabled: true,
            isProd: false
        });
        const hostRes = hostCtrl.startOSRecorderSimulation();
        assert.equal(hostRes.ok, false);
        assert.equal(guard.getState(), CAPTURE_STATES.NORMAL);

        prodCtrl.destroy();
        hostCtrl.destroy();
        guard.destroy();
    });

    test('27. OS Recorder Simulation + Genuine Capture overlap keeps protection active until genuine capture ends', async () => {
        const trackListeners = {};
        const mockTrack = {
            label: 'Screen 1',
            getSettings: () => ({ displaySurface: 'monitor' }),
            addEventListener(evt, fn) { (trackListeners[evt] = trackListeners[evt] || []).push(fn); },
            removeEventListener(evt, fn) { if (trackListeners[evt]) trackListeners[evt] = trackListeners[evt].filter(cb => cb !== fn); }
        };
        global.navigator.mediaDevices.getDisplayMedia = async () => ({
            getVideoTracks: () => [mockTrack]
        });

        const guard = createCaptureGuard({ videoElement: video, devMode: true, debounceMs: 10 });
        guard.start();
        const controller = createOSRecorderSimulationController({ captureGuard: guard, enabled: true, isProd: false });

        // Start simulation, then genuine capture begins while simulation is active
        assert.equal(controller.startOSRecorderSimulation().ok, true);
        await sleep(30);
        assert.equal(guard.getState(), CAPTURE_STATES.CAPTURE_ACTIVE);

        await global.navigator.mediaDevices.getDisplayMedia({ video: true });
        await sleep(30);
        assert.equal(guard.getState(), CAPTURE_STATES.CAPTURE_ACTIVE);

        // Stopping simulation must NOT clear genuine capture protection
        assert.equal(controller.stopOSRecorderSimulation().ok, true);
        await sleep(30);
        assert.equal(guard.getState(), CAPTURE_STATES.CAPTURE_ACTIVE);
        assert.equal(video.style.opacity, '0');

        // Ending genuine capture clears protection
        (trackListeners.ended || []).forEach(fn => fn());
        await sleep(30);
        assert.equal(guard.getState(), CAPTURE_STATES.CAPTURE_CLEARED);
        assert.equal(video.style.opacity, '1');

        // Also test cleanup when player/guard is destroyed mid-simulation
        assert.equal(controller.startOSRecorderSimulation().ok, true);
        await sleep(30);
        controller.destroy();
        guard.destroy();
        assert.equal(guard.getState(), CAPTURE_STATES.DESTROYED);
        assert.equal(video.style.opacity, '1');
    });
});
