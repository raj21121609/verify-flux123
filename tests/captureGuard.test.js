// tests/captureGuard.test.js
// ─────────────────────────────────────────────────────────────────────────────
// Automated tests for Verify Flux Capture Guard
// ─────────────────────────────────────────────────────────────────────────────

import { test, describe, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { createCaptureGuard, CAPTURE_STATES } from '../src/utils/captureGuard.js';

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
    const mockDocument = {
        visibilityState: 'visible',
        body: { appendChild() {}, removeChild() {} },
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

        // User initiates Print or Save as PDF
        global.window.dispatchEvent({ type: 'beforeprint' });
        await sleep(30);

        assert.equal(guard.getState(), CAPTURE_STATES.CAPTURE_ACTIVE);
        assert.equal(video.paused, true);
        assert.equal(video.style.opacity, '0');

        // Print dialog closed
        global.window.dispatchEvent({ type: 'afterprint' });
        await sleep(30);

        assert.equal(guard.getState(), CAPTURE_STATES.CAPTURE_CLEARED);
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
});
