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
import { useUniversalSearch } from '../../hooks/useUniversalSearch';
import { safeFetchJson } from '../../utils/safeFetchJson';
import { readCachedShowcase, writeCachedShowcase } from '../../utils/vodShowcaseCache';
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
  const [homeShowcaseMovies, setHomeShowcaseMovies] = useState<CatalogMovie[]>(() =>
    readCachedShowcase('movie', lang)
  );
  const [homeShowcaseSeries, setHomeShowcaseSeries] = useState<CatalogMovie[]>(() =>
    readCachedShowcase('tv', 'es')
  );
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
  const [movies, setMovies] = useState<CatalogMovie[]>(() => readCachedShowcase('movie', lang));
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
  const [seriesList, setSeriesList] = useState<CatalogMovie[]>(() => readCachedShowcase('tv', 'es'));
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

  // Showcase movies & series (always revalidate silently in background even when SWR-warm)
  const showcaseRefreshedRef = useRef(false);
  useEffect(() => {
    if (worldMode !== 'cine' && (worldMode || activeSection !== 'home')) return;
    if (showcaseRefreshedRef.current && homeShowcaseMovies.length > 0 && homeShowcaseSeries.length > 0) {
      return;
    }
    showcaseRefreshedRef.current = true;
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
      if (mItems.length > 0) {
        setHomeShowcaseMovies(mItems);
        writeCachedShowcase('movie', lang, mItems);
        setMovies((prev) => (prev.length === 0 ? mItems : prev));
      }
      if (sItems.length > 0) {
        setHomeShowcaseSeries(sItems);
        writeCachedShowcase('tv', 'es', sItems);
        setSeriesList((prev) => (prev.length === 0 ? sItems : prev));
      }
    });

    return () => {
      cancelled = true;
    };
  }, [worldMode, activeSection, lang, homeShowcaseMovies.length, homeShowcaseSeries.length]);

  // Unified Home/Cine Progressive Search (single engine across local PG + warm IPTV + TMDB + Authorized VOD + Movidy + Gnula + optional ClipBox)
  const activeForHomeSearch = (worldMode === 'cine' || activeSection === 'home') && debouncedHomeQuery.length >= 2;
  const useEnglishHomeSearch =
    activeSection === 'vose' ||
    (worldMode === 'cine' && !effectiveCineCastellano && (cineAudioOverride === 'EN' || seriesLangMode === 'EN' || seriesLangMode === 'VOSE'));

  const unifiedHomeSearch = useUniversalSearch({
    query: debouncedHomeQuery,
    enabled: activeForHomeSearch,
    type: 'all',
    lang: useEnglishHomeSearch ? 'en' : lang,
    limit: 20,
    prefer4k: movieSort === '4k' || seriesSort === '4k',
    debounceMs: 0,
    retryNonce: homeSearchRetryNonce,
  });

  const [clipboxMovies, setClipboxMovies] = useState<CatalogMovie[]>([]);
  const [clipboxSeries, setClipboxSeries] = useState<CatalogMovie[]>([]);

  useEffect(() => {
    if (!activeForHomeSearch) {
      setClipboxMovies((prev) => (prev.length === 0 ? prev : []));
      setClipboxSeries((prev) => (prev.length === 0 ? prev : []));
      return;
    }

    const controller = new AbortController();
    let active = true;

    void safeFetchJson<{
      items?: Array<{
        id?: string;
        tmdbId?: number;
        title?: string;
        mediaType?: string;
        poster?: string;
        backdrop?: string;
        year?: string;
        rating?: string;
        overview?: string;
      }>;
    }>(`/api/clipbox/search?q=${encodeURIComponent(debouncedHomeQuery)}`, {
      signal: controller.signal,
      retries: 1,
      timeoutMs: 5000,
    })
      .then((r) => {
        if (!active) return;
        const raw = Array.isArray(r.data?.items) ? r.data.items : [];
        const mappedMovies: CatalogMovie[] = [];
        const mappedSeries: CatalogMovie[] = [];
        raw.forEach((h, idx) => {
          const expectedType: 'movie' | 'tv' = h.mediaType === 'tv' ? 'tv' : 'movie';
          const mapped: CatalogMovie = {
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
            availabilityStatus: 'playable',
            playableSources: ['clipbox'],
          };
          if (expectedType === 'tv') mappedSeries.push(mapped);
          else mappedMovies.push(mapped);
        });
        setClipboxMovies(mappedMovies);
        setClipboxSeries(mappedSeries);
      })
      .catch(() => undefined);

    return () => {
      active = false;
      controller.abort();
    };
  }, [activeForHomeSearch, debouncedHomeQuery, homeSearchRetryNonce]);

  useEffect(() => {
    if (!activeForHomeSearch) {
      setHomeMovieResults((prev) => (prev.length === 0 ? prev : []));
      setHomeSeriesResults((prev) => (prev.length === 0 ? prev : []));
      setLoadingHomeMovies((prev) => (prev ? false : prev));
      setLoadingHomeSeries((prev) => (prev ? false : prev));
      setSettledHomeQuery((prev) => (prev ? '' : prev));
      return;
    }

    const mergedMovies = mergeAndRankCatalogResults(
      unifiedHomeSearch.movies,
      clipboxMovies,
      debouncedHomeQuery,
      {
        limit: 20,
        prefer4k: movieSort === '4k',
        minLocalScore: 20,
        expectedMediaType: 'movie',
      }
    );
    const mergedSeries = mergeAndRankCatalogResults(
      unifiedHomeSearch.series,
      clipboxSeries,
      debouncedHomeQuery,
      {
        limit: 20,
        prefer4k: seriesSort === '4k',
        minLocalScore: 20,
        expectedMediaType: 'tv',
      }
    );

    setHomeMovieResults(mergedMovies);
    setHomeSeriesResults(mergedSeries);

    const stillLoadingMovies = unifiedHomeSearch.loading && mergedMovies.length === 0;
    const stillLoadingSeries = unifiedHomeSearch.loading && mergedSeries.length === 0;
    setLoadingHomeMovies(stillLoadingMovies);
    setLoadingHomeSeries(stillLoadingSeries);

    if (!unifiedHomeSearch.loading) {
      setSettledHomeQuery(`${debouncedHomeQuery}#${homeSearchRetryNonce}`);
    }
  }, [
    activeForHomeSearch,
    unifiedHomeSearch.movies,
    unifiedHomeSearch.series,
    unifiedHomeSearch.loading,
    clipboxMovies,
    clipboxSeries,
    debouncedHomeQuery,
    homeSearchRetryNonce,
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

    const useVose =
      activeSection === 'vose' ||
      (worldMode === 'cine' && !effectiveCineCastellano && cineAudioOverride === 'EN');
    const isDefaultTrendingPage1 =
      !useVose &&
      !movieGenre &&
      movieSort === 'trending' &&
      moviePage === 1 &&
      debouncedMovieQuery === '';
    if (isDefaultTrendingPage1 && homeShowcaseMovies.length > 0) {
      setMovies(homeShowcaseMovies);
      setLoadingMovies(false);
      return;
    }

    let cancelled = false;
    if (moviePage === 1) setLoadingMovies(true);
    else setLoadingMoreMovies(true);

    const activeCatParam = movieGenre || movieSort;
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
        if (isDefaultTrendingPage1 && incoming.length > 0) {
          writeCachedShowcase('movie', lang, incoming);
        }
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
    const apiLang =
      !effectiveCineCastellano && (seriesLangMode === 'EN' || seriesLangMode === 'VOSE')
        ? 'en'
        : 'es';
    const isDefaultSeriesPage1 =
      apiLang === 'es' &&
      !seriesGenre &&
      seriesSort === 'trending' &&
      seriesPage === 1 &&
      debouncedSeriesQuery === '';
    if (isDefaultSeriesPage1 && homeShowcaseSeries.length > 0) {
      setSeriesList(homeShowcaseSeries);
      setLoadingSeries(false);
      return;
    }

    let cancelled = false;
    if (seriesPage === 1) setLoadingSeries(true);
    else setLoadingMoreSeries(true);

    const activeCatParam = seriesGenre || seriesSort;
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
        if (isDefaultSeriesPage1 && incoming.length > 0) {
          writeCachedShowcase('tv', 'es', incoming);
        }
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
