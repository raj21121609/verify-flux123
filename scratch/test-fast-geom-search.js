// scratch/test-fast-geom-search.js
import {
    SYNC_WORD,
    TOTAL_PAYLOAD_BITS,
    GRID_COLS,
    GRID_ROWS,
    NUM_REGIONS,
    SPATIAL_REGIONS,
    REGION_PERMUTATIONS,
    SYNC_BITS,
    encodePayloadToBits,
    decodeBitsToPayload,
    generateCellChip,
    modulateWatermark
} from '../src/utils/forensicWatermark.js';

const WIDTH = 1280;
const HEIGHT = 720;

function getPerspectiveTransform(src, dst) {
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
        if (Math.abs(pivot) < 1e-10) continue;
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
    return [B[0], B[1], B[2], B[3], B[4], B[5], B[6], B[7], 1.0];
}

function invert3x3(m) {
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
    if (Math.abs(det) < 1e-12) return null;
    const invDet = 1.0 / det;
    return [
        A * invDet, D * invDet, G * invDet,
        B * invDet, E * invDet, H_ * invDet,
        C * invDet, F * invDet, I * invDet
    ];
}

function computeQuad(w, h, { cx = w / 2, cy = h / 2, scale = 1.0, rotDeg = 0, pitchFrac = 0, yawFrac = 0 }) {
    const rotRad = (rotDeg * Math.PI) / 180;
    const cosR = Math.cos(rotRad);
    const sinR = Math.sin(rotRad);

    const baseW = w * scale;
    const baseH = h * scale;

    const pts = [
        { x: -baseW / 2 * (1 - pitchFrac * 0.5), y: -baseH / 2 * (1 - yawFrac * 0.5) },
        { x: +baseW / 2 * (1 - pitchFrac * 0.5), y: -baseH / 2 * (1 + yawFrac * 0.5) },
        { x: -baseW / 2 * (1 + pitchFrac * 0.5), y: +baseH / 2 * (1 - yawFrac * 0.5) },
        { x: +baseW / 2 * (1 + pitchFrac * 0.5), y: +baseH / 2 * (1 + yawFrac * 0.5) }
    ];

    return pts.map(p => ({
        x: cx + (p.x * cosR - p.y * sinR),
        y: cy + (p.x * sinR + p.y * cosR)
    }));
}

function warpPerspective(srcRgba, srcW, srcH, dstW, dstH, H) {
    const dstRgba = new Uint8ClampedArray(dstW * dstH * 4);
    const h00 = H[0], h01 = H[1], h02 = H[2];
    const h10 = H[3], h11 = H[4], h12 = H[5];
    const h20 = H[6], h21 = H[7], h22 = H[8];

    for (let dy = 0; dy < dstH; dy++) {
        const dstRow = dy * dstW * 4;
        for (let dx = 0; dx < dstW; dx++) {
            const z = h20 * dx + h21 * dy + h22;
            if (Math.abs(z) < 1e-8) continue;
            const sx = (h00 * dx + h01 * dy + h02) / z;
            const sy = (h10 * dx + h11 * dy + h12) / z;

            if (sx >= 0 && sx < srcW - 1 && sy >= 0 && sy < srcH - 1) {
                const ix = Math.floor(sx), iy = Math.floor(sy);
                const fx = sx - ix, fy = sy - iy;
                const p00 = (iy * srcW + ix) * 4;
                const p10 = p00 + 4;
                const p01 = ((iy + 1) * srcW + ix) * 4;
                const p11 = p01 + 4;

                const dIdx = dstRow + dx * 4;
                for (let c = 0; c < 3; c++) {
                    const top = srcRgba[p00 + c] * (1 - fx) + srcRgba[p10 + c] * fx;
                    const bot = srcRgba[p01 + c] * (1 - fx) + srcRgba[p11 + c] * fx;
                    dstRgba[dIdx + c] = Math.round(top * (1 - fy) + bot * fy);
                }
                dstRgba[dIdx + 3] = 255;
            }
        }
    }
    return dstRgba;
}

