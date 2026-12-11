/**
 * @module server/services/futbolVivoService
 * @description Scrapes live sports matches and stream signals from https://futbolvivo.tv/
 * (cdn.strm-api.org Latin, Kora Soccer, and GSC feeds), resolves direct HLS playlists
 * across kora-plus.mov / kora-plus.li / gooz.aapmains.net, and transparently unwraps
 * PNG-encapsulated TikTok CDN MPEG-TS segments into standard video/mp2t.
 */
import crypto from 'crypto';
import zlib from 'zlib';
import { curlGetText, type TrackRecord } from '../extractors/httpHelpers.ts';
import {
  isSafePublicHttpUrl,
  safeFetchFollowingRedirects,
  validateSafeOutboundUrl,
} from '../utils/ssrfGuard.ts';
import { logger } from '../utils/logger.ts';

const CHROME_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

// Public client-side transport obfuscation constants published in https://futbolvivo.tv/ HTML
const FUTBOLVIVO_TRANSPORT_KEY = Buffer.from(
  'vqW3n/yB1R+GwSPc4kJs2dCkV7kRmXaNy3lQ/3XkHJI=',
  'base64'
);
const ALPH_OUT = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
const ALPH_IN = 'MiljRIn9PX1o63wGBYTtFsKmEkSur-pC_U02cvzAdy5e8ZqLDgJ4OhVN7QbHxfWa';

const STRM_API_BASE = 'https://cdn.strm-api.org/api/v1';
const DEFAULT_KORA_EDGES = ['a11', 'a12', 'a13', 'a14', 'a16'] as const;
const DEFAULT_LATIN_EDGE_DOMAIN = 'kora-plus.mov';
const DEFAULT_SOCCER_EDGE_DOMAIN = 'kora-plus.li';

const CATALOG_TTL_MS = 75_000;
const CATALOG_STALE_MAX_MS = 10 * 60_000;
const KORA_DETAIL_TTL_MS = 120_000;
const SEGMENT_CACHE_TTL_MS = 18_000;
const SUB_PLAYLIST_TTL_MS = 20 * 60_000;
const SEGMENT_REGISTRY_TTL_MS = 5 * 60_000;
const MAX_SIGNAL_REGISTRY = 2000;
const MAX_RESOLVED_PLAYLIST_CACHE = 800;
const MAX_SUB_REGISTRY = 1200;
const MAX_SEG_REGISTRY = 3000;
const MAX_SEG_CACHE = 80;
const MAX_SEGMENT_BYTES = 16 * 1024 * 1024;
const VALID_TOKEN_RE = /^[a-zA-Z0-9_-]{8,64}$/;

export type FutbolVivoSignalKind =
  | 'framelatin'
  | 'framecenter'
  | 'kora_edge'
  | 'gooz'
  | 'player_embed';
export type FutbolVivoSportKind = 'soccer' | 'basketball' | 'motor' | 'tennis' | 'other';

export interface FutbolVivoSignal {
  token: string;
  kind: FutbolVivoSignalKind;
  chId: string;
  edgeDomain: string;
  edges: string[];
  label: string;
  rawName: string;
  lang: 'ES' | 'EN' | 'PT' | 'AR';
  quality: '1080p' | '720p';
  health: 'ok' | 'unknown' | 'down';
  sourceUrl: string;
  resolverType: 'tdt_hls';
  priorityScore: number;
}

export interface FutbolVivoMatch {
  id: string;
  source: 'latin' | 'kora' | 'gsc';
  sport: FutbolVivoSportKind;
  leagueName: string;
  homeTeam: string;
  awayTeam: string;
  title: string;
  homeLogo?: string;
  awayLogo?: string;
  kickoffMs: number;
  kickoffIso?: string;
  timeStr: string;
  isLive: boolean;
  isFinished: boolean;
  signals: FutbolVivoSignal[];
}

export interface FutbolVivoCatalogSnapshot {
  fetchedAt: number;
  matches: FutbolVivoMatch[];
  counts: {
    latin: number;
    kora: number;
    gsc: number;
    totalSignals: number;
  };
}

interface RegisteredSignalTarget {
  token: string;
  kind: FutbolVivoSignalKind;
  chId: string;
  edgeDomain: string;
  edges: string[];
  embedReferer?: string;
  fallbackPlayerUrls?: string[];
  label: string;
  lang: 'ES' | 'EN' | 'PT' | 'AR';
  updatedAt: number;
}

interface ResolvedUpstreamPlaylist {
  m3uUrl: string;
  referer: string;
  origin?: string;
  expiresAtMs: number;
  resolvedAtMs: number;
  viaFallbackPlayer?: boolean;
}

interface RegisteredSubPlaylist {
  url: string;
  referer: string;
  origin?: string;
  createdAt: number;
}

interface RegisteredSegment {
  url: string;
  referer: string;
  origin?: string;
  createdAt: number;
}

interface CachedSegmentEntry {
  buffer: Buffer;
  contentType: string;
  status: number;
  ts: number;
}

interface RawLatinStream {
  id?: string;
  name?: string;
  language?: string;
  hd?: boolean;
  embed_url?: string;
  real_url?: string | null;
  origin?: string;
  health?: string;
}

interface RawLatinMatch {
  id?: string | number;
  title?: string;
  name?: string;
  league?: string;
  sport?: string;
  starts_at?: string;
  live?: boolean;
  finished?: boolean;
  home?: { name?: string; badge?: string | null };
  away?: { name?: string; badge?: string | null };
  team_home?: string;
  team_away?: string;
  streams?: RawLatinStream[];
}

interface RawKoraChannel {
  server_name?: string;
  type?: string;
  link?: string;
  ch?: string;
  edge?: number | string;
  language?: string;
}

interface RawKoraMatch {
  id?: number | string;
  date?: string;
  time?: string;
  status?: number;
  status_label?: string;
  stream_open?: boolean;
  active?: number | string;
  has_channels?: number | string;
  league?: { name?: string; name_es?: string; country?: string };
  home?: { name?: string; name_es?: string; logo?: string; score?: number | null };
  away?: { name?: string; name_es?: string; logo?: string; score?: number | null };
  edges?: string[] | string;
  edge_domain?: string;
  channels?: RawKoraChannel[];
}

interface RawGscStream {
  id?: number | string;
  stream_id?: number | string;
  language?: string;
  hd?: boolean;
  embed_url?: string;
  real_url?: string;
  provider?: string;
  name?: string;
}

interface RawGscMatch {
  id?: number | string;
  title?: string;
  sport?: string;
  sport_name?: string;
  starts_at?: string;
  timestamp?: number;
  live?: boolean;
  finished?: boolean;
  home?: { name?: string; badge?: string | null };
  away?: { name?: string; badge?: string | null };
  streams?: RawGscStream[];
}

const signalRegistry = new Map<string, RegisteredSignalTarget>();
const resolvedPlaylistCache = new Map<string, ResolvedUpstreamPlaylist>();
const subPlaylistRegistry = new Map<string, RegisteredSubPlaylist>();
const segmentRegistry = new Map<string, RegisteredSegment>();
const segmentBodyCache = new Map<string, CachedSegmentEntry>();
const koraDetailCache = new Map<string, { channels: RawKoraChannel[]; edges: string[]; edgeDomain: string; ts: number }>();

let cachedCatalog: FutbolVivoCatalogSnapshot | null = null;
let inFlightCatalog: Promise<FutbolVivoCatalogSnapshot> | null = null;

export function isValidFutbolVivoToken(rawToken: string): boolean {
  const clean = String(rawToken || '')
    .replace(/\.(m3u8|ts|bin|m4s|mp4|key)$/i, '')
    .trim();
  return VALID_TOKEN_RE.test(clean);
}

export function clearFutbolVivoCaches(): void {
  signalRegistry.clear();
  resolvedPlaylistCache.clear();
  subPlaylistRegistry.clear();
  segmentRegistry.clear();
  segmentBodyCache.clear();
  koraDetailCache.clear();
  cachedCatalog = null;
  inFlightCatalog = null;
}

function setResolvedPlaylistCache(token: string, entry: ResolvedUpstreamPlaylist): void {
  if (resolvedPlaylistCache.size >= MAX_RESOLVED_PLAYLIST_CACHE && !resolvedPlaylistCache.has(token)) {
    const oldest = resolvedPlaylistCache.keys().next().value;
    if (oldest) resolvedPlaylistCache.delete(oldest);
  }
  resolvedPlaylistCache.set(token, entry);
}

function buildCacheBusterTs(): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return (
    pad(d.getUTCFullYear() % 100) +
    pad(d.getUTCMonth() + 1) +
    pad(d.getUTCDate()) +
    pad(d.getUTCHours()) +
    pad(d.getUTCMinutes())
  );
}

