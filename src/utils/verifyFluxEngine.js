// utils/verifyFluxEngine.js
// ─────────────────────────────────────────────────────────────────────────────
// V2 ARCHITECTURE OVERVIEW
// ─────────────────────────
// The key insight that fixes the upgrade attempt:
//
//   OLD (broken): Client encrypts with tempKeys → Server tries to HMAC-derive
//                 those same keys → impossible, they're random, never stored.
//
//   NEW (correct): 
//     1. Client encrypts each 2MB segment with a random tempKey[i]
//     2. Client wraps ALL tempKeys[] with a temporary "wrapping key" (wrapKey)
//        using AES-256-GCM → produces ENC_KEYS_B64 blob
//     3. wrapKey is sent to the server during save (it derives & stores nothing —
//        save.js only stores brain + asset_secret)
//     4. ENC_KEYS_B64 is embedded in the output HTML asset
//     5. The SERVER can deterministically derive the wrapKey from asset_secret
//        using HMAC — because the wrapKey IS the HMAC transport key
//     6. On playback: client fetches transport key from vault (RSA-encrypted),
//        uses it to decrypt ENC_KEYS_B64, recovers tempKeys[], decrypts brick
//
// WAIT — but then we need the server to know wrapKey at save time to verify it?
// NO. The correct flow is even simpler:
//
//     1. Client generates tempKeys[] randomly
//     2. Server generates asset_secret randomly at save time
//     3. Server derives transportKey = HMAC(HMAC(masterKey, assetSecret), 'transport')
//     4. BUT we can't do step 3 at save time on the client because masterKey is secret!
//
// CORRECT FINAL FLOW (what is actually implemented here):
//     INGEST:
//       a. Client encrypts segments with random tempKeys[]
//       b. Client calls /api/save → server stores brain + asset_secret → returns assetID
//       c. Client calls /api/unlock with its RSA pubkey → server returns transportKey
//          (encrypted with RSA) — yes, this happens right after save, just once
//       d. Client uses transportKey to AES-GCM encrypt the tempKeys[] → ENC_KEYS_B64
//       e. ENC_KEYS_B64 is embedded in the HTML asset (safe — useless without transportKey)
//
//     PLAYBACK:
//       f. Viewer's client calls /api/unlock with its RSA pubkey + assetID
//       g. Server re-derives the SAME transportKey from stored asset_secret
//       h. Returns it RSA-encrypted
//       i. Client decrypts → gets transportKey → decrypts ENC_KEYS_B64 → gets tempKeys[]
//       j. Decrypts each brick segment → plays video
//
// This means:
//   ✓ tempKeys never touch the network in plaintext
//   ✓ ENC_KEYS_B64 in HTML is useless without the vault
//   ✓ Server is fully stateless for playback (just HMAC math)
//   ✓ Kill switch works: killed=true → vault returns 403 → no transportKey
// ─────────────────────────────────────────────────────────────────────────────

import { FFmpeg } from '@ffmpeg/ffmpeg';
// fetchFile removed — we use WORKERFS mount for zero-copy input instead

const ffmpeg = new FFmpeg();

// ─── Constants ────────────────────────────────────────────────────────────────
const SEGMENT_SIZE = 2 * 1024 * 1024; // 2MB per segment — good balance for MSE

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

