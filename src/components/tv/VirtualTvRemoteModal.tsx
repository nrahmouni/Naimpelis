import React from 'react';
import {
  X,
  Volume2,
  VolumeX,
  Volume1,
  Maximize2,
  Play,
  Sparkles,
  Subtitles,
  Tv,
  ChevronUp,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Circle,
  Undo2,
} from 'lucide-react';
import type { TvRemoteCommandType } from '../../types';
import { triggerHaptic } from '../../utils/haptics';

interface VirtualTvRemoteModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSendCommand: (cmd: TvRemoteCommandType) => void;
  tvName?: string;
}

export const VirtualTvRemoteModal: React.FC<VirtualTvRemoteModalProps> = ({
  isOpen,
  onClose,
  onSendCommand,
  tvName = 'Smart TV Salón',
}) => {
  if (!isOpen) return null;

  const send = (cmd: TvRemoteCommandType) => {
    triggerHaptic('medium');
    onSendCommand(cmd);
  };

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-[280] bg-black/75 backdrop-blur-md flex items-center justify-center p-4 animate-fade-in"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Mando a distancia virtual"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-[340px] bg-[#121218] border border-white/15 rounded-3xl p-5 shadow-[0_20px_50px_rgba(0,0,0,0.9)] flex flex-col items-center gap-5 select-none animate-scale-in"
      >
        {/* Top Header */}
        <div className="w-full flex items-center justify-between border-b border-white/10 pb-3">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-xl bg-[#9146FF]/20 border border-[#A78BFA]/40 flex items-center justify-center text-[#A78BFA]">
              <Tv className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-xs font-bold text-white leading-tight">Mando TV Háptico</h3>
              <p className="text-[10px] text-zinc-400 truncate max-w-[170px]">{tvName}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-7 h-7 rounded-lg hover:bg-white/10 flex items-center justify-center text-zinc-400 hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* D-Pad Circle Controller */}
        <div className="relative w-48 h-48 rounded-full bg-gradient-to-b from-white/[0.08] to-white/[0.02] border border-white/15 shadow-inner flex items-center justify-center p-2">
          {/* UP */}
          <button
            type="button"
            onClick={() => send('dpad_up')}
            className="absolute top-2 w-12 h-10 rounded-t-xl hover:bg-white/15 active:scale-90 flex items-center justify-center text-white cursor-pointer"
            aria-label="Arriba"
          >
            <ChevronUp className="w-6 h-6" />
          </button>

          {/* DOWN */}
          <button
            type="button"
            onClick={() => send('dpad_down')}
            className="absolute bottom-2 w-12 h-10 rounded-b-xl hover:bg-white/15 active:scale-90 flex items-center justify-center text-white cursor-pointer"
            aria-label="Abajo"
          >
            <ChevronDown className="w-6 h-6" />
          </button>

          {/* LEFT */}
          <button
            type="button"
            onClick={() => send('dpad_left')}
            className="absolute left-2 h-12 w-10 rounded-l-xl hover:bg-white/15 active:scale-90 flex items-center justify-center text-white cursor-pointer"
            aria-label="Izquierda"
          >
            <ChevronLeft className="w-6 h-6" />
          </button>

          {/* RIGHT */}
          <button
            type="button"
            onClick={() => send('dpad_right')}
            className="absolute right-2 h-12 w-10 rounded-r-xl hover:bg-white/15 active:scale-90 flex items-center justify-center text-white cursor-pointer"
            aria-label="Derecha"
          >
            <ChevronRight className="w-6 h-6" />
          </button>

          {/* CENTER OK */}
          <button
            type="button"
            onClick={() => send('dpad_ok')}
            className="w-16 h-16 rounded-full bg-[#9146FF] hover:bg-[#7c2cf5] active:scale-95 shadow-lg flex items-center justify-center text-white font-bold text-xs cursor-pointer border border-[#C4B5FD]/40"
          >
            OK
          </button>
        </div>

        {/* Navigation row (Back, Play/Pause) */}
        <div className="w-full grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => send('dpad_back')}
            className="h-10 rounded-xl bg-white/[0.06] hover:bg-white/15 active:scale-95 flex items-center justify-center gap-1.5 text-xs font-semibold text-zinc-200 cursor-pointer border border-white/10"
          >
            <Undo2 className="w-4 h-4 text-zinc-400" />
            <span>Atrás</span>
          </button>

          <button
            type="button"
            onClick={() => send('toggle_play')}
            className="h-10 rounded-xl bg-white/[0.06] hover:bg-white/15 active:scale-95 flex items-center justify-center gap-1.5 text-xs font-semibold text-zinc-200 cursor-pointer border border-white/10"
          >
            <Play className="w-4 h-4 text-emerald-400" />
            <span>Play / Pausa</span>
          </button>
        </div>

        {/* Volume & Mute Row */}
        <div className="w-full grid grid-cols-3 gap-2">
          <button
            type="button"
            onClick={() => send('vol_down')}
            className="h-11 rounded-xl bg-white/[0.06] hover:bg-white/15 active:scale-95 flex items-center justify-center text-zinc-200 cursor-pointer border border-white/10 font-mono text-xs font-bold"
          >
            <Volume1 className="w-4 h-4 mr-1 text-zinc-400" />
            VOL -
          </button>

          <button
            type="button"
            onClick={() => send('toggle_mute')}
            className="h-11 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 active:scale-95 flex items-center justify-center text-rose-300 cursor-pointer border border-rose-500/30 text-xs font-bold"
          >
            <VolumeX className="w-4 h-4 mr-1" />
            MUTE
          </button>

          <button
            type="button"
            onClick={() => send('vol_up')}
            className="h-11 rounded-xl bg-white/[0.06] hover:bg-white/15 active:scale-95 flex items-center justify-center text-zinc-200 cursor-pointer border border-white/10 font-mono text-xs font-bold"
          >
            <Volume2 className="w-4 h-4 mr-1 text-zinc-400" />
            VOL +
          </button>
        </div>

        {/* Pro Quick Actions */}
        <div className="w-full grid grid-cols-4 gap-1.5 pt-1 border-t border-white/10">
          <button
            type="button"
            onClick={() => send('toggle_fullscreen')}
            className="p-2 rounded-lg bg-white/[0.04] hover:bg-white/10 flex flex-col items-center gap-1 text-[9px] text-zinc-300 cursor-pointer"
            title="Pantalla completa"
          >
            <Maximize2 className="w-3.5 h-3.5 text-sky-400" />
            <span>Full</span>
          </button>

          <button
            type="button"
            onClick={() => send('toggle_aspect')}
            className="p-2 rounded-lg bg-white/[0.04] hover:bg-white/10 flex flex-col items-center gap-1 text-[9px] text-zinc-300 cursor-pointer"
            title="Relación de aspecto"
          >
            <Circle className="w-3.5 h-3.5 text-amber-400" />
            <span>Aspecto</span>
          </button>

          <button
            type="button"
            onClick={() => send('cycle_subtitles')}
            className="p-2 rounded-lg bg-white/[0.04] hover:bg-white/10 flex flex-col items-center gap-1 text-[9px] text-zinc-300 cursor-pointer"
            title="Subtítulos"
          >
            <Subtitles className="w-3.5 h-3.5 text-emerald-400" />
            <span>Subs</span>
          </button>

          <button
            type="button"
            onClick={() => send('toggle_ambilight')}
            className="p-2 rounded-lg bg-white/[0.04] hover:bg-white/10 flex flex-col items-center gap-1 text-[9px] text-zinc-300 cursor-pointer"
            title="Ambilight"
          >
            <Sparkles className="w-3.5 h-3.5 text-purple-400" />
            <span>Luz</span>
          </button>
        </div>
      </div>
    </div>
  );
};
