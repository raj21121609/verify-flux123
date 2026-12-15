// Server-only, best-effort forensic event writer. These records support
// investigation and never participate in asset authorization or decryption.

import { createClient } from '@supabase/supabase-js';

let _supabase = null;
function getSupabase() {
    if (!_supabase && process.env.SUPABASE_URL && process.env.SUPABASE_KEY) {
        _supabase = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_KEY);
    }
    return _supabase;
}

export async function recordForensicEvent({
    assetID,
    sessionID = null,
    copyID = null,
    eventType,
    riskScore = null,
    metadata = {}
}) {
    if (!assetID || !eventType) return;
    const supabase = getSupabase();
    if (!supabase) return;

    const { error } = await supabase.from('forensic_events').insert([{
        asset_id: assetID,
        session_id: sessionID,
        copy_id: copyID,
        event_type: eventType,
        risk_score: Number.isInteger(riskScore) ? Math.max(0, Math.min(100, riskScore)) : null,
        metadata_json: sanitizeMetadata(metadata)
    }]);

    // Forensics must not affect DRM availability. A migration/configuration
    // problem is observable in logs but never blocks playback or revocation.
    if (error) console.error('Forensic event write failed:', error.message);
}

function sanitizeMetadata(metadata) {
    const safe = {};
    for (const [key, value] of Object.entries(metadata || {})) {
        if (typeof key !== 'string' || key.length > 64) continue;
        if (typeof value === 'string') safe[key] = value.slice(0, 512);
        else if (typeof value === 'number' || typeof value === 'boolean') safe[key] = value;
    }
    return safe;
}
