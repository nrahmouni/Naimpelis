const OFFLINE_CACHE_NAME = 'rtv-react-lab-offline-v1';
const VENDOR_ASSET_URL = '/vendor/react-lab-vendor.mjs';

export interface OfflineWarmStatus {
  supported: boolean;
  vendorCached: boolean;
}

export async function warmReactLabOfflineCache(): Promise<OfflineWarmStatus> {
  if (typeof window === 'undefined' || !('caches' in window)) {
    return { supported: false, vendorCached: false };
  }
  try {
    const cache = await window.caches.open(OFFLINE_CACHE_NAME);
    const existing = await cache.match(VENDOR_ASSET_URL);
    if (existing) {
      return { supported: true, vendorCached: true };
    }
    const res = await fetch(VENDOR_ASSET_URL, { cache: 'force-cache' });
    if (res.ok) {
      await cache.put(VENDOR_ASSET_URL, res.clone());
      return { supported: true, vendorCached: true };
    }
    return { supported: true, vendorCached: false };
  } catch {
    return { supported: false, vendorCached: false };
  }
}
