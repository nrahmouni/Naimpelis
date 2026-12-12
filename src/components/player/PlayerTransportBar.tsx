import React from 'react';
import { AudioLines, Check, RotateCcw, RotateCw, Scissors, Settings2, Subtitles, Upload } from 'lucide-react';
import type { AppLanguage, SubtitleTrackItem, VideoState } from '../../types';
import { UI_COPY, pickLang } from '../../utils/i18n';
import { triggerHaptic } from '../../utils/haptics';
import { formatTimecode } from './playerTypes';
import {
  RiffanExitFullscreenIcon,
  RiffanFullscreenIcon,
  RiffanPauseIcon,
  RiffanPlayIcon,
  RiffanVolumeIcon,
} from '../ui/RiffanIcons';

interface PlayerTransportBarProps {
  lang: AppLanguage;
  mode: VideoState['mode'];
  isLive?: boolean;
  duration: number;
  currentTime: number;
  shouldRotate90: boolean;
  showControls: boolean;
  localPlaying: boolean;
  isMuted: boolean;
  volume: number;
  hlsAudioTracks: { id: number; name: string; lang: string; default?: boolean }[];
  selectedHlsAudioTrack: number;
  qualityLevels: { index: number; height: number; bitrate?: number }[];
  selectedQuality: number;
  autoActiveHeight: number | null;
  activeHudMenu: 'quality' | 'audio' | 'cc' | null;
  setActiveHudMenu: React.Dispatch<React.SetStateAction<'quality' | 'audio' | 'cc' | null>>;
  canUseNativePiPOrCast: boolean;
  isInPiP: boolean;
  isFullscreen: boolean;
  isHorizontalFullscreen: boolean;
  forceLandscapeRotation: boolean;
  revealControls: () => void;
  onScrub: (nextSec: number) => void;
  onTogglePlay: (e?: React.MouseEvent) => void;
  onToggleMute: (e: React.MouseEvent) => void;
  onVolumeSlider: (val: number) => void;
  onSelectHlsAudioTrack: (trackId: number) => void;
  onChangeQuality: (levelIndex: number) => void;
  onTogglePiP: (e: React.MouseEvent) => void;
  onToggleLandscapeRotation: (e?: React.MouseEvent) => void;
  onToggleFullscreen: (e?: React.MouseEvent) => void;
  isTouchLocked?: boolean;
  onSeekRelative?: (delta: number, e?: React.MouseEvent) => void;
  subtitleTracks?: SubtitleTrackItem[];
  activeSubId?: string;
  onSelectSubtitleTrack?: (trackId: string) => void;
  subtitleFileInputRef?: React.RefObject<HTMLInputElement | null>;
  liveDvrEnabled?: boolean;
  dvrRange?: { start: number; end: number } | null;
  onJumpToLive?: (e?: React.MouseEvent) => void;
  onReplay25s?: (e?: React.MouseEvent) => void;
  onOpenInstantClip?: (e?: React.MouseEvent) => void;
  goalTimelinePins?: {
    id: string;
    second: number;
    minuteLabel: string;
    title: string;
  }[];
}

export interface GoalTimelinePin {
  id: string;
  second: number;
  minuteLabel: string;
  title: string;
}

