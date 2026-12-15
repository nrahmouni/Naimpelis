import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  AppLanguage,
  CatalaCatalogItem,
  CatalaSeriesDetails,
  CatalogMovie,
  YouTubeSearchItem,
} from '../../types';
import { useAppStore } from '../../store/useAppStore';
import { mergeAndRankCatalogResults } from '../../utils/catalogSearchRank';
import { safeFetchJson } from '../../utils/safeFetchJson';
import type { CatalogSection } from './catalogConstants';

interface UseVodCatalogStateArgs {
  lang: AppLanguage;
  worldMode?: 'cine' | 'futbol' | 'tv' | 'youtube';
  activeSection: CatalogSection;
  showWatchlistOnly: boolean;
  effectiveCineTab: 'movies' | 'series';
  effectiveCineCastellano: boolean;
  externalSearchQuery?: string;
}

export function useVodCatalogState({
  lang,
  worldMode,
  activeSection,
  showWatchlistOnly,
  effectiveCineTab,
  effectiveCineCastellano,
  externalSearchQuery,
}: UseVodCatalogStateArgs) {
  const [homeGenreId] = useState<number | null>(null);
  const homeProvider = useAppStore((s) => s.cineProvider);
  const setHomeProvider = useAppStore((s) => s.setCineProvider);
  const [homeSortBy] = useState<
    'popularity.desc' | 'vote_average.desc' | 'primary_release_date.desc'
  >('popularity.desc');
  const initialCineSearch = worldMode === 'cine' ? (externalSearchQuery || '') : '';
  const initialCineTrimmed = initialCineSearch.trim();
  const initialHomeDebounced =
    initialCineTrimmed && !/^https?:\/\//i.test(initialCineTrimmed) ? initialCineTrimmed : '';

  const [homeQuery, setHomeQuery] = useState(initialCineSearch);
  const [debouncedHomeQuery, setDebouncedHomeQuery] = useState(initialHomeDebounced);
  const [homeSearchRetryNonce, setHomeSearchRetryNonce] = useState(0);
  const [settledHomeQuery, setSettledHomeQuery] = useState('');
  const [homeMovieResults, setHomeMovieResults] = useState<CatalogMovie[]>([]);
  const [homeSeriesResults, setHomeSeriesResults] = useState<CatalogMovie[]>([]);
  const [loadingHomeMovies, setLoadingHomeMovies] = useState(initialHomeDebounced.length >= 2);
  const [loadingHomeSeries, setLoadingHomeSeries] = useState(initialHomeDebounced.length >= 2);
  const effectiveRawHomeQuery = (externalSearchQuery ?? homeQuery).trim();
  const isHomeSearchPendingDebounce =
    effectiveRawHomeQuery.length >= 2 &&
    !/^https?:\/\//i.test(effectiveRawHomeQuery) &&
    effectiveRawHomeQuery !== debouncedHomeQuery;
  const isHomeSearchAwaitingEffect =
    debouncedHomeQuery.length >= 2 &&
    settledHomeQuery !== `${debouncedHomeQuery}#${homeSearchRetryNonce}` &&
    (effectiveCineTab === 'series' ? homeSeriesResults.length === 0 : homeMovieResults.length === 0);
  const loadingHomeSearch =
    isHomeSearchPendingDebounce ||
    isHomeSearchAwaitingEffect ||
    (effectiveCineTab === 'series' ? loadingHomeSeries : loadingHomeMovies);
  const retryHomeSearch = useCallback(() => {
    setHomeSearchRetryNonce((n) => n + 1);
  }, []);
  const [homeShowcaseMovies, setHomeShowcaseMovies] = useState<CatalogMovie[]>([]);
  const [homeShowcaseSeries, setHomeShowcaseSeries] = useState<CatalogMovie[]>([]);
  const [heroSlideIndex, setHeroSlideIndex] = useState(0);
  const [, setIsHeroHovered] = useState(false);

  const [movieQuery, setMovieQuery] = useState(initialCineSearch);
  const [debouncedMovieQuery, setDebouncedMovieQuery] = useState(initialCineTrimmed);
  const movieSort = useAppStore((s) => s.cineMovieSort);
  const setMovieSort = useAppStore((s) => s.setCineMovieSort);
  const movieGenre = useAppStore((s) => s.cineMovieGenre);
  const setMovieGenre = useAppStore((s) => s.setCineMovieGenre);
  const [moviePage, setMoviePage] = useState<number>(1);
  const [hasMoreMovies, setHasMoreMovies] = useState<boolean>(false);
  const [movies, setMovies] = useState<CatalogMovie[]>([]);
  const [loadingMovies, setLoadingMovies] = useState(false);
  const [loadingMoreMovies, setLoadingMoreMovies] = useState(false);

  const [seriesQuery, setSeriesQuery] = useState(initialCineSearch);
  const [debouncedSeriesQuery, setDebouncedSeriesQuery] = useState(initialCineTrimmed);
  const seriesSort = useAppStore((s) => s.cineSeriesSort);
  const setSeriesSort = useAppStore((s) => s.setCineSeriesSort);
  const seriesGenre = useAppStore((s) => s.cineSeriesGenre);
  const setSeriesGenre = useAppStore((s) => s.setCineSeriesGenre);
  const seriesLangMode = useAppStore((s) => s.cineSeriesLangMode);
  const setSeriesLangMode = useAppStore((s) => s.setCineSeriesLangMode);
  const [seriesPage, setSeriesPage] = useState<number>(1);
  const [hasMoreSeries, setHasMoreSeries] = useState<boolean>(false);
  const [seriesList, setSeriesList] = useState<CatalogMovie[]>([]);
  const [loadingSeries, setLoadingSeries] = useState(false);
  const [loadingMoreSeries, setLoadingMoreSeries] = useState(false);

  const requestedCatalaModal = useAppStore((s) => s.requestedCatalaModal);

  const [ytQuery, setYtQuery] = useState(worldMode === 'youtube' ? (externalSearchQuery || '') : '');
  const [debouncedYtQuery, setDebouncedYtQuery] = useState(
    worldMode === 'youtube' && externalSearchQuery?.trim()
      ? externalSearchQuery.trim()
      : 'resumen partido laliga champions highlights hd'
  );
  const [ytResults, setYtResults] = useState<YouTubeSearchItem[]>([]);
  const [loadingYt, setLoadingYt] = useState(false);

  const cineSpecialPortal = useAppStore((s) => s.cineSpecialPortal);
  const setCineSpecialPortal = useAppStore((s) => s.setCineSpecialPortal);
  const [cineFiltersOpen, setCineFiltersOpen] = useState(false);
  const cineAudioOverride = useAppStore((s) => s.cineAudioOverride);
  const setCineAudioOverride = useAppStore((s) => s.setCineAudioOverride);

  const [catalaQuery, setCatalaQuery] = useState(initialCineSearch);
  const [debouncedCatalaQuery, setDebouncedCatalaQuery] = useState(initialCineTrimmed);
  const [catalaItems, setCatalaItems] = useState<CatalaCatalogItem[]>([]);
  const [loadingCatala, setLoadingCatala] = useState<boolean>(false);
  const [selectedCatalaSeries, setSelectedCatalaSeries] = useState<CatalaSeriesDetails | null>(
    null
  );
  const [loadingCatalaEpisodes, setLoadingCatalaEpisodes] = useState<boolean>(false);

  const prevExternalSearchRef = useRef<string | undefined>(externalSearchQuery);
  useEffect(() => {
    if (externalSearchQuery === undefined) return;
    if (prevExternalSearchRef.current === externalSearchQuery) return;
    prevExternalSearchRef.current = externalSearchQuery;
    if (worldMode === 'cine') {
      setHomeQuery(externalSearchQuery);
      setMovieQuery(externalSearchQuery);
      setSeriesQuery(externalSearchQuery);
      setCatalaQuery(externalSearchQuery);
    } else if (worldMode === 'youtube') {
      setYtQuery(externalSearchQuery);
    }
  }, [externalSearchQuery, worldMode]);

  useEffect(() => {
    if (!requestedCatalaModal) return;
    setCineSpecialPortal('catala');
    setSelectedCatalaSeries(requestedCatalaModal.series);
    setLoadingCatalaEpisodes(false);
  }, [requestedCatalaModal, setCineSpecialPortal]);

  useEffect(() => {
    const clean = (externalSearchQuery ?? homeQuery).trim();
    if (!clean || /^https?:\/\//i.test(clean)) {
      setDebouncedHomeQuery((prev) => (prev === '' ? prev : ''));
      return;
    }
    const timer = setTimeout(
      () => setDebouncedHomeQuery((prev) => (prev === clean ? prev : clean)),
      120
    );
    return () => clearTimeout(timer);
  }, [homeQuery, externalSearchQuery]);

  useEffect(() => {
    const timer = setTimeout(() => {
      const clean = movieQuery.trim();
      setDebouncedMovieQuery((prev) => {
        if (prev === clean) return prev;
        setMoviePage(1);
        return clean;
      });
    }, 160);
    return () => clearTimeout(timer);
  }, [movieQuery]);

  useEffect(() => {
    const timer = setTimeout(() => {
      const clean = seriesQuery.trim();
      setDebouncedSeriesQuery((prev) => {
        if (prev === clean) return prev;
        setSeriesPage(1);
        return clean;
      });
    }, 160);
    return () => clearTimeout(timer);
  }, [seriesQuery]);

  useEffect(() => {
    const clean = ytQuery.trim();
    if (!clean) return;
    const timer = setTimeout(
      () => setDebouncedYtQuery((prev) => (prev === clean ? prev : clean)),
      340
    );
    return () => clearTimeout(timer);
  }, [ytQuery]);

  useEffect(() => {
    const clean = catalaQuery.trim();
    const timer = setTimeout(
      () => setDebouncedCatalaQuery((prev) => (prev === clean ? prev : clean)),
      280
    );
    return () => clearTimeout(timer);
  }, [catalaQuery]);

  // Showcase movies & series
  useEffect(() => {
    if (worldMode !== 'cine' && (worldMode || activeSection !== 'home')) return;
    if (homeShowcaseMovies.length > 0 && homeShowcaseSeries.length > 0) return;
    let cancelled = false;

    Promise.all([
      safeFetchJson<{ items?: CatalogMovie[]; movies?: CatalogMovie[] }>(
        '/api/catalog/movies?provider=all&category=trending&page=1'
      )
        .then((r) => r.data || ({ items: [] } as { items?: CatalogMovie[]; movies?: CatalogMovie[] }))
        .catch(() => ({ items: [] } as { items?: CatalogMovie[]; movies?: CatalogMovie[] })),
      safeFetchJson<{ items?: CatalogMovie[]; series?: CatalogMovie[] }>(
        '/api/catalog/series?provider=all&category=trending&page=1&lang=es'
      )
        .then((r) => r.data || ({ items: [] } as { items?: CatalogMovie[]; series?: CatalogMovie[] }))
        .catch(() => ({ items: [] } as { items?: CatalogMovie[]; series?: CatalogMovie[] })),
    ]).then(([mData, sData]) => {
      if (cancelled) return;
      const mItems: CatalogMovie[] = Array.isArray(mData?.items)
        ? mData.items
        : Array.isArray(mData?.movies)
        ? mData.movies
        : [];
      const sItems: CatalogMovie[] = Array.isArray(sData?.items)
        ? sData.items.map((it: CatalogMovie) => ({ ...it, mediaType: 'tv' as const }))
        : Array.isArray(sData?.series)
        ? sData.series.map((it: CatalogMovie) => ({ ...it, mediaType: 'tv' as const }))
        : [];
      if (mItems.length > 0) setHomeShowcaseMovies(mItems);
      if (sItems.length > 0) setHomeShowcaseSeries(sItems);
    });

    return () => {
      cancelled = true;
    };
  }, [worldMode, activeSection, homeShowcaseMovies.length, homeShowcaseSeries.length]);

  // Unified Home/Cine Search
  useEffect(() => {
    const activeForHomeSearch = worldMode === 'cine' || activeSection === 'home';
    if (!activeForHomeSearch || debouncedHomeQuery.length < 2) {
      setHomeMovieResults((prev) => (prev.length === 0 ? prev : []));
      setHomeSeriesResults((prev) => (prev.length === 0 ? prev : []));
      setLoadingHomeMovies((prev) => (prev ? false : prev));
      setLoadingHomeSeries((prev) => (prev ? false : prev));
      setSettledHomeQuery((prev) => (prev ? '' : prev));
      return;
    }

    const controller = new AbortController();
    let active = true;
    setLoadingHomeMovies(true);
    setLoadingHomeSeries(true);

    const useVoseMovies =
      activeSection === 'vose' ||
      (worldMode === 'cine' && !effectiveCineCastellano && cineAudioOverride === 'EN');
    const movieEndpoint = useVoseMovies
      ? `/api/catalog/bingetrix?provider=all&category=trending&sort=${encodeURIComponent(
          movieSort
        )}&page=1&query=${encodeURIComponent(debouncedHomeQuery)}`
      : `/api/catalog/movies?provider=all&category=trending&sort=${encodeURIComponent(
          movieSort
        )}&page=1&query=${encodeURIComponent(debouncedHomeQuery)}`;

    const mapClipboxHits = (
      hits: Array<{
        id?: string;
        tmdbId?: number;
        title?: string;
        mediaType?: string;
        poster?: string;
        backdrop?: string;
        year?: string;
        rating?: string;
        overview?: string;
      }>,
      expectedType: 'movie' | 'tv'
    ): CatalogMovie[] =>
      hits
        .filter((h) => {
          const isTv = h.mediaType === 'tv';
          return expectedType === 'tv' ? isTv : !isTv;
        })
        .map((h, idx) => ({
          id: h.id || `clipbox-${expectedType}-${h.tmdbId || idx}`,
          tmdbId: h.tmdbId,
          mediaType: expectedType,
          title: h.title || 'Sin título',
          poster: h.poster || '',
          backdrop: h.backdrop || h.poster || '',
          year: h.year || 'HD',
          rating: h.rating || 'ClipBox',
          overview: h.overview || '',
          languages: ['ES'],
          sourceTag: 'ClipBox',
        }));

    const mapProviderHits = (
      hits: Array<{
        id?: string;
        name?: string;
        poster?: string;
        cover?: string;
        providerName?: string;
        categoryName?: string;
        playbackUrl?: string;
      }>,
      expectedType: 'movie' | 'tv'
    ): CatalogMovie[] =>
      hits.map((p, idx) => ({
        id: p.id || `prov-${expectedType}-${idx}`,
        mediaType: expectedType,
        title: p.name || 'Sin título',
        poster: p.poster || p.cover || '',
        backdrop: p.poster || p.cover || '',
        year: 'VIP',
        rating: p.providerName || 'VIP',
        overview: p.categoryName || '',
        languages: ['ES'],
        directPlaybackUrl: expectedType === 'movie' ? p.playbackUrl : undefined,
        sourceTag: p.providerName || 'VIP',
      }));

    const apiSeriesLang =
      !effectiveCineCastellano && (seriesLangMode === 'EN' || seriesLangMode === 'VOSE')
        ? 'en'
        : 'es';

    let pgFastMovieHits: CatalogMovie[] = [];
    let pgFastSeriesHits: CatalogMovie[] = [];
    let primaryMovieHits: CatalogMovie[] = [];
    let primarySeriesHits: CatalogMovie[] = [];
    let primaryMoviesSettled = false;
    let primarySeriesSettled = false;
    let clipboxRawItems: Array<{
      id?: string;
      tmdbId?: number;
      title?: string;
      mediaType?: string;
      poster?: string;
      backdrop?: string;
      year?: string;
      rating?: string;
      overview?: string;
    }> = [];
    let providerMovieHits: Array<{
      id?: string;
      name?: string;
      poster?: string;
      providerName?: string;
      categoryName?: string;
      playbackUrl?: string;
    }> = [];
    let providerSeriesHits: Array<{
      id?: string;
      name?: string;
      cover?: string;
      providerName?: string;
      categoryName?: string;
    }> = [];

    const emitMovies = (markDone = false) => {
      if (!active) return;
      const combinedPrimary =
        primaryMovieHits.length > 0
          ? [...primaryMovieHits, ...pgFastMovieHits]
          : pgFastMovieHits;
      const extraRaw = [
        ...mapClipboxHits(clipboxRawItems, 'movie'),
        ...mapProviderHits(providerMovieHits, 'movie'),
      ];
      const merged = mergeAndRankCatalogResults(combinedPrimary, extraRaw, debouncedHomeQuery, {
        limit: 18,
        prefer4k: movieSort === '4k',
        minLocalScore: 20,
        expectedMediaType: 'movie',
      });
      if (merged.length > 0 || (markDone && primaryMoviesSettled)) {
        setHomeMovieResults(merged);
      }
      if (merged.length > 0 || (markDone && primaryMoviesSettled)) {
        setLoadingHomeMovies(false);
      }
    };

    const emitSeries = (markDone = false) => {
      if (!active) return;
      const combinedPrimary =
        primarySeriesHits.length > 0
          ? [...primarySeriesHits, ...pgFastSeriesHits]
          : pgFastSeriesHits;
      const extraRaw = [
        ...mapClipboxHits(clipboxRawItems, 'tv'),
        ...mapProviderHits(providerSeriesHits, 'tv'),
      ];
      const merged = mergeAndRankCatalogResults(combinedPrimary, extraRaw, debouncedHomeQuery, {
        limit: 18,
        prefer4k: seriesSort === '4k',
        minLocalScore: 20,
        expectedMediaType: 'tv',
      });
      if (merged.length > 0 || (markDone && primarySeriesSettled)) {
        setHomeSeriesResults(merged);
      }
      if (merged.length > 0 || (markDone && primarySeriesSettled)) {
        setLoadingHomeSeries(false);
      }
    };

    // Safety ceiling: give cold searches enough room so we never falsely flash "Sin series directas"
    // before /api/catalog/movies or /api/catalog/series finishes, while still preventing infinite spinners.
    const hardDeadlineTimer = window.setTimeout(() => {
      if (!active) return;
      primaryMoviesSettled = true;
      primarySeriesSettled = true;
      setSettledHomeQuery(`${debouncedHomeQuery}#${homeSearchRetryNonce}`);
      emitMovies(true);
      emitSeries(true);
    }, 12_000);

    // Ultra-fast PG + Redis v1 local catalog fast-lane (< 50ms) paints hits immediately while external enrichment completes
    const pgFastPromise = safeFetchJson<{
      movies?: Array<{
        id?: string;
        tmdbId?: number | null;
        title?: string;
        originalTitle?: string | null;
        posterUrl?: string | null;
        backdropUrl?: string | null;
        year?: number | null;
        rating?: number | null;
        overview?: string | null;
        languages?: string[];
      }>;
      series?: Array<{
        id?: string;
        tmdbId?: number | null;
        title?: string;
        originalTitle?: string | null;
        posterUrl?: string | null;
        backdropUrl?: string | null;
        year?: number | null;
        rating?: number | null;
        overview?: string | null;
        languages?: string[];
      }>;
    }>(`/api/v1/catalog/search?q=${encodeURIComponent(debouncedHomeQuery)}&limit=16`, {
      signal: controller.signal,
      retries: 1,
      timeoutMs: 6500,
    })
      .then((r) => {
        if (!active || !r.data) return;
        const fastMovies: CatalogMovie[] = (r.data.movies || []).map((m, idx) => ({
          id: m.id || `pg-movie-${m.tmdbId || idx}`,
          tmdbId: m.tmdbId ?? undefined,
          mediaType: 'movie',
          title: m.title || 'Sin título',
          originalTitle: m.originalTitle || m.title || '',
          poster: m.posterUrl || '',
          backdrop: m.backdropUrl || m.posterUrl || '',
          year: m.year ? String(m.year) : '',
          rating: m.rating ? String(m.rating) : '',
          overview: m.overview || '',
          languages: Array.isArray(m.languages) && m.languages.length ? m.languages : ['ES'],
        }));
        const fastSeries: CatalogMovie[] = (r.data.series || []).map((s, idx) => ({
          id: s.id || `pg-series-${s.tmdbId || idx}`,
          tmdbId: s.tmdbId ?? undefined,
          mediaType: 'tv',
          title: s.title || 'Sin título',
          originalTitle: s.originalTitle || s.title || '',
          poster: s.posterUrl || '',
          backdrop: s.backdropUrl || s.posterUrl || '',
          year: s.year ? String(s.year) : 'TV',
          rating: s.rating ? String(s.rating) : '',
          overview: s.overview || '',
          languages: Array.isArray(s.languages) && s.languages.length ? s.languages : ['ES'],
        }));
        if (fastMovies.length > 0) {
          pgFastMovieHits = fastMovies;
          emitMovies(false);
        }
        if (fastSeries.length > 0) {
          pgFastSeriesHits = fastSeries;
          emitSeries(false);
        }
      })
      .catch(() => undefined);

    const moviePrimaryPromise = safeFetchJson<{ movies?: CatalogMovie[]; items?: CatalogMovie[] }>(
      movieEndpoint,
      { signal: controller.signal, retries: 2, timeoutMs: 11_000 }
    )
      .then((r) => {
        if (!active) return;
        const mData = r.data;
        const nextHits = Array.isArray(mData?.movies)
          ? mData.movies
          : Array.isArray(mData?.items)
          ? mData.items
          : [];
        primaryMovieHits = nextHits;
        primaryMoviesSettled = true;
        emitMovies(true);
      })
      .catch(() => {
        if (active) {
          primaryMoviesSettled = true;
          emitMovies(true);
        }
      });

    const seriesPrimaryPromise = safeFetchJson<{ series?: CatalogMovie[]; items?: CatalogMovie[] }>(
      `/api/catalog/series?provider=all&category=trending&sort=${encodeURIComponent(
        seriesSort
      )}&page=1&lang=${apiSeriesLang}&query=${encodeURIComponent(debouncedHomeQuery)}`,
      { signal: controller.signal, retries: 2, timeoutMs: 11_000 }
    )
      .then((r) => {
        if (!active) return;
        const sData = r.data;
        const nextHits = Array.isArray(sData?.series)
          ? sData.series
          : Array.isArray(sData?.items)
          ? sData.items
          : [];
        primarySeriesHits = nextHits;
        primarySeriesSettled = true;
        emitSeries(true);
      })
      .catch(() => {
        if (active) {
          primarySeriesSettled = true;
          emitSeries(true);
        }
      });

    const sharedProvidersPromise = safeFetchJson<{
      movies?: typeof providerMovieHits;
      series?: typeof providerSeriesHits;
    }>(`/api/providers/search?q=${encodeURIComponent(debouncedHomeQuery)}&limit=14`, {
      signal: controller.signal,
      retries: 1,
      timeoutMs: 5000,
    })
      .then((r) => {
        if (!active) return;
        providerMovieHits = Array.isArray(r.data?.movies) ? r.data.movies : [];
        providerSeriesHits = Array.isArray(r.data?.series) ? r.data.series : [];
        if (providerMovieHits.length > 0) emitMovies(false);
        if (providerSeriesHits.length > 0) emitSeries(false);
      })
      .catch(() => undefined);

    const sharedClipboxPromise = safeFetchJson<{ items?: typeof clipboxRawItems }>(
      `/api/clipbox/search?q=${encodeURIComponent(debouncedHomeQuery)}`,
      { signal: controller.signal, retries: 1, timeoutMs: 5000 }
    )
      .then((r) => {
        if (!active) return;
        clipboxRawItems = Array.isArray(r.data?.items) ? r.data.items : [];
        if (clipboxRawItems.length > 0) {
          emitMovies(false);
          emitSeries(false);
        }
      })
      .catch(() => undefined);

    Promise.all([pgFastPromise, moviePrimaryPromise, sharedProvidersPromise, sharedClipboxPromise]).finally(() => {
      if (!active) return;
      primaryMoviesSettled = true;
      setSettledHomeQuery(`${debouncedHomeQuery}#${homeSearchRetryNonce}`);
      emitMovies(true);
    });

    Promise.all([pgFastPromise, seriesPrimaryPromise, sharedProvidersPromise, sharedClipboxPromise]).finally(() => {
      if (!active) return;
      primarySeriesSettled = true;
      setSettledHomeQuery(`${debouncedHomeQuery}#${homeSearchRetryNonce}`);
      emitSeries(true);
    });

    return () => {
      active = false;
      window.clearTimeout(hardDeadlineTimer);
      controller.abort();
    };
  }, [
    worldMode,
    activeSection,
    debouncedHomeQuery,
    homeSearchRetryNonce,
    effectiveCineCastellano,
    cineAudioOverride,
    seriesLangMode,
    movieSort,
    seriesSort,
  ]);

  // Fetch Movies (skip while Cine unified search already handles the query)
  useEffect(() => {
    const inCineMovies =
      worldMode === 'cine' && effectiveCineTab === 'movies' && cineSpecialPortal === 'none';
    const isCineSearching = worldMode === 'cine' && debouncedHomeQuery.length >= 2;
    const shouldFetch =
      (inCineMovies && !isCineSearching) || activeSection === 'movies' || activeSection === 'vose';
    if (!shouldFetch || showWatchlistOnly) return;

    let cancelled = false;
    if (moviePage === 1) setLoadingMovies(true);
    else setLoadingMoreMovies(true);

    const activeCatParam = movieGenre || movieSort;
    const useVose =
      activeSection === 'vose' ||
      (worldMode === 'cine' && !effectiveCineCastellano && cineAudioOverride === 'EN');
    const endpoint = useVose
      ? `/api/catalog/bingetrix?provider=all&category=${encodeURIComponent(
          activeCatParam
        )}&sort=${encodeURIComponent(movieSort)}&page=${moviePage}&query=${encodeURIComponent(
          debouncedMovieQuery
        )}`
      : `/api/catalog/movies?provider=all&category=${encodeURIComponent(
          activeCatParam
        )}&sort=${encodeURIComponent(movieSort)}&page=${moviePage}&query=${encodeURIComponent(
          debouncedMovieQuery
        )}`;

    safeFetchJson<{ movies?: CatalogMovie[]; hasMore?: boolean }>(endpoint)
      .then(({ data }) => {
        if (cancelled) return;
        const incoming: CatalogMovie[] = Array.isArray(data?.movies) ? data.movies : [];
        setHasMoreMovies(Boolean(data?.hasMore));
        setMovies((prev) => {
          if (moviePage === 1) return incoming;
          const seen = new Set(prev.map((m) => m.id));
          return [...prev, ...incoming.filter((m) => !seen.has(m.id))];
        });
      })
      .catch(() => {
        if (!cancelled && moviePage === 1) setMovies([]);
      })
      .finally(() => {
        if (!cancelled) {
          setLoadingMovies(false);
          setLoadingMoreMovies(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [
    worldMode,
    effectiveCineTab,
    effectiveCineCastellano,
    cineAudioOverride,
    cineSpecialPortal,
    activeSection,
    movieSort,
    movieGenre,
    moviePage,
    debouncedMovieQuery,
    showWatchlistOnly,
  ]);

  // Fetch TV Series (skip while Cine unified search already handles the query)
  useEffect(() => {
    const inCineSeries =
      worldMode === 'cine' && effectiveCineTab === 'series' && cineSpecialPortal === 'none';
    const isCineSearching = worldMode === 'cine' && debouncedHomeQuery.length >= 2;
    if ((!inCineSeries || isCineSearching) && activeSection !== 'series') return;
    let cancelled = false;
    if (seriesPage === 1) setLoadingSeries(true);
    else setLoadingMoreSeries(true);

    const activeCatParam = seriesGenre || seriesSort;
    const apiLang =
      !effectiveCineCastellano && (seriesLangMode === 'EN' || seriesLangMode === 'VOSE')
        ? 'en'
        : 'es';
    safeFetchJson<{ series?: CatalogMovie[]; hasMore?: boolean }>(
      `/api/catalog/series?provider=all&category=${encodeURIComponent(
        activeCatParam
      )}&sort=${encodeURIComponent(seriesSort)}&page=${seriesPage}&lang=${apiLang}&query=${encodeURIComponent(
        debouncedSeriesQuery
      )}`
    )
      .then(({ data }) => {
        if (cancelled) return;
        const incoming: CatalogMovie[] = Array.isArray(data?.series) ? data.series : [];
        setHasMoreSeries(Boolean(data?.hasMore));
        setSeriesList((prev) => {
          if (seriesPage === 1) return incoming;
          const seen = new Set(prev.map((s) => s.id));
          return [...prev, ...incoming.filter((s) => !seen.has(s.id))];
        });
      })
      .catch(() => {
        if (!cancelled && seriesPage === 1) setSeriesList([]);
      })
      .finally(() => {
        if (!cancelled) {
          setLoadingSeries(false);
          setLoadingMoreSeries(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [
    worldMode,
    effectiveCineTab,
    effectiveCineCastellano,
    cineSpecialPortal,
    activeSection,
    seriesSort,
    seriesGenre,
    seriesPage,
    seriesLangMode,
    debouncedSeriesQuery,
  ]);

  // YouTube search
  useEffect(() => {
    if (worldMode !== 'youtube' && activeSection !== 'youtube') return;
    let cancelled = false;
    setLoadingYt(true);

    safeFetchJson<{ videos?: YouTubeSearchItem[] }>(
      `/api/catalog/youtube?q=${encodeURIComponent(debouncedYtQuery)}`
    )
      .then(({ data }) => {
        if (cancelled) return;
        if (Array.isArray(data?.videos)) {
          setYtResults(data.videos);
        }
      })
      .catch(() => {
        if (!cancelled) setYtResults([]);
      })
      .finally(() => {
        if (!cancelled) setLoadingYt(false);
      });

    return () => {
      cancelled = true;
    };
  }, [worldMode, activeSection, debouncedYtQuery]);

  // Català Anime Catalog
  useEffect(() => {
    const inCineCatala = worldMode === 'cine' && cineSpecialPortal === 'catala';
    if (!inCineCatala && activeSection !== 'catala') return;
    let cancelled = false;
    setLoadingCatala(true);

    const params = new URLSearchParams({
      category: 'all',
      query: debouncedCatalaQuery,
    });

    safeFetchJson<{ items?: CatalaCatalogItem[] }>(`/api/catalog/catala?${params.toString()}`)
      .then(({ data }) => {
        if (cancelled) return;
        if (Array.isArray(data?.items)) setCatalaItems(data.items);
      })
      .catch(() => {
        if (!cancelled) setCatalaItems([]);
      })
      .finally(() => {
        if (!cancelled) setLoadingCatala(false);
      });

    return () => {
      cancelled = true;
    };
  }, [worldMode, cineSpecialPortal, activeSection, debouncedCatalaQuery]);

  const openCatalaSeriesDetails = useCallback(async (item: CatalaCatalogItem, seasonNum = 1) => {
    setLoadingCatalaEpisodes(true);

    setSelectedCatalaSeries((prev) =>
      prev && prev.id === item.id
        ? { ...prev, activeSeason: seasonNum }
        : {
            id: item.id,
            title: item.title,
            originalTitle: item.originalTitle,
            eraTag: item.eraTag,
            year: item.year,
            rating: item.rating,
            overview: item.overview,
            poster: item.poster,
            backdrop: item.backdrop || item.poster,
            activeSeason: seasonNum,
            seasons: [{ seasonNumber: seasonNum, name: `Temporada ${seasonNum}`, episodeCount: 0 }],
            episodes: [],
          }
    );

    try {
      const { ok: resOk, data } = await safeFetchJson<{
        success?: boolean;
        details?: CatalaSeriesDetails;
      }>(`/api/catalog/catala/${encodeURIComponent(item.id)}/episodes?season=${seasonNum}`);
      if (resOk && data?.success && data?.details) {
        setSelectedCatalaSeries(data.details);
      }
    } catch {
      // Keep shell
    } finally {
      setLoadingCatalaEpisodes(false);
    }
  }, []);

  return {
    homeGenreId,
    homeProvider,
    setHomeProvider,
    homeSortBy,
    homeQuery,
    homeMovieResults,
    homeSeriesResults,
    loadingHomeSearch,
    retryHomeSearch,
    homeShowcaseMovies,
    homeShowcaseSeries,
    heroSlideIndex,
    setHeroSlideIndex,
    setIsHeroHovered,
    movieSort,
    setMovieSort,
    movieGenre,
    setMovieGenre,
    setMoviePage,
    hasMoreMovies,
    movies,
    loadingMovies,
    loadingMoreMovies,
    seriesSort,
    setSeriesSort,
    seriesGenre,
    setSeriesGenre,
    seriesLangMode,
    setSeriesLangMode,
    setSeriesPage,
    hasMoreSeries,
    seriesList,
    loadingSeries,
    loadingMoreSeries,
    debouncedYtQuery,
    setYtQuery,
    setDebouncedYtQuery,
    ytResults,
    loadingYt,
    cineSpecialPortal,
    setCineSpecialPortal,
    cineFiltersOpen,
    setCineFiltersOpen,
    cineAudioOverride,
    setCineAudioOverride,
    catalaItems,
    loadingCatala,
    selectedCatalaSeries,
    setSelectedCatalaSeries,
    loadingCatalaEpisodes,
    openCatalaSeriesDetails,
  };
}
