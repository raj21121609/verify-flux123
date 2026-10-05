// scratch/test-crop-search.js
// Test blind crop search using 16-bit SYNC word correlation

import {
    SYNC_WORD,
    encodePayloadToBits,
    decodeBitsToPayload
} from '../src/utils/forensicWatermark.js';

const GRID_COLS = 12;
const GRID_ROWS = 12;
const CHIP_BLOCK_SIZE = 4;
const TOTAL_PAYLOAD_BITS = 144;

const SPATIAL_REGIONS = [
    { x0: 0.0,  x1: 0.5,  y0: 0.0,  y1: 0.5,  name: 'TL' },
    { x0: 0.5,  x1: 1.0,  y0: 0.0,  y1: 0.5,  name: 'TR' },
    { x0: 0.0,  x1: 0.5,  y0: 0.5,  y1: 1.0,  name: 'BL' },
    { x0: 0.5,  x1: 1.0,  y0: 0.5,  y1: 1.0,  name: 'BR' },
    { x0: 0.25, x1: 0.75, y0: 0.25, y1: 0.75, name: 'Center' }
];

const REGION_COPRIMES = [
    { mult: 1,   offset: 0 },
    { mult: 37,  offset: 13 },
    { mult: 73,  offset: 47 },
    { mult: 109, offset: 89 },
    { mult: 53,  offset: 29 }
];

const REGION_PERMUTATIONS = REGION_COPRIMES.map(({ mult, offset }) => {
    const perm = new Uint8Array(TOTAL_PAYLOAD_BITS);
    for (let c = 0; c < TOTAL_PAYLOAD_BITS; c++) {
        perm[c] = (c * mult + offset) % TOTAL_PAYLOAD_BITS;
    }
    return perm;
});

// Precompute the SYNC bits (first 16 bits of payload from SYNC_WORD = 0xB44B)
const SYNC_BITS = new Uint8Array(16);
for (let b = 0; b < 16; b++) {
    SYNC_BITS[b] = (SYNC_WORD >> (15 - b)) & 1;
}

// Precompute candidate crop hypotheses
const CROP_HYPOTHESES = [
    { name: 'clean',       x0: 0.0,   x1: 1.0,   y0: 0.0,   y1: 1.0 },
    { name: 'center_5',    x0: 0.025, x1: 0.975, y0: 0.025, y1: 0.975 },
    { name: 'center_10',   x0: 0.05,  x1: 0.95,  y0: 0.05,  y1: 0.95 },
    { name: 'center_15',   x0: 0.075, x1: 0.925, y0: 0.075, y1: 0.925 },
    { name: 'center_20',   x0: 0.10,  x1: 0.90,  y0: 0.10,  y1: 0.90 },
    { name: 'center_25',   x0: 0.125, x1: 0.875, y0: 0.125, y1: 0.875 },
    { name: 'left_10',     x0: 0.10,  x1: 1.0,   y0: 0.0,   y1: 1.0 },
    { name: 'left_15',     x0: 0.15,  x1: 1.0,   y0: 0.0,   y1: 1.0 },
    { name: 'left_20',     x0: 0.20,  x1: 1.0,   y0: 0.0,   y1: 1.0 },
    { name: 'left_25',     x0: 0.25,  x1: 1.0,   y0: 0.0,   y1: 1.0 },
    { name: 'right_10',    x0: 0.0,   x1: 0.90,  y0: 0.0,   y1: 1.0 },
    { name: 'right_15',    x0: 0.0,   x1: 0.85,  y0: 0.0,   y1: 1.0 },
    { name: 'right_20',    x0: 0.0,   x1: 0.80,  y0: 0.0,   y1: 1.0 },
    { name: 'right_25',    x0: 0.0,   x1: 0.75,  y0: 0.0,   y1: 1.0 },
    { name: 'top_10',      x0: 0.0,   x1: 1.0,   y0: 0.10,  y1: 1.0 },
    { name: 'top_15',      x0: 0.0,   x1: 1.0,   y0: 0.15,  y1: 1.0 },
    { name: 'top_20',      x0: 0.0,   x1: 1.0,   y0: 0.20,  y1: 1.0 },
    { name: 'top_25',      x0: 0.0,   x1: 1.0,   y0: 0.25,  y1: 1.0 },
    { name: 'bottom_10',   x0: 0.0,   x1: 1.0,   y0: 0.0,   y1: 0.90 },
    { name: 'bottom_15',   x0: 0.0,   x1: 1.0,   y0: 0.0,   y1: 0.85 },
    { name: 'bottom_20',   x0: 0.0,   x1: 1.0,   y0: 0.0,   y1: 0.80 },
    { name: 'bottom_25',   x0: 0.0,   x1: 1.0,   y0: 0.0,   y1: 0.75 },
    { name: 'asym_tl_15_10', x0: 0.15, x1: 1.0,  y0: 0.10,  y1: 1.0 },
    { name: 'asym_tr_15_10', x0: 0.0,  x1: 0.85, y0: 0.10,  y1: 1.0 },
    { name: 'asym_bl_15_10', x0: 0.15, x1: 1.0,  y0: 0.0,   y1: 0.90 },
    { name: 'asym_br_15_10', x0: 0.0,  x1: 0.85, y0: 0.0,   y1: 0.90 }
];

