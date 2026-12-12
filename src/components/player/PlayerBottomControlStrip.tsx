import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Clapperboard, Globe, MoreHorizontal, Share2, Sparkles, Trophy, Tv, Users } from 'lucide-react';
import { useBackInterceptor } from '../../lib/backInterceptor';
import { useAppStore } from '../../store/useAppStore';
import { useDriveStore } from '../../store/useDriveStore';
import { useCineStudioStore } from '../../store/useCineStudioStore';
import {
  RiffanCastIcon,
  RiffanChatIcon,
  RiffanLiveIcon,
  RiffanPlayIcon,
  RiffanSlidersIcon,
} from '../ui/RiffanIcons';
import { ImageEnhancerQuickControl } from './ImageEnhancerQuickControl';
import { LiveSignalSwitcher } from './LiveSignalSwitcher';
import { VodSignalSwitcher } from './VodSignalSwitcher';
import { pickLang } from '../../utils/i18n';
import { triggerHaptic } from '../../utils/haptics';
import { resolveEnhancerCategory } from '../../utils/videoImageEnhancer';
import type { VisualStatusEntry } from '../../hooks/playback/useLiveVisualWatchdog';
import type { AppLanguage, SubtitleTrackItem, VideoState } from '../../types';

interface PlayerBottomControlStripProps {
  lang: AppLanguage;
  videoState: VideoState;
  activeTrackLangCode: string;
  currentTime: number;
  externalWinState: 'idle' | 'open' | 'blocked' | 'closed';
  isMobileExternal: boolean;
  participantCount: number;
  floatingChatOpen: boolean;
  unreadChatCount: number;
  hasConnectedSmartTv: boolean;
  batterySaverTvMode: boolean;
  isCastingToTv: boolean;
  voiceSlot?: React.ReactNode;
  sessionMode?: 'solo' | 'party';
  subtitleTracks?: SubtitleTrackItem[];
  activeSubId?: string;
  onSelectSubtitleTrack?: (id: string) => void;
  subtitleFileInputRef?: React.RefObject<HTMLInputElement | null>;
  onUpgradeSoloToParty?: () => void;
  onShareCurrentMedia?: () => void;
  onQuickLanguageSwitch?: (code: 'ES' | 'LAT' | 'VOSE' | 'EN' | 'CAT') => void;
  onSelectTrack: (trackIndex: number, currentTimeSec: number) => void;
  onSelectExternalServer: (trackIndex: number) => void;
  onOpenControlledExternalWindow: () => void;
  onOpenInCloudBrowser?: (url: string) => void;
  onToggleFloatingChat?: () => void;
  onToggleBatterySaverTvMode: () => void;
  onDirectCastToTv: () => void;
  onOpenProMenu: () => void;
  onOpenInstantClip?: () => void;
  visualStatusByUrl?: Record<string, VisualStatusEntry>;
  hasMatchContext?: boolean;
}

