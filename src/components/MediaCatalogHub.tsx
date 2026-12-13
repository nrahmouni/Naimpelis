/**
 * @module MediaCatalogHub
 * @description Orchestrator for RiffanTV catalog worlds (Cine, Fútbol, TV en Directo,
 * and YouTube) plus movie/series/Català/EPG detail & episode-picker modals.
 * Individual views and hooks live under `src/components/catalog/`.
 */
import React, { useCallback, useRef, useState } from 'react';
import { Bookmark, Film, Play, Trash2, Tv } from 'lucide-react';
import type {
  AppLanguage,
  CatalaEpisodeItem,
  CatalaSeriesDetails,
  CatalogMovie,
  FavoriteChannelItem,
  MultiScreenSourceInput,
  Participant,
  RoomQueueItem,
  SpanishTdtChannel,
  SportsMatch,
  TvEpisodeItem,
  TvSeriesDetails,
  WatchHistoryItem,
  YouTubeSearchItem,
} from '../types';
import { pickLang } from '../utils/i18n';
import { triggerHaptic } from '../utils/haptics';
import { usePullToRefresh } from '../lib/viewTransition';
import { isSameCatalogItem } from '../utils/storage';
import { useAppStore, type PlaybackReturnContext } from '../store/useAppStore';
import {
  normalizeCatalogPillar,
  TV_FILTER_GROUPS,
  type CatalogPillar,
  type CatalogSection,
  type TvFilterGroup,
} from './catalog/catalogConstants';
import { CineWorldView } from './catalog/CineWorldView';
import { CinePosterCard } from './catalog/CinePosterCard';
import { EmptyStateCard } from './ui/DesignSystem';
import { PosterImage } from './ui/PosterImage';
import { useVodCatalogState } from './catalog/useVodCatalogState';
import { useLiveTvAndSportsCatalog } from './catalog/useLiveTvAndSportsCatalog';
import { RiffanLoaderR } from './ui/RiffanIcons';
import { lazyWithRetry } from '../utils/lazyWithRetry';

const LiveTvWorldView = lazyWithRetry(() =>
  import('./catalog/LiveTvWorldView').then((m) => ({ default: m.LiveTvWorldView }))
);
const FootballWorldView = lazyWithRetry(() =>
  import('./catalog/FootballWorldView').then((m) => ({ default: m.FootballWorldView }))
);

const CatalaEpisodePickerModal = lazyWithRetry(() =>
  import('./catalog/CatalaEpisodePickerModal').then((m) => ({ default: m.CatalaEpisodePickerModal }))
);
const EpgChannelModal = lazyWithRetry(() =>
  import('./catalog/EpgChannelModal').then((m) => ({ default: m.EpgChannelModal }))
);
const YouTubeWorldView = lazyWithRetry(() =>
  import('./catalog/YouTubeWorldView').then((m) => ({ default: m.YouTubeWorldView }))
);

export { normalizeCatalogPillar, TV_FILTER_GROUPS };
export type { CatalogSection, CatalogPillar, TvFilterGroup };

