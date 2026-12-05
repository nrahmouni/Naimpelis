/**
 * @module src/components/studio/MediabunnyClientTools
 * @description Client-side hardware-accelerated WebCodecs toolkit powered by `mediabunny`
 * (Vanilagy/mediabunny) for instant metadata inspection, local MP4 trimming, and audio extraction
 * without uploading large files to the server.
 */
import React, { useState } from 'react';
import { Cpu, Download, FileVideo, Loader2, Scissors } from 'lucide-react';

export interface MediabunnyClientToolsProps {
  suggestedRange?: { startSec: number; endSec: number } | null;
}

interface InspectedMediaMeta {
  fileName: string;
  sizeMb: string;
  durationSec: number;
  videoCodec: string;
  resolution: string;
  audioCodec: string;
  sampleRate: string;
}

export const MediabunnyClientTools: React.FC<MediabunnyClientToolsProps> = ({
  suggestedRange,
}) => {
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [meta, setMeta] = useState<InspectedMediaMeta | null>(null);
  const [startSec, setStartSec] = useState<number>(0);
  const [endSec, setEndSec] = useState<number>(8);
  const [audioOnly, setAudioOnly] = useState<boolean>(false);
  const [busy, setBusy] = useState<boolean>(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const inspectFile = async (file: File) => {
    setSelectedFile(file);
    setBusy(true);
    setErrorMsg(null);
    setStatusMsg('Analizando pistas con Mediabunny WebCodecs...');
    try {
      const mb = await import('mediabunny');
      const input = new mb.Input({
        formats: mb.ALL_FORMATS,
        source: new mb.BlobSource(file),
      });
      const durationSec = await input.computeDuration();
      const vTrack = await input.getPrimaryVideoTrack();
      const aTrack = await input.getPrimaryAudioTrack();
      const cleanDur = Number.isFinite(durationSec) ? Number(durationSec.toFixed(2)) : 0;

      setMeta({
        fileName: file.name,
        sizeMb: (file.size / (1024 * 1024)).toFixed(2),
        durationSec: cleanDur,
        videoCodec: vTrack?.codec ? String(vTrack.codec) : 'Sin vídeo',
        resolution: vTrack ? `${vTrack.displayWidth}x${vTrack.displayHeight}` : '—',
        audioCodec: aTrack?.codec ? String(aTrack.codec) : 'Sin audio',
        sampleRate: aTrack?.sampleRate ? `${aTrack.sampleRate} Hz` : '—',
      });
      setStartSec(suggestedRange?.startSec ?? 0);
      setEndSec(
        suggestedRange?.endSec && suggestedRange.endSec <= cleanDur
          ? suggestedRange.endSec
          : Math.min(cleanDur || 8, 10)
      );
      setStatusMsg('Metadatos leídos en cliente (0 bytes subidos al servidor).');
      input.dispose?.();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'No se pudo inspeccionar el archivo en navegador.');
      setStatusMsg(null);
    } finally {
      setBusy(false);
    }
  };

  const handleClientTrimExport = async () => {
    if (!selectedFile) return;
    setBusy(true);
    setErrorMsg(null);
    setStatusMsg('Procesando recorte en GPU/WebCodecs local...');
    try {
      const mb = await import('mediabunny');
      const input = new mb.Input({
        formats: mb.ALL_FORMATS,
        source: new mb.BlobSource(selectedFile),
      });
      const target = new mb.BufferTarget();
      const output = new mb.Output({
        format: new mb.Mp4OutputFormat(),
        target,
      });

      const safeStart = Math.max(0, Number(startSec) || 0);
      const safeEnd = Math.max(safeStart + 0.5, Number(endSec) || safeStart + 5);

      const conversion = await mb.Conversion.init({
        input,
        output,
        trim: { start: safeStart, end: safeEnd },
        video: audioOnly ? { discard: true } : undefined,
      });

      if (!conversion.isValid) {
        const reason = conversion.discardedTracks.map((d) => d.reason).join(', ');
        throw new Error(`El navegador no soporta recodificar estas pistas vía WebCodecs (${reason || 'codec'}).`);
      }

      await conversion.execute();
      const buffer = target.buffer;
      if (!buffer || buffer.byteLength === 0) {
        throw new Error('La exportación WebCodecs produjo un buffer vacío.');
      }

      const blob = new Blob([buffer], { type: audioOnly ? 'audio/mp4' : 'video/mp4' });
      const dlUrl = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = dlUrl;
      const baseName = selectedFile.name.replace(/\.[^.]+$/, '');
      a.download = `${baseName}_clip_${safeStart}s-${safeEnd}s.${audioOnly ? 'm4a' : 'mp4'}`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(dlUrl), 30_000);
      setStatusMsg(
        `Exportado en cliente (${(buffer.byteLength / (1024 * 1024)).toFixed(2)} MB) sin carga al servidor.`
      );
      input.dispose?.();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Fallo durante la exportación WebCodecs.');
      setStatusMsg(null);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="rounded-xl border border-emerald-500/25 bg-[#0b1316] p-3 space-y-2.5 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Cpu className="w-4 h-4 text-emerald-400" />
          <span className="font-semibold text-white">Mediabunny WebCodecs · Recorte Local Sin Servidor</span>
        </div>
        <label className="cursor-pointer rounded-lg border border-emerald-500/40 bg-emerald-950/40 hover:bg-emerald-900/40 px-2.5 py-1 text-[11px] text-emerald-200 transition-colors">
          Elegir MP4/WebM/MOV
          <input
            type="file"
            accept="video/*,audio/*"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void inspectFile(f);
              e.target.value = '';
            }}
            className="hidden"
          />
        </label>
      </div>

      {meta && (
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5 rounded-lg bg-black/40 border border-white/10 p-2 font-mono text-[10px] text-slate-300">
          <div className="truncate col-span-2 sm:col-span-3 text-emerald-300 flex items-center gap-1.5">
            <FileVideo className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">{meta.fileName}</span>
            <span className="text-slate-400">({meta.sizeMb} MB · {meta.durationSec}s)</span>
          </div>
          <div>Vídeo: {meta.videoCodec}</div>
          <div>Res: {meta.resolution}</div>
          <div>Audio: {meta.audioCodec} ({meta.sampleRate})</div>
        </div>
      )}

      {selectedFile && (
        <div className="flex flex-wrap items-center gap-2">
          <label className="flex items-center gap-1 text-[11px] text-slate-300">
            Inicio (s)
            <input
              type="number"
              min={0}
              step={0.5}
              value={startSec}
              onChange={(e) => setStartSec(Number(e.target.value))}
              className="w-16 rounded bg-black/50 border border-white/15 px-1.5 py-1 font-mono text-white"
            />
          </label>
          <label className="flex items-center gap-1 text-[11px] text-slate-300">
            Fin (s)
            <input
              type="number"
              min={0.5}
              step={0.5}
              value={endSec}
              onChange={(e) => setEndSec(Number(e.target.value))}
              className="w-16 rounded bg-black/50 border border-white/15 px-1.5 py-1 font-mono text-white"
            />
          </label>
          {suggestedRange && (
            <button
              type="button"
              onClick={() => {
                setStartSec(suggestedRange.startSec);
                setEndSec(suggestedRange.endSec);
              }}
              className="rounded-lg border border-cyan-500/35 bg-cyan-950/40 px-2 py-1 text-[10px] text-cyan-200 hover:bg-cyan-900/40"
            >
              Usar región WaveSurfer
            </button>
          )}
          <label className="flex items-center gap-1.5 text-[11px] text-slate-300 cursor-pointer">
            <input
              type="checkbox"
              checked={audioOnly}
              onChange={(e) => setAudioOnly(e.target.checked)}
              className="accent-emerald-400"
            />
            Solo audio (.m4a)
          </label>
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleClientTrimExport()}
            className="ml-auto inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 px-3 py-1.5 text-[11px] font-semibold text-white"
          >
            {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Scissors className="w-3.5 h-3.5" />}
            <span>Exportar en Navegador</span>
            <Download className="w-3 h-3" />
          </button>
        </div>
      )}

      {statusMsg && <div className="text-[11px] text-emerald-300">{statusMsg}</div>}
      {errorMsg && <div className="text-[11px] text-amber-300">{errorMsg}</div>}
    </div>
  );
};
