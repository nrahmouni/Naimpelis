/**
 * @module HomeHeroSpotlight
 * @description Informative, crisp Hero Showcase Carousel on RiffanTV Home.
 * Renders full-bleed HD backdrops (`absolute inset-0`) with high-contrast scrims,
 * framed vertical posters + ratings/genres/synopsis for Cinema & Series,
 * and dual-crest verified TV-guide cards for Live/Upcoming Football.
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { CalendarClock, Film, Info, Play, Star, Tv } from 'lucide-react';
import type { AppLanguage, CatalogMovie, SportsMatch } from '../../types';
import { pickLang } from '../../utils/i18n';
import { triggerHaptic } from '../../utils/haptics';
import { useFeatureFlag } from '../../hooks/useFeatureFlag';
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

function upgradeHeroArtworkUrl(url: string | undefined, variant: 'backdrop' | 'poster'): string | undefined {
  if (!url || typeof url !== 'string') return undefined;
  const trimmed = url.trim();
  if (!trimmed) return undefined;
  if (/image\.tmdb\.org\/t\/p\//i.test(trimmed)) {
    const targetSize = variant === 'backdrop' ? 'w1280' : 'w780';
    return trimmed.replace(/\/t\/p\/(?:w\d+|original)\//i, `/t/p/${targetSize}/`);
  }
  return trimmed;
}

type HeroSlide =
  | {
      kind: 'match';
      id: string;
      eyebrow: string;
      title: string;
      competition: string;
      scoreLabel: string;
      timeLabel: string;
      verifiedChannels: string[];
      synopsis: string;
      homeTeam: string;
      awayTeam: string;
      homeLogo?: string;
      awayLogo?: string;
      isLive: boolean;
      match: SportsMatch;
    }
  | {
      kind: 'movie' | 'series';
      id: string;
      eyebrow: string;
      title: string;
      year: string;
      rating: string;
      qualityBadge: string;
      genres: string[];
      extraMeta: string;
      synopsis: string;
      backdrop?: string;
      poster?: string;
      hasTrueBackdrop: boolean;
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
  const useV2Home = useFeatureFlag('v2_home', true);

  const slides = useMemo<HeroSlide[]>(() => {
    const out: HeroSlide[] = [];

    const isHeroEligibleMatch = (m: SportsMatch): boolean => {
      if (!m || m.is247Channel || !Array.isArray(m.channels) || m.channels.length === 0) {
        return false;
      }
      if (m.matchMeta?.statusState === 'finished') return false;
      const hay = `${m.matchMeta?.leagueSlug || ''} ${m.matchMeta?.leagueName || ''} ${m.competition || ''} ${m.title || ''}`.toLowerCase();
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
      const home = activeMatch.matchMeta?.homeTeam || activeMatch.title.split(/\s+vs\s+/i)[0] || '';
      const away = activeMatch.matchMeta?.awayTeam || activeMatch.title.split(/\s+vs\s+/i)[1] || '';
      const title = home && away ? `${home} vs ${away}` : activeMatch.title;
      const scoreLabel =
        isLiveNow &&
        activeMatch.matchMeta?.homeScore !== undefined &&
        activeMatch.matchMeta?.awayScore !== undefined &&
        /^\d+$/.test(String(activeMatch.matchMeta.homeScore)) &&
        /^\d+$/.test(String(activeMatch.matchMeta.awayScore))
          ? `${activeMatch.matchMeta.homeScore} – ${activeMatch.matchMeta.awayScore}`
          : 'VS';
      const verifiedChannels = Array.from(
        new Set(
          (activeMatch.channels || [])
            .map((ch) =>
              String(ch.label || '')
                .replace(/\s*\([^)]*·[^)]*\)/g, '')
                .replace(/\s*\([^)]*$/g, '')
                .split('·')[0]
                .replace(/\b(?:Oficial|Gu[ií]a\s*TV)\b/gi, '')
                .replace(/\|[A-Z]{2,4}\|\s*/g, '')
                .replace(/\s{2,}/g, ' ')
                .trim()
            )
            .filter((name) => name && !/now\s*(?:tv|sports|player)/i.test(name))
        )
      ).slice(0, 3);
      const timeLabel =
        (isLiveNow ? activeMatch.matchMeta?.statusLabel : '') ||
        activeMatch.matchMeta?.kickoffTime ||
        activeMatch.time ||
        activeMatch.matchMeta?.statusLabel ||
        '';

      out.push({
        kind: 'match',
        id: `hero-match-${activeMatch.id}`,
        eyebrow: isLiveNow
          ? pickLang(lang, { es: 'EN DIRECTO · FÚTBOL', ca: 'EN DIRECTE · FUTBOL', en: 'LIVE · FOOTBALL' })
          : pickLang(lang, { es: 'PRÓXIMO PARTIDO', ca: 'PROPER PARTIT', en: 'UPCOMING MATCH' }),
        title,
        competition: activeMatch.matchMeta?.leagueName || activeMatch.competition || 'Fútbol HD',
        scoreLabel,
        timeLabel,
        verifiedChannels,
        synopsis:
          verifiedChannels.length > 0
            ? pickLang(lang, {
                es: `Retransmisión verificada en ${verifiedChannels.join(' · ')} con cambio rápido de señal.`,
                ca: `Retransmissió verificada a ${verifiedChannels.join(' · ')} amb canvi ràpid de senyal.`,
                en: `Verified broadcast on ${verifiedChannels.join(' · ')} with instant feed switching.`,
              })
            : pickLang(lang, {
                es: 'Multiseñal deportiva en alta definición con verificación de guía oficial.',
                ca: 'Multisenyal esportiva en alta definició amb verificació de guia oficial.',
                en: 'Multi-signal sports broadcast verified against official TV schedule.',
              }),
        homeTeam: home,
        awayTeam: away,
        homeLogo: activeMatch.matchMeta?.homeLogo,
        awayLogo: activeMatch.matchMeta?.awayLogo,
        isLive: isLiveNow,
        match: activeMatch,
      });
    }

    const cleanHeroSynopsis = (raw: string | undefined, fallback: string): string => {
      const txt = String(raw || '').trim();
      if (!txt || /reproducci[oó]n\s+directa\s+hls|v[ií]a\s+(?:movidy|embed|stream)|embed69/i.test(txt)) {
        return fallback;
      }
      return txt;
    };

    const scoreVodHeroCandidate = (v: CatalogMovie): number => {
      const upBg = upgradeHeroArtworkUrl(v.backdrop, 'backdrop');
      const upPoster = upgradeHeroArtworkUrl(v.poster, 'poster');
      const hasDistinctBackdrop = Boolean(upBg && upPoster && upBg !== upPoster);
      const hasRealSynopsis = Boolean(
        v.overview &&
          v.overview.trim().length > 40 &&
          !/reproducci[oó]n\s+directa\s+hls|v[ií]a\s+(?:movidy|embed)|embed69/i.test(v.overview)
      );
      return (
        (hasDistinctBackdrop ? 12 : upBg ? 3 : 0) +
        (hasRealSynopsis ? 6 : 0) +
        (v.rating ? 4 : 0) +
        (v.year ? 3 : 0) +
        ((v.genres || []).length > 0 ? 3 : 0) +
        (v.is4k ? 2 : 0)
      );
    };

    const featuredMovies = [...movies]
      .filter((m) => m.backdrop || m.poster)
      .sort((a, b) => scoreVodHeroCandidate(b) - scoreVodHeroCandidate(a))
      .slice(0, 4);

    for (const m of featuredMovies) {
      const upgradedBackdrop = upgradeHeroArtworkUrl(m.backdrop, 'backdrop');
      const upgradedPoster = upgradeHeroArtworkUrl(m.poster, 'poster');
      const hasTrueBackdrop = Boolean(upgradedBackdrop && upgradedBackdrop !== upgradedPoster);
      out.push({
        kind: 'movie',
        id: `hero-mov-${m.id}`,
        eyebrow: m.is4k
          ? pickLang(lang, { es: 'ESTRENO · 4K UHD', ca: 'ESTRENA · 4K UHD', en: 'FEATURED · 4K UHD' })
          : pickLang(lang, { es: 'CINE DESTACADO', ca: 'CINEMA DESTACAT', en: 'FEATURED MOVIE' }),
        title: m.title,
        year: m.year ? String(m.year) : '',
        rating: m.rating ? String(m.rating) : '',
        qualityBadge: m.is4k ? '4K UHD' : '1080p HD',
        genres: (m.genres || []).slice(0, 3),
        extraMeta: m.platform
          ? String(m.platform)
          : (m.languages || []).includes('CASTELLANO')
          ? 'Castellano'
          : '',
        synopsis: cleanHeroSynopsis(
          m.overview,
          pickLang(lang, {
            es: 'Disponible para reproducir al instante con selección de servidor, idioma y subtítulos.',
            ca: 'Disponible per reproduir a l’instant amb selecció de servidor, idioma i subtítols.',
            en: 'Ready for instant streaming with server, language, and subtitle selection.',
          })
        ),
        backdrop: upgradedBackdrop || upgradedPoster,
        poster: upgradedPoster || upgradedBackdrop,
        hasTrueBackdrop,
        item: { ...m, mediaType: 'movie' },
      });
    }

    const featuredSeries = [...series]
      .filter((s) => s.backdrop || s.poster)
      .sort((a, b) => scoreVodHeroCandidate(b) - scoreVodHeroCandidate(a))
      .slice(0, 2);

    for (const s of featuredSeries) {
      const upgradedBackdrop = upgradeHeroArtworkUrl(s.backdrop, 'backdrop');
      const upgradedPoster = upgradeHeroArtworkUrl(s.poster, 'poster');
      const hasTrueBackdrop = Boolean(upgradedBackdrop && upgradedBackdrop !== upgradedPoster);
      out.push({
        kind: 'series',
        id: `hero-ser-${s.id}`,
        eyebrow: pickLang(lang, { es: 'SERIE DESTACADA', ca: 'SÈRIE DESTACADA', en: 'FEATURED SERIES' }),
        title: s.title,
        year: s.year ? String(s.year) : '',
        rating: s.rating ? String(s.rating) : '',
        qualityBadge: s.is4k ? '4K UHD' : 'FHD',
        genres: (s.genres || []).slice(0, 3),
        extraMeta: s.seasonsCount
          ? `${s.seasonsCount} ${pickLang(lang, { es: 'Temp.', ca: 'Temp.', en: 'Seasons' })}`
          : '',
        synopsis: cleanHeroSynopsis(
          s.overview,
          pickLang(lang, {
            es: 'Temporadas y episodios completos listos con audio multi-idioma y subtítulos.',
            ca: 'Temporades i episodis complets a punt amb àudio multi-idioma i subtítols.',
            en: 'Full seasons and episodes ready with multi-audio and subtitles.',
          })
        ),
        backdrop: upgradedBackdrop || upgradedPoster,
        poster: upgradedPoster || upgradedBackdrop,
        hasTrueBackdrop,
        item: { ...s, mediaType: 'tv' },
      });
    }

    return out;
  }, [movies, series, liveMatches, lang]);

  useEffect(() => {
    if (slides.length <= 1 || paused) return;
    const timer = window.setInterval(() => {
      setSlideIndex((prev) => (prev + 1) % slides.length);
    }, 9000);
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
        setPaused(true);
        touchStartXRef.current = e.touches[0]?.clientX ?? null;
      }}
      onTouchEnd={(e) => {
        if (touchStartXRef.current !== null && slides.length > 1) {
          const endX = e.changedTouches[0]?.clientX ?? touchStartXRef.current;
          const dx = endX - touchStartXRef.current;
          if (Math.abs(dx) > 40) {
            setSlideIndex((prev) =>
              dx < 0 ? (prev + 1) % slides.length : (prev - 1 + slides.length) % slides.length
            );
          }
        }
        touchStartXRef.current = null;
        setPaused(false);
      }}
      className={
        useV2Home
          ? 'group relative w-full min-h-[290px] sm:min-h-[420px] lg:min-h-[460px] rounded-[var(--radius-xl)] overflow-hidden bg-[var(--bg-obsidian)] border border-[var(--border-subtle)] shadow-[var(--shadow-elevation-3)] flex items-end'
          : 'group relative w-full min-h-[280px] sm:min-h-[390px] lg:min-h-[430px] rounded-xl overflow-hidden bg-[var(--bg-obsidian)] border border-white/[0.08] shadow-[0_28px_72px_rgba(0,0,0,0.8)] flex items-end'
      }
    >
      {/* Absolute Background Artwork Layer */}
      <div className="absolute inset-0 overflow-hidden pointer-events-none">
        {activeSlide.kind === 'match' ? (
          <div className="w-full h-full bg-[radial-gradient(ellipse_85%_70%_at_75%_15%,rgba(16,185,129,0.22),rgba(56,189,248,0.12)_42%,rgba(5,5,7,0.98)_76%)]" />
        ) : activeSlide.backdrop ? (
          <img
            src={activeSlide.backdrop}
            alt=""
            aria-hidden="true"
            referrerPolicy="no-referrer"
            className={`w-full h-full object-cover object-center transition-transform duration-700 ${
              activeSlide.hasTrueBackdrop
                ? 'opacity-90 sm:group-hover:scale-[1.025]'
                : 'opacity-40 blur-md scale-110'
            }`}
          />
        ) : (
          <div className="w-full h-full bg-[radial-gradient(ellipse_at_top_right,rgba(124,58,237,0.24),rgba(5,5,7,0.98)_70%)]" />
        )}

        {/* Cinematic Multi-Stop Scrims */}
        <div className="absolute inset-0 bg-gradient-to-t from-[var(--bg-obsidian)] via-[var(--bg-obsidian)]/58 to-transparent" />
        <div className="absolute inset-0 bg-gradient-to-r from-[var(--bg-obsidian)]/95 via-[var(--bg-obsidian)]/62 to-transparent" />
      </div>

      {/* Desktop prev / next controls */}
      {slides.length > 1 && (
        <>
          <button
            type="button"
            aria-label="Anterior"
            onClick={() => setSlideIndex((prev) => (prev - 1 + slides.length) % slides.length)}
            className="hidden sm:flex min-w-11 min-h-11 rounded-full bg-black/55 hover:bg-black/85 border border-white/15 items-center justify-center text-white opacity-0 group-hover:opacity-100 transition-opacity cursor-pointer z-20 absolute left-4 top-1/2 -translate-y-1/2"
          >
            <RiffanChevronLeftIcon size={18} tone="current" animate="none" />
          </button>
          <button
            type="button"
            aria-label="Siguiente"
            onClick={() => setSlideIndex((prev) => (prev + 1) % slides.length)}
            className="hidden sm:flex min-w-11 min-h-11 rounded-full bg-black/55 hover:bg-black/85 border border-white/15 items-center justify-center text-white opacity-0 group-hover:opacity-100 transition-opacity cursor-pointer z-20 absolute right-4 top-1/2 -translate-y-1/2"
          >
            <RiffanChevronRightIcon size={18} tone="current" animate="none" />
          </button>
        </>
      )}

      {/* Foreground Content + Right Artwork/Scoreboard */}
      <div className="relative z-10 w-full p-5 sm:p-8 lg:px-10 lg:pb-9 flex items-end justify-between gap-6">
        <div className="flex-1 min-w-0 flex flex-col justify-end gap-2 max-w-2xl">
          {/* Zero-Pill Editorial Kicker */}
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] sm:text-xs font-semibold tracking-wide text-zinc-300">
            {activeSlide.kind === 'match' && activeSlide.isLive ? (
              <span className="inline-flex items-center gap-1.5 font-bold uppercase tracking-wider text-rose-400">
                <span className="w-1.5 h-1.5 rounded-full bg-rose-500" aria-hidden="true" />
                <span>{activeSlide.eyebrow}</span>
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5 font-bold uppercase tracking-wider text-white/90">
                {activeSlide.kind !== 'match' && <Film className="w-3.5 h-3.5 text-zinc-300" />}
                <span>{activeSlide.eyebrow}</span>
              </span>
            )}

            {activeSlide.kind !== 'match' ? (
              <>
                {activeSlide.rating && (
                  <>
                    <span className="text-white/30" aria-hidden="true">·</span>
                    <span className="inline-flex items-center gap-1 text-amber-300 tabular-nums font-bold">
                      <Star className="w-3 h-3 fill-amber-400 text-amber-400" />
                      {activeSlide.rating}
                    </span>
                  </>
                )}
                {activeSlide.year && (
                  <>
                    <span className="text-white/30" aria-hidden="true">·</span>
                    <span className="tabular-nums">{activeSlide.year}</span>
                  </>
                )}
                {activeSlide.genres.length > 0 && (
                  <>
                    <span className="text-white/30" aria-hidden="true">·</span>
                    <span className="text-zinc-300">{activeSlide.genres.slice(0, 2).join(', ')}</span>
                  </>
                )}
                {activeSlide.extraMeta && (
                  <>
                    <span className="text-white/30 hidden sm:inline" aria-hidden="true">·</span>
                    <span className="hidden sm:inline text-zinc-300">{activeSlide.extraMeta}</span>
                  </>
                )}
              </>
            ) : (
              <>
                <span className="text-white/30" aria-hidden="true">·</span>
                <span>{activeSlide.competition}</span>
                {activeSlide.timeLabel && (
                  <>
                    <span className="text-white/30" aria-hidden="true">·</span>
                    <span className="inline-flex items-center gap-1 tabular-nums text-zinc-200">
                      <CalendarClock className="w-3 h-3 text-zinc-400" />
                      {activeSlide.timeLabel}
                    </span>
                  </>
                )}
                {activeSlide.verifiedChannels.length > 0 && (
                  <>
                    <span className="text-white/30 hidden sm:inline" aria-hidden="true">·</span>
                    <span className="hidden sm:inline-flex items-center gap-1 text-emerald-300">
                      <Tv className="w-3 h-3" />
                      {activeSlide.verifiedChannels.slice(0, 2).join(' · ')}
                    </span>
                  </>
                )}
              </>
            )}
          </div>

          {/* Slide Title */}
          <h2 className="font-display font-black text-2xl sm:text-4xl lg:text-[2.65rem] text-white leading-[1.06] tracking-[-0.025em] line-clamp-2 text-balance drop-shadow-md">
            {activeSlide.title}
          </h2>

          {/* Synopsis */}
          <p className="text-xs sm:text-sm text-zinc-300/95 line-clamp-2 max-w-xl leading-relaxed">
            {activeSlide.synopsis}
          </p>

          {/* Action Row + Minimal Bar Indicators */}
          <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={handlePrimaryAction}
                className="min-h-11 px-5 sm:px-6 rounded-full rtv-cta-primary text-xs sm:text-sm font-display font-bold inline-flex items-center gap-2 cursor-pointer active:scale-95 transition-all shadow-[0_12px_32px_rgba(0,0,0,0.45)]"
              >
                <Play className="w-4 h-4 fill-current shrink-0" />
                <span>
                  {activeSlide.kind === 'series'
                    ? pickLang(lang, { es: 'Ver episodios', ca: 'Veure episodis', en: 'Watch episodes' })
                    : pickLang(lang, { es: 'Reproducir', ca: 'Reproduir', en: 'Play' })}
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
                  className="min-h-11 px-4 sm:px-5 rounded-full bg-white/[0.1] hover:bg-white/[0.18] border border-white/[0.14] text-xs sm:text-sm font-semibold text-white inline-flex items-center gap-1.5 cursor-pointer active:scale-95 transition-all"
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
                      className={`h-1 rounded-full transition-all cursor-pointer ${
                        active ? 'w-6 bg-white' : 'w-2 bg-white/30 hover:bg-white/60'
                      }`}
                    />
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* Crisp Framed Right Match Scoreboard or VOD Poster */}
        {activeSlide.kind === 'match' ? (
          <div
            className={
              useV2Home
                ? 'hidden md:flex shrink-0 w-72 rounded-[var(--radius-lg)] bg-black/50 border border-[var(--border-subtle)] p-4 flex-col items-center gap-3 shadow-[var(--shadow-elevation-3)]'
                : 'hidden md:flex shrink-0 w-72 rounded-lg bg-black/45 border border-white/12 p-4 flex-col items-center gap-3 shadow-[0_20px_48px_rgba(0,0,0,0.75)]'
            }
          >
            <div className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400 text-center">
              {activeSlide.competition}
            </div>
            <div className="w-full flex items-center justify-between gap-3">
              <div className="flex-1 flex flex-col items-center gap-1.5 min-w-0">
                {activeSlide.homeLogo ? (
                  <img
                    src={activeSlide.homeLogo}
                    alt={activeSlide.homeTeam}
                    referrerPolicy="no-referrer"
                    className="w-14 h-14 object-contain drop-shadow-md"
                  />
                ) : (
                  <div className="w-14 h-14 rounded-full bg-white/10 flex items-center justify-center text-sm font-bold text-white">
                    {activeSlide.homeTeam.slice(0, 3).toUpperCase()}
                  </div>
                )}
                <span className="text-xs font-bold text-white text-center line-clamp-1">
                  {activeSlide.homeTeam}
                </span>
              </div>

              <div className="shrink-0 flex flex-col items-center gap-1">
                <span className="font-mono font-black text-xl text-white tabular-nums">
                  {activeSlide.scoreLabel}
                </span>
                {activeSlide.timeLabel && (
                  <span className="text-[11px] font-mono text-zinc-300 tabular-nums">
                    {activeSlide.timeLabel}
                  </span>
                )}
              </div>

              <div className="flex-1 flex flex-col items-center gap-1.5 min-w-0">
                {activeSlide.awayLogo ? (
                  <img
                    src={activeSlide.awayLogo}
                    alt={activeSlide.awayTeam}
                    referrerPolicy="no-referrer"
                    className="w-14 h-14 object-contain drop-shadow-md"
                  />
                ) : (
                  <div className="w-14 h-14 rounded-full bg-white/10 flex items-center justify-center text-sm font-bold text-white">
                    {activeSlide.awayTeam.slice(0, 3).toUpperCase()}
                  </div>
                )}
                <span className="text-xs font-bold text-white text-center line-clamp-1">
                  {activeSlide.awayTeam}
                </span>
              </div>
            </div>
          </div>
        ) : (
          useV2Home &&
          activeSlide.poster &&
          activeSlide.hasTrueBackdrop && (
            <button
              type="button"
              onClick={handlePrimaryAction}
              aria-label={activeSlide.title}
              className="hidden lg:block shrink-0 w-40 xl:w-44 aspect-[2/3] rounded-[var(--radius-lg)] overflow-hidden border border-white/15 hover:border-[var(--brand-glow)]/60 shadow-[var(--shadow-elevation-3)] bg-[var(--bg-surface)] cursor-pointer transition-transform duration-300 hover:-translate-y-1"
            >
              <img
                src={activeSlide.poster}
                alt={activeSlide.title}
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
            </button>
          )
        )}
      </div>
    </section>
  );
};
