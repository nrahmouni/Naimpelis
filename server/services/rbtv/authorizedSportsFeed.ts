import type { TrackRecord } from '../../extractors/httpHelpers.ts';
import { assertSafeProxyUrl } from '../../utils/ssrfGuard.ts';

export interface AuthorizedSportsSignal {
  matchId: string;
  kickoffMs: number;
  expiresAt: number;
  track: TrackRecord;
}
const MAX_ENTRIES = 500;
const MAX_BODY_BYTES = 512 * 1024;
const CACHE_MS = 20_000;

/** Only an operator-configured, licensed feed is accepted. API inventory URLs are not video. */
export function parseAuthorizedSportsFeed(payload: unknown, allowedHosts: ReadonlySet<string>, now = Date.now()): AuthorizedSportsSignal[] {
  const entries = (payload as { signals?: unknown } | null)?.signals;
  if (!Array.isArray(entries)) return [];
  const result: AuthorizedSportsSignal[] = [];
  const seen = new Set<string>();
  for (const entry of entries.slice(0, MAX_ENTRIES)) {
    if (!entry || typeof entry !== 'object') continue;
    const { matchId, kickoffMs, expiresAt, streamUrl, id, label, lang, quality } = entry;
    if (typeof matchId !== 'string' || !matchId.trim() || matchId.length > 200 ||
        typeof id !== 'string' || !/^[a-zA-Z0-9_-]{1,100}$/.test(id) ||
        typeof kickoffMs !== 'number' || !Number.isFinite(kickoffMs) ||
        typeof expiresAt !== 'number' || !Number.isFinite(expiresAt) ||
        expiresAt <= now || Math.abs(kickoffMs - now) > 24 * 60 * 60 * 1000 ||
        typeof streamUrl !== 'string' || streamUrl.length > 4096) continue;
    let url: URL;
    try { url = new URL(streamUrl); } catch { continue; }
    if (url.protocol !== 'https:' || url.username || url.password || url.hash || (url.port && url.port !== '443') ||
        !allowedHosts.has(url.hostname.toLowerCase()) ||
        !/\.m3u8$/i.test(url.pathname)) continue;
    const key = matchId + '\\n' + kickoffMs + '\\n' + url.href;
    if (seen.has(key)) continue;
    seen.add(key);
    result.push({
      matchId, kickoffMs, expiresAt,
      track: {
        id: 'authorized-rbtv-' + id,
        label: 'RBTV+ · ' + (typeof label === 'string' && label.trim() ? label.trim().slice(0,80) : 'Señal'),
        lang: typeof lang === 'string' && /^[a-zA-Z]{2,3}$/.test(lang) ? lang.toUpperCase() : 'UND',
        quality: typeof quality === 'string' ? quality.slice(0,20) : undefined,
        sourceUrl: url.href,
        resolverType: 'direct_hls',
      }
    });
  }
  return result;
}

export function attachAuthorizedSportsSignals<T extends { id?: string; statusState?: string; isLive?: boolean; is247Channel?: boolean; kickoffMs?: number; matchMeta?: { statusState?: string; kickoffMs?: number }; channels?: TrackRecord[] }>(
  match: T, signals: readonly AuthorizedSportsSignal[], now = Date.now(),
): TrackRecord[] {
  const existing = (match.channels || []).filter(t => !String(t.id || '').startsWith('authorized-rbtv-'));
  const state = match.statusState || match.matchMeta?.statusState;
  if (!match.id || match.is247Channel || (state ? state !== 'live' : match.isLive !== true)) return existing;
  const kickoff = match.kickoffMs ?? match.matchMeta?.kickoffMs;
  if (!Number.isFinite(kickoff)) return existing;
  const seen = new Set(existing.map(t => t.sourceUrl));
  const result = [...existing];
  for (const signal of signals) {
    if (signal.matchId !== match.id || Math.abs(signal.kickoffMs - kickoff!) > 60_000 || signal.expiresAt <= now || seen.has(signal.track.sourceUrl)) continue;
    seen.add(signal.track.sourceUrl);
    result.push(signal.track);
    if (result.length >= existing.length + 8) break;
  }
  return result;
}
let snapshot: AuthorizedSportsSignal[] = [];
let lastAttempt = 0;
let configuration = '';
let flight: Promise<AuthorizedSportsSignal[]> | null = null;

async function boundedJson(response: Response): Promise<unknown> {
  const reader = response.body?.getReader();
  if (!reader) throw new Error('Empty feed');
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > MAX_BODY_BYTES) throw new Error('Feed exceeds size limit');
      chunks.push(value);
    }
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } finally { await reader.cancel().catch(() => undefined); }
}

export function getAuthorizedSportsSignals(): Promise<AuthorizedSportsSignal[]> {
  const endpoint = process.env.RBTV_AUTHORIZED_FEED_URL?.trim() || '';
  const hosts = (process.env.RBTV_AUTHORIZED_STREAM_HOSTS || '').split(',').map(h => h.trim().toLowerCase()).filter(Boolean);
  if (!endpoint || !hosts.length) return Promise.resolve([]);
  const token = process.env.RBTV_AUTHORIZED_FEED_TOKEN?.trim() || '';
  const key = endpoint + '|' + hosts.join(',') + '|' + token;
  if (key !== configuration) { configuration = key; snapshot = []; lastAttempt = 0; flight = null; }
  if (flight) return flight;
  if (Date.now() - lastAttempt < CACHE_MS) return Promise.resolve(snapshot.filter(s => s.expiresAt > Date.now()));
  lastAttempt = Date.now();
  const task = (async () => {
    try {
      const url = await assertSafeProxyUrl(endpoint);
      if (url.protocol !== 'https:' || url.username || url.password) return [];
      const response = await fetch(url.href, { redirect: 'error', signal: AbortSignal.timeout(2500), headers: { Accept: 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) } });
      if (!response.ok || !response.headers.get('content-type')?.toLowerCase().includes('application/json')) { await response.body?.cancel(); return []; }
      const parsed = parseAuthorizedSportsFeed(await boundedJson(response), new Set(hosts));
      // Check outbound URL safety before passing any link to the playback system.
      const safety = new Map<string, boolean>();
      const valid: AuthorizedSportsSignal[] = [];
      for (const signal of parsed) {
        const host = new URL(signal.track.sourceUrl).hostname;
        if (!safety.has(host)) {
          try { await assertSafeProxyUrl(signal.track.sourceUrl); safety.set(host, true); }
          catch { safety.set(host, false); }
        }
        if (safety.get(host)) valid.push(signal);
      }
      return valid;
    } catch { return []; }
  })().then(valid => {
    if (configuration === key) snapshot = valid;
    return valid;
  }).finally(() => { if (flight === task) flight = null; });
  flight = task;
  return task;
}
