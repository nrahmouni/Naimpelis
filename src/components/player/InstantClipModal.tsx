import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  X,
  Scissors,
  Share2,
  Download,
  Smartphone,
  Monitor,
  Check,
  Send,
  MessageCircle,
  Square,
  History,
  Video,
  Sparkles,
  CloudUpload,
} from 'lucide-react';
import { useDriveStore } from '../../store/useDriveStore';
import {
  exportHlsBufferWindowAsMp4,
  loadPreferredClipAspect,
  recordInstantClipFromVideo,
  savePreferredClipAspect,
  shareClipToSocial,
  type ClipAspectRatio,
  type GeneratedClipResult,
  type RollingClipBufferController,
} from '../../utils/instantClipRecorder';
import type { HlsSegmentDvrBuffer } from '../../utils/hlsSegmentDvrBuffer';
import { triggerHaptic } from '../../utils/haptics';

interface InstantClipModalProps {
  isOpen: boolean;
  onClose: () => void;
  videoElement: HTMLVideoElement | null;
  streamTitle?: string;
  scoreLabel?: string;
  currentTimestampSec?: number;
  rollingBuffer?: RollingClipBufferController | null;
  hlsDvrBuffer?: HlsSegmentDvrBuffer | null;
  initialGoalTrigger?: boolean;
  autoGoalClipEnabled?: boolean;
  onToggleAutoGoalClip?: () => void;
  onRecordingChange?: (recording: boolean) => void;
  onAspectRatioChange?: (ratio: ClipAspectRatio) => void;
  onClipGenerated?: (clip: GeneratedClipResult, source: 'live_forward' | 'replay_past') => void;
}

const QUICK_DURATIONS_SEC = [
  { sec: 15, label: '15s' },
  { sec: 30, label: '30s' },
  { sec: 60, label: '1m' },
  { sec: 120, label: '2m' },
  { sec: 180, label: '3m' },
] as const;

