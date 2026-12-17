import { createCipheriv, createDecipheriv, randomBytes, createHash } from 'node:crypto';

export type TurboKind = 'live-hls' | 'vod-hls' | 'live-ts' | 'vod-mp4';
export type TurboRoute = {
  id: string;
  sourceUrl: string;
  gatewayPath: string;
  kind: TurboKind;
  audience: 'public-authorized';
  preferDirect?: boolean;
};

function resolveGatewayOrigin(): string {
  const localBench = process.env.TURBOSTREAM_LOCAL_BENCHMARK_GATEWAY || '';
  if (
    (process.env.VITEST || process.env.TURBOSTREAM_BENCHMARK_LOCAL === '1') &&
    /^http:\/\/127\.0\.0\.1:\d{2,5}$/.test(localBench)
  ) {
    return localBench;
  }
  return 'http://riffan-turbostream:8901';
}

const GATEWAY = resolveGatewayOrigin();
// Never allow /cvs/ here: Tuliprox serves its Custom Video Stream (error/placeholder loop) under /cvs/.
const MEDIA_PATH = /^\/(?:m3u-stream|live|movie|series|video|hls)\//;
const CUSTOM_VIDEO_PATH = /^\/cvs\//;
const kinds = new Set<TurboKind>(['live-hls', 'vod-hls', 'live-ts', 'vod-mp4']);

export interface TurboMasterVariant {
  path: string;
  bandwidth: number;
  resolution: string | null;
  codecs: string | null;
  audioGroup: string | null;
  subtitleGroup: string | null;
}

export interface TurboMasterRendition {
  type: 'AUDIO' | 'SUBTITLES' | 'VIDEO' | 'CLOSED-CAPTIONS';
  groupId: string;
  name: string;
  language: string | null;
  path: string | null;
  isDefault: boolean;
}

export interface TurboMasterLayout {
  isMaster: boolean;
  variants: TurboMasterVariant[];
  renditions: TurboMasterRendition[];
  unsupportedReason?: string;
}

export interface TurboMediaTimelineSummary {
  valid: boolean;
  segmentCount: number;
  isVod: boolean;
  hasDiscontinuity: boolean;
  hasInitMap: boolean;
  initMapPath: string | null;
  firstSegmentPath: string | null;
  mediaSequence: number;
  targetDurationSec: number | null;
  customErrorVideo?: boolean;
}

/** Detect Tuliprox Custom Video Stream (/cvs/) placeholder/error loops. */
export function isTuliproxCustomVideoPath(raw: string, base = GATEWAY): boolean {
  if (!raw || raw.length > 4096 || /[\u0000-\u0020\\]/.test(raw)) return false;
  try {
    const url = new URL(raw, base);
    return url.origin === GATEWAY && CUSTOM_VIDEO_PATH.test(url.pathname);
  } catch {
    return false;
  }
}

/** Only operator-provisioned paths on the dedicated private gateway, never a caller-selected host. */
export function safeTurboPath(raw: string, base = GATEWAY): string | null {
  if (!raw || raw.length > 4096 || /[\u0000-\u0020\\]/.test(raw)) return null;
  try {
    const url = new URL(raw, base);
    if (url.origin !== GATEWAY || url.username || url.password || url.hash || !MEDIA_PATH.test(url.pathname)) {
      return null;
    }
    if (/%(?:2f|5c|00|2e)/i.test(url.pathname)) return null;
    return url.pathname + url.search;
  } catch {
    return null;
  }
}

export function parseTurboRoutes(raw: string): Map<string, TurboRoute> {
  const result = new Map<string, TurboRoute>();
  if (!raw || raw.length > 1_000_000) return result;
  try {
    const list: unknown = JSON.parse(raw);
    if (!Array.isArray(list) || list.length > 2000) return result;
    for (const entry of list) {
      if (!entry || typeof entry !== 'object') continue;
      const rec = entry as Record<string, unknown>;
      const audience = rec.audience;
      const kind = rec.kind;
      const sourceUrl = rec.sourceUrl;
      const gatewayPath = rec.gatewayPath;
      if (audience !== 'public-authorized' || typeof kind !== 'string' || !kinds.has(kind as TurboKind)) {
        continue;
      }
      if (typeof sourceUrl !== 'string' || sourceUrl.length > 4096 || typeof gatewayPath !== 'string') {
        continue;
      }
      const source = new URL(sourceUrl);
      if (!['http:', 'https:'].includes(source.protocol) || source.username || source.password || source.hash) {
        continue;
      }
      const path = safeTurboPath(gatewayPath);
      if (!path || path.startsWith('/hls/') || path.startsWith('/cvs/')) continue; // entry must be a provisioned stream, not a transient session or virtual segment
      const typedKind = kind as TurboKind;
      const id = createHash('sha256')
        .update(sourceUrl + '\0' + path + '\0' + typedKind)
        .digest('hex')
        .slice(0, 32);
      result.set(sourceUrl, {
        id,
        sourceUrl,
        gatewayPath: path,
        kind: typedKind,
        audience: 'public-authorized',
        ...(rec.preferDirect === true ? { preferDirect: true } : {}),
      });
    }
  } catch {
    return new Map();
  }
  return result;
}

