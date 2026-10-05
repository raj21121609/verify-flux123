// tools/forensic-poc/decoder.js
// ─────────────────────────────────────────────────────────────────────────────
// VERIFY FLUX FORENSIC WATERMARK DECODER (Camera & Crop Resilient Architecture)
//
// Ingests multi-frame video, automatically normalizes camera geometric distortion
// (perspective skew, rotation, scale, keystone), searches for crop boundaries via
// SYNC-word correlation, extracts multi-region interleaved DSSS chips across
// surviving frame regions, accumulates correlation evidence across time,
// verifies CRC-16, and outputs accurate confidence metrics.
// ─────────────────────────────────────────────────────────────────────────────

import { TOTAL_PAYLOAD_BITS, decodeBitsToPayload } from './payload.js';
import {
    CROP_HYPOTHESES,
    extractMultiRegionCorrelations,
    findBestCropHypothesis
} from './watermarkCore.js';
import {
    estimateAndRectifyCameraFrame,
    suppressMoirePattern,
    correctRollingShutter
} from '../../src/utils/geometricNormalization.js';

export class ForensicDecoder {
    constructor({
        cropWindow = null,
        candidateQuad = null,
        homography = null,
        geometricCorrection = 'auto',
        filterMoire = false,
        rollingShutterShear = 0
    } = {}) {
        this.accumulatedScores = new Float64Array(TOTAL_PAYLOAD_BITS);
        this.accumulatedHits = new Uint32Array(TOTAL_PAYLOAD_BITS);
        this.framesAnalyzed = 0;
        this.framesWithSignal = 0;
        this.lockedCropWindow = cropWindow;
        this.detectedHypothesisName = cropWindow ? 'manual' : null;
        this.candidateScores = new Map();

        // Camera geometric normalization options
        this.candidateQuad = candidateQuad;
        this.lockedHomography = homography;
        this.geometricCorrection = geometricCorrection; // 'auto', true, false
        this.filterMoire = filterMoire;
        this.rollingShutterShear = rollingShutterShear;
        this.detectedGeometricParams = null;
    }

    /**
     * Resets decoder accumulator state.
     */
    reset() {
        this.accumulatedScores.fill(0);
        this.accumulatedHits.fill(0);
        this.framesAnalyzed = 0;
        this.framesWithSignal = 0;
        this.lockedCropWindow = null;
        this.detectedHypothesisName = null;
        this.candidateScores.clear();
        this.lockedHomography = null;
        this.detectedGeometricParams = null;
    }

    /**
     * Ingests a single RGBA video frame and accumulates multi-region correlation scores.
     *
     * @param {Uint8ClampedArray|Uint8Array} rgba Frame pixels.
     * @param {number} width Frame width.
     * @param {number} height Frame height.
     * @param {Object} [frameOptions]
     */
    processFrame(rgba, width, height, frameOptions = {}) {
        let activeFrame = rgba;
        let activeW = width;
        let activeH = height;

        // Apply optical pre-filters if enabled
        if (this.filterMoire || frameOptions.filterMoire) {
            activeFrame = suppressMoirePattern(activeFrame, activeW, activeH);
        }
        const shear = frameOptions.rollingShutterShear || this.rollingShutterShear;
        if (shear && Math.abs(shear) >= 0.5) {
            activeFrame = correctRollingShutter(activeFrame, activeW, activeH, shear);
        }

        // Geometric Normalization / Rectification
        const needGeom = this.geometricCorrection === true ||
            (this.geometricCorrection === 'auto' && (this.candidateQuad || this.lockedHomography || frameOptions.candidateQuad || frameOptions.homography));

        if (needGeom || frameOptions.rectify) {
            const hCandidate = frameOptions.homography || this.lockedHomography;
            const qCandidate = frameOptions.candidateQuad || this.candidateQuad;

            const rectRes = estimateAndRectifyCameraFrame(activeFrame, activeW, activeH, {
                candidateQuad: qCandidate,
                homography: hCandidate,
                canonicalW: 1280,
                canonicalH: 720
            });

            if (rectRes && rectRes.rectifiedRgba) {
                activeFrame = rectRes.rectifiedRgba;
                activeW = 1280;
                activeH = 720;
                if (!this.lockedHomography && rectRes.homography) {
                    this.lockedHomography = rectRes.homography;
                    this.detectedGeometricParams = rectRes.parameters;
                }
            }
        }

        // If crop window is not locked yet, run blind crop search using SYNC correlation
        if (!this.lockedCropWindow) {
            const searchResult = findBestCropHypothesis(activeFrame, activeW, activeH, CROP_HYPOTHESES);
            this.lockedCropWindow = searchResult.bestHypothesis;
            this.detectedHypothesisName = searchResult.bestHypothesis.name;

            const { bitScores } = extractMultiRegionCorrelations(
                activeFrame,
                activeW,
                activeH,
                this.lockedCropWindow,
                searchResult.residual
            );

            let frameEnergy = 0;
            for (let i = 0; i < TOTAL_PAYLOAD_BITS; i++) {
                frameEnergy += Math.abs(bitScores[i]);
                this.accumulatedScores[i] += bitScores[i];
                this.accumulatedHits[i]++;
            }

            this.framesAnalyzed++;
            if ((frameEnergy / TOTAL_PAYLOAD_BITS) > 0.05) {
                this.framesWithSignal++;
            }
            return;
        }

        // Process frame with locked crop window
        const { bitScores } = extractMultiRegionCorrelations(activeFrame, activeW, activeH, this.lockedCropWindow);

        let frameEnergy = 0;
        for (let i = 0; i < TOTAL_PAYLOAD_BITS; i++) {
            frameEnergy += Math.abs(bitScores[i]);
            this.accumulatedScores[i] += bitScores[i];
            this.accumulatedHits[i]++;
        }

        this.framesAnalyzed++;
        const avgFrameEnergy = frameEnergy / TOTAL_PAYLOAD_BITS;
        if (avgFrameEnergy > 0.05) {
            this.framesWithSignal++;
        }
    }

