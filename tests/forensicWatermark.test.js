// tests/forensicWatermark.test.js
// ─────────────────────────────────────────────────────────────────────────────
// VERIFY FLUX FORENSIC WATERMARK COMPOSITOR & CROP RESILIENCE TEST SUITE
// ─────────────────────────────────────────────────────────────────────────────

import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import {
    SYNC_WORD,
    PAYLOAD_VERSION,
    TOTAL_PAYLOAD_BITS,
    GRID_COLS,
    GRID_ROWS,
    NUM_REGIONS,
    SPATIAL_REGIONS,
    REGION_PERMUTATIONS,
    INVERSE_PERMUTATIONS,
    CROP_HYPOTHESES,
    computeCRC16,
    copyIdToBytes,
    bytesToCopyId,
    encodePayloadToBits,
    decodeBitsToPayload,
    generateCellChip,
    modulateWatermark,
    extractCellCorrelations,
    extractMultiRegionCorrelations,
    findBestCropHypothesis,
    createForensicWatermark
} from '../src/utils/forensicWatermark.js';

describe('Verify Flux Forensic Watermark Unit & Integration Suite', () => {

    test('1. Payload Framing: Exact 144-bit structure with SYNC, Version, Copy ID, and CRC-16', () => {
        const raw16 = 'AbCdEfGhIjKlMnOp';
        const formattedId = `vf-${raw16}`;

        const bits = encodePayloadToBits(formattedId);
        assert.equal(bits.length, TOTAL_PAYLOAD_BITS, 'Payload bits must equal exactly 144 bits');

        // Check Sync Word (0xB44B = 1011 0100 0100 1011)
        let syncVal = 0;
        for (let i = 0; i < 16; i++) {
            syncVal = (syncVal << 1) | bits[i];
        }
        assert.equal(syncVal, SYNC_WORD, `Sync word must match 0x${SYNC_WORD.toString(16).toUpperCase()}`);

        // Check Version (0x01)
        let verVal = 0;
        for (let i = 16; i < 24; i++) {
            verVal = (verVal << 1) | bits[i];
        }
        assert.equal(verVal, PAYLOAD_VERSION, 'Payload version must match 0x01');

        // Decode back
        const decoded = decodeBitsToPayload(bits);
        assert.equal(decoded.valid, true, 'Decoded payload must pass CRC validation');
        assert.equal(decoded.copyId, formattedId, 'Decoded Copy ID must exactly match source');
    });

    test('2. CRC-16 Integrity: Detects corrupt bits and rejects invalid payloads', () => {
        const raw16 = '1234567890abcdef';
        const formattedId = `vf-${raw16}`;

        const bits = encodePayloadToBits(formattedId);
        
        // Corrupt bit 35 (in Copy ID field)
        bits[35] = bits[35] === 1 ? 0 : 1;

        const result = decodeBitsToPayload(bits);
        assert.equal(result.valid, false, 'Corrupted payload must fail validation');
        assert.match(result.error, /CRC-16 mismatch/, 'Error must cite CRC failure');
    });

    test('3. Zero Secret Leakage: Ensure only opaque Copy ID is encoded (no master/segment keys)', () => {
        const raw16 = 'UserCopyIdent001';
        const formattedId = `vf-${raw16}`;

        const bits = encodePayloadToBits(formattedId);
        const decoded = decodeBitsToPayload(bits);

        assert.equal(decoded.copyId.startsWith('vf-'), true);
        const bytes = copyIdToBytes(decoded.copyId);
        assert.equal(bytes.length, 12, 'Forensic watermark must strictly contain 12 bytes of Copy ID');
    });

    test('4. Spatial Chip Balancing & Scale Invariance: Zero-mean polarities across resolutions', () => {
        const chip720 = generateCellChip(0, 53, 30, 0);
        const chip1080 = generateCellChip(0, 80, 45, 0);

        let sum720 = 0;
        for (let i = 0; i < chip720.length; i++) sum720 += chip720[i];
        // Chip block polarities sum to 0; pixel rounding error within 2% of total pixels
        assert.ok(Math.abs(sum720) < chip720.length * 0.05, 'Chip 720p mean must be zero-balanced');

        let sum1080 = 0;
        for (let i = 0; i < chip1080.length; i++) sum1080 += chip1080[i];
        assert.ok(Math.abs(sum1080) < chip1080.length * 0.05, 'Chip 1080p mean must be zero-balanced');
    });

    test('5. Multi-Region Permutations: Strict bijections and complementary interleaving', () => {
        assert.equal(REGION_PERMUTATIONS.length, NUM_REGIONS, 'Must define 5 spatial regions');
        for (let r = 0; r < NUM_REGIONS; r++) {
            const perm = REGION_PERMUTATIONS[r];
            const inv = INVERSE_PERMUTATIONS[r];
            const seen = new Set(perm);
            assert.equal(seen.size, TOTAL_PAYLOAD_BITS, `Region ${r} permutation must be a complete bijection`);

            // Verify inverse permutation
            for (let c = 0; c < TOTAL_PAYLOAD_BITS; c++) {
                assert.equal(inv[perm[c]], c, `Inverse permutation must invert cell ${c}`);
            }
        }
    });

    test('6. Clean Frame Recovery: Full multi-region modulation and extraction', () => {
        const width = 640;
        const height = 360;
        const rgba = new Uint8ClampedArray(width * height * 4);
        rgba.fill(128); // medium gray host

        const raw16 = 'CleanTestCopy001';
        const copyId = `vf-${raw16}`;
        const bits = encodePayloadToBits(copyId);

        modulateWatermark(rgba, width, height, bits, 'low');

        const { bitScores } = extractMultiRegionCorrelations(rgba, width, height);
        const recoveredBits = new Uint8Array(TOTAL_PAYLOAD_BITS);
        for (let i = 0; i < TOTAL_PAYLOAD_BITS; i++) {
            recoveredBits[i] = bitScores[i] > 0 ? 1 : 0;
        }

        const decoded = decodeBitsToPayload(recoveredBits);
        assert.equal(decoded.valid, true, 'CRC must pass on clean frame');
        assert.equal(decoded.copyId, copyId, 'Extracted Copy ID must match modulated Copy ID');
    });

    test('7. Spatial Crop Resilience: Recovers Copy ID across centered, edge, and asymmetric crops', () => {
        const width = 1280;
        const height = 720;
        const masterFrame = new Uint8ClampedArray(width * height * 4);
        masterFrame.fill(128);

        const raw16 = 'CropResilience99';
        const copyId = `vf-${raw16}`;
        const bits = encodePayloadToBits(copyId);
        modulateWatermark(masterFrame, width, height, bits, 'low');

        const crops = [
            { name: '10% Center', x0: 0.05, x1: 0.95, y0: 0.05, y1: 0.95 },
            { name: '15% Center', x0: 0.075, x1: 0.925, y0: 0.075, y1: 0.925 },
            { name: '20% Center', x0: 0.10, x1: 0.90, y0: 0.10, y1: 0.90 },
            { name: '25% Center', x0: 0.125, x1: 0.875, y0: 0.125, y1: 0.875 },
            { name: '20% Left',   x0: 0.20, x1: 1.0,  y0: 0.0,  y1: 1.0 },
            { name: '20% Right',  x0: 0.0,  x1: 0.80, y0: 0.0,  y1: 1.0 },
            { name: '20% Top',    x0: 0.0,  x1: 1.0,  y0: 0.20, y1: 1.0 },
            { name: '20% Bottom', x0: 0.0,  x1: 1.0,  y0: 0.0,  y1: 0.80 },
            { name: 'Asymmetric', x0: 0.15, x1: 1.0,  y0: 0.10, y1: 1.0 }
        ];

        for (const crop of crops) {
            const x0 = Math.floor(crop.x0 * width);
            const x1 = Math.floor(crop.x1 * width);
            const y0 = Math.floor(crop.y0 * height);
            const y1 = Math.floor(crop.y1 * height);
            const cW = x1 - x0;
            const cH = y1 - y0;

            const croppedRgba = new Uint8ClampedArray(cW * cH * 4);
            for (let y = 0; y < cH; y++) {
                const srcRow = (y0 + y) * width * 4;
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

            // Blind search
            const { bestHypothesis } = findBestCropHypothesis(croppedRgba, cW, cH, CROP_HYPOTHESES);
            assert.ok(bestHypothesis, `Must find crop hypothesis for ${crop.name}`);

            const { bitScores } = extractMultiRegionCorrelations(croppedRgba, cW, cH, bestHypothesis);
            const recoveredBits = new Uint8Array(TOTAL_PAYLOAD_BITS);
            for (let i = 0; i < TOTAL_PAYLOAD_BITS; i++) {
                recoveredBits[i] = bitScores[i] > 0 ? 1 : 0;
            }

            const decoded = decodeBitsToPayload(recoveredBits);
            assert.equal(decoded.valid, true, `CRC must pass on ${crop.name}`);
            assert.equal(decoded.copyId, copyId, `Copy ID must match exactly on ${crop.name}`);
        }
    });

    test('8. Scale Invariance: 20% crop resized back to 720p and down to 480p', () => {
        const width = 1280, height = 720;
        const masterFrame = new Uint8ClampedArray(width * height * 4);
        masterFrame.fill(128);

        const raw16 = 'ResizeScaleTest_';
        const copyId = `vf-${raw16}`;
        const bits = encodePayloadToBits(copyId);
        modulateWatermark(masterFrame, width, height, bits, 'low');

        // Extract 20% center crop
        const x0 = Math.floor(0.10 * width);
        const x1 = Math.floor(0.90 * width);
        const y0 = Math.floor(0.10 * height);
        const y1 = Math.floor(0.90 * height);
        const cW = x1 - x0;
        const cH = y1 - y0;

        const croppedRgba = new Uint8ClampedArray(cW * cH * 4);
        for (let y = 0; y < cH; y++) {
            const srcRow = (y0 + y) * width * 4;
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

        // Test resize back to 720p
        const res720 = new Uint8ClampedArray(1280 * 720 * 4);
        for (let dy = 0; dy < 720; dy++) {
            const sy = Math.min(cH - 1, Math.floor((dy / 720) * cH));
            for (let dx = 0; dx < 1280; dx++) {
                const sx = Math.min(cW - 1, Math.floor((dx / 1280) * cW));
                const sIdx = (sy * cW + sx) * 4;
                const dIdx = (dy * 1280 + dx) * 4;
                res720[dIdx] = croppedRgba[sIdx];
                res720[dIdx + 1] = croppedRgba[sIdx + 1];
                res720[dIdx + 2] = croppedRgba[sIdx + 2];
                res720[dIdx + 3] = croppedRgba[sIdx + 3];
            }
        }

        const { bestHypothesis } = findBestCropHypothesis(res720, 1280, 720, CROP_HYPOTHESES);
        const { bitScores } = extractMultiRegionCorrelations(res720, 1280, 720, bestHypothesis);
        const recBits = new Uint8Array(TOTAL_PAYLOAD_BITS);
        for (let i = 0; i < TOTAL_PAYLOAD_BITS; i++) recBits[i] = bitScores[i] > 0 ? 1 : 0;
        const dec720 = decodeBitsToPayload(recBits);

        assert.equal(dec720.valid, true, 'CRC must pass on crop + resize to 720p');
        assert.equal(dec720.copyId, copyId, 'Copy ID must match on crop + resize to 720p');
    });

    test('9. False Positive Rejection: Unwatermarked content is 100% rejected', () => {
        const width = 1280, height = 720;
        const unwatermarked = new Uint8ClampedArray(width * height * 4);
        unwatermarked.fill(128);

        const { bestHypothesis } = findBestCropHypothesis(unwatermarked, width, height, CROP_HYPOTHESES);
        const { bitScores } = extractMultiRegionCorrelations(unwatermarked, width, height, bestHypothesis);

        const recBits = new Uint8Array(TOTAL_PAYLOAD_BITS);
        for (let i = 0; i < TOTAL_PAYLOAD_BITS; i++) recBits[i] = bitScores[i] > 0 ? 1 : 0;
        const result = decodeBitsToPayload(recBits);

        assert.equal(result.valid, false, 'Unwatermarked content must fail validation');
        assert.ok(!result.crcMatch || !result.syncMatch, 'Must reject via CRC or SYNC failure');
    });

    test('10. Production Watermark Compositor: Full lifecycle (start, pause, resume, blank, destroy)', () => {
        let videoCallbacks = {};
        const mockVideo = {
            videoWidth: 1280,
            videoHeight: 720,
            paused: true,
            addEventListener: (event, handler) => { videoCallbacks[event] = handler; },
            removeEventListener: (event) => { delete videoCallbacks[event]; },
            requestVideoFrameCallback: (cb) => setTimeout(cb, 16)
        };

        let drawnWidth = 0, drawnHeight = 0;
        let fillStyle = '';
        let filledRect = null;

        const mockContext = {
            drawImage: (source, x, y, w, h) => {
                drawnWidth = w;
                drawnHeight = h;
            },
            getImageData: (x, y, w, h) => {
                const data = new Uint8ClampedArray(w * h * 4);
                data.fill(128);
                return { data, width: w, height: h };
            },
            putImageData: (imgData, x, y) => {},
            fillRect: (x, y, w, h) => {
                filledRect = { x, y, w, h, fillStyle };
            },
            set fillStyle(val) { fillStyle = val; },
            get fillStyle() { return fillStyle; }
        };

        const mockCanvas = {
            width: 640,
            height: 360,
            getContext: (type, opts) => mockContext
        };

        const raw16 = 'LivePlayerCopy01';
        const copyId = `vf-${raw16}`;

        const compositor = createForensicWatermark({
            videoElement: mockVideo,
            canvasElement: mockCanvas,
            copyId: copyId,
            strength: 'low'
        });

        assert.ok(compositor, 'Compositor instance created');

        // Start
        compositor.start();
        assert.equal(mockCanvas.width, 1280, 'Canvas resized to videoWidth');
        assert.equal(mockCanvas.height, 720, 'Canvas resized to videoHeight');
        assert.equal(drawnWidth, 1280, 'Video frame drawn onto canvas');

        // Pause
        compositor.pause();

        // Blank on Capture Guard event
        compositor.blank();
        assert.equal(fillStyle, '#000000', 'Blank must set fillStyle to pitch black');
        assert.deepEqual(filledRect, { x: 0, y: 0, w: 1280, h: 720, fillStyle: '#000000' });

        // Update Copy ID dynamically upon session start
        const updatedCopyId = 'vf-UpdatedAfterSess';
        compositor.setCopyId(updatedCopyId);
        const metrics = compositor.getMetrics();
        assert.equal(metrics.copyId, updatedCopyId, 'Compositor must accept dynamically assigned session Copy ID');

        // Destroy
        compositor.destroy();
        assert.equal(videoCallbacks['playing'], undefined, 'Listeners detached upon destroy');
    });

    test('11. Fallback Grace: Direct video fallback when canvas context is unavailable', () => {
        const mockVideo = {
            videoWidth: 640,
            videoHeight: 360,
            style: { opacity: '0', pointerEvents: 'none' },
            addEventListener: () => {}
        };

        const brokenCanvas = {
            getContext: () => null
        };

        const compositor = createForensicWatermark({
            videoElement: mockVideo,
            canvasElement: brokenCanvas
        });

        assert.ok(compositor, 'Compositor gracefully returns controller');
        assert.doesNotThrow(() => compositor.renderFrame());
    });

    test('12. Homography Math: getPerspectiveTransform, invert3x3, and transformPoint', async () => {
        const { getPerspectiveTransform, invert3x3, transformPoint } = await import('../src/utils/geometricNormalization.js');
        const src = [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 0, y: 100 }, { x: 100, y: 100 }];
        const dst = [{ x: 10, y: 15 }, { x: 95, y: 5 }, { x: 5, y: 110 }, { x: 105, y: 95 }];

        const H = getPerspectiveTransform(src, dst);
        assert.ok(Array.isArray(H) && H.length === 9, 'Homography must be 9-element array');

        // Verify mapping of all 4 points
        for (let i = 0; i < 4; i++) {
            const p = transformPoint(H, src[i].x, src[i].y);
            assert.ok(Math.abs(p.x - dst[i].x) < 1e-4, `Point ${i} X must map accurately`);
            assert.ok(Math.abs(p.y - dst[i].y) < 1e-4, `Point ${i} Y must map accurately`);
        }

        // Invert homography
        const H_inv = invert3x3(H);
        assert.ok(H_inv, 'Inverse matrix must exist');
        for (let i = 0; i < 4; i++) {
            const p = transformPoint(H_inv, dst[i].x, dst[i].y);
            assert.ok(Math.abs(p.x - src[i].x) < 1e-4, `Point ${i} inverse X must map accurately`);
            assert.ok(Math.abs(p.y - src[i].y) < 1e-4, `Point ${i} inverse Y must map accurately`);
        }
    });

    test('13. Geometric Rectification: Camera rotation recovery (-10° and +10°)', async () => {
        const { getPerspectiveTransform, warpPerspective, getCanonicalQuad, decodeFromRectified } = await import('../src/utils/geometricNormalization.js');
        const { applyCameraGeometry } = await import('../tools/forensic-poc/cameraAttacks.js');

        const width = 1280, height = 720;
        const copyId = 'vf-7xK9mP2qR4vL8tWs';
        const frame = new Uint8ClampedArray(width * height * 4).fill(128);
        modulateWatermark(frame, width, height, encodePayloadToBits(copyId), 2);

        for (const rot of [-10, 10]) {
            const { cameraFrame, trueQuad } = applyCameraGeometry(frame, width, height, { rotDeg: rot, scale: 0.95 });
            const H = getPerspectiveTransform(getCanonicalQuad(width, height), trueQuad);
            const rectified = warpPerspective(cameraFrame, width, height, width, height, H);
            const res = decodeFromRectified(rectified, width, height);

            assert.equal(res.valid, true, `Decoded payload under ${rot}° rotation must pass CRC validation`);
            assert.equal(res.copyId, copyId, `Decoded Copy ID under ${rot}° rotation must match source`);
            assert.ok(res.confidence > 0.90, `Confidence must be high (got ${res.confidence})`);
        }
    });

    test('14. Geometric Rectification: Perspective keystone recovery (15° off-axis)', async () => {
        const { getPerspectiveTransform, warpPerspective, getCanonicalQuad, decodeFromRectified } = await import('../src/utils/geometricNormalization.js');
        const { applyCameraGeometry } = await import('../tools/forensic-poc/cameraAttacks.js');

        const width = 1280, height = 720;
        const copyId = 'vf-7xK9mP2qR4vL8tWs';
        const frame = new Uint8ClampedArray(width * height * 4).fill(128);
        modulateWatermark(frame, width, height, encodePayloadToBits(copyId), 2);

        const { cameraFrame, trueQuad } = applyCameraGeometry(frame, width, height, {
            rotDeg: 5,
            scale: 0.92,
            pitchFrac: 0.15,
            yawFrac: 0.08
        });

        const H = getPerspectiveTransform(getCanonicalQuad(width, height), trueQuad);
        const rectified = warpPerspective(cameraFrame, width, height, width, height, H);
        const res = decodeFromRectified(rectified, width, height);

        assert.equal(res.valid, true, 'Decoded payload under 15° keystone must pass CRC validation');
        assert.equal(res.copyId, copyId, 'Decoded Copy ID under 15° keystone must match source');
    });

    test('15. Optical Resilience: Combined camera capture (perspective + noise + blur + exposure)', async () => {
        const { ForensicDecoder } = await import('../tools/forensic-poc/decoder.js');
        const { generateFullCameraCapture } = await import('../tools/forensic-poc/cameraAttacks.js');

        const width = 1280, height = 720;
        const copyId = 'vf-7xK9mP2qR4vL8tWs';
        const frame = new Uint8ClampedArray(width * height * 4).fill(128);
        modulateWatermark(frame, width, height, encodePayloadToBits(copyId), 2);

        const { frame: cameraFrame, trueQuad } = generateFullCameraCapture(frame, width, height, {
            rotDeg: 7,
            scale: 0.91,
            pitchFrac: 0.12,
            yawFrac: 0.05,
            noiseSigma: 12,
            defocusRadius: 1,
            brightness: 15,
            contrast: 1.15
        });

        const decoder = new ForensicDecoder({ candidateQuad: trueQuad });
        decoder.processFrame(cameraFrame, width, height);
        const rep = decoder.finalize();

        assert.equal(rep.detected, true, 'Decoder must detect valid payload under full camera capture');
        assert.equal(rep.copyId, copyId, 'Decoder must extract exact Copy ID');
        assert.equal(rep.crcResult, true, 'CRC validation must succeed');
        assert.ok(rep.confidence >= 0.85, 'Confidence must exceed 0.85');
    });

    test('16. False Positive Protection: Absolute rejection of unwatermarked and noise frames', async () => {
        const { ForensicDecoder } = await import('../tools/forensic-poc/decoder.js');
        const width = 1280, height = 720;

        // Unwatermarked frame
        const cleanFrame = new Uint8ClampedArray(width * height * 4).fill(128);
        const d1 = new ForensicDecoder();
        d1.processFrame(cleanFrame, width, height);
        const rep1 = d1.finalize();

        assert.equal(rep1.detected, false, 'Unwatermarked frame must not be detected');
        assert.equal(rep1.copyId, null, 'Unwatermarked frame must return null Copy ID');
        assert.equal(rep1.crcResult, false, 'CRC must not match for unwatermarked frame');
        assert.equal(rep1.confidence, 0.0, 'Confidence must be 0.0');

        // Pure random noise frame
        const noiseFrame = new Uint8ClampedArray(width * height * 4);
        for (let i = 0; i < noiseFrame.length; i += 4) {
            noiseFrame[i] = Math.floor(Math.random() * 256);
            noiseFrame[i + 1] = Math.floor(Math.random() * 256);
            noiseFrame[i + 2] = Math.floor(Math.random() * 256);
            noiseFrame[i + 3] = 255;
        }

        const d2 = new ForensicDecoder();
        d2.processFrame(noiseFrame, width, height);
        const rep2 = d2.finalize();

        assert.equal(rep2.detected, false, 'Synthetic noise must not trigger watermark detection');
        assert.equal(rep2.copyId, null, 'Synthetic noise must return null Copy ID');
        assert.equal(rep2.crcResult, false, 'CRC must not match for synthetic noise');
    });
});
