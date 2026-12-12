import React, { useEffect, useMemo, useState } from 'react';
import { ChevronRight, Film, Gamepad2, Music, Play, Radio, Server, Sparkles, Trophy, Tv, Users } from 'lucide-react';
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
import { CLIENT_APP_VERSION } from '../utils/versionSync';
import { triggerHaptic } from '../utils/haptics';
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
import { prewarmZappingNeighbors } from '../utils/streamPrewarm';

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
  onOpenSurpriseMe,
  onSelectWorld,
  onOpenServerPortal,
  onPreloadWorld,
  roomParticipantsCount,
  movies = [],
  series = [],
  tdtChannels = [],
  liveMatches = [],
  onOpenMovieDetails = () => {},
  onOpenSeriesPage = () => {},
  onPlayChannel = () => {},
  onPlayMatch = () => {},
  loadingItemId = null,
  onOpenDesignSystem,
  sessionMode = 'party',
  isAuthenticated = false,
}) => {
  const [liveSectionTab, setLiveSectionTab] = useState<'tv' | 'futbol'>('tv');
  const [vodSectionTab, setVodSectionTab] = useState<'movies' | 'series'>('movies');
  const [recentChannels, setRecentChannels] = useState<RecentLiveChannel[]>(() =>
    getLocalRecentChannels()
  );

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
    prewarmZappingNeighbors(recommendedTdtChannels, ch.id);
    onPlayChannel(ch);
  };

  const featuredFootballMatches = useMemo(() => {
    const clean = liveMatches.filter(
      (m) => !m.is247Channel && Array.isArray(m.channels) && m.channels.length > 0
    );
    return [...clean].sort((a, b) => {
      const liveA = a.isLive || a.matchMeta?.statusState === 'live' ? 0 : 1;
      const liveB = b.isLive || b.matchMeta?.statusState === 'live' ? 0 : 1;
      return liveA - liveB;
    });
  }, [liveMatches]);

  useEffect(() => {
    const hasLiveNow = featuredFootballMatches.some(
      (m) => m.isLive || m.matchMeta?.statusState === 'live'
    );
    if (hasLiveNow && recommendedTdtChannels.length === 0) {
      setLiveSectionTab('futbol');
    }
  }, [featuredFootballMatches, recommendedTdtChannels.length]);

  const handleWorldNavigate = (
    worldId: PrimaryWorldId,
    e?: React.MouseEvent<HTMLButtonElement>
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

  const dial54 = recommendedTdtChannels.find((channel) => channel.dial === 54 && channel.channels.length > 0);
  const worldTiles = [
    { id: 'cine', icon: Film, label: pickLang(lang, { es: 'Cine y series', ca: 'Cinema i sèries', en: 'Movies & series' }), tone: '#342153' },
    { id: 'tv', icon: Tv, label: pickLang(lang, { es: 'TV en directo', ca: 'TV en directe', en: 'Live TV' }), tone: '#123447' },
    { id: 'futbol', icon: Trophy, label: pickLang(lang, { es: 'Fútbol', ca: 'Futbol', en: 'Football' }), tone: '#153b32' },
    { id: 'music', icon: Music, label: 'Riffan Music', tone: '#192f53' },
    { id: 'juegos', icon: Gamepad2, label: 'Riffan Games', tone: '#42244c' },
  ] as const;

  const showHeroSkeleton =
    movies.length === 0 && series.length === 0 && featuredFootballMatches.length === 0;

  return (
    <div className="rtv-home-editorial w-full bg-[var(--bg-obsidian)] overflow-x-clip">
      <div className="w-full max-w-[1600px] mx-auto px-4 sm:px-8 lg:px-12 pt-3 sm:pt-5 pb-16 space-y-8 sm:space-y-12">
        {/* 1. HERO SPOTLIGHT */}
        {showHeroSkeleton ? (
          <section aria-label={pickLang(lang, { es: 'Explorar RiffanTV', ca: 'Explorar RiffanTV', en: 'Explore RiffanTV' })} className="flex min-h-[300px] sm:min-h-[440px] lg:min-h-[520px] flex-col justify-end rounded-[var(--radius-lg)] border border-white/10 bg-gradient-to-br from-[#211b30] via-[#0c0b10] to-black p-6 sm:p-10">
            <p className="text-sm font-semibold text-violet-300">RiffanTV</p>
            <h1 className="mt-3 max-w-xl font-display text-3xl font-bold tracking-tight text-white sm:text-5xl">
              {pickLang(lang, { es: 'Tu entretenimiento, en un solo lugar', ca: 'El teu entreteniment, en un sol lloc', en: 'Your entertainment, all in one place' })}
            </h1>
            <div className="mt-6 flex flex-wrap gap-3">
              <button type="button" onClick={(event) => handleWorldNavigate('tv', event)} className="min-h-12 rounded-xl bg-white px-5 font-semibold text-black transition-colors hover:bg-zinc-200">
                {pickLang(lang, { es: 'Ver TV en directo', ca: 'Veure TV en directe', en: 'Watch live TV' })}
              </button>
              <button type="button" onClick={(event) => handleWorldNavigate('cine', event)} className="min-h-12 rounded-xl border border-white/25 bg-white/10 px-5 font-semibold text-white transition-colors hover:bg-white/20">
                {pickLang(lang, { es: 'Explorar cine', ca: 'Explorar cinema', en: 'Explore movies' })}
              </button>
            </div>
          </section>
        ) : (
          <HomeHeroSpotlight
            lang={lang}
            movies={movies}
            series={series}
            liveMatches={liveMatches}
            onPlayMovie={(m) => onOpenMovieDetails(m)}
            onOpenSeries={(s) => onOpenSeriesPage(s)}
            onPlayMatch={(m, idx = 0) => onPlayMatch(m, idx)}
            onOpenSpecialMatch={() => handleWorldNavigate('especial')}
          />
        )}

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

            <div className="scroll-snap-x flex gap-3 overflow-x-auto pb-3 custom-scrollbar">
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
                    className="scroll-snap-item w-[224px] sm:w-[280px] shrink-0 rounded-2xl bg-[#0D0D12] border border-white/[0.08] hover:border-[#9146FF]/65 overflow-hidden text-left group active:scale-[0.98] transition-colors cursor-pointer"
                  >
                    <div className="relative aspect-video w-full bg-[#060609]">
                      <PosterImage
                        src={item.backdrop || item.poster}
                        alt={item.title}
                        aspect="video"
                        priority={index === 0}
                        fallbackTitle={item.title}
                        imgClassName="sm:group-hover:scale-105 transition-transform duration-300"
                      />
                      <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/15 to-transparent" />
                      <span className="absolute inset-0 flex items-center justify-center opacity-85 group-hover:opacity-100 transition-opacity">
                        <span className="w-9 h-9 rounded-full bg-black/75 border border-white/20 flex items-center justify-center text-white group-hover:bg-[#9146FF] group-hover:border-[#9146FF] transition-colors">
                          <Play className="w-4 h-4 fill-current ml-0.5" />
                        </span>
                      </span>
                      {pct !== null && <div role="progressbar" aria-label={item.title} aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} className="absolute inset-x-0 bottom-0 h-[3px] bg-white/15">
                        <div className="h-full bg-[#C4B5FD]" style={{ width: `${pct}%` }} />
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
                    className="scroll-snap-item min-h-[60px] min-w-[180px] sm:min-w-[205px] px-3 py-2.5 rounded-xl bg-[#09090b] hover:bg-[#111114] border border-white/[0.08] hover:border-white/25 text-left flex items-center gap-2.5 cursor-pointer active:scale-[0.98] transition-colors shrink-0"
                  >
                    {matched ? (
                      <ChannelLogoBadge channel={matched} size="sm" />
                    ) : (
                      <span className="w-9 h-9 rounded-lg bg-white/[0.06] border border-white/[0.1] text-xs font-mono font-bold text-zinc-200 flex items-center justify-center shrink-0">
                        {recent.dial ? String(recent.dial) : 'TV'}
                      </span>
                    )}
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-bold text-white truncate">{recent.channelName}</p>
                      <p className="text-xs text-zinc-400 truncate tabular-nums">
                        {recent.dial ? `DIAL ${recent.dial}` : 'Directo'}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          </section>
        )}

        {/* World destination tiles shown on tablet/desktop (mobile already has full bottom bar) */}
        <section className="space-y-3">
          <h2 className="font-display font-semibold text-xl sm:text-2xl tracking-tight">{pickLang(lang, { es: 'Explora tus mundos', ca: 'Explora els teus mons', en: 'Explore your worlds' })}</h2>
          <div className="rtv-world-destinations grid grid-cols-2 sm:grid-cols-5 gap-3">
            {worldTiles.map(({ id, icon: Icon, label, tone }) => (
              <button key={id} type="button" onClick={(event) => handleWorldNavigate(id, event)} onPointerEnter={() => onPreloadWorld?.(id)} style={{ '--tile-tone': tone } as React.CSSProperties} className="rtv-world-tile rounded-2xl p-4 lg:p-5 text-left flex flex-col items-start justify-between gap-3 text-white cursor-pointer">
                <span className="w-9 h-9 rounded-xl bg-white/[0.06] border border-white/[0.08] flex items-center justify-center text-zinc-100">
                  <Icon aria-hidden="true" className="w-5 h-5" />
                </span>
                <span className="flex items-center justify-between gap-2 w-full text-sm lg:text-[15px] font-display font-semibold tracking-tight leading-tight">{label}<ChevronRight aria-hidden="true" className="w-4 h-4 shrink-0 text-zinc-500" /></span>
              </button>
            ))}
          </div>
        </section>

        <BarcaMadridDirectBannerWithClock
          lang={lang}
          liveMatches={liveMatches}
          loadingItemId={loadingItemId}
          onPlayMatch={onPlayMatch}
        />

        {dial54 && (
          <button
            type="button"
            onClick={() => handlePlayChannelWithSync(dial54)}
            className="w-full group flex items-center gap-3.5 rounded-2xl border border-white/[0.08] bg-[#09090D] hover:bg-[#101016] hover:border-white/20 px-4 py-3 text-left transition-colors cursor-pointer active:scale-[0.995]"
          >
            <ChannelLogoBadge channel={dial54} size="md" />
            <span className="flex-1 min-w-0">
              <span className="flex items-center gap-1.5 text-[11px] font-medium text-zinc-400 truncate">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 shrink-0" aria-hidden="true" />
                <span className="truncate">
                  Dial 54 · {pickLang(lang, { es: 'Acceso directo', ca: 'Accés directe', en: 'Quick tune' })}
                  {dial54.quality ? ` · ${dial54.quality}` : ''}
                </span>
              </span>
              <span className="block text-sm sm:text-base font-display font-bold text-white truncate mt-0.5">
                {dial54.name}
              </span>
            </span>
            <span className="hidden sm:inline-flex items-center gap-1.5 h-9 px-3.5 rounded-xl bg-white text-zinc-950 group-hover:bg-zinc-200 text-xs font-bold shrink-0 transition-colors">
              <Play aria-hidden="true" className="w-3.5 h-3.5 fill-current" />
              <span>{pickLang(lang, { es: 'Ver directo', ca: 'Veure directe', en: 'Watch live' })}</span>
            </span>
            <span className="sm:hidden w-9 h-9 rounded-full bg-white text-zinc-950 flex items-center justify-center shrink-0">
              <Play aria-hidden="true" className="w-4 h-4 fill-current ml-0.5" />
            </span>
          </button>
        )}

        {/* 3. EN DIRECTO: TV & FÚTBOL */}
        {(recommendedTdtChannels.length > 0 || featuredFootballMatches.length > 0) && (
          <section className="min-w-0 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex min-w-0 items-center gap-2.5 sm:gap-3">
                <h2 className="font-display font-bold text-lg sm:text-2xl text-white tracking-tight whitespace-nowrap">
                  {pickLang(lang, {
                    es: 'En Directo',
                    ca: 'En Directe',
                    en: 'Live Now',
                  })}
                </h2>

                <div
                  role="tablist"
                  aria-label={pickLang(lang, { es: 'Tipo de directo', ca: 'Tipus de directe', en: 'Live type' })}
                  className="inline-flex items-center bg-[#0B0B10] border border-white/[0.08] rounded-lg p-0.5 shrink-0"
                >
                  <button
                    type="button"
                    role="tab"
                    aria-selected={liveSectionTab === 'tv'}
                    onClick={() => {
                      triggerHaptic('light');
                      setLiveSectionTab('tv');
                    }}
                    className={`min-h-7 sm:min-h-8 px-2.5 sm:px-3 rounded-md text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap ${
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
                    className={`min-h-7 sm:min-h-8 px-2.5 sm:px-3 rounded-md text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap ${
                      liveSectionTab === 'futbol'
                        ? 'bg-white text-zinc-950'
                        : 'text-zinc-400 hover:text-white'
                    }`}
                  >
                    <Trophy className="w-3.5 h-3.5 shrink-0" />
                    <span>{pickLang(lang, { es: 'Fútbol', ca: 'Futbol', en: 'Football' })}</span>
                  </button>
                </div>
              </div>

              <button
                type="button"
                onClick={(e) => handleWorldNavigate(liveSectionTab === 'tv' ? 'tv' : 'futbol', e)}
                onPointerEnter={() => onPreloadWorld?.(liveSectionTab === 'tv' ? 'tv' : 'futbol')}
                className="min-h-9 px-1.5 sm:px-2 rounded-lg text-xs font-medium text-zinc-400 hover:text-white inline-flex items-center gap-0.5 cursor-pointer transition-colors whitespace-nowrap shrink-0"
              >
                <span>{pickLang(lang, { es: 'Ver todos', ca: 'Veure tots', en: 'See all' })}</span>
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>

            {liveSectionTab === 'tv' && recommendedTdtChannels.length > 0 ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                {recommendedTdtChannels.slice(0, 8).map((ch) => (
                  <button
                    key={`home-ch-${ch.id}`}
                    type="button"
                    onClick={() => handlePlayChannelWithSync(ch)}
                    className="min-h-[68px] p-3 rounded-xl bg-[#09090b] hover:bg-[#111114] border border-white/[0.08] hover:border-white/25 text-left flex items-center gap-3 cursor-pointer active:scale-[0.98] transition-colors"
                  >
                    <ChannelLogoBadge channel={ch} size="md" />
                    <div className="min-w-0 flex-1">
                      <p className="font-display font-bold text-sm text-white truncate">
                        {ch.name}
                      </p>
                      <p className="text-xs text-zinc-400 truncate mt-0.5 tabular-nums">
                        {ch.network} · {ch.quality || 'HD'}
                      </p>
                    </div>
                    <Radio className="w-4 h-4 text-[#A78BFA] shrink-0" />
                  </button>
                ))}
              </div>
            ) : featuredFootballMatches.length > 0 ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                {featuredFootballMatches.slice(0, 6).map((match) => {
                  const isLive = Boolean(match.isLive || match.matchMeta?.statusState === 'live');
                  const homeTeam = match.matchMeta?.homeTeam || match.title.split(/\s+vs\s+/i)[0] || '';
                  const awayTeam = match.matchMeta?.awayTeam || match.title.split(/\s+vs\s+/i)[1] || '';
                  const scoreOrTime =
                    isLive &&
                    match.matchMeta?.homeScore !== undefined &&
                    match.matchMeta?.awayScore !== undefined
                      ? `${match.matchMeta.homeScore} – ${match.matchMeta.awayScore}`
                      : match.matchMeta?.kickoffTime || match.time || 'HOY';

                  return (
                    <button
                      key={`home-match-${match.id}`}
                      type="button"
                      onClick={() => {
                        triggerHaptic('medium');
                        onPlayMatch(match, 0);
                      }}
                      className="p-3.5 rounded-xl bg-[#0D0D12] hover:bg-[#14141C] border border-white/[0.08] hover:border-[#9146FF]/65 text-left flex flex-col gap-2 cursor-pointer active:scale-[0.98] transition-colors"
                    >
                      <div className="flex items-center justify-between gap-2 text-[11px]">
                        <span className="text-zinc-400 truncate">
                          {match.matchMeta?.leagueName || match.competition || 'Fútbol'}
                        </span>
                        <span className={`font-mono font-bold tabular-nums shrink-0 ${isLive ? 'text-[#A78BFA]' : 'text-zinc-300'}`}>
                          {isLive ? `EN VIVO · ${scoreOrTime}` : scoreOrTime}
                        </span>
                      </div>
                      <p className="font-display font-bold text-sm text-white truncate">
                        {homeTeam && awayTeam ? `${homeTeam} vs ${awayTeam}` : match.title}
                      </p>
                      <p className="text-xs text-zinc-400 truncate tabular-nums">
                        {(match.channels?.[0]?.label || 'Multi-señal HD')} · {match.channels.length} fuentes
                      </p>
                    </button>
                  );
                })}
              </div>
            ) : null}
          </section>
        )}

        {/* 4. CINE Y SERIES */}
        {(movies.length > 0 || series.length > 0) && (
          <section className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-3">
                <h2 className="font-display font-bold text-xl sm:text-2xl text-white tracking-tight">
                  {pickLang(lang, {
                    es: 'Cartelera y Series',
                    ca: 'Cartellera i Sèries',
                    en: 'Movies & Series',
                  })}
                </h2>

                <div
                  role="tablist"
                  aria-label={pickLang(lang, { es: 'Catálogo VOD', ca: 'Catàleg VOD', en: 'VOD Catalog' })}
                  className="inline-flex items-center bg-[#0D0D12] border border-white/[0.08] rounded-lg p-0.5"
                >
                  <button
                    type="button"
                    role="tab"
                    aria-selected={vodSectionTab === 'movies'}
                    onClick={() => {
                      triggerHaptic('light');
                      setVodSectionTab('movies');
                    }}
                    className={`min-h-8 px-3 rounded-md text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap ${
                      vodSectionTab === 'movies'
                        ? 'bg-[#9146FF] text-white'
                        : 'text-zinc-400 hover:text-white'
                    }`}
                  >
                    <Film className="w-3.5 h-3.5 shrink-0" />
                    <span>{pickLang(lang, { es: 'Películas', ca: 'Pel·lícules', en: 'Movies' })}</span>
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={vodSectionTab === 'series'}
                    onClick={() => {
                      triggerHaptic('light');
                      setVodSectionTab('series');
                    }}
                    className={`min-h-8 px-3 rounded-md text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap ${
                      vodSectionTab === 'series'
                        ? 'bg-[#9146FF] text-white'
                        : 'text-zinc-400 hover:text-white'
                    }`}
                  >
                    <span>Series</span>
                  </button>
                </div>
              </div>

              <button
                type="button"
                onClick={() => openCineSection(vodSectionTab)}
                onPointerEnter={() => onPreloadWorld?.('cine')}
                className="min-h-11 px-2 rounded-lg text-xs font-semibold text-zinc-400 hover:text-white inline-flex items-center gap-0.5 cursor-pointer transition-colors whitespace-nowrap shrink-0"
              >
                <span>{pickLang(lang, { es: 'Explorar catálogo', ca: 'Explorar catàleg', en: 'Browse catalog' })}</span>
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>

            {vodSectionTab === 'movies' ? (
              <div className="rtv-home-poster-rail scroll-snap-x flex flex-nowrap gap-3 overflow-x-auto no-scrollbar">
                {movies.slice(0, 14).map((mov, idx) => (
                  <CinePosterCard
                    key={`home-mov-${mov.id}`}
                    item={mov}
                    forcedKind="movie"
                    priority={idx === 0}
                    onSelect={onOpenMovieDetails}
                    className="rtv-home-poster-card scroll-snap-item shrink-0"
                  />
                ))}
              </div>
            ) : (
              <div className="rtv-home-poster-rail scroll-snap-x flex flex-nowrap gap-3 overflow-x-auto no-scrollbar">
                {series.slice(0, 14).map((ser, idx) => (
                  <CinePosterCard
                    key={`home-ser-${ser.id}`}
                    item={ser}
                    forcedKind="tv"
                    priority={idx === 0}
                    onSelect={onOpenSeriesPage}
                    className="rtv-home-poster-card scroll-snap-item shrink-0"
                  />
                ))}
              </div>
            )}
          </section>
        )}

        {/* 5. ACCESOS RÁPIDOS Y UTILIDADES (Servidores movidos fuera del escaparate principal) */}
        <div className="pt-4 border-t border-white/[0.08] flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={(e) => handleWorldNavigate('sala', e)}
              className="min-h-10 px-3.5 rounded-xl bg-[#0D0D12] hover:bg-[#14141C] border border-white/[0.08] text-xs font-semibold text-zinc-200 hover:text-white inline-flex items-center gap-2 cursor-pointer transition-colors whitespace-nowrap"
            >
              <Users className="w-3.5 h-3.5 text-[#A78BFA]" />
              <span>
                {sessionMode === 'party' && roomParticipantsCount > 1
                  ? `Sala (${roomParticipantsCount})`
                  : pickLang(lang, { es: 'Sala con Amigos', ca: 'Sala amb Amics', en: 'Watch Party' })}
              </span>
            </button>

            <button
              type="button"
              onClick={(e) => handleWorldNavigate('music', e)}
              onPointerEnter={() => onPreloadWorld?.('music')}
              className="min-h-10 px-3.5 rounded-xl bg-[#0D0D12] hover:bg-[#14141C] border border-white/[0.08] text-xs font-semibold text-zinc-200 hover:text-white inline-flex items-center gap-2 cursor-pointer transition-colors whitespace-nowrap"
            >
              <Music className="w-3.5 h-3.5 text-sky-400" />
              <span>Riffan Music</span>
            </button>

            <button
              type="button"
              onClick={(e) => handleWorldNavigate('server', e)}
              onPointerEnter={() => onPreloadWorld?.('server')}
              className="min-h-10 px-3.5 rounded-xl bg-[#0D0D12] hover:bg-[#14141C] border border-white/[0.08] text-xs font-semibold text-zinc-300 hover:text-white inline-flex items-center gap-2 cursor-pointer transition-colors whitespace-nowrap"
            >
              <Server className="w-3.5 h-3.5 text-emerald-400" />
              <span>{pickLang(lang, { es: 'Servidores y fuentes', ca: 'Servidors i fonts', en: 'Servers & sources' })}</span>
            </button>

            <button
              type="button"
              onClick={(e) => handleWorldNavigate('mas', e)}
              onPointerEnter={() => onPreloadWorld?.('mas')}
              className="min-h-10 px-3.5 rounded-xl bg-[#0D0D12] hover:bg-[#14141C] border border-white/[0.08] text-xs font-semibold text-zinc-200 hover:text-white inline-flex items-center gap-2 cursor-pointer transition-colors whitespace-nowrap"
            >
              <span>{pickLang(lang, { es: 'Más herramientas', ca: 'Més eines', en: 'More tools' })}</span>
            </button>
          </div>

          <button
            type="button"
            onClick={() => {
              triggerHaptic('light');
              onOpenSurpriseMe();
            }}
            className="min-h-10 px-4 rounded-xl bg-[#9146FF] hover:bg-[#7C3AED] text-xs font-bold text-white inline-flex items-center gap-2 cursor-pointer transition-colors whitespace-nowrap"
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>
              {pickLang(lang, {
                es: 'Sorpréndeme',
                ca: 'Sorprèn-me',
                en: 'Surprise me',
              })}
            </span>
          </button>
        </div>

        <footer
          data-testid="app-version-footer"
          className="pt-2 pb-3 flex flex-wrap items-center justify-center gap-2.5 text-[11px] font-mono tracking-wider text-zinc-400"
        >
          <span className="select-none">RiffanTV v{CLIENT_APP_VERSION}</span>
          <span aria-hidden="true" className="text-zinc-700 select-none">
            ·
          </span>
          <button
            type="button"
            data-testid="footer-design-system-btn"
            onClick={() => {
              triggerHaptic('light');
              if (onOpenDesignSystem) {
                onOpenDesignSystem();
              } else {
                useAppStore.getState().setShowDesignSystem(true);
              }
            }}
            className="min-h-8 px-2.5 py-1 rounded-[var(--radius-sm)] bg-white/[0.04] hover:bg-[#9146FF]/20 border border-white/[0.08] hover:border-[#9146FF]/50 text-[11px] font-mono font-semibold text-zinc-300 hover:text-white inline-flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap"
          >
            <Sparkles className="w-3 h-3 text-[#A78BFA]" />
            <span>Design System</span>
          </button>
        </footer>
      </div>
    </div>
  );
};