function createPRNG(seed) {
    let state = seed >>> 0;
    return function () {
        state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
        return state / 4294967296;
    };
}

const CELL_BLOCKS_X = 12;
const CELL_BLOCKS_Y = 8;
const TOTAL_CELL_BLOCKS = CELL_BLOCKS_X * CELL_BLOCKS_Y;

function generateCellChip(cellIndex, width, height, regionIndex = 0) {
    const chip = new Int8Array(width * height);
    const prng = createPRNG((regionIndex * 10007 + cellIndex * 7919 + 104729) >>> 0);

    const blockPolarities = new Int8Array(TOTAL_CELL_BLOCKS);
    for (let i = 0; i < TOTAL_CELL_BLOCKS; i++) {
        blockPolarities[i] = prng() > 0.5 ? 1 : -1;
    }

    let sum = 0;
    for (let i = 0; i < TOTAL_CELL_BLOCKS; i++) sum += blockPolarities[i];
    for (let i = 0; i < TOTAL_CELL_BLOCKS && sum !== 0; i++) {
        if (sum > 0 && blockPolarities[i] === 1) {
            blockPolarities[i] = -1;
            sum -= 2;
        } else if (sum < 0 && blockPolarities[i] === -1) {
            blockPolarities[i] = 1;
            sum += 2;
        }
    }

    for (let y = 0; y < height; y++) {
        const by = Math.min(CELL_BLOCKS_Y - 1, Math.floor(y * CELL_BLOCKS_Y / height));
        const rowOffset = by * CELL_BLOCKS_X;
        for (let x = 0; x < width; x++) {
            const bx = Math.min(CELL_BLOCKS_X - 1, Math.floor(x * CELL_BLOCKS_X / width));
            chip[y * width + x] = blockPolarities[rowOffset + bx];
        }
    }
    return chip;
}

function modulateMultiRegion(rgba, width, height, bits, alpha = 2) {
    for (let r = 0; r < SPATIAL_REGIONS.length; r++) {
        const reg = SPATIAL_REGIONS[r];
        const perm = REGION_PERMUTATIONS[r];

        const rx0 = Math.floor(reg.x0 * width);
        const rx1 = Math.floor(reg.x1 * width);
        const ry0 = Math.floor(reg.y0 * height);
        const ry1 = Math.floor(reg.y1 * height);
        const rw = rx1 - rx0;
        const rh = ry1 - ry0;

        const cellW = rw / GRID_COLS;
        const cellH = rh / GRID_ROWS;
        const regScale = r === 4 ? 0.707 : 1.0;

        for (let gy = 0; gy < GRID_ROWS; gy++) {
            const cy0 = Math.floor(ry0 + gy * cellH);
            const cy1 = Math.floor(ry0 + (gy + 1) * cellH);
            const cH = cy1 - cy0;

            for (let gx = 0; gx < GRID_COLS; gx++) {
                const cx0 = Math.floor(rx0 + gx * cellW);
                const cx1 = Math.floor(rx0 + (gx + 1) * cellW);
                const cW = cx1 - cx0;

                const cellIdx = gy * GRID_COLS + gx;
                const bit = bits[perm[cellIdx]];
                const bitSign = bit === 1 ? 1 : -1;

                const chip = generateCellChip(cellIdx, cW, cH, r);

                for (let cy = 0; cy < cH; cy++) {
                    const py = cy0 + cy;
                    for (let cx = 0; cx < cW; cx++) {
                        const px = cx0 + cx;
                        const pixelIdx = (py * width + px) * 4;

                        const inCenter = (px >= 0.25 * width && px < 0.75 * width && py >= 0.25 * height && py < 0.75 * height);
                        const pixelScale = (r < 4 && inCenter) ? 0.707 : regScale;

                        const chipVal = chip[cy * cW + cx];
                        const delta = Math.round(alpha * pixelScale * bitSign * chipVal);

                        rgba[pixelIdx]     = Math.max(0, Math.min(255, rgba[pixelIdx]     + delta));
                        rgba[pixelIdx + 1] = Math.max(0, Math.min(255, rgba[pixelIdx + 1] + delta));
                        rgba[pixelIdx + 2] = Math.max(0, Math.min(255, rgba[pixelIdx + 2] + delta));
                    }
                }
            }
        }
    }
}

