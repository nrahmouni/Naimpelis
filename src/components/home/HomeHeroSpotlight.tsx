import { FeatureTitle } from '../../design-system/FeatureTitle';
import { rememberPoster } from '../../design-system/SheetGrip';
import { paintAmbient } from '../../design-system/ambientArtwork';
/**
 * @module HomeHeroSpotlight
 * @description ClipBox-inspired full-bleed Hero Showcase Carousel on Home.
 * Renders full-bleed HD backdrops with dual pure-black scrims, zero-pill clean metadata,
 * crisp white Play CTA + translucent Info CTA, and `— · · · ·` crimson progress bar.
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useReducedMotion } from 'motion/react';
import {CinematicTrailerPreview} from '../ui/CinematicTrailerPreview';
import {useCinematicVisibility} from '../ui/useCinematicVisibility';
import { CalendarClock, ChevronLeft, ChevronRight, Info, Pause, Play, Radio, Star, Trophy, Tv } from 'lucide-react';
import type { AppLanguage, CatalogMovie, SportsMatch } from '../../types';
import { useDominantColor } from '../../hooks/useDominantColor';
import { formatAmbientRgba, type AmbientRgb } from '../../utils/ambientBackdrop';
import { pickLang } from '../../utils/i18n';
import { resolveCanonicalMatchState } from '../../../shared/sportsMatchState';
import { getTheatricalReleaseState } from '../../utils/theatricalRelease';
import { triggerHaptic } from '../../utils/haptics';
import { formatLocalKickoffTime } from '../../utils/localMatchTime';
import { sanitizeCatalogSynopsis } from '../../utils/editorialText';
import {
  buildTmdbBackdropSrcSet,
  hasDistinctBackdrop,
  upgradeTmdbArtwork,
} from '../../utils/artworkUrl';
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
  onOpenMovieDetails?: (movie: CatalogMovie) => void;
  onOpenSeries: (series: CatalogMovie) => void;
  onPlayMatch: (match: SportsMatch, channelIndex?: number) => void;
  onOpenSpecialMatch?: (match: SportsMatch) => void;
  onAmbientRgbChange?: (rgb: AmbientRgb) => void;
}

function upgradeHeroArtworkUrl(url: string | undefined, variant: 'backdrop' | 'poster'): string | undefined {
  return upgradeTmdbArtwork(url, variant === 'backdrop' ? 'w1280' : 'w780');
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
      listedChannels: string[];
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
  onOpenMovieDetails,
  onOpenSeries,
  onPlayMatch,
  onOpenSpecialMatch,
  onAmbientRgbChange,
}) => {
  const [slideIndex, setSlideIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const [autoRotate, setAutoRotate] = useState(false);
  const [focusWithin, setFocusWithin] = useState(false);
  const reduceMotion = useReducedMotion();
  const stage=useCinematicVisibility<HTMLElement>();
  const [previewActive,setPreviewActive]=useState(false);
  const touchStartXRef = useRef<number | null>(null);
  const touchStartYRef = useRef(0);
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

    const cleanHeroSynopsis = (raw: string | undefined, fallback: string): string =>
      sanitizeCatalogSynopsis(raw, fallback, 128);

    const scoreVodHeroCandidate = (v: CatalogMovie): number => {
      const upBg = upgradeHeroArtworkUrl(v.backdrop, 'backdrop');
      const upPoster = upgradeHeroArtworkUrl(v.poster, 'poster');
      const hasDistinctBackdrop = Boolean(upBg && upPoster && upBg !== upPoster);
      const hasRealSynopsis = Boolean(
        v.overview &&
          v.overview.trim().length > 40 &&
          !/reproducci[oó]n\s+directa|v[ií]a\s+(?:movidy|gnulahd|seriesmetro|embed|stream)|embed69/i.test(v.overview)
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

    const dedupeCatalog = (items: CatalogMovie[]): CatalogMovie[] => {
      const seen = new Set<string>();
      const unique: CatalogMovie[] = [];
      for (const item of items) {
        const key = String(item.tmdbId || item.id || '').trim();
        if (!key || seen.has(key)) continue;
        seen.add(key);
        unique.push(item);
      }
      return unique;
    };

    const featuredMovies = dedupeCatalog(movies)
      .filter((m) => m.backdrop || m.poster)
      .sort((a, b) => scoreVodHeroCandidate(b) - scoreVodHeroCandidate(a))
      .slice(0, 3);

    for (const m of featuredMovies) {
      const upgradedBackdrop = upgradeHeroArtworkUrl(m.backdrop, 'backdrop');
      const upgradedPoster = upgradeHeroArtworkUrl(m.poster, 'poster');
      const hasTrueBackdrop = hasDistinctBackdrop(m.backdrop, m.poster);
      out.push({
        kind: 'movie',
        id: `hero-mov-${m.id}`,
        eyebrow: m.is4k
          ? pickLang(lang, { es: 'Estreno · 4K UHD', ca: 'Estrena · 4K UHD', en: 'Featured · 4K UHD' })
          : pickLang(lang, { es: 'Película destacada', ca: 'Pel·lícula destacada', en: 'Featured movie' }),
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
            es: 'Consulta la ficha y comprueba la disponibilidad de reproducción.',
            ca: 'Consulta la fitxa i comprova la disponibilitat de reproducció.',
            en: 'View details and check playback availability.',
          })
        ),
        backdrop: upgradedBackdrop || upgradedPoster,
        poster: upgradedPoster || upgradedBackdrop,
        hasTrueBackdrop,
        item: { ...m, mediaType: 'movie' },
      });
    }

    const isMatchLiveNow = (m: SportsMatch): boolean =>
      resolveCanonicalMatchState({
        rawState: m.matchMeta?.statusState,
        isLiveFlag: m.isLive,
        kickoffMs: m.matchMeta?.kickoffMs,
        kickoffIso: m.matchMeta?.kickoffIso,
        nowMs,
      }).isLive;

    const specialTodayMatch = pickTodaySpecialMatch(liveMatches, nowMs);
    const eligibleMatches = liveMatches.filter(isHeroEligibleMatch);
    const activeMatch =
      specialTodayMatch ||
      eligibleMatches.find((m) => isMatchLiveNow(m) && isEuropeanOrFeaturedMatch(m)) ||
      eligibleMatches.find((m) => isMatchLiveNow(m)) ||
      eligibleMatches.find((m) => isEuropeanOrFeaturedMatch(m)) ||
      eligibleMatches[0];

    if (activeMatch) {
      const canonicalHero = resolveCanonicalMatchState({
        rawState: activeMatch.matchMeta?.statusState,
        isLiveFlag: activeMatch.isLive,
        kickoffMs: activeMatch.matchMeta?.kickoffMs,
        kickoffIso: activeMatch.matchMeta?.kickoffIso,
        nowMs,
      });
      const kickoffMs = canonicalHero.kickoffMs;
      const diffMs = kickoffMs > 0 ? kickoffMs - nowMs : 0;
      const isLiveNow = canonicalHero.isLive;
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
      const listedChannels: string[] = [];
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
          listedChannels.push(cleaned);
          if (listedChannels.length >= 3) break;
        }
        if (listedChannels.length >= 3) break;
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
                es: 'Especial hoy · En directo',
                ca: 'Especial avui · En directe',
                en: 'Today special · Live now',
              })
            : pickLang(lang, {
                es: 'Especial hoy · Partido destacado',
                ca: 'Especial avui · Partit destacat',
                en: 'Today special · Featured match',
              })
          : isLiveNow
            ? pickLang(lang, { es: 'En directo · Deportes', ca: 'En directe · Esports', en: 'Live · Sports' })
            : pickLang(lang, { es: 'Próximo partido · Deportes', ca: 'Proper partit · Esports', en: 'Upcoming · Sports' }),
        title,
        competition: activeMatch.matchMeta?.leagueName || activeMatch.competition || 'Fútbol HD',
        scoreLabel,
        timeLabel,
        listedChannels,
        synopsis: pickLang(lang, {
          es: 'Información del encuentro y seguimiento del marcador cuando esté disponible. La emisión no está confirmada.',
          ca: 'Informació del partit i seguiment del marcador quan estigui disponible. L’emissió no està confirmada.',
          en: 'Match information and scores when available. Broadcast availability is not confirmed.',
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
        out.splice(1, 0, matchSlide);
      } else {
        out.push(matchSlide);
      }
    }

    const featuredSeries = dedupeCatalog(series)
      .filter((s) => s.backdrop || s.poster)
      .sort((a, b) => scoreVodHeroCandidate(b) - scoreVodHeroCandidate(a))
      .slice(0, 2);

    for (const s of featuredSeries) {
      const upgradedBackdrop = upgradeHeroArtworkUrl(s.backdrop, 'backdrop');
      const upgradedPoster = upgradeHeroArtworkUrl(s.poster, 'poster');
      const hasTrueBackdrop = hasDistinctBackdrop(s.backdrop, s.poster);
      out.push({
        kind: 'series',
        id: `hero-ser-${s.id}`,
        eyebrow: pickLang(lang, { es: 'Serie destacada', ca: 'Sèrie destacada', en: 'Featured series' }),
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
    if (!autoRotate || slides.length <= 1 || paused || focusWithin || reduceMotion || !stage.visible || previewActive) return;
    const intervalMs = hasSpecialSlideFirst && slideIndex === 0 ? 15000 : 9000;
    const timer = window.setInterval(() => {
      setSlideIndex((prev) => (prev + 1) % slides.length);
    }, intervalMs);
    return () => window.clearInterval(timer);
  }, [slides.length, paused, focusWithin, reduceMotion, hasSpecialSlideFirst, slideIndex, autoRotate, stage.visible, previewActive]);

  const activeIdx = slides.length > 0 ? slideIndex % slides.length : 0;
  const activeSlide = slides[activeIdx] ?? null;

  const activeColorArtwork =
    activeSlide && activeSlide.kind !== 'match'
      ? activeSlide.poster || activeSlide.backdrop
      : activeSlide?.kind === 'match'
      ? activeSlide.homeLogo || activeSlide.awayLogo
      : undefined;

  const dominant = useDominantColor(activeColorArtwork, {
    fallbackSeed: activeSlide?.title || 'riffantv',
    applyToDocument: true,
    enabled: Boolean(activeSlide),
  });

  useEffect(() => {
    if (activeSlide) {
      onAmbientRgbChange?.(dominant.rgb);
    }
  }, [activeSlide, dominant.rgb, onAmbientRgbChange]);

  if (!activeSlide) return null;

  const heroIntervalMs = hasSpecialSlideFirst && slideIndex === 0 ? 15000 : 9000;
  const isRotating = Boolean(autoRotate && slides.length > 1 && !paused && !focusWithin && !reduceMotion && stage.visible && !previewActive);

  const handlePrimaryAction = () => {
    triggerHaptic('success');
    if (activeSlide.kind === 'match') {
      if (activeSlide.isSpecialToday && onOpenSpecialMatch) {
        onOpenSpecialMatch(activeSlide.match);
      } else {
        onPlayMatch(activeSlide.match, activeSlide.preferredChannelIndex);
      }
    } else if (activeSlide.kind === 'series' || activeSlide.item.mediaType === 'tv') {
      onOpenSeries(activeSlide.item);
    } else if (onOpenMovieDetails) {
      onOpenMovieDetails(activeSlide.item);
    } else {
      onOpenSeries(activeSlide.item);
    }
  };

  return (
    <div className="rtv-art-frame">
      <canvas key={activeSlide.id} width="1" height="1" aria-hidden="true" />
    <section
      ref={stage.ref}
      data-cinematic-active={stage.visible&&!previewActive}
      aria-label={pickLang(lang, { es: 'Escaparate destacado', ca: 'Aparador destacat', en: 'Featured spotlight' })}
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocusCapture={() => setFocusWithin(true)}
      onBlurCapture={(event) => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setFocusWithin(false); }}
      onTouchCancel={() => { touchStartXRef.current = null; setPaused(false); }}
      onTouchStart={(e) => {
        setPaused(true);
        touchStartXRef.current = e.touches.length === 1 ? e.touches[0].clientX : null;
        touchStartYRef.current = e.touches[0]?.clientY ?? 0;
      }}
      onTouchEnd={(e) => {
        if (touchStartXRef.current !== null && slides.length > 1) {
          const endX = e.changedTouches[0]?.clientX ?? touchStartXRef.current;
          const dx = endX - touchStartXRef.current;
          const dy = (e.changedTouches[0]?.clientY ?? 0) - touchStartYRef.current;
          if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy) * 1.5) {
            setSlideIndex((prev) =>
              dx < 0 ? (prev + 1) % slides.length : (prev - 1 + slides.length) % slides.length
            );
          }
        }
        touchStartXRef.current = null;
        setPaused(false);
      }}
      data-hero-kind={activeSlide.kind}
      data-long-title={activeSlide.title.length > 30}
      style={{
        boxShadow: `0 24px 64px -18px rgba(0,0,0,0.92), 0 0 72px -26px ${formatAmbientRgba(dominant.rgb, 0.42)}`,
      }}
      className="rtv-home-hero group relative w-full min-h-[320px] sm:min-h-[370px] lg:min-h-[410px] max-h-[54vh] sm:max-h-[470px] rounded-[20px] sm:rounded-[24px] border border-white/[0.11] overflow-hidden bg-[#060609] flex items-stretch transition-shadow duration-500"
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-px z-20 bg-gradient-to-r from-transparent via-white/25 to-transparent"
      />
      {/* Absolute Background Artwork Layer */}
      <div className="absolute inset-0 overflow-hidden pointer-events-none">
        {activeSlide.kind === 'match' ? (
          <div
            className="rtv-hero-match-art w-full h-full"
            style={{
              background: `radial-gradient(ellipse 90% 80% at 50% 25%, ${formatAmbientRgba(dominant.rgb, 0.4)} 0%, #0A0D12 68%, #050508 100%)`,
            }}
            aria-hidden="true"
          >
            {activeSlide.homeLogo && (
              <img
                onLoad={event => paintAmbient(event.currentTarget)}
                onError={event => { event.currentTarget.hidden = true; }}
                className="rtv-hero-match-crest rtv-hero-match-crest-home"
                src={activeSlide.homeLogo}
                alt={activeSlide.homeTeam}
                referrerPolicy="no-referrer"
              />
            )}
            {activeSlide.awayLogo && (
              <img
                onError={event => { event.currentTarget.hidden = true; }}
                className="rtv-hero-match-crest rtv-hero-match-crest-away"
                src={activeSlide.awayLogo}
                alt={activeSlide.awayTeam}
                referrerPolicy="no-referrer"
              />
            )}
          </div>
        ) : activeSlide.backdrop || activeSlide.poster ? (
          <>
            <img
              key={`mob-${activeSlide.id}`}
              onLoad={event => paintAmbient(event.currentTarget)}
              onError={event => {
                const image = event.currentTarget;
                if (activeSlide.backdrop && image.getAttribute('src') !== activeSlide.backdrop) {
                  image.src = activeSlide.backdrop;
                } else {
                  image.hidden = true;
                }
              }}
              fetchPriority="high"
              decoding="async"
              src={activeSlide.poster || activeSlide.backdrop}
              alt=""
              aria-hidden="true"
              referrerPolicy="no-referrer"
              className="sm:hidden rtv-cinematic-art w-full h-full object-cover object-[50%_18%] transition-opacity duration-500"
            />
            <img
              key={activeSlide.id}
              onLoad={event => paintAmbient(event.currentTarget)}
              fetchPriority="high"
              decoding="async"
              srcSet={activeSlide.hasTrueBackdrop ? buildTmdbBackdropSrcSet(activeSlide.backdrop) : undefined}
              sizes="(max-width: 768px) 100vw, 1280px"
              onError={event => {
                const image = event.currentTarget;
                if (activeSlide.poster && image.getAttribute('src') !== activeSlide.poster) image.src = activeSlide.poster;
                else image.hidden = true;
              }}
              src={activeSlide.backdrop || activeSlide.poster}
              alt=""
              aria-hidden="true"
              referrerPolicy="no-referrer"
              className={`hidden sm:block rtv-cinematic-art rtv-cinematic-motion-art w-full h-full object-cover object-[50%_22%] transition-transform duration-500 ${
                activeSlide.hasTrueBackdrop
                  ? 'opacity-100 rtv-cinematic-true-art'
                  : 'opacity-40 blur-2xl scale-110'
              }`}
            />
          </>
        ) : (
          <div className="w-full h-full bg-[#101014]" />
        )}

        {/* Dual Ambient + Pure-Black Scrims for Effortless Text Contrast */}
        <div
          className="absolute inset-0 transition-opacity duration-700"
          style={{
            background: `linear-gradient(to top, rgba(0,0,0,0.96) 0%, rgba(0,0,0,0.68) 36%, ${formatAmbientRgba(dominant.rgb, 0.14)} 72%, rgba(0,0,0,0.22) 100%)`,
          }}
        />
        <div className="absolute inset-0 hidden sm:block bg-gradient-to-r from-black/84 via-black/28 to-transparent" />
        <div className="absolute inset-0 sm:hidden bg-gradient-to-b from-black/45 via-black/62 to-[#07080B]/96 pointer-events-none" />
      </div>

      {activeSlide.kind !== 'match' && <CinematicTrailerPreview key={activeSlide.id} item={activeSlide.item} kind={activeSlide.kind==='series'?'tv':'movie'} lang={lang} onActiveChange={setPreviewActive}/>}
      {/* Foreground Content */}
      <div className="rtv-hero-content relative z-10 w-full p-5 sm:p-7 lg:p-9 flex items-end justify-between gap-6">
        {activeSlide.kind !== 'match' && !activeSlide.hasTrueBackdrop && activeSlide.poster && (
          <img
            src={activeSlide.poster}
            alt={activeSlide.title}
            onError={event => { event.currentTarget.hidden = true; }}
            referrerPolicy="no-referrer"
            className="hidden sm:block w-28 lg:w-36 aspect-[2/3] object-cover rounded-xl shadow-[0_20px_48px_rgba(0,0,0,0.85)] ring-1 ring-white/15 shrink-0"
          />
        )}
        <div className="flex-1 min-w-0 flex flex-col justify-end gap-2 sm:gap-2.5 max-w-2xl">
          {/* Clean Editorial Metadata Line */}
          <div className="rtv-hero-meta flex flex-wrap items-center gap-x-2 gap-y-1 text-xs sm:text-[13px] font-medium">
            <span className="inline-flex items-center gap-1.5 text-[#D8B4FE] font-semibold">
              {activeSlide.kind === 'match' && <Radio className="w-3.5 h-3.5 shrink-0 text-[#E50914]" />}
              <span>{activeSlide.eyebrow}</span>
            </span>

            {activeSlide.kind !== 'match' ? (
              <>
                {activeSlide.year && (
                  <>
                    <span className="hidden sm:inline text-white/55" aria-hidden="true">·</span>
                    <span className="text-zinc-100 tabular-nums">{activeSlide.year}</span>
                  </>
                )}
                {activeSlide.rating && (
                  <>
                    <span className="text-white/55" aria-hidden="true">·</span>
                    <span className="inline-flex items-center gap-1 text-amber-300 font-semibold tabular-nums">
                      <Star className="w-3 h-3 fill-amber-400 text-amber-400" aria-hidden="true" />
                      {activeSlide.rating}
                    </span>
                  </>
                )}
                {activeSlide.genres[0] && (
                  <>
                    <span className="text-white/55" aria-hidden="true">·</span>
                    <span className="text-zinc-100">{activeSlide.genres[0]}</span>
                  </>
                )}
                {activeSlide.extraMeta && (
                  <>
                    <span className="text-white/55" aria-hidden="true">·</span>
                    <span className="text-[var(--text-secondary)]">{activeSlide.extraMeta}</span>
                  </>
                )}
              </>
            ) : (
              <>
                <span className="hidden sm:inline text-white/55" aria-hidden="true">·</span>
                <span className="text-zinc-100">{activeSlide.competition}</span>
                {activeSlide.timeLabel && (
                  <>
                    <span className="text-white/55" aria-hidden="true">·</span>
                    <span className="inline-flex items-center gap-1 text-zinc-100 tabular-nums">
                      <CalendarClock className="w-3.5 h-3.5 text-zinc-300" aria-hidden="true" />
                      {activeSlide.timeLabel}
                    </span>
                  </>
                )}
              </>
            )}
          </div>

          {/* Editorial Display Title */}
          <h2 key={`title-${activeSlide.id}`} data-cinematic-title="true" className="rtv-hero-title font-display font-extrabold text-[1.75rem] sm:text-4xl lg:text-[3.25rem] text-white leading-[1.06] tracking-[-0.03em] line-clamp-2 sm:line-clamp-3 text-balance">
            {activeSlide.kind === 'match' ? activeSlide.title : <FeatureTitle item={activeSlide.item} />}
          </h2>

          {/* Mobile Match Crests + Countdown Strip */}
          {activeSlide.kind === 'match' && (
            <div className="rtv-hero-score grid md:hidden grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2 rounded-xl bg-black/65 border border-white/10 px-3 py-2.5">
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

          {/* Listed channels are not playback verification. */}
          {activeSlide.kind === 'match' && activeSlide.listedChannels.length > 0 && (
            <div className="rtv-hero-listed-channels flex flex-wrap items-center gap-1.5 text-xs font-medium text-zinc-300">
              <Tv className="w-3.5 h-3.5 shrink-0" />
              <span>{pickLang(lang, { es: 'Canales anunciados (sin confirmar)', ca: 'Canals anunciats (sense confirmar)', en: 'Listed channels (unconfirmed)' })}: {activeSlide.listedChannels.join(' · ')}</span>
              {activeSlide.countdownLabel && (
                <span className="hidden md:inline text-zinc-300 tabular-nums">
                  · {activeSlide.countdownLabel}
                </span>
              )}
            </div>
          )}

          {/* Concise synopsis */}
          <p key={`synopsis-${activeSlide.id}`} data-cinematic-copy="true" className="rtv-hero-synopsis text-sm sm:text-base text-zinc-300 line-clamp-3 max-w-xl leading-relaxed">
            {activeSlide.synopsis}
          </p>

          {/* Action Row: Crisp White Primary CTA + Glass Secondary + Unified Carousel Controls */}
          <div className="rtv-hero-actions flex flex-wrap items-center justify-between gap-3 pt-1.5">
            <div className="rtv-hero-cta-group flex flex-wrap items-center gap-2.5">
              {(() => {
                const heroTheatrical =
                  activeSlide.kind === 'movie'
                    ? getTheatricalReleaseState(activeSlide.item, lang)
                    : null;
                if (heroTheatrical?.isTheatricalOnly && activeSlide.kind === 'movie') {
                  return (
                    <button
                      type="button"
                      onClick={(event) => {
                        triggerHaptic('light');
                        rememberPoster(event.currentTarget);
                        if (onOpenMovieDetails) {
                          onOpenMovieDetails(activeSlide.item);
                        }
                      }}
                      title={heroTheatrical.noticeText}
                      className="min-h-11 px-5 rounded-xl bg-black/85 border border-amber-400/55 text-amber-300 hover:bg-black text-sm font-bold inline-flex items-center gap-2 cursor-pointer active:scale-[0.98] transition-all whitespace-nowrap"
                    >
                      <span>{heroTheatrical.badgeText}</span>
                    </button>
                  );
                }
                return (
              <button
                type="button"
                onClick={handlePrimaryAction}
                className="rtv-cinematic-primary rtv-motion-primary min-h-11 px-5 sm:px-6 rounded-xl bg-white hover:bg-zinc-200 text-zinc-950 text-sm font-bold inline-flex items-center gap-2 cursor-pointer active:scale-[0.98] transition-all whitespace-nowrap shadow-sm"
              >
                {activeSlide.kind === 'match' && activeSlide.isSpecialToday && onOpenSpecialMatch ? (
                  <Trophy className="w-4 h-4 shrink-0" />
                ) : (
                  <Play className="w-4 h-4 fill-current shrink-0" />
                )}
                <span>
                  {activeSlide.kind === 'match' && activeSlide.isSpecialToday && onOpenSpecialMatch
                    ? pickLang(lang, {
                        es: 'Ver partido',
                        ca: 'Veure partit',
                        en: 'Watch match',
                      })
                    : activeSlide.kind === 'match'
                    ? pickLang(lang, { es: 'Ver emisión', ca: 'Veure emissió', en: 'Watch live' })
                    : pickLang(lang, { es: 'Reproducir', ca: 'Reproduir', en: 'Play' })}
                </span>
              </button>
                );
              })()}

              {activeSlide.kind !== 'match' && (
                <button
                  type="button"
                  onClick={(event) => {
                    triggerHaptic('light');
                    rememberPoster(event.currentTarget);
                    if (activeSlide.kind === 'series' || activeSlide.item.mediaType === 'tv') {
                      onOpenSeries(activeSlide.item);
                    } else if (onOpenMovieDetails) {
                      onOpenMovieDetails(activeSlide.item);
                    } else {
                      onOpenSeries(activeSlide.item);
                    }
                  }}
                  className="rtv-cinematic-secondary min-h-11 px-4 rounded-xl bg-white/[0.12] hover:bg-white/[0.2] border border-white/[0.16] backdrop-blur-xl text-sm font-semibold text-white inline-flex items-center justify-center gap-2 cursor-pointer transition-colors whitespace-nowrap"
                >
                  <Info size={16} aria-hidden="true" />
                  <span>{pickLang(lang, { es: 'Detalles', ca: 'Detalls', en: 'Details' })}</span>
                </button>
              )}

              {activeSlide.kind === 'match' && activeSlide.isLive && activeSlide.isSpecialToday && onOpenSpecialMatch && (
                <button
                  type="button"
                  onClick={() => {
                    triggerHaptic('light');
                    onPlayMatch(activeSlide.match, activeSlide.preferredChannelIndex);
                  }}
                  className="min-h-11 px-4 rounded-xl bg-white/10 hover:bg-white/20 border border-white/15 text-sm font-semibold text-white inline-flex items-center gap-2 cursor-pointer"
                >
                  <Play className="w-4 h-4 fill-current" aria-hidden="true"/>
                  {pickLang(lang, { es: 'Abrir señal directa', ca: 'Obrir senyal directa', en: 'Open live stream' })}
                </button>
              )}
            </div>

            {slides.length > 1 && (
              <div className="rtv-hero-carousel-controls flex items-center gap-1 px-1.5 py-1 rounded-full bg-black/52 backdrop-blur-xl border border-white/[0.12] shrink-0">
                <button
                  type="button"
                  aria-label={pickLang(lang, { es: "Anterior", ca: "Anterior", en: "Previous" })}
                  onClick={() => setSlideIndex((prev) => (prev - 1 + slides.length) % slides.length)}
                  className="w-9 h-9 rounded-full hover:bg-white/[0.14] flex items-center justify-center text-zinc-200 hover:text-white active:scale-90 transition-all cursor-pointer"
                >
                  <ChevronLeft size={18} aria-hidden="true"/>
                </button>
                <span className="rtv-hero-position tabular-nums" aria-label={pickLang(lang,{es:'Destacado actual',ca:'Destacat actual',en:'Current highlight'})}>{activeIdx+1}/{slides.length}</span>
                <div className="rtv-hero-dots flex items-center gap-1 px-1" role="tablist" aria-label={pickLang(lang, { es: 'Destacados', ca: 'Destacats', en: 'Highlights' })}>
                  {slides.map((slide, idx) => {
                    const selected = idx === activeIdx;
                    return (
                      <button
                        key={`${slide.id}-${idx}`}
                        type="button"
                        role="tab"
                        aria-selected={selected}
                        aria-label={slide.title}
                        onClick={() => setSlideIndex(idx)}
                        className="h-7 px-0.5 inline-flex items-center justify-center bg-transparent border-0 cursor-pointer"
                      >
                        <span
                          className={`relative block h-1.5 rounded-full overflow-hidden transition-all duration-300 ${
                            selected ? 'w-7 bg-white/30' : 'w-1.5 bg-white/38 hover:bg-white/70'
                          }`}
                        >
                          {selected && (
                            <span
                              key={`prog-${slide.id}-${activeIdx}-${isRotating ? 'run' : 'pause'}`}
                              style={{ ['--hero-duration' as string]: `${heroIntervalMs}ms` }}
                              className={`absolute inset-0 rounded-full bg-white ${
                                isRotating ? 'rtv-hero-progress-fill' : ''
                              }`}
                            />
                          )}
                        </span>
                      </button>
                    );
                  })}
                </div>
                <button
                  type="button"
                  aria-label={pickLang(lang, { es: "Siguiente", ca: "Següent", en: "Next" })}
                  onClick={() => setSlideIndex((prev) => (prev + 1) % slides.length)}
                  className="w-9 h-9 rounded-full hover:bg-white/[0.14] flex items-center justify-center text-zinc-200 hover:text-white active:scale-90 transition-all cursor-pointer"
                >
                  <ChevronRight size={18} aria-hidden="true"/>
                </button>
                {!reduceMotion && (
                  <button type="button" aria-pressed={autoRotate}
                    aria-label={autoRotate?pickLang(lang,{es:'Pausar carrusel',ca:'Pausar carrusel',en:'Pause carousel'}):pickLang(lang,{es:'Activar carrusel',ca:'Activar carrusel',en:'Start carousel'})}
                    onClick={() => setAutoRotate(value => !value)} className="w-9 h-9 rounded-full hover:bg-white/[0.14] grid place-items-center text-white active:scale-90 transition-all cursor-pointer">
                    {autoRotate ? <Pause size={15} aria-hidden="true"/> : <Play size={15} aria-hidden="true"/>}
                  </button>
                )}
              </div>
            )}
          </div>
        </div>

        {activeSlide.kind === 'match' && (
          <div className="rtv-hero-score-desktop hidden md:flex shrink-0 w-72 rounded-2xl bg-black/75 backdrop-blur-md p-4 flex-col items-center gap-3 shadow-[0_20px_48px_rgba(0,0,0,0.85)]">
            <div className="text-xs font-semibold text-[var(--text-secondary)] text-center">
              {activeSlide.competition}
            </div>
            <div className="w-full flex items-center justify-between gap-3">
              <div className="flex-1 flex flex-col items-center gap-1.5 min-w-0">
                {activeSlide.homeLogo ? (
                  <img
                    src={activeSlide.homeLogo}
                    alt={activeSlide.homeTeam}
                    onError={(e) => { e.currentTarget.hidden = true; }}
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
                <span className="font-display font-extrabold text-xl text-white tabular-nums">
                  {activeSlide.scoreLabel}
                </span>
                {activeSlide.timeLabel && (
                  <span className="px-2 py-0.5 rounded-md bg-white/10 text-xs font-semibold text-zinc-200 tabular-nums">
                    {activeSlide.timeLabel}
                  </span>
                )}
              </div>

              <div className="flex-1 flex flex-col items-center gap-1.5 min-w-0">
                {activeSlide.awayLogo ? (
                  <img
                    src={activeSlide.awayLogo}
                    alt={activeSlide.awayTeam}
                    onError={(e) => { e.currentTarget.hidden = true; }}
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
    </div>
  );
};
