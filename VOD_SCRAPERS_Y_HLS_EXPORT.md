# Guía completa: Providers VOD (GnulaHD, Movidy, BingeTrix, SeriesMetro) + Carátulas + Proxy HLS

Documento autocontenido en TypeScript (Node 20+ / Express) con el flujo completo que usa esta app: **búsqueda y carátulas**, **extracción y unpackers**, **proxy de imágenes (`/api/img-proxy`)**, **proxy HLS (`.m3u8` + segmentos `.ts`)** y **reproductor cliente con `hls.js`**.

> **Sin API keys:** no requiere `TMDB_API_KEY` ni ninguna clave externa. GnulaHD, Movidy y SeriesMetro devuelven carátulas, títulos y enlaces directamente; BingeTrix solo usa un `tmdbId` numérico opcional.

---

## Arquitectura del flujo

```text
[Cliente / App]
  1) Busca o carga catálogo  ──►  GET /api/search?q=...
     (títulos, carátulas vía /api/img-proxy?url=..., año, tipo)
  2) Pulsa Reproducir        ──►  GET /api/extract?mediaType=...&title=...&season=1&episode=1
     (providers + unpackers → URL real .m3u8 envuelta en /api/hls-proxy)
  3) Reproduce en <video>    ──►  hls.js → GET /api/hls-proxy/stream.m3u8?url=...&referer=...
     (el proxy reescribe playlists, claves #EXT-X-KEY, #EXT-X-MAP y segmentos hacia /api/ts-proxy)
```

---

## Instalación rápida

```bash
npm init -y
npm i express cors
npm i -D typescript tsx @types/node @types/express @types/cors
# En el frontend:
npm i hls.js
```

Variables de entorno (`.env`):

```env
PORT=3000
```

---

## 1. `src/shared.ts` — Tipos, fetch seguro, SSRF guard y utilidades

```ts
import dns from 'node:dns/promises';
import net from 'node:net';

export const CHROME_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';

export type MediaKind = 'movie' | 'tv';
export type LangCode = 'ES' | 'LAT' | 'VOSE' | 'EN';

export interface CatalogCard {
  id: string;
  source: 'gnula' | 'movidy' | 'seriesmetro';
  mediaType: MediaKind;
  tmdbId?: number;
  title: string;
  year: string;
  rating: string;
  overview: string;
  poster: string;
  backdrop: string;
  sourceUrl: string;
  languages: string[];
  genres: string[];
}

export interface TrackRecord {
  id: string;
  source: 'gnula' | 'movidy' | 'bingetrix' | 'seriesmetro';
  label: string;
  lang: LangCode;
  quality: string;
  sourceUrl: string;
  rawM3u8?: string;
  proxyUrl?: string;
  referer?: string;
  kind: 'hls' | 'embed';
}

export function decodeHtml(input: string): string {
  return String(input || '')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&#(\d+);/g, (_, n: string) => String.fromCharCode(Number(n)))
    .replace(/\s+/g, ' ')
    .trim();
}

export function normalizeTitle(input: string): string {
  return decodeHtml(input)
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

export function slugify(input: string): string {
  return normalizeTitle(input).replace(/\s+/g, '-');
}

export function safeJson<T>(raw: string | undefined | null): T | null {
  const s = String(raw || '').trim();
  if (!s || (!s.startsWith('{') && !s.startsWith('['))) return null;
  try {
    return JSON.parse(s) as T;
  } catch {
    return null;
  }
}

export function buildImgProxyUrl(rawUrl: string, originPrefix = ''): string {
  const clean = String(rawUrl || '').trim();
  if (!clean) return '';
  const abs = clean.startsWith('//') ? `https:${clean}` : clean;
  if (!/^https?:\/\//i.test(abs)) return abs;
  return `${originPrefix}/api/img-proxy?url=${encodeURIComponent(abs)}`;
}

export function buildHlsProxyUrl(rawM3u8: string, referer = '', originPrefix = ''): string {
  const params = new URLSearchParams({ url: rawM3u8 });
  if (referer) params.set('referer', referer);
  return `${originPrefix}/api/hls-proxy/stream.m3u8?${params.toString()}`;
}

export function buildTsProxyUrl(rawSeg: string, referer = '', originPrefix = ''): string {
  const params = new URLSearchParams({ url: rawSeg });
  if (referer) params.set('referer', referer);
  return `${originPrefix}/api/ts-proxy/segment.ts?${params.toString()}`;
}

export async function fetchText(
  url: string,
  headers: Record<string, string> = {},
  timeoutMs = 5000
): Promise<{ ok: boolean; status: number; text: string; finalUrl: string }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      headers: {
        'User-Agent': CHROME_UA,
        'Accept-Language': 'es-ES,es;q=0.9,en;q=0.8',
        ...headers,
      },
      redirect: 'follow',
      signal: controller.signal,
    });
    const text = await res.text();
    return { ok: res.ok, status: res.status, text, finalUrl: res.url || url };
  } catch {
    return { ok: false, status: 0, text: '', finalUrl: url };
  } finally {
    clearTimeout(timer);
  }
}

export async function fetchBuffer(
  url: string,
  headers: Record<string, string> = {},
  timeoutMs = 6000
): Promise<Buffer | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      headers: { 'User-Agent': CHROME_UA, ...headers },
      redirect: 'follow',
      signal: controller.signal,
    });
    if (!res.ok) return null;
    return Buffer.from(await res.arrayBuffer());
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export function unpackDeanEdwards(html: string): string | null {
  const m = html.match(
    /eval\(function\(p,a,c,k,e,d\)\{[\s\S]+?\}\(\s*(['"])([\s\S]*?)\1\s*,\s*(\d+)\s*,\s*(\d+)\s*,\s*(['"])([^'"]*)\5\.split\(['"]\|['"]\)/
  );
  if (!m) return null;

  let payload = m[2];
  const radix = parseInt(m[3], 10);
  let count = parseInt(m[4], 10);
  const dict = m[6].split('|');

  const toBase = (num: number, base: number): string => {
    const chars = '0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ';
    return num < base ? chars[num] : toBase(Math.floor(num / base), base) + chars[num % base];
  };

  while (count--) {
    if (dict[count]) {
      const token = toBase(count, radix);
      payload = payload.replace(new RegExp(`\\b${token}\\b`, 'g'), dict[count]);
    }
  }
  return payload;
}

function isPrivateIp(ip: string): boolean {
  if (net.isIPv4(ip)) {
    const [a, b] = ip.split('.').map(Number);
    return (
      a === 0 ||
      a === 10 ||
      a === 127 ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      (a === 100 && b >= 64 && b <= 127)
    );
  }
  if (net.isIPv6(ip)) {
    const low = ip.toLowerCase();
    return low === '::1' || low.startsWith('fc') || low.startsWith('fd') || low.startsWith('fe80:');
  }
  return false;
}

export async function assertSafeProxyUrl(rawUrl: string): Promise<URL> {
  const parsed = new URL(rawUrl);
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('unsupported_protocol');
  }
  const host = parsed.hostname.toLowerCase();
  if (host === 'localhost' || host.endsWith('.local')) {
    throw new Error('forbidden_host');
  }
  if (net.isIP(host) && isPrivateIp(host)) {
    throw new Error('private_ip');
  }
  const resolved = await dns.lookup(host, { all: true }).catch(() => []);
  for (const addr of resolved) {
    if (isPrivateIp(addr.address)) {
      throw new Error('private_dns_target');
    }
  }
  return parsed;
}
```

---

## 2. `src/unpackers.ts` — Desempaquetadores a `.m3u8` (Byse, Vidara, VidHide/StreamWish/Fastream, Nupload)

