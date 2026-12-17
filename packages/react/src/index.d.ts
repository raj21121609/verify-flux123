import type { CSSProperties } from 'react';
import type { VerifyFlux, VerifyFluxError } from '../../sdk/src/types/index';

export interface VerifyFluxPlayerProps {
  publishableKey: string;
  assetId: string;
  authorization: string;
  apiBaseUrl?: string;
  playerOrigin?: string;
  mode?: 'iframe' | 'video';
  src?: string | null;
  className?: string;
  style?: CSSProperties;
  onReady?: (payload: any) => void;
  onPlay?: (payload: any) => void;
  onPause?: (payload: any) => void;
  onEnded?: (payload: any) => void;
  onError?: (error: VerifyFluxError | Error) => void;
  onSecurityWarning?: (payload: any) => void;
  onSessionRevoked?: (payload: any) => void;
}

export declare function useVerifyFlux(options: {
  publishableKey: string;
  apiBaseUrl?: string;
  playerOrigin?: string;
}): {
  client: VerifyFlux | null;
  ready: boolean;
  error: VerifyFluxError | Error | null;
};

export declare function VerifyFluxPlayer(props: VerifyFluxPlayerProps): JSX.Element;
export default VerifyFluxPlayer;
