import { VerifyFluxError } from './errors.js';

export class SessionManager {
    constructor({ apiBaseUrl, publishableKey, fetchImpl = globalThis.fetch }) {
        this.apiBaseUrl = apiBaseUrl.replace(/\/$/, '');
        this.publishableKey = publishableKey;
        this.fetchImpl = fetchImpl;
        this.sessionId = null;
        this.sessionToken = null;
        this.copyId = null;
        this.assetId = null;
        this.heartbeatTimer = null;
    }

    async _request(path, method, body) {
        let res;
        try {
            res = await this.fetchImpl(`${this.apiBaseUrl}${path}`, {
                method,
                headers: {
                    'Content-Type': 'application/json',
                    Authorization: `Bearer ${this.publishableKey}`
                },
                body: body ? JSON.stringify(body) : undefined
            });
        } catch (err) {
            throw new VerifyFluxError('Network error communicating with VerifyFlux API.', {
                code: 'network_error',
                cause: err
            });
        }

        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
            const errObj = data?.error || {};
            throw new VerifyFluxError(errObj.message || `VerifyFlux API error (${res.status})`, {
                code: errObj.code || 'api_error',
                status: res.status,
                requestId: errObj.requestId || null
            });
        }
        return data;
    }

    async startSession({ authorizationToken, viewerURL = '' }) {
        const data = await this._request('/v1/playback/sessions', 'POST', {
            authorizationToken,
            viewerURL
        });
        this.sessionId = data.sessionId;
        this.sessionToken = data.sessionToken;
        this.copyId = data.copyId;
        this.assetId = data.asset?.id || null;
        return data;
    }

    startHeartbeat(getCheckpointSec, { onRevoked, onError, intervalMs = 15000 } = {}) {
        this.stopHeartbeat();
        if (!this.sessionId || !this.sessionToken) return;
        this.heartbeatTimer = setInterval(async () => {
            if (!this.sessionId) return;
            try {
                const cp = typeof getCheckpointSec === 'function' ? getCheckpointSec() : 0;
                await this._request(`/v1/playback/sessions/${this.sessionId}/heartbeat`, 'POST', {
                    assetId: this.assetId,
                    sessionToken: this.sessionToken,
                    checkpoint: cp
                });
            } catch (err) {
                if (err instanceof VerifyFluxError && (err.status === 403 || err.code === 'session_revoked')) {
                    this.stopHeartbeat();
                    if (typeof onRevoked === 'function') onRevoked(err);
                } else if (typeof onError === 'function') {
                    onError(err);
                }
            }
        }, intervalMs);
    }

    stopHeartbeat() {
        if (this.heartbeatTimer) {
            clearInterval(this.heartbeatTimer);
            this.heartbeatTimer = null;
        }
    }

    async endSession(checkpoint = 0) {
        this.stopHeartbeat();
        if (!this.sessionId || !this.sessionToken) return;
        const sid = this.sessionId;
        const tok = this.sessionToken;
        const aid = this.assetId;
        this.sessionId = null;
        this.sessionToken = null;
        try {
            await this._request(`/v1/playback/sessions/${sid}/end`, 'POST', {
                assetId: aid,
                sessionToken: tok,
                checkpoint
            });
        } catch { /* best-effort on teardown */ }
    }
}
