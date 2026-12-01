import React, { useEffect, useMemo, useState } from 'react';
import { motion } from 'motion/react';
import { ChevronRight, Landmark, Mic, Radio, Scale, Trophy, Users } from 'lucide-react';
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
import { triggerHaptic } from '../utils/haptics';
import { PosterImage } from './ui/PosterImage';
import { HomeHeroSpotlight } from './home/HomeHeroSpotlight';
import { CinePosterCard } from './catalog/CinePosterCard';
import { ChannelLogoBadge, getChannelRegionMeta } from './ui/ChannelLogoBadge';
import { ServersPortalHub } from './providers/ServersPortalHub';
import { BarcaMadridDirectBanner } from './home/BarcaMadridDirectBanner';
import {
  getBarcaMadridHomeMatches,
  hasPendingBarcaMadridMatchToday,
} from './home/barcaMadridHomeHelper';
import {
  RiffanChevronRightIcon,
  RiffanPlayIcon,
  RiffanSurpriseIcon,
} from './ui/RiffanIcons';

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
}

const CLIPBOX_NETWORKS: Array<{ id: string; label: string; badge: string; accent: string }> = [
  { id: 'netflix', label: 'Netflix', badge: 'N', accent: 'text-[#E50914]' },
  { id: 'apple', label: 'Apple TV+', badge: 'tv+', accent: 'text-white' },
  { id: 'prime', label: 'Prime Video', badge: 'prime', accent: 'text-sky-400' },
  { id: 'hbomax', label: 'HBO Max', badge: 'HBO', accent: 'text-zinc-100' },
  { id: 'disney', label: 'Disney+', badge: 'D+', accent: 'text-cyan-300' },
  { id: 'movistar', label: 'Movistar+', badge: 'M+', accent: 'text-emerald-400' },
];

