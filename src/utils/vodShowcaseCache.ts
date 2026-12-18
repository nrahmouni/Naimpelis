/**
 * @module vodShowcaseCache
 * @description 0 ms SWR cache helpers for Cine Movies & Series trending lists
 * backed by RAM L1 + async IndexedDB (with automatic localStorage fallback).
 */
import type { CatalogMovie } from '../types';
import { idbGet, idbSetDebounced } from '../core/cine/indexedDbAdapter';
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
  const trimmed = items.slice(0, 48);
  const key = showcaseKey(kind, lang);
  writeSwrCache(key, trimmed);
  void idbSetDebounced(`rtv.idb.${key}`, { at: Date.now(), items: trimmed }, 450);
}

export async function hydrateCachedShowcase(kind: 'movie' | 'tv', lang = 'es'): Promise<CatalogMovie[]> {
  const key = showcaseKey(kind, lang);
  const record = await idbGet<{ at?: number; items?: CatalogMovie[] }>(`rtv.idb.${key}`);
  if (
    record &&
    Array.isArray(record.items) &&
    record.items.length > 0 &&
    Date.now() - Number(record.at || 0) < SHOWCASE_MAX_AGE_MS
  ) {
    writeSwrCache(key, record.items);
    return record.items;
  }
  return readCachedShowcase(kind, lang);
}
