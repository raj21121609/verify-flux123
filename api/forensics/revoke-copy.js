// POST /api/forensics/revoke-copy
// Owner-authorized revocation of one forensic playback copy. This does not
// expose or rotate DRM keys; active players stop on their next heartbeat.

import { createClient } from '@supabase/supabase-js';
import { requireOwner } from '../../lib/auth.js';

const supabase = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_KEY);

export default async function handler(req, res) {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
    if (req.method === 'OPTIONS') return res.status(204).end();
    if (req.method !== 'POST') return res.status(405).json({ error: 'Method Not Allowed' });

    try {
        const owner = await requireOwner(req, res);
        if (!owner) return;
        const { assetID, copyID, reason = '' } = req.body || {};
        if (!isUUID(assetID) || !isCopyID(copyID)) {
            return res.status(400).json({ error: 'Invalid asset or copy identifier' });
        }

        const { data: asset, error: assetError } = await supabase
            .from('assets')
            .select('id')
            .eq('id', assetID)
            .eq('owner_email', owner.email)
            .maybeSingle();
        if (assetError) throw assetError;
        if (!asset) return res.status(404).json({ error: 'Asset not found' });

        const { error } = await supabase.from('revoked_copies').upsert({
            asset_id: assetID,
            copy_id: copyID,
            revoked_at: new Date().toISOString(),
            reason: String(reason).slice(0, 512)
        }, { onConflict: 'asset_id,copy_id' });
        if (error) throw error;

        return res.status(200).json({ ok: true });
    } catch (error) {
        console.error('Copy revocation failed:', error.message);
        return res.status(500).json({ error: 'Unable to revoke copy' });
    }
}

function isUUID(value) {
    return typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
}

function isCopyID(value) {
    return typeof value === 'string' && /^vf-[A-Za-z0-9_-]{16}$/.test(value);
}
