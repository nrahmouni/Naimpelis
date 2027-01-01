/**
 * @module server/routes/catalogCacheHeaders
 * @description Cabeceras HTTP compartidas para respuestas JSON de catálogo/EPG:
 * ETag (hash del payload), Cache-Control public y soporte 304 vía If-None-Match.
 */
import { createHash } from 'node:crypto';
import type express from 'express';

export const CATALOG_JSON_CACHE_MAX_AGE_SEC = 60;

export function buildCatalogEtag(payload: unknown): string {
  const hash = createHash('sha1')
    .update(JSON.stringify(payload))
    .digest('base64url');
  return `W/"${hash}"`;
}

function normalizeIfNoneMatch(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  // W/ prefix se conserva al comparar (ambos son weak ETags generados aquí).
  return raw.split(',').map((token) => token.trim()).filter(Boolean)[0] || '';
}

export interface SendCatalogJsonOptions {
  maxAgeSec?: number;
}

/**
 * Envía una respuesta JSON de catálogo con ETag + Cache-Control public.
 * Si el cliente manda If-None-Match coincidente responde 304 sin cuerpo,
 * reduciendo ancho de banda en el polling frecuente del catálogo y la guía EPG.
 */
export function sendCatalogJson(
  req: express.Request,
  res: express.Response,
  payload: unknown,
  options?: SendCatalogJsonOptions
): void {
  const maxAgeSec = options?.maxAgeSec ?? CATALOG_JSON_CACHE_MAX_AGE_SEC;
  const etag = buildCatalogEtag(payload);
  res.setHeader('ETag', etag);
  res.setHeader('Cache-Control', `public, max-age=${maxAgeSec}, stale-while-revalidate=180`);

  const clientEtag = normalizeIfNoneMatch(req.headers['if-none-match']);
  if (clientEtag && (clientEtag === etag || clientEtag === 'W/*' || clientEtag === '*')) {
    res.status(304);
    res.end();
    return;
  }

  res.json(payload);
}