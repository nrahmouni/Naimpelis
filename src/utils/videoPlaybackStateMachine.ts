import type { StreamTrack, VideoState } from '../types';
import { isAppleSafariEngine } from './appleSafari';

export type VideoFailureKind =
  | 'codec_unsupported'
  | 'playlist_stale'
  | 'pts_discontinuity'
  | 'signed_url_expired'
  | 'range_unsupported'
  | 'cors_blocked'
  | 'embed_blocked'
  | 'network'
  | 'abort';

export type VideoModuleState =
  | { status: 'idle' }
  | { status: 'loading'; label?: string }
  | { status: 'buffering'; reason?: string }
  | { status: 'playing' }
  | {
      status: 'recovering';
      attempt: number;
      maxAttempts: number;
      reason: VideoFailureKind;
    }
  | { status: 'empty'; message: string }
  | {
      status: 'error';
      message: string;
      retryable: boolean;
      kind: VideoFailureKind;
    };

export type VideoModuleEvent =
  | { type: 'LOAD'; label?: string }
  | { type: 'BUFFERING'; reason?: string }
  | { type: 'PLAYING' }
  | { type: 'EMPTY'; message: string }
  | {
      type: 'RECOVER';
      kind: VideoFailureKind;
      maxAttempts: number;
      exhaustedMessage?: string;
    }
  | {
      type: 'FAIL';
      kind: VideoFailureKind;
      message: string;
      retryable?: boolean;
    }
  | { type: 'RESET' };

export type HlsPlatformStrategy = 'native_hls' | 'hls_js' | 'unsupported';

export interface SourceValidationResult {
  valid: boolean;
  normalizedUrl: string;
  reason?: 'empty' | 'unsafe_scheme' | 'malformed_url';
}

export interface CodecDescriptor {
  videoCodec?: string;
  audioCodec?: string;
  codecSet?: string;
}

export interface CodecProbeResult {
  supported: boolean;
  videoSupported: boolean;
  audioSupported: boolean;
  silentDolbyRejected: boolean;
  reason?: 'codec_unsupported';
}

export interface BufferedRangeWindow {
  start: number;
  end: number;
}

const SMART_TV_UA_RE =
  /Tizen|SamsungBrowser.*TV|SMART-TV|Web0S|webOS|BRAVIA|VIDAA|NetCast|AFT[A-Z]|GoogleTV|Android TV/i;

const NATIVE_FIRST_TV_URL_RE =
  /\/api\/(?:iptv\/live|dvb-live|belix\/stream)\/|[?&]abs=1\b|^https:\/\/([^/]*\.)?(rtvelivestream\.rtve\.es|3catdirectes\.cat|eitb\.eus)\//i;

const YOUTUBE_ID_ONLY_RE = /^[a-zA-Z0-9_-]{6,20}$/;

const DOLBY_AUDIO_CODEC_RE = /^(?:ac-3|ec-3|eac3|ac3|dtsc|dtse|dtsl)$/i;

export function playbackFsmTransition(
  state: VideoModuleState,
  event: VideoModuleEvent
): VideoModuleState {
  switch (event.type) {
    case 'RESET':
      return { status: 'idle' };
    case 'LOAD':
      return { status: 'loading', label: event.label };
    case 'BUFFERING':
      return { status: 'buffering', reason: event.reason };
    case 'PLAYING':
      return { status: 'playing' };
    case 'EMPTY':
      return { status: 'empty', message: event.message };
    case 'RECOVER': {
      if (event.kind === 'abort') {
        return { status: 'idle' };
      }
      const prevAttempt =
        state.status === 'recovering' && state.reason === event.kind
          ? state.attempt
          : 0;
      const nextAttempt = prevAttempt + 1;
      const maxAttempts = Math.max(1, Math.floor(event.maxAttempts));
      if (nextAttempt > maxAttempts) {
        return {
          status: 'error',
          kind: event.kind,
          retryable: event.kind !== 'signed_url_expired',
          message:
            event.exhaustedMessage ||
            defaultFailureMessage(event.kind),
        };
      }
      return {
        status: 'recovering',
        attempt: nextAttempt,
        maxAttempts,
        reason: event.kind,
      };
    }
    case 'FAIL': {
      if (event.kind === 'abort') {
        return { status: 'idle' };
      }
      return {
        status: 'error',
        kind: event.kind,
        retryable: event.retryable ?? true,
        message: event.message,
      };
    }
  }
}

