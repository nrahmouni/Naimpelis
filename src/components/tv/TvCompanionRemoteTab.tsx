import React, { useState } from 'react';
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  CornerDownLeft,
  Maximize,
  Maximize2,
  Play,
  Radio,
  RotateCcw,
  RotateCw,
  Send,
  Subtitles,
  Tv,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type { TvRemoteCommandType } from '../../types';
import { triggerHaptic } from '../../utils/haptics';

export interface TvCompanionRemoteTabProps {
  roomId: string;
  userId: string;
  userName: string;
  wsConnected: boolean;
  onSendCommand: (cmd: TvRemoteCommandType) => void;
  onSeekRelative: (deltaSec: number) => void;
  onCastUrl: (url: string, title?: string) => void;
  onExit: () => void;
}

export const TvCompanionRemoteTab: React.FC<TvCompanionRemoteTabProps> = ({
  roomId,
  userId,
  userName,
  wsConnected,
  onSendCommand,
  onSeekRelative,
  onCastUrl,
  onExit,
}) => {
  const [castInput, setCastInput] = useState('');
  const [lastActionToast, setLastActionToast] = useState<string | null>(null);

  const showToast = (msg: string) => {
    setLastActionToast(msg);
    setTimeout(() => setLastActionToast(null), 2500);
  };

  const send = (cmd: TvRemoteCommandType, label?: string) => {
    triggerHaptic('medium');
    onSendCommand(cmd);
    if (label) showToast(label);
  };

  const seek = (delta: number) => {
    triggerHaptic('medium');
    onSeekRelative(delta);
    showToast(`${delta > 0 ? '+' : ''}${delta}s`);
  };

  const handleCastSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = castInput.trim();
    if (!clean) return;
    triggerHaptic('medium');
    onCastUrl(clean, 'Vídeo transmitido desde móvil');
    showToast('🚀 Transmitiendo a la TV...');
    setCastInput('');
  };

  return (
    <div className="flex-1 flex flex-col w-full max-w-md mx-auto p-3 sm:p-4 text-white pb-10 select-none">
      {/* Toast Notice */}
      {lastActionToast && (
        <div className="fixed top-14 left-1/2 -translate-x-1/2 z-50 px-4 py-1.5 rounded-full bg-zinc-900/95 border border-white/20 text-xs font-bold text-white shadow-2xl backdrop-blur-md animate-fade-in">
          {lastActionToast}
        </div>
      )}

      {/* Connection Header Strip */}
      <div className="flex items-center justify-between p-3 rounded-2xl bg-zinc-900/80 border border-white/10 mb-3 shadow-lg">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-violet-600/20 border border-violet-500/40 flex items-center justify-center shrink-0">
            <Tv className="w-4 h-4 text-violet-400" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <span
                className={`w-2 h-2 rounded-full ${
                  wsConnected ? 'bg-emerald-400 animate-pulse' : 'bg-amber-400'
                }`}
              />
              <span className="text-xs font-black uppercase tracking-wider text-white">
                {roomId ? `SALA ${roomId.toUpperCase()}` : 'SIN SALA'}
              </span>
            </div>
            <p className="text-[10px] text-zinc-400 truncate">
              {wsConnected ? 'Conectado a la TV en tiempo real' : 'Conectando señal de TV...'}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => send('toggle_hud', 'Menú TV')}
          className="px-2.5 py-1.5 rounded-xl bg-white/[0.08] hover:bg-white/[0.15] text-[11px] font-bold text-zinc-200 border border-white/10 active:scale-95 transition-all"
        >
          Ajustes
        </button>
      </div>

      {/* D-Pad Navigation Deck */}
      <div className="p-4 rounded-3xl bg-zinc-900/60 border border-white/10 mb-3 shadow-lg flex flex-col items-center">
        <span className="text-[10px] font-bold uppercase tracking-wider text-zinc-400 mb-2">
          Cruceta de Navegación Smart TV
        </span>
        <div className="relative w-48 h-48 rounded-full bg-zinc-950/80 border border-white/10 flex items-center justify-center p-2 shadow-inner">
          {/* UP */}
          <button
            type="button"
            onClick={() => send('dpad_up')}
            aria-label="Arriba"
            className="absolute top-2 w-12 h-10 rounded-xl bg-white/[0.06] hover:bg-white/[0.15] active:bg-violet-600 flex items-center justify-center active:scale-90 transition-all"
          >
            <ChevronUp className="w-5 h-5 text-white" />
          </button>
          {/* DOWN */}
          <button
            type="button"
            onClick={() => send('dpad_down')}
            aria-label="Abajo"
            className="absolute bottom-2 w-12 h-10 rounded-xl bg-white/[0.06] hover:bg-white/[0.15] active:bg-violet-600 flex items-center justify-center active:scale-90 transition-all"
          >
            <ChevronDown className="w-5 h-5 text-white" />
          </button>
          {/* LEFT */}
          <button
            type="button"
            onClick={() => send('dpad_left')}
            aria-label="Izquierda"
            className="absolute left-2 w-10 h-12 rounded-xl bg-white/[0.06] hover:bg-white/[0.15] active:bg-violet-600 flex items-center justify-center active:scale-90 transition-all"
          >
            <ChevronLeft className="w-5 h-5 text-white" />
          </button>
          {/* RIGHT */}
          <button
            type="button"
            onClick={() => send('dpad_right')}
            aria-label="Derecha"
            className="absolute right-2 w-10 h-12 rounded-xl bg-white/[0.06] hover:bg-white/[0.15] active:bg-violet-600 flex items-center justify-center active:scale-90 transition-all"
          >
            <ChevronRight className="w-5 h-5 text-white" />
          </button>
          {/* OK / CENTER */}
          <button
            type="button"
            onClick={() => send('dpad_ok', 'OK')}
            aria-label="OK"
            className="w-16 h-16 rounded-full bg-violet-600 hover:bg-violet-500 active:scale-90 text-white font-black text-sm flex items-center justify-center shadow-[0_0_16px_rgba(147,51,234,0.5)] transition-all cursor-pointer"
          >
            OK
          </button>
        </div>

        {/* Back and Aspect Row */}
        <div className="flex items-center gap-2 mt-3 w-full justify-center">
          <button
            type="button"
            onClick={() => send('dpad_back', 'Atrás')}
            className="flex-1 py-2 px-3 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] text-xs font-bold text-zinc-300 flex items-center justify-center gap-1.5 active:scale-95 transition-all"
          >
            <CornerDownLeft className="w-3.5 h-3.5" />
            <span>Volver</span>
          </button>
          <button
            type="button"
            onClick={() => send('toggle_aspect', 'Formato')}
            className="flex-1 py-2 px-3 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] text-xs font-bold text-zinc-300 flex items-center justify-center gap-1.5 active:scale-95 transition-all"
          >
            <Maximize className="w-3.5 h-3.5" />
            <span>Formato</span>
          </button>
        </div>
      </div>

      {/* Playback & Volume Control Panel */}
      <div className="p-4 rounded-3xl bg-zinc-900/60 border border-white/10 mb-3 shadow-lg">
        <span className="text-[10px] font-bold uppercase tracking-wider text-zinc-400 block text-center mb-3">
          Control de Reproducción y Volumen
        </span>

        {/* Main Transport Row: Seek -10s, Play/Pause, Seek +10s */}
        <div className="flex items-center justify-center gap-3 mb-3">
          <button
            type="button"
            onClick={() => seek(-30)}
            className="w-12 h-12 rounded-2xl bg-white/[0.06] hover:bg-white/[0.12] active:scale-90 text-xs font-bold text-zinc-300 flex flex-col items-center justify-center transition-all"
            title="-30s"
          >
            <RotateCcw className="w-4 h-4 text-zinc-400 mb-0.5" />
            <span className="text-[10px]">-30s</span>
          </button>

          <button
            type="button"
            onClick={() => seek(-10)}
            className="w-12 h-12 rounded-2xl bg-white/[0.06] hover:bg-white/[0.12] active:scale-90 text-xs font-bold text-zinc-300 flex flex-col items-center justify-center transition-all"
            title="-10s"
          >
            <RotateCcw className="w-4 h-4 text-violet-400 mb-0.5" />
            <span className="text-[10px]">-10s</span>
          </button>

          <button
            type="button"
            onClick={() => send('toggle_play')}
            className="w-16 h-16 rounded-full bg-white text-black hover:bg-zinc-200 active:scale-90 flex items-center justify-center shadow-xl transition-all cursor-pointer"
            aria-label="Play / Pause"
          >
            <Play className="w-6 h-6 fill-current ml-0.5" />
          </button>

          <button
            type="button"
            onClick={() => seek(10)}
            className="w-12 h-12 rounded-2xl bg-white/[0.06] hover:bg-white/[0.12] active:scale-90 text-xs font-bold text-zinc-300 flex flex-col items-center justify-center transition-all"
            title="+10s"
          >
            <RotateCw className="w-4 h-4 text-violet-400 mb-0.5" />
            <span className="text-[10px]">+10s</span>
          </button>

          <button
            type="button"
            onClick={() => seek(30)}
            className="w-12 h-12 rounded-2xl bg-white/[0.06] hover:bg-white/[0.12] active:scale-90 text-xs font-bold text-zinc-300 flex flex-col items-center justify-center transition-all"
            title="+30s"
          >
            <RotateCw className="w-4 h-4 text-zinc-400 mb-0.5" />
            <span className="text-[10px]">+30s</span>
          </button>
        </div>

        {/* Volume & Toggles Grid */}
        <div className="grid grid-cols-4 gap-2">
          <button
            type="button"
            onClick={() => send('vol_down', 'Volumen -')}
            className="py-2.5 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] active:scale-95 text-xs font-bold text-zinc-200 flex flex-col items-center gap-1 transition-all"
          >
            <Volume2 className="w-4 h-4 text-zinc-400" />
            <span className="text-[10px]">Vol -</span>
          </button>

          <button
            type="button"
            onClick={() => send('vol_up', 'Volumen +')}
            className="py-2.5 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] active:scale-95 text-xs font-bold text-zinc-200 flex flex-col items-center gap-1 transition-all"
          >
            <Volume2 className="w-4 h-4 text-emerald-400" />
            <span className="text-[10px]">Vol +</span>
          </button>

          <button
            type="button"
            onClick={() => send('toggle_mute', 'Silencio')}
            className="py-2.5 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] active:scale-95 text-xs font-bold text-zinc-200 flex flex-col items-center gap-1 transition-all"
          >
            <VolumeX className="w-4 h-4 text-amber-400" />
            <span className="text-[10px]">Mute</span>
          </button>

          <button
            type="button"
            onClick={() => send('toggle_fullscreen', 'Pantalla completa')}
            className="py-2.5 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] active:scale-95 text-xs font-bold text-zinc-200 flex flex-col items-center gap-1 transition-all"
          >
            <Maximize2 className="w-4 h-4 text-violet-400" />
            <span className="text-[10px]">Pantalla</span>
          </button>
        </div>

        {/* Audio & Subtitles Secondary Row */}
        <div className="grid grid-cols-2 gap-2 mt-2">
          <button
            type="button"
            onClick={() => send('cycle_audio', 'Cambiar pista audio')}
            className="py-2 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] active:scale-95 text-xs font-bold text-zinc-300 flex items-center justify-center gap-1.5 transition-all"
          >
            <Radio className="w-3.5 h-3.5 text-violet-400" />
            <span>Pista de Audio</span>
          </button>

          <button
            type="button"
            onClick={() => send('cycle_subtitles', 'Subtítulos')}
            className="py-2 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] active:scale-95 text-xs font-bold text-zinc-300 flex items-center justify-center gap-1.5 transition-all"
          >
            <Subtitles className="w-3.5 h-3.5 text-sky-400" />
            <span>Subtítulos</span>
          </button>
        </div>
      </div>

      {/* URL Cast Direct Input */}
      <form
        onSubmit={handleCastSubmit}
        className="p-3 rounded-2xl bg-zinc-900/60 border border-white/10 mb-3 shadow-lg flex items-center gap-2"
      >
        <input
          type="url"
          value={castInput}
          onChange={(e) => setCastInput(e.target.value)}
          placeholder="Pegar enlace MP4 / HLS / YouTube..."
          className="flex-1 bg-black/60 border border-white/10 rounded-xl px-3 py-2 text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-violet-500"
        />
        <button
          type="submit"
          disabled={!castInput.trim()}
          className="px-3 py-2 rounded-xl bg-violet-600 hover:bg-violet-500 disabled:opacity-40 text-xs font-bold text-white flex items-center gap-1 transition-all cursor-pointer"
        >
          <Send className="w-3.5 h-3.5" />
          <span>Lanzar</span>
        </button>
      </form>

    </div>
  );
};
