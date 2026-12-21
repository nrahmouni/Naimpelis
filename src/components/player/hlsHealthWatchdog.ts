import type { StreamTrack } from '../../types';
import { normalizeFailureTrackUrl } from '../../utils/playbackFailureState';

export function isAndroidChromeBrowser(uaRaw?: string): boolean {
  const ua =
    uaRaw ??
    (typeof navigator !== 'undefined' ? String(navigator.userAgent || '') : '');
  return /Android/i.test(ua) && /Chrome|CriOS|EdgA|SamsungBrowser/i.test(ua);
}

export interface FrameHealthCheckResult {
  corrupt: boolean;
  reason?: 'green_frame' | 'flat_grey';
}

/**
 * Samples a live HTMLVideoElement frame (16x9 downscaled canvas) to detect
 * solid H.264 decoder green screens (#005200) or uniform grey corrupt frames.
 * Fails open ({ corrupt: false }) if canvas pixel access is blocked by CORS.
 */
export function classifyLiveFramePixels(data: Uint8ClampedArray): FrameHealthCheckResult {
  const total = data.length / 4;
  if (!total) return { corrupt: false };
  let green = 0;
  let grey = 0;
  const colors = new Map<number, number>();
  for (let i = 0; i < data.length; i += 4) {
    const r = data[i], g = data[i + 1], b = data[i + 2];
    if (g >= 45 && g <= 155 && r <= 24 && b <= 24 && g >= Math.max(r,b) * 2.5) {
      green++;
      const bucket = g >> 4;
      colors.set(bucket, (colors.get(bucket) || 0) + 1);
    }
    if (Math.abs(r-g)<=3 && Math.abs(g-b)<=3 && r>=96 && r<=160) grey++;
  }
  // Strong decoder signature: most of the picture is dark green with
  // near-zero red/blue, concentrated in one or two adjacent color bins.
  let dominant = 0;
  for (const [bucket, count] of colors) dominant = Math.max(dominant, count + (colors.get(bucket+1)||0));
  if (green / total >= .70 && dominant / total >= .60) return {corrupt:true,reason:'green_frame'};
  if (grey / total >= .98) return {corrupt:true,reason:'flat_grey'};
  return {corrupt:false};
}

export function isRenderedFrameGreenOrCorrupt(
  video: HTMLVideoElement
): FrameHealthCheckResult {
  if (
    !video ||
    video.readyState < 2 ||
    video.videoWidth < 16 ||
    video.videoHeight < 16
  ) {
    return { corrupt: false };
  }

  try {
    const canvas = document.createElement('canvas');
    canvas.width = 16;
    canvas.height = 9;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return { corrupt: false };

    ctx.drawImage(video, 0, 0, 16, 9);
    const { data } = ctx.getImageData(0, 0, 16, 9);
    return classifyLiveFramePixels(data);
  } catch {
    return { corrupt: false };
  }
}

