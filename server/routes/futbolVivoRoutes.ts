/**
 * @module server/routes/futbolVivoRoutes
 * @description Exposes FutbolVivo.tv live sports catalog and opaque-token HLS manifest/segment proxy routes.
 */
import type { Express, Request, Response } from 'express';
import {
  fetchFutbolVivoCatalog,
  fetchFutbolVivoSegment,
  isValidFutbolVivoToken,
  resolveFutbolVivoManifest,
  resolveFutbolVivoSubPlaylist,
  type FutbolVivoSportKind,
} from '../services/futbolVivoService.ts';
import { resolveSafePublicOrigin } from '../utils/ssrfGuard.ts';
import { logger } from '../utils/logger.ts';
import { runtimeMetrics } from '../services/runtimeMetricsCollector.ts';

const ALLOWED_SPORTS = new Set<FutbolVivoSportKind>([
  'soccer',
  'basketball',
  'motor',
  'tennis',
  'other',
]);

function resolveOriginPrefix(
  req: Request,
  getPublicOrigin?: (req: Request) => string
): string {
  if (req.query.abs !== '1') return '';
  if (getPublicOrigin) return getPublicOrigin(req);
  return resolveSafePublicOrigin({
    queryOrigin: String(req.query.origin || ''),
    forwardedProto: String(req.headers['x-forwarded-proto'] || ''),
    forwardedHost: String(req.headers['x-forwarded-host'] || ''),
    hostHeader: String(req.get('host') || ''),
    protocol: req.protocol,
  });
}

function applyHlsProxyHeaders(res: Response, cacheControl: string): void {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, HEAD, OPTIONS');
  res.setHeader('Cache-Control', cacheControl);
  res.setHeader('X-Accel-Buffering', 'no');
}

function handleUnsupportedMethod(req: Request, res: Response): boolean {
  if (req.method === 'OPTIONS') {
    res.status(204).end();
    return true;
  }
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.setHeader('Allow', 'GET, HEAD, OPTIONS');
    res.status(405).send('Method Not Allowed');
    return true;
  }
  return false;
}

export function registerFutbolVivoRoutes(
  app: Express,
  deps?: { getPublicOrigin?: (req: Request) => string }
): void {
  // Live scraped matches & signals from futbolvivo.tv (Latin + Kora + GSC)
  app.get('/api/futbolvivo/matches', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    try {
      const force = req.query.refresh === '1';
      const liveOnly = req.query.live === '1';
      const sportFilter = String(req.query.sport || '').trim().toLowerCase() as FutbolVivoSportKind;
      const snapshot = await fetchFutbolVivoCatalog(force);
      let matches = snapshot.matches;
      if (liveOnly) {
        matches = matches.filter((m) => m.isLive && !m.isFinished);
      }
      if (sportFilter && ALLOWED_SPORTS.has(sportFilter)) {
        matches = matches.filter((m) => m.sport === sportFilter);
      }
      return res.json({
        success: true,
        fetchedAt: snapshot.fetchedAt,
        counts: snapshot.counts,
        matches,
      });
    } catch (err) {
      logger.warn({ err }, 'futbolvivo_matches_route_failed');
      return res.status(502).json({
        success: false,
        error: 'No se pudo obtener la agenda en directo de FutbolVivo.',
      });
    }
  });

  // Opaque-token HLS master/media manifest proxy
  app.all('/api/futbolvivo/live/:token', async (req, res) => {
    applyHlsProxyHeaders(res, 'no-cache, no-store, must-revalidate');
    if (handleUnsupportedMethod(req, res)) return;

    const rawToken = String(req.params.token || '');
    if (!isValidFutbolVivoToken(rawToken)) {
      return res.status(400).send('Invalid FutbolVivo stream token');
    }

    const isProbeReq = req.method === 'HEAD' || req.query.probe === '1';
    if (!isProbeReq) {
      runtimeMetrics.recordMediaRequest('hls');
      runtimeMetrics.adjustActiveMediaStreams(1);
    }
    try {
      const originPrefix = resolveOriginPrefix(req, deps?.getPublicOrigin);
      const manifest = await resolveFutbolVivoManifest(rawToken, originPrefix);
      if (!manifest) {
        return res.status(424).send('FutbolVivo live stream unavailable');
      }
      if (!isProbeReq) {
        runtimeMetrics.recordUpstreamTransport(false, Buffer.byteLength(manifest));
      }
      res.setHeader('Content-Type', 'application/vnd.apple.mpegurl; charset=utf-8');
      if (req.method === 'HEAD') return res.status(200).end();
      return res.send(manifest);
    } catch (err) {
      logger.warn({ err }, 'futbolvivo_manifest_route_failed');
      return res.status(502).send('FutbolVivo live stream error');
    } finally {
      if (!isProbeReq) {
        runtimeMetrics.adjustActiveMediaStreams(-1);
      }
    }
  });

  // Opaque-token HLS variant sub-playlist proxy
  app.all('/api/futbolvivo/sub/:token', async (req, res) => {
    applyHlsProxyHeaders(res, 'no-cache, no-store, must-revalidate');
    if (handleUnsupportedMethod(req, res)) return;

    const rawToken = String(req.params.token || '');
    if (!isValidFutbolVivoToken(rawToken)) {
      return res.status(400).send('Invalid FutbolVivo sub-playlist token');
    }

    try {
      const originPrefix = resolveOriginPrefix(req, deps?.getPublicOrigin);
      const manifest = await resolveFutbolVivoSubPlaylist(rawToken, originPrefix);
      if (!manifest) {
        return res.status(404).send('FutbolVivo sub-playlist expired');
      }
      res.setHeader('Content-Type', 'application/vnd.apple.mpegurl; charset=utf-8');
      if (req.method === 'HEAD') return res.status(200).end();
      return res.send(manifest);
    } catch (err) {
      logger.warn({ err }, 'futbolvivo_subplaylist_route_failed');
      return res.status(502).send('FutbolVivo sub-playlist error');
    }
  });

  // Opaque-token HLS segment proxy (transparently unwraps PNG-wrapped MPEG-TS -> video/mp2t)
  app.all('/api/futbolvivo/seg/:token', async (req, res) => {
    applyHlsProxyHeaders(res, 'no-store');
    if (handleUnsupportedMethod(req, res)) return;

    const rawToken = String(req.params.token || '');
    if (!isValidFutbolVivoToken(rawToken)) {
      return res.status(400).send('Invalid FutbolVivo segment token');
    }

    runtimeMetrics.recordMediaRequest('ts');
    runtimeMetrics.adjustActiveMediaStreams(1);
    try {
      const seg = await fetchFutbolVivoSegment(rawToken);
      if (!seg) {
        return res.status(424).send('FutbolVivo segment unavailable');
      }
      runtimeMetrics.recordUpstreamTransport(false, seg.buffer.length);
      res.status(seg.status);
      res.setHeader('Content-Type', seg.contentType);
      res.setHeader('Content-Length', String(seg.buffer.length));
      if (req.method === 'HEAD') return res.end();
      return res.end(seg.buffer);
    } catch (err) {
      logger.warn({ err }, 'futbolvivo_segment_route_failed');
      return res.status(502).send('FutbolVivo segment error');
    } finally {
      runtimeMetrics.adjustActiveMediaStreams(-1);
    }
  });
}
