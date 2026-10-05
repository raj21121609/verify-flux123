// scratch/test-handheld.js
import { encodePayloadToBits, decodeBitsToPayload } from '../src/utils/forensicWatermark.js';
import {
    modulateWatermark,
    extractMultiRegionCorrelations
} from '../tools/forensic-poc/watermarkCore.js';
import {
    getPerspectiveTransform,
    computeCameraQuad,
    getCanonicalQuad
} from '../src/utils/geometricNormalization.js';
import { generateFullCameraCapture } from '../tools/forensic-poc/cameraAttacks.js';

const WIDTH = 1280;
const HEIGHT = 720;
const EXPECTED_COPY_ID = 'vf-7xK9mP2qR4vL8tWs';

function warpPerspectiveBorderReplicate(srcRgba, srcW, srcH, dstW, dstH, H) {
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

const frame = new Uint8ClampedArray(WIDTH * HEIGHT * 4).fill(128);
modulateWatermark(frame, WIDTH, HEIGHT, encodePayloadToBits(EXPECTED_COPY_ID), 2);

console.log('Testing Full Handheld Camera Attack:');
const profile = {
    rotDeg: 8,
    scale: 0.89,
    pitchFrac: 0.14,
    yawFrac: 0.06,
    noiseSigma: 10,
    defocusRadius: 1,
    moireIntensity: 12,
    brightness: 15,
    contrast: 1.1,
    rollingShutterPx: 4
};

const { frame: cameraFrame, trueQuad } = generateFullCameraCapture(frame, WIDTH, HEIGHT, profile);

const srcQuad = getCanonicalQuad(WIDTH, HEIGHT);
const H = getPerspectiveTransform(srcQuad, trueQuad);
const rectified = warpPerspectiveBorderReplicate(cameraFrame, WIDTH, HEIGHT, WIDTH, HEIGHT, H);

const { bitScores } = extractMultiRegionCorrelations(rectified, WIDTH, HEIGHT);
const recBits = new Uint8Array(144);
for (let i = 0; i < 144; i++) {
    recBits[i] = bitScores[i] > 0 ? 1 : 0;
}
const res = decodeBitsToPayload(recBits);
console.log('Decoded Payload Result for Handheld Attack:', res);
