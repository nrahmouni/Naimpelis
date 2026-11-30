import React, { useEffect, useMemo, useRef, useState } from 'react';
import { motion } from 'motion/react';
import { Check, Mic, Pencil } from 'lucide-react';
import type {
  AppLanguage,
  CatalogMovie,
  SpanishTdtChannel,
  SportsMatch,
  WatchHistoryItem,
} from '../types';
import type { PrimaryWorldId } from '../store/useAppStore';
import { useAppStore } from '../store/useAppStore';
import { useFeatureFlag } from '../hooks/useFeatureFlag';
import { useHomeLenisScroll } from '../hooks/useHomeLenisScroll';
import { pickLang } from '../utils/i18n';
import { triggerHaptic } from '../utils/haptics';
import { generateRandomGuestName } from '../utils/storage';
import { useBackInterceptor } from '../lib/backInterceptor';
import { PosterImage } from './ui/PosterImage';
import { MagneticTiltCard } from './ui/MagneticTiltCard';
import { VirtualizedRail } from './ui/VirtualizedRail';
import { UniversalHomeSearch } from './home/UniversalHomeSearch';
import { EntryHomeBentoGrid } from './home/EntryHomeBentoGrid';
import { HomeHeroSpotlight } from './home/HomeHeroSpotlight';
import { CinePosterCard } from './catalog/CinePosterCard';
import { ChannelLogoBadge, getChannelRegionMeta } from './ui/ChannelLogoBadge';
import { ServersPortalHub } from './providers/ServersPortalHub';
import { BarcaMadridDirectBanner } from './home/BarcaMadridDirectBanner';
import {
  cancelFocusDwellPrewarm,
  scheduleFocusDwellPrewarm,
} from '../utils/predictivePrefetch';
import {
  getBarcaMadridHomeMatches,
  hasPendingBarcaMadridMatchToday,
} from './home/barcaMadridHomeHelper';
import {
  RiffanChevronRightIcon,
  RiffanClockIcon,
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
  scrollContainerRef?: React.RefObject<HTMLDivElement | null>;
  isVideoPlayerOpen?: boolean;
}

