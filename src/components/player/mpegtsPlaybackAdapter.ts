/**
 * @module src/components/player/mpegtsPlaybackAdapter
 * @description Lazy-loaded HTML5 MPEG-TS (.ts) & HTTP-FLV (.flv) live streaming engine
 * powered by `mpegts.js` (xqq/mpegts.js) with Web Worker transmuxing and live latency chasing.
 */

export interface MpegTsAttachOptions {
  video: HTMLVideoElement;
  url: string;
  isLive: boolean;
  isTvClient?: boolean;
  ultraLowLatency?: boolean;
  onReady?: () => void;
  onError?: (errorType: string, errorDetail: string) => void;
}

export interface MpegTsPlaybackHandle {
  engine: 'mpegts';
  destroy: () => void;
  reload: () => void;
}

/**
 * Detects raw MPEG-TS or HTTP-FLV live streams (common on Xtream/IPTV portals)
 * that cannot be played natively by hls.js without server remuxing.
 */
export function isMpegTsOrFlvStreamUrl(rawUrl: string): { match: boolean; type: 'mpegts' | 'flv' } {
  const clean = String(rawUrl || '').trim();
  if (!clean) return { match: false, type: 'mpegts' };
  const lower = clean.toLowerCase();
  if (/\.m3u8(\?|#|$)/i.test(lower) || /\.mpd(\?|#|$)/i.test(lower)) {
    return { match: false, type: 'mpegts' };
  }
  if (/\.flv(\?|#|$)/i.test(lower) || /[?&]format=flv\b/i.test(lower)) {
    return { match: true, type: 'flv' };
  }
  if (
    /\.ts(\?|#|$)/i.test(lower) ||
    /[?&](?:format|type)=m?pegts\b/i.test(lower) ||
    /\/live\/[^/]+\/[^/]+\/\d+\.ts\b/i.test(lower)
  ) {
    return { match: true, type: 'mpegts' };
  }
  return { match: false, type: 'mpegts' };
}

export async function attachMpegTsPlayer(
  opts: MpegTsAttachOptions
): Promise<MpegTsPlaybackHandle | null> {
  const detection = isMpegTsOrFlvStreamUrl(opts.url);
  if (!detection.match) return null;

  const mod = (await import('mpegts.js')) as { default?: typeof import('mpegts.js') } & typeof import('mpegts.js');
  const mpegts = (mod.default ?? mod) as {
    isSupported: () => boolean;
    createPlayer: (mediaDataSource: Record<string, unknown>, config?: Record<string, unknown>) => any;
    Events: { MEDIA_INFO: string; ERROR: string };
  };
  if (!mpegts || typeof mpegts.isSupported !== 'function' || !mpegts.isSupported()) {
    return null;
  }

  let destroyed = false;
  const player = mpegts.createPlayer(
    {
      type: detection.type,
      isLive: opts.isLive,
      url: opts.url,
      cors: true,
    },
    {
      enableWorker: !opts.isTvClient,
      enableStashBuffer: !opts.ultraLowLatency,
      stashInitialSize: opts.ultraLowLatency ? 128 : 384,
      liveBufferLatencyChasing: opts.isLive,
      liveBufferLatencyMaxLatency: opts.ultraLowLatency ? 1.8 : 3.2,
      liveBufferLatencyMinRemain: opts.ultraLowLatency ? 0.35 : 0.7,
      autoCleanupSourceBuffer: true,
      autoCleanupMaxBackwardDuration: opts.isTvClient ? 12 : 30,
      autoCleanupMinBackwardDuration: opts.isTvClient ? 6 : 15,
      fixAudioTimestampGap: true,
    }
  );

  player.attachMediaElement(opts.video);

  const onMediaInfo = () => {
    if (!destroyed) opts.onReady?.();
  };
  const onError = (errType: string, errDetail: string) => {
    if (!destroyed) opts.onError?.(String(errType || 'NETWORK_ERROR'), String(errDetail || 'mpegts_error'));
  };

  player.on(mpegts.Events.MEDIA_INFO, onMediaInfo);
  player.on(mpegts.Events.ERROR, onError);

  player.load();
  const playRes = player.play();
  if (playRes && typeof (playRes as Promise<void>).catch === 'function') {
    (playRes as Promise<void>).catch(() => {});
  }

  return {
    engine: 'mpegts',
    reload() {
      if (destroyed) return;
      try {
        player.unload();
        player.load();
        const p = player.play();
        if (p && typeof (p as Promise<void>).catch === 'function') {
          (p as Promise<void>).catch(() => {});
        }
      } catch {
        // ignore reload failure
      }
    },
    destroy() {
      if (destroyed) return;
      destroyed = true;
      try {
        player.off(mpegts.Events.MEDIA_INFO, onMediaInfo);
        player.off(mpegts.Events.ERROR, onError);
        player.pause();
        player.unload();
        player.detachMediaElement();
        player.destroy();
      } catch {
        // ignore teardown error
      }
    },
  };
}
