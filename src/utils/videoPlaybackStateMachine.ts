import type { PlaybackEngineMode, StreamTrack } from '../types';

export type VideoFailureKind =
  | 'network'
  | 'cors'
  | 'signed_url_expired'
  | 'codec_unsupported'
  | 'embed_blocked'
  | 'media_decode'
  | 'unknown';

export type VideoModuleState =
  | { status: 'idle' }
  | { status: 'loading'; label?: string }
  | { status: 'ready' }
  | { status: 'playing' }
  | { status: 'error'; kind: VideoFailureKind; message: string; retryable?: boolean };

const activeDecoders = new Map<string, () => void>();

export function acquireSingleHardwareDecoder(slotId: string, onEvict?: () => void): () => void {
  for (const [existingId, evict] of activeDecoders.entries()) {
    if (existingId !== slotId) {
      try {
        evict();
      } catch {
        // ignore eviction cleanup error
      }
      activeDecoders.delete(existingId);
    }
  }
  if (onEvict) {
    activeDecoders.set(slotId, onEvict);
  }
  return () => {
    if (activeDecoders.get(slotId) === onEvict) {
      activeDecoders.delete(slotId);
    }
  };
}

export function releaseHardwareDecoder(slotId: string): void {
  activeDecoders.delete(slotId);
}

export function releaseHtmlVideoElement(video: HTMLVideoElement | null): void {
  if (!video) return;
  try {
    video.pause();
    video.removeAttribute('src');
    video.srcObject = null;
    video.load();
  } catch {
    // ignore DOM cleanup errors
  }
}

export function releaseIframeElement(iframe: HTMLIFrameElement | null): void {
  if (!iframe) return;
  try {
    iframe.src = 'about:blank';
  } catch {
    // ignore
  }
}

export function normalizeAndValidateVideoSource(
  rawSource: string,
  expectedKind?: 'youtube' | 'hls' | 'direct' | 'embed'
): { valid: boolean; normalizedUrl: string; videoId?: string; reason?: string } {
  const trimmed = String(rawSource || '').trim();
  if (!trimmed) {
    return { valid: false, normalizedUrl: '', reason: 'empty_source' };
  }

  if (expectedKind === 'youtube') {
    const idMatch =
      trimmed.match(/^[A-Za-z0-9_-]{11}$/) ||
      trimmed.match(/(?:v=|youtu\.be\/|embed\/|shorts\/)([A-Za-z0-9_-]{11})/);
    const videoId = idMatch ? idMatch[1] || idMatch[0] : '';
    if (!videoId) {
      return { valid: false, normalizedUrl: '', reason: 'invalid_youtube_id' };
    }
    return {
      valid: true,
      videoId,
      normalizedUrl: `https://www.youtube.com/embed/${videoId}?autoplay=1&enablejsapi=1&rel=0&modestbranding=1`,
    };
  }

  if (/^(?:https?:\/\/|\/|blob:)/i.test(trimmed)) {
    return { valid: true, normalizedUrl: trimmed };
  }

  return { valid: false, normalizedUrl: '', reason: 'unsupported_scheme' };
}

export function classifyYouTubeEmbedError(errorCode: unknown): {
  kind: VideoFailureKind;
  message: string;
  retryable: boolean;
} {
  const code = Number(errorCode);
  if (code === 101 || code === 150) {
    return {
      kind: 'embed_blocked',
      message: 'El propietario del vídeo bloqueó la reproducción embebida.',
      retryable: false,
    };
  }
  if (code === 100) {
    return {
      kind: 'network',
      message: 'Vídeo no encontrado o retirado de YouTube.',
      retryable: false,
    };
  }
  return {
    kind: 'embed_blocked',
    message: 'No se pudo cargar el reproductor de YouTube.',
    retryable: true,
  };
}

export function formatYouTubeEmbedErrorMessage(errorCode: unknown): string {
  return classifyYouTubeEmbedError(errorCode).message;
}

