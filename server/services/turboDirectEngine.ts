/**
 * @module server/services/turboDirectEngine
 * @description Encrypted direct-origin ticket sealing, DNS-rebinding-safe outbound HTTP fetching,
 * direct HLS manifest inspection/rewriting, and bounded predictive prewarm controller for
 * RiffanTV Turbo Edge Direct (multi-variant TDT masters, authorized live sports, and VOD).
 */
import dns from 'node:dns/promises';
import net from 'node:net';
import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';
import { Agent, fetch as undiciFetch, type Response as UndiciResponse } from 'undici';
import {
  isDisallowedHostnameSyntax,
  isPrivateIpAddress,
  isSafePublicHttpUrl,
} from '../utils/ssrfGuard.ts';
import {
  enforceRangePolicy,
  resolveDomainHeaderProfile,
  stripProxyAndInternalHeaders,
} from '../routes/proxies/domainHeaderProfiles.ts';
import type { TurboKind } from './turboStreamRouting.ts';

export type DirectResourceKind = TurboKind | 'aes-key';

export interface DirectTurboTicket {
  m: 'direct';
  id: string;
  url: string;
  kind: DirectResourceKind;
  exp: number;
  referer?: string;
  initial?: boolean;
  sourceUrl?: string;
}

export interface DirectMasterVariant {
  url: string;
  bandwidth: number;
  height: number | null;
}

export interface DirectHlsInspection {
  valid: boolean;
  isMaster: boolean;
  isVod: boolean;
  segmentCount: number;
  variants: DirectMasterVariant[];
  initMapUrl: string | null;
  firstSegmentUrl: string | null;
  unsupportedReason?: string;
}

export interface PinnedFetchResult {
  response: Response | UndiciResponse;
  finalUrl: string;
  redirectCount: number;
}

const DIRECT_TICKET_MAX_TTL_MS = 4 * 60 * 60_000;
const DIRECT_TICKET_RENEWAL_THRESHOLD_MS = 2 * 60 * 60_000;
const MAX_REDIRECT_HOPS = 5;
const PROMO_TRAP_RE = /(?:1001tv|canal_?1001|promo[_-]?1001|\/1001\/)/i;
const VALID_DIRECT_KINDS = new Set<DirectResourceKind>([
  'live-hls',
  'vod-hls',
  'live-ts',
  'vod-mp4',
  'aes-key',
]);

// Bounded keep-alive pool for verified public origins (used by both main app and riffan-turbo-edge).
const DIRECT_MAX_CONNECTIONS = Math.max(
  8,
  Math.min(64, Number(process.env.TURBOSTREAM_DIRECT_MAX_CONNECTIONS) || 32)
);

const pinnedLookupHostCache = new Map<string, { address: string; family: 4 | 6; expiresAt: number }>();
const PINNED_DNS_TTL_MS = 60_000;
const MAX_PINNED_DNS_ENTRIES = 512;

export function clearPinnedDnsCacheForTest(): void {
  pinnedLookupHostCache.clear();
}

function isLocalBenchmarkUrlAllowed(rawUrl: string): boolean {
  if (!process.env.VITEST && process.env.TURBOSTREAM_BENCHMARK_LOCAL !== '1') return false;
  const allowLocal = process.env.TURBOSTREAM_DIRECT_ALLOW_LOOPBACK_FOR_TEST === '1';
  if (!allowLocal) return false;
  try {
    const u = new URL(rawUrl);
    return u.protocol === 'http:' && (u.hostname === '127.0.0.1' || u.hostname === 'localhost');
  } catch {
    return false;
  }
}

export function sanitizeDirectReferer(rawReferer: string | undefined): string | undefined {
  if (!rawReferer) return undefined;
  if (/[\r\n\0]/.test(rawReferer)) return undefined;
  const clean = rawReferer.trim();
  if (!clean || clean.length > 1024) return undefined;
  if (!isSafePublicHttpUrl(clean) && !isLocalBenchmarkUrlAllowed(clean)) return undefined;
  const stripped = stripProxyAndInternalHeaders({ Referer: clean });
  return stripped.Referer;
}