export const InstantClipModal: React.FC<InstantClipModalProps> = ({
  isOpen,
  onClose,
  videoElement,
  streamTitle = 'RiffanTV',
  scoreLabel,
  currentTimestampSec = 0,
  rollingBuffer = null,
  hlsDvrBuffer = null,
  initialGoalTrigger = false,
  autoGoalClipEnabled = false,
  onToggleAutoGoalClip,
  onRecordingChange,
  onAspectRatioChange,
  onClipGenerated,
}) => {
  const [aspectRatio, setAspectRatio] = useState<ClipAspectRatio>(() => loadPreferredClipAspect());
  const [durationSec, setDurationSec] = useState<number>(30);
  const [customValue, setCustomValue] = useState<string>('30');
  const [customUnit, setCustomUnit] = useState<'sec' | 'min'>('sec');
  const [captureSource, setCaptureSource] = useState<'live_forward' | 'replay_past'>('live_forward');

  const [isRecording, setIsRecording] = useState(false);
  const [stage, setStage] = useState<'idle' | 'recording' | 'converting_mp4'>('idle');
  const [progress, setProgress] = useState(0);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [clipResult, setClipResult] = useState<GeneratedClipResult | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [shareHint, setShareHint] = useState<string | null>(null);
  const [copiedLink, setCopiedLink] = useState(false);

  const abortControllerRef = useRef<AbortController | null>(null);
  const stopEarlyFnRef = useRef<(() => void) | null>(null);
  const activeClipUrlRef = useRef<string | null>(null);

  const effectiveClipTitle = streamTitle || 'RiffanTV';
  const hlsBufferedSec = hlsDvrBuffer?.getBufferedSeconds() || 0;
  const rollingBufferedSec = rollingBuffer?.getBufferedSeconds() || 0;
  const bufferedSec = Math.max(hlsBufferedSec, rollingBufferedSec);
  const canUseReplayBuffer = bufferedSec >= 5 && (Boolean(hlsDvrBuffer) || Boolean(rollingBuffer));

  useEffect(() => {
    onRecordingChange?.(isRecording);
  }, [isRecording, onRecordingChange]);

  const handleSelectAspectRatio = useCallback(
    (ratio: ClipAspectRatio) => {
      triggerHaptic('light');
      setAspectRatio(ratio);
      savePreferredClipAspect(ratio);
      onAspectRatioChange?.(ratio);
    },
    [onAspectRatioChange]
  );

  const revokeCurrentClip = useCallback(() => {
    if (activeClipUrlRef.current) {
      URL.revokeObjectURL(activeClipUrlRef.current);
      activeClipUrlRef.current = null;
    }
    setClipResult(null);
  }, []);

  const cancelOngoingCapture = useCallback(() => {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      abortControllerRef.current = null;
    }
    stopEarlyFnRef.current = null;
    setIsRecording(false);
    setStage('idle');
    setProgress(0);
    setElapsedSec(0);
  }, []);

  const startLiveRecording = useCallback(
    async (durSec: number, ratio: ClipAspectRatio) => {
      if (!videoElement) {
        setErrorMsg('No hay ningún vídeo reproduciéndose ahora.');
        return;
      }

      cancelOngoingCapture();
      revokeCurrentClip();
      setErrorMsg(null);
      setShareHint(null);
      setIsRecording(true);
      setStage('recording');

      const ac = new AbortController();
      abortControllerRef.current = ac;

      try {
        const res = await recordInstantClipFromVideo({
          videoElement,
          durationSec: durSec,
          aspectRatio: ratio,
          title: effectiveClipTitle,
          watermarkText: 'RIFFAN TV',
          signal: ac.signal,
          onProgress: (pct, elapsed) => {
            setProgress(pct);
            setElapsedSec(elapsed);
          },
          onRecorderReady: (stopFn) => {
            stopEarlyFnRef.current = stopFn;
          },
          onStageChange: (nextStage) => {
            setStage(nextStage);
          },
        });
        if (ac.signal.aborted) {
          URL.revokeObjectURL(res.blobUrl);
          return;
        }
        activeClipUrlRef.current = res.blobUrl;
        setClipResult(res);
        onClipGenerated?.(res, 'live_forward');
        triggerHaptic('success');
      } catch (err) {
        if ((err as Error)?.name === 'AbortError') return;
        setErrorMsg('No se pudo capturar el clip de este reproductor.');
        triggerHaptic('warning');
      } finally {
        if (abortControllerRef.current === ac) {
          abortControllerRef.current = null;
        }
        stopEarlyFnRef.current = null;
        setIsRecording(false);
        setStage('idle');
      }
    },
    [videoElement, effectiveClipTitle, cancelOngoingCapture, revokeCurrentClip, onClipGenerated]
  );

  const exportFromReplayBuffer = useCallback(
    async (durSec: number, ratio: ClipAspectRatio) => {
      const canHls = Boolean(hlsDvrBuffer && hlsDvrBuffer.getBufferedSeconds() >= 5);
      const canRolling = Boolean(rollingBuffer && rollingBuffer.getBufferedSeconds() >= 5);
      if (!canHls && !canRolling) return;

      cancelOngoingCapture();
      revokeCurrentClip();
      setErrorMsg(null);
      setShareHint(null);
      setIsRecording(true);
      setStage('converting_mp4');

      const ac = new AbortController();
      abortControllerRef.current = ac;

      try {
        const res = canHls && hlsDvrBuffer
          ? await exportHlsBufferWindowAsMp4({
              hlsBuffer: hlsDvrBuffer,
              fromEndSec: durSec,
              aspectRatio: ratio,
              title: effectiveClipTitle,
              scoreLabel,
              signal: ac.signal,
            })
          : await rollingBuffer!.exportLastSecondsAsMp4({
              seconds: durSec,
              aspectRatio: ratio,
              title: effectiveClipTitle,
              signal: ac.signal,
            });
        if (ac.signal.aborted) {
          URL.revokeObjectURL(res.blobUrl);
          if (res.posterUrl) URL.revokeObjectURL(res.posterUrl);
          return;
        }
        activeClipUrlRef.current = res.blobUrl;
        setClipResult(res);
        onClipGenerated?.(res, 'replay_past');
        triggerHaptic('success');
      } catch (err) {
        if ((err as Error)?.name === 'AbortError') return;
        setCaptureSource('live_forward');
        await startLiveRecording(durSec, ratio);
      } finally {
        if (abortControllerRef.current === ac) {
          abortControllerRef.current = null;
        }
        setIsRecording(false);
        setStage('idle');
      }
    },
    [hlsDvrBuffer, rollingBuffer, effectiveClipTitle, scoreLabel, cancelOngoingCapture, revokeCurrentClip, startLiveRecording, onClipGenerated]
  );

  useEffect(() => {
    if (!isOpen) {
      cancelOngoingCapture();
      revokeCurrentClip();
      setErrorMsg(null);
      setShareHint(null);
      return;
    }

    const latestAspect = loadPreferredClipAspect();
    setAspectRatio(latestAspect);

    if (initialGoalTrigger && canUseReplayBuffer) {
      setCaptureSource('replay_past');
      void exportFromReplayBuffer(durationSec, latestAspect);
    } else if (initialGoalTrigger) {
      setCaptureSource('live_forward');
      void startLiveRecording(durationSec, latestAspect);
    }
    return () => {
      cancelOngoingCapture();
      revokeCurrentClip();
    };
  }, [isOpen]);

  const applyCustomDuration = (raw: string, unit: 'sec' | 'min') => {
    setCustomValue(raw);
    setCustomUnit(unit);
    const num = Number(raw);
    if (Number.isFinite(num) && num > 0) {
      const secs = unit === 'min' ? Math.round(num * 60) : Math.round(num);
      setDurationSec(Math.min(300, Math.max(3, secs)));
    }
  };

  const handleGenerateClick = () => {
    triggerHaptic('medium');
    if (captureSource === 'replay_past' && canUseReplayBuffer) {
      void exportFromReplayBuffer(durationSec, aspectRatio);
    } else {
      void startLiveRecording(durationSec, aspectRatio);
    }
  };

  const handleSharePlatform = async (platform: 'whatsapp' | 'telegram' | 'native') => {
    if (!clipResult) return;
    triggerHaptic('medium');
    const result = await shareClipToSocial({
      clip: clipResult,
      title: streamTitle,
      targetUrl: window.location.href,
      platform,
    });
    if (result.method === 'download_and_link') {
      setShareHint(
        platform === 'whatsapp'
          ? 'MP4 descargado en tu dispositivo. Adjunta el archivo en el chat de WhatsApp que se abrió.'
          : 'MP4 descargado en tu dispositivo. Adjunta el archivo en Telegram.'
      );
    } else if (result.method === 'download') {
      setShareHint('Clip MP4 guardado con marca de agua RiffanTV.');
    }
  };

  if (!isOpen) return null;

  if (isRecording) {
    return (
      <div
        role="status"
        aria-live="polite"
        className="fixed bottom-20 right-3 sm:bottom-6 sm:right-5 z-[290] pointer-events-auto w-[280px] max-w-[calc(100vw-24px)] bg-[#090B11]/95 backdrop-blur-md border border-white/15 rounded-2xl p-3 shadow-[0_14px_38px_rgba(0,0,0,0.88)] text-white select-none animate-sheet-up"
      >
        <div className="flex items-center justify-between gap-2 mb-2">
          <div className="flex items-center gap-2 min-w-0">
            <img
              src="/logo-mark.png"
              alt="RiffanTV"
              className="w-6 h-6 rounded-lg border border-white/15 shrink-0"
            />
            <div className="min-w-0">
              <p className="text-xs font-bold leading-tight truncate">
                {stage === 'converting_mp4'
                  ? 'Creando MP4 RiffanTV...'
                  : `Grabando clip (${elapsedSec}s/${durationSec}s)`}
              </p>
              <p className="text-[10px] font-mono text-purple-300 tabular-nums">
                {stage === 'converting_mp4'
                  ? `Formato ${aspectRatio} con logo oficial`
                  : `${progress}% · ${aspectRatio} sin tapar vídeo`}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              cancelOngoingCapture();
              onClose();
            }}
            aria-label="Cancelar clip"
            className="min-w-[36px] min-h-[36px] rounded-xl bg-white/10 hover:bg-white/20 flex items-center justify-center text-zinc-300 cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="w-full h-1.5 rounded-full bg-white/10 overflow-hidden mb-2.5">
          <div
            className={`h-full transition-all duration-150 ${
              stage === 'converting_mp4' ? 'bg-[#00F593] w-4/5 animate-pulse' : 'bg-[#9146FF]'
            }`}
            style={stage === 'recording' ? { width: `${Math.max(4, progress)}%` } : undefined}
          />
        </div>

        {stage === 'recording' && (
          <button
            type="button"
            onClick={() => stopEarlyFnRef.current?.()}
            className="w-full min-h-[40px] px-3 rounded-xl bg-[#00F593] hover:bg-emerald-400 text-black text-xs font-extrabold flex items-center justify-center gap-1.5 cursor-pointer active:scale-95 transition-transform"
          >
            <Square className="w-3.5 h-3.5 fill-current" />
            <span>Parar y Guardar MP4 ya</span>
          </button>
        )}
      </div>
    );
  }

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-[290] bg-black/75 backdrop-blur-sm flex items-end sm:items-center justify-center p-2.5 sm:p-5 animate-fade-in"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Crear Clip MP4 RiffanTV"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md bg-[#000000] border border-white/15 rounded-3xl p-4 sm:p-5 shadow-[0_24px_64px_rgba(0,0,0,0.95)] flex flex-col gap-3.5 text-white select-none animate-scale-in max-h-[88dvh] overflow-y-auto overscroll-contain"
      >
        <div className="flex items-center justify-between border-b border-white/10 pb-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <img
              src="/logo-mark.png"
              alt="RiffanTV"
              className="w-8 h-8 rounded-xl border border-white/15 shrink-0"
            />
            <div className="min-w-0">
              <h3 className="text-sm font-bold leading-tight truncate">Crear Clip MP4 · RiffanTV</h3>
              <p className="text-[11px] text-zinc-400 truncate">
                Marca de agua RiffanTV oficial · Sin tapar la señal
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-w-[44px] min-h-[44px] rounded-xl hover:bg-white/10 flex items-center justify-center text-zinc-400 hover:text-white cursor-pointer shrink-0"
            aria-label="Cerrar creador de clips"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {!clipResult && (
          <div className="space-y-3">
            {canUseReplayBuffer && (
              <div className="grid grid-cols-2 gap-1.5 bg-[#0D0D12] p-1 rounded-2xl border border-white/10">
                <button
                  type="button"
                  onClick={() => setCaptureSource('replay_past')}
                  className={`min-h-[44px] px-2.5 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                    captureSource === 'replay_past'
                      ? 'bg-[#9146FF] text-white'
                      : 'text-zinc-300 hover:text-white'
                  }`}
                >
                  <History className="w-4 h-4 shrink-0" />
                  <span>Últimos {Math.min(durationSec, bufferedSec)}s (Gol)</span>
                </button>
                <button
                  type="button"
                  onClick={() => setCaptureSource('live_forward')}
                  className={`min-h-[44px] px-2.5 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                    captureSource === 'live_forward'
                      ? 'bg-[#9146FF] text-white'
                      : 'text-zinc-300 hover:text-white'
                  }`}
                >
                  <Video className="w-4 h-4 shrink-0" />
                  <span>Grabar desde ahora</span>
                </button>
              </div>
            )}

            <div className="grid grid-cols-2 gap-1.5 bg-[#0D0D12] p-1 rounded-2xl border border-white/10">
              <button
                type="button"
                onClick={() => handleSelectAspectRatio('9:16')}
                aria-pressed={aspectRatio === '9:16'}
                className={`min-h-[44px] px-3 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                  aspectRatio === '9:16'
                    ? 'bg-white text-black'
                    : 'text-zinc-300 hover:text-white'
                }`}
              >
                <Smartphone className="w-4 h-4 shrink-0" />
                <span>9:16 Short / Móvil</span>
              </button>
              <button
                type="button"
                onClick={() => handleSelectAspectRatio('16:9')}
                aria-pressed={aspectRatio === '16:9'}
                className={`min-h-[44px] px-3 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                  aspectRatio === '16:9'
                    ? 'bg-white text-black'
                    : 'text-zinc-300 hover:text-white'
                }`}
              >
                <Monitor className="w-4 h-4 shrink-0" />
                <span>16:9 Panorámico</span>
              </button>
            </div>

            <div className="bg-[#0D0D12] border border-white/10 rounded-2xl p-3 space-y-2.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-bold text-zinc-200">Duración del vídeo</span>
                <span className="font-mono text-purple-300 font-bold tabular-nums">
                  {durationSec >= 60
                    ? `${Math.floor(durationSec / 60)}m ${durationSec % 60 ? `${durationSec % 60}s` : ''}`
                    : `${durationSec}s`}
                </span>
              </div>

              <div className="grid grid-cols-5 gap-1.5">
                {QUICK_DURATIONS_SEC.map((item) => (
                  <button
                    key={item.sec}
                    type="button"
                    onClick={() => {
                      setDurationSec(item.sec);
                      setCustomValue(item.sec >= 60 ? String(item.sec / 60) : String(item.sec));
                      setCustomUnit(item.sec >= 60 ? 'min' : 'sec');
                      triggerHaptic('light');
                    }}
                    className={`min-h-[44px] rounded-xl font-mono text-xs font-bold border transition-all cursor-pointer ${
                      durationSec === item.sec
                        ? 'bg-[#9146FF] border-[#A78BFA] text-white'
                        : 'bg-black/60 border-white/10 text-zinc-300 hover:border-white/25'
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-2 pt-1">
                <label htmlFor="clip-custom-dur" className="text-[11px] text-zinc-400 shrink-0">
                  A medida:
                </label>
                <input
                  id="clip-custom-dur"
                  type="number"
                  min={3}
                  max={customUnit === 'min' ? 5 : 300}
                  value={customValue}
                  onChange={(e) => applyCustomDuration(e.target.value, customUnit)}
                  className="w-20 min-h-[40px] px-2.5 rounded-xl bg-black border border-white/15 text-xs font-mono text-white text-center outline-none focus:border-[#9146FF]"
                />
                <div className="flex items-center gap-1 bg-black p-1 rounded-xl border border-white/10">
                  <button
                    type="button"
                    onClick={() => applyCustomDuration(customValue, 'sec')}
                    className={`min-h-[34px] px-2.5 rounded-lg text-[11px] font-bold cursor-pointer ${
                      customUnit === 'sec' ? 'bg-white text-black' : 'text-zinc-400'
                    }`}
                  >
                    Seg
                  </button>
                  <button
                    type="button"
                    onClick={() => applyCustomDuration(customValue, 'min')}
                    className={`min-h-[34px] px-2.5 rounded-lg text-[11px] font-bold cursor-pointer ${
                      customUnit === 'min' ? 'bg-white text-black' : 'text-zinc-400'
                    }`}
                  >
                    Min
                  </button>
                </div>
              </div>
            </div>

            {onToggleAutoGoalClip && (
              <button
                type="button"
                onClick={() => {
                  triggerHaptic('light');
                  onToggleAutoGoalClip();
                }}
                className={`w-full min-h-[44px] px-3.5 py-2 rounded-2xl border flex items-center justify-between gap-2 text-left transition-all cursor-pointer ${
                  autoGoalClipEnabled
                    ? 'bg-emerald-500/15 border-emerald-400/50 text-emerald-200'
                    : 'bg-[#0D0D12] border-white/10 text-zinc-300 hover:border-white/25'
                }`}
              >
                <div className="flex items-center gap-2 min-w-0">
                  <Sparkles className="w-4 h-4 text-emerald-400 shrink-0" />
                  <div className="min-w-0">
                    <span className="text-xs font-bold block leading-tight">
                      Guardar repetición de goles en la galería
                    </span>
                    <span className="text-[10px] text-zinc-400 block truncate">
                      Al detectar gol o cambio de marcador recorta los últimos 28s
                    </span>
                  </div>
                </div>
                <span className="font-mono text-[11px] font-bold shrink-0">
                  {autoGoalClipEnabled ? 'ON' : 'OFF'}
                </span>
              </button>
            )}

            <button
              type="button"
              onClick={handleGenerateClick}
              disabled={!videoElement}
              className="w-full min-h-[48px] rounded-2xl bg-[#9146FF] hover:bg-[#7C3AED] disabled:opacity-45 text-white text-sm font-bold flex items-center justify-center gap-2 shadow-[0_8px_24px_rgba(145,70,255,0.4)] active:scale-[0.98] transition-all cursor-pointer"
            >
              <Scissors className="w-4 h-4" />
              <span>
                {captureSource === 'replay_past' && canUseReplayBuffer
                  ? `Sacar MP4 de los últimos ${durationSec}s (${aspectRatio})`
                  : `Grabar Clip MP4 (${durationSec >= 60 ? `${Math.round((durationSec / 60) * 10) / 10} min` : `${durationSec}s`} · ${aspectRatio})`}
              </span>
            </button>
          </div>
        )}

        {errorMsg && !isRecording && (
          <div className="rounded-2xl bg-rose-950/40 border border-rose-500/35 p-4 text-center space-y-2.5">
            <p className="text-rose-300 text-xs font-semibold">{errorMsg}</p>
            <button
              type="button"
              onClick={() => {
                setErrorMsg(null);
                handleGenerateClick();
              }}
              className="min-h-[44px] px-4 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-bold cursor-pointer"
            >
              Reintentar
            </button>
          </div>
        )}

        {clipResult && !isRecording && (
          <div className="space-y-3">
            <div className="relative w-full rounded-2xl bg-black border border-white/10 overflow-hidden flex items-center justify-center p-1.5">
              <video
                src={clipResult.blobUrl}
                autoPlay
                loop
                playsInline
                controls
                className={`rounded-xl bg-black object-contain ${
                  clipResult.aspectRatio === '9:16'
                    ? 'aspect-[9/16] max-h-[280px] w-auto mx-auto'
                    : 'aspect-video w-full max-h-[240px]'
                }`}
              />
            </div>

            {shareHint && (
              <p className="text-[11px] text-emerald-300 text-center bg-emerald-950/35 border border-emerald-500/25 rounded-xl px-3 py-2">
                {shareHint}
              </p>
            )}

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => void handleSharePlatform('whatsapp')}
                className="min-h-[46px] rounded-2xl bg-[#25D366]/20 hover:bg-[#25D366]/30 border border-[#25D366]/50 text-[#25D366] text-xs font-bold flex items-center justify-center gap-2 cursor-pointer active:scale-95 transition-transform"
              >
                <MessageCircle className="w-4 h-4 shrink-0" />
                <span>WhatsApp</span>
              </button>

              <button
                type="button"
                onClick={() => void handleSharePlatform('telegram')}
                className="min-h-[46px] rounded-2xl bg-[#0088cc]/20 hover:bg-[#0088cc]/30 border border-[#0088cc]/50 text-[#38BDF8] text-xs font-bold flex items-center justify-center gap-2 cursor-pointer active:scale-95 transition-transform"
              >
                <Send className="w-4 h-4 shrink-0" />
                <span>Telegram</span>
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={async () => {
                  triggerHaptic('light');
                  await shareClipToSocial({ clip: clipResult });
                  setShareHint(`Descargado: ${clipResult.fileName}`);
                }}
                className="min-h-[44px] rounded-xl bg-white text-black hover:bg-zinc-200 text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer active:scale-95 transition-transform"
              >
                <Download className="w-4 h-4 shrink-0" />
                <span>Descargar {clipResult.isMp4 ? 'MP4' : 'Clip'}</span>
              </button>

              <button
                type="button"
                onClick={async () => {
                  triggerHaptic('light');
                  if (typeof navigator.share === 'function') {
                    await handleSharePlatform('native');
                  } else {
                    const url = `${window.location.origin}${window.location.pathname}?t=${Math.floor(currentTimestampSec)}`;
                    await navigator.clipboard?.writeText(url).catch(() => {});
                    setCopiedLink(true);
                    setTimeout(() => setCopiedLink(false), 2000);
                  }
                }}
                className="min-h-[44px] rounded-xl bg-[#0D0D12] hover:bg-white/10 border border-white/15 text-zinc-100 text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer active:scale-95 transition-transform"
              >
                {copiedLink ? (
                  <>
                    <Check className="w-4 h-4 text-emerald-400" />
                    <span className="text-emerald-400">¡Copiado!</span>
                  </>
                ) : (
                  <>
                    <Share2 className="w-4 h-4 text-purple-400" />
                    <span>Compartir</span>
                  </>
                )}
              </button>
            </div>

            <button
              type="button"
              onClick={async () => {
                if (!clipResult) return;
                triggerHaptic('medium');
                const drive = useDriveStore.getState();
                if (!drive.isConnected) {
                  await drive.connectDrive();
                  if (!useDriveStore.getState().isConnected) return;
                }
                setShareHint('Subiendo clip MP4 a tu Google Drive (RiffanTV/Goles)...');
                const uploaded = await useDriveStore.getState().uploadBlobToDrive({
                  blob: clipResult.blob,
                  title: streamTitle || clipResult.fileName,
                  fileName: clipResult.fileName,
                  folderKind: 'goals',
                });
                if (uploaded) {
                  setShareHint(`✓ Guardado en Google Drive: ${clipResult.fileName}`);
                } else {
                  setShareHint('No se pudo subir el clip a Google Drive.');
                }
              }}
              className="w-full min-h-[44px] rounded-xl bg-emerald-500/20 hover:bg-emerald-500/35 border border-emerald-400/45 text-emerald-200 text-xs font-bold flex items-center justify-center gap-2 cursor-pointer active:scale-95 transition-all"
            >
              <CloudUpload className="w-4 h-4 shrink-0" />
              <span>Guardar en Mi Google Drive</span>
            </button>

            <button
              type="button"
              onClick={() => {
                revokeCurrentClip();
                setShareHint(null);
              }}
              className="w-full min-h-[40px] rounded-xl bg-transparent hover:bg-white/5 text-xs font-semibold text-zinc-400 hover:text-white cursor-pointer"
            >
              Crear otro clip
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
