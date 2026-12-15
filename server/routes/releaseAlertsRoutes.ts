/**
 * @module server/routes/releaseAlertsRoutes
 * @description "Avísame cuando salga en HD" subscriptions stored idempotently in PostgreSQL
 * (`release_hd_alerts`) and fulfilled automatically when `verifiedCatalogService` confirms a
 * playable ES/LAT HD stream for a theatrical movie.
 */
import type express from 'express';
import { pgQuery } from '../db/postgresClient.ts';
import { registerReleaseAlertFulfillmentHook } from '../services/verifiedCatalogService.ts';
import { sendPushToUser } from '../services/pushNotificationService.ts';
import { logger } from '../utils/logger.ts';

let tableReady = false;
const memoryAlerts = new Map<string, Set<number>>();

async function ensureReleaseAlertsTable(): Promise<void> {
  if (tableReady) return;
  try {
    await pgQuery(
      `CREATE TABLE IF NOT EXISTS release_hd_alerts (
        id BIGSERIAL PRIMARY KEY,
        client_id TEXT NOT NULL,
        tmdb_id INTEGER NOT NULL,
        title TEXT NOT NULL,
        release_date TEXT,
        notified_at BIGINT,
        created_at BIGINT NOT NULL,
        UNIQUE (client_id, tmdb_id)
      )`,
      [],
      'release_alerts_ddl'
    );
    tableReady = true;
  } catch (err) {
    logger.debug({ err }, 'release_alerts_ddl_fallback_ram');
  }
}

function sanitizeClientId(req: express.Request): string {
  const fromHeader = String(req.headers['x-riffan-user-id'] || '').trim();
  const fromQuery = String(req.query.clientId || '').trim();
  const fromBody =
    req.body && typeof req.body === 'object' && 'clientId' in req.body
      ? String((req.body as { clientId?: unknown }).clientId || '').trim()
      : '';
  const raw = fromHeader || fromBody || fromQuery || 'anon';
  return raw.replace(/[^a-zA-Z0-9._:@-]/g, '').slice(0, 96) || 'anon';
}

export function registerReleaseAlertsRoutes(app: express.Express): void {
  registerReleaseAlertFulfillmentHook(async (tmdbId, lang) => {
    await ensureReleaseAlertsTable();
    const now = Date.now();
    try {
      const updated = await pgQuery<{ client_id: string; title: string }>(
        `UPDATE release_hd_alerts
         SET notified_at = $2
         WHERE tmdb_id = $1 AND notified_at IS NULL
         RETURNING client_id, title`,
        [tmdbId, now],
        'release_alerts_fulfill'
      );
      if (updated?.rows?.length) {
        logger.info(
          { tmdbId, lang, notifiedCount: updated.rows.length },
          'release_hd_alerts_fulfilled'
        );
        const langLabel = lang === 'lat' ? 'Latino' : 'Castellano';
        for (const row of updated.rows) {
          if (!row.client_id || row.client_id === 'anon') continue;
          void sendPushToUser({
            targetUserId: row.client_id,
            payload: {
              title: `${row.title} ya está en HD`,
              body: `Disponible ahora en RiffanTV (${langLabel}) sin esperas.`,
              category: 'series',
              url: `/pelicula/${tmdbId}`,
              tag: `release-hd-${tmdbId}`,
            },
          }).catch(() => undefined);
        }
      }
    } catch {
      // Non-critical background notification
    }
  });

  app.get('/api/catalog/release-alerts', async (req, res) => {
    const clientId = sanitizeClientId(req);
    await ensureReleaseAlertsTable();
    try {
      const rows = await pgQuery<{
        tmdb_id: number;
        title: string;
        release_date: string | null;
        notified_at: number | null;
      }>(
        `SELECT tmdb_id, title, release_date, notified_at
         FROM release_hd_alerts
         WHERE client_id = $1
         ORDER BY created_at DESC
         LIMIT 100`,
        [clientId],
        'release_alerts_list'
      );
      if (rows?.rows) {
        return res.json({
          success: true,
          tmdbIds: rows.rows.map((r) => Number(r.tmdb_id)),
          alerts: rows.rows,
        });
      }
    } catch {
      // Fallback to RAM map below
    }
    const memSet = memoryAlerts.get(clientId);
    return res.json({
      success: true,
      tmdbIds: memSet ? Array.from(memSet) : [],
      alerts: [],
    });
  });

  app.post('/api/catalog/release-alerts', async (req, res) => {
    const clientId = sanitizeClientId(req);
    const body = (req.body || {}) as { tmdbId?: unknown; title?: unknown; releaseDate?: unknown };
    const tmdbId = Number(body.tmdbId);
    const title = String(body.title || '').trim().slice(0, 200);
    const releaseDate = String(body.releaseDate || '').trim().slice(0, 24) || null;

    if (!Number.isFinite(tmdbId) || tmdbId <= 0 || !title) {
      return res.status(400).json({ success: false, error: 'tmdbId and title required' });
    }

    let memSet = memoryAlerts.get(clientId);
    if (!memSet) {
      memSet = new Set();
      memoryAlerts.set(clientId, memSet);
    }
    memSet.add(tmdbId);

    await ensureReleaseAlertsTable();
    try {
      await pgQuery(
        `INSERT INTO release_hd_alerts (client_id, tmdb_id, title, release_date, created_at)
         VALUES ($1, $2, $3, $4, $5)
         ON CONFLICT (client_id, tmdb_id) DO UPDATE SET
           title = EXCLUDED.title,
           release_date = COALESCE(EXCLUDED.release_date, release_hd_alerts.release_date)`,
        [clientId, tmdbId, title, releaseDate, Date.now()],
        'release_alerts_upsert'
      );
    } catch {
      // RAM map already updated
    }

    return res.json({ success: true, subscribed: true, tmdbId });
  });

  app.delete('/api/catalog/release-alerts/:tmdbId', async (req, res) => {
    const clientId = sanitizeClientId(req);
    const tmdbId = Number(req.params.tmdbId);
    if (!Number.isFinite(tmdbId) || tmdbId <= 0) {
      return res.status(400).json({ success: false, error: 'Invalid tmdbId' });
    }
    memoryAlerts.get(clientId)?.delete(tmdbId);
    await ensureReleaseAlertsTable();
    try {
      await pgQuery(
        `DELETE FROM release_hd_alerts WHERE client_id = $1 AND tmdb_id = $2`,
        [clientId, tmdbId],
        'release_alerts_delete'
      );
    } catch {
      // Ignore fallback delete errors
    }
    return res.json({ success: true, subscribed: false, tmdbId });
  });
}
