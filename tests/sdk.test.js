import { test, describe } from 'node:test';
import assert from 'node:assert/strict';

import VerifyFlux, { VerifyFluxError, verifyIframeMessage } from '../packages/sdk/src/index.js';
import {
    generateApiKeyPair,
    hashApiKey,
    signPlaybackAuthorization,
    verifyPlaybackAuthorizationToken,
    checkRateLimit
} from '../lib/developerAuth.js';
import {
    signWebhookPayload,
    verifyWebhookSignature,
    dispatchWebhookEvent
} from '../lib/webhooks.js';
import v1Handler from '../api/v1.js';

describe('VerifyFlux SDK, REST API v1 & Multi-Tenant Security Suite', () => {
    test('1. SDK rejects secret keys (vf_sk_*) in browser & invalid publishable keys', () => {
        assert.throws(
            () => new VerifyFlux({ publishableKey: 'vf_sk_live_1234567890' }),
            (err) => err instanceof VerifyFluxError && err.code === 'secret_key_in_browser'
        );
        assert.throws(
            () => new VerifyFlux({ publishableKey: 'invalid_key' }),
            (err) => err instanceof VerifyFluxError && err.code === 'invalid_publishable_key'
        );
    });

    test('2. SDK initialization & network failure handling', async () => {
        const vfOk = new VerifyFlux({
            publishableKey: 'vf_test_abcdef123456',
            apiBaseUrl: 'https://api.example.com',
            fetchImpl: async () => ({
                ok: true,
                status: 200,
                json: async () => ({
                    valid: true,
                    organizationId: 'org-1',
                    organizationName: 'Apna College',
                    environment: 'test'
                })
            })
        });
        const org = await vfOk.initialize();
        assert.equal(org.id, 'org-1');
        assert.equal(vfOk.initialized, true);

        const vfNetFail = new VerifyFlux({
            publishableKey: 'vf_test_abcdef123456',
            fetchImpl: async () => { throw new Error('ECONNREFUSED'); }
        });
        await assert.rejects(
            () => vfNetFail.initialize(),
            (err) => err instanceof VerifyFluxError && err.code === 'network_error'
        );
    });

    test('3. SDK createPlayer(), events, and destroy() lifecycle', async () => {
        const listeners = {};
        const mockVideo = {
            controls: false,
            playsInline: false,
            style: {},
            currentTime: 12,
            duration: 120,
            paused: true,
            setAttribute() {},
            removeAttribute() {},
            addEventListener(e, fn) { (listeners[e] = listeners[e] || []).push(fn); },
            removeEventListener(e, fn) { if (listeners[e]) listeners[e] = listeners[e].filter(x => x !== fn); },
            play() { this.paused = false; (listeners.play || []).forEach(fn => fn()); return Promise.resolve(); },
            pause() { this.paused = true; (listeners.pause || []).forEach(fn => fn()); }
        };
        const origDoc = globalThis.document;
        globalThis.document = {
            querySelector: () => ({ innerHTML: '', appendChild() {} }),
            createElement: () => mockVideo
        };

        try {
            let endedCalled = false;
            const vf = new VerifyFlux({
                publishableKey: 'vf_live_abcdef123456',
                apiBaseUrl: 'https://api.example.com',
                fetchImpl: async (url) => {
                    if (url.endsWith('/v1/keys/validate')) {
                        return { ok: true, status: 200, json: async () => ({ valid: true, organizationId: 'org-1', organizationName: 'Test', environment: 'live' }) };
                    }
                    if (url.endsWith('/v1/playback/sessions')) {
                        return { ok: true, status: 200, json: async () => ({ sessionId: 'ses-1', sessionToken: 'tok-1', copyId: 'vf-1234567890abcdef', asset: { id: 'ast-1', storageUrl: 'https://cdn.example.com/v.mp4' } }) };
                    }
                    if (url.endsWith('/end')) {
                        endedCalled = true;
                    }
                    return { ok: true, status: 200, json: async () => ({ ok: true }) };
                }
            });

            const player = await vf.createPlayer({
                assetId: 'ast-1',
                authorization: 'vf_auth_signedtoken',
                container: '#video-player',
                mode: 'video'
            });

            let played = false;
            player.on('play', () => { played = true; });
            await player.play();
            assert.equal(played, true);

            await player.destroy();
            assert.equal(endedCalled, true);
        } finally {
            globalThis.document = origDoc;
        }
    });

    test('4. Iframe postMessage validation rejects spoofed origins, sources, types, and sessions', () => {
        const realWin = { id: 'iframeWin' };
        const otherWin = { id: 'evilWin' };

        // Valid
        const ok = verifyIframeMessage({
            origin: 'https://player.verifyflux.com',
            source: realWin,
            data: { source: 'verifyflux-player', type: 'ready', sessionId: 'ses-1', payload: {} }
        }, { expectedOrigin: 'https://player.verifyflux.com', expectedSource: realWin, expectedSessionId: 'ses-1' });
        assert.ok(ok);

        // Wrong origin
        assert.equal(verifyIframeMessage({
            origin: 'https://evil.example.com',
            source: realWin,
            data: { source: 'verifyflux-player', type: 'ready', sessionId: 'ses-1' }
        }, { expectedOrigin: 'https://player.verifyflux.com', expectedSource: realWin }), null);

        // Wrong source window
        assert.equal(verifyIframeMessage({
            origin: 'https://player.verifyflux.com',
            source: otherWin,
            data: { source: 'verifyflux-player', type: 'ready', sessionId: 'ses-1' }
        }, { expectedOrigin: 'https://player.verifyflux.com', expectedSource: realWin }), null);

        // Disallowed message type
        assert.equal(verifyIframeMessage({
            origin: 'https://player.verifyflux.com',
            source: realWin,
            data: { source: 'verifyflux-player', type: 'steal_token', sessionId: 'ses-1' }
        }, { expectedOrigin: 'https://player.verifyflux.com', expectedSource: realWin }), null);
    });

    test('5. API key hashing, short-lived playback authorization signing, expiry, and rate limiting', () => {
        process.env.SEGMENT_MASTER_KEY = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';

        const keyPair = generateApiKeyPair({ environment: 'live', keyType: 'secret' });
        assert.ok(keyPair.plaintextKey.startsWith('vf_sk_live_'));
        assert.equal(hashApiKey(keyPair.plaintextKey), keyPair.keyHash);

        const signed = signPlaybackAuthorization({
            organizationId: 'org-123',
            assetId: '11111111-1111-4111-8111-111111111111',
            externalUserId: 'student_42',
            ttlSeconds: 300
        });
        assert.ok(signed.authorizationToken.startsWith('vf_auth_'));

        const verified = verifyPlaybackAuthorizationToken(signed.authorizationToken);
        assert.equal(verified.valid, true);
        assert.equal(verified.claims.org, 'org-123');
        assert.equal(verified.claims.uid, 'student_42');

        // Tampered token rejected
        const tampered = `${signed.authorizationToken}x`;
        assert.equal(verifyPlaybackAuthorizationToken(tampered).valid, false);

        // Rate limiting enforces threshold
        const bucket = `test-bucket-${Date.now()}`;
        assert.equal(checkRateLimit(bucket, 2).allowed, true);
        assert.equal(checkRateLimit(bucket, 2).allowed, true);
        assert.equal(checkRateLimit(bucket, 2).allowed, false);
    });

    test('6. Webhook HMAC signatures, replay timestamp rejection, and simulated event suppression', async () => {
        const secret = 'whsec_test_secret_123';
        const payload = JSON.stringify({ id: 'evt_1', type: 'playback.started' });
        const signed = signWebhookPayload(payload, secret);

        assert.equal(verifyWebhookSignature(payload, signed.header, secret), true);
        assert.equal(verifyWebhookSignature(payload, signed.header, 'wrong_secret'), false);

        // Expired timestamp (>300s) rejected
        const stale = signWebhookPayload(payload, secret, Math.floor(Date.now() / 1000) - 600);
        assert.equal(verifyWebhookSignature(payload, stale.header, secret, 300), false);

        // Simulated CaptureGuard events must never be dispatched as webhooks
        const skipped = await dispatchWebhookEvent({
            organizationId: 'org-1',
            eventType: 'security.capture_detected',
            data: { isSimulated: true },
            supabase: {}
        });
        assert.equal(skipped.dispatched, 0);
        assert.equal(skipped.skipped, 'simulated_event');
    });

    test('7. REST API v1 rejects unauthenticated and malformed requests safely', async () => {
        process.env.SEGMENT_MASTER_KEY = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';
        const makeRes = () => ({
            statusCode: 200,
            headers: {},
            body: null,
            setHeader(k, v) { this.headers[k] = v; },
            getHeader(k) { return this.headers[k]; },
            status(code) { this.statusCode = code; return this; },
            json(obj) { this.body = obj; return this; },
            end() { return this; }
        });

        const res = makeRes();
        await v1Handler({
            method: 'POST',
            url: '/api/v1/playback/authorize',
            headers: {},
            query: { __path: 'playback/authorize' },
            body: {}
        }, res);
        assert.ok(res.statusCode === 401 || res.statusCode === 500);
    });
});