/**
 * Decrypts a `k1`-encoded payload returned by `cdn.strm-api.org` (used by futbolvivo.tv).
 * Pure Node crypto (AES-256-GCM), zero eval/vm.
 */
export function decryptFutbolVivoPayload<T = unknown>(rawText: string): T {
  const trimmed = String(rawText || '').trim();
  if (!trimmed) {
    throw new Error('Empty FutbolVivo payload');
  }
  if (!trimmed.startsWith('k1')) {
    return JSON.parse(trimmed) as T;
  }
  let mapped = '';
  for (let i = trimmed.length - 1; i >= 2; i--) {
    const idx = ALPH_IN.indexOf(trimmed[i]);
    if (idx === -1) {
      throw new Error('Invalid FutbolVivo alphabet character');
    }
    mapped += ALPH_OUT[idx];
  }
  const buf = Buffer.from(mapped, 'base64url');
  if (buf.length < 29) {
    throw new Error('FutbolVivo ciphertext too short');
  }
  const iv = buf.subarray(0, 12);
  const tag = buf.subarray(buf.length - 16);
  const ciphertext = buf.subarray(12, buf.length - 16);
  const decipher = crypto.createDecipheriv('aes-256-gcm', FUTBOLVIVO_TRANSPORT_KEY, iv);
  decipher.setAuthTag(tag);
  const plain = Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString('utf8');
  return JSON.parse(plain) as T;
}

/**
 * Transparently unwraps PNG-encapsulated MPEG-TS segments (used by TikTok CDN edge streams).
 * Format: PNG pixels = 12-byte header + 10-byte gzip header + uncompressed deflate stored blocks of raw TS.
 * If the buffer is already MPEG-TS (starts with 0x47) or not PNG, returns it unchanged.
 */
export function decodePngWrappedTs(buf: Buffer): Buffer {
  if (buf.length === 0 || buf[0] === 0x47) return buf;
  if (
    buf.length < 24 ||
    buf[0] !== 0x89 ||
    buf[1] !== 0x50 ||
    buf[2] !== 0x4e ||
    buf[3] !== 0x47
  ) {
    return buf;
  }

  let off = 8;
  let width = 0;
  let height = 0;
  let bpp = 3;
  const idatChunks: Buffer[] = [];

  while (off + 8 <= buf.length) {
    const len = buf.readUInt32BE(off);
    if (off + 12 + len > buf.length) break;
    const type = buf.subarray(off + 4, off + 8).toString('ascii');
    if (type === 'IHDR' && len >= 13) {
      width = buf.readUInt32BE(off + 8);
      height = buf.readUInt32BE(off + 12);
      bpp = buf[off + 17] === 6 ? 4 : 3;
    } else if (type === 'IDAT') {
      idatChunks.push(buf.subarray(off + 8, off + 8 + len));
    } else if (type === 'IEND') {
      break;
    }
    off += 12 + len;
  }

  if (width <= 0 || height <= 0 || width > 8192 || height > 8192 || idatChunks.length === 0) {
    return buf;
  }

  try {
    const raw = zlib.inflateSync(Buffer.concat(idatChunks));
    const stride = width * bpp;
    if (raw.length < height * (stride + 1)) return buf;

    const pixels = Buffer.allocUnsafe(width * height * bpp);
    const prev = Buffer.alloc(stride);

    for (let y = 0; y < height; y++) {
      const rOff = y * (stride + 1);
      const filter = raw[rOff];
      const rs = rOff + 1;
      const oOff = y * stride;
      for (let x = 0; x < stride; x++) {
        const a = x >= bpp ? pixels[oOff + x - bpp] : 0;
        const b = prev[x];
        const c = x >= bpp ? prev[x - bpp] : 0;
        const val = raw[rs + x];
        if (filter === 0) {
          pixels[oOff + x] = val;
        } else if (filter === 1) {
          pixels[oOff + x] = (val + a) & 255;
        } else if (filter === 2) {
          pixels[oOff + x] = (val + b) & 255;
        } else if (filter === 3) {
          pixels[oOff + x] = (val + ((a + b) >> 1)) & 255;
        } else {
          const pp = a + b - c;
          const pa = Math.abs(pp - a);
          const pb = Math.abs(pp - b);
          const pc = Math.abs(pp - c);
          const pr = pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
          pixels[oOff + x] = (val + pr) & 255;
        }
      }
      pixels.copy(prev, 0, oOff, oOff + stride);
    }

    const tsChunks: Buffer[] = [];
    let gOff = 22;
    while (gOff + 5 <= pixels.length) {
      const bf = pixels[gOff] & 1;
      const bt = (pixels[gOff] >> 1) & 3;
      if (bt !== 0) break;
      const bl = pixels[gOff + 1] | (pixels[gOff + 2] << 8);
      const nl = pixels[gOff + 3] | (pixels[gOff + 4] << 8);
      if ((bl ^ nl) !== 0xffff) break;
      if (gOff + 5 + bl > pixels.length) break;
      tsChunks.push(pixels.subarray(gOff + 5, gOff + 5 + bl));
      gOff += 5 + bl;
      if (bf) break;
    }

    if (tsChunks.length === 0) return buf;
    const out = Buffer.concat(tsChunks);
    return out.length > 0 && out[0] === 0x47 ? out : buf;
  } catch {
    return buf;
  }
}

export async function decodePngWrappedTsAsync(buf: Buffer): Promise<Buffer> {
  if (buf.length === 0 || buf[0] === 0x47) return buf;
  if (
    buf.length < 24 ||
    buf[0] !== 0x89 ||
    buf[1] !== 0x50 ||
    buf[2] !== 0x4e ||
    buf[3] !== 0x47
  ) {
    return buf;
  }

  let off = 8;
  let width = 0;
  let height = 0;
  let bpp = 3;
  const idatChunks: Buffer[] = [];

  while (off + 8 <= buf.length) {
    const len = buf.readUInt32BE(off);
    if (off + 12 + len > buf.length) break;
    const type = buf.subarray(off + 4, off + 8).toString('ascii');
    if (type === 'IHDR' && len >= 13) {
      width = buf.readUInt32BE(off + 8);
      height = buf.readUInt32BE(off + 12);
      bpp = buf[off + 17] === 6 ? 4 : 3;
    } else if (type === 'IDAT') {
      idatChunks.push(buf.subarray(off + 8, off + 8 + len));
    } else if (type === 'IEND') {
      break;
    }
    off += 12 + len;
  }

  if (width <= 0 || height <= 0 || width > 8192 || height > 8192 || idatChunks.length === 0) {
    return buf;
  }

  try {
    const raw = await new Promise<Buffer>((resolve, reject) => {
      zlib.inflate(Buffer.concat(idatChunks), (err, result) => {
        if (err) reject(err);
        else resolve(result);
      });
    });
    const stride = width * bpp;
    if (raw.length < height * (stride + 1)) return buf;

    const pixels = Buffer.allocUnsafe(width * height * bpp);
    const prev = Buffer.alloc(stride);

    for (let y = 0; y < height; y++) {
      if (y > 0 && y % 256 === 0) {
        await new Promise<void>((resolve) => setImmediate(resolve));
      }
      const rOff = y * (stride + 1);
      const filter = raw[rOff];
      const rs = rOff + 1;
      const oOff = y * stride;
      for (let x = 0; x < stride; x++) {
        const a = x >= bpp ? pixels[oOff + x - bpp] : 0;
        const b = prev[x];
        const c = x >= bpp ? prev[x - bpp] : 0;
        const val = raw[rs + x];
        if (filter === 0) {
          pixels[oOff + x] = val;
        } else if (filter === 1) {
          pixels[oOff + x] = (val + a) & 255;
        } else if (filter === 2) {
          pixels[oOff + x] = (val + b) & 255;
        } else if (filter === 3) {
          pixels[oOff + x] = (val + ((a + b) >> 1)) & 255;
        } else {
          const pp = a + b - c;
          const pa = Math.abs(pp - a);
          const pb = Math.abs(pp - b);
          const pc = Math.abs(pp - c);
          const pr = pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
          pixels[oOff + x] = (val + pr) & 255;
        }
      }
      pixels.copy(prev, 0, oOff, oOff + stride);
    }

    const tsChunks: Buffer[] = [];
    let gOff = 22;
    while (gOff + 5 <= pixels.length) {
      const bf = pixels[gOff] & 1;
      const bt = (pixels[gOff] >> 1) & 3;
      if (bt !== 0) break;
      const bl = pixels[gOff + 1] | (pixels[gOff + 2] << 8);
      const nl = pixels[gOff + 3] | (pixels[gOff + 4] << 8);
      if ((bl ^ nl) !== 0xffff) break;
      if (gOff + 5 + bl > pixels.length) break;
      tsChunks.push(pixels.subarray(gOff + 5, gOff + 5 + bl));
      gOff += 5 + bl;
      if (bf) break;
    }

    if (tsChunks.length === 0) return buf;
    const out = Buffer.concat(tsChunks);
    return out.length > 0 && out[0] === 0x47 ? out : buf;
  } catch {
    return buf;
  }
}

