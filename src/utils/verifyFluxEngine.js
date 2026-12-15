// utils/verifyFluxEngine.js
// ─────────────────────────────────────────────────────────────────────────────
// V3 ARCHITECTURE OVERVIEW — 2-FILE OUTPUT
// ─────────────────────────────────────────
// Studio produces exactly two files per video:
//   • <name>.html — player/engine with small inline vars only
//   • <name>.bin  — raw encrypted brick (binary, NOT base64)
//
// Both files must be uploaded to the same folder on any static host
// (S3, Cloudflare Pages, Netlify, Vercel, GitHub Pages). The player
// fetches segments from .bin via HTTP Range requests.
//
// KEY INSIGHT — WINDOWED FFMPEG PROCESSING:
//   Instead of processing the entire file through pass1+pass2 (which hits
//   WASM's ~4GB memory ceiling for large sources), we process in 60-second
//   time windows. Each window's MEMFS output is ~500MB–1GB, well within
//   the ceiling. Brain (moov) is kept from window 0 only.
//
// KEY CHANGES FROM V2:
//   1. processVerifyFluxVideo uses windowed -ss/-t/-copyts per window
//   2. generateSmartAsset outputs { htmlHandle, binHandle } — no base64 step
//   3. Player template uses Range-fetch with prefetch + ManagedMediaSource
//   4. No manifest.json, no BRICK_B64, no zip
//
// CRYPTO ARCHITECTURE (unchanged from V2):
//   INGEST:
//     a. Client encrypts segments with random tempKeys[]
//     b. Client calls /api/save → server stores brain + asset_secret → returns assetID
//     c. Client calls /api/unlock with its RSA pubkey → server returns transportKey
//        (encrypted with RSA) — yes, this happens right after save, just once
//     d. Client uses transportKey to AES-GCM encrypt the tempKeys[] → ENC_KEYS_B64
//     e. ENC_KEYS_B64 is embedded in the HTML asset (safe — useless without transportKey)
//
//   PLAYBACK:
//     f. Viewer's client calls /api/unlock with its RSA pubkey + assetID
//     g. Server re-derives the SAME transportKey from stored asset_secret
//     h. Returns it RSA-encrypted
//     i. Client decrypts → gets transportKey → decrypts ENC_KEYS_B64 → gets tempKeys[]
//     j. Fetches .bin segments via Range requests → decrypts → plays video
//
// This means:
//   ✓ tempKeys never touch the network in plaintext
//   ✓ ENC_KEYS_B64 in HTML is useless without the vault
//   ✓ Server is fully stateless for playback (just HMAC math)
//   ✓ Kill switch works: killed=true → vault returns 403 → no transportKey
//   ✓ .bin is raw binary (no base64) — 25% smaller output, faster export
//   ✓ Player starts painting after 1st segment fetch, not full download
// ─────────────────────────────────────────────────────────────────────────────

import { FFmpeg } from '@ffmpeg/ffmpeg';
import { toBlobURL } from '@ffmpeg/util';
// fetchFile removed — we use WORKERFS mount for zero-copy input instead

let ffmpeg = new FFmpeg();

const loadFFmpegInstance = async (inst) => {
    if (inst.loaded) return;
    try {
        const origin = (typeof window !== 'undefined' && window.location?.origin) ? window.location.origin : '';
        if (origin) {
            try {
                await inst.load({
                    coreURL: await toBlobURL(`${origin}/ffmpeg/ffmpeg-core.js`, 'text/javascript'),
                    wasmURL: await toBlobURL(`${origin}/ffmpeg/ffmpeg-core.wasm`, 'application/wasm')
                });
                console.log('[Engine] Loaded FFmpeg core from local assets');
                return;
            } catch (localErr) {
                console.warn('[Engine] Local FFmpeg core load failed, falling back to CDN:', localErr);
            }
        }
        const baseURL = 'https://unpkg.com/@ffmpeg/core@0.12.6/dist/esm';
        await inst.load({
            coreURL: await toBlobURL(`${baseURL}/ffmpeg-core.js`, 'text/javascript'),
            wasmURL: await toBlobURL(`${baseURL}/ffmpeg-core.wasm`, 'application/wasm')
        });
        console.log('[Engine] Loaded FFmpeg core from CDN');
    } catch (e) {
        console.warn('[Engine] toBlobURL failed, falling back to default inst.load():', e);
        await inst.load();
    }
};

// ─── Constants ────────────────────────────────────────────────────────────────
const SEGMENT_SIZE = 2 * 1024 * 1024; // 2MB per segment — good balance for MSE
const WINDOW_SECONDS = 60;            // 60s per FFmpeg processing window

// ffmpeg.wasm accumulates internal WASM state across exec() calls that
// eventually causes "index out of bounds" corruption (typically after ~100-120
// execs). Re-creating the FFmpeg instance is the only reliable fix.
const REINIT_INTERVAL = 20; // Reinit every 20 windows (= 40 exec calls)

// ─── Helpers ──────────────────────────────────────────────────────────────────

const uint8ToBase64 = (uint8) => {
    let binary = '';
    const chunkSize = 8192;
    for (let i = 0; i < uint8.length; i += chunkSize)
        binary += String.fromCharCode.apply(null, uint8.subarray(i, i + chunkSize));
    return btoa(binary);
};

const base64ToBytes = (b64) => {
    const bin = atob(b64.replace(/\s/g, ''));
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
};

const readUint32 = (u8, o) =>
    (u8[o] * 16777216) + (u8[o+1] * 65536) + (u8[o+2] * 256) + u8[o+3];

const readBoxType = (u8, o) =>
    String.fromCharCode(u8[o+4], u8[o+5], u8[o+6], u8[o+7]);

const patchFtypBrand = (uint8) => {
    if (uint8[4]===0x66 && uint8[5]===0x74 && uint8[6]===0x79 && uint8[7]===0x70) {
        const p = new Uint8Array(uint8);
        p[8]=0x69; p[9]=0x73; p[10]=0x6f; p[11]=0x6d;
        console.log('[Engine] ftyp brand patched → isom');
        return p;
    }
    return uint8;
};

// ─── Filename Sanitization ────────────────────────────────────────────────────

function sanitizeBasename(originalFilename) {
    const nameOnly = originalFilename.replace(/\.[^./\\]+$/, '');
    const slug = nameOnly
        .normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
        .replace(/[^a-zA-Z0-9-_]+/g, '-')
        .replace(/-+/g, '-').replace(/^-|-$/g, '')
        .toLowerCase();
    return slug || ('video-' + Date.now());
}

// ─── MP4 Box Helpers ──────────────────────────────────────────────────────────

const removeUdtaFromBrain = (uint8) => {
    let offset = 0;
    while (offset < uint8.length - 8) {
        const size = readUint32(uint8, offset);
        const type = readBoxType(uint8, offset);
        if (type === 'moov') {
            let inner = offset + 8;
            while (inner < offset + size - 8) {
                const iSize = readUint32(uint8, inner);
                const iType = readBoxType(uint8, inner);
                if (iType === 'udta') {
                    const out = new Uint8Array(uint8.length - iSize);
                    out.set(uint8.slice(0, inner), 0);
                    out.set(uint8.slice(inner + iSize), inner);
                    const nm = size - iSize;
                    out[offset]   = (nm>>>24)&0xff; out[offset+1] = (nm>>>16)&0xff;
                    out[offset+2] = (nm>>>8) &0xff; out[offset+3] =  nm      &0xff;
                    console.log('[Engine] udta removed (' + iSize + ' bytes)');
                    return out;
                }
                if (iSize < 8) break;
                inner += iSize;
            }
            break;
        }
        if (size < 8) break;
        offset += size;
    }
    return uint8;
};

const detectCodec = (uint8) => {
    for (let i = 0; i < uint8.length - 10; i++) {
        // H.264: avcC box
        if (uint8[i]===0x61&&uint8[i+1]===0x76&&uint8[i+2]===0x63&&uint8[i+3]===0x43) {
            const p = uint8[i+5].toString(16).padStart(2,'0').toUpperCase();
            const c = uint8[i+6].toString(16).padStart(2,'0').toUpperCase();
            const l = uint8[i+7].toString(16).padStart(2,'0').toUpperCase();
            console.log('[Engine] Video codec: avc1.' + p + c + l);
            return 'avc1.' + p + c + l;
        }
        // H.265: hvcC box
        if (uint8[i]===0x68&&uint8[i+1]===0x76&&uint8[i+2]===0x63&&uint8[i+3]===0x43)
            return 'hev1.1.6.L93.B0';
        // AV1: av1C box
        if (uint8[i]===0x61&&uint8[i+1]===0x76&&uint8[i+2]===0x31&&uint8[i+3]===0x43) {
            // Parse av1C: profile (3 bits), level (5 bits), tier (1 bit) from byte at i+4
            const configByte = uint8[i+4];
            const profile = (configByte >> 5) & 0x07;
            const level = configByte & 0x1f;
            const tierBit = (uint8[i+5] >> 7) & 0x01;
            const tier = tierBit === 0 ? 'M' : 'H';
            const codec = `av01.${profile}.${String(level).padStart(2,'0')}${tier}.08`;
            console.log('[Engine] Video codec:', codec);
            return codec;
        }
    }
    return 'avc1.42E01E';
};

const detectAudioCodec = (uint8) => {
    for (let i = 0; i < uint8.length - 20; i++) {
        if (uint8[i]===0x65&&uint8[i+1]===0x73&&uint8[i+2]===0x64&&uint8[i+3]===0x73) {
            let o = i + 12;
            if (uint8[o] !== 0x03) continue;
            o++; while (uint8[o] & 0x80) o++; o++; o += 3;
            if (uint8[o] !== 0x04) continue;
            o++; while (uint8[o] & 0x80) o++; o++; o += 13;
            if (uint8[o] !== 0x05) continue;
            o++; while (uint8[o] & 0x80) o++; o++;
            const t = (uint8[o] >> 3) & 0x1f;
            console.log('[Engine] Audio codec: mp4a.40.' + (t||2));
            return 'mp4a.40.' + (t === 0 ? 2 : t);
        }
    }
    return 'mp4a.40.2';
};

// ─── OPFS Helpers ─────────────────────────────────────────────────────────────

// Walk MP4 top-level boxes from an OPFS file to find the brain/brick split point.
// Reads only 8-byte box headers, then extracts the brain (small) into memory.
// Returns { brainBytes, brickOffset } — brickOffset is where moof/mdat starts.
const splitFragmentedMp4FromOPFS = async (fileHandle) => {
    const file = await fileHandle.getFile();
    let offset = 0, splitIndex = -1, foundMoov = false;
    const log = [];
    while (offset < file.size - 8) {
        const headerBuf = await file.slice(offset, offset + 8).arrayBuffer();
        const header = new Uint8Array(headerBuf);
        const size = readUint32(header, 0);
        const type = String.fromCharCode(header[4], header[5], header[6], header[7]);
        log.push('  offset=' + offset + ' type=' + type + ' size=' + size);
        if (type === 'moov') foundMoov = true;
        if (type === 'moof' || type === 'mdat') { splitIndex = offset; break; }
        if (size < 8) break;
        offset += size;
    }
    console.log('[Engine] OPFS Box walk:\n' + log.join('\n'));
    if (splitIndex === -1) throw new Error(
        'Failed to locate moof/mdat in OPFS file. ' +
        (foundMoov ? 'moov found but no moof.' : 'moov not found — FFmpeg output corrupt?')
    );
    // Extract brain (everything before split point) into memory — typically 50KB–2MB
    const brainBuf = await file.slice(0, splitIndex).arrayBuffer();
    const brainBytes = new Uint8Array(brainBuf);
    return { brainBytes, brickOffset: splitIndex };
};

