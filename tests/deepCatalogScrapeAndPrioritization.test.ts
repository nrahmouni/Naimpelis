import { test } from 'vitest';
import assert from 'node:assert/strict';
import {
  type IndexedCatalogEntry,
  indexedCatalogCache,
  upsertIndexedEntry,
} from '../server/services/catalogRefreshHelpers/catalogIndexAndScoring.ts';
import { parseSeriesKaoCardsFromHtml } from '../server/services/catalogRefreshHelpers/catalogSourceScrapers.ts';
import {
  type PrioritizableCatalogItem,
  matchesCatalogCategoryGenre,
  prioritizeAndReduceCatalogFeed,
  selectWarmPrimaryEntriesForPage,
} from '../server/services/catalogSourcePrioritization.ts';

test('upsertIndexedEntry merges Movidy and Gnula slug entries into TMDB-keyed record with HD artwork, genres, and extracted year', () => {
  indexedCatalogCache.clear();
  const now = Date.now();

  upsertIndexedEntry({
    id: 'tmdb-movie-998877',
    tmdbId: 998877,
    mediaType: 'movie',
    title: 'Dune: Parte Dos',
    originalTitle: 'Dune: Part Two',
    year: '2024',
    rating: '8.3',
    overview: 'Paul Atreides se une a Chani y a los Fremen para vengar a su familia.',
    poster: 'https://image.tmdb.org/t/p/w500/dune2.jpg',
    backdrop: 'https://image.tmdb.org/t/p/w1280/dune2-bg.jpg',
    genres: ['Ciencia ficción', 'Aventura'],
    languages: ['Castellano', 'Latino', 'VOSE'],
    sources: ['tmdb'],
    popularity: 240,
    voteCount: 5200,
    indexedAt: now - 1000,
  });

  upsertIndexedEntry({
    id: 'movidy-dune-parte-dos',
    mediaType: 'movie',
    title: 'Dune: Parte Dos (2024)',
    originalTitle: 'Dune: Parte Dos',
    year: 'HD',
    rating: '',
    overview: 'Disponible en streaming en Castellano.',
    poster: '/api/img-proxy?url=https%3A%2F%2Fmovidy.work%2Fdune2.jpg',
    backdrop: '/api/img-proxy?url=https%3A%2F%2Fmovidy.work%2Fdune2.jpg',
    movidyUrl: 'https://movidy.work/ver/dune-parte-dos/',
    genres: ['Acción'],
    languages: ['Castellano', 'Latino'],
    sources: ['movidy'],
    popularity: 62,
    indexedAt: now,
  });

  upsertIndexedEntry({
    id: 'gnula-dune-parte-dos',
    mediaType: 'movie',
    title: 'Dune: Parte Dos',
    originalTitle: 'Dune: Parte Dos',
    year: '2024',
    rating: '',
    overview: 'Película disponible en GnulaHD.',
    poster: '/api/img-proxy?url=https%3A%2F%2Fww3.gnulahd.nu%2Fdune2.jpg',
    backdrop: '/api/img-proxy?url=https%3A%2F%2Fww3.gnulahd.nu%2Fdune2.jpg',
    gnulaUrl: 'https://ww3.gnulahd.nu/ver/pelicula/dune-parte-dos/',
    genres: ['Drama'],
    languages: ['Castellano'],
    sources: ['gnula'],
    popularity: 56,
    indexedAt: now + 100,
  });

  assert.equal(indexedCatalogCache.size, 1);
  const merged = indexedCatalogCache.get('movie:998877');
  assert.ok(merged, 'Expected TMDB-keyed merged entry');
  assert.equal(merged.tmdbId, 998877);
  assert.equal(merged.movidyUrl, 'https://movidy.work/ver/dune-parte-dos/');
  assert.equal(merged.gnulaUrl, 'https://ww3.gnulahd.nu/ver/pelicula/dune-parte-dos/');
  assert.equal(merged.poster, 'https://image.tmdb.org/t/p/w500/dune2.jpg');
  assert.equal(merged.rating, '8.3');
  assert.ok(merged.overview.includes('Paul Atreides'));
  assert.ok(merged.sources.includes('movidy'));
  assert.ok(merged.sources.includes('gnula'));
  assert.ok(merged.genres?.includes('Ciencia ficción'));
  assert.ok(merged.genres?.includes('Acción'));
  assert.ok(merged.genres?.includes('Drama'));

  indexedCatalogCache.clear();
});

