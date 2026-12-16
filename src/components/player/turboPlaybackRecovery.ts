export interface TurboErrorDetails {
  errorUrl: string;
  responseCode: number;
  recoveryHeader: string;
  isTurboUrl: boolean;
}

export interface TurboMidstreamFallbackInput {
  errorUrl: string;
  responseCode: number;
  recoveryHeader: string;
  fatal: boolean;
  errorType?: string;
  errorDetail?: string;
  alreadyBypassed: boolean;
  activeSourceUrl: string;
}

const TURBO_MEDIA_PATH_RE = /\/api\/turbostream\/media\//i;
const TURBO_BYPASS_PARAM_RE = /[?&]turbo_bypass=1(?:&|#|$)/i;
const TURBO_RECOVERY_HTTP_CODES = new Set([0, 404, 410, 502, 503, 504]);

export function isTurboEdgeMediaUrl(url: string | null | undefined): boolean {
  if (!url) return false;
  return TURBO_MEDIA_PATH_RE.test(url);
}

export function hasTurboBypassParam(url: string | null | undefined): boolean {
  if (!url) return false;
  return TURBO_BYPASS_PARAM_RE.test(url);
}

/**
 * Appends `turbo_bypass=1` idempotently so the Node proxy serves the stream
 * directly via the legacy engine instead of redirecting to Turbo Edge.
 */
export function withTurboBypassParam(sourceUrl: string): string {
  const trimmed = sourceUrl.trim();
  if (!trimmed || hasTurboBypassParam(trimmed)) {
    return trimmed;
  }
  const hashIdx = trimmed.indexOf('#');
  const base = hashIdx >= 0 ? trimmed.slice(0, hashIdx) : trimmed;
  const hash = hashIdx >= 0 ? trimmed.slice(hashIdx) : '';
  const sep = base.includes('?') ? '&' : '?';
  return `${base}${sep}turbo_bypass=1${hash}`;
}

interface HlsErrorLike {
  response?: {
    code?: number;
    url?: string;
  };
  context?: {
    url?: string;
  };
  frag?: {
    url?: string;
  };
  networkDetails?: {
    responseURL?: string;
    getResponseHeader?: (name: string) => string | null;
  };
}

function asHlsErrorLike(data: unknown): HlsErrorLike {
  if (typeof data === 'object' && data !== null) {
    return data as HlsErrorLike;
  }
  return {};
}

export function extractTurboErrorDetails(data: unknown): TurboErrorDetails {
  const err = asHlsErrorLike(data);
  const candidates = [
    err.response?.url,
    err.networkDetails?.responseURL,
    err.context?.url,
    err.frag?.url,
  ];
  let errorUrl = '';
  for (const candidate of candidates) {
    if (typeof candidate === 'string' && candidate.trim()) {
      errorUrl = candidate.trim();
      if (isTurboEdgeMediaUrl(errorUrl)) {
        break;
      }
    }
  }
  const responseCode =
    typeof err.response?.code === 'number' && Number.isFinite(err.response.code)
      ? err.response.code
      : 0;
  let recoveryHeader = '';
  if (typeof err.networkDetails?.getResponseHeader === 'function') {
    try {
      recoveryHeader = String(
        err.networkDetails.getResponseHeader('X-Riffan-Turbo-Recovery') || ''
      ).trim();
    } catch {
      recoveryHeader = '';
    }
  }
  return {
    errorUrl,
    responseCode,
    recoveryHeader,
    isTurboUrl: isTurboEdgeMediaUrl(errorUrl),
  };
}

/**
 * Determines whether a mid-stream Turbo Edge failure should trigger a
 * controlled single-shot session restart onto the legacy Node proxy.
 * Never splices segments across incompatible timelines and prevents loops.
 */
export function shouldTriggerTurboMidstreamFallback(
  input: TurboMidstreamFallbackInput
): boolean {
  if (input.alreadyBypassed || hasTurboBypassParam(input.activeSourceUrl)) {
    return false;
  }
  if (!input.activeSourceUrl || !input.activeSourceUrl.trim()) {
    return false;
  }
  const explicitRecoverySignal =
    input.recoveryHeader.toLowerCase() === 'fallback-required';
  const fromTurboEdge = isTurboEdgeMediaUrl(input.errorUrl) || explicitRecoverySignal;
  if (!fromTurboEdge) {
    return false;
  }
  if (explicitRecoverySignal) {
    return true;
  }
  const isNetworkLoadFailure =
    input.errorType === 'networkError' ||
    /loaderror|loadtimeout|manifest|level|frag/i.test(input.errorDetail || '');
  if (!isNetworkLoadFailure) {
    return false;
  }
  if (TURBO_RECOVERY_HTTP_CODES.has(input.responseCode)) {
    return input.fatal || input.responseCode === 502 || input.responseCode === 503 || input.responseCode === 404 || input.responseCode === 410;
  }
  return input.fatal;
}

/**
 * Computes the restart playback position for a controlled session recovery:
 * - Live streams always reconnect at the live edge (-1).
 * - VOD preserves the active minute/second so the user never loses their place.
 */
export function computeTurboRecoveryStartSec(
  isLive: boolean,
  currentVideoSec: number,
  lastKnownVodSec: number
): number {
  if (isLive) return -1;
  const bestSec =
    Number.isFinite(currentVideoSec) && currentVideoSec > 1
      ? currentVideoSec
      : Number.isFinite(lastKnownVodSec) && lastKnownVodSec > 1
      ? lastKnownVodSec
      : 0;
  return bestSec > 1 ? Math.floor(bestSec) : -1;
}
