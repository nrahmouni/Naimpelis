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

export interface FastAdaptiveAbrInput {
  savedBandwidthBps: number;
  netDefaultAbrEstimate: number;
  netTier: string;
  isTvClient: boolean;
  isLive: boolean;
  capLevelToPlayerSize: boolean;
}

export interface FastAdaptiveAbrConfig {
  testBandwidth: false;
  abrEwmaDefaultEstimate: number;
  abrEwmaFastLive: number;
  abrEwmaSlowLive: number;
  abrEwmaFastVoD: number;
  abrEwmaSlowVoD: number;
  abrBandWidthFactor: number;
  abrBandWidthUpFactor: number;
  capLevelToPlayerSize: boolean;
}

/**
 * Computes fast-start adaptive ABR parameters for HLS.js.
 * Starts swiftly on a lightweight rung (never forcing 1080p) and ramps up smoothly
 * when real measured throughput and device capabilities allow it.
 */
export function computeFastAdaptiveAbrConfig(
  input: FastAdaptiveAbrInput
): FastAdaptiveAbrConfig {
  const safeSaved =
    Number.isFinite(input.savedBandwidthBps) && input.savedBandwidthBps >= 400_000
      ? input.savedBandwidthBps
      : 2_400_000;
  const safeNet =
    Number.isFinite(input.netDefaultAbrEstimate) && input.netDefaultAbrEstimate >= 400_000
      ? input.netDefaultAbrEstimate
      : 2_400_000;

  let estimate: number;
  if (input.netTier === 'saver' || input.netTier === 'congested') {
    estimate = Math.min(safeSaved, safeNet, 1_800_000);
  } else if (input.isTvClient) {
    estimate = Math.min(safeSaved, safeNet, 2_400_000);
  } else if (input.isLive) {
    // Fast initial segment delivery (~720p/mid rung) followed by fast organic ramp-up
    estimate = Math.max(900_000, Math.min(safeSaved, 3_600_000));
  } else {
    estimate = Math.max(1_000_000, Math.min(safeSaved, 4_500_000));
  }

  return {
    testBandwidth: false,
    abrEwmaDefaultEstimate: Math.round(estimate),
    abrEwmaFastLive: 2.0,
    abrEwmaSlowLive: 6.0,
    abrEwmaFastVoD: 2.5,
    abrEwmaSlowVoD: 7.0,
    abrBandWidthFactor: 0.9,
    abrBandWidthUpFactor: input.netTier === 'saver' ? 0.65 : 0.78,
    capLevelToPlayerSize: input.capLevelToPlayerSize,
  };
}

export interface StartupStallCheckInput {
  elapsedSinceLoadMs: number;
  readyState: number;
  videoWidth: number;
  currentTime: number;
  isLive: boolean;
  alreadyRecovered: boolean;
}

export function shouldTriggerStartupStallRecovery(input: StartupStallCheckInput): boolean {
  if (input.alreadyRecovered) return false;
  const thresholdMs = input.isLive ? 6500 : 8000;
  if (input.elapsedSinceLoadMs < thresholdMs) return false;
  return (
    input.readyState < 2 ||
    input.videoWidth <= 0 ||
    (!input.isLive && (!Number.isFinite(input.currentTime) || input.currentTime <= 0.1))
  );
}

export interface DecodeErrorCheckInput {
  errorType?: string;
  errorDetail?: string;
  fatal: boolean;
  consecutiveDecodeErrors: number;
}

const DECODE_DETAIL_RE = /fragparsing|bufferappend|bufferaddcodec|remuxalloc|decode|mediaerror/i;

export function isDecodeFatalOrRepeatedError(input: DecodeErrorCheckInput): boolean {
  const isMediaType = (input.errorType || '').toLowerCase() === 'mediaerror';
  const isDecodeDetail = DECODE_DETAIL_RE.test(input.errorDetail || '');
  if (!isMediaType && !isDecodeDetail) return false;
  return Boolean(input.fatal || input.consecutiveDecodeErrors >= 2);
}

export interface FrozenFrameCheckInput {
  isPlaying: boolean;
  paused: boolean;
  seeking: boolean;
  readyState: number;
  videoWidth: number;
  decodedFrames: number;
  lastDecodedFrames: number;
  frozenElapsedMs: number;
  alreadyRecovered: boolean;
}

export function shouldTriggerFrozenFrameRecovery(input: FrozenFrameCheckInput): boolean {
  if (input.alreadyRecovered) return false;
  if (!input.isPlaying || input.paused || input.seeking) return false;
  if (input.readyState < 2) return false;
  if (input.videoWidth <= 0 && input.frozenElapsedMs >= 5000) {
    return true;
  }
  if (
    input.decodedFrames >= 0 &&
    input.lastDecodedFrames >= 0 &&
    input.decodedFrames === input.lastDecodedFrames &&
    input.frozenElapsedMs >= 6500
  ) {
    return true;
  }
  return false;
}

export type PlaybackRouteMode = 'turbostream' | 'turbostream-direct' | 'legacy' | 'unknown';

export type PlaybackStartupStage =
  | 'manifestRequest'
  | 'manifestLoaded'
  | 'manifestParsed'
  | 'mediaAttached'
  | 'levelLoaded'
  | 'firstFragmentLoaded'
  | 'firstFragmentBuffered'
  | 'firstPresentedFrame';

