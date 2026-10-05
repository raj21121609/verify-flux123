// src/utils/geometricNormalization.js
/**
 * Verify Flux — Geometric Normalization & Homography Rectification Module
 * 
 * Provides projective transformation, homography estimation, rectification,
 * and pre-filtering for camera-captured screen recordings.
 * 
 * Security constraint: Attribution-only. Contains zero keys, tokens, or DRM secrets.
 */

import {
    TOTAL_PAYLOAD_BITS,
    GRID_COLS,
    GRID_ROWS,
    NUM_REGIONS,
    SPATIAL_REGIONS,
    REGION_PERMUTATIONS,
    SYNC_BITS,
    generateCellChip,
    decodeBitsToPayload,
    extractMultiRegionCorrelations
} from './forensicWatermark.js';

/**
 * Computes the 3x3 projective transformation matrix H that maps 4 source points to 4 destination points.
 * Solves the 8-DOF Direct Linear Transformation (DLT) system using Gaussian elimination with partial pivoting.
 * 
 * @param {Array<{x: number, y: number}>} src - 4 source points [TL, TR, BL, BR]
 * @param {Array<{x: number, y: number}>} dst - 4 destination points [TL, TR, BL, BR]
 * @returns {Array<number>} 9-element array representing 3x3 row-major matrix H
 */
export function getPerspectiveTransform(src, dst) {
    if (!src || src.length !== 4 || !dst || dst.length !== 4) {
        throw new Error('getPerspectiveTransform requires exactly 4 source and 4 destination points.');
    }

    const A = [];
    const B = [];
    for (let i = 0; i < 4; i++) {
        const sx = src[i].x, sy = src[i].y;
        const dx = dst[i].x, dy = dst[i].y;
        A.push([sx, sy, 1, 0, 0, 0, -dx * sx, -dx * sy]);
        B.push(dx);
        A.push([0, 0, 0, sx, sy, 1, -dy * sx, -dy * sy]);
        B.push(dy);
    }

    const n = 8;
    for (let i = 0; i < n; i++) {
        let maxRow = i;
        for (let k = i + 1; k < n; k++) {
            if (Math.abs(A[k][i]) > Math.abs(A[maxRow][i])) maxRow = k;
        }
        [A[i], A[maxRow]] = [A[maxRow], A[i]];
        [B[i], B[maxRow]] = [B[maxRow], B[i]];

        const pivot = A[i][i];
        if (Math.abs(pivot) < 1e-12) continue;
        for (let j = i; j < n; j++) A[i][j] /= pivot;
        B[i] /= pivot;

        for (let k = 0; k < n; k++) {
            if (k !== i) {
                const factor = A[k][i];
                for (let j = i; j < n; j++) A[k][j] -= factor * A[i][j];
                B[k] -= factor * B[i];
            }
        }
    }

    return [
        B[0], B[1], B[2],
        B[3], B[4], B[5],
        B[6], B[7], 1.0
    ];
}

/**
 * Inverts a 3x3 matrix.
 * 
 * @param {Array<number>} m - 9-element row-major matrix
 * @returns {Array<number>|null} 9-element inverted matrix, or null if singular
 */
export function invert3x3(m) {
    const a = m[0], b = m[1], c = m[2];
    const d = m[3], e = m[4], f = m[5];
    const g = m[6], h = m[7], i = m[8];

    const A = e * i - f * h;
    const B = -(d * i - f * g);
    const C = d * h - e * g;
    const D = -(b * i - c * h);
    const E = a * i - c * g;
    const F = -(a * h - b * g);
    const G = b * f - c * e;
    const H_ = -(a * f - c * d);
    const I = a * e - b * d;

    const det = a * A + b * B + c * C;
    if (Math.abs(det) < 1e-14) return null;
    const invDet = 1.0 / det;

    return [
        A * invDet, D * invDet, G * invDet,
        B * invDet, E * invDet, H_ * invDet,
        C * invDet, F * invDet, I * invDet
    ];
}

