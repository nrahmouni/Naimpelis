import type { StreamTrack } from '../../types';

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
    const totalPixels = data.length / 4;
    if (totalPixels === 0) return { corrupt: false };

    const quantizedColors = new Set<string>();
    let greenPixels = 0;
    let uniformGreyPixels = 0;

    for (let i = 0; i < data.length; i += 4) {
      const r = data[i];
      const g = data[i + 1];
      const b = data[i + 2];
      quantizedColors.add(`${r >> 4}-${g >> 4}-${b >> 4}`);

      // Classic FFmpeg/H.264 #005200 (0,82,0) & YUV-zero green screen
      if (g >= 55 && r <= 28 && b <= 28 && g >= Math.max(r, b) * 2) {
        greenPixels += 1;
      }

      if (Math.abs(r - g) <= 6 && Math.abs(g - b) <= 6 && r >= 96 && r <= 160) {
        uniformGreyPixels += 1;
      }
    }

    if (greenPixels / totalPixels >= 0.45) {
      return { corrupt: true, reason: 'green_frame' };
    }
    if (quantizedColors.size <= 3 && uniformGreyPixels / totalPixels >= 0.7) {
      return { corrupt: true, reason: 'flat_grey' };
    }
    return { corrupt: false };
  } catch {
    return { corrupt: false };
  }
}

export function scoreBackupSatelliteTrack(track: StreamTrack): number {
  const url = String(track.sourceUrl || '').toLowerCase();
  const label = String(track.label || '').toLowerCase();
  const quality = String(track.quality || '').toLowerCase();
  const hay = `${quality} ${label} ${url}`;
  const isHevcOr4k = /\b(?:4k|uhd|2160|hevc|h\.?265|x265|raw)\b/i.test(hay);
  let score = 0;

  if (/\bdazn\b/.test(label)) score += 45;
  if (/\/api\/providers\/live\/(?:ultra-vip|vod-4k|shark-pro|octopus-tv)\//.test(url)) {
    score += 110;
  } else if (/\/api\/providers\/live\/sult-vo\//.test(url)) {
    score += 25;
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
  failedUrls: Set<string>
): number {
  const candidates = tracks
    .map((track, idx) => ({ track, idx, score: scoreBackupSatelliteTrack(track) }))
    .filter(({ track, idx }) => {
      if (idx === currentIndex) return false;
      if (!track.sourceUrl) return false;
      if (failedUrls.has(track.sourceUrl)) return false;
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
  silent?: boolean;
}

/**
 * Rune Stream Quiet Watchdog helper: gently nudges an HTMLVideoElement toward
 * the live buffer edge without triggering visible error banners or modals.
 */
export function nudgeLiveBufferEdgeQuietly(video: HTMLVideoElement): boolean {
  if (!video || video.paused || !video.buffered || video.buffered.length === 0) {
    return false;
  }
  try {
    const liveEdge = video.buffered.end(video.buffered.length - 1);
    const gap = liveEdge - video.currentTime;
    if (Number.isFinite(liveEdge) && gap > 0.35 && gap < 18) {
      video.currentTime = Math.max(video.currentTime + 0.18, liveEdge - 0.55);
      return true;
    }
  } catch {
    // ignore seek exceptions during live manifest transitions
  }
  return false;
}

export function createLivePlaybackHealthMonitor() {
  let prevTotalFrames = 0;
  let prevDroppedFrames = 0;
  let consecutiveDropSpikes = 0;
  let consecutiveCorruptFrames = 0;
  let lastRecoveryAt = 0;

  let lastObservedTime = -1;
  let stalledSinceMs = 0;
  let lastStallActionTier = 0;
  let silentAudioSinceMs = 0;
  let lastQuietNudgeAt = 0;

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
      silentAudioSinceMs = 0;
      lastQuietNudgeAt = 0;
    },
    check(
      video: HTMLVideoElement,
      nowMs = Date.now(),
      audioRms?: number
    ): LiveHealthEvaluation {
      if (!video || video.paused) {
        stalledSinceMs = 0;
        lastStallActionTier = 0;
        silentAudioSinceMs = 0;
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

        // Allow soft_reconnect first at 6.5s and only trigger backup failover after >=10.5s stalled
        if (isBlackScreen && stallDurationMs >= 10_500 && lastStallActionTier < 3) {
          lastStallActionTier = 3;
          return {
            action: 'switch_backup',
            reason: 'live_stream_black_screen_timeout',
            isStalled: true,
            stallDurationMs,
            silent: true,
          };
        }
        if (stallDurationMs >= 11_500 && lastStallActionTier < 3) {
          lastStallActionTier = 3;
          return {
            action: 'switch_backup',
            reason: 'live_stream_stalled_timeout',
            isStalled: true,
            stallDurationMs,
            silent: true,
          };
        }
        if (stallDurationMs >= 6_500 && lastStallActionTier < 2) {
          lastStallActionTier = 2;
          return {
            action: 'soft_reconnect',
            reason: isBlackScreen ? 'live_stream_black_screen_reconnect' : 'live_stream_frozen_reconnect',
            isStalled: true,
            stallDurationMs,
            silent: true,
          };
        }
        if (stallDurationMs >= 2_500 && lastStallActionTier < 1) {
          lastStallActionTier = 1;
          if (nowMs - lastQuietNudgeAt > 4_000) {
            lastQuietNudgeAt = nowMs;
            nudgeLiveBufferEdgeQuietly(video);
          }
          return {
            action: 'recover_signal',
            reason: 'live_stream_frozen_nudge',
            isStalled: true,
            stallDurationMs,
            silent: true,
          };
        }
        if (stallDurationMs >= 1500) {
          return {
            action: 'healthy',
            isStalled: true,
            stallDurationMs,
            silent: true,
          };
        }
      }

      if (video.readyState < 2) {
        return { action: 'healthy', isStalled: false, stallDurationMs: 0 };
      }

      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') {
        return { action: 'healthy', isStalled: false, stallDurationMs: 0 };
      }

      // Rune Quiet Audio Silence Watchdog (triggers only when RMS telemetry is supplied)
      if (
        typeof audioRms === 'number' &&
        Number.isFinite(audioRms) &&
        !video.muted &&
        video.volume > 0.05
      ) {
        if (audioRms < 0.0008) {
          if (silentAudioSinceMs === 0) silentAudioSinceMs = nowMs;
          const silentDuration = nowMs - silentAudioSinceMs;
          if (silentDuration >= 13_500 && nowMs - lastRecoveryAt > 25_000) {
            lastRecoveryAt = nowMs;
            silentAudioSinceMs = 0;
            return {
              action: 'soft_reconnect',
              reason: 'rune_quiet_audio_failover',
              isStalled: false,
              stallDurationMs: silentDuration,
              silent: true,
            };
          }
          if (silentDuration >= 8_500 && nowMs - lastQuietNudgeAt > 8_000) {
            lastQuietNudgeAt = nowMs;
            nudgeLiveBufferEdgeQuietly(video);
            return {
              action: 'recover_signal',
              reason: 'rune_quiet_audio_silence',
              isStalled: false,
              stallDurationMs: silentDuration,
              silent: true,
            };
          }
        } else {
          silentAudioSinceMs = 0;
        }
      }

      const frameCheck = isRenderedFrameGreenOrCorrupt(video);
      if (frameCheck.corrupt) {
        consecutiveCorruptFrames += 1;
      } else {
        consecutiveCorruptFrames = 0;
      }

      const quality =
        typeof video.getVideoPlaybackQuality === 'function'
          ? video.getVideoPlaybackQuality()
          : null;
      if (quality) {
        const total = Number(quality.totalVideoFrames || 0);
        const dropped = Number(quality.droppedVideoFrames || 0);
        if (total < prevTotalFrames || dropped < prevDroppedFrames) {
          prevTotalFrames = total;
          prevDroppedFrames = dropped;
          consecutiveDropSpikes = 0;
        } else {
          const deltaTotal = total - prevTotalFrames;
          const deltaDropped = dropped - prevDroppedFrames;
          prevTotalFrames = total;
          prevDroppedFrames = dropped;

          if (deltaTotal >= 55 && deltaDropped / deltaTotal >= 0.6) {
            consecutiveDropSpikes += 1;
          } else {
            consecutiveDropSpikes = 0;
          }
        }
      }

      const isReallyStalled = stalledSinceMs > 0 && nowMs - stalledSinceMs >= 8000;
      const reason =
        consecutiveCorruptFrames >= 5
          ? frameCheck.reason || 'corrupt_frame'
          : isReallyStalled && consecutiveDropSpikes >= 8
            ? 'dropped_frame_burst'
            : '';

      if (!reason) {
        return { action: 'healthy', isStalled: false, stallDurationMs: 0 };
      }

      consecutiveCorruptFrames = 0;
      consecutiveDropSpikes = 0;

      if (lastRecoveryAt === 0 || nowMs - lastRecoveryAt > 35_000) {
        lastRecoveryAt = nowMs;
        return { action: 'recover_media', reason, isStalled: true, silent: true };
      }
      return { action: 'switch_backup', reason, isStalled: true, silent: true };
    },
  };
}

