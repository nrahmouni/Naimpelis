/**
 * @module HomeHeroSpotlight
 * @description ClipBox-inspired full-bleed Hero Showcase Carousel on Home.
 * Renders full-bleed HD backdrops with dual pure-black scrims, zero-pill clean metadata,
 * crisp white Play CTA + translucent Info CTA, and `— · · · ·` crimson progress bar.
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useReducedMotion } from 'motion/react';
import { CalendarClock, Info, Play, Radio, Star, Trophy, Tv } from 'lucide-react';
import type { AppLanguage, CatalogMovie, SportsMatch } from '../../types';
import { pickLang } from '../../utils/i18n';
import { triggerHaptic } from '../../utils/haptics';
import { formatLocalKickoffTime } from '../../utils/localMatchTime';
import { RiffanChevronLeftIcon, RiffanChevronRightIcon } from '../ui/RiffanIcons';
import {
  formatSpecialMatchCountdown,
  getPreferredBarcaMadridChannelIndex,
  isBlocked1001TrackLabel,
  pickTodaySpecialMatch,
} from './barcaMadridHomeHelper';

interface HomeHeroSpotlightProps {
  lang: AppLanguage;
  movies: CatalogMovie[];
  series: CatalogMovie[];
  liveMatches: SportsMatch[];
  nowMs?: number;
  onPlayMovie: (movie: CatalogMovie) => void;
  onOpenSeries: (series: CatalogMovie) => void;
  onPlayMatch: (match: SportsMatch, channelIndex?: number) => void;
  onOpenSpecialMatch?: (match: SportsMatch) => void;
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
      isSpecialToday: boolean;
      countdownLabel: string;
      preferredChannelIndex: number;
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
  nowMs: externalNowMs,
  onPlayMovie,
  onOpenSeries,
  onPlayMatch,
  onOpenSpecialMatch,
}) => {
  const [slideIndex, setSlideIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const [autoRotate, setAutoRotate] = useState(false);
  const [focusWithin, setFocusWithin] = useState(false);
  const reduceMotion = useReducedMotion();
  const touchStartXRef = useRef<number | null>(null);
  const nowMs = externalNowMs ?? Date.now();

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
      .slice(0, 3);

    for (const m of featuredMovies) {
      const upgradedBackdrop = upgradeHeroArtworkUrl(m.backdrop, 'backdrop');
      const upgradedPoster = upgradeHeroArtworkUrl(m.poster, 'poster');
      const hasTrueBackdrop = Boolean(upgradedBackdrop && upgradedBackdrop !== upgradedPoster);
      out.push({
        kind: 'movie',
        id: `hero-mov-${m.id}`,
        eyebrow: m.is4k
          ? pickLang(lang, { es: 'ESTRENO · 4K UHD', ca: 'ESTRENA · 4K UHD', en: 'FEATURED · 4K UHD' })
          : pickLang(lang, { es: 'PELÍCULA DESTACADA', ca: 'PEL·LÍCULA DESTACADA', en: 'FEATURED MOVIE' }),
        title: m.title,
        year: m.year ? String(m.year) : '',
        rating: m.rating ? String(m.rating) : '',
        qualityBadge: m.is4k ? '4K UHD' : '',
        genres: (m.genres || []).slice(0, 2),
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

    const specialTodayMatch = pickTodaySpecialMatch(liveMatches, nowMs);
    const eligibleMatches = liveMatches.filter(isHeroEligibleMatch);
    const activeMatch =
      specialTodayMatch ||
      eligibleMatches.find(
        (m) => (m.isLive || m.matchMeta?.statusState === 'live') && isEuropeanOrFeaturedMatch(m)
      ) ||
      eligibleMatches.find((m) => m.isLive || m.matchMeta?.statusState === 'live') ||
      eligibleMatches.find((m) => isEuropeanOrFeaturedMatch(m)) ||
      eligibleMatches[0];

    if (activeMatch) {
      const kickoffMs = Number(activeMatch.matchMeta?.kickoffMs || 0);
      const diffMs = kickoffMs > 0 ? kickoffMs - nowMs : 0;
      const isPrematureFuture = kickoffMs > 0 && diffMs > 15 * 60 * 1000;
      const isLiveNow = Boolean(
        (activeMatch.isLive || activeMatch.matchMeta?.statusState === 'live') && !isPrematureFuture
      );
      const isSpecialToday = Boolean(specialTodayMatch && activeMatch.id === specialTodayMatch.id);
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
      const seenChannels = new Set<string>();
      const verifiedChannels: string[] = [];
      for (const ch of activeMatch.channels || []) {
        if (isBlocked1001TrackLabel(ch.label, ch.sourceUrl)) continue;
        const rawSegments = String(ch.label || '')
          .replace(/\s*\([^)]*·[^)]*\)/g, '')
          .replace(/\s*\([^)]*$/g, '')
          .split(/[·/]/);
        for (const seg of rawSegments) {
          const cleaned = seg
            .replace(/\b(?:Se[ñn]al\s+Principal|Oficial|Gu[ií]a\s*TV)\b/gi, '')
            .replace(/^(?:ES|UK|EN)\s*[|:]\s*/i, '')
            .replace(/\|[A-Z]{2,4}\|\s*/g, '')
            .replace(/\s*\[[A-Z0-9]+\]\s*/g, ' ')
            .replace(/\b(?:ESPA[ÑN]A|SPAIN|FHD|UHD|4K|HD|SD)\b/gi, '')
            .replace(/\s{2,}/g, ' ')
            .trim();
          if (!cleaned || /now\s*(?:tv|sports|player)/i.test(cleaned)) continue;
          const dedupeKey = cleaned.toLowerCase().replace(/[^a-z0-9]/g, '');
          if (!dedupeKey || seenChannels.has(dedupeKey)) continue;
          seenChannels.add(dedupeKey);
          verifiedChannels.push(cleaned);
          if (verifiedChannels.length >= 3) break;
        }
        if (verifiedChannels.length >= 3) break;
      }
      const localKickoff = formatLocalKickoffTime(
        kickoffMs > 0 ? kickoffMs : activeMatch.matchMeta?.kickoffIso,
        String(activeMatch.matchMeta?.kickoffTime || activeMatch.time || '').trim()
      );
      const timeLabel = isLiveNow
        ? activeMatch.matchMeta?.statusLabel || localKickoff || 'EN DIRECTO'
        : localKickoff || activeMatch.time || '';
      const countdownLabel =
        !isLiveNow && kickoffMs > 0 ? formatSpecialMatchCountdown(diffMs, lang) : '';
      const preferredChannelIndex = getPreferredBarcaMadridChannelIndex(activeMatch, lang);

      const matchSlide: HeroSlide = {
        kind: 'match',
        id: `hero-match-${activeMatch.id}`,
        eyebrow: isSpecialToday
          ? isLiveNow
            ? pickLang(lang, {
                es: 'ESPECIAL HOY · EN DIRECTO',
                ca: 'ESPECIAL AVUI · EN DIRECTE',
                en: 'TODAY SPECIAL · LIVE NOW',
              })
            : pickLang(lang, {
                es: 'ESPECIAL HOY · PARTIDO DESTACADO',
                ca: 'ESPECIAL AVUI · PARTIT DESTACAT',
                en: 'TODAY SPECIAL · FEATURED MATCH',
              })
          : isLiveNow
            ? pickLang(lang, { es: 'EN DIRECTO · FÚTBOL', ca: 'EN DIRECTE · FUTBOL', en: 'LIVE · FOOTBALL' })
            : pickLang(lang, { es: 'PRÓXIMO PARTIDO · FÚTBOL', ca: 'PROPER PARTIT · FUTBOL', en: 'UPCOMING · FOOTBALL' }),
        title,
        competition: activeMatch.matchMeta?.leagueName || activeMatch.competition || 'Fútbol HD',
        scoreLabel,
        timeLabel,
        verifiedChannels,
        synopsis:
          verifiedChannels.length > 0
            ? pickLang(lang, {
                es: `Sala especial con señales verificadas en español (${verifiedChannels.join(' · ')}), previa y marcador en vivo.`,
                ca: `Sala especial amb senyals verificades (${verifiedChannels.join(' · ')}), prèvia i marcador en viu.`,
                en: `Special match room with verified broadcasts (${verifiedChannels.join(' · ')}), pre-match info and live score.`,
              })
            : pickLang(lang, {
                es: 'Sala especial del encuentro con señales verificadas en español, previa y marcador en vivo.',
                ca: 'Sala especial del partit amb senyals verificades, prèvia i marcador en viu.',
                en: 'Special match room with verified streams, pre-match coverage and live score.',
              }),
        homeTeam: home,
        awayTeam: away,
        homeLogo: activeMatch.matchMeta?.homeLogo,
        awayLogo: activeMatch.matchMeta?.awayLogo,
        isLive: isLiveNow,
        isSpecialToday,
        countdownLabel,
        preferredChannelIndex,
        match: activeMatch,
      };
      if (isSpecialToday || isLiveNow) {
        out.unshift(matchSlide);
      } else {
        out.push(matchSlide);
      }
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
        qualityBadge: s.is4k ? '4K UHD' : '',
        genres: (s.genres || []).slice(0, 2),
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

    return out.slice(0, 5);
  }, [movies, series, liveMatches, lang, nowMs]);

  const hasSpecialSlideFirst = slides[0]?.kind === 'match' && slides[0].isSpecialToday;
  const specialMatchInitializedRef = useRef(false);
  useEffect(() => {
    if (hasSpecialSlideFirst && !specialMatchInitializedRef.current) {
      specialMatchInitializedRef.current = true;
      setSlideIndex(0);
    }
  }, [hasSpecialSlideFirst]);

  useEffect(() => {
    if (!autoRotate || slides.length <= 1 || paused || focusWithin || reduceMotion) return;
    const intervalMs = hasSpecialSlideFirst && slideIndex === 0 ? 15000 : 9000;
    const timer = window.setInterval(() => {
      setSlideIndex((prev) => (prev + 1) % slides.length);
    }, intervalMs);
    return () => window.clearInterval(timer);
  }, [slides.length, paused, focusWithin, reduceMotion, hasSpecialSlideFirst, slideIndex, autoRotate]);

  if (slides.length === 0) return null;

  const activeIdx = slideIndex % slides.length;
  const activeSlide = slides[activeIdx];

  const handlePrimaryAction = () => {
    triggerHaptic('success');
    if (activeSlide.kind === 'match') {
      if (activeSlide.isSpecialToday && onOpenSpecialMatch) {
        onOpenSpecialMatch(activeSlide.match);
      } else {
        onPlayMatch(activeSlide.match, activeSlide.preferredChannelIndex);
      }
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
      onFocusCapture={() => setFocusWithin(true)}
      onBlurCapture={(event) => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setFocusWithin(false); }}
      onTouchCancel={() => { touchStartXRef.current = null; setPaused(false); }}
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
      className="rtv-home-hero group relative w-full min-h-[340px] sm:min-h-[430px] lg:min-h-[490px] rounded-2xl sm:rounded-3xl overflow-hidden bg-[#060609] border border-white/[0.08] flex items-stretch"
    >
      {/* Absolute Background Artwork Layer */}
      <div className="absolute inset-0 overflow-hidden pointer-events-none">
        {activeSlide.kind === 'match' ? (
          <div className="relative w-full h-full bg-[#06070C]">
            <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_78%_14%,rgba(139,92,246,0.22),transparent_56%),radial-gradient(ellipse_at_18%_20%,rgba(16,185,129,0.14),transparent_52%)]" />
            <svg
              viewBox="0 0 1200 540"
              preserveAspectRatio="xMidYMid slice"
              aria-hidden="true"
              className="absolute inset-0 w-full h-full opacity-35"
            >
              <defs>
                <linearGradient id="rtv-hero-beam-l" x1="0" y1="0" x2="1" y2="1">
                  <stop offset="0%" stopColor="#A78BFA" stopOpacity="0.22" />
                  <stop offset="100%" stopColor="#A78BFA" stopOpacity="0" />
                </linearGradient>
                <linearGradient id="rtv-hero-beam-r" x1="1" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#38BDF8" stopOpacity="0.18" />
                  <stop offset="100%" stopColor="#38BDF8" stopOpacity="0" />
                </linearGradient>
              </defs>
              <polygon points="80,0 290,0 640,540 280,540" fill="url(#rtv-hero-beam-l)" />
              <polygon points="1120,0 910,0 560,540 920,540" fill="url(#rtv-hero-beam-r)" />
              <g stroke="rgba(255,255,255,0.1)" strokeWidth="1.5" fill="none">
                <line x1="600" y1="70" x2="600" y2="490" />
                <circle cx="600" cy="280" r="108" />
                <circle cx="600" cy="280" r="5" fill="rgba(255,255,255,0.2)" />
                <rect x="64" y="70" width="1072" height="420" rx="18" />
                <rect x="64" y="170" width="160" height="220" />
                <rect x="976" y="170" width="160" height="220" />
              </g>
            </svg>
          </div>
        ) : activeSlide.backdrop ? (
          <img
            src={activeSlide.backdrop}
            alt=""
            aria-hidden="true"
            referrerPolicy="no-referrer"
            className={`w-full h-full object-cover object-center transition-transform duration-700 ${
              activeSlide.hasTrueBackdrop
                ? 'opacity-85 sm:group-hover:scale-[1.025]'
                : 'opacity-35 blur-md scale-110'
            }`}
          />
        ) : (
          <div className="w-full h-full bg-[radial-gradient(ellipse_at_top_right,rgba(139,92,246,0.22),rgba(0,0,0,0.98)_70%)]" />
        )}

        {/* Dual Pure-Black Scrims for Effortless Text Contrast */}
        <div className="absolute inset-0 bg-gradient-to-t from-[#000000] via-[#000000]/58 to-black/15" />
        <div className="absolute inset-0 bg-gradient-to-r from-[#000000]/92 via-[#000000]/55 to-transparent" />
      </div>

      {/* Foreground Content */}
      <div className="relative z-10 w-full p-5 sm:p-9 lg:p-12 flex items-end justify-between gap-6">
        <div className="flex-1 min-w-0 flex flex-col justify-end gap-2.5 sm:gap-3 max-w-2xl">
          {/* Clean Editorial Metadata Line */}
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs font-medium tracking-wide">
            <span className="inline-flex items-center gap-1.5 text-[#C4B5FD] font-semibold uppercase tracking-[0.08em] text-[11px]">
              {activeSlide.kind === 'match' && <Radio className="w-3.5 h-3.5 shrink-0" />}
              <span>{activeSlide.eyebrow}</span>
            </span>

            {activeSlide.kind !== 'match' ? (
              <>
                {activeSlide.year && (
                  <span className="text-zinc-300 font-mono tabular-nums">· {activeSlide.year}</span>
                )}
                {activeSlide.rating && (
                  <span className="inline-flex items-center gap-1 text-amber-300 font-mono tabular-nums">
                    · <Star className="w-3 h-3 fill-amber-400 text-amber-400" />
                    {activeSlide.rating}
                  </span>
                )}
                {activeSlide.genres[0] && (
                  <span className="text-zinc-300">· {activeSlide.genres[0]}</span>
                )}
                {activeSlide.extraMeta && (
                  <span className="text-zinc-400">· {activeSlide.extraMeta}</span>
                )}
              </>
            ) : (
              <>
                <span className="text-zinc-200">· {activeSlide.competition}</span>
                {activeSlide.timeLabel && (
                  <span className="inline-flex items-center gap-1 text-zinc-300 font-mono tabular-nums">
                    · <CalendarClock className="w-3.5 h-3.5 text-zinc-400" />
                    {activeSlide.timeLabel}
                  </span>
                )}
              </>
            )}
          </div>

          {/* Editorial Display Title */}
          <h2 className="font-display font-bold text-[1.75rem] sm:text-4xl lg:text-[3.25rem] text-white leading-[1.06] tracking-[-0.03em] line-clamp-2 sm:line-clamp-3 text-balance">
            {activeSlide.title}
          </h2>

          {/* Mobile Match Crests + Countdown Strip */}
          {activeSlide.kind === 'match' && (
            <div className="grid md:hidden grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2 rounded-xl bg-black/65 backdrop-blur-md border border-white/10 px-3 py-2.5">
              <div className="flex flex-col items-center gap-1 min-w-0">
                {activeSlide.homeLogo ? (
                  <img
                    src={activeSlide.homeLogo}
                    alt={activeSlide.homeTeam}
                    referrerPolicy="no-referrer"
                    className="w-8 h-8 object-contain shrink-0"
                  />
                ) : (
                  <div className="w-8 h-8 rounded-full bg-white/10 flex items-center justify-center text-[11px] font-bold text-white">
                    {activeSlide.homeTeam.slice(0, 3).toUpperCase()}
                  </div>
                )}
                <span className="text-xs font-semibold text-white leading-tight text-center line-clamp-2 break-words w-full">
                  {activeSlide.homeTeam}
                </span>
              </div>
              <div className="shrink-0 text-center px-2.5 py-1.5 rounded-lg bg-white/[0.06] border border-white/10">
                <div className="font-mono font-bold text-sm text-white tabular-nums whitespace-nowrap">
                  {activeSlide.isLive ? activeSlide.scoreLabel : activeSlide.timeLabel || 'VS'}
                </div>
                {activeSlide.countdownLabel && (
                  <div className="text-[10px] font-mono text-zinc-300 tabular-nums whitespace-nowrap mt-0.5">
                    {activeSlide.countdownLabel}
                  </div>
                )}
              </div>
              <div className="flex flex-col items-center gap-1 min-w-0">
                {activeSlide.awayLogo ? (
                  <img
                    src={activeSlide.awayLogo}
                    alt={activeSlide.awayTeam}
                    referrerPolicy="no-referrer"
                    className="w-8 h-8 object-contain shrink-0"
                  />
                ) : (
                  <div className="w-8 h-8 rounded-full bg-white/10 flex items-center justify-center text-[11px] font-bold text-white">
                    {activeSlide.awayTeam.slice(0, 3).toUpperCase()}
                  </div>
                )}
                <span className="text-xs font-semibold text-white leading-tight text-center line-clamp-2 break-words w-full">
                  {activeSlide.awayTeam}
                </span>
              </div>
            </div>
          )}

          {/* Verified channels inline text for matches */}
          {activeSlide.kind === 'match' && activeSlide.verifiedChannels.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5 text-xs font-medium text-emerald-300/95">
              <Tv className="w-3.5 h-3.5 shrink-0" />
              <span>{activeSlide.verifiedChannels.join(' · ')}</span>
              {activeSlide.countdownLabel && (
                <span className="hidden md:inline text-zinc-300 font-mono tabular-nums">
                  · {activeSlide.countdownLabel}
                </span>
              )}
            </div>
          )}

          {/* Concise synopsis */}
          <p className="text-sm sm:text-base text-zinc-300 line-clamp-3 max-w-xl leading-relaxed">
            {activeSlide.synopsis}
          </p>

          {/* Action Row: Crisp White Primary CTA + Glass Secondary + Unified Carousel Controls */}
          <div className="flex flex-wrap items-center justify-between gap-3 pt-1.5">
            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={handlePrimaryAction}
                className="min-h-12 px-4 sm:px-6 rounded-xl bg-white hover:bg-zinc-200 text-zinc-950 text-xs sm:text-sm font-bold inline-flex items-center gap-2 cursor-pointer active:scale-[0.98] transition-all whitespace-nowrap shadow-sm"
              >
                {activeSlide.kind === 'match' && activeSlide.isSpecialToday && onOpenSpecialMatch ? (
                  <Trophy className="w-4 h-4 shrink-0" />
                ) : (
                  <Play className="w-4 h-4 fill-current shrink-0" />
                )}
                <span>
                  {activeSlide.kind === 'match' && activeSlide.isSpecialToday && onOpenSpecialMatch
                    ? pickLang(lang, {
                        es: 'Abrir Especial',
                        ca: 'Obrir Especial',
                        en: 'Open Special Room',
                      })
                    : activeSlide.kind === 'match' ? pickLang(lang, { es: 'Ver partido', ca: 'Veure partit', en: 'Watch match' }) : pickLang(lang, { es: 'Ver detalles', ca: 'Veure detalls', en: 'View details' })}
                </span>
              </button>

              {activeSlide.kind === 'match' && activeSlide.isSpecialToday && onOpenSpecialMatch && (
              <button
                type="button"
                onClick={() => {
                  triggerHaptic('light');
                  if (activeSlide.kind === 'match') {
                    onPlayMatch(activeSlide.match, activeSlide.preferredChannelIndex);
                  } else if (activeSlide.kind === 'series') {
                    onOpenSeries(activeSlide.item);
                  } else {
                    onPlayMovie(activeSlide.item);
                  }
                }}
                className="min-h-12 px-3.5 sm:px-4 rounded-xl bg-white/10 hover:bg-white/16 border border-white/15 text-xs sm:text-sm font-semibold text-white inline-flex items-center gap-1.5 cursor-pointer active:scale-[0.98] transition-all backdrop-blur-md whitespace-nowrap"
              >
                {activeSlide.kind === 'match' ? (
                  <>
                    <Play className="w-3.5 h-3.5 fill-current shrink-0 text-emerald-300" />
                    <span>
                      {pickLang(lang, {
                        es: 'Ver directo',
                        ca: 'Veure directe',
                        en: 'Watch live',
                      })}
                    </span>
                  </>
                ) : (
                  <>
                    <Info className="w-4 h-4 shrink-0 text-zinc-300" />
                    <span>{pickLang(lang, { es: 'Info', ca: 'Info', en: 'Info' })}</span>
                  </>
                )}
              </button>
              )}
            </div>

            {slides.length > 1 && (
              <div className="flex items-center gap-2 shrink-0">
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    aria-label={pickLang(lang, { es: "Anterior", ca: "Anterior", en: "Previous" })}
                    onClick={() => setSlideIndex((prev) => (prev - 1 + slides.length) % slides.length)}
                    className="w-11 h-11 rounded-lg bg-white/[0.08] hover:bg-white/[0.18] border border-white/12 flex items-center justify-center text-zinc-200 hover:text-white transition-colors cursor-pointer"
                  >
                    <RiffanChevronLeftIcon size={15} tone="current" animate="none" />
                  </button>
                  <button
                    type="button"
                    aria-label={pickLang(lang, { es: "Siguiente", ca: "Següent", en: "Next" })}
                    onClick={() => setSlideIndex((prev) => (prev + 1) % slides.length)}
                    className="w-11 h-11 rounded-lg bg-white/[0.08] hover:bg-white/[0.18] border border-white/12 flex items-center justify-center text-zinc-200 hover:text-white transition-colors cursor-pointer"
                  >
                    <RiffanChevronRightIcon size={15} tone="current" animate="none" />
                  </button>
                </div>

                <span className="text-sm text-zinc-300 tabular-nums" aria-live="polite">{activeIdx + 1} / {slides.length}</span>
                {!reduceMotion && (
                  <button type="button" aria-pressed={autoRotate} onClick={() => setAutoRotate((value) => !value)} className="min-h-11 px-3 rounded-lg bg-white/10 text-xs font-semibold text-white">
                    {autoRotate ? pickLang(lang, { es: 'Pausar', ca: 'Pausar', en: 'Pause' }) : pickLang(lang, { es: 'Automático', ca: 'Automàtic', en: 'Auto' })}
                  </button>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Crisp Framed Right Card (Desktop) */}
        {activeSlide.kind !== 'match' && activeSlide.poster && (
          <div className="hidden md:block shrink-0 w-32 lg:w-40 aspect-[2/3] rounded-xl overflow-hidden border border-white/12 bg-zinc-950 shadow-[0_24px_56px_rgba(0,0,0,0.9)]">
            <img
              src={activeSlide.poster}
              alt={activeSlide.title}
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover"
            />
          </div>
        )}

        {activeSlide.kind === 'match' && (
          <div className="hidden md:flex shrink-0 w-72 rounded-2xl bg-black/70 backdrop-blur-xl border border-white/15 p-4 flex-col items-center gap-3 shadow-[0_20px_48px_rgba(0,0,0,0.85)]">
            <div className="text-[11px] font-bold uppercase tracking-wider text-zinc-400 text-center">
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
                  <span className="px-2 py-0.5 rounded bg-white/10 text-[10px] font-mono text-zinc-200 tabular-nums">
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
        )}
      </div>
    </section>
  );
};
