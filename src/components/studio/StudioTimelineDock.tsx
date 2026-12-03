import React from 'react';
import {
  Activity,
  ArrowLeft,
  ArrowRight,
  Copy,
  Loader2,
  Music,
  Trash2,
  Type,
  X,
} from 'lucide-react';
import {
  formatTimecode,
  getClipTrimmedDuration,
  type StudioAsset,
  type TimelineClipItem,
} from './studioTypes';

interface StudioTimelineDockProps {
  clips: TimelineClipItem[];
  selectedClipUid: string | null;
  audioTrackAsset: StudioAsset | null;
  audioMixVolume: number;
  currentTimeSec: number;
  onSelectClip: (uid: string) => void;
  onMoveClip: (uid: string, dir: -1 | 1) => void;
  onDuplicateClip: (uid: string) => void;
  onRemoveClip: (uid: string) => void;
  onAnalyzeClip: (clip: TimelineClipItem) => void;
  onUpdateClipTrim: (uid: string, patch: { inSec?: number; outSec?: number }) => void;
  onClearAudioTrack: () => void;
  missingAssetIds?: Set<string>;
  onSeekToTime?: (sec: number) => void;
}

export const StudioTimelineDock: React.FC<StudioTimelineDockProps> = ({
  clips,
  selectedClipUid,
  audioTrackAsset,
  audioMixVolume,
  currentTimeSec,
  onSelectClip,
  onMoveClip,
  onDuplicateClip,
  onRemoveClip,
  onAnalyzeClip,
  onUpdateClipTrim,
  onClearAudioTrack,
  missingAssetIds,
  onSeekToTime,
}) => {
  const totalSec = clips.reduce((acc, c) => acc + getClipTrimmedDuration(c), 0);
  const selectedClip = clips.find((c) => c.uid === selectedClipUid) || null;

  return (
    <section className="bg-[#11131C] border border-white/[0.08] rounded-xl flex flex-col overflow-hidden">
      {/* Timeline Header */}
      <div className="px-3 py-2 border-b border-white/[0.08] flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-3">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-300">
            Línea de Tiempo
          </h3>
          <span className="text-[11px] font-mono tabular-nums text-zinc-400">
            {clips.length} {clips.length === 1 ? 'clip' : 'clips'} · Total {formatTimecode(totalSec, false)}
          </span>
        </div>

        {selectedClip && (
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => onMoveClip(selectedClip.uid, -1)}
              title="Mover a la izquierda"
              aria-label="Mover clip a la izquierda"
              className="h-7 w-7 rounded bg-white/[0.06] hover:bg-white/[0.12] text-zinc-200 flex items-center justify-center cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => onMoveClip(selectedClip.uid, 1)}
              title="Mover a la derecha"
              aria-label="Mover clip a la derecha"
              className="h-7 w-7 rounded bg-white/[0.06] hover:bg-white/[0.12] text-zinc-200 flex items-center justify-center cursor-pointer"
            >
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => onDuplicateClip(selectedClip.uid)}
              title="Duplicar clip"
              aria-label="Duplicar clip"
              className="h-7 px-2 rounded bg-white/[0.06] hover:bg-white/[0.12] text-[11px] text-zinc-200 inline-flex items-center gap-1 cursor-pointer"
            >
              <Copy className="w-3 h-3" />
              <span>Duplicar</span>
            </button>
            <button
              type="button"
              disabled={selectedClip.analyzing}
              onClick={() => onAnalyzeClip(selectedClip)}
              className="h-7 px-2.5 rounded bg-violet-600/20 hover:bg-violet-600/35 border border-violet-500/30 text-[11px] text-violet-100 inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
            >
              {selectedClip.analyzing ? (
                <Loader2 className="w-3 h-3 animate-spin" />
              ) : (
                <Activity className="w-3 h-3" />
              )}
              <span>{selectedClip.analysis ? 'Reanalizar Audio' : 'Fotogramas y Picos'}</span>
            </button>
            <button
              type="button"
              onClick={() => onRemoveClip(selectedClip.uid)}
              title="Quitar de la línea de tiempo"
              aria-label="Quitar clip de la línea de tiempo"
              className="h-7 px-2 rounded bg-red-600/20 hover:bg-red-600/35 text-red-200 inline-flex items-center gap-1 cursor-pointer"
            >
              <Trash2 className="w-3 h-3" />
            </button>
          </div>
        )}
      </div>

      {/* Tracks V1, T1, A1 */}
      <div className="p-3 space-y-2">
        {/* Track V1 */}
        <div className="flex items-stretch gap-2">
          <div className="w-10 shrink-0 rounded bg-[#090A0F] border border-white/[0.07] flex items-center justify-center text-[11px] font-mono font-bold text-violet-300">
            V1
          </div>
          <div className="flex-1 min-w-0 overflow-x-auto bg-[#090A0F] border border-white/[0.07] rounded-lg p-1.5 flex items-center gap-1.5 min-h-[70px] custom-scrollbar">
            {clips.length === 0 ? (
              <div className="w-full text-center text-xs text-zinc-500 py-4">
                Añade clips desde Directo, Cine/Series o tu Biblioteca para montar el vídeo.
              </div>
            ) : (
              clips.map((clip, idx) => {
                const dur = getClipTrimmedDuration(clip);
                const widthPx = Math.max(132, Math.min(340, Math.round(dur * 10)));
                const isSelected = clip.uid === selectedClipUid;
                const isMissing =
                  clip.sourceKind === 'studio' && Boolean(missingAssetIds?.has(clip.sourceId));
                return (
                  <button
                    key={clip.uid}
                    type="button"
                    onClick={() => onSelectClip(clip.uid)}
                    style={{ width: `${widthPx}px` }}
                    className={`shrink-0 h-14 rounded-md border text-left overflow-hidden flex items-center gap-2 px-2 cursor-pointer transition-colors ${
                      isMissing
                        ? 'bg-amber-950/35 border-amber-400/75'
                        : isSelected
                          ? 'bg-violet-600/25 border-violet-400'
                          : 'bg-[#151824] hover:bg-[#1B1F2E] border-white/[0.1]'
                    }`}
                  >
                    {clip.posterUrl ? (
                      <img
                        src={clip.posterUrl}
                        alt=""
                        className="w-12 h-10 rounded object-cover shrink-0 bg-black"
                      />
                    ) : (
                      <div className="w-10 h-10 rounded bg-black/50 shrink-0 flex items-center justify-center text-[10px] font-mono text-zinc-400">
                        #{idx + 1}
                      </div>
                    )}
                    <div className="min-w-0 flex-1">
                      <p className="text-[11px] font-semibold text-white truncate">
                        {clip.label}
                      </p>
                      {isMissing ? (
                        <p className="text-[9px] font-semibold text-amber-300 truncate">
                          Archivo no encontrado
                        </p>
                      ) : (
                        <p className="text-[10px] font-mono tabular-nums text-zinc-300 truncate">
                          {formatTimecode(dur, false)}
                          {clip.speed !== 1 ? ` · ${clip.speed}x` : ''}
                        </p>
                      )}
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>

        {/* Track T1 (Titles / Subtitles overview) */}
        {clips.some((c) => c.overlayTitle || c.subtitleText) && (
          <div className="flex items-stretch gap-2">
            <div className="w-10 shrink-0 rounded bg-[#090A0F] border border-white/[0.07] flex items-center justify-center text-[11px] font-mono font-bold text-amber-300">
              T1
            </div>
            <div className="flex-1 min-w-0 overflow-x-auto bg-[#090A0F] border border-white/[0.07] rounded-lg p-1.5 flex items-center gap-1.5 custom-scrollbar">
              {clips.map((clip) => {
                const dur = getClipTrimmedDuration(clip);
                const widthPx = Math.max(132, Math.min(340, Math.round(dur * 10)));
                const textSummary = clip.overlayTitle || clip.subtitleText || '—';
                return (
                  <button
                    key={`t-${clip.uid}`}
                    type="button"
                    onClick={() => onSelectClip(clip.uid)}
                    style={{ width: `${widthPx}px` }}
                    className={`shrink-0 h-8 rounded px-2 border text-left flex items-center gap-1.5 cursor-pointer ${
                      clip.uid === selectedClipUid
                        ? 'bg-amber-500/20 border-amber-400/55 text-amber-100'
                        : 'bg-[#151824] border-white/[0.07] text-zinc-400'
                    }`}
                  >
                    <Type className="w-3 h-3 shrink-0" />
                    <span className="text-[10px] truncate">{textSummary}</span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Track A1 (Background Music / Audio Mix) */}
        {audioTrackAsset && (
          <div className="flex items-stretch gap-2">
            <div className="w-10 shrink-0 rounded bg-[#090A0F] border border-white/[0.07] flex items-center justify-center text-[11px] font-mono font-bold text-emerald-300">
              A1
            </div>
            <div className="flex-1 bg-emerald-950/35 border border-emerald-500/30 rounded-lg px-3 py-1.5 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <Music className="w-3.5 h-3.5 text-emerald-300 shrink-0" />
                <span className="text-xs font-medium text-emerald-100 truncate">
                  {audioTrackAsset.title}
                </span>
                <span className="text-[11px] font-mono tabular-nums text-emerald-300/80">
                  Vol {Math.round(audioMixVolume * 100)}%
                </span>
              </div>
              <button
                type="button"
                onClick={onClearAudioTrack}
                aria-label="Quitar pista de audio"
                className="text-emerald-300/80 hover:text-white cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}

        {/* Selected Clip Precision Trim + Waveform & Filmstrip */}
        {selectedClip && (
          <div className="p-2.5 rounded-lg bg-[#090A0F] border border-white/[0.07] space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono tabular-nums">
              <span className="text-zinc-300 truncate max-w-[240px]">{selectedClip.label}</span>
              <span className="text-zinc-400">
                Entrada {selectedClip.inSec.toFixed(1)}s · Salida {selectedClip.outSec.toFixed(1)}s ·
                Playhead {currentTimeSec.toFixed(1)}s
              </span>
            </div>

            {selectedClip.analysis && selectedClip.analysis.thumbnails.length > 0 && (
              <div className="space-y-1">
                <div className="grid grid-cols-6 sm:grid-cols-12 gap-0.5 rounded overflow-hidden border border-white/[0.08] bg-black">
                  {selectedClip.analysis.thumbnails.map((th, i) => (
                    <button
                      key={`${th.timeSec}-${i}`}
                      type="button"
                      title={`Saltar a ${th.timeSec.toFixed(1)}s`}
                      onClick={() => onSeekToTime?.(th.timeSec)}
                      className="block w-full h-9 p-0 border-0 bg-black cursor-pointer hover:opacity-85 focus:outline-none focus:ring-1 focus:ring-violet-400"
                    >
                      <img
                        src={th.dataUrl}
                        alt=""
                        className="w-full h-full object-cover"
                      />
                    </button>
                  ))}
                </div>
                {selectedClip.analysis.audioPeaks.length > 0 && (
                  <div className="h-7 flex items-end gap-[2px] px-1 bg-[#11131C] rounded border border-white/[0.06]">
                    {selectedClip.analysis.audioPeaks.map((pk, idx) => (
                      <div
                        key={idx}
                        style={{ height: `${Math.max(12, Math.round(pk * 100))}%` }}
                        className="flex-1 bg-violet-400/75 rounded-t-[1px]"
                      />
                    ))}
                  </div>
                )}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
              <label className="space-y-1">
                <span className="flex justify-between text-[10px] font-mono text-zinc-400">
                  <span>Inicio (In)</span>
                  <span>{selectedClip.inSec.toFixed(1)}s</span>
                </span>
                <input
                  type="range"
                  min={0}
                  max={Math.max(0.5, selectedClip.outSec - 0.5)}
                  step={0.1}
                  value={selectedClip.inSec}
                  onChange={(e) =>
                    onUpdateClipTrim(selectedClip.uid, { inSec: Number(e.target.value) })
                  }
                  className="w-full accent-violet-500 cursor-pointer"
                />
              </label>
              <label className="space-y-1">
                <span className="flex justify-between text-[10px] font-mono text-zinc-400">
                  <span>Final (Out)</span>
                  <span>{selectedClip.outSec.toFixed(1)}s</span>
                </span>
                <input
                  type="range"
                  min={Math.min(selectedClip.durationSec, selectedClip.inSec + 0.5)}
                  max={Math.max(1, selectedClip.durationSec)}
                  step={0.1}
                  value={selectedClip.outSec}
                  onChange={(e) =>
                    onUpdateClipTrim(selectedClip.uid, { outSec: Number(e.target.value) })
                  }
                  className="w-full accent-violet-500 cursor-pointer"
                />
              </label>
            </div>
          </div>
        )}
      </div>
    </section>
  );
};
