import type express from 'express';
import { verifyLocalJwt } from '../services/localAuthService.ts';
import { loadUserSyncDocument } from '../services/localAuthService.ts';
import { createSlidingWindowRateLimiter } from '../middleware/errorHandler.ts';
import {
  executeDiscoveryRecommendations,
  executeDiscoverySearch,
} from '../services/riffanDiscoveryService.ts';
import { parseDiscoveryQuery } from '../../shared/riffanDiscovery.ts';
import type { DiscoveryWatchSignal } from '../services/riffanDiscoveryCatalog.ts';

function readCookie(header: string, name: string): string {
  for (const part of header.split(';')) {
    const [key, ...rest] = part.trim().split('=');
    if (key === name) return decodeURIComponent(rest.join('=') || '');
  }
  return '';
}

function optionalUid(req: express.Request): string | null {
  const authHeader = String(req.headers.authorization || '').trim();
  const bearer = authHeader.toLowerCase().startsWith('bearer ') ? authHeader.slice(7).trim() : '';
  const cookie = readCookie(String(req.headers.cookie || ''), 'riffan_auth_token');
  const token = bearer || cookie;
  if (!token) return null;
  return verifyLocalJwt(token)?.uid ?? null;
}

function parseWatchedIds(raw: unknown): string[] {
  if (Array.isArray(raw)) return raw.map(String).filter(Boolean).slice(0, 80);
  if (typeof raw === 'string' && raw.trim()) return raw.split(',').map((value) => value.trim()).filter(Boolean).slice(0, 80);
  return [];
}

async function historyForRequest(uid: string | null): Promise<DiscoveryWatchSignal[] | undefined> {
  if (!uid) return undefined;
  try {
    const doc = await loadUserSyncDocument(uid);
    return doc.watchHistory.map((item) => ({
      itemId: item.id,
      tmdbId: item.tmdbId ?? null,
      title: item.title,
      mediaType: item.mediaType,
      progressPct:
        item.durationSec > 0 ? Math.min(100, Math.round((item.resumeTimeSec / item.durationSec) * 100)) : 100,
    }));
  } catch {
    return undefined;
  }
}

export function registerRiffanDiscoveryRoutes(app: express.Express): void {
  const limiter = createSlidingWindowRateLimiter({
    maxRequests: 40,
    windowMs: 60_000,
    keyPrefix: 'riffan-discovery',
  });

  app.get('/api/v1/discovery/parse', limiter, (req, res) => {
    const q = String(req.query.q || req.query.query || '').trim();
    res.setHeader('Cache-Control', 'no-store');
    res.json({ success: true, intent: parseDiscoveryQuery(q) });
  });

  app.get('/api/v1/discovery/search', limiter, async (req, res) => {
    try {
      const q = String(req.query.q || req.query.query || '').trim();
      if (q.length < 2) {
        return res.status(400).json({ success: false, error: 'Consulta demasiado corta.' });
      }
      const uid = optionalUid(req);
      const excludeWatched = String(req.query.includeWatched || '') !== '1';
      const result = await executeDiscoverySearch({
        query: q,
        uid,
        excludeWatched,
        watchedIds: parseWatchedIds(req.query.watchedIds),
        limit: Number.parseInt(String(req.query.limit || '20'), 10) || 20,
        history: await historyForRequest(uid),
      });
      res.setHeader('Cache-Control', result.cache === 'hit' ? 'public, max-age=60' : 'no-store');
      return res.json({ success: true, ...result });
    } catch {
      return res.status(500).json({ success: false, error: 'No se pudo completar el descubrimiento.' });
    }
  });

  app.get('/api/v1/discovery/recommendations', limiter, async (req, res) => {
    try {
      const uid = optionalUid(req);
      const excludeWatched = String(req.query.includeWatched || '') !== '1';
      const result = await executeDiscoveryRecommendations({
        uid,
        excludeWatched,
        watchedIds: parseWatchedIds(req.query.watchedIds),
        limit: Number.parseInt(String(req.query.limit || '16'), 10) || 16,
        history: await historyForRequest(uid),
      });
      res.setHeader('Cache-Control', 'no-store');
      return res.json({ success: true, ...result });
    } catch {
      return res.status(500).json({ success: false, error: 'No se pudieron cargar las recomendaciones.' });
    }
  });
}
