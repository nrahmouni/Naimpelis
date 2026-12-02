import React, { useEffect, useState } from 'react';
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  CornerDownLeft,
  Film,
  Maximize,
  Maximize2,
  Play,
  Radio,
  RefreshCw,
  RotateCcw,
  RotateCw,
  Send,
  Subtitles,
  Tv,
  Volume2,
  VolumeX,
  X,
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

interface AutoGoalClip {
  id: string;
  matchId: string;
  matchTeams: string;
  matchMinute: string;
  scoreLine: string;
  team: string;
  opponentTeam: string;
  goalScorer: string;
  clipFileName: string;
  clipUrl: string;
  durationSec: number;
  captureCenterMs?: number;
  timestamp: number;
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
  const [goals, setGoals] = useState<AutoGoalClip[]>([]);
  const [loadingGoals, setLoadingGoals] = useState(false);
  const [previewClip, setPreviewClip] = useState<AutoGoalClip | null>(null);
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

  const fetchRecentGoals = async () => {
    setLoadingGoals(true);
    try {
      const res = await fetch('/api/clips/auto-goals');
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data?.clips)) {
          setGoals(data.clips);
        }
      }
    } catch {
      // non-blocking
    } finally {
      setLoadingGoals(false);
    }
  };

  useEffect(() => {
    void fetchRecentGoals();
    const timer = setInterval(() => {
      void fetchRecentGoals();
    }, 12000);
    return () => clearInterval(timer);
  }, []);

  const handleCastSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = castInput.trim();
    if (!clean) return;
    triggerHaptic('medium');
    onCastUrl(clean, 'Vídeo transmitido desde móvil');
    showToast('🚀 Transmitiendo a la TV...');
    setCastInput('');
  };

  const handleCastGoal = (goal: AutoGoalClip) => {
    triggerHaptic('medium');
    const title = `⚽ ¡GOL! ${goal.goalScorer || goal.team} (${goal.matchMinute}')`;
    onCastUrl(goal.clipUrl, title);
    showToast(`📺 Enviando repetición de ${goal.team} a la TV...`);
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

      {/* Live Barça & Madrid Goal Companion */}
      <div className="p-4 rounded-3xl bg-zinc-900/60 border border-white/10 shadow-lg">
        <div className="flex items-center justify-between mb-3">
          <div className="flex items-center gap-2">
            <span className="w-2 h-2 rounded-full bg-emerald-400 animate-ping" />
            <h3 className="text-xs font-black uppercase tracking-wider text-white">
              Goles en Directo · Barça y Madrid
            </h3>
          </div>
          <button
            type="button"
            onClick={() => void fetchRecentGoals()}
            disabled={loadingGoals}
            className="p-1.5 rounded-lg hover:bg-white/10 text-zinc-400 hover:text-white"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loadingGoals ? 'animate-spin' : ''}`} />
          </button>
        </div>

        {goals.length === 0 ? (
          <div className="py-6 text-center text-xs text-zinc-500">
            {loadingGoals
              ? 'Buscando goles automáticos de FC Barcelona y Real Madrid...'
              : 'Auto-DVR activo. En cuanto haya un gol de Barça o Madrid, aparecerá aquí al instante para lanzarlo a la TV.'}
          </div>
        ) : (
          <div className="space-y-2">
            {goals.slice(0, 6).map((g) => {
              const isBarca = g.team.toLowerCase().includes('bar') || g.team.toLowerCase().includes('fcb');
              return (
                <div
                  key={g.id}
                  className="p-2.5 rounded-2xl bg-black/60 border border-white/10 flex items-center justify-between gap-2 hover:border-white/20 transition-all"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span
                        className={`px-1.5 py-0.5 rounded text-[9px] font-black uppercase ${
                          isBarca
                            ? 'bg-red-700/80 text-white'
                            : 'bg-white/90 text-black'
                        }`}
                      >
                        {isBarca ? 'FCB' : 'RMA'}
                      </span>
                      <p className="text-xs font-bold text-white truncate">
                        {g.goalScorer || g.team} ({g.matchMinute}')
                      </p>
                    </div>
                    <p className="text-[11px] text-zinc-400 truncate mt-0.5">
                      {g.matchTeams} · {g.scoreLine}
                    </p>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => setPreviewClip(g)}
                      className="p-2 rounded-xl bg-white/[0.08] hover:bg-white/[0.15] text-zinc-300 hover:text-white"
                      title="Ver en el móvil"
                    >
                      <Film className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleCastGoal(g)}
                      className="px-2.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-xs font-bold text-white flex items-center gap-1 shadow-md active:scale-95 transition-all"
                      title="Lanzar a la TV"
                    >
                      <Tv className="w-3.5 h-3.5" />
                      <span>TV</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Inline Goal Clip Modal Preview */}
      {previewClip && (
        <div className="fixed inset-0 z-50 bg-black/90 backdrop-blur-md flex flex-col items-center justify-center p-4">
          <div className="w-full max-w-sm rounded-3xl bg-zinc-950 border border-white/20 p-4 shadow-2xl flex flex-col gap-3">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-xs font-black text-white">
                  ⚽ {previewClip.goalScorer || previewClip.team} ({previewClip.matchMinute}')
                </p>
                <p className="text-[11px] text-zinc-400">{previewClip.matchTeams}</p>
              </div>
              <button
                type="button"
                onClick={() => setPreviewClip(null)}
                className="w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center text-zinc-300"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <video
              src={previewClip.clipUrl}
              controls
              autoPlay
              playsInline
              className="w-full rounded-2xl bg-black aspect-video object-contain"
            />

            <button
              type="button"
              onClick={() => {
                handleCastGoal(previewClip);
                setPreviewClip(null);
              }}
              className="w-full py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-xs font-black text-white flex items-center justify-center gap-1.5 shadow-lg active:scale-95 transition-all"
            >
              <Tv className="w-4 h-4" />
              <span>Enviar esta repetición a la TV</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
