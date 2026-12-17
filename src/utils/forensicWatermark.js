// src/utils/forensicWatermark.js
// ─────────────────────────────────────────────────────────────────────────────
// VERIFY FLUX FORENSIC WATERMARK COMPOSITOR (Production Module - Architecture B)
//
// Operates as the real-time visible playback surface over decrypted MSE video.
// Injects an imperceptible, spatially redundant Direct-Sequence Spread-Spectrum (DSSS)
// watermark carrying the session's unique Copy ID into the displayed canvas frames.
//
// Step 1: Crop Resilience & Spatial Redundancy Architecture:
//   • Payload: 144 bits (16-bit SYNC 0xB44B, 8-bit VERSION 0x01, 96-bit Copy ID,
//     16-bit CRC-16-CCITT, 8-bit PADDING).
//   • Multi-Region Quincunx Topology: 5 spatial regions (TL, TR, BL, BR, Center).
//   • Spatial Interleaving: Coprime bijection permutations distribute complementary
//     codeword bits across regions, preventing local crop attacks from destroying any bit.
//   • Center Anchor: The central region ([0.25, 0.75] x [0.25, 0.75]) survives ANY
//     single-edge, corner, or center crop up to 25%.
//   • Scale-Invariant Modulation: Fixed 12x8 block lattice per cell maintains PRNG
//     synchronization under arbitrary downscaling, upscaling, or resize-after-crop.
//   • Blind Crop Search: Sub-millisecond SYNC correlation pinpoints crop boundaries
//     (clean, center 10-25%, left/right/top/bottom, asymmetric).
//   • Attribution Separation: Encodes ONLY opaque Copy ID (zero DRM keys or session secrets).
// ─────────────────────────────────────────────────────────────────────────────

export const SYNC_WORD = 0xB44B;
export const PAYLOAD_VERSION = 0x01;
export const TOTAL_PAYLOAD_BITS = 144;
export const GRID_COLS = 12;
export const GRID_ROWS = 12;
export const CHIP_BLOCK_SIZE = 4;

// Fixed block lattice per cell for scale invariance across resolutions & resizes
export const CELL_BLOCKS_X = 12;
export const CELL_BLOCKS_Y = 8;
export const TOTAL_CELL_BLOCKS = CELL_BLOCKS_X * CELL_BLOCKS_Y;

export const STRENGTH_PRESETS = Object.freeze({
    '0': 0,
    'low': 2,      // ~0.8% luminance modulation (stealth production default)
    'medium': 5,   // ~2.0% luminance modulation (standard forensic resilience)
    'high': 10     // ~4.0% luminance modulation (maximum resilience)
});

export const NUM_REGIONS = 5;
export const SPATIAL_REGIONS = Object.freeze([
    { x0: 0.0,  x1: 0.5,  y0: 0.0,  y1: 0.5,  name: 'TL' },
    { x0: 0.5,  x1: 1.0,  y0: 0.0,  y1: 0.5,  name: 'TR' },
    { x0: 0.0,  x1: 0.5,  y0: 0.5,  y1: 1.0,  name: 'BL' },
    { x0: 0.5,  x1: 1.0,  y0: 0.5,  y1: 1.0,  name: 'BR' },
    { x0: 0.25, x1: 0.75, y0: 0.25, y1: 0.75, name: 'Center' }
]);

// 5 coprime stride mappings to guarantee complementary bit dispersion
const REGION_COPRIMES = [
    { mult: 1,   offset: 0 },
    { mult: 37,  offset: 13 },
    { mult: 73,  offset: 47 },
    { mult: 109, offset: 89 },
    { mult: 53,  offset: 29 }
];

export const REGION_PERMUTATIONS = REGION_COPRIMES.map(({ mult, offset }) => {
    const perm = new Uint8Array(TOTAL_PAYLOAD_BITS);
    for (let c = 0; c < TOTAL_PAYLOAD_BITS; c++) {
        perm[c] = (c * mult + offset) % TOTAL_PAYLOAD_BITS;
    }
    return perm;
});