export function isTurboHls(route: TurboRoute): boolean {
  return route.kind === 'live-hls' || route.kind === 'vod-hls';
}

type Ticket = { id: string; path: string; exp: number; initial?: boolean };

export function sealTurboTicket(
  key: Buffer,
  route: TurboRoute,
  path: string,
  now = Date.now(),
  initial = false
): string {
  const safe = safeTurboPath(path);
  if (!safe || key.length !== 32) throw new Error('Invalid gateway ticket');
  const nonce = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, nonce);
  const data = Buffer.concat([
    cipher.update(JSON.stringify({ id: route.id, path: safe, exp: now + 8 * 60 * 60_000, initial }), 'utf8'),
    cipher.final(),
  ]);
  return Buffer.concat([nonce, cipher.getAuthTag(), data]).toString('base64url');
}

export function openTurboTicket(key: Buffer, raw: string, now = Date.now()): Ticket | null {
  if (key.length !== 32 || raw.length > 8192 || !/^[A-Za-z0-9_-]+$/.test(raw)) return null;
  try {
    const data = Buffer.from(raw, 'base64url');
    if (data.length < 29) return null;
    const cipher = createDecipheriv('aes-256-gcm', key, data.subarray(0, 12));
    cipher.setAuthTag(data.subarray(12, 28));
    const parsed: unknown = JSON.parse(
      Buffer.concat([cipher.update(data.subarray(28)), cipher.final()]).toString('utf8')
    );
    if (!parsed || typeof parsed !== 'object') return null;
    const ticket = parsed as Partial<Ticket>;
    return typeof ticket.id === 'string' &&
      typeof ticket.path === 'string' &&
      typeof ticket.exp === 'number' &&
      Number.isFinite(ticket.exp) &&
      ticket.exp > now &&
      ticket.exp <= now + 8 * 60 * 60_000 &&
      (ticket.initial === undefined || typeof ticket.initial === 'boolean') &&
      safeTurboPath(ticket.path) === ticket.path
      ? { id: ticket.id, path: ticket.path, exp: ticket.exp, initial: ticket.initial }
      : null;
  } catch {
    return null;
  }
}

/** Rewrite the gateway playlist without exposing gateway credentials. Unsupported HLS features fall back. */
export function rewriteTurboManifest(text: string, path: string, makeUrl: (path: string) => string): string {
  if (!text.trimStart().startsWith('#EXTM3U') || text.length > 512 * 1024 || !safeTurboPath(path)) {
    throw new Error('Invalid HLS');
  }
  const base = GATEWAY + path;
  const rewrite = (value: string) => {
    if (value.includes('{$')) throw new Error('Unsupported HLS variable');
    if (isTuliproxCustomVideoPath(value, base)) throw new Error('Custom error video');
    const target = safeTurboPath(value, base);
    if (!target) throw new Error('Foreign HLS resource');
    return makeUrl(target);
  };
  return text
    .split(/\r?\n/)
    .map((line) => {
      if (!line.trim()) return line;
      if (!line.startsWith('#')) return rewrite(line.trim());
      if (
        /^#EXT-X-(?:SESSION-KEY|CONTENT-STEERING|DEFINE):/i.test(line) ||
        (/^#EXT-X-KEY:/i.test(line) && !/(?:^|[:,])METHOD=NONE(?:,|$)/i.test(line))
      ) {
        throw new Error('Unsupported encrypted or dynamic HLS');
      }
      if (/(?:^|[,:])(?:[A-Z-]*URI)=/i.test(line)) {
        const updated = line.replace(
          /(\b(?:[A-Z-]*URI)=)"([^"]+)"/gi,
          (_all, prefix: string, value: string) => prefix + '"' + rewrite(value) + '"'
        );
        if (/(?:^|[,:])(?:[A-Z-]*URI)=(?!")/i.test(updated)) {
          throw new Error('Unsupported URI attribute');
        }
        return updated;
      }
      return line;
    })
    .join('\n');
}