export function isValidDirectTargetUrl(rawUrl: string): boolean {
  if (!rawUrl || rawUrl.length > 4096 || /[\u0000-\u0020\\]/.test(rawUrl)) return false;
  if (isLocalBenchmarkUrlAllowed(rawUrl)) return true;
  if (!isSafePublicHttpUrl(rawUrl)) return false;
  try {
    const parsed = new URL(rawUrl);
    return !parsed.hash;
  } catch {
    return false;
  }
}

export function computeDirectRouteId(url: string, kind: DirectResourceKind, referer?: string): string {
  return createHash('sha256')
    .update(`direct\0${url}\0${kind}\0${referer || ''}`)
    .digest('hex')
    .slice(0, 32);
}

/**
 * Seal an encrypted, authenticated AES-256-GCM ticket for Turbo Edge Direct.
 * Clients cannot forge, modify, or inject arbitrary target URLs or headers.
 */
export function sealDirectTurboTicket(
  key: Buffer,
  params: {
    id?: string;
    url: string;
    kind: DirectResourceKind;
    referer?: string;
    initial?: boolean;
    sourceUrl?: string;
  },
  now = Date.now(),
  ttlMs = DIRECT_TICKET_MAX_TTL_MS
): string {
  if (key.length !== 32) throw new Error('Invalid direct ticket key');
  if (!VALID_DIRECT_KINDS.has(params.kind) || !isValidDirectTargetUrl(params.url)) {
    throw new Error('Invalid direct target URL');
  }
  const safeReferer = sanitizeDirectReferer(params.referer);
  const safeSourceUrl =
    params.initial && params.sourceUrl && isValidDirectTargetUrl(params.sourceUrl)
      ? params.sourceUrl
      : undefined;
  const boundedTtl = Math.max(30_000, Math.min(DIRECT_TICKET_MAX_TTL_MS, Math.floor(ttlMs)));
  const id = params.id && /^[a-f0-9]{16,64}$/i.test(params.id)
    ? params.id
    : computeDirectRouteId(params.url, params.kind, safeReferer);

  const payload: DirectTurboTicket = {
    m: 'direct',
    id,
    url: params.url,
    kind: params.kind,
    exp: now + boundedTtl,
    ...(safeReferer ? { referer: safeReferer } : {}),
    ...(params.initial ? { initial: true } : {}),
    ...(safeSourceUrl ? { sourceUrl: safeSourceUrl } : {}),
  };

  const nonce = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, nonce);
  const encrypted = Buffer.concat([cipher.update(JSON.stringify(payload), 'utf8'), cipher.final()]);
  return Buffer.concat([nonce, cipher.getAuthTag(), encrypted]).toString('base64url');
}

export function openDirectTurboTicket(
  key: Buffer,
  raw: string,
  now = Date.now()
): DirectTurboTicket | null {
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
    const rec = parsed as Partial<DirectTurboTicket>;
    if (rec.m !== 'direct') return null;
    if (
      typeof rec.id !== 'string' ||
      !/^[a-f0-9]{16,64}$/i.test(rec.id) ||
      typeof rec.url !== 'string' ||
      !isValidDirectTargetUrl(rec.url) ||
      typeof rec.kind !== 'string' ||
      !VALID_DIRECT_KINDS.has(rec.kind as DirectResourceKind) ||
      typeof rec.exp !== 'number' ||
      !Number.isFinite(rec.exp) ||
      rec.exp <= now ||
      rec.exp > now + DIRECT_TICKET_MAX_TTL_MS
    ) {
      return null;
    }
    if (rec.initial !== undefined && typeof rec.initial !== 'boolean') return null;
    const safeReferer = rec.referer !== undefined ? sanitizeDirectReferer(rec.referer) : undefined;
    if (rec.referer !== undefined && !safeReferer) return null;
    const safeSourceUrl =
      rec.sourceUrl !== undefined && isValidDirectTargetUrl(rec.sourceUrl)
        ? rec.sourceUrl
        : undefined;
    if (rec.sourceUrl !== undefined && !safeSourceUrl) return null;

    return {
      m: 'direct',
      id: rec.id,
      url: rec.url,
      kind: rec.kind as DirectResourceKind,
      exp: rec.exp,
      ...(safeReferer ? { referer: safeReferer } : {}),
      ...(rec.initial !== undefined ? { initial: rec.initial } : {}),
      ...(safeSourceUrl ? { sourceUrl: safeSourceUrl } : {}),
    };
  } catch {
    return null;
  }
}

