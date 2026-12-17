export type VerifyFluxEnvironment = 'live' | 'test';

export type VerifyFluxPlayerEvent =
  | 'ready'
  | 'play'
  | 'pause'
  | 'ended'
  | 'error'
  | 'security_warning'
  | 'session_revoked';

export interface VerifyFluxOptions {
  publishableKey: string;
  apiBaseUrl?: string;
  playerOrigin?: string;
  fetchImpl?: typeof fetch;
}

export interface VerifyFluxOrganization {
  id: string;
  name: string;
  environment: VerifyFluxEnvironment;
}

export interface CreatePlayerOptions {
  assetId: string;
  authorization: string;
  container: string | HTMLElement;
  mode?: 'iframe' | 'video';
  src?: string | null;
}

export declare class VerifyFluxError extends Error {
  code: string;
  status: number;
  requestId: string | null;
  constructor(message: string, options?: { code?: string; status?: number; requestId?: string | null; cause?: unknown });
}

export declare class VerifyFluxPlayerController {
  on(event: VerifyFluxPlayerEvent, listener: (payload: any) => void): () => void;
  once(event: VerifyFluxPlayerEvent, listener: (payload: any) => void): () => void;
  off(event: VerifyFluxPlayerEvent, listener: (payload: any) => void): void;
  play(): Promise<void>;
  pause(): void;
  destroy(): Promise<void>;
}

export declare class VerifyFlux {
  publishableKey: string;
  environment: VerifyFluxEnvironment;
  initialized: boolean;
  organization: VerifyFluxOrganization | null;
  constructor(options: VerifyFluxOptions);
  initialize(): Promise<VerifyFluxOrganization>;
  createPlayer(options: CreatePlayerOptions): Promise<VerifyFluxPlayerController>;
}

export declare function createVerifyFlux(options: VerifyFluxOptions): VerifyFlux;
export declare function verifyIframeMessage(
  event: MessageEvent,
  options: { expectedOrigin: string; expectedSource?: Window | null; expectedSessionId?: string | null }
): Record<string, any> | null;

export default VerifyFlux;
