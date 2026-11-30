import React from 'react';
import {
  Minimize2,
  ArrowLeft,
  PictureInPicture2,
  Lock,
  Unlock,
} from 'lucide-react';
import {
  RiffanCastIcon,
  RiffanCloseIcon,
  RiffanExitFullscreenIcon,
  RiffanFullscreenIcon,
  RiffanSlidersIcon,
} from '../ui/RiffanIcons';
import { triggerHaptic } from '../../utils/haptics';
import type { VideoState } from '../../types';

interface PlayerTopHudBarProps {
  videoState: VideoState;
  isTvMode: boolean;
  isMinimized: boolean;
  isCompressed: boolean;
  isStageFullscreen: boolean;
  isFullscreen: boolean;
  isHorizontalFullscreen: boolean;
  showControls: boolean;
  localPlaying: boolean;
  duration: number;
  currentTime: number;
  playbackSpeed: number;
  isCastingToTv: boolean;
  hasConnectedSmartTv: boolean;
  showProMenu: boolean;
  isCinemaMode: boolean;
  isInPiP: boolean;
  vocalBoostEnabled: boolean;
  activeSubId: string;
  canUseNativePiPOrCast: boolean;
  voiceSlot?: React.ReactNode;
  onDirectCastToTv: () => void;
  onOpenProMenu: () => void;
  onTogglePiP: (e: React.MouseEvent) => void;
  onToggleMinimize?: () => void;
  onToggleFullscreen: (e?: React.MouseEvent) => void;
  onExitTvMode?: () => void;
  onClosePlayer?: () => void;
  isTouchLocked?: boolean;
  onToggleTouchLock?: () => void;
  shouldRotate90?: boolean;
}