export function defaultFailureMessage(kind: VideoFailureKind): string {
  switch (kind) {
    case 'codec_unsupported':
      return 'El códec de vídeo o audio de esta señal no es compatible con este dispositivo.';
    case 'playlist_stale':
      return 'La emisión en directo dejó de recibir segmentos nuevos.';
    case 'pts_discontinuity':
      return 'Se detectaron saltos o tramas corruptas en el flujo de vídeo.';
    case 'signed_url_expired':
      return 'El enlace temporal ha caducado y requiere revalidación.';
    case 'range_unsupported':
      return 'El servidor de vídeo no admite lectura por rangos (HTTP 206).';
    case 'cors_blocked':
      return 'El origen del vídeo bloqueó la reproducción por política CORS.';
    case 'embed_blocked':
      return 'Este vídeo restringe la reproducción embebida en este dispositivo.';
    case 'abort':
      return 'Operación cancelada.';
    case 'network':
    default:
      return 'Error de red al cargar el flujo de vídeo.';
  }
}

function getDefaultMimeTester(): (mime: string) => boolean {
  return (mime: string): boolean => {
    if (typeof MediaSource !== 'undefined' && typeof MediaSource.isTypeSupported === 'function') {
      try {
        return MediaSource.isTypeSupported(mime);
      } catch {
        return false;
      }
    }
    if (typeof document !== 'undefined') {
      try {
        const probe = document.createElement('video');
        return probe.canPlayType(mime) !== '';
      } catch {
        return true;
      }
    }
    return true;
  };
}

function splitCodecTokens(desc: CodecDescriptor): {
  videoTokens: string[];
  audioTokens: string[];
} {
  const videoTokens: string[] = [];
  const audioTokens: string[] = [];

  const pushToken = (tok: string) => {
    const clean = tok.trim();
    if (!clean) return;
    if (
      /^(?:avc1|avc3|hev1|hvc1|dvh1|dvhe|vp8|vp08|vp9|vp09|av01|mp4v)/i.test(clean)
    ) {
      videoTokens.push(clean);
    } else if (
      /^(?:mp4a|ac-3|ec-3|eac3|ac3|opus|flac|vorbis|mp3|dtsc|dtse|dtsl)/i.test(clean)
    ) {
      audioTokens.push(clean);
    }
  };

  if (desc.videoCodec) {
    desc.videoCodec.split(',').forEach(pushToken);
  }
  if (desc.audioCodec) {
    desc.audioCodec.split(',').forEach(pushToken);
  }
  if (desc.codecSet) {
    desc.codecSet.split(',').forEach(pushToken);
  }
  return { videoTokens, audioTokens };
}

export function probeCodecSupport(
  desc: CodecDescriptor,
  isTypeSupportedFn: (mime: string) => boolean = getDefaultMimeTester()
): CodecProbeResult {
  const { videoTokens, audioTokens } = splitCodecTokens(desc);
  if (videoTokens.length === 0 && audioTokens.length === 0) {
    return {
      supported: true,
      videoSupported: true,
      audioSupported: true,
      silentDolbyRejected: false,
    };
  }

  let videoSupported = videoTokens.length === 0;
  for (const vc of videoTokens) {
    if (
      isTypeSupportedFn(`video/mp4; codecs="${vc}"`) ||
      isTypeSupportedFn(`video/webm; codecs="${vc}"`)
    ) {
      videoSupported = true;
      break;
    }
  }

  let audioSupported = audioTokens.length === 0;
  let silentDolbyRejected = false;
  for (const ac of audioTokens) {
    const ok =
      isTypeSupportedFn(`audio/mp4; codecs="${ac}"`) ||
      isTypeSupportedFn(`video/mp4; codecs="avc1.42E01E,${ac}"`) ||
      isTypeSupportedFn(`audio/webm; codecs="${ac}"`);
    if (ok) {
      audioSupported = true;
      break;
    }
    if (DOLBY_AUDIO_CODEC_RE.test(ac)) {
      silentDolbyRejected = true;
    }
  }

  const supported = videoSupported && audioSupported;
  return {
    supported,
    videoSupported,
    audioSupported,
    silentDolbyRejected: !audioSupported && silentDolbyRejected,
    ...(supported ? {} : { reason: 'codec_unsupported' as const }),
  };
}