// Names of temporary OPFS files used during processing.
const OPFS_FILES = [
    'vf_defrag.mp4', 'vf_fragmented.mp4', 'vf_encrypted.bin', 'vf_output.html',
    'vf_window_defrag.mp4', 'vf_window_frag.mp4'
];

// Clean up all temporary OPFS files created during processing.
// Also cleans up any leftover FFmpeg segment files (vf_seg_NNN.mp4).
export const cleanupOPFS = async () => {
    try {
        const root = await navigator.storage.getDirectory();
        for (const name of OPFS_FILES) {
            try { await root.removeEntry(name); } catch (e) { /* file may not exist */ }
        }
        // Clean up any leftover segment files from FFmpeg pass 2
        for await (const [name] of root) {
            if (name.startsWith('vf_seg_') && name.endsWith('.mp4')) {
                try { await root.removeEntry(name); } catch (e) { /* ok */ }
            }
        }
        console.log('[Engine] OPFS cleanup complete');
    } catch (e) {
        console.warn('[Engine] OPFS cleanup failed:', e);
    }
};

// Chunk size for shuttling data between WASM FS and OPFS.
// 16MB is a good balance — small enough to avoid memory pressure,
// large enough to avoid excessive I/O overhead.
const SHUTTLE_CHUNK_SIZE = 16 * 1024 * 1024; // 16MB

// Shuttle a file from WASM FS to an OPFS writable stream in chunks.
// The browser's OPFS FileSystemWritableFileStream.write() API caps at 2GB per
// single write call, so we MUST write in smaller chunks.
const shuttleWasmToOPFS = async (ffmpegInst, wasmFileName, opfsWritable, onChunkProgress) => {
    console.log('[Engine] Shuttling', wasmFileName, 'to OPFS...');
    let data = await ffmpegInst.readFile(wasmFileName);
    // Write in SHUTTLE_CHUNK_SIZE (16MB) chunks to stay under the 2GB OPFS write limit
    const totalSize = data.byteLength;
    let written = 0;
    while (written < totalSize) {
        const end = Math.min(written + SHUTTLE_CHUNK_SIZE, totalSize);
        // We MUST allocate a new Uint8Array (and thus a fresh ArrayBuffer) here.
        // Even though subarray() creates a small 16MB view, it shares the massive 
        // >2GB backing ArrayBuffer. Some browsers (like Chrome/V8) reject ANY write
        // if the underlying backing buffer exceeds 2GB, throwing DOMException.
        const chunk = new Uint8Array(data.subarray(written, end));
        await opfsWritable.write(chunk);
        written = end;
        if (onChunkProgress) onChunkProgress(written, totalSize);
    }
    data = null; // Release for GC immediately
    await opfsWritable.close();
    await ffmpegInst.deleteFile(wasmFileName);
    console.log('[Engine] Shuttled', (totalSize / 1024 / 1024).toFixed(1), 'MB to OPFS');
};

// AES-CTR encrypt a single segment.
// Zero IV is safe here because each segment has its own unique random key.
const aesEncryptSegment = async (plain, keyBytes) => {
    const iv = new Uint8Array(16); // zero IV — safe with unique-per-segment key
    const ck = await crypto.subtle.importKey('raw', keyBytes, { name: 'AES-CTR' }, false, ['encrypt']);
    return new Uint8Array(await crypto.subtle.encrypt(
        { name: 'AES-CTR', counter: iv, length: 128 }, ck, plain
    ));
};

// Encrypt the tempKeys array with AES-256-GCM using the transport key from vault.
// The IV is random and prepended to the ciphertext.
const encryptTempKeys = async (tempKeys, transportKeyHex) => {
    const keyBytes = new Uint8Array(transportKeyHex.match(/.{2}/g).map(h => parseInt(h, 16)));
    const iv       = crypto.getRandomValues(new Uint8Array(12));
    const ck       = await crypto.subtle.importKey('raw', keyBytes, { name: 'AES-GCM' }, false, ['encrypt']);
    const plain    = new TextEncoder().encode(JSON.stringify(tempKeys));
    const cipher   = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, tagLength: 128 }, ck, plain);
    // Prepend IV (12 bytes) to ciphertext+tag
    const result   = new Uint8Array(12 + cipher.byteLength);
    result.set(iv, 0);
    result.set(new Uint8Array(cipher), 12);
    return uint8ToBase64(result);
};

// Perform the vault handshake to get the transport key.
// ingestToken (optional): pass during ingest to bypass domain whitelist.
// At playback time, no token is passed — whitelist check applies instead.
const fetchTransportKey = async (assetID, vaultBaseUrl, ingestToken = null) => {
    const keyPair = await crypto.subtle.generateKey(
        { name: 'RSA-OAEP', modulusLength: 2048, publicExponent: new Uint8Array([1,0,1]), hash: 'SHA-256' },
        false, ['decrypt']
    );
    const pubKeyDer = await crypto.subtle.exportKey('spki', keyPair.publicKey);
    const pubKeyB64 = uint8ToBase64(new Uint8Array(pubKeyDer));

    const body = { publicKey: pubKeyB64 };
    if (ingestToken) body.ingestToken = ingestToken;

    const res = await fetch(`${vaultBaseUrl}/api/unlock?assetID=${assetID}`, {
        method:  'POST',
        headers: { 'Content-Type': 'application/json' },
        body:    JSON.stringify(body)
    });

    if (!res.ok) {
        const err = await res.json().catch(() => ({ error: `HTTP ${res.status}` }));
        throw new Error('Vault denied: ' + (err.error || res.status));
    }

    const payload = await res.json();

    // RSA-decrypt the session key, then AES-GCM-decrypt the payload
    const wrappedKey = base64ToBytes(payload.wrappedKey);
    const sessionKey = await crypto.subtle.decrypt({ name: 'RSA-OAEP' }, keyPair.privateKey, wrappedKey);
    const aesKey     = await crypto.subtle.importKey('raw', sessionKey, { name: 'AES-GCM' }, false, ['decrypt']);
    const iv         = base64ToBytes(payload.iv);
    const ct         = base64ToBytes(payload.ciphertext);
    const tag        = base64ToBytes(payload.tag);
    const combined   = new Uint8Array(ct.length + tag.length);
    combined.set(ct, 0); combined.set(tag, ct.length);
    const plain      = await crypto.subtle.decrypt({ name: 'AES-GCM', iv, tagLength: 128 }, aesKey, combined);
    return JSON.parse(new TextDecoder().decode(plain)); // { brain, transportKey, segmentCount }
};

// ─── Public API ───────────────────────────────────────────────────────────────

