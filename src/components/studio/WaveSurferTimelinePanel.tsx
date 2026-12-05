/**
 * @module src/components/studio/WaveSurferTimelinePanel
 * @description Interactive audio waveform, timeline ruler, and draggable trim regions
 * powered by `wavesurfer.js` (katspaugh/wavesurfer.js) inside Creator Studio Pro.
 */
import React, { useEffect, useRef, useState } from 'react';
import { Pause, Play, Scissors, Volume2, ZoomIn } from 'lucide-react';
import WaveSurfer from 'wavesurfer.js';
import RegionsPlugin from 'wavesurfer.js/dist/plugins/regions.js';
import TimelinePlugin from 'wavesurfer.js/dist/plugins/timeline.js';

export interface WaveSurferTimelinePanelProps {
  mediaUrl?: string | null;
  mediaLabel?: string;
  onRegionChange?: (range: { startSec: number; endSec: number }) => void;
}

export const WaveSurferTimelinePanel: React.FC<WaveSurferTimelinePanelProps> = ({
  mediaUrl,
  mediaLabel,
  onRegionChange,
}) => {
  const waveRef = useRef<HTMLDivElement | null>(null);
  const timelineRef = useRef<HTMLDivElement | null>(null);
  const wsRef = useRef<WaveSurfer | null>(null);
  const regionsRef = useRef<ReturnType<typeof RegionsPlugin.create> | null>(null);

  const [localBlobUrl, setLocalBlobUrl] = useState<string | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [duration, setDuration] = useState(0);
  const [currentTime, setCurrentTime] = useState(0);
  const [zoomPx, setZoomPx] = useState(24);
  const [regionRange, setRegionRange] = useState<{ startSec: number; endSec: number } | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  const activeUrl = localBlobUrl || mediaUrl || '';
  const onRegionChangeRef = useRef(onRegionChange);
  onRegionChangeRef.current = onRegionChange;

  useEffect(() => {
    return () => {
      if (localBlobUrl) URL.revokeObjectURL(localBlobUrl);
    };
  }, [localBlobUrl]);

  useEffect(() => {
    if (!waveRef.current || !activeUrl) return;
    setLoadError(null);
    setIsPlaying(false);
    setDuration(0);
    setCurrentTime(0);

    const regions = RegionsPlugin.create();
    regionsRef.current = regions;

    const plugins: Array<ReturnType<typeof RegionsPlugin.create> | ReturnType<typeof TimelinePlugin.create>> = [regions];
    if (timelineRef.current) {
      plugins.push(
        TimelinePlugin.create({
          container: timelineRef.current,
          height: 18,
          style: { fontSize: '10px', color: '#94a3b8' },
        })
      );
    }

    const ws = WaveSurfer.create({
      container: waveRef.current,
      height: 68,
      waveColor: '#6366f1',
      progressColor: '#22d3ee',
      cursorColor: '#f8fafc',
      barWidth: 2,
      barGap: 1,
      barRadius: 2,
      normalize: true,
      url: activeUrl,
      plugins,
    });
    wsRef.current = ws;

    ws.on('ready', (dur) => {
      setDuration(dur);
      const end = Math.min(dur, Math.max(1.5, Math.min(10, dur * 0.45)));
      regions.clearRegions();
      regions.addRegion({
        id: 'cut-region-1',
        start: 0,
        end,
        color: 'rgba(34, 211, 238, 0.22)',
        drag: true,
        resize: true,
      });
      const initial = { startSec: 0, endSec: Number(end.toFixed(2)) };
      setRegionRange(initial);
      onRegionChangeRef.current?.(initial);
    });

    ws.on('play', () => setIsPlaying(true));
    ws.on('pause', () => setIsPlaying(false));
    ws.on('timeupdate', (t) => setCurrentTime(t));
    ws.on('error', () => {
      setLoadError('No se pudo decodificar la forma de onda (sube un clip local MP3/WAV/MP4).');
    });

    regions.on('region-updated', (reg) => {
      const next = {
        startSec: Number(reg.start.toFixed(2)),
        endSec: Number(reg.end.toFixed(2)),
      };
      setRegionRange(next);
      onRegionChangeRef.current?.(next);
    });

    regions.on('region-clicked', (reg, e) => {
      e.stopPropagation();
      reg.play();
    });

    return () => {
      ws.destroy();
      wsRef.current = null;
      regionsRef.current = null;
    };
  }, [activeUrl]);

  useEffect(() => {
    if (wsRef.current && duration > 0) {
      try {
        wsRef.current.zoom(zoomPx);
      } catch {
        // ignore zoom before buffer decode
      }
    }
  }, [zoomPx, duration]);

  const handleLocalFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (localBlobUrl) URL.revokeObjectURL(localBlobUrl);
    setLocalBlobUrl(URL.createObjectURL(file));
    e.target.value = '';
  };

  const addQuickMarkerRegion = () => {
    const regions = regionsRef.current;
    if (!regions || duration <= 0) return;
    const start = Math.max(0, Math.min(currentTime, Math.max(0, duration - 1)));
    const end = Math.min(duration, start + Math.min(6, duration * 0.25));
    regions.clearRegions();
    regions.addRegion({
      id: `cut-${Date.now()}`,
      start,
      end,
      color: 'rgba(124, 58, 237, 0.28)',
      drag: true,
      resize: true,
    });
    const next = { startSec: Number(start.toFixed(2)), endSec: Number(end.toFixed(2)) };
    setRegionRange(next);
    onRegionChange?.(next);
  };

  return (
    <div className="rounded-xl border border-indigo-500/25 bg-[#0c101a] p-3 space-y-2.5 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <Volume2 className="w-4 h-4 text-cyan-400 shrink-0" />
          <span className="font-semibold text-white truncate">
            WaveSurfer NLE · {mediaLabel || 'Forma de Onda y Regiones'}
          </span>
        </div>
        <label className="cursor-pointer rounded-lg border border-white/15 bg-white/5 hover:bg-white/10 px-2.5 py-1 text-[11px] text-slate-200 transition-colors">
          Cargar audio/vídeo
          <input
            type="file"
            accept="audio/*,video/*"
            onChange={handleLocalFile}
            className="hidden"
          />
        </label>
      </div>

      {!activeUrl ? (
        <div className="rounded-lg border border-dashed border-white/15 bg-black/30 px-3 py-4 text-center text-[11px] text-slate-400">
          Selecciona un asset del Studio o carga un archivo local para visualizar su forma de onda y arrastrar regiones de corte.
        </div>
      ) : (
        <>
          <div className="rounded-lg bg-black/50 border border-white/10 p-2 space-y-1">
            <div ref={waveRef} className="w-full" />
            <div ref={timelineRef} className="w-full" />
          </div>

          {loadError && <div className="text-[11px] text-amber-300">{loadError}</div>}

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => wsRef.current?.playPause()}
                className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 hover:bg-indigo-500 px-2.5 py-1 text-[11px] font-semibold text-white"
              >
                {isPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                <span>{isPlaying ? 'Pausar' : 'Reproducir'}</span>
              </button>
              <button
                type="button"
                onClick={addQuickMarkerRegion}
                disabled={duration <= 0}
                className="inline-flex items-center gap-1 rounded-lg border border-cyan-500/40 bg-cyan-950/40 hover:bg-cyan-900/40 px-2.5 py-1 text-[11px] text-cyan-200 disabled:opacity-40"
              >
                <Scissors className="w-3.5 h-3.5" />
                <span>Marcar corte aquí</span>
              </button>
            </div>

            <div className="flex items-center gap-2 text-[11px] font-mono text-slate-300">
              <span>
                {currentTime.toFixed(1)}s / {duration.toFixed(1)}s
              </span>
              {regionRange && (
                <span className="rounded bg-cyan-500/15 border border-cyan-400/30 px-1.5 py-0.5 text-cyan-200">
                  [{regionRange.startSec}s–{regionRange.endSec}s]
                </span>
              )}
              <ZoomIn className="w-3.5 h-3.5 text-slate-400" />
              <input
                type="range"
                min={10}
                max={120}
                value={zoomPx}
                onChange={(e) => setZoomPx(Number(e.target.value))}
                aria-label="Zoom de forma de onda"
                className="w-16 accent-cyan-400"
              />
            </div>
          </div>
        </>
      )}
    </div>
  );
};
