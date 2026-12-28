import { FeatureTitle } from '../../design-system/FeatureTitle';
import { rememberPoster } from '../../design-system/SheetGrip';
import { paintAmbient } from '../../design-system/ambientArtwork';
import { warmCatalog } from '../../utils/warmCatalog';
import { getTheatricalReleaseState } from '../../utils/theatricalRelease';
import { movieRequest } from '../../utils/movieRequest';
import { checkIsNestedSandboxFrame } from '../../utils/appSessionHelpers';
import React, { useRef } from 'react';
import {CinematicTrailerPreview} from '../ui/CinematicTrailerPreview';
import {useCinematicVisibility} from '../ui/useCinematicVisibility';
import { motion, useReducedMotion } from 'motion/react';
import { ChevronLeft, ChevronRight, Info, Play } from 'lucide-react';
import { WatchlistMorphIcon } from '../../design-system/primitives/WatchlistMorphIcon';
import type { AppLanguage, CatalogMovie } from '../../types';
import { pickLang } from '../../utils/i18n';
import { triggerHaptic } from '../../utils/haptics';
import { sanitizeCatalogSynopsis } from '../../utils/editorialText';
import {
  buildTmdbBackdropSrcSet,
  hasDistinctBackdrop,
  upgradeTmdbArtwork,
} from '../../utils/artworkUrl';
import { useDominantColor } from '../../hooks/useDominantColor';
import { formatAmbientRgba } from '../../utils/ambientBackdrop';
import { LiquidSurface } from '../visual/LiquidSurface';
import { useLiquidGlassOptics } from '../visual/LiquidGlassDefs';
import {
  extractAmbientFromImageElement,
  fallbackAmbientFromSeed,
  getCachedAmbient,
} from '../../core/cine/colorExtractor';
import { useCineStore } from '../../core/cine/useCineStore';

