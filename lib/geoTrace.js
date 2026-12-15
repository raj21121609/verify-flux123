// Server-side IP geolocation resolver and cache for VerifyFlux GeoTrace.
// Never trusts client-submitted coordinates. Private/invalid IPs are never
// mapped to fake locations, and lookups are cached so heartbeats never trigger
// repeated external API calls.

import crypto from 'crypto';
import net from 'net';

const MEMORY_CACHE_TTL_MS = 6 * 60 * 60 * 1000; // 6 hours
const NEGATIVE_CACHE_TTL_MS = 5 * 60 * 1000;  // 5 minutes on rate-limit/error
const DB_CACHE_MAX_AGE_MS = 24 * 60 * 60 * 1000; // 24 hours
const MAX_CACHE_ENTRIES = 500;
const FETCH_TIMEOUT_MS = 3500;

const memoryCache = new Map();

export function normalizeIP(raw) {
    if (typeof raw !== 'string') return '';
    let ip = raw.trim();
    if (!ip) return '';
    if (ip.startsWith('::ffff:')) ip = ip.slice(7);
    return ip;
}

export function isPrivateOrInvalidIP(raw) {
    const ip = normalizeIP(raw);
    if (!ip || ip.toLowerCase() === 'unknown') return true;

    const version = net.isIP(ip);
    if (version === 4) {
        const parts = ip.split('.').map(Number);
        if (parts.length !== 4 || parts.some(n => !Number.isInteger(n) || n < 0 || n > 255)) return true;
        const [a, b] = parts;
        if (a === 0 || a === 10 || a === 127) return true;
        if (a === 169 && b === 254) return true;
        if (a === 172 && b >= 16 && b <= 31) return true;
        if (a === 192 && b === 168) return true;
        if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT
        if (a >= 224) return true; // Multicast / reserved
        return false;
    }

    if (version === 6) {
        const lower = ip.toLowerCase();
        if (lower === '::' || lower === '::1') return true;
        if (lower.startsWith('fc') || lower.startsWith('fd')) return true; // Unique local
        if (lower.startsWith('fe80:')) return true; // Link-local
        return false;
    }

    return true;
}

function emptyGeo(status = 'unavailable') {
    return {
        status,
        city: null,
        region: null,
        country: null,
        latitude: null,
        longitude: null,
        geo_updated_at: null,
    };
}

function setMemoryCache(ip, value, ttlMs) {
    if (memoryCache.size >= MAX_CACHE_ENTRIES) {
        const oldestKey = memoryCache.keys().next().value;
        if (oldestKey) memoryCache.delete(oldestKey);
    }
    memoryCache.set(ip, { value, expiresAt: Date.now() + ttlMs });
}

export function clearGeoCache() {
    memoryCache.clear();
}

export async function resolveIpGeolocation(rawIP, { supabase = null, fetchImpl = globalThis.fetch } = {}) {
    const ip = normalizeIP(rawIP);
    if (isPrivateOrInvalidIP(ip)) {
        return emptyGeo('private_or_invalid');
    }

    const cached = memoryCache.get(ip);
    if (cached && cached.expiresAt > Date.now()) {
        return cached.value;
    }

    // Check Supabase for a recent cached resolution on this IP
    if (supabase) {
        try {
            const since = new Date(Date.now() - DB_CACHE_MAX_AGE_MS).toISOString();
            const { data, error } = await supabase
                .from('sessions')
                .select('city, region, country, latitude, longitude, geo_updated_at')
                .eq('viewer_ip', ip)
                .gte('geo_updated_at', since)
                .not('latitude', 'is', null)
                .not('longitude', 'is', null)
                .order('geo_updated_at', { ascending: false })
                .limit(1)
                .maybeSingle();

            if (!error && data && Number.isFinite(data.latitude) && Number.isFinite(data.longitude)) {
                const dbHit = {
                    status: 'resolved',
                    city: data.city || null,
                    region: data.region || null,
                    country: data.country || null,
                    latitude: Number(data.latitude),
                    longitude: Number(data.longitude),
                    geo_updated_at: data.geo_updated_at,
                };
                setMemoryCache(ip, dbHit, MEMORY_CACHE_TTL_MS);
                return dbHit;
            }
        } catch (err) {
            console.warn('GeoTrace DB cache lookup skipped:', err.message);
        }
    }

    if (typeof fetchImpl !== 'function') {
        return emptyGeo('unavailable');
    }

    try {
        const keyParam = process.env.IPAPI_KEY ? `?key=${encodeURIComponent(process.env.IPAPI_KEY)}` : '';
        const url = `https://ipapi.co/${encodeURIComponent(ip)}/json/${keyParam}`;
        const response = await fetchImpl(url, {
            headers: { Accept: 'application/json', 'User-Agent': 'VerifyFlux-GeoTrace/1.0' },
            signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
        });

        if (!response.ok) {
            const status = response.status === 429 ? 'rate_limited' : 'unavailable';
            const miss = emptyGeo(status);
            setMemoryCache(ip, miss, NEGATIVE_CACHE_TTL_MS);
            return miss;
        }

        const data = await response.json();
        const lat = Number(data?.latitude);
        const lon = Number(data?.longitude);

        if (data?.error || !Number.isFinite(lat) || !Number.isFinite(lon)) {
            const miss = emptyGeo('unavailable');
            setMemoryCache(ip, miss, NEGATIVE_CACHE_TTL_MS);
            return miss;
        }

        const resolved = {
            status: 'resolved',
            city: typeof data.city === 'string' && data.city.trim() ? data.city.trim() : null,
            region: typeof data.region === 'string' && data.region.trim() ? data.region.trim() : null,
            country: typeof data.country_name === 'string' && data.country_name.trim()
                ? data.country_name.trim()
                : (typeof data.country === 'string' && data.country.trim() ? data.country.trim() : null),
            latitude: lat,
            longitude: lon,
            geo_updated_at: new Date().toISOString(),
        };
        setMemoryCache(ip, resolved, MEMORY_CACHE_TTL_MS);
        return resolved;
    } catch (err) {
        console.warn('GeoTrace external lookup failed:', err.message);
        const miss = emptyGeo('unavailable');
        setMemoryCache(ip, miss, NEGATIVE_CACHE_TTL_MS);
        return miss;
    }
}

export function haversineDistanceKm(lat1, lon1, lat2, lon2) {
    if (![lat1, lon1, lat2, lon2].every(Number.isFinite)) return null;
    const toRad = (deg) => (deg * Math.PI) / 180;
    const R = 6371;
    const dLat = toRad(lat2 - lat1);
    const dLon = toRad(lon2 - lon1);
    const a =
        Math.sin(dLat / 2) ** 2 +
        Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
    return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export function createCopyID(assetID, sessionID, masterKeyHex = process.env.SEGMENT_MASTER_KEY) {
    if (!masterKeyHex || !assetID || !sessionID) return null;
    const digest = crypto.createHmac('sha256', Buffer.from(masterKeyHex, 'hex'))
        .update(`copy:${assetID}:${sessionID}`)
        .digest('base64url');
    return `vf-${digest.slice(0, 16)}`;
}
