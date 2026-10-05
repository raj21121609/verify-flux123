// scratch/test-sync-bilinear.js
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

// Compute SYNC score directly by warping only the 16 SYNC cells of region 4 (Center region)!
// Since center region is always in the center of the screen, we only need to warp a small bounding box!
function computeFastCenterSyncScore(cameraFrame, camW, camH, H_cand_fwd) {
    // Center region canonical bounds:
    // x: 0.28 to 0.72, y: 0.25 to 0.75
    // That's only 563 x 360 pixels!
    const r = 4; // Center region
    const reg = SPATIAL_REGIONS[r];
    const perm = REGION_PERMUTATIONS[r];
    const rx0 = Math.floor(reg.x0 * WIDTH);
    const rx1 = Math.floor(reg.x1 * WIDTH);
    const ry0 = Math.floor(reg.y0 * HEIGHT);
    const ry1 = Math.floor(reg.y1 * HEIGHT);
    const rw = rx1 - rx0;
    const rh = ry1 - ry0;

    // Warp just the center region into a small buffer!
    const subW = rw;
    const subH = rh;
    const subRgba = new Uint8ClampedArray(subW * subH * 4);

    const h00 = H_cand_fwd[0], h01 = H_cand_fwd[1], h02 = H_cand_fwd[2];
    const h10 = H_cand_fwd[3], h11 = H_cand_fwd[4], h12 = H_cand_fwd[5];
    const h20 = H_cand_fwd[6], h21 = H_cand_fwd[7], h22 = H_cand_fwd[8];

    // Sub-region warp
    for (let sy = 0; sy < subH; sy++) {
        const canY = ry0 + sy;
        const subRow = sy * subW * 4;
        for (let sx = 0; sx < subW; sx++) {
            const canX = rx0 + sx;
            const z = h20 * canX + h21 * canY + h22;
            if (Math.abs(z) < 1e-8) continue;
            const cx = (h00 * canX + h01 * canY + h02) / z;
            const cy = (h10 * canX + h11 * canY + h12) / z;

            if (cx >= 0 && cx < camW - 1 && cy >= 0 && cy < camH - 1) {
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
    }

    // Now compute residual on this small buffer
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

    // Correlate with 16 sync bits in center region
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

const trueGeom = { scale: 0.90, rotDeg: 8, pitchFrac: 0.15, yawFrac: 0.05 };
const srcQuad = [{ x: 0, y: 0 }, { x: WIDTH, y: 0 }, { x: 0, y: HEIGHT }, { x: WIDTH, y: HEIGHT }];
const trueDstQuad = computeQuad(WIDTH, HEIGHT, trueGeom);
const H_true_fwd = getPerspectiveTransform(srcQuad, trueDstQuad);
const H_true_inv = invert3x3(H_true_fwd);

const testCopyId = 'vf-7xK9mP2qR4vL8tWs';
const masterFrame = new Uint8ClampedArray(WIDTH * HEIGHT * 4).fill(128);
modulateWatermark(masterFrame, WIDTH, HEIGHT, encodePayloadToBits(testCopyId), 2);

const cameraFrame = warpPerspective(masterFrame, WIDTH, HEIGHT, WIDTH, HEIGHT, H_true_inv);

console.log('Testing Center-Region SYNC Score at true parameters vs shifted:');
const t0 = performance.now();
const scoreTrue = computeFastCenterSyncScore(cameraFrame, WIDTH, HEIGHT, H_true_fwd);
console.log(`True params score: ${scoreTrue.toFixed(4)} in ${(performance.now() - t0).toFixed(2)}ms`);

for (let dRot of [-10, -5, 0, 5, 10]) {
    const candQuad = computeQuad(WIDTH, HEIGHT, { ...trueGeom, rotDeg: trueGeom.rotDeg + dRot });
    const H_cand_fwd = getPerspectiveTransform(srcQuad, candQuad);
    const score = computeFastCenterSyncScore(cameraFrame, WIDTH, HEIGHT, H_cand_fwd);
    console.log(`  dRot = ${dRot >= 0 ? '+' : ''}${dRot}° -> score = ${score.toFixed(4)}`);
}
