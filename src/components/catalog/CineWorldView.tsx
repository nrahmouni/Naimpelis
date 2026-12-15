import { PosterRail } from './PosterRail';
/**
 * @module CineWorldView
 * @description World 1 (Cine) view — Flagship Movies & Series discovery with
 * SegmentedControl, ES/LAT/VOSE/EN/CAT language selector, 4K Ultra HD mode,
 * dual-scrim Cinema Hero Spotlight, unified search, and modular Filter sheet.
 */
import React, { useCallback, useMemo } from 'react';
import { motion } from 'motion/react';
import { ChevronRight, Link2, Play, SlidersHorizontal, Sparkles, X } from 'lucide-react';
import type { AppLanguage, CatalaCatalogItem, CatalogMovie } from '../../types';
import type { CatalogGenreItem } from '../ExpandedDiscoverySection';
import { UI_COPY, pickLang } from '../../utils/i18n';
import { triggerHaptic } from '../../utils/haptics';
import { useBackInterceptor } from '../../lib/backInterceptor';
import { SegmentedControl } from '../ui/DesignSystem';
import { LatestReleasesSection } from '../LatestReleasesSection';
import { CinePosterCard } from './CinePosterCard';
import { CineFilterSheet } from './CineFilterSheet';
import { CineHeroSpotlight } from './CineHeroSpotlight';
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

export interface CineWorldViewProps {
  lang: AppLanguage;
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
  const heroSlides = heroPool.filter((m) => m.backdrop || m.poster).slice(0, 6);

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
    <div className="rtv-cine-world max-w-[1600px] mx-auto space-y-8 sm:space-y-12 pb-12">
      {/* Movies / series and a single advanced-filter entry point. */}
      <div className="rtv-discovery-toolbar rtv-cine-toolbar space-y-3">
        <div className="flex items-center justify-between gap-2">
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