export function selectPlayableHlsLevelIndices(
  levels: ReadonlyArray<CodecDescriptor>,
  isTypeSupportedFn: (mime: string) => boolean = getDefaultMimeTester()
): {
  playableIndices: number[];
  unsupportedIndices: number[];
  silentAudioIndices: number[];
} {
  const playableIndices: number[] = [];
  const unsupportedIndices: number[] = [];
  const silentAudioIndices: number[] = [];

  levels.forEach((lvl, idx) => {
    const res = probeCodecSupport(lvl, isTypeSupportedFn);
    if (res.supported) {
      playableIndices.push(idx);
    } else {
      unsupportedIndices.push(idx);
      if (!res.audioSupported && res.videoSupported) {
        silentAudioIndices.push(idx);
      }
    }
  });

  return { playableIndices, unsupportedIndices, silentAudioIndices };
}

export function createPlaylistSequenceTracker(opts?: {
  staleThresholdCount?: number;
  staleMinMs?: number;
}) {
  const staleThresholdCount = opts?.staleThresholdCount ?? 3;
  const staleMinMs = opts?.staleMinMs ?? 9_000;
  let lastEndSn: number | null = null;
  let lastTotalDuration: number | null = null;
  let stagnantUpdates = 0;
  let stagnantSinceMs = 0;

  return {
    reset() {
      lastEndSn = null;
      lastTotalDuration = null;
      stagnantUpdates = 0;
      stagnantSinceMs = 0;
    },
    observe(params: {
      endSN: number;
      totalDuration?: number;
      targetDurationSec?: number;
      isLive: boolean;
      nowMs?: number;
    }): { stale: boolean; stagnantUpdates: number; stagnantMs: number } {
      const nowMs = params.nowMs ?? Date.now();
      if (!params.isLive) {
        return { stale: false, stagnantUpdates: 0, stagnantMs: 0 };
      }
      const nextSn = Number.isFinite(params.endSN) ? params.endSN : -1;
      const nextDur = Number.isFinite(params.totalDuration)
        ? Number(params.totalDuration)
        : null;

      if (lastEndSn === null) {
        lastEndSn = nextSn;
        lastTotalDuration = nextDur;
        stagnantUpdates = 0;
        stagnantSinceMs = nowMs;
        return { stale: false, stagnantUpdates: 0, stagnantMs: 0 };
      }

      const snAdvanced = nextSn > lastEndSn;
      const durAdvanced =
        nextDur !== null &&
        lastTotalDuration !== null &&
        nextDur > lastTotalDuration + 0.5;

      if (snAdvanced || durAdvanced) {
        lastEndSn = nextSn;
        lastTotalDuration = nextDur;
        stagnantUpdates = 0;
        stagnantSinceMs = nowMs;
        return { stale: false, stagnantUpdates: 0, stagnantMs: 0 };
      }

      stagnantUpdates += 1;
      const stagnantMs = Math.max(0, nowMs - stagnantSinceMs);
      const targetWindowMs = Math.max(
        staleMinMs,
        Math.round((params.targetDurationSec || 4) * 2_800)
      );
      const stale =
        stagnantUpdates >= staleThresholdCount && stagnantMs >= targetWindowMs;

      return { stale, stagnantUpdates, stagnantMs };
    },
  };
}

export function extractBufferedRanges(
  buffered: TimeRanges | null | undefined
): BufferedRangeWindow[] {
  if (!buffered) return [];
  const out: BufferedRangeWindow[] = [];
  for (let i = 0; i < buffered.length; i++) {
    try {
      const start = buffered.start(i);
      const end = buffered.end(i);
      if (Number.isFinite(start) && Number.isFinite(end) && end > start) {
        out.push({ start, end });
      }
    } catch {
      // ignore out-of-range TimeRanges
    }
  }
  return out;
}

export function findNextBufferedGapJumpSec(
  ranges: ReadonlyArray<BufferedRangeWindow>,
  currentTimeSec: number
): number | null {
  if (!Number.isFinite(currentTimeSec)) return null;
  for (const r of ranges) {
    if (
      r.start > currentTimeSec + 0.05 &&
      r.start - currentTimeSec <= 4.5 &&
      r.end - r.start >= 0.25
    ) {
      return r.start + 0.04;
    }
  }
  return null;
}

