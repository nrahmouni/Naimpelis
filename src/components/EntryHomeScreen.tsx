import { shouldHandleNavigation } from '../utils/semanticNavigation';
import { PosterRail } from './catalog/PosterRail';
import React, { useEffect, useMemo, useState } from 'react';
import { AmbientTopBackdrop } from './ui/AmbientTopBackdrop';
import { useIsOwnerFullAccess } from '../hooks/useOwnerAccess';
import type { AmbientRgb } from '../utils/ambientBackdrop';
import { Bookmark, ChevronRight, Clock, Box, Gamepad2, Music2, Play, Radio, Sparkles, Trophy, Tv, Users } from 'lucide-react';
import { useAppStore } from '../store/useAppStore';
import type {
  AppLanguage,
  CatalogMovie,
  SpanishTdtChannel,
  SportsMatch,
  WatchHistoryItem,
} from '../types';
import type { PrimaryWorldId } from '../store/useAppStore';
import { pickLang } from '../utils/i18n';
import {
  formatCanonicalKickoffTime,
  resolveCanonicalMatchState,
  sanitizeMatchScoreValue,
} from '../../shared/sportsMatchState';
import { triggerHaptic } from '../utils/haptics';
import { formatAppVersionLabel } from '../utils/versionSync';
import { PosterImage } from './ui/PosterImage';
import { HomeHeroSpotlight } from './home/HomeHeroSpotlight';
import { CinePosterCard } from './catalog/CinePosterCard';
import { ChannelLogoBadge, getChannelRegionMeta } from './ui/ChannelLogoBadge';
import { BarcaMadridDirectBanner } from './home/BarcaMadridDirectBanner';
import {
  getBarcaMadridHomeMatches,
  hasPendingBarcaMadridMatchToday,
} from './home/barcaMadridHomeHelper';
import {
  fetchSyncedRecentChannels,
  getLocalRecentChannels,
  recordRecentChannelSync,
  type RecentLiveChannel,
} from '../utils/recentChannelsClient';

interface EntryHomeScreenProps {
  lang: AppLanguage;
  displayName: string;
  isGuestName: boolean;
  onUpdateDisplayName: (nextName: string) => void;
  watchHistory: WatchHistoryItem[];
  onResumeHistoryItem: (item: WatchHistoryItem) => void;
  onOpenContinueWatchingAll: () => void;
  onOpenSurpriseMe: () => void;
  onSelectWorld: (
    world: PrimaryWorldId,
    originRect?: { left: number; top: number; width: number; height: number }
  ) => void;
  onOpenServerPortal?: (
    serverId: string,
    originRect?: { left: number; top: number; width: number; height: number }
  ) => void;
  onPreloadWorld?: (world: PrimaryWorldId) => void;
  lastUsedWorld: PrimaryWorldId | null;
  liveMatchesCount: number;
  roomParticipantsCount: number;
  movies?: CatalogMovie[];
  series?: CatalogMovie[];
  tdtChannels?: SpanishTdtChannel[];
  liveMatches?: SportsMatch[];
  suppressSearchOverlay?: boolean;
  onOpenMovieDetails?: (movie: CatalogMovie) => void;
  onPlayMovie?: (movie:CatalogMovie)=>void;
  isBookmarked?: (movie:CatalogMovie)=>boolean;
  onToggleBookmark?: (movie:CatalogMovie,e:React.MouseEvent)=>void;
  onOpenSeriesPage?: (series: CatalogMovie) => void;
  onPlayChannel?: (channel: SpanishTdtChannel) => void;
  onPlayCustomUrl?: (
    rawUrl: string,
    meta?: { title?: string; subtitle?: string; poster?: string }
  ) => void;
  onPlayMatch?: (match: SportsMatch, channelIndex?: number) => void;
  loadingItemId?: string | null;
  onSelectGame?: (gameId: string) => void;
  onOpenVoiceAssistant?: () => void;
  onOpenDesignSystem?: () => void;
  onChangeLang?: (lang: AppLanguage) => void;
  sessionMode?: 'solo' | 'party';
  savedCount?: number;
  isAuthenticated?: boolean;
}

const BarcaMadridDirectBannerWithClock: React.FC<{
  lang: AppLanguage;
  liveMatches: SportsMatch[];
  loadingItemId?: string | null;
  onPlayMatch: (match: SportsMatch, channelIndex?: number) => void;
}> = React.memo(({ lang, liveMatches, loadingItemId, onPlayMatch }) => {
  const [nowMs, setNowMs] = useState(() => Date.now());

  const hasPendingFeaturedMatch = useMemo(
    () => hasPendingBarcaMadridMatchToday(liveMatches, nowMs),
    [liveMatches, nowMs]
  );

  useEffect(() => {
    if (!hasPendingFeaturedMatch) return;
    setNowMs(Date.now());
    const id = window.setInterval(() => {
      setNowMs(Date.now());
    }, 10_000);
    return () => window.clearInterval(id);
  }, [hasPendingFeaturedMatch]);

  const directBarcaMadridMatches = useMemo(
    () => getBarcaMadridHomeMatches(liveMatches, nowMs),
    [liveMatches, nowMs]
  );

  return (
    <BarcaMadridDirectBanner
      lang={lang}
      matches={directBarcaMadridMatches}
      nowMs={nowMs}
      loadingItemId={loadingItemId}
      onPlayMatch={onPlayMatch}
    />
  );
});

