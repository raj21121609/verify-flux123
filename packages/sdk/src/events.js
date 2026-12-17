export class EventEmitter {
    constructor() {
        this._listeners = new Map();
    }

    on(event, fn) {
        if (typeof fn !== 'function') return () => {};
        if (!this._listeners.has(event)) this._listeners.set(event, new Set());
        this._listeners.get(event).add(fn);
        return () => this.off(event, fn);
    }

    once(event, fn) {
        if (typeof fn !== 'function') return () => {};
        const wrapper = (...args) => {
            this.off(event, wrapper);
            fn(...args);
        };
        return this.on(event, wrapper);
    }

    off(event, fn) {
        const set = this._listeners.get(event);
        if (set) {
            set.delete(fn);
            if (set.size === 0) this._listeners.delete(event);
        }
    }

    emit(event, payload) {
        const set = this._listeners.get(event);
        if (!set) return;
        Array.from(set).forEach((fn) => {
            try {
                fn(payload);
            } catch (err) {
                console.error(`[VerifyFlux SDK] Listener error for "${event}":`, err);
            }
        });
    }

    removeAllListeners() {
        this._listeners.clear();
    }
}
