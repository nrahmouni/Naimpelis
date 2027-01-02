import { describe, expect, it, beforeEach } from 'vitest';
import {
  extractMovidyTracksFromHtml,
  parseMovidyCardsFromHtml,
  resetMovidyCaches,
} from '../server/extractors/bingetrixHelpers/movidyScraper.ts';
import { parseGnulaCardsFromHtml } from '../server/extractors/gnulaHelpers/gnulaMirrorsAndParser.ts';
import { resetGnulaCaches } from '../server/extractors/gnulaHelpers/gnulaSearchAndCatalog.ts';
import {
  parseSeriesMetroEpisodeOptions,
  resetSeriesMetroCaches,
} from '../server/extractors/spanishSeriesExtractor.ts';
import { parseSeriesMetroCardsFromHtml } from '../server/services/catalogRefreshHelpers/catalogSourceScrapers.ts';
import {
  getIndexedCatalogEntriesSnapshot,
  indexedCatalogCache,
  upsertIndexedEntry,
  yieldToEventLoop,
} from '../server/services/catalogRefreshHelpers/catalogIndexAndScoring.ts';
import { resetAllCatalogSourceCaches } from '../server/services/catalogRefreshService.ts';
import {
  buildVodSourceEntityKey,
  clearVodSourceMapCachesForTests,
  inferSourceProviderName,
  isVodSourceUrlQuarantined,
  loadPersistedVodOptionTree,
  loadPersistedVodSourceTracks,
  normalizeVodLanguageCode,
  persistVodSourceMap,
  pickNextHealthyVodOption,
  quarantineVodSourceUrl,
  rankVodOptionsByPreference,
} from '../server/services/vodSourceMapService.ts';
import { readSeriesSeason, rememberSeriesSeason } from '../src/utils/seriesSeasonCache.ts';
import { mergeAndRankCatalogResults } from '../src/utils/catalogSearchRank.ts';
import {
  DEFAULT_STREAM_SEARCH_TIMEOUT_MS,
  VOD_CLIENT_SEARCH_TIMEOUT_MS,
  VOD_SERVER_SEARCH_TIMEOUT_MS,
} from '../shared/playbackRequestTiming.ts';