/**
 * Projects point (x, y) through 3x3 homography H.
 * 
 * @param {Array<number>} H - 9-element row-major matrix
 * @param {number} x 
 * @param {number} y 
 * @returns {{x: number, y: number}|null}
 */
export function transformPoint(H, x, y) {
    const z = H[6] * x + H[7] * y + H[8];
    if (Math.abs(z) < 1e-12) return null;
    return {
        x: (H[0] * x + H[1] * y + H[2]) / z,
        y: (H[3] * x + H[4] * y + H[5]) / z
    };
}

/**
 * Warps an RGBA image buffer using backward mapping perspective transform with bilinear interpolation.
 * Uses border replication at frame edges to eliminate false high-pass step artifacts.
 * 
 * @param {Uint8ClampedArray|Uint8Array} srcRgba - Source RGBA pixel buffer
 * @param {number} srcW - Source width
 * @param {number} srcH - Source height
 * @param {number} dstW - Destination width
 * @param {number} dstH - Destination height
 * @param {Array<number>} H - Homography matrix mapping DST coords -> SRC coords
 * @returns {Uint8ClampedArray} Warped destination RGBA buffer
 */
export function warpPerspective(srcRgba, srcW, srcH, dstW, dstH, H) {
    const dstRgba = new Uint8ClampedArray(dstW * dstH * 4);
    const h00 = H[0], h01 = H[1], h02 = H[2];
    const h10 = H[3], h11 = H[4], h12 = H[5];
    const h20 = H[6], h21 = H[7], h22 = H[8];

    for (let dy = 0; dy < dstH; dy++) {
        const dstRow = dy * dstW * 4;
        for (let dx = 0; dx < dstW; dx++) {
            const z = h20 * dx + h21 * dy + h22;
            const dIdx = dstRow + dx * 4;

            if (Math.abs(z) < 1e-8) {
                dstRgba[dIdx] = 128;
                dstRgba[dIdx + 1] = 128;
                dstRgba[dIdx + 2] = 128;
                dstRgba[dIdx + 3] = 255;
                continue;
            }

            let sx = (h00 * dx + h01 * dy + h02) / z;
            let sy = (h10 * dx + h11 * dy + h12) / z;

            // Border replicate clamp to prevent high-contrast edge spikes
            sx = Math.max(0, Math.min(srcW - 1.001, sx));
            sy = Math.max(0, Math.min(srcH - 1.001, sy));

            const ix = Math.floor(sx), iy = Math.floor(sy);
            const fx = sx - ix, fy = sy - iy;
            const p00 = (iy * srcW + ix) * 4;
            const p10 = p00 + 4;
            const p01 = ((iy + 1) * srcW + ix) * 4;
            const p11 = p01 + 4;

            for (let c = 0; c < 3; c++) {
                const top = srcRgba[p00 + c] * (1 - fx) + srcRgba[p10 + c] * fx;
                const bot = srcRgba[p01 + c] * (1 - fx) + srcRgba[p11 + c] * fx;
                dstRgba[dIdx + c] = Math.round(top * (1 - fy) + bot * fy);
            }
            dstRgba[dIdx + 3] = 255;
        }
    }

    return dstRgba;
}

/**
 * Computes a distorted quadrilateral from canonical display dimensions and camera parameters.
 * Order: [TL, TR, BL, BR]
 * 
 * @param {number} w - Display width
 * @param {number} h - Display height
 * @param {Object} params
 * @param {number} [params.cx=w/2] - Screen center X in camera frame
 * @param {number} [params.cy=h/2] - Screen center Y in camera frame
 * @param {number} [params.scale=1.0] - Scale factor (zoom / distance)
 * @param {number} [params.rotDeg=0] - In-plane rotation angle in degrees
 * @param {number} [params.pitchFrac=0] - Keystone pitch (top/bottom width asymmetry)
 * @param {number} [params.yawFrac=0] - Keystone yaw (left/right height asymmetry)
 * @returns {Array<{x: number, y: number}>}
 */
