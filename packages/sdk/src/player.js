import { EventEmitter } from './events.js';
import { VerifyFluxError } from './errors.js';

export const ALLOWED_IFRAME_EVENTS = Object.freeze([
    'ready',
    'play',
    'pause',
    'ended',
    'error',
    'security_warning',
    'session_revoked'
]);

/**
 * Validates postMessage events from a VerifyFlux player iframe.
 * Checks origin, exact source Window reference, allowed message type, and sessionId.
 */
export function verifyIframeMessage(event, { expectedOrigin, expectedSource, expectedSessionId = null } = {}) {
    if (!event || !event.data || typeof event.data !== 'object') return null;
    if (expectedOrigin && event.origin !== expectedOrigin) return null;
    if (expectedSource && event.source !== expectedSource) return null;
    if (event.data.source !== 'verifyflux-player') return null;
    if (!ALLOWED_IFRAME_EVENTS.includes(event.data.type)) return null;
    if (expectedSessionId && event.data.sessionId && event.data.sessionId !== expectedSessionId) {
        return null;
    }
    return event.data;
}

export class VerifyFluxPlayerController extends EventEmitter {
    constructor({
        container,
        assetId,
        authorization,
        session,
        sessionManager,
        mode = 'iframe',
        playerOrigin = 'https://player.verifyflux.com',
        src = null
    }) {
        super();
        this.container = typeof container === 'string' && typeof document !== 'undefined'
            ? document.querySelector(container)
            : container;
        this.assetId = assetId;
        this.authorization = authorization;
        this.session = session;
        this.sessionManager = sessionManager;
        this.mode = mode;
        this.playerOrigin = playerOrigin.replace(/\/$/, '');
        this.src = src || session?.asset?.storageUrl || null;

        this.iframe = null;
        this.video = null;
        this.destroyed = false;
        this._boundMessageHandler = null;
        this._videoCleanups = [];
    }

    mount() {
        if (!this.container) {
            throw new VerifyFluxError('Player container element was not found.', {
                code: 'invalid_container',
                status: 400
            });
        }

        if (this.mode === 'video' || this.src) {
            this._mountDirectVideo();
        } else {
            this._mountIframe();
        }

        this.sessionManager.startHeartbeat(
            () => (this.video ? Math.floor(this.video.currentTime || 0) : 0),
            {
                onRevoked: (err) => {
                    this._enforceRevocation(err);
                },
                onError: (err) => {
                    this.emit('error', err);
                }
            }
        );

        return this;
    }

    _mountIframe() {
        if (typeof document === 'undefined') return;
        const iframe = document.createElement('iframe');
        const params = new URLSearchParams({
            auth: this.authorization,
            sessionId: this.session.sessionId
        });
        iframe.src = `${this.playerOrigin}/embed/${encodeURIComponent(this.assetId)}?${params.toString()}`;
        iframe.allow = 'autoplay; fullscreen';
        iframe.setAttribute('allowfullscreen', '');
        iframe.setAttribute('sandbox', 'allow-scripts allow-same-origin');
        iframe.style.cssText = 'width:100%;height:100%;min-height:360px;border:0;border-radius:12px;display:block;background:#000;';

        this._boundMessageHandler = (event) => {
            const msg = verifyIframeMessage(event, {
                expectedOrigin: this.playerOrigin,
                expectedSource: iframe.contentWindow,
                expectedSessionId: this.session.sessionId
            });
            if (!msg) return;
            if (msg.type === 'session_revoked') {
                this._enforceRevocation(new VerifyFluxError('Playback session revoked.', { code: 'session_revoked', status: 403 }));
                return;
            }
            this.emit(msg.type, msg.payload || {});
        };

        if (typeof window !== 'undefined') {
            window.addEventListener('message', this._boundMessageHandler);
        }

        this.container.innerHTML = '';
        this.container.appendChild(iframe);
        this.iframe = iframe;
    }

    _mountDirectVideo() {
        if (typeof document === 'undefined') return;
        const video = document.createElement('video');
        video.controls = true;
        video.playsInline = true;
        video.setAttribute('disableRemotePlayback', '');
        video.style.cssText = 'width:100%;height:100%;border-radius:12px;background:#000;display:block;';
        if (this.src) video.src = this.src;

        const bind = (evt, fn) => {
            video.addEventListener(evt, fn);
            this._videoCleanups.push(() => video.removeEventListener(evt, fn));
        };

        bind('loadedmetadata', () => this.emit('ready', { assetId: this.assetId, sessionId: this.session.sessionId, copyId: this.session.copyId }));
        bind('play', () => this.emit('play', { currentTime: video.currentTime }));
        bind('pause', () => this.emit('pause', { currentTime: video.currentTime }));
        bind('ended', () => this.emit('ended', { duration: video.duration }));
        bind('error', () => this.emit('error', new VerifyFluxError('Video playback error.', { code: 'media_error' })));

        this.container.innerHTML = '';
        this.container.appendChild(video);
        this.video = video;
        this.emit('ready', { assetId: this.assetId, sessionId: this.session.sessionId, copyId: this.session.copyId });
    }

    _enforceRevocation(err) {
        if (this.video) {
            try {
                this.video.pause();
                this.video.removeAttribute('src');
                this.video.load?.();
            } catch {}
        }
        if (this.iframe && this.iframe.contentWindow) {
            this.iframe.contentWindow.postMessage({ target: 'verifyflux-player', command: 'revoke' }, this.playerOrigin);
        }
        this.emit('session_revoked', { error: err, sessionId: this.session?.sessionId });
    }

    play() {
        if (this.destroyed) return Promise.resolve();
        if (this.video && typeof this.video.play === 'function') {
            return this.video.play();
        }
        if (this.iframe && this.iframe.contentWindow) {
            this.iframe.contentWindow.postMessage({ target: 'verifyflux-player', command: 'play' }, this.playerOrigin);
        }
        return Promise.resolve();
    }

    pause() {
        if (this.destroyed) return;
        if (this.video && typeof this.video.pause === 'function') {
            this.video.pause();
        }
        if (this.iframe && this.iframe.contentWindow) {
            this.iframe.contentWindow.postMessage({ target: 'verifyflux-player', command: 'pause' }, this.playerOrigin);
        }
    }

    async destroy() {
        if (this.destroyed) return;
        this.destroyed = true;
        const cp = this.video ? Math.floor(this.video.currentTime || 0) : 0;

        if (this._boundMessageHandler && typeof window !== 'undefined') {
            window.removeEventListener('message', this._boundMessageHandler);
            this._boundMessageHandler = null;
        }
        this._videoCleanups.forEach((fn) => fn());
        this._videoCleanups = [];

        if (this.container) {
            this.container.innerHTML = '';
        }
        this.iframe = null;
        this.video = null;

        await this.sessionManager.endSession(cp);
        this.removeAllListeners();
    }
}