interface MediaCatalogHubProps {
  activeSection: CatalogSection;
  onChangeSection: (section: CatalogSection) => void;
  lang: AppLanguage;
  userName: string;
  activeVideoRawUrl: string;
  activeMultiUrls?: string[];
  loadingItemId: string | null;
  roomQueue: RoomQueueItem[];
  watchHistory: WatchHistoryItem[];
  watchlist: CatalogMovie[];
  favoriteChannels: FavoriteChannelItem[];
  onToggleCatalogFavorite: (item: CatalogMovie) => void;
  onToggleChannelFavorite: (entry: Omit<FavoriteChannelItem, 'addedAt'>) => void;
  onPlayFavoriteChannel: (channel: FavoriteChannelItem) => void;
  onPlayMovie: (
    movie: CatalogMovie,
    preferLang: string,
    opts?: number | { startAtSec?: number; forceSpanish?: boolean }
  ) => void;
  onPlaySeriesEpisode: (
    series: TvSeriesDetails,
    episode: TvEpisodeItem,
    preferLang: string,
    opts?: number | { startAtSec?: number; forceSpanish?: boolean }
  ) => void;
  onPlayCatalaEpisode: (series: CatalaSeriesDetails, episode: CatalaEpisodeItem) => void;
  onReplayHistoryItem: (item: WatchHistoryItem, forceRestart?: boolean) => void;
  onRemoveHistoryItem: (id: string) => void;
  onClearHistory: () => void;
  onPlaySportsMatch: (match: SportsMatch, channelIndex: number) => void;
  onPlayTdtChannel: (
    channel: SpanishTdtChannel,
    signalIndex?: number,
    liveProgramHint?: string
  ) => void;
  onPlayYouTubeVideo: (item: YouTubeSearchItem) => void;
  onPlayCustomUrl: (url: string) => void;
  onOpenCloudBrowser: (url: string) => void;
  onAddToQueue: (item: Omit<RoomQueueItem, 'id' | 'addedBy'>) => void;
  onRemoveFromQueue: (itemId: string) => void;
  onPlayQueueItem: (item: RoomQueueItem) => void;
  onStartPollFromQueue?: () => void;
  onPlaySecondaryChannel?: (opts: MultiScreenSourceInput) => void;
  hasConnectedSmartTv?: boolean;
  activeMediaTitle?: string;
  onCreateNewRoom?: (customRoomName?: string) => void;
  showWatchlistOnly?: boolean;
  onWatchlistOnlyChange?: (val: boolean) => void;
  currentUser?: Participant;
  participants?: Participant[];
  onSearchWithAi?: (query: string, mediaType?: 'all' | 'movie' | 'tv') => void;
  onOpenSurpriseMe?: () => void;
  worldMode?: 'cine' | 'futbol' | 'tv' | 'youtube';
  externalSearchQuery?: string;
  onExternalSearchChange?: (val: string) => void;
  cineTab?: 'movies' | 'series';
  onCineTabChange?: (tab: 'movies' | 'series') => void;
  cineCastellano?: boolean;
  onCineCastellanoChange?: (enabled: boolean) => void;
  futbolTab?: 'matches' | 'channels';
  onFutbolTabChange?: (tab: 'matches' | 'channels') => void;
  sessionMode?: 'solo' | 'party';
  roomId?: string;
}