interface EdgeCooldownState {
  fails: number;
  until: number;
}

const EDGE_FAILURE_COOLDOWN_MS = 90_000;
const EDGE_FAILURE_COOLDOWN_MAX = 128;
const edgeFailureCooldownMap = new Map<string, EdgeCooldownState>();

function isEdgeCoolingDown(edgeHost: string): boolean {
  const st = edgeFailureCooldownMap.get(edgeHost);
  if (!st) return false;
  if (st.until <= Date.now()) {
    if (st.until > 0) edgeFailureCooldownMap.delete(edgeHost);
    return false;
  }
  return true;
}

function recordEdgeOutcome(edgeHost: string, ok: boolean): void {
  if (ok) {
    edgeFailureCooldownMap.delete(edgeHost);
    return;
  }
  const prev = edgeFailureCooldownMap.get(edgeHost);
  const fails = (prev?.fails || 0) + 1;
  if (edgeFailureCooldownMap.size >= EDGE_FAILURE_COOLDOWN_MAX && !prev) {
    const oldest = edgeFailureCooldownMap.keys().next().value;
    if (oldest) edgeFailureCooldownMap.delete(oldest);
  }
  edgeFailureCooldownMap.set(edgeHost, {
    fails,
    until: fails >= 2 ? Date.now() + EDGE_FAILURE_COOLDOWN_MS : 0,
  });
}

function makeStableToken(seed: string): string {
  return crypto.createHash('sha256').update(seed).digest('base64url').slice(0, 22);
}

function extractEmbedReferer(rawUrl?: string | null): string | undefined {
  const clean = String(rawUrl || '').trim();
  if (!clean || !isSafePublicHttpUrl(clean)) return undefined;
  try {
    const parsed = new URL(clean);
    return `${parsed.origin}/`;
  } catch {
    return undefined;
  }
}

function registerSignalTarget(target: RegisteredSignalTarget): void {
  const existing = signalRegistry.get(target.token);
  if (existing) {
    const mergedFallbacks = Array.from(
      new Set([
        ...(existing.fallbackPlayerUrls || []),
        ...(target.fallbackPlayerUrls || []),
      ])
    );
    signalRegistry.set(target.token, {
      ...target,
      embedReferer: target.embedReferer || existing.embedReferer,
      fallbackPlayerUrls: mergedFallbacks.length > 0 ? mergedFallbacks : undefined,
    });
    return;
  }
  if (signalRegistry.size >= MAX_SIGNAL_REGISTRY) {
    const oldest = signalRegistry.keys().next().value;
    if (oldest) signalRegistry.delete(oldest);
  }
  signalRegistry.set(target.token, target);
}

function registerSubPlaylist(url: string, referer: string, origin?: string): string {
  const token = makeStableToken(`sub:${url}`);
  if (subPlaylistRegistry.size >= MAX_SUB_REGISTRY && !subPlaylistRegistry.has(token)) {
    const oldest = subPlaylistRegistry.keys().next().value;
    if (oldest) subPlaylistRegistry.delete(oldest);
  }
  subPlaylistRegistry.set(token, { url, referer, origin, createdAt: Date.now() });
  return token;
}

function registerSegmentUrl(url: string, referer: string, origin?: string): string {
  const token = makeStableToken(`seg:${url}`);
  if (segmentRegistry.size >= MAX_SEG_REGISTRY && !segmentRegistry.has(token)) {
    const oldest = segmentRegistry.keys().next().value;
    if (oldest) segmentRegistry.delete(oldest);
  }
  segmentRegistry.set(token, { url, referer, origin, createdAt: Date.now() });
  return token;
}

function classifySport(sportRaw: string, leagueRaw: string, titleRaw: string): FutbolVivoSportKind {
  const blob = `${sportRaw} ${leagueRaw} ${titleRaw}`.toLowerCase();
  if (/\b(nba|basketball|baloncesto|euroleague|euroliga|acb|ncaa\s*men|ncaa\s*women)\b/.test(blob)) {
    return 'basketball';
  }
  if (/\b(tennis|tenis|atp|wta|wimbledon|roland)\b/.test(blob)) {
    return 'tennis';
  }
  if (/\b(f1|formula\s*1|motogp|nascar|indycar|rally)\b/.test(blob)) {
    return 'motor';
  }
  if (/\b(nhl|hockey|nfl|american\s*football|mlb|baseball|ufc|mma|boxing|boxeo|rugby|cricket|golf)\b/.test(blob)) {
    return 'other';
  }
  return 'soccer';
}

function inferSignalLang(rawLang?: string, rawName?: string): 'ES' | 'EN' | 'PT' | 'AR' {
  const l = String(rawLang || '').toLowerCase();
  const n = String(rawName || '').toLowerCase();
  if (l === 'ar' || l.includes('arab') || /\bbein\s*sport.*ar\b/.test(n)) return 'AR';
  if (l === 'pt' || l.includes('portug') || /\bsportv\s*br\b|\bpremiere\s*br\b|\bcaze\b/.test(n)) {
    return 'PT';
  }
  if (l === 'en' || l.includes('english') || l.includes('ingl')) return 'EN';
  if (l === 'es' || l.includes('espa') || l.includes('span') || l.includes('lat')) return 'ES';
  if (/\b(sky\s*sports|tnt\s*[1-4]|tnt\s*sports\s*[1-4]|usa\s*network|peacock|cbs\s*sports|nbc|itv|bbc)\b/.test(n)) {
    return 'EN';
  }
  if (/\b(espn|fox\s*sports|tudn|hypermotion|laliga|movistar|dazn|win\s*sports|tyc|directv|dsports|gol|unimas|futv|tnt\s*sports\s*ar|tnt\s*sports.*cl)\b/.test(n)) {
    return 'ES';
  }
  return 'ES';
}

function cleanChannelDisplayName(rawName: string, fallback: string): string {
  const cleaned = String(rawName || '')
    .replace(/[┃|]+/g, ' ')
    .replace(/\bOP\s*\d+\b/gi, (m) => m.toUpperCase())
    .replace(/\bhd\.\b/gi, 'HD')
    .replace(/\s+/g, ' ')
    .trim();
  return cleaned || fallback;
}

function splitTeamsFromTitle(title: string): { homeTeam: string; awayTeam: string } {
  const clean = String(title || '')
    .replace(/^[^:]{2,42}:\s+/, '')
    .trim();
  // US sports feeds use "Away at Home" (e.g. "Real Madrid at Arsenal" -> Home=Arsenal, Away=Real Madrid)
  const atMatch = clean.match(/^(.+?)\s+at\s+(.+?)$/i);
  if (atMatch) {
    return { homeTeam: atMatch[2].trim(), awayTeam: atMatch[1].trim() };
  }
  const vsMatch = clean.split(/\s+(?:vs\.?|v\.?|contra|-)\s+/i);
  if (vsMatch.length >= 2) {
    return { homeTeam: vsMatch[0].trim(), awayTeam: vsMatch.slice(1).join(' ').trim() };
  }
  return { homeTeam: clean, awayTeam: '' };
}

function normalizeEdgeList(rawEdges: unknown): string[] {
  let list: string[] = [];
  if (Array.isArray(rawEdges)) {
    list = rawEdges.map((e) => String(e || '').trim().toLowerCase());
  } else if (typeof rawEdges === 'string' && rawEdges.trim().startsWith('[')) {
    try {
      const parsed: unknown = JSON.parse(rawEdges);
      if (Array.isArray(parsed)) {
        list = parsed.map((e) => String(e || '').trim().toLowerCase());
      }
    } catch {
      list = [];
    }
  }
  const safe = list.filter((e) => /^[a-z0-9]{1,8}$/.test(e));
  return safe.length > 0 ? safe : [...DEFAULT_KORA_EDGES];
}

function sanitizeEdgeDomain(rawDomain: unknown, fallback: string): string {
  const d = String(rawDomain || '').trim().toLowerCase();
  return /^([a-z0-9-]+\.)+[a-z]{2,12}$/.test(d) ? d : fallback;
}