export function computeCameraQuad(w, h, {
    cx = w / 2,
    cy = h / 2,
    scale = 1.0,
    rotDeg = 0,
    pitchFrac = 0,
    yawFrac = 0
} = {}) {
    const rotRad = (rotDeg * Math.PI) / 180;
    const cosR = Math.cos(rotRad);
    const sinR = Math.sin(rotRad);

    const baseW = w * scale;
    const baseH = h * scale;

    const pts = [
        { x: -baseW / 2 * (1 - pitchFrac * 0.5), y: -baseH / 2 * (1 - yawFrac * 0.5) }, // TL
        { x: +baseW / 2 * (1 - pitchFrac * 0.5), y: -baseH / 2 * (1 + yawFrac * 0.5) }, // TR
        { x: -baseW / 2 * (1 + pitchFrac * 0.5), y: +baseH / 2 * (1 - yawFrac * 0.5) }, // BL
        { x: +baseW / 2 * (1 + pitchFrac * 0.5), y: +baseH / 2 * (1 + yawFrac * 0.5) }  // BR
    ];

    return pts.map(p => ({
        x: cx + (p.x * cosR - p.y * sinR),
        y: cy + (p.x * sinR + p.y * cosR)
    }));
}

/**
 * Returns canonical source quad [TL, TR, BL, BR] for a width and height.
 */
export function getCanonicalQuad(w, h) {
    return [
        { x: 0, y: 0 },
        { x: w, y: 0 },
        { x: 0, y: h },
        { x: w, y: h }
    ];
}

/**
 * Applies a 3x3 spatial filter to suppress high-frequency display pixel lattice / moiré patterns.
 * 
 * @param {Uint8ClampedArray|Uint8Array} rgba 
 * @param {number} w 
 * @param {number} h 
 * @returns {Uint8ClampedArray}
 */
export function suppressMoirePattern(rgba, w, h) {
    const out = new Uint8ClampedArray(rgba.length);
    const kernel = [
        1, 2, 1,
        2, 4, 2,
        1, 2, 1
    ];
    const kWeight = 16;

    for (let y = 1; y < h - 1; y++) {
        const rowOff = y * w * 4;
        for (let x = 1; x < w - 1; x++) {
            const pxOff = rowOff + x * 4;
            for (let c = 0; c < 3; c++) {
                let sum = 0;
                let kIdx = 0;
                for (let ky = -1; ky <= 1; ky++) {
                    const kRow = (y + ky) * w * 4;
                    for (let kx = -1; kx <= 1; kx++) {
                        sum += rgba[kRow + (x + kx) * 4 + c] * kernel[kIdx++];
                    }
                }
                out[pxOff + c] = Math.round(sum / kWeight);
            }
            out[pxOff + 3] = rgba[pxOff + 3];
        }
    }
    return out;
}

/**
 * Corrects rolling-shutter horizontal line-wise geometric displacement.
 * 
 * @param {Uint8ClampedArray|Uint8Array} rgba 
 * @param {number} w 
 * @param {number} h 
 * @param {number} shearAmount - Maximum pixel offset at top/bottom
 * @returns {Uint8ClampedArray}
 */