export const MediaCatalogHub: React.FC<MediaCatalogHubProps> = ({
  activeSection,
  lang,
  activeVideoRawUrl,
  activeMultiUrls = [],
  loadingItemId,
  watchHistory,
  watchlist,
  favoriteChannels,
  onToggleCatalogFavorite,
  onToggleChannelFavorite,
  onPlayFavoriteChannel,
  onPlayMovie,
  onPlayCatalaEpisode,
  onReplayHistoryItem,
  onRemoveHistoryItem,
  onClearHistory,
  onPlaySportsMatch,
  onPlayTdtChannel,
  onPlayYouTubeVideo,
  onPlayCustomUrl,
  onOpenCloudBrowser,
  onAddToQueue,
  onPlaySecondaryChannel,
  showWatchlistOnly: controlledWatchlistOnly,
  onWatchlistOnlyChange,
  onSearchWithAi,
  onOpenSurpriseMe,
  worldMode,
  externalSearchQuery,
  onExternalSearchChange,
  cineTab: controlledCineTab,
  onCineTabChange,
  cineCastellano: controlledCineCastellano,
  onCineCastellanoChange,
  futbolTab: controlledFutbolTab,
  onFutbolTabChange,
  sessionMode = 'party',
  roomId,
}) => {
  const shareRoomId = sessionMode !== 'solo' && roomId ? roomId : undefined;
  const [internalWatchlistOnly, setInternalWatchlistOnly] = useState(false);
  const showWatchlistOnly =
    controlledWatchlistOnly !== undefined ? controlledWatchlistOnly : internalWatchlistOnly;
  const showWatchlistOnlyRef = useRef(showWatchlistOnly);
  showWatchlistOnlyRef.current = showWatchlistOnly;
  const setShowWatchlistOnly = useCallback(
    (valOrUpdater: boolean | ((prev: boolean) => boolean)) => {
      const nextVal =
        typeof valOrUpdater === 'function' ? valOrUpdater(showWatchlistOnlyRef.current) : valOrUpdater;
      if (nextVal === showWatchlistOnlyRef.current) return;
      if (controlledWatchlistOnly === undefined) {
        setInternalWatchlistOnly(nextVal);
      }
      onWatchlistOnlyChange?.(nextVal);
    },
    [controlledWatchlistOnly, onWatchlistOnlyChange]
  );

  const [internalCineTab, setInternalCineTab] = useState<'movies' | 'series'>('movies');
  const effectiveCineTab: 'movies' | 'series' = controlledCineTab ?? internalCineTab;
  const setEffectiveCineTab = useCallback(
    (tab: 'movies' | 'series') => {
      setInternalCineTab((prev) => (prev === tab ? prev : tab));
      onCineTabChange?.(tab);
    },
    [onCineTabChange]
  );

  const [internalCineCastellano, setInternalCineCastellano] = useState(true);
  const effectiveCineCastellano = controlledCineCastellano ?? internalCineCastellano;
  const setEffectiveCineCastellano = useCallback(
    (enabled: boolean) => {
      setInternalCineCastellano((prev) => (prev === enabled ? prev : enabled));
      onCineCastellanoChange?.(enabled);
    },
    [onCineCastellanoChange]
  );

  const [internalFutbolTab, setInternalFutbolTab] = useState<'matches' | 'channels'>('matches');
  const effectiveFutbolTab = controlledFutbolTab ?? internalFutbolTab;
  const setEffectiveFutbolTab = useCallback(
    (tab: 'matches' | 'channels') => {
      setInternalFutbolTab((prev) => (prev === tab ? prev : tab));
      onFutbolTabChange?.(tab);
    },
    [onFutbolTabChange]
  );

  const vod = useVodCatalogState({
    lang,
    worldMode,
    activeSection,
    showWatchlistOnly,
    effectiveCineTab,
    effectiveCineCastellano,
    externalSearchQuery,
  });

  const resetWatchlistOnly = useCallback(() => {
    setShowWatchlistOnly(false);
  }, [setShowWatchlistOnly]);

  const liveTv = useLiveTvAndSportsCatalog({
    lang,
    worldMode,
    activeSection,
    externalSearchQuery,
    favoriteChannels,
    onResetWatchlistOnly: resetWatchlistOnly,
  });

  const captureOriginContext = useCallback(
    (extra?: Partial<PlaybackReturnContext>) => {
      const store = useAppStore.getState();
      const prev = store.playbackReturnContext;
      store.setPlaybackReturnContext({
        world:
          store.activeWorld !== 'entry'
            ? store.activeWorld
            : worldMode || store.activeWorld,
        cineTab: effectiveCineTab,
        cineSpecialPortal: vod.cineSpecialPortal,
        futbolTab: effectiveFutbolTab,
        searchQuery: externalSearchQuery ?? '',
        homeSearchQuery: store.homeSearchQuery,
        homeSearchCategory: store.homeSearchCategory,
        scrollTopMain: prev?.scrollTopMain,
        scrollTopCatalog: prev?.scrollTopCatalog,
        ...extra,
      });
    },
    [worldMode, effectiveCineTab, vod.cineSpecialPortal, effectiveFutbolTab, externalSearchQuery]
  );

  const handleToggleBookmark = useCallback(
    (item: CatalogMovie, e: React.MouseEvent) => {
      e.stopPropagation();
      triggerHaptic('light');
      onToggleCatalogFavorite(item);
    },
    [onToggleCatalogFavorite]
  );

  const isBookmarked = useCallback(
    (item: CatalogMovie) => watchlist.some((x) => isSameCatalogItem(x, item)),
    [watchlist]
  );

  const handleDiscoveryGenresLoaded = useCallback(() => {}, []);

  const handleClearExternalSearch = useCallback(() => {
    onExternalSearchChange?.('');
  }, [onExternalSearchChange]);

  const handleResetMoviePage = useCallback(() => {
    vod.setMoviePage(1);
  }, [vod.setMoviePage]);
  const handleNextMoviePage = useCallback(() => {
    vod.setMoviePage((p) => p + 1);
  }, [vod.setMoviePage]);
  const handleResetSeriesPage = useCallback(() => {
    vod.setSeriesPage(1);
  }, [vod.setSeriesPage]);
  const handleNextSeriesPage = useCallback(() => {
    vod.setSeriesPage((p) => p + 1);
  }, [vod.setSeriesPage]);

  const handleOpenPreviewItem = useCallback(
    (item: CatalogMovie) => {
      const store = useAppStore.getState();
      const resolvedKind =
        item.mediaType === 'tv' ||
        (effectiveCineTab === 'series' && item.mediaType !== 'movie')
          ? 'tv'
          : 'movie';
      if (resolvedKind === 'tv') {
        const tmdbId = Number(
          item.tmdbId || String(item.id || '').replace(/[^\d]/g, '') || 0
        );
        if (tmdbId > 0) {
          store.setRequestedMovieModal(null);
          store.setRequestedSeriesModal({
            series: { ...item, tmdbId, mediaType: 'tv' },
            season: item.seasonNumber || 1,
          });
          return;
        }
        if (item.xtreamProviderId && item.xtreamSeriesId) {
          store.setRequestedMovieModal(null);
          store.setRequestedSeriesModal(null);
          store.setRequestedProviderSeriesModal({
            id: item.id,
            seriesId: item.xtreamSeriesId,
            providerId: item.xtreamProviderId,
            name: item.title,
            providerName: item.platform || 'Servidor VIP',
            categoryId: '',
            categoryName: item.genres?.[0] || 'Series',
            poster: item.poster,
            rating: item.rating,
            year: item.year,
            plot: item.overview,
          });
          return;
        }
      }
      store.setRequestedSeriesModal(null);
      store.setRequestedMovieModal(item);
    },
    [effectiveCineTab]
  );

  const handleOpenSeriesDetails = useCallback(
    (tmdbId: number, seasonNum: number, seed?: CatalogMovie) => {
      const store = useAppStore.getState();
      store.setRequestedMovieModal(null);
      store.setRequestedSeriesModal({
        series: seed
          ? { ...seed, tmdbId, mediaType: 'tv' }
          : {
              id: `tv-${tmdbId}`,
              tmdbId,
              mediaType: 'tv',
              title: '',
              poster: '',
              backdrop: '',
              year: '',
              rating: '',
              overview: '',
              languages: [],
            },
        season: seasonNum || 1,
      });
    },
    []
  );

  const activePillar = normalizeCatalogPillar(activeSection, showWatchlistOnly);

  const futbolPull = usePullToRefresh(async () => {
    await liveTv.fetchTdtCatalog();
  }, worldMode === 'futbol');

  const tvPull = usePullToRefresh(async () => {
    await Promise.all([liveTv.fetchTdtCatalog(), liveTv.fetchLiveEpg(true)]);
  }, worldMode === 'tv');

  return (
    <div
      className="@container w-full min-w-0 max-w-full space-y-4 pb-24 sm:pb-8"
      data-pillar={activePillar}
    >
      {vod.selectedCatalaSeries && (
        <React.Suspense fallback={null}>
          <CatalaEpisodePickerModal
            lang={lang}
            selectedSeries={vod.selectedCatalaSeries}
            loadingEpisodes={vod.loadingCatalaEpisodes}
            onClose={() => {
              vod.setSelectedCatalaSeries(null);
              useAppStore.getState().setRequestedCatalaModal(null);
            }}
            onSelectSeason={vod.openCatalaSeriesDetails}
            onPlayEpisode={(catSeries, catEp) => {
              captureOriginContext({
                catalaModal: {
                  series: catSeries,
                  season: catSeries.activeSeason,
                },
              });
              useAppStore.getState().setRequestedCatalaModal(null);
              onPlayCatalaEpisode(catSeries, catEp);
            }}
            onAddToQueue={onAddToQueue}
          />
        </React.Suspense>
      )}

      {/* WORLD 1: CINE */}
      {(worldMode === 'cine' || (!worldMode && activeSection === 'home')) && !showWatchlistOnly && (
        <CineWorldView
          lang={lang}
          effectiveCineTab={effectiveCineTab}
          onChangeCineTab={setEffectiveCineTab}
          effectiveCineCastellano={effectiveCineCastellano}
          onChangeCineCastellano={setEffectiveCineCastellano}
          cineAudioOverride={vod.cineAudioOverride}
          onChangeCineAudioOverride={vod.setCineAudioOverride}
          onChangeSeriesLangMode={vod.setSeriesLangMode}
          cineSpecialPortal={vod.cineSpecialPortal}
          onChangeCineSpecialPortal={vod.setCineSpecialPortal}
          cineFiltersOpen={vod.cineFiltersOpen}
          onChangeCineFiltersOpen={vod.setCineFiltersOpen}
          externalSearchQuery={externalSearchQuery}
          homeQuery={vod.homeQuery}
          onClearExternalSearch={onExternalSearchChange ? handleClearExternalSearch : undefined}
          homeShowcaseMovies={vod.homeShowcaseMovies}
          homeShowcaseSeries={vod.homeShowcaseSeries}
          movies={vod.movies}
          seriesList={vod.seriesList}
          movieSort={vod.movieSort}
          onChangeMovieSort={vod.setMovieSort}
          movieGenre={vod.movieGenre}
          onChangeMovieGenre={vod.setMovieGenre}
          onResetMoviePage={handleResetMoviePage}
          onNextMoviePage={handleNextMoviePage}
          hasMoreMovies={vod.hasMoreMovies}
          loadingMovies={vod.loadingMovies}
          loadingMoreMovies={vod.loadingMoreMovies}
          seriesSort={vod.seriesSort}
          onChangeSeriesSort={vod.setSeriesSort}
          seriesGenre={vod.seriesGenre}
          onChangeSeriesGenre={vod.setSeriesGenre}
          onResetSeriesPage={handleResetSeriesPage}
          onNextSeriesPage={handleNextSeriesPage}
          hasMoreSeries={vod.hasMoreSeries}
          loadingSeries={vod.loadingSeries}
          loadingMoreSeries={vod.loadingMoreSeries}
          loadingHomeSearch={vod.loadingHomeSearch}
          homeMovieResults={vod.homeMovieResults}
          homeSeriesResults={vod.homeSeriesResults}
          catalaItems={vod.catalaItems}
          loadingCatala={vod.loadingCatala}
          heroSlideIndex={vod.heroSlideIndex}
          onChangeHeroSlideIndex={vod.setHeroSlideIndex}
          onHeroHoverChange={vod.setIsHeroHovered}
          homeGenreId={vod.homeGenreId}
          homeProvider={vod.homeProvider}
          onChangeHomeProvider={vod.setHomeProvider}
          homeSortBy={vod.homeSortBy}
          onDiscoveryGenresLoaded={handleDiscoveryGenresLoaded}
          isBookmarked={isBookmarked}
          onToggleBookmark={handleToggleBookmark}
          onOpenPreviewItem={handleOpenPreviewItem}
          onOpenSeriesDetails={handleOpenSeriesDetails}
          onOpenCatalaSeriesDetails={vod.openCatalaSeriesDetails}
          onPlayMovie={onPlayMovie}
          onPlayCustomUrl={onPlayCustomUrl}
          onOpenCloudBrowser={onOpenCloudBrowser}
          onSearchWithAi={onSearchWithAi}
          onOpenSurpriseMe={onOpenSurpriseMe}
        />
      )}

      {/* MI LISTA (CLIPBOX UNIFIED HUB: Guardados + Canales favoritos + Seguir viendo) */}
      {(worldMode === 'cine' || (!worldMode && activeSection === 'home')) && showWatchlistOnly && (
        <section className="space-y-8 animate-fade-in">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-10 h-10 rounded-xl bg-[#9146FF]/15 border border-[#9146FF]/40 flex items-center justify-center text-[#A78BFA] shrink-0">
                <Bookmark className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <h1 className="font-display font-extrabold text-xl sm:text-2xl text-white tracking-tight">
                  {pickLang(lang, { es: 'Mi lista', ca: 'La meva llista', en: 'My List' })}
                </h1>
                <p className="text-xs text-zinc-400 tabular-nums">
                  {watchlist.length}{' '}
                  {pickLang(lang, { es: 'títulos', ca: 'títols', en: 'titles' })} ·{' '}
                  {favoriteChannels.length}{' '}
                  {pickLang(lang, { es: 'canales', ca: 'canals', en: 'channels' })} ·{' '}
                  {watchHistory.length}{' '}
                  {pickLang(lang, { es: 'vistos', ca: 'vistos', en: 'history' })}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                triggerHaptic('light');
                setShowWatchlistOnly(false);
              }}
              className="rtv-cta-primary min-h-[44px] px-4 rounded-xl text-xs font-extrabold inline-flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer active:scale-95 transition-all"
            >
              <Film className="w-4 h-4 shrink-0" />
              <span>
                {pickLang(lang, {
                  es: 'Explorar catálogo',
                  ca: 'Explorar catàleg',
                  en: 'Browse catalog',
                })}
              </span>
            </button>
          </div>

          {/* 1. Saved Movies & Series */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="font-display font-bold text-base sm:text-lg text-white">
                {pickLang(lang, {
                  es: 'Películas y series guardadas',
                  ca: 'Pel·lícules i sèries desades',
                  en: 'Saved movies & series',
                })}
              </h2>
              <span className="text-xs font-mono text-zinc-400 tabular-nums">
                {watchlist.length}
              </span>
            </div>

            {watchlist.length > 0 ? (
              <div className="grid grid-cols-2 xs:grid-cols-3 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6 xl:grid-cols-7 gap-3 sm:gap-4">
                {watchlist.map((item) => (
                  <CinePosterCard
                    lang={lang}
                    key={`${item.mediaType || 'vod'}-${item.id}`}
                    item={item}
                    isBookmarked={isBookmarked(item)}
                    onSelect={handleOpenPreviewItem}
                    onToggleBookmark={handleToggleBookmark}
                  />
                ))}
              </div>
            ) : (
              <EmptyStateCard
                icon={<Bookmark className="w-6 h-6 text-[#A78BFA]" />}
                title={pickLang(lang, {
                  es: 'Tu lista está vacía',
                  ca: 'La teva llista és buida',
                  en: 'Your list is empty',
                })}
                description={pickLang(lang, {
                  es: 'Guarda películas y series desde cualquier ficha para verlas cuando quieras.',
                  ca: 'Desa pel·lícules i sèries des de qualsevol fitxa per veure-les quan vulguis.',
                  en: 'Save movies and series from any title page to watch anytime.',
                })}
                actionLabel={pickLang(lang, {
                  es: 'Explorar películas',
                  ca: 'Explorar pel·lícules',
                  en: 'Explore movies',
                })}
                onAction={() => {
                  triggerHaptic('light');
                  setShowWatchlistOnly(false);
                }}
              />
            )}
          </div>

          {/* 2. Canales favoritos */}
          {favoriteChannels.length > 0 && (
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="font-display font-bold text-base sm:text-lg text-white">
                  {pickLang(lang, {
                    es: 'Canales favoritos',
                    ca: 'Canals favorits',
                    en: 'Favorite channels',
                  })}
                </h2>
                <span className="text-xs font-mono text-zinc-400 tabular-nums">
                  {favoriteChannels.length}
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3">
                {favoriteChannels.map((ch) => (
                  <div
                    key={ch.favId}
                    className="group flex items-center gap-3 p-3 rounded-2xl bg-[#0D0D12] border border-white/[0.08] hover:border-[#9146FF]/55 transition-all"
                  >
                    <button
                      type="button"
                      onClick={() => {
                        triggerHaptic('light');
                        onPlayFavoriteChannel(ch);
                      }}
                      className="flex-1 min-w-0 flex items-center gap-3 text-left cursor-pointer"
                    >
                      <div className="w-12 h-12 rounded-xl bg-black/70 border border-white/[0.08] overflow-hidden flex items-center justify-center shrink-0">
                        {ch.poster ? (
                          <img
                            src={ch.poster}
                            alt={ch.title}
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-contain p-1"
                          />
                        ) : (
                          <Tv className="w-5 h-5 text-[#A78BFA]" />
                        )}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="text-sm font-bold text-white truncate group-hover:text-[#A78BFA] transition-colors">
                          {ch.title}
                        </div>
                        <div className="text-[11px] text-zinc-400 truncate">
                          {ch.channelLabel || ch.competition}
                        </div>
                      </div>
                      <span className="w-8 h-8 rounded-full bg-[#9146FF] text-white shadow-[0_4px_14px_rgba(145,70,255,0.45)] flex items-center justify-center shrink-0">
                        <Play className="w-3.5 h-3.5 fill-current ml-0.5" />
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        triggerHaptic('light');
                        onToggleChannelFavorite({
                          favId: ch.favId,
                          title: ch.title,
                          channelLabel: ch.channelLabel,
                          channelUrl: ch.channelUrl,
                          competition: ch.competition,
                          sport: ch.sport,
                          poster: ch.poster,
                        });
                      }}
                      aria-label={pickLang(lang, {
                        es: 'Quitar canal favorito',
                        ca: 'Treure canal favorit',
                        en: 'Remove favorite channel',
                      })}
                      className="min-w-[40px] min-h-[40px] rounded-xl bg-white/[0.04] hover:bg-[#9146FF]/20 text-zinc-400 hover:text-[#A78BFA] flex items-center justify-center cursor-pointer shrink-0 transition-colors"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* 3. Seguir viendo */}
          {watchHistory.length > 0 && (
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-display font-bold text-base sm:text-lg text-white">
                  {pickLang(lang, {
                    es: 'Seguir viendo',
                    ca: 'Continuar veient',
                    en: 'Continue watching',
                  })}
                </h2>
                <button
                  type="button"
                  onClick={() => {
                    triggerHaptic('medium');
                    onClearHistory();
                  }}
                  className="min-h-[36px] px-3 rounded-xl bg-white/[0.05] hover:bg-[#9146FF]/20 border border-white/[0.08] text-[11px] font-bold text-zinc-300 hover:text-white inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>
                    {pickLang(lang, {
                      es: 'Borrar historial',
                      ca: 'Esborrar historial',
                      en: 'Clear history',
                    })}
                  </span>
                </button>
              </div>

              <div className="grid grid-cols-1 xs:grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3 sm:gap-4">
                {watchHistory.slice(0, 16).map((item) => {
                  const pct =
                    item.durationSec && item.durationSec > 0 && item.resumeTimeSec
                      ? Math.min(98, Math.max(4, Math.round((item.resumeTimeSec / item.durationSec) * 100)))
                      : 0;
                  return (
                    <div
                      key={item.id}
                      className="group relative rounded-2xl overflow-hidden bg-[#0D0D12] border border-white/[0.08] hover:border-[#9146FF]/60 transition-all"
                    >
                      <button
                        type="button"
                        onClick={() => {
                          triggerHaptic('light');
                          onReplayHistoryItem(item, false);
                        }}
                        className="w-full text-left block cursor-pointer"
                      >
                        <div className="relative aspect-video w-full overflow-hidden bg-black">
                          <PosterImage
                            src={item.backdrop || item.poster}
                            alt={item.title}
                            aspect="video"
                            fallbackTitle={item.title}
                          />
                          <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/85 via-black/15 to-transparent" />
                          <span className="pointer-events-none absolute inset-0 flex items-center justify-center">
                            <span className="w-10 h-10 rounded-full bg-[#9146FF] text-white shadow-[0_6px_18px_rgba(145,70,255,0.5)] flex items-center justify-center group-hover:scale-105 transition-transform">
                              <Play className="w-4 h-4 fill-current ml-0.5" />
                            </span>
                          </span>
                          {pct > 0 && (
                            <div className="absolute bottom-0 inset-x-0 h-1 bg-white/20">
                              <div
                                className="h-full bg-[#9146FF]"
                                style={{ width: `${pct}%` }}
                              />
                            </div>
                          )}
                        </div>
                        <div className="p-2.5 pr-11">
                          <div className="text-xs font-bold text-white truncate">
                            {item.title}
                          </div>
                          <div className="text-[11px] text-zinc-400 truncate mt-0.5">
                            {item.mediaType === 'tv' && item.season && item.episode
                              ? `T${item.season} · E${item.episode}${item.episodeTitle ? ` — ${item.episodeTitle}` : ''}`
                              : item.subtitle || item.year || 'VOD'}
                          </div>
                        </div>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          triggerHaptic('light');
                          onRemoveHistoryItem(item.id);
                        }}
                        aria-label={pickLang(lang, {
                          es: 'Eliminar del historial',
                          ca: 'Eliminar de l’historial',
                          en: 'Remove from history',
                        })}
                        className="absolute bottom-2 right-2 w-8 h-8 rounded-lg bg-white/[0.06] hover:bg-[#9146FF]/25 text-zinc-400 hover:text-white flex items-center justify-center cursor-pointer transition-colors"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </section>
      )}

      {/* WORLD 2: FÚTBOL */}
      {(worldMode === 'futbol' || (!worldMode && activeSection === 'sports')) && (
        <React.Suspense
          fallback={
            <div className="py-12 flex items-center justify-center">
              <RiffanLoaderR size={36} />
            </div>
          }
        >
          <FootballWorldView
            lang={lang}
            shareRoomId={shareRoomId}
            pull={futbolPull}
            effectiveFutbolTab={effectiveFutbolTab}
            setEffectiveFutbolTab={setEffectiveFutbolTab}
            futbolFiltersOpen={liveTv.futbolFiltersOpen}
            setFutbolFiltersOpen={liveTv.setFutbolFiltersOpen}
            futbolLeagueFilter={liveTv.futbolLeagueFilter}
            setFutbolLeagueFilter={liveTv.setFutbolLeagueFilter}
            futbolLangFilter={liveTv.futbolLangFilter}
            setFutbolLangFilter={liveTv.setFutbolLangFilter}
            footballLiveBrand={liveTv.footballLiveBrand}
            setFootballLiveBrand={liveTv.setFootballLiveBrand}
            sportsSearch={liveTv.sportsSearch}
            setSportsSearch={liveTv.setSportsSearch}
            activeVideoRawUrl={activeVideoRawUrl}
            activeMultiUrls={activeMultiUrls}
            loadingItemId={loadingItemId}
            loadingTdt={liveTv.loadingTdt}
            priorityChannel={liveTv.tdtChannels.find(channel => channel.id === 'mplus-laliga')}
            footballSectionLiveChannels={liveTv.footballSectionLiveChannels}
            footballNetworkCounts={liveTv.footballNetworkCounts}
            isChannelFavorited={liveTv.isChannelFavorited}
            onToggleChannelFavorite={onToggleChannelFavorite}
            onPlaySportsMatch={onPlaySportsMatch}
            onPlaySecondaryChannel={onPlaySecondaryChannel}
            onPlayTdtChannel={onPlayTdtChannel}
          />
        </React.Suspense>
      )}

      {/* WORLD 3: TV EN DIRECTO */}
      {(worldMode === 'tv' || (!worldMode && activeSection === 'tdt')) && (
        <React.Suspense
          fallback={
            <div className="py-12 flex items-center justify-center">
              <RiffanLoaderR size={36} />
            </div>
          }
        >
          <LiveTvWorldView
            lang={lang}
            shareRoomId={shareRoomId}
            pull={tvPull}
            tdtChannels={liveTv.tdtChannels}
            filteredChannels={liveTv.filteredTdtChannels}
            loadingTdt={liveTv.loadingTdt}
            activeVideoRawUrl={activeVideoRawUrl}
            tdtCategory={liveTv.tdtCategory}
            tvRegion={liveTv.tvRegion}
            tvFavOnly={liveTv.tvFavOnly}
            epgFilter={liveTv.epgFilter}
            epgMadridClock={liveTv.epgMadridClock}
            tvFiltersOpen={liveTv.tvFiltersOpen}
            tvCategoryCounts={liveTv.tvCategoryCounts}
            externalSearchQuery={externalSearchQuery}
            onClearExternalSearch={onExternalSearchChange ? handleClearExternalSearch : undefined}
            getChannelLiveEpg={liveTv.getChannelLiveEpg}
            isChannelFavorited={liveTv.isChannelFavorited}
            onToggleChannelFavorite={onToggleChannelFavorite}
            onPlayTdtChannel={onPlayTdtChannel}
            onOpenEpgModal={liveTv.setSelectedEpgChannel}
            onTvFiltersOpenChange={liveTv.setTvFiltersOpen}
            onTvFavOnlyChange={liveTv.setTvFavOnly}
            onTvRegionChange={liveTv.setTvRegion}
            onTdtCategoryChange={liveTv.setTdtCategory}
            onEpgFilterChange={liveTv.setEpgFilter}
            adrarCountryFilter={liveTv.adrarCountryFilter}
            onAdrarCountryFilterChange={liveTv.setAdrarCountryFilter}
            onRetryTdtCatalog={() => {
              void liveTv.fetchTdtCatalog();
            }}
          />
        </React.Suspense>
      )}

      {/* WORLD 4: YOUTUBE */}
      {(worldMode === 'youtube' || (!worldMode && activeSection === 'youtube')) && (
        <React.Suspense
          fallback={
            <div className="py-12 flex items-center justify-center">
              <RiffanLoaderR size={36} />
            </div>
          }
        >
          <YouTubeWorldView
            lang={lang}
            debouncedQuery={vod.debouncedYtQuery}
            loading={vod.loadingYt}
            results={vod.ytResults}
            onSelectTopic={(q) => {
              vod.setYtQuery(q);
              vod.setDebouncedYtQuery(q);
            }}
            onPlayVideo={onPlayYouTubeVideo}
            onAddToQueue={onAddToQueue}
          />
        </React.Suspense>
      )}

      {liveTv.selectedEpgChannel && (
        <React.Suspense fallback={null}>
          <EpgChannelModal
            lang={lang}
            channel={liveTv.selectedEpgChannel}
            epgClockMs={liveTv.epgClockMs}
            loadingEpg={liveTv.loadingEpg}
            getChannelLiveEpg={liveTv.getChannelLiveEpg}
            onClose={() => {
              liveTv.setSelectedEpgChannel(null);
              useAppStore.getState().setRequestedEpgChannel(null);
            }}
            onPlayChannel={(ch, sIdx, hint) => {
              captureOriginContext({ epgChannel: ch });
              useAppStore.getState().setRequestedEpgChannel(null);
              onPlayTdtChannel(ch, sIdx, hint);
            }}
          />
        </React.Suspense>
      )}
    </div>
  );
};
