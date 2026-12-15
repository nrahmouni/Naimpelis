import { PosterRail } from './PosterRail';
import { CineDiscoverPanel } from './CineDiscoverPanel';
import { dailySeed, hash, keyOf, unique } from './cineDiscoverEngine';
/**
 * @module CineWorldView
 * @description World 1 (Cine) view — Flagship Movies & Series discovery with
 * SegmentedControl, ES/LAT/VOSE/EN/CAT language selector, 4K Ultra HD mode,
 * dual-scrim Cinema Hero Spotlight, unified search, and modular Filter sheet.
 */
import React, { useCallback, useMemo, useState } from 'react';
import { motion } from 'motion/react';
import { ChevronRight, Link2, Play, SlidersHorizontal, Sparkles, X } from 'lucide-react';
import type { AppLanguage, CatalaCatalogItem, CatalogMovie, WatchHistoryItem } from '../../types';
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
  const [editorialOpen,setEditorialOpen]=useState(false);
  const discoveryEnabled=typeof window==='undefined'||!new URLSearchParams(window.location.search).has('legacyCine');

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
  const discoverPool = useMemo(() => unique(isSeriesTab ? [...seriesList, ...homeShowcaseSeries] : [...movies, ...homeShowcaseMovies], discoverKind), [isSeriesTab, seriesList, homeShowcaseSeries, movies, homeShowcaseMovies, discoverKind]);
  const heroSlides = useMemo(() => unique(heroPool, discoverKind).filter(m => m.backdrop || m.poster).sort((a,b) => hash(dailySeed()+keyOf(a,discoverKind))-hash(dailySeed()+keyOf(b,discoverKind))).slice(0,6),[heroPool,discoverKind]);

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
    <div className="rtv-cine-world max-w-[1600px] mx-auto space-y-8 sm:space-y-12 pb-0">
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

              {discoveryEnabled?<CineDiscoverPanel key={discoverKind} lang={lang} kind={discoverKind} items={discoverPool} history={discoverHistory} saved={discoverSaved} heroKeys={heroSlides.map(i=>keyOf(i,discoverKind))} onSelect={openPosterItem} onPlay={playDiscoveryItem} isBookmarked={isBookmarked} onToggleBookmark={onToggleBookmark} onSurprise={onOpenSurpriseMe} allowDeep={effectiveCineCastellano && cineSpecialPortal==='none'} />:<PosterRail lang={lang} className="flex gap-3 overflow-x-auto">{discoverPool.slice(0,14).map(i=><CinePosterCard key={keyOf(i,discoverKind)} lang={lang} item={i} forcedKind={discoverKind} isBookmarked={isBookmarked(i)} onToggleBookmark={onToggleBookmark} onSelect={openPosterItem} onPlay={playDiscoveryItem} className="w-[140px] shrink-0"/>)}</PosterRail>}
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
                <details className="rounded-xl border border-white/10 p-3" onToggle={e=>setEditorialOpen(e.currentTarget.open)}><summary className="cursor-pointer text-sm font-semibold">Más colecciones editoriales</summary>
                {editorialOpen&&<React.Suspense fallback={null}>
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
                </React.Suspense>}</details>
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
