const LIVE_RELEASE_URL_RE =
  /\/api\/(?:dvb-live|providers\/live|hls-proxy|belix\/stream)\b/i;

export function releasePreviousLiveSession(urls: Array<string | undefined | null>): void {
  const uniqueUrls = Array.from(
    new Set(
      urls
        .map((u) => (typeof u === 'string' ? u.trim() : ''))
        .filter((u) => u.length > 0 && LIVE_RELEASE_URL_RE.test(u))
    )
  );
  if (uniqueUrls.length === 0 || typeof window === 'undefined') return;

  const payload = JSON.stringify({ urls: uniqueUrls });
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.sendBeacon === 'function') {
      const blob = new Blob([payload], { type: 'application/json' });
      if (navigator.sendBeacon('/api/dvb-live/release', blob)) {
        return;
      }
    }
  } catch {
    // Fall back to keepalive fetch below
  }

  try {
    void fetch('/api/dvb-live/release', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: payload,
      keepalive: true,
    }).catch(() => {});
  } catch {
    // Ignore release transport errors during navigation/zapping
  }
}