function upgradeCineArtworkUrl(url: string | undefined): string | undefined {
  return upgradeTmdbArtwork(url, 'w1280');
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

export const CineHeroSkeleton: React.FC = () => (
  <div
    aria-hidden="true"
    className="rtv-cine-feature relative w-full overflow-hidden rounded-[20px] bg-[var(--bg-surface,#0b0b0e)]"
  >
    <div className="absolute inset-0 skeleton-shimmer bg-[#0e0e14]" />
    <div className="absolute inset-0 bg-gradient-to-t from-black via-black/45 to-transparent" />
    <div className="absolute inset-x-0 bottom-0 p-5 sm:p-8 lg:p-10 space-y-3 max-w-2xl">
      <div className="h-3.5 w-28 rounded bg-white/10" />
      <div className="h-9 sm:h-12 w-3/4 rounded-lg bg-white/15" />
      <div className="h-4 w-44 rounded bg-white/10" />
      <div className="h-4 w-full max-w-lg rounded bg-white/10 hidden sm:block" />
      <div className="flex items-center gap-2.5 pt-2">
        <div className="h-11 w-36 rounded-xl bg-white/20" />
        <div className="h-11 w-28 rounded-xl bg-white/10" />
      </div>
    </div>
  </div>
);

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
  const useSvgRefraction = useLiquidGlassOptics();
  const heroPaused = useCineStore((s) => s.heroPaused);
  const heroAutoAdvanceMs = useCineStore((s) => s.heroAutoAdvanceMs);
  const stage = useCinematicVisibility<HTMLDivElement>();
  const [previewActive, setPreviewActive] = React.useState(false);
  const [backdropFailed, setBackdropFailed] = React.useState(false);
  const [posterFailed, setPosterFailed] = React.useState(false);
  const activeHeroIdx = heroSlides.length > 0 ? heroSlideIndex % heroSlides.length : 0;
  const activeHeroSlide = heroSlides[activeHeroIdx] || null;

  const warmup = useRef<(() => void) | undefined>(undefined);
  React.useEffect(() => () => warmup.current?.(), [activeHeroSlide, cineAudioOverride, effectiveCineCastellano]);

  const dominant = useDominantColor(activeHeroSlide?.poster || activeHeroSlide?.backdrop, {
    fallbackSeed: activeHeroSlide?.title || 'cine',
    applyToDocument: true,
    enabled: Boolean(activeHeroSlide),
  });

  const heroHasTrueBackdrop = activeHeroSlide
    ? hasDistinctBackdrop(activeHeroSlide.backdrop, activeHeroSlide.poster)
    : false;
  const heroArtSrc = activeHeroSlide
    ? upgradeCineArtworkUrl(activeHeroSlide.backdrop || activeHeroSlide.poster)
    : undefined;

  React.useEffect(() => {
    setBackdropFailed(false);
    setPosterFailed(false);
    if (!activeHeroSlide) return;
    const sourceKey = heroArtSrc || activeHeroSlide.id;
    const cached = heroArtSrc ? getCachedAmbient(heroArtSrc) : null;
    if (cached) {
      useCineStore.getState().setAmbient(cached, sourceKey);
    } else if (!heroHasTrueBackdrop) {
      useCineStore.getState().setAmbient(
        fallbackAmbientFromSeed(activeHeroSlide.title || activeHeroSlide.id),
        sourceKey
      );
    }
  }, [activeHeroSlide, heroArtSrc, heroHasTrueBackdrop]);

  React.useEffect(() => () => {
    useCineStore.getState().setHeroPaused(false);
  }, []);

  const syncHeroPaused = (paused: boolean) => {
    onHeroHoverChange(paused);
    useCineStore.getState().setHeroPaused(paused);
  };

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
  const heroPosterSrc = upgradeTmdbArtwork(activeHeroSlide.poster, 'w780') || activeHeroSlide.poster;
  const showTrueBackdrop = heroHasTrueBackdrop && Boolean(heroArtSrc) && !backdropFailed;
  const showPosterArtwork = !showTrueBackdrop && Boolean(heroPosterSrc) && !posterFailed;
  const cleanOverview = activeHeroSlide.overview
    ? sanitizeCatalogSynopsis(activeHeroSlide.overview, '', 155)
    : '';

  return (
    <div className="rtv-art-frame">
      <canvas key={heroArtSrc || heroPosterSrc} width="1" height="1" aria-hidden="true" />
    <motion.div
      ref={stage.ref}
      data-cinematic-active={stage.visible && !previewActive}
      initial={reduceMotion ? false : { opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: reduceMotion ? 0 : 0.22, ease: [0.22, 1, 0.36, 1] }}
      style={{
        boxShadow: '0 20px 56px -18px rgba(0,0,0,0.88)',
      }}
      onKeyDown={(e) => {
        if (heroSlides.length <= 1) return;
        const target = e.target as HTMLElement | null;
        if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) {
          return;
        }
        if (e.key === 'ArrowRight') {
          e.preventDefault();
          onChangeHeroSlideIndex((prev) => (prev + 1) % heroSlides.length);
        } else if (e.key === 'ArrowLeft') {
          e.preventDefault();
          onChangeHeroSlideIndex((prev) => (prev - 1 + heroSlides.length) % heroSlides.length);
        }
      }}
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
      onMouseEnter={() => syncHeroPaused(true)}
      onMouseLeave={(event) => syncHeroPaused(event.currentTarget.contains(document.activeElement))}
      onFocusCapture={() => syncHeroPaused(true)}
      onBlurCapture={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
          syncHeroPaused(event.currentTarget.matches(':hover'));
        }
      }}
      data-art={showTrueBackdrop || showPosterArtwork ? 'ready' : 'missing'}
      className="rtv-cine-feature rtv-cine-scroll-hero group relative w-full overflow-hidden rounded-[22px] border border-white/[0.09] bg-[#0b0b0f]"
    >
      {showTrueBackdrop ? (
        <img
          key={heroArtSrc}
          onLoad={(event) => {
            paintAmbient(event.currentTarget);
            const tokens = extractAmbientFromImageElement(
              event.currentTarget,
              activeHeroSlide.title || activeHeroSlide.id
            );
            useCineStore.getState().setAmbient(tokens, heroArtSrc || activeHeroSlide.id);
          }}
          onError={() => {
            setBackdropFailed(true);
            useCineStore.getState().setAmbient(
              fallbackAmbientFromSeed(activeHeroSlide.title || activeHeroSlide.id),
              heroArtSrc || activeHeroSlide.id
            );
          }}
          src={heroArtSrc}
          srcSet={buildTmdbBackdropSrcSet(activeHeroSlide.backdrop)}
          sizes="(max-width: 768px) 100vw, 1280px"
          alt=""
          aria-hidden="true"
          fetchPriority="high"
          decoding="async"
          referrerPolicy="no-referrer"
          className="rtv-cinematic-art rtv-cinematic-motion-art rtv-cine-feature-art absolute inset-0 w-full h-full object-cover object-[50%_22%] opacity-100 rtv-cinematic-true-art"
        />
      ) : showPosterArtwork ? (
        <>
          {/* Mobile: crisp full-bleed portrait poster (never an empty void!) */}
          <img
            key={`mob-${heroPosterSrc}`}
            src={heroPosterSrc}
            alt={activeHeroSlide.title}
            fetchPriority="high"
            decoding="async"
            referrerPolicy="no-referrer"
            onLoad={(event) => {
              paintAmbient(event.currentTarget);
              const tokens = extractAmbientFromImageElement(
                event.currentTarget,
                activeHeroSlide.title || activeHeroSlide.id
              );
              useCineStore.getState().setAmbient(tokens, heroPosterSrc || activeHeroSlide.id);
            }}
            onError={() => setPosterFailed(true)}
            className="sm:hidden absolute inset-0 w-full h-full object-cover object-[50%_18%] opacity-100"
          />
          {/* Desktop: soft cinematic ambient backdrop behind framed poster */}
          <img
            key={`desk-bg-${heroPosterSrc}`}
            src={heroPosterSrc}
            alt=""
            aria-hidden="true"
            decoding="async"
            referrerPolicy="no-referrer"
            onError={() => setPosterFailed(true)}
            className="hidden sm:block absolute inset-0 w-full h-full object-cover object-center scale-110 blur-2xl opacity-45"
          />
        </>
      ) : (
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-[radial-gradient(ellipse_at_75%_25%,rgba(232,185,89,0.12),rgba(14,14,18,0.94)_55%,#050507_100%)]"
        />
      )}
      <CinematicTrailerPreview onActiveChange={setPreviewActive} key={JSON.stringify([activeHeroSlide.id, activeHeroSlide.tmdbId, isSeriesTab, lang])} item={activeHeroSlide} kind={isSeriesTab ? 'tv' : 'movie'} lang={lang} />
      {/* Dual multi-stop obsidian cinema scrim guaranteeing crisp text legibility */}
      <div
        className="rtv-cine-feature-scrim absolute inset-0 pointer-events-none"
        style={{
          background: showTrueBackdrop || showPosterArtwork
            ? 'linear-gradient(to top, rgba(5,5,7,0.98) 0%, rgba(5,5,7,0.78) 34%, rgba(5,5,7,0.22) 66%, rgba(5,5,7,0.12) 100%)'
            : 'linear-gradient(to top, rgba(7,8,11,0.82) 0%, rgba(7,8,11,0.38) 46%, rgba(7,8,11,0.08) 100%)',
        }}
      />
      <div className="rtv-cine-feature-side hidden sm:block absolute inset-0 bg-gradient-to-r from-black/88 via-black/36 to-transparent pointer-events-none" />

      <div className="rtv-cine-feature-content absolute inset-x-0 bottom-0 p-5 sm:p-8 lg:p-10 flex items-end gap-5 max-w-full">
        {showPosterArtwork && (
          <img
            src={heroPosterSrc}
            alt={activeHeroSlide.title}
            onError={() => setPosterFailed(true)}
            referrerPolicy="no-referrer"
            className="hidden sm:block w-32 lg:w-40 aspect-[2/3] object-cover rounded-xl shadow-[0_20px_48px_rgba(0,0,0,0.85)] ring-1 ring-white/15 shrink-0"
          />
        )}
        <div className="flex-1 min-w-0 flex flex-col gap-3">
        <div className="rtv-cine-feature-copy text-left space-y-1.5 max-w-2xl">
          <p className="text-[11px] sm:text-xs font-bold uppercase tracking-[0.12em] text-[#E8B959]">
            {isSeriesTab
              ? pickLang(lang, { es: 'Serie destacada', ca: 'Sèrie destacada', en: 'Featured series' })
              : pickLang(lang, { es: 'Película destacada', ca: 'Pel·lícula destacada', en: 'Featured cinema' })}
          </p>
          <h2 key={activeHeroSlide.id} data-cinematic-title="true" className="font-display font-extrabold text-2xl sm:text-4xl lg:text-5xl text-white leading-[1.04] tracking-[-0.03em] text-balance line-clamp-2">
            <FeatureTitle item={activeHeroSlide} />
          </h2>
          <p className="text-xs sm:text-sm text-zinc-200 tabular-nums break-words">
            {[
              activeHeroSlide.year,
              activeHeroSlide.rating
                ? `★ ${(() => {
                    const n = Number(String(activeHeroSlide.rating).replace(',', '.'));
                    return Number.isFinite(n) && n > 0 ? n.toFixed(1) : activeHeroSlide.rating;
                  })()}`
                : '',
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
          <p key={activeHeroSlide.id} data-cinematic-copy="true" className="rtv-cine-hero-description text-sm sm:text-base text-zinc-200/90 leading-relaxed max-w-xl">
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
              onClick={(event) => {
                triggerHaptic('success');
                if (isSeriesTab && activeHeroSlide.tmdbId) {
                  onOpenSeriesDetails(activeHeroSlide.tmdbId, 1, activeHeroSlide);
                } else if (isSeriesTab) {
                  onOpenPosterItem({ ...activeHeroSlide, mediaType: 'tv' });
                } else {
                  openDetails(event);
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
              data-liquid-mode={useSvgRefraction ? 'svg-refract' : 'fresnel-fallback'}
              className="rtv-cinematic-secondary rtv-cine-info rtv-liquid-surface rtv-liquid-control min-h-11 px-4 rounded-xl hover:brightness-110 text-white inline-flex items-center justify-center gap-2 text-sm font-semibold cursor-pointer active:scale-[0.98] transition-all"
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
                  ? 'bg-white text-black'
                  : 'bg-white/12 hover:bg-white/20 text-white'
              }`}
            >
              <WatchlistMorphIcon saved={isBookmarked(activeHeroSlide)} size={16} />
              <span className="hidden sm:inline whitespace-nowrap">
                {isBookmarked(activeHeroSlide)
                  ? pickLang(lang, { es: 'Guardada', ca: 'Desada', en: 'Saved' })
                  : pickLang(lang, { es: 'Mi lista', ca: 'La meva llista', en: 'My list' })}
              </span>
            </button>
          </div>

          {heroSlides.length > 1 && (
            <div className="rtv-cine-carousel inline-flex items-center gap-1 px-2 py-1 rounded-full bg-black/55 backdrop-blur-md border border-white/12 ml-auto">
              <button
                type="button"
                aria-label={pickLang(lang, { es: 'Anterior', ca: 'Anterior', en: 'Previous' })}
                onClick={() => onChangeHeroSlideIndex((prev) => (prev - 1 + heroSlides.length) % heroSlides.length)}
                className="w-7 h-7 rounded-full hover:bg-white/[0.14] flex items-center justify-center text-zinc-200 hover:text-white cursor-pointer transition-colors"
              >
                <ChevronLeft size={16} aria-hidden="true" />
              </button>
              <span className="rtv-hero-position text-[11px] font-bold text-zinc-200 tabular-nums px-1" aria-label={pickLang(lang,{es:'Destacado actual',ca:'Destacat actual',en:'Current highlight'})}>{activeHeroIdx+1}/{heroSlides.length}</span>
              <div className="rtv-hero-dots hidden sm:flex items-center gap-1 px-1" role="tablist" aria-label={pickLang(lang, { es: 'Destacados', ca: 'Destacats', en: 'Highlights' })}>
                {heroSlides.map((slide, idx) => (
                  <button
                    key={`${slide.id}-${idx}`}
                    type="button"
                    role="tab"
                    aria-selected={idx === activeHeroIdx}
                    aria-label={slide.title}
                    onClick={() => onChangeHeroSlideIndex(idx)}
                    className="h-6 px-0.5 inline-flex items-center justify-center bg-transparent border-0 cursor-pointer"
                  >
                    {idx === activeHeroIdx ? (
                      <span className="rtv-hero-progress-track">
                        <span
                          key={`${slide.id}-${activeHeroIdx}`}
                          className="rtv-hero-progress-fill"
                          data-paused={heroPaused || previewActive ? 'true' : 'false'}
                          style={{ animationDuration: `${heroAutoAdvanceMs}ms` }}
                        />
                      </span>
                    ) : (
                      <span className="block h-1.5 w-1.5 rounded-full bg-white/40 hover:bg-white/75 transition-colors" />
                    )}
                  </button>
                ))}
              </div>
              <button
                type="button"
                aria-label={pickLang(lang, { es: 'Siguiente', ca: 'Següent', en: 'Next' })}
                onClick={() => onChangeHeroSlideIndex((prev) => (prev + 1) % heroSlides.length)}
                className="w-7 h-7 rounded-full hover:bg-white/[0.14] flex items-center justify-center text-zinc-200 hover:text-white cursor-pointer transition-colors"
              >
                <ChevronRight size={16} aria-hidden="true" />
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
