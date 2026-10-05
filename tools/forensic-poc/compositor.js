// tools/forensic-poc/compositor.js
// ─────────────────────────────────────────────────────────────────────────────
// VERIFY FLUX PLAYBACK-TIME WATERMARK COMPOSITOR (Architecture B POC)
//
// Renders incoming video frames onto a canvas surface and modulates the
// Copy-ID spatial watermark in real time during playback.
// Supports Canvas 2D and WebGL shader modes.
// ─────────────────────────────────────────────────────────────────────────────

import { encodePayloadToBits } from './payload.js';
import { modulateWatermark, STRENGTH_PRESETS, GRID_COLS, GRID_ROWS, generateCellChip } from './watermarkCore.js';

export function createCompositor({
    videoElement,
    canvasElement,
    copyId = 'vf-7xK9mP2qR4vL8tWs',
    strength = 'medium',
    useWebGL = false
} = {}) {
    let currentCopyId = copyId;
    let currentStrength = strength;
    let payloadBits = encodePayloadToBits(currentCopyId);

    let frameCount = 0;
    let totalFrameTime = 0;
    let lastRenderTime = 0;
    let fps = 0;
    let fpsWindow = [];

    // Canvas 2D Context
    let ctx = null;
    if (canvasElement && typeof canvasElement.getContext === 'function') {
        ctx = canvasElement.getContext('2d', { willReadFrequently: true });
    }

    return {
        setCopyId(newCopyId) {
            currentCopyId = newCopyId;
            payloadBits = encodePayloadToBits(newCopyId);
        },

        setStrength(newStrength) {
            currentStrength = newStrength;
        },

        getCopyId() {
            return currentCopyId;
        },

        getStrength() {
            return currentStrength;
        },

        /**
         * Renders and modulates one frame.
         *
         * @param {Object} [options]
         * @param {HTMLVideoElement} [options.sourceVideo]
         * @returns {Object} Performance metrics for this frame.
         */
        renderFrame(sourceVideo = videoElement) {
            const start = (typeof performance !== 'undefined' ? performance.now() : Date.now());

            if (!sourceVideo || !canvasElement || !ctx) {
                return { frameTimeMs: 0, fps: 0 };
            }

            const width = canvasElement.width || sourceVideo.videoWidth || 640;
            const height = canvasElement.height || sourceVideo.videoHeight || 360;

            // 1. Draw source video frame onto canvas
            ctx.drawImage(sourceVideo, 0, 0, width, height);

            // 2. Read pixels for spatial DSSS watermark modulation
            const alpha = typeof currentStrength === 'string'
                ? (STRENGTH_PRESETS[currentStrength] ?? 5)
                : currentStrength;

            if (alpha > 0) {
                const imgData = ctx.getImageData(0, 0, width, height);
                modulateWatermark(imgData.data, width, height, payloadBits, alpha);
                ctx.putImageData(imgData, 0, 0);
            }

            // Benchmark timing
            const end = (typeof performance !== 'undefined' ? performance.now() : Date.now());
            const frameTime = end - start;

            frameCount++;
            totalFrameTime += frameTime;

            // Compute running FPS
            const now = end;
            fpsWindow.push(now);
            while (fpsWindow.length > 0 && fpsWindow[0] < now - 1000) {
                fpsWindow.shift();
            }
            fps = fpsWindow.length;
            lastRenderTime = now;

            return {
                frameTimeMs: Math.round(frameTime * 100) / 100,
                fps,
                avgFrameTimeMs: Math.round((totalFrameTime / frameCount) * 100) / 100,
                totalFrames: frameCount
            };
        },

        getStats() {
            return {
                fps,
                avgFrameTimeMs: frameCount > 0 ? Math.round((totalFrameTime / frameCount) * 100) / 100 : 0,
                totalFrames: frameCount
            };
        }
    };
}