export const INVERSE_PERMUTATIONS = REGION_PERMUTATIONS.map((perm) => {
    const inv = new Uint8Array(TOTAL_PAYLOAD_BITS);
    for (let c = 0; c < TOTAL_PAYLOAD_BITS; c++) {
        inv[perm[c]] = c;
    }
    return inv;
});

// Precomputed 16-bit SYNC pattern
export const SYNC_BITS = new Uint8Array(16);
for (let b = 0; b < 16; b++) {
    SYNC_BITS[b] = (SYNC_WORD >> (15 - b)) & 1;
}

// Standard crop hypotheses for blind spatial search
export const CROP_HYPOTHESES = Object.freeze([
    { name: 'clean',         x0: 0.0,   x1: 1.0,   y0: 0.0,   y1: 1.0 },
    { name: 'center_5',      x0: 0.025, x1: 0.975, y0: 0.025, y1: 0.975 },
    { name: 'center_10',     x0: 0.05,  x1: 0.95,  y0: 0.05,  y1: 0.95 },
    { name: 'center_15',     x0: 0.075, x1: 0.925, y0: 0.075, y1: 0.925 },
    { name: 'center_20',     x0: 0.10,  x1: 0.90,  y0: 0.10,  y1: 0.90 },
    { name: 'center_25',     x0: 0.125, x1: 0.875, y0: 0.125, y1: 0.875 },
    { name: 'left_10',       x0: 0.10,  x1: 1.0,   y0: 0.0,   y1: 1.0 },
    { name: 'left_15',       x0: 0.15,  x1: 1.0,   y0: 0.0,   y1: 1.0 },
    { name: 'left_20',       x0: 0.20,  x1: 1.0,   y0: 0.0,   y1: 1.0 },
    { name: 'left_25',       x0: 0.25,  x1: 1.0,   y0: 0.0,   y1: 1.0 },
    { name: 'right_10',      x0: 0.0,   x1: 0.90,  y0: 0.0,   y1: 1.0 },
    { name: 'right_15',      x0: 0.0,   x1: 0.85,  y0: 0.0,   y1: 1.0 },
    { name: 'right_20',      x0: 0.0,   x1: 0.80,  y0: 0.0,   y1: 1.0 },
    { name: 'right_25',      x0: 0.0,   x1: 0.75,  y0: 0.0,   y1: 1.0 },
    { name: 'top_10',        x0: 0.0,   x1: 1.0,   y0: 0.10,  y1: 1.0 },
    { name: 'top_15',        x0: 0.0,   x1: 1.0,   y0: 0.15,  y1: 1.0 },
    { name: 'top_20',        x0: 0.0,   x1: 1.0,   y0: 0.20,  y1: 1.0 },
    { name: 'top_25',        x0: 0.0,   x1: 1.0,   y0: 0.25,  y1: 1.0 },
    { name: 'bottom_10',     x0: 0.0,   x1: 1.0,   y0: 0.0,   y1: 0.90 },
    { name: 'bottom_15',     x0: 0.0,   x1: 1.0,   y0: 0.0,   y1: 0.85 },
    { name: 'bottom_20',     x0: 0.0,   x1: 1.0,   y0: 0.0,   y1: 0.80 },
    { name: 'bottom_25',     x0: 0.0,   x1: 1.0,   y0: 0.0,   y1: 0.75 },
    { name: 'asym_tl_15_10', x0: 0.15,  x1: 1.0,   y0: 0.10,  y1: 1.0 },
    { name: 'asym_tr_15_10', x0: 0.0,   x1: 0.85,  y0: 0.10,  y1: 1.0 },
    { name: 'asym_bl_15_10', x0: 0.15,  x1: 1.0,   y0: 0.0,   y1: 0.90 },
    { name: 'asym_br_15_10', x0: 0.0,   x1: 0.85,  y0: 0.0,   y1: 0.90 }
]);

/**
 * Standard CRC-16-CCITT (polynomial 0x1021, init 0xFFFF).
 */
