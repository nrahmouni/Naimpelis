import { test } from 'vitest';
import assert from 'node:assert/strict';
import {
  type PrioritizableCatalogItem,
  classifyPrimarySource,
  prioritizeAndReduceCatalogFeed,
  selectWarmPrimaryEntriesForPage,
} from '../server/services/catalogSourcePrioritization.ts';
import type { IndexedCatalogEntry } from '../server/services/catalogRefreshHelpers/catalogIndexAndScoring.ts';

function makeMovie(id: string, title: string, extra?: Partial<PrioritizableCatalogItem>): PrioritizableCatalogItem {
  return {
    id,
    mediaType: 'movie',
    title,
    originalTitle: title,
    year: '2025',
    rating: '',
    overview: 'Disponible en streaming.',
    poster: `https://cdn.example.com/${id}.jpg`,
    backdrop: `https://cdn.example.com/${id}.jpg`,
    languages: ['Castellano'],
    ...extra,
  };
}

function makeSeries(id: string, title: string, extra?: Partial<PrioritizableCatalogItem>): PrioritizableCatalogItem {
  return {
    id,
    mediaType: 'tv',
    title,
    originalTitle: title,
    year: '2025',
    rating: '',
    overview: 'Series en Castellano.',
    poster: `https://cdn.example.com/${id}.jpg`,
    backdrop: `https://cdn.example.com/${id}.jpg`,
    languages: ['Castellano'],
    ...extra,
  };
}

test('Movies feed puts Movidy and Gnula first, enriches with TMDB metadata, and strictly caps secondary sources', () => {
  const movidy = Array.from({ length: 8 }, (_, idx) =>
    makeMovie(`movidy-m${idx + 1}`, `Pelicula Movidy ${idx + 1}`, {
      movidyUrl: `https://movidy.work/ver/pelicula-movidy-${idx + 1}/`,
      sources: ['movidy'],
    })
  );
  const gnula = Array.from({ length: 8 }, (_, idx) =>
    makeMovie(`gnula-m${idx + 1}`, `Pelicula Gnula ${idx + 1}`, {
      gnulaUrl: `https://gnulahd.nu/pelicula/pelicula-gnula-${idx + 1}/`,
      sources: ['gnula'],
    })
  );

  // Include one matching TMDB entry to verify metadata enrichment + 20 unmatched TMDB movies
  const tmdbEnrichment: PrioritizableCatalogItem[] = [
    makeMovie('es-all-movie-9901', 'Pelicula Movidy 1', {
      tmdbId: 9901,
      poster: 'https://image.tmdb.org/t/p/w500/enriched.jpg',
      backdrop: 'https://image.tmdb.org/t/p/w1280/enriched-bg.jpg',
      overview: 'Sinopsis completa desde TMDB en Castellano.',
      rating: '8.4',
    }),
    ...Array.from({ length: 20 }, (_, idx) =>
      makeMovie(`es-all-movie-${idx + 1}`, `TMDB Solo ${idx + 1}`, {
        tmdbId: 5000 + idx,
      })
    ),
  ];

  // 15 secondary provider/vest movies
  const secondaryItems = Array.from({ length: 15 }, (_, idx) =>
    makeMovie(`prov-mov-p1-${idx + 1}`, `Xtream Filler ${idx + 1}`, {
      directPlaybackUrl: `https://iptv.example.com/movie/${idx + 1}.mp4`,
    })
  );

  const result = prioritizeAndReduceCatalogFeed({
    mediaType: 'movie',
    primaryBuckets: { movidy, gnula },
    enrichmentPool: tmdbEnrichment,
    secondaryItems,
    maxSecondaryWhenPrimaryRich: 6,
  });

  assert.equal(result.stats.primaryCount, 16);
  assert.equal(result.stats.secondaryCount, 6);
  assert.equal(result.items.length, 22);

  // First 16 items must ALL be Movidy or Gnula (interleaved)
  const first16 = result.items.slice(0, 16);
  assert.equal(classifyPrimarySource(first16[0]), 'movidy');
  assert.equal(classifyPrimarySource(first16[1]), 'gnula');
  for (const item of first16) {
    assert.ok(item.movidyUrl || item.gnulaUrl, `Expected primary source URL on ${item.id}`);
  }

  // Enriched Movidy movie keeps movidyUrl AND gains TMDB metadata
  assert.equal(first16[0].tmdbId, 9901);
  assert.equal(first16[0].poster, 'https://image.tmdb.org/t/p/w500/enriched.jpg');
  assert.equal(first16[0].rating, '8.4');
  assert.equal(first16[0].movidyUrl, 'https://movidy.work/ver/pelicula-movidy-1/');

  // Tail secondary items capped to 6 total (max 4 TMDB + max 2 other)
  const tail = result.items.slice(16);
  assert.equal(tail.length, 6);
  const xtreamCount = tail.filter((item) => item.id.startsWith('prov-mov-')).length;
  assert.ok(xtreamCount <= 2, `Expected <= 2 secondary xtream movies, got ${xtreamCount}`);
});

