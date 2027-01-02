import { FeatureTitle } from '../design-system/FeatureTitle';
import { dismissDetails, SheetGrip } from '../design-system/SheetGrip';
import { warmCatalog } from '../utils/warmCatalog';
import { LanguageLoadingProgress } from './catalog/LanguageLoadingProgress';
import { getTheatricalReleaseState } from '../utils/theatricalRelease';
import { movieRequest } from '../utils/movieRequest';
import { checkIsNestedSandboxFrame } from '../utils/appSessionHelpers';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Play, Bookmark, Plus, Share2, Clapperboard, RotateCw, ChevronDown, Bell, BellRing } from 'lucide-react';
import { useAppStore } from '../store/useAppStore';
import {
  AppLanguage,
  CatalogMovie,
  MediaRichDetails,
  RoomQueueItem,
} from '../types';
import { triggerHaptic } from '../utils/haptics';
import { pickLang } from '../utils/i18n';
import { stripScraperBoilerplate } from '../utils/editorialText';
import { safeFetchJson } from '../utils/safeFetchJson';
import { extractSafeAmbientColor } from '../utils/imageUrl';
import { useCineStore } from '../core/cine/useCineStore';
import { fallbackAmbientFromSeed, getCachedAmbient } from '../core/cine/colorExtractor';
import { shareDedicatedLink } from '../utils/shareDedicatedLink';
import { setSeoJsonLd, clearSeoJsonLd } from '../utils/seoJsonLd';
import { useFocusTrap } from '../utils/useFocusTrap';
import { useSuppressFloatingBubble } from '../utils/useSuppressFloatingBubble';
import {
  acquireSingleHardwareDecoder,
  formatYouTubeEmbedErrorMessage,
  normalizeAndValidateVideoSource,
  releaseHardwareDecoder,
  releaseIframeElement,
  type VideoModuleState,
} from '../utils/videoPlaybackStateMachine';
import { useBackInterceptor } from '../lib/backInterceptor';
import { DetailsCastSkeleton } from './ui/Skeleton';
import { upgradeTmdbArtwork } from '../utils/artworkUrl';
import {
  AUDIO_LANGUAGE_OPTIONS,
  MediaDetailsCastAndSimilar,
  MediaDetailsHero,
} from './catalog/MediaDetailsSections';
import { MovieSubtitlesPanel } from './catalog/MovieSubtitlesPanel';

export type MovieAudioLangPreference = 'ES' | 'LAT' | 'VOSE' | 'EN';



interface MediaDetailsModalProps {
  item: CatalogMovie | null;
  lang: AppLanguage;
  shareRoomId?: string;
  defaultAudioLang?: MovieAudioLangPreference;
  isBookmarked: boolean;
  onClose: () => void;
  onPlayMovie: (
    movie: CatalogMovie,
    preferLang: MovieAudioLangPreference,
    opts?: { forceSpanish?: boolean }
  ) => void;
  onOpenSeriesEpisodes: (tmdbId: number, forceSpanish?: boolean) => void;
  onToggleBookmark: (movie: CatalogMovie) => void;
  onAddToQueue: (item: Omit<RoomQueueItem, 'id' | 'addedBy'>) => void;
  onSelectSimilar: (movie: CatalogMovie) => void;
}