function buildSignalRecord(params: {
  kind: FutbolVivoSignalKind;
  chId: string;
  edgeDomain: string;
  edges: string[];
  embedReferer?: string;
  fallbackPlayerUrls?: string[];
  rawName: string;
  lang: 'ES' | 'EN' | 'PT' | 'AR';
  hd?: boolean;
  health: 'ok' | 'unknown' | 'down';
}): FutbolVivoSignal | null {
  const cleanCh = String(params.chId || '').trim();
  if (!cleanCh || !/^[a-zA-Z0-9._-]{1,80}$/.test(cleanCh)) return null;

  const seed = `${params.kind}:${params.edgeDomain}:${cleanCh}`;
  const token = makeStableToken(seed);
  const displayName = cleanChannelDisplayName(
    params.rawName,
    params.lang === 'ES' ? 'Señal Español' : params.lang === 'EN' ? 'English Feed' : 'Directo'
  );
  const label = `FutbolVivo · ${displayName}`;
  const priorityScore =
    (params.health === 'ok' ? 0 : params.health === 'unknown' ? 10 : 50) +
    (params.kind === 'framelatin'
      ? 0
      : params.kind === 'kora_edge'
        ? 1
        : params.kind === 'framecenter'
          ? 2
          : params.kind === 'gooz'
            ? 3
            : 4);

  const safeFallbacks = (params.fallbackPlayerUrls || []).filter((u) => isSafePublicHttpUrl(u));

  registerSignalTarget({
    token,
    kind: params.kind,
    chId: cleanCh,
    edgeDomain: params.edgeDomain,
    edges: params.edges.length > 0 ? params.edges : [...DEFAULT_KORA_EDGES],
    embedReferer: params.embedReferer,
    fallbackPlayerUrls: safeFallbacks.length > 0 ? safeFallbacks : undefined,
    label,
    lang: params.lang,
    updatedAt: Date.now(),
  });

  return {
    token,
    kind: params.kind,
    chId: cleanCh,
    edgeDomain: params.edgeDomain,
    edges: params.edges.length > 0 ? params.edges : [...DEFAULT_KORA_EDGES],
    label,
    rawName: displayName,
    lang: params.lang,
    quality: params.hd === false ? '720p' : '1080p',
    health: params.health,
    sourceUrl: `/api/futbolvivo/live/${token}.m3u8`,
    resolverType: 'tdt_hls',
    priorityScore,
  };
}

async function fetchStrmApiJson<T>(path: string, timeoutMs = 4500): Promise<T | null> {
  const sep = path.includes('?') ? '&' : '?';
  const url = `${STRM_API_BASE}/${path}${sep}t=${buildCacheBusterTs()}`;
  const reqHeaders = {
    'User-Agent': CHROME_UA,
    Origin: 'https://futbolvivo.tv',
    Referer: 'https://futbolvivo.tv/',
    Accept: '*/*',
  };
  let raw = '';
  let lastStatus = 0;
  try {
    const res = await fetch(url, {
      headers: reqHeaders,
      signal: AbortSignal.timeout(timeoutMs),
    });
    lastStatus = res.status;
    if (res.ok) {
      raw = await res.text();
    }
  } catch (err) {
    logger.debug({ path, err: (err as Error)?.message }, 'futbolvivo_api_native_fetch_error');
  }

  if (!raw) {
    try {
      const curlRes = await curlGetText(url, reqHeaders, Math.max(4, Math.ceil(timeoutMs / 1000)));
      raw = curlRes.text;
    } catch (curlErr) {
      logger.warn(
        { path, httpStatus: lastStatus, err: (curlErr as Error)?.message },
        'futbolvivo_api_fetch_failed'
      );
      return null;
    }
  }

  if (!raw || !raw.trim()) {
    logger.warn({ path, httpStatus: lastStatus }, 'futbolvivo_api_empty_response');
    return null;
  }

  const parsed = decryptFutbolVivoPayload<T>(raw.trim());
  if (!parsed) {
    logger.warn(
      { path, httpStatus: lastStatus, preview: raw.trim().slice(0, 80) },
      'futbolvivo_api_decrypt_failed'
    );
  }
  return parsed;
}

async function fetchKoraMatchChannels(matchId: string): Promise<{
  channels: RawKoraChannel[];
  edges: string[];
  edgeDomain: string;
} | null> {
  const cached = koraDetailCache.get(matchId);
  if (cached && Date.now() - cached.ts < KORA_DETAIL_TTL_MS) {
    return cached;
  }
  const detail = await fetchStrmApiJson<{ match?: RawKoraMatch }>(`matche/${encodeURIComponent(matchId)}`, 3200);
  const m = detail?.match;
  if (!m || !Array.isArray(m.channels)) return null;
  const entry = {
    channels: m.channels,
    edges: normalizeEdgeList(m.edges),
    edgeDomain: sanitizeEdgeDomain(m.edge_domain, DEFAULT_SOCCER_EDGE_DOMAIN),
    ts: Date.now(),
  };
  if (koraDetailCache.size > 120) {
    const oldest = koraDetailCache.keys().next().value;
    if (oldest) koraDetailCache.delete(oldest);
  }
  koraDetailCache.set(matchId, entry);
  return entry;
}

function parseLatinFeedMatches(rawMatches: RawLatinMatch[]): FutbolVivoMatch[] {
  const out: FutbolVivoMatch[] = [];
  for (const m of rawMatches) {
    if (m.finished) continue;
    const rawTitle = String(m.title || m.name || '').trim();
    const split = splitTeamsFromTitle(rawTitle);
    const homeTeam = String(m.home?.name || m.team_home || split.homeTeam || '').trim();
    const awayTeam = String(m.away?.name || m.team_away || split.awayTeam || '').trim();
    if (!homeTeam) continue;

    const leagueName = String(m.league || 'Fútbol en Vivo').trim();
    const sport = classifySport(String(m.sport || ''), leagueName, rawTitle);
    const kickoffParsed = m.starts_at ? Date.parse(m.starts_at) : NaN;
    const kickoffMs = Number.isFinite(kickoffParsed) && kickoffParsed > 0 ? kickoffParsed : 0;
    const kickoffIso = kickoffMs > 0 ? new Date(kickoffMs).toISOString() : undefined;
    const timeMatch = String(m.starts_at || '').match(/T(\d{2}:\d{2})/);
    const timeStr = timeMatch ? timeMatch[1] : m.live ? 'EN VIVO' : 'HOY';

    const rawStreams = Array.isArray(m.streams) ? m.streams : [];
    const seenTokens = new Set<string>();
    const signals: FutbolVivoSignal[] = [];

    for (const s of rawStreams) {
      const embedUrl = String(s.embed_url || '').trim();
      const realUrl = String(s.real_url || '').trim();
      const health: 'ok' | 'unknown' | 'down' =
        s.health === 'ok' || s.health === 'up'
          ? 'ok'
          : s.health === 'down'
            ? 'down'
            : 'unknown';

      let chId = '';
      let edgeDomain = DEFAULT_LATIN_EDGE_DOMAIN;
      let embedReferer: string | undefined;
      const fallbackPlayerUrls: string[] = [];

      if (realUrl && isSafePublicHttpUrl(realUrl)) {
        fallbackPlayerUrls.push(realUrl);
      }

      if (embedUrl.includes('streamlat.html')) {
        embedReferer = extractEmbedReferer(embedUrl);
        try {
          const parsed = new URL(embedUrl);
          chId = String(parsed.searchParams.get('id') || parsed.searchParams.get('key') || '').trim();
          const dParam = parsed.searchParams.get('domain');
          if (dParam) edgeDomain = sanitizeEdgeDomain(dParam, DEFAULT_LATIN_EDGE_DOMAIN);
        } catch {
          chId = '';
        }
      } else {
        if (embedUrl && isSafePublicHttpUrl(embedUrl)) {
          fallbackPlayerUrls.push(embedUrl);
        }
        if (s.origin === 'native' && s.id && /^n\d+-[a-f0-9]+$/i.test(String(s.id))) {
          chId = String(s.id).trim();
        }
      }

      if (!chId && fallbackPlayerUrls.length === 0) continue;

      const sig = buildSignalRecord({
        kind: chId ? 'framelatin' : 'player_embed',
        chId: chId || makeStableToken(fallbackPlayerUrls[0]),
        edgeDomain: chId ? edgeDomain : 'tvf90.com',
        edges: chId ? [...DEFAULT_KORA_EDGES] : [],
        embedReferer,
        fallbackPlayerUrls,
        rawName: String(s.name || 'Español'),
        lang: inferSignalLang(s.language, s.name),
        hd: s.hd !== false,
        health,
      });
      if (!sig || seenTokens.has(sig.token)) continue;
      seenTokens.add(sig.token);
      signals.push(sig);
    }

    const healthySignals = signals.filter((s) => s.health !== 'down');
    const chosenSignals = (healthySignals.length > 0 ? healthySignals : signals)
      .sort((a, b) => a.priorityScore - b.priorityScore)
      .slice(0, 8);

    if (chosenSignals.length === 0) continue;

    out.push({
      id: `fv-latin-${String(m.id || makeStableToken(`${homeTeam}:${awayTeam}`))}`,
      source: 'latin',
      sport,
      leagueName,
      homeTeam,
      awayTeam,
      title: awayTeam ? `${homeTeam} vs ${awayTeam}` : homeTeam,
      homeLogo: m.home?.badge || undefined,
      awayLogo: m.away?.badge || undefined,
      kickoffMs,
      kickoffIso,
      timeStr,
      isLive: Boolean(m.live) || (kickoffMs > 0 && Date.now() >= kickoffMs - 20 * 60_000 && Date.now() <= kickoffMs + 135 * 60_000),
      isFinished: Boolean(m.finished),
      signals: chosenSignals,
    });
  }
  return out;
}

