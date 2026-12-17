import { VerifyFluxError } from './errors.js';

export function validatePublishableKey(key) {
    if (typeof key !== 'string' || !key.trim()) {
        throw new VerifyFluxError('publishableKey is required to initialize VerifyFlux.', {
            code: 'missing_publishable_key',
            status: 400
        });
    }
    const trimmed = key.trim();
    if (trimmed.startsWith('vf_sk_')) {
        throw new VerifyFluxError(
            'Secret API keys (vf_sk_*) must NEVER be used in browser SDKs. Pass your publishableKey (vf_live_* or vf_test_*) instead.',
            { code: 'secret_key_in_browser', status: 400 }
        );
    }
    if (!/^vf_(live|test)_[A-Za-z0-9_-]{8,}$/.test(trimmed)) {
        throw new VerifyFluxError('Invalid publishableKey format. Expected vf_live_* or vf_test_*.', {
            code: 'invalid_publishable_key',
            status: 400
        });
    }
    return {
        key: trimmed,
        environment: trimmed.startsWith('vf_live_') ? 'live' : 'test'
    };
}

export function validateAuthorizationToken(token) {
    if (typeof token !== 'string' || !token.startsWith('vf_auth_')) {
        throw new VerifyFluxError(
            'A short-lived playback authorization token (vf_auth_*) from your backend is required.',
            { code: 'missing_authorization', status: 401 }
        );
    }
    return token.trim();
}
