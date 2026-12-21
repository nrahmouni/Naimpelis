import type { Express } from 'express';
import { normalizeApkCatalog, findApkWebFixture, type ApkCatalog } from '../../shared/rbtvApkCatalog.ts';
import { fetchRbtvLiveCatalog } from '../services/rbtv/rbtvLiveFeedService.ts';
import { APK_HTML, APK_JS, APK_CSS } from './rbtvApkPage.ts';

const UPSTREAM = 'http://172.18.0.1:8765/api/rbtv/events';
const MAX_BYTES = 2 * 1024 * 1024;
let flight: Promise<ApkCatalog> | null = null;

async function readCatalog(): Promise<ApkCatalog> {
  const upstream = await fetch(UPSTREAM, { signal: AbortSignal.timeout(5000), redirect: 'error' });
  if (!upstream.ok || !upstream.body) {
    await upstream.body?.cancel();
    throw new Error('APK catalog unavailable');
  }
  const reader = upstream.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > MAX_BYTES) throw new Error('Catalog too large');
      chunks.push(value);
    }
    return normalizeApkCatalog(JSON.parse(Buffer.concat(chunks).toString('utf8')));
  } finally { await reader.cancel().catch(() => undefined); }
}

function getCatalog(): Promise<ApkCatalog> {
  if (flight) return flight;
  const task = readCatalog().finally(() => { if (flight === task) flight = null; });
  flight = task;
  return task;
}

export function registerRbtvApkRoutes(app: Express): void {
  // The actual APK catalogue stays separate; only the selected event may be
  // cross-referenced against the existing web catalogue. No stream URL or
  // APK private session data is copied into the APK API.
  app.get('/api/rbtvapk/events', async (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    try { res.json(await getCatalog()); }
    catch { res.status(503).json({ error: 'RBTVAPK catalog unavailable' }); }
  });
  app.get('/api/rbtvapk/events/:id/match', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const id = String(req.params.id || '');
    if (!/^[a-zA-Z0-9_-]{1,100}$/.test(id)) {
      res.status(400).json({ status: 'invalid' }); return;
    }
    try {
      const catalog = await getCatalog();
      const checkedAt = Date.now();
      if (catalog.stale) { res.status(409).json({ status: 'stale' }); return; }
      if (!catalog.events.some(e => e.id === id)) { res.status(404).json({ status: 'missing' }); return; }
      const web = await fetchRbtvLiveCatalog(0, 'en');
      // Re-evaluate freshness after the provider request, including age-only feeds.
      const age = (catalog.ageSeconds ?? Infinity) + (Date.now() - checkedAt) / 1000;
      if (age > 180) { res.status(409).json({ status: 'stale' }); return; }
      const match = findApkWebFixture({ ...catalog, ageSeconds: age }, id, web.matches,
        process.env.RBTV_APK_CATALOG_TIME_ZONE?.trim() || 'UTC');
      if (!match) { res.json({ status: 'unmatched' }); return; }
      res.json({ status: 'matched', source: 'rbtv-web', matchId: match.matchId,
        announcedSignals: Number.isFinite(match.streamCount) ? Math.max(0, match.streamCount) : 0,
        href: '/deportes/rbtv?event=' + match.matchId });
    } catch { res.status(503).json({ status: 'unavailable' }); }
  });
  app.get('/rbtvapk', (_req, res) => res.setHeader('Cache-Control', 'no-store').type('html').send(APK_HTML));
  app.get('/rbtvapk/app.js', (_req, res) => res.setHeader('Cache-Control', 'no-store').type('application/javascript').send(APK_JS));
  app.get('/rbtvapk/style.css', (_req, res) => res.setHeader('Cache-Control', 'no-store').type('text/css').send(APK_CSS));
}
