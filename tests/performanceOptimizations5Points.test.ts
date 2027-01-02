import fs from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// El resolver ya no acepta hooks de test (resolveTrackHooks eliminado en la
// refactorización a waves): se mockea el extractor vidhide directamente.
const vidhideMocks = vi.hoisted(() => ({
  unpackVidhideToHls: vi.fn(),
  aborted: [] as string[],
}));
vi.mock('../server/extractors/vidhideEmbed69.ts', () => ({
  unpackVidhideToHls: vidhideMocks.unpackVidhideToHls,
}));

import {
  buildResolvedCatalogStreamResult,
  resolveOrderedCandidateTracks,
} from '../server/routes/streamExtractHelpers/catalogTrackResolver.ts';
import {
  canAttemptProvider,
  clearProviderCircuits,
  exportProviderCircuitBuckets,
  isProviderCircuitOpen,
  recordProviderOutcome,
} from '../server/services/providerCircuitBreaker.ts';
import {
  ChannelHealthMonitor,
} from '../server/services/channelHealthMonitor.ts';
import { PROBE_TIMEOUT_MS } from '../server/services/channelHealthProbe.ts';
import {
  clearFastLiveResolverCache,
  getLiveProbeConcurrencyStats,
  MAX_LIVE_PROBE_CONCURRENCY,
  raceFastLiveTracks,
  resetLiveProbeConcurrencyStats,
} from '../server/services/liveFastResolver.ts';

