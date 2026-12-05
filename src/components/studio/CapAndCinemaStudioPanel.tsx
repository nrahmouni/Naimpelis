/**
 * @module src/components/studio/CapAndCinemaStudioPanel
 * @description Browser-native Creator Studio Pro modules inspired by:
 * - Cap (CapSoftware/Cap): Screen + circular webcam bubble compositor with studio backdrops & WebM export
 * - Open Higgsfield (Anil-matcha/Open-Higgsfield-AI) + MotionClone: Cinema lens/lighting/camera-curve presets persisted in Dexie
 * - Cal.com lightweight utility: 1-click Watch Party / Premiere .ics calendar generator
 */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Calendar,
  Check,
  Clapperboard,
  Copy,
  Download,
  Monitor,
  Play,
  Save,
  Square,
  Upload,
} from 'lucide-react';
import {
  loadOfflineCatalogSnapshot,
  saveOfflineCatalogSnapshot,
} from '../../utils/riffanOfflineDb';
import { notifyRiffanToast } from '../ui/riffan2026UiKit';

export interface CinemaDirectorPreset {
  id: string;
  name: string;
  lens: '24mm Anamórfico' | '35mm Cine' | '50mm Retrato' | '85mm Tele' | 'Drone Aéreo';
  lighting: 'Estadio Nocturno' | 'Golden Hour' | 'Neon Noir' | 'Studio Rim';
  aspectRatio: '16:9' | '9:16' | '1:1';
  motionCurve: 'dolly_in' | 'whip_pan' | 'orbit_slow' | 'handheld_doc' | 'goal_track';
  prompt: string;
  savedAt: number;
}

const CAP_BACKDROPS = [
  { id: 'obsidian', label: 'Obsidian', from: '#0f172a', to: '#1e1b4b' },
  { id: 'broadcast', label: 'Broadcast', from: '#0c4a6e', to: '#1e293b' },
  { id: 'turf', label: 'Estadio', from: '#064e3b', to: '#0f172a' },
  { id: 'amber', label: 'Cinema', from: '#451a03', to: '#18181b' },
] as const;

type CapBackdropId = (typeof CAP_BACKDROPS)[number]['id'];
type BubbleCorner = 'bl' | 'br' | 'tr';

const MOTION_CURVES: Array<{
  id: CinemaDirectorPreset['motionCurve'];
  label: string;
  ffmpegFilter: string;
  summary: string;
}> = [
  {
    id: 'dolly_in',
    label: 'Dolly-In Suave',
    ffmpegFilter: "zoompan=z='min(zoom+0.0012,1.18)':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=125",
    summary: 'Acercamiento progresivo 1.0x → 1.18x centrado.',
  },
  {
    id: 'whip_pan',
    label: 'Whip-Pan Gol',
    ffmpegFilter: "zoompan=z='1.12':x='(iw-iw/zoom)*abs(sin(on/24))':y='ih/2-(ih/zoom/2)':d=125",
    summary: 'Barrido lateral rápido ideal para cambios de plano en goles.',
  },
  {
    id: 'goal_track',
    label: 'Tracking Jugada',
    ffmpegFilter: "zoompan=z='1.22':x='min(iw-iw/zoom,on*3.5)':y='ih*0.35':d=125",
    summary: 'Seguimiento horizontal constante siguiendo el balón.',
  },
  {
    id: 'orbit_slow',
    label: 'Órbita Heroica',
    ffmpegFilter: "zoompan=z='1.08+0.04*sin(on/35)':x='iw/2-(iw/zoom/2)+24*cos(on/30)':y='ih/2-(ih/zoom/2)':d=125",
    summary: 'Flotación orbital suave para intros y titulares.',
  },
  {
    id: 'handheld_doc',
    label: 'Handheld Doc',
    ffmpegFilter: "zoompan=z='1.06':x='iw/2-(iw/zoom/2)+6*sin(on/6)':y='ih/2-(ih/zoom/2)+4*cos(on/8)':d=125",
    summary: 'Micro-vibración orgánica estilo documental a pie de campo.',
  },
];

const DEXIE_CINEMA_PRESETS_KEY = 'riffan:cinema-director-presets:v1';