const CLIPBOX_STUDIOS: Array<{ id: string; label: string; query: string }> = [
  { id: 'marvel', label: 'MARVEL', query: 'Marvel' },
  { id: 'disney', label: 'Disney', query: 'Disney' },
  { id: 'pixar', label: 'PIXAR', query: 'Pixar' },
  { id: 'warner', label: 'Warner Bros.', query: 'Warner' },
  { id: 'universal', label: 'Universal', query: 'Universal' },
  { id: 'a24', label: 'A24', query: 'A24' },
];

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
  onOpenVoiceAssistant,
  sessionMode = 'party',
}) => {
  const [surprisePulse, setSurprisePulse] = useState(false);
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

  const handleCardClick = (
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

  const recommendedTdtChannels = useMemo(() => {
    if (lang !== 'zh' || tdtChannels.length === 0) return tdtChannels;
    return [...tdtChannels].sort((a, b) => {
      const ra = getChannelRegionMeta(a).region;
      const rb = getChannelRegionMeta(b).region;
      const rank = (region: string) => (region === 'cn' ? 0 : region === 'hk_tw' ? 1 : 2);
      return rank(ra) - rank(rb);
    });
  }, [lang, tdtChannels]);

  const featuredFootballMatches = useMemo(() => {
    const clean = liveMatches.filter((m) => !m.is247Channel && Array.isArray(m.channels) && m.channels.length > 0);
    return [...clean].sort((a, b) => {
      const liveA = a.isLive || a.matchMeta?.statusState === 'live' ? 0 : 1;
      const liveB = b.isLive || b.matchMeta?.statusState === 'live' ? 0 : 1;
      return liveA - liveB;
    });
  }, [liveMatches]);

  const openCineSection = (opts: { tab: 'movies' | 'series'; provider?: string; search?: string }) => {
    const store = useAppStore.getState();
    store.setCineTab(opts.tab);
    store.setCineProvider(opts.provider || 'all');
    store.setWorldSearchQuery('cine', opts.search || '');
    onSelectWorld('cine');
  };

  return (
    <div className="relative w-full bg-[#000000] nc-aurora-ambient overflow-x-clip">
      <div className="w-full max-w-6xl mx-auto px-3 sm:px-6 pt-3 sm:pt-4 pb-10 space-y-6">
        {/* 1. CLIPBOX FULL-BLEED HERO CAROUSEL */}
        <HomeHeroSpotlight
          lang={lang}
          movies={movies}
          series={series}
          liveMatches={liveMatches}
          onPlayMovie={(m) => onOpenMovieDetails(m)}
          onOpenSeries={(s) => onOpenSeriesPage(s)}
          onPlayMatch={(m) => onPlayMatch(m, 0)}
        />

        {/* CONDITIONAL DIRECT MATCH BANNER */}
        <BarcaMadridDirectBanner
          lang={lang}
          matches={directBarcaMadridMatches}
          nowMs={nowMs}
          loadingItemId={loadingItemId}
          onPlayMatch={onPlayMatch}
        />

        {/* 2. SEGUIR VIENDO */}
        {watchHistory.length > 0 && (
          <section className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-display font-bold text-base sm:text-lg text-white tracking-tight">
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
                className="min-h-10 px-2 rounded-xl text-xs font-semibold text-zinc-400 hover:text-white inline-flex items-center gap-0.5 cursor-pointer transition-colors whitespace-nowrap shrink-0"
              >
                <span>{pickLang(lang, { es: 'Todos', ca: 'Tots', en: 'All' })}</span>
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>

            <div className="scroll-snap-x flex gap-3 overflow-x-auto pb-1 no-scrollbar">
              {watchHistory.slice(0, 12).map((item) => {
                const pct =
                  item.durationSec && item.durationSec > 0 && item.resumeTimeSec
                    ? Math.min(96, Math.max(8, Math.round((item.resumeTimeSec / item.durationSec) * 100)))
                    : 24;
                const epBadge =
                  item.mediaType === 'tv' && item.season && item.episode
                    ? `T${item.season}·E${item.episode}`
                    : null;
                const minsLeft =
                  item.durationSec &&
                  item.resumeTimeSec &&
                  item.durationSec > item.resumeTimeSec
                    ? Math.max(1, Math.round((item.durationSec - item.resumeTimeSec) / 60))
                    : null;

                return (
                  <button
                    key={`${item.id}-${item.watchedAt}`}
                    type="button"
                    onClick={() => {
                      triggerHaptic('light');
                      onResumeHistoryItem(item);
                    }}
                    className="scroll-snap-item w-[172px] sm:w-[196px] shrink-0 rounded-xl bg-[#0D0D12] border border-white/[0.08] hover:border-[#9146FF]/70 overflow-hidden text-left group active:scale-95 transition-all cursor-pointer"
                  >
                    <div className="relative aspect-video w-full bg-[#000000]">
                      <PosterImage
                        src={item.backdrop || item.poster}
                        alt={item.title}
                        aspect="video"
                        priority
                        fallbackTitle={item.title}
                        imgClassName="sm:group-hover:scale-105 transition-transform duration-300"
                      />
                      <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/20 to-transparent" />
                      <span className="absolute inset-0 flex items-center justify-center">
                        <span className="w-9 h-9 rounded-full bg-black/70 backdrop-blur-md border border-white/25 flex items-center justify-center text-white group-hover:bg-[#9146FF] group-hover:border-[#9146FF] transition-colors">
                          <RiffanPlayIcon size={16} tone="current" animate="hover" />
                        </span>
                      </span>
                      {epBadge && (
                        <span className="absolute top-1.5 left-1.5 px-1.5 py-0.5 rounded bg-black/80 text-[10px] font-bold text-white tabular-nums">
                          {epBadge}
                        </span>
                      )}
                      {minsLeft !== null && (
                        <span className="absolute top-1.5 right-1.5 px-1.5 py-0.5 rounded bg-black/80 text-[10px] font-semibold text-zinc-200 tabular-nums">
                          ~{minsLeft}m
                        </span>
                      )}
                      <div className="absolute inset-x-0 bottom-0 h-[3px] bg-white/20">
                        <div className="h-full bg-[#9146FF]" style={{ width: `${pct}%` }} />
                      </div>
                    </div>
                    <div className="p-2.5">
                      <p className="text-xs font-semibold text-white truncate">{item.title}</p>
                      <p className="text-[11px] text-zinc-400 truncate mt-0.5">
                        {item.subtitle || (item.year ? String(item.year) : '')}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          </section>
        )}

        {/* 3. RECOMENDADO PARA TI (MOVIES) */}
        {movies.length > 0 && (
          <section className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-display font-bold text-base sm:text-lg text-white tracking-tight">
                {pickLang(lang, {
                  es: 'Recomendado para ti',
                  ca: 'Recomanat per a tu',
                  en: 'Recommended for you',
                })}
              </h2>
              <button
                type="button"
                onClick={() => openCineSection({ tab: 'movies' })}
                className="min-h-10 px-2 rounded-xl text-xs font-semibold text-zinc-400 hover:text-white inline-flex items-center gap-0.5 cursor-pointer transition-colors whitespace-nowrap shrink-0"
              >
                <span>{pickLang(lang, { es: 'Todos', ca: 'Tots', en: 'All' })}</span>
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
            <div className="streamvid-rail no-scrollbar">
              {movies.slice(0, 16).map((mov, idx) => (
                <CinePosterCard
                  key={`home-mov-${mov.id}`}
                  item={mov}
                  forcedKind="movie"
                  priority={idx < 8}
                  onSelect={onOpenMovieDetails}
                  className="scroll-snap-item w-[124px] sm:w-[146px] shrink-0"
                />
              ))}
            </div>
          </section>
        )}

        {/* 4. TV EN VIVO */}
        {recommendedTdtChannels.length > 0 && (
          <section className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-display font-bold text-base sm:text-lg text-white tracking-tight">
                {pickLang(lang, {
                  es: 'TV en Vivo',
                  ca: 'TV en Directe',
                  en: 'Live TV',
                })}
              </h2>
              <button
                type="button"
                onClick={(e) => handleCardClick('tv', e)}
                onPointerEnter={() => onPreloadWorld?.('tv')}
                className="min-h-10 px-2 rounded-xl text-xs font-semibold text-zinc-400 hover:text-white inline-flex items-center gap-0.5 cursor-pointer transition-colors whitespace-nowrap shrink-0"
              >
                <span>{pickLang(lang, { es: 'Todos', ca: 'Tots', en: 'All' })}</span>
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
            <div className="streamvid-rail no-scrollbar">
              {recommendedTdtChannels.slice(0, 14).map((ch) => (
                <button
                  key={`home-ch-${ch.id}`}
                  type="button"
                  onClick={() => {
                    triggerHaptic('medium');
                    onPlayChannel(ch);
                  }}
                  className="scroll-snap-item w-[200px] sm:w-[228px] p-3 rounded-xl bg-[#0D0D12] border border-white/[0.08] hover:border-[#9146FF]/70 text-left flex items-center gap-3 shrink-0 cursor-pointer active:scale-[0.98] transition-all"
                >
                  <ChannelLogoBadge channel={ch} size="md" />
                  <div className="min-w-0 flex-1">
                    <p className="font-display font-bold text-xs sm:text-[13px] text-white truncate">
                      {ch.name}
                    </p>
                    <p className="text-[11px] text-zinc-400 truncate mt-0.5">{ch.network}</p>
                    <p className="text-[10px] font-mono text-[#A78BFA] tabular-nums mt-0.5 inline-flex items-center gap-1">
                      <Radio className="w-2.5 h-2.5 shrink-0" />
                      <span>{ch.quality || 'HD'} · EN VIVO</span>
                    </p>
                  </div>
                </button>
              ))}
            </div>
          </section>
        )}

        {/* 5. FÚTBOL EN DIRECTO */}
        {featuredFootballMatches.length > 0 && (
          <section className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-display font-bold text-base sm:text-lg text-white tracking-tight">
                {pickLang(lang, {
                  es: 'Fútbol en Directo',
                  ca: 'Futbol en Directe',
                  en: 'Live Football',
                })}
              </h2>
              <button
                type="button"
                onClick={(e) => handleCardClick('futbol', e)}
                onPointerEnter={() => onPreloadWorld?.('futbol')}
                className="min-h-10 px-2 rounded-xl text-xs font-semibold text-zinc-400 hover:text-white inline-flex items-center gap-0.5 cursor-pointer transition-colors whitespace-nowrap shrink-0"
              >
                <span>{pickLang(lang, { es: 'Todos', ca: 'Tots', en: 'All' })}</span>
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
            <div className="streamvid-rail no-scrollbar">
              {featuredFootballMatches.slice(0, 12).map((match) => {
                const isLive = Boolean(match.isLive || match.matchMeta?.statusState === 'live');
                const homeTeam = match.matchMeta?.homeTeam || match.title.split(/\s+vs\s+/i)[0] || '';
                const awayTeam = match.matchMeta?.awayTeam || match.title.split(/\s+vs\s+/i)[1] || '';
                const score =
                  isLive &&
                  match.matchMeta?.homeScore !== undefined &&
                  match.matchMeta?.awayScore !== undefined
                    ? `${match.matchMeta.homeScore}-${match.matchMeta.awayScore}`
                    : match.matchMeta?.kickoffTime || match.time || 'HOY';
                return (
                  <button
                    key={`home-match-${match.id}`}
                    type="button"
                    onClick={() => {
                      triggerHaptic('medium');
                      onPlayMatch(match, 0);
                    }}
                    className="scroll-snap-item w-[228px] sm:w-[252px] p-3 rounded-xl bg-[#0D0D12] border border-white/[0.08] hover:border-[#9146FF]/70 text-left flex flex-col gap-2 shrink-0 cursor-pointer active:scale-[0.98] transition-all"
                  >
                    <div className="flex items-center justify-between gap-2 text-[10px] font-mono">
                      <span className="text-zinc-400 truncate">
                        {match.matchMeta?.leagueName || match.competition || 'Fútbol'}
                      </span>
                      <span className={`font-bold shrink-0 ${isLive ? 'text-[#A78BFA]' : 'text-zinc-300'}`}>
                        {isLive ? '● EN VIVO' : score}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <div className="min-w-0 flex-1 space-y-1">
                        <p className="text-xs font-bold text-white truncate">{homeTeam || match.title}</p>
                        {awayTeam && (
                          <p className="text-xs font-bold text-zinc-300 truncate">{awayTeam}</p>
                        )}
                      </div>
                      <span className="px-2 py-1 rounded-lg bg-white/[0.07] font-mono text-xs font-extrabold text-white tabular-nums shrink-0">
                        {score}
                      </span>
                    </div>
                    <div className="flex items-center justify-between text-[10px] text-zinc-400">
                      <span className="truncate">{match.channels?.[0]?.label || 'Multi-señal HD'}</span>
                      <span className="font-mono tabular-nums shrink-0">{match.channels.length} fuentes</span>
                    </div>
                  </button>
                );
              })}
            </div>
          </section>
        )}

        {/* 6. CADENAS */}
        <section className="space-y-3">
          <h2 className="font-display font-bold text-base sm:text-lg text-white tracking-tight">
            {pickLang(lang, { es: 'Cadenas', ca: 'Cadenes', en: 'Networks' })}
          </h2>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
            {CLIPBOX_NETWORKS.map((net) => (
              <button
                key={net.id}
                type="button"
                onClick={() => openCineSection({ tab: 'series', provider: net.id })}
                className="min-h-[64px] px-3 py-2.5 rounded-xl bg-[#0D0D12] hover:bg-[#14141B] border border-white/[0.08] hover:border-[#9146FF]/60 flex flex-col items-center justify-center gap-1 cursor-pointer active:scale-[0.98] transition-all"
              >
                <span className={`font-display font-black text-lg tracking-tight leading-none ${net.accent}`}>
                  {net.badge}
                </span>
                <span className="text-[11px] font-semibold text-zinc-300">{net.label}</span>
              </button>
            ))}
          </div>
        </section>

        {/* 7. ESTUDIOS */}
        <section className="space-y-3">
          <h2 className="font-display font-bold text-base sm:text-lg text-white tracking-tight">
            {pickLang(lang, { es: 'Estudios', ca: 'Estudis', en: 'Studios' })}
          </h2>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
            {CLIPBOX_STUDIOS.map((st) => (
              <button
                key={st.id}
                type="button"
                onClick={() => openCineSection({ tab: 'movies', search: st.query })}
                className="min-h-[58px] px-3 py-2.5 rounded-xl bg-[#0D0D12] hover:bg-[#14141B] border border-white/[0.08] hover:border-[#9146FF]/60 flex items-center justify-center text-center cursor-pointer active:scale-[0.98] transition-all"
              >
                <span className="font-display font-black text-xs sm:text-sm tracking-wide text-white">
                  {st.label}
                </span>
              </button>
            ))}
          </div>
        </section>

        {/* 8. TENDENCIAS (SERIES) */}
        {series.length > 0 && (
          <section className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-display font-bold text-base sm:text-lg text-white tracking-tight">
                {pickLang(lang, {
                  es: 'Tendencias',
                  ca: 'Tendències',
                  en: 'Trending',
                })}
              </h2>
              <button
                type="button"
                onClick={() => openCineSection({ tab: 'series' })}
                className="min-h-10 px-2 rounded-xl text-xs font-semibold text-zinc-400 hover:text-white inline-flex items-center gap-0.5 cursor-pointer transition-colors whitespace-nowrap shrink-0"
              >
                <span>{pickLang(lang, { es: 'Todos', ca: 'Tots', en: 'All' })}</span>
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
            <div className="streamvid-rail no-scrollbar">
              {series.slice(0, 16).map((ser, idx) => (
                <CinePosterCard
                  key={`home-ser-${ser.id}`}
                  item={ser}
                  forcedKind="tv"
                  priority={idx < 6}
                  onSelect={onOpenSeriesPage}
                  className="scroll-snap-item w-[124px] sm:w-[146px] shrink-0"
                />
              ))}
            </div>
          </section>
        )}

        {/* 9. SERVIDORES VIP · CATÁLOGO TOTAL */}
        <ServersPortalHub
          lang={lang}
          onPreloadServer={() => onPreloadWorld?.('server')}
          onSelectServer={(serverId, originRect) => {
            if (onOpenServerPortal) {
              onOpenServerPortal(serverId, originRect);
            } else {
              onSelectWorld('server', originRect);
            }
          }}
        />

        {/* 10. COMPACT ACCESS STRIP: ESPECIAL 29N · SALA · VOZ · SORPRÉNDEME */}
        <section className="space-y-2.5 pt-1">
          <div className="rounded-xl bg-[#0D0D12] border border-white/[0.08] p-3 flex flex-wrap items-center justify-between gap-3">
            <button
              type="button"
              onClick={(e) => {
                useAppStore.getState().setEleccionesTab('escrutinio');
                handleCardClick('elecciones29n', e);
              }}
              onPointerEnter={() => onPreloadWorld?.('elecciones29n')}
              className="flex items-center gap-3 min-w-0 flex-1 text-left cursor-pointer group"
            >
              <span className="w-10 h-10 rounded-xl bg-[#9146FF]/15 border border-[#9146FF]/35 flex items-center justify-center text-[#A78BFA] shrink-0">
                <Landmark className="w-4 h-4" />
              </span>
              <div className="min-w-0">
                <p className="text-[10px] font-mono font-bold text-[#A78BFA]">ESPECIAL 29N</p>
                <p className="font-display font-bold text-xs sm:text-sm text-white truncate group-hover:text-[#A78BFA] transition-colors">
                  Escrutinio en Directo y Pactómetro
                </p>
              </div>
            </button>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={(e) => {
                  useAppStore.getState().setEleccionesTab('pactometro');
                  handleCardClick('elecciones29n', e);
                }}
                className="min-h-10 px-3 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-black text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap"
              >
                <Scale className="w-3.5 h-3.5" />
                <span>Pactómetro</span>
              </button>
              <button
                type="button"
                onClick={(e) => handleCardClick('sala', e)}
                className="min-h-10 px-3 rounded-xl bg-white/[0.08] hover:bg-white/[0.14] border border-white/[0.08] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap"
              >
                <Users className="w-3.5 h-3.5 text-[#A78BFA]" />
                <span>
                  {sessionMode === 'party' && roomParticipantsCount > 1
                    ? `Sala (${roomParticipantsCount})`
                    : 'Sala'}
                </span>
              </button>
              <button
                type="button"
                onClick={(e) => handleCardClick('champions', e)}
                className="min-h-10 px-3 rounded-xl bg-white/[0.08] hover:bg-white/[0.14] border border-white/[0.08] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap"
              >
                <Trophy className="w-3.5 h-3.5 text-amber-400" />
                <span>Champions</span>
              </button>
              {onOpenVoiceAssistant && (
                <button
                  type="button"
                  onClick={() => {
                    triggerHaptic('medium');
                    onOpenVoiceAssistant();
                  }}
                  aria-label={pickLang(lang, { es: 'Asistente de voz', ca: 'Assistent de veu', en: 'Voice assistant' })}
                  className="min-h-10 px-3 rounded-xl bg-white/[0.08] hover:bg-white/[0.14] border border-white/[0.08] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap"
                >
                  <Mic className="w-3.5 h-3.5 text-[#A78BFA]" />
                  <span>Voz</span>
                </button>
              )}
            </div>
          </div>

          <motion.button
            type="button"
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.14 }}
            whileTap={{ scale: 0.96 }}
            onClick={() => {
              triggerHaptic('light');
              setSurprisePulse(true);
              window.setTimeout(() => {
                setSurprisePulse(false);
                onOpenSurpriseMe();
              }, 160);
            }}
            className="w-full min-h-12 px-4 py-3 rounded-xl bg-[#0D0D12] hover:bg-[#14141B] border border-white/[0.08] hover:border-[#9146FF]/55 flex items-center justify-between gap-3 text-left cursor-pointer active:scale-95 transition-all duration-200 group"
          >
            <div className="flex items-center gap-3 min-w-0">
              <motion.div
                animate={surprisePulse ? { rotate: 360, scale: 1.15 } : { rotate: 0, scale: 1 }}
                transition={{ duration: 0.22 }}
                className="w-9 h-9 rounded-xl bg-[#9146FF]/15 text-[#A78BFA] border border-[#9146FF]/30 flex items-center justify-center shrink-0"
              >
                <RiffanSurpriseIcon size={16} animate="always" />
              </motion.div>
              <div className="min-w-0">
                <span className="font-display font-semibold text-xs sm:text-sm text-white">
                  {pickLang(lang, {
                    es: 'Sorpréndeme',
                    ca: 'Sorprèn-me',
                    en: 'Surprise me',
                    zh: '随机推荐',
                  })}
                </span>
                <span className="text-xs text-zinc-400 ml-1.5">
                  ·{' '}
                  {pickLang(lang, {
                    es: 'Elige algo al azar',
                    ca: "Tria alguna cosa a l'atzar",
                    en: 'Pick something at random',
                    zh: '随机选一部播放',
                  })}
                </span>
              </div>
            </div>
            <RiffanChevronRightIcon size={16} animate="hover" className="shrink-0" />
          </motion.button>
        </section>
      </div>
    </div>
  );
};
