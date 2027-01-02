import { PosterRail } from './PosterRail';
import { dailySeed, hash, keyOf, unique } from './cineDiscoverEngine';
import { hasReliableArtwork } from '../../utils/artworkUrl';
/**
 * @module CineWorldView
 * @description World 1 (Cine) view — Fast, minimal Netflix/HBO-style Movies & Series
 * discovery with instant SWR shelves, Top 10 ranking rail, single-row quick tabs,
 * zero-CLS hero skeleton, and on-demand deeper exploration.
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { motion } from 'motion/react';
import { ChevronRight, Compass, Link2, Play, SlidersHorizontal, Sparkles, X } from 'lucide-react';
import type { AppLanguage, CatalaCatalogItem, CatalogMovie, WatchHistoryItem } from '../../types';
import type { CatalogGenreItem } from '../ExpandedDiscoverySection';
import { UI_COPY, pickLang } from '../../utils/i18n';
import { triggerHaptic } from '../../utils/haptics';
import { useBackInterceptor } from '../../lib/backInterceptor';
import { SegmentedControl } from '../ui/DesignSystem';
import { LatestReleasesSection } from '../LatestReleasesSection';
import { CinePosterCard } from './CinePosterCard';
import { CineHeroSkeleton, CineHeroSpotlight } from './CineHeroSpotlight';
import { LiquidGlassDefs } from '../visual/LiquidGlassDefs';
import { LiquidSurface } from '../visual/LiquidSurface';
import { AmbientBackdrop } from '../visual/AmbientBackdrop';
import { CineSmoothScroll } from '../visual/CineSmoothScroll';
import { useCineStore } from '../../core/cine/useCineStore';
import {
  CineCatalaPortalView,
  CineFilteredGridView,
  CineUnifiedSearchResults,
} from './CineFilteredResultsView';
import {
  MOVIE_GENRES,
  MOVIE_SORT_OPTIONS,
  SERIES_GENRES,
  SERIES_SORT_OPTIONS,
} from './catalogConstants';
import { lazyWithRetry } from '../../utils/lazyWithRetry';

const ExpandedDiscoverySection = lazyWithRetry(() =>
  import('../ExpandedDiscoverySection').then((m) => ({ default: m.ExpandedDiscoverySection }))
);
const CineDiscoverPanel = lazyWithRetry(() =>
  import('./CineDiscoverPanel').then((m) => ({ default: m.CineDiscoverPanel }))
);
const CineFilterSheet = lazyWithRetry(() =>
  import('./CineFilterSheet').then((m) => ({ default: m.CineFilterSheet }))
);

/** Stable rail-card class strings hoisted out of render maps (perf: no new strings per render). */
const TRENDING_RAIL_CARD_CLASS = 'scroll-snap-item w-[136px] sm:w-[168px] lg:w-[186px] shrink-0';
const TOP_TEN_RAIL_CARD_CLASS = 'scroll-snap-item w-[150px] sm:w-[184px] lg:w-[204px] shrink-0';
const RAIL_SKELETON_CLASS =
  'w-[136px] sm:w-[168px] lg:w-[186px] shrink-0 aspect-[2/3] rounded-xl bg-white/[0.04] skeleton-shimmer';

export interface CineWorldViewProps {
  lang: AppLanguage;
  discoverHistory?: WatchHistoryItem[];
  discoverSaved?: CatalogMovie[];
  effectiveCineTab: 'movies' | 'series';
  onChangeCineTab: (tab: 'movies' | 'series') => void;
  effectiveCineCastellano: boolean;
  onChangeCineCastellano: (enabled: boolean) => void;
  cineAudioOverride: 'ES' | 'VOSE' | 'EN';
  onChangeCineAudioOverride: (code: 'ES' | 'VOSE' | 'EN') => void;
  onChangeSeriesLangMode: (code: 'ES' | 'LAT' | 'VOSE' | 'EN') => void;
  cineSpecialPortal: 'none' | 'catala';
  onChangeCineSpecialPortal: (portal: 'none' | 'catala') => void;
  cineFiltersOpen: boolean;
  onChangeCineFiltersOpen: (open: boolean) => void;
  externalSearchQuery?: string;
  homeQuery: string;
  onClearExternalSearch?: () => void;
  homeShowcaseMovies: CatalogMovie[];
  homeShowcaseSeries: CatalogMovie[];
  movies: CatalogMovie[];
  seriesList: CatalogMovie[];
  movieSort: string;
  onChangeMovieSort: (sort: string) => void;
  movieGenre: string;
  onChangeMovieGenre: (genre: string) => void;
  onResetMoviePage: () => void;
  onNextMoviePage: () => void;
  hasMoreMovies: boolean;
  loadingMovies: boolean;
  loadingMoreMovies: boolean;
  seriesSort: string;
  onChangeSeriesSort: (sort: string) => void;
  seriesGenre: string;
  onChangeSeriesGenre: (genre: string) => void;
  onResetSeriesPage: () => void;
  onNextSeriesPage: () => void;
  hasMoreSeries: boolean;
  loadingSeries: boolean;
  loadingMoreSeries: boolean;
  loadingHomeSearch: boolean;
  onRetryHomeSearch?: () => void;
  homeMovieResults: CatalogMovie[];
  homeSeriesResults: CatalogMovie[];
  catalaItems: CatalaCatalogItem[];
  loadingCatala: boolean;
  heroSlideIndex: number;
  onChangeHeroSlideIndex: React.Dispatch<React.SetStateAction<number>>;
  onHeroHoverChange: (hovered: boolean) => void;
  homeGenreId: number | null;
  homeProvider: string;
  onChangeHomeProvider?: (provider: string) => void;
  homeSortBy: 'popularity.desc' | 'vote_average.desc' | 'primary_release_date.desc';
  onDiscoveryGenresLoaded: (genres: CatalogGenreItem[]) => void;
  isBookmarked: (item: CatalogMovie) => boolean;
  onToggleBookmark: (item: CatalogMovie, e: React.MouseEvent) => void;
  onOpenPreviewItem: (item: CatalogMovie) => void;
  onOpenSeriesDetails: (tmdbId: number, seasonNum: number, seed?: CatalogMovie) => void;
  onOpenCatalaSeriesDetails: (item: CatalaCatalogItem, seasonNum?: number) => void;
  onPlayMovie: (
    movie: CatalogMovie,
    preferLang: string,
    opts?: { forceSpanish?: boolean }
  ) => void;
  onPlayCustomUrl: (url: string) => void;
  onOpenCloudBrowser: (url: string) => void;
  onSearchWithAi?: (query: string, mediaType?: 'all' | 'movie' | 'tv') => void;
  onOpenSurpriseMe?: () => void;
}

