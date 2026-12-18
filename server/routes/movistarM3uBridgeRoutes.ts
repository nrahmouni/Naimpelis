import type { Express, Request, Response } from 'express';
import { z } from 'zod';
import { asyncHandler } from '../middleware/errorHandler.ts';
import { requireAdminRequest, type AdminSessionClaims } from '../services/adminAuthService.ts';
import { persistAdminAuditEvent } from '../services/telemetryStore.ts';
import {
  getSyncedDirectMovistarChannelIds,
  ingestDirectMovistarM3uText,
  refreshLiveIptvRegistry,
} from '../services/iptvPlaylistService.ts';
import {
  addOrUpdateMovistarM3uBridge,
  readMovistarM3uBridgeConfigs,
  removeMovistarM3uBridge,
  syncAllMovistarM3uBridges,
} from '../services/movistarM3uBridgeService.ts';

const upsertBridgeSchema = z.object({
  url: z.string().trim().min(8).max(2000),
  label: z.string().trim().max(120).optional(),
  udpxyBaseUrl: z.string().trim().max(500).optional(),
  multicastMode: z.enum(['udp', 'rtp']).optional().default('udp'),
  autoSync: z.boolean().optional().default(true),
});

function getActor(req: Request): string {
  const admin = (req as Request & { admin?: AdminSessionClaims }).admin;
  return admin?.email || admin?.sub || 'admin';
}

export function registerMovistarM3uBridgeRoutes(app: Express): void {
  app.get(
    '/api/admin/movistar-m3u-bridges',
    requireAdminRequest,
    asyncHandler(async (_req: Request, res: Response) => {
      res.setHeader('Cache-Control', 'no-store');
      const bridges = await readMovistarM3uBridgeConfigs();
      res.json({
        ok: true,
        bridges,
        activeMatchedChannels: getSyncedDirectMovistarChannelIds(),
      });
    })
  );

  app.post(
    '/api/admin/movistar-m3u-bridges',
    requireAdminRequest,
    asyncHandler(async (req: Request, res: Response) => {
      res.setHeader('Cache-Control', 'no-store');
      const parsed = upsertBridgeSchema.safeParse(req.body || {});
      if (!parsed.success) {
        res.status(400).json({ ok: false, error: 'Parámetros de bridge M3U no válidos.' });
        return;
      }

      try {
        const result = await addOrUpdateMovistarM3uBridge(parsed.data);
        const ingested = ingestDirectMovistarM3uText(result.rewrittenText, result.bridge.id);

        await persistAdminAuditEvent({
          actor: getActor(req),
          action: 'admin_movistar_m3u_bridge_upsert',
          target: result.bridge.id,
          severity: 'info',
          details: {
            rawUrl: result.bridge.rawUrl,
            entryCount: result.entryCount,
            matchedEntries: result.matchedEntries,
            multicastCount: result.multicastCount,
            rewrittenMulticastCount: result.rewrittenMulticastCount,
          },
        });

        res.json({
          ok: true,
          bridge: result.bridge,
          entryCount: result.entryCount,
          matchedEntries: result.matchedEntries,
          matchedChannels: result.matchedChannels,
          multicastCount: result.multicastCount,
          rewrittenMulticastCount: result.rewrittenMulticastCount,
          activeMatchedChannels: getSyncedDirectMovistarChannelIds(),
          ingested,
          ...(result.multicastCount > 0 && result.rewrittenMulticastCount === 0
            ? {
                warning:
                  'La lista contiene flujos multicast rtp:// o udp://. Configura udpxyBaseUrl (o MOVISTAR_UDPXY_BASE_URL) para convertirlos a HTTP.',
              }
            : {}),
        });
      } catch (err) {
        const message =
          err instanceof Error ? err.message : 'No se pudo configurar el bridge M3U.';
        const status = /ssrf|forbidden|private|local|bloqueada|no válida|no se permiten/i.test(
          message
        )
          ? 400
          : 502;
        res.status(status).json({ ok: false, error: message });
      }
    })
  );

  app.post(
    '/api/admin/movistar-m3u-bridges/sync',
    requireAdminRequest,
    asyncHandler(async (req: Request, res: Response) => {
      res.setHeader('Cache-Control', 'no-store');
      const { results, bridges } = await syncAllMovistarM3uBridges();
      let totalIngested = 0;
      for (const r of results) {
        if (r.ok && r.rewrittenText) {
          const ing = ingestDirectMovistarM3uText(r.rewrittenText, r.bridge.id);
          totalIngested += ing.matchedEntries;
        }
      }
      await refreshLiveIptvRegistry(true).catch(() => undefined);

      await persistAdminAuditEvent({
        actor: getActor(req),
        action: 'admin_movistar_m3u_bridge_sync',
        target: 'all',
        severity: 'info',
        details: {
          bridgeCount: bridges.length,
          syncedOk: results.filter((r) => r.ok).length,
          totalIngested,
        },
      });

      res.json({
        ok: true,
        bridges,
        results: results.map((r) => ({
          id: r.bridge.id,
          label: r.bridge.label,
          ok: r.ok,
          entryCount: r.entryCount,
          matchedEntries: r.matchedEntries,
          matchedChannels: r.matchedChannels,
          multicastCount: r.multicastCount,
          rewrittenMulticastCount: r.rewrittenMulticastCount,
          ...(r.error ? { error: r.error } : {}),
        })),
        activeMatchedChannels: getSyncedDirectMovistarChannelIds(),
      });
    })
  );

  app.delete(
    '/api/admin/movistar-m3u-bridges/:id',
    requireAdminRequest,
    asyncHandler(async (req: Request, res: Response) => {
      res.setHeader('Cache-Control', 'no-store');
      const bridgeId = String(req.params.id || '').trim();
      const deleted = await removeMovistarM3uBridge(bridgeId);
      if (!deleted) {
        res.status(404).json({ ok: false, error: 'Bridge M3U no encontrado.' });
        return;
      }
      await refreshLiveIptvRegistry(true).catch(() => undefined);

      await persistAdminAuditEvent({
        actor: getActor(req),
        action: 'admin_movistar_m3u_bridge_delete',
        target: bridgeId,
        severity: 'warn',
        details: { deleted },
      });

      res.json({
        ok: true,
        deleted,
        bridges: await readMovistarM3uBridgeConfigs(),
      });
    })
  );
}
