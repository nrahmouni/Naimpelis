import Hls, { type HlsConfig } from 'hls.js';
import type { StreamProtocol } from '../core';
import { clientCircuitBreaker } from './circuitBreaker';
import { ewmaStreamScorer } from './ewmaScorer';
import { detectStreamProtocol, toBrowserPlayableUrl } from './latencyProber';

export interface HlsAudioTrackOption {
  readonly id: number;
  readonly name: string;
  readonly lang?: string;
  readonly default?: boolean;
}

export interface HlsAttachOptions {
  readonly isLive: boolean;
  readonly resumeTimeSec?: number;
  readonly referer?: string;
  readonly protocol?: StreamProtocol;
  readonly onManifestReady?: (meta: { audioTracks: readonly HlsAudioTrackOption[] }) => void;
  readonly onPlaying?: () => void;
  readonly onRebuffer?: () => void;
  readonly onFatalError?: (reason: string) => void;
}

export function buildBuiltInIptvHlsConfig(opts: {
  protocol?: StreamProtocol;
  isLive: boolean;
}): Partial<HlsConfig> {
  return {
    enableWorker: true,
    startLevel: -1,
    lowLatencyMode: opts.isLive,
    manifestLoadingTimeOut: 4000,
    manifestLoadingMaxRetry: 1,
    manifestLoadingRetryDelay: 350,
    levelLoadingTimeOut: 4500,
    levelLoadingMaxRetry: 2,
    fragLoadingTimeOut: 5000,
    fragLoadingMaxRetry: 2,
    fragLoadingRetryDelay: 350,
    maxBufferLength: 15,
    maxMaxBufferLength: 30,
    backBufferLength: 10,
    liveSyncDurationCount: opts.isLive ? 3 : undefined,
    liveMaxLatencyDurationCount: opts.isLive ? 7 : undefined,
    nudgeMaxRetry: 4,
    startPosition: -1,
  };
}

export function pickBestAudioTrackId(tracks: readonly HlsAudioTrackOption[]): number {
  if (!Array.isArray(tracks) || tracks.length === 0) return 0;

  let bestId = tracks[0].id;
  let bestScore = Number.NEGATIVE_INFINITY;

  for (const tr of tracks) {
    const name = String(tr.name || '').toLowerCase();
    const lang = String(tr.lang || '').toLowerCase();
    const hay = `${name} ${lang}`;
    let score = 0;

    if (/\b(?:audio\s*desc|audiodesc|description|narrative|narration|\bad\b)\b/i.test(hay)) {
      score -= 1000;
    }
    if (/\b(?:castellano|espa[ñn]ol|spain|esp)\b/i.test(name) || /^(?:es|spa|esp|es-es)$/i.test(lang)) {
      score += 500;
    } else if (/^(?:ca|cat)$/i.test(lang) || /\bcatal[aà]\b/i.test(name)) {
      score += 200;
    } else if (/^(?:en|eng)$/i.test(lang)) {
      score += 100;
    }
    if (tr.default) {
      score += 10;
    }

    if (score > bestScore) {
      bestScore = score;
      bestId = tr.id;
    }
  }

  return bestId;
}

export class HlsEngineController {
  private hls: Hls | null = null;
  private video: HTMLVideoElement | null = null;
  private abortController: AbortController | null = null;
  private cleanupVideoListeners: (() => void) | null = null;

  public getInstance(): Hls | null {
    return this.hls;
  }

  public destroy(): void {
    if (this.abortController) {
      this.abortController.abort();
      this.abortController = null;
    }
    if (this.cleanupVideoListeners) {
      this.cleanupVideoListeners();
      this.cleanupVideoListeners = null;
    }
    if (this.hls) {
      try {
        this.hls.destroy();
      } catch {
        // ignore teardown errors
      }
      this.hls = null;
    }
    if (this.video) {
      try {
        this.video.pause();
        this.video.removeAttribute('src');
        this.video.load();
      } catch {
        // ignore detached media cleanup errors
      }
      this.video = null;
    }
  }

