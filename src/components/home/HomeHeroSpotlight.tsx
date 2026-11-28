/**
 * @module HomeHeroSpotlight
 * @description StreamVid-inspired full-bleed Hero Showcase Carousel on RiffanTV Home.
 * Highlights live sports matches (when active) plus top 4K/Castellano movies & series
 * with edge-to-edge artwork, dual scrims, swipe gestures, and 1-tap play.
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Info, Play, Radio } from 'lucide-react';
import type { AppLanguage, CatalogMovie, SportsMatch } from '../../types';
import { pickLang } from '../../utils/i18n';
import { triggerHaptic } from '../../utils/haptics';
import { RiffanChevronLeftIcon, RiffanChevronRightIcon } from '../ui/RiffanIcons';

interface HomeHeroSpotlightProps {
  lang: AppLanguage;
  movies: CatalogMovie[];
  series: CatalogMovie[];
  liveMatches: SportsMatch[];
  onPlayMovie: (movie: CatalogMovie) => void;
  onOpenSeries: (series: CatalogMovie) => void;
  onPlayMatch: (match: SportsMatch) => void;
}

type HeroSlide =
  | {
      kind: 'match';
      id: string;
      eyebrow: string;
      title: string;
      meta: string;
      synopsis: string;
      backdrop?: string;
      isLive: boolean;
      match: SportsMatch;
    }
  | {
      kind: 'movie' | 'series';
      id: string;
      eyebrow: string;
      title: string;
      meta: string;
      synopsis: string;
      backdrop?: string;
      poster?: string;
      item: CatalogMovie;
    };

export const HomeHeroSpotlight: React.FC<HomeHeroSpotlightProps> = ({
  lang,
  movies,
  series,
  liveMatches,
  onPlayMovie,
  onOpenSeries,
  onPlayMatch,
}) => {
  const [slideIndex, setSlideIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const touchStartXRef = useRef<number | null>(null);

  const slides = useMemo<HeroSlide[]>(() => {
    const out: HeroSlide[] = [];

    const isHeroEligibleMatch = (m: SportsMatch): boolean => {
      if (!m || m.is247Channel || !Array.isArray(m.channels) || m.channels.length === 0) {
        return false;
      }
      if (m.matchMeta?.statusState === 'finished') return false;
      const hay = `${m.matchMeta?.leagueSlug || ''} ${m.matchMeta?.leagueName || ''} ${m.competition || ''} ${m.title || ''}`.toLowerCase();
      // Never mistake Barcelona SC (Ecuador / LigaPro) or youth/women's reserves for FC Barcelona (Spain)
      if (/\b(?:ecuador|ecu\.|liga\s*pro|ecua|aucas|guayaquil|barcelona\s*sc|conmebol)\b/i.test(hay)) {
        return false;
      }
      if (/\b(?:castilla|barca\s*atletic|atletic|femenin|women|u17|u19|u20|u21|primera\s*federacion|segunda\s*federacion)\b/i.test(hay)) {
        return false;
      }
      return true;
    };

    const isEuropeanOrFeaturedMatch = (m: SportsMatch): boolean => {
      const slug = `${m.matchMeta?.leagueSlug || ''} ${m.competition || ''}`.toLowerCase();
      return (
        /\b(?:esp\.1|esp\.copa|uefa\.|eng\.1|ita\.1|ger\.1|fra\.1|fifa\.|laliga|champions|premier|copa del rey)\b/.test(
          slug
        ) ||
        /\b(?:fc\s*barcelona|real\s*madrid|atl[eé]tico|espana|españa|spain)\b/i.test(m.title || '')
      );
    };

    const eligibleMatches = liveMatches.filter(isHeroEligibleMatch);
    const activeMatch =
      eligibleMatches.find(
        (m) => (m.isLive || m.matchMeta?.statusState === 'live') && isEuropeanOrFeaturedMatch(m)
      ) ||
      eligibleMatches.find((m) => m.isLive || m.matchMeta?.statusState === 'live') ||
      eligibleMatches.find((m) => isEuropeanOrFeaturedMatch(m)) ||
      eligibleMatches[0];
    if (activeMatch) {
      const isLiveNow = Boolean(activeMatch.isLive || activeMatch.matchMeta?.statusState === 'live');
      const home = activeMatch.matchMeta?.homeTeam;
      const away = activeMatch.matchMeta?.awayTeam;
      const title = home && away ? `${home} vs ${away}` : activeMatch.title;
      const score =
        isLiveNow &&
        activeMatch.matchMeta?.homeScore !== undefined &&
        activeMatch.matchMeta?.awayScore !== undefined &&
        /^\d+$/.test(String(activeMatch.matchMeta.homeScore)) &&
        /^\d+$/.test(String(activeMatch.matchMeta.awayScore))
          ? `${activeMatch.matchMeta.homeScore}–${activeMatch.matchMeta.awayScore}`
          : '';
      out.push({
        kind: 'match',
        id: `hero-match-${activeMatch.id}`,
        eyebrow: isLiveNow
          ? pickLang(lang, { es: 'EN DIRECTO · FÚTBOL', ca: 'EN DIRECTE · FUTBOL', en: 'LIVE · FOOTBALL' })
          : pickLang(lang, { es: 'PRÓXIMO PARTIDO', ca: 'PROPER PARTIT', en: 'UPCOMING MATCH' }),
        title,
        meta: [
          activeMatch.competition || 'Fútbol HD',
          score,
          activeMatch.matchMeta?.kickoffTime || activeMatch.time || '',
        ]
          .filter(Boolean)
          .join(' · '),
        synopsis: pickLang(lang, {
          es: 'Multiseñal deportiva en alta definición y cambio instantáneo de idioma o servidor.',
          ca: 'Multisenyal esportiva en alta definició i canvi instantani d’idioma o servidor.',
          en: 'Multi-signal sports coverage in HD with instant language and feed switching.',
        }),
        backdrop: activeMatch.matchMeta?.homeLogo || undefined,
        isLive: isLiveNow,
        match: activeMatch,
      });
    }

    const featuredMovies = movies.filter((m) => m.backdrop || m.poster).slice(0, 4);
    for (const m of featuredMovies) {
      out.push({
        kind: 'movie',
        id: `hero-mov-${m.id}`,
        eyebrow: m.is4k
          ? pickLang(lang, { es: 'DESTACADA · 4K UHD', ca: 'DESTACADA · 4K UHD', en: 'FEATURED · 4K UHD' })
          : pickLang(lang, { es: 'CINE EN CARTELERA', ca: 'CINEMA DESTACAT', en: 'FEATURED MOVIE' }),
        title: m.title,
        meta: [m.year, m.rating ? `★ ${m.rating}` : '', ...(m.genres || []).slice(0, 2), m.is4k ? '4K UHD' : '1080p']
          .filter(Boolean)
          .join(' · '),
        synopsis:
          m.overview ||
          pickLang(lang, {
            es: 'Reproducción directa en la mejor calidad disponible y audio en Castellano.',
            ca: 'Reproducció directa en la millor qualitat disponible.',
            en: 'Instant playback in highest available quality.',
          }),
        backdrop: m.backdrop || m.poster,
        poster: m.poster,
        item: { ...m, mediaType: 'movie' },
      });
    }

    const featuredSeries = series.filter((s) => s.backdrop || s.poster).slice(0, 2);
    for (const s of featuredSeries) {
      out.push({
        kind: 'series',
        id: `hero-ser-${s.id}`,
        eyebrow: pickLang(lang, { es: 'SERIE DEL MOMENTO', ca: 'SÈRIE DEL MOMENT', en: 'TRENDING SERIES' }),
        title: s.title,
        meta: [
          s.year,
          s.rating ? `★ ${s.rating}` : '',
          s.seasonsCount ? `${s.seasonsCount} Temp.` : '',
          s.is4k ? '4K' : 'FHD',
        ]
          .filter(Boolean)
          .join(' · '),
        synopsis:
          s.overview ||
          pickLang(lang, {
            es: 'Todos los episodios disponibles listos para ver al instante.',
            ca: 'Tots els episodis disponibles a punt per veure a l’instant.',
            en: 'All episodes ready for instant streaming.',
          }),
        backdrop: s.backdrop || s.poster,
        poster: s.poster,
        item: { ...s, mediaType: 'tv' },
      });
    }

    return out;
  }, [movies, series, liveMatches, lang]);

  useEffect(() => {
    if (slides.length <= 1 || paused) return;
    const timer = window.setInterval(() => {
      setSlideIndex((prev) => (prev + 1) % slides.length);
    }, 6500);
    return () => window.clearInterval(timer);
  }, [slides.length, paused]);

  if (slides.length === 0) return null;

  const activeIdx = slideIndex % slides.length;
  const activeSlide = slides[activeIdx];

  const handlePrimaryAction = () => {
    triggerHaptic('success');
    if (activeSlide.kind === 'match') {
      onPlayMatch(activeSlide.match);
    } else if (activeSlide.kind === 'series') {
      onOpenSeries(activeSlide.item);
    } else {
      onPlayMovie(activeSlide.item);
    }
  };

  return (
    <section
      aria-label={pickLang(lang, { es: 'Escaparate destacado', ca: 'Aparador destacat', en: 'Featured spotlight' })}
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onTouchStart={(e) => {
        touchStartXRef.current = e.touches[0]?.clientX ?? null;
      }}
      onTouchEnd={(e) => {
        if (touchStartXRef.current === null || slides.length <= 1) return;
        const endX = e.changedTouches[0]?.clientX ?? touchStartXRef.current;
        const dx = endX - touchStartXRef.current;
        touchStartXRef.current = null;
        if (Math.abs(dx) > 40) {
          setSlideIndex((prev) =>
            dx < 0 ? (prev + 1) % slides.length : (prev - 1 + slides.length) % slides.length
          );
        }
      }}
      className="group relative w-full min-h-[250px] sm:min-h-[320px] aspect-[16/10] sm:aspect-[21/9] rounded-3xl overflow-hidden bg-[#0D0F17] border border-white/[0.09] shadow-[0_24px_60px_rgba(0,0,0,0.72)]"
    >
      {activeSlide.kind === 'match' ? (
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_top_right,rgba(124,58,237,0.34),rgba(7,8,12,0.96)_62%)] flex items-center justify-end pr-8 sm:pr-16 pointer-events-none">
          {activeSlide.backdrop && (
            <img
              src={activeSlide.backdrop}
              alt={activeSlide.title}
              referrerPolicy="no-referrer"
              className="w-36 h-36 sm:w-52 sm:h-52 object-contain opacity-25 blur-[1px]"
            />
          )}
        </div>
      ) : (
        <img
          src={activeSlide.backdrop || activeSlide.poster}
          alt={activeSlide.title}
          referrerPolicy="no-referrer"
          className="w-full h-full object-cover object-center sm:group-hover:scale-[1.03] transition-transform duration-700"
        />
      )}

      {/* StreamVid Dual Scrims for crystal legibility */}
      <div className="absolute inset-0 bg-gradient-to-t from-[#07080C] via-[#07080C]/55 to-transparent" />
      <div className="absolute inset-0 bg-gradient-to-r from-[#07080C]/92 via-[#07080C]/45 to-transparent" />

      {slides.length > 1 && (
        <>
          <button
            type="button"
            aria-label="Anterior"
            onClick={() => setSlideIndex((prev) => (prev - 1 + slides.length) % slides.length)}
            className="hidden sm:flex absolute left-3 top-1/2 -translate-y-1/2 w-10 h-10 rounded-full bg-black/55 hover:bg-[#7C3AED] border border-white/15 items-center justify-center text-white opacity-0 group-hover:opacity-100 transition-opacity cursor-pointer z-20"
          >
            <RiffanChevronLeftIcon size={18} tone="current" animate="none" />
          </button>
          <button
            type="button"
            aria-label="Siguiente"
            onClick={() => setSlideIndex((prev) => (prev + 1) % slides.length)}
            className="hidden sm:flex absolute right-3 top-1/2 -translate-y-1/2 w-10 h-10 rounded-full bg-black/55 hover:bg-[#7C3AED] border border-white/15 items-center justify-center text-white opacity-0 group-hover:opacity-100 transition-opacity cursor-pointer z-20"
          >
            <RiffanChevronRightIcon size={18} tone="current" animate="none" />
          </button>
        </>
      )}

      <div className="relative z-10 h-full p-4 sm:p-8 flex flex-col justify-end gap-2.5 max-w-2xl">
        <div className="flex items-center gap-2 text-[11px] font-extrabold uppercase tracking-widest">
          {activeSlide.kind === 'match' && activeSlide.isLive ? (
            <span className="inline-flex items-center gap-1.5 text-[#EB0400]">
              <Radio className="w-3.5 h-3.5 animate-pulse" />
              <span>{activeSlide.eyebrow}</span>
            </span>
          ) : (
            <span className="text-[#A78BFA]">{activeSlide.eyebrow}</span>
          )}
        </div>

        <h2 className="font-display font-black text-fluid-hero text-white leading-tight text-balance">
          {activeSlide.title}
        </h2>

        {activeSlide.meta && (
          <p className="text-xs sm:text-sm font-medium text-zinc-200 tabular-nums">
            {activeSlide.meta}
          </p>
        )}

        <p className="hidden sm:block text-xs sm:text-sm text-zinc-300 line-clamp-2 max-w-xl leading-relaxed">
          {activeSlide.synopsis}
        </p>

        <div className="flex items-center justify-between gap-3 pt-1">
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={handlePrimaryAction}
              className="min-h-11 px-5 sm:px-6 rounded-2xl bg-[#7C3AED] hover:bg-[#8B5CF6] text-xs sm:text-sm font-bold text-white inline-flex items-center gap-2 cursor-pointer active:scale-95 transition-all shadow-[0_10px_28px_rgba(124,58,237,0.45)]"
            >
              <Play className="w-4 h-4 fill-current shrink-0" />
              <span>
                {activeSlide.kind === 'series'
                  ? pickLang(lang, { es: 'Ver episodios', ca: 'Veure episodis', en: 'Watch episodes' })
                  : pickLang(lang, { es: 'Reproducir ahora', ca: 'Reproduir ara', en: 'Watch now' })}
              </span>
            </button>

            {activeSlide.kind !== 'match' && (
              <button
                type="button"
                onClick={() => {
                  triggerHaptic('light');
                  if (activeSlide.kind === 'series') onOpenSeries(activeSlide.item);
                  else onPlayMovie(activeSlide.item);
                }}
                className="min-h-11 px-4 rounded-2xl bg-white/[0.08] hover:bg-white/[0.15] border border-white/15 text-xs sm:text-sm font-semibold text-white inline-flex items-center gap-1.5 cursor-pointer active:scale-95 transition-all"
              >
                <Info className="w-4 h-4 shrink-0" />
                <span>{pickLang(lang, { es: 'Detalles', ca: 'Detalls', en: 'Details' })}</span>
              </button>
            )}
          </div>

          {slides.length > 1 && (
            <div className="flex items-center gap-1.5 shrink-0">
              {slides.map((s, idx) => {
                const active = idx === activeIdx;
                return (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => setSlideIndex(idx)}
                    aria-label={`Highlight ${idx + 1}`}
                    className={`h-2 rounded-full transition-all cursor-pointer ${
                      active ? 'w-6 bg-[#8B5CF6]' : 'w-2 bg-white/35 hover:bg-white/60'
                    }`}
                  />
                );
              })}
            </div>
          )}
        </div>
      </div>
    </section>
  );
};