export type PtsFaultAction =
  | 'ignore'
  | 'jump_hole'
  | 'recover_media'
  | 'swap_audio_and_recover'
  | 'blacklist_level'
  | 'failover';

export function createPtsDiscontinuityGuard(opts?: {
  windowMs?: number;
  maxLevelRecoveries?: number;
}) {
  const windowMs = opts?.windowMs ?? 18_000;
  const maxLevelRecoveries = opts?.maxLevelRecoveries ?? 2;
  const faultTimestamps: number[] = [];
  const fragRepeatCount = new Map<string, number>();
  const levelFaultCount = new Map<number, number>();
  const blacklistedLevels = new Set<number>();
  let recoveriesUsed = 0;

  const pruneWindow = (nowMs: number) => {
    while (faultTimestamps.length > 0 && nowMs - faultTimestamps[0] > windowMs) {
      faultTimestamps.shift();
    }
  };

  return {
    reset() {
      faultTimestamps.length = 0;
      fragRepeatCount.clear();
      levelFaultCount.clear();
      blacklistedLevels.clear();
      recoveriesUsed = 0;
    },
    blacklistLevel(level: number) {
      if (level >= 0) blacklistedLevels.add(level);
    },
    isLevelBlacklisted(level: number): boolean {
      return blacklistedLevels.has(level);
    },
    recordMediaFault(params: {
      detail: string;
      level?: number;
      fragSn?: number | string;
      hasBufferedHoleAhead?: boolean;
      hasAlternativeLevels?: boolean;
      nowMs?: number;
    }): PtsFaultAction {
      const nowMs = params.nowMs ?? Date.now();
      pruneWindow(nowMs);
      faultTimestamps.push(nowMs);

      if (params.hasBufferedHoleAhead) {
        return 'jump_hole';
      }

      const lvl = typeof params.level === 'number' ? params.level : -1;
      const fragKey = `${lvl}:${params.fragSn ?? 'na'}:${params.detail}`;
      const sameFragHits = (fragRepeatCount.get(fragKey) || 0) + 1;
      fragRepeatCount.set(fragKey, sameFragHits);

      if (lvl >= 0) {
        const lvlHits = (levelFaultCount.get(lvl) || 0) + 1;
        levelFaultCount.set(lvl, lvlHits);
        if (
          params.hasAlternativeLevels &&
          (sameFragHits >= 2 || lvlHits >= 3) &&
          !blacklistedLevels.has(lvl)
        ) {
          blacklistedLevels.add(lvl);
          return 'blacklist_level';
        }
      }

      if (faultTimestamps.length >= maxLevelRecoveries + 2) {
        return 'failover';
      }

      if (recoveriesUsed === 0) {
        recoveriesUsed += 1;
        return 'recover_media';
      }
      if (recoveriesUsed < maxLevelRecoveries) {
        recoveriesUsed += 1;
        return 'swap_audio_and_recover';
      }
      return 'failover';
    },
  };
}

