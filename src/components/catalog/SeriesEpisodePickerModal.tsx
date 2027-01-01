import { SheetGrip } from '../../design-system/SheetGrip';
import { warmCatalog } from '../../utils/warmCatalog';
import { checkIsNestedSandboxFrame } from '../../utils/appSessionHelpers';
/**
 * @module SeriesEpisodePickerModal
 * @description Unified Series Screen: Hero Header + Season Switcher + Episode Picker
 * with clean full-width episode titles, conditional search for long seasons (15+ eps),
 * scroll position preservation across playback, and mobile Back-stack integration.
 */
import React, { useEffect, useRef, useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  Loader2,
  Play,
  Plus,
  Search,
  Share2,
  Tv,
  X,
} from 'lucide-react';
import type {
  AppLanguage,
  CatalogMovie,
  RoomQueueItem,
  TvEpisodeItem,
  TvSeriesDetails,
  WatchHistoryItem,
} from '../../types';
import { UI_COPY, pickLang } from '../../utils/i18n';
import { triggerHaptic } from '../../utils/haptics';
import { shareDedicatedLink } from '../../utils/shareDedicatedLink';
import { useFocusTrap } from '../../utils/useFocusTrap';
import { useSuppressFloatingBubble } from '../../utils/useSuppressFloatingBubble';
import { useBackInterceptor } from '../../lib/backInterceptor';
import { sanitizeItemKey } from '../../utils/storage';
import { PosterImage } from '../ui/PosterImage';
import { formatShortTime } from './catalogConstants';
import { SeriesPickerHeader } from './SeriesPickerHeader';
import { useDominantColor } from '../../hooks/useDominantColor';
import { formatAmbientRgba } from '../../utils/ambientBackdrop';



interface SeriesEpisodePickerModalProps {
  lang: AppLanguage;
  selectedSeries: TvSeriesDetails | null;
  highlightedEpisodeNumber?: number | null;
  initialScrollTop?: number;
  shareRoomId?: string;
  seriesModalLang: string;
  forceSpanishSeriesActive: boolean;
  loadingSeriesDetails: boolean;
  probingSeriesLangs: boolean;
  loadingItemId: string | null;
  watchHistory: WatchHistoryItem[];
  isBookmarked: (item: CatalogMovie) => boolean;
  onBack: () => void;
  directProvider?: { name: string; open: () => void };
  onCloseAll: () => void;
  onSeriesModalLangChange: (code: string) => void;
  onOpenSeriesDetails: (
    tmdbId: number,
    seasonNum: number,
    seedShow?: Partial<CatalogMovie>,
    forceSpanishProbe?: boolean
  ) => void;
  onToggleBookmark: (item: CatalogMovie, e: React.MouseEvent) => void;
  onReplayHistoryItem: (
    item: WatchHistoryItem,
    forceRestart?: boolean,
    scrollTop?: number
  ) => void;
  onPlaySeriesEpisode: (
    series: TvSeriesDetails,
    episode: TvEpisodeItem,
    preferLang: string,
    opts?: { forceSpanish?: boolean; scrollTop?: number }
  ) => void;
  onAddToQueue: (item: Omit<RoomQueueItem, 'id' | 'addedBy'>) => void;
}