export function createVodPlaybackHealthMonitor() {
  const shortStallTimestamps: number[] = [];
  let prevTotalFrames = 0;
  let prevDroppedFrames = 0;
  let highDropWindows = 0;

  return {
    reset() {
      shortStallTimestamps.length = 0;
      prevTotalFrames = 0;
      prevDroppedFrames = 0;
      highDropWindows = 0;
    },
    recordBufferStall(nowMs = Date.now()): boolean {
      shortStallTimestamps.push(nowMs);
      while (shortStallTimestamps.length > 0 && nowMs - shortStallTimestamps[0] > 20_000) {
        shortStallTimestamps.shift();
      }
      return shortStallTimestamps.length >= 2;
    },
    checkDroppedFrames(video: HTMLVideoElement): boolean {
      if (!video || video.paused || video.readyState < 2) return false;
      const quality =
        typeof video.getVideoPlaybackQuality === 'function'
          ? video.getVideoPlaybackQuality()
          : null;
      if (!quality) return false;
      const total = Number(quality.totalVideoFrames || 0);
      const dropped = Number(quality.droppedVideoFrames || 0);
      if (total < prevTotalFrames || dropped < prevDroppedFrames) {
        prevTotalFrames = total;
        prevDroppedFrames = dropped;
        highDropWindows = 0;
        return false;
      }
      const deltaTotal = total - prevTotalFrames;
      const deltaDropped = dropped - prevDroppedFrames;
      prevTotalFrames = total;
      prevDroppedFrames = dropped;
      if (deltaTotal >= 25 && deltaDropped / deltaTotal >= 0.15) {
        highDropWindows += 1;
      } else {
        highDropWindows = 0;
      }
      return highDropWindows >= 2;
    },
  };
}
