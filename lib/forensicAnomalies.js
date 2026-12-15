// Explainable, best-effort forensic anomaly rules. These rules create evidence
// records only; they never block playback or alter cryptographic authorization.

import { createClient } from '@supabase/supabase-js';
import { recordForensicEvent } from './forensicEvents.js';
import { haversineDistanceKm, isPrivateOrInvalidIP } from './geoTrace.js';

let _supabase = null;
function getSupabase() {
    if (!_supabase && process.env.SUPABASE_URL && process.env.SUPABASE_KEY) {
        _supabase = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_KEY);
    }
    return _supabase;
}

export const DEFAULT_GEO_ANOMALY_CONFIG = {
    distanceThresholdKm: Number(process.env.GEOTRACE_DISTANCE_KM) || 500,
    timeWindowMinutes: Number(process.env.GEOTRACE_TIME_WINDOW_MINUTES) || 60,
    impossibleSpeedKmh: Number(process.env.GEOTRACE_IMPOSSIBLE_SPEED_KMH) || 900,
    multiLocationThreshold: Number(process.env.GEOTRACE_MULTI_LOCATION_COUNT) || 3,
};

function formatLocationLabel({ city, region, country }) {
    return [city, region, country].filter(Boolean).join(', ') || 'Unknown location';
}

/**
 * Pure evaluator for the `geographically_unusual_session` rule.
 * Evaluates distance, elapsed time, implied travel speed, and multi-country spread.
 * Never classifies a viewer as malicious — produces a risk signal for review.
 */
export function evaluateGeographicalAnomaly({
    currentGeo,
    currentIP = null,
    recentSessions = [],
    nowMs = Date.now(),
    config = DEFAULT_GEO_ANOMALY_CONFIG,
}) {
    if (!currentGeo || !Number.isFinite(currentGeo.latitude) || !Number.isFinite(currentGeo.longitude)) {
        return null;
    }

    const windowMs = config.timeWindowMinutes * 60 * 1000;
    const distinctCountries = new Set();
    if (currentGeo.country) distinctCountries.add(currentGeo.country);

    let maxDistanceKm = 0;
    let fastestSpeedKmh = 0;
    let fastestDeltaMinutes = null;
    let previousSession = null;

    for (const prev of recentSessions) {
        if (!prev || !Number.isFinite(prev.latitude) || !Number.isFinite(prev.longitude)) continue;
        const prevTs = new Date(prev.last_seen || prev.geo_updated_at || 0).getTime();
        if (!Number.isFinite(prevTs) || prevTs <= 0) continue;

        const deltaMs = Math.max(60 * 1000, nowMs - prevTs); // Floor at 1 min to avoid div-by-zero
        if (deltaMs > windowMs) continue;

        if (prev.country) distinctCountries.add(prev.country);

        const distanceKm = haversineDistanceKm(
            currentGeo.latitude,
            currentGeo.longitude,
            prev.latitude,
            prev.longitude
        );
        if (!Number.isFinite(distanceKm)) continue;

        const speedKmh = distanceKm / (deltaMs / 3600000);
        if (distanceKm > maxDistanceKm) maxDistanceKm = distanceKm;
        if (speedKmh > fastestSpeedKmh) {
            fastestSpeedKmh = speedKmh;
            fastestDeltaMinutes = Math.round(deltaMs / 60000);
            previousSession = prev;
        }
    }

    const currentLabel = formatLocationLabel(currentGeo);
    const prevLabel = previousSession ? formatLocationLabel(previousSession) : null;

    const triggersImpossibleTravel =
        maxDistanceKm >= config.distanceThresholdKm &&
        fastestSpeedKmh >= config.impossibleSpeedKmh;

    const triggersMultiLocation =
        distinctCountries.size >= config.multiLocationThreshold &&
        maxDistanceKm >= config.distanceThresholdKm;

    if (!triggersImpossibleTravel && !triggersMultiLocation) {
        return null;
    }

    let riskScore = 50;
    if (triggersImpossibleTravel && fastestSpeedKmh >= 1500) riskScore += 15;
    if (triggersMultiLocation) riskScore += 15;
    riskScore = Math.min(85, riskScore);

    const reasons = [];
    if (triggersImpossibleTravel) {
        reasons.push(
            `Access from ${currentLabel} (~${Math.round(maxDistanceKm)} km from ${prevLabel} within ${fastestDeltaMinutes} min; ~${Math.round(fastestSpeedKmh)} km/h implied)`
        );
    }
    if (triggersMultiLocation) {
        reasons.push(
            `${distinctCountries.size} distinct countries observed within ${config.timeWindowMinutes} min`
        );
    }

    const explanation =
        `${reasons.join('; ')}. ` +
        `Treat as a risk signal for review — VPNs, proxies, mobile carrier NAT, or IP geolocation variance can cause this.`;

    return {
        rule: 'geographically_unusual_session',
        riskScore,
        distanceKm: Math.round(maxDistanceKm),
        speedKmh: Math.round(fastestSpeedKmh),
        deltaMinutes: fastestDeltaMinutes,
        distinctCountries: distinctCountries.size,
        windowMinutes: config.timeWindowMinutes,
        previousSessionId: previousSession?.id || null,
        previousIP: previousSession?.viewer_ip || null,
        previousLocation: prevLabel,
        currentLocation: currentLabel,
        currentIP,
        explanation,
    };
}

