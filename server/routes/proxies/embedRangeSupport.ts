/**
 * Pure HTTP `Range` helpers for the embed/media proxy routes (improvement 14).
 *
 * The RiffanTV frontend and Smart TV players (hls.js, video.js, native <video>)
 * probe embedded sources with `Range: bytes=...` requests. These helpers let
 * the proxy:
 *  - forward the client Range upstream verbatim (streaming, no full buffering),
 *  - pass 206 + Content-Range + Content-Length + Accept-Ranges back to the client,
 *  - answer 416 Range Not Satisfiable with `Content-Range: bytes *&#47;total`.
 *
 * Parsing follows RFC 9110 single byte-range syntax only; multi-range lists
 * (`bytes=0-1,4-5`) are rejected as invalid because upstream CDNs handle them
 * inconsistently and players never depend on them.
 */

/**
 * Result of parsing an HTTP `Range` request header.
 * - `absent`: no Range header at all (valid plain GET).
 * - `invalid`: malformed header → callers should answer 400/416.
 * - `open`: `bytes=start-` (open-ended from `start` to EOF).
 * - `closed`: `bytes=start-end` (inclusive on both ends).
 * - `suffix`: `bytes=-N` (last N bytes of the resource).
 */
export type ParsedByteRange =
  | { kind: 'absent' }
  | { kind: 'invalid' }
  | { kind: 'open'; start: number }
  | { kind: 'closed'; start: number; end: number }
  | { kind: 'suffix'; suffixLength: number };

/**
 * Parses an HTTP `Range: bytes=...` request header.
 * Returns `null` when the header is missing or empty (plain GET, no range asked).
 * Returns `{ kind: 'invalid' }` for malformed headers so callers can reply 416/400.
 */
export function parseRangeHeader(rangeHeader: string | undefined | null): ParsedByteRange | null {
  if (rangeHeader === undefined || rangeHeader === null) return null;
  const raw = String(rangeHeader).trim();
  if (!raw) return null;
  // Single range only: reject multi-range lists (`bytes=0-1,4-5`) and empty specs.
  const m = /^bytes=([^,]+)$/i.exec(raw);
  if (!m) return { kind: 'invalid' };
  const spec = m[1].trim();
  const closed = /^(\d*)-(\d*)$/.exec(spec);
  if (!closed) return { kind: 'invalid' };
  const [, startStr, endStr] = closed;
  if (!startStr && !endStr) return { kind: 'invalid' };
  if (!startStr) {
    // `bytes=-suffix` → last N bytes
    const suffixLength = Number(endStr);
    if (!Number.isSafeInteger(suffixLength) || suffixLength <= 0) return { kind: 'invalid' };
    return { kind: 'suffix', suffixLength };
  }
  const start = Number(startStr);
  if (!Number.isSafeInteger(start) || start < 0) return { kind: 'invalid' };
  if (!endStr) {
    // `bytes=start-` → open-ended
    return { kind: 'open', start };
  }
  const end = Number(endStr);
  if (!Number.isSafeInteger(end) || end < start) return { kind: 'invalid' };
  // `bytes=start-end` → closed interval (inclusive)
  return { kind: 'closed', start, end };
}

/**
 * Computes the absolute `[start, end]` inclusive interval to serve for a parsed
 * Range request, given the known total size of the resource (when available).
 * - `totalSize === null` means the total is unknown (streaming without Content-Length);
 *   open/closed ranges are resolved as-is, suffix ranges cannot be resolved and return null.
 * - Returns `null` when the range is unsatisfiable (416) or unresolvable.
 */
export function resolveEmbedRangeInterval(
  parsed: ParsedByteRange,
  totalSize: number | null
): { start: number; end: number } | null {
  if (parsed.kind === 'open') {
    if (totalSize !== null && parsed.start >= totalSize) return null;
    if (totalSize === null) return { start: parsed.start, end: parsed.start };
    return { start: parsed.start, end: totalSize - 1 };
  }
  if (parsed.kind === 'closed') {
    if (totalSize !== null && parsed.start >= totalSize) return null;
    const end = totalSize === null ? parsed.end : Math.min(parsed.end, totalSize - 1);
    if (end < parsed.start) return null;
    return { start: parsed.start, end };
  }
  if (parsed.kind === 'suffix') {
    if (totalSize === null || totalSize === 0) return null;
    const start = Math.max(0, totalSize - parsed.suffixLength);
    return { start, end: totalSize - 1 };
  }
  return null;
}

/**
 * Builds a `Content-Range` header value.
 * `total === null` emits the unknown-total form `bytes start-end/*`.
 */
export function buildContentRangeHeader(start: number, end: number, total: number | null): string {
  return `bytes ${start}-${end}/${total === null ? '*' : total}`;
}

/** Builds the unsatisfiable-range Content-Range header value (RFC 9110 14.4). */
export function buildUnsatisfiableContentRangeHeader(total: number | null): string {
  return `bytes */${total === null ? '*' : total}`;
}