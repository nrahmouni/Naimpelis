import { dismissDetails, SheetGrip } from '../design-system/SheetGrip';
import { warmCatalog } from '../utils/warmCatalog';
import { getTheatricalReleaseState } from '../utils/theatricalRelease';
import { movieRequest } from '../utils/movieRequest';
import { checkIsNestedSandboxFrame } from '../utils/appSessionHelpers';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Play, Bookmark, Plus, Share2, Clapperboard, Sparkles, RotateCw, ChevronDown, Bell, BellRing } from 'lucide-react';
import { RiffanSpinner } from './ui/RiffanIcons';
import { useAppStore } from '../store/useAppStore';
import { useDriveStore } from '../store/useDriveStore';
import { useCineStudioStore } from '../store/useCineStudioStore';
import {
  AppLanguage,
  CatalogMovie,
  MediaRichDetails,
  RoomQueueItem,
} from '../types';
import { triggerHaptic } from '../utils/haptics';
import { pickLang } from '../utils/i18n';
import { safeFetchJson } from '../utils/safeFetchJson';
import { extractSafeAmbientColor } from '../utils/imageUrl';
import { shareDedicatedLink } from '../utils/shareDedicatedLink';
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
  const [loading, setLoading] = useState(false);
  const [playTrailer, setPlayTrailer] = useState(false);
  const [trailerMuted, setTrailerMuted] = useState(false);
  const [trailerState, setTrailerState] = useState<VideoModuleState>({ status: 'idle' });
  const [trailerRetryNonce, setTrailerRetryNonce] = useState(0);
  const [queuedFeedback, setQueuedFeedback] = useState(false);
  const [releaseAlertActive, setReleaseAlertActive] = useState(false);
  const [releaseAlertBusy, setReleaseAlertBusy] = useState(false);
  const resolvedTmdbForAlert = Number(item?.tmdbId || details?.tmdbId || 0);

  useEffect(() => {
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
  const [forcingSpanish, setForcingSpanish] = useState(false);
  const [, setForceSpanishStatus] = useState<'idle' | 'found' | 'launched'>('idle');
  const [selectedAudioLang, setSelectedAudioLang] =
    useState<MovieAudioLangPreference>(defaultAudioLang);
  const trailerIframeRef = useRef<HTMLIFrameElement | null>(null);
  const unmuteTimersRef = useRef<number[]>([]);
  const queuedFeedbackTimerRef = useRef<number | null>(null);
  const forceSpanishCtrlRef = useRef<AbortController | null>(null);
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
    forceSpanishCtrlRef.current?.abort();
    forceSpanishCtrlRef.current = null;
    if (!item) {
      setDetails(null);
      return;
    }
    const ctrl = new AbortController();
    setDetails(null);
    setLoading(true);
    setPlayTrailer(false);
    setQueuedFeedback(false);
    setForcingSpanish(false);
    setForceSpanishStatus('idle');

    const mediaType = item.mediaType === 'tv' ? 'tv' : 'movie';
    const idSegment = item.tmdbId || 0;
    if (!idSegment && item.directPlaybackUrl) {
      setLoading(false);
      return () => ctrl.abort();
    }
    const movidyParam = item.movidyUrl ? `&movidyUrl=${encodeURIComponent(item.movidyUrl)}` : '';
    const gnulaParam = item.gnulaUrl ? `&gnulaUrl=${encodeURIComponent(item.gnulaUrl)}` : '';
    const vestParam = item.vestUrl ? `&vestUrl=${encodeURIComponent(item.vestUrl)}` : '';
    safeFetchJson<{ success?: boolean; details?: MediaRichDetails }>(
      `/api/catalog/details/${mediaType}/${idSegment}?lang=${lang}&title=${encodeURIComponent(
        item.title || ''
      )}${movidyParam}${gnulaParam}${vestParam}`,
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
        if (!ctrl.signal.aborted) setLoading(false);
      });

    return () => {
      ctrl.abort();
      forceSpanishCtrlRef.current?.abort();
    };
  }, [item?.id, item?.tmdbId, item?.mediaType, item?.title, item?.movidyUrl, item?.gnulaUrl, item?.vestUrl, lang, defaultAudioLang]);

  // Pre-warm movie or S1E1 series extraction immediately on modal open (120ms debounce, deduped, non-blocking)
  useEffect(() => {
    if (!item) return;
    const isSeriesMedia = (details?.mediaType || item.mediaType) === 'tv';
    if (!isSeriesMedia) {
      const theatricalCheck = getTheatricalReleaseState(
        { ...item, releaseDate: details?.releaseDate || item.releaseDate },
        lang,
        { availableLanguages: details?.availableLanguages }
      );
      if (theatricalCheck?.isTheatricalOnly) return;
    }
    const resolvedTmdbId = item.tmdbId || details?.tmdbId;
    if (
      !resolvedTmdbId &&
      !item.movidyUrl &&
      !item.gnulaUrl &&
      !item.vestUrl &&
      !item.directPlaybackUrl
    ) {
      return;
    }

    let params: URLSearchParams;
    if (isSeriesMedia) {
      const normalizedYear =
        item.year && /^\d{4}$/.test(item.year)
          ? item.year
          : details?.year && /^\d{4}$/.test(details.year)
          ? details.year
          : '';
      params = new URLSearchParams({
        mediaType: 'tv',
        ...(resolvedTmdbId ? { tmdbId: String(resolvedTmdbId) } : {}),
        season: '1',
        episode: '1',
        preferLang: selectedAudioLang,
        title: item.title || '',
        ...(item.originalTitle || details?.originalTitle
          ? { origTitle: item.originalTitle || details?.originalTitle || '' }
          : {}),
        ...(normalizedYear ? { year: normalizedYear } : {}),
        ...(item.movidyUrl ? { movidyUrl: item.movidyUrl } : {}),
        ...(item.gnulaUrl ? { gnulaUrl: item.gnulaUrl } : {}),
        ...(item.vestUrl ? { vestUrl: item.vestUrl } : {}),
        ...(checkIsNestedSandboxFrame() ? { sandboxed: '1' } : {}),
      });
    } else {
      params = movieRequest({
        ...item, tmdbId: resolvedTmdbId,
        originalTitle: item.originalTitle || details?.originalTitle,
        year: item.year && item.year !== 'HD' ? item.year : details?.year || item.year,
      }, selectedAudioLang, checkIsNestedSandboxFrame());
    }

    return warmCatalog(params);
  }, [item, details, selectedAudioLang, lang]);

  const handleForceSpanishSearch = useCallback(async () => {
    if (!item || forcingSpanish) return;
    triggerHaptic('medium');
    const isSeriesMedia = (details?.mediaType || item.mediaType) === 'tv';
    const resolvedId = item.tmdbId || details?.tmdbId;
    if (isSeriesMedia && resolvedId) {
      onClose();
      onOpenSeriesEpisodes(resolvedId, true);
      return;
    }

    forceSpanishCtrlRef.current?.abort();
    const ctrl = new AbortController();
    forceSpanishCtrlRef.current = ctrl;

    setForcingSpanish(true);
    setForceSpanishStatus('idle');
    const idSegment = resolvedId || 0;
    const movidyParam = item.movidyUrl ? `&movidyUrl=${encodeURIComponent(item.movidyUrl)}` : '';
    const gnulaParam = item.gnulaUrl ? `&gnulaUrl=${encodeURIComponent(item.gnulaUrl)}` : '';
    const vestParam = item.vestUrl ? `&vestUrl=${encodeURIComponent(item.vestUrl)}` : '';
    let latestDetails = details;
    try {
      const { data } = await safeFetchJson<{ success?: boolean; details?: MediaRichDetails }>(
        `/api/catalog/details/movie/${idSegment}?lang=${lang}&title=${encodeURIComponent(
          item.title || ''
        )}${movidyParam}${gnulaParam}${vestParam}&force=1&forceSpanish=1`,
        { signal: ctrl.signal }
      );
      if (ctrl.signal.aborted) return;
      if (data?.success && data?.details) {
        latestDetails = data.details as MediaRichDetails;
        setDetails(latestDetails);
      }
    } catch (err) {
      if ((err as Error)?.name === 'AbortError' || ctrl.signal.aborted) return;
      // fall through to forced stream extraction
    } finally {
      if (!ctrl.signal.aborted) {
        setForcingSpanish(false);
      }
    }

    if (ctrl.signal.aborted) return;

    const avail = latestDetails?.availableLanguages;
    if (Array.isArray(avail) && avail.includes('ES')) {
      setSelectedAudioLang('ES');
      setForceSpanishStatus('found');
    } else {
      setForceSpanishStatus('launched');
    }
    const resolvedMediaType = latestDetails?.mediaType || item.mediaType;
    const resolvedTmdbId = item.tmdbId || latestDetails?.tmdbId;
    const enrichedMovie: CatalogMovie = {
      ...item,
      mediaType: resolvedMediaType,
      tmdbId: resolvedTmdbId,
      originalTitle: item.originalTitle || latestDetails?.originalTitle,
      year:
        item.year && item.year !== 'HD'
          ? item.year
          : latestDetails?.year || item.year,
    };
    onClose();
    onPlayMovie(enrichedMovie, 'ES', { forceSpanish: true });
  }, [item, details, forcingSpanish, lang, onClose, onOpenSeriesEpisodes, onPlayMovie]);

  if (!item) return null;

  const isSeries = (details?.mediaType || item.mediaType) === 'tv';
  const title =
    item.title ||
    details?.title ||
    pickLang(lang, { es: 'Película', ca: 'Pel·lícula', en: 'Movie' });
  const year = (item.year && item.year !== 'HD' ? item.year : details?.year) || item.year || 'HD';
  const rating = details?.rating || item.rating;
  const overview = details?.overview || item.overview;
  const rawBackdrop = details?.backdrop || item.backdrop || item.poster;
  const backdrop = upgradeTmdbArtwork(rawBackdrop, 'w1280');
  const hasProbedLanguages = Array.isArray(details?.availableLanguages);
  const probedLanguages = Array.isArray(details?.availableLanguages) ? details.availableLanguages : null;
  const availableLangSet = new Set<MovieAudioLangPreference>(
    probedLanguages && probedLanguages.length > 0
      ? probedLanguages
      : ['ES', 'LAT', 'VOSE', 'EN']
  );

  const ambientGlow = details?.dominantColor || extractSafeAmbientColor(title);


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
            {details?.logoUrl ? (
              <div>
                <img
                  src={details.logoUrl}
                  key={details.logoUrl}
                  onError={event => {
                    event.currentTarget.hidden = true;
                    event.currentTarget.nextElementSibling?.classList.remove('sr-only');
                  }}
                  alt={title}
                  className="rtv-title-art max-h-12 sm:max-h-16 w-auto object-contain drop-shadow-[0_6px_18px_rgba(0,0,0,0.85)]"
                  referrerPolicy="no-referrer"
                />
                <h2 className="sr-only font-display text-2xl font-bold">{title}</h2>
              </div>
            ) : (
              <h2 className="font-display font-extrabold text-2xl sm:text-4xl tracking-tight text-white leading-tight">
                {title}
              </h2>
            )}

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
              return (
            <div className="pt-1 space-y-2">
              <div className="flex items-center gap-2 text-[13px] text-[#C2C6D4]">
                <span className="font-semibold text-zinc-200">
                  {pickLang(lang, { es: 'Idioma de audio', ca: "Idioma d'àudio", en: 'Audio language' })}
                </span>
                {loading && !hasProbedLanguages && (
                  <span className="inline-flex items-center gap-1.5 text-xs text-[#A1A6B8]">
                    <RiffanSpinner size={12} />
                    {pickLang(lang, { es: 'Comprobando disponibilidad…', ca: 'Comprovant…', en: 'Checking availability…' })}
                  </span>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-2" role="radiogroup" aria-label={pickLang(lang, { es: 'Idioma de audio', ca: "Idioma d'àudio", en: 'Audio language' })}>
                {AUDIO_LANGUAGE_OPTIONS.map((opt) => {
                  const isAvailable = !hasProbedLanguages || availableLangSet.has(opt.code);
                  const isSelected = selectedAudioLang === opt.code;
                  const label = pickLang(lang, { es: opt.labelEs, ca: opt.labelCa, en: opt.labelEn });
                  return (
                    <button
                      key={opt.code}
                      type="button"
                      role="radio"
                      aria-checked={isSelected}
                      disabled={!isAvailable}
                      title={
                        isAvailable
                          ? label
                          : pickLang(lang, {
                              es: `${label} no disponible para este título`,
                              ca: `${label} no disponible per a aquest títol`,
                              en: `${label} is not available for this title`,
                            })
                      }
                      onClick={() => {
                        if (!isAvailable) return;
                        triggerHaptic('light');
                        setSelectedAudioLang(opt.code);
                      }}
                      className={`min-h-11 px-3.5 rounded-xl text-[13px] font-semibold inline-flex items-center gap-2 transition-colors border ${
                        !isAvailable
                          ? 'bg-white/[0.02] border-white/[0.06] text-zinc-500 opacity-50 cursor-not-allowed line-through'
                          : isSelected
                          ? 'bg-[#9146FF] border-[#9146FF] text-white cursor-pointer'
                          : 'bg-white/[0.06] hover:bg-white/[0.12] border-white/[0.1] text-zinc-100 cursor-pointer'
                      }`}
                    >
                      <span>{label}</span>
                      {!isAvailable && (
                        <span className="text-[11px] no-underline font-normal text-zinc-400">
                          ({pickLang(lang, { es: 'No disponible', ca: 'No disponible', en: 'Unavailable' })})
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
              );
            })()}

            {/* Action Buttons Row */}
            <div className="pt-2 flex flex-wrap items-center gap-2.5">
              {isSeries && (item.tmdbId || details?.tmdbId) ? (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      const id = item.tmdbId || details?.tmdbId;
                      if (!id) return;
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
                      <button
                        type="button"
                        disabled
                        title={theatricalBtn.noticeText}
                        className="min-h-[48px] px-4 rounded-xl bg-amber-500/12 border border-amber-400/40 text-amber-300 text-xs sm:text-sm font-bold flex items-center justify-center gap-2 cursor-not-allowed opacity-90"
                      >
                        <Clapperboard className="w-4 h-4 shrink-0" aria-hidden="true" />
                        <span>{theatricalBtn.badgeText}</span>
                      </button>
                      {resolvedTmdbForAlert > 0 && (
                        <button
                          type="button"
                          disabled={releaseAlertBusy}
                          onClick={() => void handleToggleReleaseAlert(theatricalBtn.releaseDateIso)}
                          aria-pressed={releaseAlertActive}
                          className={`min-h-[48px] px-4 rounded-xl text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-2 cursor-pointer active:scale-95 transition-all border ${
                            releaseAlertActive
                              ? 'bg-[#9146FF] border-[#9146FF] text-white'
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
                return (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      triggerHaptic('success');
                      const resolvedMediaType = details?.mediaType || item.mediaType;
                      const resolvedTmdbId = item.tmdbId || details?.tmdbId;
                      const enrichedMovie: CatalogMovie = {
                        ...item,
                        mediaType: resolvedMediaType,
                        tmdbId: resolvedTmdbId,
                        originalTitle: item.originalTitle || details?.originalTitle,
                        year:
                          item.year && item.year !== 'HD'
                            ? item.year
                            : details?.year || item.year,
                      };
                      onClose();
                      onPlayMovie(enrichedMovie, selectedAudioLang);
                    }}
                    className="rtv-cta-primary flex-1 sm:flex-initial min-h-[48px] px-6 rounded-xl disabled:opacity-50 disabled:cursor-not-allowed text-xs sm:text-sm font-extrabold flex items-center justify-center gap-2 cursor-pointer transition-all active:scale-95"
                  >
                    <Play className="w-4 h-4 fill-current shrink-0" />
                    <span>
                      {pickLang(lang,{es:'Reproducir',ca:'Reproduir',en:'Play'})}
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
                  className="min-h-[48px] px-4 rounded-xl bg-white/[0.07] hover:bg-white/[0.13] text-xs font-semibold text-zinc-100 flex items-center gap-1.5 cursor-pointer transition-colors"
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
                className={`min-h-[48px] px-4 rounded-xl text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition-colors ${
                  isBookmarked
                    ? 'bg-[#9146FF] text-white hover:bg-[#7C3AED]'
                    : 'bg-white/[0.07] hover:bg-white/[0.13] text-zinc-100'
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
                className="min-h-[48px] px-4 rounded-xl bg-white/[0.07] hover:bg-white/[0.13] text-xs font-semibold text-zinc-100 flex items-center gap-1.5 cursor-pointer active:scale-95 transition-colors"
              >
                <Share2 className="w-4 h-4 text-[#B48EFF]" />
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
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <details className="rtv-media-advanced group rounded-xl bg-[#121219] overflow-hidden">
              <summary className="px-4 py-3 flex items-center justify-between gap-2 text-[13px] sm:text-sm font-semibold text-zinc-200 hover:text-white cursor-pointer select-none">
                <span>{pickLang(lang, { es: 'Audio y subtítulos', ca: 'Àudio i subtítols', en: 'Audio & subtitles' })}</span>
                <ChevronDown className="w-4 h-4 text-zinc-400 transition-transform group-open:rotate-180 shrink-0" />
              </summary>
              <div className="px-4 pb-4 pt-1">
                <button type="button" disabled={forcingSpanish} onClick={() => void handleForceSpanishSearch()} className="min-h-11 px-4 rounded-xl bg-white/[0.07] hover:bg-white/[0.13] flex items-center gap-2 text-[13px] sm:text-sm font-medium text-white disabled:opacity-60 cursor-pointer">
                  {forcingSpanish ? <RiffanSpinner size={16} /> : <RotateCw size={16} aria-hidden="true" />}
                  {forcingSpanish ? pickLang(lang, { es: 'Buscando…', ca: 'Cercant…', en: 'Searching…' }) : pickLang(lang, { es: 'Buscar de nuevo en castellano', ca: 'Tornar a cercar en castellà', en: 'Search again in Spanish' })}
                </button>
              </div>
            </details>

            {!isSeries && (
              <details className="rtv-media-advanced group rounded-xl bg-[#121219] overflow-hidden">
                <summary className="px-4 py-3 flex items-center justify-between gap-2 text-[13px] sm:text-sm font-semibold text-zinc-200 hover:text-white cursor-pointer select-none">
                  <span>{pickLang(lang, { es: 'Más opciones', ca: 'Més opcions', en: 'More options' })}</span>
                  <ChevronDown className="w-4 h-4 text-zinc-400 transition-transform group-open:rotate-180 shrink-0" />
                </summary>
                <div className="flex flex-wrap gap-2 px-4 pb-4 pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      triggerHaptic('medium');
                      onClose();
                      useDriveStore.getState().openMovieRecapModal({
                        ...item,
                        tmdbId: item.tmdbId || details?.tmdbId,
                        originalTitle: item.originalTitle || details?.originalTitle,
                        year:
                          item.year && item.year !== 'HD'
                            ? item.year
                            : details?.year || item.year,
                        poster: item.poster || details?.poster || '',
                      });
                    }}
                    className="min-h-11 px-3.5 rounded-xl bg-[#9146FF]/18 hover:bg-[#9146FF]/28 text-[13px] font-semibold text-[#E9D5FF] flex items-center gap-1.5 cursor-pointer transition-colors"
                  >
                    <Clapperboard className="w-4 h-4 text-[#C4B5FD]" />
                    <span>
                      {pickLang(lang, {
                        es: 'Resumen guiado',
                        ca: 'Resum guiat',
                        en: 'Guided recap',
                      })}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      triggerHaptic('medium');
                      useCineStudioStore.getState().setSeedMovie({
                        ...item,
                        tmdbId: item.tmdbId || details?.tmdbId,
                        originalTitle: item.originalTitle || details?.originalTitle,
                        year:
                          item.year && item.year !== 'HD'
                            ? item.year
                            : details?.year || item.year,
                        poster: item.poster || details?.poster || '',
                      });
                      onClose();
                      useAppStore.getState().setActiveWorld('cinestudio');
                    }}
                    className="min-h-11 px-3.5 rounded-xl bg-[#38BDF8]/15 hover:bg-[#38BDF8]/25 text-[13px] font-semibold text-[#BAE6FD] flex items-center gap-1.5 cursor-pointer transition-colors"
                  >
                    <Sparkles className="w-4 h-4 text-[#38BDF8]" />
                    <span>
                      {pickLang(lang, {
                        es: 'Abrir en Estudio',
                        ca: 'Obrir a Estudi',
                        en: 'Open in Studio',
                      })}
                    </span>
                  </button>
                </div>
              </details>
            )}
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

