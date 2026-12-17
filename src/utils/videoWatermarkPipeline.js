// src/utils/videoWatermarkPipeline.js
// ─────────────────────────────────────────────────────────────────────────────
// Client-side pixel-level invisible video watermarking & extraction pipeline.
// Runs entirely in the browser on client-held videos; VerifyFlux never hosts,
// stores, or proxies client video files.
// ─────────────────────────────────────────────────────────────────────────────

import {
    encodePayloadToBits,
    modulateWatermark,
    extractWatermarkFromFrames
} from './forensicWatermark.js';

function pickSupportedMimeType() {
    if (typeof MediaRecorder === 'undefined') return '';
    const candidates = [
        'video/webm;codecs=vp9,opus',
        'video/webm;codecs=vp9',
        'video/webm;codecs=vp8,opus',
        'video/webm;codecs=vp8',
        'video/webm',
        'video/mp4'
    ];
    for (const mime of candidates) {
        if (typeof MediaRecorder.isTypeSupported === 'function' && MediaRecorder.isTypeSupported(mime)) {
            return mime;
        }
    }
    return '';
}

function fitDimensions(srcW, srcH, maxDim) {
    const w = Math.max(64, srcW || 640);
    const h = Math.max(64, srcH || 360);
    const largest = Math.max(w, h);
    if (largest <= maxDim) {
        return { width: w - (w % 2), height: h - (h % 2) };
    }
    const scale = maxDim / largest;
    const sw = Math.max(64, Math.floor((w * scale) / 2) * 2);
    const sh = Math.max(64, Math.floor((h * scale) / 2) * 2);
    return { width: sw, height: sh };
}

function loadVideoMetadata(videoFile) {
    return new Promise((resolve, reject) => {
        const url = URL.createObjectURL(videoFile);
        const video = document.createElement('video');
        video.muted = true;
        video.playsInline = true;
        video.preload = 'auto';
        video.src = url;

        const onLoaded = () => {
            cleanup();
            resolve({ video, url });
        };
        const onError = () => {
            cleanup();
            URL.revokeObjectURL(url);
            reject(new Error('Unable to decode video file in this browser.'));
        };
        const cleanup = () => {
            video.removeEventListener('loadeddata', onLoaded);
            video.removeEventListener('error', onError);
        };

        video.addEventListener('loadeddata', onLoaded);
        video.addEventListener('error', onError);
    });
}

/**
 * Embeds a 144-bit invisible DSSS pixel watermark carrying `copyId` into
 * every video frame and returns a playable watermarked video Blob.
 */
