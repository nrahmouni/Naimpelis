import { computeNetworkAdaptationProfile } from './networkAdaptation';

const PREWARM_TTL_MS = 120_000;
const prewarmedUrls = new Map<string, number>();

export function prewarmStreamHead(sourceUrl?: string): void {
  if (!sourceUrl || typeof window === 'undefined') return;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
  if (!computeNetworkAdaptationProfile().allowPrefetch) return;
  const clean = sourceUrl.trim();
  if (!clean) return;
  const now = Date.now();
  const prevTs = prewarmedUrls.get(clean);
  if (prevTs && now - prevTs < PREWARM_TTL_MS) return;

  prewarmedUrls.delete(clean);
  prewarmedUrls.set(clean, now);
  if (prewarmedUrls.size > 200) {
    const oldest = prewarmedUrls.keys().next().value;
    if (oldest) prewarmedUrls.delete(oldest);
  }
  try {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 2500);
    fetch(clean, {
      method: 'GET',
      signal: ctrl.signal,
      headers: { Range: 'bytes=0-1024' },
    })
      .catch(() => {})
      .finally(() => clearTimeout(t));
  } catch {
    // non-fatal prewarm
  }
}
