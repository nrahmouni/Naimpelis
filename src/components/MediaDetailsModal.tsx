import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Play, Heart, Plus, Share2, Clapperboard, Sparkles } from 'lucide-react';
import { RiffanRetryIcon, RiffanSpinner } from './ui/RiffanIcons';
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
import { FlagBadgeSvg, MediaLanguageSelector } from './ui/LanguageBadge';
import {
  AUDIO_LANGUAGE_OPTIONS,
  MediaDetailsCastAndSimilar,
  MediaDetailsHero,
} from './catalog/MediaDetailsSections';

export type MovieAudioLangPreference = 'ES' | 'LAT' | 'VOSE' | 'EN';

const prewarmedMovieKeys = new Set<string>();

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
  const [forcingSpanish, setForcingSpanish] = useState(false);
  const [forceSpanishStatus, setForceSpanishStatus] = useState<'idle' | 'found' | 'launched'>('idle');
  const [selectedAudioLang, setSelectedAudioLang] =
    useState<MovieAudioLangPreference>(defaultAudioLang);
  const trailerIframeRef = useRef<HTMLIFrameElement | null>(null);
  const unmuteTimersRef = useRef<number[]>([]);
  const forceSpanishCtrlRef = useRef<AbortController | null>(null);
  const dialogRef = useRef<HTMLDivElement | null>(null);

  const handleEscapeTarget = useCallback(() => {
    if (playTrailer) {
      setPlayTrailer(false);
    } else {
      onClose();
    }
  }, [playTrailer, onClose]);

  useFocusTrap(Boolean(item), handleEscapeTarget, dialogRef);
  useSuppressFloatingBubble(Boolean(item));
  useBackInterceptor(Boolean(item && playTrailer), 'media-details-trailer', () => setPlayTrailer(false), {
    priority: 17,
  });
  useBackInterceptor(Boolean(item), 'media-details-modal', onClose, {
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

  // Pre-warm movie extraction in background after opening detail modal (300ms debounce, deduped)
  useEffect(() => {
    if (!item || loading) return;
    const isSeriesMedia = (details?.mediaType || item.mediaType) === 'tv';
    if (isSeriesMedia) return;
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
    const preKey = `m|${resolvedTmdbId || item.id}|${selectedAudioLang}`;
    if (prewarmedMovieKeys.has(preKey)) return;

    const ctrl = new AbortController();
    const timer = setTimeout(() => {
      prewarmedMovieKeys.add(preKey);
      if (prewarmedMovieKeys.size > 80) prewarmedMovieKeys.clear();
      const params = new URLSearchParams({
        mediaType: 'movie',
        tmdbId: resolvedTmdbId ? String(resolvedTmdbId) : '',
        url: item.movidyUrl || item.gnulaUrl || item.vestUrl || '',
        directUrl: item.directPlaybackUrl || '',
        movidyUrl: item.movidyUrl || '',
        gnulaUrl: item.gnulaUrl || '',
        vestUrl: item.vestUrl || '',
        preferLang: selectedAudioLang,
        title: item.title || details?.title || '',
        ...(item.originalTitle || details?.originalTitle
          ? { origTitle: item.originalTitle || details?.originalTitle || '' }
          : {}),
        prefetch: '1',
      });
      fetch(`/api/extract/stream?${params.toString()}`, {
        signal: ctrl.signal,
        priority: 'low' as RequestInit['priority'],
      }).catch(() => {});
    }, 300);

    return () => {
      clearTimeout(timer);
      ctrl.abort();
    };
  }, [item, details, loading, selectedAudioLang]);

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
  const backdrop = details?.backdrop || item.backdrop || item.poster;
  const hasProbedLanguages = Array.isArray(details?.availableLanguages);
  const directMappedLangs = Array.from(
    new Set(
      (item.languages || [])
        .map((l): MovieAudioLangPreference | null => {
          const upper = String(l || '').trim().toUpperCase();
          if (upper === 'ES' || /CASTELLANO|ESPA[ÑN]OL|ESP/.test(upper)) return 'ES';
          if (upper === 'LAT' || /LATINO/.test(upper)) return 'LAT';
          if (upper === 'VOSE' || /VOSE|SUB/.test(upper)) return 'VOSE';
          if (upper === 'EN' || /ENGLISH|INGL/.test(upper)) return 'EN';
          return null;
        })
        .filter((l): l is MovieAudioLangPreference => l !== null)
    )
  );
  const optimisticLangOptions = AUDIO_LANGUAGE_OPTIONS.filter((opt) =>
    (directMappedLangs.length > 0 ? directMappedLangs : (['ES', 'LAT', 'VOSE'] as MovieAudioLangPreference[])).includes(opt.code)
  );
  const visibleAudioOptions = hasProbedLanguages
    ? AUDIO_LANGUAGE_OPTIONS.filter((opt) => details!.availableLanguages!.includes(opt.code))
    : optimisticLangOptions;

  const ambientGlow = details?.dominantColor || extractSafeAmbientColor(title);
  const selectedOpt = visibleAudioOptions.find((o) => o.code === selectedAudioLang);
  const selectedOptLabel = selectedOpt
    ? pickLang(lang, {
        es: selectedOpt.labelEs,
        ca: selectedOpt.labelCa,
        en: selectedOpt.labelEn,
      })
    : pickLang(lang, { es: 'Sala', ca: 'Sala', en: 'Room' });

  return (
    <div
      role="dialog"
      aria-modal="true"
      data-tv-modal="true"
      aria-label={title}
      onClick={onClose}
      className="fixed inset-0 z-[65] bg-black/85 flex items-end sm:items-center justify-center sm:p-4"
    >
      <div
        ref={dialogRef}
        tabIndex={-1}
        onClick={(e) => e.stopPropagation()}
        style={{ ['--ambient-poster-glow' as string]: ambientGlow }}
        className="rtv-media-details w-full sm:max-w-[1040px] max-h-[94dvh] sm:max-h-[90dvh] rounded-t-3xl sm:rounded-3xl bg-[var(--bg-surface)] border-t sm:border border-[var(--border-subtle)] shadow-xl flex flex-col overflow-hidden  outline-none"
      >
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
          onClose={onClose}
        />

        {/* Scrollable Details Body */}
        <div className="rtv-media-body flex-1 overflow-y-auto px-5 sm:px-9 py-5 sm:py-7 space-y-6 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center gap-2 text-sm text-[var(--text-secondary)]">
              <span className="font-semibold uppercase tracking-wider text-[#A78BFA]">
                {isSeries
                  ? pickLang(lang, { es: 'Serie TV', ca: 'Sèrie TV', en: 'TV Series' })
                  : pickLang(lang, { es: 'Película', ca: 'Pel·lícula', en: 'Movie' })}
              </span>
              {(details?.watchProviders?.length || item.platform) ? (
                <>
                  <span className="text-zinc-600">·</span>
                  <span className="font-bold text-white">
                    {details?.watchProviders?.length
                      ? details.watchProviders.slice(0, 3).join(' · ')
                      : item.platform}
                  </span>
                </>
              ) : null}
              {year && (
                <>
                  <span className="text-zinc-600">·</span>
                  <span className="text-zinc-200">{year}</span>
                </>
              )}
              {rating && (
                <>
                  <span className="text-zinc-600">·</span>
                  <span className="text-zinc-100 font-mono font-semibold">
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
                  <span>{details.genres.join(', ')}</span>
                </>
              ) : null}
            </div>

            {details?.logoUrl ? (
              <div className="pt-1">
                <img
                  src={details.logoUrl}
                  alt={title}
                  className="max-h-14 sm:max-h-20 w-auto object-contain drop-shadow-[0_6px_18px_rgba(0,0,0,0.85)]"
                  referrerPolicy="no-referrer"
                />
                <h2 className="sr-only">{title}</h2>
              </div>
            ) : (
              <h2 className="font-display font-black text-3xl sm:text-5xl tracking-tight text-white leading-tight">
                {title}
              </h2>
            )}

            {details?.tagline && (
              <p className="text-xs sm:text-sm italic text-zinc-400">
                “{details.tagline}”
              </p>
            )}

            {/* Pre-Screening Audio & Language Selector (both movies and series) */}
            <div className="pt-2 flex flex-wrap items-center justify-between gap-3">
              <MediaLanguageSelector
                labelPrefix={pickLang(lang, { es: 'Idioma:', ca: 'Idioma:', en: 'Language:' })}
                selectedLang={selectedAudioLang}
                availableLangs={
                  visibleAudioOptions.length > 0
                    ? visibleAudioOptions.map((opt) => ({
                        code: opt.code,
                        label: pickLang(lang, { es: opt.labelEs, ca: opt.labelCa, en: opt.labelEn }),
                      }))
                    : ['ES', 'LAT', 'VOSE', 'EN']
                }
                onSelectLang={(code) => {
                  triggerHaptic('light');
                  setSelectedAudioLang(code as MovieAudioLangPreference);
                }}
                probing={loading && !hasProbedLanguages}
                size="md"
              />

              {visibleAudioOptions.length > 0 && (
                <span className="text-xs font-semibold text-[#A78BFA]">
                  {selectedOptLabel}
                </span>
              )}
            </div>

            {/* Action Buttons Row */}
            <div className="pt-2 flex flex-wrap items-center gap-2.5">
              {isSeries && (item.tmdbId || details?.tmdbId) ? (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      triggerHaptic('success');
                      const id = (item.tmdbId || details?.tmdbId)!;
                      onClose();
                      onOpenSeriesEpisodes(id);
                    }}
                    className="rtv-cta-primary min-h-[48px] px-6 rounded-xl text-xs sm:text-sm font-extrabold flex items-center gap-2 cursor-pointer transition-all active:scale-95"
                  >
                    <Play className="w-4 h-4 fill-current shrink-0" />
                    <span>
                      {pickLang(lang, {
                        es: 'Elegir Temporada y Episodio',
                        ca: 'Triar Temporada i Episodi',
                        en: 'Browse Episodes',
                      })}
                    </span>
                  </button>
                  <button
                    type="button"
                    disabled={forcingSpanish}
                    onClick={() => void handleForceSpanishSearch()}
                    className="min-h-[48px] px-4 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-[#9146FF]/40 text-xs font-bold text-[#EFEFF1] flex items-center gap-2 cursor-pointer active:scale-95 transition-all disabled:opacity-60"
                  >
                    {forcingSpanish ? (
                      <RiffanSpinner size={16} />
                    ) : (
                      <RiffanRetryIcon size={16} />
                    )}
                    <span className="inline-flex items-center gap-1.5">
                      <FlagBadgeSvg code="es" className="w-4 h-3" />
                      <span>
                        {pickLang(lang, {
                          es: 'Forzar búsqueda en Castellano',
                          ca: 'Forçar cerca en Castellà',
                          en: 'Force Castilian Spanish search',
                        })}
                      </span>
                    </span>
                  </button>
                </>
              ) : (
                <>
                  <button
                    type="button"
                    disabled={
                      hasProbedLanguages &&
                      visibleAudioOptions.length === 0 &&
                      !item.directPlaybackUrl
                    }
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
                      {visibleAudioOptions.length === 0 && hasProbedLanguages && !item.directPlaybackUrl
                        ? pickLang(lang, {
                            es: 'No disponible ahora',
                            ca: 'No disponible ara',
                            en: 'Unavailable right now',
                          })
                        : pickLang(lang, {
                            es: `Proyectar en ${selectedOptLabel} (${selectedAudioLang})`,
                            ca: `Projectar en ${selectedOptLabel} (${selectedAudioLang})`,
                            en: `Screen in ${selectedOptLabel}`,
                          })}
                    </span>
                  </button>
                  <button
                    type="button"
                    disabled={forcingSpanish}
                    onClick={() => void handleForceSpanishSearch()}
                    className="min-h-[48px] px-4 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-[#9146FF]/40 text-xs font-bold text-[#EFEFF1] flex items-center gap-2 cursor-pointer active:scale-95 transition-all disabled:opacity-60"
                  >
                    {forcingSpanish ? (
                      <RiffanSpinner size={16} />
                    ) : (
                      <RiffanRetryIcon size={16} />
                    )}
                    <span className="inline-flex items-center gap-1.5">
                      {!forcingSpanish && <FlagBadgeSvg code="es" className="w-4 h-3" />}
                      <span>
                        {forcingSpanish
                          ? pickLang(lang, {
                              es: 'Buscando Castellano...',
                              ca: 'Cercant Castellà...',
                              en: 'Searching Castilian...',
                            })
                          : forceSpanishStatus === 'found'
                          ? pickLang(lang, {
                              es: 'Castellano detectado',
                              ca: 'Castellà detectat',
                              en: 'Castilian detected',
                            })
                          : pickLang(lang, {
                              es: 'Forzar búsqueda en Castellano',
                              ca: 'Forçar cerca en Castellà',
                              en: 'Force Castilian Spanish search',
                            })}
                      </span>
                    </span>
                  </button>
                </>
              )}

              {!isSeries && (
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
                    setTimeout(() => setQueuedFeedback(false), 1800);
                  }}
                  className="min-h-[48px] px-4 rounded-2xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.1] text-xs font-semibold text-zinc-200 flex items-center gap-1.5 cursor-pointer transition-colors"
                >
                  <Plus className="w-4 h-4" />
                  <span>
                    {queuedFeedback
                      ? pickLang(lang, {
                          es: `En cola (${selectedAudioLang}) ✓`,
                          ca: `A la cua (${selectedAudioLang}) ✓`,
                          en: `Queued (${selectedAudioLang}) ✓`,
                        })
                      : pickLang(lang, {
                          es: `Añadir a Cola (${selectedAudioLang})`,
                          ca: `Afegir a la Cua (${selectedAudioLang})`,
                          en: `Add to Queue (${selectedAudioLang})`,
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
                className="min-h-[48px] px-4 rounded-2xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.1] text-xs font-semibold text-zinc-200 flex items-center gap-1.5 cursor-pointer transition-colors"
              >
                <Heart
                  className={`w-4 h-4 ${
                    isBookmarked ? 'fill-current text-[#9146FF]' : 'text-zinc-300'
                  }`}
                />
                <span>
                  {isBookmarked
                    ? pickLang(lang, { es: 'En Mi Lista', ca: 'A La Meva Llista', en: 'Saved' })
                    : pickLang(lang, { es: 'Mi Lista', ca: 'La Meva Llista', en: 'My List' })}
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
                className="min-h-[48px] px-4 rounded-2xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.08] text-xs font-semibold text-zinc-200 flex items-center gap-1.5 cursor-pointer active:scale-95 transition-all"
              >
                <Share2 className="w-4 h-4 text-[#A78BFA]" />
                <span>
                  {pickLang(lang, { es: 'Compartir', ca: 'Compartir', en: 'Share' })}
                </span>
              </button>
            </div>
          </div>

          {!isSeries && (
            <details className="rtv-media-advanced">
              <summary>{pickLang(lang, { es: 'Herramientas de creación', ca: 'Eines de creació', en: 'Creator tools' })}</summary>
              <div className="flex flex-wrap gap-2 p-3">
              {!isSeries && (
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
                  className="min-h-[48px] px-4 rounded-2xl bg-[#9146FF]/18 hover:bg-[#9146FF]/30 border border-[#A78BFA]/45 text-xs font-bold text-[#E9D5FF] flex items-center gap-1.5 cursor-pointer transition-colors"
                >
                  <Clapperboard className="w-4 h-4 text-[#C4B5FD]" />
                  <span>
                    {pickLang(lang, {
                      es: 'Generar Resumen Guiado (4-6 min)',
                      ca: 'Generar Resum Guiat (4-6 min)',
                      en: 'Guided Recap (4-6 min)',
                    })}
                  </span>
                </button>
              )}

              {!isSeries && (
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
                  className="min-h-[48px] px-4 rounded-2xl bg-[#38BDF8]/15 hover:bg-[#38BDF8]/25 border border-[#38BDF8]/40 text-xs font-bold text-[#BAE6FD] flex items-center gap-1.5 cursor-pointer transition-colors"
                >
                  <Sparkles className="w-4 h-4 text-[#38BDF8]" />
                  <span>
                    {pickLang(lang, {
                      es: 'Abrir en CineStudio Pro NLE',
                      ca: 'Obrir a CineStudio Pro NLE',
                      en: 'Open in CineStudio Pro',
                    })}
                  </span>
                </button>
              )}


              </div>
            </details>
          )}

          {/* Synopsis */}
          <p className="text-base text-[var(--text-primary)] leading-relaxed">
            {overview ||
              pickLang(lang, {
                es: 'No hay sinopsis disponible.',
                ca: 'No hi ha sinopsi disponible.',
                en: 'No synopsis available.',
              })}
          </p>

          {loading && (
            <div className="flex items-center gap-2 text-xs text-zinc-400">
              <RiffanSpinner size={16} />
              <span>
                {pickLang(lang, {
                  es: 'Cargando reparto y recomendaciones...',
                  ca: 'Carregant repartiment i recomanacions...',
                  en: 'Loading cast & recommendations...',
                })}
              </span>
            </div>
          )}

          <MediaDetailsCastAndSimilar
            lang={lang}
            isSeries={isSeries}
            details={details}
            onSelectSimilar={onSelectSimilar}
          />
        </div>
      </div>
    </div>
  );
};

