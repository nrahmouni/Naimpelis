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
import {
  getDeploySignalAuditById,
  getLatestDeploySignalAudit,
  isDeploySignalAuditRunning,
  listDeploySignalAudits,
  runDeploySignalAudit,
} from '../services/deploySignalAuditService.ts';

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

  app.get(
    '/api/admin/deploy-audits',
    requireAdminRequest,
    asyncHandler(async (req: Request, res: Response) => {
      res.setHeader('Cache-Control', 'no-store');
      const limit = Math.max(1, Math.min(100, Number(req.query.limit) || 20));
      const audits = await listDeploySignalAudits(limit);
      res.json({ ok: true, running: isDeploySignalAuditRunning(), count: audits.length, audits });
    })
  );

  app.get(
    '/api/admin/deploy-audits/latest',
    requireAdminRequest,
    asyncHandler(async (req: Request, res: Response) => {
      res.setHeader('Cache-Control', 'no-store');
      const includeTracks = req.query.tracks === '1' || req.query.tracks === 'true';
      const group = typeof req.query.group === 'string' ? req.query.group : undefined;
      const onlyIssues = req.query.issues === '1' || req.query.issues === 'true';
      const audit = await getLatestDeploySignalAudit({ includeTracks, group, onlyIssues });
      if (!audit) {
        res.status(404).json({ ok: false, error: 'Todavía no hay auditorías post-deploy guardadas.' });
        return;
      }
      if (req.query.format === 'markdown' || req.query.format === 'md') {
        res.setHeader('Content-Type', 'text/markdown; charset=utf-8');
        res.send(audit.markdownReport);
        return;
      }
      res.json({ ok: true, running: isDeploySignalAuditRunning(), audit });
    })
  );

  app.get(
    '/api/admin/deploy-audits/:id',
    requireAdminRequest,
    asyncHandler(async (req: Request, res: Response) => {
      res.setHeader('Cache-Control', 'no-store');
      const includeTracks = req.query.tracks === '1' || req.query.tracks === 'true';
      const group = typeof req.query.group === 'string' ? req.query.group : undefined;
      const onlyIssues = req.query.issues === '1' || req.query.issues === 'true';
      const audit = await getDeploySignalAuditById(String(req.params.id || ''), {
        includeTracks,
        group,
        onlyIssues,
      });
      if (!audit) {
        res.status(404).json({ ok: false, error: 'Auditoría no encontrada.' });
        return;
      }
      if (req.query.format === 'markdown' || req.query.format === 'md') {
        res.setHeader('Content-Type', 'text/markdown; charset=utf-8');
        res.send(audit.markdownReport);
        return;
      }
      res.json({ ok: true, audit });
    })
  );

  app.post(
    '/api/admin/deploy-audits/run',
    requireAdminRequest,
    asyncHandler(async (req: Request, res: Response) => {
      res.setHeader('Cache-Control', 'no-store');
      const parsed = benchmarkRunSchema.safeParse(req.body || {});
      if (!parsed.success) {
        res.status(400).json({ ok: false, error: 'Parámetros de auditoría inválidos.' });
        return;
      }
      const actor =
        (req as Request & { adminClaims?: AdminSessionClaims }).adminClaims?.email || 'admin';
      const { group, async: runAsync } = parsed.data;
      await persistAdminAuditEvent({
        actor,
        action: 'deploy_signal_audit_run',
        target: group,
        severity: 'info',
        details: { group, async: runAsync },
      });

      if (isDeploySignalAuditRunning()) {
        res.status(202).json({ ok: true, running: true });
        return;
      }

      const task = runDeploySignalAudit({ triggerType: 'manual', group, force: true });
      if (runAsync) {
        void task.catch(() => {});
        res.status(202).json({ ok: true, running: true, group });
        return;
      }
      const audit = await task;
      res.json({ ok: Boolean(audit), audit });
    })
  );
}