export const CineWorldView: React.FC<CineWorldViewProps> = ({
  lang,
  discoverHistory = [],
  discoverSaved = [],
  effectiveCineTab,
  onChangeCineTab,
  effectiveCineCastellano,
  onChangeCineCastellano,
  cineAudioOverride,
  onChangeCineAudioOverride,
  onChangeSeriesLangMode,
  cineSpecialPortal,
  onChangeCineSpecialPortal,
  cineFiltersOpen,
  onChangeCineFiltersOpen,
  externalSearchQuery,
  homeQuery,
  onClearExternalSearch,
  homeShowcaseMovies,
  homeShowcaseSeries,
  movies,
  seriesList,
  movieSort,
  onChangeMovieSort,
  movieGenre,
  onChangeMovieGenre,
  onResetMoviePage,
  onNextMoviePage,
  hasMoreMovies,
  loadingMovies,
  loadingMoreMovies,
  seriesSort,
  onChangeSeriesSort,
  seriesGenre,
  onChangeSeriesGenre,
  onResetSeriesPage,
  onNextSeriesPage,
  hasMoreSeries,
  loadingSeries,
  loadingMoreSeries,
  loadingHomeSearch,
  onRetryHomeSearch,
  homeMovieResults,
  homeSeriesResults,
  catalaItems,
  loadingCatala,
  heroSlideIndex,
  onChangeHeroSlideIndex,
  onHeroHoverChange,
  homeGenreId,
  homeProvider,
  onChangeHomeProvider,
  homeSortBy,
  onDiscoveryGenresLoaded,
  isBookmarked,
  onToggleBookmark,
  onOpenPreviewItem,
  onOpenSeriesDetails,
  onOpenCatalaSeriesDetails,
  onPlayMovie,
  onPlayCustomUrl,
  onOpenCloudBrowser,
  onSearchWithAi,
  onOpenSurpriseMe,
}) => {
  const t = UI_COPY[lang];
  const rootRef = useRef<HTMLDivElement | null>(null);
  const [discoverOpen, setDiscoverOpen] = useState(false);
  const [filterSheetMounted, setFilterSheetMounted] = useState(cineFiltersOpen);
  const discoveryEnabled =
    typeof window === 'undefined' || !new URLSearchParams(window.location.search).has('legacyCine');

  useEffect(() => {
    void useCineStore.getState().hydrateProgress();
  }, []);

  useEffect(() => {
    if (cineFiltersOpen) setFilterSheetMounted(true);
  }, [cineFiltersOpen]);

  useBackInterceptor(
    cineSpecialPortal === 'catala',
    'cine-catala-portal',
    () => onChangeCineSpecialPortal('none'),
    { priority: 7 }
  );

  const isMoviesTab = effectiveCineTab === 'movies';
  const isSeriesTab = effectiveCineTab === 'series';
  const trimmedSearch = (externalSearchQuery ?? homeQuery).trim();
  const isUrlSearch = /^https?:\/\//i.test(trimmedSearch);
  const showUnifiedSearch = !isUrlSearch && trimmedSearch.length >= 2;

  const heroPool = isSeriesTab
    ? homeShowcaseSeries.length > 0
      ? homeShowcaseSeries
      : seriesList
    : homeShowcaseMovies.length > 0
    ? homeShowcaseMovies
    : movies;
  const discoverKind = isSeriesTab ? 'tv' : 'movie';
  const discoverPool = useMemo(
    () =>
      unique(
        isSeriesTab ? [...seriesList, ...homeShowcaseSeries] : [...movies, ...homeShowcaseMovies],
        discoverKind
      ),
    [isSeriesTab, seriesList, homeShowcaseSeries, movies, homeShowcaseMovies, discoverKind]
  );
  const heroSlides = useMemo(
    () =>
      unique(heroPool, discoverKind)
        .filter((m) => m.backdrop || m.poster)
        .sort((a, b) => {
          const art = Number(hasReliableArtwork(b.backdrop) || hasReliableArtwork(b.poster))
            - Number(hasReliableArtwork(a.backdrop) || hasReliableArtwork(a.poster));
          if (art !== 0) return art;
          return hash(dailySeed() + keyOf(a, discoverKind)) - hash(dailySeed() + keyOf(b, discoverKind));
        })
        .slice(0, 6),
    [heroPool, discoverKind]
  );
  const heroKeySet = useMemo(
    () => new Set(heroSlides.map((m) => keyOf(m, discoverKind))),
    [heroSlides, discoverKind]
  );
  const trendingRail = useMemo(() => {
    const rest = discoverPool.filter((m) => !heroKeySet.has(keyOf(m, discoverKind)));
    return (rest.length >= 6 ? rest : discoverPool).slice(0, 14);
  }, [discoverPool, heroKeySet, discoverKind]);
  const topTenRail = useMemo(() => {
    return [...discoverPool]
      .sort((a, b) => {
        const ra = Number(String(a.rating || '0').replace(',', '.')) || 0;
        const rb = Number(String(b.rating || '0').replace(',', '.')) || 0;
        return rb - ra;
      })
      .slice(0, 10);
  }, [discoverPool]);
  const instantGenreShelves = useMemo(() => {
    const buckets: Array<{ id: string; title: string; genreId: string; items: CatalogMovie[] }> = [];
    const defs = isSeriesTab
      ? [
          { id: 'drama', title: pickLang(lang, { es: 'Dramas imprescindibles', ca: 'Drames imprescindibles', en: 'Essential drama' }), genreId: 'drama', re: /drama/i },
          { id: 'crime', title: pickLang(lang, { es: 'Crimen y thriller', ca: 'Crim i thriller', en: 'Crime & thriller' }), genreId: 'crime', re: /crimen|crime|misterio|thriller|suspense/i },
          { id: 'scifi', title: pickLang(lang, { es: 'Ciencia ficción y fantasía', ca: 'Ciència-ficció i fantasia', en: 'Sci-Fi & fantasy' }), genreId: 'scifi', re: /ciencia|sci-fi|fantas/i },
          { id: 'comedy', title: pickLang(lang, { es: 'Comedias para desconectar', ca: 'Comèdies per desconnectar', en: 'Feel-good comedy' }), genreId: 'comedy', re: /comedia|comedy/i },
        ]
      : [
          { id: 'action', title: pickLang(lang, { es: 'Acción y adrenalina', ca: 'Acció i adrenalina', en: 'Action & adrenaline' }), genreId: 'action', re: /acci[oó]n|action|aventura|adventure/i },
          { id: 'thriller', title: pickLang(lang, { es: 'Suspense y thriller', ca: 'Suspens i thriller', en: 'Thrillers' }), genreId: 'thriller', re: /thriller|suspense|crimen|crime|misterio/i },
          { id: 'scifi', title: pickLang(lang, { es: 'Ciencia ficción', ca: 'Ciència-ficció', en: 'Sci-Fi' }), genreId: 'scifi', re: /ciencia|sci-fi|fantas/i },
          { id: 'comedy', title: pickLang(lang, { es: 'Comedias', ca: 'Comèdies', en: 'Comedies' }), genreId: 'comedy', re: /comedia|comedy/i },
        ];
    for (const def of defs) {
      const matched = discoverPool.filter(
        (m) => Array.isArray(m.genres) && m.genres.some((g) => def.re.test(g))
      );
      if (matched.length >= 4) {
        buckets.push({ id: def.id, title: def.title, genreId: def.genreId, items: matched.slice(0, 14) });
      }
    }
    return buckets.slice(0, 3);
  }, [discoverPool, isSeriesTab, lang]);

  const currentSort = isSeriesTab ? seriesSort : movieSort;
  const currentGenre = isSeriesTab ? seriesGenre : movieGenre;
  const currentSortOptions = isSeriesTab ? SERIES_SORT_OPTIONS : MOVIE_SORT_OPTIONS;
  const currentGenres = isSeriesTab ? SERIES_GENRES : MOVIE_GENRES;

  const activeAudioCode: 'ES' | 'EN' | 'CAT' | 'VOSE' =
    cineSpecialPortal === 'catala'
      ? 'CAT'
      : effectiveCineCastellano
      ? 'ES'
      : cineAudioOverride === 'EN'
      ? 'EN'
      : 'VOSE';

  const activeFilterCount =
    (activeAudioCode !== 'ES' ? 1 : 0) +
    (currentSort !== 'trending' ? 1 : 0) +
    (currentGenre !== '' ? 1 : 0) +
    (homeProvider !== 'all' ? 1 : 0);

  const activeSortMeta = currentSortOptions.find((o) => o.id === currentSort);
  const activeGenreMeta = currentGenres.find((g) => g.id === currentGenre);

  const openPosterItem = useCallback(
    (item: CatalogMovie) => {
      triggerHaptic('light');
      onOpenPreviewItem(item);
    },
    [onOpenPreviewItem]
  );

  // Reuse the same playback and episode actions as the featured hero.
  const playDiscoveryItem = useCallback((item: CatalogMovie) => {
    if (isSeriesTab) {
      if (item.tmdbId) onOpenSeriesDetails(item.tmdbId, 1, item);
      else openPosterItem({ ...item, mediaType: 'tv' });
      return;
    }
    onPlayMovie(item, effectiveCineCastellano ? 'ES' : cineAudioOverride,
      effectiveCineCastellano ? { forceSpanish: true } : undefined);
  }, [isSeriesTab, onOpenSeriesDetails, openPosterItem, onPlayMovie, effectiveCineCastellano, cineAudioOverride]);

  const trendingRailCards = useMemo(
    () =>
      trendingRail.map((item, idx) => (
        <CinePosterCard
          key={keyOf(item, discoverKind)}
          lang={lang}
          item={item}
          forcedKind={discoverKind}
          priority={idx < 5}
          isBookmarked={isBookmarked(item)}
          onToggleBookmark={onToggleBookmark}
          onSelect={openPosterItem}
          onPlay={playDiscoveryItem}
          className={TRENDING_RAIL_CARD_CLASS}
        />
      )),
    [trendingRail, discoverKind, lang, isBookmarked, onToggleBookmark, openPosterItem, playDiscoveryItem]
  );

  const topTenRailCards = useMemo(
    () =>
      topTenRail.map((item, idx) => (
        <CinePosterCard
          key={`top10-${keyOf(item, discoverKind)}`}
          lang={lang}
          item={item}
          forcedKind={discoverKind}
          rankIndex={idx + 1}
          variant="ranked"
          isBookmarked={isBookmarked(item)}
          onToggleBookmark={onToggleBookmark}
          onSelect={openPosterItem}
          onPlay={playDiscoveryItem}
          className={TOP_TEN_RAIL_CARD_CLASS}
        />
      )),
    [topTenRail, discoverKind, lang, isBookmarked, onToggleBookmark, openPosterItem, playDiscoveryItem]
  );

  const genreShelfCards = useMemo(
    () =>
      instantGenreShelves.map((shelf) => ({
        id: shelf.id,
        title: shelf.title,
        genreId: shelf.genreId,
        cards: shelf.items.map((item) => (
          <CinePosterCard
            key={`${shelf.id}-${keyOf(item, discoverKind)}`}
            lang={lang}
            item={item}
            forcedKind={discoverKind}
            isBookmarked={isBookmarked(item)}
            onToggleBookmark={onToggleBookmark}
            onSelect={openPosterItem}
            onPlay={playDiscoveryItem}
            className={TRENDING_RAIL_CARD_CLASS}
          />
        )),
      })),
    [instantGenreShelves, discoverKind, lang, isBookmarked, onToggleBookmark, openPosterItem, playDiscoveryItem]
  );

  const discoveryFilterState = useMemo(
    () => ({
      mediaType: (isSeriesTab ? 'tv' : 'movie') as 'tv' | 'movie',
      genreId: homeGenreId,
      provider: homeProvider,
      sortBy: homeSortBy,
    }),
    [isSeriesTab, homeGenreId, homeProvider, homeSortBy]
  );

  const handleDiscoveryToggleBookmark = useCallback(
    (item: CatalogMovie) =>
      onToggleBookmark(
        item,
        { stopPropagation: () => {} } as unknown as React.MouseEvent
      ),
    [onToggleBookmark]
  );

  const filteredBackLabel =
    currentSort === '4k'
      ? pickLang(lang, { es: 'Volver a Tendencias', ca: 'Tornar a Tendències', en: 'Back to Trending' })
      : activeGenreMeta
      ? pickLang(lang, activeGenreMeta)
      : activeSortMeta
      ? pickLang(lang, activeSortMeta)
      : pickLang(lang, { es: 'Ver todo', ca: 'Veure tot', en: 'View all' });

  const hasIntraCineState =
    cineSpecialPortal === 'catala' ||
    homeProvider !== 'all' ||
    movieGenre !== '' ||
    movieSort !== 'trending' ||
    seriesGenre !== '' ||
    seriesSort !== 'trending';

  useBackInterceptor(
    hasIntraCineState,
    'cine-intra-filters',
    () => {
      if (cineSpecialPortal === 'catala') {
        onChangeCineSpecialPortal('none');
        return true;
      }
      if (homeProvider !== 'all') {
        onChangeHomeProvider?.('all');
        return true;
      }
      if (isSeriesTab && (seriesGenre !== '' || seriesSort !== 'trending')) {
        onChangeSeriesGenre('');
        onChangeSeriesSort('trending');
        onResetSeriesPage();
        return true;
      }
      if (!isSeriesTab && (movieGenre !== '' || movieSort !== 'trending')) {
        onChangeMovieGenre('');
        onChangeMovieSort('trending');
        onResetMoviePage();
        return true;
      }
      if (seriesGenre !== '' || seriesSort !== 'trending') {
        onChangeSeriesGenre('');
        onChangeSeriesSort('trending');
        onResetSeriesPage();
        return true;
      }
      if (movieGenre !== '' || movieSort !== 'trending') {
        onChangeMovieGenre('');
        onChangeMovieSort('trending');
        onResetMoviePage();
        return true;
      }
      return false;
    },
    { priority: 5 }
  );

  return (
    <div ref={rootRef} className="rtv-cine-world max-w-[1600px] mx-auto space-y-5 sm:space-y-7 pb-4">
      <AmbientBackdrop />
      <CineSmoothScroll anchorRef={rootRef} disabled={cineFiltersOpen} />
      {/* Clean single-row Netflix/HBO navigation: Movies/Series + quick links + Filters */}
      <div className="rtv-discovery-toolbar rtv-cine-toolbar space-y-2.5">
        <div className="flex items-center justify-between gap-2.5 py-0.5">
          <div className="flex items-center gap-3 sm:gap-5 min-w-0 flex-1">
            <SegmentedControl
              compact
              layoutId="cine-main-tabs"
              value={effectiveCineTab}
              onChange={(nextTab) => {
                triggerHaptic('light');
                onChangeCineSpecialPortal('none');
                onChangeCineTab(nextTab);
              }}
              options={[
                {
                  id: 'movies',
                  label: pickLang(lang, { es: 'Películas', ca: 'Pel·lícules', en: 'Movies' }),
                },
                {
                  id: 'series',
                  label: pickLang(lang, { es: 'Series', ca: 'Sèries', en: 'Series' }),
                },
              ]}
            />

            <nav
              aria-label={pickLang(lang, { es: 'Categorías rápidas', ca: 'Categories ràpides', en: 'Quick categories' })}
              className="hidden md:flex items-center gap-4 text-[13px] font-medium overflow-x-auto no-scrollbar min-w-0"
            >
              <button
                type="button"
                onClick={() => {
                  triggerHaptic('light');
                  onChangeCineSpecialPortal('none');
                  onChangeHomeProvider?.('all');
                  if (isSeriesTab) {
                    onChangeSeriesGenre('');
                    onChangeSeriesSort('trending');
                    onResetSeriesPage();
                  } else {
                    onChangeMovieGenre('');
                    onChangeMovieSort('trending');
                    onResetMoviePage();
                  }
                }}
                className={`min-h-11 whitespace-nowrap shrink-0 py-1.5 border-b-2 transition-colors cursor-pointer ${
                  currentSort === 'trending' && currentGenre === '' && homeProvider === 'all' && cineSpecialPortal === 'none'
                    ? 'text-white border-white font-semibold'
                    : 'text-zinc-400 border-transparent hover:text-white'
                }`}
              >
                {pickLang(lang, { es: 'Inicio', ca: 'Inici', en: 'Home' })}
              </button>
              <button
                type="button"
                onClick={() => {
                  triggerHaptic('light');
                  onChangeCineSpecialPortal('none');
                  if (isSeriesTab) {
                    onChangeSeriesGenre('');
                    onChangeSeriesSort('now_playing');
                    onResetSeriesPage();
                  } else {
                    onChangeMovieGenre('');
                    onChangeMovieSort('now_playing');
                    onResetMoviePage();
                  }
                }}
                className={`min-h-11 whitespace-nowrap shrink-0 py-1.5 border-b-2 transition-colors cursor-pointer ${
                  currentSort === 'now_playing' && currentGenre === ''
                    ? 'text-white border-white font-semibold'
                    : 'text-zinc-400 border-transparent hover:text-white'
                }`}
              >
                {pickLang(lang, { es: 'Estrenos', ca: 'Estrenes', en: 'New' })}
              </button>
              <button
                type="button"
                onClick={() => {
                  triggerHaptic('light');
                  onChangeCineSpecialPortal('none');
                  if (isSeriesTab) {
                    onChangeSeriesGenre('');
                    onChangeSeriesSort('4k');
                    onResetSeriesPage();
                  } else {
                    onChangeMovieGenre('');
                    onChangeMovieSort('4k');
                    onResetMoviePage();
                  }
                }}
                className={`min-h-11 whitespace-nowrap shrink-0 py-1.5 border-b-2 transition-colors cursor-pointer ${
                  currentSort === '4k'
                    ? 'text-white border-white font-semibold'
                    : 'text-zinc-400 border-transparent hover:text-white'
                }`}
              >
                4K UHD
              </button>
              {currentGenres.slice(0, 5).map((g) => (
                <button
                  key={g.id}
                  type="button"
                  onClick={() => {
                    triggerHaptic('light');
                    onChangeCineSpecialPortal('none');
                    if (isSeriesTab) {
                      onChangeSeriesGenre(g.id);
                      onResetSeriesPage();
                    } else {
                      onChangeMovieGenre(g.id);
                      onResetMoviePage();
                    }
                  }}
                  className={`min-h-11 whitespace-nowrap shrink-0 py-1.5 border-b-2 transition-colors cursor-pointer ${
                    currentGenre === g.id
                      ? 'text-white border-white font-semibold'
                      : 'text-zinc-400 border-transparent hover:text-white'
                  }`}
                >
                  {pickLang(lang, g)}
                </button>
              ))}
            </nav>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {onOpenSurpriseMe && (
              <button
                type="button"
                onClick={() => {
                  triggerHaptic('light');
                  onOpenSurpriseMe();
                }}
                aria-label={pickLang(lang, { es: 'Sorpréndeme', ca: 'Sorprèn-me', en: 'Surprise me' })}
                className="min-h-10 min-w-10 px-3 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] text-[13px] font-medium text-zinc-200 hover:text-white inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer active:scale-95 transition-colors"
              >
                <Sparkles className="w-4 h-4 text-[#C4B5FD]" aria-hidden="true" />
                <span className="hidden lg:inline">
                  {pickLang(lang, { es: 'Aleatorio', ca: 'Aleatori', en: 'Shuffle' })}
                </span>
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                triggerHaptic('light');
                onChangeCineFiltersOpen(true);
              }}
              aria-label={pickLang(lang, { es: 'Abrir filtros', ca: 'Obrir filtres', en: 'Open filters' })}
              className={`min-h-10 px-3.5 rounded-lg text-[13px] font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer active:scale-95 transition-colors tabular-nums ${
                activeFilterCount > 0
                  ? 'bg-white text-black hover:bg-zinc-200'
                  : 'bg-white/[0.06] hover:bg-white/[0.12] text-zinc-200 hover:text-white'
              }`}
            >
              <SlidersHorizontal size={15} aria-hidden="true" />
              <span>
                {pickLang(lang, { es: 'Filtros', ca: 'Filtres', en: 'Filters' })}
              </span>
              {activeFilterCount > 0 && (
                <span className="inline-flex items-center justify-center min-w-[18px] h-[18px] px-1 rounded-full bg-black text-white text-[11px] font-bold leading-none">
                  {activeFilterCount}
                </span>
              )}
            </button>
          </div>
        </div>

        {/* Removable active filter chips */}
        {activeFilterCount > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-2 pt-1" aria-live="polite">
            <div className="flex flex-wrap items-center gap-1.5">
              {homeProvider !== 'all' && (
                <button
                  type="button"
                  onClick={() => onChangeHomeProvider?.('all')}
                  className="min-h-9 px-3 rounded-full bg-white/[0.08] hover:bg-white/[0.14] text-[13px] font-medium text-zinc-100 inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <span>{homeProvider.toUpperCase()}</span>
                  <X className="w-3.5 h-3.5 text-zinc-300" aria-hidden="true" />
                </button>
              )}
              {activeAudioCode !== 'ES' && (
                <button
                  type="button"
                  onClick={() => {
                    onChangeCineSpecialPortal('none');
                    onChangeCineCastellano(true);
                    onChangeCineAudioOverride('ES');
                    onChangeSeriesLangMode('ES');
                  }}
                  className="min-h-9 px-3 rounded-full bg-white/[0.08] hover:bg-white/[0.14] text-[13px] font-medium text-zinc-100 inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <span>{activeAudioCode === 'CAT' ? 'Català' : activeAudioCode}</span>
                  <X className="w-3.5 h-3.5 text-zinc-300" aria-hidden="true" />
                </button>
              )}
              {currentSort !== 'trending' && activeSortMeta && (
                <button
                  type="button"
                  onClick={() => {
                    if (isSeriesTab) {
                      onChangeSeriesSort('trending');
                      onResetSeriesPage();
                    } else {
                      onChangeMovieSort('trending');
                      onResetMoviePage();
                    }
                  }}
                  className="min-h-9 px-3 rounded-full bg-white/[0.08] hover:bg-white/[0.14] text-[13px] font-medium text-zinc-100 inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <span>{currentSort === '4k' ? '4K UHD' : pickLang(lang, activeSortMeta)}</span>
                  <X className="w-3.5 h-3.5 text-zinc-300" aria-hidden="true" />
                </button>
              )}
              {currentGenre !== '' && activeGenreMeta && (
                <button
                  type="button"
                  onClick={() => {
                    if (isSeriesTab) {
                      onChangeSeriesGenre('');
                      onResetSeriesPage();
                    } else {
                      onChangeMovieGenre('');
                      onResetMoviePage();
                    }
                  }}
                  className="min-h-9 px-3 rounded-full bg-white/[0.08] hover:bg-white/[0.14] text-[13px] font-medium text-zinc-100 inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <span>{pickLang(lang, activeGenreMeta)}</span>
                  <X className="w-3.5 h-3.5 text-zinc-300" aria-hidden="true" />
                </button>
              )}
            </div>
            <button
              type="button"
              onClick={() => {
                triggerHaptic('light');
                onChangeCineSpecialPortal('none');
                onChangeHomeProvider?.('all');
                onChangeCineCastellano(true);
                onChangeCineAudioOverride('ES');
                onChangeSeriesLangMode('ES');
                onChangeMovieSort('trending');
                onChangeMovieGenre('');
                onResetMoviePage();
                onChangeSeriesSort('trending');
                onChangeSeriesGenre('');
                onResetSeriesPage();
              }}
              className="min-h-11 px-3 rounded-xl text-[13px] font-medium text-[#C2C6D4] hover:text-white hover:bg-white/[0.06] inline-flex items-center gap-1 shrink-0 cursor-pointer transition-colors"
            >
              <X className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{pickLang(lang, { es: 'Limpiar todo', ca: 'Netejar tot', en: 'Clear all' })}</span>
            </button>
          </div>
        )}
      </div>

      {/* Direct URL Launch */}
      {isUrlSearch && (
        <div className="p-4 rounded-2xl bg-[#0D0D12] border border-[#9146FF]/45 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 min-w-0 text-xs text-zinc-200">
            <Link2 className="w-4 h-4 text-[#A78BFA] shrink-0" />
            <span className="font-mono break-all">
              {trimmedSearch}
            </span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                triggerHaptic('success');
                onPlayCustomUrl(trimmedSearch);
                onClearExternalSearch?.();
              }}
              className="min-h-11 px-4 rounded-2xl bg-[#9146FF] hover:bg-[#7C3AED] text-xs font-bold text-white flex items-center gap-1.5 cursor-pointer active:scale-95 transition-all"
            >
              <Play className="w-3.5 h-3.5 fill-current" />
              <span>{pickLang(lang, { es: 'Reproducir', ca: 'Reproduir', en: 'Play' })}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                triggerHaptic('medium');
                onOpenCloudBrowser(trimmedSearch);
                onClearExternalSearch?.();
              }}
              className="min-h-11 px-4 rounded-2xl bg-white/[0.07] hover:bg-white/[0.12] text-xs font-semibold text-white cursor-pointer active:scale-95 transition-all"
            >
              {t.openWebBtn}
            </button>
          </div>
        </div>
      )}

      {/* Search / Catala / Filtered Grid / Editorial Home View */}
      {showUnifiedSearch ? (
        <CineUnifiedSearchResults
          lang={lang}
          trimmedSearch={trimmedSearch}
          isSeriesTab={isSeriesTab}
          loadingHomeSearch={loadingHomeSearch}
          onRetrySearch={onRetryHomeSearch}
          homeMovieResults={homeMovieResults}
          homeSeriesResults={homeSeriesResults}
          isBookmarked={isBookmarked}
          onToggleBookmark={onToggleBookmark}
          onOpenPosterItem={openPosterItem}
          onSwitchTab={(tab) => {
            onChangeCineSpecialPortal('none');
            onChangeCineTab(tab);
          }}
          onSearchWithAi={onSearchWithAi}
          onExploreTrending={() => {
            onChangeCineSpecialPortal('none');
            onClearExternalSearch?.();
          }}
        />
      ) : cineSpecialPortal === 'catala' ? (
        <CineCatalaPortalView
          lang={lang}
          catalaItems={catalaItems}
          loadingCatala={loadingCatala}
          onExitPortal={() => onChangeCineSpecialPortal('none')}
          onOpenCatalaSeriesDetails={onOpenCatalaSeriesDetails}
        />
      ) : (isMoviesTab && (movieGenre !== '' || movieSort !== 'trending')) ||
        (isSeriesTab && (seriesGenre !== '' || seriesSort !== 'trending')) ? (
        <CineFilteredGridView
          lang={lang}
          isSeriesTab={isSeriesTab}
          currentSort={currentSort}
          backLabel={filteredBackLabel}
          items={isSeriesTab ? seriesList : movies}
          loading={isSeriesTab ? loadingSeries : loadingMovies}
          hasMore={isSeriesTab ? hasMoreSeries : hasMoreMovies}
          loadingMore={isSeriesTab ? loadingMoreSeries : loadingMoreMovies}
          isBookmarked={isBookmarked}
          onToggleBookmark={onToggleBookmark}
          onOpenPosterItem={openPosterItem}
          onNextPage={() => (isSeriesTab ? onNextSeriesPage() : onNextMoviePage())}
          onClearFilters={() => {
            onChangeMovieSort('trending');
            onChangeMovieGenre('');
            onChangeSeriesSort('trending');
            onChangeSeriesGenre('');
          }}
          onResetFilters={
            isSeriesTab
              ? () => {
                  onChangeSeriesSort('trending');
                  onChangeSeriesGenre('');
                }
              : () => {
                  onChangeMovieSort('trending');
                  onChangeMovieGenre('');
                }
          }
          onOpenFullCatalog={() => {
            onChangeMovieSort('trending');
            onChangeMovieGenre('');
            onChangeSeriesSort('trending');
            onChangeSeriesGenre('');
            onChangeCineTab('movies');
          }}
        />
      ) : (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ duration: 0.16 }}
          className="rtv-cine-editorial space-y-8 sm:space-y-10"
        >
          {homeProvider !== 'all' ? (
            <React.Suspense fallback={null}>
              <ExpandedDiscoverySection
                lang={lang}
                filterState={discoveryFilterState}
                isBookmarked={isBookmarked}
                onToggleBookmark={handleDiscoveryToggleBookmark}
                onGenresLoaded={onDiscoveryGenresLoaded}
                onSelectItem={openPosterItem}
                onClearProvider={() => onChangeHomeProvider?.('all')}
                onViewAllCollection={(mt) => {
                  onChangeCineTab(mt === 'tv' ? 'series' : 'movies');
                  if (mt === 'tv') {
                    onChangeSeriesSort('popular');
                    onResetSeriesPage();
                  } else {
                    onChangeMovieSort('popular');
                    onResetMoviePage();
                  }
                }}
              />
            </React.Suspense>
          ) : (
            <>
              {heroSlides.length > 0 ? (
                <CineHeroSpotlight
                  lang={lang}
                  isSeriesTab={isSeriesTab}
                  heroSlides={heroSlides}
                  heroSlideIndex={heroSlideIndex}
                  effectiveCineCastellano={effectiveCineCastellano}
                  cineAudioOverride={cineAudioOverride}
                  onChangeHeroSlideIndex={onChangeHeroSlideIndex}
                  onHeroHoverChange={onHeroHoverChange}
                  isBookmarked={isBookmarked}
                  onToggleBookmark={onToggleBookmark}
                  onOpenPosterItem={openPosterItem}
                  onOpenSeriesDetails={onOpenSeriesDetails}
                  onPlayMovie={onPlayMovie}
                />
              ) : (
                <CineHeroSkeleton />
              )}

              {/* Mobile quick genre strip */}
              <div className="flex md:hidden items-center gap-2 overflow-x-auto no-scrollbar -mt-1 pb-1">
                <button
                  type="button"
                  onClick={() => {
                    triggerHaptic('light');
                    if (isSeriesTab) {
                      onChangeSeriesGenre('');
                      onChangeSeriesSort('now_playing');
                      onResetSeriesPage();
                    } else {
                      onChangeMovieGenre('');
                      onChangeMovieSort('now_playing');
                      onResetMoviePage();
                    }
                  }}
                  className={`min-h-11 px-3.5 rounded-full text-[13px] font-medium whitespace-nowrap shrink-0 border transition-colors ${
                    currentSort === 'now_playing' && currentGenre === ''
                      ? 'bg-white text-[#08080a] border-white font-semibold'
                      : 'bg-white/[0.06] text-zinc-200 border-white/[0.08] hover:text-white'
                  }`}
                >
                  {pickLang(lang, { es: 'Estrenos', ca: 'Estrenes', en: 'New' })}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    triggerHaptic('light');
                    if (isSeriesTab) {
                      onChangeSeriesGenre('');
                      onChangeSeriesSort('4k');
                      onResetSeriesPage();
                    } else {
                      onChangeMovieGenre('');
                      onChangeMovieSort('4k');
                      onResetMoviePage();
                    }
                  }}
                  className={`min-h-11 px-3.5 rounded-full text-[13px] font-medium whitespace-nowrap shrink-0 border transition-colors ${
                    currentSort === '4k'
                      ? 'bg-white text-[#08080a] border-white font-semibold'
                      : 'bg-white/[0.06] text-zinc-200 border-white/[0.08] hover:text-white'
                  }`}
                >
                  4K UHD
                </button>
                {currentGenres.slice(0, 6).map((g) => (
                  <button
                    key={g.id}
                    type="button"
                    onClick={() => {
                      triggerHaptic('light');
                      if (isSeriesTab) {
                        onChangeSeriesGenre(g.id);
                        onResetSeriesPage();
                      } else {
                        onChangeMovieGenre(g.id);
                        onResetMoviePage();
                      }
                    }}
                    className={`min-h-11 px-3.5 rounded-full text-[13px] font-medium whitespace-nowrap shrink-0 border transition-colors ${
                      currentGenre === g.id
                        ? 'bg-white text-[#08080a] border-white font-semibold'
                        : 'bg-white/[0.06] text-zinc-300 border-white/[0.08] hover:text-white'
                    }`}
                  >
                    {pickLang(lang, g)}
                  </button>
                ))}
              </div>

              {/* Row 1: Trending Now */}
              {trendingRail.length > 0 ? (
                <section className="rtv-contain-rail space-y-3">
                  <div className="flex items-baseline justify-between gap-2 px-0.5">
                    <h2 className="font-display font-bold text-lg sm:text-xl text-white tracking-tight">
                      {isSeriesTab
                        ? pickLang(lang, { es: 'Series en tendencia', ca: 'Sèries en tendència', en: 'Trending series' })
                        : pickLang(lang, { es: 'Películas en tendencia', ca: 'Pel·lícules en tendència', en: 'Trending movies' })}
                    </h2>
                    <button
                      type="button"
                      onClick={() => {
                        triggerHaptic('light');
                        if (isSeriesTab) {
                          onChangeSeriesSort('popular');
                          onResetSeriesPage();
                        } else {
                          onChangeMovieSort('popular');
                          onResetMoviePage();
                        }
                      }}
                      className="min-h-9 px-1 text-xs sm:text-sm font-medium text-zinc-400 hover:text-white inline-flex items-center gap-0.5 whitespace-nowrap cursor-pointer transition-colors"
                    >
                      <span>{pickLang(lang, { es: 'Ver todo', ca: 'Veure tot', en: 'See all' })}</span>
                      <ChevronRight className="w-4 h-4" />
                    </button>
                  </div>
                  <PosterRail lang={lang} className="rtv-cine-rail scroll-snap-x flex items-stretch gap-3 sm:gap-4 overflow-x-auto no-scrollbar pb-1 min-w-0">
                    {trendingRailCards}
                  </PosterRail>
                </section>
              ) : (
                <div className="flex gap-3 sm:gap-4 overflow-hidden">
                  {Array.from({ length: 6 }).map((_, idx) => (
                    <div key={idx} className={RAIL_SKELETON_CLASS} />
                  ))}
                </div>
              )}

              {/* Row 2: Top 10 */}
              {topTenRail.length >= 5 && (
                <section className="rtv-contain-rail space-y-3">
                  <div className="flex items-baseline justify-between gap-2 px-0.5">
                    <h2 className="font-display font-bold text-lg sm:text-xl text-white tracking-tight">
                      {isSeriesTab
                        ? pickLang(lang, { es: 'Top 10 series', ca: 'Top 10 sèries', en: 'Top 10 series' })
                        : pickLang(lang, { es: 'Top 10 películas', ca: 'Top 10 pel·lícules', en: 'Top 10 movies' })}
                    </h2>
                  </div>
                  <PosterRail lang={lang} className="rtv-cine-rail scroll-snap-x flex items-stretch gap-4 sm:gap-5 overflow-x-auto no-scrollbar pb-1 min-w-0">
                    {topTenRailCards}
                  </PosterRail>
                </section>
              )}

              {/* Row 3: Latest Releases / New Seasons (SWR cached 0ms) */}
              <LatestReleasesSection
                lang={lang}
                mediaTypeFilter={isSeriesTab ? 'tv' : 'movie'}
                isBookmarked={isBookmarked}
                onToggleBookmark={onToggleBookmark}
                onSelectMovie={(m) => openPosterItem({ ...m, mediaType: 'movie' })}
                onSelectSeries={(s, sn) =>
                  s.tmdbId
                    ? onOpenSeriesDetails(s.tmdbId, sn, s)
                    : openPosterItem({ ...s, mediaType: 'tv' })
                }
                onViewAll={(kind) => {
                  onChangeCineTab(kind === 'tv' ? 'series' : 'movies');
                  if (kind === 'tv') {
                    onChangeSeriesSort('now_playing');
                    onResetSeriesPage();
                  } else {
                    onChangeMovieSort('now_playing');
                    onResetMoviePage();
                  }
                }}
              />

              {/* Row 4+: Zero-cost genre shelves from in-memory catalog */}
              {genreShelfCards.map((shelf) => (
                <section key={shelf.id} className="rtv-contain-rail space-y-3">
                  <div className="flex items-baseline justify-between gap-2 px-0.5">
                    <h2 className="font-display font-bold text-lg sm:text-xl text-white tracking-tight">
                      {shelf.title}
                    </h2>
                    <button
                      type="button"
                      onClick={() => {
                        triggerHaptic('light');
                        if (isSeriesTab) {
                          onChangeSeriesGenre(shelf.genreId);
                          onResetSeriesPage();
                        } else {
                          onChangeMovieGenre(shelf.genreId);
                          onResetMoviePage();
                        }
                      }}
                      className="min-h-9 px-1 text-xs sm:text-sm font-medium text-zinc-400 hover:text-white inline-flex items-center gap-0.5 whitespace-nowrap cursor-pointer transition-colors"
                    >
                      <span>{pickLang(lang, { es: 'Ver todo', ca: 'Veure tot', en: 'See all' })}</span>
                      <ChevronRight className="w-4 h-4" />
                    </button>
                  </div>
                  <PosterRail lang={lang} className="rtv-cine-rail scroll-snap-x flex items-stretch gap-3 sm:gap-4 overflow-x-auto no-scrollbar pb-1 min-w-0">
                    {shelf.cards}
                  </PosterRail>
                </section>
              ))}

              {/* On-demand deep exploration (never blocks initial paint or spawns background fetches) */}
              {discoveryEnabled && (
                <div className="pt-2 border-t border-white/[0.06]">
                  {!discoverOpen ? (
                    <div className="flex flex-wrap items-center justify-between gap-3 py-2">
                      <p className="text-sm text-zinc-400">
                        {pickLang(lang, {
                          es: 'Explora por director, saga, década o personaliza tus recomendaciones.',
                          ca: 'Explora per director, saga, dècada o personalitza les teves recomanacions.',
                          en: 'Browse by director, franchise, decade, or personalize recommendations.',
                        })}
                      </p>
                      <button
                        type="button"
                        onClick={() => {
                          triggerHaptic('light');
                          setDiscoverOpen(true);
                        }}
                        className="min-h-10 px-4 rounded-lg bg-white/[0.08] hover:bg-white/[0.14] text-sm font-semibold text-white inline-flex items-center gap-2 cursor-pointer transition-colors"
                      >
                        <Compass className="w-4 h-4" aria-hidden="true" />
                        <span>
                          {pickLang(lang, {
                            es: 'Explorar más y gustos',
                            ca: 'Explorar més i gustos',
                            en: 'Explore more',
                          })}
                        </span>
                      </button>
                    </div>
                  ) : (
                    <React.Suspense fallback={null}>
                      <CineDiscoverPanel
                        key={discoverKind}
                        lang={lang}
                        kind={discoverKind}
                        items={discoverPool}
                        history={discoverHistory}
                        saved={discoverSaved}
                        heroKeys={heroSlides.map((i) => keyOf(i, discoverKind))}
                        onSelect={openPosterItem}
                        onPlay={playDiscoveryItem}
                        isBookmarked={isBookmarked}
                        onToggleBookmark={onToggleBookmark}
                        onSurprise={onOpenSurpriseMe}
                        allowDeep={effectiveCineCastellano && cineSpecialPortal === 'none'}
                      />
                    </React.Suspense>
                  )}
                </div>
              )}
            </>
          )}
        </motion.div>
      )}

      {filterSheetMounted && (
        <React.Suspense fallback={null}>
          <CineFilterSheet
            lang={lang}
            isOpen={cineFiltersOpen}
            onClose={() => onChangeCineFiltersOpen(false)}
            isSeriesTab={isSeriesTab}
            effectiveCineCastellano={effectiveCineCastellano}
            cineAudioOverride={cineAudioOverride}
            cineSpecialPortal={cineSpecialPortal}
            currentSort={currentSort}
            currentGenre={currentGenre}
            onChangeCineCastellano={onChangeCineCastellano}
            onChangeCineAudioOverride={onChangeCineAudioOverride}
            onChangeSeriesLangMode={onChangeSeriesLangMode}
            onChangeCineSpecialPortal={onChangeCineSpecialPortal}
            onChangeMovieSort={onChangeMovieSort}
            onResetMoviePage={onResetMoviePage}
            onChangeMovieGenre={onChangeMovieGenre}
            onChangeSeriesSort={onChangeSeriesSort}
            onResetSeriesPage={onResetSeriesPage}
            onChangeSeriesGenre={onChangeSeriesGenre}
          />
        </React.Suspense>
      )}
    </div>
  );
};