export function classifyHttpOrMediaFailure(params: {
  httpStatus?: number;
  mediaErrorCode?: number;
  mediaErrorMessage?: string;
  isCrossOrigin?: boolean;
  acceptRangesHeader?: string | null;
  isRangeRequest?: boolean;
  detail?: string;
  aborted?: boolean;
}): {
  kind: VideoFailureKind;
  retryable: boolean;
  requiresReResolution: boolean;
  message: string;
} {
  if (params.aborted) {
    return {
      kind: 'abort',
      retryable: false,
      requiresReResolution: false,
      message: defaultFailureMessage('abort'),
    };
  }

  const status = params.httpStatus ?? 0;
  if (status === 404) {
    return {
      kind: 'network',
      retryable: false,
      requiresReResolution: false,
      message: 'El archivo de vídeo ya no está disponible en el servidor (404). Si es un resumen, vuelve a renderizarlo.',
    };
  }
  if (status === 424) {
    return {
      kind: 'network',
      retryable: true,
      requiresReResolution: true,
      message: 'Esta señal no está disponible en origen ahora mismo (HTTP 424).',
    };
  }
  if (status >= 500) {
    return {
      kind: 'network',
      retryable: true,
      requiresReResolution: false,
      message: `Error temporal del servidor de vídeo (HTTP ${status}).`,
    };
  }
  if (status === 401 || status === 403 || status === 410) {
    return {
      kind: 'signed_url_expired',
      retryable: true,
      requiresReResolution: true,
      message: defaultFailureMessage('signed_url_expired'),
    };
  }
  if (
    params.isRangeRequest &&
    (status === 200 ||
      String(params.acceptRangesHeader || '')
        .trim()
        .toLowerCase() === 'none')
  ) {
    return {
      kind: 'range_unsupported',
      retryable: true,
      requiresReResolution: false,
      message: defaultFailureMessage('range_unsupported'),
    };
  }
  if (status === 0 && params.isCrossOrigin && !params.mediaErrorCode) {
    return {
      kind: 'cors_blocked',
      retryable: true,
      requiresReResolution: true,
      message: defaultFailureMessage('cors_blocked'),
    };
  }

  const detail = String(params.detail || '').toLowerCase();
  const msg = String(params.mediaErrorMessage || '').toLowerCase();
  if (
    params.mediaErrorCode === 4 ||
    /codec|not.?supported|src_not_supported|mime|ac-3|ec-3|hevc|hvc1/i.test(
      `${detail} ${msg}`
    )
  ) {
    return {
      kind: 'codec_unsupported',
      retryable: true,
      requiresReResolution: true,
      message: defaultFailureMessage('codec_unsupported'),
    };
  }
  if (
    params.mediaErrorCode === 3 ||
    /decode|pts|dts|parsing|append|corrupt|pipeline/i.test(`${detail} ${msg}`)
  ) {
    return {
      kind: 'pts_discontinuity',
      retryable: true,
      requiresReResolution: false,
      message: defaultFailureMessage('pts_discontinuity'),
    };
  }
  if (params.mediaErrorCode === 2 && params.isCrossOrigin) {
    return {
      kind: 'cors_blocked',
      retryable: true,
      requiresReResolution: true,
      message: defaultFailureMessage('cors_blocked'),
    };
  }
  if (/stale|sequence/i.test(detail)) {
    return {
      kind: 'playlist_stale',
      retryable: true,
      requiresReResolution: true,
      message: defaultFailureMessage('playlist_stale'),
    };
  }

  return {
    kind: 'network',
    retryable: true,
    requiresReResolution: false,
    message: defaultFailureMessage('network'),
  };
}

let activeDecoderSlot: { id: string; release: () => void } | null = null;

export function getActiveHardwareDecoderSlot(): string | null {
  return activeDecoderSlot?.id ?? null;
}

export function acquireSingleHardwareDecoder(
  slotId: string,
  releaseFn: () => void
): () => void {
  if (activeDecoderSlot && activeDecoderSlot.id !== slotId) {
    const prev = activeDecoderSlot;
    activeDecoderSlot = null;
    try {
      prev.release();
    } catch {
      // ignore teardown errors from prior slot
    }
  }
  const entry = { id: slotId, release: releaseFn };
  activeDecoderSlot = entry;
  return () => {
    if (activeDecoderSlot === entry) {
      activeDecoderSlot = null;
      try {
        releaseFn();
      } catch {
        // ignore self release edge cases
      }
    }
  };
}

export function releaseHardwareDecoder(slotId?: string): void {
  if (!activeDecoderSlot) return;
  if (slotId && activeDecoderSlot.id !== slotId) return;
  const current = activeDecoderSlot;
  activeDecoderSlot = null;
  try {
    current.release();
  } catch {
    // ignore teardown edge cases
  }
}

export function shouldUseLowMemoryTvBuffer(ua: string, isTvMode: boolean): boolean {
  return Boolean(isTvMode || SMART_TV_UA_RE.test(ua || ''));
}

export function isRealAppleEngine(
  ua: string,
  maxTouchPoints: number,
  canPlayNativeHls: boolean
): boolean {
  if (!canPlayNativeHls) return false;
  return isAppleSafariEngine(ua, maxTouchPoints);
}

export function detectHlsPlatformStrategy(params: {
  ua: string;
  maxTouchPoints: number;
  canPlayNativeHls: boolean;
  hlsJsSupported: boolean;
  isTvMode: boolean;
  isCastingToTv?: boolean;
  url: string;
}): HlsPlatformStrategy {
  const {
    ua,
    maxTouchPoints,
    canPlayNativeHls,
    hlsJsSupported,
    isTvMode,
    isCastingToTv = false,
    url,
  } = params;

  const isAppleNative =
    canPlayNativeHls && (isAppleSafariEngine(ua, maxTouchPoints) || !hlsJsSupported);
  const isSmartTv = shouldUseLowMemoryTvBuffer(ua, isTvMode);
  const isNativeFirstTv = canPlayNativeHls && isSmartTv && NATIVE_FIRST_TV_URL_RE.test(url || '');

  if (isAppleNative || isNativeFirstTv || (isCastingToTv && canPlayNativeHls)) {
    return 'native_hls';
  }
  if (hlsJsSupported) {
    return 'hls_js';
  }
  if (canPlayNativeHls) {
    return 'native_hls';
  }
  return 'unsupported';
}

