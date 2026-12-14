/**
 * @module server/routes/ottPlaybackRoutes
 * @description OTT ultra-fast warmup (`POST /api/stream/warmup`), transparent health failover,
 * and `-25s` rolling instant replay (`/api/live-replay/:channelId/*`) HTTP routes.
 */
import type { Express, Request, Response } from 'express';
import { z } from 'zod';
import { SPANISH_TDT_CHANNELS } from '../data/tdtChannels.ts';
import { channelHealthMonitor } from '../services/channelHealthMonitor.ts';
import {
  executeStreamWarmup,
  MOVISTAR_LALIGA_CHANNEL_ID,
  MOVISTAR_LALIGA_DIAL,
  selectBestHealthyTrack,
} from '../services/streamWarmupService.ts';
import {
  normalizeSignalDeviceProfile,
  selectBestSignalWithBackups,
} from '../services/signalScoringEngine.ts';
import {
  buildReplayPlaylist,
  getReplayGlobalStats,
  getReplaySegment,
  getReplayStatus,
  sanitizeReplayChannelId,
} from '../services/liveReplayRingBuffer.ts';
import { createSlidingWindowRateLimiter } from '../middleware/errorHandler.ts';

const WarmupBodySchema = z.object({
  reason: z.string().trim().max(48).optional(),
  currentChannelId: z.string().trim().max(80).optional(),
  channelIds: z.array(z.string().trim().min(1).max(80)).max(12).optional(),
  recentChannelIds: z.array(z.string().trim().min(1).max(80)).max(12).optional(),
  neighborChannelIds: z.array(z.string().trim().min(1).max(80)).max(4).optional(),
  maxTargets: z.number().int().min(1).max(12).optional(),
  prioritizeFocused: z.boolean().optional(),
  awaitNetwork: z.boolean().optional(),
});

const FailoverBodySchema = z.object({
  channelId: z.string().trim().min(1).max(80),
  failedUrl: z.string().trim().max(1024).optional(),
});

