/**
 * @module src/components/player/shakaPlaybackAdapter
 * @description Lazy-loaded Shaka Player engine (shaka-project/shaka-player) for MPEG-DASH (.mpd)
 * playback and LL-HLS/network failover fallback alongside hls.js.
 */

export interface ShakaAttachOptions {
  video: HTMLVideoElement;
  url: string;
  isLive: boolean;
  isTvClient?: boolean;
  ultraLowLatency?: boolean;
  onQualityLevels?: (levels: { index: number; height: number; bitrate?: number }[]) => void;
  onAudioTracks?: (tracks: { id: number; name: string; lang: string; default?: boolean }[]) => void;
  onReady?: () => void;
  onError?: (code: number, message: string) => void;
}

export interface ShakaPlaybackHandle {
  engine: 'shaka';
  destroy: () => Promise<void>;
  selectQualityHeight: (height: number | -1) => void;
}

export function isDashManifestUrl(rawUrl: string): boolean {
  const clean = String(rawUrl || '').trim().toLowerCase();
  if (!clean) return false;
  return /\.mpd(\?|#|$)/i.test(clean) || /[?&]format=dash\b/i.test(clean);
}

let polyfillsInstalled = false;

export async function attachShakaPlayer(
  opts: ShakaAttachOptions
): Promise<ShakaPlaybackHandle | null> {
  const mod = (await import('shaka-player')) as unknown as {
    default?: Record<string, any>;
    Player?: any;
    polyfill?: { installAll?: () => void };
  };
  const shaka: Record<string, any> = mod.default ?? mod;
  if (!shaka?.Player) return null;

  if (!polyfillsInstalled && shaka.polyfill?.installAll) {
    shaka.polyfill.installAll();
    polyfillsInstalled = true;
  }

  if (!shaka.Player.isBrowserSupported()) {
    return null;
  }

  let destroyed = false;
  const player = new shaka.Player();
  await player.attach(opts.video);
  if (destroyed) {
    await player.destroy().catch(() => {});
    return null;
  }

  player.configure({
    streaming: {
      lowLatencyMode: Boolean(opts.isLive && opts.ultraLowLatency),
      bufferingGoal: opts.isTvClient ? 10 : opts.ultraLowLatency ? 4 : 20,
      rebufferingGoal: opts.ultraLowLatency ? 1.2 : 2,
      bufferBehind: opts.isTvClient ? 8 : 30,
      segmentPrefetchLimit: opts.isTvClient ? 0 : 2,
      retryParameters: {
        maxAttempts: 4,
        baseDelay: 400,
        backoffFactor: 1.8,
        fuzzFactor: 0.3,
        timeout: 15_000,
      },
    },
    manifest: {
      retryParameters: {
        maxAttempts: 4,
        baseDelay: 350,
        backoffFactor: 1.8,
        fuzzFactor: 0.25,
        timeout: 12_000,
      },
    },
  });

  const onShakaError = (evt: Event) => {
    if (destroyed) return;
    const detail = (evt as CustomEvent<{ code?: number; message?: string }>).detail;
    opts.onError?.(Number(detail?.code ?? 0), String(detail?.message || 'shaka_stream_error'));
  };
  player.addEventListener('error', onShakaError);

  try {
    await player.load(opts.url);
    if (destroyed) return null;

    const variantTracks = player.getVariantTracks() || [];
    const byHeight = new Map<number, { index: number; height: number; bitrate?: number }>();
    variantTracks.forEach((tr, idx) => {
      const h = tr.height || 0;
      if (h <= 0) return;
      const prev = byHeight.get(h);
      if (!prev || (tr.bandwidth || 0) > (prev.bitrate || 0)) {
        byHeight.set(h, { index: idx, height: h, bitrate: tr.bandwidth });
      }
    });
    if (byHeight.size > 0) {
      opts.onQualityLevels?.(Array.from(byHeight.values()).sort((a, b) => b.height - a.height));
    }

    const langs = player.getAudioLanguagesAndRoles?.() || [];
    if (langs.length > 0) {
      opts.onAudioTracks?.(
        langs.map((item, idx) => ({
          id: idx,
          name: item.language ? item.language.toUpperCase() : `Audio ${idx + 1}`,
          lang: (item.language || '').toUpperCase(),
          default: idx === 0,
        }))
      );
    }

    opts.onReady?.();
  } catch (err) {
    const shakaErr = err as { code?: number; message?: string };
    opts.onError?.(Number(shakaErr?.code ?? 0), String(shakaErr?.message || 'shaka_load_failed'));
    await player.destroy().catch(() => {});
    return null;
  }

  return {
    engine: 'shaka',
    selectQualityHeight(height: number | -1) {
      if (destroyed) return;
      if (height === -1) {
        player.configure({ abr: { enabled: true } });
        return;
      }
      const match = player.getVariantTracks().find((tr) => tr.height === height);
      if (match) {
        player.configure({ abr: { enabled: false } });
        player.selectVariantTrack(match, true);
      }
    },
    async destroy() {
      if (destroyed) return;
      destroyed = true;
      try {
        player.removeEventListener('error', onShakaError);
        await player.destroy();
      } catch {
        // ignore teardown failure
      }
    },
  };
}
