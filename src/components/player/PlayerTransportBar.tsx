import React from 'react';
import { MotionPlayIcon } from '../../design-system/primitives/MotionPlayIcon';
import { AudioLines, Check, Maximize, Minimize, Pause, Play, RotateCcw, RotateCw, Scissors, Settings2, Subtitles, Upload, Volume2, VolumeX } from 'lucide-react';
import type { AppLanguage, SubtitleTrackItem, VideoState } from '../../types';
import { UI_COPY, pickLang } from '../../utils/i18n';
import { triggerHaptic } from '../../utils/haptics';
import { formatTimecode } from './playerTypes';
import { PlayerOptionsDialog } from './PlayerOptionsDialog';
import { useCineStore } from '../../core/cine/useCineStore';

const ScrubberBufferBar: React.FC = () => {
  const ratio = useCineStore((s) => s.playerBufferRatio);
  if (ratio <= 0.005) return null;
  return (
    <span
      aria-hidden="true"
      data-testid="player-buffer-bar"
      className="rtv-seek-buffer-fill pointer-events-none"
      style={{ transform: `scaleX(${Math.min(1, ratio)})` }}
    />
  );
};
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
  const transportRef = React.useRef<HTMLDivElement>(null);
  const dragRef = React.useRef<{ pointerId: number; value: number; start: number; end: number } | null>(null);
  const [previewTime, setPreviewTime] = React.useState<number | null>(null);
  const [hoverTime, setHoverTime] = React.useState<number | null>(null);
  const pointerSupported = typeof window !== 'undefined' && 'PointerEvent' in window;
  const finiteDuration = Number.isFinite(duration) && duration > 0;
  const safeTime = Number.isFinite(currentTime) ? Math.max(0, currentTime) : 0;
  const displayTime = previewTime ?? (finiteDuration && !isLive ? Math.min(duration, safeTime) : safeTime);
  React.useEffect(() => {
    if (!showControls || isTouchLocked) {
      dragRef.current = null;
      setPreviewTime(null);
      setHoverTime(null);
    }
  }, [showControls, isTouchLocked]);
  const t = UI_COPY[lang];
  const controlsActive = showControls && !isTouchLocked;
  const isStageFullscreen = isFullscreen || isHorizontalFullscreen;
  const activeSubTrack =
    activeSubId && activeSubId !== 'off'
      ? subtitleTracks.find((s) => s.id === activeSubId)
      : undefined;
  const showDvrScrubber = Boolean(isLive && liveDvrEnabled && dvrRange && Number.isFinite(dvrRange.start) && Number.isFinite(dvrRange.end) && dvrRange.end > dvrRange.start + 1);
  const dvrBehindSec = showDvrScrubber && dvrRange ? Math.max(0, Math.round(dvrRange.end - safeTime)) : 0;
  const isBehindLive = showDvrScrubber && dvrBehindSec > 6;

  return (
    <div
      ref={transportRef}
      data-player-transport-bar="true"
      aria-hidden={!controlsActive}
      inert={!controlsActive}
      onFocusCapture={revealControls}
      className={`rtv-transport-bar ${isLive ? 'rtv-transport-live' : 'rtv-transport-vod'} pointer-events-none absolute bottom-0 inset-x-0 ${
        activeHudMenu ? 'z-50' : 'z-30'
      } pt-3 bg-gradient-to-t from-black/90 via-black/60 to-transparent transition-opacity duration-300 ${
        shouldRotate90
          ? 'pl-[max(0.75rem,env(safe-area-inset-top))] pr-[max(0.75rem,env(safe-area-inset-bottom))] pb-2'
          : 'px-2.5 sm:px-5 pl-[max(0.625rem,env(safe-area-inset-left))] pr-[max(0.625rem,env(safe-area-inset-right))] pb-[max(0.5rem,env(safe-area-inset-bottom))] sm:pb-3'
      } ${controlsActive ? 'opacity-100' : 'opacity-0 invisible'}`}
    >
      {/* Protected Legible Timeline Scrubber (VOD + Live DVR 10m, Rotation-aware for 90deg Landscape) */}
      {((!isLive && finiteDuration) || showDvrScrubber) && (() => {
        const minSec = showDvrScrubber && dvrRange ? dvrRange.start : 0;
        const maxSec = showDvrScrubber && dvrRange ? dvrRange.end : duration;
        const span = Math.max(0.001, maxSec - minSec);
        const clampedVal = Math.max(minSec, Math.min(maxSec, displayTime));
        const pct = Math.min(100, Math.max(0, ((clampedVal - minSec) / span) * 100));
        const tooltipSec = previewTime ?? hoverTime;
        const tooltipPct = tooltipSec === null ? pct : Math.max(0, Math.min(100, (tooltipSec - minSec) / span * 100));
        return (
          <div className="rtv-transport-timeline-row">
          <div
            onClick={(e) => e.stopPropagation()}
            onPointerDown={(e) => {
              if (!pointerSupported || !controlsActive || e.button !== 0 || !e.isPrimary || (e.target as HTMLElement).closest('button')) return;
              e.stopPropagation();
              const rect = e.currentTarget.getBoundingClientRect();
              const ratio = shouldRotate90 ? (e.clientY - rect.top) / Math.max(1, rect.height) : (e.clientX - rect.left) / Math.max(1, rect.width);
              const value = minSec + Math.max(0, Math.min(1, ratio)) * span;
              try { e.currentTarget.setPointerCapture(e.pointerId); } catch { return; }
              dragRef.current = { pointerId: e.pointerId, value, start: minSec, end: maxSec };
              setPreviewTime(value);
              revealControls();
            }}
            onPointerMove={(e) => {
              const drag = dragRef.current;
              const rect = e.currentTarget.getBoundingClientRect();
              if (!drag) {
                if (controlsActive && e.pointerType === 'mouse') {
                  const ratio = shouldRotate90 ? (e.clientY - rect.top) / Math.max(1, rect.height) : (e.clientX - rect.left) / Math.max(1, rect.width);
                  setHoverTime(minSec + Math.max(0, Math.min(1, ratio)) * span);
                }
                return;
              }
              if (drag.pointerId !== e.pointerId) return;
              e.stopPropagation();
              const ratio = shouldRotate90 ? (e.clientY - rect.top) / Math.max(1, rect.height) : (e.clientX - rect.left) / Math.max(1, rect.width);
              drag.value = drag.start + Math.max(0, Math.min(1, ratio)) * (drag.end - drag.start);
              setPreviewTime(drag.value);
              revealControls();
            }}
            onPointerUp={(e) => {
              const drag = dragRef.current;
              if (!drag || drag.pointerId !== e.pointerId) return;
              e.stopPropagation();
              try {
                if (e.currentTarget.hasPointerCapture(e.pointerId)) {
                  e.currentTarget.releasePointerCapture(e.pointerId);
                }
              } catch {
                // Ignore pointer release errors when target detached
              }
              dragRef.current = null;
              setPreviewTime(null);
              triggerHaptic('light');
              onScrub(Math.max(minSec, Math.min(maxSec, drag.value)));
              revealControls();
            }}
            onPointerLeave={() => setHoverTime(null)}
            onPointerCancel={() => { dragRef.current = null; setPreviewTime(null); setHoverTime(null); }}
            onLostPointerCapture={() => { dragRef.current = null; setPreviewTime(null); }}
            data-scrubbing={previewTime !== null ? 'true' : 'false'}
            style={{ touchAction: pointerSupported ? 'none' : undefined }}
            className={`rtv-transport-scrubber group/scrub relative h-7 flex items-center px-1 mb-0.5 ${
              controlsActive ? 'pointer-events-auto cursor-pointer' : 'pointer-events-none'
            }`}
          >
            {tooltipSec !== null && (
              <span
                aria-hidden="true"
                className="rtv-obsidian-seek-tooltip pointer-events-none absolute -top-7 px-2 py-0.5 rounded-md bg-black/85 text-[11px] font-semibold text-white tabular-nums shadow-lg whitespace-nowrap"
                style={{ left: `${Math.min(95, Math.max(5, tooltipPct))}%` }}
              >
                {formatTimecode(showDvrScrubber ? Math.max(0, tooltipSec - minSec) : tooltipSec)}
              </span>
            )}
            <div className="rtv-seek-track rtv-motion-seek-track relative w-full h-1.5 group-hover/scrub:h-2 rounded-full bg-white/22 pointer-events-none overflow-visible">
              {!showDvrScrubber && <ScrubberBufferBar />}
              <div
                className={`relative z-[2] h-full w-full rounded-full rtv-motion-seek-fill ${
                  showDvrScrubber
                    ? 'bg-[#E50914]'
                    : 'rtv-obsidian-seek-fill bg-[#c7a6ff]'
                }`}
                style={{ transform: `scaleX(${pct / 100})` }}
              />
              <span
                className="rtv-seek-thumb rtv-motion-seek-thumb"
                style={{
                  left: `${pct}%`,
                  position: 'absolute',
                  top: '50%',
                  width: 12,
                  height: 12,
                  borderRadius: '50%',
                  background: 'white',
                  boxShadow: '0 2px 8px rgba(0,0,0,0.65)',
                  transform: 'translate(-50%, -50%)',
                }}
              />
            </div>
            <input
              type="range"
              tabIndex={controlsActive ? 0 : -1}
              min={minSec}
              max={maxSec}
              step={1}
              value={clampedVal}
              onChange={(e) => { if (!dragRef.current) onScrub(Number(e.target.value)); }}
              style={{ opacity: 0, pointerEvents: pointerSupported ? 'none' : undefined }}
              aria-valuetext={formatTimecode(showDvrScrubber ? clampedVal - minSec : clampedVal)}
              aria-label={
                showDvrScrubber
                  ? pickLang(lang, { es: 'Línea de tiempo DVR', ca: 'Línia DVR', en: 'Live DVR timeline' })
                  : pickLang(lang, { es: 'Línea de tiempo', ca: 'Línia de temps', en: 'Timeline' })
              }
              className="rtv-seek-input absolute inset-x-1 inset-y-0 w-[calc(100%-0.5rem)] h-full z-10"
            />
            {goalTimelinePins.length > 0 &&
              goalTimelinePins.map((pin) => {
                if (!Number.isFinite(pin.second) || pin.second < minSec || pin.second > maxSec) return null;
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
                    title={`${pin.title} (${pin.minuteLabel})`}
                    aria-label={`${pickLang(lang, { es: 'Gol', ca: 'Gol', en: 'Goal' })}: ${pin.title} (${pin.minuteLabel})`}
                    className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 z-20 w-3.5 h-3.5 rounded-full bg-amber-400 ring-2 ring-black shadow-[0_0_10px_rgba(251,191,36,0.7)] hover:scale-125 transition-transform cursor-pointer"
                    style={{ left: `${pinPct}%` }}
                  />
                );
              })}
          </div>
          {!isLive && <span className="rtv-compact-timecode tabular-nums" aria-hidden="true">{formatTimecode(displayTime)} / {(finiteDuration ? formatTimecode(duration) : '–:––')}</span>}
          </div>
        );
      })()}

      <div
        onClick={(e) => e.stopPropagation()}
        className={`rtv-transport-groups flex flex-wrap items-center justify-between gap-1.5 min-w-0 ${
          controlsActive ? 'pointer-events-auto' : 'pointer-events-none'
        }`}
      >
        {/* Left Cluster: Play/Pause (desktop) + Mute/Volume + Timecode */}
        <div className="rtv-transport-left flex items-center gap-0.5 sm:gap-1 min-w-0 shrink-0">
          <button
            type="button"
            onClick={onTogglePlay}
            className="hidden sm:flex min-h-[40px] min-w-[40px] rounded-xl hover:bg-white/14 items-center justify-center text-white active:scale-90 transition-all cursor-pointer shrink-0"
            title={
              localPlaying
                ? pickLang(lang, { es: 'Pausar (Espacio)', ca: 'Pausar (Espai)', en: 'Pause (Space)' })
                : pickLang(lang, { es: 'Reproducir (Espacio)', ca: 'Reproduir (Espai)', en: 'Play (Space)' })
            }
            aria-label={
              localPlaying
                ? pickLang(lang, { es: 'Pausar', ca: 'Pausar', en: 'Pause' })
                : pickLang(lang, { es: 'Reproducir', ca: 'Reproduir', en: 'Play' })
            }
          >
            <MotionPlayIcon playing={localPlaying} size={21}/>
          </button>

          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={onToggleMute}
              className="min-h-10 min-w-10 rounded-xl hover:bg-white/14 flex items-center justify-center text-white active:scale-90 transition-all cursor-pointer"
              title={isMuted || volume === 0 ? pickLang(lang,{es:'Activar sonido (M)',ca:'Activar so (M)',en:'Unmute (M)'}) : pickLang(lang,{es:'Silenciar (M)',ca:'Silenciar (M)',en:'Mute (M)'})}
              aria-label={isMuted || volume === 0 ? pickLang(lang,{es:'Activar sonido',ca:'Activar so',en:'Unmute'}) : pickLang(lang,{es:'Silenciar',ca:'Silenciar',en:'Mute'})}
            >
              {isMuted || volume === 0 ? <VolumeX size={21} aria-hidden="true"/> : <Volume2 size={21} aria-hidden="true"/>}
            </button>
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={isMuted ? 0 : volume}
              onChange={(e) => onVolumeSlider(Number(e.target.value))}
              aria-valuetext={`${Math.round((isMuted ? 0 : volume) * 100)} %`}
              title={`${Math.round((isMuted ? 0 : volume) * 100)} %`}
              aria-label={pickLang(lang, {
                es: 'Volumen',
                ca: 'Volum',
                en: 'Volume',
              })}
              className="hidden md:block w-20 cinema-range"
            />
          </div>

          {isLive ? (
            <div className="rtv-live-status flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={onJumpToLive}
                title={pickLang(lang, {
                  es: 'Ir al borde del directo',
                  ca: 'Anar al directe',
                  en: 'Jump to live edge',
                })}
                className={`flex items-center gap-1.5 px-2 sm:px-2.5 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                  isBehindLive
                    ? 'bg-amber-500/20 hover:bg-amber-500/30 text-amber-200'
                    : 'hover:bg-white/14 text-white'
                }`}
              >
                <span
                  className={`w-2 h-2 rounded-full ${isBehindLive ? 'bg-amber-400' : 'rtv-player-live-dot bg-[#E50914]'}`}
                />
                {isBehindLive ? (
                  <span className="tabular-nums text-amber-300">
                    -{formatTimecode(dvrBehindSec)}<span className="rtv-live-long-label"> · {pickLang(lang, { es: 'Ir al directo', ca: 'Anar al directe', en: 'Go live' })}</span>
                  </span>
                ) : (
                  <span>
                    {t.liveNow}
                    {liveDvrEnabled && <span className="rtv-live-long-label"> · DVR</span>}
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
                  className="rtv-replay-action min-h-[38px] px-2.5 sm:px-3 rounded-xl bg-black/55 hover:bg-white/20 ring-1 ring-white/[0.08] backdrop-blur-md text-xs font-semibold tabular-nums text-white inline-flex items-center gap-1 shrink-0 cursor-pointer active:scale-95 transition-colors whitespace-nowrap"
                >
                  <RotateCcw className="w-3.5 h-3.5 shrink-0" />
                  <span>-25s</span>
                </button>
              )}
            </div>
          ) : (
            <div className="rtv-transport-timecode text-xs font-medium tabular-nums text-zinc-100 pl-1 whitespace-nowrap shrink-0">
              {formatTimecode(displayTime)}
              <span className="text-zinc-400 mx-1">/</span>
              {(finiteDuration ? formatTimecode(duration) : '–:––')}
            </div>
          )}
        </div>

        {/* Right Cluster: Clip MP4 + CC + HUD Audio Track + Video Quality + Orientation Rotate + Fullscreen */}
        <div className="rtv-transport-actions relative flex flex-wrap items-center justify-end gap-1 min-w-0 max-w-full">
          {onOpenInstantClip && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                triggerHaptic('light');
                onOpenInstantClip(e);
              }}
              aria-label={pickLang(lang,{es:'Crear clip',ca:'Crear clip',en:'Create clip'})}
              title="Crear Clip MP4 con marca de agua RiffanTV"
              className="min-h-10 px-3 rounded-xl bg-black/55 hover:bg-white/20 ring-1 ring-white/[0.08] backdrop-blur-md text-xs font-semibold text-white flex items-center gap-1.5 transition-all cursor-pointer whitespace-nowrap"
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
                title={pickLang(lang, { es: 'Subtítulos', ca: 'Subtítols', en: 'Subtitles' })}
                aria-label={pickLang(lang, { es: 'Subtítulos', ca: 'Subtítols', en: 'Subtitles' })}
                aria-expanded={activeHudMenu === 'cc'}
                className={`min-h-10 px-3 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition-all cursor-pointer whitespace-nowrap ${
                  activeHudMenu === 'cc' || activeSubTrack
                    ? 'bg-white text-black'
                    : 'bg-black/55 hover:bg-white/20 ring-1 ring-white/[0.08] backdrop-blur-md text-white'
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
                <PlayerOptionsDialog title={pickLang(lang,{es:'Subtítulos',ca:'Subtítols',en:'Subtitles'})} lang={lang}
                  onClose={()=>setActiveHudMenu(null)}
                  stage={transportRef.current?.closest<HTMLElement>('[data-player-rotated-stage]') ?? null}
                  inStage={isStageFullscreen || shouldRotate90}>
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
                      className={`w-full min-h-11 px-2.5 rounded-xl text-xs font-semibold flex items-center justify-between gap-2 text-left cursor-pointer transition-colors ${
                        activeSubId === 'off'
                          ? 'bg-white text-black'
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
                            className={`w-full min-h-11 px-2.5 rounded-xl text-xs font-semibold flex items-center justify-between gap-2 text-left cursor-pointer transition-colors ${
                              isSelected
                                ? 'bg-white text-black'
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
                        className="w-full min-h-11 px-2.5 rounded-xl hover:bg-white/10 text-left text-xs font-semibold text-[#C4B5FD] flex items-center gap-2 cursor-pointer transition-colors"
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
                </PlayerOptionsDialog>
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
                title={t.audioTrackLabel}
                aria-label={t.audioTrackLabel}
                aria-expanded={activeHudMenu === 'audio'}
                className={`min-h-10 px-3 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition-all cursor-pointer whitespace-nowrap ${
                  activeHudMenu === 'audio'
                    ? 'bg-white text-black'
                    : 'bg-black/55 hover:bg-white/20 ring-1 ring-white/[0.08] backdrop-blur-md text-white'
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
                <PlayerOptionsDialog title={t.audioTrackLabel} lang={lang}
                  onClose={()=>setActiveHudMenu(null)}
                  stage={transportRef.current?.closest<HTMLElement>('[data-player-rotated-stage]') ?? null}
                  inStage={isStageFullscreen || shouldRotate90}>
                  <div className="px-2.5 py-1 text-xs font-medium text-[var(--text-secondary)]">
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
                        onClick={() => {onSelectHlsAudioTrack(tr.id);setActiveHudMenu(null);}}
                        className={`w-full min-h-11 px-2.5 rounded-xl text-xs font-semibold flex items-center justify-between gap-2 text-left cursor-pointer transition-colors ${
                          isSelected
                            ? 'bg-white text-black'
                            : 'text-zinc-200 hover:bg-white/10'
                        }`}
                      >
                        <span className="truncate">{tr.name}</span>
                        {tr.lang && (
                          <span className="text-[11px] tabular-nums opacity-80 shrink-0">
                            {tr.lang}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </PlayerOptionsDialog>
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
                title={t.qualityLabel}
                aria-label={t.qualityLabel}
                aria-expanded={activeHudMenu === 'quality'}
                className={`min-h-10 px-3 rounded-xl text-xs font-semibold tabular-nums flex items-center gap-1.5 transition-all cursor-pointer whitespace-nowrap ${
                  activeHudMenu === 'quality'
                    ? 'bg-white text-black'
                    : 'bg-black/55 hover:bg-white/20 ring-1 ring-white/[0.08] backdrop-blur-md text-white'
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
                <PlayerOptionsDialog title={t.qualityLabel} lang={lang}
                  onClose={()=>setActiveHudMenu(null)}
                  stage={transportRef.current?.closest<HTMLElement>('[data-player-rotated-stage]') ?? null}
                  inStage={isStageFullscreen || shouldRotate90}>
                  <div className="px-2.5 py-1 text-xs font-medium text-[var(--text-secondary)]">
                    {t.qualityLabel}
                  </div>
                  <button
                    type="button"
                    role="menuitemradio"
                    aria-checked={selectedQuality === -1}
                    onClick={() => {onChangeQuality(-1);setActiveHudMenu(null);}}
                    className={`w-full min-h-11 px-2.5 rounded-xl text-xs font-semibold flex items-center justify-between gap-2 cursor-pointer transition-colors ${
                      selectedQuality === -1
                        ? 'bg-white text-black'
                        : 'text-zinc-200 hover:bg-white/10'
                    }`}
                  >
                    <span>{t.qualityAuto}</span>
                    {autoActiveHeight && selectedQuality === -1 && (
                      <span className="text-[11px] tabular-nums opacity-80">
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
                        onClick={() => {onChangeQuality(q.index);setActiveHudMenu(null);}}
                        className={`w-full min-h-11 px-2.5 rounded-xl text-xs font-semibold tabular-nums flex items-center justify-between gap-2 cursor-pointer transition-colors ${
                          isSelected
                            ? 'bg-white text-black'
                            : 'text-zinc-200 hover:bg-white/10'
                        }`}
                      >
                        <span>{q.height}p</span>
                        {q.height >= 1080 && (
                          <span className="text-[11px] opacity-80">FHD</span>
                        )}
                      </button>
                    );
                  })}
                </PlayerOptionsDialog>
              )}
            </div>
          )}

          {isStageFullscreen && (
            <button
              type="button"
              onClick={onToggleLandscapeRotation}
              className={`min-h-10 min-w-10 rounded-xl flex items-center justify-center transition-all active:scale-90 cursor-pointer ${
                forceLandscapeRotation
                  ? 'bg-white text-black'
                  : 'hover:bg-white/14 text-white'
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
            className="min-h-10 min-w-10 rounded-xl hover:bg-white/14 flex items-center justify-center text-white active:scale-90 transition-all cursor-pointer shrink-0"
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
              <Minimize size={21} aria-hidden="true"/>
            ) : (
              <Maximize size={21} aria-hidden="true"/>
            )}
          </button>
        </div>
      </div>
    </div>
  );
};
