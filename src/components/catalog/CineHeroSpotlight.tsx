import { FeatureTitle } from '../../design-system/FeatureTitle';
import { rememberPoster } from '../../design-system/SheetGrip';
import { paintAmbient } from '../../design-system/ambientArtwork';
import { warmCatalog } from '../../utils/warmCatalog';
import { getTheatricalReleaseState } from '../../utils/theatricalRelease';
import { movieRequest } from '../../utils/movieRequest';
import { checkIsNestedSandboxFrame } from '../../utils/appSessionHelpers';
import React, { useRef } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { Check, ChevronLeft, ChevronRight, Info, Play, Plus, Film, X } from 'lucide-react';
import { safeFetchJson } from '../../utils/safeFetchJson';
import { acquireSingleHardwareDecoder, getActiveHardwareDecoderSlot, normalizeAndValidateVideoSource, releaseIframeElement } from '../../utils/videoPlaybackStateMachine';
import type { AppLanguage, CatalogMovie } from '../../types';
import { pickLang } from '../../utils/i18n';
import { triggerHaptic } from '../../utils/haptics';
import { formatCleanSynopsis } from '../../utils/editorialText';
import {
  buildTmdbBackdropSrcSet,
  hasDistinctBackdrop,
  upgradeTmdbArtwork,
} from '../../utils/artworkUrl';

function upgradeCineArtworkUrl(url: string | undefined): string | undefined {
  return upgradeTmdbArtwork(url, 'w1280');
}

// Only load a verified official trailer after an intentional user action.
function CineHeroPreview({ item, kind, lang }: { item: CatalogMovie; kind: 'movie' | 'tv'; lang: AppLanguage }) {
  const [phase, setPhase] = React.useState<'idle' | 'loading' | 'playing' | 'unavailable'>('idle');
  const [src, setSrc] = React.useState('');
  const button = React.useRef<HTMLButtonElement>(null);
  const iframe = React.useRef<HTMLIFrameElement>(null);
  const request = React.useRef<AbortController | null>(null);
  const release = React.useRef<(() => void) | null>(null);
  const timer = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  const mounted = React.useRef(false);
  const slot = 'cine-hero-preview-' + React.useId();
  const stop = React.useCallback(() => {
    request.current?.abort();
    request.current = null;
    if (timer.current !== null) clearTimeout(timer.current);
    timer.current = null;
    const dispose = release.current;
    release.current = null;
    dispose?.();
    releaseIframeElement(iframe.current);
    if (mounted.current) { setSrc(''); setPhase('idle'); }
  }, []);
  React.useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; stop(); };
  }, [stop]);
  React.useEffect(() => {
    if (phase !== 'loading' && phase !== 'playing') return;
    const onOutside = (event: PointerEvent) => {
      if (event.target instanceof Node && !button.current?.contains(event.target)) stop();
    };
    const onVisibility = () => { if (document.hidden) stop(); };
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') stop(); };
    const onFocus = (event: FocusEvent) => {
      if (event.target instanceof Node && !button.current?.contains(event.target)) stop();
    };
    document.addEventListener('pointerdown', onOutside, true);
    document.addEventListener('focusin', onFocus);
    document.addEventListener('visibilitychange', onVisibility);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onOutside, true);
      document.removeEventListener('focusin', onFocus);
      document.removeEventListener('visibilitychange', onVisibility);
      document.removeEventListener('keydown', onKey);
    };
  }, [phase, stop]);
  const start = async () => {
    if (phase === 'playing' || phase === 'loading') { stop(); return; }
    if (!item.tmdbId || getActiveHardwareDecoderSlot()) { setPhase('unavailable'); return; }
    const ctrl = new AbortController();
    request.current = ctrl;
    setPhase('loading');
    try {
      const { data } = await safeFetchJson<{ success?: boolean; details?: { trailerKey?: string } }>(
        '/api/catalog/details/' + kind + '/' + encodeURIComponent(String(item.tmdbId)) +
          '?lang=' + encodeURIComponent(lang) + '&title=' + encodeURIComponent(item.title || ''),
        { signal: ctrl.signal, retries: 0, timeoutMs: 6500 }
      );
      if (ctrl.signal.aborted || !mounted.current) return;
      const verified = normalizeAndValidateVideoSource(data?.success ? data.details?.trailerKey : null, 'youtube');
      if (!verified.valid || getActiveHardwareDecoderSlot()) { setPhase('unavailable'); return; }
      release.current = acquireSingleHardwareDecoder(slot, () => {
        releaseIframeElement(iframe.current);
        if (timer.current !== null) clearTimeout(timer.current);
        timer.current = null;
        if (mounted.current) { setSrc(''); setPhase('idle'); }
      });
      setSrc('https://www.youtube.com/embed/' + encodeURIComponent(verified.normalizedUrl) +
        '?autoplay=1&mute=1&controls=0&playsinline=1&rel=0');
      setPhase('playing');
      timer.current = setTimeout(stop, 25000);
    } catch {
      if (!ctrl.signal.aborted && mounted.current) setPhase('unavailable');
    } finally {
      if (request.current === ctrl) request.current = null;
    }
  };
  if (!item.tmdbId) return null;
  const active = phase === 'loading' || phase === 'playing';
  const label = active
    ? pickLang(lang, { es: 'Cerrar avance', ca: 'Tancar avanç', en: 'Close preview' })
    : pickLang(lang, { es: 'Ver avance', ca: 'Veure avanç', en: 'Preview' });
  return <>
    {src && <iframe ref={iframe} src={src} title={pickLang(lang, { es: 'Avance silenciado', ca: 'Avanç silenciat', en: 'Muted preview' })}
      tabIndex={-1} aria-hidden="true" allow="autoplay; encrypted-media" referrerPolicy="strict-origin-when-cross-origin"
      className="pointer-events-none absolute inset-0 w-full h-full border-0 bg-black"
      onError={stop} />}
    <div className="absolute top-3 right-3 z-20 flex max-w-[85%] flex-col items-end gap-1">
      <button ref={button} type="button" onClick={start} aria-pressed={active} aria-label={label}
        className="min-h-11 rounded-full bg-black/80 border border-white/30 px-3 text-white text-xs font-semibold inline-flex items-center gap-1.5 hover:bg-black focus-visible:ring-2 focus-visible:ring-white">
        {active ? <X size={15} aria-hidden="true" /> : <Film size={15} aria-hidden="true" />}
        {phase === 'loading' ? pickLang(lang, { es: 'Cargando…', ca: 'Carregant…', en: 'Loading…' }) : label}
      </button>
      {phase === 'unavailable' && <span role="status" className="rounded-lg bg-black/90 px-2 py-1 text-xs text-white">
        {pickLang(lang, { es: 'Avance no disponible. Abre la ficha para más información.', ca: 'Avanç no disponible. Obre la fitxa per a més informació.', en: 'Preview unavailable. Open details for more information.' })}
      </span>}
    </div>
  </>;
}

