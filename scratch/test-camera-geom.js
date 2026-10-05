// scratch/test-camera-geom.js
// Experimenting with geometric normalization and phone-camera recovery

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

/**
 * Computes 3x3 homography matrix mapping src 4 points to dst 4 points via DLT.
 */
function getPerspectiveTransform(src, dst) {
    // src: [{x,y}, {x,y}, {x,y}, {x,y}] (TL, TR, BL, BR)
    // dst: [{x,y}, {x,y}, {x,y}, {x,y}]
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

    // Solve 8x8 linear system A * h = B using Gaussian elimination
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

    return [
        B[0], B[1], B[2],
        B[3], B[4], B[5],
        B[6], B[7], 1.0
    ];
}

/**
 * Inverts a 3x3 matrix.
 */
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

/**
 * Warps source RGBA image by homography H using bilinear interpolation.
 */
function warpPerspective(srcRgba, srcW, srcH, dstW, dstH, H) {
    const dstRgba = new Uint8ClampedArray(dstW * dstH * 4);
    // H maps dst -> src (inverse mapping)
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
                const ix = Math.floor(sx);
                const iy = Math.floor(sy);
                const fx = sx - ix;
                const fy = sy - iy;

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

/**
 * Applies synthetic camera distortion (perspective, rotation, scale, noise, blur).
 */
function applyCameraDistortion(srcRgba, w, h, { rotDeg = 0, pitchDeg = 0, yawDeg = 0, scale = 1.0, noise = 0, blur = 0 }) {
    const rotRad = (rotDeg * Math.PI) / 180;
    const cosR = Math.cos(rotRad);
    const sinR = Math.sin(rotRad);

    const pitchFrac = Math.tan((pitchDeg * Math.PI) / 180);
    const yawFrac = Math.tan((yawDeg * Math.PI) / 180);

    const cx = w / 2;
    const cy = h / 2;

    const baseW = w * scale;
    const baseH = h * scale;

    // Corner offsets relative to center with perspective keystone
    const pts = [
        { x: -baseW / 2 * (1 - pitchFrac * 0.5), y: -baseH / 2 * (1 - yawFrac * 0.5) }, // TL
        { x: +baseW / 2 * (1 - pitchFrac * 0.5), y: -baseH / 2 * (1 + yawFrac * 0.5) }, // TR
        { x: -baseW / 2 * (1 + pitchFrac * 0.5), y: +baseH / 2 * (1 - yawFrac * 0.5) }, // BL
        { x: +baseW / 2 * (1 + pitchFrac * 0.5), y: +baseH / 2 * (1 + yawFrac * 0.5) }  // BR
    ];

    // Rotate and translate to camera frame
    const dstQuad = pts.map(p => ({
        x: cx + (p.x * cosR - p.y * sinR),
        y: cy + (p.x * sinR + p.y * cosR)
    }));

    const srcQuad = [
        { x: 0, y: 0 },
        { x: w, y: 0 },
        { x: 0, y: h },
        { x: w, y: h }
    ];

    // Compute forward homography (original -> camera)
    const H_fwd = getPerspectiveTransform(srcQuad, dstQuad);
    // Inverse homography (camera -> original)
    const H_inv = invert3x3(H_fwd);

    // Warp into camera frame
    const camRgba = warpPerspective(srcRgba, w, h, w, h, H_inv);

    // Add noise and blur if requested
    if (noise > 0 || blur > 0) {
        for (let i = 0; i < camRgba.length; i += 4) {
            if (camRgba[i + 3] > 0) {
                const n = (Math.random() - 0.5) * noise * 255;
                camRgba[i]     = Math.max(0, Math.min(255, camRgba[i] + n));
                camRgba[i + 1] = Math.max(0, Math.min(255, camRgba[i + 1] + n));
                camRgba[i + 2] = Math.max(0, Math.min(255, camRgba[i + 2] + n));
            }
        }
    }

    return { camRgba, dstQuad, H_fwd };
}

// Verification Test
const testCopyId = 'vf-7xK9mP2qR4vL8tWs';
const origBits = encodePayloadToBits(testCopyId);

const masterFrame = new Uint8ClampedArray(WIDTH * HEIGHT * 4);
masterFrame.fill(128);
modulateWatermark(masterFrame, WIDTH, HEIGHT, origBits, 2);

console.log('Testing Camera Distortion Simulation and Rectification:');

const cameraAttacks = [
    { name: '1. Mild Perspective (5° pitch, 2° rot)', opts: { pitchDeg: 5, rotDeg: 2, scale: 0.95 } },
    { name: '2. Moderate Perspective (10° pitch, -5° rot)', opts: { pitchDeg: 10, rotDeg: -5, scale: 0.90 } },
    { name: '3. Severe Perspective (15° pitch, 7° rot)', opts: { pitchDeg: 15, rotDeg: 7, scale: 0.88 } },
    { name: '4. Pure Rotation (10°)', opts: { rotDeg: 10, scale: 0.92 } },
    { name: '5. Perspective + Camera Noise', opts: { pitchDeg: 8, rotDeg: -4, scale: 0.90, noise: 0.08 } },
    { name: '6. Keystone + Moiré Blur', opts: { yawDeg: 8, pitchDeg: 8, rotDeg: 3, scale: 0.88, blur: 1 } }
];

for (const att of cameraAttacks) {
    const { camRgba, dstQuad, H_fwd } = applyCameraDistortion(masterFrame, WIDTH, HEIGHT, att.opts);

    // If decoder rectifies with the estimated homography H_fwd:
    const rectified = warpPerspective(camRgba, WIDTH, HEIGHT, WIDTH, HEIGHT, H_fwd);

    // Run watermark extraction on rectified frame
    let Y = new Float32Array(WIDTH * HEIGHT);
    for (let i = 0, p = 0; i < Y.length; i++, p += 4) {
        Y[i] = 0.299 * rectified[p] + 0.587 * rectified[p + 1] + 0.114 * rectified[p + 2];
    }
    let R = new Float32Array(WIDTH * HEIGHT);
    const K = 2;
    for (let y = 0; y < HEIGHT; y++) {
        const yMin = Math.max(0, y - K), yMax = Math.min(HEIGHT - 1, y + K);
        for (let x = 0; x < WIDTH; x++) {
            const xMin = Math.max(0, x - K), xMax = Math.min(WIDTH - 1, x + K);
            let sum = 0, count = 0;
            for (let ky = yMin; ky <= yMax; ky++) {
                const rOff = ky * WIDTH;
                for (let kx = xMin; kx <= xMax; kx++) {
                    sum += Y[rOff + kx]; count++;
                }
            }
            R[y * WIDTH + x] = Y[y * WIDTH + x] - (sum / count);
        }
    }

    // Correlate Center region
    const reg = SPATIAL_REGIONS[4]; // Center
    const perm = REGION_PERMUTATIONS[4];
    const rx0 = Math.floor(reg.x0 * WIDTH);
    const rx1 = Math.floor(reg.x1 * WIDTH);
    const ry0 = Math.floor(reg.y0 * HEIGHT);
    const ry1 = Math.floor(reg.y1 * HEIGHT);
    const rw = rx1 - rx0;
    const rh = ry1 - ry0;
    const cellW = rw / GRID_COLS;
    const cellH = rh / GRID_ROWS;

    const bitScores = new Float64Array(TOTAL_PAYLOAD_BITS);
    for (let gy = 0; gy < GRID_ROWS; gy++) {
        const cy0 = Math.floor(ry0 + gy * cellH);
        const cy1 = Math.floor(ry0 + (gy + 1) * cellH);
        const cH = cy1 - cy0;
        for (let gx = 0; gx < GRID_COLS; gx++) {
            const cx0 = Math.floor(rx0 + gx * cellW);
            const cx1 = Math.floor(rx0 + (gx + 1) * cellW);
            const cW = cx1 - cx0;
            const cellIdx = gy * GRID_COLS + gx;
            const chip = generateCellChip(cellIdx, cW, cH, 4);
            let cellScore = 0;
            for (let cy = 0; cy < cH; cy++) {
                const rRow = (cy0 + cy) * WIDTH;
                const cRow = cy * cW;
                for (let cx = 0; cx < cW; cx++) {
                    cellScore += R[rRow + (cx0 + cx)] * chip[cRow + cx];
                }
            }
            bitScores[perm[cellIdx]] = cellScore / (cW * cH);
        }
    }

    const recBits = new Uint8Array(TOTAL_PAYLOAD_BITS);
    for (let i = 0; i < TOTAL_PAYLOAD_BITS; i++) recBits[i] = bitScores[i] > 0 ? 1 : 0;
    const payload = decodeBitsToPayload(recBits);

    const pass = payload.valid && payload.copyId === testCopyId;
    console.log(`   ${att.name.padEnd(46)}: ${pass ? 'PASS' : 'FAIL'} | CopyId: ${payload.copyId} (CRC: ${payload.crcMatch})`);
}