export const EntryHomeScreen: React.FC<EntryHomeScreenProps> = ({
  lang,
  watchHistory,
  onResumeHistoryItem,
  onOpenContinueWatchingAll,
  onSelectWorld,
  onOpenServerPortal,
  onPreloadWorld,
  movies: rawMovies = [],
  series: rawSeries = [],
  tdtChannels = [],
  liveMatches = [],
  onOpenMovieDetails = () => {},
  onPlayMovie,
  isBookmarked,
  onToggleBookmark,
  onOpenSeriesPage = () => {},
  onPlayChannel = () => {},
  onPlayMatch = () => {},
  loadingItemId = null,
  isAuthenticated = false,
  sessionMode = 'solo',
  savedCount = 0,
  displayName,
  roomParticipantsCount,
}) => {
  const [preferredTab, setLiveSectionTab] = useState<'tv' | 'futbol'>('tv');
  const [heroAmbientRgb, setHeroAmbientRgb] = useState<AmbientRgb | null>(null);
  const isOwner = useIsOwnerFullAccess();
  const [recentChannels, setRecentChannels] = useState<RecentLiveChannel[]>(() =>
    getLocalRecentChannels()
  );
  const [cachedHeroCatalog] = useState<{ movies: CatalogMovie[]; series: CatalogMovie[] }>(() => {
    if (typeof window === 'undefined') return { movies: [], series: [] };
    try {
      const raw = window.localStorage.getItem('riffan_home_catalog_cache_v1');
      if (!raw) return { movies: [], series: [] };
      const parsed = JSON.parse(raw) as { movies?: CatalogMovie[]; series?: CatalogMovie[] };
      return {
        movies: Array.isArray(parsed.movies) ? parsed.movies : [],
        series: Array.isArray(parsed.series) ? parsed.series : [],
      };
    } catch {
      return { movies: [], series: [] };
    }
  });

  const dedupeCatalogItems = (items: CatalogMovie[]): CatalogMovie[] => {
    const seen = new Set<string>();
    const out: CatalogMovie[] = [];
    for (const item of items) {
      const key = String(item.id || item.tmdbId || '').trim();
      if (!key || seen.has(key)) continue;
      seen.add(key);
      out.push(item);
    }
    return out;
  };

  const movies = useMemo(() => dedupeCatalogItems(rawMovies), [rawMovies]);
  const series = useMemo(() => dedupeCatalogItems(rawSeries), [rawSeries]);

  useEffect(() => {
    if (movies.length === 0 && series.length === 0) return;
    try {
      window.localStorage.setItem(
        'riffan_home_catalog_cache_v1',
        JSON.stringify({
          movies: movies.slice(0, 12),
          series: series.slice(0, 12),
        })
      );
    } catch {
      // Ignore storage quota errors
    }
  }, [movies, series]);

  const effectiveHeroMovies = movies.length > 0 ? movies : cachedHeroCatalog.movies;
  const effectiveHeroSeries = series.length > 0 ? series : cachedHeroCatalog.series;

  useEffect(() => {
    if (!isAuthenticated) return;
    const ctrl = new AbortController();
    void fetchSyncedRecentChannels(10, ctrl.signal, true).then((list) => {
      if (!ctrl.signal.aborted && list.length > 0) {
        setRecentChannels(list);
      }
    });
    return () => ctrl.abort();
  }, [isAuthenticated]);

  const recommendedTdtChannels = useMemo(() => {
    if (lang !== 'zh' || tdtChannels.length === 0) return tdtChannels;
    return [...tdtChannels].sort((a, b) => {
      const ra = getChannelRegionMeta(a).region;
      const rb = getChannelRegionMeta(b).region;
      const rank = (region: string) => (region === 'cn' ? 0 : region === 'hk_tw' ? 1 : 2);
      return rank(ra) - rank(rb);
    });
  }, [lang, tdtChannels]);

  const handlePlayChannelWithSync = (ch: SpanishTdtChannel) => {
    triggerHaptic('medium');
    const updated = recordRecentChannelSync({
      channelId: ch.id,
      channelName: ch.name,
      sourceUrl: ch.channels[0]?.sourceUrl || '',
      dial: ch.dial ?? null,
      logoUrl: ch.logoUrl ?? null,
      allowServerSync: isAuthenticated,
    });
    setRecentChannels(updated);
    onPlayChannel(ch);
  };

  const featuredFootballMatches = useMemo(() => {
    const nowMs = Date.now();
    const clean = liveMatches.filter((m) => {
      if (m.is247Channel || !Array.isArray(m.channels) || m.channels.length === 0) return false;
      const st = resolveCanonicalMatchState({
        rawState: m.matchMeta?.statusState,
        isLiveFlag: m.isLive,
        kickoffMs: m.matchMeta?.kickoffMs,
        kickoffIso: m.matchMeta?.kickoffIso,
        nowMs,
      });
      return st.statusState !== 'finished';
    });
    return [...clean].sort((a, b) => {
      const stA = resolveCanonicalMatchState({
        rawState: a.matchMeta?.statusState,
        isLiveFlag: a.isLive,
        kickoffMs: a.matchMeta?.kickoffMs,
        kickoffIso: a.matchMeta?.kickoffIso,
        nowMs,
      });
      const stB = resolveCanonicalMatchState({
        rawState: b.matchMeta?.statusState,
        isLiveFlag: b.isLive,
        kickoffMs: b.matchMeta?.kickoffMs,
        kickoffIso: b.matchMeta?.kickoffIso,
        nowMs,
      });
      if (stA.isLive !== stB.isLive) return stA.isLive ? -1 : 1;
      return (stA.kickoffMs || Number.MAX_SAFE_INTEGER) - (stB.kickoffMs || Number.MAX_SAFE_INTEGER);
    });
  }, [liveMatches]);

  const cover = watchHistory[0] || movies[0];
  const fixture = featuredFootballMatches[0]?.matchMeta;
  const liveSectionTab = !recommendedTdtChannels.length ? 'futbol'
    : !featuredFootballMatches.length ? 'tv' : preferredTab;

  const handleWorldNavigate = (
    worldId: PrimaryWorldId,
    e?: React.MouseEvent<HTMLElement>
  ) => {
    triggerHaptic('medium');
    const r = e?.currentTarget?.getBoundingClientRect();
    const originRect = r
      ? { left: r.left, top: r.top, width: r.width, height: r.height }
      : undefined;
    if (worldId === 'server' && onOpenServerPortal) {
      onOpenServerPortal('all', originRect);
      return;
    }
    onSelectWorld(worldId, originRect);
  };

  const openCineSection = (tab: 'movies' | 'series') => {
    const store = useAppStore.getState();
    store.setCineTab(tab);
    store.setCineProvider('all');
    store.setWorldSearchQuery('cine', '');
    onSelectWorld('cine');
  };

  const showHeroSkeleton =
    effectiveHeroMovies.length === 0 &&
    effectiveHeroSeries.length === 0 &&
    featuredFootballMatches.length === 0;

  const heroLeadMovieId = useMemo(() => {
    const candidates = [...effectiveHeroMovies].filter((m) => m.backdrop || m.poster);
    if (candidates.length === 0) return null;
    candidates.sort((a, b) => {
      const score = (v: CatalogMovie) =>
        ((v.backdrop || '').includes('image.tmdb.org') || (v.poster || '').includes('image.tmdb.org') ? 20 : 0) +
        (v.backdrop && v.poster && v.backdrop !== v.poster ? 12 : v.backdrop ? 3 : 0) +
        (v.overview && v.overview.trim().length > 40 ? 6 : 0) +
        (v.rating ? 4 : 0) +
        (v.year ? 3 : 0) +
        ((v.genres || []).length > 0 ? 3 : 0) +
        (v.is4k ? 2 : 0);
      return score(b) - score(a);
    });
    return candidates[0]?.id ?? null;
  }, [effectiveHeroMovies]);

  return (
    <div
      data-app-version={formatAppVersionLabel()}
      className="rtv-home-editorial relative w-full bg-[var(--bg-obsidian)] overflow-x-clip"
    >
      <AmbientTopBackdrop rgb={heroAmbientRgb} heightClass="h-[400px] sm:h-[460px]" intensity="vivid" />
      <div className="rtv-home-content relative z-10 w-full max-w-[1600px] mx-auto px-3.5 sm:px-8 lg:px-10 pt-2 sm:pt-4 pb-[calc(7.5rem+env(safe-area-inset-bottom,0px))] md:pb-8 space-y-6 sm:space-y-9">
        {!showHeroSkeleton && <h1 className="sr-only">{pickLang(lang,{es:'RiffanTV · Inicio',ca:'RiffanTV · Inici',en:'RiffanTV · Home'})}</h1>}
        {/* 1. HERO SPOTLIGHT */}
        {showHeroSkeleton ? (
          <section
            aria-label={pickLang(lang, { es: 'Explorar RiffanTV', ca: 'Explorar RiffanTV', en: 'Explore RiffanTV' })}
            className="rtv-home-fallback relative overflow-hidden flex min-h-[260px] sm:min-h-[340px] flex-col justify-end rounded-[20px] bg-gradient-to-br from-[#191229] via-[#101016] to-[#08080b] p-6 sm:p-10"
          >
            <div className="pointer-events-none absolute -top-24 -right-24 w-96 h-96 rounded-full bg-[#9146FF]/15 blur-3xl" aria-hidden="true" />
            <p className="relative z-10 text-xs sm:text-sm font-semibold text-[#D8B4FE]">
              RiffanTV
            </p>
            <h1 className="relative z-10 mt-2 max-w-xl font-display text-3xl font-extrabold tracking-tight text-white sm:text-5xl text-balance">
              {pickLang(lang, { es: 'Tu entretenimiento, en un solo lugar', ca: 'El teu entreteniment, en un sol lloc', en: 'Your entertainment, all in one place' })}
            </h1>
            <p className="relative z-10 mt-2.5 max-w-lg text-sm sm:text-base text-[var(--text-secondary)]">
              {pickLang(lang, { es: 'Cine, directos, deportes y música sin fricción.', ca: 'Cinema, directes, esports i música sense fricció.', en: 'Cinema, live TV, sports and music effortlessly.' })}
            </p>
            <div className="relative z-10 mt-6 flex flex-wrap gap-3">
              <button type="button" onClick={(event) => handleWorldNavigate('tv', event)} className="min-h-12 rounded-xl bg-white px-6 font-bold text-sm text-black transition-colors hover:bg-zinc-200 cursor-pointer">
                {pickLang(lang, { es: 'Ver TV en directo', ca: 'Veure TV en directe', en: 'Watch live TV' })}
              </button>
              <button type="button" onClick={(event) => handleWorldNavigate('cine', event)} className="min-h-12 rounded-xl bg-white/[0.1] px-6 font-semibold text-sm text-white transition-colors hover:bg-white/[0.16] cursor-pointer">
                {pickLang(lang, { es: 'Explorar cine', ca: 'Explorar cinema', en: 'Explore movies' })}
              </button>
            </div>
          </section>
        ) : (
          <HomeHeroSpotlight
            lang={lang}
            movies={effectiveHeroMovies}
            series={effectiveHeroSeries}
            liveMatches={liveMatches}
            onPlayMovie={(m) => onOpenMovieDetails(m)}
            onOpenMovieDetails={(m) => onOpenMovieDetails(m)}
            onOpenSeries={(s) => onOpenSeriesPage(s)}
            onPlayMatch={(m, idx = 0) => onPlayMatch(m, idx)}
            onOpenSpecialMatch={() => handleWorldNavigate('especial')}
            onAmbientRgbChange={setHeroAmbientRgb}
          />
        )}

        <div className="rtv-home-account flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b border-white/[0.08] pb-3 text-[13px] text-zinc-400">
          <span className="inline-flex flex-wrap items-center gap-x-2 gap-y-0.5 min-w-0">
            <strong className="font-semibold text-white">
              {isAuthenticated
                ? pickLang(lang, { es: 'Hola, ', ca: 'Hola, ', en: 'Hi, ' }) + displayName
                : pickLang(lang, { es: 'Modo invitado', ca: 'Mode convidat', en: 'Guest mode' })}
            </strong>
            <span className="text-zinc-600" aria-hidden="true">·</span>
            <span>
              {sessionMode === 'party'
                ? pickLang(lang, {
                    es: `En compañía · ${roomParticipantsCount} participantes`,
                    ca: `En companyia · ${roomParticipantsCount} participants`,
                    en: `Watching together · ${roomParticipantsCount} participants`,
                  })
                : pickLang(lang, { es: 'Sesión individual', ca: 'Sessió individual', en: 'Solo session' })}
            </span>
          </span>
          <div className="rtv-home-account-actions flex flex-wrap items-center gap-2 min-w-0">
            <a
              href="/ver-en-compania"
              onClick={e => {
                if (shouldHandleNavigation(e)) {
                  e.preventDefault();
                  handleWorldNavigate('sala', e);
                }
              }}
              className="rtv-party-discovery inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-white/[0.09] bg-white/[0.04] hover:bg-white/[0.09] px-3 text-xs font-semibold text-zinc-100 hover:text-white transition-colors"
            >
              <Users size={14} className="text-[#C4B5FD] shrink-0" aria-hidden="true" />
              <span>{pickLang(lang, { es: 'Ver en compañía', ca: 'Veure en companyia', en: 'Watch together' })}</span>
            </a>
            <a
              className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-white/[0.09] bg-white/[0.04] hover:bg-white/[0.09] px-3 text-xs font-semibold text-zinc-100 hover:text-white transition-colors tabular-nums"
              href="/mi-lista"
              onClick={e => {
                if (shouldHandleNavigation(e)) {
                  e.preventDefault();
                  handleWorldNavigate('mi_lista', e);
                }
              }}
            >
              <Bookmark size={14} className="text-zinc-300 shrink-0" aria-hidden="true" />
              <span>
                {pickLang(lang, { es: 'Mi lista', ca: 'La meva llista', en: 'My list' })} ({savedCount})
              </span>
            </a>
          </div>
        </div>
        <section
          className="rtv-home-worlds"
          aria-label={pickLang(lang, { es: 'Accesos rápidos', ca: 'Accessos ràpids', en: 'Quick highlights' })}
        >
          {showHeroSkeleton && (
            <div className="rtv-home-worlds-heading">
              <div>
                <p>{pickLang(lang, { es: 'Descubre RiffanTV', ca: 'Descobreix RiffanTV', en: 'Discover RiffanTV' })}</p>
                <h2>{pickLang(lang, { es: '¿Qué te apetece hoy?', ca: 'Què et ve de gust avui?', en: 'What are you in the mood for?' })}</h2>
              </div>
            </div>
          )}
          <div className="rtv-home-worlds-grid">
            {isOwner && (
              <a
                href="/cinestudio"
                data-testid="home-cinestudio"
                className="rtv-home-world-card rtv-home-studio-card"
                onClick={event=>{if(shouldHandleNavigation(event)){event.preventDefault();handleWorldNavigate('cinestudio',event);}}}
                onPointerEnter={() => onPreloadWorld?.('cinestudio')}
              >
                <span className="rtv-home-world-icon">
                  <Sparkles size={20} aria-hidden="true" />
                </span>
                <span className="rtv-home-world-copy">
                  <strong>CineStudio</strong>
                  <span>{pickLang(lang, { es: 'Crea vídeos y clips de películas', ca: 'Crea vídeos i clips de pel·lícules', en: 'Create movie videos and clips' })}</span>
                </span>
                <ChevronRight className="rtv-home-world-arrow" size={17} aria-hidden="true" />
              </a>
            )}
            {isOwner && (
              <a
                href="/sculta"
                data-testid="home-sculta"
                className="rtv-home-world-card rtv-home-studio-card"
                onClick={event=>{if(shouldHandleNavigation(event)){event.preventDefault();handleWorldNavigate('sculta',event);}}}
                onPointerEnter={() => onPreloadWorld?.('sculta')}
              >
                <span className="rtv-home-world-icon">
                  <Box size={20} aria-hidden="true" />
                </span>
                <span className="rtv-home-world-copy">
                  <strong>Sculta</strong>
                  <span>{pickLang(lang, { es: 'Escultura 3D con IA', ca: 'Escultura 3D amb IA', en: 'AI 3D sculpture' })}</span>
                </span>
                <ChevronRight className="rtv-home-world-arrow" size={17} aria-hidden="true" />
              </a>
            )}
            <button
              type="button"
              className="rtv-home-world-card"
              onClick={() => {
                if (watchHistory.length > 0) {
                  triggerHaptic('light');
                  onResumeHistoryItem(watchHistory[0]);
                } else {
                  handleWorldNavigate('cine');
                }
              }}
              onPointerEnter={() => onPreloadWorld?.('cine')}
            >
              <span className="rtv-home-world-icon">
                {(cover?.backdrop || cover?.poster) && (
                  <img
                    className="rtv-shortcut-art"
                    src={cover.backdrop || cover.poster}
                    alt={cover.title}
                    loading="lazy"
                    referrerPolicy="no-referrer"
                    onError={(e) => { e.currentTarget.style.display = 'none'; }}
                  />
                )}
                <Clock size={20} aria-hidden="true" />
              </span>
              <span className="rtv-home-world-copy">
                <strong>
                  {watchHistory.length > 0
                    ? pickLang(lang, { es: 'Seguir viendo', ca: 'Seguir veient', en: 'Continue watching' })
                    : pickLang(lang, { es: 'Estrenos de cine', ca: 'Estrenes de cinema', en: 'Cinema picks' })}
                </strong>
                <span>
                  {watchHistory.length > 0
                    ? watchHistory[0].title
                    : pickLang(lang, { es: 'Películas y series destacadas', ca: 'Pel·lícules i sèries destacades', en: 'Featured movies & series' })}
                </span>
              </span>
              <ChevronRight className="rtv-home-world-arrow" size={17} aria-hidden="true" />
            </button>

            <a
              href="/deportes"
              className="rtv-home-world-card"
              onClick={event=>{if(shouldHandleNavigation(event)){event.preventDefault();handleWorldNavigate('futbol',event);}}}
              onPointerEnter={() => onPreloadWorld?.('futbol')}
            >
              <span className="rtv-home-world-icon">
                <span className="rtv-shortcut-teams" aria-hidden="true">
                  {[fixture?.homeLogo,fixture?.awayLogo].map((src,i) => src ? (
                    <img
                      key={i}
                      alt={i===0?fixture?.homeTeam||'':fixture?.awayTeam||''}
                      loading="lazy"
                      referrerPolicy="no-referrer"
                      src={src}
                      onError={(e) => { e.currentTarget.style.display = 'none'; }}
                    />
                  ) : null)}
                </span>
                <Trophy size={20} aria-hidden="true" />
              </span>
              <span className="rtv-home-world-copy">
                <strong>{pickLang(lang, { es: 'Partidos de hoy', ca: 'Partits d’avui', en: "Today's matches" })}</strong>
                <span>
                  {featuredFootballMatches.length > 0
                    ? pickLang(lang, {
                        es: `${featuredFootballMatches.length} encuentros en agenda`,
                        ca: `${featuredFootballMatches.length} partits en agenda`,
                        en: `${featuredFootballMatches.length} matches scheduled`,
                      })
                    : pickLang(lang, { es: 'Agenda y resultados en vivo', ca: 'Agenda i resultats en directe', en: 'Live schedule & scores' })}
                </span>
              </span>
              <ChevronRight className="rtv-home-world-arrow" size={17} aria-hidden="true" />
            </a>

            <a
              href="/musica"
              className="rtv-home-world-card"
              onClick={event=>{if(shouldHandleNavigation(event)){event.preventDefault();handleWorldNavigate('music',event);}}}
              onPointerEnter={() => onPreloadWorld?.('music')}
            >
              <span className="rtv-home-world-icon">
                <svg className="rtv-shortcut-lines" viewBox="0 0 118 48" aria-hidden="true">
                  <path d="M2 21v6m6-14v22m6-30v38m6-27v16m6-12v8m6-16v24m6-34v44m6-37v30m6-24v18m6-14v10m6-22v34m6-29v24m6-19v14m6-10v6m6-18v30m6-34v38m6-30v22m6-17v12m6-9v6" stroke="currentColor" strokeWidth="3" strokeLinecap="round"/>
                </svg>
                <Music2 size={20} aria-hidden="true" />
              </span>
              <span className="rtv-home-world-copy">
                <strong>{pickLang(lang, { es: 'Radios populares', ca: 'Ràdios populars', en: 'Popular radios' })}</strong>
                <span>{pickLang(lang, { es: 'Emisoras en directo y listas', ca: 'Emissores en directe i llistes', en: 'Live stations & mixes' })}</span>
              </span>
              <ChevronRight className="rtv-home-world-arrow" size={17} aria-hidden="true" />
            </a>

            <a
              href="/juegos"
              hidden={!isOwner}
              className="rtv-home-world-card"
              onClick={event=>{if(shouldHandleNavigation(event)){event.preventDefault();handleWorldNavigate('juegos',event);}}}
              onPointerEnter={() => onPreloadWorld?.('juegos')}
            >
              <span className="rtv-home-world-icon">
                <svg className="rtv-shortcut-lines" viewBox="0 0 118 48" aria-hidden="true">
                  <g stroke="currentColor" fill="none" strokeWidth="2.5" transform="rotate(-16 60 24)">
                    <path d="M17 15h9v-9h9v9h9v9h-9v9h-9v-9h-9zM66 10l10 18H56z"/>
                    <circle cx="92" cy="27" r="10"/>
                  </g>
                </svg>
                <Gamepad2 size={20} aria-hidden="true" />
              </span>
              <span className="rtv-home-world-copy">
                <strong>{pickLang(lang, { es: 'Juego del día', ca: 'Joc del dia', en: 'Game of the day' })}</strong>
                <span>{pickLang(lang, { es: 'Partidas rápidas y arcade', ca: 'Partides ràpides i arcade', en: 'Quick play & arcade' })}</span>
              </span>
              <ChevronRight className="rtv-home-world-arrow" size={17} aria-hidden="true" />
            </a>
          </div>
        </section>

        {/* 2. SEGUIR VIENDO (only rendered if user has history) */}
        {watchHistory.length > 0 && (
          <section className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-display font-bold text-xl sm:text-2xl text-white tracking-tight">
                {pickLang(lang, {
                  es: 'Seguir viendo',
                  ca: 'Seguir veient',
                  en: 'Continue watching',
                })}
              </h2>
              <button
                type="button"
                onClick={() => {
                  triggerHaptic('light');
                  onOpenContinueWatchingAll();
                }}
                className="min-h-11 px-2 rounded-lg text-xs font-semibold text-zinc-400 hover:text-white inline-flex items-center gap-0.5 cursor-pointer transition-colors whitespace-nowrap shrink-0"
              >
                <span>{pickLang(lang, { es: 'Historial', ca: 'Historial', en: 'History' })}</span>
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>

            <div className="rtv-continue-rail scroll-snap-x flex gap-3 overflow-x-auto pb-3 custom-scrollbar">
              {watchHistory.slice(0, 12).map((item, index) => {
                const pct =
                  item.durationSec && item.durationSec > 0 && item.resumeTimeSec
                    ? Math.min(100, Math.max(0, Math.round((item.resumeTimeSec / item.durationSec) * 100)))
                    : null;
                const epMeta =
                  item.mediaType === 'tv' && item.season && item.episode
                    ? `T${item.season}·E${item.episode}`
                    : null;
                const minsLeft =
                  item.durationSec &&
                  item.resumeTimeSec &&
                  item.durationSec > item.resumeTimeSec
                    ? `${Math.max(1, Math.round((item.durationSec - item.resumeTimeSec) / 60))}m`
                    : null;
                const metaLine = [
                  epMeta,
                  minsLeft,
                  item.subtitle || (item.year ? String(item.year) : null),
                ]
                  .filter(Boolean)
                  .join(' · ');

                return (
                  <button
                    key={`${item.id}-${item.watchedAt}`}
                    type="button"
                    onClick={() => {
                      triggerHaptic('light');
                      onResumeHistoryItem(item);
                    }}
                    className="scroll-snap-item w-[238px] sm:w-[292px] shrink-0 rounded-2xl bg-[#0D0D13] hover:bg-[#15151E] border border-white/[0.08] hover:border-white/[0.18] overflow-hidden text-left group active:scale-[0.96] transition-all cursor-pointer"
                  >
                    <div className="relative aspect-video w-full bg-[#060609] overflow-hidden">
                      <PosterImage
                        src={item.backdrop || item.poster}
                        alt={item.title}
                        aspect="video"
                        priority={index === 0}
                        fallbackTitle={item.title}
                        imgClassName="object-cover object-[center_20%] sm:group-hover:scale-105 transition-transform duration-300"
                      />
                      <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/15 to-transparent" />
                      <span className="absolute inset-0 flex items-center justify-center opacity-85 group-hover:opacity-100 transition-opacity">
                        <span className="w-9 h-9 rounded-full bg-black/75 border border-white/20 flex items-center justify-center text-white group-hover:bg-black transition-colors">
                          <Play className="w-4 h-4 fill-current ml-0.5" />
                        </span>
                      </span>
                      {pct !== null && <div role="progressbar" aria-label={item.title} aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} className="absolute inset-x-0 bottom-0 h-[3px] bg-white/15">
                        <div className="h-full bg-white" style={{ width: `${pct}%` }} />
                      </div>}
                    </div>
                    <div className="p-2.5">
                      <p className="text-sm font-semibold text-white truncate">{item.title}</p>
                      {metaLine && (
                        <p className="text-xs text-zinc-400 truncate mt-0.5 tabular-nums">
                          {metaLine}
                        </p>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          </section>
        )}

        {/* 2B. CANALES RECIENTES (synced with PostgreSQL/Redis + localStorage) */}
        {recentChannels.length > 0 && (
          <section className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-display font-bold text-xl sm:text-2xl text-white tracking-tight">
                {pickLang(lang, {
                  es: 'Canales recientes',
                  ca: 'Canals recents',
                  en: 'Recent channels',
                })}
              </h2>
              <button
                type="button"
                onClick={(e) => handleWorldNavigate('tv', e)}
                className="min-h-11 px-2 rounded-lg text-xs font-semibold text-zinc-400 hover:text-white inline-flex items-center gap-0.5 cursor-pointer transition-colors whitespace-nowrap shrink-0"
              >
                <span>{pickLang(lang, { es: 'Guía TV', ca: 'Guia TV', en: 'TV Guide' })}</span>
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
            <div className="scroll-snap-x flex gap-2.5 overflow-x-auto pb-3 custom-scrollbar">
              {recentChannels.slice(0, 10).map((recent) => {
                const matched = recommendedTdtChannels.find((c) => c.id === recent.channelId);
                return (
                  <button
                    key={`recent-ch-${recent.channelId}`}
                    type="button"
                    onClick={() => {
                      if (matched) {
                        handlePlayChannelWithSync(matched);
                        return;
                      }
                      handleWorldNavigate('tv');
                    }}
                    className="scroll-snap-item min-h-[60px] min-w-[184px] sm:min-w-[208px] px-3 py-2.5 rounded-2xl bg-[#0D0D13] hover:bg-[#161620] border border-white/[0.08] hover:border-white/[0.18] text-left flex items-center gap-2.5 cursor-pointer active:scale-[0.96] transition-all shrink-0"
                  >
                    {matched ? (
                      <ChannelLogoBadge channel={matched} size="sm" />
                    ) : (
                      <span className="w-9 h-9 rounded-lg bg-white/[0.06] text-xs font-semibold text-zinc-200 flex items-center justify-center shrink-0 tabular-nums">
                        {recent.dial ? String(recent.dial) : 'TV'}
                      </span>
                    )}
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-bold text-white truncate">{recent.channelName}</p>
                      <p className="text-xs text-[var(--text-secondary)] truncate tabular-nums">
                        {recent.dial ? `Dial ${recent.dial}` : 'Directo'}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          </section>
        )}

        <BarcaMadridDirectBannerWithClock
          lang={lang}
          liveMatches={liveMatches}
          loadingItemId={loadingItemId}
          onPlayMatch={onPlayMatch}
        />

        {/* Separate editorial shelves: avoid repeating the hero lead movie as the first poster card. */}
        {([{kind:'movies',items:movies,select:onOpenMovieDetails},{kind:'series',items:series,select:onOpenSeriesPage}] as const).map(({kind,items,select})=>items.length>0&&(
          <section key={kind} data-shelf={kind} className="space-y-3 min-w-0" aria-label={kind==='movies'?pickLang(lang,{es:'Imprescindibles de cine',ca:'Imprescindibles de cinema',en:'Featured cinema'}):pickLang(lang,{es:'Series del momento',ca:'Sèries del moment',en:'Trending series'})}>
            <div className="flex items-center justify-between gap-3">
              <h2 className="font-display text-xl sm:text-2xl font-bold tracking-tight text-white">{kind==='movies'?pickLang(lang,{es:'Imprescindibles de cine',ca:'Imprescindibles de cinema',en:'Featured cinema'}):pickLang(lang,{es:'Series del momento',ca:'Sèries del moment',en:'Trending series'})}</h2>
              <a href={kind==='movies'?'/cine':'/series'} onClick={e=>{if(shouldHandleNavigation(e)){e.preventDefault();openCineSection(kind);}}} onPointerEnter={()=>onPreloadWorld?.('cine')} className="min-h-10 flex items-center gap-1 text-[13px] font-medium text-zinc-400 hover:text-white transition-colors cursor-pointer">
                {pickLang(lang,{es:'Ver todo',ca:'Veure tot',en:'See all'})}<ChevronRight size={16} aria-hidden="true"/>
              </a>
            </div>
            <PosterRail lang={lang} className="rtv-home-poster-rail scroll-snap-x flex flex-nowrap gap-3 overflow-x-auto custom-scrollbar pb-2">
              {(kind==='movies'&&items.length>4&&heroLeadMovieId?items.filter(it=>it.id!==heroLeadMovieId):items).slice(0,kind==='movies'?10:14).map((item,idx)=><CinePosterCard lang={lang} key={`${kind}-${item.id}-${idx}`} item={item} forcedKind={kind==='movies'?'movie':'tv'} variant={kind==='movies'?'ranked':'tall'} rankIndex={kind==='movies'?idx+1:undefined} onSelect={select} onPlay={kind==='movies'?onOpenMovieDetails:onOpenSeriesPage} isBookmarked={isBookmarked?.({...item,mediaType:kind==='movies'?'movie':'tv'})} onToggleBookmark={onToggleBookmark} className="rtv-home-poster-card scroll-snap-item shrink-0"/>)}
            </PosterRail>
          </section>
        ))}
        {/* 3. EN DIRECTO: TV & FÚTBOL */}
        {(recommendedTdtChannels.length > 0 || featuredFootballMatches.length > 0) && (
          <section className="min-w-0 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex min-w-0 flex-wrap items-center gap-2.5 sm:gap-3">
                <h2 className="font-display font-bold text-lg sm:text-2xl text-white tracking-tight whitespace-nowrap">
                  {pickLang(lang, {
                    es: 'En Directo',
                    ca: 'En Directe',
                    en: 'Live Now',
                  })}
                </h2>

                <div
                  role="tablist"
                  hidden={!recommendedTdtChannels.length || !featuredFootballMatches.length}
                  aria-label={pickLang(lang, { es: 'Tipo de directo', ca: 'Tipus de directe', en: 'Live type' })}
                  className="inline-flex items-center bg-[#121218] rounded-xl p-1 shrink-0"
                >
                  <button
                    type="button"
                    role="tab"
                    aria-selected={liveSectionTab === 'tv'}
                    onClick={() => {
                      triggerHaptic('light');
                      setLiveSectionTab('tv');
                    }}
                    className={`min-h-9 px-3 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap ${
                      liveSectionTab === 'tv'
                        ? 'bg-white text-zinc-950'
                        : 'text-zinc-400 hover:text-white'
                    }`}
                  >
                    <Tv className="w-3.5 h-3.5 shrink-0" />
                    <span>TV</span>
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={liveSectionTab === 'futbol'}
                    onClick={() => {
                      triggerHaptic('light');
                      setLiveSectionTab('futbol');
                    }}
                    className={`min-h-9 px-3 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap ${
                      liveSectionTab === 'futbol'
                        ? 'bg-white text-zinc-950'
                        : 'text-zinc-400 hover:text-white'
                    }`}
                  >
                    <Trophy className="w-3.5 h-3.5 shrink-0" />
                    <span>{pickLang(lang, { es: 'Deportes', ca: 'Esports', en: 'Sports' })}</span>
                  </button>
                </div>
              </div>

              <button
                type="button"
                onClick={(e) => handleWorldNavigate(liveSectionTab === 'tv' ? 'tv' : 'futbol', e)}
                onPointerEnter={() => onPreloadWorld?.(liveSectionTab === 'tv' ? 'tv' : 'futbol')}
                className="min-h-11 px-1.5 sm:px-2 rounded-lg text-xs font-medium text-zinc-400 hover:text-white inline-flex items-center gap-0.5 cursor-pointer transition-colors whitespace-nowrap shrink-0"
              >
                <span>{pickLang(lang, { es: 'Ver todos', ca: 'Veure tots', en: 'See all' })}</span>
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>

            {liveSectionTab === 'tv' && recommendedTdtChannels.length > 0 ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                {recommendedTdtChannels.slice(0, 8).map((ch) => {
                  const programSubtitle =
                    ch.network?.trim() ||
                    pickLang(lang, { es: 'En emisión', ca: 'En emissió', en: 'On air' });
                  return (
                    <button
                      key={`home-ch-${ch.id}`}
                      type="button"
                      aria-label={`${ch.name}, ${programSubtitle}`}
                      onClick={() => handlePlayChannelWithSync(ch)}
                      className="rtv-home-channel-item min-h-[68px] p-3 rounded-2xl bg-[#0C0C12] hover:bg-[#161620] border border-white/[0.07] hover:border-white/[0.18] text-left flex items-center gap-3 cursor-pointer active:scale-[0.97] transition-all"
                    >
                      <ChannelLogoBadge channel={ch} size="md" />
                      <div className="min-w-0 flex-1">
                        <p className="font-display font-bold text-sm text-white truncate">
                          {ch.name}
                        </p>
                        <p className="text-[13px] text-[#C2C6D4] truncate mt-0.5">
                          {programSubtitle}
                        </p>
                      </div>
                      <Radio className="w-4 h-4 text-zinc-300 shrink-0" aria-hidden="true" />
                    </button>
                  );
                })}
              </div>
            ) : featuredFootballMatches.length > 0 ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                {featuredFootballMatches.slice(0, 6).map((match) => {
                  const canonical = resolveCanonicalMatchState({
                    rawState: match.matchMeta?.statusState,
                    isLiveFlag: match.isLive,
                    kickoffMs: match.matchMeta?.kickoffMs,
                    kickoffIso: match.matchMeta?.kickoffIso,
                  });
                  const isLive = canonical.isLive;
                  const homeTeam = match.matchMeta?.homeTeam || match.title.split(/\s+vs\s+/i)[0] || '';
                  const awayTeam = match.matchMeta?.awayTeam || match.title.split(/\s+vs\s+/i)[1] || '';
                  const hs = sanitizeMatchScoreValue(match.matchMeta?.homeScore, canonical.statusState);
                  const as = sanitizeMatchScoreValue(match.matchMeta?.awayScore, canonical.statusState);
                  const hasScore = isLive && /^\d+$/.test(hs) && /^\d+$/.test(as);
                  const localTz = Intl.DateTimeFormat().resolvedOptions().timeZone || 'Europe/Madrid';
                  const kickoffClock =
                    canonical.kickoffMs > 0
                      ? formatCanonicalKickoffTime(canonical.kickoffMs, localTz, match.matchMeta?.kickoffTime || match.time || '')
                      : match.matchMeta?.kickoffTime || match.time || '';
                  const scoreOrTime = hasScore ? `${hs} – ${as}` : isLive ? '' : kickoffClock;

                  return (
                    <button
                      key={`home-match-${match.id}`}
                      type="button"
                      onClick={() => {
                        triggerHaptic('medium');
                        onPlayMatch(match, 0);
                      }}
                      className="rtv-home-match-item p-3.5 rounded-2xl bg-[#0C0C12] hover:bg-[#161620] border border-white/[0.07] hover:border-white/[0.18] text-left flex flex-col gap-2 cursor-pointer active:scale-[0.97] transition-all"
                    >
                      <div className="flex items-center justify-between gap-2 text-[13px]">
                        <span className="text-[#C2C6D4] truncate">
                          {match.matchMeta?.leagueName || match.competition || 'Deportes'}
                        </span>
                        <span className={`font-semibold tabular-nums shrink-0 ${isLive ? 'text-[#E50914]' : 'text-zinc-200'}`}>
                          {isLive ? ['En directo', scoreOrTime].filter(Boolean).join(' · ') : scoreOrTime}
                        </span>
                      </div>
                      <p className="font-display font-bold text-sm text-white truncate">
                        {homeTeam && awayTeam ? `${homeTeam} vs ${awayTeam}` : match.title}
                      </p>
                    </button>
                  );
                })}
              </div>
            ) : null}
          </section>
        )}
      </div>
    </div>
  );
};