interface CineHeroSpotlightProps {
  lang: AppLanguage;
  isSeriesTab: boolean;
  heroSlides: CatalogMovie[];
  heroSlideIndex: number;
  effectiveCineCastellano: boolean;
  cineAudioOverride: 'ES' | 'VOSE' | 'EN';
  onChangeHeroSlideIndex: React.Dispatch<React.SetStateAction<number>>;
  onHeroHoverChange: (hovered: boolean) => void;
  isBookmarked: (item: CatalogMovie) => boolean;
  onToggleBookmark: (item: CatalogMovie, e: React.MouseEvent) => void;
  onOpenPosterItem: (item: CatalogMovie) => void;
  onOpenSeriesDetails: (tmdbId: number, seasonNum: number, seed?: CatalogMovie) => void;
  onPlayMovie: (
    movie: CatalogMovie,
    preferLang: string,
    opts?: { forceSpanish?: boolean }
  ) => void;
}

export const CineHeroSpotlight: React.FC<CineHeroSpotlightProps> = ({
  lang,
  isSeriesTab,
  heroSlides,
  heroSlideIndex,
  effectiveCineCastellano,
  cineAudioOverride,
  onChangeHeroSlideIndex,
  onHeroHoverChange,
  isBookmarked,
  onToggleBookmark,
  onOpenPosterItem,
  onOpenSeriesDetails,
  onPlayMovie,
}) => {
  const heroTouchStart = useRef<{ x: number; y: number } | null>(null);
  const reduceMotion = useReducedMotion();
  const activeHeroIdx = heroSlides.length > 0 ? heroSlideIndex % heroSlides.length : 0;
  const activeHeroSlide = heroSlides[activeHeroIdx] || null;

  const warmup = useRef<(() => void) | undefined>(undefined);
  React.useEffect(() => () => warmup.current?.(), [activeHeroSlide, cineAudioOverride, effectiveCineCastellano]);
  if (!activeHeroSlide) return null;
  const theatrical = !isSeriesTab && activeHeroSlide ? getTheatricalReleaseState(activeHeroSlide, lang) : null;
  const prepareMovie = () => {
    if (isSeriesTab || effectiveCineCastellano || !activeHeroSlide.tmdbId || theatrical?.isTheatricalOnly) return;
    warmup.current?.();
    warmup.current = warmCatalog(movieRequest(activeHeroSlide, cineAudioOverride, checkIsNestedSandboxFrame()));
  };

  const openDetails = (event: React.MouseEvent<HTMLButtonElement>) => {
    rememberPoster(event.currentTarget);
    onOpenPosterItem({ ...activeHeroSlide, mediaType: isSeriesTab ? 'tv' : 'movie' });
  };
  const heroHasTrueBackdrop = hasDistinctBackdrop(activeHeroSlide.backdrop, activeHeroSlide.poster);
  const heroArtSrc = upgradeCineArtworkUrl(activeHeroSlide.backdrop || activeHeroSlide.poster);
  const heroPosterSrc = upgradeTmdbArtwork(activeHeroSlide.poster, 'w500');
  const cleanOverview = activeHeroSlide.overview
    ? formatCleanSynopsis(activeHeroSlide.overview, '', 155)
    : '';

  return (
    <div className="rtv-art-frame">
      <canvas key={heroArtSrc} width="1" height="1" aria-hidden="true" />
    <motion.div
      initial={reduceMotion ? false : { opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: reduceMotion ? 0 : 0.24, ease: [0.16, 1, 0.3, 1] }}
      onTouchStart={(e) => {
        const point = e.touches[0];
        heroTouchStart.current = e.touches.length === 1 ? { x: point.clientX, y: point.clientY } : null;
      }}
      onTouchCancel={() => { heroTouchStart.current = null; }}
      onTouchEnd={(e) => {
        const start = heroTouchStart.current;
        const end = e.changedTouches[0];
        heroTouchStart.current = null;
        if (!start || !end) return;
        const dx = end.clientX - start.x;
        const dy = end.clientY - start.y;
        if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy) * 1.5 && heroSlides.length > 1) {
          onChangeHeroSlideIndex((prev) =>
            dx < 0
              ? (prev + 1) % heroSlides.length
              : (prev - 1 + heroSlides.length) % heroSlides.length
          );
        }
      }}
      onMouseEnter={() => onHeroHoverChange(true)}
      onMouseLeave={(event) => onHeroHoverChange(event.currentTarget.contains(document.activeElement))}
      onFocusCapture={() => onHeroHoverChange(true)}
      onBlurCapture={(event) => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) onHeroHoverChange(event.currentTarget.matches(':hover')); }}
      className="rtv-cine-feature group relative w-full overflow-hidden rounded-2xl bg-[#0b0b0e]"
    >
      <img
        key={heroArtSrc}
        onLoad={event => paintAmbient(event.currentTarget)}
        src={heroArtSrc}
        srcSet={heroHasTrueBackdrop ? buildTmdbBackdropSrcSet(activeHeroSlide.backdrop) : undefined}
        sizes="(max-width: 768px) 100vw, 1280px"
        alt=""
        aria-hidden="true"
        fetchPriority="high"
        decoding="async"
        referrerPolicy="no-referrer"
        className={`rtv-cinematic-art rtv-cine-feature-art absolute inset-0 w-full h-full object-cover object-[50%_22%] ${
          heroHasTrueBackdrop ? 'opacity-100' : 'opacity-40 blur-2xl scale-110'
        }`}
      />
      <CineHeroPreview key={JSON.stringify([activeHeroSlide.id, activeHeroSlide.tmdbId, isSeriesTab, lang])} item={activeHeroSlide} kind={isSeriesTab ? 'tv' : 'movie'} lang={lang} />
      {/* Dual multi-stop scrim guaranteeing crisp text legibility */}
      <div className="rtv-cine-feature-scrim absolute inset-0 bg-gradient-to-t from-[#000000] via-[#000000]/55 to-transparent" />
      <div className="rtv-cine-feature-side hidden sm:block absolute inset-0 bg-gradient-to-r from-black/84 via-black/32 to-transparent" />

      <div className="rtv-cine-feature-content absolute inset-x-0 bottom-0 p-5 sm:p-8 lg:p-10 flex items-end gap-5 max-w-full">
        {!heroHasTrueBackdrop && heroPosterSrc && (
          <img
            src={heroPosterSrc}
            alt={activeHeroSlide.title}
            referrerPolicy="no-referrer"
            className="hidden sm:block w-32 lg:w-40 aspect-[2/3] object-cover rounded-xl shadow-[0_20px_48px_rgba(0,0,0,0.85)] ring-1 ring-white/15 shrink-0"
          />
        )}
        <div className="flex-1 min-w-0 flex flex-col gap-3">
        <div className="rtv-cine-feature-copy text-left space-y-1.5 max-w-2xl">
          <p className="text-xs sm:text-sm font-semibold text-[#D8B4FE]">
            {isSeriesTab
              ? pickLang(lang, { es: 'Serie destacada', ca: 'Sèrie destacada', en: 'Featured series' })
              : pickLang(lang, { es: 'Película destacada', ca: 'Pel·lícula destacada', en: 'Featured cinema' })}
          </p>
          <h2 key={activeHeroSlide.id} className="font-display font-extrabold text-2xl sm:text-4xl lg:text-5xl text-white leading-[1.04] tracking-[-0.03em] text-balance line-clamp-2">
            <FeatureTitle item={activeHeroSlide} />
          </h2>
          <p className="text-xs sm:text-sm text-zinc-200 tabular-nums break-words">
            {[
              activeHeroSlide.year,
              activeHeroSlide.rating ? `★ ${activeHeroSlide.rating}` : '',
              ...(Array.isArray(activeHeroSlide.genres)
                ? activeHeroSlide.genres.slice(0, 2)
                : []),
              activeHeroSlide.seasonsCount
                ? `${activeHeroSlide.seasonsCount} ${pickLang(lang, {
                    es: activeHeroSlide.seasonsCount === 1 ? 'Temp.' : 'Temps.',
                    ca: activeHeroSlide.seasonsCount === 1 ? 'Temp.' : 'Temps.',
                    en: activeHeroSlide.seasonsCount === 1 ? 'Season' : 'Seasons',
                  })}`
                : '',
            ]
              .filter(Boolean)
              .join(' · ')}
          </p>
        </div>

        {cleanOverview && (
          <p className="rtv-cine-hero-description text-sm sm:text-base text-zinc-200/90 leading-relaxed max-w-xl">
            {cleanOverview}
          </p>
        )}

        <div className="flex flex-wrap items-center justify-between gap-4 pt-1 w-full">
          <div className="rtv-cine-hero-buttons flex items-center gap-2.5">
            {theatrical?.isTheatricalOnly ? (
              <button
                type="button"
                onClick={(event) => {
                  triggerHaptic('light');
                  openDetails(event);
                }}
                title={theatrical.noticeText}
                className="bg-black/85 border border-amber-400/55 text-amber-300 hover:bg-black min-h-11 px-5 rounded-xl text-sm font-bold inline-flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer active:scale-[0.98] transition-all"
              >
                <span>{theatrical.badgeText}</span>
              </button>
            ) : (
            <button
              type="button"
              onPointerEnter={prepareMovie}
              onFocus={prepareMovie}
              onClick={() => {
                triggerHaptic('success');
                if (isSeriesTab && activeHeroSlide.tmdbId) {
                  onOpenSeriesDetails(activeHeroSlide.tmdbId, 1, activeHeroSlide);
                } else if (isSeriesTab) {
                  onOpenPosterItem({ ...activeHeroSlide, mediaType: 'tv' });
                } else {
                  onPlayMovie(
                    activeHeroSlide,
                    effectiveCineCastellano ? 'ES' : cineAudioOverride,
                    effectiveCineCastellano ? { forceSpanish: true } : undefined
                  );
                }
              }}
              className="rtv-cinematic-primary bg-white text-black hover:bg-zinc-200 min-h-11 px-6 rounded-xl text-sm font-bold inline-flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer active:scale-[0.98] transition-all shadow-sm"
            >
              <Play className="w-4 h-4 fill-current shrink-0" />
              <span>
                {isSeriesTab
                  ? pickLang(lang, {
                      es: 'Ver episodios',
                      ca: 'Veure episodis',
                      en: 'Episodes',
                    })
                  : pickLang(lang, {
                      es: 'Reproducir',
                      ca: 'Reproduir',
                      en: 'Play',
                    })}
              </span>
            </button>
            )}

            <button
              type="button"
              className="rtv-cinematic-secondary rtv-cine-info min-h-11 px-4 rounded-xl bg-white/14 hover:bg-white/22 sm:backdrop-blur-md text-white inline-flex items-center justify-center gap-2 text-sm font-semibold cursor-pointer active:scale-[0.98] transition-colors"
              aria-label={pickLang(lang, { es: 'Detalles', ca: 'Detalls', en: 'Details' })}
              onClick={openDetails}
            >
              <Info size={17} aria-hidden="true" />
              <span>{pickLang(lang, { es: 'Detalles', ca: 'Detalls', en: 'Details' })}</span>
            </button>

            <button
              type="button"
              onClick={(e) =>
                onToggleBookmark(
                  { ...activeHeroSlide, mediaType: isSeriesTab ? 'tv' : 'movie' },
                  e
                )
              }
              aria-pressed={isBookmarked(activeHeroSlide)}
              aria-label={pickLang(lang, {
                es: 'Mi lista',
                ca: 'La meva llista',
                en: 'My list',
              })}
              className={`min-h-11 min-w-11 px-3.5 rounded-xl sm:backdrop-blur-md inline-flex items-center justify-center gap-1.5 text-sm font-semibold cursor-pointer active:scale-[0.98] transition-colors ${
                isBookmarked(activeHeroSlide)
                  ? 'bg-[#9146FF] text-white'
                  : 'bg-white/12 hover:bg-white/20 text-white'
              }`}
            >
              {isBookmarked(activeHeroSlide) ? (
                <Check className="w-4 h-4 shrink-0" />
              ) : (
                <Plus className="w-4 h-4 shrink-0" />
              )}
              <span className="hidden sm:inline whitespace-nowrap">
                {isBookmarked(activeHeroSlide)
                  ? pickLang(lang, { es: 'Guardada', ca: 'Desada', en: 'Saved' })
                  : pickLang(lang, { es: 'Mi lista', ca: 'La meva llista', en: 'My list' })}
              </span>
            </button>
          </div>

          {heroSlides.length > 1 && (
            <div className="rtv-cine-carousel inline-flex items-center gap-1 rounded-full bg-black/75 sm:backdrop-blur-md px-1.5 py-1">
              <button
                type="button"
                aria-label={pickLang(lang, { es: 'Anterior', ca: 'Anterior', en: 'Previous' })}
                onClick={() => onChangeHeroSlideIndex((prev) => (prev - 1 + heroSlides.length) % heroSlides.length)}
                className="w-11 h-11 rounded-full bg-white/10 hover:bg-white/15 flex items-center justify-center text-zinc-200 hover:text-white cursor-pointer transition-colors"
              >
                <ChevronLeft size={24} aria-hidden="true" />
              </button>
              <span className="rtv-hero-position tabular-nums" aria-label={pickLang(lang,{es:'Destacado actual',ca:'Destacat actual',en:'Current highlight'})}>{activeHeroIdx+1}/{heroSlides.length}</span><div className="rtv-hero-dots flex items-center gap-1 px-1" role="tablist" aria-label={pickLang(lang, { es: 'Destacados', ca: 'Destacats', en: 'Highlights' })}>
                {heroSlides.map((slide, idx) => (
                  <button
                    key={slide.id}
                    type="button"
                    role="tab"
                    aria-selected={idx === activeHeroIdx}
                    aria-label={slide.title}
                    onClick={() => onChangeHeroSlideIndex(idx)}
                    className="h-7 px-1 inline-flex items-center justify-center bg-transparent border-0 cursor-pointer"
                  >
                    <span
                      className={`block h-1.5 rounded-full transition-all ${
                        idx === activeHeroIdx ? 'w-5 bg-white' : 'w-1.5 bg-white/40 hover:bg-white/75'
                      }`}
                    />
                  </button>
                ))}
              </div>
              <button
                type="button"
                aria-label={pickLang(lang, { es: 'Siguiente', ca: 'Següent', en: 'Next' })}
                onClick={() => onChangeHeroSlideIndex((prev) => (prev + 1) % heroSlides.length)}
                className="w-11 h-11 rounded-full bg-white/10 hover:bg-white/15 flex items-center justify-center text-zinc-200 hover:text-white cursor-pointer transition-colors"
              >
                <ChevronRight size={24} aria-hidden="true" />
              </button>
            </div>
          )}
        </div>
        </div>
      </div>
    </motion.div>
    </div>
  );
};