// Compute luminance residual once
function computeResidual(rgba, w, h) {
    const Y = new Float32Array(w * h);
    for (let i = 0, p = 0; i < Y.length; i++, p += 4) {
        Y[i] = 0.299 * rgba[p] + 0.587 * rgba[p + 1] + 0.114 * rgba[p + 2];
    }
    const R = new Float32Array(w * h);
    const K = 2;
    for (let y = 0; y < h; y++) {
        const yMin = Math.max(0, y - K), yMax = Math.min(h - 1, y + K);
        for (let x = 0; x < w; x++) {
            const xMin = Math.max(0, x - K), xMax = Math.min(w - 1, x + K);
            let sum = 0, count = 0;
            for (let ky = yMin; ky <= yMax; ky++) {
                const rOff = ky * w;
                for (let kx = xMin; kx <= xMax; kx++) {
                    sum += Y[rOff + kx]; count++;
                }
            }
            R[y * w + x] = Y[y * w + x] - (sum / count);
        }
    }
    return R;
}

// Precompute SYNC cell coordinates and chips in canonical space
const CANONICAL_SYNC_CELLS = [];
for (let r = 0; r < NUM_REGIONS; r++) {
    const reg = SPATIAL_REGIONS[r];
    const perm = REGION_PERMUTATIONS[r];
    const rx0 = Math.floor(reg.x0 * WIDTH);
    const rx1 = Math.floor(reg.x1 * WIDTH);
    const ry0 = Math.floor(reg.y0 * HEIGHT);
    const ry1 = Math.floor(reg.y1 * HEIGHT);
    const rw = rx1 - rx0;
    const rh = ry1 - ry0;
    const cellW = rw / GRID_COLS;
    const cellH = rh / GRID_ROWS;

    for (let c = 0; c < TOTAL_PAYLOAD_BITS; c++) {
        const bitIdx = perm[c];
        if (bitIdx >= 16) continue; // Only SYNC bits

        const gx = c % GRID_COLS;
        const gy = Math.floor(c / GRID_COLS);
        const cx0 = Math.floor(rx0 + gx * cellW);
        const cx1 = Math.floor(rx0 + (gx + 1) * cellW);
        const cy0 = Math.floor(ry0 + gy * cellH);
        const cy1 = Math.floor(ry0 + (gy + 1) * cellH);
        const cW = cx1 - cx0;
        const cH = cy1 - cy0;
        if (cW < 4 || cH < 4) continue;

        const chip = generateCellChip(c, cW, cH, r);
        const expectedSign = SYNC_BITS[bitIdx] === 1 ? 1 : -1;

        // Sample a grid of points within this cell (e.g., 4x4 sample points)
        const samples = [];
        const stepX = Math.max(1, Math.floor(cW / 4));
        const stepY = Math.max(1, Math.floor(cH / 4));
        for (let sy = 1; sy < cH; sy += stepY) {
            for (let sx = 1; sx < cW; sx += stepX) {
                samples.push({
                    x: cx0 + sx,
                    y: cy0 + sy,
                    val: chip[sy * cW + sx]
                });
            }
        }

        CANONICAL_SYNC_CELLS.push({
            samples,
            expectedSign
        });
    }
}

// Fast SYNC score evaluation by sampling R directly through H_cand
// H_cand maps canonical points -> camera frame coordinates
function evaluateCandidateFast(R, camW, camH, H_cand) {
    const h00 = H_cand[0], h01 = H_cand[1], h02 = H_cand[2];
    const h10 = H_cand[3], h11 = H_cand[4], h12 = H_cand[5];
    const h20 = H_cand[6], h21 = H_cand[7], h22 = H_cand[8];

    let totalScore = 0;
    let sampledCells = 0;

    for (let i = 0; i < CANONICAL_SYNC_CELLS.length; i++) {
        const cell = CANONICAL_SYNC_CELLS[i];
        let cellScore = 0;
        let count = 0;

        for (let s = 0; s < cell.samples.length; s++) {
            const smp = cell.samples[s];
            const z = h20 * smp.x + h21 * smp.y + h22;
            if (Math.abs(z) < 1e-8) continue;
            const px = (h00 * smp.x + h01 * smp.y + h02) / z;
            const py = (h10 * smp.x + h11 * smp.y + h12) / z;

            const ix = Math.round(px);
            const iy = Math.round(py);

            if (ix >= 0 && ix < camW && iy >= 0 && iy < camH) {
                cellScore += R[iy * camW + ix] * smp.val;
                count++;
            }
        }

        if (count > 0) {
            totalScore += (cellScore / count) * cell.expectedSign;
            sampledCells++;
        }
    }

    return sampledCells > 20 ? totalScore / sampledCells : -1;
}

