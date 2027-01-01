import { openDirectProvider } from '../../utils/openCatalogSeries';
/**
 * @module GlobalVodModals
 * @description Single cross-world host for MediaDetailsModal (movies) and
 * SeriesEpisodePickerModal (unified TV series screen), driven directly by
 * useAppStore so Portada search, Cine, Profile, and Deep Links all share the
 * exact same detail/series flow and PlaybackReturnContext restoration.
 */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import type {
  AppLanguage,
  CatalogMovie,
  RoomQueueItem,
  TvEpisodeItem,
  TvSeriesDetails,
  WatchHistoryItem,
} from '../../types';
import { pickLang } from '../../utils/i18n';
import { safeFetchJson } from '../../utils/safeFetchJson';
import { readSeriesSeason, rememberSeriesSeason } from '../../utils/seriesSeasonCache';
import { triggerHaptic } from '../../utils/haptics';
import { isSameCatalogItem } from '../../utils/storage';
import { extractValidTmdbId } from '../../shared/universalSearch';
import { useAppStore, type PlaybackReturnContext } from '../../store/useAppStore';
import { lazyWithRetry } from '../../utils/lazyWithRetry';
import { SectionErrorBoundary } from '../ui/SectionErrorBoundary';

const MediaDetailsModal = lazyWithRetry(() =>
  import('../MediaDetailsModal').then((m) => ({ default: m.MediaDetailsModal }))
);
const SeriesEpisodePickerModal = lazyWithRetry(() =>
  import('./SeriesEpisodePickerModal').then((m) => ({ default: m.SeriesEpisodePickerModal }))
);
const ProviderSeriesModal = lazyWithRetry(() =>
  import('../providers/ProviderSeriesModal').then((m) => ({ default: m.ProviderSeriesModal }))
);

interface GlobalVodModalsProps {
  lang: AppLanguage;
  shareRoomId?: string;
  loadingItemId: string | null;
  watchHistory: WatchHistoryItem[];
  watchlist: CatalogMovie[];
  worldSearchQuery: string;
  effectiveCineCastellano: boolean;
  onToggleCatalogFavorite: (item: CatalogMovie) => void;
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
  onReplayHistoryItem: (item: WatchHistoryItem, forceRestart?: boolean) => void;
  onAddToQueue: (item: Omit<RoomQueueItem, 'id' | 'addedBy'>) => void;
  onPlayCustomUrl?: (
    rawUrl: string,
    meta?: {
      title?: string;
      subtitle?: string;
      poster?: string;
      mediaType?: 'movie' | 'tv';
      tmdbId?: string | number;
      season?: number;
      episode?: number;
      episodeTitle?: string;
      year?: string;
      preferLang?: string;
      sourceLabel?: string;
      sourceLang?: string;
      sourceCategory?: string;
      providerId?: string;
      providerSeriesId?: string;
      totalSeasons?: number;
      totalEpisodesInSeason?: number;
    }
  ) => void;
}

