import { useEffect } from 'react';
import type { AppLanguage } from '../types';
import { ensureXtreamCatalogSyncStarted } from './useXtreamProvidersCatalog';

export function useAppBootWarmup(lang: AppLanguage): void {
  useEffect(() => {
    // Load CJK webfont only when Chinese UI language is active (saves initial mobile bandwidth)
    if (lang !== 'zh' || typeof document === 'undefined') return;
    const id = 'rtv-font-noto-sc';
    if (document.getElementById(id)) return;
    const link = document.createElement('link');
    link.id = id;
    link.rel = 'stylesheet';
    link.href = 'https://fonts.googleapis.com/css2?family=Noto+Sans+SC:wght@400;600;700&display=swap';
    document.head.appendChild(link);
  }, [lang]);

  useEffect(() => {
    // Preload primary Cine/TV/Sports hub chunk on idle so tab switches are 0ms instant with zero skeleton flash
    if (typeof window === 'undefined') return;
    let cancelled = false;
    const warmHub = () => {
      if (cancelled) return;
      void import('../components/MediaCatalogHub').catch(() => {});
      void import('../components/catalog/LiveTvWorldView').catch(() => {});
      void import('../components/catalog/FootballWorldView').catch(() => {});
    };
    const ric = (window as unknown as { requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number }).requestIdleCallback;
    if (typeof ric === 'function') {
      ric(warmHub, { timeout: 900 });
    } else {
      const t = window.setTimeout(warmHub, 450);
      return () => {
        cancelled = true;
        window.clearTimeout(t);
      };
    }
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    // Start bounded progressive catalog sync once at app mount.
    ensureXtreamCatalogSyncStarted(false);
  }, []);
}
