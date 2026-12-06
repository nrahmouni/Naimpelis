/**
 * @module server/services/preWarmScheduler
 * @description 24/7 Pre-Warm Daemon + Eyevinn hls-monitor-style background health/EPG/slate monitor
 * + /api/live/ring/* & /api/live/prefetch & /api/live/qoe-snapshot endpoints.
 */
import type express from 'express';
import { getAllIptvChannels } from '../routes/iptvHelpers/iptvChannelRegistry.ts';
import { applyProxyCorsHeaders, getOrCreateRequestId } from '../routes/proxies/proxyUtils.ts';
import {
  buildHlsProxyUrl,
  isDvbHeadendStream,
  resolveKnownUpstreamReferer,
} from '../extractors/httpHelpers.ts';
import { channelRingBuffer } from './channelRingBuffer.ts';
import {
  getSupervisedChannel,
  hotSwapSupervisedOrigin,
  registerSupervisedChannel,
  warmChannelIntoRingBuffer,
} from './channelStreamSupervisor.ts';
import {
  getWrongChannelQuarantineCount,
  quarantineWrongChannelSource,
} from './canonicalChannelSeal.ts';
import { probeVisualStreamHealth } from './visualStreamVerifier.ts';
import { verifyControlApiCaller } from './mediaTokenService.ts';
import { LruTtlCache } from '../utils/lruCache.ts';

const PRIORITY_PREWARM_IDS = [
  'tdt-la1',
  'tdt-la2',
  'tdt-antena3',
  'tdt-cuatro',
  'tdt-telecinco',
  'tdt-lasexta',
  'tdt-teledeporte',
  'live-sports-laliga',
  'live-sports-dazn',
  'live-sports-champions',
  'mplus-laliga',
  'dazn-laliga',
  'mplus-champions',
];

const qoeStats = {
  totalStarts: 0,
  sub300msStarts: 0,
  lastTtffMs: 0,
  avgTtffMs: 0,
  clientRecoveries: 0,
  slateQuarantines: 0,
};

const activeRefreshDebounce = new LruTtlCache<string, boolean>(200, 1_500);
let preWarmLoopTimer: ReturnType<typeof setInterval> | null = null;
let preWarmBootTimer: ReturnType<typeof setTimeout> | null = null;
let isRunningPreWarmCycle = false;

export function recordStartupLatencySample(ttffMs: number): void {
  if (!Number.isFinite(ttffMs) || ttffMs <= 0 || ttffMs > 60_000) return;
  qoeStats.totalStarts += 1;
  if (ttffMs <= 300) qoeStats.sub300msStarts += 1;
  qoeStats.lastTtffMs = Math.round(ttffMs);
  qoeStats.avgTtffMs =
    qoeStats.avgTtffMs === 0
      ? Math.round(ttffMs)
      : Math.round(qoeStats.avgTtffMs * 0.8 + ttffMs * 0.2);
}

function unwrapDirectHlsSource(rawUrl: string): string {
  const s = String(rawUrl || '').trim();
  if (s.startsWith('/api/hls-proxy') || s.startsWith('/api/ts-proxy')) {
    try {
      const inner = new URL(s, 'http://localhost').searchParams.get('url');
      if (inner) return inner.trim();
    } catch {
      // keep raw
    }
  }
  return s;
}