export const PlayerBottomControlStrip: React.FC<PlayerBottomControlStripProps> = ({
  lang,
  videoState,
  activeTrackLangCode,
  currentTime,
  externalWinState,
  isMobileExternal,
  participantCount,
  floatingChatOpen,
  unreadChatCount,
  hasConnectedSmartTv,
  batterySaverTvMode,
  isCastingToTv,
  voiceSlot,
  sessionMode = 'party',
  subtitleTracks = [],
  activeSubId = 'off',
  onSelectSubtitleTrack,
  subtitleFileInputRef,
  onUpgradeSoloToParty,
  onShareCurrentMedia,
  onSelectTrack,
  onSelectExternalServer,
  onOpenControlledExternalWindow,
  onOpenInCloudBrowser,
  onToggleFloatingChat,
  onToggleBatterySaverTvMode,
  onDirectCastToTv,
  onOpenProMenu,
  onOpenInstantClip,
  visualStatusByUrl,
  hasMatchContext = false,
}) => {
  const activeWorld = useAppStore((s) => s.activeWorld);
  const enhancerCategory = resolveEnhancerCategory({
    isLive: videoState.isLive,
    hasMatchContext,
    activeWorld,
    title: videoState.title,
    subtitle: videoState.subtitle,
  });
  const [moreOpen, setMoreOpen] = useState(false);
  const moreRef = useRef<HTMLDivElement>(null);
  const moreMenuRef = useRef<HTMLDivElement>(null);

  useBackInterceptor(moreOpen, 'player-more-menu', () => setMoreOpen(false), { priority: 28 });

  useEffect(() => {
    if (!moreOpen) return;
    const handlePointerDown = (e: PointerEvent) => {
      const target = e.target as Node;
      const inTrigger = moreRef.current?.contains(target);
      const inMenu = moreMenuRef.current?.contains(target);
      if (!inTrigger && !inMenu) {
        setMoreOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMoreOpen(false);
      }
    };
    window.addEventListener('pointerdown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('pointerdown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [moreOpen]);

  const activeEmbedUrl =
    videoState.tracks[videoState.activeTrackIndex]?.sourceUrl || videoState.url;

  const canSummarizeMovie =
    !videoState.isLive &&
    !videoState.seriesMeta &&
    !hasMatchContext &&
    videoState.mode !== 'youtube' &&
    Boolean(videoState.title);

  const handleOpenMovieRecap = () => {
    triggerHaptic('medium');
    const activeTrack = videoState.tracks?.[videoState.activeTrackIndex];
    const directPlay =
      videoState.mode === 'hls' || videoState.mode === 'direct'
        ? videoState.url || videoState.rawSourceUrl || activeTrack?.sourceUrl
        : activeTrack?.sourceUrl;
    useDriveStore.getState().openMovieRecapModal({
      id: videoState.tmdbId ? `tmdb-${videoState.tmdbId}` : `playing-${Date.now()}`,
      tmdbId: videoState.tmdbId,
      mediaType: 'movie',
      title: videoState.title || 'Película',
      year: 'HD',
      rating: '',
      overview: videoState.subtitle || '',
      poster: videoState.poster || '',
      backdrop: videoState.backdrop || '',
      languages: activeTrackLangCode ? [activeTrackLangCode] : ['ES'],
      directPlaybackUrl: directPlay,
    });
  };

  return (
    <div className="rtv-player-control-dock bg-black border-t border-white/[0.1] px-3 sm:px-5 py-2">
      <div className="flex items-center justify-between gap-2 min-w-0 flex-wrap">
        {/* Left: Compact single-pill Signal/Server Dropdown Selector */}
        <div className="flex items-center min-w-0 flex-1">
          {!videoState.isLive && (videoState.tracks || []).length > 0 ? (
            <VodSignalSwitcher
              lang={lang}
              tracks={videoState.tracks}
              activeTrackIndex={videoState.activeTrackIndex}
              mediaTitle={videoState.title}
              mediaSubtitle={videoState.subtitle}
              currentTime={currentTime}
              externalWinState={externalWinState}
              subtitleTracks={subtitleTracks}
              activeSubId={activeSubId}
              onSelectSubtitleTrack={onSelectSubtitleTrack}
              subtitleFileInputRef={subtitleFileInputRef}
              onSelectTrack={onSelectTrack}
              onSelectExternalServer={onSelectExternalServer}
              onOpenProMenu={onOpenProMenu}
            />
          ) : videoState.isLive && videoState.tracks.length > 1 ? (
            <LiveSignalSwitcher
              lang={lang}
              tracks={videoState.tracks}
              activeTrackIndex={videoState.activeTrackIndex}
              mediaTitle={videoState.title}
              mediaSubtitle={videoState.subtitle}
              visualStatusByUrl={visualStatusByUrl}
              onSelectTrack={onSelectTrack}
            />
          ) : (
            <div className="flex items-center gap-1.5 text-xs sm:text-sm font-semibold text-zinc-300 min-w-0">
              <RiffanLiveIcon
                size={14}
                animate={videoState.isLive ? 'always' : 'hover'}
                className={videoState.isLive ? 'text-[#EB0400] shrink-0' : 'shrink-0'}
              />
              <span className="truncate">
                {videoState.tracks[videoState.activeTrackIndex]?.label ||
                  (videoState.isLive
                    ? pickLang(lang, { es: 'Señal en directo', ca: 'Senyal en directe', en: 'Live feed' })
                    : pickLang(lang, { es: 'Proyección activa', ca: 'Projecció activa', en: 'Now playing' }))}
              </span>
            </div>
          )}
        </div>

        {/* Right: Single-line Compact Action Group — [HDR+] [Resumir 10m] [Sala] [···] [Ajustes] */}
        <div className="rtv-player-dock-actions flex items-center justify-end gap-1 sm:gap-2 max-w-full flex-wrap">
          <ImageEnhancerQuickControl
            lang={lang}
            category={enhancerCategory}
            isNativeStream={videoState.mode === 'hls' || videoState.mode === 'direct'}
          />

          {canSummarizeMovie && (
            <button
              type="button"
              onClick={handleOpenMovieRecap}
              title={pickLang(lang, {
                es: 'Crear resumen de 10 min por partes y guardar en Drive',
                ca: 'Crear resum de 10 min per parts i desar a Drive',
                en: 'Create 10-min recap by parts & save to Drive',
              })}
              className="min-h-11 px-3 rounded-xl bg-[#9146FF]/18 hover:bg-[#9146FF]/30 border border-[#A78BFA]/45 text-[11px] sm:text-xs font-bold text-[#E9D5FF] flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer active:scale-95 transition-all"
            >
              <Clapperboard className="w-3.5 h-3.5 text-[#C4B5FD] shrink-0" />
              <span className="hidden min-[420px]:inline">
                {pickLang(lang, { es: 'Resumir 10m', ca: 'Resum 10m', en: '10m Recap' })}
              </span>
            </button>
          )}

          {sessionMode !== 'solo' && onToggleFloatingChat && (
            <button
              type="button"
              onClick={() => {
                triggerHaptic('light');
                onToggleFloatingChat();
              }}
              aria-pressed={floatingChatOpen}
              aria-label={`${pickLang(lang, { es: "Sala", ca: "Sala", en: "Party" })} (${Math.max(1, participantCount)})`}
              className={`relative min-h-11 px-3 rounded-xl text-[11px] sm:text-xs font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer active:scale-95 transition-all border ${
                floatingChatOpen
                  ? 'bg-[#9146FF] text-white border-[#A78BFA]/60 shadow-[0_4px_14px_rgba(145,70,255,0.4)]'
                  : 'bg-[#0D0D12] hover:bg-[#14141C] text-zinc-100 border-white/[0.1]'
              }`}
            >
              <RiffanChatIcon size={14} tone={floatingChatOpen ? 'current' : 'brand'} />
              <span className="tabular-nums hidden sm:inline">Sala · {Math.max(1, participantCount)}</span>
              <span className="tabular-nums sm:hidden">{Math.max(1, participantCount)}</span>
              {unreadChatCount > 0 && !floatingChatOpen && (
                <span className="w-2 h-2 rounded-full bg-[#EB0400] shrink-0" aria-hidden="true" />
              )}
            </button>
          )}

          <div ref={moreRef} className="relative">
            <button
              type="button"
              onClick={() => {
                triggerHaptic('light');
                setMoreOpen((v) => !v);
              }}
              aria-expanded={moreOpen}
              aria-haspopup="menu"
              aria-label={pickLang(lang, { es: 'Más acciones', ca: 'Més accions', en: 'More actions' })}
              className={`min-h-11 min-w-11 px-2.5 rounded-xl border text-[11px] sm:text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer active:scale-95 transition-all ${
                moreOpen || isCastingToTv || batterySaverTvMode
                  ? 'bg-[#9146FF]/20 border-[#A78BFA]/50 text-white'
                  : 'bg-[#0D0D12] hover:bg-[#14141C] border-white/[0.1] text-zinc-200'
              }`}
            >
              <MoreHorizontal className="w-4 h-4 shrink-0" />
              <span className="hidden md:inline">
                {pickLang(lang, { es: 'Más', ca: 'Més', en: 'More' })}
              </span>
            </button>

            {moreOpen &&
              typeof document !== 'undefined' &&
              createPortal(
                <>
                  <div
                    aria-hidden="true"
                    onClick={() => setMoreOpen(false)}
                    className="fixed inset-0 z-[10049] bg-black/55 backdrop-blur-[2px]"
                  />
                  <div
                    ref={moreMenuRef}
                    role="menu"
                    data-tv-modal="true"
                    aria-label={pickLang(lang, { es: "Acciones del reproductor", ca: "Accions del reproductor", en: "Player actions" })}
                    className="rtv-player-actions fixed inset-x-4 bottom-6 sm:inset-auto sm:top-1/2 sm:left-1/2 sm:-translate-x-1/2 sm:-translate-y-1/2 mx-auto max-w-xs sm:w-72 max-h-[75dvh] overflow-y-auto overscroll-contain rounded-2xl bg-[#0D0D12]/98 backdrop-blur-2xl border border-white/[0.12] shadow-[0_24px_64px_rgba(0,0,0,0.9)] p-1.5 space-y-1 z-[10050] animate-fade-in"
                  >
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setMoreOpen(false);
                        onDirectCastToTv();
                      }}
                      className="w-full min-h-11 px-3 rounded-xl hover:bg-white/[0.08] text-left text-xs font-semibold text-white flex items-center gap-2.5 cursor-pointer transition-colors"
                    >
                      <RiffanCastIcon
                        size={15}
                        tone={isCastingToTv || hasConnectedSmartTv ? 'current' : 'brand'}
                        className={isCastingToTv || hasConnectedSmartTv ? 'text-emerald-300' : ''}
                      />
                      <span>
                        {isCastingToTv
                          ? pickLang(lang, { es: 'Transmitiendo a TV', ca: 'Transmetent a TV', en: 'Casting to TV' })
                          : 'Cast TV'}
                      </span>
                    </button>

                    {canSummarizeMovie && (
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          triggerHaptic('medium');
                          setMoreOpen(false);
                          const activeTrack = videoState.tracks?.[videoState.activeTrackIndex];
                          const directPlay =
                            videoState.mode === 'hls' || videoState.mode === 'direct'
                              ? videoState.url || videoState.rawSourceUrl || activeTrack?.sourceUrl
                              : activeTrack?.sourceUrl;
                          useCineStudioStore.getState().setSeedMovie({
                            id: videoState.tmdbId ? `tmdb-${videoState.tmdbId}` : `playing-${Date.now()}`,
                            tmdbId: videoState.tmdbId,
                            mediaType: 'movie',
                            title: videoState.title || 'Película',
                            year: 'HD',
                            rating: '',
                            overview: videoState.subtitle || '',
                            poster: videoState.poster || '',
                            backdrop: videoState.backdrop || '',
                            languages: activeTrackLangCode ? [activeTrackLangCode] : ['ES'],
                            directPlaybackUrl: directPlay,
                          });
                          useAppStore.getState().setActiveWorld('cinestudio');
                        }}
                        className="w-full min-h-11 px-3 rounded-xl hover:bg-[#9146FF]/15 text-left text-xs font-semibold text-[#E9D5FF] flex items-center gap-2.5 cursor-pointer transition-colors"
                      >
                        <Sparkles className="w-4 h-4 text-[#38BDF8] shrink-0" />
                        <span>CineStudio Pro NLE</span>
                      </button>
                    )}

                    {hasConnectedSmartTv && (
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          triggerHaptic('light');
                          setMoreOpen(false);
                          onToggleBatterySaverTvMode();
                        }}
                        className="w-full min-h-11 px-3 rounded-xl hover:bg-white/[0.08] text-left text-xs font-semibold text-white flex items-center gap-2.5 cursor-pointer transition-colors"
                      >
                        <Tv className="w-4 h-4 text-emerald-300 shrink-0" />
                        <span>
                          {batterySaverTvMode
                            ? pickLang(lang, { es: 'Solo Mando ✓', ca: 'Només Comandament ✓', en: 'Remote Only ✓' })
                            : pickLang(lang, { es: 'Solo Mando TV', ca: 'Només Comandament TV', en: 'TV Remote Only' })}
                        </span>
                      </button>
                    )}

                    {videoState.mode === 'embed' && (
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          triggerHaptic('medium');
                          setMoreOpen(false);
                          onOpenControlledExternalWindow();
                        }}
                        className="w-full min-h-11 px-3 rounded-xl hover:bg-white/[0.08] text-left text-xs font-semibold text-white flex items-center gap-2.5 cursor-pointer transition-colors"
                      >
                        <RiffanPlayIcon size={14} tone="brand" />
                        <span>
                          {isMobileExternal
                            ? pickLang(lang, { es: 'Abrir en pestaña', ca: 'Obrir en pestanya', en: 'Open in tab' })
                            : pickLang(lang, { es: 'Abrir en ventana', ca: 'Obrir en finestra', en: 'Open in window' })}
                        </span>
                      </button>
                    )}

                    {videoState.mode === 'embed' && onOpenInCloudBrowser && (
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          triggerHaptic('medium');
                          setMoreOpen(false);
                          onOpenInCloudBrowser(activeEmbedUrl);
                        }}
                        className="w-full min-h-11 px-3 rounded-xl hover:bg-white/[0.08] text-left text-xs font-semibold text-emerald-300 flex items-center gap-2.5 cursor-pointer transition-colors"
                      >
                        <Globe className="w-4 h-4 shrink-0" />
                        <span>Cloud HD</span>
                      </button>
                    )}

                    {sessionMode === 'solo' && onUpgradeSoloToParty && (
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          triggerHaptic('medium');
                          setMoreOpen(false);
                          onUpgradeSoloToParty();
                        }}
                        className="w-full min-h-11 px-3 rounded-xl hover:bg-white/[0.08] text-left text-xs font-semibold text-[#A78BFA] flex items-center gap-2.5 cursor-pointer transition-colors"
                      >
                        <Users className="w-4 h-4 shrink-0" />
                        <span>
                          {pickLang(lang, {
                            es: 'Ver con amigos',
                            ca: 'Veure amb amics',
                            en: 'Watch party',
                          })}
                        </span>
                      </button>
                    )}

                    {canSummarizeMovie && (
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setMoreOpen(false);
                          handleOpenMovieRecap();
                        }}
                        className="w-full min-h-11 px-3 rounded-xl hover:bg-white/[0.08] text-left text-xs font-semibold text-[#E9D5FF] flex items-center gap-2.5 cursor-pointer transition-colors"
                      >
                        <Clapperboard className="w-4 h-4 text-[#C4B5FD] shrink-0" />
                        <span>
                          {pickLang(lang, {
                            es: 'Resumir película (10 min · Drive)',
                            ca: 'Resumir pel·lícula (10 min · Drive)',
                            en: 'Movie recap (10 min · Drive)',
                          })}
                        </span>
                      </button>
                    )}

                    {hasMatchContext && (
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setMoreOpen(false);
                          useAppStore.getState().setActiveWorld('drive');
                        }}
                        className="w-full min-h-11 px-3 rounded-xl hover:bg-white/[0.08] text-left text-xs font-semibold text-emerald-300 flex items-center gap-2.5 cursor-pointer transition-colors"
                      >
                        <Trophy className="w-4 h-4 shrink-0" />
                        <span>
                          {pickLang(lang, {
                            es: 'Mi Drive · Goles y Resúmenes',
                            ca: 'El meu Drive · Gols i Resums',
                            en: 'My Drive · Goals & Recaps',
                          })}
                        </span>
                      </button>
                    )}

                    {onShareCurrentMedia && (
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          triggerHaptic('light');
                          setMoreOpen(false);
                          onShareCurrentMedia();
                        }}
                        className="w-full min-h-11 px-3 rounded-xl hover:bg-white/[0.08] text-left text-xs font-semibold text-zinc-100 flex items-center gap-2.5 cursor-pointer transition-colors"
                      >
                        <Share2 className="w-4 h-4 text-[#A78BFA] shrink-0" />
                        <span>
                          {pickLang(lang, {
                            es: 'Compartir enlace',
                            ca: 'Compartir enllaç',
                            en: 'Share link',
                          })}
                        </span>
                      </button>
                    )}

                    {voiceSlot && <div className="px-1 pt-0.5 flex items-center">{voiceSlot}</div>}
                  </div>
                </>,
                document.body
              )}
          </div>

          <button
            type="button"
            onClick={() => {
              triggerHaptic('medium');
              onOpenProMenu();
            }}
            aria-label={pickLang(lang, { es: 'Ajustes', ca: 'Ajustos', en: 'Settings' })}
            className="min-h-11 px-3 rounded-xl bg-[#0D0D12] hover:bg-[#14141C] border border-white/[0.1] text-[11px] sm:text-xs font-bold text-white flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer active:scale-95 transition-all"
          >
            <RiffanSlidersIcon size={14} tone="current" />
            <span className="hidden min-[380px]:inline">
              {pickLang(lang, { es: 'Ajustes', ca: 'Ajustos', en: 'Settings' })}
            </span>
          </button>
        </div>
      </div>
    </div>
  );
};
