import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import {
    encodePayloadToBits,
    modulateWatermark,
    extractWatermarkFromFrames
} from '../src/utils/forensicWatermark.js';
import verifyWatermarkHandler from '../api/forensics/verify-watermark.js';

function createTexturedFrame(width, height, seed = 1) {
    const rgba = new Uint8ClampedArray(width * height * 4);
    let s = seed >>> 0;
    for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
            s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
            const base = 90 + Math.floor(40 * Math.sin(x * 0.04 + seed) * Math.cos(y * 0.04));
            const noise = ((s >>> 24) % 16) - 8;
            const v = Math.max(20, Math.min(235, base + noise));
            const idx = (y * width + x) * 4;
            rgba[idx] = v;
            rgba[idx + 1] = v;
            rgba[idx + 2] = v;
            rgba[idx + 3] = 255;
        }
    }
    return rgba;
}

function addCompressionNoise(rgba, amplitude = 8, seed = 42) {
    const out = new Uint8ClampedArray(rgba);
    let s = seed >>> 0;
    for (let i = 0; i < out.length; i += 4) {
        s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
        const n = ((s >>> 24) % (amplitude * 2 + 1)) - amplitude;
        out[i] = Math.max(0, Math.min(255, out[i] + n));
        out[i + 1] = Math.max(0, Math.min(255, out[i + 1] + n));
        out[i + 2] = Math.max(0, Math.min(255, out[i + 2] + n));
    }
    return out;
}

function resizeBilinear(rgba, srcW, srcH, dstW, dstH) {
    const out = new Uint8ClampedArray(dstW * dstH * 4);
    for (let y = 0; y < dstH; y++) {
        const sy = Math.min(srcH - 1, Math.floor((y / dstH) * srcH));
        for (let x = 0; x < dstW; x++) {
            const sx = Math.min(srcW - 1, Math.floor((x / dstW) * srcW));
            const sIdx = (sy * srcW + sx) * 4;
            const dIdx = (y * dstW + x) * 4;
            out[dIdx] = rgba[sIdx];
            out[dIdx + 1] = rgba[sIdx + 1];
            out[dIdx + 2] = rgba[sIdx + 2];
            out[dIdx + 3] = 255;
        }
    }
    return out;
}

function cropFrame(rgba, width, height, x0Frac, x1Frac, y0Frac, y1Frac) {
    const x0 = Math.floor(x0Frac * width);
    const x1 = Math.floor(x1Frac * width);
    const y0 = Math.floor(y0Frac * height);
    const y1 = Math.floor(y1Frac * height);
    const cw = x1 - x0;
    const ch = y1 - y0;
    const out = new Uint8ClampedArray(cw * ch * 4);
    for (let y = 0; y < ch; y++) {
        for (let x = 0; x < cw; x++) {
            const sIdx = ((y0 + y) * width + (x0 + x)) * 4;
            const dIdx = (y * cw + x) * 4;
            out[dIdx] = rgba[sIdx];
            out[dIdx + 1] = rgba[sIdx + 1];
            out[dIdx + 2] = rgba[sIdx + 2];
            out[dIdx + 3] = 255;
        }
    }
    return { rgba: out, width: cw, height: ch };
}