function formatClock(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function buildIcsContent(title: string, dateIso: string, durationMin: number, url: string): string {
  const start = new Date(dateIso);
  const safeStart = Number.isNaN(start.getTime()) ? new Date(Date.now() + 3600_000) : start;
  const end = new Date(safeStart.getTime() + Math.max(15, durationMin) * 60_000);
  const toIcsUtc = (d: Date) =>
    d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');
  const cleanTitle = title.replace(/[\r\n]+/g, ' ').trim() || 'RiffanTV Watch Party';
  return [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//RiffanTV//WatchParty//ES',
    'CALSCALE:GREGORIAN',
    'BEGIN:VEVENT',
    `UID:riffan-${Date.now()}@riffantv.local`,
    `DTSTAMP:${toIcsUtc(new Date())}`,
    `DTSTART:${toIcsUtc(safeStart)}`,
    `DTEND:${toIcsUtc(end)}`,
    `SUMMARY:${cleanTitle}`,
    `DESCRIPTION:Sesión en directo en RiffanTV. Enlace: ${url}`,
    `URL:${url}`,
    'END:VEVENT',
    'END:VCALENDAR',
  ].join('\r\n');
}

interface CapAndCinemaStudioPanelProps {
  onSendRecordingToStudio?: (file: File) => Promise<void>;
  onApplyCinemaAspectRatio?: (aspect: '16:9' | '9:16') => void;
  onEnableKenBurns?: () => void;
}

export const CapAndCinemaStudioPanel: React.FC<CapAndCinemaStudioPanelProps> = ({
  onSendRecordingToStudio,
  onApplyCinemaAspectRatio,
  onEnableKenBurns,
}) => {
  const [subTab, setSubTab] = useState<'cap' | 'cinema' | 'schedule'>('cap');

  // ── Cap-Style Screen + Webcam Bubble Recorder ──
  const [backdrop, setBackdrop] = useState<CapBackdropId>('obsidian');
  const [withWebcam, setWithWebcam] = useState(true);
  const [withMic, setWithMic] = useState(true);
  const [bubbleCorner, setBubbleCorner] = useState<BubbleCorner>('bl');
  const [isRecording, setIsRecording] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [recordedUrl, setRecordedUrl] = useState<string | null>(null);
  const [recordedBlob, setRecordedBlob] = useState<Blob | null>(null);
  const [capError, setCapError] = useState<string | null>(null);
  const [sendingToStudio, setSendingToStudio] = useState(false);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const rafRef = useRef<number>(0);
  const timerRef = useRef<number | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamsRef = useRef<MediaStream[]>([]);
  const chunksRef = useRef<Blob[]>([]);

  // ── Open Higgsfield Cinema Director + MotionClone ──
  const [lens, setLens] = useState<CinemaDirectorPreset['lens']>('35mm Cine');
  const [lighting, setLighting] = useState<CinemaDirectorPreset['lighting']>('Estadio Nocturno');
  const [aspectRatio, setAspectRatio] = useState<CinemaDirectorPreset['aspectRatio']>('9:16');
  const [motionCurve, setMotionCurve] =
    useState<CinemaDirectorPreset['motionCurve']>('dolly_in');
  const [cinemaPrompt, setCinemaPrompt] = useState(
    'Plano cinematográfico en estadio nocturno con foco al jugador y profundidad de campo marcada'
  );
  const [savedPresets, setSavedPresets] = useState<CinemaDirectorPreset[]>([]);
  const [copiedFilter, setCopiedFilter] = useState(false);

  // ── Lightweight Watch Party .ics Scheduler ──
  const [partyTitle, setPartyTitle] = useState('Watch Party · Clásico en RiffanTV');
  const [partyDate, setPartyDate] = useState(() => {
    const d = new Date(Date.now() + 2 * 3600_000);
    d.setMinutes(0, 0, 0);
    return d.toISOString().slice(0, 16);
  });
  const [partyDurationMin, setPartyDurationMin] = useState(120);

  useEffect(() => {
    let active = true;
    void loadOfflineCatalogSnapshot<CinemaDirectorPreset[]>(DEXIE_CINEMA_PRESETS_KEY, true).then(
      (snap) => {
        if (active && snap && Array.isArray(snap.payload)) {
          setSavedPresets(snap.payload);
        }
      }
    );
    return () => {
      active = false;
    };
  }, []);

  const stopCapRecording = useCallback(() => {
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = 0;
    }
    if (timerRef.current) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (recorderRef.current && recorderRef.current.state !== 'inactive') {
      recorderRef.current.stop();
    }
    streamsRef.current.forEach((stream) => stream.getTracks().forEach((t) => t.stop()));
    streamsRef.current = [];
    setIsRecording(false);
  }, []);

  useEffect(() => {
    return () => {
      stopCapRecording();
      if (recordedUrl) URL.revokeObjectURL(recordedUrl);
    };
  }, [recordedUrl, stopCapRecording]);

  const startCapRecording = async () => {
    setCapError(null);
    if (!navigator.mediaDevices?.getDisplayMedia) {
      setCapError('Tu navegador no admite captura de pantalla WebRTC (getDisplayMedia).');
      return;
    }
    try {
      const screenStream = await navigator.mediaDevices.getDisplayMedia({
        video: { frameRate: 30, width: { ideal: 1280 }, height: { ideal: 720 } },
        audio: true,
      });
      streamsRef.current.push(screenStream);

      let camStream: MediaStream | null = null;
      if (withWebcam || withMic) {
        try {
          camStream = await navigator.mediaDevices.getUserMedia({
            video: withWebcam ? { width: 320, height: 320, facingMode: 'user' } : false,
            audio: withMic,
          });
          streamsRef.current.push(camStream);
        } catch {
          // Continue with screen-only capture if camera/mic permission is denied
        }
      }

      const screenVideo = document.createElement('video');
      screenVideo.srcObject = screenStream;
      screenVideo.muted = true;
      await screenVideo.play();

      let camVideo: HTMLVideoElement | null = null;
      if (camStream && camStream.getVideoTracks().length > 0) {
        camVideo = document.createElement('video');
        camVideo.srcObject = camStream;
        camVideo.muted = true;
        await camVideo.play();
      }

      const canvas = canvasRef.current || document.createElement('canvas');
      canvas.width = 1280;
      canvas.height = 720;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('Canvas 2D no disponible.');

      const palette = CAP_BACKDROPS.find((b) => b.id === backdrop) || CAP_BACKDROPS[0];

      const drawFrame = () => {
        const grad = ctx.createLinearGradient(0, 0, canvas.width, canvas.height);
        grad.addColorStop(0, palette.from);
        grad.addColorStop(1, palette.to);
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, canvas.width, canvas.height);

        // Framed screen capture with studio padding
        const pad = 34;
        const innerW = canvas.width - pad * 2;
        const innerH = canvas.height - pad * 2;
        ctx.save();
        ctx.shadowColor = 'rgba(0,0,0,0.45)';
        ctx.shadowBlur = 24;
        ctx.shadowOffsetY = 10;
        ctx.beginPath();
        ctx.roundRect(pad, pad, innerW, innerH, 18);
        ctx.fillStyle = '#090a0f';
        ctx.fill();
        ctx.clip();
        if (screenVideo.readyState >= 2) {
          ctx.drawImage(screenVideo, pad, pad, innerW, innerH);
        }
        ctx.restore();

        // Optional Cap-style circular webcam bubble
        if (camVideo && camVideo.readyState >= 2) {
          const radius = 84;
          const margin = 52;
          const cx =
            bubbleCorner === 'bl' ? margin + radius : canvas.width - margin - radius;
          const cy =
            bubbleCorner === 'tr' ? margin + radius : canvas.height - margin - radius;
          ctx.save();
          ctx.beginPath();
          ctx.arc(cx, cy, radius, 0, Math.PI * 2);
          ctx.closePath();
          ctx.lineWidth = 4;
          ctx.strokeStyle = 'rgba(255,255,255,0.85)';
          ctx.stroke();
          ctx.clip();
          ctx.drawImage(camVideo, cx - radius, cy - radius, radius * 2, radius * 2);
          ctx.restore();
        }

        rafRef.current = requestAnimationFrame(drawFrame);
      };
      drawFrame();

      const mixedTracks: MediaStreamTrack[] = [...canvas.captureStream(30).getVideoTracks()];
      const audioTrack =
        camStream?.getAudioTracks()[0] || screenStream.getAudioTracks()[0] || null;
      if (audioTrack) mixedTracks.push(audioTrack);

      const composedStream = new MediaStream(mixedTracks);
      const mimeType = MediaRecorder.isTypeSupported('video/webm;codecs=vp9,opus')
        ? 'video/webm;codecs=vp9,opus'
        : MediaRecorder.isTypeSupported('video/webm')
          ? 'video/webm'
          : '';
      const recorder = new MediaRecorder(
        composedStream,
        mimeType ? { mimeType, videoBitsPerSecond: 3_500_000 } : undefined
      );
      chunksRef.current = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunksRef.current.push(ev.data);
      };
      recorder.onstop = () => {
        const blob = new Blob(chunksRef.current, { type: mimeType || 'video/webm' });
        if (blob.size > 1024) {
          if (recordedUrl) URL.revokeObjectURL(recordedUrl);
          setRecordedBlob(blob);
          setRecordedUrl(URL.createObjectURL(blob));
          notifyRiffanToast.success('Grabación Cap lista', 'Puedes descargarla o enviarla al Timeline.');
        }
      };

      screenStream.getVideoTracks()[0]?.addEventListener('ended', () => {
        stopCapRecording();
      });

      recorderRef.current = recorder;
      setElapsedSec(0);
      setIsRecording(true);
      recorder.start(300);
      timerRef.current = window.setInterval(() => setElapsedSec((s) => s + 1), 1000);
    } catch (err) {
      stopCapRecording();
      setCapError((err as Error)?.message || 'Captura cancelada por el usuario.');
    }
  };

  const activeCurve =
    MOTION_CURVES.find((c) => c.id === motionCurve) || MOTION_CURVES[0];

  const handleSaveCinemaPreset = async () => {
    const next: CinemaDirectorPreset = {
      id: `cinema-${Date.now().toString(36)}`,
      name: `${lens} · ${activeCurve.label}`,
      lens,
      lighting,
      aspectRatio,
      motionCurve,
      prompt: cinemaPrompt.trim(),
      savedAt: Date.now(),
    };
    const updated = [next, ...savedPresets].slice(0, 8);
    setSavedPresets(updated);
    await saveOfflineCatalogSnapshot(DEXIE_CINEMA_PRESETS_KEY, updated, 365 * 24 * 3600_000);
    notifyRiffanToast.success('Preset guardado offline', next.name);
  };

  const handleCopyMotionFilter = async () => {
    try {
      await navigator.clipboard.writeText(activeCurve.ffmpegFilter);
      setCopiedFilter(true);
      window.setTimeout(() => setCopiedFilter(false), 1800);
      notifyRiffanToast.info('Filtro MotionClone copiado', activeCurve.label);
    } catch {
      // Clipboard blocked in sandboxed iframe
    }
  };

  const handleDownloadIcs = () => {
    const shareUrl =
      typeof window !== 'undefined' ? window.location.href : 'https://riffantv.local';
    const ics = buildIcsContent(partyTitle, partyDate, partyDurationMin, shareUrl);
    const blob = new Blob([ics], { type: 'text/calendar;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `riffan-watchparty-${Date.now().toString(36)}.ics`;
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1500);
    notifyRiffanToast.success('Invitación .ics generada', partyTitle);
  };

  return (
    <section className="p-3 rounded-lg bg-[#090A0F] border border-white/[0.08] space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        <h4 className="text-xs font-semibold text-white inline-flex items-center gap-1.5">
          <Clapperboard className="w-3.5 h-3.5 text-sky-400" />
          <span>Cap Recorder · Cinema Director</span>
        </h4>
        <span className="text-[10px] text-zinc-400">WebRTC · Dexie</span>
      </div>

      {/* Segmented mode selector */}
      <div className="grid grid-cols-3 gap-1 p-1 rounded-md bg-[#11131C] border border-white/[0.06]">
        {(
          [
            { id: 'cap', label: 'Cap Grabador' },
            { id: 'cinema', label: 'Cinema & Motion' },
            { id: 'schedule', label: 'Watch Party' },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setSubTab(tab.id)}
            className={`h-7 px-1.5 rounded text-[10px] font-medium whitespace-nowrap cursor-pointer transition-colors ${
              subTab === tab.id
                ? 'bg-sky-600 text-white font-semibold'
                : 'text-zinc-400 hover:text-zinc-200'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* 1. CAP-STYLE SCREEN + WEBCAM RECORDER */}
      {subTab === 'cap' && (
        <div className="space-y-2">
          <p className="text-[11px] text-zinc-400 leading-snug">
            Graba pantalla con marco de estudio y burbuja de cámara opcional para reacciones a partidos o tutoriales.
          </p>

          <div className="grid grid-cols-4 gap-1">
            {CAP_BACKDROPS.map((b) => (
              <button
                key={b.id}
                type="button"
                onClick={() => setBackdrop(b.id)}
                className={`h-7 rounded text-[10px] font-medium border cursor-pointer ${
                  backdrop === b.id
                    ? 'border-sky-400 text-white bg-sky-600/20'
                    : 'border-white/[0.08] text-zinc-400 bg-[#11131C]'
                }`}
              >
                {b.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-zinc-300">
            <label className="inline-flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={withWebcam}
                onChange={(e) => setWithWebcam(e.target.checked)}
                className="accent-sky-500"
              />
              <span>Burbuja cámara</span>
            </label>
            <label className="inline-flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={withMic}
                onChange={(e) => setWithMic(e.target.checked)}
                className="accent-sky-500"
              />
              <span>Micrófono</span>
            </label>
            {withWebcam && (
              <select
                aria-label="Posición de burbuja de cámara"
                value={bubbleCorner}
                onChange={(e) => setBubbleCorner(e.target.value as BubbleCorner)}
                className="h-6 px-1.5 rounded bg-[#11131C] border border-white/[0.08] text-[10px] text-zinc-200"
              >
                <option value="bl">Abajo Izq.</option>
                <option value="br">Abajo Der.</option>
                <option value="tr">Arriba Der.</option>
              </select>
            )}
          </div>

          {/* Live compositor canvas preview while recording */}
          <canvas
            ref={canvasRef}
            className={`w-full aspect-video rounded-md border border-white/[0.08] bg-black ${
              isRecording ? 'block' : 'hidden'
            }`}
          />

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => (isRecording ? stopCapRecording() : void startCapRecording())}
              className={`flex-1 h-8 px-3 rounded-md text-xs font-semibold text-white inline-flex items-center justify-center gap-1.5 cursor-pointer ${
                isRecording
                  ? 'bg-rose-600 hover:bg-rose-500'
                  : 'bg-sky-600 hover:bg-sky-500'
              }`}
            >
              {isRecording ? (
                <>
                  <Square className="w-3 h-3 fill-current" />
                  <span className="font-mono tabular-nums">
                    Detener ({formatClock(elapsedSec)})
                  </span>
                </>
              ) : (
                <>
                  <Monitor className="w-3.5 h-3.5" />
                  <span>Grabar Pantalla + Cam</span>
                </>
              )}
            </button>
          </div>

          {capError && <p className="text-[10px] text-amber-300">{capError}</p>}

          {recordedUrl && recordedBlob && (
            <div className="space-y-2 pt-1 border-t border-white/[0.06]">
              <video
                src={recordedUrl}
                controls
                className="w-full aspect-video rounded-md bg-black border border-white/[0.08]"
              />
              <div className="grid grid-cols-2 gap-1.5">
                <a
                  href={recordedUrl}
                  download={`riffan-cap-${Date.now().toString(36)}.webm`}
                  className="h-7.5 rounded bg-emerald-600 hover:bg-emerald-500 text-[11px] font-semibold text-white inline-flex items-center justify-center gap-1"
                >
                  <Download className="w-3 h-3" />
                  <span>Descargar WebM</span>
                </a>
                {onSendRecordingToStudio && (
                  <button
                    type="button"
                    disabled={sendingToStudio}
                    onClick={async () => {
                      setSendingToStudio(true);
                      try {
                        const file = new File(
                          [recordedBlob],
                          `cap_reaccion_${Date.now().toString(36)}.webm`,
                          { type: recordedBlob.type || 'video/webm' }
                        );
                        await onSendRecordingToStudio(file);
                        notifyRiffanToast.success('Clip subido a Studio', file.name);
                      } finally {
                        setSendingToStudio(false);
                      }
                    }}
                    className="h-7.5 rounded bg-white/[0.08] hover:bg-white/[0.15] border border-white/[0.1] text-[11px] font-semibold text-white inline-flex items-center justify-center gap-1 cursor-pointer disabled:opacity-50"
                  >
                    <Upload className="w-3 h-3" />
                    <span>{sendingToStudio ? 'Subiendo...' : 'Enviar a Studio'}</span>
                  </button>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {/* 2. OPEN HIGGSFIELD CINEMA DIRECTOR + MOTIONCLONE CURVES */}
      {subTab === 'cinema' && (
        <div className="space-y-2.5">
          <div className="grid grid-cols-2 gap-1.5">
            <label className="space-y-0.5">
              <span className="text-[10px] text-zinc-400">Lente Cinema</span>
              <select
                value={lens}
                onChange={(e) => setLens(e.target.value as CinemaDirectorPreset['lens'])}
                className="w-full h-7.5 px-2 rounded bg-[#11131C] border border-white/[0.08] text-[11px] text-white"
              >
                <option value="24mm Anamórfico">24mm Anamórfico</option>
                <option value="35mm Cine">35mm Cine</option>
                <option value="50mm Retrato">50mm Retrato</option>
                <option value="85mm Tele">85mm Tele</option>
                <option value="Drone Aéreo">Drone Aéreo</option>
              </select>
            </label>
            <label className="space-y-0.5">
              <span className="text-[10px] text-zinc-400">Iluminación</span>
              <select
                value={lighting}
                onChange={(e) =>
                  setLighting(e.target.value as CinemaDirectorPreset['lighting'])
                }
                className="w-full h-7.5 px-2 rounded bg-[#11131C] border border-white/[0.08] text-[11px] text-white"
              >
                <option value="Estadio Nocturno">Estadio Nocturno</option>
                <option value="Golden Hour">Golden Hour</option>
                <option value="Neon Noir">Neon Noir</option>
                <option value="Studio Rim">Studio Rim</option>
              </select>
            </label>
          </div>

          <div className="grid grid-cols-3 gap-1">
            {(['9:16', '16:9', '1:1'] as const).map((ratio) => (
              <button
                key={ratio}
                type="button"
                onClick={() => {
                  setAspectRatio(ratio);
                  if (ratio === '9:16' || ratio === '16:9') {
                    onApplyCinemaAspectRatio?.(ratio);
                  }
                }}
                className={`h-7 rounded text-[11px] font-mono tabular-nums border cursor-pointer ${
                  aspectRatio === ratio
                    ? 'bg-sky-600/25 border-sky-400 text-white'
                    : 'bg-[#11131C] border-white/[0.08] text-zinc-400'
                }`}
              >
                {ratio}
              </button>
            ))}
          </div>

          <div className="space-y-1">
            <span className="text-[10px] text-zinc-400">Curva de Cámara (MotionClone)</span>
            <div className="grid grid-cols-2 gap-1">
              {MOTION_CURVES.map((curve) => (
                <button
                  key={curve.id}
                  type="button"
                  onClick={() => setMotionCurve(curve.id)}
                  className={`h-7 px-2 rounded text-[10px] font-medium text-left truncate border cursor-pointer ${
                    motionCurve === curve.id
                      ? 'bg-violet-600/25 border-violet-400 text-white'
                      : 'bg-[#11131C] border-white/[0.08] text-zinc-300'
                  }`}
                >
                  {curve.label}
                </button>
              ))}
            </div>
            <p className="text-[10px] text-zinc-400">{activeCurve.summary}</p>
          </div>

          <textarea
            rows={2}
            value={cinemaPrompt}
            onChange={(e) => setCinemaPrompt(e.target.value)}
            placeholder="Dirección de plano y acción..."
            className="w-full p-2 rounded bg-[#11131C] border border-white/[0.08] text-[11px] text-white outline-none resize-none"
          />

          <div className="grid grid-cols-3 gap-1.5">
            <button
              type="button"
              onClick={() => void handleSaveCinemaPreset()}
              className="h-7.5 rounded bg-sky-600 hover:bg-sky-500 text-[10px] font-semibold text-white inline-flex items-center justify-center gap-1 cursor-pointer"
            >
              <Save className="w-3 h-3" />
              <span>Guardar</span>
            </button>
            <button
              type="button"
              onClick={() => void handleCopyMotionFilter()}
              className="h-7.5 rounded bg-white/[0.08] hover:bg-white/[0.14] text-[10px] font-semibold text-zinc-100 inline-flex items-center justify-center gap-1 cursor-pointer"
            >
              {copiedFilter ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
              <span>FFmpeg</span>
            </button>
            <button
              type="button"
              onClick={() => {
                onEnableKenBurns?.();
                notifyRiffanToast.success('Movimiento aplicado', 'Ken Burns activado en el clip.');
              }}
              className="h-7.5 rounded bg-violet-600/30 hover:bg-violet-600/45 border border-violet-400/35 text-[10px] font-semibold text-violet-100 inline-flex items-center justify-center gap-1 cursor-pointer"
            >
              <Play className="w-3 h-3" />
              <span>Al Clip</span>
            </button>
          </div>

          {savedPresets.length > 0 && (
            <div className="space-y-1 pt-1 border-t border-white/[0.06] max-h-28 overflow-y-auto custom-scrollbar">
              {savedPresets.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => {
                    setLens(p.lens);
                    setLighting(p.lighting);
                    setAspectRatio(p.aspectRatio);
                    setMotionCurve(p.motionCurve);
                    setCinemaPrompt(p.prompt);
                  }}
                  className="w-full text-left px-2 py-1.5 rounded bg-[#11131C] hover:bg-white/[0.06] border border-white/[0.06] flex items-center justify-between gap-2 cursor-pointer"
                >
                  <span className="text-[10px] text-zinc-200 truncate">{p.name}</span>
                  <span className="text-[9px] font-mono text-zinc-400 shrink-0">
                    {p.aspectRatio} · {p.lighting}
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {/* 3. LIGHTWEIGHT CAL.COM WATCH PARTY .ICS GENERATOR */}
      {subTab === 'schedule' && (
        <div className="space-y-2">
          <p className="text-[11px] text-zinc-400 leading-snug">
            Programa un estreno o Watch Party y descarga un evento `.ics` compatible con Google Calendar y Apple Calendar.
          </p>
          <input
            type="text"
            value={partyTitle}
            onChange={(e) => setPartyTitle(e.target.value)}
            placeholder="Título de la Watch Party..."
            className="w-full h-8 px-2.5 rounded bg-[#11131C] border border-white/[0.08] text-xs text-white outline-none"
          />
          <div className="grid grid-cols-2 gap-1.5">
            <input
              type="datetime-local"
              value={partyDate}
              onChange={(e) => setPartyDate(e.target.value)}
              className="h-8 px-2 rounded bg-[#11131C] border border-white/[0.08] text-[11px] font-mono text-white outline-none"
            />
            <select
              value={partyDurationMin}
              onChange={(e) => setPartyDurationMin(Number(e.target.value))}
              className="h-8 px-2 rounded bg-[#11131C] border border-white/[0.08] text-xs text-white outline-none"
            >
              <option value={60}>60 min</option>
              <option value={90}>90 min</option>
              <option value={120}>120 min</option>
              <option value={180}>180 min</option>
            </select>
          </div>
          <button
            type="button"
            onClick={handleDownloadIcs}
            className="w-full h-8 rounded-md bg-emerald-600 hover:bg-emerald-500 text-xs font-semibold text-white inline-flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <Calendar className="w-3.5 h-3.5" />
            <span>Descargar Invitación .ICS</span>
          </button>
        </div>
      )}
    </section>
  );
};