export function correctRollingShutter(rgba, w, h, shearAmount) {
    if (!shearAmount || Math.abs(shearAmount) < 0.5) {
        return new Uint8ClampedArray(rgba);
    }

    const out = new Uint8ClampedArray(rgba.length);
    for (let y = 0; y < h; y++) {
        const offset = Math.round(shearAmount * ((y - h / 2) / (h / 2)));
        const rowOff = y * w * 4;
        for (let x = 0; x < w; x++) {
            const srcX = Math.max(0, Math.min(w - 1, x - offset));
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
 * Extracts residual and decodes watermark payload from a rectified frame using multi-region correlation.
 * 
 * @param {Uint8ClampedArray|Uint8Array} rectifiedRgba 
 * @param {number} w 
 * @param {number} h 
 * @returns {Object} payload decode result
 */
export function decodeFromRectified(rectifiedRgba, w, h) {
    const { bitScores } = extractMultiRegionCorrelations(rectifiedRgba, w, h);
    const recBits = new Uint8Array(TOTAL_PAYLOAD_BITS);
    const margins = new Float64Array(TOTAL_PAYLOAD_BITS);
    let sumMargin = 0;

    for (let i = 0; i < TOTAL_PAYLOAD_BITS; i++) {
        recBits[i] = bitScores[i] > 0 ? 1 : 0;
        margins[i] = Math.abs(bitScores[i]);
        sumMargin += margins[i];
    }

    const payloadResult = decodeBitsToPayload(recBits);
    let confidence = 0.0;

    if (payloadResult.valid) {
        const meanMargin = sumMargin / TOTAL_PAYLOAD_BITS;
        let varSum = 0;
        for (let i = 0; i < TOTAL_PAYLOAD_BITS; i++) {
            const diff = margins[i] - meanMargin;
            varSum += diff * diff;
        }
        const stdMargin = Math.sqrt(varSum / TOTAL_PAYLOAD_BITS) || 1e-6;
        const snr = meanMargin / stdMargin;
        confidence = Math.min(0.99, Math.max(0.70, (snr / (snr + 0.3))));
        confidence = Math.round(confidence * 100) / 100;
    }

    return {
        ...payloadResult,
        copyId: payloadResult.valid ? payloadResult.copyId : null,
        confidence
    };
}

/**
 * Computes SYNC correlation score on the central region for candidate parameters.
 * Used for rapid rotation & scale discovery.
 */
function evaluateCenterSyncScore(cameraFrame, camW, camH, H_cand_fwd, canonicalW, canonicalH) {
    const r = 4; // Center region
    const reg = SPATIAL_REGIONS[r];
    const perm = REGION_PERMUTATIONS[r];
    const rx0 = Math.floor(reg.x0 * canonicalW);
    const rx1 = Math.floor(reg.x1 * canonicalW);
    const ry0 = Math.floor(reg.y0 * canonicalH);
    const ry1 = Math.floor(reg.y1 * canonicalH);
    const rw = rx1 - rx0;
    const rh = ry1 - ry0;

    const subW = rw;
    const subH = rh;
    const subRgba = new Uint8ClampedArray(subW * subH * 4);

    const h00 = H_cand_fwd[0], h01 = H_cand_fwd[1], h02 = H_cand_fwd[2];
    const h10 = H_cand_fwd[3], h11 = H_cand_fwd[4], h12 = H_cand_fwd[5];
    const h20 = H_cand_fwd[6], h21 = H_cand_fwd[7], h22 = H_cand_fwd[8];

    for (let sy = 0; sy < subH; sy++) {
        const canY = ry0 + sy;
        const subRow = sy * subW * 4;
        for (let sx = 0; sx < subW; sx++) {
            const canX = rx0 + sx;
            const z = h20 * canX + h21 * canY + h22;
            if (Math.abs(z) < 1e-8) continue;
            let cx = (h00 * canX + h01 * canY + h02) / z;
            let cy = (h10 * canX + h11 * canY + h12) / z;

            cx = Math.max(0, Math.min(camW - 1.001, cx));
            cy = Math.max(0, Math.min(camH - 1.001, cy));

            const ix = Math.floor(cx), iy = Math.floor(cy);
            const fx = cx - ix, fy = cy - iy;
            const p00 = (iy * camW + ix) * 4;
            const p10 = p00 + 4;
            const p01 = ((iy + 1) * camW + ix) * 4;
            const p11 = p01 + 4;
            const dIdx = subRow + sx * 4;
            for (let c = 0; c < 3; c++) {
                const top = cameraFrame[p00 + c] * (1 - fx) + cameraFrame[p10 + c] * fx;
                const bot = cameraFrame[p01 + c] * (1 - fx) + cameraFrame[p11 + c] * fx;
                subRgba[dIdx + c] = top * (1 - fy) + bot * fy;
            }
        }
    }

    const Y = new Float32Array(subW * subH);
    for (let i = 0, p = 0; i < Y.length; i++, p += 4) {
        Y[i] = 0.299 * subRgba[p] + 0.587 * subRgba[p + 1] + 0.114 * subRgba[p + 2];
    }
    const R = new Float32Array(subW * subH);
    const K = 2;
    for (let y = 0; y < subH; y++) {
        const yMin = Math.max(0, y - K), yMax = Math.min(subH - 1, y + K);
        for (let x = 0; x < subW; x++) {
            const xMin = Math.max(0, x - K), xMax = Math.min(subW - 1, x + K);
            let sum = 0, count = 0;
            for (let ky = yMin; ky <= yMax; ky++) {
                const rOff = ky * subW;
                for (let kx = xMin; kx <= xMax; kx++) {
                    sum += Y[rOff + kx]; count++;
                }
            }
            R[y * subW + x] = Y[y * subW + x] - (sum / count);
        }
    }

    const cellW = rw / GRID_COLS;
    const cellH = rh / GRID_ROWS;
    let totalScore = 0;
    let count = 0;

    for (let c = 0; c < TOTAL_PAYLOAD_BITS; c++) {
        const bitIdx = perm[c];
        if (bitIdx >= 16) continue;

        const gx = c % GRID_COLS;
        const gy = Math.floor(c / GRID_COLS);
        const cx0 = Math.floor(gx * cellW);
        const cx1 = Math.floor((gx + 1) * cellW);
        const cy0 = Math.floor(gy * cellH);
        const cy1 = Math.floor((gy + 1) * cellH);
        const cW = cx1 - cx0;
        const cH = cy1 - cy0;
        if (cW < 4 || cH < 4) continue;

        const chip = generateCellChip(c, cW, cH, r);
        let cellScore = 0;
        for (let cy = 0; cy < cH; cy++) {
            const rRow = (cy0 + cy) * subW;
            const cRow = cy * cW;
            for (let cx = 0; cx < cW; cx++) {
                cellScore += R[rRow + (cx0 + cx)] * chip[cRow + cx];
            }
        }
        cellScore /= (cW * cH);
        const sign = SYNC_BITS[bitIdx] === 1 ? 1 : -1;
        totalScore += cellScore * sign;
        count++;
    }

    return count > 0 ? totalScore / count : -Infinity;
}

/**
 * Normalizes and rectifies a camera frame.
 * 
 * @param {Uint8ClampedArray|Uint8Array} frameRgba - Camera captured frame
 * @param {number} camW - Camera frame width
 * @param {number} camH - Camera frame height
 * @param {Object} [options]
 * @param {Array<{x: number, y: number}>} [options.candidateQuad=null] - 4 detected screen corners [TL, TR, BL, BR]
 * @param {Array<number>} [options.homography=null] - 9-element 3x3 homography matrix
 * @param {number} [options.canonicalW=1280] - Target normalized display width
 * @param {number} [options.canonicalH=720] - Target normalized display height
 * @param {boolean} [options.filterMoire=false] - Apply optical moiré pre-filter
 * @param {number} [options.rollingShutterShear=0] - Line-wise rolling shutter compensation
 * @returns {Object} { rectifiedRgba, homography, parameters, confidence, decodedPayload }
 */
export function estimateAndRectifyCameraFrame(frameRgba, camW, camH, {
    candidateQuad = null,
    homography = null,
    canonicalW = 1280,
    canonicalH = 720,
    filterMoire = false,
    rollingShutterShear = 0
} = {}) {
    let processedFrame = frameRgba;
    if (filterMoire) {
        processedFrame = suppressMoirePattern(processedFrame, camW, camH);
    }
    if (rollingShutterShear && Math.abs(rollingShutterShear) >= 0.5) {
        processedFrame = correctRollingShutter(processedFrame, camW, camH, rollingShutterShear);
    }

    const srcQuad = getCanonicalQuad(canonicalW, canonicalH);

    // Case 1: Direct Homography or Candidate Quad provided
    if (homography) {
        const rectified = warpPerspective(processedFrame, camW, camH, canonicalW, canonicalH, homography);
        const decoded = decodeFromRectified(rectified, canonicalW, canonicalH);
        return {
            rectifiedRgba: rectified,
            homography,
            parameters: null,
            confidence: decoded.confidence,
            decodedPayload: decoded
        };
    }

    if (candidateQuad && candidateQuad.length === 4) {
        const H_fwd = getPerspectiveTransform(srcQuad, candidateQuad);
        const rectified = warpPerspective(processedFrame, camW, camH, canonicalW, canonicalH, H_fwd);
        const decoded = decodeFromRectified(rectified, canonicalW, canonicalH);
        return {
            rectifiedRgba: rectified,
            homography: H_fwd,
            parameters: null,
            confidence: decoded.confidence,
            decodedPayload: decoded
        };
    }

    // Case 2: Coarse-to-fine blind geometric discovery
    // Step A: Fast coarse scan over rotation and scale using central region
    let bestRot = 0;
    let bestScale = 1.0;
    let bestCenterScore = -Infinity;

    for (let rot = -15; rot <= 15; rot += 3) {
        for (let sc = 0.75; sc <= 1.25; sc += 0.05) {
            const quad = computeCameraQuad(canonicalW, canonicalH, {
                scale: sc,
                rotDeg: rot,
                pitchFrac: 0,
                yawFrac: 0
            });
            const H_fwd = getPerspectiveTransform(srcQuad, quad);
            const score = evaluateCenterSyncScore(processedFrame, camW, camH, H_fwd, canonicalW, canonicalH);
            if (score > bestCenterScore) {
                bestCenterScore = score;
                bestRot = rot;
                bestScale = sc;
            }
        }
    }

    // Step B: Fine sweep around best rotation & scale
    let fineRot = bestRot;
    let fineScale = bestScale;
    for (let dRot of [-1.5, -0.75, 0, 0.75, 1.5]) {
        for (let dSc of [-0.02, 0, 0.02]) {
            const cand = {
                scale: bestScale + dSc,
                rotDeg: bestRot + dRot,
                pitchFrac: 0,
                yawFrac: 0
            };
            const quad = computeCameraQuad(canonicalW, canonicalH, cand);
            const H_fwd = getPerspectiveTransform(srcQuad, quad);
            const score = evaluateCenterSyncScore(processedFrame, camW, camH, H_fwd, canonicalW, canonicalH);
            if (score > bestCenterScore) {
                bestCenterScore = score;
                fineRot = bestRot + dRot;
                fineScale = bestScale + dSc;
            }
        }
    }

    // Step C: Keystone perspective pitch & yaw scan with early CRC exit
    let bestPayload = null;
    let bestHomography = null;
    let bestRectified = null;
    let bestParams = null;

    const pitchCandidates = [0, 0.08, 0.15, -0.08, -0.15, 0.22, -0.22];
    const yawCandidates = [0, 0.06, 0.12, -0.06, -0.12, 0.18, -0.18];

    for (const pitch of pitchCandidates) {
        for (const yaw of yawCandidates) {
            const cand = {
                scale: fineScale,
                rotDeg: fineRot,
                pitchFrac: pitch,
                yawFrac: yaw
            };
            const quad = computeCameraQuad(canonicalW, canonicalH, cand);
            const H_fwd = getPerspectiveTransform(srcQuad, quad);
            const rectified = warpPerspective(processedFrame, camW, camH, canonicalW, canonicalH, H_fwd);
            const decoded = decodeFromRectified(rectified, canonicalW, canonicalH);

            if (decoded.valid) {
                return {
                    rectifiedRgba: rectified,
                    homography: H_fwd,
                    parameters: cand,
                    confidence: decoded.confidence,
                    decodedPayload: decoded
                };
            }

            if (!bestPayload || decoded.confidence > (bestPayload.confidence || 0)) {
                bestPayload = decoded;
                bestHomography = H_fwd;
                bestRectified = rectified;
                bestParams = cand;
            }
        }
    }

    return {
        rectifiedRgba: bestRectified,
        homography: bestHomography,
        parameters: bestParams,
        confidence: bestPayload ? bestPayload.confidence : 0,
        decodedPayload: bestPayload
    };
}
