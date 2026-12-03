const prewarmedUrls = new Set<string>();

export function prewarmStreamHead(sourceUrl?: string): void {
  if (!sourceUrl || typeof window === 'undefined') return;
  const clean = sourceUrl.trim();
  if (!clean || prewarmedUrls.has(clean)) return;
  prewarmedUrls.add(clean);
  if (prewarmedUrls.size > 200) {
    const oldest = prewarmedUrls.values().next().value;
    if (oldest) prewarmedUrls.delete(oldest);
  }
  try {
    const target = clean.startsWith('/') ? clean : clean;
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 2500);
    fetch(target, { method: 'GET', signal: ctrl.signal, headers: { Range: 'bytes=0-1024' } })
      .catch(() => {})
      .finally(() => clearTimeout(t));
  } catch {
    // non-fatal prewarm
  }
}