export function extractYouTubeVideoId(rawInput: string): string | null {
  const trimmed = String(rawInput || '').trim();
  if (!trimmed) return null;
  if (YOUTUBE_ID_ONLY_RE.test(trimmed)) return trimmed;
  try {
    const parsed = new URL(trimmed, 'https://youtube.com');
    const host = parsed.hostname.toLowerCase();
    if (host.includes('youtu.be')) {
      const seg = parsed.pathname.replace(/^\/+/, '').split('/')[0];
      return seg && YOUTUBE_ID_ONLY_RE.test(seg) ? seg : null;
    }
    if (host.includes('youtube.com') || host.includes('youtube-nocookie.com')) {
      const vParam = parsed.searchParams.get('v');
      if (vParam && YOUTUBE_ID_ONLY_RE.test(vParam)) return vParam;
      const embedMatch = parsed.pathname.match(/\/(?:embed|shorts|live|v)\/([a-zA-Z0-9_-]{6,20})/);
      if (embedMatch?.[1]) return embedMatch[1];
    }
  } catch {
    return null;
  }
  return null;
}

export function normalizeAndValidateVideoSource(
  rawUrl: string | undefined | null,
  mode: VideoState['mode']
): SourceValidationResult {
  const trimmed = String(rawUrl || '').trim();
  if (!trimmed) {
    return { valid: false, normalizedUrl: '', reason: 'empty' };
  }

  if (/^(?:javascript|vbscript|data):/i.test(trimmed)) {
    return { valid: false, normalizedUrl: '', reason: 'unsafe_scheme' };
  }

  if (mode === 'youtube') {
    const ytId = extractYouTubeVideoId(trimmed);
    if (!ytId) {
      return { valid: false, normalizedUrl: '', reason: 'malformed_url' };
    }
    return { valid: true, normalizedUrl: ytId };
  }

  if (trimmed.startsWith('blob:')) {
    return { valid: true, normalizedUrl: trimmed };
  }

  if (trimmed.startsWith('/')) {
    return { valid: true, normalizedUrl: trimmed };
  }

  if (/^https?:\/\//i.test(trimmed)) {
    try {
      const parsed = new URL(trimmed);
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
        return { valid: false, normalizedUrl: '', reason: 'unsafe_scheme' };
      }
      return { valid: true, normalizedUrl: parsed.toString() };
    } catch {
      return { valid: false, normalizedUrl: '', reason: 'malformed_url' };
    }
  }

  return { valid: false, normalizedUrl: '', reason: 'malformed_url' };
}

const VERIFIED_CORS_PUBLIC_CDN_RE =
  /^https:\/\/([^/]*\.)?(rtvelivestream\.rtve\.es|3catdirectes\.cat|eitb\.eus)\//i;

export function isVerifiedCorsPublicCdnUrl(rawUrl: string): boolean {
  return VERIFIED_CORS_PUBLIC_CDN_RE.test(String(rawUrl || '').trim());
}

/**
 * Ensures live HLS/TS URLs played on HTTPS origins (such as https://riffantv.duckdns.org)
 * never trigger browser Mixed Content (http://) or third-party CORS failures.
 * Same-origin /api/... routes and verified CORS HTTPS CDNs pass through unchanged;
 * all other external http(s):// stream URLs are routed through same-origin /api/hls-proxy or /api/ts-proxy.
 */