// Full extraction to test if payload decodes
function extractPayloadFromRectified(rectifiedRgba, w, h) {
    let Y = new Float32Array(w * h);
    for (let i = 0, p = 0; i < Y.length; i++, p += 4) {
        Y[i] = 0.299 * rectifiedRgba[p] + 0.587 * rectifiedRgba[p + 1] + 0.114 * rectifiedRgba[p + 2];
    }
    let R = new Float32Array(w * h);
    const K = 2;
    for (let y = 0; y < h; y++) {
        const yMin = Math.max(0, y - K), yMax = Math.min(h - 1, y + K);
        for (let x = 0; x < w; x++) {
            const xMin = Math.max(0, x - K), xMax = Math.min(w - 1, x + K);
            let sum = 0, count = 0;
            for (let ky = yMin; ky <= yMax; ky++) {
                const rOff = ky * w;
                for (let kx = xMin; kx <= xMax; kx++) {
                    sum += Y[rOff + kx]; count++;
                }
            }
            R[y * w + x] = Y[y * w + x] - (sum / count);
        }
    }

    const bitAccum = new Float32Array(TOTAL_PAYLOAD_BITS);
    const bitCounts = new Uint32Array(TOTAL_PAYLOAD_BITS);

    for (let r = 0; r < NUM_REGIONS; r++) {
        const reg = SPATIAL_REGIONS[r];
        const perm = REGION_PERMUTATIONS[r];
        const rx0 = Math.floor(reg.x0 * w);
        const rx1 = Math.floor(reg.x1 * w);
        const ry0 = Math.floor(reg.y0 * h);
        const ry1 = Math.floor(reg.y1 * h);
        const rw = rx1 - rx0;
        const rh = ry1 - ry0;
        const cellW = rw / GRID_COLS;
        const cellH = rh / GRID_ROWS;

        for (let c = 0; c < TOTAL_PAYLOAD_BITS; c++) {
            const gx = c % GRID_COLS;
            const gy = Math.floor(c / GRID_COLS);
            const cx0 = Math.floor(rx0 + gx * cellW);
            const cx1 = Math.floor(rx0 + (gx + 1) * cellW);
            const cy0 = Math.floor(ry0 + gy * cellH);
            const cy1 = Math.floor(ry0 + (gy + 1) * cellH);
            const cW = cx1 - cx0;
            const cH = cy1 - cy0;
            if (cW < 4 || cH < 4) continue;

            const chip = generateCellChip(c, cW, cH, r);
            let score = 0;
            for (let cy = 0; cy < cH; cy++) {
                const rRow = (cy0 + cy) * w;
                const cRow = cy * cW;
                for (let cx = 0; cx < cW; cx++) {
                    score += R[rRow + (cx0 + cx)] * chip[cRow + cx];
                }
            }
            score /= (cW * cH);
            const bitIdx = perm[c];
            bitAccum[bitIdx] += score;
            bitCounts[bitIdx]++;
        }
    }

    const recBits = new Uint8Array(TOTAL_PAYLOAD_BITS);
    for (let i = 0; i < TOTAL_PAYLOAD_BITS; i++) {
        const mean = bitCounts[i] > 0 ? bitAccum[i] / bitCounts[i] : 0;
        recBits[i] = mean > 0 ? 1 : 0;
    }

    return decodeBitsToPayload(recBits);
}

// TEST CASE: 10 degree tilt, 0.92 scale, 0.15 pitch, 0.05 yaw
console.log('=== Testing Fast SYNC Optimization ===');
const trueGeom = { scale: 0.92, rotDeg: 10, pitchFrac: 0.12, yawFrac: 0.05 };
const srcQuad = [{ x: 0, y: 0 }, { x: WIDTH, y: 0 }, { x: 0, y: HEIGHT }, { x: WIDTH, y: HEIGHT }];
const trueDstQuad = computeQuad(WIDTH, HEIGHT, trueGeom);
const H_true_fwd = getPerspectiveTransform(srcQuad, trueDstQuad);
const H_true_inv = invert3x3(H_true_fwd);

const testCopyId = 'vf-7xK9mP2qR4vL8tWs';
const masterFrame = new Uint8ClampedArray(WIDTH * HEIGHT * 4).fill(128);
modulateWatermark(masterFrame, WIDTH, HEIGHT, encodePayloadToBits(testCopyId), 2);