export const GlobalVodModals: React.FC<GlobalVodModalsProps> = ({
  lang,
  shareRoomId,
  loadingItemId,
  watchHistory,
  watchlist,
  worldSearchQuery,
  onToggleCatalogFavorite,
  onPlayMovie,
  onPlaySeriesEpisode,
  onReplayHistoryItem,
  onAddToQueue,
  onPlayCustomUrl,
}) => {
  const requestedMovieModal = useAppStore((s) => s.requestedMovieModal);
  const requestedSeriesModal = useAppStore((s) => s.requestedSeriesModal);
  const requestedProviderSeriesModal = useAppStore((s) => s.requestedProviderSeriesModal);
  const setRequestedMovieModal = useAppStore((s) => s.setRequestedMovieModal);
  const setRequestedSeriesModal = useAppStore((s) => s.setRequestedSeriesModal);
  const setRequestedProviderSeriesModal = useAppStore((s) => s.setRequestedProviderSeriesModal);

  const [selectedSeries, setSelectedSeries] = useState<TvSeriesDetails | null>(null);
  const [highlightedEpisodeNumber, setHighlightedEpisodeNumber] = useState<number | null>(null);
  const [initialSeriesScrollTop, setInitialSeriesScrollTop] = useState<number>(0);
  const [seriesModalLang, setSeriesModalLang] = useState<string>('ES');
  const [forceSpanishSeriesActive, setForceSpanishSeriesActive] = useState(false);
  const [loadingSeriesDetails, setLoadingSeriesDetails] = useState(false);
  const [probingSeriesLangs, setProbingSeriesLangs] = useState(false);

  const seriesFetchSeqRef = useRef(0);
  const selectedSeriesRef = useRef<TvSeriesDetails | null>(null);
  selectedSeriesRef.current = selectedSeries;
  const detailsReturnPreviewRef = useRef<CatalogMovie | null>(null);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void import('../MediaDetailsModal').catch(() => {});
      void import('./SeriesEpisodePickerModal').catch(() => {});
    }, 1200);
    return () => window.clearTimeout(timer);
  }, []);

  const openSeriesDetails = useCallback(
    (
      tmdbId: number,
      seasonNum = 1,
      seedShow?: Partial<CatalogMovie>,
      forceSpanishProbe = false
    ) => {
      const reqSeq = ++seriesFetchSeqRef.current;
      const numericTmdbId = Number.isFinite(tmdbId) && tmdbId > 0 ? Math.trunc(tmdbId) : 0;
      const apiLang = forceSpanishProbe ? 'es' : lang === 'en' ? 'en' : 'es';
      const isSameSeries = (curr: TvSeriesDetails | null): boolean => {
        if (!curr) return false;
        if (numericTmdbId > 0) return curr.tmdbId === numericTmdbId;
        if (!seedShow) return curr.tmdbId <= 0;
        if (seedShow.gnulaUrl && curr.gnulaUrl === seedShow.gnulaUrl) return true;
        if (seedShow.movidyUrl && curr.movidyUrl === seedShow.movidyUrl) return true;
        return Boolean(seedShow.title && curr.title === seedShow.title);
      };
      const source = seedShow || (isSameSeries(selectedSeriesRef.current) ? selectedSeriesRef.current : null);
      const keepSources = (details: TvSeriesDetails): TvSeriesDetails => ({
        ...details,
        movidyUrl: details.movidyUrl || source?.movidyUrl,
        gnulaUrl: details.gnulaUrl || source?.gnulaUrl,
        vestUrl: details.vestUrl || source?.vestUrl,
        poster: details.poster || source?.poster || '',
        backdrop: details.backdrop || source?.backdrop || source?.poster || '',
      });
      const cached = !forceSpanishProbe && numericTmdbId > 0
        ? readSeriesSeason(numericTmdbId, seasonNum, apiLang)
        : null;
      const warmSeason = cached && keepSources(cached);
      setLoadingSeriesDetails(!warmSeason);
      setProbingSeriesLangs(true);
      const curr = selectedSeriesRef.current;
      if (forceSpanishProbe) {
        setSeriesModalLang('ES');
        setForceSpanishSeriesActive(true);
      } else if (!isSameSeries(curr)) {
        setSeriesModalLang('ES');
        setForceSpanishSeriesActive(false);
      }

      if (warmSeason) {
        setSelectedSeries(warmSeason);
        if (
          Array.isArray(warmSeason.availableLanguages) &&
          warmSeason.availableLanguages.length > 0
        ) {
          setProbingSeriesLangs(false);
          const avail = warmSeason.availableLanguages;
          setSeriesModalLang((prev) =>
            avail.includes(prev as 'ES' | 'LAT' | 'VOSE' | 'EN')
              ? prev
              : avail.includes('ES')
              ? 'ES'
              : avail[0]
          );
          return;
        }
      } else {
        setSelectedSeries((prev) => {
          if (isSameSeries(prev) && prev) {
            return {
              ...prev,
              activeSeason: seasonNum,
              episodeLoadFailed: false,
              episodes: prev.activeSeason === seasonNum ? prev.episodes : [],
            };
          }
          return {
            tmdbId: numericTmdbId,
            movidyUrl: source?.movidyUrl,
            gnulaUrl: source?.gnulaUrl,
            vestUrl: source?.vestUrl,
            title:
              source?.title ||
              pickLang(lang, {
                es: 'Cargando serie...',
                ca: 'Carregant sèrie...',
                en: 'Loading series...',
              }),
            originalTitle: source?.originalTitle || source?.title || '',
            year: source?.year || 'TV',
            rating: source?.rating || '',
            overview: source?.overview || '',
            poster: source?.poster || '',
            backdrop: source?.backdrop || source?.poster || '',
            seasons: [
              {
                seasonNumber: seasonNum,
                name: pickLang(lang, {
                  es: `Temporada ${seasonNum}`,
                  ca: `Temporada ${seasonNum}`,
                  en: `Season ${seasonNum}`,
                }),
                episodeCount: 0,
              },
            ],
            activeSeason: seasonNum,
            episodes: [],
          };
        });
      }
      const detailsParams = new URLSearchParams({
        season: String(seasonNum),
        lang: apiLang,
        ...(forceSpanishProbe ? { force: '1', forceSpanish: '1' } : {}),
        ...(source?.title ? { title: source.title } : {}),
        ...(source?.originalTitle ? { origTitle: source.originalTitle } : {}),
        ...(source?.year && /^\d{4}$/.test(source.year) ? { year: source.year } : {}),
        ...(source?.gnulaUrl ? { gnulaUrl: source.gnulaUrl } : {}),
        ...(source?.movidyUrl ? { movidyUrl: source.movidyUrl } : {}),
      });
      safeFetchJson<{ success?: boolean; details?: TvSeriesDetails }>(
        `/api/catalog/tv/${numericTmdbId}?${detailsParams.toString()}`
      )
        .then(({ data }) => {
          if (reqSeq !== seriesFetchSeqRef.current) return;
          if (data?.success && data?.details) {
            const nextSeries = keepSources(data.details);
            const resolvedId = nextSeries.tmdbId > 0 ? nextSeries.tmdbId : numericTmdbId;
            if (resolvedId > 0) {
              rememberSeriesSeason(nextSeries, apiLang);
            }
            setSelectedSeries(nextSeries);
            setLoadingSeriesDetails(false);

            if (
              !forceSpanishProbe &&
              Array.isArray(nextSeries.availableLanguages) &&
              nextSeries.availableLanguages.length > 0
            ) {
              setProbingSeriesLangs(false);
              const avail = nextSeries.availableLanguages;
              setSeriesModalLang((prev) =>
                avail.includes(prev as 'ES' | 'LAT' | 'VOSE' | 'EN')
                  ? prev
                  : avail.includes('ES')
                  ? 'ES'
                  : avail[0]
              );
            } else {
              setProbingSeriesLangs(true);
              const firstEp = nextSeries.episodes[0]?.episodeNumber || 1;
              const langParams = new URLSearchParams({
                season: String(nextSeries.activeSeason),
                episode: String(firstEp),
                title: nextSeries.title || '',
                origTitle: nextSeries.originalTitle || '',
                ...(nextSeries.year && /^\d{4}$/.test(nextSeries.year) ? { year: nextSeries.year } : {}),
                ...(nextSeries.gnulaUrl ? { gnulaUrl: nextSeries.gnulaUrl } : {}),
                ...(nextSeries.movidyUrl ? { movidyUrl: nextSeries.movidyUrl } : {}),
                ...(forceSpanishProbe ? { force: '1', forceSpanish: '1' } : {}),
              });
              safeFetchJson<{ availableLanguages?: ('ES' | 'LAT' | 'VOSE' | 'EN')[] }>(
                `/api/catalog/tv/${resolvedId}/languages?${langParams.toString()}`
              )
                .then(({ data: langData }) => {
                  if (reqSeq !== seriesFetchSeqRef.current) return;
                  const avail: ('ES' | 'LAT' | 'VOSE' | 'EN')[] = Array.isArray(
                    langData?.availableLanguages
                  )
                    ? langData.availableLanguages
                    : [];
                  if (avail.length > 0) {
                    if (resolvedId > 0) {
                      rememberSeriesSeason({ ...nextSeries, availableLanguages: avail }, apiLang);
                    }
                    setSelectedSeries((currSeries) => {
                      if (!currSeries) return currSeries;
                      const matches =
                        resolvedId > 0
                          ? currSeries.tmdbId === resolvedId
                          : currSeries.title === nextSeries.title;
                      return matches ? { ...currSeries, availableLanguages: avail } : currSeries;
                    });
                    setSeriesModalLang((prev) =>
                      forceSpanishProbe
                        ? avail.includes('ES')
                          ? 'ES'
                          : avail[0]
                        : avail.includes(prev as 'ES' | 'LAT' | 'VOSE' | 'EN')
                        ? prev
                        : avail.includes('ES')
                        ? 'ES'
                        : avail[0]
                    );
                  }
                })
                .catch(() => {})
                .finally(() => {
                  if (reqSeq === seriesFetchSeqRef.current) {
                    setProbingSeriesLangs(false);
                  }
                });
            }
          } else {
            throw new Error('Series details unavailable');
          }
        })
        .catch(() => {
          if (reqSeq === seriesFetchSeqRef.current) {
            setSelectedSeries((prev) => prev && { ...prev, episodeLoadFailed: true });
            setLoadingSeriesDetails(false);
            setProbingSeriesLangs(false);
          }
        });
    },
    [lang]
  );

  useEffect(() => {
    if (!requestedSeriesModal) {
      seriesFetchSeqRef.current += 1;
      setSelectedSeries(null);
      setHighlightedEpisodeNumber(null);
      setInitialSeriesScrollTop(0);
      setLoadingSeriesDetails(false);
      setProbingSeriesLangs(false);
      detailsReturnPreviewRef.current = null;
      return;
    }

    const rawSeries = requestedSeriesModal.series;
    const reqSeason =
      requestedSeriesModal.season ||
      ('activeSeason' in rawSeries ? rawSeries.activeSeason : undefined) ||
      1;
    setHighlightedEpisodeNumber(requestedSeriesModal.episode || null);
    setInitialSeriesScrollTop(requestedSeriesModal.initialScrollTop || 0);
    if (requestedSeriesModal.fromPreviewItem !== undefined) {
      detailsReturnPreviewRef.current = requestedSeriesModal.fromPreviewItem || null;
    }
    if (typeof requestedSeriesModal.forceSpanish === 'boolean') {
      setForceSpanishSeriesActive(requestedSeriesModal.forceSpanish);
    }
    if (requestedSeriesModal.lang) {
      setSeriesModalLang(requestedSeriesModal.lang);
    }

    if (
      'episodes' in rawSeries &&
      Array.isArray(rawSeries.episodes) &&
      rawSeries.episodes.length > 0 &&
      rawSeries.activeSeason === reqSeason
    ) {
      setSelectedSeries(rawSeries);
      setLoadingSeriesDetails(false);
      if (Array.isArray(rawSeries.availableLanguages) && rawSeries.availableLanguages.length > 0) {
        const avail = rawSeries.availableLanguages;
        if (!requestedSeriesModal.lang) {
          setSeriesModalLang(avail.includes('ES') ? 'ES' : avail[0]);
        }
        setProbingSeriesLangs(false);
      } else {
        openSeriesDetails(
          Number(rawSeries.tmdbId) || 0,
          reqSeason,
          rawSeries,
          Boolean(requestedSeriesModal.forceSpanish)
        );
      }
      return;
    }

    openSeriesDetails(
      Number(rawSeries.tmdbId) || 0,
      reqSeason,
      rawSeries,
      Boolean(requestedSeriesModal.forceSpanish)
    );
  }, [requestedSeriesModal, openSeriesDetails]);

  const captureOriginContext = useCallback(
    (extra?: Partial<PlaybackReturnContext>) => {
      const store = useAppStore.getState();
      const prev = store.playbackReturnContext;
      store.setPlaybackReturnContext({
        world: store.activeWorld,
        cineTab: store.cineTab,
        cineSpecialPortal: store.cineSpecialPortal,
        futbolTab: store.futbolTab,
        searchQuery: worldSearchQuery,
        homeSearchQuery: store.homeSearchQuery,
        homeSearchCategory: store.homeSearchCategory,
        scrollTopMain: prev?.scrollTopMain,
        scrollTopCatalog: prev?.scrollTopCatalog,
        ...extra,
      });
    },
    [worldSearchQuery]
  );

  const isBookmarked = useCallback(
    (item: CatalogMovie) => watchlist.some((x) => isSameCatalogItem(x, item)),
    [watchlist]
  );

  const handleToggleBookmark = useCallback(
    (item: CatalogMovie, e: React.MouseEvent) => {
      e.stopPropagation();
      triggerHaptic('light');
      onToggleCatalogFavorite(item);
    },
    [onToggleCatalogFavorite]
  );

  const clearSeriesUiOnly = useCallback(() => {
    seriesFetchSeqRef.current += 1;
    detailsReturnPreviewRef.current = null;
    setSelectedSeries(null);
    setHighlightedEpisodeNumber(null);
    setInitialSeriesScrollTop(0);
    setRequestedSeriesModal(null);
  }, [setRequestedSeriesModal]);

  const seed = requestedSeriesModal?.series;
  const directProvider = seed && 'xtreamProviderId' in seed && seed.xtreamProviderId && seed.xtreamSeriesId
    ? { name: seed.platform || seed.xtreamProviderId, open: () => openDirectProvider(seed) }
    : undefined;

  const hasActiveVodModal = Boolean(
    requestedMovieModal ||
      requestedSeriesModal ||
      selectedSeries ||
      loadingSeriesDetails ||
      requestedProviderSeriesModal
  );
  const vodModalResetKey = [
    requestedMovieModal?.id ?? '',
    requestedSeriesModal?.series
      ? 'id' in requestedSeriesModal.series
        ? requestedSeriesModal.series.id
        : requestedSeriesModal.series.tmdbId
      : '',
    selectedSeries?.tmdbId ?? '',
    requestedProviderSeriesModal?.seriesId ?? '',
  ].join(':');

  const closeActiveModals = useCallback(() => {
    setRequestedMovieModal(null);
    clearSeriesUiOnly();
    setRequestedProviderSeriesModal(null);
  }, [clearSeriesUiOnly, setRequestedMovieModal, setRequestedProviderSeriesModal]);

  const vodSuspenseFallback = hasActiveVodModal ? (
    <div
      role="dialog"
      aria-modal="true"
      aria-busy="true"
      aria-label={pickLang(lang, { es: 'Cargando ficha', ca: 'Carregant fitxa', en: 'Loading details' })}
      onClick={closeActiveModals}
      className="fixed inset-0 z-[130] flex items-center justify-center bg-black/75 backdrop-blur-sm p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="flex flex-col items-center gap-3 rounded-2xl border border-white/10 bg-[#0d0d12]/95 px-6 py-5 text-center shadow-2xl"
      >
        <div className="h-7 w-7 animate-spin rounded-full border-2 border-white/20 border-t-[#a78bfa]" />
        <span className="text-xs font-medium text-zinc-300">
          {pickLang(lang, { es: 'Abriendo ficha…', ca: 'Obrint fitxa…', en: 'Opening details…' })}
        </span>
      </div>
    </div>
  ) : null;

  return (
    <SectionErrorBoundary
      sectionName="Ficha"
      lang={lang}
      resetKey={vodModalResetKey}
      fallback={
        hasActiveVodModal ? (
          <div
            role="alertdialog"
            aria-modal="true"
            onClick={closeActiveModals}
            className="fixed inset-0 z-[130] flex items-center justify-center bg-black/80 backdrop-blur-sm p-4"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-sm rounded-2xl border border-white/12 bg-[#0d0d12] p-5 text-center shadow-2xl space-y-3"
            >
              <p className="text-sm font-semibold text-white">
                {pickLang(lang, {
                  es: 'No se pudo abrir esta ficha',
                  ca: 'No s’ha pogut obrir aquesta fitxa',
                  en: 'Could not open this title',
                })}
              </p>
              <button
                type="button"
                onClick={closeActiveModals}
                className="min-h-10 px-4 rounded-xl bg-white text-black text-xs font-bold hover:bg-zinc-200 transition-colors cursor-pointer"
              >
                {pickLang(lang, { es: 'Cerrar', ca: 'Tancar', en: 'Close' })}
              </button>
            </div>
          </div>
        ) : null
      }
    >
      <React.Suspense fallback={vodSuspenseFallback}>
      {requestedMovieModal && (
      <MediaDetailsModal
        item={requestedMovieModal}
        lang={lang}
        shareRoomId={shareRoomId}
        defaultAudioLang="ES"
        isBookmarked={requestedMovieModal ? isBookmarked(requestedMovieModal) : false}
        onClose={() => {
          setRequestedMovieModal(null);
        }}
        onPlayMovie={(m, pLang, opts) => {
          setRequestedMovieModal(null);
          captureOriginContext({ movieModal: m });
          onPlayMovie(m, pLang, opts);
        }}
        onOpenSeriesEpisodes={(tmdbId, forceSpanish) => {
          const seed = requestedMovieModal || undefined;
          setRequestedMovieModal(null);
          setRequestedSeriesModal({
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
            season: seed?.seasonNumber || 1,
            forceSpanish: Boolean(forceSpanish),
            fromPreviewItem: seed || null,
          });
        }}
        onToggleBookmark={(m) => onToggleCatalogFavorite(m)}
        onAddToQueue={onAddToQueue}
        onSelectSimilar={(sim) => {
          const resolvedId = extractValidTmdbId(sim);
          if (sim.mediaType === 'tv' && resolvedId > 0) {
            setRequestedMovieModal(null);
            setRequestedSeriesModal({
              series: { ...sim, tmdbId: resolvedId, mediaType: 'tv' },
              season: sim.seasonNumber || 1,
            });
            return;
          }
          setRequestedMovieModal(sim);
        }}
      />
      )}

      {(selectedSeries || loadingSeriesDetails) && (
      <SeriesEpisodePickerModal
        directProvider={directProvider}
        lang={lang}
        selectedSeries={selectedSeries}
        highlightedEpisodeNumber={highlightedEpisodeNumber}
        initialScrollTop={initialSeriesScrollTop}
        shareRoomId={shareRoomId}
        seriesModalLang={seriesModalLang}
        forceSpanishSeriesActive={forceSpanishSeriesActive}
        loadingSeriesDetails={loadingSeriesDetails}
        probingSeriesLangs={probingSeriesLangs}
        loadingItemId={loadingItemId}
        watchHistory={watchHistory}
        isBookmarked={isBookmarked}
        onBack={() => {
          const returnPreview = detailsReturnPreviewRef.current;
          clearSeriesUiOnly();
          if (returnPreview) {
            setRequestedMovieModal(returnPreview);
          }
        }}
        onCloseAll={() => {
          clearSeriesUiOnly();
          setRequestedMovieModal(null);
        }}
        onSeriesModalLangChange={setSeriesModalLang}
        onOpenSeriesDetails={openSeriesDetails}
        onToggleBookmark={handleToggleBookmark}
        onReplayHistoryItem={(histItem, forceRestart, scrollTop) => {
          const returnPreview = detailsReturnPreviewRef.current;
          if (selectedSeries) {
            captureOriginContext({
              seriesModal: {
                series: selectedSeries,
                season: histItem.season || selectedSeries.activeSeason,
                episode: histItem.episode || null,
                lang: seriesModalLang,
                forceSpanish: forceSpanishSeriesActive,
                fromPreviewItem: returnPreview,
                pageScrollTop: scrollTop,
              },
            });
          }
          clearSeriesUiOnly();
          onReplayHistoryItem(histItem, forceRestart);
        }}
        onPlaySeriesEpisode={(series, ep, pLang, opts) => {
          const returnPreview = detailsReturnPreviewRef.current;
          captureOriginContext({
            seriesModal: {
              series,
              season: series.activeSeason,
              episode: ep.episodeNumber,
              lang: pLang,
              forceSpanish: Boolean(opts?.forceSpanish ?? forceSpanishSeriesActive),
              fromPreviewItem: returnPreview,
              pageScrollTop: opts?.scrollTop,
            },
          });
          clearSeriesUiOnly();
          onPlaySeriesEpisode(series, ep, pLang, opts);
        }}
        onAddToQueue={onAddToQueue}
      />
      )}

      {requestedProviderSeriesModal && (
      <ProviderSeriesModal
        series={requestedProviderSeriesModal}
        onClose={() => setRequestedProviderSeriesModal(null)}
        onPlayEpisode={(ep, series, info) => {
          setRequestedProviderSeriesModal(null);
          if (onPlayCustomUrl) {
            const seasonEpisodes = info?.episodesBySeason[String(ep.season)] || [];
            onPlayCustomUrl(ep.playbackUrl, {
              title: series.name,
              subtitle: `T${ep.season}·E${ep.episodeNum} · ${ep.title}`,
              poster: ep.poster || series.poster || undefined,
              mediaType: 'tv',
              tmdbId: series.tmdbId,
              season: ep.season,
              episode: ep.episodeNum,
              episodeTitle: ep.title,
              year: series.year,
              preferLang: 'ES',
              sourceLabel: series.providerName,
              sourceLang: series.langTag,
              sourceCategory: series.categoryName,
              providerId: series.providerId,
              providerSeriesId: series.seriesId,
              totalSeasons: info?.seasons.length || undefined,
              totalEpisodesInSeason: seasonEpisodes.length || undefined,
            });
          }
        }}
      />
      )}
      </React.Suspense>
    </SectionErrorBoundary>
  );
};
