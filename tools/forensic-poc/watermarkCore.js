// tools/forensic-poc/watermarkCore.js
// ─────────────────────────────────────────────────────────────────────────────
// Re-exports watermark core algorithms from single production source of truth:
// src/utils/forensicWatermark.js
// ─────────────────────────────────────────────────────────────────────────────

export {
    GRID_COLS,
    GRID_ROWS,
    CHIP_BLOCK_SIZE,
    CELL_BLOCKS_X,
    CELL_BLOCKS_Y,
    TOTAL_CELL_BLOCKS,
    NUM_REGIONS,
    SPATIAL_REGIONS,
    REGION_PERMUTATIONS,
    INVERSE_PERMUTATIONS,
    SYNC_BITS,
    CROP_HYPOTHESES,
    STRENGTH_PRESETS,
    generateCellChip,
    modulateWatermark,
    extractCellCorrelations,
    extractMultiRegionCorrelations,
    findBestCropHypothesis
} from '../../src/utils/forensicWatermark.js';
