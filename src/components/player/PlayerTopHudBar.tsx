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
import type { AppLanguage, VideoState } from '../../types';
import { pickLang } from '../../utils/i18n';

interface PlayerTopHudBarProps {
  videoState: VideoState;
  lang?: AppLanguage;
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
  enhancerSlot?: React.ReactNode;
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
  lang = 'es',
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
  enhancerSlot,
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
            data-player-top-hud="true"
            className={`rtv-player-osd pointer-events-none absolute top-0 inset-x-0 z-30 flex justify-between bg-gradient-to-b from-black/90 via-black/40 to-transparent transition-opacity duration-300 ${
              shouldRotate90
                ? 'pl-[max(0.75rem,env(safe-area-inset-top))] pr-[max(0.75rem,env(safe-area-inset-bottom))] pt-1.5 pb-3 items-center gap-1.5'
                : 'px-3 sm:px-5 pl-[max(0.75rem,env(safe-area-inset-left))] pr-[max(0.75rem,env(safe-area-inset-right))] pt-[max(0.75rem,env(safe-area-inset-top))] pb-10 items-start gap-3'
            } ${showControls ? 'opacity-100' : 'opacity-0 invisible'}`}
            aria-hidden={!showControls}
            inert={!showControls}
          >
            <div className={`min-w-0 flex-1 overflow-hidden ${shouldRotate90 ? 'pt-0' : 'pt-1'} transition-opacity ${isTouchLocked ? 'opacity-0' : 'opacity-100'}`}>
              <h2
                className={`rtv-obsidian-player-title font-display font-bold text-white leading-tight drop-shadow ${
                  shouldRotate90 ? 'text-xs truncate' : 'text-sm sm:text-base break-words line-clamp-2'
                }`}
              >
                {videoState.title}
              </h2>
              <div className={`flex items-center gap-2 mt-0.5 ${shouldRotate90 ? 'flex-nowrap min-w-0' : 'flex-wrap'}`}>
                {videoState.subtitle && (
                  <p
                    className={`text-zinc-300 leading-snug ${
                      shouldRotate90 ? 'text-[10px] truncate' : 'text-[11px] sm:text-xs break-words line-clamp-2'
                    }`}
                  >
                    {videoState.subtitle}
                  </p>
                )}
                {!localPlaying && !videoState.isLive && duration > 60 && duration > currentTime && (
                  <span className="text-xs font-medium text-zinc-300 tabular-nums whitespace-nowrap shrink-0">
                    · {pickLang(lang, { es: 'Termina a las', ca: 'Acaba a les', en: 'Ends at' })}{' '}
                    {new Date(
                      Date.now() + ((duration - currentTime) / (playbackSpeed || 1)) * 1000
                    ).toLocaleTimeString(lang === 'en' ? 'en-GB' : lang === 'ca' ? 'ca-ES' : 'es-ES', { hour: '2-digit', minute: '2-digit' })}
                  </span>
                )}
              </div>
            </div>