test('Series feed interleaves SeriesMetro, Movidy, and Gnula first, merges cross-source URLs, and reduces other sources', () => {
  const seriesmetro = [
    makeSeries('seriesmetro-el-agente-nocturno', 'El agente nocturno', {
      seriesMetroUrl: 'https://www3.seriesmetro.net/serie/el-agente-nocturno/',
      sources: ['seriesmetro'],
    }),
    ...Array.from({ length: 5 }, (_, idx) =>
      makeSeries(`seriesmetro-s${idx + 2}`, `Serie Metro ${idx + 2}`, {
        seriesMetroUrl: `https://www3.seriesmetro.net/serie/serie-metro-${idx + 2}/`,
        sources: ['seriesmetro'],
      })
    ),
  ];

  // Include duplicate "El agente nocturno" in Movidy and Gnula to verify 3-way merge
  const movidy = [
    makeSeries('movidy-el-agente-nocturno', 'El agente nocturno', {
      movidyUrl: 'https://movidy.work/ver/el-agente-nocturno/',
      sources: ['movidy'],
    }),
    ...Array.from({ length: 5 }, (_, idx) =>
      makeSeries(`movidy-s${idx + 2}`, `Serie Movidy ${idx + 2}`, {
        movidyUrl: `https://movidy.work/ver/serie-movidy-${idx + 2}/`,
        sources: ['movidy'],
      })
    ),
  ];

  const gnula = [
    makeSeries('gnula-el-agente-nocturno', 'El agente nocturno', {
      gnulaUrl: 'https://gnulahd.nu/series/el-agente-nocturno/',
      sources: ['gnula'],
    }),
    ...Array.from({ length: 5 }, (_, idx) =>
      makeSeries(`gnula-s${idx + 2}`, `Serie Gnula ${idx + 2}`, {
        gnulaUrl: `https://gnulahd.nu/series/serie-gnula-${idx + 2}/`,
        sources: ['gnula'],
      })
    ),
  ];

  const tmdbEnrichment: PrioritizableCatalogItem[] = [
    makeSeries('tv-es-ES-all-129552', 'El agente nocturno', {
      tmdbId: 129552,
      poster: 'https://image.tmdb.org/t/p/w500/night-agent.jpg',
      overview: 'Un agente del FBI responde a una llamada de emergencia.',
      rating: '8.1',
    }),
    ...Array.from({ length: 18 }, (_, idx) =>
      makeSeries(`tv-es-ES-all-${7000 + idx}`, `TMDB Serie Unbacked ${idx + 1}`, {
        tmdbId: 7000 + idx,
      })
    ),
  ];

  const secondaryItems = Array.from({ length: 20 }, (_, idx) =>
    makeSeries(`prov-tv-p1-${idx + 1}`, `Secondary IPTV Show ${idx + 1}`, {
      xtreamProviderId: 'p1',
      xtreamSeriesId: String(idx + 1),
    })
  );

  const result = prioritizeAndReduceCatalogFeed({
    mediaType: 'tv',
    primaryBuckets: { seriesmetro, movidy, gnula },
    enrichmentPool: tmdbEnrichment,
    secondaryItems,
    maxSecondaryWhenPrimaryRich: 6,
  });

  // 1 merged "El agente nocturno" + 5*3 = 16 primary series
  assert.equal(result.stats.primaryCount, 16);
  assert.equal(result.stats.secondaryCount, 6);
  assert.equal(result.items.length, 22);

  // First card must be the merged show with ALL 3 primary URLs + TMDB metadata
  const lead = result.items[0];
  assert.equal(lead.title, 'El agente nocturno');
  assert.equal(lead.tmdbId, 129552);
  assert.equal(lead.seriesMetroUrl, 'https://www3.seriesmetro.net/serie/el-agente-nocturno/');
  assert.equal(lead.movidyUrl, 'https://movidy.work/ver/el-agente-nocturno/');
  assert.equal(lead.gnulaUrl, 'https://gnulahd.nu/series/el-agente-nocturno/');
  assert.equal(lead.poster, 'https://image.tmdb.org/t/p/w500/night-agent.jpg');

  // Next slots interleave Movidy, Gnula, SeriesMetro
  assert.equal(classifyPrimarySource(result.items[1]), 'movidy');
  assert.equal(classifyPrimarySource(result.items[2]), 'gnula');
  assert.equal(classifyPrimarySource(result.items[3]), 'seriesmetro');
});

