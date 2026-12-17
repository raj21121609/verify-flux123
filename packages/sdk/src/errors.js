export class VerifyFluxError extends Error {
    constructor(message, { code = 'unknown_error', status = 0, requestId = null, cause = null } = {}) {
        super(message);
        this.name = 'VerifyFluxError';
        this.code = code;
        this.status = status;
        this.requestId = requestId;
        if (cause) this.cause = cause;
    }
}
