import type { Express, Request, Response } from 'express';
import { z } from 'zod';
import { asyncHandler } from '../middleware/errorHandler.ts';
import { requireAdminRequest, type AdminSessionClaims } from '../services/adminAuthService.ts';
import {
  getChannelBenchmarkSnapshot,
  isChannelBenchmarkRunning,
  runChannelQualityBenchmark,
} from '../services/channelBenchmarkService.ts';
import { extractProviderMetaFromUrl } from '../services/channelBenchmarkScoring.ts';
import {
  clearChannelTrackPriority,
  setChannelTrackPriority,
} from '../services/channelPriorityStore.ts';
import { persistAdminAuditEvent } from '../services/telemetryStore.ts';

const benchmarkRunSchema = z.object({
  group: z.enum(['all', 'laliga_movistar', 'champions', 'dazn', 'tdt']).optional().default('all'),
  channelId: z.string().trim().min(1).max(96).optional(),
  mode: z.enum(['standard', 'deep']).optional().default('standard'),
  async: z.boolean().optional().default(true),
});

const prioritySetSchema = z.object({
  channelId: z.string().trim().min(2).max(96),
  trackUrl: z.string().trim().min(1).max(1000).nullable(),
  trackLabel: z.string().trim().max(140).optional().default(''),
  providerId: z.string().trim().max(48).optional(),
});

export function registerAdminChannelBenchmarkRoutes(app: Express): void {
  app.get(
    '/api/admin/channel-benchmarks',
    requireAdminRequest,
    asyncHandler(async (_req: Request, res: Response) => {
      res.setHeader('Cache-Control', 'no-store');
      const snapshot = await getChannelBenchmarkSnapshot();
      res.json(snapshot);
    })
  );

  app.post(
    '/api/admin/channel-benchmarks/run',
    requireAdminRequest,
    asyncHandler(async (req: Request, res: Response) => {
      res.setHeader('Cache-Control', 'no-store');
      const parsed = benchmarkRunSchema.safeParse(req.body || {});
      if (!parsed.success) {
        res.status(400).json({ ok: false, error: 'Parámetros de medición inválidos.' });
        return;
      }

      const actor =
        (req as Request & { adminClaims?: AdminSessionClaims }).adminClaims?.email || 'admin';
      const { group, channelId, mode, async: runAsync } = parsed.data;

      await persistAdminAuditEvent({
        actor,
        action: 'channel_benchmark_run',
        target: channelId || group,
        severity: 'info',
        details: { group, mode, channelId: channelId || null, async: runAsync },
      });

      if (isChannelBenchmarkRunning()) {
        const snapshot = await getChannelBenchmarkSnapshot();
        res.status(202).json(snapshot);
        return;
      }

      const task = runChannelQualityBenchmark({ group, channelId, mode });
      if (runAsync) {
        void task.catch(() => {});
        await new Promise((r) => setTimeout(r, 80));
        const snapshot = await getChannelBenchmarkSnapshot();
        res.status(202).json(snapshot);
        return;
      }

      const snapshot = await task;
      res.json(snapshot);
    })
  );

  app.post(
    '/api/admin/channel-priorities',
    requireAdminRequest,
    asyncHandler(async (req: Request, res: Response) => {
      res.setHeader('Cache-Control', 'no-store');
      const parsed = prioritySetSchema.safeParse(req.body || {});
      if (!parsed.success) {
        res.status(400).json({ ok: false, error: 'Datos de prioridad inválidos.' });
        return;
      }

      const actor =
        (req as Request & { adminClaims?: AdminSessionClaims }).adminClaims?.email || 'admin';
      const { channelId, trackUrl, trackLabel, providerId } = parsed.data;

      if (!trackUrl) {
        await clearChannelTrackPriority(channelId);
        await persistAdminAuditEvent({
          actor,
          action: 'channel_priority_clear',
          target: channelId,
          severity: 'info',
          details: {},
        });
      } else {
        const resolvedProvider =
          providerId || extractProviderMetaFromUrl(trackUrl, trackLabel).providerId;
        await setChannelTrackPriority({
          channelId,
          trackUrl,
          trackLabel: trackLabel || trackUrl,
          providerId: resolvedProvider,
          updatedBy: actor,
        });
        await persistAdminAuditEvent({
          actor,
          action: 'channel_priority_set',
          target: channelId,
          severity: 'info',
          details: { trackUrl, trackLabel, providerId: resolvedProvider },
        });
      }

      const snapshot = await getChannelBenchmarkSnapshot();
      res.json(snapshot);
    })
  );
}