function parseGscFeedMatches(rawMatches: RawGscMatch[]): FutbolVivoMatch[] {
  const out: FutbolVivoMatch[] = [];
  for (const m of rawMatches) {
    if (m.finished) continue;
    const rawTitle = String(m.title || '').trim();
    const split = splitTeamsFromTitle(rawTitle);
    const homeTeam = String(m.home?.name || split.homeTeam || '').trim();
    const awayTeam = String(m.away?.name || split.awayTeam || '').trim();
    if (!homeTeam) continue;

    const leagueName = String(m.sport_name || m.sport || 'Deportes en Vivo').trim();
    const sport = classifySport(String(m.sport || ''), leagueName, rawTitle);
    const kickoffMs =
      typeof m.timestamp === 'number' && m.timestamp > 0
        ? m.timestamp
        : m.starts_at && Number.isFinite(Date.parse(m.starts_at))
          ? Date.parse(m.starts_at)
          : 0;
    const kickoffIso = kickoffMs > 0 ? new Date(kickoffMs).toISOString() : undefined;
    const timeMatch = String(m.starts_at || '').match(/T(\d{2}:\d{2})/);
    const timeStr = timeMatch ? timeMatch[1] : m.live ? 'EN VIVO' : 'HOY';

    const seenTokens = new Set<string>();
    const signals: FutbolVivoSignal[] = [];

    for (const s of Array.isArray(m.streams) ? m.streams : []) {
      const realUrl = String(s.real_url || '').trim();
      const embedUrl = String(s.embed_url || '').trim();
      const lang = inferSignalLang(s.language, s.name);
      const embedReferer = extractEmbedReferer(embedUrl);
      const fallbackPlayerUrls =
        realUrl && isSafePublicHttpUrl(realUrl) && !/gooz\.aapmains\.net/i.test(realUrl)
          ? [realUrl]
          : undefined;

      // 1. Streamec / Framecenter (Spanish & English via TikTok CDN PNG-TS)
      const scMatch =
        realUrl.match(/\/embed\/(ch\d+)\.php/i) || embedUrl.match(/[?&]key=sc-(ch\d+)/i);
      if (scMatch) {
        const chNum = scMatch[1].toLowerCase();
        const sig = buildSignalRecord({
          kind: 'framecenter',
          chId: `sc-${chNum}`,
          edgeDomain: DEFAULT_LATIN_EDGE_DOMAIN,
          edges: [...DEFAULT_KORA_EDGES],
          embedReferer,
          fallbackPlayerUrls,
          rawName: lang === 'ES' ? `Directo ES (${chNum.toUpperCase()})` : `Directo EN (${chNum.toUpperCase()})`,
          lang,
          hd: true,
          health: 'ok',
        });
        if (sig && !seenTokens.has(sig.token)) {
          seenTokens.add(sig.token);
          signals.push(sig);
        }
        continue;
      }

      // 2. Gooz / StreamEast direct 720p H.264/AAC HLS
      const goozMatch =
        realUrl.match(/gooz\.aapmains\.net\/new-stream-embed\/(\d+)/i) ||
        embedUrl.match(/streameast\.html\?id=(\d+)/i);
      if (goozMatch) {
        const sig = buildSignalRecord({
          kind: 'gooz',
          chId: goozMatch[1],
          edgeDomain: 'gooz.aapmains.net',
          edges: [],
          embedReferer,
          rawName: lang === 'ES' ? 'Directo ES HD' : `StreamEast HD (${goozMatch[1]})`,
          lang,
          hd: true,
          health: 'ok',
        });
        if (sig && !seenTokens.has(sig.token)) {
          seenTokens.add(sig.token);
          signals.push(sig);
        }
      }
    }

    if (signals.length === 0) continue;

    out.push({
      id: `fv-gsc-${String(m.id || makeStableToken(`${homeTeam}:${awayTeam}`))}`,
      source: 'gsc',
      sport,
      leagueName,
      homeTeam,
      awayTeam,
      title: awayTeam ? `${homeTeam} vs ${awayTeam}` : homeTeam,
      homeLogo: m.home?.badge || undefined,
      awayLogo: m.away?.badge || undefined,
      kickoffMs,
      kickoffIso,
      timeStr,
      isLive: Boolean(m.live),
      isFinished: Boolean(m.finished),
      signals: signals.sort((a, b) => a.priorityScore - b.priorityScore).slice(0, 6),
    });
  }
  return out;
}

async function parseKoraFeedMatches(rawMatches: RawKoraMatch[]): Promise<FutbolVivoMatch[]> {
  const candidates = rawMatches.filter(
    (m) =>
      String(m.active) !== '0' &&
      String(m.has_channels) === '1' &&
      m.status !== 2 &&
      Boolean(m.id) &&
      Boolean(m.home?.name) &&
      Boolean(m.away?.name)
  );

  const limited = candidates.slice(0, 14);
  const details = await Promise.all(
    limited.map(async (m) => {
      const det = await fetchKoraMatchChannels(String(m.id));
      return { m, det };
    })
  );

  const out: FutbolVivoMatch[] = [];
  for (const { m, det } of details) {
    if (!det || det.channels.length === 0) continue;
    const homeTeam = String(m.home?.name_es || m.home?.name || '').trim();
    const awayTeam = String(m.away?.name_es || m.away?.name || '').trim();
    if (!homeTeam || !awayTeam) continue;

    const leagueName = String(m.league?.name_es || m.league?.name || 'Fútbol en Vivo').trim();
    const datePart = String(m.date || '').trim();
    const timePart = String(m.time || '').trim();
    const parsedMs = datePart && timePart ? Date.parse(`${datePart}T${timePart}:00Z`) : NaN;
    const kickoffMs = Number.isFinite(parsedMs) && parsedMs > 0 ? parsedMs : 0;

    const seenTokens = new Set<string>();
    const signals: FutbolVivoSignal[] = [];

    for (const ch of det.channels) {
      const serverName = String(ch.server_name || 'Directo').trim();
      const lang = inferSignalLang(ch.language, serverName);
      const link = String(ch.link || '').trim();

      // Custom edge channels (e.g. tnt1, b1 -> a11.kora-plus.li/frame.php?ch=tnt1)
      if (ch.ch && String(ch.edge) === '1') {
        const sig = buildSignalRecord({
          kind: 'kora_edge',
          chId: String(ch.ch).trim(),
          edgeDomain: det.edgeDomain,
          edges: det.edges,
          rawName: serverName,
          lang,
          hd: true,
          health: 'ok',
        });
        if (sig && !seenTokens.has(sig.token)) {
          seenTokens.add(sig.token);
          signals.push(sig);
        }
        continue;
      }

      // Framecenter channel link (redirectus.net/streame.html?key=sc-ch11)
      const scMatch = link.match(/streame\.html\?key=(sc-ch\d+)/i);
      if (scMatch) {
        const sig = buildSignalRecord({
          kind: 'framecenter',
          chId: scMatch[1].toLowerCase(),
          edgeDomain: DEFAULT_LATIN_EDGE_DOMAIN,
          edges: [...DEFAULT_KORA_EDGES],
          rawName: serverName,
          lang,
          hd: true,
          health: 'ok',
        });
        if (sig && !seenTokens.has(sig.token)) {
          seenTokens.add(sig.token);
          signals.push(sig);
        }
        continue;
      }

      // Gooz / StreamEast link (redirectus.net/streameast.html?id=62199)
      const seMatch = link.match(/streameast\.html\?id=(\d+)/i);
      if (seMatch) {
        const sig = buildSignalRecord({
          kind: 'gooz',
          chId: seMatch[1],
          edgeDomain: 'gooz.aapmains.net',
          edges: [],
          rawName: `${serverName} HD`,
          lang,
          hd: true,
          health: 'ok',
        });
        if (sig && !seenTokens.has(sig.token)) {
          seenTokens.add(sig.token);
          signals.push(sig);
        }
      }
    }

    if (signals.length === 0) continue;

    out.push({
      id: `fv-kora-${String(m.id)}`,
      source: 'kora',
      sport: 'soccer',
      leagueName,
      homeTeam,
      awayTeam,
      title: `${homeTeam} vs ${awayTeam}`,
      kickoffMs,
      kickoffIso: kickoffMs > 0 ? new Date(kickoffMs).toISOString() : undefined,
      timeStr: timePart || 'EN VIVO',
      isLive: m.status === 1 || m.status === 3 || Boolean(m.stream_open),
      isFinished: m.status === 2 || String(m.active) === '0',
      signals: signals.sort((a, b) => a.priorityScore - b.priorityScore).slice(0, 8),
    });
  }
  return out;
}

