import test from 'node:test';
import assert from 'node:assert/strict';

import {
    isPrivateOrInvalidIP,
    resolveIpGeolocation,
    clearGeoCache,
    haversineDistanceKm,
    createCopyID,
} from '../lib/geoTrace.js';
import { evaluateGeographicalAnomaly } from '../lib/forensicAnomalies.js';

test('VerifyFlux GeoTrace Test Suite', async (t) => {
    await t.test('1. Private and invalid IPs are rejected without fake coordinates', async () => {
        clearGeoCache();
        const privateIps = [
            '',
            'unknown',
            'not-an-ip',
            '127.0.0.1',
            '10.0.0.1',
            '172.16.5.4',
            '192.168.1.42',
            '169.254.1.1',
            '100.64.0.1',
            '::1',
            'fe80::1',
            'fd12:3456:789a::1',
            '::ffff:192.168.1.1',
        ];

        let fetchCalls = 0;
        const mockFetch = async () => {
            fetchCalls++;
            throw new Error('Should not be called for private/invalid IPs');
        };

        for (const ip of privateIps) {
            assert.equal(isPrivateOrInvalidIP(ip), true, `Expected ${ip} to be private/invalid`);
            const res = await resolveIpGeolocation(ip, { fetchImpl: mockFetch });
            assert.equal(res.status, 'private_or_invalid');
            assert.equal(res.latitude, null);
            assert.equal(res.longitude, null);
            assert.equal(res.country, null);
        }
        assert.equal(fetchCalls, 0);
    });

    await t.test('2. Public IP resolves and caches in memory so repeated lookups avoid API calls', async () => {
        clearGeoCache();
        let fetchCalls = 0;
        const mockFetch = async (url) => {
            fetchCalls++;
            assert.match(url, /https:\/\/ipapi\.co\/8\.8\.8\.8\/json\//);
            return {
                ok: true,
                status: 200,
                json: async () => ({
                    city: 'Mountain View',
                    region: 'California',
                    country_name: 'United States',
                    latitude: 37.386,
                    longitude: -122.0838,
                }),
            };
        };

        const first = await resolveIpGeolocation('8.8.8.8', { fetchImpl: mockFetch });
        assert.equal(first.status, 'resolved');
        assert.equal(first.city, 'Mountain View');
        assert.equal(first.region, 'California');
        assert.equal(first.country, 'United States');
        assert.equal(first.latitude, 37.386);
        assert.equal(first.longitude, -122.0838);

        const second = await resolveIpGeolocation('8.8.8.8', { fetchImpl: mockFetch });
        assert.deepEqual(second, first);
        assert.equal(fetchCalls, 1, 'Expected second lookup to hit memory cache');
    });

    await t.test('3. Rate limits (429) and network failures degrade gracefully', async () => {
        clearGeoCache();
        const rateLimitedFetch = async () => ({ ok: false, status: 429 });
        const res1 = await resolveIpGeolocation('1.1.1.1', { fetchImpl: rateLimitedFetch });
        assert.equal(res1.status, 'rate_limited');
        assert.equal(res1.latitude, null);

        clearGeoCache();
        const failingFetch = async () => { throw new Error('network timeout'); };
        const res2 = await resolveIpGeolocation('1.1.1.1', { fetchImpl: failingFetch });
        assert.equal(res2.status, 'unavailable');
        assert.equal(res2.latitude, null);
    });

    await t.test('4. Supabase session cache hit skips external geolocation fetch', async () => {
        clearGeoCache();
        let fetchCalls = 0;
        const mockFetch = async () => {
            fetchCalls++;
            throw new Error('Should not call external API on DB cache hit');
        };
        const mockSupabase = {
            from() {
                return {
                    select() { return this; },
                    eq() { return this; },
                    gte() { return this; },
                    not() { return this; },
                    order() { return this; },
                    limit() { return this; },
                    maybeSingle: async () => ({
                        data: {
                            city: 'Mumbai',
                            region: 'Maharashtra',
                            country: 'India',
                            latitude: 19.076,
                            longitude: 72.8777,
                            geo_updated_at: new Date().toISOString(),
                        },
                        error: null,
                    }),
                };
            },
        };

        const res = await resolveIpGeolocation('203.192.202.83', {
            supabase: mockSupabase,
            fetchImpl: mockFetch,
        });
        assert.equal(res.status, 'resolved');
        assert.equal(res.city, 'Mumbai');
        assert.equal(res.country, 'India');
        assert.equal(fetchCalls, 0);
    });

    await t.test('5. Haversine distance computes accurate great-circle distances', () => {
        const mumbaiToLondon = haversineDistanceKm(19.076, 72.8777, 51.5074, -0.1278);
        assert.ok(mumbaiToLondon > 7100 && mumbaiToLondon < 7300, `Got ${mumbaiToLondon}`);
    });

    await t.test('6. Geographical anomaly detection flags impossible travel & multi-country spikes', () => {
        const nowMs = Date.now();
        const finding = evaluateGeographicalAnomaly({
            currentGeo: { city: 'London', region: 'England', country: 'United Kingdom', latitude: 51.5074, longitude: -0.1278 },
            currentIP: '81.2.69.142',
            nowMs,
            recentSessions: [
                {
                    id: 'ses-prev',
                    viewer_ip: '203.192.202.83',
                    city: 'Mumbai',
                    region: 'Maharashtra',
                    country: 'India',
                    latitude: 19.076,
                    longitude: 72.8777,
                    last_seen: new Date(nowMs - 10 * 60 * 1000).toISOString(),
                },
            ],
        });

        assert.ok(finding, 'Expected geographically_unusual_session finding');
        assert.equal(finding.rule, 'geographically_unusual_session');
        assert.ok(finding.riskScore >= 50 && finding.riskScore <= 85);
        assert.ok(finding.distanceKm > 7000);
        assert.match(finding.explanation, /VPN|carrier NAT/i);
    });

    await t.test('7. Normal same-region access does not trigger geographical anomaly false positives', () => {
        const nowMs = Date.now();
        const finding = evaluateGeographicalAnomaly({
            currentGeo: { city: 'Pune', region: 'Maharashtra', country: 'India', latitude: 18.5204, longitude: 73.8567 },
            currentIP: '203.192.202.84',
            nowMs,
            recentSessions: [
                {
                    id: 'ses-prev',
                    viewer_ip: '203.192.202.83',
                    city: 'Mumbai',
                    region: 'Maharashtra',
                    country: 'India',
                    latitude: 19.076,
                    longitude: 72.8777,
                    last_seen: new Date(nowMs - 30 * 60 * 1000).toISOString(),
                },
            ],
        });

        assert.equal(finding, null);
    });

    await t.test('8. createCopyID produces deterministic attribution handle', () => {
        const hex = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';
        const c1 = createCopyID('asset-1', 'session-1', hex);
        const c2 = createCopyID('asset-1', 'session-1', hex);
        const c3 = createCopyID('asset-1', 'session-2', hex);
        assert.equal(c1, c2);
        assert.notEqual(c1, c3);
        assert.match(c1, /^vf-/);
    });
});