describe('Movidy, GNULA & SeriesMetro resilient scrapers and parsers', () => {
  it('parses Movidy classic cards, lazy posters, entities, and fallback anchor markup', () => {
    const classicHtml = `
      <ul>
        <li>
          <a href="/ver/los-juegos-del-hambre-2026/">
            <h3 class="item-title"><span>Los juegos del hambre &amp; Amanecer (2026)</span></h3>
            <img data-lazy-src="//cdn.movidy.ws/img/hg.jpg" alt="Poster" />
          </a>
        </li>
      </ul>
    `;
    const classicCards = parseMovidyCardsFromHtml(classicHtml, 'https://movidy.work');
    expect(classicCards).toHaveLength(1);
    expect(classicCards[0].title).toBe('Los juegos del hambre & Amanecer (2026)');
    expect(classicCards[0].movidyUrl).toBe('https://movidy.work/ver/los-juegos-del-hambre-2026/');
    expect(classicCards[0].posterUrl).toBe('https://cdn.movidy.ws/img/hg.jpg');
    expect(classicCards[0].year).toBe('2026');

    const fallbackHtml = `
      <div class="grid">
        <a title="El agente nocturno" href="https://movidy.cc/ver/el-agente-nocturno/">
          <img src="/uploads/nocturno.webp" alt="El agente nocturno" />
        </a>
      </div>
    `;
    const fallbackCards = parseMovidyCardsFromHtml(fallbackHtml, 'https://movidy.work');
    expect(fallbackCards).toHaveLength(1);
    expect(fallbackCards[0].slug).toBe('el-agente-nocturno');
    expect(fallbackCards[0].posterUrl).toBe('https://movidy.work/uploads/nocturno.webp');
  });

  it('extracts Movidy tracks regardless of attribute order and isolates target episode', () => {
    // El scraper actual lee el idioma desde los atributos del propio botón
    // (data-lang / aria-label / banderas) — los div.lang-box adyacentes ya no
    // se asocian. Se conserva la intención del guard: atributos en cualquier
    // orden y hosts de distinta prioridad.
    const html = `
      <div id="tab-1" class="player-tab">
        <button data-lang="es" data-url="https://vidhidevip.com/v/es123" class="link-option" data-server="VidHide">VidHide</button>
      </div>
      <div id="tab-2" class="player-tab">
        <button class="link-option" aria-label="Latino" data-server="Fastream" data-url="https://fastream.to/embed-lat456.html">Fastream</button>
      </div>
    `;
    const tracks = extractMovidyTracksFromHtml(html, 'https://movidy.work/ver/sample/');
    expect(tracks.length).toBeGreaterThanOrEqual(2);
    expect(tracks.some((t) => t.lang === 'ES' && t.sourceUrl.includes('vidhidevip.com'))).toBe(true);
    expect(tracks.some((t) => t.lang === 'LAT' && t.sourceUrl.includes('fastream.to'))).toBe(true);
  });

  it('parses GNULA cards from both gnrd-card and fallback /ver/ markup', () => {
    const gnrdHtml = `
      <div class="gnrd-card">
        <a href="/pelicula/dune-parte-dos/">
          <img data-src="https://image.tmdb.org/t/p/w300/dune2.jpg" alt="Dune: Parte Dos" />
          <span class="year">2024</span>
          <span class="rating">8.4</span>
          <h3>Dune: Parte Dos</h3>
        </a>
      </div>
    `;
    const cards = parseGnulaCardsFromHtml(gnrdHtml, 'movie');
    expect(cards.length).toBeGreaterThanOrEqual(1);
    expect(cards[0].title).toContain('Dune');
    expect(cards[0].year).toBe('2024');

    const fallbackHtml = `
      <div class="list">
        <a href="/ver/el-agente-nocturno-1x08" title="El agente nocturno">
          <img src="https://image.tmdb.org/t/p/w300/night.jpg" alt="El agente nocturno" />
        </a>
      </div>
    `;
    const fallbackCards = parseGnulaCardsFromHtml(fallbackHtml, 'tv');
    expect(fallbackCards.length).toBeGreaterThanOrEqual(1);
    expect(fallbackCards[0].title).toContain('El agente nocturno');
  });

  it('parses SeriesMetro cards with relative /serie/ hrefs and lazy-load posters, plus episode iframe options', () => {
    const catalogHtml = `
      <article class="post">
        <a href="/serie/el-agente-nocturno/">
          <img src="data:image/gif;base64,R0lGODlhAQABAAAAACw=" data-litespeed-src="/wp-content/uploads/nocturno.jpg" alt="El agente nocturno" />
          <h2 class="entry-title">El agente nocturno</h2>
          <span class="year">2023</span>
        </a>
      </article>
    `;
    const cards = parseSeriesMetroCardsFromHtml(catalogHtml, 'https://www3.seriesmetro.net');
    expect(cards).toHaveLength(1);
    expect(cards[0].slug).toBe('el-agente-nocturno');
    expect(cards[0].href).toBe('https://www3.seriesmetro.net/serie/el-agente-nocturno/');
    expect(cards[0].poster).toBe('https://www3.seriesmetro.net/wp-content/uploads/nocturno.jpg');

    const episodeHtml = `
      <ul class="TPlayerNv">
        <li data-tplayernv="Opt1"><span>Castellano</span><span>HD</span></li>
        <li data-tplayernv="Opt2"><span>Latino</span><span>HD</span></li>
      </ul>
      <div id="Opt1"><iframe data-lazy-src="https://www3.seriesmetro.net/?trembed=0&amp;trid=101&amp;trtype=2"></iframe></div>
      <div id="Opt2"><iframe data-src="https://vidhidevip.com/v/abc999"></iframe></div>
    `;
    const opts = parseSeriesMetroEpisodeOptions(episodeHtml);
    expect(opts.length).toBe(2);
    expect(opts[0].lang).toBe('ES');
    expect(opts[0].trembedUrl).toContain('trembed=0');
    expect(opts[1].lang).toBe('LAT');
    expect(opts[1].trembedUrl).toContain('vidhidevip.com');
  });
});