function parseAttr(line: string, name: string): string | null {
  const quoted = new RegExp(`(?:^|[:,])${name}="([^"]*)"`, 'i').exec(line);
  if (quoted) return quoted[1];
  const bare = new RegExp(`(?:^|[:,])${name}=([^,\\s]+)`, 'i').exec(line);
  return bare ? bare[1] : null;
}

/**
 * Parse single-variant or multi-variant ABR master playlists including #EXT-X-MEDIA
 * audio/subtitle renditions without stripping tracks. Rejects foreign hosts or
 * malformed dangling STREAM-INF entries.
 */
export function parseTurboMasterPlaylist(text: string, path: string): TurboMasterLayout {
  const lines = text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  if (lines[0] !== '#EXTM3U') {
    return { isMaster: false, variants: [], renditions: [], unsupportedReason: 'Invalid HLS' };
  }
  const base = GATEWAY + path;
  const variants: TurboMasterVariant[] = [];
  const renditions: TurboMasterRendition[] = [];
  let pendingStreamInf: string | null = null;
  let sawMasterTag = false;

  for (const line of lines.slice(1)) {
    if (/^#EXT-X-MEDIA:/i.test(line)) {
      sawMasterTag = true;
      const typeRaw = (parseAttr(line, 'TYPE') || '').toUpperCase();
      const groupId = parseAttr(line, 'GROUP-ID') || '';
      const name = parseAttr(line, 'NAME') || '';
      const language = parseAttr(line, 'LANGUAGE');
      const uriRaw = parseAttr(line, 'URI');
      const isDefault = (parseAttr(line, 'DEFAULT') || '').toUpperCase() === 'YES';

      if (typeRaw !== 'AUDIO' && typeRaw !== 'SUBTITLES' && typeRaw !== 'VIDEO' && typeRaw !== 'CLOSED-CAPTIONS') {
        return { isMaster: true, variants, renditions, unsupportedReason: 'Unsupported master layout' };
      }

      let safeRenditionPath: string | null = null;
      if (uriRaw) {
        safeRenditionPath = safeTurboPath(uriRaw, base);
        if (!safeRenditionPath || safeRenditionPath === path) {
          return { isMaster: true, variants, renditions, unsupportedReason: 'Foreign HLS resource' };
        }
      }
      renditions.push({
        type: typeRaw,
        groupId,
        name,
        language,
        path: safeRenditionPath,
        isDefault,
      });
      continue;
    }

    if (/^#EXT-X-STREAM-INF:/i.test(line)) {
      sawMasterTag = true;
      if (pendingStreamInf !== null) {
        return { isMaster: true, variants, renditions, unsupportedReason: 'Invalid HLS' };
      }
      pendingStreamInf = line;
      continue;
    }

    if (/^#EXT-X-(?:I-FRAME-STREAM-INF|IMAGE-STREAM-INF):/i.test(line)) {
      sawMasterTag = true;
      const uriRaw = parseAttr(line, 'URI');
      if (uriRaw && !safeTurboPath(uriRaw, base)) {
        return { isMaster: true, variants, renditions, unsupportedReason: 'Foreign HLS resource' };
      }
      continue;
    }

    if (!line.startsWith('#')) {
      if (pendingStreamInf === null) {
        if (sawMasterTag) {
          return { isMaster: true, variants, renditions, unsupportedReason: 'Invalid HLS' };
        }
        continue;
      }
      const target = safeTurboPath(line, base);
      if (!target || target === path) {
        return { isMaster: true, variants, renditions, unsupportedReason: 'Foreign HLS resource' };
      }
      const bw = Number(parseAttr(pendingStreamInf, 'BANDWIDTH') || 0);
      variants.push({
        path: target,
        bandwidth: Number.isFinite(bw) ? bw : 0,
        resolution: parseAttr(pendingStreamInf, 'RESOLUTION'),
        codecs: parseAttr(pendingStreamInf, 'CODECS'),
        audioGroup: parseAttr(pendingStreamInf, 'AUDIO'),
        subtitleGroup: parseAttr(pendingStreamInf, 'SUBTITLES'),
      });
      pendingStreamInf = null;
    }
  }

  if (pendingStreamInf !== null) {
    return { isMaster: true, variants, renditions, unsupportedReason: 'Invalid HLS' };
  }

  if (!sawMasterTag) {
    return { isMaster: false, variants: [], renditions: [] };
  }
  if (variants.length === 0) {
    return { isMaster: true, variants, renditions, unsupportedReason: 'Invalid HLS' };
  }
  return { isMaster: true, variants, renditions };
}