const splitFragmentedMp4 = (uint8) => {
    let offset = 0, splitIndex = -1, foundMoov = false;
    const log = [];
    while (offset < uint8.length - 8) {
        const size = readUint32(uint8, offset);
        const type = readBoxType(uint8, offset);
        log.push('  offset=' + offset + ' type=' + type + ' size=' + size);
        if (type === 'moov') foundMoov = true;
        if (type === 'moof' || type === 'mdat') { splitIndex = offset; break; }
        if (size < 8) break;
        offset += size;
    }
    console.log('[Engine] Box walk:\n' + log.join('\n'));
    if (splitIndex === -1) throw new Error(
        'Failed to locate moof/mdat. ' +
        (foundMoov ? 'moov found but no moof.' : 'moov not found — FFmpeg output corrupt?')
    );
    return { brainBytes: uint8.slice(0, splitIndex), brickBytes: uint8.slice(splitIndex) };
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
const OPFS_FILES = ['vf_defrag.mp4', 'vf_fragmented.mp4', 'vf_encrypted.bin', 'vf_output.html'];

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

    // Progress layout:
    //   0-40%  = FFmpeg pass 1 (defragment)
    //  40-45%  = Shuttle pass 1 to OPFS
    //  45-75%  = FFmpeg pass 2 (fragment)
    //  75-80%  = Shuttle pass 2 to OPFS
    //  80-90%  = Split + encrypt segments
    //  (90-100% is handled by the caller for vault upload + asset generation)
    let currentPass = 1; // Track which FFmpeg pass we're in
    const reportProgress = (pct, label) => {
        if (onProgress) onProgress({ pct: Math.round(pct), label });
    };

    ffmpeg.on('log', ({ message }) => {
        // Filter out 'Aborted()' — this is normal WASM exit behavior, NOT an error.
        // FFmpeg WASM prints this when its main() function returns after exec() completes.
        if (message === 'Aborted()' || message === 'Aborted') return;
        console.log('[FFmpeg]', message);
    });
    ffmpeg.on('progress', ({ progress }) => {
        const pct = Math.round(progress * 100);
        console.log('[FFmpeg]', pct + '%');
        if (currentPass === 1) {
            // Pass 1: map 0-100% FFmpeg progress to 0-40% overall
            reportProgress(pct * 0.4, 'Defragmenting… ' + pct + '%');
        } else {
            // Pass 2: map 0-100% FFmpeg progress to 45-75% overall
            reportProgress(45 + pct * 0.3, 'Fragmenting… ' + pct + '%');
        }
    });

    const opfsRoot = await navigator.storage.getDirectory();

    console.log('[Engine] Input:', file.name, (file.size / 1024 / 1024).toFixed(1), 'MB');

    // ── Mount input via WORKERFS (zero-copy — FFmpeg reads from disk, not RAM) ──
    await ffmpeg.createDir('/input');
    await ffmpeg.mount('WORKERFS', { files: [file] }, '/input');
    const inputPath = '/input/' + file.name;

    // ── Pass 1: defragment ──────────────────────────────────────────────────
    console.log('[Engine] Pass 1: defragmenting...');
    await ffmpeg.exec([
        '-probesize', '50000000', '-analyzeduration', '50000000',
        '-err_detect', 'ignore_err',
        '-i', inputPath, '-map', '0:v:0', '-map', '0:a:0?',
        '-c', 'copy', '-map_metadata', '-1', '-ignore_unknown',
        '-movflags', '+faststart', '-fflags', '+genpts', 'defrag.mp4'
    ]);

    // Verify ffmpeg produced output (will fail for unsupported codecs like AV1 on some builds)
    try {
        // Probe: just check the file exists by listing the directory.
        // DO NOT use readFile here — it loads the entire file into memory!
        const files = await ffmpeg.listDir('/');
        if (!files.some(f => f.name === 'defrag.mp4')) throw new Error('not found');
    } catch (fsErr) {
        throw new Error(
            'FFmpeg failed to process the video. This may be caused by an unsupported codec (e.g. AV1). ' +
            'Try converting your video to H.264/MP4 format first, or upload an MP4 encoded with H.264.'
        );
    }

    // Shuttle defrag output to OPFS, free WASM FS memory
    reportProgress(40, 'Saving pass 1 output…');
    console.log('[Engine] Shuttling pass 1 output to OPFS...');
    const defragHandle = await opfsRoot.getFileHandle('vf_defrag.mp4', { create: true });
    const defragWritable = await defragHandle.createWritable();
    await shuttleWasmToOPFS(ffmpeg, 'defrag.mp4', defragWritable, (written, total) => {
        reportProgress(40 + (written / total) * 5, 'Saving pass 1… ' + Math.round(written / total * 100) + '%');
    });
    // Unmount WORKERFS input to free resources
    await ffmpeg.unmount('/input');
    await ffmpeg.deleteDir('/input');

    // ── Pass 2: fragment ────────────────────────────────────────────────────
    // Mount OPFS defrag file via WORKERFS for zero-copy input (no arrayBuffer!)
    // This is the key fix for the 2GB limit: instead of loading the entire
    // defrag file into RAM and then writing it to WASM FS, we let FFmpeg
    // read directly from the OPFS-backed file.
    currentPass = 2;
    reportProgress(45, 'Fragmenting…');
    console.log('[Engine] Pass 2: fragmenting (zero-copy WORKERFS mount)...');
    const defragFile = await defragHandle.getFile();
    await ffmpeg.createDir('/input2');
    await ffmpeg.mount('WORKERFS', { files: [defragFile] }, '/input2');

    await ffmpeg.exec([
        '-i', '/input2/' + defragFile.name, '-map', '0:v:0', '-map', '0:a:0?',
        '-c:v', 'copy', '-c:a', 'copy', '-map_metadata', '-1',
        '-movflags', 'frag_keyframe+empty_moov+default_base_moof+omit_tfhd_offset',
        '-frag_duration', '2000000', '-brand', 'isom', '-use_editlist', '0',
        'fragmented.mp4'
    ]);

    // Unmount pass 2 input
    await ffmpeg.unmount('/input2');
    await ffmpeg.deleteDir('/input2');

    // Shuttle fragmented output to OPFS, free WASM FS memory
    reportProgress(75, 'Saving pass 2 output…');
    console.log('[Engine] Shuttling pass 2 output to OPFS...');
    const fragHandle = await opfsRoot.getFileHandle('vf_fragmented.mp4', { create: true });
    const fragWritable = await fragHandle.createWritable();
    await shuttleWasmToOPFS(ffmpeg, 'fragmented.mp4', fragWritable, (written, total) => {
        reportProgress(75 + (written / total) * 5, 'Saving pass 2… ' + Math.round(written / total * 100) + '%');
    });
    // Clean up OPFS defrag (no longer needed)
    try { await opfsRoot.removeEntry('vf_defrag.mp4'); } catch (e) { /* ok */ }

    // ── Split brain/brick from OPFS ─────────────────────────────────────────
    reportProgress(80, 'Splitting brain/brick…');
    console.log('[Engine] Splitting brain/brick from OPFS...');
    const { brainBytes: rawBrain, brickOffset } = await splitFragmentedMp4FromOPFS(fragHandle);
    const brainBytes = removeUdtaFromBrain(patchFtypBrand(rawBrain));
    const codec      = detectCodec(brainBytes);
    const audioCodec = detectAudioCodec(brainBytes);

    // ── Encrypt segment-by-segment to OPFS ──────────────────────────────────
    reportProgress(82, 'Encrypting segments…');
    console.log('[Engine] Encrypting segments to OPFS...');
    const fragFile2  = await fragHandle.getFile();
    const brickSize  = fragFile2.size - brickOffset;
    const totalSegments = Math.ceil(brickSize / SEGMENT_SIZE);
    const tempKeys = [];   // Array of hex strings, one per segment

    const encHandle   = await opfsRoot.getFileHandle('vf_encrypted.bin', { create: true });
    const encWritable = await encHandle.createWritable();

    for (let i = 0; i < totalSegments; i++) {
        const segStart = brickOffset + (i * SEGMENT_SIZE);
        const segEnd   = Math.min(segStart + SEGMENT_SIZE, fragFile2.size);
        // Read one 2MB segment from OPFS
        const plainBuf = await fragFile2.slice(segStart, segEnd).arrayBuffer();
        const plain    = new Uint8Array(plainBuf);
        const key      = crypto.getRandomValues(new Uint8Array(32));
        const enc      = await aesEncryptSegment(plain, key);
        // Append encrypted segment to OPFS output
        await encWritable.write(enc);
        tempKeys.push([...key].map(b => b.toString(16).padStart(2, '0')).join(''));
        // Report encrypt progress: 82-90% overall
        reportProgress(82 + ((i + 1) / totalSegments) * 8, 'Encrypting… ' + (i + 1) + '/' + totalSegments);
        // Log to terminal periodically (every 50 segments) so the user sees progress
        if ((i + 1) % 50 === 0 || i === 0 || i === totalSegments - 1) {
            console.log('[Engine] Encrypting segment ' + (i + 1) + '/' + totalSegments +
                        ' (' + Math.round((i + 1) / totalSegments * 100) + '%)');
        }
    }
    await encWritable.close();

    // Clean up OPFS fragmented file (no longer needed)
    try { await opfsRoot.removeEntry('vf_fragmented.mp4'); } catch (e) { /* ok */ }

    console.log('[Engine] Encryption complete — ' + totalSegments + ' segments encrypted');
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

    // ── Stream-write HTML to OPFS ───────────────────────────────────────────
    // Instead of building one giant HTML string with the entire base64 brick,
    // we write preamble → stream base64 chunks → epilogue directly to OPFS.
    const opfsRoot = await navigator.storage.getDirectory();
    const htmlHandle = await opfsRoot.getFileHandle('vf_output.html', { create: true });
    const htmlWritable = await htmlHandle.createWritable();

    // Write HTML preamble (everything up to and including the opening quote of BRICK_B64)
    await htmlWritable.write(generateHtmlPreamble({
        fileName:    data.fileName,
        assetID,
        vaultUrl:    VAULT_URL,
        codec,
        audioCodec,
        encKeysB64,
        segmentCount: data.segmentCount,
        segmentSize:  SEGMENT_SIZE
    }));

    // Stream base64-encode each 2MB encrypted chunk from OPFS
    const encBrickFile = await data.encBrickHandle.getFile();
    const CHUNK = SEGMENT_SIZE; // Match segment size for aligned base64
    let totalB64Chars = 0;
    for (let i = 0; i < encBrickFile.size; i += CHUNK) {
        const slice = await encBrickFile.slice(i, Math.min(i + CHUNK, encBrickFile.size)).arrayBuffer();
        const b64chunk = uint8ToBase64(new Uint8Array(slice));
        totalB64Chars += b64chunk.length;
        await htmlWritable.write(b64chunk);
    }

    // Write HTML epilogue (closing quote + rest of HTML/JS)
    await htmlWritable.write(generateHtmlEpilogue());
    await htmlWritable.close();

    console.log('[Engine] HTML asset written to OPFS:', assetID,
                '| Segments:', data.segmentCount,
                '| Brick B64:', totalB64Chars, 'chars');

    // Clean up OPFS encrypted brick (now embedded in HTML)
    try { await opfsRoot.removeEntry('vf_encrypted.bin'); } catch (e) { /* ok */ }

    return htmlHandle; // Return OPFS FileHandle, not Blob
};

