import { validatePublishableKey, validateAuthorizationToken } from './auth.js';
import { VerifyFluxError } from './errors.js';
import { SessionManager } from './sessions.js';
import { VerifyFluxPlayerController } from './player.js';

export class VerifyFlux {
    constructor({
        publishableKey,
        apiBaseUrl = 'https://api.verifyflux.com',
        playerOrigin = 'https://player.verifyflux.com',
        fetchImpl = globalThis.fetch
    } = {}) {
        const parsed = validatePublishableKey(publishableKey);
        this.publishableKey = parsed.key;
        this.environment = parsed.environment;
        this.apiBaseUrl = apiBaseUrl.replace(/\/$/, '');
        this.playerOrigin = playerOrigin.replace(/\/$/, '');
        this.fetchImpl = fetchImpl;
        this.initialized = false;
        this.organization = null;
    }

    async initialize() {
        let res;
        try {
            res = await this.fetchImpl(`${this.apiBaseUrl}/v1/keys/validate`, {
                method: 'GET',
                headers: {
                    Authorization: `Bearer ${this.publishableKey}`
                }
            });
        } catch (err) {
            throw new VerifyFluxError('Failed to connect to VerifyFlux API during initialize().', {
                code: 'network_error',
                cause: err
            });
        }

        const data = await res.json().catch(() => ({}));
        if (!res.ok || !data.valid) {
            const errObj = data?.error || {};
            throw new VerifyFluxError(errObj.message || 'Invalid VerifyFlux publishableKey.', {
                code: errObj.code || 'invalid_api_key',
                status: res.status,
                requestId: errObj.requestId || null
            });
        }

        this.organization = {
            id: data.organizationId,
            name: data.organizationName,
            environment: data.environment
        };
        this.initialized = true;
        return this.organization;
    }

    async createPlayer({ assetId, authorization, container, mode = 'iframe', src = null } = {}) {
        if (!this.initialized) {
            await this.initialize();
        }
        if (!assetId) {
            throw new VerifyFluxError('assetId is required in createPlayer().', {
                code: 'missing_asset_id',
                status: 400
            });
        }
        const authToken = validateAuthorizationToken(authorization);

        const sessionManager = new SessionManager({
            apiBaseUrl: this.apiBaseUrl,
            publishableKey: this.publishableKey,
            fetchImpl: this.fetchImpl
        });

        const viewerURL = typeof window !== 'undefined' && window.location ? window.location.href : '';
        const session = await sessionManager.startSession({
            authorizationToken: authToken,
            viewerURL
        });

        const player = new VerifyFluxPlayerController({
            container,
            assetId,
            authorization: authToken,
            session,
            sessionManager,
            mode,
            playerOrigin: this.playerOrigin,
            src
        });

        return player.mount();
    }
}
