import React, { useState } from 'react';
import {
  Activity,
  ArrowLeft,
  ArrowRight,
  Copy,
  Flag,
  Link2,
  Loader2,
  Lock,
  Magnet,
  Music,
  Rewind,
  Scissors,
  Trash2,
  Type,
  Unlock,
  Volume2,
  VolumeX,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {
  formatTimecode,
  getClipTrimmedDuration,
  type StudioAsset,
  type TimelineClipItem,
  type TimelineMarker,
} from './studioTypes';

interface StudioTimelineDockProps {
  clips: TimelineClipItem[];
  selectedClipUid: string | null;
  audioTrackAsset: StudioAsset | null;
  audioMixVolume: number;
  currentTimeSec: number;
  markers?: TimelineMarker[];
  onSelectClip: (uid: string) => void;
  onMoveClip: (uid: string, dir: -1 | 1) => void;
  onDuplicateClip: (uid: string) => void;
  onRemoveClip: (uid: string) => void;
  onAnalyzeClip: (clip: TimelineClipItem) => void;
  onUpdateClipTrim: (uid: string, patch: { inSec?: number; outSec?: number }) => void;
  onClearAudioTrack: () => void;
  missingAssetIds?: Set<string>;
  onSeekToTime?: (sec: number) => void;
  onSplitAtPlayhead?: (sec: number) => void;
  onInsertInstantReplay?: (uid: string) => void;
  onAddMarker?: (sec: number) => void;
  onRemoveMarker?: (id: string) => void;
}

const MARKER_DOT_CLASS: Record<TimelineMarker['color'], string> = {
  emerald: 'bg-emerald-400 border-emerald-200',
  amber: 'bg-amber-400 border-amber-200',
  rose: 'bg-rose-400 border-rose-200',
  cyan: 'bg-cyan-400 border-cyan-200',
  violet: 'bg-violet-400 border-violet-200',
};

export const StudioTimelineDock: React.FC<StudioTimelineDockProps> = ({
  clips,
  selectedClipUid,
  audioTrackAsset,
  audioMixVolume,
  currentTimeSec,
  markers = [],
  onSelectClip,
  onMoveClip,
  onDuplicateClip,
  onRemoveClip,
  onAnalyzeClip,
  onUpdateClipTrim,
  onClearAudioTrack,
  missingAssetIds,
  onSeekToTime,
  onSplitAtPlayhead,
  onInsertInstantReplay,
  onAddMarker,
  onRemoveMarker,
}) => {
  const [zoom, setZoom] = useState(1);
  const [snapEnabled, setSnapEnabled] = useState(true);
  const [rippleEnabled, setRippleEnabled] = useState(true);
  const [v1Locked, setV1Locked] = useState(false);
  const [a1Muted, setA1Muted] = useState(false);

  const totalSec = clips.reduce((acc, c) => acc + getClipTrimmedDuration(c), 0);
  const selectedClip = clips.find((c) => c.uid === selectedClipUid) || null;

  const snapSec = (val: number): number => {
    if (!snapEnabled) return Number(val.toFixed(1));
    // Snap to nearby marker within 0.35s, otherwise 0.5s grid
    for (const mk of markers) {
      if (Math.abs(mk.timeSec - val) <= 0.35) {
        return Number(mk.timeSec.toFixed(1));
      }
    }
    return Number((Math.round(val * 2) / 2).toFixed(1));
  };

  return (
    <section className="bg-[#11131C] border border-white/[0.08] rounded-xl flex flex-col overflow-hidden">
      {/* Timeline Header */}
      <div className="px-3 py-2 border-b border-white/[0.08] flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2.5">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-300">
            Línea de Tiempo
          </h3>
          <span className="text-[11px] font-mono tabular-nums text-zinc-400">
            {clips.length} {clips.length === 1 ? 'clip' : 'clips'} · Total {formatTimecode(totalSec, false)}
          </span>

          {/* Pro NLE Toggles: Snap, Ripple, Marker, Zoom */}
          <div className="flex items-center gap-1 pl-1 border-l border-white/[0.08]">
            <button
              type="button"
              onClick={() => setSnapEnabled((v) => !v)}
              title="Imán de precisión (0.5s / marcadores)"
              className={`h-6.5 px-1.5 rounded text-[10px] font-medium inline-flex items-center gap-1 cursor-pointer border ${
                snapEnabled
                  ? 'bg-cyan-500/20 border-cyan-400/45 text-cyan-200'
                  : 'bg-white/[0.04] border-white/[0.08] text-zinc-400'
              }`}
            >
              <Magnet className="w-3 h-3" />
              <span className="hidden md:inline">Imán</span>
            </button>
            <button
              type="button"
              onClick={() => setRippleEnabled((v) => !v)}
              title="Edición Ripple (auto-cerrar huecos)"
              className={`h-6.5 px-1.5 rounded text-[10px] font-medium inline-flex items-center gap-1 cursor-pointer border ${
                rippleEnabled
                  ? 'bg-violet-500/20 border-violet-400/45 text-violet-200'
                  : 'bg-white/[0.04] border-white/[0.08] text-zinc-400'
              }`}
            >
              <Link2 className="w-3 h-3" />
              <span className="hidden md:inline">Ripple</span>
            </button>
            {onAddMarker && (
              <button
                type="button"
                disabled={!selectedClip}
                onClick={() => onAddMarker(currentTimeSec)}
                title="Añadir marcador en Playhead (M)"
                className="h-6.5 px-1.5 rounded bg-amber-500/15 hover:bg-amber-500/30 border border-amber-400/35 text-[10px] font-medium text-amber-200 inline-flex items-center gap-1 cursor-pointer disabled:opacity-40"
              >
                <Flag className="w-3 h-3" />
                <span className="hidden sm:inline">Marcador</span>
              </button>
            )}
            <div className="hidden sm:flex items-center gap-1 ml-1 bg-[#090A0F] border border-white/[0.08] rounded px-1.5 h-6.5">
              <button
                type="button"
                onClick={() => setZoom((z) => Math.max(0.6, Number((z - 0.25).toFixed(2))))}
                aria-label="Alejar zoom"
                className="text-zinc-400 hover:text-white cursor-pointer"
              >
                <ZoomOut className="w-3 h-3" />
              </button>
              <input
                type="range"
                min={0.6}
                max={2.4}
                step={0.1}
                value={zoom}
                onChange={(e) => setZoom(Number(e.target.value))}
                aria-label="Zoom de línea de tiempo"
                className="w-14 accent-violet-500 cursor-pointer"
              />
              <button
                type="button"
                onClick={() => setZoom((z) => Math.min(2.4, Number((z + 0.25).toFixed(2))))}
                aria-label="Acercar zoom"
                className="text-zinc-400 hover:text-white cursor-pointer"
              >
                <ZoomIn className="w-3 h-3" />
              </button>
            </div>
          </div>
        </div>

        {selectedClip && (
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              disabled={v1Locked}
              onClick={() => onMoveClip(selectedClip.uid, -1)}
              title="Mover a la izquierda"
              aria-label="Mover clip a la izquierda"
              className="h-7 w-7 rounded bg-white/[0.06] hover:bg-white/[0.12] disabled:opacity-35 text-zinc-200 flex items-center justify-center cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              disabled={v1Locked}
              onClick={() => onMoveClip(selectedClip.uid, 1)}
              title="Mover a la derecha"
              aria-label="Mover clip a la derecha"
              className="h-7 w-7 rounded bg-white/[0.06] hover:bg-white/[0.12] disabled:opacity-35 text-zinc-200 flex items-center justify-center cursor-pointer"
            >
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
            {onSplitAtPlayhead && (
              <button
                type="button"
                disabled={v1Locked}
                onClick={() => onSplitAtPlayhead(currentTimeSec)}
                title="Dividir clip en Playhead (S)"
                className="h-7 px-2 rounded bg-white/[0.06] hover:bg-white/[0.12] disabled:opacity-35 text-[11px] text-zinc-200 inline-flex items-center gap-1 cursor-pointer"
              >
                <Scissors className="w-3 h-3 text-violet-300" />
                <span className="hidden sm:inline">Dividir</span>
              </button>
            )}
            {onInsertInstantReplay && (
              <button
                type="button"
                disabled={v1Locked}
                onClick={() => onInsertInstantReplay(selectedClip.uid)}
                title="Insertar repetición instantánea 0.5x justo detrás"
                className="h-7 px-2 rounded bg-emerald-600/20 hover:bg-emerald-600/35 border border-emerald-500/35 disabled:opacity-35 text-[11px] text-emerald-200 inline-flex items-center gap-1 cursor-pointer"
              >
                <Rewind className="w-3 h-3" />
                <span>Replay 0.5x</span>
              </button>
            )}
            <button
              type="button"
              disabled={v1Locked}
              onClick={() => onDuplicateClip(selectedClip.uid)}
              title="Duplicar clip"
              aria-label="Duplicar clip"
              className="h-7 px-2 rounded bg-white/[0.06] hover:bg-white/[0.12] disabled:opacity-35 text-[11px] text-zinc-200 inline-flex items-center gap-1 cursor-pointer"
            >
              <Copy className="w-3 h-3" />
              <span className="hidden md:inline">Duplicar</span>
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
              <span>{selectedClip.analysis ? 'Reanalizar' : 'Picos Audio'}</span>
            </button>
            <button
              type="button"
              disabled={v1Locked}
              onClick={() => onRemoveClip(selectedClip.uid)}
              title="Quitar de la línea de tiempo"
              aria-label="Quitar clip de la línea de tiempo"
              className="h-7 px-2 rounded bg-red-600/20 hover:bg-red-600/35 disabled:opacity-35 text-red-200 inline-flex items-center gap-1 cursor-pointer"
            >
              <Trash2 className="w-3 h-3" />
            </button>
          </div>
        )}
      </div>

      {/* Colored Timeline Markers Strip */}
      {markers.length > 0 && (
        <div className="px-3 py-1.5 border-b border-white/[0.06] bg-[#0B0D14] flex flex-wrap items-center gap-1.5">
          <span className="text-[10px] uppercase tracking-wider text-zinc-500 font-semibold mr-1">
            Marcadores:
          </span>
          {markers.map((mk) => (
            <div
              key={mk.id}
              className="inline-flex items-center gap-1 pl-1.5 pr-1 py-0.5 rounded bg-white/[0.05] border border-white/[0.08] text-[10px] text-zinc-200"
            >
              <button
                type="button"
                onClick={() => onSeekToTime?.(mk.timeSec)}
                className="inline-flex items-center gap-1 cursor-pointer hover:text-white"
              >
                <span className={`w-2 h-2 rounded-full border ${MARKER_DOT_CLASS[mk.color]}`} />
                <span className="font-mono text-zinc-400">{formatTimecode(mk.timeSec, false)}</span>
                <span className="max-w-[110px] truncate">{mk.label}</span>
              </button>
              {onRemoveMarker && (
                <button
                  type="button"
                  onClick={() => onRemoveMarker(mk.id)}
                  aria-label="Quitar marcador"
                  className="text-zinc-500 hover:text-rose-300 cursor-pointer ml-0.5"
                >
                  <X className="w-2.5 h-2.5" />
                </button>
              )}
            </div>
          ))}
        </div>
      )}

      {/* Tracks V1, T1, A1 */}
      <div className="p-3 space-y-2">
        {/* Track V1 */}
        <div className="flex items-stretch gap-2">
          <div className="w-11 shrink-0 rounded bg-[#090A0F] border border-white/[0.07] flex flex-col items-center justify-center gap-1 py-1">
            <span className="text-[11px] font-mono font-bold text-violet-300">V1</span>
            <button
              type="button"
              onClick={() => setV1Locked((v) => !v)}
              title={v1Locked ? 'Desbloquear pista V1' : 'Bloquear pista V1'}
              className={`cursor-pointer ${v1Locked ? 'text-amber-300' : 'text-zinc-500 hover:text-zinc-300'}`}
            >
              {v1Locked ? <Lock className="w-3 h-3" /> : <Unlock className="w-3 h-3" />}
            </button>
          </div>
          <div className="flex-1 min-w-0 overflow-x-auto bg-[#090A0F] border border-white/[0.07] rounded-lg p-1.5 flex items-center gap-1.5 min-h-[76px] custom-scrollbar">
            {clips.length === 0 ? (
              <div className="w-full text-center text-xs text-zinc-500 py-4">
                Añade clips desde Directo, Cine/Series o tu Biblioteca para montar el vídeo.
              </div>
            ) : (
              clips.map((clip, idx) => {
                const dur = getClipTrimmedDuration(clip);
                const widthPx = Math.max(118, Math.min(540, Math.round(dur * 11 * zoom)));
                const isSelected = clip.uid === selectedClipUid;
                const isMissing =
                  clip.sourceKind === 'studio' && Boolean(missingAssetIds?.has(clip.sourceId));
                const miniPeaks = clip.analysis?.audioPeaks?.slice(0, 22) || [];
                return (
                  <button
                    key={clip.uid}
                    type="button"
                    onClick={() => onSelectClip(clip.uid)}
                    style={{ width: `${widthPx}px` }}
                    className={`shrink-0 h-16 rounded-md border text-left overflow-hidden flex flex-col justify-between px-2 py-1.5 cursor-pointer transition-colors ${
                      isMissing
                        ? 'bg-amber-950/35 border-amber-400/75'
                        : isSelected
                          ? 'bg-violet-600/25 border-violet-400'
                          : 'bg-[#151824] hover:bg-[#1B1F2E] border-white/[0.1]'
                    }`}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      {clip.posterUrl ? (
                        <img
                          src={clip.posterUrl}
                          alt=""
                          className="w-10 h-8 rounded object-cover shrink-0 bg-black"
                        />
                      ) : (
                        <div className="w-8 h-8 rounded bg-black/50 shrink-0 flex items-center justify-center text-[10px] font-mono text-zinc-400">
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
                            {clip.kenBurns ? ' · KB' : ''}
                          </p>
                        )}
                      </div>
                    </div>

                    {/* Inline Audio Peak Sparkline */}
                    {miniPeaks.length > 0 && (
                      <div className="h-2.5 flex items-end gap-[1px] opacity-85">
                        {miniPeaks.map((pk, pi) => (
                          <div
                            key={pi}
                            style={{ height: `${Math.max(15, Math.round(pk * 100))}%` }}
                            className={`flex-1 rounded-t-[1px] ${
                              pk > 0.78 ? 'bg-amber-400' : 'bg-violet-400/75'
                            }`}
                          />
                        ))}
                      </div>
                    )}
                  </button>
                );
              })
            )}
          </div>
        </div>

        {/* Track T1 (Titles / Subtitles overview) */}
        {clips.some((c) => c.overlayTitle || c.subtitleText) && (
          <div className="flex items-stretch gap-2">
            <div className="w-11 shrink-0 rounded bg-[#090A0F] border border-white/[0.07] flex items-center justify-center text-[11px] font-mono font-bold text-amber-300">
              T1
            </div>
            <div className="flex-1 min-w-0 overflow-x-auto bg-[#090A0F] border border-white/[0.07] rounded-lg p-1.5 flex items-center gap-1.5 custom-scrollbar">
              {clips.map((clip) => {
                const dur = getClipTrimmedDuration(clip);
                const widthPx = Math.max(118, Math.min(540, Math.round(dur * 11 * zoom)));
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

        {/* Track A1 (Background Music / Voiceover Mix) */}
        {audioTrackAsset && (
          <div className="flex items-stretch gap-2">
            <div className="w-11 shrink-0 rounded bg-[#090A0F] border border-white/[0.07] flex flex-col items-center justify-center gap-0.5 py-1">
              <span className="text-[11px] font-mono font-bold text-emerald-300">A1</span>
              <button
                type="button"
                onClick={() => setA1Muted((v) => !v)}
                title={a1Muted ? 'Activar pista A1' : 'Silenciar vista previa A1'}
                className={`cursor-pointer ${a1Muted ? 'text-rose-400' : 'text-zinc-500 hover:text-zinc-300'}`}
              >
                {a1Muted ? <VolumeX className="w-3 h-3" /> : <Volume2 className="w-3 h-3" />}
              </button>
            </div>
            <div
              className={`flex-1 rounded-lg px-3 py-1.5 flex items-center justify-between gap-2 border ${
                a1Muted
                  ? 'bg-zinc-900/60 border-white/[0.08] opacity-65'
                  : 'bg-emerald-950/35 border-emerald-500/30'
              }`}
            >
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
                  <div className="h-8 flex items-end gap-[2px] px-1 bg-[#11131C] rounded border border-white/[0.06]">
                    {selectedClip.analysis.audioPeaks.map((pk, idx) => (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => {
                          const targetT =
                            (idx / Math.max(1, selectedClip.analysis!.audioPeaks.length)) *
                            (selectedClip.analysis!.durationSec || selectedClip.durationSec);
                          onSeekToTime?.(Number(targetT.toFixed(1)));
                        }}
                        title={`Pico de audio (${Math.round(pk * 100)}%)`}
                        style={{ height: `${Math.max(12, Math.round(pk * 100))}%` }}
                        className={`flex-1 rounded-t-[1px] cursor-pointer ${
                          pk > 0.78 ? 'bg-amber-400' : 'bg-violet-400/75 hover:bg-violet-300'
                        }`}
                      />
                    ))}
                  </div>
                )}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
              <label className="space-y-1">
                <span className="flex justify-between text-[10px] font-mono text-zinc-400">
                  <span>Inicio (In) {snapEnabled ? '· Imán' : ''}</span>
                  <span>{selectedClip.inSec.toFixed(1)}s</span>
                </span>
                <input
                  type="range"
                  min={0}
                  max={Math.max(0.5, selectedClip.outSec - 0.5)}
                  step={0.1}
                  value={selectedClip.inSec}
                  disabled={v1Locked}
                  onChange={(e) =>
                    onUpdateClipTrim(selectedClip.uid, { inSec: snapSec(Number(e.target.value)) })
                  }
                  className="w-full accent-violet-500 cursor-pointer"
                />
              </label>
              <label className="space-y-1">
                <span className="flex justify-between text-[10px] font-mono text-zinc-400">
                  <span>Final (Out) {snapEnabled ? '· Imán' : ''}</span>
                  <span>{selectedClip.outSec.toFixed(1)}s</span>
                </span>
                <input
                  type="range"
                  min={Math.min(selectedClip.durationSec, selectedClip.inSec + 0.5)}
                  max={Math.max(1, selectedClip.durationSec)}
                  step={0.1}
                  value={selectedClip.outSec}
                  disabled={v1Locked}
                  onChange={(e) =>
                    onUpdateClipTrim(selectedClip.uid, { outSec: snapSec(Number(e.target.value)) })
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