// ─── HTML Template (split into Preamble + Epilogue for streaming) ─────────────
// The HTML asset is written to OPFS in three parts:
//   1. Preamble: DOCTYPE through `var BRICK_B64 = '`
//   2. Base64 brick data: streamed chunk-by-chunk from OPFS encrypted file
//   3. Epilogue: `';` through `</html>`
// This avoids ever holding the entire base64 string in memory.

function generateHtmlPreamble({ fileName, assetID, vaultUrl, codec, audioCodec,
                                  encKeysB64, segmentCount, segmentSize }) {
    return `<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>VERIFY FLUX SENTINEL: ${fileName}</title>
    <style>
        *{margin:0;padding:0;box-sizing:border-box}
        body{background:linear-gradient(135deg,#0a0a0a,#1a1a1a);color:#fff;
             font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;
             display:flex;align-items:center;justify-content:center;min-height:100vh}
        #player{width:100%;max-width:100vw;max-height:100vh;display:none}
        .lock{border:2px solid #00ff00;padding:3rem;background:rgba(10,10,10,0.95);
              border-radius:16px;text-align:center;max-width:500px;
              box-shadow:0 0 40px rgba(0,255,0,0.3)}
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
        #wm-s{position:fixed;top:0;left:0;width:100%;height:100%;
              pointer-events:none;z-index:10;display:none;align-items:center;
              justify-content:center;opacity:.012;color:#fff;font-size:1.8vw;
              font-weight:bold;font-family:monospace;text-align:center;
              word-break:break-all;user-select:none;white-space:pre-wrap}
        #wm-d{position:fixed;pointer-events:none;z-index:11;display:none;
              opacity:.018;color:#fff;font-size:1.1vw;font-weight:bold;
              font-family:monospace;user-select:none;transition:top 2s ease,left 2s ease}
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
    <video id="player" controls controlsList="nodownload" playsinline></video>
    <div id="wm-s"></div>
    <div id="wm-d"></div>

<script>
// ── Asset constants (non-sensitive — brick is encrypted, keys blob is encrypted) ──
var ENC_KEYS_B64 = '${encKeysB64}';
var ASSET_ID     = '${assetID}';
var VAULT_URL    = '${vaultUrl}';
var CODEC        = '${codec}';
var AUDIO        = '${audioCodec}';
var MIME_TYPE    = 'video/mp4; codecs="' + CODEC + ', ' + AUDIO + '"';
var TOTAL_SEGS   = ${segmentCount};
var SEG_SIZE     = ${segmentSize};
var BRICK_B64    = '`;
}

