import { createCipheriv, createDecipheriv, randomBytes, createHash } from 'node:crypto';

export type TurboKind = 'live-hls' | 'vod-hls' | 'live-ts' | 'vod-mp4';
export type TurboRoute = { id: string; sourceUrl: string; gatewayPath: string; kind: TurboKind; audience: 'public-authorized' };
const GATEWAY = 'http://riffan-turbostream:8901';
const MEDIA_PATH = /^\/(?:m3u-stream|live|movie|series|video|hls)\//;
const kinds = new Set(['live-hls','vod-hls','live-ts','vod-mp4']);

/** Only operator-provisioned paths on the dedicated private gateway, never a caller-selected host. */
export function safeTurboPath(raw: string, base = GATEWAY): string | null {
  if (!raw || raw.length > 4096 || /[\u0000-\u0020\\]/.test(raw)) return null;
  try {
    const url = new URL(raw, base);
    if (url.origin !== GATEWAY || url.username || url.password || url.hash || !MEDIA_PATH.test(url.pathname)) return null;
    if (/%(?:2f|5c|00|2e)/i.test(url.pathname)) return null;
    return url.pathname + url.search;
  } catch { return null; }
}

export function parseTurboRoutes(raw: string): Map<string,TurboRoute> {
  const result = new Map<string,TurboRoute>();
  if (!raw || raw.length > 1_000_000) return result;
  try {
    const list: unknown = JSON.parse(raw);
    if (!Array.isArray(list) || list.length > 2000) return result;
    for (const entry of list) {
      if (!entry || typeof entry !== 'object' || entry.audience !== 'public-authorized' || !kinds.has(entry.kind)) continue;
      if (typeof entry.sourceUrl !== 'string' || entry.sourceUrl.length > 4096 || typeof entry.gatewayPath !== 'string') continue;
      const source = new URL(entry.sourceUrl);
      if (!['http:','https:'].includes(source.protocol) || source.username || source.password || source.hash) continue;
      const path = safeTurboPath(entry.gatewayPath);
      if (!path || path.startsWith('/hls/')) continue; // entry must be a provisioned stream, not a transient session
      const id = createHash('sha256').update(entry.sourceUrl + '\0' + path + '\0' + entry.kind).digest('hex').slice(0,32);
      result.set(entry.sourceUrl,{id,sourceUrl:entry.sourceUrl,gatewayPath:path,kind:entry.kind,audience:'public-authorized'});
    }
  } catch { return new Map(); }
  return result;
}

export function isTurboHls(route: TurboRoute): boolean {
  return route.kind === 'live-hls' || route.kind === 'vod-hls';
}

type Ticket = { id: string; path: string; exp: number; initial?: boolean };
export function sealTurboTicket(key: Buffer, route: TurboRoute, path: string, now = Date.now(), initial = false): string {
  const safe = safeTurboPath(path);
  if (!safe || key.length !== 32) throw new Error('Invalid gateway ticket');
  const nonce = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm',key,nonce);
  const data = Buffer.concat([cipher.update(JSON.stringify({id:route.id,path:safe,exp:now+8*60*60_000,initial}),'utf8'),cipher.final()]);
  return Buffer.concat([nonce,cipher.getAuthTag(),data]).toString('base64url');
}

export function openTurboTicket(key: Buffer, raw: string, now = Date.now()): Ticket | null {
  if (key.length !== 32 || raw.length > 8192 || !/^[A-Za-z0-9_-]+$/.test(raw)) return null;
  try {
    const data = Buffer.from(raw,'base64url');
    if (data.length < 29) return null;
    const cipher = createDecipheriv('aes-256-gcm',key,data.subarray(0,12));
    cipher.setAuthTag(data.subarray(12,28));
    const ticket: Ticket = JSON.parse(Buffer.concat([cipher.update(data.subarray(28)),cipher.final()]).toString('utf8'));
    return typeof ticket.id === 'string' && typeof ticket.path === 'string' &&
      Number.isFinite(ticket.exp) && ticket.exp > now && ticket.exp <= now+8*60*60_000 &&
      (ticket.initial === undefined || typeof ticket.initial === 'boolean') && safeTurboPath(ticket.path) === ticket.path ? ticket : null;
  } catch { return null; }
}

/** Rewrite the gateway playlist without exposing gateway credentials. Unsupported HLS features fall back. */
export function rewriteTurboManifest(text: string, path: string, makeUrl: (path:string)=>string): string {
  if (!text.trimStart().startsWith('#EXTM3U') || text.length > 512*1024 || !safeTurboPath(path)) throw new Error('Invalid HLS');
  const base = GATEWAY + path;
  const rewrite = (value:string) => {
    if (value.includes('{$')) throw new Error('Unsupported HLS variable');
    const target = safeTurboPath(value,base);
    if (!target) throw new Error('Foreign HLS resource');
    return makeUrl(target);
  };
  return text.split(/\r?\n/).map(line=>{
    if (!line.trim()) return line;
    if (!line.startsWith('#')) return rewrite(line.trim());
    if (/^#EXT-X-(?:SESSION-KEY|CONTENT-STEERING|DEFINE):/i.test(line) ||
        (/^#EXT-X-KEY:/i.test(line) && !/(?:^|[:,])METHOD=NONE(?:,|$)/i.test(line))) throw new Error('Unsupported encrypted or dynamic HLS');
    if (/(?:^|[,:])(?:[A-Z-]*URI)=/i.test(line)) {
      const updated = line.replace(/(\b(?:[A-Z-]*URI)=)"([^"]+)"/gi,(_all,prefix,value)=>prefix+'"'+rewrite(value)+'"');
      if (/(?:^|[,:])(?:[A-Z-]*URI)=(?!")/i.test(updated)) throw new Error('Unsupported URI attribute');
      return updated;
    }
    return line;
  }).join('\n');
}

/**
 * Require a complete media timeline, not merely an HTTP 200 playlist.
 * A master, dangling EXTINF, or URI without a duration must not be
 * advertised as a playable media playlist. LL-HLS-only playlists use legacy.
 */
export function hasCompleteTurboMediaTimeline(text: string): boolean {
  const lines = text.split(/\r?\n/).map(line => line.trim()).filter(Boolean);
  if (lines[0] !== '#EXTM3U') return false;
  let pending = false;
  let segments = 0;
  for (const line of lines.slice(1)) {
    if (/^#EXT-X-(?:STREAM-INF|I-FRAME-STREAM-INF|MEDIA):/i.test(line)) return false;
    if (line.startsWith('#EXTINF:')) {
      const match = /^#EXTINF:(\d+(?:\.\d+)?)(?:,.*)?$/.exec(line);
      if (pending || !match || !Number.isFinite(Number(match[1])) || Number(match[1]) <= 0) return false;
      pending = true;
    } else if (!line.startsWith('#')) {
      if (!pending) return false;
      pending = false;
      segments++;
    }
  }
  return segments > 0 && !pending;
}

export const TURBO_GATEWAY_ORIGIN = GATEWAY;