export function shouldRenewDirectTicket(ticket: DirectTurboTicket, now = Date.now()): boolean {
  return ticket.exp - now < DIRECT_TICKET_RENEWAL_THRESHOLD_MS;
}

/**
 * Resolves DNS and verifies that EVERY returned IP is globally routable (non-private,
 * non-loopback, non-metadata, non-CGNAT), returning a pinned IP for socket connection
 * to prevent DNS rebinding TOCTOU attacks.
 */
export async function resolveAndPinPublicIp(
  rawUrl: string
): Promise<{ url: URL; pinnedAddress: string; pinnedFamily: 4 | 6 }> {
  if (!isValidDirectTargetUrl(rawUrl)) {
    throw new Error('Forbidden direct target');
  }
  const parsed = new URL(rawUrl);
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('Forbidden direct target');
  }
  if (parsed.username || parsed.password || parsed.hash) {
    throw new Error('Forbidden direct target');
  }

  const host = parsed.hostname.replace(/^\[|\]$/g, '').toLowerCase();
  if (isLocalBenchmarkUrlAllowed(rawUrl)) {
    return { url: parsed, pinnedAddress: '127.0.0.1', pinnedFamily: 4 };
  }

  if (isDisallowedHostnameSyntax(host)) {
    throw new Error('Forbidden direct target');
  }

  const ipVer = net.isIP(host);
  if (ipVer === 4 || ipVer === 6) {
    if (isPrivateIpAddress(host)) throw new Error('Forbidden direct target');
    return { url: parsed, pinnedAddress: host, pinnedFamily: ipVer };
  }

  const now = Date.now();
  const cached = pinnedLookupHostCache.get(host);
  if (cached && cached.expiresAt > now) {
    return { url: parsed, pinnedAddress: cached.address, pinnedFamily: cached.family };
  }

  const records = await dns.lookup(host, { all: true });
  if (!records || records.length === 0) {
    throw new Error('Gateway unavailable');
  }
  for (const rec of records) {
    if (isPrivateIpAddress(rec.address)) {
      throw new Error('Forbidden direct target');
    }
  }
  const preferred = records.find((r) => r.family === 4) || records[0];
  const family: 4 | 6 = preferred.family === 6 ? 6 : 4;
  if (pinnedLookupHostCache.size >= MAX_PINNED_DNS_ENTRIES) {
    const oldest = pinnedLookupHostCache.keys().next().value;
    if (oldest) pinnedLookupHostCache.delete(oldest);
  }
  pinnedLookupHostCache.set(host, {
    address: preferred.address,
    family,
    expiresAt: now + PINNED_DNS_TTL_MS,
  });
  return { url: parsed, pinnedAddress: preferred.address, pinnedFamily: family };
}

function createPinnedDirectAgent(): Agent {
  return new Agent({
    connections: DIRECT_MAX_CONNECTIONS,
    keepAliveTimeout: 20_000,
    keepAliveMaxTimeout: 45_000,
    pipelining: 1,
    connect: {
      timeout: 3500,
      lookup: (hostname, _options, callback) => {
        const clean = hostname.trim().toLowerCase().replace(/^\[|\]$/g, '');
        const cached = pinnedLookupHostCache.get(clean);
        if (cached && cached.expiresAt > Date.now()) {
          callback(null, [{ address: cached.address, family: cached.family }]);
          return;
        }
        if (clean === '127.0.0.1' && isLocalBenchmarkUrlAllowed(`http://${clean}:80/`)) {
          callback(null, [{ address: '127.0.0.1', family: 4 }]);
          return;
        }
        void dns
          .lookup(clean, { all: true })
          .then((records) => {
            if (!records.length || records.some((r) => isPrivateIpAddress(r.address))) {
              callback(new Error('Forbidden direct target'), []);
              return;
            }
            const preferred = records.find((r) => r.family === 4) || records[0];
            const family: 4 | 6 = preferred.family === 6 ? 6 : 4;
            pinnedLookupHostCache.set(clean, {
              address: preferred.address,
              family,
              expiresAt: Date.now() + PINNED_DNS_TTL_MS,
            });
            callback(null, [{ address: preferred.address, family }]);
          })
          .catch((err: unknown) => {
            callback(err instanceof Error ? err : new Error('DNS lookup failed'), []);
          });
      },
    },
  });
}