export async function detectSessionStartAnomalies({ assetID, sessionID, copyID, viewerIP, db = getSupabase() }) {
    if (!assetID || !viewerIP || viewerIP === 'unknown' || !db) return;

    const windowMinutes = 10;
    const since = new Date(Date.now() - windowMinutes * 60 * 1000).toISOString();
    const { count, error } = await db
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
                riskScore: 55,
            },
        });
    }
}

export async function detectWatermarkVerificationAnomalies({ assetID, copyID, db = getSupabase() }) {
    if (!assetID || !copyID || !db) return;

    const windowDays = 7;
    const since = new Date(Date.now() - windowDays * 24 * 60 * 60 * 1000).toISOString();
    const { count, error } = await db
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
                riskScore: 35,
            },
        });
    }
}

export async function detectGeographicalAnomalies({
    assetID,
    sessionID,
    copyID,
    viewerIP,
    city,
    region,
    country,
    latitude,
    longitude,
    db = getSupabase(),
    recordEvent = recordForensicEvent,
    nowMs = Date.now(),
}) {
    if (!assetID || !db || isPrivateOrInvalidIP(viewerIP)) return null;
    if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return null;

    const since = new Date(nowMs - DEFAULT_GEO_ANOMALY_CONFIG.timeWindowMinutes * 60 * 1000).toISOString();
    const { data: recentSessions, error } = await db
        .from('sessions')
        .select('id, viewer_ip, city, region, country, latitude, longitude, last_seen, geo_updated_at')
        .eq('asset_id', assetID)
        .gte('last_seen', since)
        .neq('id', sessionID || '')
        .order('last_seen', { ascending: false })
        .limit(25);

    if (error) {
        if (error.code !== '42703') {
            console.error('Forensic geo anomaly query failed:', error.message);
        }
        return null;
    }

    const finding = evaluateGeographicalAnomaly({
        currentGeo: { city, region, country, latitude, longitude },
        currentIP: viewerIP,
        recentSessions: recentSessions || [],
        nowMs,
    });

    if (!finding) return null;

    await recordEvent({
        assetID,
        sessionID,
        copyID,
        eventType: 'suspicious_behavior',
        riskScore: finding.riskScore,
        metadata: {
            rule: finding.rule,
            riskScore: finding.riskScore,
            viewer_ip: viewerIP,
            city: city || null,
            region: region || null,
            country: country || null,
            latitude,
            longitude,
            distanceKm: finding.distanceKm,
            speedKmh: finding.speedKmh,
            deltaMinutes: finding.deltaMinutes,
            distinctCountries: finding.distinctCountries,
            windowMinutes: finding.windowMinutes,
            previousSessionId: finding.previousSessionId,
            previousLocation: finding.previousLocation,
            explanation: finding.explanation,
        },
    });

    return finding;
}