function blindDecode(croppedRgba, croppedW, croppedH) {
    // 1. High-pass filter once
    const Y = new Float32Array(croppedW * croppedH);
    for (let i = 0, p = 0; i < Y.length; i++, p += 4) {
        Y[i] = 0.299 * croppedRgba[p] + 0.587 * croppedRgba[p + 1] + 0.114 * croppedRgba[p + 2];
    }

    const R = new Float32Array(croppedW * croppedH);
    const K = 2;
    for (let y = 0; y < croppedH; y++) {
        const yMin = Math.max(0, y - K);
        const yMax = Math.min(croppedH - 1, y + K);
        for (let x = 0; x < croppedW; x++) {
            const xMin = Math.max(0, x - K);
            const xMax = Math.min(croppedW - 1, x + K);
            let sum = 0, count = 0;
            for (let ky = yMin; ky <= yMax; ky++) {
                const rowOffset = ky * croppedW;
                for (let kx = xMin; kx <= xMax; kx++) {
                    sum += Y[rowOffset + kx];
                    count++;
                }
            }
            R[y * croppedW + x] = Y[y * croppedW + x] - (sum / count);
        }
    }

    // 2. Search over candidate crop hypotheses using SYNC correlation
    let bestHypothesis = null;
    let bestSyncScore = -Infinity;

    for (const hyp of CROP_HYPOTHESES) {
        let hypSyncScore = 0;
        let syncCellsSampled = 0;
        const winW = hyp.x1 - hyp.x0;
        const winH = hyp.y1 - hyp.y0;

        for (let r = 0; r < SPATIAL_REGIONS.length; r++) {
            const reg = SPATIAL_REGIONS[r];
            const perm = REGION_PERMUTATIONS[r];

            for (let c = 0; c < TOTAL_PAYLOAD_BITS; c++) {
                const bitIdx = perm[c];
                // Only evaluate the 16 SYNC bits during search
                if (bitIdx >= 16) continue;

                const gx = c % GRID_COLS;
                const gy = Math.floor(c / GRID_COLS);

                const normX0 = reg.x0 + gx * (reg.x1 - reg.x0) / GRID_COLS;
                const normX1 = reg.x0 + (gx + 1) * (reg.x1 - reg.x0) / GRID_COLS;
                const normY0 = reg.y0 + gy * (reg.y1 - reg.y0) / GRID_ROWS;
                const normY1 = reg.y0 + (gy + 1) * (reg.y1 - reg.y0) / GRID_ROWS;

                const cu0 = (normX0 - hyp.x0) / winW;
                const cu1 = (normX1 - hyp.x0) / winW;
                const cv0 = (normY0 - hyp.y0) / winH;
                const cv1 = (normY1 - hyp.y0) / winH;

                if (cu0 < -0.01 || cu1 > 1.01 || cv0 < -0.01 || cv1 > 1.01) continue;

                const px0 = Math.max(0, Math.floor(cu0 * croppedW));
                const px1 = Math.min(croppedW, Math.floor(cu1 * croppedW));
                const py0 = Math.max(0, Math.floor(cv0 * croppedH));
                const py1 = Math.min(croppedH, Math.floor(cv1 * croppedH));
                const cW = px1 - px0;
                const cH = py1 - py0;
                if (cW < 4 || cH < 4) continue;

                const chip = generateCellChip(c, cW, cH, r);
                let cellScore = 0;
                for (let cy = 0; cy < cH; cy++) {
                    const rRow = (py0 + cy) * croppedW;
                    const cRow = cy * cW;
                    for (let cx = 0; cx < cW; cx++) {
                        cellScore += R[rRow + (px0 + cx)] * chip[cRow + cx];
                    }
                }
                cellScore /= (cW * cH);

                const syncSign = SYNC_BITS[bitIdx] === 1 ? 1 : -1;
                hypSyncScore += cellScore * syncSign;
                syncCellsSampled++;
            }
        }

        const normSync = syncCellsSampled > 0 ? hypSyncScore / syncCellsSampled : -Infinity;
        if (normSync > bestSyncScore) {
            bestSyncScore = normSync;
            bestHypothesis = hyp;
        }
    }

    // 3. Extract all 144 bits under the best hypothesis
    const winW = bestHypothesis.x1 - bestHypothesis.x0;
    const winH = bestHypothesis.y1 - bestHypothesis.y0;
    const bitScores = new Float64Array(TOTAL_PAYLOAD_BITS);
    const bitCounts = new Uint16Array(TOTAL_PAYLOAD_BITS);

    for (let r = 0; r < SPATIAL_REGIONS.length; r++) {
        const reg = SPATIAL_REGIONS[r];
        const perm = REGION_PERMUTATIONS[r];

        for (let gy = 0; gy < GRID_ROWS; gy++) {
            const normY0 = reg.y0 + gy * (reg.y1 - reg.y0) / GRID_ROWS;
            const normY1 = reg.y0 + (gy + 1) * (reg.y1 - reg.y0) / GRID_ROWS;

            const cv0 = (normY0 - bestHypothesis.y0) / winH;
            const cv1 = (normY1 - bestHypothesis.y0) / winH;
            if (cv0 < -0.01 || cv1 > 1.01) continue;

            const py0 = Math.max(0, Math.floor(cv0 * croppedH));
            const py1 = Math.min(croppedH, Math.floor(cv1 * croppedH));
            const cH = py1 - py0;
            if (cH < 4) continue;

            for (let gx = 0; gx < GRID_COLS; gx++) {
                const normX0 = reg.x0 + gx * (reg.x1 - reg.x0) / GRID_COLS;
                const normX1 = reg.x0 + (gx + 1) * (reg.x1 - reg.x0) / GRID_COLS;

                const cu0 = (normX0 - bestHypothesis.x0) / winW;
                const cu1 = (normX1 - bestHypothesis.x0) / winW;
                if (cu0 < -0.01 || cu1 > 1.01) continue;

                const px0 = Math.max(0, Math.floor(cu0 * croppedW));
                const px1 = Math.min(croppedW, Math.floor(cu1 * croppedW));
                const cW = px1 - px0;
                if (cW < 4) continue;

                const cellIdx = gy * GRID_COLS + gx;
                const bitIdx = perm[cellIdx];

                const chip = generateCellChip(cellIdx, cW, cH, r);
                let cellScore = 0;
                for (let cy = 0; cy < cH; cy++) {
                    const rRow = (py0 + cy) * croppedW;
                    const cRow = cy * cW;
                    for (let cx = 0; cx < cW; cx++) {
                        cellScore += R[rRow + (px0 + cx)] * chip[cRow + cx];
                    }
                }

                bitScores[bitIdx] += cellScore / (cW * cH);
                bitCounts[bitIdx]++;
            }
        }
    }

    const recoveredBits = new Uint8Array(TOTAL_PAYLOAD_BITS);
    for (let i = 0; i < TOTAL_PAYLOAD_BITS; i++) {
        recoveredBits[i] = bitScores[i] > 0 ? 1 : 0;
    }

    return {
        bestHypothesis,
        bestSyncScore,
        payload: decodeBitsToPayload(recoveredBits)
    };
}