export const SeriesEpisodePickerModal: React.FC<SeriesEpisodePickerModalProps> = ({
  lang,
  selectedSeries,
  highlightedEpisodeNumber = null,
  initialScrollTop = 0,
  shareRoomId,
  seriesModalLang,
  forceSpanishSeriesActive,
  loadingSeriesDetails,
  probingSeriesLangs,
  loadingItemId,
  watchHistory,
  isBookmarked,
  onBack,
  directProvider,
  onCloseAll,
  onSeriesModalLangChange,
  onOpenSeriesDetails,
  onToggleBookmark,
  onReplayHistoryItem,
  onPlaySeriesEpisode,
  onAddToQueue,
}) => {
  const modalRef = useRef<HTMLDivElement | null>(null);
  const episodeListScrollRef = useRef<HTMLDivElement | null>(null);
  const restoredScrollKeyRef = useRef<string>('');
  const reduceMotion = useReducedMotion();
  const [episodeSearchQuery, setEpisodeSearchQuery] = useState('');
  const [episodeRangeStart, setEpisodeRangeStart] = useState(0);
  const [episodeSortDesc, setEpisodeSortDesc] = useState(false);

  const dominant = useDominantColor(
    selectedSeries ? selectedSeries.poster || selectedSeries.backdrop : null,
    { fallbackSeed: selectedSeries?.title || 'series', enabled: Boolean(selectedSeries) }
  );

  useFocusTrap(Boolean(selectedSeries), onBack, modalRef);
  useSuppressFloatingBubble(Boolean(selectedSeries));
  useBackInterceptor(Boolean(selectedSeries), 'series-episode-picker-modal', onBack, {
    priority: 16,
    lockScroll: true,
  });

  const seriesTmdbId = selectedSeries?.tmdbId;
  const activeSeason = selectedSeries?.activeSeason;
  const epsCount = selectedSeries?.episodes?.length ?? 0;

  useEffect(() => {
    setEpisodeSearchQuery('');
    setEpisodeSortDesc(false);
    setEpisodeRangeStart(0);
    restoredScrollKeyRef.current = '';
  }, [seriesTmdbId, activeSeason]);

  useEffect(() => {
    if (!selectedSeries || loadingSeriesDetails) return;
    const episodes = selectedSeries.episodes || [];
    if (episodes.length > 50) {
      if (highlightedEpisodeNumber) {
        const hlIdx = episodes.findIndex(
          (ep) => ep.episodeNumber === highlightedEpisodeNumber
        );
        if (hlIdx >= 0) {
          setEpisodeRangeStart(Math.floor(hlIdx / 50) * 50);
        }
      } else {
        const savedEpInSeason = watchHistory.find(
          (h) =>
            h.mediaType === 'tv' &&
            h.tmdbId === selectedSeries.tmdbId &&
            h.season === selectedSeries.activeSeason &&
            Boolean(h.episode)
        );
        if (savedEpInSeason?.episode) {
          const foundIdx = episodes.findIndex(
            (ep) => ep.episodeNumber === savedEpInSeason.episode
          );
          if (foundIdx >= 0) {
            setEpisodeRangeStart(Math.floor(foundIdx / 50) * 50);
          }
        }
      }
    }

    const restoreKey = `${selectedSeries.tmdbId}-${selectedSeries.activeSeason}`;
    if (restoredScrollKeyRef.current === restoreKey) return;
    restoredScrollKeyRef.current = restoreKey;

    const raf = window.requestAnimationFrame(() => {
      if (initialScrollTop > 0) {
        episodeListScrollRef.current?.scrollTo({ top: initialScrollTop, behavior: 'auto' });
      } else {
        episodeListScrollRef.current?.scrollTo({ top: 0, behavior: 'auto' });
      }
    });
    return () => window.cancelAnimationFrame(raf);
  }, [
    selectedSeries,
    seriesTmdbId,
    activeSeason,
    epsCount,
    loadingSeriesDetails,
    highlightedEpisodeNumber,
    initialScrollTop,
    watchHistory,
  ]);

  // Pre-warm primary/resume episode extraction once when series episode sheet opens
  useEffect(() => {
    if (!selectedSeries || loadingSeriesDetails) return;
    const episodes = selectedSeries.episodes || [];
    if (episodes.length === 0) return;

    const savedInSeason = watchHistory.find(
      (h) =>
        h.mediaType === 'tv' &&
        (selectedSeries.tmdbId > 0
          ? h.tmdbId === selectedSeries.tmdbId
          : h.title === selectedSeries.title) &&
        h.season === selectedSeries.activeSeason &&
        Boolean(h.episode)
    );
    const targetEp =
      highlightedEpisodeNumber ||
      savedInSeason?.episode ||
      episodes[0]?.episodeNumber ||
      1;
    if (forceSpanishSeriesActive) return; // Explicit fresh lookup bypasses the shared cache.
    const target = episodes.find(ep => ep.episodeNumber === targetEp);
    if (!target) return;
    return warmCatalog(new URLSearchParams({
      mediaType: 'tv',
      ...(selectedSeries.tmdbId > 0 ? { tmdbId: String(selectedSeries.tmdbId) } : {}),
      season: String(target.seasonNumber),
      episode: String(target.episodeNumber),
      ...(selectedSeries.movidyUrl ? { movidyUrl: selectedSeries.movidyUrl } : {}),
      ...(selectedSeries.gnulaUrl ? { gnulaUrl: selectedSeries.gnulaUrl } : {}),
      ...(selectedSeries.vestUrl ? { vestUrl: selectedSeries.vestUrl } : {}),
      ...(selectedSeries.originalTitle ? { origTitle: selectedSeries.originalTitle } : {}),
      ...(selectedSeries.year && /^\d{4}$/.test(selectedSeries.year) ? { year: selectedSeries.year } : {}),
      episodeTitle: target.title || '',
      preferLang: seriesModalLang || 'ES',
      title: selectedSeries.title || '',
      ...(checkIsNestedSandboxFrame() ? { sandboxed: '1' } : {}),
    }));
  }, [
    selectedSeries,
    loadingSeriesDetails,
    highlightedEpisodeNumber,
    forceSpanishSeriesActive,
    seriesModalLang,
    watchHistory,
  ]);

  if (!selectedSeries) return null;

  const t = UI_COPY[lang];
  const EPISODE_CHUNK_SIZE = 50;
  const allSeasonEpisodes = selectedSeries.episodes || [];
  const orderedEpisodes = episodeSortDesc ? [...allSeasonEpisodes].reverse() : allSeasonEpisodes;

  const normalizeEpText = (value: string) =>
    value
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase();

  const trimmedEpQuery = episodeSearchQuery.trim();
  const numericEpTarget = /^\d+$/.test(trimmedEpQuery) ? parseInt(trimmedEpQuery, 10) : null;
  const lowerEpQuery = normalizeEpText(trimmedEpQuery);

  const filteredEpisodes = trimmedEpQuery
    ? numericEpTarget !== null
      ? [
          ...orderedEpisodes.filter((ep) => ep.episodeNumber === numericEpTarget),
          ...orderedEpisodes.filter(
            (ep) =>
              ep.episodeNumber !== numericEpTarget &&
              (String(ep.episodeNumber).includes(trimmedEpQuery) ||
                normalizeEpText(ep.title || '').includes(lowerEpQuery))
          ),
        ]
      : orderedEpisodes.filter(
          (ep) =>
            normalizeEpText(ep.title || '').includes(lowerEpQuery) ||
            (ep.overview && normalizeEpText(ep.overview).includes(lowerEpQuery)) ||
            String(ep.episodeNumber).includes(lowerEpQuery)
        )
    : orderedEpisodes;

  const totalChunks = Math.ceil(orderedEpisodes.length / EPISODE_CHUNK_SIZE);
  const safeRangeStart = episodeRangeStart < orderedEpisodes.length ? episodeRangeStart : 0;
  const visibleEpisodes = trimmedEpQuery
    ? filteredEpisodes.slice(0, 80)
    : orderedEpisodes.length > EPISODE_CHUNK_SIZE
    ? orderedEpisodes.slice(safeRangeStart, safeRangeStart + EPISODE_CHUNK_SIZE)
    : orderedEpisodes;

  const showEpisodeSearchBar = !loadingSeriesDetails && allSeasonEpisodes.length >= 15;

  const seriesBookmarkPayload: CatalogMovie = {
    id: `series-${selectedSeries.tmdbId}`,
    tmdbId: selectedSeries.tmdbId,
    mediaType: 'tv',
    title: selectedSeries.title,
    year: selectedSeries.year,
    rating: selectedSeries.rating,
    overview: selectedSeries.overview,
    poster: selectedSeries.poster,
    backdrop: selectedSeries.backdrop,
    languages: [],
  };
  const seriesSaved = isBookmarked(seriesBookmarkPayload);

  const selectedSeriesHistory = watchHistory.find(
    (h) =>
      h.mediaType === 'tv' &&
      (h.tmdbId === selectedSeries.tmdbId ||
        h.title.trim().toLowerCase() === selectedSeries.title.trim().toLowerCase())
  );

  const captureListScrollTop = () => episodeListScrollRef.current?.scrollTop ?? 0;

  return (
    <motion.div
      initial={reduceMotion ? false : { opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: 0.2 }}
      onClick={onCloseAll}
      className="fixed inset-0 z-[65] bg-black/82 backdrop-blur-md flex items-end sm:items-center justify-center sm:p-4"
    >
      <motion.div
        ref={modalRef}
        role="dialog"
        aria-modal="true"
        aria-label={selectedSeries.title}
        tabIndex={-1}
        initial={reduceMotion ? false : { opacity: 0, y: 28, scale: 0.96 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={reduceMotion ? { duration: 0 } : { type: 'spring', stiffness: 360, damping: 32 }}
        onClick={(e) => e.stopPropagation()}
        style={{
          boxShadow: `0 32px 110px rgba(0,0,0,0.96), 0 0 80px -22px ${formatAmbientRgba(dominant.rgb, 0.36)}`,
        }}
        className="rtv-series-sheet relative w-full sm:max-w-[940px] max-h-[94dvh] sm:max-h-[90dvh] rounded-t-[28px] sm:rounded-[28px] bg-[#06060A] border border-white/[0.12] flex flex-col overflow-hidden outline-none"
      >
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 h-64 z-0 transition-[background] duration-500"
          style={{
            background: `radial-gradient(ellipse 95% 75% at 50% -12%, ${formatAmbientRgba(
              dominant.rgb,
              0.38
            )} 0%, rgba(0, 0, 0, 0) 76%)`,
          }}
        />
        <SheetGrip dismiss={onCloseAll} fromPoster />
        <SeriesPickerHeader
          lang={lang}
          shareRoomId={shareRoomId}
          selectedSeries={selectedSeries}
          seriesModalLang={seriesModalLang}
          forceSpanishSeriesActive={forceSpanishSeriesActive}
          loadingSeriesDetails={loadingSeriesDetails}
          probingSeriesLangs={probingSeriesLangs}
          seriesBookmarkPayload={seriesBookmarkPayload}
          seriesSaved={seriesSaved}
          selectedSeriesHistory={selectedSeriesHistory}
          allSeasonEpisodes={allSeasonEpisodes}
          episodeSortDesc={episodeSortDesc}
          onToggleSortDesc={() => {
            setEpisodeSortDesc((prev) => !prev);
            setEpisodeRangeStart(0);
            episodeListScrollRef.current?.scrollTo({ top: 0 });
          }}
          onBack={onBack}
          onCloseAll={onCloseAll}
          onSeriesModalLangChange={onSeriesModalLangChange}
          onOpenSeriesDetails={onOpenSeriesDetails}
          onToggleBookmark={onToggleBookmark}
          onReplayHistoryItem={(item, forceRestart) => {
            if (item.episode == null || item.season == null) return;
            const preferred = forceSpanishSeriesActive ? 'ES' : seriesModalLang || item.preferLang;
            onReplayHistoryItem({ ...item, preferLang: preferred as WatchHistoryItem['preferLang'] },
              forceRestart, captureListScrollTop());
          }}
          onPlaySeriesEpisode={(series, ep, preferLang, opts) =>
            onPlaySeriesEpisode(series, ep, preferLang, {
              ...opts,
              scrollTop: captureListScrollTop(),
            })
          }
        />

        {showEpisodeSearchBar && (
          <div className="rtv-episode-search px-4 py-2.5 sm:px-6 bg-[#0B0B10] border-b border-white/[0.06] space-y-2 shrink-0">
            <div className="relative flex-1 min-w-0">
              <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                aria-label={pickLang(lang,{es:'Buscar episodio',ca:'Cercar episodi',en:'Search episode'})}
                value={episodeSearchQuery}
                onChange={(e) => setEpisodeSearchQuery(e.target.value)}
                placeholder={pickLang(lang, {
                  es: `Ir al cap. # (1–${allSeasonEpisodes.length}) o buscar título...`,
                  ca: `Anar al cap. # (1–${allSeasonEpisodes.length}) o cercar títol...`,
                  en: `Jump to ep # (1–${allSeasonEpisodes.length}) or search title...`,
                })}
                className="w-full h-11 pl-10 pr-12 rounded-xl bg-[#14141C] focus:ring-2 focus:ring-[#9146FF]/60 text-xs sm:text-sm text-white placeholder:text-zinc-500 outline-none transition-all"
              />
              {episodeSearchQuery && (
                <button
                  type="button"
                  onClick={() => setEpisodeSearchQuery('')}
                  aria-label={pickLang(lang, {
                    es: 'Limpiar búsqueda de capítulo',
                    ca: 'Netejar cerca de capítol',
                    en: 'Clear episode search',
                  })}
                  className="w-11 h-11 rounded-lg hover:bg-white/10 text-zinc-400 hover:text-white flex items-center justify-center absolute right-1.5 top-1/2 -translate-y-1/2 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            {!trimmedEpQuery && totalChunks > 1 && (
              <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
                {Array.from({ length: totalChunks }).map((_, chunkIdx) => {
                  const startIdx = chunkIdx * EPISODE_CHUNK_SIZE;
                  const chunkSlice = orderedEpisodes.slice(
                    startIdx,
                    startIdx + EPISODE_CHUNK_SIZE
                  );
                  if (chunkSlice.length === 0) return null;
                  const firstEpNum = chunkSlice[0].episodeNumber;
                  const lastEpNum = chunkSlice[chunkSlice.length - 1].episodeNumber;
                  const isCurrentChunk = safeRangeStart === startIdx;
                  return (
                    <button
                      key={startIdx}
                      aria-pressed={isCurrentChunk}
                      type="button"
                      onClick={() => {
                        triggerHaptic('light');
                        setEpisodeRangeStart(startIdx);
                        episodeListScrollRef.current?.scrollTo({ top: 0, behavior: window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' });
                      }}
                      className={`min-h-10 px-3.5 rounded-xl text-xs font-semibold tabular-nums whitespace-nowrap shrink-0 cursor-pointer active:scale-95 transition-colors ${
                        isCurrentChunk
                          ? 'bg-white text-zinc-950'
                          : 'bg-[#14141C] hover:bg-[#1C1C26] text-zinc-300'
                      }`}
                    >
                      {firstEpNum === lastEpNum
                        ? `Cap. ${firstEpNum}`
                        : `${firstEpNum} – ${lastEpNum}`}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}

        <div
          ref={episodeListScrollRef}
          className="rtv-episode-scroll flex-1 overflow-y-auto px-4 py-3.5 sm:px-6 sm:py-4 space-y-3 pb-[max(1.75rem,env(safe-area-inset-bottom))] custom-scrollbar"
        >
          <div className="flex items-center justify-between gap-3 text-xs text-zinc-300">
            <span>
              {pickLang(lang, {
                es: 'Elige un episodio para buscar fuentes en',
                ca: 'Tria un episodi per cercar fonts a',
                en: 'Choose an episode to search for sources on',
              })} Movidy · SeriesMetro · Gnula
            </span>
            {directProvider && (
              <button type="button" onClick={directProvider.open}
                className="min-h-11 shrink-0 max-w-[45%] rounded-xl bg-white/10 px-3 font-semibold text-white hover:bg-white/15">
                {pickLang(lang, { es: 'Abrir', ca: 'Obre', en: 'Open' })} {directProvider.name}
              </button>
            )}
          </div>
          {loadingSeriesDetails ? (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-2.5">
              {Array.from({ length: 6 }).map((_, idx) => (
                <div
                  key={idx}
                  className="rtv-episode-placeholder skeleton-shimmer"
                />
              ))}
            </div>
          ) : allSeasonEpisodes.length === 0 ? (
            <div className="py-12 text-center rounded-2xl bg-[#121218] px-4 space-y-3">
              <Tv className="w-7 h-7 text-zinc-500 mx-auto" />
              <p className="text-sm font-semibold text-white">
                {selectedSeries.episodeLoadFailed ? pickLang(lang, {
                  es: 'No se pudieron cargar los episodios. Vuelve a intentarlo.',
                  ca: 'No s’han pogut carregar els episodis. Torna-ho a provar.',
                  en: 'Episodes could not be loaded. Please try again.',
                }) : pickLang(lang, {
                  es: 'No hay capítulos listados en esta temporada todavía',
                  ca: 'Encara no hi ha capítols llistats en aquesta temporada',
                  en: 'No episodes listed for this season yet',
                })}
              </p>
              <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    triggerHaptic('light');
                    onOpenSeriesDetails(selectedSeries.tmdbId, selectedSeries.activeSeason || 1);
                  }}
                  className="min-h-10 px-4 rounded-xl bg-white hover:bg-zinc-200 text-xs font-bold text-black cursor-pointer"
                >
                  {pickLang(lang, { es: 'Reintentar carga', ca: 'Reintentar càrrega', en: 'Retry loading' })}
                </button>
                {selectedSeries.activeSeason !== 1 && (
                  <button
                    type="button"
                    onClick={() => {
                      triggerHaptic('light');
                      onOpenSeriesDetails(selectedSeries.tmdbId, 1);
                    }}
                    className="min-h-10 px-4 rounded-xl bg-white/[0.08] hover:bg-white/[0.15] text-xs font-semibold text-white cursor-pointer"
                  >
                    {pickLang(lang, { es: 'Ir a Temporada 1', ca: 'Anar a Temporada 1', en: 'Go to Season 1' })}
                  </button>
                )}
              </div>
            </div>
          ) : visibleEpisodes.length === 0 ? (
            <div className="py-10 text-center rounded-2xl bg-[#121218] px-4 space-y-2">
              <Search className="w-6 h-6 text-zinc-500 mx-auto" />
              <p className="text-sm font-semibold text-white">
                {pickLang(lang, {
                  es: `No se encontró ningún capítulo para "${trimmedEpQuery}"`,
                  ca: `No s’ha trobat cap capítol per a "${trimmedEpQuery}"`,
                  en: `No episodes matching "${trimmedEpQuery}"`,
                })}
              </p>
              <button
                type="button"
                onClick={() => setEpisodeSearchQuery('')}
                className="min-h-[38px] px-4 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-semibold text-white cursor-pointer"
              >
                {pickLang(lang, {
                  es: 'Ver todos los capítulos',
                  ca: 'Veure tots els capítols',
                  en: 'Show all episodes',
                })}
              </button>
            </div>
          ) : (
            <>
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
                {visibleEpisodes.map((ep) => {
                  const epLoadId = `tv-${selectedSeries.tmdbId}-${ep.seasonNumber}-${ep.episodeNumber}`;
                  const isExtractingEp = loadingItemId === epLoadId;
                  const epHistory = watchHistory.find(
                    (h) => sanitizeItemKey(h.id) === sanitizeItemKey(epLoadId)
                  );
                  const epResume = epHistory?.resumeTimeSec || 0;
                  const epDur = epHistory?.durationSec || 0;
                  const epProgressPct =
                    epResume > 5
                      ? epDur > 60
                        ? Math.min(96, Math.max(8, Math.round((epResume / epDur) * 100)))
                        : 30
                      : 0;

                  const rawTitle = (ep.title || '').trim();
                  const isRedundantEpTitle =
                    !rawTitle ||
                    new RegExp(
                      `^(episodio|episode|cap[ií]tulo|cap\\.?)\\s*0*${ep.episodeNumber}$`,
                      'i'
                    ).test(rawTitle);
                  const displayEpHeading = isRedundantEpTitle
                    ? pickLang(lang, {
                        es: `Capítulo ${ep.episodeNumber}`,
                        ca: `Capítol ${ep.episodeNumber}`,
                        en: `Episode ${ep.episodeNumber}`,
                      })
                    : `${ep.episodeNumber}. ${rawTitle}`;

                  const isHighlightedEp = Boolean(
                    highlightedEpisodeNumber && ep.episodeNumber === highlightedEpisodeNumber
                  );
                  const todayIso = new Date().toISOString().slice(0, 10);
                  const isUnreleasedEp = Boolean(
                    ep.airDate && /^\d{4}-\d{2}-\d{2}$/.test(ep.airDate) && ep.airDate > todayIso
                  );
                  const formattedAirDate =
                    ep.airDate && /^\d{4}-\d{2}-\d{2}$/.test(ep.airDate)
                      ? `${ep.airDate.slice(8, 10)}/${ep.airDate.slice(5, 7)}/${ep.airDate.slice(0, 4)}`
                      : ep.airDate || '';

                  return (
                    <div
                      key={ep.id}
                      className={`rtv-episode-card group relative min-w-0 text-left rounded-2xl p-3.5 flex items-start gap-3 transition-colors ${
                        isHighlightedEp
                          ? 'ring-2 ring-[#9146FF] bg-[#1A152B]'
                          : isUnreleasedEp
                          ? 'bg-[#121218]/75 hover:bg-[#191922] opacity-85'
                          : 'bg-[#121218] hover:bg-[#191922]'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => {
                          if (loadingItemId || loadingSeriesDetails) return;
                          triggerHaptic('success');
                          onPlaySeriesEpisode(
                            selectedSeries,
                            ep,
                            forceSpanishSeriesActive ? 'ES' : seriesModalLang,
                            {
                              ...(forceSpanishSeriesActive ? { forceSpanish: true } : {}),
                              scrollTop: captureListScrollTop(),
                            }
                          );
                        }}
                        disabled={Boolean(loadingItemId) || loadingSeriesDetails}
                        aria-label={`${pickLang(lang, { es: 'Reproducir', ca: 'Reproduir', en: 'Play' })} ${displayEpHeading}`}
                        className="absolute inset-0 z-0 cursor-pointer rounded-2xl focus-visible:outline-2 focus-visible:outline-[#9146FF]"
                      />

                      {/* Thumbnail 16:9 */}
                      <div className="rtv-episode-thumbnail relative w-[112px] sm:w-[144px] aspect-video rounded-xl overflow-hidden bg-black shrink-0 pointer-events-none z-[1]">
                        <PosterImage
                          src={ep.still || selectedSeries.backdrop || selectedSeries.poster}
                          alt={displayEpHeading}
                          aspect="video"
                          imgClassName="object-cover group-hover:scale-105 transition-transform duration-200"
                          fallbackIcon={<Tv className="w-5 h-5 text-zinc-400" />}
                        />

                        <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/25 to-transparent flex items-center justify-center">
                          <div className="rtv-episode-play w-8 h-8 rounded-full bg-[#9146FF]/95 text-white flex items-center justify-center shadow-md group-hover:scale-105 transition-transform">
                            {isExtractingEp ? (
                              <Loader2 className="w-4 h-4 animate-spin" />
                            ) : (
                              <Play className="w-3.5 h-3.5 fill-current ml-0.5" />
                            )}
                          </div>
                        </div>

                        <span className="absolute bottom-1.5 left-2 text-[10px] font-mono font-bold text-white tabular-nums drop-shadow">
                          Cap. {ep.episodeNumber}
                        </span>

                        {epProgressPct > 0 && (
                          <div className="absolute bottom-0 inset-x-0 h-1 bg-white/20">
                            <div
                              className={`h-full ${
                                epProgressPct >= 88 ? 'bg-emerald-400' : 'bg-[#9146FF]'
                              }`}
                              style={{
                                width: `${epProgressPct >= 88 ? 100 : epProgressPct}%`,
                              }}
                            />
                          </div>
                        )}
                      </div>

                      {/* Full-width Details Column (untruncated titles & metadata) */}
                      <div className="min-w-0 flex-1 space-y-1.5 pointer-events-none relative z-[1]">
                        <h4 className="font-display font-semibold text-sm text-white leading-snug break-words">
                          {displayEpHeading}
                        </h4>

                        <p className="text-[11px] sm:text-xs text-zinc-400/90 line-clamp-2 leading-snug">
                          {isUnreleasedEp
                            ? pickLang(lang, {
                                es: `Estreno programado el ${formattedAirDate}`,
                                ca: `Estrena programada el ${formattedAirDate}`,
                                en: `Scheduled for ${formattedAirDate}`,
                              })
                            : ep.overview ||
                              (ep.airDate
                                ? pickLang(lang, {
                                    es: `Estreno ${ep.airDate} · Toca para ver`,
                                    ca: `Estrena ${ep.airDate} · Toca per veure`,
                                    en: `Aired ${ep.airDate} · Tap to play`,
                                  })
                                : pickLang(lang, {
                                    es: 'Toca para reproducir en tu sala',
                                    ca: 'Toca per reproduir a la teva sala',
                                    en: 'Tap to play in room',
                                  }))}
                        </p>

                        <div className="flex items-center justify-between gap-2 pt-0.5">
                          <div className="min-w-0 flex-1 text-[11px] text-zinc-400 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 tabular-nums">
                            <span className="text-[#A78BFA] font-semibold">
                              T{ep.seasonNumber}
                            </span>
                            {ep.runtime ? (
                              <>
                                <span aria-hidden="true">·</span>
                                <span>{ep.runtime} min</span>
                              </>
                            ) : null}
                            {isUnreleasedEp && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="inline-flex items-center gap-1 text-amber-300 font-semibold">
                                  <Clock className="w-3 h-3 shrink-0" />
                                  <span>{formattedAirDate}</span>
                                </span>
                              </>
                            )}
                            {epProgressPct >= 88 ? (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="inline-flex items-center gap-0.5 text-emerald-400 font-semibold">
                                  <Check className="w-3 h-3 shrink-0" />
                                  <span>{pickLang(lang, { es: 'Visto', ca: 'Vist', en: 'Watched' })}</span>
                                </span>
                              </>
                            ) : epResume > 5 ? (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="text-amber-300">{formatShortTime(epResume)}</span>
                              </>
                            ) : null}
                          </div>

                          {/* Compact inline secondary actions below title */}
                          <div className="pointer-events-auto relative z-10 flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                void shareDedicatedLink({
                                  target: {
                                    kind: 'series',
                                    tmdbId: selectedSeries.tmdbId,
                                    title: selectedSeries.title,
                                    season: ep.seasonNumber,
                                    episode: ep.episodeNumber,
                                  },
                                  roomId: shareRoomId,
                                  title: `${selectedSeries.title} · ${ep.seasonNumber}x${String(
                                    ep.episodeNumber
                                  ).padStart(2, '0')}`,
                                });
                              }}
                              title={pickLang(lang, {
                                es: 'Compartir capítulo',
                                ca: 'Compartir capítol',
                                en: 'Share episode',
                              })}
                              aria-label={pickLang(lang, {
                                es: 'Compartir capítulo',
                                ca: 'Compartir capítol',
                                en: 'Share episode',
                              })}
                              className="min-h-10 min-w-10 rounded-xl bg-white/[0.06] hover:bg-white/[0.14] text-zinc-300 hover:text-white flex items-center justify-center shrink-0 cursor-pointer active:scale-95 transition-colors"
                            >
                              <Share2 className="w-3.5 h-3.5 text-[#A78BFA]" />
                            </button>

                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                triggerHaptic('success');
                                onAddToQueue({
                                  kind: 'tv',
                                  title: `${selectedSeries.title} · ${ep.seasonNumber}x${String(
                                    ep.episodeNumber
                                  ).padStart(2, '0')}`,
                                  subtitle: `${rawTitle || `Capítulo ${ep.episodeNumber}`} (${seriesModalLang})`,
                                  poster: ep.still || selectedSeries.poster,
                                  tmdbId: selectedSeries.tmdbId,
                                  season: ep.seasonNumber,
                                  episode: ep.episodeNumber,
                                  preferLang: seriesModalLang as 'ES' | 'LAT' | 'VOSE' | 'EN',
                                });
                              }}
                              title={t.addToQueue}
                              aria-label={t.addToQueue}
                              className="min-h-10 min-w-10 rounded-xl bg-white/[0.06] hover:bg-white/[0.14] text-zinc-300 hover:text-white flex items-center justify-center shrink-0 cursor-pointer active:scale-95 transition-colors"
                            >
                              <Plus className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>

              {!trimmedEpQuery && totalChunks > 1 && (
                <div className="pt-2 flex items-center justify-between gap-2 border-t border-white/[0.06]">
                  <button
                    type="button"
                    disabled={safeRangeStart === 0}
                    onClick={() => {
                      triggerHaptic('light');
                      setEpisodeRangeStart(Math.max(0, safeRangeStart - EPISODE_CHUNK_SIZE));
                      episodeListScrollRef.current?.scrollTo({ top: 0, behavior: window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' });
                    }}
                    className="min-h-[44px] px-3.5 rounded-xl bg-[#14141C] hover:bg-[#1C1C26] disabled:opacity-35 disabled:pointer-events-none text-xs font-semibold text-white flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
                  >
                    <ChevronLeft className="w-4 h-4" />
                    <span>
                      {pickLang(lang, {
                        es: 'Anteriores 50',
                        ca: 'Anteriors 50',
                        en: 'Previous 50',
                      })}
                    </span>
                  </button>

                  <span className="text-xs text-zinc-400 tabular-nums text-center">
                    {safeRangeStart + 1}–
                    {Math.min(orderedEpisodes.length, safeRangeStart + EPISODE_CHUNK_SIZE)}{' '}
                    {pickLang(lang, { es: 'de', ca: 'de', en: 'of' })} {orderedEpisodes.length}
                  </span>

                  <button
                    type="button"
                    disabled={safeRangeStart + EPISODE_CHUNK_SIZE >= orderedEpisodes.length}
                    onClick={() => {
                      triggerHaptic('light');
                      setEpisodeRangeStart(safeRangeStart + EPISODE_CHUNK_SIZE);
                      episodeListScrollRef.current?.scrollTo({ top: 0, behavior: window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' });
                    }}
                    className="min-h-[44px] px-3.5 rounded-xl bg-[#14141C] hover:bg-[#1C1C26] disabled:opacity-35 disabled:pointer-events-none text-xs font-semibold text-white flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
                  >
                    <span>
                      {pickLang(lang, {
                        es: 'Siguientes 50',
                        ca: 'Següents 50',
                        en: 'Next 50',
                      })}
                    </span>
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>
              )}
            </>
          )}
        </div>
      </motion.div>
    </motion.div>
  );
};