const directOriginAgent = createPinnedDirectAgent();

export async function closeTurboDirectPool(): Promise<void> {
  await directOriginAgent.close().catch(() => undefined);
}

function stripCrossOriginHeaders(
  headers: Record<string, string>,
  prevUrl: URL,
  nextUrl: URL
): Record<string, string> {
  if (prevUrl.origin === nextUrl.origin) return headers;
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(headers)) {
    const lower = k.toLowerCase();
    if (lower === 'authorization' || lower === 'cookie' || lower === 'origin' || lower === 'host') {
      continue;
    }
    out[k] = v;
  }
  return out;
}

/**
 * Fetch an external media origin safely: pins public DNS IP on every hop (anti-SSRF and
 * anti-DNS-rebinding), follows up to 5 redirects manually, and strips sensitive headers
 * when crossing origins.
 */
export async function fetchDirectOriginSafely(
  initialUrl: string,
  options: {
    method: 'GET' | 'HEAD';
    signal: AbortSignal;
    referer?: string;
    range?: string;
    isManifest?: boolean;
  }
): Promise<PinnedFetchResult> {
  let currentUrl = initialUrl;
  let currentMethod = options.method;
  const profile = resolveDomainHeaderProfile(
    initialUrl,
    options.referer ? { Referer: options.referer } : undefined
  );
  let headers = enforceRangePolicy(
    initialUrl,
    stripProxyAndInternalHeaders({
      ...profile.headers,
      'Accept-Encoding': 'identity',
      ...(options.range ? { Range: options.range } : {}),
    }),
    { isManifest: options.isManifest }
  );

  for (let hop = 0; hop <= MAX_REDIRECT_HOPS; hop++) {
    const { url: safeUrl } = await resolveAndPinPublicIp(currentUrl);
    const res: Response | UndiciResponse =
      process.env.VITEST && 'mock' in globalThis.fetch
        ? await globalThis.fetch(safeUrl.href, {
            method: currentMethod,
            redirect: 'manual',
            signal: options.signal,
            headers,
          })
        : await undiciFetch(safeUrl.href, {
            method: currentMethod,
            redirect: 'manual',
            signal: options.signal,
            headers,
            dispatcher: directOriginAgent,
          });

    if (res.status >= 300 && res.status < 400) {
      const location = res.headers.get('location');
      await res.body?.cancel().catch(() => undefined);
      if (!location) {
        return { response: res, finalUrl: safeUrl.href, redirectCount: hop };
      }
      let nextUrl: URL;
      try {
        nextUrl = new URL(location, safeUrl);
      } catch {
        throw new Error('Forbidden direct target');
      }
      headers = stripCrossOriginHeaders(headers, safeUrl, nextUrl);
      if (res.status === 303 && currentMethod !== 'HEAD') {
        currentMethod = 'GET';
      }
      currentUrl = nextUrl.href;
      continue;
    }

    return { response: res, finalUrl: safeUrl.href, redirectCount: hop };
  }

  throw new Error('Gateway unavailable');
}

function parseHlsAttr(line: string, name: string): string | null {
  const quoted = new RegExp(`(?:^|[:,])${name}="([^"]*)"`, 'i').exec(line);
  if (quoted) return quoted[1];
  const bare = new RegExp(`(?:^|[:,])${name}=([^,\\s]+)`, 'i').exec(line);
  return bare ? bare[1] : null;
}