export const EntryHomeScreen: React.FC<EntryHomeScreenProps> = ({
  lang,
  displayName,
  isGuestName,
  onUpdateDisplayName,
  watchHistory,
  onResumeHistoryItem,
  onOpenContinueWatchingAll,
  onOpenSurpriseMe,
  onSelectWorld,
  onOpenServerPortal,
  onPreloadWorld,
  lastUsedWorld,
  liveMatchesCount,
  roomParticipantsCount,
  movies = [],
  series = [],
  tdtChannels = [],
  liveMatches = [],
  suppressSearchOverlay = false,
  onOpenMovieDetails = () => {},
  onOpenSeriesPage = () => {},
  onPlayChannel = () => {},
  onPlayCustomUrl,
  onPlayMatch = () => {},
  loadingItemId = null,
  onSelectGame = () => {},
  onOpenVoiceAssistant,
  sessionMode = 'party',
  scrollContainerRef,
  isVideoPlayerOpen = false,
}) => {
  const [editingName, setEditingName] = useState(false);
  const [nameDraft, setNameDraft] = useState(displayName);
  const [surprisePulse, setSurprisePulse] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const homeContentRef = useRef<HTMLDivElement | null>(null);
  const scrollStateRef = useHomeLenisScroll({
    scrollContainerRef,
    contentRef: homeContentRef,
    disabled: isVideoPlayerOpen,
  });
  const [uiManifest, setUiManifest] = useState<{
    tier: 'full' | 'lite';
    cardSize: 'compact' | 'standard' | 'tv-large';
    sections?: Array<{ id: string; cardWidthPx: number; itemLimit: number }>;
  } | null>(null);
  const useV2Home = useFeatureFlag('v2_home', true);
  const useV2CommandPalette = useFeatureFlag('v2_command_palette', true);
  const setShowCommandSearch = useAppStore((s) => s.setShowCommandSearch);

  // Server-Driven UI manifest: adjusts layout sizing & lite/full performance tier per device
  useEffect(() => {
    let cancelled = false;
    fetch('/api/ui/home-manifest')
      .then((r) => (r.ok ? r.json() : null))
      .then((manifest) => {
        if (cancelled || !manifest) return;
        setUiManifest(manifest);
        if (typeof document !== 'undefined') {
          document.body.classList.toggle('rtv-perf-lite', manifest.tier === 'lite');
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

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

  const directBarcaMadridLiveCount = useMemo(
    () =>
      directBarcaMadridMatches.filter(
        (m) => m.isLive || m.matchMeta?.statusState === 'live'
      ).length,
    [directBarcaMadridMatches]
  );

  useBackInterceptor(
    editingName,
    'entry-edit-name',
    () => {
      setNameDraft(displayName);
      setEditingName(false);
    },
    { priority: 7 }
  );

  const handleSaveName = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const cleaned = nameDraft.trim();
    if (cleaned.length >= 2) {
      triggerHaptic('light');
      onUpdateDisplayName(cleaned);
    } else if (cleaned.length === 0) {
      triggerHaptic('light');
      const fallbackNick = generateRandomGuestName(displayName);
      setNameDraft(fallbackNick);
      onUpdateDisplayName(fallbackNick);
    } else {
      setNameDraft(displayName);
    }
    setEditingName(false);
  };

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

  const heroPosters = useMemo(
    () => movies.filter((m) => Boolean(m.poster)).slice(0, 4),
    [movies]
  );

  const recommendedTdtChannels = useMemo(() => {
    if (lang !== 'zh' || tdtChannels.length === 0) return tdtChannels;
    return [...tdtChannels].sort((a, b) => {
      const ra = getChannelRegionMeta(a).region;
      const rb = getChannelRegionMeta(b).region;
      const rank = (region: string) => (region === 'cn' ? 0 : region === 'hk_tw' ? 1 : 2);
      return rank(ra) - rank(rb);
    });
  }, [lang, tdtChannels]);

  const featuredChannels = useMemo(
    () =>
      recommendedTdtChannels.length > 0
        ? recommendedTdtChannels.slice(0, 6).map((ch) => ({
            id: ch.id,
            mark: ch.shortMark || ch.name.slice(0, 3),
            tone: ch.brandTone || '#38BDF8',
          }))
        : [
            { id: 'la1', mark: '1', tone: '#0284C7' },
            { id: 'a3', mark: 'A3', tone: '#EA580C' },
            { id: 't5', mark: '5', tone: '#2563EB' },
            { id: 'mov', mark: 'M+', tone: '#10B981' },
          ],
    [recommendedTdtChannels]
  );

  const featuredLiveMatch = useMemo(() => {
    const liveOne =
      directBarcaMadridMatches.find((m) => m.isLive || m.matchMeta?.statusState === 'live') ||
      directBarcaMadridMatches[0];
    if (!liveOne) return null;
    const meta = liveOne.matchMeta;
    if (meta?.homeShort && meta?.awayShort) {
      const hasScore =
        meta.homeScore !== undefined &&
        meta.awayScore !== undefined &&
        /^\d+$/.test(String(meta.homeScore).trim()) &&
        /^\d+$/.test(String(meta.awayScore).trim());
      if ((liveOne.isLive || meta.statusState === 'live') && hasScore) {
        return `${meta.homeShort} ${meta.homeScore} - ${meta.awayScore} ${meta.awayShort}`;
      }
      return `${meta.homeShort} vs ${meta.awayShort}`;
    }
    return liveOne.title;
  }, [directBarcaMadridMatches]);

  const greetingWord = pickLang(lang, { es: 'Hola', ca: 'Hola', en: 'Hi', zh: '你好', rif: 'Azul' });

  return (
    <div ref={homeContentRef} className="relative w-full bg-[#000000] overflow-x-clip">
      <div
        className={
          useV2Home
            ? 'w-full max-w-screen-2xl mx-auto px-4 sm:px-6 lg:px-10 pt-4 sm:pt-6 pb-16 space-y-7 @container'
            : 'w-full max-w-6xl mx-auto px-4 sm:px-6 pt-3 sm:pt-5 pb-16 space-y-6 @container'
        }
      >
        {/* 1. COMPACT GREETING & INLINE VOICE / SEARCH BAR */}
        <section className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center justify-between gap-3 min-w-0">
            <div className="min-w-0">
              {editingName ? (
                <form onSubmit={handleSaveName} className="flex items-center gap-2 max-w-sm">
                  <input
                    type="text"
                    value={nameDraft}
                    onChange={(e) => setNameDraft(e.target.value)}
                    maxLength={24}
                    autoFocus
                    aria-label={pickLang(lang, {
                      es: 'Tu nombre',
                      ca: 'El teu nom',
                      en: 'Your name',
                    })}
                    className="flex-1 min-h-10 px-3.5 rounded-full bg-white/[0.06] border border-white/25 text-base font-display font-bold text-white focus:outline-none"
                  />
                  <button
                    type="submit"
                    className="min-h-11 min-w-11 px-3 rounded-full rtv-cta-primary font-bold flex items-center justify-center cursor-pointer active:scale-95 transition-all"
                    aria-label={pickLang(lang, { es: 'Guardar', ca: 'Desar', en: 'Save' })}
                  >
                    <Check className="w-4 h-4" />
                  </button>
                </form>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    triggerHaptic('light');
                    setNameDraft(displayName);
                    setEditingName(true);
                  }}
                  className="group inline-flex items-center gap-2 text-left cursor-pointer rounded-xl focus:outline-none active:scale-95 transition-transform"
                  title={pickLang(lang, {
                    es: isGuestName ? 'Toca para cambiar tu nombre' : 'Editar apodo',
                    ca: isGuestName ? 'Toca per canviar el teu nom' : 'Editar sobrenom',
                    en: isGuestName ? 'Tap to change your name' : 'Edit nickname',
                  })}
                >
                  <h1 className="font-display font-bold text-[1.35rem] sm:text-[1.75rem] leading-tight tracking-tight text-white">
                    {greetingWord}, {displayName}
                  </h1>
                  <Pencil className="w-3.5 h-3.5 text-zinc-500 group-hover:text-zinc-200 transition-colors shrink-0" />
                </button>
              )}
            </div>

            {onOpenVoiceAssistant && (
              <button
                type="button"
                onClick={() => {
                  triggerHaptic('medium');
                  onOpenVoiceAssistant();
                }}
                aria-label={pickLang(lang, {
                  es: 'Asistente de voz',
                  ca: 'Assistent de veu',
                  en: 'Voice Assistant',
                  zh: '语音助手',
                })}
                title={pickLang(lang, {
                  es: 'Asistente de voz',
                  ca: 'Assistent de veu',
                  en: 'Voice assistant',
                })}
                className="sm:hidden min-w-11 min-h-11 rounded-full bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.08] text-zinc-200 hover:text-white flex items-center justify-center shrink-0 cursor-pointer active:scale-95 transition-all"
              >
                <Mic className="w-4 h-4" />
              </button>
            )}
          </div>

          <div
            aria-label={pickLang(lang, {
              es: 'Buscador universal',
              ca: 'Cercador universal',
              en: 'Universal search',
            })}
            className="flex items-center gap-2 w-full sm:max-w-md"
          >
            <div className="flex-1 min-w-0">
              <UniversalHomeSearch
                lang={lang}
                movies={movies}
                series={series}
                tdtChannels={tdtChannels}
                liveMatches={liveMatches}
                suppressOverlay={suppressSearchOverlay}
                onOpenMovieDetails={onOpenMovieDetails}
                onOpenSeriesPage={onOpenSeriesPage}
                onPlayChannel={onPlayChannel}
                onPlayMatch={onPlayMatch}
                onSelectGame={onSelectGame}
                onOpenMusicWorld={() => onSelectWorld('music')}
              />
            </div>

            {useV2Home && useV2CommandPalette && (
              <button
                type="button"
                onClick={() => {
                  triggerHaptic('light');
                  setShowCommandSearch(true);
                }}
                aria-label={pickLang(lang, {
                  es: 'Paleta de comandos',
                  ca: 'Paleta de comandes',
                  en: 'Command palette',
                })}
                title="⌘K / Ctrl+K"
                className="hidden lg:inline-flex items-center gap-1.5 min-h-11 px-3 rounded-full bg-white/[0.04] hover:bg-white/[0.09] border border-[var(--border-subtle)] text-xs font-medium text-[var(--text-secondary)] hover:text-white cursor-pointer transition-colors shrink-0"
              >
                <kbd className="font-mono text-[11px] text-[var(--text-muted)]">⌘K</kbd>
              </button>
            )}

            {onOpenVoiceAssistant && (
              <button
                type="button"
                onClick={() => {
                  triggerHaptic('medium');
                  onOpenVoiceAssistant();
                }}
                aria-label={pickLang(lang, {
                  es: 'Asistente de voz',
                  ca: 'Assistent de veu',
                  en: 'Voice Assistant',
                  zh: '语音助手',
                })}
                className="hidden sm:flex w-11 h-11 rounded-full bg-white/[0.05] hover:bg-white/[0.1] border border-white/[0.08] text-zinc-200 hover:text-white items-center justify-center shrink-0 cursor-pointer active:scale-95 transition-all"
              >
                <Mic className="w-4 h-4" />
              </button>
            )}
          </div>
        </section>

        {/* 2. 3D CURVED DARK-CRYSTAL HERO SPOTLIGHT */}
        <HomeHeroSpotlight
          lang={lang}
          movies={movies}
          series={series}
          liveMatches={liveMatches}
          onPlayMovie={(m) => onOpenMovieDetails(m)}
          onOpenSeries={(s) => onOpenSeriesPage(s)}
          onPlayMatch={(m) => onPlayMatch(m, 0)}
          scrollStateRef={scrollStateRef}
          isVideoPlayerOpen={isVideoPlayerOpen}
        />

        {/* 3. SLEEK HORIZONTAL QUICK WORLDS DOCK + NOW PLAYING */}
        <EntryHomeBentoGrid
          section="worlds"
          lang={lang}
          sessionMode={sessionMode}
          lastUsedWorld={lastUsedWorld}
          heroPosters={heroPosters}
          featuredChannels={featuredChannels}
          liveMatchesCount={directBarcaMadridLiveCount}
          featuredLiveMatch={featuredLiveMatch}
          roomParticipantsCount={roomParticipantsCount}
          onPreloadWorld={onPreloadWorld}
          onCardClick={handleCardClick}
        />

        {/* 4. DIRECT BARÇA / REAL MADRID LIVE MATCH BANNER (WHEN APPLICABLE) */}
        <BarcaMadridDirectBanner
          lang={lang}
          matches={directBarcaMadridMatches}
          nowMs={nowMs}
          loadingItemId={loadingItemId}
          onPlayMatch={onPlayMatch}
        />

        {/* 5. NETFLIX-STYLE VIRTUALIZED CONTINUE WATCHING RAIL */}
        {watchHistory.length > 0 && (() => {
          const cwSection = uiManifest?.sections?.find((s) => s.id === 'continue_watching');
          const cwWidth = cwSection?.cardWidthPx || 212;
          const cwLimit = cwSection?.itemLimit || 14;
          return (
            <section className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-display font-bold text-sm sm:text-base text-white tracking-tight flex items-center gap-2">
                  <RiffanClockIcon size={16} animate="hover" />
                  <span>
                    {pickLang(lang, {
                      es: 'Continuar viendo',
                      ca: 'Continuar veient',
                      en: 'Continue watching',
                    })}
                  </span>
                </h2>
                {watchHistory.length > 4 && (
                  <button
                    type="button"
                    data-tv-focusable="true"
                    onClick={() => {
                      triggerHaptic('light');
                      onOpenContinueWatchingAll();
                    }}
                    className="min-h-10 px-2.5 rounded-full text-xs font-semibold text-zinc-300 hover:text-white inline-flex items-center gap-1 cursor-pointer transition-colors group"
                  >
                    <span>{pickLang(lang, { es: 'Ver todo', ca: 'Veure-ho tot', en: 'See all' })}</span>
                    <RiffanChevronRightIcon size={14} animate="hover" />
                  </button>
                )}
              </div>

              <VirtualizedRail
                items={watchHistory.slice(0, cwLimit)}
                itemWidth={cwWidth}
                gap={12}
                overscan={3}
                ariaLabel={pickLang(lang, { es: 'Continuar viendo', ca: 'Continuar veient', en: 'Continue watching' })}
                getKey={(item) => `${item.id}-${item.watchedAt}`}
                getImageUrl={(item) => item.backdrop || item.poster}
                renderItem={(item) => {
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
                  const cleanedSubtitle = item.subtitle
                    ? epBadge
                      ? item.subtitle
                          .replace(/^(?:\d+\s*x\s*\d+|T\d+\s*[·:\-]?\s*E\d+)\s*(?:[·\-:|]\s*)?/i, '')
                          .trim() || item.subtitle
                      : item.subtitle
                    : '';

                  return (
                    <MagneticTiltCard
                      maxTiltDeg={5.5}
                      sheenTone="rgba(255, 255, 255, 0.14)"
                      className="rounded-[var(--radius-md)]"
                    >
                      <button
                        type="button"
                        data-tv-focusable="true"
                        onClick={() => {
                          triggerHaptic('light');
                          onResumeHistoryItem(item);
                        }}
                        className="rtv-gpu-card w-full rounded-[var(--radius-md)] bg-[#07070c] border border-white/[0.08] hover:border-white/25 overflow-hidden text-left group active:scale-[0.98] cursor-pointer shadow-[0_12px_36px_rgba(0,0,0,0.8)]"
                      >
                        <div className="relative aspect-video w-full bg-black">
                          <PosterImage
                            src={item.backdrop || item.poster}
                            alt={item.title}
                            aspect="video"
                            fallbackTitle={item.title}
                            imgClassName="sm:group-hover:scale-105 transition-transform duration-300"
                          />
                          <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/15 to-transparent" />
                          <span className="absolute inset-0 flex items-center justify-center">
                            <span className="w-10 h-10 rounded-full bg-white/90 text-[#050507] flex items-center justify-center opacity-90 group-hover:scale-110 transition-transform shadow-lg">
                              <RiffanPlayIcon size={16} tone="current" animate="hover" />
                            </span>
                          </span>
                          {epBadge && (
                            <span className="absolute top-2 left-2 px-1.5 py-0.5 rounded bg-black/80 text-[10px] font-bold text-white tabular-nums">
                              {epBadge}
                            </span>
                          )}
                          {minsLeft !== null && (
                            <span className="absolute top-2 right-2 px-1.5 py-0.5 rounded bg-black/80 text-[10px] font-semibold text-zinc-200 tabular-nums">
                              ~{minsLeft}m
                            </span>
                          )}
                          <div className="absolute inset-x-0 bottom-0 h-[3px] bg-white/20">
                            <div className="h-full bg-white" style={{ width: `${pct}%` }} />
                          </div>
                        </div>
                        <div className="p-2.5 sm:p-3">
                          <p className="text-xs font-bold text-white leading-snug truncate">
                            {item.title}
                          </p>
                          {cleanedSubtitle ? (
                            <p className="text-[11px] text-zinc-400 leading-snug mt-0.5 truncate">
                              {cleanedSubtitle}
                            </p>
                          ) : minsLeft !== null ? (
                            <p className="text-[11px] text-zinc-400 mt-0.5 tabular-nums">
                              {pickLang(lang, {
                                es: `Quedan ~${minsLeft} min`,
                                ca: `Queden ~${minsLeft} min`,
                                en: `~${minsLeft} min left`,
                              })}
                            </p>
                          ) : (
                            <p className="text-[11px] text-zinc-500 mt-0.5">
                              {item.year ? `${item.year}` : ''}
                            </p>
                          )}
                        </div>
                      </button>
                    </MagneticTiltCard>
                  );
                }}
              />
            </section>
          );
        })()}

        {/* 6. VIRTUALIZED LIVE TV CHANNELS RAIL WITH PREDICTIVE FOCUS-DWELL PREWARM */}
        {recommendedTdtChannels.length > 0 && (() => {
          const tvSection = uiManifest?.sections?.find((s) => s.id === 'live_tv');
          const chWidth = tvSection?.cardWidthPx || 222;
          const chLimit = tvSection?.itemLimit || 20;
          return (
            <section className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-display font-bold text-sm sm:text-base text-white tracking-tight">
                  {pickLang(lang, {
                    es: 'En Directo · TV',
                    ca: 'En Directe · TV',
                    en: 'Live Now · TV',
                    zh: '推荐中文频道 · CCTV & 体育',
                  })}
                </h2>
                <div className="flex items-center gap-1.5 shrink-0">
                  {lang === 'zh' && (
                    <button
                      type="button"
                      data-tv-focusable="true"
                      onClick={(e) => handleCardClick('china', e)}
                      className="min-h-10 px-2.5 rounded-full text-xs font-semibold text-red-300 hover:text-white inline-flex items-center gap-1 cursor-pointer transition-colors whitespace-nowrap shrink-0"
                    >
                      <span>中国频道</span>
                      <RiffanChevronRightIcon size={14} animate="hover" />
                    </button>
                  )}
                  <button
                    type="button"
                    data-tv-focusable="true"
                    onClick={() => handleCardClick('tv')}
                    className="min-h-10 px-2.5 rounded-full text-xs font-semibold text-zinc-300 hover:text-white inline-flex items-center gap-1 cursor-pointer transition-colors whitespace-nowrap shrink-0"
                  >
                    <span>{pickLang(lang, { es: 'Ver guía', ca: 'Veure guia', en: 'Live guide', zh: '全部直播' })}</span>
                    <RiffanChevronRightIcon size={14} animate="hover" />
                  </button>
                </div>
              </div>
              <VirtualizedRail
                items={recommendedTdtChannels.slice(0, chLimit)}
                itemWidth={chWidth}
                gap={12}
                overscan={3}
                ariaLabel={pickLang(lang, { es: 'Canales de TV en directo', ca: 'Canals TV en directe', en: 'Live TV channels' })}
                getKey={(ch) => `home-ch-${ch.id}`}
                getImageUrl={(ch) => ch.logoUrl}
                renderItem={(ch) => {
                  const prewarm = () =>
                    scheduleFocusDwellPrewarm({
                      id: ch.id,
                      kind: 'channel',
                      channelId: ch.id,
                      channelName: ch.name,
                      streamUrl: ch.channels?.[0]?.sourceUrl,
                    });
                  return (
                    <MagneticTiltCard
                      maxTiltDeg={5}
                      sheenTone="rgba(56, 189, 248, 0.14)"
                      className="rounded-[var(--radius-md)]"
                    >
                      <button
                        type="button"
                        data-tv-focusable="true"
                        onFocus={prewarm}
                        onBlur={() => cancelFocusDwellPrewarm(ch.id)}
                        onPointerEnter={prewarm}
                        onPointerLeave={() => cancelFocusDwellPrewarm(ch.id)}
                        onClick={() => {
                          triggerHaptic('medium');
                          onPlayChannel(ch);
                        }}
                        className="rtv-gpu-card w-full p-3 rounded-[var(--radius-md)] bg-[#07070c] hover:bg-[#0e0e18] border border-white/[0.08] hover:border-white/25 shadow-[inset_0_1px_0_rgba(255,255,255,0.08)] text-left flex items-center gap-3 cursor-pointer active:scale-[0.98]"
                      >
                        <ChannelLogoBadge channel={ch} size="md" />
                        <div className="min-w-0 flex-1">
                          <p className="font-display font-bold text-xs sm:text-[13px] text-white truncate">
                            {ch.name}
                          </p>
                          <p className="text-[11px] text-zinc-400 truncate mt-0.5">{ch.network}</p>
                          <p className="text-[10px] font-semibold text-rose-400 tabular-nums mt-0.5">
                            {ch.quality || 'HD'} · {lang === 'zh' ? '直播中' : 'EN VIVO'}
                          </p>
                        </div>
                      </button>
                    </MagneticTiltCard>
                  );
                }}
              />
            </section>
          );
        })()}

        {/* 7. VIRTUALIZED GPU MOVIES & SERIES POSTER RAILS */}
        {movies.length > 0 && (() => {
          const movSection = uiManifest?.sections?.find((s) => s.id === 'movies');
          const movWidth = movSection?.cardWidthPx || 152;
          const movLimit = movSection?.itemLimit || 20;
          return (
            <section className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-display font-bold text-sm sm:text-base text-white tracking-tight">
                  {pickLang(lang, {
                    es: 'Cine destacado · 4K',
                    ca: 'Cinema destacat · 4K',
                    en: 'Featured Movies · 4K',
                  })}
                </h2>
                <button
                  type="button"
                  data-tv-focusable="true"
                  onClick={() => handleCardClick('cine')}
                  className="min-h-10 px-2.5 rounded-full text-xs font-semibold text-zinc-300 hover:text-white inline-flex items-center gap-1 cursor-pointer transition-colors"
                >
                  <span>{pickLang(lang, { es: 'Explorar cine', ca: 'Explorar cinema', en: 'See all' })}</span>
                  <RiffanChevronRightIcon size={14} animate="hover" />
                </button>
              </div>
              <VirtualizedRail
                items={movies.slice(0, movLimit)}
                itemWidth={movWidth}
                gap={12}
                overscan={3}
                ariaLabel={pickLang(lang, { es: 'Cine destacado', ca: 'Cinema destacat', en: 'Featured movies' })}
                getKey={(mov) => `home-mov-${mov.id}`}
                getImageUrl={(mov) => mov.poster || mov.backdrop}
                renderItem={(mov) => (
                  <CinePosterCard
                    item={mov}
                    forcedKind="movie"
                    onSelect={onOpenMovieDetails}
                    className="w-full"
                  />
                )}
              />
            </section>
          );
        })()}

        {series.length > 0 && (() => {
          const serSection = uiManifest?.sections?.find((s) => s.id === 'series');
          const serWidth = serSection?.cardWidthPx || 152;
          const serLimit = serSection?.itemLimit || 20;
          return (
            <section className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-display font-bold text-sm sm:text-base text-white tracking-tight">
                  {pickLang(lang, {
                    es: 'Series del momento',
                    ca: 'Sèries del moment',
                    en: 'Trending Series',
                  })}
                </h2>
                <button
                  type="button"
                  data-tv-focusable="true"
                  onClick={() => handleCardClick('cine')}
                  className="min-h-10 px-2.5 rounded-full text-xs font-semibold text-zinc-300 hover:text-white inline-flex items-center gap-1 cursor-pointer transition-colors"
                >
                  <span>{pickLang(lang, { es: 'Ver series', ca: 'Veure sèries', en: 'See all' })}</span>
                  <RiffanChevronRightIcon size={14} animate="hover" />
                </button>
              </div>
              <VirtualizedRail
                items={series.slice(0, serLimit)}
                itemWidth={serWidth}
                gap={12}
                overscan={3}
                ariaLabel={pickLang(lang, { es: 'Series del momento', ca: 'Sèries del moment', en: 'Trending series' })}
                getKey={(ser) => `home-ser-${ser.id}`}
                getImageUrl={(ser) => ser.poster || ser.backdrop}
                renderItem={(ser) => (
                  <CinePosterCard
                    item={ser}
                    forcedKind="tv"
                    onSelect={onOpenSeriesPage}
                    className="w-full"
                  />
                )}
              />
            </section>
          );
        })()}

        {/* 8. PLATFORMS & DEDICATED SERVERS (LOWER FOLD) */}
        <EntryHomeBentoGrid
          section="platforms"
          lang={lang}
          sessionMode={sessionMode}
          lastUsedWorld={lastUsedWorld}
          heroPosters={heroPosters}
          featuredChannels={featuredChannels}
          liveMatchesCount={directBarcaMadridLiveCount}
          featuredLiveMatch={featuredLiveMatch}
          roomParticipantsCount={roomParticipantsCount}
          onPreloadWorld={onPreloadWorld}
          onCardClick={handleCardClick}
        />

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

        {/* 9. SURPRISE ME FOOTER BAR */}
        <section>
          <motion.button
            type="button"
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.14 }}
            whileTap={{ scale: 0.98 }}
            onClick={() => {
              triggerHaptic('light');
              setSurprisePulse(true);
              window.setTimeout(() => {
                setSurprisePulse(false);
                onOpenSurpriseMe();
              }, 160);
            }}
            className={
              useV2Home
                ? 'w-full min-h-12 px-4 py-3 rounded-[var(--radius-md)] bg-[var(--bg-surface)] hover:bg-[var(--bg-elevated)] border border-[var(--border-subtle)] hover:border-[var(--brand-glow)]/45 flex items-center justify-between gap-3 text-left cursor-pointer transition-all duration-200 group'
                : 'w-full min-h-12 px-4 py-3 rounded-lg bg-white/[0.035] hover:bg-white/[0.07] border border-white/[0.08] hover:border-white/20 flex items-center justify-between gap-3 text-left cursor-pointer transition-all duration-200 group'
            }
          >
            <div className="flex items-center gap-3 min-w-0">
              <motion.div
                animate={surprisePulse ? { rotate: 360, scale: 1.15 } : { rotate: 0, scale: 1 }}
                transition={{ duration: 0.22 }}
                className="w-9 h-9 rounded-xl bg-white/[0.08] text-white flex items-center justify-center shrink-0"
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
