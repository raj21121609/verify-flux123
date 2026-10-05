// tools/forensic-poc/cameraAttacks.js
/**
 * Verify Flux — Synthetic Phone-Camera Attack Generator
 * 
 * Provides deterministic simulation of optical and geometric distortions
 * introduced when recording a computer display with a handheld smartphone.
 */

import {
    getPerspectiveTransform,
    invert3x3,
    warpPerspective,
    computeCameraQuad,
    getCanonicalQuad
} from '../../src/utils/geometricNormalization.js';

/**
 * Applies geometric camera perspective transform (rotation, scale, keystone pitch/yaw).
 * 
 * @param {Uint8ClampedArray|Uint8Array} rgba - Clean watermarked frame
 * @param {number} w - Width
 * @param {number} h - Height
 * @param {Object} geom
 * @param {number} [geom.rotDeg=0] - In-plane camera rotation in degrees
 * @param {number} [geom.scale=1.0] - Camera distance/zoom scale
 * @param {number} [geom.pitchFrac=0] - Vertical keystone / perspective pitch
 * @param {number} [geom.yawFrac=0] - Horizontal keystone / perspective yaw
 * @returns {{ cameraFrame: Uint8ClampedArray, trueQuad: Array<{x: number, y: number}>, H_true_fwd: Array<number> }}
 */
export function applyCameraGeometry(rgba, w, h, {
    rotDeg = 0,
    scale = 1.0,
    pitchFrac = 0,
    yawFrac = 0
} = {}) {
    const srcQuad = getCanonicalQuad(w, h);
    const trueQuad = computeCameraQuad(w, h, {
        cx: w / 2,
        cy: h / 2,
        scale,
        rotDeg,
        pitchFrac,
        yawFrac
    });

    const H_true_fwd = getPerspectiveTransform(srcQuad, trueQuad);
    const H_true_inv = invert3x3(H_true_fwd);

    if (!H_true_inv) {
        throw new Error('Singular homography matrix in applyCameraGeometry');
    }

    const cameraFrame = warpPerspective(rgba, w, h, w, h, H_true_inv, {
        fillR: 16,
        fillG: 16,
        fillB: 16,
        fillA: 255
    });

    return {
        cameraFrame,
        trueQuad,
        H_true_fwd
    };
}

/**
 * Adds zero-mean Gaussian camera sensor noise.
 * 
 * @param {Uint8ClampedArray|Uint8Array} rgba 
 * @param {number} sigma - Noise standard deviation
 * @returns {Uint8ClampedArray}
 */
export function applyCameraNoise(rgba, sigma) {
    if (sigma <= 0) return new Uint8ClampedArray(rgba);

    const out = new Uint8ClampedArray(rgba.length);
    for (let i = 0; i < rgba.length; i += 4) {
        // Box-Muller transform
        const u1 = Math.max(1e-10, Math.random());
        const u2 = Math.random();
        const z0 = Math.sqrt(-2.0 * Math.log(u1)) * Math.cos(2.0 * Math.PI * u2);
        const z1 = Math.sqrt(-2.0 * Math.log(u1)) * Math.sin(2.0 * Math.PI * u2);

        out[i] = Math.min(255, Math.max(0, rgba[i] + z0 * sigma));
        out[i + 1] = Math.min(255, Math.max(0, rgba[i + 1] + z1 * sigma));
        out[i + 2] = Math.min(255, Math.max(0, rgba[i + 2] + z0 * sigma));
        out[i + 3] = rgba[i + 3];
    }
    return out;
}

/**
 * Applies optical defocus blur (circular disk or Gaussian approximation).
 * 
 * @param {Uint8ClampedArray|Uint8Array} rgba 
 * @param {number} w 
 * @param {number} h 
 * @param {number} radius - Blur radius in pixels (1, 2, 3...)
 * @returns {Uint8ClampedArray}
 */
export function applyDefocusBlur(rgba, w, h, radius) {
    if (radius <= 0) return new Uint8ClampedArray(rgba);

    const out = new Uint8ClampedArray(rgba.length);
    const r = Math.round(radius);

    for (let y = 0; y < h; y++) {
        const yMin = Math.max(0, y - r);
        const yMax = Math.min(h - 1, y + r);
        for (let x = 0; x < w; x++) {
            const xMin = Math.max(0, x - r);
            const xMax = Math.min(w - 1, x + r);

            let sumR = 0, sumG = 0, sumB = 0, count = 0;
            for (let ky = yMin; ky <= yMax; ky++) {
                const row = ky * w * 4;
                for (let kx = xMin; kx <= xMax; kx++) {
                    const idx = row + kx * 4;
                    sumR += rgba[idx];
                    sumG += rgba[idx + 1];
                    sumB += rgba[idx + 2];
                    count++;
                }
            }

            const pIdx = (y * w + x) * 4;
            out[pIdx] = Math.round(sumR / count);
            out[pIdx + 1] = Math.round(sumG / count);
            out[pIdx + 2] = Math.round(sumB / count);
            out[pIdx + 3] = rgba[pIdx + 3];
        }
    }
    return out;
}

