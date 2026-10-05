// tools/forensic-poc/run-poc-suite.js
// ─────────────────────────────────────────────────────────────────────────────
// VERIFY FLUX FORENSIC WATERMARK POC: AUTOMATED BENCHMARK & ATTACK SUITE
//
// Generates realistic test video using FFmpeg, modulates Copy-ID watermark at
// playback resolution, simulates clean digital capture and 8 distortion attacks,
// and measures real recovery rates and confidence scores.
// ─────────────────────────────────────────────────────────────────────────────

import { spawn } from 'node:child_process';
import { mkdir, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { encodePayloadToBits } from './payload.js';
import { modulateWatermark, STRENGTH_PRESETS } from './watermarkCore.js';
import { ForensicDecoder } from './decoder.js';

const TEST_COPY_ID = 'vf-7xK9mP2qR4vL8tWs';
const WRONG_COPY_ID = 'vf-AbCdEfGhIjKlMnOp';
const WIDTH = 1280;
const HEIGHT = 720;
const FPS = 30;
const DURATION_SEC = 3;
const TOTAL_FRAMES = FPS * DURATION_SEC; // 90 frames
const OUT_DIR = join(process.cwd(), 'tools', 'forensic-poc', 'temp_artifacts');

function runCommand(cmd, args) {
    return new Promise((resolve, reject) => {
        const proc = spawn(cmd, args, { stdio: ['pipe', 'pipe', 'pipe'] });
        let stderr = '';
        proc.stderr.on('data', (d) => { stderr += d.toString(); });
        proc.on('close', (code) => {
            if (code === 0) resolve();
            else reject(new Error(`Command ${cmd} exited with code ${code}: ${stderr}`));
        });
        proc.on('error', reject);
    });
}

/**
 * Generates synthetic realistic video frames in RGBA buffer format.
 * Includes moving shapes, gradients, and naturalistic luminance variation.
 */
function createSyntheticFrame(frameIndex, width, height) {
    const rgba = new Uint8Array(width * height * 4);
    const t = frameIndex / FPS;

    for (let y = 0; y < height; y++) {
        const ny = y / height;
        for (let x = 0; x < width; x++) {
            const nx = x / width;
            const idx = (y * width + x) * 4;

            // Smooth diagonal gradient + moving color bars
            const wave = Math.sin(nx * 6 + t * 2) * Math.cos(ny * 4 + t);
            const r = Math.floor(128 + 90 * Math.sin(nx * 3.14 + wave));
            const g = Math.floor(128 + 80 * Math.cos(ny * 3.14 - wave));
            const b = Math.floor(140 + 70 * Math.sin((nx + ny) * 2 + t));

            rgba[idx] = Math.max(0, Math.min(255, r));
            rgba[idx + 1] = Math.max(0, Math.min(255, g));
            rgba[idx + 2] = Math.max(0, Math.min(255, b));
            rgba[idx + 3] = 255;
        }
    }
    return rgba;
}

/**
 * Reads raw RGBA frames from an MP4 video file using FFmpeg pipe.
 */
async function decodeVideoToFrames(videoPath, targetWidth = WIDTH, targetHeight = HEIGHT, maxFrames = TOTAL_FRAMES) {
    return new Promise((resolve, reject) => {
        const proc = spawn('ffmpeg', [
            '-i', videoPath,
            '-vf', `scale=${targetWidth}:${targetHeight}`,
            '-f', 'rawvideo',
            '-pix_fmt', 'rgba',
            '-'
        ]);

        const frameBytes = targetWidth * targetHeight * 4;
        let buffer = Buffer.alloc(0);
        const frames = [];

        proc.stdout.on('data', (chunk) => {
            buffer = Buffer.concat([buffer, chunk]);
            while (buffer.length >= frameBytes && frames.length < maxFrames) {
                const frameBuf = new Uint8Array(buffer.subarray(0, frameBytes));
                frames.push(frameBuf);
                buffer = buffer.subarray(frameBytes);
            }
        });

        proc.stderr.on('data', () => {});
        proc.on('close', (code) => {
            if (code === 0 || frames.length > 0) resolve(frames);
            else reject(new Error(`Failed to decode frames from ${videoPath}`));
        });
        proc.on('error', reject);
    });
}

/**
 * Encodes an array of RGBA frames into an MP4 file using FFmpeg with specific encoding flags.
 */
function encodeFramesToMp4(frames, outputPath, ffmpegArgs = []) {
    return new Promise((resolve, reject) => {
        const defaultArgs = [
            '-y',
            '-f', 'rawvideo',
            '-pix_fmt', 'rgba',
            '-s', `${WIDTH}x${HEIGHT}`,
            '-r', String(FPS),
            '-i', '-',
            '-c:v', 'libx264',
            '-preset', 'ultrafast',
            '-pix_fmt', 'yuv420p',
            ...ffmpegArgs,
            outputPath
        ];

        const proc = spawn('ffmpeg', defaultArgs);
        proc.on('error', reject);
        proc.on('close', (code) => {
            if (code === 0) resolve();
            else reject(new Error(`ffmpeg encode failed with code ${code}`));
        });

        for (const frame of frames) {
            proc.stdin.write(frame);
        }
        proc.stdin.end();
    });
}

async function main() {
    console.log('─────────────────────────────────────────────────────────────────────────────');
    console.log('VERIFY FLUX: FORENSIC WATERMARK & DECODER POC TEST SUITE');
    console.log('─────────────────────────────────────────────────────────────────────────────');
    console.log(`Resolution : ${WIDTH}x${HEIGHT} (${HEIGHT}p)`);
    console.log(`Frame Rate : ${FPS} fps`);
    console.log(`Duration   : ${DURATION_SEC} s (${TOTAL_FRAMES} frames)`);
    console.log(`Copy ID    : ${TEST_COPY_ID}`);
    console.log('─────────────────────────────────────────────────────────────────────────────\n');

    await mkdir(OUT_DIR, { recursive: true });

    // ── Phase 1: Generate & Benchmark Compositor Modulation ─────────────────────
    console.log('1. Generating synthetic frames & benchmarking watermark compositor...');
    const originalFrames = [];
    const watermarkedFrames = [];
    const payloadBits = encodePayloadToBits(TEST_COPY_ID);

    const frameTimes = [];

    for (let f = 0; f < TOTAL_FRAMES; f++) {
        const frame = createSyntheticFrame(f, WIDTH, HEIGHT);
        originalFrames.push(frame);

        // Benchmark modulation step
        const modFrame = new Uint8Array(frame);
        const t0 = performance.now();
        modulateWatermark(modFrame, WIDTH, HEIGHT, payloadBits, STRENGTH_PRESETS['medium']);
        const t1 = performance.now();

        frameTimes.push(t1 - t0);
        watermarkedFrames.push(modFrame);
    }

    const avgFrameTime = frameTimes.reduce((a, b) => a + b, 0) / frameTimes.length;
    const maxFrameTime = Math.max(...frameTimes);
    const estimatedFps = 1000 / avgFrameTime;

    console.log(`   ✓ Average modulation time : ${avgFrameTime.toFixed(2)} ms / frame`);
    console.log(`   ✓ Maximum modulation time : ${maxFrameTime.toFixed(2)} ms / frame`);
    console.log(`   ✓ Max rendering capacity  : ~${Math.round(estimatedFps)} FPS on single CPU core`);

    // ── Phase 2: Encode Clean Digital Master ────────────────────────────────────
    const cleanMasterPath = join(OUT_DIR, 'master_watermarked.mp4');
    console.log(`\n2. Encoding watermarked digital master to ${cleanMasterPath}...`);
    await encodeFramesToMp4(watermarkedFrames, cleanMasterPath, ['-crf', '18']);
    console.log('   ✓ Master MP4 encoded successfully (CRF 18 clean digital capture).');

    // ── Phase 3: Run Baseline Clean Decoder Test ────────────────────────────────
    console.log('\n3. Testing perfect digital capture (direct in-memory + decoded MP4)...');
    const directDecoder = new ForensicDecoder();
    for (const frame of watermarkedFrames) {
        directDecoder.processFrame(frame, WIDTH, HEIGHT);
    }
    const directResult = directDecoder.finalize();
    console.log('   In-memory capture result:', JSON.stringify(directResult, null, 2));

    if (!directResult.detected || directResult.copyId !== TEST_COPY_ID) {
        console.error('FATAL: Direct in-memory decode failed! Halting test suite.');
        process.exit(1);
    }
    console.log('   ✓ In-memory baseline: 100% Copy ID recovery confirmed.');

    // ── Phase 4: Attack & Recompression Variants ────────────────────────────────
    console.log('\n4. Generating and testing distortion variants...');

    const variants = [
        {
            name: 'Original (Clean Capture)',
            path: cleanMasterPath,
            create: async () => {},
            expectedWidth: WIDTH,
            expectedHeight: HEIGHT
        },
        {
            name: '10% Center Crop',
            path: join(OUT_DIR, 'var_crop_center_10.mp4'),
            create: async (src, dst) => {
                await runCommand('ffmpeg', ['-y', '-i', src, '-vf', 'crop=in_w*0.90:in_h*0.90,scale=1280:720', '-c:v', 'libx264', '-crf', '20', dst]);
            },
            expectedWidth: WIDTH,
            expectedHeight: HEIGHT
        },
        {
            name: '15% Center Crop',
            path: join(OUT_DIR, 'var_crop_center_15.mp4'),
            create: async (src, dst) => {
                await runCommand('ffmpeg', ['-y', '-i', src, '-vf', 'crop=in_w*0.85:in_h*0.85,scale=1280:720', '-c:v', 'libx264', '-crf', '20', dst]);
            },
            expectedWidth: WIDTH,
            expectedHeight: HEIGHT
        },
        {
            name: '20% Center Crop',
            path: join(OUT_DIR, 'var_crop_center_20.mp4'),
            create: async (src, dst) => {
                await runCommand('ffmpeg', ['-y', '-i', src, '-vf', 'crop=in_w*0.80:in_h*0.80,scale=1280:720', '-c:v', 'libx264', '-crf', '20', dst]);
            },
            expectedWidth: WIDTH,
            expectedHeight: HEIGHT
        },
        {
            name: '25% Center Crop',
            path: join(OUT_DIR, 'var_crop_center_25.mp4'),
            create: async (src, dst) => {
                await runCommand('ffmpeg', ['-y', '-i', src, '-vf', 'crop=in_w*0.75:in_h*0.75,scale=1280:720', '-c:v', 'libx264', '-crf', '20', dst]);
            },
            expectedWidth: WIDTH,
            expectedHeight: HEIGHT
        },
        {
            name: '20% Left Crop',
            path: join(OUT_DIR, 'var_crop_left_20.mp4'),
            create: async (src, dst) => {
                await runCommand('ffmpeg', ['-y', '-i', src, '-vf', 'crop=in_w*0.80:in_h:in_w*0.20:0,scale=1280:720', '-c:v', 'libx264', '-crf', '20', dst]);
            },
            expectedWidth: WIDTH,
            expectedHeight: HEIGHT
        },
        {
            name: '20% Right Crop',
            path: join(OUT_DIR, 'var_crop_right_20.mp4'),
            create: async (src, dst) => {
                await runCommand('ffmpeg', ['-y', '-i', src, '-vf', 'crop=in_w*0.80:in_h:0:0,scale=1280:720', '-c:v', 'libx264', '-crf', '20', dst]);
            },
            expectedWidth: WIDTH,
            expectedHeight: HEIGHT
        },
        {
            name: '20% Top Crop',
            path: join(OUT_DIR, 'var_crop_top_20.mp4'),
            create: async (src, dst) => {
                await runCommand('ffmpeg', ['-y', '-i', src, '-vf', 'crop=in_w:in_h*0.80:0:in_h*0.20,scale=1280:720', '-c:v', 'libx264', '-crf', '20', dst]);
            },
            expectedWidth: WIDTH,
            expectedHeight: HEIGHT
        },
        {
            name: '20% Bottom Crop',
            path: join(OUT_DIR, 'var_crop_bottom_20.mp4'),
            create: async (src, dst) => {
                await runCommand('ffmpeg', ['-y', '-i', src, '-vf', 'crop=in_w:in_h*0.80:0:0,scale=1280:720', '-c:v', 'libx264', '-crf', '20', dst]);
            },
            expectedWidth: WIDTH,
            expectedHeight: HEIGHT
        },
        {
            name: 'Asymmetric Crop (15% Left, 10% Top)',
            path: join(OUT_DIR, 'var_crop_asym.mp4'),
            create: async (src, dst) => {
                await runCommand('ffmpeg', ['-y', '-i', src, '-vf', 'crop=in_w*0.85:in_h*0.90:in_w*0.15:in_h*0.10,scale=1280:720', '-c:v', 'libx264', '-crf', '20', dst]);
            },
            expectedWidth: WIDTH,
            expectedHeight: HEIGHT
        },
        {
            name: 'Crop 15% + Resize to 480p',
            path: join(OUT_DIR, 'var_crop_resize_480p.mp4'),
            create: async (src, dst) => {
                await runCommand('ffmpeg', ['-y', '-i', src, '-vf', 'crop=in_w*0.85:in_h*0.85,scale=854:480', '-c:v', 'libx264', '-crf', '22', dst]);
            },
            expectedWidth: 854,
            expectedHeight: 480
        },
        {
            name: 'Crop 15% + H.264 CRF 23',
            path: join(OUT_DIR, 'var_crop_crf23.mp4'),
            create: async (src, dst) => {
                await runCommand('ffmpeg', ['-y', '-i', src, '-vf', 'crop=in_w*0.85:in_h*0.85,scale=1280:720', '-c:v', 'libx264', '-crf', '23', '-preset', 'fast', dst]);
            },
            expectedWidth: WIDTH,
            expectedHeight: HEIGHT
        },
        {
            name: 'Crop 15% + H.264 CRF 32',
            path: join(OUT_DIR, 'var_crop_crf32.mp4'),
            create: async (src, dst) => {
                await runCommand('ffmpeg', ['-y', '-i', src, '-vf', 'crop=in_w*0.85:in_h*0.85,scale=1280:720', '-c:v', 'libx264', '-crf', '32', '-preset', 'fast', dst]);
            },
            expectedWidth: WIDTH,
            expectedHeight: HEIGHT
        },
        {
            name: 'H.264 Moderate (CRF 23)',
            path: join(OUT_DIR, 'var_h264_mod.mp4'),
            create: async (src, dst) => {
                await runCommand('ffmpeg', ['-y', '-i', src, '-c:v', 'libx264', '-crf', '23', '-preset', 'medium', dst]);
            },
            expectedWidth: WIDTH,
            expectedHeight: HEIGHT
        },
        {
            name: 'H.264 Heavy (CRF 32)',
            path: join(OUT_DIR, 'var_h264_heavy.mp4'),
            create: async (src, dst) => {
                await runCommand('ffmpeg', ['-y', '-i', src, '-c:v', 'libx264', '-crf', '32', '-preset', 'fast', dst]);
            },
            expectedWidth: WIDTH,
            expectedHeight: HEIGHT
        },
        {
            name: '720p Resize (Scale cycle)',
            path: join(OUT_DIR, 'var_720p.mp4'),
            create: async (src, dst) => {
                await runCommand('ffmpeg', ['-y', '-i', src, '-vf', 'scale=1280:720,scale=1280:720', '-c:v', 'libx264', '-crf', '20', dst]);
            },
            expectedWidth: 1280,
            expectedHeight: 720
        },
        {
            name: '480p Resize (Down & Up)',
            path: join(OUT_DIR, 'var_480p.mp4'),
            create: async (src, dst) => {
                await runCommand('ffmpeg', ['-y', '-i', src, '-vf', 'scale=854:480,scale=1280:720', '-c:v', 'libx264', '-crf', '22', dst]);
            },
            expectedWidth: WIDTH,
            expectedHeight: HEIGHT
        },
        {
            name: 'Brightness/Contrast (+15% B, +20% C)',
            path: join(OUT_DIR, 'var_brightness.mp4'),
            create: async (src, dst) => {
                await runCommand('ffmpeg', ['-y', '-i', src, '-vf', 'eq=brightness=0.15:contrast=1.2', '-c:v', 'libx264', '-crf', '20', dst]);
            },
            expectedWidth: WIDTH,
            expectedHeight: HEIGHT
        },
        {
            name: 'Moderate Gaussian Blur (sigma=1.5)',
            path: join(OUT_DIR, 'var_blur.mp4'),
            create: async (src, dst) => {
                await runCommand('ffmpeg', ['-y', '-i', src, '-vf', 'gblur=sigma=1.5', '-c:v', 'libx264', '-crf', '20', dst]);
            },
            expectedWidth: WIDTH,
            expectedHeight: HEIGHT
        }
    ];

    const results = [];

    for (const v of variants) {
        process.stdout.write(`   Testing [${v.name}]... `);
        if (v.create) {
            try {
                await v.create(cleanMasterPath, v.path);
            } catch (err) {
                console.log(`Generation error: ${err.message}`);
                results.push({ variant: v.name, copyId: 'ERROR', confidence: 0, frames: 0, status: 'GEN_FAIL' });
                continue;
            }
        }

        // Decode video file back to frames
        const decodedFrames = await decodeVideoToFrames(v.path, v.expectedWidth, v.expectedHeight);

        // Process through decoder
        const decoder = new ForensicDecoder();
        for (const f of decodedFrames) {
            decoder.processFrame(f, v.expectedWidth, v.expectedHeight);
        }
        const outcome = decoder.finalize();

        const success = outcome.detected && outcome.copyId === TEST_COPY_ID;
        console.log(success ? `SUCCESS (Conf: ${outcome.confidence})` : `FAILED (${outcome.error || 'mismatch'})`);

        results.push({
            variant: v.name,
            copyId: outcome.copyId || 'none',
            confidence: outcome.confidence,
            frames: outcome.framesAnalyzed,
            status: success ? 'PASS' : 'FAIL'
        });
    }

    // ── Phase 5: False Negative / False Positive Test ───────────────────────────
    console.log('\n5. Testing false positive rejection (unwatermarked video)...');
    const falseDecoder = new ForensicDecoder();
    for (const frame of originalFrames) {
        falseDecoder.processFrame(frame, WIDTH, HEIGHT);
    }
    const falseResult = falseDecoder.finalize();
    console.log('   Unwatermarked video result:', JSON.stringify(falseResult, null, 2));

    const falsePositiveRejected = !falseResult.detected && falseResult.confidence === 0;
    console.log(`   ✓ False positive rejected: ${falsePositiveRejected ? 'YES (PASS)' : 'NO (FAIL)'}`);

    // ── Phase 6: Output Results Table ──────────────────────────────────────────
    console.log('\n─────────────────────────────────────────────────────────────────────────────');
    console.log('FORENSIC WATERMARK ATTACK MATRIX RESULTS:');
    console.log('─────────────────────────────────────────────────────────────────────────────');
    console.log('| Variant                                    | Copy ID Recovered   | Conf | Frames | Result |');
    console.log('|--------------------------------------------|---------------------|-----:|-------:|:------:|');
    for (const r of results) {
        const nameCol = r.variant.padEnd(42, ' ');
        const idCol = r.copyId.padEnd(19, ' ');
        const confCol = r.confidence.toFixed(2).padStart(4, ' ');
        const framesCol = String(r.frames).padStart(6, ' ');
        const resCol = r.status.padEnd(6, ' ');
        console.log(`| ${nameCol} | ${idCol} | ${confCol} | ${framesCol} | ${resCol} |`);
    }
    console.log('─────────────────────────────────────────────────────────────────────────────\n');

    // Save JSON report
    const reportData = {
        testCopyId: TEST_COPY_ID,
        benchmark: {
            resolution: `${WIDTH}x${HEIGHT}`,
            fps: FPS,
            durationSec: DURATION_SEC,
            avgFrameTimeMs: Math.round(avgFrameTime * 100) / 100,
            maxFrameTimeMs: Math.round(maxFrameTime * 100) / 100,
            estimatedFps: Math.round(estimatedFps)
        },
        results,
        falsePositiveRejected
    };

    await writeFile(join(OUT_DIR, 'poc-results.json'), JSON.stringify(reportData, null, 2));
    console.log(`Full report saved to: ${join(OUT_DIR, 'poc-results.json')}`);
}

main().catch(err => {
    console.error('POC run failed:', err);
    process.exit(1);
});