```ts
import crypto from 'node:crypto';
import {
  CHROME_UA,
  buildHlsProxyUrl,
  fetchText,
  safeJson,
  unpackDeanEdwards,
} from './shared.ts';

export interface UnpackedHls {
  rawM3u8: string;
  proxyUrl: string;
  referer: string;
}

/**
 * Byse / bysevepoin: AES-256-GCM decrypt of /api/videos/<code>
 * key = key_parts[v - 1] || key_parts[31 - v - 1]
 */
export async function unpackByseToHls(embedUrl: string): Promise<UnpackedHls | null> {
  try {
    const clean = embedUrl.split('#')[0].trim();
    const u = new URL(clean);
    const code = u.pathname.match(/\/e\/([a-zA-Z0-9_-]+)/)?.[1] || '';
    if (!code) return null;

    const api = await fetchText(
      `${u.origin}/api/videos/${code}`,
      { Referer: clean, Accept: 'application/json' },
      4500
    );
    const json = safeJson<{
      playback?: { version?: string | number; key_parts?: string[]; iv?: string; payload?: string };
    }>(api.text);
    const pb = json?.playback;
    if (!pb || !Array.isArray(pb.key_parts) || !pb.iv || !pb.payload) return null;

    const v = parseInt(String(pb.version || '1'), 10);
    const idx1 = v - 1;
    const idx2 = 31 - v - 1;
    if (idx1 < 0 || idx1 >= pb.key_parts.length || idx2 < 0 || idx2 >= pb.key_parts.length) {
      return null;
    }
    const key = Buffer.concat([
      Buffer.from(pb.key_parts[idx1], 'base64url'),
      Buffer.from(pb.key_parts[idx2], 'base64url'),
    ]);
    if (key.length !== 32) return null;

    const iv = Buffer.from(pb.iv, 'base64url');
    const payloadBuf = Buffer.from(pb.payload, 'base64url');
    if (payloadBuf.length <= 16) return null;

    const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
    decipher.setAuthTag(payloadBuf.subarray(payloadBuf.length - 16));
    const decrypted = Buffer.concat([
      decipher.update(payloadBuf.subarray(0, payloadBuf.length - 16)),
      decipher.final(),
    ]);
    const data = safeJson<{
      sources?: Array<{ label?: string; mime_type?: string; url?: string }>;
      playlist?: string;
      file?: string;
    }>(decrypted.toString('utf8'));

    const sources = Array.isArray(data?.sources) ? data.sources : [];
    const best =
      sources.find((s) => s.label === '1080p' && s.url) ||
      sources.find((s) => s.mime_type?.includes('mpegurl') && s.url) ||
      sources.find((s) => s.url);
    const rawM3u8 = best?.url || data?.playlist || data?.file || '';
    if (!/^https?:\/\//i.test(rawM3u8)) return null;

    const referer = `${u.origin}/`;
    return { rawM3u8, referer, proxyUrl: buildHlsProxyUrl(rawM3u8, referer) };
  } catch {
    return null;
  }
}

/**
 * Vidara / Vidaraa: POST /api/stream { filecode, device: 'web', codecs: [] }
 */
export async function unpackVidaraToHls(embedUrl: string): Promise<UnpackedHls | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 4500);
  try {
    const clean = embedUrl.split('#')[0].trim();
    const u = new URL(clean);
    const segments = u.pathname.split('/').filter(Boolean);
    const filecode = segments[segments.length - 1] || '';
    if (!filecode) return null;

    const res = await fetch(`${u.origin}/api/stream`, {
      method: 'POST',
      headers: {
        'User-Agent': CHROME_UA,
        'Content-Type': 'application/json',
        Accept: 'application/json, text/plain, */*',
        Origin: u.origin,
        Referer: clean,
      },
      body: JSON.stringify({ filecode, device: 'web', codecs: [] }),
      signal: controller.signal,
    });
    if (!res.ok) return null;
    const json = (await res.json()) as { streaming_url?: string; file?: string };
    const rawM3u8 = String(json?.streaming_url || json?.file || '').trim();
    if (!/^https?:\/\//i.test(rawM3u8)) return null;

    const referer = `${u.origin}/`;
    return { rawM3u8, referer, proxyUrl: buildHlsProxyUrl(rawM3u8, referer) };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Universal unpacker for Byse, Vidara, VidHide, Smoothpre, EarnVids,
 * StreamWish, FileLions, Fastream, 2vcdn
 */
export async function unpackVideoHostToHls(
  embedUrl: string,
  customReferer = ''
): Promise<UnpackedHls | null> {
  try {
    if (/byse|bysevepoin/i.test(embedUrl)) {
      const byse = await unpackByseToHls(embedUrl);
      if (byse) return byse;
    }
    if (/vidaraa?\.[a-z]+/i.test(embedUrl)) {
      return await unpackVidaraToHls(embedUrl);
    }

    const origin = new URL(embedUrl).origin;
    const refererHeader = customReferer || `${origin}/`;
    const res = await fetchText(embedUrl, { Referer: refererHeader }, 3500);
    if (!res.text || /Countries are not allowed|not available in your country/i.test(res.text)) {
      return null;
    }

    const candidates: string[] = [];
    const unpacked = unpackDeanEdwards(res.text);
    if (unpacked) {
      const linksMatch = unpacked.match(/var\s+links\s*=\s*(\{[^}]+\})/);
      const links = safeJson<Record<string, unknown>>(linksMatch?.[1]);
      if (links) {
        for (const key of ['hls2', 'hls3', 'hls4']) {
          const val = String(links[key] || '').trim();
          if (val && !candidates.includes(val)) candidates.push(val);
        }
      }
      if (candidates.length === 0) {
        for (const m of unpacked.matchAll(/["'](https?:\/\/[^"'\s]+\.m3u8[^"'\s]*)["']/gi)) {
          if (m[1] && !candidates.includes(m[1])) candidates.push(m[1]);
        }
      }
    }
    if (candidates.length === 0) {
      const plain = res.text.match(
        /(?:file|src)\s*:\s*["'](https?:\/\/[^"'\s]+\.m3u8[^"'\s]*)["']/i
      )?.[1];
      if (plain) candidates.push(plain.trim());
    }

    const raw = candidates[0];
    if (!raw) return null;
    const rawM3u8 = raw.startsWith('/') ? `${origin}${raw}` : raw;
    const referer = `${origin}/`;
    return { rawM3u8, referer, proxyUrl: buildHlsProxyUrl(rawM3u8, referer) };
  } catch {
    return null;
  }
}

/**
 * Movidy nupload.my decoder (base64 char-code offset array + var sesz)
 */
export async function decodeMovidyNuploadToHls(embedUrl: string): Promise<UnpackedHls | null> {
  try {
    const target = embedUrl.includes('?') ? embedUrl : `${embedUrl}?h=`;
    const res = await fetchText(target, { Referer: 'https://movidy.work/' }, 4500);
    if (!res.text) return null;

    const forEachMatch = res.text.match(/([a-zA-Z0-9_]+)\.forEach\([\s\S]{0,200}?-\s*(\d+)\)/);
    const offsetMatch = forEachMatch ?? res.text.match(/\.forEach\([\s\S]{0,200}?-\s*(\d+)\s*\)/);
    const offset = offsetMatch ? parseInt(offsetMatch[2] || offsetMatch[1], 10) : 0;

    const arrMatch =
      res.text.match(/var\s+[a-zA-Z0-9_]+\s*=\s*(\[\s*["'][A-Za-z0-9+/=]{16,}["'][\s\S]*?\])/) ||
      (forEachMatch
        ? res.text.match(new RegExp(`var\\s+${forEachMatch[1]}\\s*=\\s*(\\[[^\\]]+\\])`))
        : null);
    const sesMatch = res.text.match(/var\s+sesz\s*=\s*["']([^"']+)["']/i);

    if (offset && arrMatch && sesMatch) {
      const items = safeJson<string[]>(arrMatch[1]);
      if (items) {
        const baseStream = items
          .map((item) => {
            const digits = Buffer.from(item, 'base64').toString('utf8').replace(/\D/g, '');
            return String.fromCharCode(parseInt(digits, 10) - offset);
          })
          .join('');
        const rawM3u8 = `${baseStream}?s=${sesMatch[1]}`;
        const referer = `${new URL(target).origin}/`;
        return { rawM3u8, referer, proxyUrl: buildHlsProxyUrl(rawM3u8, referer) };
      }
    }

    // Fallback: nested iframe inside nupload.my
    const nestedIframe = res.text.match(/<iframe[^>]+(?:data-src|src)=["']([^"']+)["']/i)?.[1];
    if (nestedIframe && /vidaraa?|vidhide|smoothpre|earnvids|streamwish|filelions|hglink|hlswish/i.test(nestedIframe)) {
      return await unpackVideoHostToHls(nestedIframe, `${new URL(target).origin}/`);
    }
    return null;
  } catch {
    return null;
  }
}
```