test('parseSeriesKaoCardsFromHtml extracts series and movie cards from relative article markup', () => {
  const sampleHtml = `
    <section class="grid">
      <article class="card">
        <a href="/serie/el-agente-nocturno/">
          <figure><img src="https://image.tmdb.org/t/p/w300/na.jpg" alt="El Agente Nocturno (2023)" /></figure>
          <span class="year">2023</span>
        </a>
      </article>
      <article class="card">
        <a href="/pelicula/gladiator-ii/">
          <figure><img data-src="https://image.tmdb.org/t/p/w300/glad2.jpg" alt="Gladiator II" /></figure>
        </a>
      </article>
      <article class="card">
        <a href="/serie/el-agente-nocturno/">
          <figure><img src="https://image.tmdb.org/t/p/w300/na.jpg" alt="El Agente Nocturno" /></figure>
        </a>
      </article>
    </section>
  `;

  const parsed = parseSeriesKaoCardsFromHtml(sampleHtml, 'tv');
  assert.equal(parsed.length, 2);
  assert.equal(parsed[0].title, 'El Agente Nocturno');
  assert.equal(parsed[0].year, '2023');
  assert.equal(parsed[0].mediaType, 'tv');
  assert.equal(parsed[0].href, 'https://serieskao.top/serie/el-agente-nocturno/');
  assert.equal(parsed[1].title, 'Gladiator II');
  assert.equal(parsed[1].mediaType, 'movie');
  assert.equal(parsed[1].href, 'https://serieskao.top/pelicula/gladiator-ii/');
});