export const PlayerTransportBar: React.FC<PlayerTransportBarProps> = ({
  lang,
  mode,
  isLive,
  duration,
  currentTime,
  shouldRotate90,
  showControls,
  localPlaying,
  isMuted,
  volume,
  hlsAudioTracks,
  selectedHlsAudioTrack,
  qualityLevels,
  selectedQuality,
  autoActiveHeight,
  activeHudMenu,
  setActiveHudMenu,
  canUseNativePiPOrCast,
  isInPiP,
  isFullscreen,
  isHorizontalFullscreen,
  forceLandscapeRotation,
  revealControls,
  onScrub,
  onTogglePlay,
  onToggleMute,
  onVolumeSlider,
  onSelectHlsAudioTrack,
  onChangeQuality,
  onToggleLandscapeRotation,
  onToggleFullscreen,
  isTouchLocked = false,
  onSeekRelative,
  subtitleTracks = [],
  activeSubId = 'off',
  onSelectSubtitleTrack,
  subtitleFileInputRef,
  liveDvrEnabled = false,
  dvrRange = null,
  onJumpToLive,
  onReplay25s,
  onOpenInstantClip,
  goalTimelinePins = [],
}) => {
  const t = UI_COPY[lang];
  const controlsActive = showControls && !isTouchLocked;
  const isStageFullscreen = isFullscreen || isHorizontalFullscreen;
  const activeSubTrack =
    activeSubId && activeSubId !== 'off'
      ? subtitleTracks.find((s) => s.id === activeSubId)
      : undefined;
  const menuHeightClass = shouldRotate90
    ? 'max-h-[min(190px,46vw)]'
    : 'max-h-[min(220px,calc(100dvh-6.25rem))]';
  const showDvrScrubber = Boolean(isLive && liveDvrEnabled && dvrRange && dvrRange.end > dvrRange.start + 1);
  const dvrBehindSec = showDvrScrubber && dvrRange ? Math.max(0, Math.round(dvrRange.end - currentTime)) : 0;
  const isBehindLive = showDvrScrubber && dvrBehindSec > 6;

  return (
    <div
      data-player-transport-bar="true"
      className={`pointer-events-none absolute bottom-0 inset-x-0 ${
        activeHudMenu ? 'z-50' : 'z-30'
      } pt-3 bg-gradient-to-t from-black/90 via-black/60 to-transparent transition-opacity duration-300 ${
        shouldRotate90
          ? 'pl-[max(0.75rem,env(safe-area-inset-top))] pr-[max(0.75rem,env(safe-area-inset-bottom))] pb-2'
          : 'px-2.5 sm:px-5 pl-[max(0.625rem,env(safe-area-inset-left))] pr-[max(0.625rem,env(safe-area-inset-right))] pb-[max(0.5rem,env(safe-area-inset-bottom))] sm:pb-3'
      } ${controlsActive ? 'opacity-100' : 'opacity-0'}`}
    >
      {/* Protected Legible Timeline Scrubber (VOD + Live DVR 10m, Rotation-aware for 90deg Landscape) */}
      {((!isLive && duration > 0) || showDvrScrubber) && (() => {
        const minSec = showDvrScrubber && dvrRange ? dvrRange.start : 0;
        const maxSec = showDvrScrubber && dvrRange ? dvrRange.end : Math.max(1, duration);
        const span = Math.max(1, maxSec - minSec);
        const clampedVal = Math.max(minSec, Math.min(maxSec, currentTime));
        const pct = Math.min(100, Math.max(0, ((clampedVal - minSec) / span) * 100));
        return (
          <div
            onClick={(e) => {
              e.stopPropagation();
              if (!shouldRotate90) return;
              const rect = e.currentTarget.getBoundingClientRect();
              const ratio = Math.max(
                0,
                Math.min(1, (e.clientY - rect.top) / Math.max(1, rect.height))
              );
              onScrub(Math.round(minSec + ratio * span));
            }}
            onTouchMove={(e) => {
              if (!shouldRotate90 || !e.touches[0]) return;
              e.stopPropagation();
              const rect = e.currentTarget.getBoundingClientRect();
              const ratio = Math.max(
                0,
                Math.min(1, (e.touches[0].clientY - rect.top) / Math.max(1, rect.height))
              );
              onScrub(Math.round(minSec + ratio * span));
            }}
            className={`relative h-7 flex items-center px-1 mb-0.5 ${
              controlsActive ? 'pointer-events-auto' : 'pointer-events-none'
            }`}
          >
            <div className="relative w-full h-1.5 rounded-full bg-white/25 overflow-hidden pointer-events-none shadow-inner">
              <div
                className={`h-full rounded-full transition-[width] duration-100 ${
                  showDvrScrubber
                    ? 'bg-gradient-to-r from-rose-500 to-amber-400'
                    : 'bg-gradient-to-r from-[#9146FF] to-[#38BDF8]'
                }`}
                style={{ width: `${pct}%` }}
              />
            </div>
            <input
              type="range"
              min={minSec}
              max={maxSec}
              step={1}
              value={clampedVal}
              onChange={(e) => onScrub(Number(e.target.value))}
              aria-label={
                showDvrScrubber
                  ? pickLang(lang, { es: 'Línea de tiempo DVR 10m', ca: 'Línia DVR 10m', en: 'Live DVR timeline' })
                  : pickLang(lang, { es: 'Línea de tiempo', ca: 'Línia de temps', en: 'Timeline' })
              }
              className="absolute inset-x-1 inset-y-0 w-[calc(100%-0.5rem)] h-full cinema-range cinema-range-overlay z-10"
            />
            {goalTimelinePins.length > 0 &&
              goalTimelinePins.map((pin) => {
                if (pin.second < minSec || pin.second > maxSec) return null;
                const pinPct = Math.min(100, Math.max(0, ((pin.second - minSec) / span) * 100));
                return (
                  <button
                    key={pin.id}
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      triggerHaptic('medium');
                      onScrub(pin.second);
                    }}
                    title={`⚽ ¡Gol! ${pin.title} (${pin.minuteLabel})`}
                    className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 z-20 w-4 h-4 rounded-full bg-amber-400 border border-black flex items-center justify-center text-[9px] shadow-[0_0_8px_rgba(251,191,36,0.8)] hover:scale-125 transition-transform cursor-pointer"
                    style={{ left: `${pinPct}%` }}
                  >
                    ⚽
                  </button>
                );
              })}
          </div>
        );
      })()}

      <div
        onClick={(e) => e.stopPropagation()}
        className={`flex items-center justify-between gap-1.5 min-w-0 ${
          controlsActive ? 'pointer-events-auto' : 'pointer-events-none'
        }`}
      >
        {/* Left Cluster: Play/Pause (desktop) + Mute/Volume + Timecode */}
        <div className="flex items-center gap-0.5 sm:gap-1 min-w-0 shrink-0">
          <button
            type="button"
            onClick={onTogglePlay}
            className="hidden sm:flex min-h-[42px] min-w-[42px] rounded-2xl hover:bg-white/12 items-center justify-center text-white active:scale-90 transition-all cursor-pointer shrink-0"
            aria-label={
              localPlaying
                ? pickLang(lang, { es: 'Pausar', ca: 'Pausar', en: 'Pause' })
                : pickLang(lang, { es: 'Reproducir', ca: 'Reproduir', en: 'Play' })
            }
          >
            {localPlaying ? (
              <RiffanPauseIcon size={20} tone="current" />
            ) : (
              <RiffanPlayIcon size={20} tone="current" />
            )}
          </button>

          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={onToggleMute}
              className="min-h-[38px] sm:min-h-[42px] min-w-[34px] sm:min-w-[44px] rounded-2xl hover:bg-white/12 flex items-center justify-center text-white active:scale-90 transition-all cursor-pointer"
              aria-label={pickLang(lang, {
                es: 'Silenciar',
                ca: 'Silenciar',
                en: 'Mute',
              })}
            >
              <RiffanVolumeIcon
                size={20}
                muted={isMuted || volume === 0}
                tone="current"
                className={isMuted || volume === 0 ? 'text-rose-400' : ''}
              />
            </button>
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={isMuted ? 0 : volume}
              onChange={(e) => onVolumeSlider(Number(e.target.value))}
              aria-label={pickLang(lang, {
                es: 'Volumen',
                ca: 'Volum',
                en: 'Volume',
              })}
              className="hidden md:block w-20 cinema-range"
            />
          </div>

          {isLive ? (
            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={onJumpToLive}
                title={pickLang(lang, {
                  es: 'Ir al borde del directo',
                  ca: 'Anar al directe',
                  en: 'Jump to live edge',
                })}
                className="flex items-center gap-1.5 pl-1 pr-2 py-1 rounded-xl hover:bg-white/10 text-[11px] sm:text-xs font-bold text-white whitespace-nowrap cursor-pointer transition-colors"
              >
                <span
                  className={`w-2 h-2 rounded-full ${
                    isBehindLive ? 'bg-amber-400' : 'bg-[#EB0400]'
                  }`}
                />
                {isBehindLive ? (
                  <span className="font-mono tabular-nums text-amber-300">
                    -{formatTimecode(dvrBehindSec)} · Ir al directo
                  </span>
                ) : (
                  <span>
                    {t.liveNow}
                    {liveDvrEnabled ? ' · DVR' : ''}
                  </span>
                )}
              </button>
              {(onReplay25s || onSeekRelative) && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    triggerHaptic('light');
                    if (onReplay25s) {
                      onReplay25s(e);
                    } else if (onSeekRelative) {
                      onSeekRelative(-25, e);
                    }
                  }}
                  title={pickLang(lang, {
                    es: 'Repetición instantánea -25s',
                    ca: 'Repetició instantània -25s',
                    en: 'Instant replay -25s',
                  })}
                  className="min-h-[38px] px-2.5 rounded-xl bg-white/10 hover:bg-white/20 border border-white/15 text-[11px] font-mono font-bold text-white inline-flex items-center gap-1 cursor-pointer active:scale-95 transition-colors whitespace-nowrap"
                >
                  <RotateCcw className="w-3.5 h-3.5 shrink-0" />
                  <span>-25s</span>
                </button>
              )}
            </div>
          ) : (
            <div className="text-[11px] sm:text-xs font-mono tabular-nums text-zinc-200 pl-0.5 whitespace-nowrap shrink-0">
              {formatTimecode(currentTime)}
              <span className="text-zinc-500 mx-0.5">/</span>
              {formatTimecode(duration)}
            </div>
          )}
        </div>

        {/* Right Cluster: Clip MP4 + CC + HUD Audio Track + Video Quality + Orientation Rotate + Fullscreen */}
        <div className="relative flex items-center gap-1 shrink-0">
          {onOpenInstantClip && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                triggerHaptic('light');
                onOpenInstantClip(e);
              }}
              aria-label="Crear Clip MP4"
              title="Crear Clip MP4 con marca de agua RiffanTV"
              className="min-h-[38px] sm:min-h-[40px] px-2 sm:px-2.5 rounded-2xl bg-[#9146FF]/85 hover:bg-[#9146FF] text-[11px] font-bold text-white flex items-center gap-1 transition-all cursor-pointer whitespace-nowrap"
            >
              <Scissors className="w-3.5 h-3.5 shrink-0" />
              <span className="hidden sm:inline">Clip</span>
            </button>
          )}
          {!isLive && onSelectSubtitleTrack && (
            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  triggerHaptic('light');
                  revealControls();
                  setActiveHudMenu((prev) => (prev === 'cc' ? null : 'cc'));
                }}
                aria-label={pickLang(lang, { es: 'Subtítulos', ca: 'Subtítols', en: 'Subtitles' })}
                aria-expanded={activeHudMenu === 'cc'}
                className={`min-h-[38px] sm:min-h-[40px] px-2 sm:px-2.5 rounded-2xl text-[11px] font-bold flex items-center gap-1 transition-all cursor-pointer whitespace-nowrap ${
                  activeHudMenu === 'cc' || activeSubTrack
                    ? 'bg-[#9146FF] text-white'
                    : 'bg-white/10 hover:bg-white/18 text-zinc-100'
                }`}
              >
                <Subtitles className="w-3.5 h-3.5 shrink-0" />
                <span>
                  {activeSubTrack ? (
                    <>
                      CC
                      <span className={isStageFullscreen ? 'inline' : 'hidden sm:inline'}>
                        {` · ${String(activeSubTrack.lang || 'SUB').toUpperCase()}`}
                      </span>
                    </>
                  ) : (
                    'CC'
                  )}
                </span>
              </button>

              {activeHudMenu === 'cc' && (
                <div
                  role="menu"
                  aria-label={pickLang(lang, { es: 'Subtítulos', ca: 'Subtítols', en: 'Subtitles' })}
                  className={`absolute bottom-full right-0 mb-2 w-64 max-w-[calc(100vw-2rem)] ${menuHeightClass} flex flex-col rounded-2xl bg-[#0E0F16] border border-white/20 shadow-[0_18px_45px_rgba(0,0,0,0.94)] z-50 overflow-hidden`}
                >
                  <div className="shrink-0 p-1.5 border-b border-white/[0.08]">
                    <button
                      type="button"
                      role="menuitemradio"
                      aria-checked={activeSubId === 'off'}
                      onClick={() => {
                        triggerHaptic('light');
                        onSelectSubtitleTrack('off');
                        setActiveHudMenu(null);
                      }}
                      className={`w-full min-h-[36px] px-2.5 rounded-xl text-xs font-semibold flex items-center justify-between gap-2 text-left cursor-pointer transition-colors ${
                        activeSubId === 'off'
                          ? 'bg-[#9146FF] text-white'
                          : 'text-zinc-200 hover:bg-white/10'
                      }`}
                    >
                      <span>
                        {pickLang(lang, {
                          es: 'Desactivar subtítulos',
                          ca: 'Desactivar subtítols',
                          en: 'Subtitles off',
                        })}
                      </span>
                      {activeSubId === 'off' && <Check className="w-3.5 h-3.5 shrink-0" />}
                    </button>
                  </div>

                  <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain custom-scrollbar p-1.5 space-y-0.5">
                    {subtitleTracks.length === 0 ? (
                      <div className="px-2.5 py-2 text-[11px] text-zinc-400">
                        {pickLang(lang, {
                          es: 'Sin subtítulos remotos detectados',
                          ca: 'Sense subtítols remots detectats',
                          en: 'No remote subtitles found',
                        })}
                      </div>
                    ) : (
                      subtitleTracks.map((st) => {
                        const isSelected = activeSubId === st.id;
                        return (
                          <button
                            key={st.id}
                            type="button"
                            role="menuitemradio"
                            aria-checked={isSelected}
                            onClick={() => {
                              triggerHaptic('light');
                              onSelectSubtitleTrack(st.id);
                              setActiveHudMenu(null);
                            }}
                            className={`w-full min-h-[36px] px-2.5 rounded-xl text-xs font-semibold flex items-center justify-between gap-2 text-left cursor-pointer transition-colors ${
                              isSelected
                                ? 'bg-[#9146FF] text-white'
                                : 'text-zinc-200 hover:bg-white/10'
                            }`}
                          >
                            <div className="flex items-center gap-1.5 min-w-0">
                              <span className="px-1.5 py-0.5 rounded bg-white/10 text-[10px] font-mono font-bold shrink-0">
                                {String(st.lang || 'SUB').toUpperCase()}
                              </span>
                              <span className="truncate">{st.label}</span>
                            </div>
                            {isSelected && <Check className="w-3.5 h-3.5 shrink-0" />}
                          </button>
                        );
                      })
                    )}
                  </div>

                  {subtitleFileInputRef && (
                    <div className="shrink-0 p-1.5 border-t border-white/[0.08]">
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setActiveHudMenu(null);
                          subtitleFileInputRef.current?.click();
                        }}
                        className="w-full min-h-[36px] px-2.5 rounded-xl hover:bg-white/10 text-left text-xs font-semibold text-sky-300 flex items-center gap-2 cursor-pointer transition-colors"
                      >
                        <Upload className="w-3.5 h-3.5 shrink-0" />
                        <span className="truncate">
                          {pickLang(lang, {
                            es: 'Cargar .SRT / .VTT local',
                            ca: 'Carregar .SRT / .VTT local',
                            en: 'Load local .SRT / .VTT',
                          })}
                        </span>
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {mode === 'hls' && hlsAudioTracks.length > 1 && (
            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  triggerHaptic('light');
                  revealControls();
                  setActiveHudMenu((prev) => (prev === 'audio' ? null : 'audio'));
                }}
                aria-label={t.audioTrackLabel}
                aria-expanded={activeHudMenu === 'audio'}
                className={`min-h-[40px] px-2.5 rounded-2xl text-[11px] font-bold flex items-center gap-1.5 transition-all cursor-pointer whitespace-nowrap ${
                  activeHudMenu === 'audio'
                    ? 'bg-[#9146FF] text-white'
                    : 'bg-white/10 hover:bg-white/18 text-zinc-100'
                }`}
              >
                <AudioLines className="w-3.5 h-3.5 shrink-0" />
                <span className="hidden sm:inline max-w-[84px] truncate">
                  {hlsAudioTracks.find((tr) => tr.id === selectedHlsAudioTrack)?.lang ||
                    hlsAudioTracks.find((tr) => tr.id === selectedHlsAudioTrack)?.name ||
                    t.audioTrackLabel}
                </span>
              </button>

              {activeHudMenu === 'audio' && (
                <div
                  role="menu"
                  aria-label={t.audioTrackLabel}
                  className={`absolute bottom-full right-0 mb-2 w-48 ${menuHeightClass} overflow-y-auto overscroll-contain custom-scrollbar p-1.5 rounded-2xl bg-[#141418]/98 backdrop-blur-2xl border border-white/15 shadow-[0_18px_45px_rgba(0,0,0,0.85)] z-50 space-y-0.5`}
                >
                  <div className="px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-zinc-400">
                    {t.audioTrackEmbedded}
                  </div>
                  {hlsAudioTracks.map((tr) => {
                    const isSelected = tr.id === selectedHlsAudioTrack;
                    return (
                      <button
                        key={tr.id}
                        type="button"
                        role="menuitemradio"
                        aria-checked={isSelected}
                        onClick={() => onSelectHlsAudioTrack(tr.id)}
                        className={`w-full min-h-[36px] px-2.5 rounded-xl text-xs font-semibold flex items-center justify-between gap-2 text-left cursor-pointer transition-colors ${
                          isSelected
                            ? 'bg-[#9146FF] text-white'
                            : 'text-zinc-200 hover:bg-white/10'
                        }`}
                      >
                        <span className="truncate">{tr.name}</span>
                        {tr.lang && (
                          <span className="text-[10px] font-mono opacity-80 shrink-0">
                            {tr.lang}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {mode === 'hls' && qualityLevels.length > 0 && (
            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  triggerHaptic('light');
                  revealControls();
                  setActiveHudMenu((prev) => (prev === 'quality' ? null : 'quality'));
                }}
                aria-label={t.qualityLabel}
                aria-expanded={activeHudMenu === 'quality'}
                className={`min-h-[38px] sm:min-h-[40px] px-2 sm:px-2.5 rounded-2xl text-[11px] font-mono font-bold flex items-center gap-1 transition-all cursor-pointer whitespace-nowrap ${
                  activeHudMenu === 'quality'
                    ? 'bg-[#9146FF] text-white'
                    : 'bg-white/10 hover:bg-white/18 text-zinc-100'
                }`}
              >
                <Settings2 className="w-3.5 h-3.5 shrink-0" />
                <span>
                  {selectedQuality === -1 ? (
                    autoActiveHeight ? (
                      <>
                        <span className="hidden sm:inline">{t.qualityAuto} · </span>
                        {autoActiveHeight}p
                      </>
                    ) : (
                      t.qualityAuto
                    )
                  ) : (
                    `${qualityLevels.find((q) => q.index === selectedQuality)?.height || ''}p`
                  )}
                </span>
              </button>

              {activeHudMenu === 'quality' && (
                <div
                  role="menu"
                  aria-label={t.qualityLabel}
                  className={`absolute bottom-full right-0 mb-2 w-44 ${menuHeightClass} overflow-y-auto overscroll-contain custom-scrollbar p-1.5 rounded-2xl bg-[#141418]/98 backdrop-blur-2xl border border-white/15 shadow-[0_18px_45px_rgba(0,0,0,0.85)] z-50 space-y-0.5`}
                >
                  <div className="px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-zinc-400">
                    {t.qualityLabel}
                  </div>
                  <button
                    type="button"
                    role="menuitemradio"
                    aria-checked={selectedQuality === -1}
                    onClick={() => onChangeQuality(-1)}
                    className={`w-full min-h-[36px] px-2.5 rounded-xl text-xs font-semibold flex items-center justify-between gap-2 cursor-pointer transition-colors ${
                      selectedQuality === -1
                        ? 'bg-[#9146FF] text-white'
                        : 'text-zinc-200 hover:bg-white/10'
                    }`}
                  >
                    <span>{t.qualityAuto}</span>
                    {autoActiveHeight && selectedQuality === -1 && (
                      <span className="font-mono text-[10px] opacity-80">
                        {autoActiveHeight}p
                      </span>
                    )}
                  </button>
                  {qualityLevels.map((q) => {
                    const isSelected = selectedQuality === q.index;
                    return (
                      <button
                        key={q.index}
                        type="button"
                        role="menuitemradio"
                        aria-checked={isSelected}
                        onClick={() => onChangeQuality(q.index)}
                        className={`w-full min-h-[36px] px-2.5 rounded-xl text-xs font-mono font-semibold flex items-center justify-between gap-2 cursor-pointer transition-colors ${
                          isSelected
                            ? 'bg-[#9146FF] text-white'
                            : 'text-zinc-200 hover:bg-white/10'
                        }`}
                      >
                        <span>{q.height}p</span>
                        {q.height >= 1080 && (
                          <span className="text-[10px] font-sans opacity-80">FHD</span>
                        )}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {isStageFullscreen && (
            <button
              type="button"
              onClick={onToggleLandscapeRotation}
              className={`min-h-[38px] sm:min-h-[42px] min-w-[36px] sm:min-w-[42px] rounded-2xl flex items-center justify-center transition-all active:scale-90 cursor-pointer ${
                forceLandscapeRotation
                  ? 'bg-[#9146FF]/25 text-[#A78BFA] border border-[#9146FF]/50'
                  : 'hover:bg-white/12 text-white'
              }`}
              title={pickLang(lang, {
                es: 'Girar pantalla en horizontal (16:9)',
                ca: 'Girar pantalla en horitzontal (16:9)',
                en: 'Rotate landscape (16:9)',
              })}
              aria-label={pickLang(lang, {
                es: 'Girar en horizontal',
                ca: 'Girar en horitzontal',
                en: 'Rotate landscape',
              })}
            >
              <RotateCw className="w-4 h-4" />
            </button>
          )}

          <button
            type="button"
            onClick={onToggleFullscreen}
            className="min-h-[38px] sm:min-h-[42px] min-w-[36px] sm:min-w-[42px] rounded-2xl hover:bg-white/12 flex items-center justify-center text-white active:scale-90 transition-all cursor-pointer shrink-0"
            title={pickLang(lang, {
              es: 'Pantalla completa horizontal',
              ca: 'Pantalla completa horitzontal',
              en: 'Landscape fullscreen',
            })}
            aria-label={pickLang(lang, {
              es: 'Pantalla completa',
              ca: 'Pantalla completa',
              en: 'Fullscreen',
            })}
          >
            {isFullscreen || isHorizontalFullscreen ? (
              <RiffanExitFullscreenIcon size={16} tone="current" />
            ) : (
              <RiffanFullscreenIcon size={16} tone="current" />
            )}
          </button>
        </div>
      </div>
    </div>
  );
};