    /**
     * Decodes the accumulated correlation vector and verifies the payload.
     *
     * @returns {Object} Forensic extraction report.
     */
    finalize() {
        if (this.framesAnalyzed === 0) {
            return {
                detected: false,
                copyId: null,
                confidence: 0,
                framesAnalyzed: 0,
                framesWithSignal: 0,
                cropWindow: null,
                geometricTransform: null,
                error: 'No frames analyzed'
            };
        }

        // Threshold accumulated correlation into binary bits
        const extractedBits = new Uint8Array(TOTAL_PAYLOAD_BITS);
        const margins = new Float64Array(TOTAL_PAYLOAD_BITS);

        let sumMargin = 0;
        for (let i = 0; i < TOTAL_PAYLOAD_BITS; i++) {
            const hits = Math.max(1, this.accumulatedHits[i]);
            const score = this.accumulatedScores[i] / hits;
            extractedBits[i] = score > 0 ? 1 : 0;
            margins[i] = Math.abs(score);
            sumMargin += margins[i];
        }

        const meanMargin = sumMargin / TOTAL_PAYLOAD_BITS;

        // Calculate variance of margins to estimate SNR
        let varSum = 0;
        for (let i = 0; i < TOTAL_PAYLOAD_BITS; i++) {
            const diff = margins[i] - meanMargin;
            varSum += diff * diff;
        }
        const stdMargin = Math.sqrt(varSum / TOTAL_PAYLOAD_BITS) || 1e-6;

        // Decode payload bits
        const payloadResult = decodeBitsToPayload(extractedBits);

        // Calculate empirical confidence score [0.00 to 1.00]
        let confidence = 0.0;
        if (payloadResult.valid) {
            const snr = meanMargin / stdMargin;
            confidence = Math.min(0.99, Math.max(0.70, (snr / (snr + 0.3))));
            confidence = Math.round(confidence * 100) / 100;
        }

        return {
            detected: payloadResult.valid,
            copyId: payloadResult.valid ? (payloadResult.copyId || null) : null,
            confidence: payloadResult.valid ? confidence : 0.0,
            framesAnalyzed: this.framesAnalyzed,
            framesWithSignal: this.framesWithSignal,
            crcResult: payloadResult.crcMatch || false,
            syncResult: payloadResult.syncMatch || false,
            crcMatch: payloadResult.crcMatch || false,
            syncMatch: payloadResult.syncMatch || false,
            cropHypothesis: this.detectedHypothesisName || 'clean',
            cropWindow: this.lockedCropWindow,
            geometricTransform: this.lockedHomography ? {
                homography: this.lockedHomography,
                parameters: this.detectedGeometricParams
            } : null,
            error: payloadResult.valid ? null : (payloadResult.error || 'CRC/Sync mismatch')
        };
    }
}