function parseHeightFromResolution(resolution: string | null): number | null {
  if (!resolution) return null;
  const match = /^\d+x(\d+)$/i.exec(resolution.trim());
  if (!match) return null;
  const h = Number.parseInt(match[1], 10);
  return Number.isFinite(h) && h > 0 ? h : null;
}

function appendEasyBroadcastTokenIfNeeded(resolvedUrl: string, baseUrl: string): string {
  try {
    const parsedBase = new URL(baseUrl);
    if (
      /(\.|^)easybroadcast\.io$/i.test(parsedBase.hostname) &&
      parsedBase.searchParams.has('token') &&
      !/[?&]token=/i.test(resolvedUrl)
    ) {
      const qs = parsedBase.search.replace(/^\?/, '');
      return `${resolvedUrl}${resolvedUrl.includes('?') ? '&' : '?'}${qs}`;
    }
  } catch {
    // ignore
  }
  return resolvedUrl;
}

function resolveSafeHlsUri(rawUri: string, baseUrl: string): string | null {
  if (!rawUri || rawUri.includes('{$') || /[\u0000-\u0020\\]/.test(rawUri)) return null;
  try {
    const resolved = appendEasyBroadcastTokenIfNeeded(new URL(rawUri, baseUrl).href, baseUrl);
    return isValidDirectTargetUrl(resolved) ? resolved : null;
  } catch {
    return null;
  }
}

/**
 * Inspect a direct-origin HLS master or media playlist.
 * Preserves full ABR ladders and audio/subtitle renditions while rejecting DRM,
 * promo traps, malformed timelines, and non-public/unsafe URIs.
 */