export function computeCRC16(dataBytes) {
    let crc = 0xFFFF;
    for (let i = 0; i < dataBytes.length; i++) {
        crc ^= (dataBytes[i] << 8);
        for (let j = 0; j < 8; j++) {
            if (crc & 0x8000) {
                crc = ((crc << 1) ^ 0x1021) & 0xFFFF;
            } else {
                crc = (crc << 1) & 0xFFFF;
            }
        }
    }
    return crc;
}

/**
 * Converts a base64url Copy ID string to 12 raw bytes (96 bits).
 */
export function copyIdToBytes(copyId) {
    let raw = copyId.startsWith('vf-') ? copyId.slice(3) : copyId;
    if (raw.length !== 16) {
        throw new Error(`Invalid Copy ID length: expected 16 base64url characters, got ${raw.length}`);
    }

    let b64 = raw.replace(/-/g, '+').replace(/_/g, '/');
    while (b64.length % 4 !== 0) b64 += '=';

    if (typeof Buffer !== 'undefined') {
        return new Uint8Array(Buffer.from(b64, 'base64'));
    } else {
        const bin = atob(b64);
        const out = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
        return out;
    }
}

/**
 * Converts 12 raw bytes back into 'vf-' formatted Copy ID.
 */
export function bytesToCopyId(bytes) {
    if (bytes.length !== 12) {
        throw new Error(`Expected 12 bytes for Copy ID, got ${bytes.length}`);
    }

    let b64;
    if (typeof Buffer !== 'undefined') {
        b64 = Buffer.from(bytes).toString('base64');
    } else {
        let binary = '';
        for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
        b64 = btoa(binary);
    }

    const raw = b64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    return `vf-${raw}`;
}

/**
 * Encodes a Copy ID string into a 144-element binary bit array [0 or 1].
 */
export function encodePayloadToBits(copyId) {
    let copyBytes;
    try {
        copyBytes = copyIdToBytes(copyId);
    } catch (e) {
        copyBytes = new Uint8Array(12);
    }

    const crcInput = new Uint8Array(1 + copyBytes.length);
    crcInput[0] = PAYLOAD_VERSION;
    crcInput.set(copyBytes, 1);

    const crc16 = computeCRC16(crcInput);

    const payload = new Uint8Array(18);
    payload[0] = (SYNC_WORD >> 8) & 0xFF;
    payload[1] = SYNC_WORD & 0xFF;
    payload[2] = PAYLOAD_VERSION;
    payload.set(copyBytes, 3);
    payload[15] = (crc16 >> 8) & 0xFF;
    payload[16] = crc16 & 0xFF;
    payload[17] = 0x00;

    const bits = new Uint8Array(TOTAL_PAYLOAD_BITS);
    let bitIdx = 0;
    for (let i = 0; i < payload.length; i++) {
        const byte = payload[i];
        for (let b = 7; b >= 0; b--) {
            bits[bitIdx++] = (byte >> b) & 1;
        }
    }

    return bits;
}

/**
 * Decodes a 144-element bit array back into a validated Copy ID.
 */
export function decodeBitsToPayload(bits) {
    if (bits.length !== TOTAL_PAYLOAD_BITS) {
        return { valid: false, error: `Invalid bit length: expected ${TOTAL_PAYLOAD_BITS}, got ${bits.length}` };
    }

    const bytes = new Uint8Array(18);
    for (let i = 0; i < 18; i++) {
        let byte = 0;
        for (let b = 0; b < 8; b++) {
            const bit = bits[i * 8 + b] >= 0.5 ? 1 : 0;
            byte = (byte << 1) | bit;
        }
        bytes[i] = byte;
    }

    const syncReceived = (bytes[0] << 8) | bytes[1];
    const syncMatch = syncReceived === SYNC_WORD;
    const version = bytes[2];

    const copyBytes = bytes.slice(3, 15);
    const crcReceived = (bytes[15] << 8) | bytes[16];

    const crcInput = new Uint8Array(1 + copyBytes.length);
    crcInput[0] = version;
    crcInput.set(copyBytes, 1);

    const crcCalculated = computeCRC16(crcInput);
    const crcMatch = crcReceived === crcCalculated;

    let copyId = null;
    try {
        copyId = bytesToCopyId(copyBytes);
    } catch (e) {
        return { valid: false, syncMatch, crcMatch, error: 'Failed to format Copy ID' };
    }

    const valid = syncMatch && crcMatch && (version === PAYLOAD_VERSION);
    let error = null;
    if (!valid) {
        if (!syncMatch) error = 'SYNC mismatch';
        else if (!crcMatch) error = 'CRC-16 mismatch';
        else if (version !== PAYLOAD_VERSION) error = 'Version mismatch';
    }

    return {
        valid,
        copyId,
        syncMatch,
        crcMatch,
        version,
        error
    };
}