export function extractLiveProviderGroup(sourceUrl: string): string {
  const raw = String(sourceUrl || '').trim().toLowerCase();
  if (!raw) return '';
  const providerMatch = raw.match(/\/api\/providers\/live\/([^/?#]+)/);
  if (providerMatch?.[1]) {
    return `provider:${providerMatch[1]}`;
  }
  if (/\/api\/belix\/stream\//.test(raw)) {
    return 'provider:belix';
  }
  if (/\/api\/iptv\/live\//.test(raw)) {
    return 'provider:iptv';
  }
  if (/\/api\/dvb-live\//.test(raw)) {
    return 'provider:dvb-headend';
  }
  if (/\/api\/futbolvivo\/live\//.test(raw)) {
    return 'provider:futbolvivo';
  }
  try {
    const parsed = new URL(raw.startsWith('http') ? raw : `https://local.invalid${raw}`);
    if (parsed.hostname && parsed.hostname !== 'local.invalid') {
      return `host:${parsed.hostname}`;
    }
  } catch {
    // ignore malformed URLs
  }
  return '';
}

export function scoreBackupSatelliteTrack(
  track: StreamTrack,
  failedProviderGroups?: ReadonlySet<string>
): number {
  const url = String(track.sourceUrl || '').toLowerCase();
  const label = String(track.label || '').toLowerCase();
  const quality = String(track.quality || '').toLowerCase();
  const hay = `${quality} ${label} ${url}`;
  const isHevcOr4k = /\b(?:4k|uhd|2160|hevc|h\.?265|x265|raw)\b/i.test(hay);
  let score = 0;

  // Real-time server health status takes top priority so failover never wastes time on down/failed tracks
  const healthStatus = track.health?.status;
  const recentFailures = Math.max(track.health?.failCount ?? 0, track.health?.qoeFailures ?? 0);
  if (healthStatus === 'down') {
    score -= 280;
  } else if (healthStatus === 'degraded' || recentFailures > 0) {
    score -= 220;
  } else if (healthStatus === 'up' || healthStatus === 'healthy') {
    score += 115;
    const latency = track.health?.latencyMs;
    if (typeof latency === 'number' && latency > 0) {
      if (latency <= 900) score += 25;
      else if (latency >= 2500) score -= 35;
    }
  }

  // Repeated stalls are stronger evidence than a single fast manifest.
  score -= Math.min(180, (track.health?.qoeRebuffers || 0) * 45);

  // Prefer switching to a different upstream provider/host when the active provider just failed
  if (failedProviderGroups && failedProviderGroups.size > 0) {
    const group = extractLiveProviderGroup(track.sourceUrl);
    if (group && failedProviderGroups.has(group)) {
      score -= 180;
    }
  }

  const isFastNativeDvb =
    url.includes('90.163.85.113:8093') ||
    url.startsWith('/api/dvb-live') ||
    (track.resolverType === 'tdt_hls' && !url.startsWith('/api/providers/') && !url.startsWith('/api/belix/'));

  if (/\bdazn\b/.test(label)) score += 45;
  if (isFastNativeDvb) {
    score += healthStatus === 'up' || healthStatus === 'healthy' ? 135 : 85;
  } else if (/\/api\/providers\/live\/(?:vod-4k|shark-pro|octopus-tv|2m2h|dana-4k-pro|active-cdns|24tv)\//.test(url)) {
    score += healthStatus === 'degraded' || recentFailures > 0 ? 15 : 95;
  } else if (/\/api\/belix\/stream\//.test(url)) {
    score += 75;
  } else if (/^\/api\/(?:providers\/live|iptv\/live)\//.test(url)) {
    score += 55;
  }
  if (isHevcOr4k) {
    score -= 80;
  } else if (/1080p|fhd/.test(`${quality} ${label}`)) {
    score += 40;
  } else if (/720p|\bhd\b/.test(`${quality} ${label}`)) {
    score += 28;
  }
  if (/\.m3u8(\?|$)/.test(url)) score += 28;
  if (track.lang === 'ES') score += 20;
  if (/streamxhd|rojadirectv|footunder|tilinhd/.test(url)) score -= 35;

  return score;
}

export function pickBestCleanSatelliteTrackIndex(
  tracks: StreamTrack[],
  currentIndex: number,
  failedUrls: Set<string>,
  failedProviderGroups?: ReadonlySet<string>
): number {
  const candidates = tracks
    .map((track, idx) => ({
      track,
      idx,
      score: scoreBackupSatelliteTrack(track, failedProviderGroups),
    }))
    .filter(({ track, idx }) => {
      if (idx === currentIndex) return false;
      if (!track.sourceUrl) return false;
      if (failedUrls.has(track.sourceUrl)) return false;
      const normSource = normalizeFailureTrackUrl(track.sourceUrl);
      const normResolved = normalizeFailureTrackUrl(track.resolvedStreamUrl);
      if (normSource && failedUrls.has(normSource)) return false;
      if (normResolved && failedUrls.has(normResolved)) return false;
      if (track.resolverType === 'cloud_browser') return false;
      return true;
    })
    .sort((a, b) => b.score - a.score || a.idx - b.idx);

  return candidates.length > 0 ? candidates[0].idx : -1;
}

export type LiveHealthAction =
  | 'healthy'
  | 'recover_signal'
  | 'recover_media'
  | 'soft_reconnect'
  | 'switch_backup';

export interface LiveHealthEvaluation {
  action: LiveHealthAction;
  reason?: string;
  isStalled?: boolean;
  stallDurationMs?: number;
}

export function createLivePlaybackHealthMonitor(options: { continuityFirst?: boolean } = {}) {
  let prevTotalFrames = 0;
  let prevDroppedFrames = 0;
  let consecutiveDropSpikes = 0;
  let consecutiveCorruptFrames = 0;
  let lastRecoveryAt = 0;

  let lastObservedTime = -1;
  let stalledSinceMs = 0;
  let lastStallActionTier = 0;

  return {
    reset() {
      prevTotalFrames = 0;
      prevDroppedFrames = 0;
      consecutiveDropSpikes = 0;
      consecutiveCorruptFrames = 0;
      lastRecoveryAt = 0;
      lastObservedTime = -1;
      stalledSinceMs = 0;
      lastStallActionTier = 0;
    },
    check(video: HTMLVideoElement, nowMs = Date.now(), started = true, hasBackup = false): LiveHealthEvaluation {
      if (!started || !video || video.paused || video.seeking || (typeof document !== 'undefined' && document.visibilityState === 'hidden')) {
        lastObservedTime = -1;
        stalledSinceMs = 0;
        lastStallActionTier = 0;
        return { action: 'healthy', isStalled: false, stallDurationMs: 0 };
      }

      const curTime = Number(video.currentTime || 0);
      if (lastObservedTime < 0 || Math.abs(curTime - lastObservedTime) >= 0.04) {
        lastObservedTime = curTime;
        stalledSinceMs = nowMs;
        lastStallActionTier = 0;
      } else {
        if (stalledSinceMs === 0) {
          stalledSinceMs = nowMs;
        }
        const stallDurationMs = Math.max(0, nowMs - stalledSinceMs);
        const isBlackScreen = video.videoWidth === 0 || curTime === 0;

        // Escalate faster only when the decoder has run dry and another route exists.
        // A loaded frame or buffered data may still recover without losing continuity.
        // Past ranges often remain in MSE after the final fragment has played.
        const buffered = video.buffered;
        const dry = options.continuityFirst && hasBackup && video.readyState < 2 && buffered &&
          (buffered.length === 0 || buffered.end(buffered.length - 1) <= curTime + 0.05);
        // Never punish normal mobile buffering: gentle nudge at 6.5s, soft reconnect at 15s,
        // and only auto-switch backup if the stream NEVER rendered a frame (black screen startup failure).
        if (!options.continuityFirst && isBlackScreen && stallDurationMs >= 15_000 && lastStallActionTier < 3) {
          lastStallActionTier = 3;
          return {
            action: 'switch_backup',
            reason: 'live_stream_black_screen_timeout',
            isStalled: true,
            stallDurationMs,
          };
        }
        // For an already playing HLS session, allow transient origin/network
        // delays to settle before reconnecting. Escalate only if it never resumes.
        if (options.continuityFirst && stallDurationMs >= (dry ? 15_000 : 45_000) && lastStallActionTier < 3) {
          lastStallActionTier = 3;
          return {
            action: 'switch_backup',
            reason: 'live_stream_persistent_midstream_stall',
            isStalled: true,
            stallDurationMs,
          };
        }
        if (stallDurationMs >= (dry ? 8_000 : options.continuityFirst ? 25_000 : 15_000) && lastStallActionTier < 2) {
          lastStallActionTier = 2;
          return {
            action: 'soft_reconnect',
            reason: isBlackScreen ? 'live_stream_black_screen_reconnect' : 'live_stream_frozen_reconnect',
            isStalled: true,
            stallDurationMs,
          };
        }
        if (stallDurationMs >= (dry ? 4_000 : 6_500) && lastStallActionTier < 1) {
          lastStallActionTier = 1;
          return {
            action: 'recover_signal',
            reason: 'live_stream_frozen_nudge',
            isStalled: true,
            stallDurationMs,
          };
        }
      }

      if (video.readyState < 2) {
        return { action: 'healthy', isStalled: false, stallDurationMs: 0 };
      }

      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') {
        return { action: 'healthy', isStalled: false, stallDurationMs: 0 };
      }

      // Do not hijack a playing live stream based on heuristic frame pixel sampling or mobile frame drops
      // (football pitches, dark scenes, and mobile decoding bursts trigger false positives).
      void consecutiveCorruptFrames;
      void consecutiveDropSpikes;
      void lastRecoveryAt;
      void prevTotalFrames;
      void prevDroppedFrames;
      return { action: 'healthy', isStalled: false, stallDurationMs: 0 };
    },
  };
}

export function createVodPlaybackHealthMonitor() {
  return {
    reset() {
      // no-op: VOD playback never auto-switches servers on mobile stalls or dropped frames
    },
    recordBufferStall(_nowMs = Date.now()): boolean {
      return false;
    },
    checkDroppedFrames(_video: HTMLVideoElement): boolean {
      return false;
    },
  };
}
