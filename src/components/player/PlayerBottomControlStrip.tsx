import React from 'react';
import { ChevronDown, MessageCircle, Radio, Settings } from 'lucide-react';
import { LiveSignalSwitcher } from './LiveSignalSwitcher';
import { VodSignalSwitcher } from './VodSignalSwitcher';
import { pickLang } from '../../utils/i18n';
import { triggerHaptic } from '../../utils/haptics';
import type { AppLanguage, SubtitleTrackItem, VideoState } from '../../types';
import type { VisualStatusEntry } from '../../hooks/playback/useLiveVisualWatchdog';

interface PlayerBottomControlStripProps {
  lang: AppLanguage;
  videoState: VideoState;
  activeTrackLangCode: string;
  currentTime: number;
  duration?: number;
  activeTrackPlaying?: boolean;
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
  proMenuOpen?: boolean;
  onOpenProMenu: () => void;
  onOpenInstantClip?: () => void;
  visualStatusByUrl?: Record<string, VisualStatusEntry>;
  hasMatchContext?: boolean;
}

export const PlayerBottomControlStrip: React.FC<PlayerBottomControlStripProps> = ({
  lang,
  videoState,
  currentTime,
  duration,
  activeTrackPlaying = false,
  externalWinState,
  participantCount,
  floatingChatOpen,
  unreadChatCount,
  sessionMode = 'party',
  subtitleTracks = [],
  activeSubId = 'off',
  onSelectSubtitleTrack,
  subtitleFileInputRef,
  onSelectTrack,
  onSelectExternalServer,
  onToggleFloatingChat,
  proMenuOpen = false,
  onOpenProMenu,
  visualStatusByUrl,
}) => {
  return (
    <div className="rtv-player-control-dock px-2.5 sm:px-5 py-2.5">
      <div className="rtv-player-dock-layout flex items-center justify-between gap-2 sm:gap-3 min-w-0">
        <div className="rtv-player-dock-source flex items-center min-w-0 flex-1">
          {!videoState.isLive && (videoState.tracks || []).length > 0 ? (
            <VodSignalSwitcher
              video={videoState}
              lang={lang}
              tracks={videoState.tracks}
              activeTrackIndex={videoState.activeTrackIndex}
              mediaTitle={videoState.title}
              mediaSubtitle={videoState.subtitle}
              currentTime={currentTime}
              duration={duration}
              activeTrackPlaying={activeTrackPlaying}
              externalWinState={externalWinState}
              subtitleTracks={subtitleTracks}
              activeSubId={activeSubId}
              onSelectSubtitleTrack={onSelectSubtitleTrack}
              subtitleFileInputRef={subtitleFileInputRef}
              onSelectTrack={onSelectTrack}
              onSelectExternalServer={onSelectExternalServer}
              onOpenProMenu={() => {
                if (!proMenuOpen) onOpenProMenu();
              }}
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
              <Radio size={16} aria-hidden="true" className={videoState.isLive ? "text-red-500 shrink-0" : "shrink-0"}/>
              <span>
                {(videoState.isLive
                    ? pickLang(lang, { es: 'Señal en directo', ca: 'Senyal en directe', en: 'Live feed' })
                    : pickLang(lang, { es: 'Proyección activa', ca: 'Projecció activa', en: 'Now playing' }))}
              </span>
            </div>
          )}
        </div>

        <div className="rtv-player-dock-actions flex items-center justify-end gap-2 shrink-0">
          {sessionMode !== 'solo' && onToggleFloatingChat && (
            <button
              type="button"
              data-tv-focusable="true"
              onClick={() => {
                triggerHaptic('light');
                onToggleFloatingChat();
              }}
              aria-pressed={floatingChatOpen}
              aria-label={`${pickLang(lang, { es: "Sala", ca: "Sala", en: "Party" })} (${Math.max(1, participantCount)})`}
              className={`relative min-h-11 px-3.5 rounded-full text-xs sm:text-sm font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer active:scale-95 transition-all border tv-focus-ring ${
                floatingChatOpen
                  ? 'bg-white text-black border-white'
                  : 'bg-white/[0.07] hover:bg-white/[0.14] border-white/[0.1] text-zinc-100'
              }`}
            >
              <MessageCircle size={17} aria-hidden="true"/>
              <span className="tabular-nums hidden sm:inline">Sala · {Math.max(1, participantCount)}</span>
              <span className="tabular-nums sm:hidden">{Math.max(1, participantCount)}</span>
              {unreadChatCount > 0 && !floatingChatOpen && (
                <span className="w-2 h-2 rounded-full bg-[#E50914] shrink-0" aria-hidden="true" />
              )}
            </button>
          )}

          <button
            type="button"
            data-pro-settings-trigger="true"
            data-tv-focusable="true"
            onClick={() => {
              triggerHaptic('medium');
              onOpenProMenu();
            }}
            aria-expanded={proMenuOpen}
            aria-controls="naim-player-pro-settings-panel"
            aria-label={pickLang(lang, { es: 'Ajustes', ca: 'Ajustos', en: 'Settings' })}
            className={`min-h-11 px-3.5 sm:px-4 rounded-full text-xs sm:text-sm font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer active:scale-95 transition-all border tv-focus-ring ${
              proMenuOpen
                ? 'bg-[#9146FF]/28 hover:bg-[#9146FF]/38 border-[#A78BFA]/55 text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.28)]'
                : 'bg-[#141418] hover:bg-[#1C1C22] border-white/[0.1] text-white'
            }`}
          >
            <Settings size={16} aria-hidden="true" className={proMenuOpen ? 'text-[#DDD6FE]' : undefined} />
            <span>
              {pickLang(lang, { es: 'Ajustes', ca: 'Ajustos', en: 'Settings' })}
            </span>
            <ChevronDown
              size={14}
              aria-hidden="true"
              className={`transition-transform duration-300 ease-out shrink-0 ${
                proMenuOpen ? 'rotate-180 text-[#DDD6FE]' : 'text-zinc-400'
              }`}
            />
          </button>
        </div>
      </div>
    </div>
  );
};
