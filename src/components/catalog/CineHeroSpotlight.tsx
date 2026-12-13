import React, { useRef } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { Check, ChevronLeft, ChevronRight, Info, Play, Plus } from 'lucide-react';
import type { AppLanguage, CatalogMovie } from '../../types';
import { pickLang } from '../../utils/i18n';
import { triggerHaptic } from '../../utils/haptics';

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

  if (!activeHeroSlide) return null;

  return (
    <motion.div
      initial={reduceMotion ? false : { opacity: 0, y: 12, scale: 0.99 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{ duration: reduceMotion ? 0 : 0.26, ease: [0.16, 1, 0.3, 1] }}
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
      onMouseLeave={() => onHeroHoverChange(false)}
      onFocusCapture={() => onHeroHoverChange(true)}
      onBlurCapture={(event) => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) onHeroHoverChange(false); }}
      className="rtv-cine-feature group relative w-full min-h-[260px] sm:min-h-[360px] aspect-[5/4] sm:aspect-[21/9] rounded-xl sm:rounded-2xl overflow-hidden bg-black"
    >
      <img
        src={activeHeroSlide.backdrop || activeHeroSlide.poster}
        alt=""
        fetchPriority="high"
        decoding="async"
        referrerPolicy="no-referrer"
        className="rtv-cine-feature-art absolute inset-0 w-full h-full object-cover object-center"
      />
      {/* Dual multi-stop scrim guaranteeing crisp text legibility */}
      <div className="rtv-cine-feature-scrim absolute inset-0 bg-gradient-to-t from-[#000000] via-[#000000]/60 to-transparent" />
      <div className="rtv-cine-feature-side hidden sm:block absolute inset-0 bg-gradient-to-r from-black/85 via-black/25 to-transparent" />

      {heroSlides.length > 1 && <div className="rtv-cine-carousel absolute top-2 right-2 z-10 flex items-center gap-1 rounded-xl bg-black/65 p-0.5 text-white">
        <button type="button" aria-label={pickLang(lang,{es:'Anterior',ca:'Anterior',en:'Previous'})} onClick={()=>onChangeHeroSlideIndex(prev=>(prev-1+heroSlides.length)%heroSlides.length)} className="w-11 h-11 flex items-center justify-center rounded-lg hover:bg-white/15"><ChevronLeft size={20}/></button>
        <span className="text-xs tabular-nums" aria-live="polite">{activeHeroIdx+1}/{heroSlides.length}</span>
        <button type="button" aria-label={pickLang(lang,{es:'Siguiente',ca:'Següent',en:'Next'})} onClick={()=>onChangeHeroSlideIndex(prev=>(prev+1)%heroSlides.length)} className="w-11 h-11 flex items-center justify-center rounded-lg hover:bg-white/15"><ChevronRight size={20}/></button>
      </div>}
      <div className="rtv-cine-feature-content absolute inset-x-0 bottom-0 p-3.5 sm:p-7 flex flex-col gap-2.5 sm:gap-3 max-w-2xl">
        <button
          type="button"
          onClick={() =>
            onOpenPosterItem({ ...activeHeroSlide, mediaType: isSeriesTab ? 'tv' : 'movie' })
          }
          className="text-left space-y-1.5 cursor-pointer rounded-lg focus-visible:outline-2 focus-visible:outline-[#A78BFA]"
        >
          <p className="text-xs font-medium text-zinc-200">
            {isSeriesTab
              ? pickLang(lang, { es: 'Serie destacada', ca: 'Sèrie destacada', en: 'Featured series' })
              : pickLang(lang, { es: 'Película destacada', ca: 'Pel·lícula destacada', en: 'Featured cinema' })}
          </p>
          <h3 className="font-semibold text-2xl sm:text-4xl lg:text-5xl text-white leading-tight text-balance line-clamp-2">
            {activeHeroSlide.title}
          </h3>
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
        </button>
        {activeHeroSlide.overview && (
          <p className="rtv-cine-hero-description text-sm text-zinc-300 leading-relaxed line-clamp-2">{activeHeroSlide.overview}</p>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3 pt-0.5">
          <div className="rtv-cine-hero-buttons flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => {
                triggerHaptic('success');
                if (isSeriesTab && activeHeroSlide.tmdbId) {
                  onOpenSeriesDetails(activeHeroSlide.tmdbId, 1, activeHeroSlide);
                } else if (isSeriesTab) {
                  onOpenPosterItem({...activeHeroSlide,mediaType:'tv'});
                } else {
                  onPlayMovie(
                    activeHeroSlide,
                    effectiveCineCastellano ? 'ES' : cineAudioOverride,
                    effectiveCineCastellano ? { forceSpanish: true } : undefined
                  );
                }
              }}
              className="bg-white text-black hover:bg-zinc-200 min-h-11 px-5 sm:px-6 rounded-lg text-sm font-semibold inline-flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer active:scale-95 transition-all"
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

            <button type="button" className="rtv-cine-info min-h-11 px-3 rounded-lg border border-white/20 text-white inline-flex items-center gap-2 text-sm font-medium" onClick={() => onOpenPosterItem({...activeHeroSlide, mediaType: isSeriesTab ? 'tv' : 'movie'})}>
              <Info size={18} aria-hidden="true" />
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
                es: 'Mi Lista',
                ca: 'La meva llista',
                en: 'My List',
              })}
              className={`min-h-[44px] min-w-[44px] px-3.5 rounded-lg border inline-flex items-center justify-center gap-1.5 text-xs font-semibold cursor-pointer active:scale-95 transition-all ${
                isBookmarked(activeHeroSlide)
                  ? 'bg-white border-white text-black'
                  : 'bg-black/55 hover:bg-white/15 border-white/20 text-white'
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


        </div>
      </div>
    </motion.div>
  );
};
