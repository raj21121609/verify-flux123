// scratch/test-accumulation.js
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

function addGaussianNoise(rgba, sigma) {
    const out = new Uint8ClampedArray(rgba);
    for (let i = 0; i < out.length; i += 4) {
        // Box-Muller transform
        const u1 = Math.max(1e-10, Math.random());
        const u2 = Math.random();
        const z0 = Math.sqrt(-2.0 * Math.log(u1)) * Math.cos(2.0 * Math.PI * u2);
        const z1 = Math.sqrt(-2.0 * Math.log(u1)) * Math.sin(2.0 * Math.PI * u2);
        out[i] = Math.min(255, Math.max(0, out[i] + z0 * sigma));
        out[i + 1] = Math.min(255, Math.max(0, out[i + 1] + z1 * sigma));
        out[i + 2] = Math.min(255, Math.max(0, out[i + 2] + z0 * sigma));
    }
    return out;
}

function extractBitsFromResidual(R, w, h) {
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
    return { bitAccum, bitCounts };
}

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

const testCopyId = 'vf-7xK9mP2qR4vL8tWs';
const masterFrame = new Uint8ClampedArray(WIDTH * HEIGHT * 4).fill(128);
modulateWatermark(masterFrame, WIDTH, HEIGHT, encodePayloadToBits(testCopyId), 2);

console.log('Testing Multi-Frame Accumulation under High Noise (sigma = 35):');
for (let nFrames of [1, 5, 15, 30, 60, 90]) {
    const totalAccum = new Float32Array(TOTAL_PAYLOAD_BITS);
    const totalCounts = new Uint32Array(TOTAL_PAYLOAD_BITS);

    for (let f = 0; f < nFrames; f++) {
        // High noise camera frame
        const noisyFrame = addGaussianNoise(masterFrame, 35);
        const R = computeResidual(noisyFrame, WIDTH, HEIGHT);
        const { bitAccum, bitCounts } = extractBitsFromResidual(R, WIDTH, HEIGHT);
        for (let b = 0; b < TOTAL_PAYLOAD_BITS; b++) {
            totalAccum[b] += bitAccum[b];
            totalCounts[b] += bitCounts[b];
        }
    }

    const recBits = new Uint8Array(TOTAL_PAYLOAD_BITS);
    let confidenceSum = 0;
    for (let b = 0; b < TOTAL_PAYLOAD_BITS; b++) {
        const mean = totalCounts[b] > 0 ? totalAccum[b] / totalCounts[b] : 0;
        recBits[b] = mean > 0 ? 1 : 0;
        confidenceSum += Math.abs(mean);
    }
    const res = decodeBitsToPayload(recBits);
    console.log(`  Frames = ${nFrames.toString().padStart(2)} -> Valid: ${res.valid ? 'YES' : 'NO '} | CopyID: ${res.copyId || 'N/A'} | CRC: ${res.crcMatch ? 'PASS' : 'FAIL'} | AvgMagnitude: ${(confidenceSum / TOTAL_PAYLOAD_BITS).toFixed(4)}`);
}