test('selectWarmPrimaryEntriesForPage filters by genre, ranks multi-source + TMDB + top_rated cleanly, and avoids duplicates', () => {
  const now = Date.now();
  const entries: IndexedCatalogEntry[] = [
    {
      id: 'movidy-1',
      tmdbId: 101,
      mediaType: 'movie',
      title: 'Accion Dual Top',
      originalTitle: 'Accion Dual Top',
      year: '2025',
      rating: '8.9',
      overview: 'Sinopsis real.',
      poster: 'https://image.tmdb.org/t/p/w500/a1.jpg',
      backdrop: 'https://image.tmdb.org/t/p/w1280/a1.jpg',
      movidyUrl: 'https://movidy.work/ver/accion-dual-top/',
      gnulaUrl: 'https://ww3.gnulahd.nu/ver/pelicula/accion-dual-top/',
      genres: ['Acción', 'Suspense'],
      languages: ['Castellano'],
      sources: ['movidy', 'gnula', 'tmdb'],
      popularity: 120,
      indexedAt: now - 5000,
    },
    {
      id: 'movidy-2',
      mediaType: 'movie',
      title: 'Accion Solo Movidy',
      originalTitle: 'Accion Solo Movidy',
      year: '2024',
      rating: '6.2',
      overview: 'Movidy.',
      poster: 'https://cdn.test/a2.jpg',
      backdrop: 'https://cdn.test/a2.jpg',
      movidyUrl: 'https://movidy.work/ver/accion-solo-movidy/',
      genres: ['Acción'],
      languages: ['Castellano'],
      sources: ['movidy'],
      popularity: 60,
      indexedAt: now,
    },
    {
      id: 'gnula-1',
      tmdbId: 202,
      mediaType: 'movie',
      title: 'Terror Gnula Top',
      originalTitle: 'Terror Gnula Top',
      year: '2025',
      rating: '9.1',
      overview: 'Terror top.',
      poster: 'https://image.tmdb.org/t/p/w500/t1.jpg',
      backdrop: 'https://image.tmdb.org/t/p/w1280/t1.jpg',
      gnulaUrl: 'https://ww3.gnulahd.nu/ver/pelicula/terror-gnula-top/',
      genres: ['Terror'],
      languages: ['Castellano'],
      sources: ['gnula', 'tmdb'],
      popularity: 95,
      indexedAt: now - 1000,
    },
    {
      id: 'gnula-2',
      mediaType: 'movie',
      title: 'Accion Gnula',
      originalTitle: 'Accion Gnula',
      year: '2025',
      rating: '7.5',
      overview: 'Gnula.',
      poster: 'https://cdn.test/g2.jpg',
      backdrop: 'https://cdn.test/g2.jpg',
      gnulaUrl: 'https://ww3.gnulahd.nu/ver/pelicula/accion-gnula/',
      genres: ['Acción'],
      languages: ['Castellano'],
      sources: ['gnula'],
      popularity: 55,
      indexedAt: now - 2000,
    },
  ];

  assert.equal(matchesCatalogCategoryGenre(['Ciencia ficción'], 'scifi'), true);
  assert.equal(matchesCatalogCategoryGenre(['Terror'], 'action'), false);
  assert.equal(matchesCatalogCategoryGenre(undefined, 'trending'), true);

  const actionPage = selectWarmPrimaryEntriesForPage(entries, {
    mediaType: 'movie',
    page: 1,
    perPage: 12,
    category: 'action',
  });
  assert.equal(actionPage.totalPrimaryAvailable, 3);
  assert.equal(actionPage.buckets.movidy?.[0]?.title, 'Accion Dual Top');
  assert.equal(actionPage.buckets.gnula?.length, 1);
  assert.equal(actionPage.buckets.gnula?.[0]?.title, 'Accion Gnula');

  const topRatedPage = selectWarmPrimaryEntriesForPage(entries, {
    mediaType: 'movie',
    page: 1,
    perPage: 12,
    category: 'top_rated',
  });
  assert.equal(topRatedPage.buckets.gnula?.[0]?.title, 'Terror Gnula Top');
  assert.equal(topRatedPage.buckets.movidy?.[0]?.title, 'Accion Dual Top');
});

test('prioritizeAndReduceCatalogFeed enforces maxPrimaryItems cleanly without bloating page length', () => {
  const mk = (src: 'movidy' | 'gnula', n: number): PrioritizableCatalogItem => ({
    id: `${src}-${n}`,
    mediaType: 'movie',
    title: `${src} Title ${n}`,
    originalTitle: `${src} Title ${n}`,
    year: '2025',
    poster: `https://cdn.test/${src}-${n}.jpg`,
    backdrop: `https://cdn.test/${src}-${n}.jpg`,
    ...(src === 'movidy'
      ? { movidyUrl: `https://movidy.work/ver/${src}-${n}/` }
      : { gnulaUrl: `https://ww3.gnulahd.nu/ver/pelicula/${src}-${n}/` }),
    sources: [src],
  });

  const movidy = Array.from({ length: 24 }, (_, idx) => mk('movidy', idx + 1));
  const gnula = Array.from({ length: 24 }, (_, idx) => mk('gnula', idx + 1));
  const tmdb = Array.from({ length: 20 }, (_, idx) => ({
    id: `tmdb-${idx + 1}`,
    tmdbId: 8000 + idx,
    mediaType: 'movie',
    title: `TMDB Extra ${idx + 1}`,
    poster: `https://image.tmdb.org/t/p/w500/e${idx}.jpg`,
  }));

  const res = prioritizeAndReduceCatalogFeed({
    mediaType: 'movie',
    primaryBuckets: { movidy, gnula },
    enrichmentPool: tmdb,
    maxPrimaryItems: 28,
    maxSecondaryWhenPrimaryRich: 4,
  });

  assert.equal(res.stats.primaryCount, 28);
  assert.equal(res.stats.secondaryCount, 2);
  assert.equal(res.items.length, 30);
  assert.equal(res.stats.bySource.movidy, 14);
  assert.equal(res.stats.bySource.gnula, 14);
});
