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
// fetchFile removed — we use WORKERFS mount for zero-copy input instead

let ffmpeg = new FFmpeg();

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
    if (!ffmpeg.loaded) await ffmpeg.load();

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
            await ffmpeg.load();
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
    return `<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>VERIFY FLUX SENTINEL: ${fileName}</title>
    <style>
        *{margin:0;padding:0;box-sizing:border-box}
        body{background:#000;color:#fff;
             font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;
             display:flex;align-items:center;justify-content:center;min-height:100vh;
             overflow:hidden}
        #player{display:none!important;width:0;height:0;position:absolute;pointer-events:none}
        /* Canvas player container */
        #vf-wrap{position:fixed;top:0;left:0;width:100%;height:100%;display:none;
                 background:#000;z-index:1}
        #vf-canvas{width:100%;height:100%;object-fit:contain;display:block;
                   background:#000;cursor:pointer}
        /* Custom controls */
        #vf-controls{position:absolute;bottom:0;left:0;right:0;padding:12px 16px;
                     background:linear-gradient(transparent,rgba(0,0,0,.85));
                     display:flex;flex-wrap:wrap;align-items:center;gap:10px;
                     z-index:5;opacity:0;transition:opacity .3s;pointer-events:auto}
        #vf-wrap:hover #vf-controls,#vf-controls.show{opacity:1}
        .vf-btn{background:none;border:none;color:#fff;cursor:pointer;
                font-size:18px;padding:4px 8px;opacity:.9;transition:opacity .2s}
        .vf-btn:hover{opacity:1}
        #vf-seek{flex:1;min-width:100px;height:4px;-webkit-appearance:none;
                 appearance:none;background:rgba(255,255,255,.2);border-radius:2px;
                 outline:none;cursor:pointer}
        #vf-seek::-webkit-slider-thumb{-webkit-appearance:none;width:14px;height:14px;
                 border-radius:50%;background:#00ff88;cursor:pointer}
        #vf-seek::-moz-range-thumb{width:14px;height:14px;border-radius:50%;
                 background:#00ff88;border:none;cursor:pointer}
        #vf-time{font-family:monospace;font-size:12px;color:rgba(255,255,255,.7);
                 min-width:90px;text-align:center}
        #vf-vol{width:70px;height:4px;-webkit-appearance:none;appearance:none;
                background:rgba(255,255,255,.2);border-radius:2px;outline:none;cursor:pointer}
        #vf-vol::-webkit-slider-thumb{-webkit-appearance:none;width:12px;height:12px;
                 border-radius:50%;background:#fff;cursor:pointer}
        #vf-vol::-moz-range-thumb{width:12px;height:12px;border-radius:50%;
                 background:#fff;border:none;cursor:pointer}
        /* Big center play button */
        #vf-big-play{position:absolute;top:50%;left:50%;transform:translate(-50%,-50%);
                     font-size:64px;color:rgba(255,255,255,.8);cursor:pointer;
                     z-index:4;text-shadow:0 0 30px rgba(0,0,0,.5);display:none;
                     transition:opacity .2s}
        #vf-big-play:hover{color:#fff}
        /* Lock screen */
        .lock{border:2px solid #00ff00;padding:3rem;background:rgba(10,10,10,0.95);
              border-radius:16px;text-align:center;max-width:500px;
              box-shadow:0 0 40px rgba(0,255,0,0.3);z-index:10;position:relative}
        .lock h2{font-size:1.5rem;margin-bottom:1rem;color:#00ff00}
        .lock p{margin:1rem 0;opacity:.9}
        #btn{background:#00ff00;color:#000;border:none;padding:15px 40px;
             border-radius:8px;font-weight:bold;font-size:1.1rem;cursor:pointer;
             transition:all .3s;margin-top:1rem}
        #btn:hover{background:#00cc00;transform:translateY(-2px)}
        #btn:disabled{opacity:.5;cursor:not-allowed;transform:none}
        #dbg{font-family:monospace;font-size:.8rem;color:#00ff00;
             margin-top:15px;word-break:break-all}
        .sp{display:inline-block;width:18px;height:18px;
            border:3px solid rgba(0,255,0,.3);border-top-color:#00ff00;
            border-radius:50%;animation:spin 1s linear infinite;
            margin-left:8px;vertical-align:middle}
        /* Visible overlay watermarks (legacy — kept on top of canvas) */
        #wm-s{position:fixed;top:0;left:0;width:100%;height:100%;
              pointer-events:none;z-index:20;display:none;align-items:center;
              justify-content:center;opacity:.012;color:#fff;font-size:1.8vw;
              font-weight:bold;font-family:monospace;text-align:center;
              word-break:break-all;user-select:none;white-space:pre-wrap}
        #wm-d{position:fixed;pointer-events:none;z-index:21;display:none;
              opacity:.018;color:#fff;font-size:1.1vw;font-weight:bold;
              font-family:monospace;user-select:none;transition:top 2s ease,left 2s ease}
        /* Forensic badge */
        #vf-forensic-badge{position:fixed;top:8px;right:8px;z-index:22;
              font-family:monospace;font-size:9px;color:rgba(0,255,136,.4);
              pointer-events:none;user-select:none;display:none}
        @keyframes spin{to{transform:rotate(360deg)}}
    </style>
</head>
<body>
    <div id="lock" class="lock">
        <h2>&#x1F6E1;&#xFE0F; VERIFY FLUX ACTIVE</h2>
        <p id="msg">Secure Connection Established. Domain Verification Pending.</p>
        <button id="btn">INITIALIZE DECRYPTION</button>
        <p id="dbg"></p>
    </div>
    <!-- Hidden video element (decode source only) -->
    <video id="player" controls controlsList="nodownload" playsinline muted disableRemotePlayback></video>
    <!-- Canvas-based player with forensic watermark pipeline -->
    <div id="vf-wrap">
        <canvas id="vf-canvas"></canvas>
        <div id="vf-big-play">▶</div>
        <div id="vf-controls">
            <button class="vf-btn" id="vf-pp">▶</button>
            <input type="range" id="vf-seek" min="0" max="1000" value="0">
            <span id="vf-time">0:00 / 0:00</span>
            <button class="vf-btn" id="vf-mute">🔊</button>
            <input type="range" id="vf-vol" min="0" max="100" value="80">
            <button class="vf-btn" id="vf-fs">⛶</button>
        </div>
    </div>
    <div id="wm-s"></div>
    <div id="wm-d"></div>
    <div id="vf-forensic-badge"></div>

<script>
// ── Asset constants (non-sensitive — brick is encrypted, keys blob is encrypted) ──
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
    var s = atob(b64.replace(/\\\\s/g, ''));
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
function step(n, t) { console.log(n, t); document.getElementById('dbg').textContent = 'Step ' + n + ': ' + t; }

// ── Crypto ───────────────────────────────────────────────────────────────────

// Decrypt the RSA+AES-GCM hybrid payload from the vault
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

// Decrypt the ENC_KEYS_B64 blob with the transport key from vault
async function decryptKeyBlob(encKeysB64, transportKeyHex) {
    var raw    = b64ToBytes(encKeysB64);
    var iv     = raw.slice(0, 12);
    var ct     = raw.slice(12);
    var keyB   = hexToBytes(transportKeyHex);
    var ck     = await crypto.subtle.importKey('raw', keyB, { name: 'AES-GCM' }, false, ['decrypt']);
    var plain  = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: iv, tagLength: 128 }, ck, ct);
    return JSON.parse(new TextDecoder().decode(plain)); // string[]
}

// Decrypt one brick segment (AES-CTR, zero IV, unique key per segment)
async function decryptSegment(encBytes, keyHex) {
    var k  = hexToBytes(keyHex);
    var iv = new Uint8Array(16); // zero IV — safe because key is unique per segment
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
        throw new Error(err.error || 'Vault denied: ' + res.status);
    }
    var payload = await res.json();
    return JSON.parse(await hybridDecrypt(kp.privateKey, payload));
    // Returns: { brain: string, transportKey: string, segmentCount: number }
}

// ── MSE helpers ───────────────────────────────────────────────────────────────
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

// ── Visible Overlay Watermark ─────────────────────────────────────────────────
var VIEWER_IP = 'unknown';
async function initWatermarks() {
    try { VIEWER_IP = (await (await fetch('https://api.ipify.org?format=json')).json()).ip; } catch(e) {}
    var info = VIEWER_IP + ' | ' + window.location.href + ' | ' + new Date().toISOString().slice(0,19);
    var wms = document.getElementById('wm-s');
    wms.textContent = info + '\\\\n' + info + '\\\\n' + info;
    wms.style.display = 'flex';
    var wmd = document.getElementById('wm-d');
    wmd.textContent = (typeof VIEWER_IP !== 'undefined' ? VIEWER_IP : ip) + '\n' + window.location.hostname;
    wmd.style.display = 'block';
    function mv() { wmd.style.left = (5+Math.random()*75)+'vw'; wmd.style.top = (5+Math.random()*85)+'vh'; }
    mv(); setInterval(mv, 30000);
}

// ── Forensic Watermark Engine ─────────────────────────────────────────────────
// Embeds an invisible per-session fingerprint into canvas-rendered video frames.
// The fingerprint survives screen recording, screenshots, and re-encoding.
var FORENSIC_FP = null;       // 64-bit fingerprint as hex string
var FORENSIC_MARKS = null;    // Array of {x, y, bit} mark positions
var FORENSIC_CANVAS = null;
var FORENSIC_CTX = null;

// Generate forensic fingerprint from session info using SHA-256
async function generateForensicFingerprint() {
    var startTime = new Date().toISOString();
    var raw = (SESSION_ID || 'no-session') + '|' + VIEWER_IP + '|' + ASSET_ID + '|' + startTime;
    var hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(raw));
    var bytes = new Uint8Array(hash);
    // Take first 8 bytes = 64 bits for the fingerprint
    FORENSIC_FP = Array.from(bytes.slice(0, 8)).map(function(b) {
        return b.toString(16).padStart(2, '0');
    }).join('');
    console.log('[Forensic] Fingerprint generated: ' + FORENSIC_FP.slice(0,8) + '...');
    return FORENSIC_FP;
}

// Derive 64 mark positions from the fingerprint, distributed across the frame
function deriveForensicMarks(fp, w, h) {
    var marks = [];
    // Use fingerprint bytes to seed deterministic positions
    var fpBytes = hexToBytes(fp);
    // 64 bits = 8 bytes, each bit becomes one mark
    for (var byteIdx = 0; byteIdx < 8; byteIdx++) {
        for (var bitIdx = 0; bitIdx < 8; bitIdx++) {
            var bit = (fpBytes[byteIdx] >> (7 - bitIdx)) & 1;
            var markIdx = byteIdx * 8 + bitIdx;
            // Distribute marks in an 8x8 grid with jitter
            var gridX = markIdx % 8;
            var gridY = Math.floor(markIdx / 8);
            // Position within cell (with margin from edges)
            var cellW = Math.floor(w / 10);
            var cellH = Math.floor(h / 10);
            var baseX = cellW + gridX * cellW;
            var baseY = cellH + gridY * cellH;
            // Deterministic jitter based on fingerprint
            var jitterX = (fpBytes[(markIdx + 3) % 8] % (cellW / 3)) - (cellW / 6);
            var jitterY = (fpBytes[(markIdx + 5) % 8] % (cellH / 3)) - (cellH / 6);
            marks.push({
                x: Math.max(2, Math.min(w - 4, Math.round(baseX + jitterX))),
                y: Math.max(2, Math.min(h - 4, Math.round(baseY + jitterY))),
                bit: bit
            });
        }
    }
    FORENSIC_MARKS = marks;
    return marks;
}

// Composite forensic marks onto canvas pixel data (called every frame)
function applyForensicMarks(ctx, w, h) {
    if (!FORENSIC_MARKS || FORENSIC_MARKS.length === 0) return;
    var imageData = ctx.getImageData(0, 0, w, h);
    var d = imageData.data;
    for (var i = 0; i < FORENSIC_MARKS.length; i++) {
        var m = FORENSIC_MARKS[i];
        // Apply a 2x2 pixel block mark
        for (var dy = 0; dy < 2; dy++) {
            for (var dx = 0; dx < 2; dx++) {
                var px = m.x + dx;
                var py = m.y + dy;
                if (px >= w || py >= h) continue;
                var idx = (py * w + px) * 4;
                if (m.bit === 1) {
                    // Bit 1: subtle increase in R and G channels
                    d[idx]     = Math.min(255, d[idx] + 2);     // R +2
                    d[idx + 1] = Math.min(255, d[idx + 1] + 1); // G +1
                    d[idx + 2] = Math.min(255, d[idx + 2] + 1); // B +1
                } else {
                    // Bit 0: subtle decrease in R and G channels
                    d[idx]     = Math.max(0, d[idx] - 1);       // R -1
                    d[idx + 1] = Math.max(0, d[idx + 1] - 2);   // G -2
                    d[idx + 2] = Math.max(0, d[idx + 2] - 1);   // B -1
                }
            }
        }
    }
    ctx.putImageData(imageData, 0, 0);
}

// Report forensic fingerprint to the server alongside session
async function reportForensicFingerprint() {
    if (!SESSION_ID || !FORENSIC_FP) return;
    try {
        await fetch(VAULT_URL + '/api/checkpoint', {
            method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                assetID: ASSET_ID,
                sessionID: SESSION_ID,
                forensicFingerprint: FORENSIC_FP
            })
        });
    } catch(e) { console.warn('[Forensic] Report failed:', e); }
}

// ── Canvas Rendering Pipeline ─────────────────────────────────────────────────
// Draws decoded video frames to canvas + applies forensic marks each frame
var canvasRafId = null;
var lastDrawnTime = -1;

function initCanvasPlayer(videoEl) {
    var wrap   = document.getElementById('vf-wrap');
    var canvas = document.getElementById('vf-canvas');
    var ctx    = canvas.getContext('2d', { willReadFrequently: true });
    var ppBtn  = document.getElementById('vf-pp');
    var seekBar = document.getElementById('vf-seek');
    var timeEl  = document.getElementById('vf-time');
    var muteBtn = document.getElementById('vf-mute');
    var volBar  = document.getElementById('vf-vol');
    var fsBtn   = document.getElementById('vf-fs');
    var bigPlay = document.getElementById('vf-big-play');

    // Unmute video (canvas handles display, video handles decode + audio)
    videoEl.muted = false;
    videoEl.volume = 0.8;

    // Size canvas to video dimensions
    function resizeCanvas() {
        if (videoEl.videoWidth && videoEl.videoHeight) {
            canvas.width = videoEl.videoWidth;
            canvas.height = videoEl.videoHeight;
            // Re-derive forensic marks for new dimensions
            if (FORENSIC_FP) {
                deriveForensicMarks(FORENSIC_FP, canvas.width, canvas.height);
            }
        }
    }
    videoEl.addEventListener('loadedmetadata', resizeCanvas);
    videoEl.addEventListener('resize', resizeCanvas);
    resizeCanvas();

    // Format time mm:ss
    function fmt(s) {
        if (isNaN(s) || !isFinite(s)) return '0:00';
        var m = Math.floor(s / 60);
        var sec = Math.floor(s % 60);
        return m + ':' + (sec < 10 ? '0' : '') + sec;
    }

    // Render loop — draw video frame + forensic marks
    function renderFrame() {
        canvasRafId = requestAnimationFrame(renderFrame);
        if (videoEl.readyState < 2) return; // not enough data
        // Only redraw if video time changed (saves CPU when paused)
        if (videoEl.currentTime === lastDrawnTime && videoEl.paused) return;
        lastDrawnTime = videoEl.currentTime;
        ctx.drawImage(videoEl, 0, 0, canvas.width, canvas.height);
        // Apply invisible forensic marks
        applyForensicMarks(ctx, canvas.width, canvas.height);
    }

    // Start render loop
    canvasRafId = requestAnimationFrame(renderFrame);

    // ── Custom controls ──
    // Play / Pause
    function togglePlay() {
        if (videoEl.paused) {
            videoEl.play().catch(function(){});
        } else {
            videoEl.pause();
        }
    }
    ppBtn.addEventListener('click', togglePlay);
    canvas.addEventListener('click', togglePlay);
    bigPlay.addEventListener('click', function() {
        videoEl.play().catch(function(){});
    });

    videoEl.addEventListener('play', function() {
        ppBtn.textContent = '⏸';
        bigPlay.style.display = 'none';
    });
    videoEl.addEventListener('pause', function() {
        ppBtn.textContent = '▶';
        bigPlay.style.display = 'block';
    });

    // Seek bar
    var seeking = false;
    seekBar.addEventListener('input', function() {
        seeking = true;
        var pct = this.value / 1000;
        if (videoEl.duration && isFinite(videoEl.duration)) {
            videoEl.currentTime = pct * videoEl.duration;
        }
    });
    seekBar.addEventListener('change', function() { seeking = false; });

    videoEl.addEventListener('timeupdate', function() {
        if (!seeking && videoEl.duration && isFinite(videoEl.duration)) {
            seekBar.value = (videoEl.currentTime / videoEl.duration) * 1000;
        }
        timeEl.textContent = fmt(videoEl.currentTime) + ' / ' + fmt(videoEl.duration);
    });

    // Volume
    volBar.addEventListener('input', function() {
        videoEl.volume = this.value / 100;
        videoEl.muted = (this.value === '0');
        muteBtn.textContent = videoEl.muted ? '🔇' : '🔊';
    });
    muteBtn.addEventListener('click', function() {
        videoEl.muted = !videoEl.muted;
        this.textContent = videoEl.muted ? '🔇' : '🔊';
        if (!videoEl.muted) volBar.value = videoEl.volume * 100;
    });

    // Fullscreen
    fsBtn.addEventListener('click', function() {
        if (document.fullscreenElement) {
            document.exitFullscreen();
        } else {
            wrap.requestFullscreen().catch(function(){});
        }
    });

    // Prevent right-click on canvas
    canvas.addEventListener('contextmenu', function(e) { e.preventDefault(); });

    // Show controls briefly on touch
    var controlsTimeout;
    wrap.addEventListener('touchstart', function() {
        var ctrl = document.getElementById('vf-controls');
        ctrl.classList.add('show');
        clearTimeout(controlsTimeout);
        controlsTimeout = setTimeout(function() { ctrl.classList.remove('show'); }, 3000);
    });

    // Keyboard shortcuts
    document.addEventListener('keydown', function(e) {
        if (e.code === 'Space') { e.preventDefault(); togglePlay(); }
        if (e.code === 'ArrowLeft')  videoEl.currentTime = Math.max(0, videoEl.currentTime - 5);
        if (e.code === 'ArrowRight') videoEl.currentTime = Math.min(videoEl.duration || 0, videoEl.currentTime + 5);
        if (e.code === 'KeyM') { videoEl.muted = !videoEl.muted; muteBtn.textContent = videoEl.muted ? '🔇' : '🔊'; }
        if (e.code === 'KeyF') fsBtn.click();
    });

    return { canvas: canvas, ctx: ctx };
}

// ── Session tracking ──────────────────────────────────────────────────────────
var SESSION_ID = null;
async function startSession() {
    try {
        var r = await fetch(VAULT_URL + '/api/checkpoint', {
            method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ assetID: ASSET_ID, viewerURL: window.location.href })
        });
        SESSION_ID = (await r.json()).sessionID;
        // Generate and report forensic fingerprint once we have a session
        if (SESSION_ID) {
            await generateForensicFingerprint();
            await reportForensicFingerprint();
            var badge = document.getElementById('vf-forensic-badge');
            if (badge) { badge.textContent = '🔬 FW:' + FORENSIC_FP.slice(0,8); badge.style.display = 'block'; }
        }
    } catch(e) {}
}
async function pingSession(cp) {
    if (!SESSION_ID) return;
    try {
        await fetch(VAULT_URL + '/api/checkpoint', {
            method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ assetID: ASSET_ID, sessionID: SESSION_ID, checkpoint: cp })
        });
    } catch(e) {}
}

// ── Kill switch poll ──────────────────────────────────────────────────────────
// Re-use the vault handshake every 30s to check killed status.
// If the asset is killed, the vault returns 403, and we stop playback.
var killPubB64 = null;
async function startKillPoll(player) {
    setInterval(async function() {
        try {
            // Lightweight poll: generate a new RSA pair each time (cheap)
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
                document.getElementById('lock').style.display = 'flex';
                document.getElementById('msg').innerHTML =
                    '<span style="color:#ff3333">&#x26A0; This video has been deactivated.</span>';
                document.getElementById('wm-s').style.display = 'none';
                document.getElementById('wm-d').style.display = 'none';
                document.getElementById('btn').style.display = 'none';
            }
        } catch(e) {}
    }, 30000);
}

// ── Main playback entrypoint ───────────────────────────────────────────────────
document.getElementById('btn').addEventListener('click', async function() {
    this.disabled = true;
    var msgEl  = document.getElementById('msg');
    var player = document.getElementById('player');

    try {
        step(1, 'Vault handshake...');
        msgEl.innerHTML = "Verifying Domain Authority... <span class='sp'></span>";

        var auth = await vaultHandshake();
        // auth = { brain: string (base64), transportKey: string (hex), segmentCount: number }

        step(2, 'Decrypting key manifest...');
        var tempKeys   = await decryptKeyBlob(ENC_KEYS_B64, auth.transportKey);
        var brainBytes = b64ToBytes(auth.brain);
        console.log('Brain:', brainBytes.length, 'B | Keys:', tempKeys.length);

        // ── Detect best streaming API ────────────────────────────────────────
        // Priority: ManagedMediaSource (iOS 17.1+) > MediaSource > Blob fallback
        var MSC = null;
        if (typeof ManagedMediaSource !== 'undefined' && ManagedMediaSource.isTypeSupported(MIME_TYPE)) {
            MSC = ManagedMediaSource;
            console.log('[Player] Using ManagedMediaSource (iOS 17.1+)');
        } else if (typeof MediaSource !== 'undefined' && MediaSource.isTypeSupported(MIME_TYPE)) {
            MSC = MediaSource;
            console.log('[Player] Using MediaSource');
        }

        // ── iOS / Safari without MediaSource ────────────────────────────────
        if (typeof MediaSource === 'undefined' || !MediaSource.isTypeSupported(MIME_TYPE)) {
            step(3, 'iOS detected — decrypting video segment by segment...');
            var totalDecSize = 0;
            var decSegs = [];
            for (var si = 0; si < tempKeys.length; si++) {
                var encSeg = getEncryptedSegment(si);
                var dec = await decryptSegment(encSeg, tempKeys[si]);
                decSegs.push(dec);
                totalDecSize += dec.length;
            }
            var full = new Uint8Array(brainBytes.length + totalDecSize);
            full.set(brainBytes, 0);
            var pos = brainBytes.length;
            for (var i = 0; i < decSegs.length; i++) { full.set(decSegs[i], pos); pos += decSegs[i].length; }
        }

        // ── Legacy fallback: Blob URL (pre-MMS, pre-MSE browsers) ────────────
        if (!MSC) {
            step(3, 'Legacy mode — fetching and decrypting all segments...');
            // Fetch + decrypt segments one at a time via Range requests.
            // Build Blob from parts — more memory-efficient than one big array.
            var blobParts = [brainBytes];
            for (var si = 0; si < tempKeys.length; si++) {
                step(3, 'Fetching segment ' + (si + 1) + '/' + tempKeys.length + '...');
                var encSeg = await fetchSegment(si);
                var dec = await decryptSegment(encSeg, tempKeys[si]);
                blobParts.push(dec);
            }
            var blobUrl = URL.createObjectURL(new Blob(blobParts, { type: 'video/mp4' }));
            blobParts = null; // Release for GC
            document.getElementById('lock').style.display = 'none';
            document.getElementById('vf-wrap').style.display = 'block';
            player.src = blobUrl;
            // Init canvas player (forensic watermark pipeline)
            initCanvasPlayer(player);
            player.play().catch(function() {
                document.getElementById('vf-big-play').style.display = 'block';
            });
            await startSession();
            setInterval(function() { if (!player.paused) pingSession(Math.floor(player.currentTime)); }, 15000);
            initWatermarks();
            return;
        }

        // ── MSE / ManagedMediaSource path ────────────────────────────────────
        step(3, 'Validating codec: ' + MIME_TYPE);
        if (!MSC.isTypeSupported(MIME_TYPE)) throw new Error('Codec not supported: ' + MIME_TYPE);

        step(4, 'Initializing streaming engine...');
        var ms = new MSC();
        player.src = URL.createObjectURL(ms);
        await new Promise(function(res, rej) {
            ms.addEventListener('sourceopen', res, { once: true });
            ms.addEventListener('error',      rej, { once: true });
        });
        var sb = ms.addSourceBuffer(MIME_TYPE);
        console.log('SourceBuffer mode:', sb.mode);

        step(5, 'Fetching init segment + segment 0...');
        await new Promise(function(r) { setTimeout(r, 0); }); // yield to browser

        // Fetch, decrypt, and append the first segment together with brain
        var seg0enc = await fetchSegment(0);
        var seg0dec = await decryptSegment(seg0enc, tempKeys[0]);
        var initBuf = new Uint8Array(brainBytes.length + seg0dec.length);
        initBuf.set(brainBytes, 0);
        initBuf.set(seg0dec, brainBytes.length);
        await appendBuffer(sb, initBuf);
        console.log('Brain + segment 0 appended OK');

        // Show canvas player — forensic watermark pipeline active
        document.getElementById('lock').style.display = 'none';
        document.getElementById('vf-wrap').style.display = 'block';
        initCanvasPlayer(player);
        player.play().catch(function() {
            document.getElementById('vf-big-play').style.display = 'block';
        });
        await startSession();
        setInterval(function() { if (!player.paused) pingSession(Math.floor(player.currentTime)); }, 15000);
        startKillPoll(player);
        initWatermarks();

        step(6, 'Streaming remaining segments...');
        var TARGET_BUFFER = 30; // seconds of buffer ahead

        // One-segment look-ahead prefetch: fetch N+1 while decoding/painting N
        var prefetched = TOTAL_SEGS > 1 ? fetchSegment(1) : null;

        for (var si = 1; si < TOTAL_SEGS; si++) {
            if (ms.readyState !== 'open') break;

            // Throttle — don't get more than TARGET_BUFFER seconds ahead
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

            // Evict old buffered data to free RAM (keep 10s behind current position)
            if (sb.buffered.length > 0) {
                var bStart = sb.buffered.start(0);
                var keep   = Math.max(0, player.currentTime - 10);
                if (keep > bStart + 1) {
                    try {
                        await new Promise(function(r) {
                            sb.addEventListener('updateend', r, { once: true });
                            sb.remove(bStart, keep);
                        });
                    } catch(e) { /* non-fatal */ }
                }
            }

            // Await the prefetched segment, start prefetching the next one
            var encSeg = await prefetched;
            if (si + 1 < TOTAL_SEGS) prefetched = fetchSegment(si + 1);
            var dec = await decryptSegment(encSeg, tempKeys[si]);
            await appendBuffer(sb, dec);
        }

        if (ms.readyState === 'open') ms.endOfStream();
        console.log('[Player] All segments streamed successfully');

    } catch(err) {
        console.error('Playback error:', err);
        document.getElementById('msg').innerHTML = "<span style='color:#ff3333'>&#x26A0; ACCESS DENIED</span>";
        document.getElementById('dbg').textContent = 'Error: ' + err.message;
        document.getElementById('dbg').style.color = '#ff3333';
        document.getElementById('btn').disabled = false;
        document.getElementById('btn').textContent = 'RETRY';
    }
});
</script>
</body>
</html>`;
}