const testCopyId = 'vf-7xK9mP2qR4vL8tWs';
const origBits = encodePayloadToBits(testCopyId);

const W = 1280, H = 720;
const masterFrame = new Uint8ClampedArray(W * H * 4);
masterFrame.fill(128);
modulateMultiRegion(masterFrame, W, H, origBits, 2);

console.log('\nTesting Blind Decoder Crop Search (No Prior Crop Knowledge):');

const testCases = [
    { name: 'Clean Frame', crop: { x0: 0, x1: 1, y0: 0, y1: 1 } },
    { name: '10% Center Crop', crop: { x0: 0.05, x1: 0.95, y0: 0.05, y1: 0.95 } },
    { name: '15% Center Crop', crop: { x0: 0.075, x1: 0.925, y0: 0.075, y1: 0.925 } },
    { name: '20% Center Crop', crop: { x0: 0.10, x1: 0.90, y0: 0.10, y1: 0.90 } },
    { name: '25% Center Crop', crop: { x0: 0.125, x1: 0.875, y0: 0.125, y1: 0.875 } },
    { name: '20% Left Crop', crop: { x0: 0.20, x1: 1.0, y0: 0.0, y1: 1.0 } },
    { name: '20% Right Crop', crop: { x0: 0.0, x1: 0.80, y0: 0.0, y1: 1.0 } },
    { name: '20% Top Crop', crop: { x0: 0.0, x1: 1.0, y0: 0.20, y1: 1.0 } },
    { name: '20% Bottom Crop', crop: { x0: 0.0, x1: 1.0, y0: 0.0, y1: 0.80 } },
    { name: 'Asymmetric Crop (15% Left, 10% Top)', crop: { x0: 0.15, x1: 1.0, y0: 0.10, y1: 1.0 } },
    { name: '20% Center Crop + Resize (1280x720)', crop: { x0: 0.10, x1: 0.90, y0: 0.10, y1: 0.90 }, resizeTo: { w: 1280, h: 720 } },
    { name: '20% Center Crop + Resize to 480p', crop: { x0: 0.10, x1: 0.90, y0: 0.10, y1: 0.90 }, resizeTo: { w: 854, h: 480 } },
    { name: 'Unwatermarked Frame (False Pos)', crop: { x0: 0.0, x1: 1.0, y0: 0.0, y1: 1.0 }, unwatermarked: true }
];