/**
 * Deterministic pseudo-random generator.
 */
function createPRNG(seed) {
    let state = seed >>> 0;
    return function () {
        state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
        return state / 4294967296;
    };
}

/**
 * Generates a 2D zero-mean chip matrix for a cell of size (w, h).
 * Uses a fixed 12x8 block lattice to guarantee resolution- and resize-invariance.
 */
export function generateCellChip(cellIndex, width, height, regionIndex = 0) {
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

/**
 * Modulates multi-region interleaved watermark bits into an RGBA pixel buffer.
 */
export function modulateWatermark(rgba, width, height, bits, strength = 2) {
    const alpha = typeof strength === 'string' ? (STRENGTH_PRESETS[strength] ?? 2) : strength;
    if (alpha <= 0) return;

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

                        // Maintain uniform noise variance across overlapping central region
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

/**
 * Computes high-pass filtered luminance residual R.
 */
function computeHighPassResidual(rgba, width, height) {
    const Y = new Float32Array(width * height);
    for (let i = 0, p = 0; i < Y.length; i++, p += 4) {
        Y[i] = 0.299 * rgba[p] + 0.587 * rgba[p + 1] + 0.114 * rgba[p + 2];
    }

    const R = new Float32Array(width * height);
    const K = 2; // 5x5 spatial window

    for (let y = 0; y < height; y++) {
        const yMin = Math.max(0, y - K);
        const yMax = Math.min(height - 1, y + K);
        for (let x = 0; x < width; x++) {
            const xMin = Math.max(0, x - K);
            const xMax = Math.min(width - 1, x + K);
            let sum = 0, count = 0;
            for (let ky = yMin; ky <= yMax; ky++) {
                const rowOffset = ky * width;
                for (let kx = xMin; kx <= xMax; kx++) {
                    sum += Y[rowOffset + kx];
                    count++;
                }
            }
            R[y * width + x] = Y[y * width + x] - (sum / count);
        }
    }

    return R;
}

/**
 * Extracts correlation evidence for all 144 bits from surviving spatial regions.
 */
export function extractMultiRegionCorrelations(rgba, width, height, cropWindow = { x0: 0, x1: 1, y0: 0, y1: 1 }, residual = null) {
    const R = residual || computeHighPassResidual(rgba, width, height);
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
            if (cv0 < -0.01 || cv1 > 1.01) continue;

            const py0 = Math.max(0, Math.floor(cv0 * height));
            const py1 = Math.min(height, Math.floor(cv1 * height));
            const cH = py1 - py0;
            if (cH < 4) continue;

            for (let gx = 0; gx < GRID_COLS; gx++) {
                const normX0 = reg.x0 + gx * (reg.x1 - reg.x0) / GRID_COLS;
                const normX1 = reg.x0 + (gx + 1) * (reg.x1 - reg.x0) / GRID_COLS;

                const cu0 = (normX0 - cropWindow.x0) / winW;
                const cu1 = (normX1 - cropWindow.x0) / winW;
                if (cu0 < -0.01 || cu1 > 1.01) continue;

                const px0 = Math.max(0, Math.floor(cu0 * width));
                const px1 = Math.min(width, Math.floor(cu1 * width));
                const cW = px1 - px0;
                if (cW < 4) continue;

                const cellIdx = gy * GRID_COLS + gx;
                const bitIdx = perm[cellIdx];

                const chip = generateCellChip(cellIdx, cW, cH, r);
                let cellScore = 0;
                for (let cy = 0; cy < cH; cy++) {
                    const rRow = (py0 + cy) * width;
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

    // Normalize accumulated bit scores by regional hit count
    for (let i = 0; i < TOTAL_PAYLOAD_BITS; i++) {
        if (bitCounts[i] > 1) {
            bitScores[i] /= bitCounts[i];
        }
    }

    return { bitScores, bitCounts, residual: R };
}

/**
 * Searches across candidate crop hypotheses using the 16-bit SYNC word correlation.
 */
export function findBestCropHypothesis(rgba, width, height, hypotheses = CROP_HYPOTHESES, residual = null) {
    const R = residual || computeHighPassResidual(rgba, width, height);

    let bestHypothesis = hypotheses[0];
    let bestSyncScore = -Infinity;

    for (const hyp of hypotheses) {
        let hypSyncScore = 0;
        let syncCellsSampled = 0;
        const winW = hyp.x1 - hyp.x0;
        const winH = hyp.y1 - hyp.y0;

        for (let r = 0; r < SPATIAL_REGIONS.length; r++) {
            const reg = SPATIAL_REGIONS[r];
            const perm = REGION_PERMUTATIONS[r];

            for (let c = 0; c < TOTAL_PAYLOAD_BITS; c++) {
                const bitIdx = perm[c];
                if (bitIdx >= 16) continue; // Only evaluate SYNC word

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

                const px0 = Math.max(0, Math.floor(cu0 * width));
                const px1 = Math.min(width, Math.floor(cu1 * width));
                const py0 = Math.max(0, Math.floor(cv0 * height));
                const py1 = Math.min(height, Math.floor(cv1 * height));
                const cW = px1 - px0;
                const cH = py1 - py0;
                if (cW < 4 || cH < 4) continue;

                const chip = generateCellChip(c, cW, cH, r);
                let cellScore = 0;
                for (let cy = 0; cy < cH; cy++) {
                    const rRow = (py0 + cy) * width;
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

    return { bestHypothesis, bestSyncScore, residual: R };
}

/**
 * Legacy API support for clean single-frame extraction.
 */
export function extractCellCorrelations(rgba, width, height) {
    const { bitScores } = extractMultiRegionCorrelations(rgba, width, height, { x0: 0, x1: 1, y0: 0, y1: 1 });
    return bitScores;
}

/**
 * Multi-frame temporal accumulation + soft-decision error correction extractor.
 * Accumulates soft DSSS correlations across N sampled video frames to survive
 * H.264/VP8/VP9 re-encoding, scaling, and browser screen recording.
 */
export function extractWatermarkFromFrames(frames, {
    hypotheses = CROP_HYPOTHESES,
    allowSingleBitCorrection = true,
    minSyncScoreForCorrection = 0.08
} = {}) {
    if (!Array.isArray(frames) || frames.length === 0) {
        return {
            detected: false,
            status: 'not_found',
            recoveredCopyId: null,
            confidence: 0,
            syncMatch: false,
            crcMatch: false,
            errorCorrectedBits: 0,
            framesAnalyzed: 0,
            bestHypothesis: null,
            error: 'No frames provided'
        };
    }

    const accumulatedScores = new Float64Array(TOTAL_PAYLOAD_BITS);
    let bestHyp = hypotheses[0];
    let bestSyncScore = -Infinity;

    for (let i = 0; i < frames.length; i++) {
        const frame = frames[i];
        if (!frame || !frame.rgba || !frame.width || !frame.height) continue;

        let hypToUse = bestHyp;
        let residual = null;

        if (i === 0) {
            const search = findBestCropHypothesis(frame.rgba, frame.width, frame.height, hypotheses);
            bestHyp = search.bestHypothesis;
            bestSyncScore = search.bestSyncScore;
            residual = search.residual;
            hypToUse = bestHyp;
        }

        const { bitScores } = extractMultiRegionCorrelations(
            frame.rgba,
            frame.width,
            frame.height,
            hypToUse,
            residual
        );

        for (let b = 0; b < TOTAL_PAYLOAD_BITS; b++) {
            accumulatedScores[b] += bitScores[b];
        }
    }

    const avgScores = new Float64Array(TOTAL_PAYLOAD_BITS);
    const bits = new Uint8Array(TOTAL_PAYLOAD_BITS);
    let marginSum = 0;
    for (let b = 0; b < TOTAL_PAYLOAD_BITS; b++) {
        avgScores[b] = accumulatedScores[b] / frames.length;
        bits[b] = avgScores[b] >= 0 ? 1 : 0;
        marginSum += Math.abs(avgScores[b]);
    }
    const meanMargin = marginSum / TOTAL_PAYLOAD_BITS;

    let decoded = decodeBitsToPayload(bits);
    let errorCorrectedBits = 0;

    // Soft-decision Chase-1 error correction on the weakest-margin payload bit
    // only when SYNC already matched above noise floor.
    if (!decoded.valid && allowSingleBitCorrection && decoded.syncMatch && bestSyncScore >= minSyncScoreForCorrection) {
        const ranked = [];
        for (let b = 16; b < TOTAL_PAYLOAD_BITS - 8; b++) {
            ranked.push({ idx: b, mag: Math.abs(avgScores[b]) });
        }
        ranked.sort((a, b) => a.mag - b.mag);

        const maxCandidates = Math.min(8, ranked.length);
        for (let k = 0; k < maxCandidates; k++) {
            const candidateBits = new Uint8Array(bits);
            const flipIdx = ranked[k].idx;
            candidateBits[flipIdx] = candidateBits[flipIdx] === 1 ? 0 : 1;
            const attempt = decodeBitsToPayload(candidateBits);
            if (attempt.valid) {
                decoded = attempt;
                errorCorrectedBits = 1;
                break;
            }
        }
    }

    const rawConfidence = Math.min(1, Math.max(0, meanMargin / 0.35));
    const confidence = decoded.valid
        ? Number(Math.max(0.5, rawConfidence).toFixed(3))
        : Number((decoded.syncMatch ? Math.min(0.49, rawConfidence) : 0).toFixed(3));

    return {
        detected: Boolean(decoded.valid),
        status: decoded.valid ? 'recovered' : (decoded.syncMatch ? 'partial_recovery' : 'not_found'),
        recoveredCopyId: decoded.valid ? decoded.copyId : null,
        confidence,
        syncMatch: Boolean(decoded.syncMatch),
        crcMatch: Boolean(decoded.crcMatch),
        errorCorrectedBits,
        framesAnalyzed: frames.length,
        bestHypothesis: bestHyp ? bestHyp.name : null,
        error: decoded.error || null
    };
}

/**
 * Creates the production forensic watermark compositor instance for the player.
 */
export function createForensicWatermark({
    videoElement,
    canvasElement,
    copyId = 'vf-unassigned',
    strength = 'low',
    enabled = true,
    onPerformanceMetrics = null
} = {}) {
    let currentCopyId = copyId;
    let currentStrength = strength;
    let isEnabled = enabled;
    let payloadBits = encodePayloadToBits(currentCopyId);

    let isRunning = false;
    let isPaused = true;
    let destroyed = false;
    let callbackHandle = null;

    let ctx = null;
    if (canvasElement && typeof canvasElement.getContext === 'function') {
        ctx = canvasElement.getContext('2d', { willReadFrequently: true });
    }

    let frameCount = 0;
    let totalFrameTime = 0;
    let fpsWindow = [];
    let currentFps = 0;

    function updateDimensions() {
        if (!videoElement || !canvasElement) return;
        const vW = videoElement.videoWidth;
        const vH = videoElement.videoHeight;
        if (vW > 0 && vH > 0 && (canvasElement.width !== vW || canvasElement.height !== vH)) {
            canvasElement.width = vW;
            canvasElement.height = vH;
        }
    }

    function render() {
        if (destroyed || !isRunning || !ctx || !videoElement || !canvasElement) return;

        updateDimensions();
        const width = canvasElement.width || 640;
        const height = canvasElement.height || 360;

        const start = (typeof performance !== 'undefined' ? performance.now() : Date.now());

        ctx.drawImage(videoElement, 0, 0, width, height);

        if (isEnabled) {
            const alpha = typeof currentStrength === 'string'
                ? (STRENGTH_PRESETS[currentStrength] ?? 2)
                : currentStrength;

            if (alpha > 0) {
                const imgData = ctx.getImageData(0, 0, width, height);
                modulateWatermark(imgData.data, width, height, payloadBits, alpha);
                ctx.putImageData(imgData, 0, 0);
            }
        }

        const end = (typeof performance !== 'undefined' ? performance.now() : Date.now());
        const frameTime = end - start;

        frameCount++;
        totalFrameTime += frameTime;

        fpsWindow.push(end);
        while (fpsWindow.length > 0 && fpsWindow[0] < end - 1000) {
            fpsWindow.shift();
        }
        currentFps = fpsWindow.length;

        if (typeof onPerformanceMetrics === 'function' && frameCount % 30 === 0) {
            try {
                onPerformanceMetrics({
                    fps: currentFps,
                    avgFrameTimeMs: Math.round((totalFrameTime / frameCount) * 100) / 100,
                    lastFrameTimeMs: Math.round(frameTime * 100) / 100,
                    totalFrames: frameCount
                });
            } catch (e) {}
        }
    }

    function scheduleFrame() {
        if (destroyed || !isRunning || isPaused) return;

        if (typeof videoElement.requestVideoFrameCallback === 'function') {
            callbackHandle = videoElement.requestVideoFrameCallback(() => {
                render();
                scheduleFrame();
            });
        } else if (typeof requestAnimationFrame === 'function') {
            callbackHandle = requestAnimationFrame(() => {
                render();
                scheduleFrame();
            });
        }
    }

    const onPlaying = () => {
        isPaused = false;
        scheduleFrame();
    };

    const onPause = () => {
        isPaused = true;
    };

    const onSeeked = () => {
        render();
    };

    const onLoadedMetadata = () => {
        updateDimensions();
        render();
    };

    if (videoElement && typeof videoElement.addEventListener === 'function') {
        videoElement.addEventListener('playing', onPlaying);
        videoElement.addEventListener('pause', onPause);
        videoElement.addEventListener('seeked', onSeeked);
        videoElement.addEventListener('loadedmetadata', onLoadedMetadata);
    }

    return {
        start() {
            if (destroyed || isRunning) return;
            isRunning = true;
            isPaused = videoElement ? videoElement.paused : false;
            updateDimensions();
            render();
            if (!isPaused) {
                scheduleFrame();
            }
        },

        pause() {
            isPaused = true;
        },

        resume() {
            if (destroyed || !isRunning) return;
            isPaused = false;
            scheduleFrame();
        },

        blank() {
            if (!ctx || !canvasElement) return;
            ctx.fillStyle = '#000000';
            ctx.fillRect(0, 0, canvasElement.width || 640, canvasElement.height || 360);
        },

        renderFrame() {
            render();
        },

        updateDimensions,

        setCopyId(newCopyId) {
            currentCopyId = newCopyId;
            payloadBits = encodePayloadToBits(newCopyId);
        },

        setStrength(newStrength) {
            currentStrength = newStrength;
        },

        setEnabled(enabledFlag) {
            isEnabled = !!enabledFlag;
        },

        destroy() {
            if (destroyed) return;
            destroyed = true;
            isRunning = false;
            isPaused = true;

            if (videoElement && typeof videoElement.removeEventListener === 'function') {
                videoElement.removeEventListener('playing', onPlaying);
                videoElement.removeEventListener('pause', onPause);
                videoElement.removeEventListener('seeked', onSeeked);
                videoElement.removeEventListener('loadedmetadata', onLoadedMetadata);
            }

            if (typeof cancelAnimationFrame === 'function' && callbackHandle) {
                try { cancelAnimationFrame(callbackHandle); } catch(e) {}
            }

            this.blank();
        },

        getMetrics() {
            return {
                fps: currentFps,
                avgFrameTimeMs: frameCount > 0 ? Math.round((totalFrameTime / frameCount) * 100) / 100 : 0,
                totalFrames: frameCount,
                enabled: isEnabled,
                copyId: currentCopyId,
                strength: currentStrength
            };
        }
    };
}
