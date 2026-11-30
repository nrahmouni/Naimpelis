import { getPreferredUpstreamUa } from '../../extractors/httpHelpers.ts';
import { LruTtlCache } from '../../utils/lruCache.ts';
import { streamingFetch } from '../../utils/tlsFetch.ts';

const dvbHostDownCache = new LruTtlCache<string, { until: number; reason: string }>(64, 45_000);
const dvbHostUpCache = new LruTtlCache<string, boolean>(64, 15_000);

export function isXtreamLiveStreamUrl(rawUrl: string): boolean {
  return /\/live\/[^/]+\/[^/]+\//i.test(String(rawUrl || ''));
}

export function getDvbHostKey(rawUrl: string): string {
  try {
    return new URL(rawUrl).host.toLowerCase();
  } catch {
    return rawUrl.slice(0, 80);
  }
}

export function getDvbCooldownKey(rawUrl: string): string {
  try {
    const u = new URL(rawUrl);
    return `${u.host.toLowerCase()}${u.pathname}`;
  } catch {
    return rawUrl.slice(0, 120);
  }
}

export function isDvbUpstreamCoolingDown(rawUrl: string): boolean {
  const key = getDvbCooldownKey(rawUrl);
  const entry = dvbHostDownCache.get(key);
  if (!entry) return false;
  if (Date.now() < entry.until) return true;
  dvbHostDownCache.delete(key);
  return false;
}

export function markDvbUpstreamDown(rawUrl: string, reason: string, ttlMs = 45_000): void {
  const key = getDvbCooldownKey(rawUrl);
  const effectiveTtl = isXtreamLiveStreamUrl(rawUrl) ? Math.min(ttlMs, 12_000) : ttlMs;
  dvbHostDownCache.set(key, { until: Date.now() + effectiveTtl, reason });
  dvbHostUpCache.delete(key);
}

export async function probeDvbUpstreamReachable(
  cleanUpstream: string,
  referer: string,
  timeoutMs = 2600
): Promise<boolean> {
  const streamKey = getDvbCooldownKey(cleanUpstream);
  if (isDvbUpstreamCoolingDown(cleanUpstream)) return false;
  if (dvbHostUpCache.get(streamKey)) return true;

  const headers: Record<string, string> = {
    'User-Agent': getPreferredUpstreamUa(cleanUpstream),
    Accept: '*/*',
  };
  if (referer && /^https?:\/\//i.test(referer)) {
    headers['Referer'] = referer;
  }

  try {
    const resp = await streamingFetch(cleanUpstream, {
      method: 'GET',
      headers,
      timeoutMs,
    });
    try {
      await resp.body?.cancel?.();
    } catch {
      // ignore
    }
    if (resp.ok || resp.status === 206) {
      dvbHostUpCache.set(streamKey, true);
      return true;
    }
    if (
      resp.status === 401 ||
      resp.status === 403 ||
      resp.status === 404 ||
      resp.status === 407 ||
      resp.status === 429 ||
      resp.status >= 500
    ) {
      markDvbUpstreamDown(cleanUpstream, `HTTP ${resp.status}`, 25_000);
      return false;
    }
    return true;
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    markDvbUpstreamDown(cleanUpstream, msg, 45_000);
    return false;
  }
}