describe('5-Point Backend Performance & Stability Optimizations', () => {
  beforeEach(() => {
    clearProviderCircuits();
    clearFastLiveResolverCache();
    resetLiveProbeConcurrencyStats();
    vidhideMocks.unpackVidhideToHls.mockReset();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('1) catalogMediaExtractor races extraction with a timeout fallback and never blocks enrichment', () => {
    const src = fs.readFileSync(
      path.resolve(process.cwd(), 'server/routes/streamExtractHelpers/catalogMediaExtractor.ts'),
      'utf8'
    );
    // El guard anti-bloqueo ahora es withExtractTimeout (Promise.race con fallback),
    // tras eliminar el fastDirectReadyPromise prematuro en 09dd25ef.
    expect(src).toContain('withExtractTimeout');
    expect(src).toContain('Promise.race([');
    expect(src).not.toContain('setTimeout(resolve, 950)');
    expect(src).not.toContain('setTimeout(resolve, 1200)');
    expect(src).toContain('.catch(() => {})');
  });

  it('2) catalogTrackResolver resolves the first mirror that yields HLS and does not wait for slow losers', async () => {
    const startedAt = Date.now();

    vidhideMocks.unpackVidhideToHls.mockImplementation((url: string) => {
      if (url.includes('fast2.invalid')) {
        return new Promise((resolve) =>
          setTimeout(
            () =>
              resolve({
                rawM3u8: '#EXTM3U\n#EXTINF:6,\nseg.ts\n',
                proxyUrl: '/api/hls-proxy?url=https%3A%2F%2Fcdn.example%2Fok.m3u8',
              }),
            15
          )
        );
      }
      // Los lentos nunca resuelven dentro del budget del test.
      return new Promise(() => {});
    });

    const result = await resolveOrderedCandidateTracks({
      orderedTracks: [
        {
          id: 'slow-1',
          label: 'Slow Mirror 1',
          lang: 'ES',
          sourceUrl: 'https://slow1.invalid/embed',
          resolverType: 'vidhide_hls',
        },
        {
          id: 'fast-winner',
          label: 'Fast Mirror 2',
          lang: 'ES',
          sourceUrl: 'https://fast2.invalid/embed',
          resolverType: 'vidhide_hls',
        },
      ],
      getLangScore: () => 0,
      sourcePriority: () => 1,
      getTrackHealthScore: () => 100,
      isSandboxedFrame: false,
      directOnly: false,
      maxResolveBudgetMs: 2000,
    });

    const elapsedMs = Date.now() - startedAt;
    expect(elapsedMs).toBeLessThan(1500);
    expect(result?.primaryMode).toBe('hls');
    expect(result?.primaryStreamUrl).toContain('cdn.example');
    // El mirror rápido fue tentado; los lentos quedaron descartados por budget.
    const touched = vidhideMocks.unpackVidhideToHls.mock.calls.map((c) => String(c[0]));
    expect(touched).toContain('https://fast2.invalid/embed');
  });

  it('3) circuit breaker trips after 3 consecutive failures for 300s and transitions cleanly to half-open', () => {
    vi.useFakeTimers();
    const base = new Date('2026-11-26T12:00:00Z');
    vi.setSystemTime(base);

    const bucket = 'mirror.example.invalid';
    // 1er y 2do fallo: todavía closed (umbral = 3 consecutivos).
    recordProviderOutcome(bucket, false);
    recordProviderOutcome(bucket, false);
    expect(isProviderCircuitOpen(bucket)).toBe(false);
    expect(canAttemptProvider(bucket)).toBe(true);

    // 3er fallo: OPEN con cooldown base de 300s (5 min).
    recordProviderOutcome(bucket, false);
    expect(isProviderCircuitOpen(bucket)).toBe(true);
    expect(canAttemptProvider(bucket)).toBe(false);

    const state = exportProviderCircuitBuckets().find((b) => b.bucket === bucket);
    expect(state?.consecutiveFailures).toBeGreaterThanOrEqual(3);
    expect(state?.openUntil).toBe(base.getTime() + 300_000);

    // Tras el cooldown, el primer intento pasa a half-open con lease de 15s
    // (isProviderCircuitOpen consume el probe: transita open -> half_open).
    vi.setSystemTime(base.getTime() + 300_001);
    expect(isProviderCircuitOpen(bucket)).toBe(false);
    // Segundo intento inmediato: el lease sigue activo, no se permite otro probe.
    expect(canAttemptProvider(bucket)).toBe(false);

    // Un probe exitoso cierra el circuito de nuevo.
    recordProviderOutcome(bucket, true, 120);
    expect(isProviderCircuitOpen(bucket)).toBe(false);
    const closed = exportProviderCircuitBuckets().find((b) => b.bucket === bucket);
    expect(closed?.openUntil).toBe(0);
  });

  it('4) subtitles wait is capped at <= 350ms returning subtitles: [] on slow upstream without delaying startup', async () => {
    const start = Date.now();
    const result = await buildResolvedCatalogStreamResult({
      resolvedSelection: {
        primaryStreamUrl: '/api/hls-proxy?url=https%3A%2F%2Fcdn.example%2Fmaster.m3u8',
        primaryMode: 'hls',
        resolvedTrack: {
          id: 'es-1',
          label: 'Castellano FHD',
          lang: 'ES',
          sourceUrl: 'https://cdn.example/master.m3u8',
          resolverType: 'direct_hls',
        },
        validTracks: [
          {
            id: 'es-1',
            label: 'Castellano FHD',
            lang: 'ES',
            sourceUrl: 'https://cdn.example/master.m3u8',
            resolverType: 'direct_hls',
          },
        ],
      },
      preferLang: 'ES',
      titleHint: 'Pelicula Prueba',
      extractedMovidyCleanTitle: '',
      extractedGnulaCleanTitle: '',
      tmdbResolvedTitle: 'Pelicula Prueba',
      effectiveMediaType: 'movie',
      effectiveSeason: 1,
      effectiveEpisode: 1,
      vestSubtitles: [],
      clipboxSubtitles: [],
      ghostflixSubtitles: [],
      resolvedTmdbId: 12345,
      subtitlesPromise: new Promise((resolve) =>
        setTimeout(
          () =>
            resolve([
              { id: 'late-sub', lang: 'ES', label: 'Spanish', url: 'https://subs.invalid/late.vtt' },
            ]),
          2200
        )
      ),
    });

    const elapsed = Date.now() - start;
    expect(elapsed).toBeLessThan(500);
    // Sin subtítulos resueltos a tiempo el campo se omite (undefined), no [].
    expect(result.subtitles ?? []).toEqual([]);
    expect(result.streamUrl).toContain('cdn.example');
  });

  it('5) channel burst probing enforces max-10 live concurrency, 3s probe timeout, keepAlive agents, up priority and DVB transcode opt-out', async () => {
    // Timeout subido de 1.5s a 3s en c0607a51 (fiabilidad de probes DVB upstream).
    expect(PROBE_TIMEOUT_MS).toBe(3000);
    expect(MAX_LIVE_PROBE_CONCURRENCY).toBe(10);
    // Los keep-alive agents siguen en tlsFetch (no se exportan: se verifican en el source).
    const tlsSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'server/utils/tlsFetch.ts'),
      'utf8'
    );
    expect(tlsSrc).toContain('keepAlive: true');
    expect(tlsSrc).toContain('keepAliveMsecs: 15_000');

    // raceFastLiveTracks bounds live probe concurrency <= 10 across simultaneous burst calls and skips down tracks
    const monitor = new ChannelHealthMonitor();
    monitor.setTrackHealth('https://dead.invalid/1.m3u8', {
      status: 'down',
      latencyMs: 1500,
      failCount: 3,
      checkedAt: Date.now(),
    });

    let probeActive = 0;
    let probePeak = 0;
    const burstCalls = Array.from({ length: 12 }, (_, idx) =>
      raceFastLiveTracks(
        [
          {
            id: `dead-${idx}`,
            label: 'Dead Mirror',
            lang: 'ES',
            sourceUrl: 'https://dead.invalid/1.m3u8',
            health: { status: 'down', latencyMs: 1500 },
          },
          {
            id: `up-${idx}`,
            label: 'Healthy UP Mirror',
            lang: 'ES',
            sourceUrl: `https://healthy-${idx}.invalid/live.m3u8`,
            health: { status: 'up', latencyMs: 45 },
          },
          {
            id: `backup-${idx}`,
            label: 'Backup Mirror',
            lang: 'ES',
            sourceUrl: `https://backup-${idx}.invalid/live.m3u8`,
          },
        ],
        {
          channelId: `burst-ch-${idx}`,
          timeoutMs: 2500,
          hedgeDelayMs: 0,
          hedgeSecondaryDelayMs: 0,
          probeImpl: async (track, probeOpts) => {
            expect(probeOpts.timeoutMs).toBeLessThanOrEqual(3000);
            probeActive += 1;
            probePeak = Math.max(probePeak, probeActive);
            await new Promise((r) => setTimeout(r, 20));
            probeActive -= 1;
            return {
              ok: track.id?.startsWith('up-'),
              streamUrl: track.sourceUrl,
              mode: 'hls',
              latencyMs: 20,
            };
          },
        }
      )
    );

    const outcomes = await Promise.all(burstCalls);
    expect(probePeak).toBeLessThanOrEqual(10);
    await new Promise((r) => setTimeout(r, 40));
    expect(getLiveProbeConcurrencyStats().active).toBe(0);
    for (const out of outcomes) {
      expect(out.ok).toBe(true);
      expect(out.winningTrack?.id).toMatch(/^up-/);
    }

    // Verify xtreamMultiProviderService honors allowDvbTranscode opt-out (renombrado
    // desde allowTranscodeFallback en 4a11da10) y usa el manifest resuelto sin transcode forzado.
    const multiSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'server/services/providers/xtreamMultiProviderService.ts'),
      'utf8'
    );
    expect(multiSrc).toContain('const allowDvbTranscode = options?.allowDvbTranscode !== false;');
    expect(multiSrc).toContain('const forceTranscode = Boolean(options?.forceTranscode);');
  });

  it('6) gnulahd web_embed uses HEAD redirect check and embed proxy rejects binary payloads with 415', async () => {
    const { verifyWebEmbedCandidateAlive } = await import(
      '../server/services/streamExtractFallback.ts'
    );
    // verifyWebEmbedCandidateAlive ya no descarga el body: para gnulahd hace un
    // HEAD y rechaza solo si redirige a aviso.mp4 (el guard de binario vive en
    // /api/embed-proxy, no en el verificador de canditados).
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({
        ok: true,
        status: 200,
        url: 'https://player.gnulahd.nu/embed/hope-lat',
        headers: { get: (k: string) => (k.toLowerCase() === 'location' ? '/aviso.mp4' : null) },
      }))
    );

    const blocked = await verifyWebEmbedCandidateAlive(
      {
        id: 'gnula-embed-1-lat-2',
        label: 'Español Latino · GnulaHD (Servidor 2)',
        lang: 'LAT',
        sourceUrl: 'https://player.gnulahd.nu/embed/hope-lat',
        resolverType: 'web_embed',
      },
      'https://player.gnulahd.nu/embed/hope-lat'
    );
    expect(blocked).toBe(false);

    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({
        ok: true,
        status: 200,
        url: 'https://player.gnulahd.nu/embed/hope-lat',
        headers: { get: () => null },
      }))
    );
    const alive = await verifyWebEmbedCandidateAlive(
      {
        id: 'gnula-embed-1-lat-2',
        label: 'Español Latino · GnulaHD (Servidor 2)',
        lang: 'LAT',
        sourceUrl: 'https://player.gnulahd.nu/embed/hope-lat',
        resolverType: 'web_embed',
      },
      'https://player.gnulahd.nu/embed/hope-lat'
    );
    expect(alive).toBe(true);
    vi.unstubAllGlobals();

    const embedProxySrc = fs.readFileSync(
      path.resolve(process.cwd(), 'server/routes/proxies/embedProxyRoutes.ts'),
      'utf8'
    );
    expect(embedProxySrc).toContain('rejectedAsBinary');
    expect(embedProxySrc).toContain("res.status(415)");

    const embedStageSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/components/player/EmbedStagePanel.tsx'),
      'utf8'
    );
    // El banner de embed-rescue existe y se descarta por URL (se volvió en 717f1199).
    expect(embedStageSrc).toContain('embedRescueDismissedUrl !== videoState.url');
  });
});