export async function embedWatermarkInVideoFile(videoFile, copyId, {
    strength = 'medium',
    maxDimension = 1280,
    fps = 24,
    videoBitsPerSecond = 5000000,
    onProgress = null
} = {}) {
    if (!videoFile) throw new Error('Video file is required');
    if (!copyId) throw new Error('Copy ID is required');
    if (typeof MediaRecorder === 'undefined') {
        throw new Error('MediaRecorder API is not supported in this browser');
    }

    const startTime = performance.now();
    const { video, url } = await loadVideoMetadata(videoFile);
    const { width, height } = fitDimensions(video.videoWidth, video.videoHeight, maxDimension);
    const duration = Number.isFinite(video.duration) ? video.duration : 0;

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) {
        URL.revokeObjectURL(url);
        throw new Error('Canvas 2D context is unavailable');
    }

    const bits = encodePayloadToBits(copyId);
    const stream = canvas.captureStream(fps);
    const mimeType = pickSupportedMimeType();
    const recorderOpts = { videoBitsPerSecond };
    if (mimeType) recorderOpts.mimeType = mimeType;

    const recorder = new MediaRecorder(stream, recorderOpts);
    const chunks = [];
    recorder.ondataavailable = (e) => {
        if (e.data && e.data.size > 0) chunks.push(e.data);
    };

    const donePromise = new Promise((resolve, reject) => {
        recorder.onerror = (e) => reject(e?.error || new Error('MediaRecorder failed'));
        recorder.onstop = () => {
            const finalMime = recorder.mimeType || mimeType || 'video/webm';
            const blob = new Blob(chunks, { type: finalMime });
            const ext = finalMime.includes('mp4') ? 'mp4' : 'webm';
            const base = (videoFile.name || 'sample').replace(/\.[^./\\]+$/, '');
            resolve({
                blob,
                mimeType: finalMime,
                fileName: `${base}_watermarked_${copyId}.${ext}`,
                width,
                height,
                duration,
                outputSizeBytes: blob.size,
                processingTimeMs: Math.round(performance.now() - startTime)
            });
        };
    });

    let rafId = null;
    let stopped = false;

    const renderFrame = () => {
        if (stopped) return;
        ctx.drawImage(video, 0, 0, width, height);
        const imgData = ctx.getImageData(0, 0, width, height);
        modulateWatermark(imgData.data, width, height, bits, strength);
        ctx.putImageData(imgData, 0, 0);

        if (typeof onProgress === 'function' && duration > 0) {
            onProgress(Math.min(99, Math.round((video.currentTime / duration) * 100)));
        }

        if (!video.ended && !video.paused) {
            rafId = requestAnimationFrame(renderFrame);
        }
    };

    const stopAll = () => {
        if (stopped) return;
        stopped = true;
        if (rafId) cancelAnimationFrame(rafId);
        if (recorder.state !== 'inactive') {
            recorder.stop();
        }
        stream.getTracks().forEach((t) => { try { t.stop(); } catch (e) {} });
        URL.revokeObjectURL(url);
    };

    video.addEventListener('ended', stopAll, { once: true });

    recorder.start(250);
    await video.play();
    renderFrame();

    const result = await donePromise;
    if (typeof onProgress === 'function') onProgress(100);
    return result;
}

/**
 * Samples frames from an uploaded/leaked video file and extracts the
 * embedded 144-bit invisible pixel watermark via multi-frame correlation.
 */
export async function extractWatermarkFromVideoFile(videoFile, {
    sampleCount = 20,
    maxDimension = 960,
    onProgress = null
} = {}) {
    if (!videoFile) throw new Error('Leaked video file is required');

    const startTime = performance.now();
    const { video, url } = await loadVideoMetadata(videoFile);
    const { width, height } = fitDimensions(video.videoWidth, video.videoHeight, maxDimension);
    const duration = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : 1;

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) {
        URL.revokeObjectURL(url);
        throw new Error('Canvas 2D context is unavailable');
    }

    const totalSamples = Math.max(1, Math.min(sampleCount, Math.max(4, Math.floor(duration * 4))));
    const startOffset = duration > 1 ? 0.1 * duration : 0;
    const endOffset = duration > 1 ? 0.92 * duration : Math.max(0.05, duration - 0.05);
    const span = Math.max(0.05, endOffset - startOffset);

    const frames = [];
    try {
        for (let i = 0; i < totalSamples; i++) {
            const targetTime = totalSamples === 1
                ? startOffset
                : startOffset + (i / (totalSamples - 1)) * span;

            await new Promise((resolve) => {
                const onSeeked = () => {
                    video.removeEventListener('seeked', onSeeked);
                    resolve();
                };
                video.addEventListener('seeked', onSeeked);
                video.currentTime = Math.min(duration, Math.max(0, targetTime));
            });

            ctx.drawImage(video, 0, 0, width, height);
            const imgData = ctx.getImageData(0, 0, width, height);
            frames.push({
                rgba: new Uint8ClampedArray(imgData.data),
                width,
                height
            });

            if (typeof onProgress === 'function') {
                onProgress(Math.round(((i + 1) / totalSamples) * 85));
            }
        }
    } finally {
        URL.revokeObjectURL(url);
    }

    const extraction = extractWatermarkFromFrames(frames);
    if (typeof onProgress === 'function') onProgress(100);

    return {
        ...extraction,
        width,
        height,
        duration,
        processingTimeMs: Math.round(performance.now() - startTime)
    };
}