export function getCachedFutbolVivoCatalog(): FutbolVivoCatalogSnapshot | null {
  return cachedCatalog;
}

export async function fetchFutbolVivoCatalog(forceRefresh = false): Promise<FutbolVivoCatalogSnapshot> {
  const now = Date.now();
  if (!forceRefresh && cachedCatalog) {
    const age = now - cachedCatalog.fetchedAt;
    if (age < CATALOG_TTL_MS) {
      return cachedCatalog;
    }
    if (age < CATALOG_STALE_MAX_MS && cachedCatalog.matches.length > 0 && !inFlightCatalog) {
      void refreshFutbolVivoCatalogNow().catch(() => undefined);
      return cachedCatalog;
    }
  }
  if (inFlightCatalog) return inFlightCatalog;
  return refreshFutbolVivoCatalogNow();
}

async function refreshFutbolVivoCatalogNow(): Promise<FutbolVivoCatalogSnapshot> {
  const job = (async (): Promise<FutbolVivoCatalogSnapshot> => {
    const [latinJson, soccerJson, gscJson] = await Promise.all([
      fetchStrmApiJson<{ matches?: RawLatinMatch[] }>('latin/matches', 4500),
      fetchStrmApiJson<{ matches?: RawKoraMatch[] }>('matches', 4500),
      fetchStrmApiJson<{ matches?: RawGscMatch[] }>('gsc/matches', 4500),
    ]);

    const latinMatches = parseLatinFeedMatches(Array.isArray(latinJson?.matches) ? latinJson.matches : []);
    const gscMatches = parseGscFeedMatches(Array.isArray(gscJson?.matches) ? gscJson.matches : []);
    const koraMatches = await parseKoraFeedMatches(Array.isArray(soccerJson?.matches) ? soccerJson.matches : []);

    const allMatches = [...latinMatches, ...koraMatches, ...gscMatches];
    const totalSignals = allMatches.reduce((acc, m) => acc + m.signals.length, 0);

    const snapshot: FutbolVivoCatalogSnapshot = {
      fetchedAt: Date.now(),
      matches:
        allMatches.length > 0
          ? allMatches
          : cachedCatalog?.matches || [],
      counts: {
        latin: latinMatches.length,
        kora: koraMatches.length,
        gsc: gscMatches.length,
        totalSignals,
      },
    };
    if (allMatches.length > 0 || !cachedCatalog) {
      cachedCatalog = snapshot;
    }
    logger.info(
      {
        latin: latinMatches.length,
        kora: koraMatches.length,
        gsc: gscMatches.length,
        totalSignals,
      },
      'futbolvivo_catalog_refreshed'
    );
    return snapshot;
  })().finally(() => {
    inFlightCatalog = null;
  });

  inFlightCatalog = job;
  return job;
}

/**
 * Matches a fixture against all cached FutbolVivo matches (Latin, Kora, GSC) and returns
 * deduplicated, language-prioritized direct HLS tracks (`/api/futbolvivo/live/:token.m3u8`).
 */
export function findFutbolVivoTracksForFixture(params: {
  matchId: string;
  homeTeam: string;
  awayTeam: string;
  kickoffMs?: number;
  leagueContext?: string;
  preferredLang?: 'ES' | 'EN' | 'ZH';
  matchesFixture: (candidate: { homeTeam: string; awayTeam: string; title: string; leagueName: string }) => boolean;
  limit?: number;
}): TrackRecord[] {
  const snapshot = cachedCatalog;
  if (!snapshot || snapshot.matches.length === 0) return [];

  const targetKickoff = Number(params.kickoffMs || 0);
  const preferredLang = params.preferredLang || 'ES';
  const maxTracks = params.limit ?? 8;
  const maxDriftMs = 7 * 3600_000;

  const matchedSignals: FutbolVivoSignal[] = [];
  const seenTokens = new Set<string>();
  const seenChKeys = new Set<string>();

  for (const fvMatch of snapshot.matches) {
    if (fvMatch.isFinished || fvMatch.sport !== 'soccer') continue;
    if (
      targetKickoff > 0 &&
      fvMatch.kickoffMs > 0 &&
      !fvMatch.isLive &&
      Math.abs(targetKickoff - fvMatch.kickoffMs) > maxDriftMs
    ) {
      continue;
    }
    if (
      !params.matchesFixture({
        homeTeam: fvMatch.homeTeam,
        awayTeam: fvMatch.awayTeam,
        title: fvMatch.title,
        leagueName: fvMatch.leagueName,
      })
    ) {
      continue;
    }

    for (const sig of fvMatch.signals) {
      if (sig.health === 'down') continue;
      const chKey = `${sig.kind}:${sig.chId}`;
      if (seenTokens.has(sig.token) || seenChKeys.has(chKey)) continue;
      seenTokens.add(sig.token);
      seenChKeys.add(chKey);
      matchedSignals.push(sig);
    }
  }

  if (matchedSignals.length === 0) return [];

  const langRank = (lang: FutbolVivoSignal['lang']): number => {
    if (preferredLang === 'EN') {
      return lang === 'EN' ? 0 : lang === 'ES' ? 1 : lang === 'PT' ? 2 : 3;
    }
    return lang === 'ES' ? 0 : lang === 'EN' ? 1 : lang === 'PT' ? 2 : 3;
  };

  matchedSignals.sort(
    (a, b) => langRank(a.lang) - langRank(b.lang) || a.priorityScore - b.priorityScore
  );

  return matchedSignals.slice(0, maxTracks).map((sig, idx) => ({
    id: `${params.matchId}-fv-${idx + 1}-${sig.token.slice(0, 6)}`,
    label: sig.label,
    lang: sig.lang,
    quality: sig.quality,
    sourceUrl: sig.sourceUrl,
    resolverType: 'tdt_hls',
  }));
}

function buildIframeHeaders(referer: string): Record<string, string> {
  return {
    'User-Agent': CHROME_UA,
    Referer: referer,
    Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
    'Accept-Language': 'es-ES,es;q=0.9,en;q=0.8',
    'Sec-Fetch-Dest': 'iframe',
    'Sec-Fetch-Mode': 'navigate',
    'Sec-Fetch-Site': 'cross-site',
  };
}

