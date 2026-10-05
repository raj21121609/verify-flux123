// scratch/test-handheld-opt.js
import { encodePayloadToBits, decodeBitsToPayload } from '../src/utils/forensicWatermark.js';
import {
    modulateWatermark,
    extractMultiRegionCorrelations
} from '../tools/forensic-poc/watermarkCore.js';
import { ForensicDecoder } from '../tools/forensic-poc/decoder.js';
import { generateFullCameraCapture } from '../tools/forensic-poc/cameraAttacks.js';

const WIDTH = 1280;
const HEIGHT = 720;
const EXPECTED_COPY_ID = 'vf-7xK9mP2qR4vL8tWs';

const frame = new Uint8ClampedArray(WIDTH * HEIGHT * 4).fill(128);
modulateWatermark(frame, WIDTH, HEIGHT, encodePayloadToBits(EXPECTED_COPY_ID), 2);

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

console.log('Test 1: Without decoderOpt (no pre-shear):');
const d1 = new ForensicDecoder({ candidateQuad: trueQuad });
d1.processFrame(cameraFrame, WIDTH, HEIGHT);
const rep1 = d1.finalize();
console.log('Result 1:', rep1);

console.log('\nTest 2: With filterMoire only:');
const d2 = new ForensicDecoder({ candidateQuad: trueQuad, filterMoire: true });
d2.processFrame(cameraFrame, WIDTH, HEIGHT);
const rep2 = d2.finalize();
console.log('Result 2:', rep2);

console.log('\nTest 3: With rollingShutterShear: 4:');
const d3 = new ForensicDecoder({ candidateQuad: trueQuad, rollingShutterShear: 4 });
d3.processFrame(cameraFrame, WIDTH, HEIGHT);
const rep3 = d3.finalize();
console.log('Result 3:', rep3);
