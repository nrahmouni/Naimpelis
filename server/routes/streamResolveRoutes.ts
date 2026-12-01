/**
 * @module server/routes/streamResolveRoutes
 * @description Fast live stream resolution & background prewarming endpoints:
 * - POST & GET /api/stream/resolve: returns cached or hedged-race winning HLS/direct/embed stream
 *   with strict >= 4 distinct provider diversity and DeviceProfile filtering.
 * - POST /api/live/prewarm: immediately responds 202 Accepted and prewarms candidate live tracks.
 */
import type express from 'express';
import {
  detectClientPlatform,
  providerCircuitRegistry,
  selectDiverseLiveTracks,
  type OrchestratorTrackLike,
} from '../services/liveSignalOrchestrator.ts';
import {
  raceFastLiveTracks,
  type FastLiveTrackCandidate,
} from '../services/liveFastResolver.ts';

interface StreamResolveRouteDeps {
  getPublicOrigin: (req: express.Request) => string;
}

function normalizeCandidateTracks(rawTracks: unknown): FastLiveTrackCandidate[] {
  if (!Array.isArray(rawTracks)) return [];
  const out: FastLiveTrackCandidate[] = [];
  for (let i = 0; i < rawTracks.length; i += 1) {
    const item = rawTracks[i] as Record<string, unknown> | null;
    if (!item || typeof item !== 'object') continue;
    const sourceUrl = String(item.sourceUrl || '').trim();
    if (!sourceUrl) continue;
    const rawHealth = item.health && typeof item.health === 'object'
      ? (item.health as Record<string, unknown>)
      : undefined;
    out.push({
      id: typeof item.id === 'string' ? item.id : `cand-${i}`,
      label: typeof item.label === 'string' ? item.label : `Señal ${i + 1}`,
      lang: typeof item.lang === 'string' ? item.lang : 'ES',
      quality: typeof item.quality === 'string' ? item.quality : undefined,
      providerId: typeof item.providerId === 'string' ? item.providerId : undefined,
      providerName: typeof item.providerName === 'string' ? item.providerName : undefined,
      sourceUrl,
      referer: typeof item.referer === 'string' ? item.referer : undefined,
      resolverType: typeof item.resolverType === 'string' ? item.resolverType : 'tdt_hls',
      resolvedStreamUrl:
        typeof item.resolvedStreamUrl === 'string' ? item.resolvedStreamUrl : undefined,
      health: rawHealth
        ? {
            status: typeof rawHealth.status === 'string' ? rawHealth.status : undefined,
            latencyMs: typeof rawHealth.latencyMs === 'number' ? rawHealth.latencyMs : undefined,
          }
        : undefined,
    });
  }
  return out;
}

