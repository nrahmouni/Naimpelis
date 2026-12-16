import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  Camera,
  Check,
  Clapperboard,
  Download,
  Film,
  Loader2,
  Music,
  Play,
  Sliders,
  Sparkles,
  Upload,
} from 'lucide-react';
import { domToPng } from 'modern-screenshot';
import type { CineStudioProject } from '../../../shared/cineStudioTypes';
import type { AudioBeatAnalysisResult, BeatSyncPlanResult } from '../../../shared/beatSyncEngine';
import {
  MARKETING_TRAILER_TEMPLATES,
  buildMarketingTrailerPlan,
  type MarketingShotRecipe,
  type MarketingTrailerPlan,
  type TrailerCameraMotion,
  type TrailerAspectRatio,
  type TrailerTemplateId,
} from '../../../shared/marketingShotcraftEngine';
import type { RiffanMotionTransition } from '../../../shared/motionGraphicsEngine';

interface RenderedTrailerResult {
  jobId: string;
  title: string;
  aspectRatio: TrailerAspectRatio;
  width: number;
  height: number;
  durationSec: number;
  bpm: number;
  shotsCount: number;
  usedRealCapturesCount: number;
  sizeBytes: number;
  videoUrl: string;
  fileName: string;
}

interface MarketingStudioDeckProps {
  activeProject: CineStudioProject | null;
  onProjectUpdated?: (project: CineStudioProject) => void;
  onPlayVideo?: (rawUrl: string, meta?: { title?: string; subtitle?: string }) => void;
  onNotify?: (msg: string) => void;
}

const TRANSITION_OPTIONS: Array<{ id: RiffanMotionTransition; label: string }> = [
  {id:'fade',label:'Fundido suave'},
  { id: 'smoothleft', label: 'Deslizamiento Fluido' },
  { id: 'wipeleft', label: 'Barrido Editorial' },
  { id: 'slideup', label: 'Subida Dinámica' },
  { id: 'circleopen', label: 'Apertura Iris Cine' },
  { id: 'dissolve', label: 'Disolvencia Cine' },
  { id: 'fadeblack', label: 'Fundido a Negro' },
];