function extractConfigTokenFromHtml(html: string): { tokenUrl: string; expMs: number } | null {
  const tokMatch = html.match(/token\s*:\s*["']([A-Za-z0-9+/_=-]{16,})["']/);
  if (!tokMatch) return null;
  let decoded = '';
  try {
    const normalizedB64 = tokMatch[1].replace(/-/g, '+').replace(/_/g, '/');
    decoded = Buffer.from(normalizedB64, 'base64').toString('utf8').trim();
  } catch {
    return null;
  }
  if (!decoded) return null;
  const expMatch = html.match(/exp\s*:\s*(\d{9,12})/);
  const expSec = expMatch ? Number(expMatch[1]) : 0;
  const expMs = expSec > 1_000_000_000 ? expSec * 1000 : Date.now() + 20 * 60_000;
  return { tokenUrl: decoded, expMs };
}

function extractM3u8FromPlayerHtml(html: string, baseUrl: string): string | null {
  const m3uMatch =
    html.match(/(?:src|source|file)["']?\s*[:=]\s*["'](https?:\/\/[^"'\s<>]+\.m3u8[^"'\s<>]*)["']/i) ||
    html.match(/["'](https?:\/\/[^"'\s<>]+\.m3u8[^"'\s<>]*)["']/i) ||
    html.match(/(?:src|source|file)["']?\s*[:=]\s*["']([^"'\s<>]+\.m3u8[^"'\s<>]*)["']/i);
  if (!m3uMatch?.[1]) return null;
  try {
    return new URL(m3uMatch[1].replace(/\\\//g, '/').trim(), baseUrl).href;
  } catch {
    return null;
  }
}

async function resolveFallbackPlayerPlaylist(
  playerUrl: string,
  refererHint: string
): Promise<ResolvedUpstreamPlaylist | null> {
  if (!isSafePublicHttpUrl(playerUrl)) return null;
  const check = await validateSafeOutboundUrl(playerUrl);
  if (!check.safe) return null;

  try {
    const { response: res, finalUrl } = await safeFetchFollowingRedirects(
      check.url.href,
      {
        headers: {
          'User-Agent': CHROME_UA,
          Referer: refererHint || 'https://golygoals.com/',
          Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
          'Sec-Fetch-Dest': 'iframe',
          'Sec-Fetch-Mode': 'navigate',
          'Sec-Fetch-Site': 'cross-site',
        },
        signal: AbortSignal.timeout(5000),
      },
      3
    );
    if (!res.ok) {
      void res.body?.cancel().catch(() => {});
      return null;
    }
    const pageFinalUrl = finalUrl || check.url.href;
    const html = await res.text();
    let candidateM3u = extractM3u8FromPlayerHtml(html, pageFinalUrl);
    let activePlayerUrl = pageFinalUrl;

    if (!candidateM3u) {
      const iframeMatch = html.match(/<iframe[^>]+src=["']([^"']+)["']/i);
      if (iframeMatch?.[1]) {
        const nestedUrl = new URL(iframeMatch[1].trim(), pageFinalUrl).href;
        if (isSafePublicHttpUrl(nestedUrl)) {
          const nestedCheck = await validateSafeOutboundUrl(nestedUrl);
          if (nestedCheck.safe) {
            const { response: nestedRes, finalUrl: nestedFinal } = await safeFetchFollowingRedirects(
              nestedCheck.url.href,
              {
                headers: {
                  'User-Agent': CHROME_UA,
                  Referer: pageFinalUrl,
                  Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
                  'Sec-Fetch-Dest': 'iframe',
                  'Sec-Fetch-Mode': 'navigate',
                  'Sec-Fetch-Site': 'same-origin',
                },
                signal: AbortSignal.timeout(5000),
              },
              3
            );
            if (nestedRes.ok) {
              activePlayerUrl = nestedFinal || nestedCheck.url.href;
              const nestedHtml = await nestedRes.text();
              candidateM3u = extractM3u8FromPlayerHtml(nestedHtml, activePlayerUrl);
            } else {
              void nestedRes.body?.cancel().catch(() => {});
            }
          }
        }
      }
    }

    if (!candidateM3u || !isSafePublicHttpUrl(candidateM3u)) return null;
    const m3uCheck = await validateSafeOutboundUrl(candidateM3u);
    if (!m3uCheck.safe) return null;

    const playerOrigin = new URL(activePlayerUrl).origin;
    const now = Date.now();
    return {
      m3uUrl: m3uCheck.url.href,
      referer: `${playerOrigin}/`,
      origin: playerOrigin,
      expiresAtMs: now + 25 * 60_000,
      resolvedAtMs: now,
      viaFallbackPlayer: true,
    };
  } catch {
    return null;
  }
}

async function resolveUpstreamPlaylistForTarget(
  target: RegisteredSignalTarget,
  forceRefresh = false,
  options?: { skipEdges?: boolean }
): Promise<ResolvedUpstreamPlaylist | null> {
  const now = Date.now();
  const cached = resolvedPlaylistCache.get(target.token);
  if (!forceRefresh && cached && cached.expiresAtMs - now > 90_000) {
    return cached;
  }
  if (forceRefresh) {
    resolvedPlaylistCache.delete(target.token);
  }

  if (target.kind === 'gooz') {
    const embedUrl = `https://gooz.aapmains.net/new-stream-embed/${encodeURIComponent(target.chId)}`;
    try {
      const { response: res } = await safeFetchFollowingRedirects(
        embedUrl,
        {
          headers: { 'User-Agent': CHROME_UA, Referer: target.embedReferer || 'https://golygoals.com/' },
          signal: AbortSignal.timeout(5500),
        },
        3
      );
      if (!res.ok) {
        void res.body?.cancel().catch(() => {});
        return null;
      }
      const html = await res.text();
      const srcMatch = html.match(/const\s+SOURCE\s*=\s*"([^"]+)"/);
      if (!srcMatch) return null;
      const m3uUrl = srcMatch[1].replace(/\\\//g, '/').trim();
      if (!isSafePublicHttpUrl(m3uUrl)) return null;
      const m3uCheck = await validateSafeOutboundUrl(m3uUrl);
      if (!m3uCheck.safe) return null;
      const entry: ResolvedUpstreamPlaylist = {
        m3uUrl: m3uCheck.url.href,
        referer: 'https://gooz.aapmains.net/',
        origin: 'https://gooz.aapmains.net',
        expiresAtMs: now + 15 * 60_000,
        resolvedAtMs: now,
      };
      setResolvedPlaylistCache(target.token, entry);
      return entry;
    } catch {
      return null;
    }
  }

  if (target.kind !== 'player_embed' && !options?.skipEdges) {
    const refererCandidates = Array.from(
      new Set(
        [
          target.embedReferer,
          target.kind === 'kora_edge'
            ? 'https://goaltato.space/'
            : target.kind === 'framelatin'
              ? 'https://golygoals.com/'
              : 'https://redirectus.net/',
          target.kind === 'framelatin' ? 'https://redirectus.net/' : 'https://golygoals.com/',
        ].filter((r): r is string => Boolean(r))
      )
    );

    const allEdges = (target.edges.length > 0 ? target.edges : [...DEFAULT_KORA_EDGES]).slice(0, 3);
    const healthyEdges = allEdges.filter((e) => !isEdgeCoolingDown(`${e}.${target.edgeDomain}`));
    const edgesToTry = healthyEdges.length > 0 ? healthyEdges : allEdges;
    let preferredReferer = refererCandidates[0] || 'https://golygoals.com/';

    for (let edgeIdx = 0; edgeIdx < edgesToTry.length; edgeIdx++) {
      const edge = edgesToTry[edgeIdx];
      const edgeHost = `${edge}.${target.edgeDomain}`;
      const baseOrigin = `https://${edgeHost}`;
      let pageUrl = '';
      if (target.kind === 'framelatin') {
        pageUrl = `${baseOrigin}/framelatin.php?ch=${encodeURIComponent(target.chId)}`;
      } else if (target.kind === 'framecenter') {
        pageUrl = `${baseOrigin}/framecenter.php?ch=${encodeURIComponent(target.chId)}`;
      } else {
        const kt = Math.floor(Date.now() / 1000);
        pageUrl = `${baseOrigin}/frame.php?ch=${encodeURIComponent(target.chId)}&p=12&token=${crypto.randomUUID()}&kt=${kt}`;
      }

      if (!isSafePublicHttpUrl(pageUrl)) continue;
      const pageCheck = await validateSafeOutboundUrl(pageUrl);
      if (!pageCheck.safe) continue;

      const refsForThisEdge =
        edgeIdx === 0
          ? [preferredReferer, ...refererCandidates.filter((r) => r !== preferredReferer)]
          : [preferredReferer];

      let edgeSucceeded = false;
      for (const referer of refsForThisEdge) {
        try {
          const res = await fetch(pageCheck.url.href, {
            headers: buildIframeHeaders(referer),
            redirect: 'manual',
            signal: AbortSignal.timeout(3500),
          });
          if (res.status === 301 || res.status === 302 || res.status === 403) {
            void res.body?.cancel().catch(() => {});
            continue;
          }
          if (!res.ok) {
            void res.body?.cancel().catch(() => {});
            break;
          }
          const html = await res.text();
          if (!html || !html.includes('CONFIG')) break;
          const parsed = extractConfigTokenFromHtml(html);
          if (!parsed) break;

          const resolvedM3u = parsed.tokenUrl.startsWith('http')
            ? parsed.tokenUrl
            : new URL(parsed.tokenUrl, `${baseOrigin}/`).href;
          if (!isSafePublicHttpUrl(resolvedM3u)) break;
          const resolvedCheck = await validateSafeOutboundUrl(resolvedM3u);
          if (!resolvedCheck.safe) break;

          preferredReferer = referer;
          edgeSucceeded = true;
          recordEdgeOutcome(edgeHost, true);
          const entry: ResolvedUpstreamPlaylist = {
            m3uUrl: resolvedCheck.url.href,
            referer: `${baseOrigin}/`,
            origin: baseOrigin,
            expiresAtMs: parsed.expMs,
            resolvedAtMs: now,
          };
          setResolvedPlaylistCache(target.token, entry);
          return entry;
        } catch {
          break;
        }
      }
      if (!edgeSucceeded) {
        recordEdgeOutcome(edgeHost, false);
      }
    }
  }

  for (const playerUrl of target.fallbackPlayerUrls || []) {
    const fallbackEntry = await resolveFallbackPlayerPlaylist(
      playerUrl,
      target.embedReferer || 'https://golygoals.com/'
    );
    if (fallbackEntry) {
      setResolvedPlaylistCache(target.token, fallbackEntry);
      return fallbackEntry;
    }
  }

  return null;
}

function rewriteHlsManifest(
  manifestText: string,
  baseUrl: string,
  referer: string,
  origin: string | undefined,
  originPrefix: string
): string {
  const lines = manifestText.split(/\r?\n/);
  const out: string[] = [];
  let expectVariantUrl = false;

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (!trimmed) {
      out.push(rawLine);
      continue;
    }
    if (trimmed.startsWith('#')) {
      if (trimmed.startsWith('#EXT-X-STREAM-INF')) {
        expectVariantUrl = true;
      }
      // Rewrite URI="..." inside #EXT-X-KEY / #EXT-X-MAP / #EXT-X-MEDIA
      if (trimmed.includes('URI="')) {
        const rewrittenAttr = rawLine.replace(/URI="([^"]+)"/g, (_m, uriVal: string) => {
          try {
            const abs = new URL(uriVal, baseUrl).href;
            if (!isSafePublicHttpUrl(abs)) return `URI="${uriVal}"`;
            const isPlaylist = /\.m3u8(\?|$)/i.test(abs);
            if (isPlaylist) {
              const subTok = registerSubPlaylist(abs, referer, origin);
              return `URI="${originPrefix}/api/futbolvivo/sub/${subTok}.m3u8"`;
            }
            const segTok = registerSegmentUrl(abs, referer, origin);
            return `URI="${originPrefix}/api/futbolvivo/seg/${segTok}.bin"`;
          } catch {
            return `URI="${uriVal}"`;
          }
        });
        out.push(rewrittenAttr);
      } else {
        out.push(rawLine);
      }
      continue;
    }

    try {
      const absUrl = new URL(trimmed, baseUrl).href;
      if (!isSafePublicHttpUrl(absUrl)) {
        expectVariantUrl = false;
        continue;
      }
      if (expectVariantUrl || /\.m3u8(\?|$)/i.test(absUrl)) {
        const subTok = registerSubPlaylist(absUrl, referer, origin);
        out.push(`${originPrefix}/api/futbolvivo/sub/${subTok}.m3u8`);
      } else {
        const segTok = registerSegmentUrl(absUrl, referer, origin);
        out.push(`${originPrefix}/api/futbolvivo/seg/${segTok}.ts`);
      }
    } catch {
      // skip malformed line
    }
    expectVariantUrl = false;
  }

  return out.join('\n');
}

async function fetchManifestText(
  m3uUrl: string,
  referer: string,
  origin?: string,
  timeoutMs = 5500
): Promise<{ text: string; finalUrl: string } | null> {
  if (!isSafePublicHttpUrl(m3uUrl)) return null;
  try {
    const headers: Record<string, string> = {
      'User-Agent': CHROME_UA,
      Referer: referer,
      Accept: '*/*',
    };
    if (origin) headers.Origin = origin;
    const { response: res, finalUrl } = await safeFetchFollowingRedirects(
      m3uUrl,
      {
        headers,
        signal: AbortSignal.timeout(timeoutMs),
      },
      4
    );
    if (!res.ok) {
      void res.body?.cancel().catch(() => {});
      return null;
    }
    const text = await res.text();
    if (!text.includes('#EXTM3U')) return null;
    return { text, finalUrl: finalUrl || m3uUrl };
  } catch {
    return null;
  }
}

export async function resolveFutbolVivoManifest(
  rawToken: string,
  originPrefix = ''
): Promise<string | null> {
  const token = String(rawToken || '').replace(/\.m3u8$/i, '').trim();
  if (!VALID_TOKEN_RE.test(token)) return null;

  let target = signalRegistry.get(token);
  if (!target) {
    await fetchFutbolVivoCatalog().catch(() => undefined);
    target = signalRegistry.get(token);
  }
  if (!target) return null;

  let upstream = await resolveUpstreamPlaylistForTarget(target, false);
  if (!upstream) return null;

  let fetched = await fetchManifestText(upstream.m3uUrl, upstream.referer, upstream.origin);
  if (!fetched) {
    // Token or edge manifest may have rotated/expired — retry once with forced token refresh
    upstream = await resolveUpstreamPlaylistForTarget(target, true);
    if (upstream) {
      fetched = await fetchManifestText(upstream.m3uUrl, upstream.referer, upstream.origin);
    }
    if (!fetched && !upstream?.viaFallbackPlayer && (target.fallbackPlayerUrls?.length || 0) > 0) {
      upstream = await resolveUpstreamPlaylistForTarget(target, true, { skipEdges: true });
      if (upstream) {
        fetched = await fetchManifestText(upstream.m3uUrl, upstream.referer, upstream.origin);
      }
    }
    if (!upstream || !fetched) return null;
  }

  return rewriteHlsManifest(
    fetched.text,
    fetched.finalUrl,
    upstream.referer,
    upstream.origin,
    originPrefix
  );
}

export async function resolveFutbolVivoSubPlaylist(
  rawToken: string,
  originPrefix = ''
): Promise<string | null> {
  const token = String(rawToken || '').replace(/\.m3u8$/i, '').trim();
  if (!VALID_TOKEN_RE.test(token)) return null;
  const entry = subPlaylistRegistry.get(token);
  if (!entry) return null;
  if (Date.now() - entry.createdAt > SUB_PLAYLIST_TTL_MS) {
    subPlaylistRegistry.delete(token);
    return null;
  }

  const fetched = await fetchManifestText(entry.url, entry.referer, entry.origin);
  if (!fetched) return null;
  return rewriteHlsManifest(
    fetched.text,
    fetched.finalUrl,
    entry.referer,
    entry.origin,
    originPrefix
  );
}

export async function fetchFutbolVivoSegment(
  rawToken: string
): Promise<{ buffer: Buffer; contentType: string; status: number } | null> {
  const token = String(rawToken || '').replace(/\.(ts|bin|m4s|mp4|key)$/i, '').trim();
  if (!VALID_TOKEN_RE.test(token)) return null;

  const cached = segmentBodyCache.get(token);
  if (cached && Date.now() - cached.ts < SEGMENT_CACHE_TTL_MS) {
    return { buffer: cached.buffer, contentType: cached.contentType, status: cached.status };
  }

  const entry = segmentRegistry.get(token);
  if (!entry) return null;
  if (Date.now() - entry.createdAt > SEGMENT_REGISTRY_TTL_MS) {
    segmentRegistry.delete(token);
    return null;
  }
  if (!isSafePublicHttpUrl(entry.url)) return null;

  const isTikTokCdn = /tiktokcdn\.com/i.test(entry.url);
  const headers: Record<string, string> = {
    'User-Agent': CHROME_UA,
    Accept: '*/*',
  };
  if (!isTikTokCdn) {
    headers.Referer = entry.referer;
    if (entry.origin) headers.Origin = entry.origin;
  }

  try {
    const { response: res } = await safeFetchFollowingRedirects(
      entry.url,
      {
        headers,
        signal: AbortSignal.timeout(12_000),
      },
      4
    );
    if (!res.ok) {
      void res.body?.cancel().catch(() => {});
      return null;
    }

    const declaredLen = Number(res.headers.get('content-length') || 0);
    if (declaredLen > MAX_SEGMENT_BYTES) {
      void res.body?.cancel().catch(() => {});
      return null;
    }

    const rawBuf = Buffer.from(await res.arrayBuffer());
    if (rawBuf.length === 0 || rawBuf.length > MAX_SEGMENT_BYTES) return null;

    const headAscii = rawBuf
      .subarray(0, Math.min(64, rawBuf.length))
      .toString('utf8')
      .trimStart()
      .toLowerCase();
    if (headAscii.startsWith('<!doc') || headAscii.startsWith('<html') || headAscii.startsWith('{"error"')) {
      return null;
    }

    const decodedBuf = await decodePngWrappedTsAsync(rawBuf);
    const isTs = decodedBuf.length > 0 && decodedBuf[0] === 0x47;
    const contentType = isTs
      ? 'video/mp2t'
      : res.headers.get('content-type') || 'application/octet-stream';

    if (segmentBodyCache.size >= MAX_SEG_CACHE) {
      const oldest = segmentBodyCache.keys().next().value;
      if (oldest) segmentBodyCache.delete(oldest);
    }
    segmentBodyCache.set(token, {
      buffer: decodedBuf,
      contentType,
      status: 200,
      ts: Date.now(),
    });

    return { buffer: decodedBuf, contentType, status: 200 };
  } catch {
    return null;
  }
}
