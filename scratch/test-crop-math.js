// scratch/test-crop-math.js
// Verification of multi-region spatial interleaving and crop search

import {
    SYNC_WORD,
    PAYLOAD_VERSION,
    TOTAL_PAYLOAD_BITS,
    computeCRC16,
    encodePayloadToBits,
    decodeBitsToPayload
} from '../src/utils/forensicWatermark.js';

const GRID_COLS = 12;
const GRID_ROWS = 12;
const CHIP_BLOCK_SIZE = 4;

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

// Verify all permutations are valid bijections
REGION_PERMUTATIONS.forEach((perm, r) => {
    const seen = new Set(perm);
    if (seen.size !== 144) {
        throw new Error(`Permutation ${r} is not a bijection: size = ${seen.size}`);
    }
});

console.log('✓ All 5 region permutations verified as strict 144-element bijections.');

function createPRNG(seed) {
    let state = seed >>> 0;
    return function () {
        state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
        return state / 4294967296;
    };
}

function generateCellChip(cellIndex, width, height, regionIndex = 0) {
    const chip = new Int8Array(width * height);
    const prng = createPRNG((regionIndex * 10007 + cellIndex * 7919 + 104729) >>> 0);

    const blockCols = Math.ceil(width / CHIP_BLOCK_SIZE);
    const blockRows = Math.ceil(height / CHIP_BLOCK_SIZE);
    const totalBlocks = blockCols * blockRows;

    const blockPolarities = new Int8Array(totalBlocks);
    for (let i = 0; i < totalBlocks; i++) {
        blockPolarities[i] = prng() > 0.5 ? 1 : -1;
    }

    let sum = 0;
    for (let i = 0; i < totalBlocks; i++) sum += blockPolarities[i];
    for (let i = 0; i < totalBlocks && sum !== 0; i++) {
        if (sum > 0 && blockPolarities[i] === 1) {
            blockPolarities[i] = -1;
            sum -= 2;
        } else if (sum < 0 && blockPolarities[i] === -1) {
            blockPolarities[i] = 1;
            sum += 2;
        }
    }

    for (let y = 0; y < height; y++) {
        const by = Math.floor(y / CHIP_BLOCK_SIZE);
        for (let x = 0; x < width; x++) {
            const bx = Math.floor(x / CHIP_BLOCK_SIZE);
            chip[y * width + x] = blockPolarities[by * blockCols + bx];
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

        // In overlap (Center region), apply 0.707 scaling for uniform variance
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

                        // Check if in center overlap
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

function extractFromCrop(croppedRgba, croppedW, croppedH, cropWindow) {
    // 1. High-pass filter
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

    // 2. Accumulate scores per bit across surviving regions
    const bitScores = new Float64Array(TOTAL_PAYLOAD_BITS);
    const bitCounts = new Uint16Array(TOTAL_PAYLOAD_BITS);

    const winW = cropWindow.x1 - cropWindow.x0;
    const winH = cropWindow.y1 - cropWindow.y0;

    for (let r = 0; r < SPATIAL_REGIONS.length; r++) {
        const reg = SPATIAL_REGIONS[r];
        const perm = REGION_PERMUTATIONS[r];

        for (let gy = 0; gy < GRID_ROWS; gy++) {
            const normY0 = reg.y0 + gy * (reg.y1 - reg.y0) / GRID_ROWS;
            const normY1 = reg.y0 + (gy + 1) * (reg.y1 - reg.y0) / GRID_ROWS;

            const cv0 = (normY0 - cropWindow.y0) / winH;
            const cv1 = (normY1 - cropWindow.y0) / winH;

            // Check if cell is within cropped bounds
            if (cv0 < -0.01 || cv1 > 1.01) continue;

            const py0 = Math.max(0, Math.floor(cv0 * croppedH));
            const py1 = Math.min(croppedH, Math.floor(cv1 * croppedH));
            const cH = py1 - py0;
            if (cH < 4) continue;

            for (let gx = 0; gx < GRID_COLS; gx++) {
                const normX0 = reg.x0 + gx * (reg.x1 - reg.x0) / GRID_COLS;
                const normX1 = reg.x0 + (gx + 1) * (reg.x1 - reg.x0) / GRID_COLS;

                const cu0 = (normX0 - cropWindow.x0) / winW;
                const cu1 = (normX1 - cropWindow.x0) / winW;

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
        bits: recoveredBits,
        payload: decodeBitsToPayload(recoveredBits),
        minHitCount: Math.min(...bitCounts),
        maxHitCount: Math.max(...bitCounts)
    };
}

// Test Crop Scenarios
const testCopyId = 'vf-7xK9mP2qR4vL8tWs';
const origBits = encodePayloadToBits(testCopyId);

const W = 1280, H = 720;
const masterFrame = new Uint8ClampedArray(W * H * 4);
masterFrame.fill(128); // medium gray host
modulateMultiRegion(masterFrame, W, H, origBits, 2);

console.log('\nTesting Multi-Region Crop Recovery:');

const scenarios = [
    { name: '1. Clean Frame', crop: { x0: 0, x1: 1, y0: 0, y1: 1 } },
    { name: '2. 10% Center Crop', crop: { x0: 0.05, x1: 0.95, y0: 0.05, y1: 0.95 } },
    { name: '3. 15% Center Crop', crop: { x0: 0.075, x1: 0.925, y0: 0.075, y1: 0.925 } },
    { name: '4. 20% Center Crop', crop: { x0: 0.10, x1: 0.90, y0: 0.10, y1: 0.90 } },
    { name: '5. 25% Center Crop', crop: { x0: 0.125, x1: 0.875, y0: 0.125, y1: 0.875 } },
    { name: '6. 20% Left Crop', crop: { x0: 0.20, x1: 1.0, y0: 0.0, y1: 1.0 } },
    { name: '7. 20% Right Crop', crop: { x0: 0.0, x1: 0.80, y0: 0.0, y1: 1.0 } },
    { name: '8. 20% Top Crop', crop: { x0: 0.0, x1: 1.0, y0: 0.20, y1: 1.0 } },
    { name: '9. 20% Bottom Crop', crop: { x0: 0.0, x1: 1.0, y0: 0.0, y1: 0.80 } },
    { name: '10. Asymmetric Crop (15% Left, 10% Top)', crop: { x0: 0.15, x1: 1.0, y0: 0.10, y1: 1.0 } }
];

for (const sc of scenarios) {
    const x0 = Math.floor(sc.crop.x0 * W);
    const x1 = Math.floor(sc.crop.x1 * W);
    const y0 = Math.floor(sc.crop.y0 * H);
    const y1 = Math.floor(sc.crop.y1 * H);
    const cW = x1 - x0;
    const cH = y1 - y0;

    const croppedRgba = new Uint8ClampedArray(cW * cH * 4);
    for (let y = 0; y < cH; y++) {
        const srcRow = (y0 + y) * W * 4;
        const dstRow = y * cW * 4;
        for (let x = 0; x < cW; x++) {
            const sp = srcRow + (x0 + x) * 4;
            const dp = dstRow + x * 4;
            croppedRgba[dp] = masterFrame[sp];
            croppedRgba[dp + 1] = masterFrame[sp + 1];
            croppedRgba[dp + 2] = masterFrame[sp + 2];
            croppedRgba[dp + 3] = masterFrame[sp + 3];
        }
    }

    const res = extractFromCrop(croppedRgba, cW, cH, sc.crop);
    const pass = res.payload.valid && res.payload.copyId === testCopyId;
    console.log(`   ${sc.name.padEnd(40)}: ${pass ? 'PASS' : 'FAIL'} (hits: min ${res.minHitCount}, max ${res.maxHitCount})`);
    if (!pass && sc.name.includes('Clean')) {
        let diffs = 0;
        for (let i = 0; i < 144; i++) {
            if (res.bits[i] !== origBits[i]) diffs++;
        }
        console.log(`     Clean Frame bit errors: ${diffs} / 144, error: ${res.payload.error}`);
    }
}