export const MarketingStudioDeck: React.FC<MarketingStudioDeckProps> = ({
  activeProject,
  onProjectUpdated,
  onPlayVideo,
  onNotify,
}) => {
  const [selectedTemplateId, setSelectedTemplateId] =
    useState<TrailerTemplateId>('riffan_apex_launch');
  const [aspectRatio, setAspectRatio] = useState<TrailerAspectRatio>('16:9');
  const [bpm, setBpm] = useState<number>(124);
  const [title,setTitle]=useState('RiffanTV APEX · Tráiler Oficial');
  const [audioBedStyle,setAudioBedStyle]=useState<MarketingTrailerPlan['audioBedStyle']>('cinematic_pulse');
  const [shots, setShots] = useState<MarketingShotRecipe[]>(() =>
    buildMarketingTrailerPlan('riffan_apex_launch').shots
  );
  const [selectedShotId, setSelectedShotId] = useState<string>('shot_hero');

  const [capturingShotId, setCapturingShotId] = useState<string | null>(null);
  const [renderingTrailer, setRenderingTrailer] = useState<boolean>(false);
  const [renderedTrailer, setRenderedTrailer] = useState<RenderedTrailerResult | null>(null);
  const [renderedPlan,setRenderedPlan]=useState<MarketingTrailerPlan|null>(null);
  const [trailerError, setTrailerError] = useState<string | null>(null);

  // Beat-Sync Audio Engine state
  const [beatLoading, setBeatLoading] = useState<boolean>(false);
  const [beatAnalysis, setBeatAnalysis] = useState<AudioBeatAnalysisResult | null>(null);
  const [beatPlan, setBeatPlan] = useState<BeatSyncPlanResult | null>(null);
  const [beatError, setBeatError] = useState<string | null>(null);

  const abortRef = useRef<AbortController | null>(null);
  const beatAbortRef=useRef<AbortController|null>(null);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
      beatAbortRef.current?.abort();
    };
  }, []);

  const currentPlan = useMemo(
    () =>
      buildMarketingTrailerPlan(selectedTemplateId, {
        aspectRatio,
        bpm,
        shots,title,audioBedStyle,
      }),
    [selectedTemplateId, aspectRatio, bpm, shots,title,audioBedStyle]
  );

  const selectedShot =
    shots.find((s) => s.id === selectedShotId) || shots[0] || null;

  const updateShot=(id:string,patch:Partial<MarketingShotRecipe>)=>setShots(prev=>prev.map(s=>s.id===id?{...s,...patch}:s));
  const moveShot=(id:string,delta:number)=>setShots(prev=>{
    const i=prev.findIndex(s=>s.id===id),j=i+delta;
    if(i<0||j<0||j>=prev.length)return prev;
    const next=[...prev];[next[i],next[j]]=[next[j],next[i]];
    return next.map((s,order)=>({...s,order:order+1}));
  });
  const addShot=()=>{
    if(shots.length>=8)return;
    const id='shot_'+Date.now().toString(36);
    setShots(prev=>[...prev,{id,order:prev.length+1,surfaceTag:'home',kicker:'RIFFANTV',headline:'Nuevo plano',subheadline:'',accentHex:'#9146FF',durationSec:4,cameraMotion:'ken_burns_in',transitionOut:'fade'}]);
    setSelectedShotId(id);
  };
  const removeShot=()=>{
    if(!selectedShot||shots.length<=1)return;
    const next=shots.filter(s=>s.id!==selectedShot.id).map((s,order)=>({...s,order:order+1}));
    setShots(next);setSelectedShotId(next[0].id);
  };
  const handleSelectTemplate = (tplId: TrailerTemplateId) => {
    setSelectedTemplateId(tplId);
    const tpl = MARKETING_TRAILER_TEMPLATES.find((t) => t.id === tplId);
    if (tpl) {
      setAspectRatio(tpl.defaultAspect);
      setBpm(tpl.defaultBpm);
      setTitle(tpl.name);
      setAudioBedStyle(tpl.audioBedStyle);
      const nextPlan = buildMarketingTrailerPlan(tplId);
      setShots(nextPlan.shots);
      if (nextPlan.shots[0]) setSelectedShotId(nextPlan.shots[0].id);
    }
    setTrailerError(null);
  };

  const handleCaptureLiveInterface = async (shotId: string) => {
    setCapturingShotId(shotId);
    setTrailerError(null);
    try {
      const targetEl =
        (document.querySelector('main') as HTMLElement | null) || document.body;
      const dataUrl = await domToPng(targetEl, {
        scale: 0.75,
        backgroundColor: '#05060B',
      });
      setShots((prev) =>
        prev.map((s) => (s.id === shotId ? { ...s, captureDataUrl: dataUrl } : s))
      );
      onNotify?.('Interfaz real de RiffanTV capturada para la escena del tráiler.');
    } catch {
      setTrailerError('No se pudo capturar la pantalla actual. Puedes subir una captura PNG/JPG.');
    } finally {
      setCapturingShotId(null);
    }
  };

  const handleUploadShotImage = (
    shotId: string,
    ev: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = ev.target.files?.[0];
    if (!file) return;
    if (file.size > 2.4 * 1024 * 1024) {
      setTrailerError('La imagen supera el límite de 2.4 MB.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      if (result.startsWith('data:image/')) {
        setShots((prev) =>
          prev.map((s) => (s.id === shotId ? { ...s, captureDataUrl: result } : s))
        );
        setTrailerError(null);
      }
    };
    reader.readAsDataURL(file);
    ev.target.value = '';
  };

  const handleRenderTrailerMp4 = async () => {
    abortRef.current?.abort();
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    setRenderingTrailer(true);
    setRenderedTrailer(null);
    setTrailerError(null);

    try {
      const res = await fetch('/api/marketing/trailers/render', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: ctrl.signal,
        body: JSON.stringify({
          templateId: selectedTemplateId,
          aspectRatio,
          bpm,
          shots: currentPlan.shots,
          title:currentPlan.title,
          audioBedStyle:currentPlan.audioBedStyle,
        }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        job?: RenderedTrailerResult;
        error?: string;
      };
      if (!res.ok || !data.ok || !data.job) {
        throw new Error(data.error || 'Error renderizando el tráiler MP4');
      }
      setRenderedTrailer(data.job);
      setRenderedPlan(currentPlan);
      onNotify?.(`Tráiler MP4 generado (${data.job.durationSec.toFixed(1)}s · ${data.job.aspectRatio}).`);
    } catch (err) {
      if ((err as Error)?.name === 'AbortError') return;
      setTrailerError((err as Error)?.message || 'No se pudo generar el tráiler.');
    } finally {
      setRenderingTrailer(false);
    }
  };

  const handleRunBeatSync = async (applyToProject: boolean) => {
    if (!activeProject) return;
    beatAbortRef.current?.abort();
    const ctrl = new AbortController();
    beatAbortRef.current = ctrl;
    setBeatLoading(true);
    setBeatError(null);
    try {
      const res = await fetch(`/api/cinestudio/projects/${encodeURIComponent(activeProject.id)}/beat-sync`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: ctrl.signal,
        body: JSON.stringify({
          preferDownbeats: true,
          apply: applyToProject,
        }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        analysis?: AudioBeatAnalysisResult;
        plan?: BeatSyncPlanResult;
        project?: CineStudioProject;
        error?: string;
      };
      if (!res.ok || !data.ok || !data.analysis || !data.plan) {
        throw new Error(data.error || 'Error analizando el ritmo de audio');
      }
      setBeatAnalysis(data.analysis);
      setBeatPlan(data.plan);
      if (applyToProject && data.project) {
        onProjectUpdated?.(data.project);
        onNotify?.(
          `Línea de tiempo sincronizada a ${data.analysis.bpm} BPM (${data.plan.alignedCutsCount} cortes alineados).`
        );
      } else {
        onNotify?.(`Audio analizado: ${data.analysis.bpm} BPM (${data.analysis.beatsSec.length} pulsos).`);
      }
    } catch (err) {
      if ((err as Error)?.name === 'AbortError') return;
      setBeatError((err as Error)?.message || 'No se pudo completar el análisis rítmico.');
    } finally {
      setBeatLoading(false);
    }
  };

  return (
    <section
      aria-label="Estudio de Ritmo y Marketing Studio"
      className="mt-6 space-y-4 rounded-2xl bg-[#090A0F] border border-white/[0.08] p-4 sm:p-5"
    >
      {/* 1. Real Audio Beat-Sync Bar (Librosa / FFmpeg PCM DSP) */}
      {activeProject && (
        <div className="rounded-xl bg-[#0D0F18] border border-white/[0.07] p-3.5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <div className="w-8 h-8 rounded-lg bg-[#9146FF]/20 border border-[#9146FF]/40 flex items-center justify-center text-[#C4B5FD]">
                <Music className="w-4 h-4" />
              </div>
              <div>
                <h3 className="text-xs sm:text-sm font-bold text-white">
                  Sincronización de Ritmo Real (Audio Beat-Sync)
                </h3>
                <p className="text-[11px] text-zinc-400">
                  Detecta BPM, transientes y compases reales en servidor para ajustar cortes y transiciones.
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={beatLoading}
                onClick={() => void handleRunBeatSync(false)}
                className="min-h-[38px] px-3 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.1] text-xs font-semibold text-zinc-100 inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                {beatLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Activity className="w-3.5 h-3.5 text-sky-400" />}
                <span>Analizar BPM</span>
              </button>
              <button
                type="button"
                disabled={beatLoading}
                onClick={() => void handleRunBeatSync(true)}
                className="min-h-[38px] px-3.5 rounded-lg bg-[#9146FF] hover:bg-[#7E3AF2] text-xs font-bold text-white inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>Ajustar Cortes al Ritmo</span>
              </button>
            </div>
          </div>

          {beatError && (
            <p className="text-xs text-rose-300 bg-rose-500/10 border border-rose-500/25 rounded-lg px-3 py-2">
              {beatError}
            </p>
          )}

          {beatAnalysis && beatPlan && (
            <div className="space-y-2.5 pt-1">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                <div className="rounded-lg bg-black/40 border border-white/[0.06] p-2.5">
                  <div className="text-[10px] uppercase tracking-wider text-zinc-400">Tempo Detectado</div>
                  <div className="font-mono text-sm font-black text-emerald-300 tabular-nums">
                    {beatAnalysis.bpm} BPM
                  </div>
                </div>
                <div className="rounded-lg bg-black/40 border border-white/[0.06] p-2.5">
                  <div className="text-[10px] uppercase tracking-wider text-zinc-400">Cortes Alineados</div>
                  <div className="font-mono text-sm font-black text-white tabular-nums">
                    {beatPlan.alignedCutsCount} / {beatPlan.adjustments.length}
                  </div>
                </div>
                <div className="rounded-lg bg-black/40 border border-white/[0.06] p-2.5">
                  <div className="text-[10px] uppercase tracking-wider text-zinc-400">Desfase Medio</div>
                  <div className="font-mono text-sm font-black text-sky-300 tabular-nums">
                    {beatPlan.averageShiftMs} ms
                  </div>
                </div>
                <div className="rounded-lg bg-black/40 border border-white/[0.06] p-2.5">
                  <div className="text-[10px] uppercase tracking-wider text-zinc-400">Motor DSP</div>
                  <div className="font-mono text-xs font-bold text-zinc-200 truncate">
                    {beatAnalysis.engine === 'librosa_python'
                      ? 'Librosa (Python)'
                      : beatAnalysis.engine === 'ffmpeg_pcm_dsp'
                        ? 'FFmpeg PCM DSP'
                        : 'Picos de Escena'}
                  </div>
                </div>
              </div>

              {beatAnalysis.energyCurve.length > 0 && (
                <div className="rounded-lg bg-black/50 border border-white/[0.05] p-2">
                  <svg
                    viewBox="0 0 480 56"
                    className="w-full h-12"
                    role="img"
                    aria-label="Curva real de energía y pulsos de audio"
                  >
                    {beatAnalysis.energyCurve.map((pt, idx) => {
                      const barW = 480 / Math.max(1, beatAnalysis.energyCurve.length);
                      const h = Math.max(4, Math.round(pt.rms * 44));
                      const isPeak = pt.onset >= 0.45;
                      return (
                        <rect
                          key={`${pt.timeSec}-${idx}`}
                          x={idx * barW + 0.5}
                          y={52 - h}
                          width={Math.max(1.5, barW - 1.2)}
                          height={h}
                          rx={1}
                          fill={isPeak ? '#38BDF8' : '#9146FF'}
                          opacity={isPeak ? 0.95 : 0.55}
                        />
                      );
                    })}
                  </svg>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* 2. Marketing Studio · ShotCraft Trailer Pipeline */}
      <div className="space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-sky-500/15 border border-sky-400/35 flex items-center justify-center text-sky-300">
              <Clapperboard className="w-4.5 h-4.5" />
            </div>
            <div>
              <h2 className="text-sm sm:text-base font-black text-white tracking-tight">
                Marketing Studio · Tráilers con Interfaces Reales
              </h2>
              <p className="text-xs text-zinc-400">
                Captura pantallas reales de RiffanTV, edita cada plano y renderiza MP4 H.264 con transiciones xfade.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            {(['16:9', '9:16', '1:1'] as TrailerAspectRatio[]).map((ratio) => (
              <button
                key={ratio}
                type="button"
                onClick={() => setAspectRatio(ratio)}
                className={`min-h-[36px] px-3 rounded-lg border text-xs font-mono font-bold cursor-pointer ${
                  aspectRatio === ratio
                    ? 'bg-sky-500/20 border-sky-400 text-sky-200'
                    : 'bg-white/[0.04] border-white/[0.08] text-zinc-400 hover:text-white'
                }`}
              >
                {ratio}
              </button>
            ))}
          </div>
        </div>

        {/* Template Selector */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
          {MARKETING_TRAILER_TEMPLATES.map((tpl) => {
            const active = tpl.id === selectedTemplateId;
            return (
              <button
                key={tpl.id}
                type="button"
                onClick={() => handleSelectTemplate(tpl.id)}
                className={`p-3 rounded-xl border text-left transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#9146FF]/15 border-[#9146FF]/60 text-white'
                    : 'bg-[#0D0F18] border-white/[0.07] text-zinc-300 hover:border-white/20'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold truncate">{tpl.name}</span>
                  <span className="font-mono text-[10px] text-zinc-400 shrink-0">
                    {tpl.defaultAspect}
                  </span>
                </div>
                <p className="text-[11px] text-zinc-400 mt-1 line-clamp-2">{tpl.tagline}</p>
              </button>
            );
          })}
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <label className="text-xs text-zinc-300">Nombre del proyecto<input maxLength={80} value={title} onChange={e=>setTitle(e.target.value)} className="mt-1 block w-full min-h-11 rounded-xl bg-black/50 border border-white/10 px-3 text-white"/></label>
          <label className="text-xs text-zinc-300">Audio de la promoción<select value={audioBedStyle} onChange={e=>setAudioBedStyle(e.target.value as MarketingTrailerPlan['audioBedStyle'])} className="mt-1 block w-full min-h-11 rounded-xl bg-black/50 border border-white/10 px-3 text-white"><option value="cinematic_pulse">Pulso cinematográfico</option><option value="sports_percussion">Percusión deportiva</option><option value="arcade_synth">Sintetizador arcade</option><option value="silent">Sin música</option></select></label>
        </div>
        <div className="space-y-2 rounded-xl border border-white/10 bg-black/40 p-3">
          <div className="flex items-center justify-between gap-2"><span className="text-xs font-semibold text-white">Secuencia · {currentPlan.shots.length} planos</span><button type="button" disabled={shots.length>=8||renderingTrailer} onClick={addShot} className="min-h-11 rounded-lg bg-violet-600 px-3 text-xs font-semibold text-white disabled:opacity-40">+ Plano</button></div>
          <div className="flex gap-1 overflow-x-auto">{currentPlan.shots.map(shot=><button type="button" key={shot.id} aria-pressed={selectedShot?.id===shot.id} onClick={()=>setSelectedShotId(shot.id)} style={{flex:Math.max(1,shot.durationSec),borderColor:selectedShot?.id===shot.id?shot.accentHex:undefined}} className="min-w-[66px] min-h-12 rounded-md border border-white/10 bg-white/5 px-2 text-left text-xs text-white"><span className="block font-bold">#{shot.order}</span><span className="text-zinc-400">{shot.durationSec.toFixed(1)} s</span></button>)}</div>
          <p className="text-xs text-zinc-400">Duración estimada {currentPlan.totalDurationSec.toFixed(2)} s · solapamiento de transiciones incluido.</p>
        </div>
        {/* Shot Recipe Cards */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-3">
          <div className="lg:col-span-7 space-y-2">
            {currentPlan.shots.map((shot) => {
              const isSelected = selectedShot?.id === shot.id;
              return (
                <div
                  key={shot.id}
                  onClick={() => setSelectedShotId(shot.id)}
                  className={`p-3 rounded-xl border transition-colors cursor-pointer flex items-center gap-3 ${
                    isSelected
                      ? 'bg-white/[0.06] border-sky-400/60'
                      : 'bg-[#0D0F18] border-white/[0.07] hover:border-white/20'
                  }`}
                >
                  <div
                    className="w-16 h-10 rounded-lg border border-white/10 shrink-0 overflow-hidden flex items-center justify-center bg-[#05060B]"
                    style={{ borderLeftColor: shot.accentHex, borderLeftWidth: 3 }}
                  >
                    {shot.captureDataUrl ? (
                      <img
                        src={shot.captureDataUrl}
                        alt={shot.headline}
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <Film className="w-4 h-4 text-zinc-500" />
                    )}
                  </div>

                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-[10px] font-bold uppercase text-sky-300">
                        #{shot.order} · {shot.kicker}
                      </span>
                      <span className="font-mono text-[10px] text-zinc-400">
                        {shot.durationSec.toFixed(1)}s · {shot.transitionOut}
                      </span>
                    </div>
                    <p className="text-xs font-bold text-white truncate">{shot.headline}</p>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0" onClick={(e) => e.stopPropagation()}>
                    <button
                      type="button"
                      disabled={capturingShotId === shot.id}
                      onClick={() => void handleCaptureLiveInterface(shot.id)}
                      title="Capturar la interfaz actual de RiffanTV"
                      className="h-8 px-2.5 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.1] text-[11px] font-semibold text-zinc-100 inline-flex items-center gap-1 cursor-pointer"
                    >
                      {capturingShotId === shot.id ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Camera className="w-3.5 h-3.5 text-emerald-400" />
                      )}
                      <span className="hidden sm:inline">Capturar UI</span>
                    </button>

                    <label
                      title="Subir captura real PNG/JPG"
                      className="h-8 px-2.5 rounded-lg bg-white/[0.04] hover:bg-white/[0.1] border border-white/[0.08] text-[11px] font-semibold text-zinc-300 inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Upload className="w-3.5 h-3.5" />
                      <input
                        type="file"
                        accept="image/png,image/jpeg,image/webp"
                        className="sr-only"
                        onChange={(ev) => handleUploadShotImage(shot.id, ev)}
                      />
                    </label>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Shot Inspector + Render Action */}
          <div className="lg:col-span-5 rounded-xl bg-[#0D0F18] border border-white/[0.07] p-3.5 flex flex-col justify-between gap-3">
            {selectedShot && (
              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-white inline-flex items-center gap-1.5">
                    <Sliders className="w-3.5 h-3.5 text-[#C4B5FD]" />
                    <span>Editor del Plano #{selectedShot.order}</span>
                  </span>
                  <span className="font-mono text-[11px] text-zinc-400">
                    {currentPlan.bpm} BPM · Total {currentPlan.totalDurationSec.toFixed(1)}s
                  </span>
                </div>

                <div className="relative mx-auto w-full max-w-[360px] overflow-hidden rounded-xl border border-white/10 bg-[#070911]" style={{aspectRatio:aspectRatio.replace(':',' / ')}}>
                  {selectedShot.captureDataUrl&&<img src={selectedShot.captureDataUrl} alt="Captura del plano" className="absolute inset-0 w-full h-full object-cover"/>}
                  <div className="absolute inset-x-0 bottom-0 h-[30%] bg-[#05060B]/85 flex items-center px-[6%] py-[2%]"><div className="min-w-0 w-full border-l-[3px] pl-2" style={{borderColor:selectedShot.accentHex}}><p className="text-[9px] font-bold truncate" style={{color:selectedShot.accentHex}}>{selectedShot.kicker}</p><p className="text-xs sm:text-sm font-extrabold text-white break-words line-clamp-2">{selectedShot.headline}</p><p className="text-[9px] text-zinc-300 truncate">{selectedShot.subheadline}</p></div></div>
                </div>
                <p className="text-[10px] text-zinc-400">Vista orientativa del encuadre y los textos; el MP4 se renderiza en servidor.</p>
                <div className="flex gap-2 flex-wrap">
                  <button type="button" disabled={selectedShot.order<=1||renderingTrailer} onClick={()=>moveShot(selectedShot.id,-1)} className="min-h-10 rounded-lg bg-white/10 px-3 text-xs text-white disabled:opacity-40">← Anterior</button>
                  <button type="button" disabled={selectedShot.order>=shots.length||renderingTrailer} onClick={()=>moveShot(selectedShot.id,1)} className="min-h-10 rounded-lg bg-white/10 px-3 text-xs text-white disabled:opacity-40">Siguiente →</button>
                  <button type="button" disabled={shots.length<=1||renderingTrailer} onClick={removeShot} className="min-h-10 rounded-lg bg-rose-500/10 px-3 text-xs text-rose-300 disabled:opacity-40">Eliminar</button>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <label className="text-xs text-zinc-400">Duración solicitada (s)<input type="number" min={2} max={8} step={.1} value={selectedShot.durationSec} onChange={e=>updateShot(selectedShot.id,{durationSec:Math.max(2,Math.min(8,Number(e.target.value)||2))})} className="block w-full min-h-11 rounded-lg bg-black/50 px-2 text-white"/></label>
                  <label className="text-xs text-zinc-400">Color de acento<input type="color" value={selectedShot.accentHex} onChange={e=>updateShot(selectedShot.id,{accentHex:e.target.value})} className="block w-full h-11 rounded-lg bg-black/50"/></label>
                </div>
                <label className="text-xs text-zinc-400">Movimiento de cámara<select value={selectedShot.cameraMotion} onChange={e=>updateShot(selectedShot.id,{cameraMotion:e.target.value as TrailerCameraMotion})} className="block w-full min-h-11 rounded-lg bg-black/50 px-2 text-white"><option value="ken_burns_in">Acercamiento suave</option><option value="ken_burns_pan">Paneo</option><option value="slide_reveal">Desplazamiento</option><option value="steady_punch">Impacto corto</option></select></label>
                <label className="block space-y-1">
                  <span className="text-[11px] text-zinc-400">Titular principal</span>
                  <input
                    type="text"
                    value={selectedShot.headline}
                    onChange={(e) =>
                      setShots((prev) =>
                        prev.map((s) =>
                          s.id === selectedShot.id ? { ...s, headline: e.target.value } : s
                        )
                      )
                    }
                    className="w-full h-9 px-2.5 rounded-lg bg-[#05060B] border border-white/[0.1] text-xs text-white"
                  />
                </label>

                <label className="block space-y-1">
                  <span className="text-[11px] text-zinc-400">Subtítulo editorial</span>
                  <input
                    type="text"
                    value={selectedShot.subheadline}
                    onChange={(e) =>
                      setShots((prev) =>
                        prev.map((s) =>
                          s.id === selectedShot.id ? { ...s, subheadline: e.target.value } : s
                        )
                      )
                    }
                    className="w-full h-9 px-2.5 rounded-lg bg-[#05060B] border border-white/[0.1] text-xs text-white"
                  />
                </label>

                <div className="grid grid-cols-2 gap-2">
                  <label className="block space-y-1">
                    <span className="text-[11px] text-zinc-400">Transición FFmpeg</span>
                    <select
                      value={selectedShot.transitionOut}
                      onChange={(e) =>
                        setShots((prev) =>
                          prev.map((s) =>
                            s.id === selectedShot.id
                              ? { ...s, transitionOut: e.target.value as RiffanMotionTransition }
                              : s
                          )
                        )
                      }
                      className="w-full h-9 px-2 rounded-lg bg-[#05060B] border border-white/[0.1] text-xs text-white"
                    >
                      {TRANSITION_OPTIONS.map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.label}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="block space-y-1">
                    <span className="text-[11px] text-zinc-400">Ritmo (BPM)</span>
                    <input
                      type="number"
                      min={70}
                      max={180}
                      value={bpm}
                      onChange={(e) => setBpm(Number(e.target.value) || 120)}
                      className="w-full h-9 px-2.5 rounded-lg bg-[#05060B] border border-white/[0.1] text-xs font-mono text-white"
                    />
                  </label>
                </div>
              </div>
            )}

            <div className="space-y-2 pt-2 border-t border-white/[0.07]">
              {trailerError && (
                <p className="text-xs text-rose-300 bg-rose-500/10 border border-rose-500/25 rounded-lg px-2.5 py-1.5">
                  {trailerError}
                </p>
              )}

              <button
                type="button"
                disabled={renderingTrailer}
                onClick={() => void handleRenderTrailerMp4()}
                className="w-full min-h-[44px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-2 cursor-pointer"
              >
                {renderingTrailer ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Renderizando Tráiler MP4 en servidor...</span>
                  </>
                ) : (
                  <>
                    <Clapperboard className="w-4 h-4" />
                    <span>Generar Tráiler MP4 ({aspectRatio})</span>
                  </>
                )}
              </button>

              {renderedTrailer && (
                <div className="p-2.5 rounded-xl bg-emerald-500/10 border border-emerald-400/30 space-y-2">
                  {renderedPlan!==currentPlan&&<p role="status" className="text-xs text-amber-200">Este vídeo corresponde a una versión anterior. Genera otro MP4 para incluir los cambios.</p>}
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-bold text-emerald-200 inline-flex items-center gap-1">
                      <Check className="w-3.5 h-3.5" />
                      <span>MP4 listo ({(renderedTrailer.sizeBytes / (1024 * 1024)).toFixed(2)} MB)</span>
                    </span>
                    <span className="font-mono text-[11px] text-emerald-300">
                      {renderedTrailer.width}×{renderedTrailer.height} · {renderedTrailer.durationSec.toFixed(1)}s
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        onPlayVideo?.(renderedTrailer.videoUrl, {
                          title: renderedTrailer.title,
                          subtitle: `Marketing Studio · ${renderedTrailer.aspectRatio}`,
                        })
                      }
                      className="flex-1 min-h-[36px] px-3 rounded-lg bg-white/[0.08] hover:bg-white/[0.14] text-xs font-bold text-white inline-flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <Play className="w-3.5 h-3.5 text-emerald-300" />
                      <span>Reproducir</span>
                    </button>
                    <a
                      href={`${renderedTrailer.videoUrl}?download=1`}
                      download={renderedTrailer.fileName}
                      className="flex-1 min-h-[36px] px-3 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-xs font-bold text-white inline-flex items-center justify-center gap-1.5"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>Descargar MP4</span>
                    </a>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