function generateHtmlEpilogue() {
    return `';

// ── Lazy per-segment Base64 decoding ─────────────────────────────────────────
// Instead of decoding the entire multi-GB BRICK_B64 string at once (OOM),
// we decode only the segment needed for current playback.
// Each 2MB encrypted segment encodes to ceil(2MB * 4/3) base64 characters.
// The last segment may be shorter.
var B64_SEG_CHARS = Math.ceil(SEG_SIZE * 4 / 3);

function getEncryptedSegment(index) {
    var start = index * B64_SEG_CHARS;
    var end   = Math.min(start + B64_SEG_CHARS, BRICK_B64.length);
    var chunk = BRICK_B64.substring(start, end);
    return b64ToBytes(chunk);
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

// ── Watermark ─────────────────────────────────────────────────────────────────
async function initWatermarks() {
    var ip = 'unknown';
    try { ip = (await (await fetch('https://api.ipify.org?format=json')).json()).ip; } catch(e) {}
    var info = ip + ' | ' + window.location.href + ' | ' + new Date().toISOString().slice(0,19);
    var wms = document.getElementById('wm-s');
    wms.textContent = info + '\\n' + info + '\\n' + info;
    wms.style.display = 'flex';
    var wmd = document.getElementById('wm-d');
    wmd.textContent = ip + '\\n' + window.location.hostname;
    wmd.style.display = 'block';
    function mv() { wmd.style.left = (5+Math.random()*75)+'vw'; wmd.style.top = (5+Math.random()*85)+'vh'; }
    mv(); setInterval(mv, 30000);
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
        // Lazy decoding — no b64ToBytes(BRICK_B64) call here!
        console.log('Brain:', brainBytes.length, 'B | Keys:', tempKeys.length);

        // ── iOS / Safari without MediaSource ────────────────────────────────
        if (typeof MediaSource === 'undefined' || !MediaSource.isTypeSupported(MIME_TYPE)) {
            step(3, 'iOS detected — decrypting video segment by segment...');
            // Decrypt segments one at a time using lazy base64 decoding.
            // Use Blob parts array instead of concatenating into a single Uint8Array —
            // the Blob constructor handles memory much more efficiently by allowing
            // the browser to page parts to disk, avoiding OOM on large files.
            var blobParts = [brainBytes];
            for (var si = 0; si < tempKeys.length; si++) {
                step(3, 'Decrypting segment ' + (si + 1) + '/' + tempKeys.length + '...');
                var encSeg = getEncryptedSegment(si);
                var dec = await decryptSegment(encSeg, tempKeys[si]);
                blobParts.push(dec);
            }
            var blobUrl = URL.createObjectURL(new Blob(blobParts, { type: 'video/mp4' }));
            blobParts = null; // Release for GC
            document.getElementById('lock').style.display = 'none';
            player.style.display = 'block';
            player.src = blobUrl;
            player.play().catch(function() { document.getElementById('dbg').textContent = 'Tap video to play'; });
            await startSession();
            setInterval(function() { if (!player.paused) pingSession(Math.floor(player.currentTime)); }, 15000);
            initWatermarks();
            return;
        }

        // ── MSE path (Chrome, Firefox, Desktop Safari) ───────────────────────
        step(3, 'Validating codec: ' + MIME_TYPE);
        if (!MediaSource.isTypeSupported(MIME_TYPE)) throw new Error('Codec not supported: ' + MIME_TYPE);

        step(4, 'Initializing MediaSource...');
        var ms = new MediaSource();
        player.src = URL.createObjectURL(ms);
        await new Promise(function(res, rej) {
            ms.addEventListener('sourceopen', res, { once: true });
            ms.addEventListener('error',      rej, { once: true });
        });
        var sb = ms.addSourceBuffer(MIME_TYPE);
        console.log('SourceBuffer mode:', sb.mode);

        step(5, 'Appending init segment + segment 0...');
        await new Promise(function(r) { setTimeout(r, 0); }); // yield to browser

        // Decrypt and append the first segment together with brain (lazy decode)
        var seg0enc = getEncryptedSegment(0);
        var seg0dec = await decryptSegment(seg0enc, tempKeys[0]);
        var initBuf = new Uint8Array(brainBytes.length + seg0dec.length);
        initBuf.set(brainBytes, 0);
        initBuf.set(seg0dec, brainBytes.length);
        await appendBuffer(sb, initBuf);
        console.log('Brain + segment 0 appended OK');

        // Show player immediately — don't wait for full decode
        document.getElementById('lock').style.display = 'none';
        player.style.display = 'block';
        player.play().catch(function() { document.getElementById('dbg').textContent = 'Click video to play'; });
        await startSession();
        setInterval(function() { if (!player.paused) pingSession(Math.floor(player.currentTime)); }, 15000);
        startKillPoll(player);
        initWatermarks();

        step(6, 'Streaming remaining segments...');
        var TARGET_BUFFER = 30; // seconds of buffer ahead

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

            // Lazy decode + decrypt each segment on demand
            var encSeg = getEncryptedSegment(si);
            var dec = await decryptSegment(encSeg, tempKeys[si]);
            await appendBuffer(sb, dec);
        }

        if (ms.readyState === 'open') ms.endOfStream();
        console.log('[Engine] All segments streamed successfully');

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