/**
 * Inspect a media playlist (live rolling window or VOD, TS or fMP4 with EXT-X-MAP,
 * EXT-X-DISCONTINUITY, EXT-X-MEDIA-SEQUENCE, EXT-X-BYTERANGE).
 */
export function inspectTurboMediaPlaylist(text: string, path?: string): TurboMediaTimelineSummary {
  const lines = text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  const invalid: TurboMediaTimelineSummary = {
    valid: false,
    segmentCount: 0,
    isVod: false,
    hasDiscontinuity: false,
    hasInitMap: false,
    initMapPath: null,
    firstSegmentPath: null,
    mediaSequence: 0,
    targetDurationSec: null,
  };
  if (lines[0] !== '#EXTM3U') return invalid;

  const base = path ? GATEWAY + path : null;
  let pending = false;
  let segments = 0;
  let isVod = false;
  let hasDiscontinuity = false;
  let hasInitMap = false;
  let initMapPath: string | null = null;
  let firstSegmentPath: string | null = null;
  let mediaSequence = 0;
  let targetDurationSec: number | null = null;

  for (const line of lines.slice(1)) {
    if (/^#EXT-X-(?:STREAM-INF|I-FRAME-STREAM-INF|MEDIA):/i.test(line)) return invalid;
    if (/^#EXT-X-ENDLIST$/i.test(line) || /^#EXT-X-PLAYLIST-TYPE:\s*VOD$/i.test(line)) {
      isVod = true;
      continue;
    }
    if (/^#EXT-X-DISCONTINUITY(?:-SEQUENCE:|$)/i.test(line)) {
      hasDiscontinuity = true;
      continue;
    }
    if (/^#EXT-X-MEDIA-SEQUENCE:(\d+)$/i.test(line)) {
      mediaSequence = Number.parseInt(line.split(':')[1] || '0', 10) || 0;
      continue;
    }
    if (/^#EXT-X-TARGETDURATION:(\d+(?:\.\d+)?)$/i.test(line)) {
      const td = Number(line.split(':')[1]);
      if (Number.isFinite(td) && td > 0) targetDurationSec = td;
      continue;
    }
    if (/^#EXT-X-MAP:/i.test(line)) {
      const uriRaw = parseAttr(line, 'URI');
      if (!uriRaw) return invalid;
      hasInitMap = true;
      if (base && !initMapPath) {
        const resolved = safeTurboPath(uriRaw, base);
        if (!resolved) return invalid;
        initMapPath = resolved;
      }
      continue;
    }
    if (line.startsWith('#EXTINF:')) {
      const match = /^#EXTINF:(\d+(?:\.\d+)?)(?:,.*)?$/.exec(line);
      if (pending || !match || !Number.isFinite(Number(match[1])) || Number(match[1]) <= 0) {
        return invalid;
      }
      pending = true;
    } else if (!line.startsWith('#')) {
      if (!pending) return invalid;
      if (base) {
        if (isTuliproxCustomVideoPath(line, base)) {
          return { ...invalid, customErrorVideo: true };
        }
        if (!firstSegmentPath) {
          const resolved = safeTurboPath(line, base);
          if (!resolved) return invalid;
          firstSegmentPath = resolved;
        }
      }
      pending = false;
      segments++;
    }
  }

  if (segments <= 0 || pending) return invalid;
  return {
    valid: true,
    segmentCount: segments,
    isVod,
    hasDiscontinuity,
    hasInitMap,
    initMapPath,
    firstSegmentPath,
    mediaSequence,
    targetDurationSec,
  };
}

/**
 * Require a complete media timeline, not merely an HTTP 200 playlist.
 * A master, dangling EXTINF, or URI without a duration must not be
 * advertised as a playable media playlist. LL-HLS-only playlists use legacy.
 */
export function hasCompleteTurboMediaTimeline(text: string): boolean {
  return inspectTurboMediaPlaylist(text).valid;
}

export const TURBO_GATEWAY_ORIGIN = GATEWAY;
