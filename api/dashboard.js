// api/dashboard.js
// Returns all assets owned by an email address, with their live session data.
// Sessions are joined server-side so the client gets everything in one call.
//
// GET /api/dashboard?email=owner@example.com
//
// Response:
// {
//   assets: [{
//     id, file_name, segment_count, whitelist, killed, created_at,
//     sessions: [{ id, viewer_ip, checkpoint, last_seen, viewer_url }]
//   }]
// }

import { createClient } from '@supabase/supabase-js';
import { requireOwner } from '../lib/auth.js';
import { createCopyID } from '../lib/geoTrace.js';

const supabase = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_KEY);

export default async function handler(req, res) {
    // CORS — always first
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');

    if (req.method === 'OPTIONS') return res.status(204).end();
    if (req.method !== 'GET')    return res.status(405).json({ error: 'Method Not Allowed' });

    try {
        const owner = await requireOwner(req, res);
        if (!owner) return;

        // Single-asset lookup (also handles rewritten /api/dashboard/asset?id=<uuid>)
        if (req.query?.__asset || (req.url && req.url.includes('/dashboard/asset'))) {
            const { id } = req.query;
            const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
            if (!id || !uuidRegex.test(id)) return res.status(400).json({ error: 'Invalid id' });

            const { data: asset, error: aErr } = await supabase
                .from('assets')
                .select('id, file_name, segment_count, whitelist, killed, created_at')
                .eq('id', id)
                .eq('owner_email', owner.email)
                .single();
            if (aErr || !asset) return res.status(404).json({ error: 'Asset not found' });

            let { data: sessions, error: sErr } = await supabase
                .from('sessions')
                .select('id, viewer_ip, checkpoint, last_seen, viewer_url, city, region, country, latitude, longitude, geo_updated_at')
                .eq('asset_id', id)
                .order('last_seen', { ascending: false });
            if (sErr && /column|schema cache/i.test(sErr.message || '')) {
                ({ data: sessions } = await supabase
                    .from('sessions')
                    .select('id, viewer_ip, checkpoint, last_seen, viewer_url')
                    .eq('asset_id', id)
                    .order('last_seen', { ascending: false }));
            }
            const enrichedSessions = (sessions || []).map((s) => ({
                ...s,
                copy_id: createCopyID(id, s.id),
            }));
            return res.status(200).json({ ...asset, sessions: enrichedSessions });
        }

        // Fetch all assets for this owner
        const { data: assets, error: assetErr } = await supabase
            .from('assets')
            .select('id, file_name, segment_count, whitelist, killed, created_at')
            .eq('owner_email', owner.email)
            .order('created_at', { ascending: false });

        if (assetErr) {
            console.error('Assets query error:', assetErr);
            return res.status(500).json({ error: 'Database error' });
        }

        if (!assets || assets.length === 0) {
            return res.status(200).json({ assets: [], geoAnomalies: [] });
        }

        // Fetch all sessions for these assets in one query
        const assetIDs = assets.map(a => a.id);

        let { data: sessions, error: sessionErr } = await supabase
            .from('sessions')
            .select('id, asset_id, viewer_ip, checkpoint, last_seen, viewer_url, city, region, country, latitude, longitude, geo_updated_at')
            .in('asset_id', assetIDs)
            .order('last_seen', { ascending: false });

        if (sessionErr && /column|schema cache/i.test(sessionErr.message || '')) {
            ({ data: sessions, error: sessionErr } = await supabase
                .from('sessions')
                .select('id, asset_id, viewer_ip, checkpoint, last_seen, viewer_url')
                .in('asset_id', assetIDs)
                .order('last_seen', { ascending: false }));
        }

        if (sessionErr) {
            console.error('Sessions query error:', sessionErr);
            // Non-fatal — return assets without session data
        }

        // Fetch recent suspicious_behavior events for GeoTrace anomaly intelligence
        let geoAnomalies = [];
        try {
            const { data: events } = await supabase
                .from('forensic_events')
                .select('id, asset_id, session_id, copy_id, event_type, event_time, risk_score, metadata_json')
                .in('asset_id', assetIDs)
                .eq('event_type', 'suspicious_behavior')
                .order('event_time', { ascending: false })
                .limit(50);

            geoAnomalies = (events || []).filter(
                ev => ev?.metadata_json?.rule === 'geographically_unusual_session'
            );
        } catch (err) {
            console.warn('Geo anomaly query skipped:', err.message);
        }

        // Join sessions into their parent assets
        const sessionMap = {};
        for (const s of (sessions || [])) {
            if (!sessionMap[s.asset_id]) sessionMap[s.asset_id] = [];
            sessionMap[s.asset_id].push({
                id:             s.id,
                copy_id:        createCopyID(s.asset_id, s.id),
                viewer_ip:      s.viewer_ip,
                checkpoint:     s.checkpoint,
                last_seen:      s.last_seen,
                viewer_url:     s.viewer_url,
                city:           s.city || null,
                region:         s.region || null,
                country:        s.country || null,
                latitude:       Number.isFinite(s.latitude) ? s.latitude : null,
                longitude:      Number.isFinite(s.longitude) ? s.longitude : null,
                geo_updated_at: s.geo_updated_at || null,
            });
        }

        const enriched = assets.map(a => ({
            ...a,
            sessions: sessionMap[a.id] || []
        }));

        return res.status(200).json({ assets: enriched, geoAnomalies });

    } catch (err) {
        console.error('Dashboard error:', err);
        return res.status(500).json({ error: 'Internal server error' });
    }
}

// Also export a single-asset endpoint used by the live tracking modal
// GET /api/dashboard/asset?id=<uuid>
// Note: in Vercel you'd put this in /api/dashboard/asset.js
// but since we use rewrites, adding it here as documentation.
// Create /api/dashboard/asset.js separately (see below).