---

## 3. `src/gnula.ts` — GnulaHD (búsqueda, carátulas, capítulos, XOR `gN7d` y pistas)

```ts
import {
  type CatalogCard,
  type LangCode,
  type MediaKind,
  type TrackRecord,
  buildImgProxyUrl,
  decodeHtml,
  fetchText,
  safeJson,
} from './shared.ts';
import { unpackVideoHostToHls } from './unpackers.ts';

export const GNULA_DIRECTORY_URL = 'https://dominiosgnulahd.com/';
export const GNULA_MIRRORS = [
  'https://ww3.gnulahd.nu',
  'https://gnulahd.nu',
  'https://gnula.life',
  'https://gnulahd.bid',
  'https://gnulahd.click',
  'https://ww4.gnulahd.nu',
  'https://ww2.gnulahd.nu',
];

let activeGnulaOrigin = GNULA_MIRRORS[0];

export function normalizeGnulaUrl(raw: string, origin = activeGnulaOrigin): string {
  const s = String(raw || '').trim();
  if (!s) return '';
  if (s.startsWith('//')) return `https:${s}`;
  if (s.startsWith('/')) return `${origin}${s}`;
  return s.replace(
    /^https?:\/\/(?:ww\d+\.)?(?:gnulahd\.(?:nu|click|bid|com)|gnula\.(?:life|nu|space))/i,
    origin
  );
}

/**
 * Discovers fresh operational GnulaHD mirrors from https://dominiosgnulahd.com/
 */
export async function resolveGnulaMirrors(): Promise<string[]> {
  const discovered: string[] = [];
  const res = await fetchText(GNULA_DIRECTORY_URL, {}, 4500);
  if (res.text) {
    const re =
      /href=["'](https:\/\/[^"'\s<>]*(?:gnulahd\.(?:nu|click|bid|com)|gnula\.(?:life|nu|space))[^"'\s<>]*)["']/gi;
    let m: RegExpExecArray | null;
    while ((m = re.exec(res.text)) !== null) {
      try {
        const origin = new URL(m[1]).origin;
        if (!discovered.includes(origin)) discovered.push(origin);
      } catch {
        // skip invalid URL
      }
    }
  }
  return Array.from(new Set([...discovered, activeGnulaOrigin, ...GNULA_MIRRORS]));
}

/**
 * Unpacks XOR-encrypted player JSON payload from /wp-json/gnrd/v1/player
 * Key = [103, 78, 55, 100] ('gN7d')
 */
export function gnrdUnpack(base64Payload: string): {
  langs?: Array<{
    label?: string;
    name?: string;
    flag?: string;
    servers?: Array<{ title?: string; src?: string }>;
  }>;
} {
  try {
    const buf = Buffer.from(base64Payload.trim(), 'base64');
    const key = [103, 78, 55, 100];
    const out = new Uint8Array(buf.length);
    for (let i = 0; i < buf.length; i++) {
      out[i] = buf[i] ^ key[i & 3];
    }
    return JSON.parse(new TextDecoder('utf-8').decode(out));
  } catch {
    return {};
  }
}

export function parseGnulaCards(html: string, origin = activeGnulaOrigin): CatalogCard[] {
  const cards: CatalogCard[] = [];
  const seen = new Set<string>();
  const cardRe = /<a\b([^>]*\bclass="[^"]*\bgnrd-card\b[^"]*"[^>]*)>([\s\S]*?)<\/a>/gi;
  let m: RegExpExecArray | null;

  while ((m = cardRe.exec(html)) !== null) {
    const attrs = m[1] || '';
    const block = m[2] || '';
    const href = attrs.match(/\bhref="([^"]+)"/i)?.[1] || '';
    if (!href || !/\/ver\//i.test(href)) continue;

    const sourceUrl = normalizeGnulaUrl(href, origin);
    if (!sourceUrl || seen.has(sourceUrl)) continue;
    seen.add(sourceUrl);

    const rawImg = block.match(/<img[^>]+(?:data-src|src)="([^"]+)"/i)?.[1] || '';
    const title = decodeHtml(
      block.match(/<span\s+class="gnrd-card-title">([^<]+)<\/span>/i)?.[1] ||
        attrs.match(/\btitle="([^"]+)"/i)?.[1] ||
        block.match(/<img[^>]+alt="([^"]*)"/i)?.[1] ||
        ''
    );
    if (title.length < 2) continue;

    const rating = block.match(/class="gnrd-(?:cm-)?rating"[^>]*>★?\s*([\d.]+)/i)?.[1] || '';
    const year =
      block.match(/<div\s+class="gnrd-card-metaline">[\s\S]*?<span>((?:19|20)\d{2})<\/span>/i)?.[1] ||
      '';
    const genresText = block.match(/<div\s+class="gnrd-card-genres">([^<]+)<\/div>/i)?.[1] || '';
    const genres = genresText
      .split('·')
      .map((g) => decodeHtml(g))
      .filter(Boolean);
    const langs = [...block.matchAll(/<span\s+class="gnrd-lang">([^<]+)<\/span>/gi)].map((lm) => {
      const code = lm[1].trim().toUpperCase();
      if (code === 'CAS' || code === 'CAST' || code === 'ES' || code === 'ESP') return 'Castellano';
      if (code === 'LAT') return 'Latino';
      if (code === 'SUB' || code === 'VOSE') return 'VOSE';
      return code;
    });

    const absImg = rawImg ? normalizeGnulaUrl(rawImg, origin) : '';
    const poster = buildImgProxyUrl(absImg);
    const slug = sourceUrl.split('/ver/')[1]?.replace(/\//g, '') || String(cards.length);
    const isTv = /Temporada|Episodio|Cap[íi]tulo|\bS\d+\b/i.test(block);

    cards.push({
      id: `gnula-${slug}`,
      source: 'gnula',
      mediaType: isTv ? 'tv' : 'movie',
      title,
      year,
      rating,
      overview: 'Disponible en streaming HD vía GnulaHD.',
      poster,
      backdrop: poster,
      sourceUrl,
      languages: langs.length > 0 ? Array.from(new Set(langs)) : ['Castellano', 'Latino', 'VOSE'],
      genres,
    });
  }
  return cards;
}

export async function searchGnula(query: string): Promise<CatalogCard[]> {
  const q = query.trim();
  if (q.length < 2) return [];

  try {
    return await Promise.any(
      GNULA_MIRRORS.slice(0, 3).map(async (origin) => {
        const res = await fetchText(
          `${origin}/wp-json/gnrd/v1/search?q=${encodeURIComponent(q)}`,
          { Referer: `${origin}/`, Accept: 'application/json' },
          4500
        );
        const json = safeJson<{
          results?: Array<{
            title?: unknown;
            url?: unknown;
            img?: unknown;
            type?: unknown;
            year?: unknown;
          }>;
        }>(res.text);
        if (!Array.isArray(json?.results) || json.results.length === 0) {
          throw new Error('empty_gnula');
        }
        activeGnulaOrigin = origin;
        return json.results.map((r, i): CatalogCard => {
          const typeStr = String(r.type || '').toLowerCase();
          const sourceUrl = normalizeGnulaUrl(String(r.url || ''), origin);
          const poster = buildImgProxyUrl(normalizeGnulaUrl(String(r.img || ''), origin));
          const slug = sourceUrl.split('/ver/')[1]?.replace(/\//g, '') || String(i);
          return {
            id: `gnula-${slug}`,
            source: 'gnula',
            mediaType: typeStr.includes('serie') || typeStr.includes('anime') ? 'tv' : 'movie',
            title: decodeHtml(String(r.title || '')),
            year: String(r.year || '').replace(/\D/g, '').slice(0, 4),
            rating: '',
            overview: 'Disponible en streaming HD vía GnulaHD.',
            poster,
            backdrop: poster,
            sourceUrl,
            languages: ['Castellano', 'Latino', 'VOSE'],
            genres: [],
          };
        });
      })
    );
  } catch {
    for (const origin of GNULA_MIRRORS.slice(0, 3)) {
      const res = await fetchText(`${origin}/?s=${encodeURIComponent(q)}`, { Referer: `${origin}/` });
      const cards = parseGnulaCards(res.text, origin);
      if (cards.length > 0) return cards;
    }
    return [];
  }
}

export async function extractGnulaTracks(
  pageUrl: string,
  opts?: { mediaType?: MediaKind; season?: number; episode?: number }
): Promise<TrackRecord[]> {
  const origin = (() => {
    try {
      return new URL(pageUrl).origin;
    } catch {
      return activeGnulaOrigin;
    }
  })();

  const sNum = Math.max(1, opts?.season || 1);
  const eNum = Math.max(1, opts?.episode || 1);
  const slug = pageUrl.match(/\/ver\/([a-z0-9-]+)\/?$/i)?.[1] || '';

  const candidateUrls =
    opts?.mediaType === 'tv' && slug
      ? [
          `${origin}/${slug}-${sNum}x${String(eNum).padStart(2, '0')}/`,
          `${origin}/${slug}-${sNum}x${eNum}/`,
          pageUrl,
        ]
      : [pageUrl];

  let pid = 0;
  let token = '';
  let resolvedPageUrl = pageUrl;

  for (const url of candidateUrls) {
    const res = await fetchText(url, { Referer: `${origin}/` }, 4500);
    const match = res.text.match(
      /var\s+_gnrdPid\s*=\s*(\d+)\s*,\s*_gnrdTok\s*=\s*["']([a-f0-9]+)["']/i
    );
    if (match) {
      pid = parseInt(match[1], 10);
      token = match[2];
      resolvedPageUrl = url;
      break;
    }
  }
  if (!pid || !token) return [];

  const playerRes = await fetchText(
    `${origin}/wp-json/gnrd/v1/player?id=${pid}&t=${encodeURIComponent(token)}`,
    {
      Referer: resolvedPageUrl,
      Accept: 'application/json',
      'X-Requested-With': 'XMLHttpRequest',
      'X-Gn-Scr': '1920x1080|1920x1040|1920x950|1|0|0|8|8|24|0|1|hw',
      'X-Gn-Dev': 'a1b2c3d4e5f6',
      'Sec-Fetch-Dest': 'empty',
      'Sec-Fetch-Mode': 'cors',
      'Sec-Fetch-Site': 'same-origin',
    },
    4000
  );
  const playerJson = safeJson<{ p?: unknown; d?: unknown }>(playerRes.text);
  const rawPayload = playerJson?.p ?? playerJson?.d;
  if (!rawPayload) return [];

  const unpacked =
    typeof rawPayload === 'string'
      ? gnrdUnpack(rawPayload)
      : (rawPayload as { langs?: Array<{ label?: string; name?: string; flag?: string; servers?: Array<{ title?: string; src?: string }> }> });
  const langs = Array.isArray(unpacked.langs) ? unpacked.langs : [];

  const jobs: Array<{ lang: LangCode; srvTitle: string; srcUrl: string }> = [];
  for (const langItem of langs) {
    const rawLang = String(langItem.label || langItem.name || '').toLowerCase();
    let lang: LangCode = 'ES';
    if (rawLang.includes('latino') || langItem.flag === 'MX') lang = 'LAT';
    else if (rawLang.includes('sub') || langItem.flag === 'US') lang = 'VOSE';
    for (const srv of langItem.servers || []) {
      const srcUrl = String(srv?.src || '').trim();
      if (/^https?:\/\//i.test(srcUrl)) {
        jobs.push({ lang, srvTitle: String(srv?.title || 'HD').trim(), srcUrl });
      }
    }
  }

  const tracks = await Promise.all(
    jobs.slice(0, 8).map(async (job, idx): Promise<TrackRecord> => {
      const hostUnpacked = await unpackVideoHostToHls(job.srcUrl, resolvedPageUrl).catch(() => null);
      const langName = job.lang === 'ES' ? 'Castellano' : job.lang === 'LAT' ? 'Latino' : 'VOSE';
      return {
        id: `gnula-${pid}-${job.lang.toLowerCase()}-${idx}`,
        source: 'gnula',
        label: `${langName} · GnulaHD (${job.srvTitle})`,
        lang: job.lang,
        quality: hostUnpacked ? '1080p HLS' : 'Embed',
        sourceUrl: job.srcUrl,
        rawM3u8: hostUnpacked?.rawM3u8,
        proxyUrl: hostUnpacked?.proxyUrl,
        referer: hostUnpacked?.referer || resolvedPageUrl,
        kind: hostUnpacked ? 'hls' : 'embed',
      };
    })
  );

  return tracks.sort((a, b) => (a.kind === 'hls' ? 0 : 1) - (b.kind === 'hls' ? 0 : 1));
}
```