export function classifyHttpOrMediaFailure(input: {
  httpStatus?: number;
  mediaErrorCode?: number;
  mediaErrorMessage?: string;
  detail?: string;
  isCrossOrigin?: boolean;
  acceptRangesHeader?: string | null;
  isRangeRequest?: boolean;
}): { kind: VideoFailureKind; message: string; retryable: boolean } {
  const status = input.httpStatus || 0;
  const msg = `${input.mediaErrorMessage || ''} ${input.detail || ''}`.toLowerCase();

  if (status === 401 || status === 403 || status === 410) {
    return {
      kind: 'signed_url_expired',
      message: 'El enlace temporal de la señal caducó. Renovando automáticamente…',
      retryable: true,
    };
  }
  if (input.mediaErrorCode === 4 || /codec|not supported|unsupported|hevc|ac-3/i.test(msg)) {
    return {
      kind: 'codec_unsupported',
      message: 'Formato o códec no compatible con este dispositivo.',
      retryable: false,
    };
  }
  if (input.mediaErrorCode === 3 || /decode|bufferappend/i.test(msg)) {
    return {
      kind: 'media_decode',
      message: 'Error de decodificación temporal. Recuperando señal…',
      retryable: true,
    };
  }
  if (input.isCrossOrigin && status === 0) {
    return {
      kind: 'cors',
      message: 'Origen bloqueado por CORS. Enrutando por proxy seguro…',
      retryable: true,
    };
  }
  return {
    kind: 'network',
    message: 'No se pudo conectar con esta pista de vídeo.',
    retryable: true,
  };
}

export function computeRetryBackoffMs(attempt: number, baseMs = 500, maxMs = 6000): number {
  const exp = Math.min(maxMs, baseMs * Math.pow(1.8, Math.max(0, attempt)));
  const jitter = Math.floor(Math.random() * 180);
  return Math.min(maxMs, Math.round(exp + jitter));
}

export function isRealAppleEngine(
  ua: string,
  maxTouchPoints: number,
  canPlayNativeHls: boolean
): boolean {
  if (!canPlayNativeHls) return false;
  const lower = (ua || '').toLowerCase();
  const isIos = /iphone|ipad|ipod/.test(lower) || (/macintosh/.test(lower) && maxTouchPoints > 1);
  const isSafari = /safari/.test(lower) && !/chrome|crios|android|edg|firefox|fxios/.test(lower);
  return isIos || isSafari;
}

export function shouldUseLowMemoryTvBuffer(ua: string, isTvMode = false): boolean {
  if (isTvMode) return true;
  return /Tizen|Web0S|webOS|SMART-TV|Android TV|BRAVIA|AFT/i.test(ua || '');
}

export function detectHlsPlatformStrategy(params: {
  ua: string;
  maxTouchPoints: number;
  canPlayNativeHls: boolean;
  hlsJsSupported: boolean;
  isTvMode?: boolean;
  isCastingToTv?: boolean;
  url?: string;
}): 'native_hls' | 'hls_js' | 'direct' {
  if (isRealAppleEngine(params.ua, params.maxTouchPoints, params.canPlayNativeHls)) {
    return 'native_hls';
  }
  if (params.hlsJsSupported) return 'hls_js';
  if (params.canPlayNativeHls) return 'native_hls';
  return 'direct';
}

export function extractBufferedRanges(
  buffered: TimeRanges | null | undefined
): Array<{ start: number; end: number }> {
  if (!buffered || buffered.length === 0) return [];
  const out: Array<{ start: number; end: number }> = [];
  for (let i = 0; i < buffered.length; i += 1) {
    out.push({ start: buffered.start(i), end: buffered.end(i) });
  }
  return out;
}

export function findNextBufferedGapJumpSec(
  ranges: Array<{ start: number; end: number }>,
  currentTime: number
): number | null {
  for (const r of ranges) {
    if (r.start > currentTime + 0.15 && r.start - currentTime <= 12) {
      return r.start + 0.05;
    }
  }
  return null;
}

