import { describe, it, expect, beforeEach } from 'vitest';
import {
  getCatalogRefreshStatus,
  indexedCatalogCache,
  normalizeCatalogQuery,
  scoreTitleRelevance,
  searchIndexedCatalog,
  startCatalogRefreshScheduler,
  upsertIndexedEntry,
} from '../server/services/catalogRefreshService';

describe('Catalog Refresh & Title Resolution', () => {
  beforeEach(() => {
    indexedCatalogCache.clear();
  });

  it('scores exact originalTitle and localized title far higher than unrelated fuzzy hits', () => {
    expect(normalizeCatalogQuery('  You Can See Everything! (2026)  ')).toBe(
      'you can see everything'
    );

    const exactScore = scoreTitleRelevance(
      'Puedes verlo todo',
      'You Can See Everything',
      'You Can See Everything',
      { popularity: 58.5 }
    );
    const unrelatedScore = scoreTitleRelevance(
      'Amanece, que no es poco',
      'Amanece, que no es poco',
      'You Can See Everything',
      { popularity: 120 }
    );

    expect(exactScore).toBeGreaterThan(600);
    expect(unrelatedScore).toBe(0);
  });

  it('indexes and retrieves titles across localized and original names', () => {
    upsertIndexedEntry({
      id: 'bingetrix-1765072',
      tmdbId: 1765072,
      mediaType: 'movie',
      title: 'Puedes verlo todo',
      originalTitle: 'You Can See Everything',
      altTitle: 'You Can See Everything',
      year: '2026',
      rating: '7.4',
      overview: 'Feature film indexed from extraction providers.',
      poster: 'https://image.tmdb.org/t/p/w500/example.jpg',
      backdrop: 'https://image.tmdb.org/t/p/w1280/example-bg.jpg',
      bingetrixUrl: 'https://bingetrix.sc/movie/1765072',
      languages: ['VOSE', 'Latino'],
      sources: ['bingetrix', 'tmdb'],
      popularity: 58.5,
      indexedAt: Date.now(),
    });

    const byEnglish = searchIndexedCatalog('You Can See Everything', { mediaType: 'movie' });
    expect(byEnglish).toHaveLength(1);
    expect(byEnglish[0].tmdbId).toBe(1765072);
    expect(byEnglish[0].sources).toContain('bingetrix');

    const bySpanish = searchIndexedCatalog('Puedes verlo todo', { mediaType: 'movie' });
    expect(bySpanish).toHaveLength(1);
    expect(bySpanish[0].tmdbId).toBe(1765072);
  });

  it('keeps background scheduler disabled when NODE_ENV === test', () => {
    startCatalogRefreshScheduler(60_000);
    const status = getCatalogRefreshStatus();
    expect(status.schedulerRunning).toBe(false);
  });
});