/**
 * Applies directional motion blur.
 * 
 * @param {Uint8ClampedArray|Uint8Array} rgba 
 * @param {number} w 
 * @param {number} h 
 * @param {number} length - Motion blur length in pixels
 * @param {number} [angleDeg=0] - Direction of motion
 * @returns {Uint8ClampedArray}
 */
export function applyMotionBlur(rgba, w, h, length, angleDeg = 0) {
    if (length <= 1) return new Uint8ClampedArray(rgba);

    const out = new Uint8ClampedArray(rgba.length);
    const rad = (angleDeg * Math.PI) / 180;
    const dx = Math.cos(rad);
    const dy = Math.sin(rad);
    const half = Math.floor(length / 2);

    for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
            let sumR = 0, sumG = 0, sumB = 0, count = 0;
            for (let s = -half; s <= half; s++) {
                const sx = Math.round(x + s * dx);
                const sy = Math.round(y + s * dy);
                if (sx >= 0 && sx < w && sy >= 0 && sy < h) {
                    const idx = (sy * w + sx) * 4;
                    sumR += rgba[idx];
                    sumG += rgba[idx + 1];
                    sumB += rgba[idx + 2];
                    count++;
                }
            }
            const pIdx = (y * w + x) * 4;
            out[pIdx] = Math.round(sumR / count);
            out[pIdx + 1] = Math.round(sumG / count);
            out[pIdx + 2] = Math.round(sumB / count);
            out[pIdx + 3] = rgba[pIdx + 3];
        }
    }
    return out;
}

/**
 * Simulates display pixel grid optical interference (Moiré pattern).
 * 
 * @param {Uint8ClampedArray|Uint8Array} rgba 
 * @param {number} w 
 * @param {number} h 
 * @param {number} [frequency=0.08] - Spatial frequency of moiré rings
 * @param {number} [intensity=15] - Peak intensity modulation
 * @returns {Uint8ClampedArray}
 */
export function applyMoireInterference(rgba, w, h, frequency = 0.08, intensity = 15) {
    if (intensity <= 0) return new Uint8ClampedArray(rgba);

    const out = new Uint8ClampedArray(rgba.length);
    const cx = w / 2;
    const cy = h / 2;

    for (let y = 0; y < h; y++) {
        const dy = y - cy;
        const rowOff = y * w * 4;
        for (let x = 0; x < w; x++) {
            const dx = x - cx;
            const dist = Math.sqrt(dx * dx + dy * dy);
            // 2D sinusoid interference pattern
            const pattern = Math.sin(dist * frequency) * Math.cos(x * 0.05 + y * 0.03);
            const delta = Math.round(pattern * intensity);

            const pIdx = rowOff + x * 4;
            out[pIdx] = Math.max(0, Math.min(255, rgba[pIdx] + delta));
            out[pIdx + 1] = Math.max(0, Math.min(255, rgba[pIdx + 1] + Math.round(delta * 0.8)));
            out[pIdx + 2] = Math.max(0, Math.min(255, rgba[pIdx + 2] + Math.round(delta * 1.2)));
            out[pIdx + 3] = rgba[pIdx + 3];
        }
    }
    return out;
}

/**
 * Simulates camera exposure, contrast, and white balance shift.
 * 
 * @param {Uint8ClampedArray|Uint8Array} rgba 
 * @param {Object} params
 * @param {number} [params.brightness=0] - Offset (-50 to +50)
 * @param {number} [params.contrast=1.0] - Multiplier (0.7 to 1.3)
 * @param {number} [params.rGain=1.0] - Red channel gain
 * @param {number} [params.gGain=1.0] - Green channel gain
 * @param {number} [params.bGain=1.0] - Blue channel gain
 * @param {number} [params.saturation=1.0] - Saturation multiplier
 * @returns {Uint8ClampedArray}
 */