          <div className="flex items-center gap-2 shrink-0">
            {onOpenSurpriseMe && (
              <button
                type="button"
                onClick={() => {
                  triggerHaptic('light');
                  onOpenSurpriseMe();
                }}
                className="min-h-11 px-3.5 rounded-xl bg-[#141418] hover:bg-[#1C1C22] text-[13px] font-semibold text-zinc-200 hover:text-white inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer active:scale-95 transition-colors"
              >
                <Sparkles className="w-4 h-4 text-[#C4B5FD]" aria-hidden="true" />
                <span className="hidden sm:inline">
                  {pickLang(lang, { es: 'Sorpréndeme', ca: 'Sorprèn-me', en: 'Surprise me' })}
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
              className={`min-h-11 px-3.5 rounded-xl text-[13px] font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer active:scale-95 transition-colors tabular-nums ${
                activeFilterCount > 0
                  ? 'bg-white text-black hover:bg-zinc-200'
                  : 'bg-[#141418] hover:bg-[#1C1C22] text-zinc-200 hover:text-white'
              }`}
            >
              <SlidersHorizontal size={16} aria-hidden="true" />
              <span>
                {pickLang(lang, { es: 'Filtros', ca: 'Filtres', en: 'Filters' })}
              </span>
              {activeFilterCount > 0 && (
                <span className="inline-flex items-center justify-center min-w-[20px] h-[20px] px-1.5 rounded-full bg-black text-white text-xs font-bold leading-none">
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
        />
      ) : (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ duration: 0.2 }}
          className="rtv-cine-editorial space-y-7"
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

              {/* TRENDING RAIL */}
              <motion.section
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.25, delay: 0.05 }}
                className="space-y-3"
              >
                <div className="flex items-baseline justify-between gap-2 px-0.5">
                  <h3 className="font-display font-bold text-xl sm:text-2xl text-white tracking-tight">
                    {pickLang(lang, {
                      es: 'En tendencia',
                      ca: 'En tendència',
                      en: 'Trending',
                    })}
                  </h3>
                  <button
                    type="button"
                    onClick={() => {
                      if (isSeriesTab) {
                        onChangeSeriesSort('popular');
                        onResetSeriesPage();
                      } else {
                        onChangeMovieSort('popular');
                        onResetMoviePage();
                      }
                    }}
                    className="min-h-10 px-1.5 text-xs sm:text-sm font-semibold text-[#A8ACB9] hover:text-white inline-flex items-center gap-0.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
                  >
                    <span>{pickLang(lang, { es: 'Ver todo', ca: 'Veure tot', en: 'See all' })}</span>
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>
                <PosterRail lang={lang} className="rtv-cine-rail scroll-snap-x flex items-stretch gap-3 sm:gap-4 overflow-x-auto custom-scrollbar pb-2">
                  {(() => {
                    const sourceList = isSeriesTab
                      ? seriesList.length > 0
                        ? seriesList
                        : homeShowcaseSeries
                      : movies.length > 0
                        ? movies
                        : homeShowcaseMovies;
                    const visibleItems = sourceList
                      .filter((item) => item.id !== heroSlides[0]?.id)
                      .slice(0, 14);
                    const isRailLoading = isSeriesTab ? loadingSeries : loadingMovies;

                    if (visibleItems.length > 0) {
                      return visibleItems.map((item) => (
                        <CinePosterCard
                          lang={lang}
                          key={item.id}
                          item={item}
                          forcedKind={isSeriesTab ? 'tv' : 'movie'}
                          isBookmarked={isBookmarked(item)}
                          onToggleBookmark={onToggleBookmark}
                          onSelect={openPosterItem}
                          className="scroll-snap-item w-[140px] sm:w-[168px] lg:w-[184px] shrink-0"
                        />
                      ));
                    }

                    if (isRailLoading) {
                      return Array.from({ length: 6 }).map((_, idx) => (
                        <div
                          key={`trend-sk-${idx}`}
                          aria-hidden="true"
                          className="scroll-snap-item w-[140px] sm:w-[168px] lg:w-[184px] shrink-0 space-y-2"
                        >
                          <div className="aspect-[2/3] w-full rounded-2xl bg-[#111116] border border-white/[0.06] skeleton-shimmer" />
                          <div className="h-3.5 w-3/4 rounded bg-[#14141A] skeleton-shimmer" />
                        </div>
                      ));
                    }

                    return (
                      <div className="w-full py-6 px-4 rounded-2xl bg-[#0D0D12] border border-white/[0.08] flex flex-col sm:flex-row items-center justify-between gap-3">
                        <p className="text-xs sm:text-sm text-zinc-300">
                          {pickLang(lang, {
                            es: isSeriesTab
                              ? 'Actualizando series en tendencia...'
                              : 'Actualizando películas en tendencia...',
                            ca: isSeriesTab
                              ? 'Actualitzant sèries en tendència...'
                              : 'Actualitzant pel·lícules en tendència...',
                            en: isSeriesTab
                              ? 'Refreshing trending series...'
                              : 'Refreshing trending movies...',
                          })}
                        </p>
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
                          className="min-h-10 px-4 rounded-xl bg-white hover:bg-zinc-200 text-xs font-bold text-black cursor-pointer shrink-0"
                        >
                          {pickLang(lang, { es: 'Ver populares', ca: 'Veure populars', en: 'Browse popular' })}
                        </button>
                      </div>
                    );
                  })()}
                </PosterRail>
              </motion.section>

              <motion.div
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.25, delay: 0.1 }}
              >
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
                      onChangeSeriesSort('new');
                      onResetSeriesPage();
                    } else {
                      onChangeMovieSort('new');
                      onResetMoviePage();
                    }
                  }}
                />
              </motion.div>

              <motion.div
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.25, delay: 0.15 }}
              >
                <React.Suspense fallback={null}>
                  <ExpandedDiscoverySection
                    lang={lang}
                    filterState={discoveryFilterState}
                    isBookmarked={isBookmarked}
                    onToggleBookmark={handleDiscoveryToggleBookmark}
                    onGenresLoaded={onDiscoveryGenresLoaded}
                    onSelectItem={openPosterItem}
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
              </motion.div>
            </>
          )}
        </motion.div>
      )}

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
    </div>
  );
};
