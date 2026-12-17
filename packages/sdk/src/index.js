import { VerifyFlux } from './client.js';
import { VerifyFluxError } from './errors.js';
import { verifyIframeMessage, ALLOWED_IFRAME_EVENTS } from './player.js';

export function createVerifyFlux(options) {
    return new VerifyFlux(options);
}

export { VerifyFlux, VerifyFluxError, verifyIframeMessage, ALLOWED_IFRAME_EVENTS };
export default VerifyFlux;