// Generate camera capture
const cameraFrame = warpPerspective(masterFrame, WIDTH, HEIGHT, WIDTH, HEIGHT, H_true_inv);

console.log('Precomputing camera frame residual...');
const t0 = performance.now();
const R_cam = computeResidual(cameraFrame, WIDTH, HEIGHT);
console.log(`Residual computed in ${(performance.now() - t0).toFixed(1)}ms`);

console.log('\nRunning Fast Parameter Sweep:');
let bestScore = -Infinity;
let bestParams = null;
let evalCount = 0;
const tSearch0 = performance.now();

// Coarse Grid: rotation from -15 to +15 (step 5), scale from 0.85 to 1.15 (step 0.07), pitch/yaw
for (let rot = -15; rot <= 15; rot += 5) {
    for (let sc = 0.85; sc <= 1.15; sc += 0.07) {
        for (let pitch = -0.15; pitch <= 0.20; pitch += 0.15) {
            for (let yaw = -0.15; yaw <= 0.20; yaw += 0.15) {
                const candQuad = computeQuad(WIDTH, HEIGHT, { scale: sc, rotDeg: rot, pitchFrac: pitch, yawFrac: yaw });
                const H_cand_fwd = getPerspectiveTransform(srcQuad, candQuad);
                const score = evaluateCandidateFast(R_cam, WIDTH, HEIGHT, H_cand_fwd);
                evalCount++;
                if (score > bestScore) {
                    bestScore = score;
                    bestParams = { scale: sc, rotDeg: rot, pitchFrac: pitch, yawFrac: yaw };
                }
            }
        }
    }
}
const searchMs = performance.now() - tSearch0;
console.log(`Evaluated ${evalCount} candidates in ${searchMs.toFixed(1)}ms (${(searchMs / evalCount).toFixed(3)}ms per candidate)`);
console.log(`Best Coarse Match: rot=${bestParams.rotDeg}°, scale=${bestParams.scale.toFixed(2)}, pitch=${bestParams.pitchFrac.toFixed(2)}, yaw=${bestParams.yawFrac.toFixed(2)} | Score: ${bestScore.toFixed(4)}`);

// Fine refinement around best coarse match
console.log('\nRefining around best match...');
let refinedBestScore = bestScore;
let refinedParams = { ...bestParams };
for (let dRot = -3; dRot <= 3; dRot += 1) {
    for (let dSc = -0.04; dSc <= 0.04; dSc += 0.02) {
        for (let dPitch = -0.06; dPitch <= 0.06; dPitch += 0.03) {
            for (let dYaw = -0.06; dYaw <= 0.06; dYaw += 0.03) {
                const cand = {
                    scale: bestParams.scale + dSc,
                    rotDeg: bestParams.rotDeg + dRot,
                    pitchFrac: bestParams.pitchFrac + dPitch,
                    yawFrac: bestParams.yawFrac + dYaw
                };
                const candQuad = computeQuad(WIDTH, HEIGHT, cand);
                const H_cand_fwd = getPerspectiveTransform(srcQuad, candQuad);
                const score = evaluateCandidateFast(R_cam, WIDTH, HEIGHT, H_cand_fwd);
                if (score > refinedBestScore) {
                    refinedBestScore = score;
                    refinedParams = cand;
                }
            }
        }
    }
}
console.log(`Refined Match: rot=${refinedParams.rotDeg}°, scale=${refinedParams.scale.toFixed(2)}, pitch=${refinedParams.pitchFrac.toFixed(2)}, yaw=${refinedParams.yawFrac.toFixed(2)} | Score: ${refinedBestScore.toFixed(4)}`);

// Now rectify with refined candidate and decode payload
console.log('\nRectifying camera frame with estimated homography:');
const tRect0 = performance.now();
const finalCandQuad = computeQuad(WIDTH, HEIGHT, refinedParams);
const H_final_fwd = getPerspectiveTransform(srcQuad, finalCandQuad);
const rectified = warpPerspective(cameraFrame, WIDTH, HEIGHT, WIDTH, HEIGHT, H_final_fwd);
console.log(`Warp completed in ${(performance.now() - tRect0).toFixed(1)}ms`);

const payloadResult = extractPayloadFromRectified(rectified, WIDTH, HEIGHT);
console.log('Payload Result:', payloadResult);
console.log(`Exact Match? ${payloadResult.copyId === testCopyId}`);
