// scratch/test-scale-125-with-crop.js
import { encodePayloadToBits, decodeBitsToPayload } from '../src/utils/forensicWatermark.js';
import {
    modulateWatermark,
    findBestCropHypothesis,
    extractMultiRegionCorrelations,
    CROP_HYPOTHESES
} from '../tools/forensic-poc/watermarkCore.js';
import {
    getPerspectiveTransform,
    warpPerspective,
    getCanonicalQuad
} from '../src/utils/geometricNormalization.js';
import { applyCameraGeometry } from '../tools/forensic-poc/cameraAttacks.js';

const WIDTH = 1280;
const HEIGHT = 720;
const EXPECTED_COPY_ID = 'vf-7xK9mP2qR4vL8tWs';

const frame = new Uint8ClampedArray(WIDTH * HEIGHT * 4).fill(128);
modulateWatermark(frame, WIDTH, HEIGHT, encodePayloadToBits(EXPECTED_COPY_ID), 2);

console.log('Testing Scale 1.25x with Crop Hypothesis Search:');
const { cameraFrame, trueQuad } = applyCameraGeometry(frame, WIDTH, HEIGHT, {
    scale: 1.25,
    rotDeg: 3
});

const srcQuad = getCanonicalQuad(WIDTH, HEIGHT);
const H = getPerspectiveTransform(srcQuad, trueQuad);
const rectified = warpPerspective(cameraFrame, WIDTH, HEIGHT, WIDTH, HEIGHT, H);

// Use crop search on rectified frame!
const { bestHypothesis } = findBestCropHypothesis(rectified, WIDTH, HEIGHT, CROP_HYPOTHESES);
console.log('Detected Crop Hypothesis on Rectified Frame:', bestHypothesis.name);

const { bitScores } = extractMultiRegionCorrelations(rectified, WIDTH, HEIGHT, bestHypothesis);
const recBits = new Uint8Array(144);
for (let i = 0; i < 144; i++) {
    recBits[i] = bitScores[i] > 0 ? 1 : 0;
}
const res = decodeBitsToPayload(recBits);
console.log('Decoded Payload Result:', res);