export function registerOttPlaybackRoutes(
  app: Express,
  deps: { getPublicOrigin: (req: Request) => string }
): void {
  const warmupRateLimit = createSlidingWindowRateLimiter({
    maxRequests: 45,
    windowMs: 60_000,
    keyPrefix: 'stream-warmup',
  });

  // POST /api/stream/warmup
  // Always enforces Movistar LaLiga TV / DIAL 54 (`mplus-laliga`) as Priority #1
  // and prewarms N-1 / N+1 zapping neighbors + user recents.
  app.post('/api/stream/warmup', warmupRateLimit, async (req: Request, res: Response) => {
    const parsed = WarmupBodySchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(400).json({ ok: false, error: 'Invalid warmup payload' });
      return;
    }

    const body = parsed.data;
    const localOrigin = `http://127.0.0.1:${process.env.PORT || '3000'}`;
    try {
      const result = await executeStreamWarmup({
        reason: body.reason || 'client_warmup',
        currentChannelId: body.currentChannelId,
        requestedIds: body.channelIds,
        recentChannelIds: body.recentChannelIds,
        neighborChannelIds: body.neighborChannelIds,
        maxTargets: body.maxTargets,
        prioritizeFocused: body.prioritizeFocused,
        localOrigin,
        // Non-blocking by default so login/zapping UI gets instant priority plan without waiting on upstream probes
        awaitNetwork: body.awaitNetwork === true,
      });

      res.setHeader('Cache-Control', 'no-store');
      res.json({
        ...result,
        fixedPriorityOne: {
          channelId: MOVISTAR_LALIGA_CHANNEL_ID,
          dial: MOVISTAR_LALIGA_DIAL,
        },
        publicOrigin: deps.getPublicOrigin(req),
      });
    } catch {
      res.status(500).json({ ok: false, error: 'Warmup execution failed' });
    }
  });

  // POST /api/stream/failover
  // Records QoE failure on the broken track and returns the next healthiest backup track transparently.
  app.post('/api/stream/failover', warmupRateLimit, async (req: Request, res: Response) => {
    const parsed = FailoverBodySchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(400).json({ ok: false, error: 'Invalid failover payload' });
      return;
    }

    const { channelId, failedUrl } = parsed.data;
    const channel = SPANISH_TDT_CHANNELS.find((c) => c.id === channelId);
    if (!channel) {
      res.status(404).json({ ok: false, error: 'Channel not found' });
      return;
    }

    if (failedUrl) {
      if (!channel.channels.some((track) => track.sourceUrl === failedUrl)) {
        res.status(400).json({ ok: false, error: 'Track does not belong to channel' });
        return;
      }
      channelHealthMonitor.markLiveFailover(failedUrl);
    }

    const excludeSet = failedUrl ? new Set<string>([failedUrl]) : undefined;
    const selection = selectBestHealthyTrack(
      channel.id,
      channel.channels || [],
      (url) => channelHealthMonitor.getTrackHealth(url),
      excludeSet
    );
    const device = normalizeSignalDeviceProfile(
      String(req.body?.device || req.query.device || ''),
      String(req.headers['user-agent'] || '')
    );
    const scored = await selectBestSignalWithBackups(channel.id, device, {
      excludeUrl: failedUrl || undefined,
    }).catch(() => null);

    res.setHeader('Cache-Control', 'no-store');
    res.json({
      ok: true,
      channelId: channel.id,
      dial: channel.dial,
      nextTrack: selection.primary,
      healthStatus: selection.primaryStatus,
      signalScore: scored?.best?.score ?? null,
      selectionLatencyMs: scored?.selectionLatencyMs ?? null,
      remainingBackups: selection.ordered.slice(1, 5).map((t) => ({
        id: t.id,
        label: t.label,
        sourceUrl: t.sourceUrl,
      })),
    });
  });

  // GET /api/live-replay/:channelId/status
  app.get('/api/live-replay/:channelId/status', (req: Request, res: Response) => {
    const channelId = sanitizeReplayChannelId(String(req.params.channelId || ''));
    if (!channelId) {
      res.status(400).json({ ok: false, error: 'Invalid channelId' });
      return;
    }
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      ok: true,
      ...getReplayStatus(channelId),
      global: getReplayGlobalStats(),
    });
  });

  // GET /api/live-replay/:channelId/index.m3u8
  app.get('/api/live-replay/:channelId/index.m3u8', (req: Request, res: Response) => {
    const channelId = sanitizeReplayChannelId(String(req.params.channelId || ''));
    if (!channelId) {
      res.status(400).json({ ok: false, error: 'Invalid channelId' });
      return;
    }
    const playlist = buildReplayPlaylist(channelId, '/api/live-replay');
    if (!playlist) {
      res.status(404).json({ ok: false, error: 'Replay window not buffered yet for this channel' });
      return;
    }
    res.setHeader('Content-Type', 'application/vnd.apple.mpegurl; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.status(200).send(playlist);
  });

  // GET /api/live-replay/:channelId/seg/:seq.ts
  app.get('/api/live-replay/:channelId/seg/:seq.ts', (req: Request, res: Response) => {
    const channelId = sanitizeReplayChannelId(String(req.params.channelId || ''));
    const seq = Number.parseInt(String(req.params.seq || ''), 10);
    if (!channelId || !Number.isInteger(seq) || seq < 0) {
      res.status(400).json({ ok: false, error: 'Invalid replay segment parameters' });
      return;
    }
    const seg = getReplaySegment(channelId, seq);
    if (!seg) {
      res.status(404).json({ ok: false, error: 'Replay segment evicted or unavailable' });
      return;
    }
    res.setHeader('Content-Type', seg.contentType || 'video/mp2t');
    res.setHeader('Accept-Ranges', 'bytes');
    res.setHeader('Cache-Control', 'public, max-age=30');
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Content-Length', String(seg.buffer.length));
    res.status(200).end(seg.buffer);
  });
}