  public attach(
    video: HTMLVideoElement,
    rawUrl: string,
    opts: HlsAttachOptions
  ): { abortController: AbortController } {
    this.destroy();

    const abortController = new AbortController();
    this.abortController = abortController;
    this.video = video;

    const playableUrl = toBrowserPlayableUrl(rawUrl, opts.referer);
    const protocol = opts.protocol ?? detectStreamProtocol(playableUrl);
    const attachStartedAt = Date.now();
    let mediaRecoverAttempts = 0;
    let networkRecoverAttempts = 0;

    const onPlaying = () => {
      if (abortController.signal.aborted) return;
      clientCircuitBreaker.recordSuccess(playableUrl);
      ewmaStreamScorer.recordProbe(playableUrl, {
        ttfbMs: Math.max(15, Date.now() - attachStartedAt),
        ok: true,
      });
      opts.onPlaying?.();
    };
    const onWaiting = () => {
      if (abortController.signal.aborted) return;
      ewmaStreamScorer.recordProbe(playableUrl, {
        ttfbMs: Math.max(50, Date.now() - attachStartedAt),
        rebuffered: true,
        ok: true,
      });
      opts.onRebuffer?.();
    };
    const onNativeError = () => {
      if (abortController.signal.aborted) return;
      clientCircuitBreaker.recordFailure(playableUrl, 'video_element_error');
      opts.onFatalError?.('video_element_error');
    };

    video.addEventListener('playing', onPlaying);
    video.addEventListener('waiting', onWaiting);
    video.addEventListener('error', onNativeError);

    this.cleanupVideoListeners = () => {
      video.removeEventListener('playing', onPlaying);
      video.removeEventListener('waiting', onWaiting);
      video.removeEventListener('error', onNativeError);
    };

    const isDirectFile = protocol === 'direct_mp4' || /\.(?:mp4|webm|m4v|mov)(?:\?|$)/i.test(playableUrl);
    if (isDirectFile || !Hls.isSupported()) {
      video.src = playableUrl;
      if (!opts.isLive && opts.resumeTimeSec && opts.resumeTimeSec > 2) {
        try {
          video.currentTime = opts.resumeTimeSec;
        } catch {
          // ignore early seek rejection
        }
      }
      return { abortController };
    }

    const hlsConfig = buildBuiltInIptvHlsConfig({
      protocol,
      isLive: opts.isLive,
    });
    const hls = new Hls(hlsConfig);
    this.hls = hls;

    hls.on(Hls.Events.MANIFEST_PARSED, (_event, data) => {
      if (abortController.signal.aborted) return;
      const tracks: HlsAudioTrackOption[] = (data.audioTracks || []).map((t, idx) => ({
        id: typeof t.id === 'number' ? t.id : idx,
        name: t.name || t.lang || `Audio ${idx + 1}`,
        lang: t.lang,
        default: Boolean(t.default),
      }));
      if (tracks.length > 0) {
        const bestId = pickBestAudioTrackId(tracks);
        hls.audioTrack = bestId;
      }
      opts.onManifestReady?.({ audioTracks: tracks });
      if (!opts.isLive && opts.resumeTimeSec && opts.resumeTimeSec > 2) {
        try {
          video.currentTime = opts.resumeTimeSec;
        } catch {
          // ignore early seek rejection
        }
      }
    });

    hls.on(Hls.Events.ERROR, (_event, data) => {
      if (abortController.signal.aborted || !data.fatal) return;
      if (data.type === Hls.ErrorTypes.NETWORK_ERROR && networkRecoverAttempts < 2) {
        networkRecoverAttempts += 1;
        hls.startLoad();
        return;
      }
      if (data.type === Hls.ErrorTypes.MEDIA_ERROR && mediaRecoverAttempts < 2) {
        mediaRecoverAttempts += 1;
        hls.recoverMediaError();
        return;
      }
      clientCircuitBreaker.recordFailure(playableUrl, String(data.details || 'hls_fatal'));
      ewmaStreamScorer.recordProbe(playableUrl, {
        ttfbMs: Math.max(100, Date.now() - attachStartedAt),
        ok: false,
      });
      opts.onFatalError?.(String(data.details || 'hls_fatal'));
    });

    hls.loadSource(playableUrl);
    hls.attachMedia(video);

    return { abortController };
  }
}