export function registerStreamResolveRoutes(
  app: express.Express,
  deps: StreamResolveRouteDeps
): void {
  const handleResolve = async (req: express.Request, res: express.Response) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, max-age=0');
    const body = (req.method === 'GET' ? req.query : req.body) as Record<string, unknown> | undefined;
    const channelId = typeof body?.channelId === 'string' ? body.channelId.trim() : undefined;
    const titleHint = typeof body?.title === 'string' ? body.title.trim() : undefined;
    const preferLang = typeof body?.preferLang === 'string' ? body.preferLang.trim() : 'ES';
    const preferQualityFirst =
      body?.preferQualityFirst === true || body?.preferQualityFirst === 'true';
    const competition = typeof body?.competition === 'string' ? body.competition.trim() : undefined;
    const broadcasters = Array.isArray(body?.broadcasters)
      ? body.broadcasters.map((b) => String(b || '').trim()).filter(Boolean)
      : undefined;

    const deviceProfile =
      body?.deviceProfile && typeof body.deviceProfile === 'object'
        ? (body.deviceProfile as Record<string, unknown>)
        : undefined;
    const explicitPlatform =
      typeof deviceProfile?.platform === 'string'
        ? deviceProfile.platform
        : typeof body?.platform === 'string'
        ? body.platform
        : undefined;
    const platform = detectClientPlatform(
      String(req.headers['user-agent'] || ''),
      explicitPlatform
    );

    let candidates = normalizeCandidateTracks(body?.tracks);
    if (candidates.length === 0 && typeof body?.url === 'string' && body.url.trim()) {
      candidates = [
        {
          id: channelId || 'direct-0',
          label: titleHint || 'Señal Directa',
          lang: preferLang,
          sourceUrl: body.url.trim(),
          resolverType:
            typeof body?.resolverType === 'string' ? body.resolverType : 'tdt_hls',
        },
      ];
    }

    if (candidates.length === 0) {
      return res.status(200).json({
        ok: false,
        error: 'No candidate stream tracks provided',
        streamUrl: '',
        mode: 'hls',
        platform,
        orderedTracks: [],
        latencyMs: 0,
      });
    }

    const diverseTracks = selectDiverseLiveTracks(
      candidates as unknown as OrchestratorTrackLike[],
      {
        platform,
        circuitRegistry: providerCircuitRegistry,
        minDistinctProviders: 4,
      }
    ) as unknown as FastLiveTrackCandidate[];

    try {
      const result = await raceFastLiveTracks(diverseTracks, {
        channelId,
        titleHint,
        broadcasters,
        competition,
        preferLang,
        preferQualityFirst,
        publicOrigin: deps.getPublicOrigin(req),
        timeoutMs: 3_600,
      });

      const mergedPool = result.extraTracks?.length
        ? [...diverseTracks, ...result.extraTracks]
        : diverseTracks;

      return res.status(200).json({
        ok: result.ok,
        streamUrl: result.streamUrl,
        backupStreamUrl: result.backupStreamUrl || '',
        mode: result.mode,
        winningIndex: result.winningIndex,
        winningTrack: result.winningTrack,
        orderedTracks: mergedPool,
        extraTracks: result.extraTracks || [],
        latencyMs: result.latencyMs,
        fromCache: Boolean(result.fromCache),
        checkedCount: result.checkedCount,
        platform,
      });
    } catch {
      const fallback = diverseTracks[0];
      return res.status(200).json({
        ok: false,
        streamUrl: fallback?.resolvedStreamUrl || fallback?.sourceUrl || '',
        backupStreamUrl: diverseTracks[1]?.resolvedStreamUrl || diverseTracks[1]?.sourceUrl || '',
        mode: 'hls',
        winningIndex: 0,
        winningTrack: fallback || null,
        orderedTracks: diverseTracks,
        extraTracks: [],
        latencyMs: 0,
        fromCache: false,
        checkedCount: 0,
        platform,
      });
    }
  };

  app.post('/api/stream/resolve', handleResolve);
  app.get('/api/stream/resolve', handleResolve);

  app.post('/api/live/prewarm', (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const body = (req.body || {}) as {
      channels?: Array<{
        channelId?: string;
        title?: string;
        preferLang?: string;
        preferQualityFirst?: boolean;
        tracks?: unknown;
      }>;
    };
    const items = Array.isArray(body.channels) ? body.channels.slice(0, 6) : [];
    const publicOrigin = deps.getPublicOrigin(req);

    res.status(202).json({
      ok: true,
      acceptedCount: items.length,
      ts: Date.now(),
    });

    if (items.length === 0) return;

    // Stagger background prewarm with tight concurrency so event loop & upstream CDNs stay smooth
    setImmediate(() => {
      items.forEach((item, idx) => {
        const tracks = normalizeCandidateTracks(item?.tracks);
        if (tracks.length === 0) return;
        setTimeout(() => {
          void raceFastLiveTracks(tracks, {
            channelId: item.channelId,
            titleHint: item.title,
            preferLang: item.preferLang || 'ES',
            preferQualityFirst: Boolean(item.preferQualityFirst),
            publicOrigin,
            timeoutMs: 5_200,
          }).catch(() => undefined);
        }, idx * 140).unref?.();
      });
    });
  });
}