export const processVerifyFluxVideo = async (file, onProgress) => {
    if (!ffmpeg.loaded) await loadFFmpegInstance(ffmpeg);

    // Progress layout (0-90%, caller handles 90-100%):
    //   Each window gets an equal share of the 0-90% range.
    //   Within each window:
    //     0-40%   = FFmpeg pass 1 (defrag)
    //     40-45%  = Shuttle pass 1 to OPFS
    //     45-75%  = FFmpeg pass 2 (fragment)
    //     75-80%  = Shuttle pass 2 to OPFS
    //     80-100% = Split + encrypt segments

    const reportProgress = (pct, label) => {
        if (onProgress) onProgress({ pct: Math.round(pct), label });
    };

    // Mutable state for per-exec FFmpeg progress mapping
    let ffmpegPctBase = 0;
    let ffmpegPctRange = 0;
    let ffmpegPhaseLabel = '';

    // Duration detection from FFmpeg log output
    let totalDuration = null;

    const logHandler = ({ message }) => {
        if (message === 'Aborted()' || message === 'Aborted') return;
        console.log('[FFmpeg]', message);
        // Capture duration from FFmpeg input analysis (first occurrence only)
        if (totalDuration === null) {
            const match = message.match(/Duration:\s*(\d+):(\d+):(\d+)\.(\d+)/);
            if (match) {
                totalDuration = parseInt(match[1]) * 3600 + parseInt(match[2]) * 60 +
                                parseInt(match[3]) + parseInt(match[4]) / 100;
                console.log('[Engine] Detected duration:', totalDuration.toFixed(2), 's');
            }
        }
    };

    const progressHandler = ({ progress }) => {
        const pct = Math.round(progress * 100);
        reportProgress(ffmpegPctBase + pct * ffmpegPctRange / 100, ffmpegPhaseLabel + pct + '%');
    };

    ffmpeg.on('log', logHandler);
    ffmpeg.on('progress', progressHandler);

    const opfsRoot = await navigator.storage.getDirectory();

    console.log('[Engine] Input:', file.name, (file.size / 1024 / 1024).toFixed(1), 'MB');

    // ── Mount input via WORKERFS (zero-copy — stays mounted for all windows) ──
    await ffmpeg.createDir('/input');
    await ffmpeg.mount('WORKERFS', { files: [file] }, '/input');
    const inputPath = '/input/' + file.name;

    // ── Window 0, Pass 1: defrag (also probes duration) ─────────────────────
    reportProgress(0, 'Analyzing video…');
    console.log('[Engine] Window 1: defragmenting (also probing duration)...');
    ffmpegPctBase = 0;
    ffmpegPctRange = 5; // Temporary small range until we know total windows
    ffmpegPhaseLabel = 'Analyzing… ';

    await ffmpeg.exec([
        '-probesize', '50000000', '-analyzeduration', '50000000',
        '-err_detect', 'ignore_err',
        '-ss', '0', '-t', String(WINDOW_SECONDS), '-copyts',
        '-i', inputPath, '-map', '0:v:0', '-map', '0:a:0?',
        '-c', 'copy', '-map_metadata', '-1', '-ignore_unknown',
        '-movflags', '+faststart', '-fflags', '+genpts', 'defrag.mp4'
    ]);

    // Verify FFmpeg produced output
    try {
        const files = await ffmpeg.listDir('/');
        if (!files.some(f => f.name === 'defrag.mp4')) throw new Error('not found');
    } catch (fsErr) {
        ffmpeg.off('log', logHandler);
        ffmpeg.off('progress', progressHandler);
        throw new Error(
            'FFmpeg failed to process the video. This may be caused by an unsupported codec (e.g. AV1). ' +
            'Try converting your video to H.264/MP4 format first, or upload an MP4 encoded with H.264.'
        );
    }

    // Calculate window count from probed duration
    const totalWindows = (totalDuration && totalDuration > WINDOW_SECONDS)
        ? Math.ceil(totalDuration / WINDOW_SECONDS) : 1;
    const windowPctSize = 90 / totalWindows; // Each window's share of the 0-90% range

    console.log('[Engine] Duration:', totalDuration?.toFixed(2) || 'unknown',
                's | Windows:', totalWindows);

    // ── State across windows ──
    const tempKeys = [];
    let totalSegments = 0;
    let brainBytes = null;
    let codec = null;
    let audioCodec = null;

    // Create the encrypted output brick file (persists across all windows)
    const encHandle = await opfsRoot.getFileHandle('vf_encrypted.bin', { create: true });
    const encWritable = await encHandle.createWritable();

    // ── Process each window ─────────────────────────────────────────────────
    for (let w = 0; w < totalWindows; w++) {
        const windowBase = w * windowPctSize;
        const windowStart = w * WINDOW_SECONDS;
        console.log('[Engine] === Window ' + (w + 1) + '/' + totalWindows +
                    ' (start=' + windowStart + 's) ===');

        // ── Reinit FFmpeg periodically to prevent WASM corruption ──
        if (w > 0 && w % REINIT_INTERVAL === 0) {
            console.log('[Engine] Re-initializing FFmpeg (every ' + REINIT_INTERVAL + ' windows)...');
            reportProgress(windowBase, 'Re-initializing FFmpeg…');
            try { await ffmpeg.unmount('/input'); } catch(e) { /* ok */ }
            try { await ffmpeg.deleteDir('/input'); } catch(e) { /* ok */ }
            ffmpeg.off('log', logHandler);
            ffmpeg.off('progress', progressHandler);
            await ffmpeg.terminate();
            ffmpeg = new FFmpeg();
            await loadFFmpegInstance(ffmpeg);
            ffmpeg.on('log', logHandler);
            ffmpeg.on('progress', progressHandler);
            await ffmpeg.createDir('/input');
            await ffmpeg.mount('WORKERFS', { files: [file] }, '/input');
            console.log('[Engine] FFmpeg re-initialized successfully');
        }

        // ── Pass 1: Defrag this window ──
        if (w > 0) {
            // Window 0's pass 1 already ran above (during duration probe)
            ffmpegPctBase = windowBase;
            ffmpegPctRange = windowPctSize * 0.4;
            ffmpegPhaseLabel = 'Window ' + (w + 1) + '/' + totalWindows + ' defrag… ';
            reportProgress(windowBase, 'Defragmenting window ' + (w + 1) + '/' + totalWindows + '…');

            await ffmpeg.exec([
                '-probesize', '50000000', '-analyzeduration', '50000000',
                '-err_detect', 'ignore_err',
                '-ss', String(windowStart), '-t', String(WINDOW_SECONDS), '-copyts',
                '-i', inputPath, '-map', '0:v:0', '-map', '0:a:0?',
                '-c', 'copy', '-map_metadata', '-1', '-ignore_unknown',
                '-movflags', '+faststart', '-fflags', '+genpts', 'defrag.mp4'
            ]);
        }

        // ── Shuttle defrag to OPFS ──
        const defragShuttleBase = windowBase + windowPctSize * 0.4;
        reportProgress(defragShuttleBase,
            'Window ' + (w + 1) + '/' + totalWindows + ': saving defrag…');
        const defragHandle = await opfsRoot.getFileHandle('vf_window_defrag.mp4', { create: true });
        const defragWritable = await defragHandle.createWritable();
        await shuttleWasmToOPFS(ffmpeg, 'defrag.mp4', defragWritable, (written, total) => {
            reportProgress(defragShuttleBase + (written / total) * windowPctSize * 0.05,
                'Window ' + (w + 1) + ': saving defrag… ' + Math.round(written / total * 100) + '%');
        });

        // ── Pass 2: Fragment this window ──
        const fragBase = windowBase + windowPctSize * 0.45;
        ffmpegPctBase = fragBase;
        ffmpegPctRange = windowPctSize * 0.3;
        ffmpegPhaseLabel = 'Window ' + (w + 1) + '/' + totalWindows + ' fragment… ';

        console.log('[Engine] Window ' + (w + 1) + ': fragmenting...');
        const defragFile = await defragHandle.getFile();
        await ffmpeg.createDir('/winpass2');
        await ffmpeg.mount('WORKERFS', { files: [defragFile] }, '/winpass2');

        await ffmpeg.exec([
            '-i', '/winpass2/' + defragFile.name, '-map', '0:v:0', '-map', '0:a:0?',
            '-c:v', 'copy', '-c:a', 'copy', '-map_metadata', '-1',
            '-movflags', 'frag_keyframe+empty_moov+default_base_moof+omit_tfhd_offset',
            '-frag_duration', '2000000', '-brand', 'isom', '-use_editlist', '0',
            'fragmented.mp4'
        ]);

        await ffmpeg.unmount('/winpass2');
        await ffmpeg.deleteDir('/winpass2');

        // ── Shuttle fragmented to OPFS ──
        const fragShuttleBase = windowBase + windowPctSize * 0.75;
        reportProgress(fragShuttleBase,
            'Window ' + (w + 1) + '/' + totalWindows + ': saving fragment…');
        const fragHandle = await opfsRoot.getFileHandle('vf_window_frag.mp4', { create: true });
        const fragWritable = await fragHandle.createWritable();
        await shuttleWasmToOPFS(ffmpeg, 'fragmented.mp4', fragWritable, (written, total) => {
            reportProgress(fragShuttleBase + (written / total) * windowPctSize * 0.05,
                'Window ' + (w + 1) + ': saving fragment… ' + Math.round(written / total * 100) + '%');
        });

        // ── Split brain/brick from this window's fragmented output ──
        const { brainBytes: windowBrain, brickOffset } = await splitFragmentedMp4FromOPFS(fragHandle);

        if (w === 0) {
            // Window 0: keep brain (canonical moov), detect codecs
            brainBytes = removeUdtaFromBrain(patchFtypBrand(windowBrain));
            codec = detectCodec(brainBytes);
            audioCodec = detectAudioCodec(brainBytes);
            console.log('[Engine] Brain:', brainBytes.length, 'B | Codec:', codec, '| Audio:', audioCodec);
        } else {
            // Later windows: discard their empty_moov header, only take moof/mdat
            console.log('[Engine] Window ' + (w + 1) +
                        ': discarding header (' + brickOffset + ' B), taking brick from offset');
        }

        // ── Encrypt segments from this window's brick region ──
        const encBase = windowBase + windowPctSize * 0.8;
        const fragFile = await fragHandle.getFile();
        const brickSize = fragFile.size - brickOffset;
        const windowSegments = Math.ceil(brickSize / SEGMENT_SIZE);

        console.log('[Engine] Window ' + (w + 1) + ': encrypting ' + windowSegments + ' segments...');
        for (let i = 0; i < windowSegments; i++) {
            const segStart = brickOffset + (i * SEGMENT_SIZE);
            const segEnd = Math.min(segStart + SEGMENT_SIZE, fragFile.size);
            // Read one 2MB segment from OPFS
            const plainBuf = await fragFile.slice(segStart, segEnd).arrayBuffer();
            const plain = new Uint8Array(plainBuf);
            const key = crypto.getRandomValues(new Uint8Array(32));
            const enc = await aesEncryptSegment(plain, key);
            // Append encrypted segment to the persistent brick file
            await encWritable.write(enc);
            tempKeys.push([...key].map(b => b.toString(16).padStart(2, '0')).join(''));
            totalSegments++;

            const windowEncPct = ((i + 1) / windowSegments) * windowPctSize * 0.2;
            reportProgress(encBase + windowEncPct,
                'Window ' + (w + 1) + ': encrypting ' + (i + 1) + '/' + windowSegments);

            // Log periodically
            if ((i + 1) % 50 === 0 || i === 0 || i === windowSegments - 1) {
                console.log('[Engine] Window ' + (w + 1) + ' encrypting segment ' + (i + 1) + '/' + windowSegments +
                            ' (global ' + totalSegments + ')');
            }
        }

        // ── Cleanup this window's temp files ──
        try { await opfsRoot.removeEntry('vf_window_defrag.mp4'); } catch (e) { /* ok */ }
        try { await opfsRoot.removeEntry('vf_window_frag.mp4'); } catch (e) { /* ok */ }
    }

    // ── Finalize ──
    await encWritable.close();

    // Unmount source input
    await ffmpeg.unmount('/input');
    await ffmpeg.deleteDir('/input');

    // Remove FFmpeg event handlers to avoid accumulation on repeated calls
    ffmpeg.off('log', logHandler);
    ffmpeg.off('progress', progressHandler);

    console.log('[Engine] All ' + totalWindows + ' windows processed — ' + totalSegments + ' total segments');
    console.log('[Engine] Brain:', brainBytes.length, 'B | Segments:', totalSegments,
                '| Codec:', codec, '| Audio:', audioCodec);

    return {
        brain:        uint8ToBase64(brainBytes),
        encBrickHandle: encHandle,   // OPFS FileHandle — brick data stays on disk
        tempKeys,
        segmentCount: totalSegments,
        fileName:     file.name,
        codec,
        audioCodec
    };
};

// Derive the ingest token client-side so the server can verify it.
// ingestToken = HMAC(HMAC(masterKey, assetSecret), 'ingest')
// We can't do the full HMAC here (masterKey is server-only), so instead
// the server sends us the ingestToken in the /api/save response.
// See VerifyFluxStudio.jsx — save.js returns { assetID, ingestToken }.
export const generateSmartAsset = async (data, assetID, vaultBaseUrl, ingestToken) => {
    const VAULT_URL  = (vaultBaseUrl || 'https://verify-flux.vercel.app').replace(/\/$/, '');
    const codec      = data.codec      || 'avc1.42E01E';
    const audioCodec = data.audioCodec || 'mp4a.40.2';

    if (!ingestToken) {
        throw new Error('ingestToken is required for generateSmartAsset — check /api/save returns it');
    }

    console.log('[Engine] Fetching transport key for key encryption (ingest mode)...');
    // Pass ingestToken so the server bypasses the domain whitelist for this call.
    const authData = await fetchTransportKey(assetID, VAULT_URL, ingestToken);

    if (!authData.transportKey) {
        throw new Error('Vault did not return a transport key');
    }

    // Encrypt the tempKeys array with the transport key.
    // ENC_KEYS_B64 is safe to embed in the HTML — useless without the vault.
    console.log('[Engine] Encrypting temp keys with transport key...');
    const encKeysB64 = await encryptTempKeys(data.tempKeys, authData.transportKey);

    // ── Derive output filenames from sanitized basename ──
    const basename    = sanitizeBasename(data.fileName);
    const binFileName  = basename + '.bin';
    const htmlFileName = basename + '.html';

    // ── The encrypted brick is already in OPFS as 'vf_encrypted.bin' ──
    // No base64 encoding needed — this IS the .bin output (raw binary).
    // This skips the entire base64 streaming step, making export faster.
    const binHandle = data.encBrickHandle;
    const binFile   = await binHandle.getFile();
    const brickTotalSize = binFile.size;

    // ── Write the compact HTML player to OPFS ──
    const opfsRoot   = await navigator.storage.getDirectory();
    const htmlHandle  = await opfsRoot.getFileHandle('vf_output.html', { create: true });
    const htmlWritable = await htmlHandle.createWritable();
    await htmlWritable.write(generateHtmlPlayer({
        fileName:     data.fileName,
        assetID,
        vaultUrl:     VAULT_URL,
        codec,
        audioCodec,
        encKeysB64,
        segmentCount: data.segmentCount,
        segmentSize:  SEGMENT_SIZE,
        brickFile:    binFileName,
        brickTotalSize,
    }));
    await htmlWritable.close();

    console.log('[Engine] 2-file asset generated:',
                htmlFileName, '(player) +', binFileName,
                '(' + (brickTotalSize / 1024 / 1024).toFixed(1) + ' MB brick)');

    return { htmlHandle, binHandle, htmlFileName, binFileName };
};

// ─── HTML Player Template ─────────────────────────────────────────────────────
// Single function that returns the complete HTML player document.
// Contains only small inline vars (brain from vault, encrypted key blob,
// BRICK_FILE, SEGMENT_SIZE, BRICK_TOTAL_SIZE). No brick data, no manifest.
// The player fetches encrypted segments from .bin via HTTP Range requests.