export const MediaDetailsModal: React.FC<MediaDetailsModalProps> = ({
  item,
  lang,
  shareRoomId,
  defaultAudioLang = 'ES',
  isBookmarked,
  onClose,
  onPlayMovie,
  onOpenSeriesEpisodes,
  onToggleBookmark,
  onAddToQueue,
  onSelectSimilar,
}) => {
  const [details, setDetails] = useState<MediaRichDetails | null>(null);
  const [loading, setLoading] = useState(true);
  const [playTrailer, setPlayTrailer] = useState(false);
  const [trailerMuted, setTrailerMuted] = useState(false);
  const [trailerState, setTrailerState] = useState<VideoModuleState>({ status: 'idle' });
  const [trailerRetryNonce, setTrailerRetryNonce] = useState(0);
  const [queuedFeedback, setQueuedFeedback] = useState(false);
  const [releaseAlertActive, setReleaseAlertActive] = useState(false);
  const [releaseAlertBusy, setReleaseAlertBusy] = useState(false);
  const [subtitlesOpen, setSubtitlesOpen] = useState(false);
  const resolvedTmdbForAlert = Number(item?.tmdbId || details?.tmdbId || 0);

  // Mejora 85 (oleada 9): JSON-LD dinámico de la ficha (Movie/TVSeries + VideoObject).
  // Se reinyecta cuando cargan los detalles enriquecidos y se retira al cerrar.
  useEffect(() => {
    if (!item) return;
    const rating = Number.parseFloat(details?.rating || item.rating || '');
    setSeoJsonLd({
      title: details?.title || item.title,
      description: stripScraperBoilerplate(details?.overview || item.overview || ''),
      poster: details?.poster || item.poster,
      releaseYear: details?.year || item.year || item.releaseDate,
      genres: details?.genres?.length ? details.genres : item.genres,
      ratingValue: Number.isFinite(rating) ? rating : undefined,
      mediaType: details?.mediaType || item.mediaType,
    });
    return () => clearSeoJsonLd();
  }, [item, details]);

  useEffect(() => {
    setSubtitlesOpen(false);
    if (!resolvedTmdbForAlert) {
      setReleaseAlertActive(false);
      return;
    }
    try {
      const raw = localStorage.getItem('rtv_release_hd_alerts_v1');
      const ids = raw ? (JSON.parse(raw) as number[]) : [];
      setReleaseAlertActive(Array.isArray(ids) && ids.includes(resolvedTmdbForAlert));
    } catch {
      setReleaseAlertActive(false);
    }
  }, [resolvedTmdbForAlert]);

  const handleToggleReleaseAlert = useCallback(async (releaseDateIso?: string) => {
    if (!item || !resolvedTmdbForAlert || releaseAlertBusy) return;
    triggerHaptic('medium');
    setReleaseAlertBusy(true);
    const next = !releaseAlertActive;
    setReleaseAlertActive(next);
    try {
      const raw = localStorage.getItem('rtv_release_hd_alerts_v1');
      const existing = new Set<number>(raw ? (JSON.parse(raw) as number[]) : []);
      if (next) existing.add(resolvedTmdbForAlert);
      else existing.delete(resolvedTmdbForAlert);
      localStorage.setItem('rtv_release_hd_alerts_v1', JSON.stringify(Array.from(existing)));
    } catch {
      // Ignore storage quota
    }
    try {
      if (next) {
        await fetch('/api/catalog/release-alerts', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            tmdbId: resolvedTmdbForAlert,
            title: item.title || details?.title || 'Película',
            releaseDate: releaseDateIso || details?.releaseDate || item.releaseDate || null,
          }),
        });
      } else {
        await fetch(`/api/catalog/release-alerts/${resolvedTmdbForAlert}`, {
          method: 'DELETE',
        });
      }
    } catch {
      // Local state still saved cleanly
    } finally {
      setReleaseAlertBusy(false);
    }
  }, [item, details, resolvedTmdbForAlert, releaseAlertActive, releaseAlertBusy]);
  const [selectedAudioLang, setSelectedAudioLang] =
    useState<MovieAudioLangPreference>(defaultAudioLang);
  const trailerIframeRef = useRef<HTMLIFrameElement | null>(null);
  const unmuteTimersRef = useRef<number[]>([]);
  const queuedFeedbackTimerRef = useRef<number | null>(null);
  const dialogRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    return () => {
      if (queuedFeedbackTimerRef.current !== null) {
        window.clearTimeout(queuedFeedbackTimerRef.current);
      }
    };
  }, []);

  const closeDetails = useCallback(() => dismissDetails(dialogRef.current, onClose), [onClose]);
  const handleEscapeTarget = useCallback(() => {
    if (playTrailer) {
      setPlayTrailer(false);
    } else {
      closeDetails();
    }
  }, [playTrailer, closeDetails]);

  useFocusTrap(Boolean(item), handleEscapeTarget, dialogRef);
  useSuppressFloatingBubble(Boolean(item));
  useBackInterceptor(Boolean(item && playTrailer), 'media-details-trailer', () => setPlayTrailer(false), {
    priority: 17,
  });
  useBackInterceptor(Boolean(item), 'media-details-modal', closeDetails, {
    priority: 15,
    lockScroll: true,
  });

  useEffect(() => {
    if (!item) return;
    useCineStore.getState().setScrollSuspended(true);
    return () => {
      useCineStore.getState().setScrollSuspended(false);
    };
  }, [item]);

  const clearTrailerTimers = useCallback(() => {
    for (const timerId of unmuteTimersRef.current) {
      window.clearTimeout(timerId);
    }
    unmuteTimersRef.current = [];
  }, []);

  const sendTrailerCommand = useCallback((func: string, args: unknown[] = []) => {
    const win = trailerIframeRef.current?.contentWindow;
    if (!win) return;
    try {
      win.postMessage(JSON.stringify({ event: 'command', func, args }), '*');
    } catch {
      // ignore
    }
  }, []);

  const unmuteAndPlayTrailer = useCallback(() => {
    sendTrailerCommand('unMute', []);
    sendTrailerCommand('setVolume', [100]);
    sendTrailerCommand('playVideo', []);
    setTrailerMuted(false);
  }, [sendTrailerCommand]);

  const handleToggleTrailerMute = useCallback(() => {
    triggerHaptic('light');
    if (trailerMuted) {
      unmuteAndPlayTrailer();
    } else {
      sendTrailerCommand('mute', []);
      setTrailerMuted(true);
    }
  }, [trailerMuted, unmuteAndPlayTrailer, sendTrailerCommand]);

  const validatedTrailer = details?.trailerKey
    ? normalizeAndValidateVideoSource(details.trailerKey, 'youtube')
    : null;
  const trailerEmbedUrl =
    playTrailer && validatedTrailer?.valid && validatedTrailer.normalizedUrl
      ? `https://www.youtube.com/embed/${validatedTrailer.normalizedUrl}?enablejsapi=1&autoplay=1&mute=0&rel=0&modestbranding=1&playsinline=1&origin=${encodeURIComponent(
          typeof window !== 'undefined' ? window.location.origin : ''
        )}`
      : null;

  const handleTrailerIframeLoad = useCallback(() => {
    clearTrailerTimers();
    setTrailerState({ status: 'playing' });
    try {
      trailerIframeRef.current?.contentWindow?.postMessage(
        JSON.stringify({ event: 'listening' }),
        '*'
      );
    } catch {
      // ignore cross-origin restrictions
    }
    unmuteAndPlayTrailer();
    unmuteTimersRef.current.push(
      window.setTimeout(unmuteAndPlayTrailer, 350),
      window.setTimeout(unmuteAndPlayTrailer, 950)
    );
  }, [clearTrailerTimers, unmuteAndPlayTrailer]);

  const handleRetryTrailer = useCallback(() => {
    triggerHaptic('light');
    setTrailerState({ status: 'loading', label: 'Cargando tráiler...' });
    setTrailerRetryNonce((n) => n + 1);
  }, []);

  useEffect(() => {
    const iframeEl = trailerIframeRef.current;
    if (!playTrailer || !details?.trailerKey) {
      clearTrailerTimers();
      setTrailerState({ status: 'idle' });
      releaseHardwareDecoder('media-details-trailer');
      if (iframeEl) releaseIframeElement(iframeEl);
      return;
    }

    const validation = normalizeAndValidateVideoSource(details.trailerKey, 'youtube');
    if (!validation.valid) {
      releaseHardwareDecoder('media-details-trailer');
      setTrailerState({
        status: 'error',
        kind: 'codec_unsupported',
        message: 'La clave del tráiler no es válida.',
        retryable: true,
      });
      return;
    }

    const releaseDecoderSlot = acquireSingleHardwareDecoder('media-details-trailer', () => {
      clearTrailerTimers();
      if (trailerIframeRef.current) releaseIframeElement(trailerIframeRef.current);
    });

    setTrailerState({ status: 'loading', label: 'Cargando tráiler...' });

    const onMessage = (event: MessageEvent) => {
      if (!event.origin.includes('youtube.com')) return;
      try {
        const data = typeof event.data === 'string' ? JSON.parse(event.data) : event.data;
        if (!data || typeof data !== 'object') return;
        if (data.event === 'onError' && typeof data.info === 'number') {
          clearTrailerTimers();
          setTrailerState({
            status: 'error',
            kind: 'embed_blocked',
            message: formatYouTubeEmbedErrorMessage(data.info),
            retryable: true,
          });
        } else if (data.event === 'onReady' || data.event === 'onStateChange') {
          setTrailerState((prev) => (prev.status === 'error' ? prev : { status: 'playing' }));
        }
      } catch {
        // ignore non-JSON messages
      }
    };
    window.addEventListener('message', onMessage);

    return () => {
      window.removeEventListener('message', onMessage);
      clearTrailerTimers();
      releaseDecoderSlot();
      if (iframeEl) releaseIframeElement(iframeEl);
    };
  }, [playTrailer, details?.trailerKey, trailerRetryNonce, clearTrailerTimers]);

  useEffect(() => {
    setSelectedAudioLang(defaultAudioLang);
  }, [defaultAudioLang, item?.id]);

  useEffect(() => {
    if (!item) {
      setLoading(true);
      setDetails(null);
      return;
    }
    const ctrl = new AbortController();
    const detailsAbortTimer = window.setTimeout(() => {
      ctrl.abort();
    }, 8_500);
    setDetails(null);
    setLoading(true);
    setPlayTrailer(false);
    setQueuedFeedback(false);

    const mediaType = item.mediaType === 'tv' ? 'tv' : 'movie';
    const idSegment = item.tmdbId || 0;
    const movidyParam = item.movidyUrl ? `&movidyUrl=${encodeURIComponent(item.movidyUrl)}` : '';
    const gnulaParam = item.gnulaUrl ? `&gnulaUrl=${encodeURIComponent(item.gnulaUrl)}` : '';
    const vestParam = item.vestUrl ? `&vestUrl=${encodeURIComponent(item.vestUrl)}` : '';
    const yearParam =
      item.year && /^\d{4}$/.test(String(item.year).trim())
        ? `&year=${encodeURIComponent(String(item.year).trim())}`
        : '';
    safeFetchJson<{ success?: boolean; details?: MediaRichDetails }>(
      `/api/catalog/details/${mediaType}/${idSegment}?lang=${lang}&title=${encodeURIComponent(
        item.title || ''
      )}${yearParam}${movidyParam}${gnulaParam}${vestParam}`,
      { signal: ctrl.signal }
    )
      .then(({ data }) => {
        if (!ctrl.signal.aborted && data?.success && data?.details) {
          const nextDetails: MediaRichDetails = data.details;
          setDetails(nextDetails);
          const avail = nextDetails.availableLanguages;
          if (Array.isArray(avail) && avail.length > 0) {
            setSelectedAudioLang((prev) =>
              avail.includes(defaultAudioLang)
                ? defaultAudioLang
                : avail.includes(prev)
                ? prev
                : avail[0]
            );
          }
        }
      })
      .catch(() => {})
      .finally(() => {
        window.clearTimeout(detailsAbortTimer);
        setLoading(false);
      });

    return () => {
      window.clearTimeout(detailsAbortTimer);
      ctrl.abort();
    };
  }, [item?.id, item?.tmdbId, item?.mediaType, item?.title, item?.movidyUrl, item?.gnulaUrl, item?.vestUrl, lang, defaultAudioLang]);

  // Wait for this title's audio probe. The episode sheet owns series warmup.
  useEffect(() => {
    if (!item || loading || !details || (details.mediaType || item.mediaType) === 'tv' ||
        !details.availableLanguages?.includes(selectedAudioLang)) return;
    if (getTheatricalReleaseState(
      { ...item, releaseDate: details.releaseDate || item.releaseDate }, lang,
      { availableLanguages: details.availableLanguages }
    )?.isTheatricalOnly) return;
    return warmCatalog(movieRequest({
      ...item, tmdbId: item.tmdbId || details.tmdbId,
      originalTitle: item.originalTitle || details.originalTitle,
      year: item.year && item.year !== 'HD' ? item.year : details.year || item.year,
    }, selectedAudioLang, checkIsNestedSandboxFrame()));
  }, [item, details, loading, selectedAudioLang, lang]);

  if (!item) return null;

  const isSeries = (details?.mediaType || item.mediaType) === 'tv';
  const title =
    item.title ||
    details?.title ||
    pickLang(lang, { es: 'Película', ca: 'Pel·lícula', en: 'Movie' });
  const year = (item.year && item.year !== 'HD' ? item.year : details?.year) || item.year || 'HD';
  const rawRating = details?.rating || item.rating;
  const parsedRatingNum = rawRating != null && String(rawRating).trim() !== ''
    ? Number(String(rawRating).replace(',', '.'))
    : NaN;
  const rating = Number.isFinite(parsedRatingNum) && parsedRatingNum > 0
    ? parsedRatingNum.toFixed(1)
    : rawRating;
  const overview = stripScraperBoilerplate(details?.overview || item.overview);
  const rawBackdrop = details?.backdrop || item.backdrop || item.poster;
  const backdrop = upgradeTmdbArtwork(rawBackdrop, 'w1280');
  const probedLanguages = Array.isArray(details?.availableLanguages) ? details.availableLanguages : [];
  const availableLangSet = new Set<MovieAudioLangPreference>(probedLanguages);
  const checkingLanguages = loading;
  const visibleAudioOptions = AUDIO_LANGUAGE_OPTIONS.filter(opt => availableLangSet.has(opt.code));

  function playAudio(code: MovieAudioLangPreference, forceSpanish = false) {
    if (!item) return;
    if (isSeries) {
      const id = item.tmdbId || details?.tmdbId || 0;
      onClose();
      onOpenSeriesEpisodes(id, forceSpanish);
      return;
    }
    triggerHaptic('success');
    const resolvedMediaType = details?.mediaType || item.mediaType;
    const resolvedTmdbId = item.tmdbId || details?.tmdbId;
    const enrichedMovie: CatalogMovie = {
      ...item,
      mediaType: resolvedMediaType,
      tmdbId: resolvedTmdbId,
      movidyUrl: item.movidyUrl || details?.movidyUrl,
      gnulaUrl: item.gnulaUrl || details?.gnulaUrl,
      originalTitle: item.originalTitle || details?.originalTitle,
      year:
        item.year && item.year !== 'HD'
          ? item.year
          : details?.year || item.year,
    };
    onClose();
    onPlayMovie(enrichedMovie, code, forceSpanish ? { forceSpanish: true } : undefined);
  }

  const cachedAmbient = backdrop ? getCachedAmbient(backdrop) : null;
  const ambientGlow =
    details?.dominantColor ||
    cachedAmbient?.oklch ||
    fallbackAmbientFromSeed(title).oklch ||
    extractSafeAmbientColor(title);


  return (
    <div
      role="dialog"
      aria-modal="true"
      data-tv-modal="true"
      aria-label={title}
      onClick={closeDetails}
      className="fixed inset-0 z-[65] bg-black/85 sm:backdrop-blur-sm flex items-end sm:items-center justify-center sm:p-4"
    >
      <div
        ref={dialogRef}
        tabIndex={-1}
        onClick={(e) => e.stopPropagation()}
        style={{ ['--ambient-poster-glow' as string]: ambientGlow }}
        className="rtv-media-details w-full sm:max-w-[1040px] max-h-[94dvh] sm:max-h-[90dvh] rounded-t-3xl sm:rounded-3xl bg-[#0B0B10] ring-1 ring-white/[0.06] shadow-[0_32px_100px_rgba(0,0,0,0.92)] flex flex-col overflow-hidden outline-none"
      >
        <SheetGrip dismiss={onClose} fromPoster />
        <MediaDetailsHero
          lang={lang}
          title={title}
          isSeries={isSeries}
          backdrop={backdrop}
          details={details}
          playTrailer={playTrailer}
          trailerMuted={trailerMuted}
          trailerState={trailerState}
          trailerRetryNonce={trailerRetryNonce}
          trailerEmbedUrl={trailerEmbedUrl}
          trailerIframeRef={trailerIframeRef}
          onTrailerIframeLoad={handleTrailerIframeLoad}
          onRetryTrailer={handleRetryTrailer}
          onToggleTrailerMute={handleToggleTrailerMute}
          setPlayTrailer={setPlayTrailer}
          setTrailerMuted={setTrailerMuted}
          onClose={closeDetails}
        />

        {/* Scrollable Details Body */}
        <div className="rtv-media-body flex-1 overflow-y-auto px-5 sm:px-9 py-4 sm:py-6 space-y-5 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
          <div className="space-y-3">
            <h2 className="font-display font-extrabold text-2xl sm:text-4xl tracking-tight text-white leading-tight">
              <FeatureTitle item={{ title, logoUrl: details?.logoUrl }} />
            </h2>

            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs sm:text-sm text-[var(--text-secondary)]">
              <span className="font-semibold text-zinc-200">
                {isSeries
                  ? pickLang(lang, { es: 'Serie', ca: 'Sèrie', en: 'Series' })
                  : pickLang(lang, { es: 'Película', ca: 'Pel·lícula', en: 'Movie' })}
              </span>
              {(details?.watchProviders?.length || item.platform) ? (
                <>
                  <span className="text-zinc-600">·</span>
                  <span className="font-semibold text-white">
                    {details?.watchProviders?.length
                      ? details.watchProviders.slice(0, 3).join(' · ')
                      : item.platform}
                  </span>
                </>
              ) : null}
              {year && (
                <>
                  <span className="text-zinc-600">·</span>
                  <span className="text-zinc-200 tabular-nums">{year}</span>
                </>
              )}
              {rating && (
                <>
                  <span className="text-zinc-600">·</span>
                  <span className="text-amber-300 font-semibold tabular-nums">
                    ★ {rating}
                  </span>
                </>
              )}
              {details?.runtimeText && (
                <>
                  <span className="text-zinc-600">·</span>
                  <span>{details.runtimeText}</span>
                </>
              )}
              {details?.genres?.length ? (
                <>
                  <span className="text-zinc-600">·</span>
                  <span>{details.genres.slice(0, 3).join(', ')}</span>
                </>
              ) : null}
            </div>

            {details?.tagline && (
              <p className="text-xs sm:text-sm italic text-zinc-400">
                “{details.tagline.replace(/^["'«“”»\s]+|["'«“”»\s]+$/g, '')}”
              </p>
            )}

            {/* Pre-Screening Audio & Language Selector — visibly disables unavailable tracks (T-05) */}
            {(() => {
              const theatrical = !isSeries
                ? getTheatricalReleaseState(
                    { ...item, releaseDate: details?.releaseDate || item.releaseDate },
                    lang,
                    { availableLanguages: details?.availableLanguages }
                  )
                : null;
              if (theatrical?.isTheatricalOnly) {
                return (
                  <div
                    role="status"
                    className="mt-1 rounded-2xl bg-amber-500/10 border border-amber-400/35 px-4 py-3 text-xs sm:text-sm text-amber-200 flex items-start gap-2.5"
                  >
                    <Clapperboard className="w-4 h-4 text-amber-300 shrink-0 mt-0.5" aria-hidden="true" />
                    <div className="space-y-0.5">
                      <p className="font-bold text-amber-300">{theatrical.badgeText}</p>
                      <p className="text-amber-100/90 leading-snug">{theatrical.noticeText}</p>
                    </div>
                  </div>
                );
              }
              if (isSeries) return null;
              return (
                <div className="pt-1 space-y-2" aria-live="polite">
                  <LanguageLoadingProgress key={item.id} lang={lang} active={checkingLanguages} confirmed={visibleAudioOptions.length > 0} />
                  {!checkingLanguages && visibleAudioOptions.length > 0 && <>
                    <p className="text-sm font-semibold text-zinc-200">
                      {pickLang(lang, { es: 'Reproducir en', ca: 'Reproduir en', en: 'Play in' })}
                    </p>
                    <div className="flex flex-wrap gap-2">
                      {visibleAudioOptions.map(opt => (
                        <button key={opt.code} type="button" onClick={() => playAudio(opt.code)}
                          className={'min-h-12 px-4 rounded-xl text-sm font-bold inline-flex items-center gap-2 cursor-pointer active:scale-95 transition-colors ' +
                            (opt.code === selectedAudioLang ? 'bg-white hover:bg-zinc-200 text-black' : 'bg-white/[0.08] hover:bg-white/[0.15] border border-white/[0.10] text-white')}>
                          <Play size={16} fill="currentColor"/>
                          {pickLang(lang, { es: opt.labelEs, ca: opt.labelCa, en: opt.labelEn })}
                        </button>
                      ))}
                    </div>
                  </>}
                  {!checkingLanguages && !visibleAudioOptions.length && <p className="text-xs text-zinc-400">
                    {pickLang(lang,{es:'Idiomas sin confirmar. Puedes buscar una fuente directamente.',ca:'Idiomes sense confirmar. Pots cercar una font.',en:'Languages unconfirmed. Search for a source directly.'})}
                  </p>}
                </div>
              );
            })()}

            {/* Action Buttons Row */}
            <div className="rtv-details-actions pt-2 flex flex-wrap items-center gap-2.5">
              {isSeries ? (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      const id = item.tmdbId || details?.tmdbId || 0;
                      triggerHaptic('success');
                      onClose();
                      onOpenSeriesEpisodes(id);
                    }}
                    className="rtv-cta-primary min-h-[48px] px-6 rounded-xl text-sm sm:text-base font-semibold flex items-center gap-2 cursor-pointer transition-all active:scale-95"
                  >
                    <Play className="w-4 h-4 fill-current shrink-0" />
                    <span>
                      {pickLang(lang, {
                        es: 'Ver episodios',
                        ca: 'Veure episodis',
                        en: 'Episodes',
                      })}
                    </span>
                  </button>

                </>
              ) : (() => {
                const theatricalBtn = getTheatricalReleaseState(
                  { ...item, releaseDate: details?.releaseDate || item.releaseDate },
                  lang,
                  { availableLanguages: details?.availableLanguages }
                );
                if (theatricalBtn?.isTheatricalOnly) {
                  return (
                    <div className="flex flex-wrap items-center gap-2 flex-1 sm:flex-initial">
                      {resolvedTmdbForAlert > 0 && (
                        <button
                          type="button"
                          disabled={releaseAlertBusy}
                          onClick={() => void handleToggleReleaseAlert(theatricalBtn.releaseDateIso)}
                          aria-pressed={releaseAlertActive}
                          className={`min-h-[48px] px-4 rounded-xl text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-2 cursor-pointer active:scale-95 transition-colors border ${
                            releaseAlertActive
                              ? 'bg-white/[0.14] border-white/25 text-white hover:bg-white/[0.20]'
                              : 'bg-white text-black hover:bg-zinc-200 border-white'
                          }`}
                        >
                          {releaseAlertActive ? (
                            <BellRing className="w-4 h-4 shrink-0" aria-hidden="true" />
                          ) : (
                            <Bell className="w-4 h-4 shrink-0" aria-hidden="true" />
                          )}
                          <span>
                            {releaseAlertActive
                              ? pickLang(lang, {
                                  es: 'Aviso HD activo',
                                  ca: 'Avís HD actiu',
                                  en: 'HD alert active',
                                  zh: '高清提醒已开启',
                                  rif: 'Alɛlam HD yexdem',
                                })
                              : pickLang(lang, {
                                  es: 'Avísame en HD',
                                  ca: 'Avisa’m en HD',
                                  en: 'Notify me in HD',
                                  zh: '高清上线提醒我',
                                  rif: 'Ɛlem-ayi s HD',
                                })}
                          </span>
                        </button>
                      )}
                    </div>
                  );
                }
                if (visibleAudioOptions.length) return null;
                return (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      playAudio(selectedAudioLang);
                    }}
                    className="rtv-cta-primary flex-1 sm:flex-initial min-h-[48px] px-6 rounded-xl disabled:opacity-50 disabled:cursor-not-allowed text-xs sm:text-sm font-extrabold flex items-center justify-center gap-2 cursor-pointer transition-all active:scale-95 whitespace-nowrap"
                  >
                    <Play className="w-4 h-4 fill-current shrink-0" />
                    <span className="whitespace-nowrap">
                      {pickLang(lang,{es:'Buscar fuente',ca:'Cercar font',en:'Find source'})} · {selectedAudioLang}
                    </span>
                  </button>

                </>
                );
              })()}

              {!isSeries &&
                !getTheatricalReleaseState(
                  { ...item, releaseDate: details?.releaseDate || item.releaseDate },
                  lang,
                  { availableLanguages: details?.availableLanguages }
                )?.isTheatricalOnly && (
                <button
                  type="button"
                  onClick={() => {
                    triggerHaptic('success');
                    onAddToQueue({
                      kind: 'movie',
                      title: item.title,
                      subtitle: `${year || 'HD'} · ${selectedAudioLang}`,
                      poster: item.poster || details?.poster,
                      tmdbId: item.tmdbId || details?.tmdbId,
                      url:
                        item.directPlaybackUrl ||
                        item.movidyUrl ||
                        item.gnulaUrl ||
                        item.vestUrl,
                      gnulaUrl: item.gnulaUrl,
                      vestUrl: item.vestUrl,
                      preferLang: selectedAudioLang,
                    });
                    setQueuedFeedback(true);
                    if (queuedFeedbackTimerRef.current !== null) {
                      window.clearTimeout(queuedFeedbackTimerRef.current);
                    }
                    queuedFeedbackTimerRef.current = window.setTimeout(() => {
                      queuedFeedbackTimerRef.current = null;
                      setQueuedFeedback(false);
                    }, 1800);
                  }}
                  className="min-h-[48px] px-4 rounded-xl bg-white/[0.07] hover:bg-white/[0.13] border border-white/[0.08] text-xs font-semibold text-zinc-100 flex items-center gap-1.5 cursor-pointer transition-colors"
                >
                  <Plus className="w-4 h-4" />
                  <span>
                    {queuedFeedback
                      ? pickLang(lang, {
                          es: 'En mi cola ✓',
                          ca: 'A la meva cua ✓',
                          en: 'In queue ✓',
                        })
                      : pickLang(lang, {
                          es: 'Añadir a cola',
                          ca: 'Afegir a la cua',
                          en: 'Add to queue',
                        })}
                    </span>
                  </button>
                )}

              <button
                type="button"
                onClick={() => {
                  triggerHaptic('light');
                  onToggleBookmark(item);
                }}
                aria-pressed={isBookmarked}
                className={`min-h-[48px] px-4 rounded-xl text-xs font-semibold flex items-center gap-1.5 cursor-pointer border transition-colors ${
                  isBookmarked
                    ? 'bg-white/[0.14] border-white/25 text-white hover:bg-white/[0.20]'
                    : 'bg-white/[0.07] border-white/[0.08] hover:bg-white/[0.13] text-zinc-100'
                }`}
              >
                <Bookmark
                  className={`w-4 h-4 ${
                    isBookmarked ? 'fill-current text-white' : 'text-zinc-300'
                  }`}
                />
                <span>
                  {isBookmarked
                    ? pickLang(lang, { es: 'En mi lista', ca: 'A la meva llista', en: 'Saved' })
                    : pickLang(lang, { es: 'Mi lista', ca: 'La meva llista', en: 'My list' })}
                </span>
              </button>

              <button
                type="button"
                onClick={() => {
                  void shareDedicatedLink({
                    target: isSeries
                      ? { kind: 'series', tmdbId: item.tmdbId || details?.tmdbId, title }
                      : { kind: 'movie', tmdbId: item.tmdbId || details?.tmdbId, title },
                    roomId: shareRoomId,
                    title,
                  });
                }}
                className="min-h-[48px] px-4 rounded-xl bg-white/[0.07] hover:bg-white/[0.13] border border-white/[0.08] text-xs font-semibold text-zinc-100 flex items-center gap-1.5 cursor-pointer active:scale-95 transition-colors"
              >
                <Share2 className="w-4 h-4 text-zinc-300" />
                <span>
                  {pickLang(lang, { es: 'Compartir', ca: 'Compartir', en: 'Share' })}
                </span>
              </button>
            </div>
          </div>

          {/* Synopsis immediately visible above secondary tools */}
          <p className="text-sm sm:text-base text-zinc-200 leading-relaxed max-w-3xl">
            {overview ||
              pickLang(lang, {
                es: 'No hay sinopsis disponible.',
                ca: 'No hi ha sinopsi disponible.',
                en: 'No synopsis available.',
              })}
          </p>

          {/* Secondary collapsible options below synopsis */}
          <div className="grid grid-cols-1 gap-2.5">
            <details
              open={subtitlesOpen}
              onToggle={(e) => setSubtitlesOpen(e.currentTarget.open)}
              className="rtv-media-advanced group rounded-xl bg-[#121219] border border-white/[0.08] overflow-hidden"
            >
              <summary className="px-4 py-3 flex items-center justify-between gap-2 text-[13px] sm:text-sm font-semibold text-zinc-200 hover:text-white cursor-pointer select-none">
                <span>
                  {pickLang(lang, {
                    es: 'Audio y subtítulos (.SRT)',
                    ca: 'Àudio i subtítols (.SRT)',
                    en: 'Audio & subtitles (.SRT)',
                  })}
                </span>
                <ChevronDown className="w-4 h-4 text-zinc-400 transition-transform group-open:rotate-180 shrink-0" />
              </summary>
              <div className="px-4 pb-4 pt-1 space-y-4">
                <MovieSubtitlesPanel
                  tmdbId={item.tmdbId || details?.tmdbId}
                  title={title}
                  year={year}
                  mediaType={isSeries ? 'tv' : 'movie'}
                  lang={lang}
                  active={subtitlesOpen}
                />
                {!isSeries && (
                  <button
                    type="button"
                    onClick={() => playAudio('ES', true)}
                    className="min-h-11 px-4 rounded-xl bg-white/[0.07] hover:bg-white/[0.13] flex items-center gap-2 text-[13px] sm:text-sm font-medium text-white disabled:opacity-60 cursor-pointer"
                  >
                    <RotateCw size={16} aria-hidden="true" />
                    {pickLang(lang, {
                      es: 'Buscar de nuevo en castellano',
                      ca: 'Tornar a cercar en castellà',
                      en: 'Search again in Spanish',
                    })}
                  </button>
                )}
              </div>
            </details>
          </div>

          {loading ? (
            <DetailsCastSkeleton />
          ) : (
            <MediaDetailsCastAndSimilar
              lang={lang}
              isSeries={isSeries}
              details={details}
              baseYear={year}
              baseGenres={details?.genres || item.genres}
              onSelectSimilar={onSelectSimilar}
            />
          )}
        </div>
      </div>
    </div>
  );
};

