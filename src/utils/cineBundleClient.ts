/**
 * @module cineBundleClient
 * @description Single-flight client + 0 ms SWR local cache for `/api/catalog/cine-bundle`,
 * shared across LatestReleasesSection and ExpandedDiscoverySection to eliminate duplicate requests.
 */
import type { CatalogMovie } from '../types';
import { safeFetchJson } from './safeFetchJson';
import { readSwrCache, writeSwrCache } from './swrLocalCache';

export interface CineBundleCollection {
  id: string;
  titleEs: string;
  titleCa: string;
  titleEn: string;
  subtitleEs: string;
  subtitleCa: string;
  subtitleEn: string;
  mediaType: 'movie' | 'tv';
  items: CatalogMovie[];
}

export interface CineBundleGenre {
  id: number;
  slug: string;
  es: string;
  ca: string;
  en: string;
  mediaType: 'movie' | 'tv' | 'both';
}

export interface CineBundlePayload {
  cinemaReleases: CatalogMovie[];
  newSeasons: CatalogMovie[];
  collections: CineBundleCollection[];
  genres: CineBundleGenre[];
  updatedAt?: number;
}

const MAX_STALE_MS = 12 * 60 * 60 * 1000;
const inflightByLang = new Map<string, Promise<CineBundlePayload | null>>();

function cacheKey(lang: string): string {
  return `cine-bundle:${(lang || 'es').toLowerCase().slice(0, 8)}`;
}

export function readCachedCineBundle(lang: string): CineBundlePayload | null {
  return readSwrCache<CineBundlePayload>(cacheKey(lang), MAX_STALE_MS);
}

export function fetchCineBundle(lang: string): Promise<CineBundlePayload | null> {
  const normalized = (lang || 'es').toLowerCase().slice(0, 8);
  const existing = inflightByLang.get(normalized);
  if (existing) return existing;

  const task = safeFetchJson<Partial<CineBundlePayload> & { success?: boolean }>(
    `/api/catalog/cine-bundle?lang=${encodeURIComponent(normalized)}`
  )
    .then(({ data }) => {
      if (!data) return null;
      const payload: CineBundlePayload = {
        cinemaReleases: Array.isArray(data.cinemaReleases) ? data.cinemaReleases : [],
        newSeasons: Array.isArray(data.newSeasons) ? data.newSeasons : [],
        collections: Array.isArray(data.collections) ? data.collections : [],
        genres: Array.isArray(data.genres) ? data.genres : [],
        updatedAt: data.updatedAt,
      };
      if (
        payload.cinemaReleases.length > 0 ||
        payload.newSeasons.length > 0 ||
        payload.collections.length > 0
      ) {
        writeSwrCache(cacheKey(normalized), payload);
      }
      return payload;
    })
    .catch(() => null)
    .finally(() => {
      inflightByLang.delete(normalized);
    });

  inflightByLang.set(normalized, task);
  return task;
}