export function inspectDirectHlsPlaylist(text: string, baseUrl: string): DirectHlsInspection {
  const invalid = (unsupportedReason?: string): DirectHlsInspection => ({
    valid: false,
    isMaster: false,
    isVod: false,
    segmentCount: 0,
    variants: [],
    initMapUrl: null,
    firstSegmentUrl: null,
    unsupportedReason,
  });

  if (!text || text.length > 512 * 1024) return invalid('Oversize manifest');
  if (PROMO_TRAP_RE.test(text)) return invalid('Custom error video');

  const lines = text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  if (lines[0] !== '#EXTM3U') return invalid('Invalid HLS');

  let sawMasterTag = false;
  let pendingStreamInf: string | null = null;
  let pendingExtinf = false;
  let isVod = false;
  let segments = 0;
  let initMapUrl: string | null = null;
  let firstSegmentUrl: string | null = null;
  const variants: DirectMasterVariant[] = [];

  for (const line of lines.slice(1)) {
    if (/^#EXT-X-(?:SESSION-KEY|CONTENT-STEERING|DEFINE):/i.test(line)) {
      return invalid('Unsupported encrypted or dynamic HLS');
    }
    if (/^#EXT-X-KEY:/i.test(line)) {
      const method = (parseHlsAttr(line, 'METHOD') || '').toUpperCase();
      const keyFormat = (parseHlsAttr(line, 'KEYFORMAT') || '').toLowerCase();
      if (method === 'NONE') continue;
      if (method !== 'AES-128' || (keyFormat && keyFormat !== 'identity')) {
        return invalid('Unsupported encrypted or dynamic HLS');
      }
      const keyUri = parseHlsAttr(line, 'URI');
      if (!keyUri || !resolveSafeHlsUri(keyUri, baseUrl)) {
        return invalid('Foreign HLS resource');
      }
      continue;
    }
    if (/^#EXT-X-MEDIA:/i.test(line)) {
      sawMasterTag = true;
      const uriRaw = parseHlsAttr(line, 'URI');
      if (uriRaw && !resolveSafeHlsUri(uriRaw, baseUrl)) {
        return invalid('Foreign HLS resource');
      }
      continue;
    }
    if (/^#EXT-X-STREAM-INF:/i.test(line)) {
      sawMasterTag = true;
      if (pendingStreamInf !== null) return invalid('Invalid HLS');
      pendingStreamInf = line;
      continue;
    }
    if (/^#EXT-X-(?:I-FRAME-STREAM-INF|IMAGE-STREAM-INF):/i.test(line)) {
      sawMasterTag = true;
      const uriRaw = parseHlsAttr(line, 'URI');
      if (uriRaw && !resolveSafeHlsUri(uriRaw, baseUrl)) {
        return invalid('Foreign HLS resource');
      }
      continue;
    }
    if (/^#EXT-X-ENDLIST$/i.test(line) || /^#EXT-X-PLAYLIST-TYPE:\s*VOD$/i.test(line)) {
      isVod = true;
      continue;
    }
    if (/^#EXT-X-MAP:/i.test(line)) {
      const uriRaw = parseHlsAttr(line, 'URI');
      if (!uriRaw) return invalid('Invalid HLS');
      const resolved = resolveSafeHlsUri(uriRaw, baseUrl);
      if (!resolved) return invalid('Foreign HLS resource');
      if (!initMapUrl) initMapUrl = resolved;
      continue;
    }
    if (line.startsWith('#EXTINF:')) {
      const match = /^#EXTINF:(\d+(?:\.\d+)?)(?:,.*)?$/.exec(line);
      if (pendingExtinf || !match || !Number.isFinite(Number(match[1])) || Number(match[1]) <= 0) {
        return invalid('Invalid HLS');
      }
      pendingExtinf = true;
      continue;
    }
    if (!line.startsWith('#')) {
      const resolved = resolveSafeHlsUri(line, baseUrl);
      if (!resolved) return invalid('Foreign HLS resource');
      if (pendingStreamInf !== null) {
        const bw = Number(parseHlsAttr(pendingStreamInf, 'BANDWIDTH') || 0);
        variants.push({
          url: resolved,
          bandwidth: Number.isFinite(bw) ? bw : 0,
          height: parseHeightFromResolution(parseHlsAttr(pendingStreamInf, 'RESOLUTION')),
        });
        pendingStreamInf = null;
        continue;
      }
      if (sawMasterTag) return invalid('Invalid HLS');
      if (!pendingExtinf) return invalid('Invalid HLS');
      if (!firstSegmentUrl) firstSegmentUrl = resolved;
      pendingExtinf = false;
      segments++;
    }
  }

  if (pendingStreamInf !== null || pendingExtinf) return invalid('Invalid HLS');
  if (sawMasterTag) {
    if (variants.length === 0) return invalid('Invalid HLS');
    return {
      valid: true,
      isMaster: true,
      isVod,
      segmentCount: 0,
      variants,
      initMapUrl: null,
      firstSegmentUrl: null,
    };
  }
  if (segments <= 0) return invalid('Invalid HLS');
  return {
    valid: true,
    isMaster: false,
    isVod,
    segmentCount: segments,
    variants: [],
    initMapUrl,
    firstSegmentUrl,
  };
}

/**
 * Rewrite every URI in a direct-origin HLS playlist into sealed Turbo Edge tickets.
 * Never exposes raw upstream URLs or internal referers to the client.
 */
