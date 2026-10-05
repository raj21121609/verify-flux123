// scratch/test-auto-geom-optimizer.js
// Test automated camera homography estimation and recovery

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

function evaluateCandidateHomography(cameraRgba, w, h, candidateGeom, srcQuad) {
    const candidateQuad = computeQuad(w, h, candidateGeom);
    const H_fwd = getPerspectiveTransform(srcQuad, candidateQuad);
    const rectified = warpPerspective(cameraRgba, w, h, w, h, H_fwd);

    let Y = new Float32Array(w * h);
    for (let i = 0, p = 0; i < Y.length; i++, p += 4) {
        Y[i] = 0.299 * rectified[p] + 0.587 * rectified[p + 1] + 0.114 * rectified[p + 2];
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

    let syncScore = 0;
    let sampled = 0;
    const bitScores = new Float64Array(TOTAL_PAYLOAD_BITS);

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
            const bitIdx = perm[c];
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
            let cellScore = 0;
            for (let cy = 0; cy < cH; cy++) {
                const rRow = (cy0 + cy) * w;
                const cRow = cy * cW;
                for (let cx = 0; cx < cW; cx++) {
                    cellScore += R[rRow + (cx0 + cx)] * chip[cRow + cx];
                }
            }
            cellScore /= (cW * cH);
            bitScores[bitIdx] += cellScore;

            if (bitIdx < 16) {
                const sign = SYNC_BITS[bitIdx] === 1 ? 1 : -1;
                syncScore += cellScore * sign;
                sampled++;
            }
        }
    }

    const normSync = sampled > 0 ? syncScore / sampled : -Infinity;

    // Check payload
    const recBits = new Uint8Array(TOTAL_PAYLOAD_BITS);
    for (let i = 0; i < TOTAL_PAYLOAD_BITS; i++) recBits[i] = bitScores[i] > 0 ? 1 : 0;
    const payload = decodeBitsToPayload(recBits);

    return {
        syncScore: normSync,
        payload,
        H_fwd,
        rectified
    };
}

/**
 * Blindly estimates the camera homography without prior knowledge.
 */
function blindEstimateHomography(cameraRgba, w, h) {
    const srcQuad = [{ x: 0, y: 0 }, { x: w, y: 0 }, { x: 0, y: h }, { x: w, y: h }];

    // Coarse candidate grid
    const candidateRots = [-15, -10, -5, 0, 5, 10, 15];
    const candidateScales = [0.85, 0.90, 0.95, 1.0, 1.05];
    const candidatePitches = [-0.15, 0, 0.15];
    const candidateYaws = [-0.15, 0, 0.15];

    let bestSync = -Infinity;
    let bestGeom = null;
    let bestPayload = null;
    let bestH = null;

    // Phase 1: Coarse Grid Search
    for (const rot of candidateRots) {
        for (const scale of candidateScales) {
            for (const pitch of candidatePitches) {
                for (const yaw of candidateYaws) {
                    const geom = { rotDeg: rot, scale, pitchFrac: pitch, yawFrac: yaw };
                    const evalRes = evaluateCandidateHomography(cameraRgba, w, h, geom, srcQuad);

                    if (evalRes.payload.valid) {
                        // Found verified CRC match!
                        return {
                            found: true,
                            geom,
                            syncScore: evalRes.syncScore,
                            payload: evalRes.payload,
                            H: evalRes.H_fwd
                        };
                    }

                    if (evalRes.syncScore > bestSync) {
                        bestSync = evalRes.syncScore;
                        bestGeom = geom;
                        bestPayload = evalRes.payload;
                        bestH = evalRes.H_fwd;
                    }
                }
            }
        }
    }

    // Phase 2: Local Refinement around best coarse candidate
    if (bestGeom && bestSync > 0.10) {
        const dRots = [-2, 0, 2];
        const dPitches = [-0.05, 0, 0.05];
        const dYaws = [-0.05, 0, 0.05];

        for (const dr of dRots) {
            for (const dp of dPitches) {
                for (const dy of dYaws) {
                    const geom = {
                        rotDeg: bestGeom.rotDeg + dr,
                        scale: bestGeom.scale,
                        pitchFrac: bestGeom.pitchFrac + dp,
                        yawFrac: bestGeom.yawFrac + dy
                    };
                    const evalRes = evaluateCandidateHomography(cameraRgba, w, h, geom, srcQuad);
                    if (evalRes.payload.valid) {
                        return {
                            found: true,
                            geom,
                            syncScore: evalRes.syncScore,
                            payload: evalRes.payload,
                            H: evalRes.H_fwd
                        };
                    }
                }
            }
        }
    }

    return {
        found: bestPayload ? bestPayload.valid : false,
        geom: bestGeom,
        syncScore: bestSync,
        payload: bestPayload,
        H: bestH
    };
}

// Ground truth test cases
const testCopyId = 'vf-7xK9mP2qR4vL8tWs';
const masterFrame = new Uint8ClampedArray(WIDTH * HEIGHT * 4).fill(128);
modulateWatermark(masterFrame, WIDTH, HEIGHT, encodePayloadToBits(testCopyId), 2);

const testScenarios = [
    { name: '1. Rotation +10°, Scale 0.95', geom: { rotDeg: 10, scale: 0.95, pitchFrac: 0, yawFrac: 0 } },
    { name: '2. Rotation -5°, Pitch +0.15 (Keystone)', geom: { rotDeg: -5, scale: 0.90, pitchFrac: 0.15, yawFrac: 0 } },
    { name: '3. Perspective Pitch +0.15, Yaw -0.15', geom: { rotDeg: 0, scale: 0.90, pitchFrac: 0.15, yawFrac: -0.15 } },
    { name: '4. Clean Display (0° rot, 1.0 scale)', geom: { rotDeg: 0, scale: 1.0, pitchFrac: 0, yawFrac: 0 } }
];

console.log('\nTesting Blind Camera Homography Estimation:');
const srcQuad = [{ x: 0, y: 0 }, { x: WIDTH, y: 0 }, { x: 0, y: HEIGHT }, { x: WIDTH, y: HEIGHT }];

for (const sc of testScenarios) {
    const trueQuad = computeQuad(WIDTH, HEIGHT, sc.geom);
    const H_true_fwd = getPerspectiveTransform(srcQuad, trueQuad);
    const H_true_inv = invert3x3(H_true_fwd);

    const cameraFrame = warpPerspective(masterFrame, WIDTH, HEIGHT, WIDTH, HEIGHT, H_true_inv);

    const t0 = Date.now();
    const result = blindEstimateHomography(cameraFrame, WIDTH, HEIGHT);
    const tMs = Date.now() - t0;

    const pass = result.found && result.payload.copyId === testCopyId;
    console.log(`   ${sc.name.padEnd(42)}: ${pass ? 'PASS' : 'FAIL'} | Sync: ${result.syncScore.toFixed(2)} (${tMs}ms) | Found: rot=${result.geom.rotDeg}°, s=${result.geom.scale}`);
}