export function toHttpsSafeLiveStreamUrl(rawUrl: string, referer?: string): string {
  const trimmed = String(rawUrl || '').trim();
  if (!trimmed) return '';
  if (trimmed.startsWith('/') || trimmed.startsWith('blob:')) {
    return trimmed;
  }
  if (!/^https?:\/\//i.test(trimmed)) {
    return trimmed;
  }
  if (isVerifiedCorsPublicCdnUrl(trimmed)) {
    return trimmed;
  }
  const isDirectVideoFile = /\.(?:mp4|mkv|webm)(?:\?|$)/i.test(trimmed);
  if (isDirectVideoFile) {
    if (/^http:\/\//i.test(trimmed)) {
      const refParam =
        referer && /^https?:\/\//i.test(referer)
          ? `&referer=${encodeURIComponent(referer)}`
          : '';
      return `/api/ts-proxy/video.mp4?url=${encodeURIComponent(trimmed)}${refParam}`;
    }
    return trimmed;
  }
  const refParam =
    referer && /^https?:\/\//i.test(referer)
      ? `&referer=${encodeURIComponent(referer)}`
      : '';
  const aacParam = trimmed.includes('90.163.85.113:8093') ? '&aac=1' : '';
  return `/api/hls-proxy/stream.m3u8?url=${encodeURIComponent(trimmed)}${refParam}${aacParam}`;
}

export function computeRetryBackoffMs(
  attempt: number,
  baseMs = 600,
  maxMs = 8_000
): number {
  const safeAttempt = Math.max(0, Math.floor(attempt));
  const raw = baseMs * 2 ** safeAttempt;
  return Math.min(maxMs, Math.max(baseMs, raw));
}

export function selectNextAlternativeTrackIndex(
  tracks: ReadonlyArray<StreamTrack>,
  currentIdx: number,
  failedUrls: ReadonlySet<string>
): number | null {
  if (!Array.isArray(tracks) || tracks.length <= 1) return null;
  for (let offset = 1; offset < tracks.length; offset++) {
    const candidateIdx = (Math.max(0, currentIdx) + offset) % tracks.length;
    const candidate = tracks[candidateIdx];
    const candidateUrl = String(candidate?.resolvedStreamUrl || candidate?.sourceUrl || '').trim();
    if (!candidateUrl) continue;
    if (failedUrls.has(candidateUrl)) continue;
    return candidateIdx;
  }
  return null;
}

export function classifyYouTubeEmbedError(errorCode: number): {
  recoverable: boolean;
  reason: 'not_found' | 'embed_blocked' | 'playback_error';
} {
  if (errorCode === 100) {
    return { recoverable: true, reason: 'not_found' };
  }
  if (errorCode === 101 || errorCode === 150 || errorCode === 153) {
    return { recoverable: true, reason: 'embed_blocked' };
  }
  return { recoverable: true, reason: 'playback_error' };
}

export function formatYouTubeEmbedErrorMessage(errorCode: number): string {
  const classified = classifyYouTubeEmbedError(errorCode);
  if (classified.reason === 'not_found') {
    return 'El vídeo solicitado ya no está disponible o ha sido retirado.';
  }
  if (classified.reason === 'embed_blocked') {
    return 'Este vídeo restringe la reproducción embebida en este dispositivo.';
  }
  return 'Error al reproducir el vídeo embebido.';
}

export function resolvePlaybackModeFromTrack(
  track: StreamTrack | undefined,
  fallback: VideoState['mode']
): VideoState['mode'] {
  if (!track) return fallback;
  switch (track.resolverType) {
    case 'direct_hls':
    case 'vidhide_hls':
    case 'vest_hls':
    case 'tdt_hls':
    case 'elahmad_live':
    case 'mediaset_live':
    case 'sports_channel':
      return 'hls';
    case 'direct_mp4':
      return 'direct';
    case 'youtube':
      return 'youtube';
    case 'web_embed':
      return 'embed';
    case 'cloud_browser':
      return 'cloud';
    default: {
      const candidate = (track.resolvedStreamUrl || track.sourceUrl || '').toLowerCase();
      if (candidate.includes('.m3u8')) return 'hls';
      if (candidate.includes('.mp4')) return 'direct';
      return fallback;
    }
  }
}

export function releaseHtmlVideoElement(video: HTMLVideoElement | null | undefined): void {
  if (!video) return;
  try {
    video.pause();
    video.removeAttribute('src');
    const sources = video.querySelectorAll('source');
    sources.forEach((s) => s.remove());
    video.load();
  } catch {
    // ignore media element teardown edge cases
  }
}

export function releaseIframeElement(iframe: HTMLIFrameElement | null | undefined): void {
  if (!iframe) return;
  try {
    iframe.src = 'about:blank';
  } catch {
    // ignore iframe teardown edge cases
  }
}