export interface PlaybackQoeSnapshot {
  /** Elapsed milliseconds from player startup; absent stages have not been observed. */
  startupStagesMs: Partial<Record<PlaybackStartupStage, number>>;
  startedAtMs: number;
  firstFrameMs: number | null;
  hasRealFirstFrame: boolean;
  decodedFrames: number;
  droppedFrames: number;
  videoWidth: number;
  videoHeight: number;
  audioTrackCount: number;
  hasAudioContinuity: boolean;
  stallCount: number;
  totalStallMs: number;
  decodeErrors: number;
  recoveryAttempts: number;
  recoverySucceeded: number;
  effectiveHeight: number | null;
  routeMode: PlaybackRouteMode;
}

export interface PlaybackQoeTracker {
  recordStartupStage: (stage: PlaybackStartupStage, nowMs: number) => void;
  markRouteMode: (headerValue: string | null | undefined) => void;
  recordFirstFrame: (
    nowMs: number,
    videoWidth: number,
    videoHeight: number,
    audioTrackCount: number
  ) => boolean;
  recordFrameProgress: (
    decodedFrames: number,
    droppedFrames: number,
    videoWidth: number,
    videoHeight: number,
    audioTrackCount: number
  ) => void;
  recordStallStart: (nowMs: number) => void;
  recordStallEnd: (nowMs: number) => void;
  recordDecodeError: () => number;
  resetDecodeErrors: () => void;
  recordRecoveryAttempt: () => void;
  recordRecoverySuccess: () => void;
  recordEffectiveHeight: (height: number | null | undefined) => void;
  snapshot: (nowMs?: number) => PlaybackQoeSnapshot;
}

export function createPlaybackQoeTracker(startedAtMs = Date.now()): PlaybackQoeTracker {
  const startupStagesMs: Partial<Record<PlaybackStartupStage, number>> = {};
  let firstFrameMs: number | null = null;
  let decodedFrames = 0;
  let droppedFrames = 0;
  let videoWidth = 0;
  let videoHeight = 0;
  let audioTrackCount = 0;
  let stallCount = 0;
  let totalStallMs = 0;
  let activeStallStartMs: number | null = null;
  let decodeErrors = 0;
  let consecutiveDecodeErrors = 0;
  let recoveryAttempts = 0;
  let recoverySucceeded = 0;
  let effectiveHeight: number | null = null;
  let routeMode: PlaybackRouteMode = 'unknown';

  return {
    recordStartupStage(stage, nowMs) {
      if (startupStagesMs[stage] === undefined && Number.isFinite(nowMs)) {
        startupStagesMs[stage] = Math.max(0, Math.round(nowMs - startedAtMs));
      }
    },
    markRouteMode(headerValue) {
      const val = String(headerValue || '').trim().toLowerCase();
      if (val === 'turbostream-direct') routeMode = 'turbostream-direct';
      else if (val === 'turbostream') routeMode = 'turbostream';
      else if (val) routeMode = 'legacy';
    },
    recordFirstFrame(nowMs, w, h, audioTracks) {
      if (w <= 0 || h <= 0) return false;
      videoWidth = w;
      videoHeight = h;
      if (audioTracks >= 0) audioTrackCount = Math.max(audioTrackCount, audioTracks);
      if (firstFrameMs === null) {
        firstFrameMs = Math.max(0, Math.round(nowMs - startedAtMs));
        if (decodedFrames === 0) decodedFrames = 1;
        return true;
      }
      return false;
    },
    recordFrameProgress(decoded, dropped, w, h, audioTracks) {
      if (Number.isFinite(decoded) && decoded >= 0) decodedFrames = Math.max(decodedFrames, decoded);
      if (Number.isFinite(dropped) && dropped >= 0) droppedFrames = Math.max(droppedFrames, dropped);
      if (w > 0) videoWidth = w;
      if (h > 0) videoHeight = h;
      if (audioTracks >= 0) audioTrackCount = Math.max(audioTrackCount, audioTracks);
    },
    recordStallStart(nowMs) {
      if (activeStallStartMs !== null || firstFrameMs === null) return;
      activeStallStartMs = nowMs;
      stallCount += 1;
    },
    recordStallEnd(nowMs) {
      if (activeStallStartMs === null) return;
      totalStallMs += Math.max(0, Math.round(nowMs - activeStallStartMs));
      activeStallStartMs = null;
    },
    recordDecodeError() {
      decodeErrors += 1;
      consecutiveDecodeErrors += 1;
      return consecutiveDecodeErrors;
    },
    resetDecodeErrors() {
      consecutiveDecodeErrors = 0;
    },
    recordRecoveryAttempt() {
      recoveryAttempts += 1;
    },
    recordRecoverySuccess() {
      recoverySucceeded += 1;
    },
    recordEffectiveHeight(height) {
      if (typeof height === 'number' && Number.isFinite(height) && height > 0) {
        effectiveHeight = Math.round(height);
      }
    },
    snapshot(nowMs = Date.now()) {
      const openStallMs =
        activeStallStartMs !== null ? Math.max(0, Math.round(nowMs - activeStallStartMs)) : 0;
      return {
        startedAtMs,
        startupStagesMs: { ...startupStagesMs },
        firstFrameMs,
        hasRealFirstFrame: firstFrameMs !== null && videoWidth > 0,
        decodedFrames,
        droppedFrames,
        videoWidth,
        videoHeight,
        audioTrackCount,
        hasAudioContinuity: firstFrameMs !== null && audioTrackCount > 0,
        stallCount,
        totalStallMs: totalStallMs + openStallMs,
        decodeErrors,
        recoveryAttempts,
        recoverySucceeded,
        effectiveHeight: effectiveHeight || (videoHeight > 0 ? videoHeight : null),
        routeMode,
      };
    },
  };
}
