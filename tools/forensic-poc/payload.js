// tools/forensic-poc/payload.js
// ─────────────────────────────────────────────────────────────────────────────
// Re-exports payload functions from single production source of truth:
// src/utils/forensicWatermark.js
// ─────────────────────────────────────────────────────────────────────────────

export {
    SYNC_WORD,
    PAYLOAD_VERSION,
    TOTAL_PAYLOAD_BITS,
    computeCRC16,
    copyIdToBytes,
    bytesToCopyId,
    encodePayloadToBits,
    decodeBitsToPayload
} from '../../src/utils/forensicWatermark.js';