export const PlayerTopHudBar: React.FC<PlayerTopHudBarProps> = ({
  videoState,
  isTvMode,
  isMinimized,
  isCompressed,
  isStageFullscreen,
  isFullscreen,
  isHorizontalFullscreen,
  showControls,
  localPlaying,
  duration,
  currentTime,
  playbackSpeed,
  isCastingToTv,
  hasConnectedSmartTv,
  showProMenu,
  isCinemaMode,
  isInPiP,
  vocalBoostEnabled,
  activeSubId,
  canUseNativePiPOrCast,
  voiceSlot,
  onDirectCastToTv,
  onOpenProMenu,
  onTogglePiP,
  onToggleMinimize,
  onToggleFullscreen,
  onExitTvMode,
  onClosePlayer,
  isTouchLocked = false,
  onToggleTouchLock,
  shouldRotate90 = false,
}) => {
  return (
    <>
      {!isMinimized &&
        (!isCompressed || isStageFullscreen) &&
        (videoState.mode === 'hls' || videoState.mode === 'direct') && (
          <div
            className={`pointer-events-none absolute top-0 inset-x-0 z-30 flex items-center justify-between gap-2 bg-gradient-to-b from-black/90 via-black/45 to-transparent transition-opacity duration-300 ${
              shouldRotate90
                ? 'px-3.5 pt-2.5 pb-5'
                : isStageFullscreen
                ? 'px-3 sm:px-5 pl-[max(0.75rem,env(safe-area-inset-left))] pr-[max(0.75rem,env(safe-area-inset-right))] pt-[max(0.75rem,env(safe-area-inset-top))] pb-8 items-start gap-3'
                : 'px-2.5 sm:px-5 pt-2 pb-4 sm:pt-3 sm:pb-8 items-center gap-2'
            } ${showControls ? 'opacity-100' : 'opacity-0'}`}
          >
            <div className={`min-w-0 flex-1 ${shouldRotate90 ? 'pt-0' : 'pt-0.5'} transition-opacity ${isTouchLocked ? 'opacity-0' : 'opacity-100'}`}>
              <h2
                className={`font-display font-bold text-white leading-tight drop-shadow truncate ${
                  shouldRotate90
                    ? 'text-xs sm:text-sm'
                    : isStageFullscreen
                    ? 'text-sm sm:text-base'
                    : 'text-xs sm:text-base'
                }`}
              >
                {videoState.title}
              </h2>
              <div className="flex items-center gap-1.5 mt-0.5 flex-nowrap min-w-0">
                {videoState.subtitle && (
                  <p
                    className={`text-zinc-300 leading-snug truncate flex-1 min-w-0 ${
                      shouldRotate90 ? 'text-[11px]' : 'text-[11px] sm:text-xs'
                    }`}
                  >
                    {videoState.subtitle}
                  </p>
                )}
                {!localPlaying && !videoState.isLive && duration > 60 && duration > currentTime && (
                  <span className="hidden sm:inline-block px-2 py-0.5 rounded-full bg-black/75 text-[10px] font-mono font-semibold text-zinc-200 whitespace-nowrap shrink-0">
                    Termina a las{' '}
                    {new Date(
                      Date.now() + ((duration - currentTime) / (playbackSpeed || 1)) * 1000
                    ).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' })}
                  </span>
                )}
              </div>
            </div>

            <div
              className={`pointer-events-auto flex items-center justify-end shrink-0 flex-nowrap ${
                shouldRotate90 ? 'gap-1' : 'gap-1 sm:gap-2'
              }`}
            >
              {!isTvMode && (isFullscreen || isHorizontalFullscreen) && onToggleTouchLock && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    triggerHaptic('medium');
                    onToggleTouchLock();
                  }}
                  title={isTouchLocked ? 'Desbloquear controles táctiles' : 'Bloquear pantalla (evita toques)'}
                  aria-label={isTouchLocked ? 'Desbloquear pantalla' : 'Bloquear pantalla'}
                  className={`${
                    shouldRotate90 ? 'min-h-[38px] min-w-[38px] px-2.5' : 'min-h-10 min-w-10 sm:min-h-[44px] sm:min-w-[44px] px-2.5 sm:px-3'
                  } rounded-full border text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer active:scale-95 transition-all ${
                    isTouchLocked
                      ? 'rtv-cta-primary border-white'
                      : 'bg-[var(--bg-surface)]/88 hover:bg-white/[0.16] border-white/[0.14] text-white'
                  }`}
                >
                  {isTouchLocked ? <Unlock className="w-4 h-4" /> : <Lock className="w-4 h-4" />}
                  {isTouchLocked && <span className="hidden sm:inline">Desbloquear</span>}
                </button>
              )}

              {!isTouchLocked && !isTvMode && (
                <button
                  type="button"
                  onClick={onDirectCastToTv}
                  title="Enviar señal directa a TV (Chromecast / AirPlay 2 / Smart TV)"
                  aria-label="Cast Directo a TV"
                  className={`${
                    shouldRotate90 ? 'min-h-[38px] min-w-[38px] px-2.5' : 'min-h-10 min-w-10 sm:min-h-[44px] sm:min-w-[44px] px-2.5 sm:px-3'
                  } rounded-full border text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer active:scale-95 transition-all ${
                    isCastingToTv || hasConnectedSmartTv
                      ? 'bg-emerald-500/25 border-emerald-400/60 text-emerald-100 shadow-[0_8px_20px_rgba(16,185,129,0.3)]'
                      : 'bg-[var(--bg-surface)]/88 hover:bg-white/[0.16] border-white/[0.14] text-white'
                  }`}
                >
                  <RiffanCastIcon size={16} tone="current" />
                  <span className="hidden sm:inline">{isCastingToTv ? 'En TV' : 'Cast'}</span>
                </button>
              )}

              {voiceSlot}

              {!isTouchLocked && !isTvMode && (isFullscreen || isHorizontalFullscreen) && (
                <button
                  type="button"
                  data-pro-settings-trigger="true"
                  data-tv-focusable="true"
                  onClick={(e) => {
                    e.stopPropagation();
                    triggerHaptic('medium');
                    onOpenProMenu();
                  }}
                  title="Ajustes de Reproducción: Subtítulos, Modo Cine, PiP, Audio y Calidad"
                  aria-label="Abrir Ajustes de Reproducción"
                  aria-expanded={showProMenu}
                  className={`${
                    shouldRotate90 ? 'min-h-[38px] min-w-[38px] px-2.5' : 'min-h-10 min-w-10 sm:min-h-[44px] sm:min-w-[44px] px-2.5 sm:px-3'
                  } rounded-full border text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer active:scale-95 transition-all tv-focus-ring ${
                    showProMenu ||
                    isCinemaMode ||
                    isInPiP ||
                    vocalBoostEnabled ||
                    activeSubId !== 'off'
                      ? 'rtv-cta-primary border-white'
                      : 'bg-[var(--bg-surface)]/88 hover:bg-white/[0.16] border-white/[0.14] text-white'
                  }`}
                >
                  <RiffanSlidersIcon size={16} tone="current" />
                  <span className="hidden sm:inline">Ajustes</span>
                </button>
              )}

              {!isTouchLocked && !isTvMode && canUseNativePiPOrCast && (
                <button
                  type="button"
                  onClick={onTogglePiP}
                  title={isInPiP ? 'Salir de Picture-in-Picture' : 'Ventana flotante (PiP)'}
                  aria-label={isInPiP ? 'Salir de Picture-in-Picture' : 'Activar Picture-in-Picture'}
                  className={`${
                    shouldRotate90 ? 'min-h-[38px] min-w-[38px]' : 'min-h-10 min-w-10 sm:min-h-[44px] sm:min-w-[44px]'
                  } rounded-full border flex items-center justify-center cursor-pointer active:scale-95 transition-all ${
                    isInPiP
                      ? 'rtv-cta-primary border-white'
                      : 'bg-[var(--bg-surface)]/88 hover:bg-white/[0.16] border-white/[0.14] text-zinc-100'
                  }`}
                >
                  <PictureInPicture2 className={`w-4 h-4 ${isInPiP ? 'text-black' : 'text-zinc-200'}`} />
                </button>
              )}

              {!isTvMode &&
                !isFullscreen &&
                !isHorizontalFullscreen &&
                onToggleMinimize && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      triggerHaptic('light');
                      onToggleMinimize();
                    }}
                    title="Mini-Player flotante arrastrable (16:9)"
                    aria-label="Activar Mini-Player flotante"
                    className="min-h-10 min-w-10 sm:min-h-[44px] sm:min-w-[44px] rounded-full bg-[var(--bg-surface)]/88 hover:bg-white/[0.16] border border-white/[0.14] flex items-center justify-center text-zinc-100 cursor-pointer active:scale-95 transition-all"
                  >
                    <Minimize2 className="w-4 h-4" />
                  </button>
                )}

              {isTvMode && (
                <button
                  type="button"
                  onClick={onToggleFullscreen}
                  className="min-h-[44px] px-4 rounded-full rtv-cta-primary text-xs font-bold flex items-center gap-1.5 cursor-pointer active:scale-95 transition-all"
                >
                  {isFullscreen ? (
                    <>
                      <RiffanExitFullscreenIcon size={16} tone="current" />
                      <span>Salir Pantalla Completa</span>
                    </>
                  ) : (
                    <>
                      <RiffanFullscreenIcon size={16} tone="current" />
                      <span>Pantalla Completa</span>
                    </>
                  )}
                </button>
              )}

              {isTvMode && onExitTvMode && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onExitTvMode();
                  }}
                  className="min-h-[44px] px-3.5 rounded-lg bg-black/75 hover:bg-rose-600/90 border border-white/15 text-xs font-semibold text-white flex items-center gap-1.5 cursor-pointer"
                >
                  <ArrowLeft className="w-4 h-4" />
                  <span>Salir TV</span>
                </button>
              )}

              {!isTouchLocked && (!isTvMode && (isFullscreen || isHorizontalFullscreen) ? (
                <button
                  type="button"
                  onClick={onToggleFullscreen}
                  title="Salir de pantalla completa"
                  aria-label="Salir de pantalla completa"
                  className={`${
                    shouldRotate90 ? 'min-h-[38px] px-2.5' : 'min-h-10 sm:min-h-[44px] px-3'
                  } rounded-lg bg-black/82 hover:bg-rose-600/90 border border-white/20 text-xs font-bold text-white flex items-center gap-1.5 cursor-pointer active:scale-95 transition-all shrink-0`}
                >
                  <RiffanExitFullscreenIcon size={16} tone="current" />
                  <span className={shouldRotate90 ? 'hidden sm:inline' : 'inline'}>Salir</span>
                </button>
              ) : (
                !isTvMode &&
                onClosePlayer && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      triggerHaptic('light');
                      onClosePlayer();
                    }}
                    title="Cerrar reproductor"
                    aria-label="Cerrar reproductor"
                    className="min-h-10 min-w-10 sm:min-h-[44px] sm:min-w-[44px] rounded-lg bg-black/78 hover:bg-rose-600/90 border border-white/15 flex items-center justify-center text-zinc-100 cursor-pointer active:scale-95 transition-all"
                  >
                    <RiffanCloseIcon size={16} tone="current" />
                  </button>
                )
              ))}
            </div>
          </div>
        )}

      {/* Unobtrusive Corner Actions for Embedded Web & YouTube Stages */}
      {!isMinimized &&
        (videoState.mode === 'embed' || videoState.mode === 'youtube') && (
          <div className="pointer-events-none absolute top-2.5 right-2.5 z-30 flex items-center gap-1.5">
            {!isTvMode &&
              !isFullscreen &&
              !isHorizontalFullscreen &&
              onToggleMinimize && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    triggerHaptic('light');
                    onToggleMinimize();
                  }}
                  title="Mini-Player flotante"
                  aria-label="Activar Mini-Player flotante"
                  className="pointer-events-auto min-h-[40px] min-w-[40px] rounded-xl bg-black/82 hover:bg-black/95 border border-white/15 flex items-center justify-center text-zinc-100 cursor-pointer active:scale-95 transition-all"
                >
                  <Minimize2 className="w-4 h-4" />
                </button>
              )}

            <button
              type="button"
              onClick={onToggleFullscreen}
              title={
                isFullscreen || isHorizontalFullscreen
                  ? 'Salir de pantalla completa'
                  : 'Pantalla completa'
              }
              aria-label="Pantalla completa"
              className="pointer-events-auto min-h-[40px] min-w-[40px] rounded-xl bg-black/82 hover:bg-black/95 border border-white/15 flex items-center justify-center text-zinc-100 cursor-pointer active:scale-95 transition-all"
            >
              {isFullscreen || isHorizontalFullscreen ? (
                <RiffanExitFullscreenIcon size={16} tone="current" />
              ) : (
                <RiffanFullscreenIcon size={16} tone="current" />
              )}
            </button>

            {!isTvMode &&
              !isFullscreen &&
              !isHorizontalFullscreen &&
              onClosePlayer && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    triggerHaptic('light');
                    onClosePlayer();
                  }}
                  title="Cerrar reproductor"
                  aria-label="Cerrar reproductor"
                  className="pointer-events-auto min-h-[40px] min-w-[40px] rounded-xl bg-black/82 hover:bg-rose-600/90 border border-white/15 flex items-center justify-center text-zinc-100 cursor-pointer active:scale-95 transition-all"
                >
                  <RiffanCloseIcon size={16} tone="current" />
                </button>
              )}
          </div>
        )}
    </>
  );
};
