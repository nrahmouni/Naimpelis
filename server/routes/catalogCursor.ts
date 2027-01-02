/**
 * @module server/routes/catalogCursor
 * @description Paginación por cursor (base64 de offset) para endpoints JSON de
 * catálogo/EPG. Totalmente retrocompatible: sin parámetro `cursor` la respuesta
 * es idéntica a la histórica; con `cursor` se añade `nextCursor` al payload y,
 * si hay más páginas, el enlace `Link: <...>; rel="next"`.
 */

export interface CursorPageInput {
  cursor?: unknown;
  limit?: unknown;
  offset?: unknown;
}

export interface CursorPage {
  offset: number;
  limit: number;
  cursor?: string;
}

export interface CursorPageResult<T> {
  items: T[];
  nextCursor: string | null;
}

/** Decodifica un cursor opaco; devuelve null si es inválido o no numérico. */
export function decodeCursor(raw: unknown): number | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    const decoded = Buffer.from(trimmed, 'base64url').toString('utf8');
    const offset = Number.parseInt(decoded, 10);
    if (!Number.isFinite(offset) || offset < 0) return null;
    return offset;
  } catch {
    return null;
  }
}

export function encodeCursor(offset: number): string {
  return Buffer.from(String(Math.max(0, Math.trunc(offset))), 'utf8').toString('base64url');
}

/**
 * Resuelve offset/limit desde `?cursor=&limit=`. Sin cursor devuelve offset 0
 * (comportamiento histórico exacto, sin campos nuevos en la respuesta salvo
 * que el llamador opte a incluir nextCursor).
 */
export function resolveCursorPage(
  input: CursorPageInput,
  opts: { defaultLimit: number; minLimit: number; maxLimit: number }
): CursorPage {
  const rawLimit =
    input.limit === undefined || input.limit === null || input.limit === ''
      ? opts.defaultLimit
      : Number.parseInt(String(input.limit), 10);
  const limit = Number.isFinite(rawLimit)
    ? Math.max(opts.minLimit, Math.min(opts.maxLimit, rawLimit))
    : opts.defaultLimit;
  const fromCursor = input.cursor === undefined ? null : decodeCursor(input.cursor);
  const offset = fromCursor ?? Math.max(0, Number.parseInt(String(input.offset ?? '0'), 10) || 0);
  return { offset, limit, ...(fromCursor !== null ? { cursor: String(input.cursor) } : {}) };
}

/**
 * Envuelve un bloque de items indicando si hay página siguiente:
 * `nextCursor` es null cuando `items.length < limit` (última página).
 */
export function buildCursorPage<T>(items: T[], limit: number, nextOffset: number): CursorPageResult<T> {
  const hasMore = items.length >= limit;
  return {
    items,
    nextCursor: hasMore ? encodeCursor(nextOffset) : null,
  };
}

/** Cabecera Link RFC 8288 con rel="next" para navegadores/crawlers HTTP. */
export function buildLinkNextHeader(
  path: string,
  params: Record<string, string | number | undefined | null>
): string | null {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null || value === '') continue;
    search.set(key, String(value));
  }
  const qs = search.toString();
  if (!qs) return null;
  const href = `${path}${path.includes('?') ? '&' : '?'}${qs}`;
  return `<${href}>; rel="next"`;
}