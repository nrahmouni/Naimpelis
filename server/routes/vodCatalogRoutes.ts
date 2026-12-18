import type express from 'express';
import { sendApkPackageResponse } from './catalog/apkDownloadHelper.ts';
import {
  seriesCatalogCache,
  seriesCatalogStaleCache,
  handleSeriesCatalogRequest,
} from './catalog/seriesCatalogHandler.ts';
import { handleTvDetailsRequest } from './catalog/tvDetailsHandler.ts';
import {
  handleMoviesCatalogRequest,
  handleVestCatalogRequest,
  handleBingetrixCatalogRequest,
  handleTvLanguagesRequest,
  getCatalogRefreshStatus,
  runRefreshCycle,
} from './catalog/moviesAndBingetrixHandler.ts';

import { runDeepCatalogCrawlStep } from '../services/catalogRefreshService.ts';

export {
  seriesCatalogCache,
  seriesCatalogStaleCache,
  sendApkPackageResponse,
  handleSeriesCatalogRequest,
  handleTvDetailsRequest,
};

let lastCatalogRefreshAt = 0;
let inflightCatalogRefresh: Promise<unknown> | null = null;
const CATALOG_REFRESH_COOLDOWN_MS = 15_000;

export function registerVodCatalogRoutes(app: express.Express) {
  app.get('/api/catalog/movies', handleMoviesCatalogRequest);
  app.get('/api/catalog/vest', handleVestCatalogRequest);
  app.get('/api/catalog/bingetrix', handleBingetrixCatalogRequest);

  app.get('/api/catalog/refresh-status', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json({ success: true, ...getCatalogRefreshStatus() });
  });

  app.post('/api/catalog/refresh', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const bodyObj =
      req.body && typeof req.body === 'object'
        ? (req.body as { force?: unknown; deep?: unknown; deepOnly?: unknown })
        : null;
    const force =
      req.query.force === '1' ||
      req.query.force === 'true' ||
      bodyObj?.force === true;
    const runDeep =
      req.query.deep === '1' ||
      req.query.deep === 'true' ||
      bodyObj?.deep === true;
    const deepOnly =
      req.query.deepOnly === '1' ||
      req.query.deepOnly === 'true' ||
      bodyObj?.deepOnly === true;

    if (deepOnly) {
      const deepWave = await runDeepCatalogCrawlStep();
      return res.json({ success: true, deepWave, status: getCatalogRefreshStatus() });
    }

    const now = Date.now();
    if (inflightCatalogRefresh) {
      const summary = await inflightCatalogRefresh;
      return res.json({ success: true, summary, status: getCatalogRefreshStatus(), deduped: true });
    }
    const elapsed = now - lastCatalogRefreshAt;
    if (!force && lastCatalogRefreshAt > 0 && elapsed < CATALOG_REFRESH_COOLDOWN_MS) {
      const retryAfterSec = Math.ceil((CATALOG_REFRESH_COOLDOWN_MS - elapsed) / 1000);
      res.setHeader('Retry-After', String(retryAfterSec));
      return res.status(429).json({
        success: false,
        error: `Espera ${retryAfterSec}s antes de refrescar de nuevo.`,
        retryAfterSec,
        status: getCatalogRefreshStatus(),
      });
    }
    lastCatalogRefreshAt = now;
    inflightCatalogRefresh = runRefreshCycle(force).finally(() => {
      inflightCatalogRefresh = null;
    });
    const summary = await inflightCatalogRefresh;
    const deepWave = runDeep ? await runDeepCatalogCrawlStep() : undefined;
    return res.json({
      success: true,
      forced: force,
      summary,
      ...(deepWave ? { deepWave } : {}),
      status: getCatalogRefreshStatus(),
    });
  });

  app.get('/api/catalog/tv/:tmdbId/languages', handleTvLanguagesRequest);
}
