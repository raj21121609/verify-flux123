// GET /api/forensics/asset?id=<asset uuid>
// Owner-authorized forensic evidence timeline for one protected asset.

import { createClient } from '@supabase/supabase-js';
import { requireOwner } from '../../lib/auth.js';

const supabase = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_KEY);

export default async function handler(req, res) {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
    if (req.method === 'OPTIONS') return res.status(204).end();
    if (req.method !== 'GET') return res.status(405).json({ error: 'Method Not Allowed' });

    try {
        const owner = await requireOwner(req, res);
        if (!owner) return;
        const { id } = req.query;
        if (!isUUID(id)) return res.status(400).json({ error: 'Invalid asset id' });

        const { data: asset, error: assetError } = await supabase
            .from('assets')
            .select('id')
            .eq('id', id)
            .eq('owner_email', owner.email)
            .maybeSingle();
        if (assetError) throw assetError;
        if (!asset) return res.status(404).json({ error: 'Asset not found' });

        const { data: events, error } = await supabase
            .from('forensic_events')
            .select('id, session_id, copy_id, event_type, event_time, risk_score, metadata_json')
            .eq('asset_id', id)
            .order('event_time', { ascending: false })
            .limit(100);
        if (error) throw error;

        return res.status(200).json({ events: events || [] });
    } catch (error) {
        console.error('Forensic asset query failed:', error.message);
        return res.status(500).json({ error: 'Unable to load forensic events' });
    }
}

function isUUID(value) {
    return typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
}
