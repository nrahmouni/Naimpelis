import React, { type ComponentType } from 'react';
import { isChunkOrModuleLoadError } from './errorSanitizer';
import { clearStaleCachesAndReload } from './versionSync';

export { isChunkOrModuleLoadError };

const LAZY_RELOAD_GUARD_KEY = 'riffan_lazy_chunk_recover_at';

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function canAttemptSilentChunkReload(now = Date.now()): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const prev = Number(sessionStorage.getItem(LAZY_RELOAD_GUARD_KEY) || '0');
    if (Number.isFinite(prev) && now - prev < 15_000) {
      return false;
    }
    sessionStorage.setItem(LAZY_RELOAD_GUARD_KEY, String(now));
    return true;
  } catch {
    return false;
  }
}

/**
 * Wraps React.lazy with automatic short-backoff retries plus automatic cache-busted
 * page refresh when a post-publish deploy (tvriffan.ai.studio) invalidates older hashed chunks.
 */
export function lazyWithRetry<T extends ComponentType<any>>(
  factory: () => Promise<{ default: T }>,
  retries = 3
): React.LazyExoticComponent<T> {
  return React.lazy(async () => {
    let lastErr: unknown;
    for (let attempt = 0; attempt <= retries; attempt++) {
      try {
        const mod = await factory();
        if (
          !mod ||
          (typeof mod !== 'object' && typeof mod !== 'function') ||
          !('default' in mod) ||
          mod.default === undefined
        ) {
          throw new Error('Chunk module resolved without default export (stale asset hash)');
        }
        return mod;
      } catch (err) {
        lastErr = err;
        if (attempt < retries) {
          await delay(260 * (attempt + 1));
        }
      }
    }

    if (
      (isChunkOrModuleLoadError(lastErr) ||
        String((lastErr as Error)?.message || '').includes('default export')) &&
      canAttemptSilentChunkReload()
    ) {
      void clearStaleCachesAndReload({ force: true, unregisterSw: true, bypassCooldown: true });
      // Keep Suspense fallback mounted while the browser navigates to the fresh build
      await delay(3500);
    }

    throw lastErr;
  });
}