            <div
              className={`rtv-player-osd-actions ${showControls ? 'pointer-events-auto' : 'pointer-events-none'} flex items-center justify-end shrink-0 ${
                shouldRotate90 ? 'flex-nowrap gap-1 max-w-none' : 'flex-wrap gap-1 sm:gap-2 max-w-[68%] sm:max-w-none'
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
                  aria-label={isTouchLocked ? pickLang(lang,{es:'Desbloquear pantalla',ca:'Desbloquejar pantalla',en:'Unlock screen'}) : pickLang(lang,{es:'Bloquear pantalla',ca:'Bloquejar pantalla',en:'Lock screen'})}
                  className={`${
                    shouldRotate90 ? 'min-h-[36px] min-w-[36px] px-2.5' : 'min-h-[40px] min-w-[40px] px-3'
                  } rounded-full backdrop-blur-xl text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer active:scale-90 transition-all border ${
                    isTouchLocked
                      ? 'bg-white text-black border-white shadow-[0_6px_20px_rgba(255,255,255,0.2)]'
                      : 'bg-black/55 hover:bg-white/[0.18] text-white border-white/[0.15]'
                  }`}
                >
                  {isTouchLocked ? <Unlock className="w-4 h-4" /> : <Lock className="w-4 h-4" />}
                  {isTouchLocked && <span className={shouldRotate90 ? 'hidden' : 'hidden sm:inline'}>Desbloquear</span>}
                </button>
              )}

              {!isTouchLocked && !isTvMode && (
                <button
                  type="button"
                  onClick={onDirectCastToTv}
                  title="Enviar señal directa a TV (Chromecast / AirPlay 2 / Smart TV)"
                  aria-label={pickLang(lang,{es:'Enviar a TV',ca:'Enviar a TV',en:'Cast to TV'})}
                  className={`${
                    shouldRotate90 ? 'min-h-[36px] min-w-[36px] px-2.5' : 'min-h-[40px] min-w-[40px] px-3'
                  } rounded-full backdrop-blur-xl text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer active:scale-90 transition-all border ${
                    isCastingToTv || hasConnectedSmartTv
                      ? 'bg-emerald-500/24 text-emerald-100 border-emerald-400/50'
                      : 'bg-black/55 hover:bg-white/[0.18] text-white border-white/[0.15]'
                  }`}
                >
                  <RiffanCastIcon size={16} tone="current" />
                  <span className={shouldRotate90 ? 'hidden' : 'hidden sm:inline'}>
                    {isCastingToTv
                      ? pickLang(lang, { es: 'En TV', ca: 'A la TV', en: 'On TV' })
                      : pickLang(lang, { es: 'Enviar a TV', ca: 'Enviar a TV', en: 'Send to TV' })}
                  </span>
                </button>
              )}

              {voiceSlot}

              {!isTouchLocked && isTvMode && enhancerSlot}

              {!isTouchLocked && (isTvMode || isFullscreen || isHorizontalFullscreen) && (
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
                  aria-label={pickLang(lang,{es:'Ajustes de reproducción',ca:'Ajustos de reproducció',en:'Playback settings'})}
                  aria-expanded={showProMenu}
                  className={`${
                    shouldRotate90 ? 'min-h-[36px] min-w-[36px] px-2.5' : 'min-h-[40px] min-w-[40px] px-3'
                  } rounded-full backdrop-blur-xl text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer active:scale-90 transition-all border tv-focus-ring ${
                    showProMenu ||
                    isCinemaMode ||
                    isInPiP ||
                    vocalBoostEnabled ||
                    activeSubId !== 'off'
                      ? 'bg-white text-black border-white'
                      : 'bg-black/55 hover:bg-white/[0.18] text-white border-white/[0.15]'
                  }`}
                >
                  <RiffanSlidersIcon size={16} tone="current" />
                  <span className={shouldRotate90 ? 'hidden' : 'hidden sm:inline'}>Ajustes</span>
                </button>
              )}

              {!isTouchLocked && !isTvMode && canUseNativePiPOrCast && (
                <button
                  type="button"
                  onClick={onTogglePiP}
                  title={isInPiP ? 'Salir de Picture-in-Picture' : 'Ventana flotante (PiP)'}
                  aria-label={isInPiP ? pickLang(lang,{es:'Cerrar ventana flotante',ca:'Tancar finestra flotant',en:'Exit picture-in-picture'}) : pickLang(lang,{es:'Ventana flotante',ca:'Finestra flotant',en:'Picture-in-picture'})}
                  className={`${
                    shouldRotate90 ? 'min-h-[36px] min-w-[36px]' : 'min-h-[40px] min-w-[40px]'
                  } rounded-full backdrop-blur-xl flex items-center justify-center cursor-pointer active:scale-90 transition-all border ${
                    isInPiP
                      ? 'bg-white text-black border-white'
                      : 'bg-black/55 hover:bg-white/[0.18] text-white border-white/[0.15]'
                  }`}
                >
                  <PictureInPicture2 className="w-4 h-4" />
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
                    aria-label={pickLang(lang,{es:'Minirreproductor',ca:'Minireproductor',en:'Mini player'})}
                    className="min-h-[42px] min-w-[42px] rounded-xl bg-black/60 hover:bg-white/18 ring-1 ring-white/[0.08] backdrop-blur-md flex items-center justify-center text-white cursor-pointer active:scale-95 transition-all"
                  >
                    <Minimize2 className="w-4 h-4" />
                  </button>
                )}

              {isTvMode && (
                <button
                  type="button"
                  data-tv-focusable="true"
                  onClick={onToggleFullscreen}
                  className="min-h-[44px] px-4 rounded-2xl bg-[#9146FF] hover:bg-[#7C3AED] text-xs font-bold text-white flex items-center gap-1.5 cursor-pointer active:scale-95 transition-all tv-focus-ring"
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
                  data-tv-focusable="true"
                  onClick={(e) => {
                    e.stopPropagation();
                    onExitTvMode();
                  }}
                  className="min-h-[44px] px-3.5 rounded-2xl bg-black/75 hover:bg-rose-600/90 border border-white/15 text-xs font-semibold text-white flex items-center gap-1.5 cursor-pointer tv-focus-ring"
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
                  aria-label={pickLang(lang,{es:'Salir de pantalla completa',ca:'Sortir de pantalla completa',en:'Exit fullscreen'})}
                  className={`${
                    shouldRotate90 ? 'min-h-[36px] min-w-[36px] px-2.5' : 'min-h-[42px] px-3.5'
                  } rounded-xl bg-black/60 hover:bg-[#E50914] ring-1 ring-white/[0.08] backdrop-blur-md text-xs font-semibold text-white flex items-center justify-center gap-1.5 cursor-pointer active:scale-95 transition-all`}
                >
                  <RiffanExitFullscreenIcon size={16} tone="current" />
                  <span className={shouldRotate90 ? 'hidden' : ''}>Salir</span>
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
                    aria-label={pickLang(lang,{es:'Cerrar reproductor',ca:'Tancar reproductor',en:'Close player'})}
                    className="min-h-[42px] min-w-[42px] rounded-xl bg-black/60 hover:bg-[#E50914] ring-1 ring-white/[0.08] backdrop-blur-md flex items-center justify-center text-white cursor-pointer active:scale-95 transition-all"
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
                  aria-label={pickLang(lang,{es:'Minirreproductor',ca:'Minireproductor',en:'Mini player'})}
                  className="pointer-events-auto min-h-[42px] min-w-[42px] rounded-xl bg-black/60 hover:bg-white/20 ring-1 ring-white/[0.08] backdrop-blur-md flex items-center justify-center text-white cursor-pointer active:scale-95 transition-all"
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
              aria-label={isFullscreen || isHorizontalFullscreen ? pickLang(lang,{es:'Salir de pantalla completa',ca:'Sortir de pantalla completa',en:'Exit fullscreen'}) : pickLang(lang,{es:'Pantalla completa',ca:'Pantalla completa',en:'Fullscreen'})}
              className="pointer-events-auto min-h-[42px] min-w-[42px] rounded-xl bg-black/60 hover:bg-white/20 ring-1 ring-white/[0.08] backdrop-blur-md flex items-center justify-center text-white cursor-pointer active:scale-95 transition-all"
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
                  aria-label={pickLang(lang,{es:'Cerrar reproductor',ca:'Tancar reproductor',en:'Close player'})}
                  className="pointer-events-auto min-h-[42px] min-w-[42px] rounded-xl bg-black/60 hover:bg-[#E50914] ring-1 ring-white/[0.08] backdrop-blur-md flex items-center justify-center text-white cursor-pointer active:scale-95 transition-all"
                >
                  <RiffanCloseIcon size={16} tone="current" />
                </button>
              )}
          </div>
        )}
    </>
  );
};