export function rewriteDirectHlsManifest(
  text: string,
  baseUrl: string,
  isVodHint: boolean,
  makeTicketUrl: (targetUrl: string, kind: DirectResourceKind) => string
): string {
  const inspection = inspectDirectHlsPlaylist(text, baseUrl);
  if (!inspection.valid) {
    throw new Error(inspection.unsupportedReason || 'Invalid HLS');
  }
  const playlistKind: DirectResourceKind = isVodHint || inspection.isVod ? 'vod-hls' : 'live-hls';
  const lines = text.split(/\r?\n/);
  let nextLineIsVariant = false;

  return lines
    .map((line) => {
      const trimmed = line.trim();
      if (!trimmed) return line;

      if (trimmed.startsWith('#')) {
        if (/^#EXT-X-STREAM-INF:/i.test(trimmed)) {
          nextLineIsVariant = true;
        }
        if (/(?:^|[,:])(?:[A-Z-]*URI)=/i.test(trimmed)) {
          const isKeyTag = /^#EXT-X-KEY:/i.test(trimmed);
          const isMapTag = /^#EXT-X-MAP:/i.test(trimmed);
          const isMediaTag = /^#EXT-X-MEDIA:/i.test(trimmed);
          const updated = line.replace(
            /(\b(?:[A-Z-]*URI)=)"([^"]+)"/gi,
            (_all, prefix: string, uriVal: string) => {
              const resolved = resolveSafeHlsUri(uriVal, baseUrl);
              if (!resolved) throw new Error('Foreign HLS resource');
              let kind: DirectResourceKind;
              if (isKeyTag) kind = 'aes-key';
              else if (isMapTag) kind = 'vod-mp4';
              else if (isMediaTag || /\.m3u8(?:\?|$)/i.test(resolved)) kind = playlistKind;
              else kind = isVodHint || inspection.isVod ? 'vod-mp4' : 'live-ts';
              return `${prefix}"${makeTicketUrl(resolved, kind)}"`;
            }
          );
          if (/(?:^|[,:])(?:[A-Z-]*URI)=(?!")/i.test(updated)) {
            throw new Error('Unsupported URI attribute');
          }
          return updated;
        }
        return line;
      }

      const resolved = resolveSafeHlsUri(trimmed, baseUrl);
      if (!resolved) throw new Error('Foreign HLS resource');
      const isPlaylist = nextLineIsVariant || /\.m3u8(?:\?|$)/i.test(resolved);
      nextLineIsVariant = false;
      const segKind: DirectResourceKind = isPlaylist
        ? playlistKind
        : /\.(?:m4s|mp4|cmfv|cmfa)(?:\?|$)/i.test(resolved)
          ? 'vod-mp4'
          : 'live-ts';
      return makeTicketUrl(resolved, segKind);
    })
    .join('\n');
}

/**
 * Select at most two variants to prewarm after serving a master playlist:
 * 1) A fast-start variant (~700 Kbps - 2.5 Mbps, or lowest available) for instant first frame
 * 2) The top ABR rung (<= 1080p) so the adaptive ramp-up also hits L1 cache.
 */
export function selectPrewarmVariants(variants: DirectMasterVariant[]): DirectMasterVariant[] {
  if (variants.length === 0) return [];
  if (variants.length === 1) return [variants[0]];

  const sorted = [...variants].sort((a, b) => a.bandwidth - b.bandwidth);
  const fastStart =
    sorted.find((v) => v.bandwidth >= 650_000 && v.bandwidth <= 2_600_000) || sorted[0];

  const hdCandidates = sorted.filter((v) => v.height === null || v.height <= 1080);
  const topHd =
    hdCandidates.length > 0 ? hdCandidates[hdCandidates.length - 1] : sorted[sorted.length - 1];

  const selected: DirectMasterVariant[] = [fastStart];
  if (topHd && topHd.url !== fastStart.url) {
    selected.push(topHd);
  }
  return selected;
}

/**
 * Strict bounded concurrency controller for background predictive prewarming.
 * Guarantees prewarming never saturates sockets, CPU, or RAM during traffic bursts.
 */
export class BoundedPrewarmController {
  private activeCount = 0;
  private readonly maxConcurrent: number;
  private totalStarted = 0;
  private totalSkippedBackpressure = 0;
  private totalSucceeded = 0;
  private totalFailed = 0;

  constructor(maxConcurrent = 4) {
    this.maxConcurrent = Math.max(1, Math.min(8, Math.floor(maxConcurrent)));
  }

  schedule(task: () => Promise<void>, underBackpressure: boolean): boolean {
    if (underBackpressure || this.activeCount >= this.maxConcurrent) {
      this.totalSkippedBackpressure++;
      return false;
    }
    this.activeCount++;
    this.totalStarted++;
    void task()
      .then(() => {
        this.totalSucceeded++;
      })
      .catch(() => {
        this.totalFailed++;
      })
      .finally(() => {
        this.activeCount = Math.max(0, this.activeCount - 1);
      });
    return true;
  }

  getStats() {
    return {
      active: this.activeCount,
      maxConcurrent: this.maxConcurrent,
      started: this.totalStarted,
      skippedBackpressure: this.totalSkippedBackpressure,
      succeeded: this.totalSucceeded,
      failed: this.totalFailed,
    };
  }
}
