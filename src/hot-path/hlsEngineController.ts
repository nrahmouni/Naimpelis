import Hls, { type HlsConfig } from 'hls.js';
import type { IptvProtocolKind } from '../core';
import { hotMemoryStore } from './hotMemoryStore';

export interface HlsAudioTrackOption {
  readonly id: number;
  readonly name: string;
  readonly lang: string;
  readonly default?: boolean;
}

export interface HlsQualityOption {
  readonly index: number;
  readonly height: number;
  readonly bitrate?: number;
}

/**
 * Classifies stream transport protocol so the built-in Fast IPTV Player
 * tunes buffer sizes, live sync edge, and recovery timers automatically.
 */
export function detectStreamProtocol(rawUrl: string): IptvProtocolKind {
  const u = String(rawUrl || '').toLowerCase();
  if (!u) return 'hls_vod';
  if (/\/api\/belix\/stream\//i.test(u) || /\/xtream\//i.test(u) || /[?&](?:iptv|xtream)=1/i.test(u)) {
    return 'belix_xtream';
  }
  if (/\/api\/dvb-live\//i.test(u)) {
    return 'dvb_live';
  }
  if (/\/api\/(?:iptv|hls-proxy|tdt|rbtv)\b/i.test(u) || /:\d{2,5}\/.*\.m3u8?/i.test(u)) {
    return 'iptv_direct';
  }
  if (/\.(?:mp4|m4v|mkv|webm|avi)(?:$|[?#])/i.test(u) || /\/api\/providers\/(?:vod|series-stream)\//i.test(u)) {
    return 'direct_mp4';
  }
  return 'hls_vod';
}

export function isLowLatencyIptvProtocol(protocol: IptvProtocolKind): boolean {
  return (
    protocol === 'iptv_direct' ||
    protocol === 'belix_xtream' ||
    protocol === 'dvb_live'
  );
}

/**
 * Selects best audible broadcast track while avoiding Audio Description (AD / visual_impaired)
 * and preferring Spanish / Castilian stereo tracks first.
 */
export function pickBestAudioTrackId(tracks: readonly HlsAudioTrackOption[]): number | null {
  if (!tracks || tracks.length <= 1) return null;

  const scoreTrack = (t: HlsAudioTrackOption, idx: number): number => {
    const combined = `${t.name} ${t.lang}`.toLowerCase();
    const isAudioDescription =
      /\b(ad|vis|nar|qad|audiodesc|audio[\s_-]*desc|visual[\s_-]*impair|blind)\b/i.test(combined);
    const isSpanish = /\b(es|spa|esp|castellano|español|espanol|qaa)\b/i.test(combined);
    const isUndetermined = /\b(und|mul|audio\s*1)\b/i.test(combined);

    let score = 0;
    if (isAudioDescription) score -= 100;
    if (isSpanish) score += 40;
    else if (isUndetermined) score += 10;
    if (t.default && !isAudioDescription) score += 5;
    score -= idx * 0.01;
    return score;
  };

  let bestId = tracks[0].id;
  let bestScore = scoreTrack(tracks[0], 0);
  for (let i = 1; i < tracks.length; i++) {
    const s = scoreTrack(tracks[i], i);
    if (s > bestScore) {
      bestScore = s;
      bestId = tracks[i].id;
    }
  }
  return bestId;
}

export function buildBuiltInIptvHlsConfig(opts: {
  protocol: IptvProtocolKind;
  isLive: boolean;
  resumeTimeSec?: number;
  isSmartTvUa?: boolean;
}): Partial<HlsConfig> {
  const fastIptv = isLowLatencyIptvProtocol(opts.protocol);
  const startPosition =
    !opts.isLive && opts.resumeTimeSec && opts.resumeTimeSec > 3
      ? Math.floor(opts.resumeTimeSec)
      : -1;

  return {
    enableWorker: !opts.isSmartTvUa,
    lowLatencyMode: fastIptv && opts.isLive,
    startFragPrefetch: true,
    startPosition,
    liveSyncDurationCount: opts.isLive ? (fastIptv ? 1 : 2) : 3,
    liveMaxLatencyDurationCount: fastIptv ? 5 : 7,
    maxLiveSyncPlaybackRate: fastIptv ? 1.05 : 1,
    backBufferLength: fastIptv ? 12 : 20,
    maxBufferLength: fastIptv ? 22 : 35,
    maxMaxBufferLength: fastIptv ? 45 : 75,
    maxBufferHole: opts.isLive ? (fastIptv ? 0.2 : 0.3) : 0.5,
    maxFragLookUpTolerance: 0.25,
    highBufferWatchdogPeriod: 2,
    nudgeOffset: opts.isLive ? 0.05 : 0.1,
    nudgeMaxRetry: opts.isLive ? 8 : 10,
    stretchShortVideoTrack: !opts.isLive,
    maxAudioFramesDrift: opts.isLive ? 3 : 4,
    abrEwmaDefaultEstimate: fastIptv ? 8_500_000 : 7_500_000,
    manifestLoadingTimeOut: fastIptv ? 7500 : 12000,
    manifestLoadingMaxRetry: fastIptv ? 4 : 6,
    manifestLoadingRetryDelay: 180,
    levelLoadingTimeOut: fastIptv ? 9000 : 11000,
    levelLoadingMaxRetry: 5,
    levelLoadingRetryDelay: 180,
    fragLoadingTimeOut: fastIptv ? 11000 : 15000,
    fragLoadingMaxRetry: 6,
    fragLoadingRetryDelay: 200,
  };
}

/**
 * Background zero-block IPTV manifest pre-warmer so instant zapping finds hot manifests in RAM.
 */
export function prewarmIptvManifest(streamUrl: string, signal?: AbortSignal): void {
  if (!streamUrl || typeof fetch !== 'function') return;
  if (hotMemoryStore.getPrewarmedManifest(streamUrl)) return;
  if (!/\.m3u8|\/api\/(?:belix\/stream|hls-proxy|dvb-live)/i.test(streamUrl)) return;

  fetch(streamUrl, {
    method: 'GET',
    signal: signal ?? (typeof AbortSignal.timeout === 'function' ? AbortSignal.timeout(4000) : undefined),
  })
    .then((res) => {
      if (res.ok) {
        hotMemoryStore.cachePrewarmedManifest(streamUrl, res.url || streamUrl, 35_000);
      }
      return res.body?.cancel?.();
    })
    .catch(() => {
      // silent prewarm
    });
}

export class HlsEngineController {
  private hls: Hls | null = null;
  private video: HTMLVideoElement | null = null;
  private cleanupFns: Array<() => void> = [];

  public attachHls(
    video: HTMLVideoElement,
    streamUrl: string,
    opts: { isLive: boolean; resumeTimeSec?: number; isSmartTvUa?: boolean }
  ): Hls | null {
    this.destroy();
    if (!Hls.isSupported()) return null;

    this.video = video;
    const protocol = detectStreamProtocol(streamUrl);
    const config = buildBuiltInIptvHlsConfig({
      protocol,
      isLive: opts.isLive,
      resumeTimeSec: opts.resumeTimeSec,
      isSmartTvUa: opts.isSmartTvUa,
    });

    const instance = new Hls(config);
    this.hls = instance;
    instance.loadSource(streamUrl);
    instance.attachMedia(video);
    return instance;
  }

  public registerCleanup(fn: () => void): void {
    this.cleanupFns.push(fn);
  }

  public getInstance(): Hls | null {
    return this.hls;
  }

  public destroy(): void {
    for (const fn of this.cleanupFns) {
      try {
        fn();
      } catch {
        // ignore listener cleanup error
      }
    }
    this.cleanupFns = [];

    if (this.hls) {
      try {
        this.hls.destroy();
      } catch {
        // ignore Hls teardown errors
      }
      this.hls = null;
    }

    if (this.video) {
      try {
        this.video.pause();
        this.video.removeAttribute('src');
        this.video.load();
      } catch {
        // ignore DOM media teardown error
      }
      this.video = null;
    }
  }
}