describe('VerifyFlux Real-Video Invisible Watermark Pipeline Suite', () => {
    test('1. Unwatermarked video sequence returns not_found and null Copy ID', () => {
        const frames = Array.from({ length: 8 }, (_, i) => ({
            rgba: createTexturedFrame(640, 360, i + 1),
            width: 640,
            height: 360
        }));

        const res = extractWatermarkFromFrames(frames);
        assert.equal(res.detected, false);
        assert.equal(res.status, 'not_found');
        assert.equal(res.recoveredCopyId, null);
        assert.equal(res.framesAnalyzed, 8);
    });

    test('2. Multi-frame watermarked video with compression noise & missing frames recovers exact Copy ID', () => {
        const copyId = 'vf-AlphaCopy0000001';
        const bits = encodePayloadToBits(copyId);
        const frames = [];

        for (let i = 0; i < 12; i++) {
            if (i % 4 === 3) {
                // Simulate 25% damaged/black frames
                frames.push({ rgba: new Uint8ClampedArray(640 * 360 * 4), width: 640, height: 360 });
                continue;
            }
            const raw = createTexturedFrame(640, 360, i + 10);
            modulateWatermark(raw, 640, 360, bits, 'medium');
            frames.push({
                rgba: addCompressionNoise(raw, 10, i + 99),
                width: 640,
                height: 360
            });
        }

        const res = extractWatermarkFromFrames(frames);
        assert.equal(res.detected, true);
        assert.equal(res.status, 'recovered');
        assert.equal(res.recoveredCopyId, copyId);
        assert.equal(res.crcMatch, true);
        assert.ok(res.confidence >= 0.5);
    });

    test('3. Resolution downscaling (720p -> 480p) and cropping preserve watermark recovery', () => {
        const copyId = 'vf-ScaleCropTest012';
        const bits = encodePayloadToBits(copyId);

        // Downscale test (1280x720 -> 640x360)
        const scaledFrames = [];
        for (let i = 0; i < 6; i++) {
            const hd = createTexturedFrame(1280, 720, i + 30);
            modulateWatermark(hd, 1280, 720, bits, 'medium');
            scaledFrames.push({
                rgba: resizeBilinear(hd, 1280, 720, 640, 360),
                width: 640,
                height: 360
            });
        }
        const scaledRes = extractWatermarkFromFrames(scaledFrames);
        assert.equal(scaledRes.detected, true);
        assert.equal(scaledRes.recoveredCopyId, copyId);

        // Left 20% crop test
        const croppedFrames = [];
        for (let i = 0; i < 6; i++) {
            const src = createTexturedFrame(640, 360, i + 50);
            modulateWatermark(src, 640, 360, bits, 'medium');
            croppedFrames.push(cropFrame(src, 640, 360, 0.20, 1.0, 0.0, 1.0));
        }
        const cropRes = extractWatermarkFromFrames(croppedFrames);
        assert.equal(cropRes.detected, true);
        assert.equal(cropRes.recoveredCopyId, copyId);
        assert.equal(cropRes.bestHypothesis, 'left_20');
    });

    test('4. Multiple distinct copies of the same source video recover distinct Copy IDs', () => {
        const copyA = 'vf-TenantACopy00001';
        const copyB = 'vf-TenantBCopy00002';

        const makeCopy = (copyId) => {
            const bits = encodePayloadToBits(copyId);
            return Array.from({ length: 4 }, (_, i) => {
                const rgba = createTexturedFrame(640, 360, i + 5);
                modulateWatermark(rgba, 640, 360, bits, 'medium');
                return { rgba, width: 640, height: 360 };
            });
        };

        const resA = extractWatermarkFromFrames(makeCopy(copyA));
        const resB = extractWatermarkFromFrames(makeCopy(copyB));

        assert.equal(resA.recoveredCopyId, copyA);
        assert.equal(resB.recoveredCopyId, copyB);
        assert.notEqual(resA.recoveredCopyId, resB.recoveredCopyId);
    });

    test('5. Backend verify-watermark API rejects failed extractions, invalid MIME/size, and unauthenticated callers', async () => {
        process.env.SEGMENT_MASTER_KEY = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';
        const makeRes = () => ({
            statusCode: 200,
            headers: {},
            body: null,
            setHeader(k, v) { this.headers[k] = v; },
            status(code) { this.statusCode = code; return this; },
            json(obj) { this.body = obj; return this; },
            end() { return this; }
        });

        // Unauthenticated caller rejected
        const unauthRes = makeRes();
        await verifyWatermarkHandler({
            method: 'POST',
            headers: {},
            body: { action: 'verify', recoveredCopyId: 'vf-AbCdEfGhIjKlMnOp', crcMatch: true }
        }, unauthRes);
        assert.equal(unauthRes.statusCode, 401);

        // Oversized video rejected
        const bigRes = makeRes();
        await verifyWatermarkHandler({
            method: 'POST',
            headers: { authorization: 'Bearer dev-session-token' },
            body: {
                action: 'verify',
                email: 'owner@example.com',
                fileSize: 600 * 1024 * 1024,
                mimeType: 'video/mp4'
            }
        }, bigRes);
        assert.equal(bigRes.statusCode, 413);

        // Invalid MIME rejected
        const mimeRes = makeRes();
        await verifyWatermarkHandler({
            method: 'POST',
            headers: { authorization: 'Bearer dev-session-token' },
            body: {
                action: 'verify',
                email: 'owner@example.com',
                fileSize: 1024,
                mimeType: 'application/pdf'
            }
        }, mimeRes);
        assert.equal(mimeRes.statusCode, 400);

        // Failed pixel extraction returns not_found and verified=false
        const failRes = makeRes();
        await verifyWatermarkHandler({
            method: 'POST',
            headers: { authorization: 'Bearer dev-session-token' },
            body: {
                action: 'verify',
                email: 'owner@example.com',
                recoveredCopyId: null,
                syncMatch: false,
                crcMatch: false,
                fileSize: 1024,
                mimeType: 'video/mp4'
            }
        }, failRes);
        assert.equal(failRes.statusCode, 200);
        assert.equal(failRes.body.verified, false);
        assert.equal(failRes.body.status, 'not_found');
        assert.equal(failRes.body.attribution, null);
    });
});
