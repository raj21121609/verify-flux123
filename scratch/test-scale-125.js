// scratch/test-scale-125.js
import { encodePayloadToBits } from '../src/utils/forensicWatermark.js';
import { modulateWatermark } from '../tools/forensic-poc/watermarkCore.js';
import {
    getPerspectiveTransform,
    invert3x3,
    warpPerspective,
    computeCameraQuad,
    getCanonicalQuad,
    decodeFromRectified
} from '../src/utils/geometricNormalization.js';
import { applyCameraGeometry } from '../tools/forensic-poc/cameraAttacks.js';

const WIDTH = 1280;
const HEIGHT = 720;
const EXPECTED_COPY_ID = 'vf-7xK9mP2qR4vL8tWs';

const frame = new Uint8ClampedArray(WIDTH * HEIGHT * 4).fill(128);
modulateWatermark(frame, WIDTH, HEIGHT, encodePayloadToBits(EXPECTED_COPY_ID), 2);

console.log('Testing Scale 1.25x:');
const { cameraFrame, trueQuad, H_true_fwd } = applyCameraGeometry(frame, WIDTH, HEIGHT, {
    scale: 1.25,
    rotDeg: 3
});

const srcQuad = getCanonicalQuad(WIDTH, HEIGHT);
const H = getPerspectiveTransform(srcQuad, trueQuad);
const rectified = warpPerspective(cameraFrame, WIDTH, HEIGHT, WIDTH, HEIGHT, H);

const res = decodeFromRectified(rectified, WIDTH, HEIGHT);
console.log('Scale 1.25x Decoded Result:', res);
