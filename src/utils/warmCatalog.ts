const prepared = new Map<string, number>();

/** Coalesce explicit viewer intent; cache only the key, never the signed playback URL. */
export function warmCatalog(params: URLSearchParams, delay = 120) {
  const key = params.toString();
  const controller = new AbortController();
  const timer = setTimeout(() => {
    if ((prepared.get(key) || 0) > Date.now()) return;
    if (prepared.size >= 80) prepared.clear();
    const until = Date.now() + 90_000;
    prepared.set(key, until);
    const invalidate = () => {
      if (prepared.get(key) === until) prepared.delete(key);
    };
    void fetch('/api/extract/stream?' + key, {
      priority: 'low', signal: controller.signal, cache: 'no-store',
    }).then(async response => {
      if (!response.ok || !(await response.json())?.success) invalidate();
    }).catch(invalidate);
  }, delay);
  return () => { clearTimeout(timer); controller.abort(); };
}