function generateHtmlPlayer({ fileName, assetID, vaultUrl, codec, audioCodec,
                               encKeysB64, segmentCount, segmentSize,
                               brickFile, brickTotalSize }) {
    const cleanTitle = (fileName || 'Video').replace(/\.[^./\\]+$/, '');
    return `<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>${cleanTitle}</title>
    <style>
        * { margin: 0; padding: 0; box-sizing: border-box; }
        html, body {
            width: 100%; height: 100%; background: #000; overflow: hidden;
            font-family: "YouTube Sans", Roboto, Arial, sans-serif;
            user-select: none; -webkit-user-select: none;
        }
        #player-container {
            position: relative; width: 100%; height: 100%; background: #000;
            display: flex; align-items: center; justify-content: center;
            overflow: hidden; cursor: default;
        }
        #player-container.idle { cursor: none; }
        #player {
            position: absolute; width: 100%; height: 100%; object-fit: contain; background: #000;
            display: block; opacity: 0; pointer-events: none; z-index: 1;
        }
        #vf-compositor-canvas {
            position: absolute; width: 100%; height: 100%; object-fit: contain; background: #000;
            display: block; z-index: 2;
        }

        /* YouTube Big Center Play Button */
        #center-play-btn {
            position: absolute; top: 50%; left: 50%;
            transform: translate(-50%, -50%);
            width: 68px; height: 48px;
            background: rgba(33, 33, 33, 0.85);
            border-radius: 12px;
            display: flex; align-items: center; justify-content: center;
            cursor: pointer; z-index: 20;
            transition: transform 0.15s ease, background 0.15s ease, box-shadow 0.15s ease;
            box-shadow: 0 4px 16px rgba(0,0,0,0.6);
        }
        #center-play-btn:hover {
            background: #ff0000;
            transform: translate(-50%, -50%) scale(1.1);
            box-shadow: 0 0 24px rgba(255, 0, 0, 0.6);
        }
        #center-play-btn svg {
            width: 24px; height: 24px; fill: #ffffff; margin-left: 2px;
        }

        /* YouTube Center Buffering Spinner */
        #buffer-spinner {
            position: absolute; top: 50%; left: 50%;
            transform: translate(-50%, -50%);
            width: 64px; height: 64px;
            pointer-events: none; z-index: 21; display: none;
        }
        #buffer-spinner svg {
            width: 100%; height: 100%;
            animation: yt-spin 1.2s linear infinite;
        }
        @keyframes yt-spin {
            0% { transform: rotate(0deg); }
            100% { transform: rotate(360deg); }
        }

        /* YouTube Center Action Ripple */
        #action-ripple {
            position: absolute; top: 50%; left: 50%;
            transform: translate(-50%, -50%) scale(0.8);
            width: 72px; height: 72px; border-radius: 50%;
            background: rgba(0, 0, 0, 0.65);
            display: flex; align-items: center; justify-content: center;
            pointer-events: none; z-index: 19; opacity: 0;
            transition: transform 0.35s cubic-bezier(0.1, 0.9, 0.2, 1), opacity 0.35s ease;
        }
        #action-ripple.animate {
            transform: translate(-50%, -50%) scale(1.3);
            opacity: 1;
        }
        #action-ripple svg { width: 32px; height: 32px; fill: #ffffff; }

        /* Top Title Bar */
        .yt-title-bar {
            position: absolute; top: 0; left: 0; right: 0; height: 60px;
            background: linear-gradient(to bottom, rgba(0,0,0,0.7) 0%, transparent 100%);
            display: flex; align-items: center; padding: 0 16px;
            z-index: 15; transition: opacity 0.25s ease; pointer-events: none;
        }
        .yt-title-text {
            color: #ffffff; font-size: 15px; font-weight: 500; letter-spacing: 0.2px;
            text-shadow: 0 1px 3px rgba(0,0,0,0.8);
            white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 85%;
        }

        /* Bottom Controls Bar */
        .yt-controls-bar {
            position: absolute; bottom: 0; left: 0; right: 0;
            background: linear-gradient(to top, rgba(0,0,0,0.85) 0%, rgba(0,0,0,0.4) 60%, transparent 100%);
            padding: 0 12px 8px; z-index: 15; transition: opacity 0.25s ease;
            display: flex; flex-direction: column;
        }
        #player-container.idle .yt-controls-bar,
        #player-container.idle .yt-title-bar {
            opacity: 0; pointer-events: none;
        }

        /* Progress Scrubber */
        .yt-progress-container {
            width: 100%; height: 16px; display: flex; align-items: center;
            cursor: pointer; position: relative;
        }
        .yt-progress-bg {
            width: 100%; height: 3px; background: rgba(255, 255, 255, 0.25);
            position: relative; border-radius: 2px; transition: height 0.1s ease;
        }
        .yt-progress-container:hover .yt-progress-bg { height: 5px; }
        .yt-progress-buffered {
            position: absolute; left: 0; top: 0; bottom: 0; width: 0%;
            background: rgba(255, 255, 255, 0.45); border-radius: 2px;
        }
        .yt-progress-played {
            position: absolute; left: 0; top: 0; bottom: 0; width: 0%;
            background: #ff0000; border-radius: 2px;
        }
        .yt-scrubber-knob {
            position: absolute; top: 50%; width: 12px; height: 12px;
            background: #ff0000; border-radius: 50%;
            transform: translate(-50%, -50%) scale(0);
            transition: transform 0.1s ease; box-shadow: 0 0 4px rgba(0,0,0,0.5);
        }
        .yt-progress-container:hover .yt-scrubber-knob {
            transform: translate(-50%, -50%) scale(1);
        }

        /* Controls Row */
        .yt-controls-row {
            display: flex; align-items: center; justify-content: space-between;
            height: 36px; margin-top: 2px;
        }
        .yt-left-controls, .yt-right-controls {
            display: flex; align-items: center; gap: 10px;
        }
        .yt-btn {
            background: none; border: none; color: #fff; cursor: pointer;
            width: 36px; height: 36px; display: flex; align-items: center;
            justify-content: center; padding: 0; border-radius: 50%;
            transition: opacity 0.15s ease;
        }
        .yt-btn:hover { opacity: 0.85; }
        .yt-btn svg { width: 22px; height: 22px; fill: #ffffff; }

        /* Volume */
        .yt-volume-wrap { display: flex; align-items: center; }
        .yt-volume-slider {
            width: 0px; height: 4px; background: rgba(255,255,255,0.3);
            border-radius: 2px; margin-left: 0; position: relative;
            cursor: pointer; overflow: hidden;
            transition: width 0.2s ease, margin-left 0.2s ease;
        }
        .yt-volume-wrap:hover .yt-volume-slider {
            width: 52px; margin-left: 6px;
        }
        .yt-volume-fill {
            width: 100%; height: 100%; background: #ffffff; border-radius: 2px;
        }

        /* Time */
        .yt-time-text {
            color: #dddddd; font-size: 12px; white-space: nowrap; margin-left: 4px;
        }

        /* Error Screen (YouTube Unavailable Style) */
        #error-screen {
            position: absolute; inset: 0; background: #0f0f0f;
            display: none; flex-direction: column; align-items: center;
            justify-content: center; z-index: 30; color: #fff;
            text-align: center; padding: 24px;
        }
        .yt-error-icon { width: 64px; height: 64px; margin-bottom: 16px; fill: #aaaaaa; }
        .yt-error-title { font-size: 19px; font-weight: 600; margin-bottom: 8px; color: #f1f1f1; }
        .yt-error-desc { font-size: 14px; color: #aaaaaa; max-width: 440px; line-height: 1.5; margin-bottom: 20px; }
        .yt-retry-btn {
            background: rgba(255, 255, 255, 0.1); color: #3ea6ff;
            border: 1px solid rgba(255, 255, 255, 0.2); padding: 8px 20px;
            border-radius: 18px; font-size: 14px; font-weight: 500;
            cursor: pointer; transition: all 0.2s ease;
        }
        .yt-retry-btn:hover {
            background: rgba(62, 166, 255, 0.15); border-color: #3ea6ff;
        }

        /* Watermarks */
        #wm-s {
            position: fixed; top: 0; left: 0; width: 100%; height: 100%;
            pointer-events: none; z-index: 10; display: none; align-items: center;
            justify-content: center; opacity: .012; color: #fff; font-size: 1.8vw;
            font-weight: bold; font-family: monospace; text-align: center;
            word-break: break-all; user-select: none; white-space: pre-wrap;
        }
        #wm-d {
            position: fixed; pointer-events: none; z-index: 11; display: none;
            opacity: .018; color: #fff; font-size: 1.1vw; font-weight: bold;
            font-family: monospace; user-select: none; transition: top 2s ease, left 2s ease;
        }

        /* Capture Guard Overlay */
        #capture-guard-overlay {
            position: absolute; inset: 0; width: 100%; height: 100%;
            background: #000000; color: #ffffff; display: none; flex-direction: column;
            align-items: center; justify-content: center; z-index: 25; text-align: center;
            padding: 24px; user-select: none; -webkit-user-select: none;
        }
        .cg-shield-icon {
            width: 56px; height: 56px; border-radius: 50%;
            background: rgba(239, 68, 68, 0.15); display: flex; align-items: center;
            justify-content: center; margin-bottom: 16px; border: 1px solid rgba(239, 68, 68, 0.3);
        }
        .cg-shield-icon svg { width: 28px; height: 28px; stroke: #ef4444; }
        .cg-title { font-size: 19px; font-weight: 600; margin-bottom: 8px; color: #f1f1f1; }
        .cg-desc { font-size: 14px; color: #aaaaaa; max-width: 440px; line-height: 1.5; margin-bottom: 12px; }
        .cg-hint { font-size: 12px; color: #666666; }
    </style>
</head>
<body>
    <div id="player-container">
        <video id="player" playsinline disableRemotePlayback></video>
        <canvas id="vf-compositor-canvas"></canvas>

        <!-- Top Title Bar -->
        <div class="yt-title-bar" id="title-bar">
            <div class="yt-title-text">${cleanTitle}</div>
        </div>

        <!-- Big Center Play Button (YouTube style) -->
        <div id="center-play-btn" title="Play">
            <svg viewBox="0 0 24 24"><path d="M8 5v14l11-7z"/></svg>
        </div>

        <!-- Center Buffering Spinner (YouTube style) -->
        <div id="buffer-spinner">
            <svg viewBox="0 0 100 100">
                <circle cx="50" cy="50" r="38" stroke="rgba(255,255,255,0.2)" stroke-width="7" fill="none"/>
                <circle cx="50" cy="50" r="38" stroke="#ffffff" stroke-width="7" stroke-dasharray="60 200" stroke-linecap="round" fill="none"/>
            </svg>
        </div>

        <!-- Center Action Ripple -->
        <div id="action-ripple">
            <svg id="action-icon" viewBox="0 0 24 24"><path d="M8 5v14l11-7z"/></svg>
        </div>

        <!-- YouTube Bottom Controls Bar -->
        <div class="yt-controls-bar" id="controls-bar">
            <!-- Progress Bar -->
            <div class="yt-progress-container" id="progress-container">
                <div class="yt-progress-bg">
                    <div class="yt-progress-buffered" id="progress-buffered"></div>
                    <div class="yt-progress-played" id="progress-played"></div>
                    <div class="yt-scrubber-knob" id="scrubber-knob"></div>
                </div>
            </div>

            <div class="yt-controls-row">
                <div class="yt-left-controls">
                    <!-- Play / Pause Button -->
                    <button class="yt-btn" id="play-btn" title="Play (k)">
                        <svg id="play-icon" viewBox="0 0 24 24"><path d="M8 5v14l11-7z"/></svg>
                    </button>

                    <!-- Volume Button & Slider -->
                    <div class="yt-volume-wrap">
                        <button class="yt-btn" id="volume-btn" title="Mute (m)">
                            <svg id="volume-icon" viewBox="0 0 24 24"><path d="M3 9v6h4l5 5V4L7 9H3zm13.5 3c0-1.77-1.02-3.29-2.5-4.03v8.05c1.48-.73 2.5-2.25 2.5-4.02zM14 3.23v2.06c2.89.86 5 3.54 5 6.71s-2.11 5.85-5 6.71v2.06c4.01-.91 7-4.49 7-8.77s-2.99-7.86-7-8.77z"/></svg>
                        </button>
                        <div class="yt-volume-slider" id="volume-slider">
                            <div class="yt-volume-fill" id="volume-fill"></div>
                        </div>
                    </div>

                    <!-- Time Display -->
                    <div class="yt-time-text" id="time-display">0:00 / 0:00</div>
                </div>

                <div class="yt-right-controls">
                    <!-- Fullscreen Button -->
                    <button class="yt-btn" id="fullscreen-btn" title="Fullscreen (f)">
                        <svg id="fs-icon" viewBox="0 0 24 24"><path d="M7 14H5v5h5v-2H7v-3zm-2-4h2V7h3V5H5v5zm12 7h-3v2h5v-5h-2v3zM14 5v2h3v3h2V5h-5z"/></svg>
                    </button>
                </div>
            </div>
        </div>

        <!-- YouTube Style Error / Unavailable Screen -->
        <div id="error-screen">
            <svg class="yt-error-icon" viewBox="0 0 24 24"><path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm1 15h-2v-2h2v2zm0-4h-2V7h2v6z"/></svg>
            <div class="yt-error-title" id="error-title">Video unavailable</div>
            <div class="yt-error-desc" id="error-desc">This video cannot be played.</div>
            <button class="yt-retry-btn" id="retry-btn">Try again</button>
        </div>

        <!-- Capture Guard Overlay -->
        <div id="capture-guard-overlay" role="alert" aria-live="assertive">
            <div class="cg-shield-icon">
                <svg viewBox="0 0 24 24" fill="none" stroke="#ef4444" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                    <rect x="2" y="2" width="20" height="20" rx="2.18" ry="2.18"></rect>
                    <line x1="7" y1="2" x2="7" y2="22"></line>
                    <line x1="17" y1="2" x2="17" y2="22"></line>
                    <line x1="2" y1="12" x2="22" y2="12"></line>
                    <line x1="2" y1="7" x2="7" y2="7"></line>
                    <line x1="2" y1="17" x2="7" y2="17"></line>
                    <line x1="17" y1="17" x2="22" y2="17"></line>
                    <line x1="17" y1="7" x2="22" y2="7"></line>
                </svg>
            </div>
            <div class="cg-title" id="cg-title">Playback Unavailable</div>
            <div class="cg-desc" id="cg-desc">Playback is unavailable while screen capture is active.</div>
            <div class="cg-hint">Please stop screen recording or display sharing to continue.</div>
        </div>

        <!-- Watermarks -->
        <div id="wm-s"></div>
        <div id="wm-d"></div>
    </div>

<script>
// ── Asset constants ──
var ENC_KEYS_B64     = '${encKeysB64}';
var ASSET_ID         = '${assetID}';
var VAULT_URL        = '${vaultUrl}';
var CODEC            = '${codec}';
var AUDIO            = '${audioCodec}';
var MIME_TYPE        = 'video/mp4; codecs="' + CODEC + ', ' + AUDIO + '"';
var TOTAL_SEGS       = ${segmentCount};
var SEG_SIZE         = ${segmentSize};
var BRICK_FILE       = '${brickFile}';
var BRICK_TOTAL_SIZE = ${brickTotalSize};

// ── Resolve .bin URL relative to this page's location ──
var BRICK_URL = new URL(BRICK_FILE, location.href).href;

// ── DOM References ──
var playerContainer  = document.getElementById('player-container');
var player           = document.getElementById('player');
var compositorCanvas = document.getElementById('vf-compositor-canvas');
var centerPlayBtn    = document.getElementById('center-play-btn');
var bufferSpinner    = document.getElementById('buffer-spinner');
var actionRipple     = document.getElementById('action-ripple');
var actionIcon       = document.getElementById('action-icon');
var playBtn          = document.getElementById('play-btn');
var playIcon         = document.getElementById('play-icon');
var volumeBtn        = document.getElementById('volume-btn');
var volumeIcon       = document.getElementById('volume-icon');
var volumeSlider     = document.getElementById('volume-slider');
var volumeFill       = document.getElementById('volume-fill');
var timeDisplay      = document.getElementById('time-display');
var progressContainer= document.getElementById('progress-container');
var progressBuffered = document.getElementById('progress-buffered');
var progressPlayed   = document.getElementById('progress-played');
var scrubberKnob     = document.getElementById('scrubber-knob');
var fullscreenBtn    = document.getElementById('fullscreen-btn');
var fsIcon           = document.getElementById('fs-icon');
var errorScreen      = document.getElementById('error-screen');
var errorTitle       = document.getElementById('error-title');
var errorDesc        = document.getElementById('error-desc');
var retryBtn         = document.getElementById('retry-btn');

// ── Segment fetching via HTTP Range requests ─────────────────────────────────
async function fetchSegment(index) {
    var start = index * SEG_SIZE;
    var end   = Math.min(start + SEG_SIZE, BRICK_TOTAL_SIZE) - 1;
    var res = await fetch(BRICK_URL, {
        headers: { Range: 'bytes=' + start + '-' + end }
    });
    if (res.status !== 206)
        console.warn('Host did not honor Range request — verify static hosting supports Range headers');
    return new Uint8Array(await res.arrayBuffer());
}

// ── Utilities ────────────────────────────────────────────────────────────────
function b64ToBytes(b64) {
    var s = atob(b64.replace(/\\s/g, ''));
    var o = new Uint8Array(s.length);
    for (var i = 0; i < s.length; i++) o[i] = s.charCodeAt(i);
    return o;
}
function bytesToB64(bytes) {
    var s = '';
    for (var i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
    return btoa(s);
}
function hexToBytes(hex) {
    var b = new Uint8Array(hex.length / 2);
    for (var i = 0; i < hex.length; i += 2) b[i/2] = parseInt(hex.substr(i,2), 16);
    return b;
}
function formatTime(sec) {
    if (!sec || isNaN(sec)) return '0:00';
    sec = Math.floor(sec);
    var m = Math.floor(sec / 60);
    var s = sec % 60;
    return m + ':' + (s < 10 ? '0' : '') + s;
}

// ── Crypto ───────────────────────────────────────────────────────────────────
async function hybridDecrypt(privateKey, payload) {
    var wk  = b64ToBytes(payload.wrappedKey);
    var sk  = await crypto.subtle.decrypt({ name: 'RSA-OAEP' }, privateKey, wk);
    var ak  = await crypto.subtle.importKey('raw', sk, { name: 'AES-GCM' }, false, ['decrypt']);
    var iv  = b64ToBytes(payload.iv);
    var ct  = b64ToBytes(payload.ciphertext);
    var tag = b64ToBytes(payload.tag);
    var cb  = new Uint8Array(ct.length + tag.length);
    cb.set(ct, 0); cb.set(tag, ct.length);
    return new TextDecoder().decode(
        await crypto.subtle.decrypt({ name: 'AES-GCM', iv: iv, tagLength: 128 }, ak, cb)
    );
}

async function decryptKeyBlob(encKeysB64, transportKeyHex) {
    var raw    = b64ToBytes(encKeysB64);
    var iv     = raw.slice(0, 12);
    var ct     = raw.slice(12);
    var keyB   = hexToBytes(transportKeyHex);
    var ck     = await crypto.subtle.importKey('raw', keyB, { name: 'AES-GCM' }, false, ['decrypt']);
    var plain  = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: iv, tagLength: 128 }, ck, ct);
    return JSON.parse(new TextDecoder().decode(plain));
}

async function decryptSegment(encBytes, keyHex) {
    var k  = hexToBytes(keyHex);
    var iv = new Uint8Array(16);
    var ck = await crypto.subtle.importKey('raw', k, { name: 'AES-CTR' }, false, ['decrypt']);
    return new Uint8Array(
        await crypto.subtle.decrypt({ name: 'AES-CTR', counter: iv, length: 128 }, ck, encBytes)
    );
}

// ── Vault handshake ───────────────────────────────────────────────────────────
async function vaultHandshake() {
    var kp = await crypto.subtle.generateKey(
        { name: 'RSA-OAEP', modulusLength: 2048, publicExponent: new Uint8Array([1,0,1]), hash: 'SHA-256' },
        false, ['decrypt']
    );
    var pubDer = await crypto.subtle.exportKey('spki', kp.publicKey);
    var pubB64 = bytesToB64(new Uint8Array(pubDer));

    var res = await fetch(VAULT_URL + '/api/unlock?assetID=' + ASSET_ID, {
        method:  'POST',
        headers: { 'Content-Type': 'application/json' },
        body:    JSON.stringify({ publicKey: pubB64 })
    });
    if (!res.ok) {
        var err = {};
        try { err = await res.json(); } catch(e) {}
        throw new Error(err.error || ('Vault denied: ' + res.status));
    }
    var payload = await res.json();
    return JSON.parse(await hybridDecrypt(kp.privateKey, payload));
}

// ── MSE helper ────────────────────────────────────────────────────────────────
function appendBuffer(sb, chunk) {
    return new Promise(function(res, rej) {
        function ok() { sb.removeEventListener('error', er); res(); }
        function er() {
            sb.removeEventListener('updateend', ok);
            var e = sb.error;
            rej(new Error('SourceBuffer error: ' + (e ? e.code + ' ' + e.message : 'unknown')));
        }
        sb.addEventListener('updateend', ok, { once: true });
        sb.addEventListener('error',     er, { once: true });
        try { sb.appendBuffer(chunk); }
        catch(e) {
            sb.removeEventListener('updateend', ok);
            sb.removeEventListener('error',     er);
            rej(new Error('appendBuffer sync throw: ' + e.message));
        }
    });
}

// ── Watermarks ────────────────────────────────────────────────────────────────
async function initWatermarks() {
    var ip = 'unknown';
    try { ip = (await (await fetch('https://api.ipify.org?format=json')).json()).ip; } catch(e) {}
    var copyLabel = window.VF_COPY_ID || 'unassigned-copy';
    var wms = document.getElementById('wm-s');
    var wmd = document.getElementById('wm-d');
    if (!wms || !wmd) return;
    if (window.VF_WATERMARK_TIMER) clearInterval(window.VF_WATERMARK_TIMER);
    if (window.VF_WATERMARK_MOVE_TIMER) clearInterval(window.VF_WATERMARK_MOVE_TIMER);
    var variants = [
        function() { return copyLabel + ' | ' + ip + ' | ' + window.location.hostname; },
        function() { return 'VERIFY FLUX COPY ' + copyLabel + ' | ' + new Date().toISOString().slice(0,19); },
        function() { return copyLabel + ' | SESSION ' + ((window.VF_SESSION_ID || 'pending').slice(-8)); }
    ];
    var variantIndex = 0;
    function renderWatermark() {
        var stamp = variants[variantIndex % variants.length]();
        wms.textContent = stamp + '\\n' + stamp + '\\n' + stamp;
        wms.style.opacity = (0.014 + Math.random() * 0.012).toFixed(3);
        wmd.textContent = copyLabel + '\\n' + new Date().toISOString().slice(0,19);
        wmd.style.opacity = (0.022 + Math.random() * 0.016).toFixed(3);
        variantIndex++;
    }
    function moveDynamicWatermark() {
        wmd.style.left = (8 + Math.random() * 76) + 'vw';
        wmd.style.top = (8 + Math.random() * 76) + 'vh';
    }
    renderWatermark();
    moveDynamicWatermark();
    wms.style.display = 'flex';
    wmd.style.display = 'block';
    window.VF_WATERMARK_TIMER = setInterval(renderWatermark, 12000);
    window.VF_WATERMARK_MOVE_TIMER = setInterval(moveDynamicWatermark, 18000);
}

// ── Session tracking ──────────────────────────────────────────────────────────
var SESSION_ID = null;
var SESSION_TOKEN = null;
async function startSession() {
    try {
        var r = await fetch(VAULT_URL + '/api/checkpoint', {
            method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ assetID: ASSET_ID, viewerURL: window.location.href })
        });
        var session = await r.json();
        if (!r.ok || !session.sessionID || !session.sessionToken) return;
        SESSION_ID = session.sessionID;
        SESSION_TOKEN = session.sessionToken;
        window.VF_SESSION_ID = SESSION_ID;
        window.VF_COPY_ID = session.copyID || 'unassigned-copy';
        if (forensicWatermark) forensicWatermark.setCopyId(window.VF_COPY_ID);
        initWatermarks();
    } catch(e) {}
}
async function pingSession(cp) {
    if (!SESSION_ID) return;
    try {
        var response = await fetch(VAULT_URL + '/api/checkpoint', {
            method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ assetID: ASSET_ID, sessionID: SESSION_ID, sessionToken: SESSION_TOKEN, checkpoint: cp })
        });
        if (response.status === 403) {
            player.pause(); player.src = '';
            showError('Playback copy revoked', 'This viewing copy has been revoked by the owner.', false);
        }
    } catch(e) {}
}

// ── Kill switch poll ──────────────────────────────────────────────────────────
async function startKillPoll(player) {
    setInterval(async function() {
        try {
            var kp = await crypto.subtle.generateKey(
                { name: 'RSA-OAEP', modulusLength: 2048, publicExponent: new Uint8Array([1,0,1]), hash: 'SHA-256' },
                false, ['decrypt']
            );
            var pubDer = await crypto.subtle.exportKey('spki', kp.publicKey);
            var pubB64 = bytesToB64(new Uint8Array(pubDer));
            var r = await fetch(VAULT_URL + '/api/unlock?assetID=' + ASSET_ID, {
                method: 'POST', headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ publicKey: pubB64 })
            });
            if (r.status === 403) {
                player.pause(); player.src = '';
                showError('Video unavailable', 'This video has been deactivated by the owner.', false);
            }
        } catch(e) {}
    }, 30000);
}

// ── Error Display ─────────────────────────────────────────────────────────────
function showError(title, desc, allowRetry) {
    bufferSpinner.style.display = 'none';
    centerPlayBtn.style.display = 'none';
    var tb = document.getElementById('title-bar');
    var cb = document.getElementById('controls-bar');
    if (tb) tb.style.display = 'none';
    if (cb) cb.style.display = 'none';
    var wms = document.getElementById('wm-s');
    var wmd = document.getElementById('wm-d');
    if (wms) wms.style.display = 'none';
    if (wmd) wmd.style.display = 'none';
    if (compositorCanvas) compositorCanvas.style.display = 'none';
    if (forensicWatermark) forensicWatermark.pause();

    errorTitle.textContent = title || 'Video unavailable';
    errorDesc.textContent = desc || 'An error occurred while loading this video.';
    retryBtn.style.display = allowRetry !== false ? 'inline-block' : 'none';
    errorScreen.style.display = 'flex';
}

// ── Ripple Flash Animation (Play/Pause) ──────────────────────────────────────
var rippleTimer = null;
function flashRipple(isPlay) {
    if (!actionRipple || !actionIcon) return;
    actionIcon.innerHTML = isPlay
        ? '<path d="M8 5v14l11-7z"/>'
        : '<path d="M6 19h4V5H6v14zm8-14v14h4V5h-4z"/>';
    actionRipple.classList.remove('animate');
    void actionRipple.offsetWidth;
    actionRipple.classList.add('animate');
    clearTimeout(rippleTimer);
    rippleTimer = setTimeout(function() {
        actionRipple.classList.remove('animate');
    }, 350);
}

// ── Playback Initialization & Streaming ──────────────────────────────────────
var isInitializing = false;
var isInitialized  = false;

async function initPlayback() {
    if (captureState === 'CAPTURE_ACTIVE') {
        try { player.pause(); } catch(e) {}
        return;
    }
    if (isInitializing || isInitialized) return;
    isInitializing = true;
    errorScreen.style.display = 'none';
    centerPlayBtn.style.display = 'none';
    bufferSpinner.style.display = 'block';

    try {
        var auth = await vaultHandshake();
        var tempKeys   = await decryptKeyBlob(ENC_KEYS_B64, auth.transportKey);
        var brainBytes = b64ToBytes(auth.brain);

        var MSC = null;
        if (typeof ManagedMediaSource !== 'undefined' && ManagedMediaSource.isTypeSupported(MIME_TYPE)) {
            MSC = ManagedMediaSource;
        } else if (typeof MediaSource !== 'undefined' && MediaSource.isTypeSupported(MIME_TYPE)) {
            MSC = MediaSource;
        }

        if (!MSC) {
            // Legacy Blob fallback
            var blobParts = [brainBytes];
            for (var si = 0; si < tempKeys.length; si++) {
                var encSeg = await fetchSegment(si);
                var dec = await decryptSegment(encSeg, tempKeys[si]);
                blobParts.push(dec);
            }
            var blobUrl = URL.createObjectURL(new Blob(blobParts, { type: 'video/mp4' }));
            player.src = blobUrl;
            bufferSpinner.style.display = 'none';
            isInitialized = true;
            isInitializing = false;
            player.play().catch(function(){});
            await startSession();
            setInterval(function() { if (!player.paused) pingSession(Math.floor(player.currentTime)); }, 15000);
            initWatermarks();
            return;
        }

        if (!MSC.isTypeSupported(MIME_TYPE)) throw new Error('Codec not supported: ' + MIME_TYPE);

        var ms = new MSC();
        player.src = URL.createObjectURL(ms);
        await new Promise(function(res, rej) {
            ms.addEventListener('sourceopen', res, { once: true });
            ms.addEventListener('error',      rej, { once: true });
        });
        var sb = ms.addSourceBuffer(MIME_TYPE);

        var seg0enc = await fetchSegment(0);
        var seg0dec = await decryptSegment(seg0enc, tempKeys[0]);
        var initBuf = new Uint8Array(brainBytes.length + seg0dec.length);
        initBuf.set(brainBytes, 0);
        initBuf.set(seg0dec, brainBytes.length);
        await appendBuffer(sb, initBuf);

        bufferSpinner.style.display = 'none';
        isInitialized = true;
        isInitializing = false;

        player.play().catch(function(){});
        if (forensicWatermark) forensicWatermark.start();
        await startSession();
        setInterval(function() { if (!player.paused) pingSession(Math.floor(player.currentTime)); }, 15000);
        startKillPoll(player);
        initWatermarks();

        // Stream remaining segments
        var TARGET_BUFFER = 30;
        var prefetched = TOTAL_SEGS > 1 ? fetchSegment(1) : null;

        for (var si = 1; si < TOTAL_SEGS; si++) {
            if (ms.readyState !== 'open') break;

            if (player.buffered.length > 0) {
                var ahead = player.buffered.end(player.buffered.length - 1) - player.currentTime;
                if (ahead > TARGET_BUFFER) {
                    await new Promise(function(r) {
                        player.addEventListener('timeupdate', function chk() {
                            var a = player.buffered.length > 0
                                ? player.buffered.end(player.buffered.length - 1) - player.currentTime : 0;
                            if (a < TARGET_BUFFER / 2) {
                                player.removeEventListener('timeupdate', chk);
                                r();
                            }
                        });
                    });
                }
            }

            if (sb.buffered.length > 0) {
                var bStart = sb.buffered.start(0);
                var keep   = Math.max(0, player.currentTime - 10);
                if (keep > bStart + 1) {
                    try {
                        await new Promise(function(r) {
                            sb.addEventListener('updateend', r, { once: true });
                            sb.remove(bStart, keep);
                        });
                    } catch(e) {}
                }
            }

            var encSeg = await prefetched;
            if (si + 1 < TOTAL_SEGS) prefetched = fetchSegment(si + 1);
            var dec = await decryptSegment(encSeg, tempKeys[si]);
            await appendBuffer(sb, dec);
        }

        if (ms.readyState === 'open') ms.endOfStream();

    } catch(err) {
        console.error('Playback error:', err);
        isInitializing = false;
        var msg = (err && err.message) ? err.message : '';
        if (msg.toLowerCase().includes('deactivated') || msg.toLowerCase().includes('killed')) {
            showError('Video unavailable', 'This video has been deactivated by the owner.', false);
        } else if (msg.toLowerCase().includes('denied') || msg.toLowerCase().includes('whitelist') || msg.toLowerCase().includes('domain')) {
            showError('Video unavailable', 'Playback is restricted and not permitted on this website domain.', false);
        } else {
            showError('Video unavailable', 'Could not load video. Please try again later.', true);
        }
    }
}

// ── Play/Pause Toggle ─────────────────────────────────────────────────────────
function togglePlay() {
    if (captureState === 'CAPTURE_ACTIVE') {
        try { player.pause(); } catch(e) {}
        return;
    }
    if (!isInitialized) {
        initPlayback();
        return;
    }
    if (player.paused || player.ended) {
        player.play().catch(function(){});
        if (forensicWatermark) forensicWatermark.resume();
        flashRipple(true);
    } else {
        player.pause();
        if (forensicWatermark) forensicWatermark.pause();
        flashRipple(false);
    }
}

// ── Fullscreen Toggle ─────────────────────────────────────────────────────────
function toggleFullscreen() {
    var isFs = document.fullscreenElement || document.webkitFullscreenElement;
    if (isFs) {
        if (document.exitFullscreen) document.exitFullscreen();
        else if (document.webkitExitFullscreen) document.webkitExitFullscreen();
    } else {
        if (playerContainer.requestFullscreen) {
            playerContainer.requestFullscreen();
        } else if (playerContainer.webkitRequestFullscreen) {
            playerContainer.webkitRequestFullscreen();
        } else if (player.webkitEnterFullscreen) {
            player.webkitEnterFullscreen();
        }
    }
}

function updateFullscreenIcon() {
    var isFs = document.fullscreenElement || document.webkitFullscreenElement;
    if (fsIcon) {
        fsIcon.innerHTML = isFs
            ? '<path d="M5 16h3v3h2v-5H5v2zm3-8H5v2h5V5H8v3zm6 11h2v-3h3v-2h-5v5zm2-14v3h3v2h-5V5h-2z"/>'
            : '<path d="M7 14H5v5h5v-2H7v-3zm-2-4h2V7h3V5H5v5zm12 7h-3v2h5v-5h-2v3zM14 5v2h3v3h2V5h-5z"/>';
    }
    if (forensicWatermark) {
        forensicWatermark.updateDimensions();
        forensicWatermark.renderFrame();
    }
}
document.addEventListener('fullscreenchange', updateFullscreenIcon);
document.addEventListener('webkitfullscreenchange', updateFullscreenIcon);
window.addEventListener('resize', function() {
    if (forensicWatermark) {
        forensicWatermark.updateDimensions();
        forensicWatermark.renderFrame();
    }
});
window.addEventListener('orientationchange', function() {
    if (forensicWatermark) {
        forensicWatermark.updateDimensions();
        forensicWatermark.renderFrame();
    }
});

// ── Volume Controls ───────────────────────────────────────────────────────────
function updateVolumeUI() {
    var vol = player.muted ? 0 : player.volume;
    if (volumeFill) volumeFill.style.width = (vol * 100) + '%';
    if (volumeIcon) {
        if (vol === 0 || player.muted) {
            volumeIcon.innerHTML = '<path d="M16.5 12c0-1.77-1.02-3.29-2.5-4.03v2.21l2.45 2.45c.03-.2.05-.41.05-.63zm2.5 0c0 .94-.2 1.82-.54 2.64l1.51 1.51C20.63 14.91 21 13.5 21 12c0-4.28-2.99-7.86-7-8.77v2.06c2.89.86 5 3.54 5 6.71zM4.27 3L3 4.27 7.73 9H3v6h4l5 5v-6.73l4.25 4.25c-.67.52-1.42.93-2.25 1.18v2.06c1.38-.31 2.63-.95 3.69-1.81L19.73 21 21 19.73l-9-9L4.27 3zM12 4L9.91 6.09 12 8.18V4z"/>';
        } else if (vol < 0.5) {
            volumeIcon.innerHTML = '<path d="M3 9v6h4l5 5V4L7 9H3zm13.5 3c0-1.77-1.02-3.29-2.5-4.03v8.05c1.48-.73 2.5-2.25 2.5-4.02z"/>';
        } else {
            volumeIcon.innerHTML = '<path d="M3 9v6h4l5 5V4L7 9H3zm13.5 3c0-1.77-1.02-3.29-2.5-4.03v8.05c1.48-.73 2.5-2.25 2.5-4.02zM14 3.23v2.06c2.89.86 5 3.54 5 6.71s-2.11 5.85-5 6.71v2.06c4.01-.91 7-4.49 7-8.77s-2.99-7.86-7-8.77z"/>';
        }
    }
}

// ── Scrubbing ─────────────────────────────────────────────────────────────────
var isScrubbing = false;
function seek(e) {
    if (!player.duration) return;
    var rect = progressContainer.getBoundingClientRect();
    var pos  = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    player.currentTime = pos * player.duration;
}

// ── Inactivity / Auto-hide Controls ──────────────────────────────────────────
var idleTimer = null;
function resetIdleTimer() {
    playerContainer.classList.remove('idle');
    clearTimeout(idleTimer);
    if (!player.paused && isInitialized) {
        idleTimer = setTimeout(function() {
            playerContainer.classList.add('idle');
        }, 2500);
    }
}

// ── Event Listeners ───────────────────────────────────────────────────────────
centerPlayBtn.addEventListener('click', function(e) {
    e.stopPropagation();
    initPlayback();
});

playerContainer.addEventListener('click', function(e) {
    if (e.target.closest('.yt-controls-bar') || e.target.closest('#error-screen') || e.target.closest('#center-play-btn')) {
        return;
    }
    togglePlay();
});

playerContainer.addEventListener('dblclick', function(e) {
    if (e.target.closest('.yt-controls-bar') || e.target.closest('#error-screen')) return;
    toggleFullscreen();
});

playBtn.addEventListener('click', function(e) {
    e.stopPropagation();
    togglePlay();
});

fullscreenBtn.addEventListener('click', function(e) {
    e.stopPropagation();
    toggleFullscreen();
});

volumeBtn.addEventListener('click', function(e) {
    e.stopPropagation();
    player.muted = !player.muted;
    updateVolumeUI();
});

volumeSlider.addEventListener('click', function(e) {
    e.stopPropagation();
    var rect = volumeSlider.getBoundingClientRect();
    player.volume = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    player.muted = false;
    updateVolumeUI();
});

progressContainer.addEventListener('mousedown', function(e) {
    isScrubbing = true;
    seek(e);
});
window.addEventListener('mousemove', function(e) {
    if (isScrubbing) seek(e);
});
window.addEventListener('mouseup', function() {
    isScrubbing = false;
});

progressContainer.addEventListener('touchstart', function(e) {
    isScrubbing = true;
    if (e.touches.length) seek(e.touches[0]);
}, { passive: true });
window.addEventListener('touchmove', function(e) {
    if (isScrubbing && e.touches.length) seek(e.touches[0]);
}, { passive: true });
window.addEventListener('touchend', function() {
    isScrubbing = false;
});

player.addEventListener('waiting', function() {
    if (isInitialized) bufferSpinner.style.display = 'block';
});
player.addEventListener('playing', function() {
    bufferSpinner.style.display = 'none';
    if (playIcon) playIcon.innerHTML = '<path d="M6 19h4V5H6v14zm8-14v14h4V5h-4z"/>';
    resetIdleTimer();
});
player.addEventListener('pause', function() {
    if (playIcon) playIcon.innerHTML = '<path d="M8 5v14l11-7z"/>';
    playerContainer.classList.remove('idle');
    clearTimeout(idleTimer);
});
player.addEventListener('timeupdate', function() {
    if (!player.duration) return;
    var pct = (player.currentTime / player.duration) * 100;
    progressPlayed.style.width = pct + '%';
    scrubberKnob.style.left = pct + '%';
    timeDisplay.textContent = formatTime(player.currentTime) + ' / ' + formatTime(player.duration);

    if (player.buffered.length > 0) {
        var end = player.buffered.end(player.buffered.length - 1);
        progressBuffered.style.width = ((end / player.duration) * 100) + '%';
    }
});

playerContainer.addEventListener('mousemove', resetIdleTimer);
playerContainer.addEventListener('touchstart', resetIdleTimer, { passive: true });

retryBtn.addEventListener('click', function(e) {
    e.stopPropagation();
    isInitializing = false;
    isInitialized  = false;
    errorScreen.style.display = 'none';
    var tb = document.getElementById('title-bar');
    var cb = document.getElementById('controls-bar');
    if (tb) tb.style.display = 'flex';
    if (cb) cb.style.display = 'flex';
    initPlayback();
});

window.addEventListener('keydown', function(e) {
    if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') return;
    if (e.key === ' ' || e.key === 'k' || e.key === 'K') {
        e.preventDefault();
        togglePlay();
    } else if (e.key === 'f' || e.key === 'F') {
        e.preventDefault();
        toggleFullscreen();
    } else if (e.key === 'm' || e.key === 'M') {
        e.preventDefault();
        player.muted = !player.muted;
        updateVolumeUI();
    } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        player.currentTime = Math.max(0, player.currentTime - 5);
    } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        player.currentTime = Math.min(player.duration || 0, player.currentTime + 5);
    } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        player.volume = Math.min(1, player.volume + 0.1);
        player.muted = false;
        updateVolumeUI();
    } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        player.volume = Math.max(0, player.volume - 0.1);
        updateVolumeUI();
    }
});
// ── Capture Guard Layer ───────────────────────────────────────────────────────
var isDevEnvironment = (function() {
    try {
        var h = window.location.hostname;
        return h === 'localhost' || h === '127.0.0.1' || window.location.search.indexOf('vf_capture_demo=1') !== -1;
    } catch(e) { return false; }
})();

var captureState = 'NORMAL';
var captureOverlay = document.getElementById('capture-guard-overlay');
var cgDesc = document.getElementById('cg-desc');
var activeCaptureSignals = {};
var captureDebounceTimer = null;
var forensicCaptureSentForEpisode = false;

function setCaptureState(newState, details) {
    if (captureState === newState) return;
    captureState = newState;
    window.VF_CAPTURE_STATE = newState;

    if (newState === 'CAPTURE_ACTIVE') {
        // 1. Immediately pause video
        try { player.pause(); } catch(e) {}
        // 2. Hide/blank video rendering surface and canvas
        player.style.opacity = '0';
        player.style.visibility = 'hidden';
        if (forensicWatermark) {
            forensicWatermark.pause();
            forensicWatermark.blank();
        }
        if (compositorCanvas) compositorCanvas.style.visibility = 'hidden';
        bufferSpinner.style.display = 'none';
        centerPlayBtn.style.display = 'none';
        // 3. Display user warning overlay
        if (details && details.message && cgDesc) cgDesc.textContent = details.message;
        if (captureOverlay) captureOverlay.style.display = 'flex';

        // 4. Send forensic event exactly once per capture episode
        if (!forensicCaptureSentForEpisode) {
            forensicCaptureSentForEpisode = true;
            reportCaptureForensicEvent(details || {});
        }
    } else if (newState === 'CAPTURE_CLEARED') {
        // Remove overlay, restore canvas surface, but keep safely paused
        if (captureOverlay) captureOverlay.style.display = 'none';
        if (compositorCanvas) {
            compositorCanvas.style.visibility = 'visible';
            if (forensicWatermark) forensicWatermark.renderFrame();
        }
        player.style.visibility = 'visible';
        try { player.pause(); } catch(e) {}
        forensicCaptureSentForEpisode = false;
        if (!isInitialized) {
            centerPlayBtn.style.display = 'flex';
        }
    } else if (newState === 'NORMAL') {
        if (captureOverlay) captureOverlay.style.display = 'none';
        if (compositorCanvas) {
            compositorCanvas.style.visibility = 'visible';
            if (forensicWatermark && !player.paused) forensicWatermark.resume();
        }
        player.style.visibility = 'visible';
        forensicCaptureSentForEpisode = false;
    }
}

async function reportCaptureForensicEvent(details) {
    try {
        var body = {
            assetID: ASSET_ID,
            sessionID: SESSION_ID,
            sessionToken: SESSION_TOKEN,
            checkpoint: player ? Math.floor(player.currentTime || 0) : 0,
            viewerURL: window.location.href,
            captureEvent: {
                signal: details.signal || 'unknown_signal',
                riskScore: 80,
                metadata: {
                    rule: 'screen_capture_detected',
                    timestamp: new Date().toISOString(),
                    details: details.metadata || {}
                }
            }
        };
        await fetch(VAULT_URL + '/api/checkpoint', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(body)
        });
    } catch(e) {
        console.warn('Capture forensic report failed:', e);
    }
}

function registerCaptureSignal(name, data) {
    activeCaptureSignals[name] = data || true;
    clearTimeout(captureDebounceTimer);
    if (captureState === 'NORMAL') {
        setCaptureState('CAPTURE_SUSPECTED', { signal: name, ...(data || {}) });
    }
    captureDebounceTimer = setTimeout(function() {
        if (Object.keys(activeCaptureSignals).length > 0) {
            setCaptureState('CAPTURE_ACTIVE', { signal: name, ...(data || {}) });
        }
    }, 150);
}

function unregisterCaptureSignal(name) {
    delete activeCaptureSignals[name];
    clearTimeout(captureDebounceTimer);
    if (Object.keys(activeCaptureSignals).length === 0) {
        captureDebounceTimer = setTimeout(function() {
            if (Object.keys(activeCaptureSignals).length === 0) {
                setCaptureState('CAPTURE_CLEARED', { clearedSignal: name });
            }
        }, 150);
    }
}

function initCaptureGuard() {
    // 1. getDisplayMedia monitoring in page context
    if (typeof navigator !== 'undefined' && navigator.mediaDevices && typeof navigator.mediaDevices.getDisplayMedia === 'function') {
        var origGDM = navigator.mediaDevices.getDisplayMedia.bind(navigator.mediaDevices);
        navigator.mediaDevices.getDisplayMedia = async function(constraints) {
            var stream = await origGDM(constraints);
            try {
                var tracks = stream.getVideoTracks();
                tracks.forEach(function(track) {
                    registerCaptureSignal('display_media_stream', {
                        trackLabel: track.label,
                        displaySurface: (track.getSettings && track.getSettings().displaySurface) || 'unknown'
                    });
                    function onEnd() {
                        track.removeEventListener('ended', onEnd);
                        unregisterCaptureSignal('display_media_stream');
                    }
                    track.addEventListener('ended', onEnd);
                });
            } catch(e) {}
            return stream;
        };
    }

    // 2. Print / PDF rasterization
    window.addEventListener('beforeprint', function() {
        registerCaptureSignal('print_rasterization', {
            message: 'Playback is unavailable while printing or saving as PDF.'
        });
    });
    window.addEventListener('afterprint', function() {
        unregisterCaptureSignal('print_rasterization');
    });

    // 3. Remote Playback / Casting
    if (player && player.remote) {
        try {
            player.remote.addEventListener('connecting', function() {
                registerCaptureSignal('remote_playback_cast', {
                    message: 'Playback is unavailable while streaming to external displays.'
                });
            });
            player.remote.addEventListener('connect', function() {
                registerCaptureSignal('remote_playback_cast', {
                    message: 'Playback is unavailable while streaming to external displays.'
                });
            });
            player.remote.addEventListener('disconnect', function() {
                unregisterCaptureSignal('remote_playback_cast');
            });
        } catch(e) {}
    }

    // 4. Enforce pause underneath overlay
    player.addEventListener('play', function() {
        if (captureState === 'CAPTURE_ACTIVE') {
            try { player.pause(); } catch(e) {}
        }
    }, true);

    // 5. Dev Test Trigger (only active in development environment)
    if (isDevEnvironment) {
        window.VF_TRIGGER_CAPTURE_TEST = function(active, reason) {
            if (active) {
                registerCaptureSignal('dev_simulation', {
                    message: 'Playback is unavailable while screen capture is active. [DEMO MODE]',
                    metadata: { reason: reason || 'manual_test_trigger' }
                });
            } else {
                unregisterCaptureSignal('dev_simulation');
            }
        };
    }
}
initCaptureGuard();

// ── Forensic Watermark Compositor Layer (Architecture B) ──────────────────────
var FORENSIC_WATERMARK_ENABLED = true;

function initProductionForensicWatermark() {
    var SYNC_WORD = 0xB44B;
    var PAYLOAD_VERSION = 0x01;
    var TOTAL_PAYLOAD_BITS = 144;
    var GRID_COLS = 12;
    var GRID_ROWS = 12;
    var CELL_BLOCKS_X = 12;
    var CELL_BLOCKS_Y = 8;
    var TOTAL_CELL_BLOCKS = CELL_BLOCKS_X * CELL_BLOCKS_Y;
    var STRENGTH_PRESETS = { '0': 0, 'low': 2, 'medium': 5, 'high': 10 };

    var SPATIAL_REGIONS = [
        { x0: 0.0,  x1: 0.5,  y0: 0.0,  y1: 0.5 },
        { x0: 0.5,  x1: 1.0,  y0: 0.0,  y1: 0.5 },
        { x0: 0.0,  x1: 0.5,  y0: 0.5,  y1: 1.0 },
        { x0: 0.5,  x1: 1.0,  y0: 0.5,  y1: 1.0 },
        { x0: 0.25, x1: 0.75, y0: 0.25, y1: 0.75 }
    ];

    var REGION_COPRIMES = [
        { mult: 1,   offset: 0 },
        { mult: 37,  offset: 13 },
        { mult: 73,  offset: 47 },
        { mult: 109, offset: 89 },
        { mult: 53,  offset: 29 }
    ];

    var REGION_PERMUTATIONS = REGION_COPRIMES.map(function(c) {
        var perm = new Uint8Array(TOTAL_PAYLOAD_BITS);
        for (var i = 0; i < TOTAL_PAYLOAD_BITS; i++) {
            perm[i] = (i * c.mult + c.offset) % TOTAL_PAYLOAD_BITS;
        }
        return perm;
    });

    function computeCRC16(dataBytes) {
        var crc = 0xFFFF;
        for (var i = 0; i < dataBytes.length; i++) {
            crc ^= (dataBytes[i] << 8);
            for (var j = 0; j < 8; j++) {
                if (crc & 0x8000) crc = ((crc << 1) ^ 0x1021) & 0xFFFF;
                else crc = (crc << 1) & 0xFFFF;
            }
        }
        return crc;
    }

    function copyIdToBytes(copyId) {
        var raw = (copyId && copyId.indexOf('vf-') === 0) ? copyId.slice(3) : (copyId || '');
        if (raw.length !== 16) {
            var pad = new Uint8Array(12);
            return pad;
        }
        var b64 = raw.replace(/-/g, '+').replace(/_/g, '/');
        while (b64.length % 4 !== 0) b64 += '=';
        var bin = atob(b64);
        var out = new Uint8Array(bin.length);
        for (var i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
        return out;
    }

    function encodePayloadToBits(copyId) {
        var copyBytes = copyIdToBytes(copyId);
        var crcInput = new Uint8Array(1 + copyBytes.length);
        crcInput[0] = PAYLOAD_VERSION;
        crcInput.set(copyBytes, 1);
        var crc16 = computeCRC16(crcInput);

        var payload = new Uint8Array(18);
        payload[0] = (SYNC_WORD >> 8) & 0xFF;
        payload[1] = SYNC_WORD & 0xFF;
        payload[2] = PAYLOAD_VERSION;
        payload.set(copyBytes, 3);
        payload[15] = (crc16 >> 8) & 0xFF;
        payload[16] = crc16 & 0xFF;
        payload[17] = 0x00;

        var bits = new Uint8Array(TOTAL_PAYLOAD_BITS);
        var bitIdx = 0;
        for (var i = 0; i < payload.length; i++) {
            var byte = payload[i];
            for (var b = 7; b >= 0; b--) {
                bits[bitIdx++] = (byte >> b) & 1;
            }
        }
        return bits;
    }

    function createPRNG(seed) {
        var state = seed >>> 0;
        return function() {
            state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
            return state / 4294967296;
        };
    }

    function generateCellChip(cellIndex, width, height, regionIndex) {
        var chip = new Int8Array(width * height);
        var prng = createPRNG(((regionIndex || 0) * 10007 + cellIndex * 7919 + 104729) >>> 0);

        var blockPolarities = new Int8Array(TOTAL_CELL_BLOCKS);
        for (var i = 0; i < TOTAL_CELL_BLOCKS; i++) {
            blockPolarities[i] = prng() > 0.5 ? 1 : -1;
        }

        var sum = 0;
        for (var i = 0; i < TOTAL_CELL_BLOCKS; i++) sum += blockPolarities[i];
        for (var i = 0; i < TOTAL_CELL_BLOCKS && sum !== 0; i++) {
            if (sum > 0 && blockPolarities[i] === 1) { blockPolarities[i] = -1; sum -= 2; }
            else if (sum < 0 && blockPolarities[i] === -1) { blockPolarities[i] = 1; sum += 2; }
        }

        for (var y = 0; y < height; y++) {
            var by = Math.min(CELL_BLOCKS_Y - 1, Math.floor(y * CELL_BLOCKS_Y / height));
            var rowOffset = by * CELL_BLOCKS_X;
            for (var x = 0; x < width; x++) {
                var bx = Math.min(CELL_BLOCKS_X - 1, Math.floor(x * CELL_BLOCKS_X / width));
                chip[y * width + x] = blockPolarities[rowOffset + bx];
            }
        }
        return chip;
    }

    function modulateWatermark(rgba, width, height, bits, strength) {
        var alpha = typeof strength === 'string' ? (STRENGTH_PRESETS[strength] || 2) : (strength || 2);
        if (alpha <= 0) return;

        for (var r = 0; r < SPATIAL_REGIONS.length; r++) {
            var reg = SPATIAL_REGIONS[r];
            var perm = REGION_PERMUTATIONS[r];

            var rx0 = Math.floor(reg.x0 * width);
            var rx1 = Math.floor(reg.x1 * width);
            var ry0 = Math.floor(reg.y0 * height);
            var ry1 = Math.floor(reg.y1 * height);
            var rw = rx1 - rx0;
            var rh = ry1 - ry0;

            var cellW = rw / GRID_COLS;
            var cellH = rh / GRID_ROWS;
            var regScale = r === 4 ? 0.707 : 1.0;

            for (var gy = 0; gy < GRID_ROWS; gy++) {
                var cy0 = Math.floor(ry0 + gy * cellH);
                var cy1 = Math.floor(ry0 + (gy + 1) * cellH);
                var cH = cy1 - cy0;

                for (var gx = 0; gx < GRID_COLS; gx++) {
                    var cx0 = Math.floor(rx0 + gx * cellW);
                    var cx1 = Math.floor(rx0 + (gx + 1) * cellW);
                    var cW = cx1 - cx0;

                    var cellIdx = gy * GRID_COLS + gx;
                    var bit = bits[perm[cellIdx]];
                    var bitSign = bit === 1 ? 1 : -1;

                    var chip = generateCellChip(cellIdx, cW, cH, r);

                    for (var cy = 0; cy < cH; cy++) {
                        var py = cy0 + cy;
                        for (var cx = 0; cx < cW; cx++) {
                            var px = cx0 + cx;
                            var pixelIdx = (py * width + px) * 4;

                            var inCenter = (px >= 0.25 * width && px < 0.75 * width && py >= 0.25 * height && py < 0.75 * height);
                            var pixelScale = (r < 4 && inCenter) ? 0.707 : regScale;

                            var chipVal = chip[cy * cW + cx];
                            var delta = Math.round(alpha * pixelScale * bitSign * chipVal);

                            rgba[pixelIdx]     = Math.max(0, Math.min(255, rgba[pixelIdx]     + delta));
                            rgba[pixelIdx + 1] = Math.max(0, Math.min(255, rgba[pixelIdx + 1] + delta));
                            rgba[pixelIdx + 2] = Math.max(0, Math.min(255, rgba[pixelIdx + 2] + delta));
                        }
                    }
                }
            }
        }
    }

    if (!compositorCanvas || !compositorCanvas.getContext) {
        // Fallback for browsers without canvas support
        player.style.opacity = '1';
        player.style.pointerEvents = 'auto';
        return null;
    }

    var ctx = compositorCanvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) {
        player.style.opacity = '1';
        player.style.pointerEvents = 'auto';
        return null;
    }

    var currentCopyId = window.VF_COPY_ID || 'vf-unassigned';
    var currentStrength = 'low';
    var payloadBits = encodePayloadToBits(currentCopyId);
    var isRunning = false;
    var isPaused = true;
    var callbackHandle = null;

    function updateDimensions() {
        if (!player || !compositorCanvas) return;
        var vW = player.videoWidth || 1280;
        var vH = player.videoHeight || 720;
        if (vW > 0 && vH > 0 && (compositorCanvas.width !== vW || compositorCanvas.height !== vH)) {
            compositorCanvas.width = vW;
            compositorCanvas.height = vH;
        }
    }

    function render() {
        if (!isRunning || !ctx || !player || !compositorCanvas) return;
        updateDimensions();
        var width = compositorCanvas.width || 640;
        var height = compositorCanvas.height || 360;

        try {
            ctx.drawImage(player, 0, 0, width, height);
            if (FORENSIC_WATERMARK_ENABLED && currentStrength !== '0') {
                var imgData = ctx.getImageData(0, 0, width, height);
                modulateWatermark(imgData.data, width, height, payloadBits, currentStrength);
                ctx.putImageData(imgData, 0, 0);
            }
        } catch(e) {}
    }

    function scheduleFrame() {
        if (!isRunning || isPaused) return;
        if (typeof player.requestVideoFrameCallback === 'function') {
            callbackHandle = player.requestVideoFrameCallback(function() {
                render();
                scheduleFrame();
            });
        } else if (typeof requestAnimationFrame === 'function') {
            callbackHandle = requestAnimationFrame(function() {
                render();
                scheduleFrame();
            });
        }
    }

    player.addEventListener('playing', function() {
        isPaused = false;
        scheduleFrame();
    });
    player.addEventListener('pause', function() {
        isPaused = true;
    });
    player.addEventListener('seeked', function() {
        render();
    });
    player.addEventListener('loadedmetadata', function() {
        updateDimensions();
        render();
    });

    return {
        start: function() {
            isRunning = true;
            isPaused = player.paused;
            updateDimensions();
            render();
            if (!isPaused) scheduleFrame();
        },
        pause: function() { isPaused = true; },
        resume: function() {
            isPaused = false;
            scheduleFrame();
        },
        blank: function() {
            if (!ctx || !compositorCanvas) return;
            ctx.fillStyle = '#000000';
            ctx.fillRect(0, 0, compositorCanvas.width || 640, compositorCanvas.height || 360);
        },
        renderFrame: function() { render(); },
        updateDimensions: updateDimensions,
        setCopyId: function(newId) {
            currentCopyId = newId;
            payloadBits = encodePayloadToBits(newId);
        },
        setStrength: function(newStrength) { currentStrength = newStrength; },
        getMetrics: function() {
            return { copyId: currentCopyId, strength: currentStrength, enabled: FORENSIC_WATERMARK_ENABLED };
        }
    };
}

var forensicWatermark = initProductionForensicWatermark();
</script>
</body>
</html>`;
}