export function selectPlayableHlsLevelIndices(
  levels: Array<{ videoCodec?: string; audioCodec?: string; codecSet?: string }>
): { playableIndices: number[]; unsupportedIndices: number[] } {
  const playableIndices: number[] = [];
  const unsupportedIndices: number[] = [];
  const canCheck =
    typeof window !== 'undefined' &&
    typeof MediaSource !== 'undefined' &&
    typeof MediaSource.isTypeSupported === 'function';

  levels.forEach((lvl, idx) => {
    const codecs = [lvl.videoCodec, lvl.audioCodec].filter(Boolean).join(',') || lvl.codecSet || '';
    if (!codecs || !canCheck) {
      playableIndices.push(idx);
      return;
    }
    const mime = `video/mp4; codecs="${codecs}"`;
    if (MediaSource.isTypeSupported(mime)) {
      playableIndices.push(idx);
    } else {
      unsupportedIndices.push(idx);
    }
  });
  return { playableIndices, unsupportedIndices };
}

export function createPlaylistSequenceTracker() {
  let lastSeq = -1;
  let staleCount = 0;
  return {
    reset() {
      lastSeq = -1;
      staleCount = 0;
    },
    observe(input: { mediaSequence?: number; isLive?: boolean; endList?: boolean }) {
      const seq = typeof input.mediaSequence === 'number' ? input.mediaSequence : -1;
      if (seq >= 0 && seq === lastSeq && input.isLive && !input.endList) {
        staleCount += 1;
      } else {
        staleCount = 0;
      }
      if (seq >= 0) lastSeq = seq;
      return { staleCount, isStale: staleCount >= 5 };
    },
  };
}

export function createPtsDiscontinuityGuard() {
  const blacklistedLevels = new Set<number>();
  let faultCount = 0;
  return {
    reset() {
      blacklistedLevels.clear();
      faultCount = 0;
    },
    blacklistLevel(levelIdx: number) {
      if (levelIdx >= 0) blacklistedLevels.add(levelIdx);
    },
    isLevelBlacklisted(levelIdx: number) {
      return blacklistedLevels.has(levelIdx);
    },
    recordMediaFault(input: {
      detail: string;
      level?: number;
      fragSn?: number | string;
      hasBufferedHoleAhead: boolean;
      hasAlternativeLevels: boolean;
    }): 'jump_hole' | 'blacklist_level' | 'recover_media' | 'failover' {
      faultCount += 1;
      if (input.hasBufferedHoleAhead && faultCount <= 3) {
        return 'jump_hole';
      }
      if (
        input.hasAlternativeLevels &&
        typeof input.level === 'number' &&
        input.level >= 0 &&
        faultCount >= 2
      ) {
        blacklistedLevels.add(input.level);
        return 'blacklist_level';
      }
      if (faultCount <= 4) {
        return 'recover_media';
      }
      return 'failover';
    },
  };
}

export function toHttpsSafeLiveStreamUrl(rawUrl: string): string {
  const trimmed = String(rawUrl || '').trim();
  if (!trimmed) return '';
  if (trimmed.startsWith('/api/')) return trimmed;
  if (
    typeof window !== 'undefined' &&
    window.location.protocol === 'https:' &&
    trimmed.startsWith('http://')
  ) {
    return `/api/proxy?url=${encodeURIComponent(trimmed)}`;
  }
  return trimmed;
}

export function resolvePlaybackModeFromTrack(
  track?: Pick<StreamTrack, 'mode' | 'sourceUrl' | 'resolvedStreamUrl'> | null
): PlaybackEngineMode {
  if (!track) return 'idle';
  if (track.mode) return track.mode;
  const candidate = track.resolvedStreamUrl || track.sourceUrl || '';
  if (/youtube\.com|youtu\.be/i.test(candidate)) return 'youtube';
  if (/\.m3u8(\?|$)|\/api\/proxy/i.test(candidate)) return 'hls';
  if (/\.(mp4|webm|mkv|mov)(\?|$)/i.test(candidate)) return 'direct';
  return 'hls';
}

export function selectNextAlternativeTrackIndex(
  tracks: StreamTrack[],
  currentIndex: number,
  failedUrls?: Set<string>
): number {
  if (!Array.isArray(tracks) || tracks.length <= 1) return -1;
  for (let offset = 1; offset < tracks.length; offset += 1) {
    const idx = (currentIndex + offset) % tracks.length;
    const t = tracks[idx];
    if (!t) continue;
    if (failedUrls && (failedUrls.has(t.sourceUrl) || (t.resolvedStreamUrl && failedUrls.has(t.resolvedStreamUrl)))) {
      continue;
    }
    return idx;
  }
  return -1;
}