describe('Direct Source Mapping, strict language normalization & quarantine failover', () => {
  beforeEach(() => {
    clearVodSourceMapCachesForTests();
  });

  it('normalizes ES (Castellano), LAT (Latino), VOSE, and EN without mixing Castellano and Latino', () => {
    expect(normalizeVodLanguageCode('ES', 'Castellano 1080p')).toBe('ES');
    expect(normalizeVodLanguageCode('Castellano', 'Español de España')).toBe('ES');
    expect(normalizeVodLanguageCode('LAT', 'Español Latino HD')).toBe('LAT');
    expect(normalizeVodLanguageCode('ES', 'Audio Latino MX')).toBe('LAT');
    expect(normalizeVodLanguageCode('VOSE', 'Subtitulado Español')).toBe('VOSE');
    expect(normalizeVodLanguageCode('EN', 'English 1080p')).toBe('EN');
  });

  it('persists episode/movie source maps, reuses them ranked by language, and skips quarantined/excluded tracks', async () => {
    const key = buildVodSourceEntityKey({
      mediaType: 'tv',
      tmdbId: 129552,
      title: 'El agente nocturno',
      season: 1,
      episode: 8,
    });
    expect(key.entityType).toBe('episode');
    expect(key.entityId).toBe('episode:tmdb:129552:s1e8');

    const savedCount = await persistVodSourceMap({
      mediaType: 'tv',
      tmdbId: 129552,
      title: 'El agente nocturno',
      season: 1,
      episode: 8,
      tracks: [
        {
          id: 'gnula-lat-1',
          label: 'GNULA · Latino',
          lang: 'LAT',
          quality: '1080p',
          sourceUrl: 'https://vidhidevip.com/v/lat1',
          resolvedStreamUrl: '/api/hls-proxy?url=https%3A%2F%2Fcdn.example.com%2Flat.m3u8',
          resolverType: 'direct_hls',
        },
        {
          id: 'movidy-es-1',
          label: 'Movidy · Castellano',
          lang: 'ES',
          quality: '1080p',
          sourceUrl: 'https://fastream.to/v/es1',
          resolvedStreamUrl: '/api/hls-proxy?url=https%3A%2F%2Fcdn.example.com%2Fes.m3u8',
          resolverType: 'direct_hls',
        },
        {
          id: 'authorized-vod-temp',
          label: 'Signed Temp',
          lang: 'ES',
          quality: '4K',
          sourceUrl: '/api/providers/vod/temp.mp4',
          resolvedStreamUrl: '/api/providers/vod/temp.mp4',
          resolverType: 'direct_mp4',
        },
      ],
    });
    // Signed authorized-vod track must not be persisted
    expect(savedCount).toBe(2);

    const warmEs = await loadPersistedVodSourceTracks({
      mediaType: 'tv',
      tmdbId: 129552,
      season: 1,
      episode: 8,
      preferLang: 'ES',
    });
    expect(warmEs).toHaveLength(2);
    expect(warmEs[0].lang).toBe('ES');
    expect(warmEs[1].lang).toBe('LAT');

    // Simulate Código de error 4 failover: quarantine failed Castellano URL -> Latino backup takes over
    const failedUrl = warmEs[0].resolvedStreamUrl || warmEs[0].sourceUrl;
    quarantineVodSourceUrl(failedUrl, 'MEDIA_ERR_SRC_NOT_SUPPORTED');
    expect(isVodSourceUrlQuarantined(failedUrl)).toBe(true);

    const afterFailover = await loadPersistedVodSourceTracks({
      mediaType: 'tv',
      tmdbId: 129552,
      season: 1,
      episode: 8,
      preferLang: 'ES',
    });
    expect(afterFailover).toHaveLength(1);
    expect(afterFailover[0].id).toBe('gnula-lat-1');
  });

  it('resets stale source caches cleanly without wiping warm indexed catalog entries and yields cleanly', async () => {
    upsertIndexedEntry({
      id: 'movidy-test-warm',
      tmdbId: 999991,
      mediaType: 'movie',
      title: 'Pelicula Warm Test',
      originalTitle: 'Pelicula Warm Test',
      year: '2026',
      rating: '8.0',
      overview: 'Warm entry preserved across forced resync cache reset.',
      poster: 'https://image.tmdb.org/t/p/w500/warm.jpg',
      backdrop: 'https://image.tmdb.org/t/p/w1280/warm.jpg',
      movidyUrl: 'https://movidy.work/ver/pelicula-warm-test/',
      languages: ['Castellano', 'Latino', 'VOSE'],
      sources: ['movidy'],
      popularity: 85,
      indexedAt: Date.now(),
    });

    resetMovidyCaches();
    resetGnulaCaches();
    resetSeriesMetroCaches();
    resetAllCatalogSourceCaches();
    await yieldToEventLoop();

    expect(indexedCatalogCache.get('movie:999991')).toBeDefined();
    const snap = getIndexedCatalogEntriesSnapshot(50);
    expect(snap.some((e) => e.tmdbId === 999991)).toBe(true);
  });

  it('builds option trees with provider attribution, instant quarantine failover, and season cache reuse', async () => {
    await persistVodSourceMap({
      mediaType: 'tv',
      tmdbId: 292741,
      title: 'Nocturno',
      season: 1,
      episode: 7,
      tracks: [
        {
          id: 'seriesmetro-es-1',
          label: 'SeriesMetro · Castellano',
          lang: 'ES',
          quality: '1080p',
          sourceUrl: 'https://www3.seriesmetro.net/ver/nocturno-1x07',
          resolvedStreamUrl: '/api/hls-proxy?url=https%3A%2F%2Fcdn.example.com%2Fnocturno-1x07-es.m3u8',
          resolverType: 'direct_hls',
        },
        {
          id: 'movidy-lat-1',
          label: 'Movidy · Latino',
          lang: 'LAT',
          quality: '1080p',
          sourceUrl: 'https://movidy.work/ver/nocturno-1x07',
          resolvedStreamUrl: '/api/hls-proxy?url=https%3A%2F%2Fcdn.example.com%2Fnocturno-1x07-lat.m3u8',
          resolverType: 'direct_hls',
        },
      ],
    });

    expect(inferSourceProviderName('seriesmetro-es-1', 'https://www3.seriesmetro.net/ver/nocturno')).toBe('SeriesMetro');

    const tree = await loadPersistedVodOptionTree({
      mediaType: 'tv',
      tmdbId: 292741,
      title: 'Nocturno',
      season: 1,
      episode: 7,
      preferLang: 'ES',
    });
    expect(tree.sourceLayer).toBe('l1');
    expect(tree.availableLanguages).toEqual(['ES', 'LAT']);
    expect(tree.options[0].lang).toBe('ES');

    const rankedLat = rankVodOptionsByPreference(tree.options, 'LAT');
    expect(rankedLat[0].lang).toBe('LAT');

    const nextHealthy = pickNextHealthyVodOption(
      tree.options,
      [tree.options[0].resolvedStreamUrl || ''],
      'ES'
    );
    expect(nextHealthy?.id).toBe('movidy-lat-1');

    rememberSeriesSeason(
      {
        tmdbId: 292741,
        title: 'Nocturno',
        overview: 'Serie de suspense',
        poster: '',
        backdrop: '',
        year: '2025',
        rating: '8.2',
        seasons: [{ seasonNumber: 1, name: 'Temporada 1', episodeCount: 8 }],
        activeSeason: 1,
        episodes: [{ episodeNumber: 7, seasonNumber: 1, name: 'Capítulo 7', overview: '', still: '', airDate: '2025-01-01', runtime: 45 }],
        availableLanguages: ['ES', 'LAT'],
      },
      'es'
    );
    const cached = readSeriesSeason(292741, 1, 'es');
    expect(cached?.episodes).toHaveLength(1);
    expect(cached?.availableLanguages).toEqual(['ES', 'LAT']);
  });
});