test('selectWarmPrimaryEntriesForPage excludes secondary sources (bingetrix, vest, serieskao) and paginates cleanly', () => {
  const now = Date.now();
  const indexed: IndexedCatalogEntry[] = [
    ...Array.from({ length: 12 }, (_, idx) => ({
      id: `seriesmetro-warm-${idx}`,
      mediaType: 'tv' as const,
      title: `Metro Warm ${idx}`,
      originalTitle: `Metro Warm ${idx}`,
      year: '2025',
      rating: '',
      overview: 'SeriesMetro',
      poster: `/api/img-proxy?url=https%3A%2F%2Fsm.test%2F${idx}.jpg`,
      backdrop: `/api/img-proxy?url=https%3A%2F%2Fsm.test%2F${idx}.jpg`,
      seriesMetroUrl: `https://www3.seriesmetro.net/serie/metro-warm-${idx}/`,
      languages: ['Castellano'],
      sources: ['seriesmetro' as const],
      popularity: 66,
      indexedAt: now - idx,
    })),
    ...Array.from({ length: 12 }, (_, idx) => ({
      id: `movidy-warm-${idx}`,
      mediaType: 'tv' as const,
      title: `Movidy Warm ${idx}`,
      originalTitle: `Movidy Warm ${idx}`,
      year: '2025',
      rating: '',
      overview: 'Movidy',
      poster: `/api/img-proxy?url=https%3A%2F%2Fmv.test%2F${idx}.jpg`,
      backdrop: `/api/img-proxy?url=https%3A%2F%2Fmv.test%2F${idx}.jpg`,
      movidyUrl: `https://movidy.work/ver/movidy-warm-${idx}/`,
      languages: ['Castellano'],
      sources: ['movidy' as const],
      popularity: 65,
      indexedAt: now - idx,
    })),
    ...Array.from({ length: 12 }, (_, idx) => ({
      id: `gnula-warm-${idx}`,
      mediaType: 'tv' as const,
      title: `Gnula Warm ${idx}`,
      originalTitle: `Gnula Warm ${idx}`,
      year: '2025',
      rating: '',
      overview: 'Gnula',
      poster: `/api/img-proxy?url=https%3A%2F%2Fgn.test%2F${idx}.jpg`,
      backdrop: `/api/img-proxy?url=https%3A%2F%2Fgn.test%2F${idx}.jpg`,
      gnulaUrl: `https://gnulahd.nu/series/gnula-warm-${idx}/`,
      languages: ['Castellano'],
      sources: ['gnula' as const],
      popularity: 64,
      indexedAt: now - idx,
    })),
    // Secondary entries that must NOT appear in primary warm buckets
    {
      id: 'bingetrix-tv-1',
      tmdbId: 111,
      mediaType: 'tv',
      title: 'Bingetrix Only Show',
      originalTitle: 'Bingetrix Only Show',
      year: '2025',
      rating: '7.0',
      overview: 'Bingetrix',
      poster: 'https://image.tmdb.org/t/p/w500/b.jpg',
      backdrop: 'https://image.tmdb.org/t/p/w1280/b.jpg',
      bingetrixUrl: 'https://bingetrix.sc/watch/tv/111/1/1',
      languages: ['EN'],
      sources: ['bingetrix', 'tmdb'],
      popularity: 999,
      indexedAt: now,
    },
    {
      id: 'serieskao-1',
      mediaType: 'tv',
      title: 'SeriesKao Only Show',
      originalTitle: 'SeriesKao Only Show',
      year: '2025',
      rating: '',
      overview: 'SeriesKao',
      poster: 'https://cdn.test/sk.jpg',
      backdrop: 'https://cdn.test/sk.jpg',
      seriesKaoUrl: 'https://serieskao.top/serie/x',
      languages: ['Latino'],
      sources: ['serieskao'],
      popularity: 10,
      indexedAt: now,
    },
  ];

  const page1 = selectWarmPrimaryEntriesForPage(indexed, { mediaType: 'tv', page: 1, perPage: 18 });
  assert.equal(page1.hasMore, true);
  assert.equal(page1.totalPrimaryAvailable, 36);
  assert.equal(page1.buckets.seriesmetro?.length, 6);
  assert.equal(page1.buckets.movidy?.length, 6);
  assert.equal(page1.buckets.gnula?.length, 6);

  const page2 = selectWarmPrimaryEntriesForPage(indexed, { mediaType: 'tv', page: 2, perPage: 18 });
  assert.equal(page2.hasMore, false);
  const p1Ids = new Set([
    ...(page1.buckets.seriesmetro || []).map((i) => i.id),
    ...(page1.buckets.movidy || []).map((i) => i.id),
    ...(page1.buckets.gnula || []).map((i) => i.id),
  ]);
  const p2Ids = [
    ...(page2.buckets.seriesmetro || []).map((i) => i.id),
    ...(page2.buckets.movidy || []).map((i) => i.id),
    ...(page2.buckets.gnula || []).map((i) => i.id),
  ];
  assert.equal(p2Ids.length, 18);
  for (const id of p2Ids) {
    assert.equal(p1Ids.has(id), false, `Duplicate item across pages: ${id}`);
  }
});

test('Falls back cleanly to TMDB when primary scrapers are temporarily empty while still capping non-TMDB secondary bloat', () => {
  const tmdb = Array.from({ length: 14 }, (_, idx) =>
    makeMovie(`tmdb-${idx}`, `Fallback Movie ${idx}`, { tmdbId: 3000 + idx })
  );
  const secondary = Array.from({ length: 20 }, (_, idx) =>
    makeMovie(`prov-mov-1-${idx}`, `IPTV Filler ${idx}`)
  );

  const result = prioritizeAndReduceCatalogFeed({
    mediaType: 'movie',
    primaryBuckets: { movidy: [], gnula: [] },
    enrichmentPool: tmdb,
    secondaryItems: secondary,
  });

  assert.equal(result.stats.primaryCount, 0);
  assert.equal(result.items.length, 20); // 14 TMDB + 6 capped secondary
  const iptvCount = result.items.filter((m) => m.id.startsWith('prov-mov-')).length;
  assert.equal(iptvCount, 6);
});
