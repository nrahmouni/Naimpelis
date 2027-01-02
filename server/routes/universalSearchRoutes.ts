/**
 * @module server/routes/universalSearchRoutes
 * @description Exposes the unified progressive search endpoints:
 * - `GET /api/v1/search/universal` (JSON, supports `phase=fast` and `phase=full`)
 * - `GET /api/v1/search/universal/stream` (SSE progressive stream: local fast batch immediately,
 *   then incremental external catalog batches as each provider completes).
 */

import type express from 'express';
import { z } from 'zod';
import { validateQueryReadOnly } from '../middleware/errorHandler.ts';
import { sendCatalogJson } from './catalogCacheHeaders.ts';
import {
  executeUniversalSearch,
  type UniversalSearchMediaScope,
  type UniversalSearchPhase,
} from '../services/universalSearchService.ts';

function parseMediaScope(raw: unknown): UniversalSearchMediaScope {
  const v = String(raw || 'all').toLowerCase().trim();
  if (v === 'movie' || v === 'movies') return 'movie';
  if (v === 'tv' || v === 'series') return 'tv';
  if (v === 'live' || v === 'channels') return 'live';
  return 'all';
}

function parsePhase(raw: unknown): UniversalSearchPhase {
  const v = String(raw || 'full').toLowerCase().trim();
  return v === 'fast' ? 'fast' : 'full';
}

/**
 * Contrato zod de los parámetros de búsqueda universal. Todo es opcional y con
 * default para no romper clientes existentes: cualquier valor fuera de contrato
 * se normaliza al default anterior (coincide con el parseo manual histórico),
 * por lo que la única respuesta nueva es 400 cuando un tipo es claramente
 * inválido (p. ej. `limit=abc` o `limit` fuera de rango numérico JSON).
 */
const universalSearchQuerySchema = z
  .object({
    q: z.unknown().optional(),
    query: z.unknown().optional(),
    type: z.unknown().optional(),
    lang: z.unknown().optional(),
    phase: z.unknown().optional(),
    limit: z.unknown().optional(),
    sort: z.unknown().optional(),
    fresh: z.unknown().optional(),
    bypassCache: z.unknown().optional(),
  })
  .passthrough();


export function registerUniversalSearchRoutes(app: express.Express): void {
  // Contrato de query documentado y validado en el borde; el body de estas
  // rutas GET es irrelevante. `validatedQuery` evita reescribir req.query.
  app.get(
    '/api/v1/search/universal',
    validateQueryReadOnly(universalSearchQuerySchema),
    async (req, res) => {
    try {
      const q = String(req.query.q || req.query.query || '').trim();
      const type = parseMediaScope(req.query.type);
      const lang = String(req.query.lang || 'es').toLowerCase() === 'en' ? 'en' : 'es';
      const phase = parsePhase(req.query.phase);
      const limit = Math.max(4, Math.min(60, Number.parseInt(String(req.query.limit || '24'), 10) || 24));
      const prefer4k = String(req.query.sort || '').toLowerCase() === '4k';
      const bypassCache = req.query.fresh === '1' || req.query.bypassCache === '1';

      if (q.length < 2) {
        res.setHeader('Cache-Control', 'no-store');
        return res.json({
          success: true,
          query: q,
          phase,
          complete: true,
          cacheable: false,
          degradedSources: [],
          pendingSources: [],
          movies: [],
          series: [],
          live: [],
          total: 0,
        });
      }

      const result = await executeUniversalSearch({
        query: q,
        type,
        lang,
        phase,
        limit,
        prefer4k,
        bypassCache,
      });

      res.setHeader('X-Search-Complete', result.complete ? 'complete' : 'partial');
      res.setHeader('X-Search-Phase', result.phase);
      res.setHeader(
        'Cache-Control',
        result.cacheable ? 'public, max-age=60, stale-while-revalidate=120' : 'no-store'
      );

      const payload = {
        success: true,
        query: result.query,
        phase: result.phase,
        complete: result.complete,
        cacheable: result.cacheable,
        degradedSources: result.degradedSources,
        pendingSources: result.pendingSources,
        sourceStatus: result.sourceStatus,
        movies: result.movies,
        series: result.series,
        live: result.live,
        total: result.total,
        elapsedMs: result.elapsedMs,
        cached: Boolean(result.cached),
      };
      if (result.cacheable) {
        // Respuesta cacheable: ETag + 304 para abaratar el polling repetido.
        return sendCatalogJson(req, res, payload, { maxAgeSec: 60 });
      }
      return res.json(payload);
    } catch {
      res.setHeader('Cache-Control', 'no-store');
      return res.status(500).json({
        success: false,
        error: 'universal_search_failed',
        movies: [],
        series: [],
        live: [],
        total: 0,
      });
    }
    }
  );

  app.get(
    '/api/v1/search/universal/stream',
    validateQueryReadOnly(universalSearchQuerySchema),
    async (req, res) => {
    const q = String(req.query.q || req.query.query || '').trim();
    const type = parseMediaScope(req.query.type);
    const lang = String(req.query.lang || 'es').toLowerCase() === 'en' ? 'en' : 'es';
    const limit = Math.max(4, Math.min(60, Number.parseInt(String(req.query.limit || '24'), 10) || 24));
    const prefer4k = String(req.query.sort || '').toLowerCase() === '4k';

    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders?.();
    if (!res.writableEnded) {
      res.write(': stream-open\n\n');
    }

    let closed = false;
    req.on('close', () => {
      closed = true;
    });

    const writeEvent = (eventName: string, payload: unknown) => {
      if (closed || res.writableEnded) return;
      res.write(`event: ${eventName}\ndata: ${JSON.stringify(payload)}\n\n`);
    };

    if (q.length < 2) {
      writeEvent('done', {
        query: q,
        complete: true,
        degradedSources: [],
        pendingSources: [],
        movies: [],
        series: [],
        live: [],
        total: 0,
      });
      res.end();
      return;
    }

    try {
      const finalResult = await executeUniversalSearch({
        query: q,
        type,
        lang,
        phase: 'full',
        limit,
        prefer4k,
        onBatch: (batch) => {
          writeEvent('batch', batch);
        },
      });
      writeEvent('done', {
        query: finalResult.query,
        complete: finalResult.complete,
        cacheable: finalResult.cacheable,
        degradedSources: finalResult.degradedSources,
        pendingSources: [],
        sourceStatus: finalResult.sourceStatus,
        movies: finalResult.movies,
        series: finalResult.series,
        live: finalResult.live,
        total: finalResult.total,
        elapsedMs: finalResult.elapsedMs,
      });
    } catch {
      writeEvent('error', { error: 'universal_search_stream_failed' });
    } finally {
      if (!res.writableEnded) {
        res.end();
      }
    }
  });
}