function pickDirectHlsTrackForPrewarm(tracks: Array<{ sourceUrl?: string; label?: string }>): {
  sourceUrl: string;
  referer: string;
} | null {
  for (const tr of tracks || []) {
    const raw = String(tr?.sourceUrl || '').trim();
    const direct = unwrapDirectHlsSource(raw);
    if (!/^https?:\/\//i.test(direct)) continue;
    if (isDvbHeadendStream(direct)) continue;
    if (!/\.m3u8(\?|$)/i.test(direct) && raw.startsWith('/api/')) continue;
    return {
      sourceUrl: direct,
      referer: resolveKnownUpstreamReferer(direct, 'https://www.google.com/'),
    };
  }
  return null;
}

export async function runPreWarmAndMonitorCycle(maxChannels = 8): Promise<number> {
  if (isRunningPreWarmCycle || process.env.VITEST || process.env.NODE_ENV === 'test') {
    return 0;
  }
  isRunningPreWarmCycle = true;
  let warmedCount = 0;

  try {
    const allChannels = getAllIptvChannels();
    const prioritySet = new Set(PRIORITY_PREWARM_IDS);
    const prioritized = [
      ...allChannels.filter((c) => prioritySet.has(c.id)),
      ...allChannels.filter((c) => !prioritySet.has(c.id) && (c.category === 'movistar' || c.category === 'dazn' || c.category === 'generalistas')),
    ].slice(0, maxChannels);

    await Promise.all(
      prioritized.map(async (ch) => {
        const tracks = Array.isArray(ch.channels) ? ch.channels : [];
        if (tracks.length === 0) return;

        const sup = registerSupervisedChannel({
          channelId: ch.id,
          channelName: ch.name || ch.id,
          tracks,
        });

        const directTarget = pickDirectHlsTrackForPrewarm(
          sup.origins.map((o) => ({ sourceUrl: o.sourceUrl, label: o.track.label }))
        );
        if (!directTarget) return;

        const ok = await warmChannelIntoRingBuffer({
          channelId: ch.id,
          playlistUrl: directTarget.sourceUrl,
          referer: directTarget.referer,
          canonicalSlug: sup.seal.canonicalSlug,
          maxSegmentsToIngest: 2,
        }).catch(() => false);

        if (ok) {
          warmedCount += 1;
          // Background async slate audit (never blocks playback or pre-warm loop)
          setImmediate(() => {
            void probeVisualStreamHealth({
              sourceUrl: directTarget.sourceUrl,
              resolvedStreamUrl: buildHlsProxyUrl(directTarget.sourceUrl, directTarget.referer),
            })
              .then((vis) => {
                if (vis?.status === 'slate_waiting') {
                  quarantineWrongChannelSource(
                    sup.seal.canonicalSlug,
                    directTarget.sourceUrl,
                    'background_slate_waiting_detected'
                  );
                  qoeStats.slateQuarantines += 1;
                  hotSwapSupervisedOrigin(ch.id, 'slate_waiting');
                }
              })
              .catch(() => {});
          });
        }
      })
    );
  } finally {
    isRunningPreWarmCycle = false;
  }

  return warmedCount;
}

export function startPreWarmDaemon(): void {
  if (process.env.VITEST || process.env.NODE_ENV === 'test') return;
  if (preWarmLoopTimer) return;

  preWarmBootTimer = setTimeout(() => {
    void runPreWarmAndMonitorCycle(8).catch(() => 0);
  }, 4_500);
  preWarmBootTimer.unref?.();

  // Gentle 12s background refresh keeps priority channels' RAM ring buffers hot 24/7
  preWarmLoopTimer = setInterval(() => {
    void runPreWarmAndMonitorCycle(6).catch(() => 0);
  }, 12_000);
  preWarmLoopTimer.unref?.();
}

export function stopPreWarmDaemon(): void {
  if (preWarmBootTimer) {
    clearTimeout(preWarmBootTimer);
    preWarmBootTimer = null;
  }
  if (preWarmLoopTimer) {
    clearInterval(preWarmLoopTimer);
    preWarmLoopTimer = null;
  }
}

export function registerLiveEngineRoutes(
  app: express.Express,
  deps: { getPublicOrigin: (req: express.Request) => string }
): void {
  app.options(
    ['/api/live/ring/:channelId/:file', '/api/live/prefetch', '/api/live/qoe-snapshot', '/api/live/qoe-event'],
    (req, res) => {
      applyProxyCorsHeaders(res, getOrCreateRequestId(req), req);
      res.status(204).end();
    }
  );

  // Sub-50ms RAM Ring Buffer Live Playlist
  app.get('/api/live/ring/:channelId/index.m3u8', (req, res) => {
    const reqId = getOrCreateRequestId(req);
    applyProxyCorsHeaders(res, reqId, req);
    const channelId = String(req.params.channelId || '').trim();
    const useAbs = req.query.abs === '1';
    const originPrefix = useAbs ? deps.getPublicOrigin(req) : '';

    const playlist = channelRingBuffer.getPlaylistM3u8(channelId, {
      publicOrigin: originPrefix,
      windowSize: 4,
    });
    if (!playlist) {
      res.setHeader('X-Signal-Failover', '1');
      res.status(404).send('Ring buffer cold');
      return;
    }

    // Keep ring fresh in the background while viewer consumes it
    if (!activeRefreshDebounce.get(channelId)) {
      activeRefreshDebounce.set(channelId, true, 2_500);
      const sup = getSupervisedChannel(channelId);
      const activeOrigin = sup?.origins[sup.activeOriginIndex];
      if (activeOrigin && /^https?:\/\//i.test(unwrapDirectHlsSource(activeOrigin.sourceUrl))) {
        const directUrl = unwrapDirectHlsSource(activeOrigin.sourceUrl);
        setImmediate(() => {
          void warmChannelIntoRingBuffer({
            channelId,
            playlistUrl: directUrl,
            referer: activeOrigin.referer,
            originKey: activeOrigin.originKey,
            canonicalSlug: sup?.seal.canonicalSlug,
            maxSegmentsToIngest: 2,
          }).catch(() => {});
        });
      }
    }

    res.setHeader('Content-Type', 'application/vnd.apple.mpegurl');
    res.setHeader('Cache-Control', 'no-store, max-age=0');
    res.setHeader('Content-Length', String(Buffer.byteLength(playlist, 'utf8')));
    res.status(200).send(playlist);
  });

  app.head('/api/live/ring/:channelId/index.m3u8', (req, res) => {
    const reqId = getOrCreateRequestId(req);
    applyProxyCorsHeaders(res, reqId, req);
    const channelId = String(req.params.channelId || '').trim();
    const warm = channelRingBuffer.hasWarmBuffer(channelId);
    res.status(warm ? 200 : 404).end();
  });

  // Immutable RAM Ring Buffer TS Segment
  app.get('/api/live/ring/:channelId/:seqFile', (req, res) => {
    const reqId = getOrCreateRequestId(req);
    applyProxyCorsHeaders(res, reqId, req);
    const channelId = String(req.params.channelId || '').trim();
    const seqMatch = String(req.params.seqFile || '').match(/^(\d+)\.ts$/i);
    if (!seqMatch) {
      res.status(404).end();
      return;
    }
    const seq = Number(seqMatch[1]);
    const seg = channelRingBuffer.getSegment(channelId, seq);
    if (!seg) {
      res.setHeader('X-Signal-Failover', '1');
      res.status(404).end();
      return;
    }
    res.setHeader('Content-Type', 'video/mp2t');
    res.setHeader('Accept-Ranges', 'bytes');
    res.setHeader('Cache-Control', 'public, max-age=120, immutable');
    res.setHeader('Content-Length', String(seg.buffer.byteLength));
    res.status(200).end(seg.buffer);
  });

  // Hover / Focus intent pre-warm (>180ms dwell on client)
  app.post('/api/live/prefetch', async (req, res) => {
    if (!verifyControlApiCaller(req)) {
      res.status(403).json({ success: false, error: 'Unauthorized origin' });
      return;
    }
    try {
      const body = req.body && typeof req.body === 'object' ? req.body : {};
      const channelId = String(body.channelId || '').trim();
      const channelName = String(body.channelName || channelId || '').trim();
      const rawUrl = String(body.streamUrl || body.sourceUrl || '').trim();

      if (!channelId || !rawUrl) {
        res.status(400).json({ success: false, error: 'Missing channelId or streamUrl' });
        return;
      }

      if (channelRingBuffer.hasWarmBuffer(channelId)) {
        res.json({
          success: true,
          warm: true,
          ringPlaylistUrl: `/api/live/ring/${encodeURIComponent(channelRingBuffer.getOrCreateChannel(channelId).channelId)}/index.m3u8`,
        });
        return;
      }

      const directUrl = unwrapDirectHlsSource(rawUrl);
      if (!/^https?:\/\//i.test(directUrl)) {
        res.json({ success: true, warm: false });
        return;
      }

      registerSupervisedChannel({
        channelId,
        channelName,
        tracks: [{ id: channelId, label: channelName, sourceUrl: directUrl }],
      });

      const ok = await warmChannelIntoRingBuffer({
        channelId,
        playlistUrl: directUrl,
        referer: resolveKnownUpstreamReferer(directUrl, 'https://www.google.com/'),
        maxSegmentsToIngest: 2,
      }).catch(() => false);

      res.json({
        success: true,
        warm: ok,
        ...(ok
          ? {
              ringPlaylistUrl: `/api/live/ring/${encodeURIComponent(channelRingBuffer.getOrCreateChannel(channelId).channelId)}/index.m3u8`,
            }
          : {}),
      });
    } catch {
      res.json({ success: true, warm: false });
    }
  });

  app.post('/api/live/qoe-event', (req, res) => {
    if (!verifyControlApiCaller(req)) {
      res.status(403).json({ success: false });
      return;
    }
    const body = req.body && typeof req.body === 'object' ? req.body : {};
    if (typeof body.ttffMs === 'number') {
      recordStartupLatencySample(body.ttffMs);
    }
    if (body.greenFrameBlocked) {
      channelRingBuffer.recordClientGreenFrameBlocked();
    }
    if (body.stallRecovered) {
      qoeStats.clientRecoveries += 1;
    }
    res.json({ ok: true });
  });

  app.get('/api/live/qoe-snapshot', (_req, res) => {
    const ringMetrics = channelRingBuffer.getMetrics();
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      ok: true,
      ring: ringMetrics,
      quarantinedSources: getWrongChannelQuarantineCount(),
      startup: {
        ...qoeStats,
        sub300msRatio:
          qoeStats.totalStarts > 0
            ? Number((qoeStats.sub300msStarts / qoeStats.totalStarts).toFixed(3))
            : 1,
      },
      ts: Date.now(),
    });
  });
}
