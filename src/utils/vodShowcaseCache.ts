/**
 * @module vodShowcaseCache
 * @description 0 ms SWR cache helpers for Cine Movies & Series trending lists
 * built on top of `swrLocalCache` (RAM L1 + localStorage L2).
 */
import type { CatalogMovie } from '../types';
import { readSwrCache, writeSwrCache } from './swrLocalCache';

const SHOWCASE_MAX_AGE_MS = 6 * 60 * 60 * 1000;

function showcaseKey(kind: 'movie' | 'tv', lang: string): string {
  const normLang = (lang || 'es').toLowerCase().slice(0, 8);
  return `cine-showcase:${kind}:${normLang}`;
}

export function readCachedShowcase(kind: 'movie' | 'tv', lang = 'es'): CatalogMovie[] {
  const cached = readSwrCache<CatalogMovie[]>(showcaseKey(kind, lang), SHOWCASE_MAX_AGE_MS);
  return Array.isArray(cached) ? cached : [];
}

export function writeCachedShowcase(kind: 'movie' | 'tv', lang: string, items: CatalogMovie[]): void {
  if (!Array.isArray(items) || items.length === 0) return;
  writeSwrCache(showcaseKey(kind, lang), items.slice(0, 48));
}
