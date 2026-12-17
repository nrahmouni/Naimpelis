const prepared = new Map<string, number>();

// One-shot handoff within this page only. Never persist signed playback data.
const ready = new Map<string, { data: unknown; expires: number }>();

function catalogKey(params: URLSearchParams) {
  const copy = new URLSearchParams(params);
  copy.delete('prefetch');
  copy.sort();
  return copy.toString();
}

export function takeWarmCatalog<T>(input: string): T | undefined {
  const prefix = '/api/extract/stream?';
  if (!input.startsWith(prefix)) return;
  const params = new URLSearchParams(input.slice(prefix.length));
  if (params.has('force') || params.has('forceSpanish') || Boolean(params.get('url')) || params.has('pollId')) return;
  const key = catalogKey(params);
  const entry = ready.get(key);
  if (!entry) return;
  ready.delete(key);
  prepared.delete(key);
  if (entry.expires > Date.now()) return entry.data as T;
}

export function warmCatalog(params: URLSearchParams, delay = 120) {
  const key = catalogKey(params);
  const controller = new AbortController();
  const timer = setTimeout(() => {
    if ((prepared.get(key) || 0) > Date.now()) return;
    if (prepared.size >= 80) prepared.clear();
    const until = Date.now() + 90_000;
    prepared.set(key, until);
    const invalidate = () => {
      if (prepared.get(key) === until) prepared.delete(key);
    };
    const fetchParams = new URLSearchParams(key);
    fetchParams.set('prefetch', '1');
    void fetch('/api/extract/stream?' + fetchParams.toString(), {
      priority: 'low', signal: controller.signal, cache: 'no-store',
    }).then(async response => {
      const data = response.ok ? await response.json() : null;
      if (!data?.success || data.languageFallbackUsed || !['hls','direct'].includes(data.mode)) return invalidate();
      const preferred = String(params.get('preferLang') || '').toUpperCase();
      if (preferred && data.resolvedLang && String(data.resolvedLang).toUpperCase() !== preferred) return invalidate();
      if (!data.streamUrl || !params.get('tmdbId') || params.has('force') || params.has('forceSpanish') ||
          Boolean(params.get('url')) || prepared.get(key) !== until || until <= Date.now()) return invalidate();
      // The deduplication window is not the lifetime of a playable handoff.
      // Keep resolved links briefly and never beyond the upstream expiry.
      const now = Date.now();
      const advertisedExpiry = typeof data.expiresAt === 'number' && Number.isFinite(data.expiresAt) ? data.expiresAt : Infinity;
      const expires = Math.min(until, now + 20_000, advertisedExpiry - 2_000);
      if (expires <= now) return invalidate();
      const entry = { data, expires };
      if (ready.size >= 8) ready.delete(ready.keys().next().value!);
      ready.set(key, entry);
      setTimeout(() => {
        if (ready.get(key) === entry) ready.delete(key);
        invalidate();
      }, Math.max(0, expires - Date.now()));
    }).catch(invalidate);
  }, delay);
  return () => { clearTimeout(timer); controller.abort(); };
}
