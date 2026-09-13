// Explainable, best-effort forensic anomaly rules. These rules create evidence
// records only; they never block playback or alter cryptographic authorization.

import { createClient } from '@supabase/supabase-js';
import { recordForensicEvent } from './forensicEvents.js';

const supabase = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_KEY);

export async function detectSessionStartAnomalies({ assetID, sessionID, copyID, viewerIP }) {
    if (!assetID || !viewerIP || viewerIP === 'unknown') return;

    const windowMinutes = 10;
    const since = new Date(Date.now() - windowMinutes * 60 * 1000).toISOString();
    const { count, error } = await supabase
        .from('sessions')
        .select('id', { count: 'exact', head: true })
        .eq('asset_id', assetID)
        .eq('viewer_ip', viewerIP)
        .gte('last_seen', since);

    if (error) {
        console.error('Forensic session anomaly query failed:', error.message);
        return;
    }

    if ((count || 0) >= 3) {
        await recordForensicEvent({
            assetID,
            sessionID,
            copyID,
            eventType: 'suspicious_behavior',
            riskScore: 55,
            metadata: {
                rule: 'rapid_sessions_same_network',
                sessionCount: count,
                windowMinutes,
                riskScore: 55
            }
        });
    }
}

export async function detectWatermarkVerificationAnomalies({ assetID, copyID }) {
    if (!assetID || !copyID) return;

    const windowDays = 7;
    const since = new Date(Date.now() - windowDays * 24 * 60 * 60 * 1000).toISOString();
    const { count, error } = await supabase
        .from('forensic_events')
        .select('id', { count: 'exact', head: true })
        .eq('asset_id', assetID)
        .eq('copy_id', copyID)
        .eq('event_type', 'watermark_verified')
        .gte('event_time', since);

    if (error) {
        console.error('Forensic watermark anomaly query failed:', error.message);
        return;
    }

    if ((count || 0) >= 5) {
        await recordForensicEvent({
            assetID,
            copyID,
            eventType: 'suspicious_behavior',
            riskScore: 35,
            metadata: {
                rule: 'repeated_watermark_verification',
                verificationCount: count,
                windowDays,
                riskScore: 35
            }
        });
    }
}