for (const tc of testCases) {
    const x0 = Math.floor(tc.crop.x0 * W);
    const x1 = Math.floor(tc.crop.x1 * W);
    const y0 = Math.floor(tc.crop.y0 * H);
    const y1 = Math.floor(tc.crop.y1 * H);
    const cW = x1 - x0;
    const cH = y1 - y0;

    const croppedRgba = new Uint8ClampedArray(cW * cH * 4);
    const source = tc.unwatermarked ? new Uint8ClampedArray(W * H * 4).fill(128) : masterFrame;
    for (let y = 0; y < cH; y++) {
        const srcRow = (y0 + y) * W * 4;
        const dstRow = y * cW * 4;
        for (let x = 0; x < cW; x++) {
            const sp = srcRow + (x0 + x) * 4;
            const dp = dstRow + x * 4;
            croppedRgba[dp] = source[sp];
            croppedRgba[dp + 1] = source[sp + 1];
            croppedRgba[dp + 2] = source[sp + 2];
            croppedRgba[dp + 3] = source[sp + 3];
        }
    }

    let finalRgba = croppedRgba;
    let finalW = cW;
    let finalH = cH;

    if (tc.resizeTo) {
        finalW = tc.resizeTo.w;
        finalH = tc.resizeTo.h;
        finalRgba = new Uint8ClampedArray(finalW * finalH * 4);
        for (let dy = 0; dy < finalH; dy++) {
            const sy = (dy / finalH) * cH;
            const iy = Math.min(cH - 1, Math.floor(sy));
            for (let dx = 0; dx < finalW; dx++) {
                const sx = (dx / finalW) * cW;
                const ix = Math.min(cW - 1, Math.floor(sx));
                const sIdx = (iy * cW + ix) * 4;
                const dIdx = (dy * finalW + dx) * 4;
                finalRgba[dIdx] = croppedRgba[sIdx];
                finalRgba[dIdx + 1] = croppedRgba[sIdx + 1];
                finalRgba[dIdx + 2] = croppedRgba[sIdx + 2];
                finalRgba[dIdx + 3] = croppedRgba[sIdx + 3];
            }
        }
    }

    const t0 = Date.now();
    const result = blindDecode(finalRgba, finalW, finalH);
    const tMs = Date.now() - t0;

    let pass = false;
    if (tc.unwatermarked) {
        // Must REJECT (not detected, crc false)
        pass = !result.payload.valid;
    } else {
        pass = result.payload.valid && result.payload.copyId === testCopyId;
    }
    console.log(`   ${tc.name.padEnd(38)}: ${pass ? 'PASS' : 'FAIL'} | Found: [${result.bestHypothesis.name}] Sync: ${result.bestSyncScore.toFixed(2)} (${tMs}ms)`);
}