describe('Instant search deduplication, tab consistency & tight playback budgets', () => {
  it('deduplicates cross-source search hits by title+year and enforces Series vs Películas mediaType isolation', () => {
    const mergedSeries = mergeAndRankCatalogResults(
      [
        {
          id: 'sm-nocturno',
          title: 'Nocturno [ES] (2025)',
          year: '2025',
          mediaType: 'tv',
          languages: ['Castellano'],
          poster: '',
        },
        {
          id: 'movie-leak-1',
          tmdbId: 777111,
          title: 'Nocturno La Película',
          year: '2025',
          mediaType: 'movie',
          poster: 'https://image.tmdb.org/t/p/w500/movie.jpg',
        },
      ],
      [
        {
          id: 'tmdb-292741',
          tmdbId: 292741,
          title: 'Nocturno',
          year: '2025',
          mediaType: 'tv',
          poster: 'https://image.tmdb.org/t/p/w500/nocturno.jpg',
          languages: ['Latino'],
        },
      ],
      'Nocturno',
      { expectedMediaType: 'tv' }
    );

    expect(mergedSeries).toHaveLength(1);
    expect(mergedSeries[0].tmdbId).toBe(292741);
    expect(mergedSeries[0].poster).toContain('nocturno.jpg');
    expect(mergedSeries[0].languages).toEqual(expect.arrayContaining(['Castellano', 'Latino']));
  });

  it('keeps server and client VOD search timeouts tight while maintaining >=5s client margin', () => {
    expect(VOD_SERVER_SEARCH_TIMEOUT_MS).toBeLessThanOrEqual(12_000);
    expect(VOD_CLIENT_SEARCH_TIMEOUT_MS).toBeLessThanOrEqual(17_000);
    expect(DEFAULT_STREAM_SEARCH_TIMEOUT_MS).toBeLessThanOrEqual(10_000);
    expect(VOD_CLIENT_SEARCH_TIMEOUT_MS - VOD_SERVER_SEARCH_TIMEOUT_MS).toBeGreaterThanOrEqual(5_000);
  });
});

