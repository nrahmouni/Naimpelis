import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Activity, Globe, MoreHorizontal, Share2, Tv, Users } from 'lucide-react';
import { useBackInterceptor } from '../../lib/backInterceptor';
import {
  RiffanCastIcon,
  RiffanChatIcon,
  RiffanLiveIcon,
  RiffanPlayIcon,
  RiffanSlidersIcon,
} from '../ui/RiffanIcons';
import { LiveSignalSwitcher } from './LiveSignalSwitcher';
import { VodSignalSwitcher } from './VodSignalSwitcher';
import { pickLang } from '../../utils/i18n';
import { triggerHaptic } from '../../utils/haptics';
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
  tacticalVisionEnabled?: boolean;
  onToggleTacticalVision?: () => void;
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
  tacticalVisionEnabled = false,
  onToggleTacticalVision,
}) => {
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

  return (
    <div className="bg-[var(--bg-obsidian)]/95 border-t border-white/[0.07] px-2.5 sm:px-4 py-1.5">
      <div className="flex items-center justify-between gap-2 min-w-0">
      {/* Left: Channel-style Signal/Server Dropdown Selector for VOD or Live TV */}
      <div className="flex items-center gap-1.5 min-w-0 flex-1 overflow-x-auto no-scrollbar">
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
            onSelectTrack={onSelectTrack}
          />
        ) : (
          <div className="flex items-center gap-2 text-xs font-medium text-zinc-300 min-w-0">
            <RiffanLiveIcon
              size={14}
              animate={videoState.isLive ? 'always' : 'hover'}
              className={videoState.isLive ? 'text-rose-500 shrink-0' : 'shrink-0'}
            />
            <span className="truncate">
              {videoState.tracks[videoState.activeTrackIndex]?.label ||
                (videoState.isLive
                  ? pickLang(lang, { es: 'Señal en directo', ca: 'Senyal en directe', en: 'Live feed' })
                  : pickLang(lang, { es: 'Proyección activa', ca: 'Projecció activa', en: 'Now playing' }))}
            </span>
            {videoState.isLive && videoState.tracks.length >= 1 && (
              <span className="font-mono text-[11px] text-zinc-400 tabular-nums whitespace-nowrap shrink-0">
                ·{' '}
                <span className="hidden sm:inline">
                  {pickLang(lang, { es: 'Fuente', ca: 'Font', en: 'Source' })}{' '}
                </span>
                {Math.min(videoState.tracks.length, Math.max(1, videoState.activeTrackIndex + 1))}/
                {videoState.tracks.length}
              </span>
            )}
          </div>
        )}
      </div>

      {/* Right: Compact Single-Row Action Group — [Sala] + [···] + [Ajustes] */}
      <div className="flex items-center justify-end gap-1.5 shrink-0">
        {sessionMode !== 'solo' && onToggleFloatingChat && (
          <button
            type="button"
            onClick={() => {
              triggerHaptic('light');
              onToggleFloatingChat();
            }}
            aria-pressed={floatingChatOpen}
            className={`relative min-h-10 px-3 rounded-full text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer active:scale-95 transition-all border ${
              floatingChatOpen
                ? 'rtv-cta-primary border-transparent'
                : 'bg-white/[0.06] hover:bg-white/[0.12] text-zinc-100 border-white/[0.09]'
            }`}
          >
            <RiffanChatIcon size={14} tone="current" />
            <span className="tabular-nums">Sala · {Math.max(1, participantCount)}</span>
            {unreadChatCount > 0 && !floatingChatOpen && (
              <span className="w-2 h-2 rounded-full bg-rose-500 shrink-0" aria-hidden="true" />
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
            className={`min-h-10 min-w-10 px-2.5 sm:px-3 rounded-full border text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer active:scale-95 transition-all ${
              moreOpen || isCastingToTv || batterySaverTvMode
                ? 'bg-white/[0.16] border-white/30 text-white'
                : 'bg-white/[0.06] hover:bg-white/[0.12] border-white/[0.09] text-zinc-200'
            }`}
          >
            <MoreHorizontal className="w-4 h-4 shrink-0" />
            <span className="hidden sm:inline">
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
                  className="fixed inset-0 z-[10049] bg-black/65"
                />
                <div
                  ref={moreMenuRef}
                  role="menu"
                  className="fixed inset-x-4 bottom-6 sm:inset-auto sm:top-1/2 sm:left-1/2 sm:-translate-x-1/2 sm:-translate-y-1/2 mx-auto max-w-xs sm:w-72 max-h-[75dvh] overflow-y-auto overscroll-contain rounded-xl bg-[var(--bg-surface)]/95 border border-white/[0.12] shadow-[0_28px_72px_rgba(0,0,0,0.92)] p-2 space-y-1 z-[10050] animate-fade-in"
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
                  tone="current"
                  className={isCastingToTv || hasConnectedSmartTv ? 'text-emerald-300' : 'text-zinc-300'}
                />
                <span>
                  {isCastingToTv
                    ? pickLang(lang, { es: 'Transmitiendo a TV', ca: 'Transmetent a TV', en: 'Casting to TV' })
                    : 'Cast TV'}
                </span>
              </button>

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
                  <RiffanPlayIcon size={14} tone="current" />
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
                  className="w-full min-h-11 px-3 rounded-xl hover:bg-white/[0.08] text-left text-xs font-semibold text-zinc-100 flex items-center gap-2.5 cursor-pointer transition-colors"
                >
                  <Users className="w-4 h-4 shrink-0 text-zinc-300" />
                  <span>
                    {pickLang(lang, {
                      es: 'Ver con amigos',
                      ca: 'Veure amb amics',
                      en: 'Watch party',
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
                  <Share2 className="w-4 h-4 text-zinc-300 shrink-0" />
                  <span>
                    {pickLang(lang, {
                      es: 'Compartir enlace',
                      ca: 'Compartir enllaç',
                      en: 'Share link',
                    })}
                  </span>
                </button>
              )}

              {(videoState.mode === 'hls' || videoState.mode === 'direct' || videoState.mode === 'cloud') &&
                onToggleTacticalVision && (
                  <button
                    type="button"
                    role="menuitem"
                    aria-pressed={tacticalVisionEnabled}
                    onClick={() => {
                      triggerHaptic('light');
                      setMoreOpen(false);
                      onToggleTacticalVision();
                    }}
                    className={`w-full min-h-11 px-3 rounded-xl hover:bg-white/[0.08] text-left text-xs font-semibold flex items-center gap-2.5 cursor-pointer transition-colors ${
                      tacticalVisionEnabled ? 'text-emerald-400' : 'text-zinc-200'
                    }`}
                  >
                    <Activity className="w-4 h-4 shrink-0" />
                    <span>
                      {tacticalVisionEnabled
                        ? pickLang(lang, {
                            es: 'Centro Táctico IA · Activo',
                            ca: 'Centre Tàctic IA · Actiu',
                            en: 'AI Match Tracker · Active',
                          })
                        : pickLang(lang, {
                            es: 'Centro Táctico IA (opcional)',
                            ca: 'Centre Tàctic IA (opcional)',
                            en: 'AI Match Tracker (optional)',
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
          className="min-h-10 px-3 rounded-full bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.09] text-xs font-semibold text-zinc-100 flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer active:scale-95 transition-all"
        >
          <RiffanSlidersIcon size={14} tone="current" />
          <span className="hidden xs:inline sm:inline">
            {pickLang(lang, { es: 'Ajustes', ca: 'Ajustos', en: 'Settings' })}
          </span>
        </button>
      </div>
      </div>
    </div>
  );
};