---

## 4. `src/movidy.ts` — Movidy (búsqueda, carátulas, episodios y `nupload.my`)

```ts
import {
  type CatalogCard,
  type LangCode,
  type TrackRecord,
  buildImgProxyUrl,
  decodeHtml,
  fetchText,
} from './shared.ts';
import { decodeMovidyNuploadToHls, unpackVideoHostToHls } from './unpackers.ts';

export const MOVIDY_MIRRORS = [
  'https://movidy.work',
  'https://movidy.pw',
  'https://movidy.cc',
];

export function normalizeMovidyUrl(raw: string, origin = MOVIDY_MIRRORS[0]): string {
  const s = String(raw || '').trim();
  if (!s) return '';
  if (s.startsWith('/')) return `${origin}${s}`;
  return s.replace(/^https?:\/\/(?:www\.)?movidy\.(?:pw|tv|ws|cc|work)\b/i, origin);
}

export function parseMovidyCards(html: string, origin = MOVIDY_MIRRORS[0]): CatalogCard[] {
  const cards: CatalogCard[] = [];
  const seen = new Set<string>();
  const re =
    /<a\b([^>]*href=["']((?:https?:\/\/(?:www\.)?movidy\.[a-z]+)?\/ver\/[^"']+)["'][^>]*)>([\s\S]{0,900}?)<\/a>/gi;
  let m: RegExpExecArray | null;

  while ((m = re.exec(html)) !== null) {
    const attrs = m[1] || '';
    const block = m[3] || '';
    const sourceUrl = normalizeMovidyUrl(m[2], origin);
    if (!sourceUrl || seen.has(sourceUrl)) continue;

    const title = decodeHtml(
      block.match(/<(h[234])\b[^>]*>([\s\S]*?)<\/\1>/i)?.[2]?.replace(/<[^>]+>/g, ' ') ||
        block.match(/<span[^>]*class=["'][^"']*title[^"']*["'][^>]*>([\s\S]*?)<\/span>/i)?.[1]?.replace(/<[^>]+>/g, ' ') ||
        block.match(/<img[^>]+alt=["']([^"']{2,140})["']/i)?.[1] ||
        attrs.match(/\btitle=["']([^"']{2,140})["']/i)?.[1] ||
        ''
    );
    if (title.length < 2) continue;
    seen.add(sourceUrl);

    const rawPoster =
      block.match(/<img[^>]+(?:data-lazy-src|data-src|src)=["']([^"']+)["']/i)?.[1] || '';
    const absPoster = rawPoster.startsWith('//')
      ? `https:${rawPoster}`
      : rawPoster.startsWith('/')
      ? `${origin}${rawPoster}`
      : rawPoster;
    const poster = buildImgProxyUrl(absPoster);
    const year = block.match(/\b((?:19|20)\d{2})\b/)?.[1] || '';
    const slug = sourceUrl.split('/ver/')[1]?.replace(/\//g, '') || String(cards.length);

    cards.push({
      id: `movidy-${slug}`,
      source: 'movidy',
      mediaType: 'movie', // Movidy cards resolve exact type when opening the /ver/ page
      title,
      year,
      rating: '',
      overview: 'Disponible en Castellano, Latino y VOSE vía Movidy.',
      poster,
      backdrop: poster,
      sourceUrl,
      languages: ['Castellano', 'Latino', 'VOSE'],
      genres: [],
    });
  }
  return cards;
}

export async function searchMovidy(query: string): Promise<CatalogCard[]> {
  const q = query.trim();
  if (q.length < 2) return [];
  for (const origin of MOVIDY_MIRRORS) {
    const res = await fetchText(
      `${origin}/?s=${encodeURIComponent(q)}&_=${Date.now()}`,
      { Referer: `${origin}/` },
      4600
    );
    const cards = parseMovidyCards(res.text, origin);
    if (cards.length > 0) return cards;
  }
  return [];
}

function isolateEpisodeSlice(html: string, season?: number, episode?: number): string {
  if (!season || !episode) return html;
  let working = html;
  const seasonStart = new RegExp(`<(?:ul|div)[^>]*\\bdata-temp\\s*=\\s*["']${season}["'][^>]*>`, 'i').exec(working);
  if (seasonStart) {
    const after = working.slice(seasonStart.index + seasonStart[0].length);
    const next = /<(?:ul|div)[^>]*\bdata-temp\s*=\s*["']\d+["'][^>]*>|<\/ul>|id=["']comments["']/i.exec(after);
    working = next ? after.slice(0, next.index) : after.slice(0, 28000);
  }
  const epPatterns = [
    new RegExp(
      `<(?:li|div)[^>]*\\bdata-(?:num|ep|episode)\\s*=\\s*["']0*${episode}["'][^>]*>([\\s\\S]*?)(?=<(?:li|div)[^>]*\\bdata-(?:num|ep|episode)|<\\/ul>|$)`,
      'i'
    ),
    new RegExp(`(?:>${season}x0*${episode}\\b|Episodio\\s+0*${episode}\\b|Cap(?:[ií]tulo)?\\s*0*${episode}\\b)[\\s\\S]{0,1800}`, 'i'),
  ];
  for (const pat of epPatterns) {
    const match = working.match(pat);
    if (match?.[0] && /play-url/i.test(match[0])) return match[0];
  }
  return '';
}

export async function extractMovidyTracks(
  verUrl: string,
  opts?: { season?: number; episode?: number }
): Promise<TrackRecord[]> {
  let html = '';
  for (const origin of MOVIDY_MIRRORS) {
    const target = normalizeMovidyUrl(verUrl, origin);
    const res = await fetchText(target, { Referer: `${origin}/` }, 5000);
    if (res.text && /play-url|data-url|data-embed/i.test(res.text)) {
      html = res.text;
      break;
    }
  }
  if (!html) return [];

  const scoped = isolateEpisodeSlice(html, opts?.season, opts?.episode);
  const trackRe = /<(li|span|button|div)\b([^>]*\b(?:play-url|data-url|data-embed)\b[^>]*)>([\s\S]*?)<\/\1>/gi;
  const seen = new Set<string>();
  const rawJobs: Array<{ lang: LangCode; label: string; embedUrl: string }> = [];
  let m: RegExpExecArray | null;

  while ((m = trackRe.exec(scoped)) !== null) {
    const attrs = m[2] || '';
    const inner = m[3] || '';
    const rawData = attrs.match(/\bdata-(?:url|embed|src|link)\s*=\s*["']([^"']+)["']/i)?.[1]?.trim() || '';
    if (!rawData || rawData.toLowerCase() === 'array' || seen.has(rawData)) continue;
    seen.add(rawData);

    let embedUrl = rawData;
    if (!embedUrl.startsWith('http')) {
      try {
        embedUrl = Buffer.from(rawData, 'base64').toString('utf8').trim();
      } catch {
        continue;
      }
    }
    if (!/^https?:\/\//i.test(embedUrl)) continue;

    const text = decodeHtml(inner.replace(/<[^>]+>/g, ' '));
    let lang: LangCode = 'ES';
    if (/latino/i.test(text)) lang = 'LAT';
    else if (/subtitulado|vose|original/i.test(text)) lang = 'VOSE';
    rawJobs.push({
      lang,
      label: lang === 'ES' ? 'Castellano HD · Movidy' : lang === 'LAT' ? 'Latino HD · Movidy' : 'VOSE · Movidy',
      embedUrl,
    });
  }

  const tracks = await Promise.all(
    rawJobs.slice(0, 6).map(async (job, idx): Promise<TrackRecord> => {
      const unpacked = /nupload/i.test(job.embedUrl)
        ? await decodeMovidyNuploadToHls(job.embedUrl)
        : await unpackVideoHostToHls(job.embedUrl);
      return {
        id: `movidy-${job.lang.toLowerCase()}-${idx}`,
        source: 'movidy',
        label: job.label,
        lang: job.lang,
        quality: unpacked ? 'HD HLS' : 'Embed',
        sourceUrl: job.embedUrl,
        rawM3u8: unpacked?.rawM3u8,
        proxyUrl: unpacked?.proxyUrl,
        referer: unpacked?.referer || `${MOVIDY_MIRRORS[0]}/`,
        kind: unpacked ? 'hls' : 'embed',
      };
    })
  );

  return tracks.sort((a, b) => (a.kind === 'hls' ? 0 : 1) - (b.kind === 'hls' ? 0 : 1));
}
```

---

## 5. `src/bingetrix.ts` — BingeTrix (`screenfetch4.cyou` + soporte WASM)

```ts
import {
  type MediaKind,
  type TrackRecord,
  buildHlsProxyUrl,
  fetchBuffer,
  fetchText,
  safeJson,
} from './shared.ts';

interface BingetrixWasmExports {
  alloc: (len: number) => number;
  decrypt: (ptr: number, len: number) => number;
  memory: WebAssembly.Memory;
}

const wasmCache = new Map<string, WebAssembly.Module>();

async function decryptWasmStreamUrls(
  encodedB64: string,
  vs: { w?: string; wasm_url?: string; wasm?: string }
): Promise<string[]> {
  const key = vs.w || vs.wasm_url || 'default';
  let mod = wasmCache.get(key);
  if (!mod) {
    const bytes = vs.wasm_url
      ? await fetchBuffer(vs.wasm_url, {}, 6000)
      : vs.wasm
      ? Buffer.from(vs.wasm, 'base64')
      : null;
    if (!bytes || bytes.length === 0) return [];
    mod = await WebAssembly.compile(new Uint8Array(bytes));
    wasmCache.set(key, mod);
  }
  const inst = await WebAssembly.instantiate(mod, {});
  const ex = inst.exports as Partial<BingetrixWasmExports>;
  if (typeof ex.alloc !== 'function' || typeof ex.decrypt !== 'function' || !ex.memory) {
    return [];
  }
  const enc = Buffer.from(encodedB64, 'base64');
  const ptr = ex.alloc(enc.length);
  new Uint8Array(ex.memory.buffer, ptr, enc.length).set(enc);
  const outLen = ex.decrypt(ptr, enc.length);
  if (outLen <= 0) return [];
  const raw = new TextDecoder('utf-8').decode(new Uint8Array(ex.memory.buffer, ptr, outLen));
  const parsed = safeJson<string[] | { stream_urls?: string[] }>(raw);
  if (Array.isArray(parsed)) return parsed;
  if (parsed && Array.isArray(parsed.stream_urls)) return parsed.stream_urls;
  return raw.startsWith('http') ? [raw.trim()] : [];
}

export async function extractBingetrixTracks(opts: {
  tmdbId: string | number;
  mediaType: MediaKind;
  season?: number;
  episode?: number;
}): Promise<TrackRecord[]> {
  const cleanId = String(opts.tmdbId || '').replace(/\D/g, '');
  if (!cleanId) return [];
  const mType: MediaKind = opts.mediaType === 'tv' ? 'tv' : 'movie';
  const vsQuery =
    mType === 'tv' && opts.season && opts.episode
      ? `type=tv&id=${cleanId}&season=${opts.season}&episode=${opts.episode}`
      : `type=movie&id=${cleanId}`;

  const vsRes = await fetchText(
    `https://screenfetch4.cyou/vs_src.php?${vsQuery}`,
    {
      Referer: `https://screenfetch4.cyou/embed/${mType}?tmdb=${cleanId}&o=https%3A%2F%2Fbingetrix.sc`,
    },
    4000
  );
  const vsJson = safeJson<{ src?: string }>(vsRes.text);
  if (!vsJson?.src) return [];

  const playerOrigin = new URL(vsJson.src).origin;
  const landing = await fetchText(vsJson.src, {
    Referer: 'https://screenfetch4.cyou/',
    Origin: 'https://screenfetch4.cyou',
  });
  const cfg = safeJson<{ playerUrl?: string; metaApi?: string }>(
    landing.text.match(/window\.CFG\s*=\s*(\{[^;]+\});/)?.[1]
  );
  if (!cfg?.playerUrl) return [];

  const playerHtml = await fetchText(`${playerOrigin}${cfg.playerUrl}`, {
    Referer: vsJson.src,
  });
  const pCfg = safeJson<{ apiToken?: string; turnstile?: unknown; metaApi?: string; api?: string }>(
    playerHtml.text.match(/window\.CONFIG\s*=\s*(\{[^;]+\});/)?.[1]
  );
  if (!pCfg?.apiToken || (pCfg.turnstile && !String(pCfg.apiToken).trim())) return [];

  const baseMetaApi = pCfg.metaApi || cfg.metaApi || '';
  const baseStreamApi = pCfg.api || (baseMetaApi ? `${baseMetaApi}&stream_urls` : '');
  if (!baseStreamApi) return [];

  const apiUrl = `${baseStreamApi}${baseStreamApi.includes('?') ? '&' : '?'}api_token=${encodeURIComponent(pCfg.apiToken)}`;
  const apiRes = await fetchText(apiUrl, {
    Referer: `${playerOrigin}/`,
    Origin: playerOrigin,
    Accept: 'application/json',
  });
  const apiJson = safeJson<{
    data?: { stream_urls?: string[] | string };
    vs?: { w?: string; wasm_url?: string; wasm?: string };
  }>(apiRes.text);

  let rawUrls: string[] = [];
  if (Array.isArray(apiJson?.data?.stream_urls)) {
    rawUrls = apiJson.data.stream_urls;
  } else if (apiJson?.vs && typeof apiJson.data?.stream_urls === 'string') {
    rawUrls = await decryptWasmStreamUrls(apiJson.data.stream_urls, apiJson.vs).catch(() => []);
  }

  return rawUrls
    .filter((u) => /^https?:\/\//i.test(u))
    .map((url, idx): TrackRecord => {
      const isHls = /\.m3u8(\?|$)/i.test(url);
      const referer = `${playerOrigin}/`;
      return {
        id: `bingetrix-${mType}-${cleanId}-${idx + 1}`,
        source: 'bingetrix',
        label: `BingeTrix · English #${idx + 1}`,
        lang: 'EN',
        quality: isHls ? '1080p HLS' : 'Embed',
        sourceUrl: url,
        rawM3u8: isHls ? url : undefined,
        proxyUrl: isHls ? buildHlsProxyUrl(url, referer) : undefined,
        referer,
        kind: isHls ? 'hls' : 'embed',
      };
    });
}
```

---

## 6. `src/seriesmetro.ts` — SeriesMetro (catálogo, carátulas, capítulos y `trembed=`)

```ts
import {
  type CatalogCard,
  type LangCode,
  type TrackRecord,
  buildImgProxyUrl,
  decodeHtml,
  fetchText,
  slugify,
} from './shared.ts';
import { unpackVideoHostToHls } from './unpackers.ts';

export const SERIES_METRO_MIRRORS = [
  'https://www3.seriesmetro.net',
  'https://www2.seriesmetro.net',
  'https://seriesmetro.net',
  'https://magistv24.com',
];

export function parseSeriesMetroCards(html: string, origin: string, limit = 40): CatalogCard[] {
  const cards: CatalogCard[] = [];
  const seen = new Set<string>();
  const articleRe = /<article\b[^>]*>([\s\S]*?)<\/article>/gi;
  let m: RegExpExecArray | null;

  while ((m = articleRe.exec(html)) !== null && cards.length < limit) {
    const block = m[1] || '';
    const hrefMatch = block.match(
      /href=["']((?:https?:\/\/[^"']+)?\/series?\/([a-z0-9][a-z0-9_-]*)\/?(?:\?[^"']*)?)["']/i
    );
    if (!hrefMatch) continue;
    const slug = hrefMatch[2].toLowerCase();
    if (!slug || seen.has(slug) || ['page', 'category', 'tag', 'feed'].includes(slug)) continue;
    seen.add(slug);

    const rawHref = hrefMatch[1].split('?')[0];
    const sourceUrl = rawHref.startsWith('/') ? `${origin}${rawHref}` : rawHref;
    const rawPoster =
      block.match(/<img[^>]+(?:data-lazy-src|data-src|src)=["']([^"']+)["']/i)?.[1] || '';
    const absPoster = rawPoster.startsWith('//')
      ? `https:${rawPoster}`
      : rawPoster.startsWith('/')
      ? `${origin}${rawPoster}`
      : rawPoster;
    const poster = buildImgProxyUrl(absPoster);
    const title = decodeHtml(
      block.match(/<h[23][^>]*class=["'][^"']*entry-title[^"']*["'][^>]*>([^<]{2,140})<\/h[23]>/i)?.[1] ||
        block.match(/<h[23][^>]*>([^<]{2,140})<\/h[23]>/i)?.[1] ||
        block.match(/<img[^>]+alt=["'](?:Image\s+)?([^"']{2,140})["']/i)?.[1] ||
        slug.replace(/-/g, ' ')
    );
    const year =
      block.match(/<span[^>]*class=["'][^"']*year[^"']*["'][^>]*>((?:19|20)\d{2})<\/span>/i)?.[1] || '';
    const rating =
      block.match(/class=["']vote["'][^>]*>[\s\S]{0,80}?(\d+(?:\.\d+)?)\s*<\/span>/i)?.[1] || '';

    cards.push({
      id: `seriesmetro-${slug}`,
      source: 'seriesmetro',
      mediaType: 'tv',
      title,
      year,
      rating,
      overview: 'Series en Castellano, Latino y VOSE vía SeriesMetro.',
      poster,
      backdrop: poster,
      sourceUrl,
      languages: ['Castellano', 'Latino', 'VOSE'],
      genres: [],
    });
  }
  return cards;
}

export async function searchSeriesMetro(query: string): Promise<CatalogCard[]> {
  const q = query.trim();
  if (q.length < 2) return [];
  for (const origin of SERIES_METRO_MIRRORS) {
    const res = await fetchText(`${origin}/?s=${encodeURIComponent(q)}`, { Referer: `${origin}/` }, 3800);
    const cards = parseSeriesMetroCards(res.text, origin);
    if (cards.length > 0) return cards;
  }
  return [];
}

export async function fetchSeriesMetroCatalog(page = 1): Promise<CatalogCard[]> {
  const paths = ['/cartelera-series/', '/series/', '/'];
  for (const origin of SERIES_METRO_MIRRORS) {
    for (const p of paths) {
      const target = page > 1 && p !== '/' ? `${origin}${p.replace(/\/+$/, '')}/page/${page}/` : `${origin}${p}`;
      const res = await fetchText(target, { Referer: `${origin}/` }, 4500);
      const cards = parseSeriesMetroCards(res.text, origin, 48);
      if (cards.length > 0) return cards;
    }
  }
  return [];
}

export async function extractSeriesMetroTracks(opts: {
  title: string;
  season: number;
  episode: number;
}): Promise<TrackRecord[]> {
  const slug = slugify(opts.title);
  if (!slug) return [];
  const s = Math.max(1, opts.season);
  const e = Math.max(1, opts.episode);

  for (const origin of SERIES_METRO_MIRRORS) {
    const epCandidates = [
      `${origin}/capitulo/${slug}-${s}x${e}/`,
      `${origin}/capitulo/${slug}-${s}x${String(e).padStart(2, '0')}/`,
    ];
    let epHtml = '';
    let epUrl = '';
    for (const url of epCandidates) {
      const res = await fetchText(url, { Referer: `${origin}/` }, 3500);
      if (res.text && /trembed=|data-src|iframe/i.test(res.text)) {
        epHtml = res.text;
        epUrl = url;
        break;
      }
    }
    if (!epHtml) continue;

    const options: Array<{ lang: LangCode; trembedUrl: string }> = [];
    const optRe = /href=["']([^"']*trembed=[^"']+)["'][^>]*>([\s\S]{0,200}?)<\/a>/gi;
    let m: RegExpExecArray | null;
    while ((m = optRe.exec(epHtml)) !== null) {
      const trembedUrl = decodeHtml(m[1]);
      const ctx = m[2].toLowerCase();
      let lang: LangCode = 'ES';
      if (ctx.includes('latino')) lang = 'LAT';
      else if (ctx.includes('sub') || ctx.includes('vose')) lang = 'VOSE';
      options.push({ lang, trembedUrl });
    }
    if (options.length === 0) continue;

    const tracks = await Promise.all(
      options.slice(0, 6).map(async (opt, idx): Promise<TrackRecord | null> => {
        const tRes = await fetchText(opt.trembedUrl, { Origin: origin, Referer: epUrl }, 3200);
        const innerUrl = decodeHtml(
          tRes.text.match(/<iframe[^>]+(?:data-src|src)=["']([^"']+)["']/i)?.[1] || ''
        );
        if (!/^https?:\/\//i.test(innerUrl)) return null;

        const unpacked = await unpackVideoHostToHls(innerUrl, epUrl).catch(() => null);
        const langName = opt.lang === 'ES' ? 'Castellano' : opt.lang === 'LAT' ? 'Latino' : 'VOSE';
        return {
          id: `seriesmetro-${slug}-${s}x${e}-${opt.lang.toLowerCase()}-${idx}`,
          source: 'seriesmetro',
          label: `${langName} HD · SeriesMetro`,
          lang: opt.lang,
          quality: unpacked ? '1080p HLS' : 'Embed',
          sourceUrl: innerUrl,
          rawM3u8: unpacked?.rawM3u8,
          proxyUrl: unpacked?.proxyUrl,
          referer: unpacked?.referer || `${origin}/`,
          kind: unpacked ? 'hls' : 'embed',
        };
      })
    );
    const clean = tracks.filter((t): t is TrackRecord => t !== null);
    if (clean.length > 0) {
      return clean.sort((a, b) => (a.kind === 'hls' ? 0 : 1) - (b.kind === 'hls' ? 0 : 1));
    }
  }
  return [];
}
```

---

## 7. `src/proxies.ts` — Proxy de carátulas (`/api/img-proxy`) + Proxy HLS (`.m3u8` + `.ts`)

```ts
import type { Express, Request, Response } from 'express';
import { Readable } from 'node:stream';
import {
  CHROME_UA,
  assertSafeProxyUrl,
  buildHlsProxyUrl,
  buildTsProxyUrl,
} from './shared.ts';

const SAFE_IMAGE_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
  'image/avif',
]);

function applyCors(res: Response): void {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, HEAD, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Range, Content-Type');
  res.setHeader('Access-Control-Expose-Headers', 'Content-Length, Content-Range, Accept-Ranges');
}

function getOrigin(req: Request): string {
  const proto = String(req.headers['x-forwarded-proto'] || req.protocol || 'http').split(',')[0].trim();
  const host = String(req.headers['x-forwarded-host'] || req.headers.host || 'localhost:3000').split(',')[0].trim();
  return `${proto}://${host}`;
}

export function rewriteM3u8Manifest(
  manifestText: string,
  baseUrl: string,
  referer: string,
  originPrefix = ''
): string {
  const lines = manifestText.split(/\r?\n/);
  let nextLineIsVariant = false;

  return lines
    .map((line) => {
      const trimmed = line.trim();
      if (!trimmed) return line;

      // Rewrite URI="..." inside #EXT-X-KEY, #EXT-X-MAP, #EXT-X-MEDIA
      if (trimmed.startsWith('#')) {
        if (trimmed.startsWith('#EXT-X-STREAM-INF')) {
          nextLineIsVariant = true;
          return line;
        }
        return line.replace(/URI="([^"]+)"/gi, (_m, rawUri: string) => {
          try {
            const abs = new URL(rawUri, baseUrl).href;
            const isSubPlaylist = /\.m3u8(\?|$)/i.test(abs);
            const proxied = isSubPlaylist
              ? buildHlsProxyUrl(abs, referer, originPrefix)
              : buildTsProxyUrl(abs, referer, originPrefix);
            return `URI="${proxied}"`;
          } catch {
            return _m;
          }
        });
      }

      try {
        const abs = new URL(trimmed, baseUrl).href;
        const isPlaylist = nextLineIsVariant || /\.m3u8(\?|$)/i.test(abs);
        nextLineIsVariant = false;
        return isPlaylist
          ? buildHlsProxyUrl(abs, referer, originPrefix)
          : buildTsProxyUrl(abs, referer, originPrefix);
      } catch {
        nextLineIsVariant = false;
        return line;
      }
    })
    .join('\n');
}

export function registerMediaProxyRoutes(app: Express): void {
  // 1) Carátulas y pósters (añade Referer y cachea 24h)
  app.get('/api/img-proxy', async (req: Request, res: Response) => {
    const rawUrl = String(req.query.url || '').trim();
    if (!rawUrl) {
      res.status(400).end();
      return;
    }
    const ctrl = new AbortController();
    const onClose = () => {
      if (!res.writableEnded) ctrl.abort();
    };
    req.once('close', onClose);
    res.once('finish', () => req.off('close', onClose));

    try {
      const target = rawUrl.startsWith('//') ? `https:${rawUrl}` : rawUrl;
      const parsed = await assertSafeProxyUrl(target);
      const headers: Record<string, string> = {
        'User-Agent': CHROME_UA,
        Accept: 'image/avif,image/webp,image/png,image/jpeg,image/gif,*/*;q=0.5',
      };
      if (/(?:movidy|gnula|seriesmetro)/i.test(parsed.hostname)) {
        headers.Referer = `${parsed.origin}/`;
      }
      const upstream = await fetch(parsed.href, { headers, signal: ctrl.signal });
      if (!upstream.ok || !upstream.body) {
        res.status(404).end();
        return;
      }
      const mime = String(upstream.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
      if (mime && !SAFE_IMAGE_TYPES.has(mime) && mime !== 'application/octet-stream') {
        void upstream.body.cancel().catch(() => {});
        res.status(415).end();
        return;
      }
      res.setHeader('Content-Type', SAFE_IMAGE_TYPES.has(mime) ? mime : 'image/webp');
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox");
      res.setHeader('Cache-Control', 'public, max-age=86400');
      Readable.fromWeb(upstream.body as never).pipe(res);
    } catch {
      if (!res.headersSent) res.status(404).end();
    }
  });

  // 2) Manifiesto HLS (.m3u8) con reescritura de rutas y cabeceras
  app.get('/api/hls-proxy/stream.m3u8', async (req: Request, res: Response) => {
    applyCors(res);
    const rawUrl = String(req.query.url || '').trim();
    const referer = String(req.query.referer || '').trim();
    const useAbs = req.query.abs === '1';
    if (!rawUrl) {
      res.status(400).json({ error: 'Missing url' });
      return;
    }

    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 8000);
    const onClose = () => {
      if (!res.writableEnded) ctrl.abort();
    };
    req.once('close', onClose);
    res.once('finish', () => {
      clearTimeout(timer);
      req.off('close', onClose);
    });

    try {
      const parsed = await assertSafeProxyUrl(rawUrl);
      const headers: Record<string, string> = {
        'User-Agent': CHROME_UA,
        Accept: '*/*',
      };
      if (referer) {
        headers.Referer = referer;
        try {
          headers.Origin = new URL(referer).origin;
        } catch {
          // ignore malformed referer origin
        }
      }
      const upstream = await fetch(parsed.href, { headers, redirect: 'follow', signal: ctrl.signal });
      if (!upstream.ok) {
        res.status(upstream.status >= 400 ? upstream.status : 502).send('Upstream HLS error');
        return;
      }
      const text = await upstream.text();
      if (!text.includes('#EXTM3U')) {
        res.status(424).send('Invalid HLS manifest');
        return;
      }
      const originPrefix = useAbs ? getOrigin(req) : '';
      const rewritten = rewriteM3u8Manifest(text, upstream.url || parsed.href, referer, originPrefix);

      res.setHeader('Content-Type', 'application/vnd.apple.mpegurl; charset=utf-8');
      res.setHeader('Cache-Control', 'no-store');
      res.send(rewritten);
    } catch {
      if (!res.headersSent) res.status(502).send('HLS proxy failed');
    } finally {
      clearTimeout(timer);
    }
  });

  // 3) Segmentos HLS (.ts / .m4s / claves AES)
  app.get('/api/ts-proxy/segment.ts', async (req: Request, res: Response) => {
    applyCors(res);
    const rawUrl = String(req.query.url || '').trim();
    const referer = String(req.query.referer || '').trim();
    if (!rawUrl) {
      res.status(400).end();
      return;
    }

    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 15_000);
    const onClose = () => {
      if (!res.writableEnded) ctrl.abort();
    };
    req.once('close', onClose);
    res.once('finish', () => {
      clearTimeout(timer);
      req.off('close', onClose);
    });

    try {
      const parsed = await assertSafeProxyUrl(rawUrl);
      const headers: Record<string, string> = {
        'User-Agent': CHROME_UA,
        Accept: '*/*',
      };
      if (referer) {
        headers.Referer = referer;
        try {
          headers.Origin = new URL(referer).origin;
        } catch {
          // ignore
        }
      }
      if (req.headers.range) headers.Range = String(req.headers.range);

      const upstream = await fetch(parsed.href, { headers, redirect: 'follow', signal: ctrl.signal });
      if (!upstream.ok || !upstream.body) {
        res.status(upstream.status >= 400 ? upstream.status : 502).end();
        return;
      }

      res.status(upstream.status);
      const ct = upstream.headers.get('content-type');
      const cl = upstream.headers.get('content-length');
      const cr = upstream.headers.get('content-range');
      if (ct) res.setHeader('Content-Type', ct);
      if (cl) res.setHeader('Content-Length', cl);
      if (cr) res.setHeader('Content-Range', cr);
      res.setHeader('Accept-Ranges', 'bytes');
      res.setHeader('Cache-Control', 'public, max-age=300');

      const nodeStream = Readable.fromWeb(upstream.body as never);
      nodeStream.on('error', () => {
        if (!res.writableEnded) res.end();
      });
      nodeStream.pipe(res);
    } catch {
      if (!res.headersSent) res.status(502).end();
    } finally {
      clearTimeout(timer);
    }
  });
}
```

---

## 8. `src/server.ts` — Servidor Express listo para arrancar (`npx tsx src/server.ts`)

```ts
import express from 'express';
import cors from 'cors';
import { type MediaKind } from './shared.ts';
import { searchGnula, extractGnulaTracks } from './gnula.ts';
import { searchMovidy, extractMovidyTracks } from './movidy.ts';
import { extractBingetrixTracks } from './bingetrix.ts';
import {
  searchSeriesMetro,
  fetchSeriesMetroCatalog,
  extractSeriesMetroTracks,
} from './seriesmetro.ts';
import { registerMediaProxyRoutes } from './proxies.ts';

const app = express();
app.use(cors());
registerMediaProxyRoutes(app);

// Buscar películas/series (títulos + carátulas proxied)
app.get('/api/search', async (req, res) => {
  const q = String(req.query.q || '').trim();
  if (q.length < 2) {
    res.json({ items: [] });
    return;
  }
  const [gnula, movidy, sm] = await Promise.all([
    searchGnula(q).catch(() => []),
    searchMovidy(q).catch(() => []),
    searchSeriesMetro(q).catch(() => []),
  ]);
  res.json({ items: [...gnula, ...movidy, ...sm] });
});

// Catálogo rápido de series (SeriesMetro)
app.get('/api/catalog/series', async (req, res) => {
  const page = Math.max(1, parseInt(String(req.query.page || '1'), 10) || 1);
  const items = await fetchSeriesMetroCatalog(page).catch(() => []);
  res.json({ page, items });
});

// Extractor unificado -> devuelve pistas con proxyUrl listo para hls.js
app.get('/api/extract', async (req, res) => {
  const title = String(req.query.title || '').trim();
  const mediaType: MediaKind = req.query.mediaType === 'tv' ? 'tv' : 'movie';
  const tmdbId = String(req.query.tmdbId || '').replace(/\D/g, '');
  const season = parseInt(String(req.query.season || '1'), 10) || 1;
  const episode = parseInt(String(req.query.episode || '1'), 10) || 1;
  const gnulaUrl = String(req.query.gnulaUrl || '').trim();
  const movidyUrl = String(req.query.movidyUrl || '').trim();

  const tasks = await Promise.allSettled([
    gnulaUrl
      ? extractGnulaTracks(gnulaUrl, { mediaType, season, episode })
      : title
      ? searchGnula(title).then((hits) =>
          hits[0]?.sourceUrl
            ? extractGnulaTracks(hits[0].sourceUrl, { mediaType, season, episode })
            : []
        )
      : Promise.resolve([]),
    movidyUrl
      ? extractMovidyTracks(movidyUrl, mediaType === 'tv' ? { season, episode } : undefined)
      : title
      ? searchMovidy(title).then((hits) =>
          hits[0]?.sourceUrl
            ? extractMovidyTracks(
                hits[0].sourceUrl,
                mediaType === 'tv' ? { season, episode } : undefined
              )
            : []
        )
      : Promise.resolve([]),
    mediaType === 'tv' && title
      ? extractSeriesMetroTracks({ title, season, episode })
      : Promise.resolve([]),
    tmdbId
      ? extractBingetrixTracks({ tmdbId, mediaType, season, episode })
      : Promise.resolve([]),
  ]);

  const tracks = tasks
    .flatMap((t) => (t.status === 'fulfilled' ? t.value : []))
    .sort((a, b) => (a.kind === 'hls' ? 0 : 1) - (b.kind === 'hls' ? 0 : 1));

  const bestHls = tracks.find((t) => t.kind === 'hls' && t.proxyUrl);
  res.json({
    success: tracks.length > 0,
    streamUrl: bestHls?.proxyUrl || null,
    mode: bestHls ? 'hls' : tracks.length > 0 ? 'embed' : 'none',
    tracks,
  });
});

const port = parseInt(process.env.PORT || '3000', 10);
app.listen(port, '0.0.0.0', () => {
  console.log(`VOD Providers + HLS Proxy running on http://localhost:${port}`);
});
```

---

## 9. Reproducir en el cliente (`hls.js` + Safari nativo)

```ts
import Hls from 'hls.js';

export function playStream(videoEl: HTMLVideoElement, streamUrl: string): () => void {
  if (videoEl.canPlayType('application/vnd.apple.mpegurl')) {
    videoEl.src = streamUrl;
    void videoEl.play().catch(() => {});
    return () => {
      videoEl.removeAttribute('src');
      videoEl.load();
    };
  }
  if (!Hls.isSupported()) {
    throw new Error('HLS no soportado en este navegador');
  }
  const hls = new Hls({
    enableWorker: true,
    maxBufferLength: 30,
    backBufferLength: 30,
  });
  hls.loadSource(streamUrl);
  hls.attachMedia(videoEl);
  hls.on(Hls.Events.MANIFEST_PARSED, () => {
    void videoEl.play().catch(() => {});
  });
  return () => {
    hls.destroy();
  };
}
```

Ejemplo de llamada desde tu app:

```ts
const data = await fetch('/api/extract?mediaType=tv&tmdbId=254630&title=12%2012%2012&season=1&episode=1').then((r) => r.json());
if (data.streamUrl) {
  const cleanup = playStream(videoEl, data.streamUrl);
}
```

---

## Notas clave de producción

- **Si un dominio bloquea `fetch` por TLS/Cloudflare:** reemplaza `fetchText` por `curl` con `User-Agent: CHROME_UA` y `Referer` del origen.
- **URLs absolutas para otra app móvil/web:** añade `&abs=1` a `/api/hls-proxy/stream.m3u8` para que las líneas internas de la playlist salgan con `https://tu-dominio/api/ts-proxy/...`.
- **Extras de este proyecto (opcionales):**
  - Fallbacks de BingeTrix (`vidrock` y `vidsrc.buzz`): `/server/extractors/bingetrixHelpers/vidBuzzAndRockExtractors.ts`
  - Cooldown y aprendizaje de espejos caídos: `/server/services/signalLearningEngine.ts`
  - Caché de manifiestos y estabilizador `#EXT-X-MEDIA-SEQUENCE`: `/server/routes/proxies/hlsProxyHandler.ts`
  - Exportador de catálogo completo: `/server/routes/externalCatalogExportRoutes.ts`