export function applyExposureShift(rgba, {
    brightness = 0,
    contrast = 1.0,
    rGain = 1.0,
    gGain = 1.0,
    bGain = 1.0,
    saturation = 1.0
} = {}) {
    const out = new Uint8ClampedArray(rgba.length);

    for (let i = 0; i < rgba.length; i += 4) {
        let r = (rgba[i] - 128) * contrast + 128 + brightness;
        let g = (rgba[i + 1] - 128) * contrast + 128 + brightness;
        let b = (rgba[i + 2] - 128) * contrast + 128 + brightness;

        r *= rGain;
        g *= gGain;
        b *= bGain;

        if (saturation !== 1.0) {
            const gray = 0.299 * r + 0.587 * g + 0.114 * b;
            r = gray + (r - gray) * saturation;
            g = gray + (g - gray) * saturation;
            b = gray + (b - gray) * saturation;
        }

        out[i] = Math.max(0, Math.min(255, Math.round(r)));
        out[i + 1] = Math.max(0, Math.min(255, Math.round(g)));
        out[i + 2] = Math.max(0, Math.min(255, Math.round(b)));
        out[i + 3] = rgba[i + 3];
    }
    return out;
}

/**
 * Simulates CMOS rolling shutter geometric shear distortion.
 * 
 * @param {Uint8ClampedArray|Uint8Array} rgba 
 * @param {number} w 
 * @param {number} h 
 * @param {number} shearPx - Maximum horizontal pixel displacement
 * @returns {Uint8ClampedArray}
 */
export function applyRollingShutterDisplacement(rgba, w, h, shearPx = 8) {
    if (Math.abs(shearPx) < 0.5) return new Uint8ClampedArray(rgba);

    const out = new Uint8ClampedArray(rgba.length);
    for (let y = 0; y < h; y++) {
        const offset = Math.round(shearPx * ((y - h / 2) / (h / 2)));
        const rowOff = y * w * 4;
        for (let x = 0; x < w; x++) {
            const srcX = Math.max(0, Math.min(w - 1, x + offset));
            const dstIdx = rowOff + x * 4;
            const srcIdx = rowOff + srcX * 4;
            out[dstIdx] = rgba[srcIdx];
            out[dstIdx + 1] = rgba[srcIdx + 1];
            out[dstIdx + 2] = rgba[srcIdx + 2];
            out[dstIdx + 3] = rgba[srcIdx + 3];
        }
    }
    return out;
}

/**
 * Combines all optical, geometric, sensor, and exposure effects into a full camera capture simulation.
 * 
 * @param {Uint8ClampedArray|Uint8Array} cleanRgba 
 * @param {number} w 
 * @param {number} h 
 * @param {Object} profile
 * @returns {{ frame: Uint8ClampedArray, trueQuad: Array<{x: number, y: number}>, H_true_fwd: Array<number> }}
 */
export function generateFullCameraCapture(cleanRgba, w, h, {
    rotDeg = 0,
    scale = 1.0,
    pitchFrac = 0,
    yawFrac = 0,
    noiseSigma = 0,
    defocusRadius = 0,
    motionBlurLen = 0,
    moireIntensity = 0,
    brightness = 0,
    contrast = 1.0,
    rGain = 1.0,
    gGain = 1.0,
    bGain = 1.0,
    saturation = 1.0,
    rollingShutterPx = 0
} = {}) {
    // 1. Rolling shutter line displacement (sensor readout)
    let cur = applyRollingShutterDisplacement(cleanRgba, w, h, rollingShutterPx);

    // 2. Optical Geometric Perspective (camera angle/distance)
    const { cameraFrame, trueQuad, H_true_fwd } = applyCameraGeometry(cur, w, h, {
        rotDeg,
        scale,
        pitchFrac,
        yawFrac
    });
    cur = cameraFrame;

    // 3. Moiré interference pattern (lens + screen pixel matrix)
    if (moireIntensity > 0) {
        cur = applyMoireInterference(cur, w, h, 0.08, moireIntensity);
    }

    // 4. Optical defocus blur / motion blur
    if (defocusRadius > 0) {
        cur = applyDefocusBlur(cur, w, h, defocusRadius);
    }
    if (motionBlurLen > 0) {
        cur = applyMotionBlur(cur, w, h, motionBlurLen, 25);
    }

    // 5. Exposure, contrast, and white balance shift
    cur = applyExposureShift(cur, {
        brightness,
        contrast,
        rGain,
        gGain,
        bGain,
        saturation
    });

    // 6. Sensor noise (photon shot noise + thermal noise)
    if (noiseSigma > 0) {
        cur = applyCameraNoise(cur, noiseSigma);
    }

    return {
        frame: cur,
        trueQuad,
        H_true_fwd
    };
}
