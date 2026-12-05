import React, { Suspense, useEffect, useRef, useState } from 'react';
import Hls from 'hls.js';
import {
  Box,
  Camera,
  ChevronDown,
  ChevronUp,
  Columns2,
  Grid2x2,
  ImageDown,
  LayoutGrid,
  Loader2,
  Pause,
  Play,
  Radio,
  RotateCcw,
  RotateCw,
  Scissors,
  Square,
  Video,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { lazyWithRetry } from '../../utils/lazyWithRetry';
import { generateBananaVSmpteBars } from './studioApi';
import {
  COLOR_GRADE_CSS,
  formatBytesCompact,
  formatTimecode,
  type MonitorLiveSource,
  type StudioActiveRecording,
  type StudioAspectRatio,
  type StudioAsset,
  type StudioCropMode,
  type StudioLiveMatchSignal,
  type StudioScorebugOverlay,
  type TimelineClipItem,
} from './studioCoreBundle';

const LazySplineAndPlanTo3DStudioStage = lazyWithRetry(
  () =>
    import('../liveMatch/TacticalPitch3DStage').then((m) => ({
      default: m.SplineAndPlanTo3DStudioStage,
    }))
);

type MacroButtonState = 'idle' | 'working' | 'needs_approval' | 'done';

interface StudioProgramMonitorProps {
  aspectRatio: StudioAspectRatio;
  selectedClip: TimelineClipItem | null;
  previewAsset: {
    label: string;
    videoUrl: string;
    posterUrl?: string;
    durationSec: number;
  } | null;
  liveSource: MonitorLiveSource | null;
  resolvingLive?: boolean;
  liveResolveError?: string | null;
  monitorMode: 'timeline' | 'live';
  onChangeMonitorMode: (mode: 'timeline' | 'live') => void;
  activeRecordings: StudioActiveRecording[];
  currentTimeSec: number;
  onTimeUpdateSec: (sec: number) => void;
  onMarkIn: (sec: number) => void;
  onMarkOut: (sec: number) => void;
  onSplitAtPlayhead: (sec: number) => void;
  onStartRecordingFromLive: (source: MonitorLiveSource) => void;
  onStopRecording: (recId: string) => void;
  onCaptureMomentFromLive: (source: MonitorLiveSource) => void;
  onSelectLiveTrack?: (track: StudioLiveMatchSignal) => void;
  onImportVodSceneFromLive?: (source: MonitorLiveSource, playheadSec: number) => void;
  bgmAudioUrl?: string | null;
  audioMixVolume?: number;
  seekRequest?: { sec: number; seq: number } | null;
  onClipEndedAdvance?: () => void;
  cropMode?: StudioCropMode;
  scorebug?: StudioScorebugOverlay;
  onCaptureSnapshot?: (dataUrl: string, title: string) => Promise<void> | void;
  studioToken?: string;
  onBroadcastAssetCreated?: (asset: StudioAsset, notice: string) => void;
}

export const StudioProgramMonitor: React.FC<StudioProgramMonitorProps> = ({
  aspectRatio,
  selectedClip,
  previewAsset,
  liveSource,
  resolvingLive = false,
  liveResolveError = null,
  monitorMode,
  onChangeMonitorMode,
  activeRecordings,
  currentTimeSec,
  onTimeUpdateSec,
  onMarkIn,
  onMarkOut,
  onSplitAtPlayhead,
  onStartRecordingFromLive,
  onStopRecording,
  onCaptureMomentFromLive,
  onSelectLiveTrack,
  onImportVodSceneFromLive,
  bgmAudioUrl = null,
  audioMixVolume = 0.25,
  seekRequest = null,
  onClipEndedAdvance,
  cropMode = 'letterbox',
  scorebug,
  onCaptureSnapshot,
  studioToken = '',
  onBroadcastAssetCreated,
}) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const bgmAudioRef = useRef<HTMLAudioElement | null>(null);
  const hlsRef = useRef<Hls | null>(null);
  const autoAdvancePlayRef = useRef(false);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isBuffering, setIsBuffering] = useState(false);
  const [needsTapToPlay, setNeedsTapToPlay] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [liveError, setLiveError] = useState<string | null>(null);
  const [durationSec, setDurationSec] = useState(0);
  const [showSafeZones, setShowSafeZones] = useState(false);
  const [compareBeforeAfter, setCompareBeforeAfter] = useState(false);
  const [snapshotBusy, setSnapshotBusy] = useState(false);
  const [vuLevel, setVuLevel] = useState(0);
  const [show3DStage, setShow3DStage] = useState(false);
  const [showMacroDeck, setShowMacroDeck] = useState(false);
  const [macroStates, setMacroStates] = useState<Record<string, MacroButtonState>>({});
  const [macroFeedback, setMacroFeedback] = useState<string | null>(null);
  const [pendingApprovalMacro, setPendingApprovalMacro] = useState<'smpte' | 'capture28' | null>(null);

  const isLiveMode = monitorMode === 'live' && Boolean(liveSource);
  const activeUrl = isLiveMode
    ? resolvingLive
      ? ''
      : liveSource?.streamUrl || ''
    : previewAsset?.videoUrl || selectedClip?.previewVideoUrl || '';

  const activePoster = isLiveMode
    ? undefined
    : previewAsset?.posterUrl || selectedClip?.posterUrl;

  const activeGrade = !isLiveMode && selectedClip ? selectedClip.colorGrade : 'natural';
  const activeOverlayTitle = !isLiveMode && selectedClip ? selectedClip.overlayTitle : '';
  const activeSubtitleText = !isLiveMode && selectedClip ? selectedClip.subtitleText : '';

  const runningRecording = activeRecordings.find((r) => r.status === 'recording') || null;
  const effectiveError = isLiveMode ? liveResolveError || liveError : liveError;

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;

    if (hlsRef.current) {
      hlsRef.current.destroy();
      hlsRef.current = null;
    }
    setLiveError(null);
    setIsPlaying(false);
    setNeedsTapToPlay(false);

    if (!activeUrl) {
      setIsBuffering(false);
      video.removeAttribute('src');
      video.load();
      return;
    }

    const looksLikePlayableDirectFile = /\.(?:mp4|m4v|webm|mov)(\?|$)/i.test(activeUrl);
    const looksLikeHls =
      !looksLikePlayableDirectFile &&
      ((isLiveMode && liveSource?.streamMode === 'hls') ||
        /\.m3u8(\?|$)/i.test(activeUrl) ||
        /^\/api\/(?:hls-proxy|dvb-live|iptv\/live|providers\/live|belix\/stream|vod-manifest)\b/i.test(
          activeUrl
        ));

    let proxiedFallbackAttempted = false;
    let backupFallbackAttempted = false;
    let cancelled = false;

    const tryAutoPlay = () => {
      if (cancelled) return;
      void video
        .play()
        .then(() => {
          if (!cancelled) setNeedsTapToPlay(false);
        })
        .catch(() => {
          if (cancelled) return;
          // Mobile browsers block unmuted autoplay — retry muted automatically
          video.muted = true;
          setIsMuted(true);
          void video.play().catch(() => {
            if (!cancelled) {
              setNeedsTapToPlay(true);
              setIsBuffering(false);
            }
          });
        });
    };

    const handleFatalStreamFailure = (failedSrc: string) => {
      if (cancelled) return;
      const backupUrl = isLiveMode ? liveSource?.backupStreamUrl : null;
      if (!backupFallbackAttempted && backupUrl && backupUrl !== failedSrc) {
        backupFallbackAttempted = true;
        const backupHls =
          !/\.(?:mp4|m4v|webm|mov)(\?|$)/i.test(backupUrl);
        attachMedia(backupUrl, backupHls);
        return;
      }
      if (
        !proxiedFallbackAttempted &&
        /^https?:\/\//i.test(failedSrc) &&
        !failedSrc.includes('/api/hls-proxy') &&
        !/\.(?:mp4|m4v|webm|mov)(?:[?#]|$)/i.test(failedSrc)
      ) {
        proxiedFallbackAttempted = true;
        attachMedia(`/api/hls-proxy?url=${encodeURIComponent(failedSrc)}`, true);
        return;
      }
      setIsBuffering(false);
      setLiveError(
        isLiveMode
          ? 'No se pudo reproducir esta señal directa en el navegador. Prueba otro canal o graba con DVR.'
          : 'No se pudo cargar este vídeo en el monitor.'
      );
    };

    const attachMedia = (srcUrl: string, forceHls: boolean) => {
      if (cancelled) return;
      setIsBuffering(true);
      setLiveError(null);
      if (hlsRef.current) {
        hlsRef.current.destroy();
        hlsRef.current = null;
      }
      if (forceHls && Hls.isSupported()) {
        const hls = new Hls({
          enableWorker: true,
          lowLatencyMode: false,
          backBufferLength: 30,
        });
        hlsRef.current = hls;
        hls.loadSource(srcUrl);
        hls.attachMedia(video);
        hls.on(Hls.Events.MANIFEST_PARSED, () => {
          tryAutoPlay();
        });
        hls.on(Hls.Events.ERROR, (_ev, data) => {
          if (!data.fatal) return;
          handleFatalStreamFailure(srcUrl);
        });
      } else {
        video.src = srcUrl;
        video.load();
        if (isLiveMode) {
          tryAutoPlay();
        }
      }
    };

    attachMedia(activeUrl, looksLikeHls);

    return () => {
      cancelled = true;
      if (hlsRef.current) {
        hlsRef.current.destroy();
        hlsRef.current = null;
      }
    };
  }, [activeUrl, isLiveMode, liveSource?.backupStreamUrl, liveSource?.streamMode]);

  // Apply playbackRate & volume on timeline clip change
  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    if (isLiveMode) {
      video.playbackRate = 1;
      video.volume = 1;
      return;
    }
    if (selectedClip) {
      video.playbackRate = selectedClip.speed || 1;
      video.volume = Math.min(1, Math.max(0, selectedClip.volume ?? 1));
    }
  }, [isLiveMode, selectedClip]);

  // Seek to inSec when switching timeline clip (and auto-play if advancing sequence)
  useEffect(() => {
    const video = videoRef.current;
    if (!video || isLiveMode || !selectedClip) return;
    const targetIn = Math.max(0, selectedClip.inSec || 0);
    if (Math.abs(video.currentTime - targetIn) > 0.35 && video.readyState >= 1) {
      video.currentTime = targetIn;
      onTimeUpdateSec(targetIn);
    }
    if (autoAdvancePlayRef.current && video.readyState >= 1) {
      autoAdvancePlayRef.current = false;
      void video.play().catch(() => {});
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedClip?.uid, isLiveMode]);

  // Clamp paused playhead inside [inSec, outSec] when user adjusts trim sliders
  useEffect(() => {
    const video = videoRef.current;
    if (!video || isLiveMode || previewAsset || !selectedClip || isPlaying || video.readyState < 1) {
      return;
    }
    const minIn = Math.max(0, selectedClip.inSec || 0);
    const maxOut = Math.max(minIn + 0.1, selectedClip.outSec || selectedClip.durationSec || minIn + 0.1);
    if (video.currentTime < minIn - 0.1) {
      video.currentTime = minIn;
      onTimeUpdateSec(minIn);
    } else if (video.currentTime > maxOut + 0.1) {
      video.currentTime = maxOut;
      onTimeUpdateSec(maxOut);
    }
  }, [selectedClip?.inSec, selectedClip?.outSec, selectedClip?.durationSec, isLiveMode, previewAsset, isPlaying, onTimeUpdateSec]);

  // External seek requests (e.g. clicking filmstrip thumbnail in Timeline)
  useEffect(() => {
    if (!seekRequest || isLiveMode) return;
    const video = videoRef.current;
    if (!video || video.readyState < 1) return;
    const target = Math.max(0, seekRequest.sec);
    video.currentTime = target;
    onTimeUpdateSec(target);
    const bgm = bgmAudioRef.current;
    if (bgm && bgm.readyState >= 1 && selectedClip) {
      const rel = Math.max(0, target - (selectedClip.inSec || 0));
      bgm.currentTime = bgm.duration ? rel % bgm.duration : rel;
    }
  }, [seekRequest, isLiveMode, selectedClip, onTimeUpdateSec]);

  // Sync A1 BGM audio element volume, mute & pause state
  useEffect(() => {
    const bgm = bgmAudioRef.current;
    if (!bgm) return;
    bgm.volume = Math.max(0, Math.min(1, audioMixVolume ?? 0.25));
    bgm.muted = isMuted;
    if (isLiveMode || previewAsset || !bgmAudioUrl || !isPlaying) {
      bgm.pause();
    } else if (bgm.paused) {
      const vid = videoRef.current;
      if (vid && selectedClip && bgm.readyState >= 1) {
        const rel = Math.max(0, (vid.currentTime || 0) - (selectedClip.inSec || 0));
        if (Math.abs(bgm.currentTime - (bgm.duration ? rel % bgm.duration : rel)) > 0.6) {
          bgm.currentTime = bgm.duration ? rel % bgm.duration : rel;
        }
      }
      void bgm.play().catch(() => {});
    }
  }, [audioMixVolume, isMuted, isLiveMode, previewAsset, bgmAudioUrl, isPlaying, selectedClip]);

  const togglePlay = () => {
    const video = videoRef.current;
    if (!video || !activeUrl) return;
    if (video.paused) {
      if (!isLiveMode && selectedClip && video.currentTime >= selectedClip.outSec - 0.1) {
        video.currentTime = selectedClip.inSec || 0;
      }
      void video.play().catch(() => {});
    } else {
      video.pause();
    }
  };

  const seekDelta = (delta: number) => {
    const video = videoRef.current;
    if (!video || !activeUrl) return;
    const next = Math.max(0, (video.currentTime || 0) + delta);
    video.currentTime = next;
    onTimeUpdateSec(next);
  };

  // Live Audio VU-Meter driven by analyzed clip peaks or smooth real-time playback pulse
  useEffect(() => {
    if (!isPlaying || isMuted) {
      setVuLevel(0);
      return;
    }
    let rafId = 0;
    const tick = () => {
      const vid = videoRef.current;
      const t = vid?.currentTime || 0;
      const peaks = !isLiveMode ? selectedClip?.analysis?.audioPeaks : undefined;
      if (peaks && peaks.length > 0 && selectedClip?.durationSec) {
        const idx = Math.min(
          peaks.length - 1,
          Math.max(0, Math.floor((t / Math.max(1, selectedClip.durationSec)) * peaks.length))
        );
        const base = peaks[idx] || 0.25;
        const jitter = (Math.sin(t * 28) * 0.08 + 0.08) * (selectedClip.volume ?? 1);
        setVuLevel(Math.min(1, Math.max(0.08, base * (selectedClip.volume ?? 1) + jitter)));
      } else {
        const wave = 0.28 + Math.abs(Math.sin(performance.now() * 0.008)) * 0.45;
        setVuLevel(Math.min(0.95, wave));
      }
      rafId = window.requestAnimationFrame(tick);
    };
    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [isPlaying, isMuted, isLiveMode, selectedClip]);

  const handleCaptureHdSnapshot = async () => {
    const video = videoRef.current;
    if (!video || !activeUrl || video.videoWidth < 2 || snapshotBusy) return;
    setSnapshotBusy(true);
    try {
      const canvas = document.createElement('canvas');
      canvas.width = Math.min(1920, video.videoWidth);
      canvas.height = Math.min(1080, video.videoHeight);
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.filter = COLOR_GRADE_CSS[activeGrade] || 'none';
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
      const dataUrl = canvas.toDataURL('image/png');
      const snapTitle =
        (isLiveMode ? liveSource?.title : selectedClip?.label || previewAsset?.label) ||
        'Miniatura Riffan Studio';
      // Local instant PNG download
      const a = document.createElement('a');
      a.href = dataUrl;
      a.download = `${snapTitle.replace(/[^a-zA-Z0-9_-]+/g, '_').slice(0, 42)}.png`;
      a.click();
      // Auto-sync to Google Drive Miniaturas folder
      if (onCaptureSnapshot) {
        await onCaptureSnapshot(dataUrl, snapTitle);
      }
    } catch {
      // Cross-origin frame protection fallback ignored gracefully
    } finally {
      setSnapshotBusy(false);
    }
  };

  const flashMacroDone = (id: string, message: string) => {
    setMacroStates((prev) => ({ ...prev, [id]: 'done' }));
    setMacroFeedback(message);
    window.setTimeout(() => {
      setMacroStates((prev) => (prev[id] === 'done' ? { ...prev, [id]: 'idle' } : prev));
    }, 2200);
  };

  const executeSmpteMacro = async () => {
    setPendingApprovalMacro(null);
    setMacroStates((prev) => ({ ...prev, smpte: 'working' }));
    setMacroFeedback('Generando carta de ajuste SMPTE HD + tono 1 kHz con FFmpeg...');
    try {
      const res = await generateBananaVSmpteBars(studioToken, 5);
      flashMacroDone('smpte', 'Carta SMPTE lista (5s · 1 kHz) añadida a Biblioteca.');
      onBroadcastAssetCreated?.(
        res.asset,
        'Carta de ajuste SMPTE HD (5s) creada con FFmpeg.'
      );
    } catch (err) {
      setMacroStates((prev) => ({ ...prev, smpte: 'idle' }));
      setMacroFeedback((err as Error)?.message || 'No se pudo generar SMPTE HD.');
    }
  };

  const handleMacroTrigger = (id: string) => {
    if (id === 'smpte') {
      if (pendingApprovalMacro === 'smpte') {
        void executeSmpteMacro();
      } else {
        setPendingApprovalMacro('smpte');
        setMacroStates((prev) => ({ ...prev, smpte: 'needs_approval' }));
        setMacroFeedback('Confirma para renderizar carta SMPTE HD 5s con FFmpeg en servidor.');
      }
      return;
    }
    if (id === 'capture28') {
      if (!liveSource) {
        setMacroFeedback('Carga una señal en Directo antes de capturar 28s.');
        return;
      }
      if (pendingApprovalMacro === 'capture28') {
        setPendingApprovalMacro(null);
        onCaptureMomentFromLive(liveSource);
        flashMacroDone('capture28', 'Captura de momento 28s lanzada.');
      } else {
        setPendingApprovalMacro('capture28');
        setMacroStates((prev) => ({ ...prev, capture28: 'needs_approval' }));
        setMacroFeedback('Pulsa otra vez para confirmar captura DVR de 28s del directo.');
      }
      return;
    }
    setPendingApprovalMacro(null);
    if (id === 'split') {
      if (!selectedClip) {
        setMacroFeedback('Selecciona un clip en Timeline para cortar.');
        return;
      }
      onSplitAtPlayhead(currentTimeSec);
      flashMacroDone('split', `Corte aplicado en ${formatTimecode(currentTimeSec)}.`);
    } else if (id === 'mark_in') {
      if (!selectedClip) {
        setMacroFeedback('Selecciona un clip para marcar Entrada [I].');
        return;
      }
      onMarkIn(currentTimeSec);
      flashMacroDone('mark_in', `Entrada marcada en ${formatTimecode(currentTimeSec)}.`);
    } else if (id === 'mark_out') {
      if (!selectedClip) {
        setMacroFeedback('Selecciona un clip para marcar Salida [O].');
        return;
      }
      onMarkOut(currentTimeSec);
      flashMacroDone('mark_out', `Salida marcada en ${formatTimecode(currentTimeSec)}.`);
    } else if (id === 'stage3d') {
      setShow3DStage((prev) => !prev);
      flashMacroDone('stage3d', show3DStage ? 'Monitor 2D restaurado.' : 'Escena 3D WebGL activada.');
    } else if (id === 'safezones') {
      setShowSafeZones((prev) => !prev);
      flashMacroDone('safezones', showSafeZones ? 'Guías ocultadas.' : 'Guías Safe 90% / 9:16 activas.');
    } else if (id === 'lut_split') {
      setCompareBeforeAfter((prev) => !prev);
      flashMacroDone('lut_split', 'Comparativa Antes/Después alternada.');
    } else if (id === 'snapshot') {
      void handleCaptureHdSnapshot();
      flashMacroDone('snapshot', 'Miniatura PNG HD capturada.');
    } else if (id === 'jump_back') {
      seekDelta(-5);
      flashMacroDone('jump_back', 'Retroceso -5s.');
    } else if (id === 'jump_fwd') {
      seekDelta(5);
      flashMacroDone('jump_fwd', 'Avance +5s.');
    } else if (id === 'mute') {
      const v = videoRef.current;
      const next = !isMuted;
      setIsMuted(next);
      if (v) v.muted = next;
      flashMacroDone('mute', next ? 'Audio silenciado.' : 'Audio restaurado.');
    }
  };

  const shortcutCtxRef = useRef({
    togglePlay,
    seekDelta,
    onMarkIn,
    onMarkOut,
    isLiveMode,
    selectedClip,
    currentTimeSec,
  });
  shortcutCtxRef.current = {
    togglePlay,
    seekDelta,
    onMarkIn,
    onMarkOut,
    isLiveMode,
    selectedClip,
    currentTimeSec,
  };

  // NLE Keyboard Shortcuts (Space, J/K/L, I/O) bound once to avoid listener churn
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName?.toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select') return;
      const ctx = shortcutCtxRef.current;
      if (e.code === 'Space') {
        e.preventDefault();
        ctx.togglePlay();
      } else if (e.key.toLowerCase() === 'j') {
        ctx.seekDelta(-5);
      } else if (e.key.toLowerCase() === 'l') {
        ctx.seekDelta(5);
      } else if (e.key.toLowerCase() === 'k') {
        videoRef.current?.pause();
      } else if (e.key.toLowerCase() === 'i' && !ctx.isLiveMode && ctx.selectedClip) {
        ctx.onMarkIn(videoRef.current?.currentTime || ctx.currentTimeSec);
      } else if (e.key.toLowerCase() === 'o' && !ctx.isLiveMode && ctx.selectedClip) {
        ctx.onMarkOut(videoRef.current?.currentTime || ctx.currentTimeSec);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const frameBoxClass =
    aspectRatio === '9:16'
      ? 'aspect-[9/16] max-h-[340px] sm:max-h-[380px] mx-auto'
      : aspectRatio === '1:1'
      ? 'aspect-square max-h-[340px] sm:max-h-[380px] mx-auto'
      : 'aspect-video w-full max-h-[380px] mx-auto';

  return (
    <section className="bg-[#11131C] border border-white/[0.08] rounded-xl flex flex-col overflow-hidden">
      {/* Monitor Header */}
      <div className="px-3 py-2 border-b border-white/[0.08] flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <div className="inline-flex bg-[#090A0F] p-0.5 rounded-lg border border-white/[0.07] shrink-0">
            <button
              type="button"
              onClick={() => onChangeMonitorMode('timeline')}
              className={`h-7 px-2.5 rounded text-[11px] font-medium whitespace-nowrap cursor-pointer ${
                !isLiveMode ? 'bg-violet-600 text-white font-semibold' : 'text-zinc-400 hover:text-white'
              }`}
            >
              Monitor
            </button>
            <button
              type="button"
              disabled={!liveSource}
              onClick={() => onChangeMonitorMode('live')}
              className={`h-7 px-2.5 rounded text-[11px] font-medium whitespace-nowrap inline-flex items-center gap-1 cursor-pointer disabled:opacity-35 ${
                isLiveMode ? 'bg-red-600 text-white font-semibold' : 'text-zinc-400 hover:text-white'
              }`}
            >
              <Radio className="w-3 h-3 shrink-0" />
              <span>Directo</span>
            </button>
          </div>
          <span className="text-xs text-zinc-300 truncate max-w-[220px]">
            {isLiveMode
              ? liveSource?.title
              : previewAsset?.label || selectedClip?.label || 'Sin clip seleccionado'}
          </span>
          {isLiveMode && liveSource?.tracks && liveSource.tracks.length > 1 && onSelectLiveTrack && (
            <select
              value={liveSource.streamUrl}
              onChange={(e) => {
                const chosen = liveSource.tracks?.find((t) => t.sourceUrl === e.target.value);
                if (chosen) onSelectLiveTrack(chosen);
              }}
              aria-label="Cambiar señal de origen"
              className="h-7 px-2 rounded bg-[#090A0F] border border-white/[0.1] text-[10px] text-zinc-200 max-w-[140px] outline-none cursor-pointer"
            >
              {liveSource.tracks.map((tr, i) => (
                <option key={`${tr.id || i}-${tr.sourceUrl}`} value={tr.sourceUrl}>
                  {tr.label || `Señal ${i + 1}`}
                </option>
              ))}
            </select>
          )}
        </div>

        <div className="flex items-center gap-1.5 font-mono text-xs tabular-nums">
          {!isLiveMode && activeGrade !== 'natural' && (
            <button
              type="button"
              onClick={() => setCompareBeforeAfter((v) => !v)}
              title="Comparar Antes / Después del color LUT"
              aria-pressed={compareBeforeAfter}
              className={`h-6.5 px-2 rounded border text-[10px] font-sans font-semibold inline-flex items-center gap-1 cursor-pointer transition-colors ${
                compareBeforeAfter
                  ? 'bg-amber-500/25 border-amber-400/60 text-amber-100'
                  : 'bg-white/[0.04] hover:bg-white/[0.08] border-white/[0.1] text-zinc-400 hover:text-zinc-200'
              }`}
            >
              <Columns2 className="w-3 h-3" />
              <span className="hidden sm:inline">Antes/Desp.</span>
            </button>
          )}
          <button
            type="button"
            disabled={!activeUrl || snapshotBusy}
            onClick={() => void handleCaptureHdSnapshot()}
            title="Capturar Miniatura PNG HD y guardar en Google Drive"
            className="h-6.5 px-2 rounded border bg-white/[0.04] hover:bg-white/[0.1] border-white/[0.1] text-zinc-300 hover:text-white text-[10px] font-sans font-semibold inline-flex items-center gap-1 cursor-pointer disabled:opacity-35"
          >
            {snapshotBusy ? <Loader2 className="w-3 h-3 animate-spin" /> : <ImageDown className="w-3 h-3 text-emerald-300" />}
            <span className="hidden sm:inline">Miniatura</span>
          </button>
          <button
            type="button"
            onClick={() => setShow3DStage((v) => !v)}
            title="Alternar Escena 3D WebGL (Relieve Logo PBR y PlanTo3D)"
            aria-pressed={show3DStage}
            className={`h-6.5 px-2 rounded border text-[10px] font-sans font-semibold inline-flex items-center gap-1 cursor-pointer transition-colors ${
              show3DStage
                ? 'bg-cyan-500/25 border-cyan-400/60 text-cyan-100'
                : 'bg-white/[0.04] hover:bg-white/[0.08] border-white/[0.1] text-zinc-400 hover:text-zinc-200'
            }`}
          >
            <Box className="w-3 h-3" />
            <span className="hidden sm:inline">3D Stage</span>
          </button>
          <button
            type="button"
            onClick={() => setShowSafeZones((v) => !v)}
            title="Mostrar/ocultar guías de encuadre y zonas seguras (90% Broadcast / 9:16)"
            aria-pressed={showSafeZones}
            className={`h-6.5 px-2 rounded border text-[10px] font-sans font-semibold inline-flex items-center gap-1 cursor-pointer transition-colors ${
              showSafeZones
                ? 'bg-violet-600/30 border-violet-400/55 text-violet-100'
                : 'bg-white/[0.04] hover:bg-white/[0.08] border-white/[0.1] text-zinc-400 hover:text-zinc-200'
            }`}
          >
            <Grid2x2 className="w-3 h-3" />
            <span className="hidden sm:inline">Guías</span>
          </button>
          <span className="text-zinc-100">{formatTimecode(currentTimeSec)}</span>
          {!isLiveMode && (durationSec > 0 || (selectedClip?.durationSec || 0) > 0) && (
            <span className="text-zinc-500">
              / {formatTimecode(durationSec || selectedClip?.durationSec || 0)}
            </span>
          )}
        </div>
      </div>

      {/* Active Recording Live Banner */}
      {runningRecording && (
        <div className="px-3 py-2 bg-red-950/55 border-b border-red-500/35 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="w-2.5 h-2.5 rounded-full bg-red-500 animate-pulse shrink-0" />
            <div className="min-w-0">
              <p className="text-xs font-semibold text-red-100 truncate">
                Grabando: {runningRecording.title}
              </p>
              <p className="text-[11px] font-mono tabular-nums text-red-200/80">
                {formatTimecode(runningRecording.elapsedSec, false)} ·{' '}
                {formatBytesCompact(runningRecording.bytesWritten)}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onStopRecording(runningRecording.id)}
            className="h-7 px-3 rounded-md bg-red-600 hover:bg-red-500 text-xs font-semibold text-white inline-flex items-center gap-1.5 cursor-pointer shrink-0"
          >
            <Square className="w-3 h-3 fill-current" />
            <span>Detener y Guardar MP4</span>
          </button>
        </div>
      )}

      {/* Viewport */}
      <div className="bg-[#06070B] p-3 flex items-center justify-center min-h-[240px] sm:min-h-[300px]">
        {show3DStage ? (
          <div className="w-full">
            <Suspense
              fallback={
                <div className="h-[340px] rounded-lg bg-[#090B12] border border-white/[0.08] flex items-center justify-center gap-2 text-xs text-zinc-300">
                  <Loader2 className="w-4 h-4 animate-spin text-cyan-400" />
                  <span>Cargando motor 3D WebGL (Spline & PlanTo3D)...</span>
                </div>
              }
            >
              <LazySplineAndPlanTo3DStudioStage
                onExit3D={() => setShow3DStage(false)}
                onCapturePng={(dataUrl, title) => {
                  if (onCaptureSnapshot) {
                    void onCaptureSnapshot(dataUrl, title);
                  } else {
                    const a = document.createElement('a');
                    a.href = dataUrl;
                    a.download = `${title.replace(/[^a-zA-Z0-9_-]+/g, '_').slice(0, 42)}.png`;
                    a.click();
                  }
                }}
              />
            </Suspense>
          </div>
        ) : (
        <div
          className={`relative bg-black border border-white/[0.1] rounded-lg overflow-hidden flex items-center justify-center ${frameBoxClass}`}
        >
          {resolvingLive ? (
            <div className="text-center px-6 py-10 space-y-2">
              <Loader2 className="w-6 h-6 text-violet-400 animate-spin mx-auto" />
              <p className="text-xs font-medium text-zinc-200">
                Conectando señal en directo...
              </p>
              <p className="text-[11px] text-zinc-500 max-w-xs truncate">
                {liveSource?.title}
              </p>
            </div>
          ) : activeUrl ? (
            <>
              {/* Blur-Fill 9:16 ambient backdrop preview */}
              {!isLiveMode && cropMode === 'blur_fill' && activePoster && (
                <img
                  src={activePoster}
                  alt=""
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 w-full h-full object-cover scale-110 blur-xl opacity-55"
                />
              )}
              <video
                ref={videoRef}
                poster={activePoster}
                playsInline
                crossOrigin="anonymous"
                muted={isMuted}
                onLoadStart={() => setIsBuffering(true)}
                onWaiting={() => {
                  setIsBuffering(true);
                  bgmAudioRef.current?.pause();
                }}
                onCanPlay={() => setIsBuffering(false)}
                onPlaying={() => {
                  setIsBuffering(false);
                  setIsPlaying(true);
                  setNeedsTapToPlay(false);
                  if (!isLiveMode && !previewAsset && bgmAudioUrl && bgmAudioRef.current) {
                    void bgmAudioRef.current.play().catch(() => {});
                  }
                }}
                onPlay={() => {
                  setIsPlaying(true);
                  setNeedsTapToPlay(false);
                  if (!isLiveMode && !previewAsset && bgmAudioUrl && bgmAudioRef.current) {
                    void bgmAudioRef.current.play().catch(() => {});
                  }
                }}
                onPause={() => {
                  setIsPlaying(false);
                  bgmAudioRef.current?.pause();
                }}
                onError={() => {
                  setIsBuffering(false);
                  bgmAudioRef.current?.pause();
                  if (!liveError) {
                    setLiveError(
                      isLiveMode
                        ? 'Esta señal no responde en el navegador. Prueba otro canal o usa Grabar Directo (DVR).'
                        : 'No se pudo cargar este vídeo en el monitor.'
                    );
                  }
                }}
                onLoadedMetadata={(e) => {
                  const vid = e.currentTarget;
                  setIsBuffering(false);
                  setDurationSec(vid.duration || selectedClip?.durationSec || 0);
                  if (!isLiveMode && !previewAsset && selectedClip && selectedClip.inSec > 0) {
                    vid.currentTime = selectedClip.inSec;
                  }
                  if (autoAdvancePlayRef.current) {
                    autoAdvancePlayRef.current = false;
                    void vid.play().catch(() => {});
                  }
                }}
                onTimeUpdate={(e) => {
                  const t = e.currentTarget.currentTime || 0;
                  onTimeUpdateSec(t);
                  if (!isLiveMode && !previewAsset && selectedClip && selectedClip.outSec > 0 && t >= selectedClip.outSec) {
                    e.currentTarget.pause();
                    bgmAudioRef.current?.pause();
                    if (onClipEndedAdvance) {
                      autoAdvancePlayRef.current = true;
                      onClipEndedAdvance();
                    }
                  }
                }}
                style={{
                  filter: compareBeforeAfter ? 'none' : COLOR_GRADE_CSS[activeGrade],
                }}
                className={`relative z-[1] w-full h-full ${
                  !isLiveMode && cropMode === 'fill' ? 'object-cover' : 'object-contain'
                }`}
              />
              {/* Before/After Color Grading Split Overlay */}
              {compareBeforeAfter && !isLiveMode && activeGrade !== 'natural' && (
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-y-0 right-0 left-1/2 z-[2] border-l-2 border-amber-400 overflow-hidden"
                  style={{ backdropFilter: COLOR_GRADE_CSS[activeGrade] }}
                >
                  <span className="absolute top-2 right-2 px-1.5 py-0.5 rounded bg-black/75 text-[9px] font-mono text-amber-300">
                    LUT: {activeGrade}
                  </span>
                </div>
              )}
              {compareBeforeAfter && !isLiveMode && activeGrade !== 'natural' && (
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute top-2 left-2 z-[2] px-1.5 py-0.5 rounded bg-black/75 text-[9px] font-mono text-zinc-200"
                >
                  Original
                </span>
              )}
            </>
          ) : (
            <div className="text-center px-6 py-10 space-y-2">
              <p className="text-sm font-medium text-zinc-300">
                Monitor preparado
              </p>
              <p className="text-xs text-zinc-500 max-w-sm">
                Carga un partido en directo, una película/serie o añade clips a la línea de tiempo para editar y exportar en MP4.
              </p>
            </div>
          )}

          <audio
            ref={bgmAudioRef}
            src={!isLiveMode && !previewAsset && bgmAudioUrl ? bgmAudioUrl : undefined}
            loop
            muted={isMuted}
            className="hidden"
          />

          {activeUrl && !resolvingLive && isBuffering && !effectiveError && (
            <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-black/45">
              <div className="px-3 py-1.5 rounded-lg bg-black/80 border border-white/10 inline-flex items-center gap-2 text-xs text-zinc-200">
                <Loader2 className="w-3.5 h-3.5 animate-spin text-violet-400" />
                <span>Cargando vídeo...</span>
              </div>
            </div>
          )}

          {activeUrl && !resolvingLive && needsTapToPlay && !isPlaying && !effectiveError && (
            <button
              type="button"
              onClick={togglePlay}
              className="absolute inset-0 flex items-center justify-center bg-black/45 cursor-pointer"
            >
              <span className="h-11 px-4 rounded-lg bg-violet-600 hover:bg-violet-500 text-xs font-semibold text-white inline-flex items-center gap-2 shadow-lg">
                <Play className="w-4 h-4 fill-current" />
                <span>Reproducir señal</span>
              </span>
            </button>
          )}

          {activeUrl && isPlaying && isMuted && (
            <button
              type="button"
              onClick={() => {
                const v = videoRef.current;
                setIsMuted(false);
                if (v) v.muted = false;
              }}
              className="absolute top-2.5 right-2.5 h-7 px-2.5 rounded-md bg-black/80 hover:bg-black border border-white/20 text-[11px] font-medium text-white inline-flex items-center gap-1.5 cursor-pointer"
            >
              <VolumeX className="w-3.5 h-3.5 text-amber-300" />
              <span>Activar audio</span>
            </button>
          )}

          {/* Live Broadcast Scorebug Preview */}
          {activeUrl && !isLiveMode && scorebug?.enabled && (scorebug.homeTeam || scorebug.awayTeam) && (
            <div className="pointer-events-none absolute top-3 left-3 z-[4] px-2.5 py-1 rounded bg-[#0B0E18]/90 border border-white/20 text-[11px] font-mono font-bold text-white shadow-lg flex items-center gap-2">
              <span>{(scorebug.homeTeam || 'LOC').toUpperCase()}</span>
              <span className="px-1.5 py-0.5 rounded bg-violet-600 text-white">
                {scorebug.score || '0-0'}
              </span>
              <span>{(scorebug.awayTeam || 'VIS').toUpperCase()}</span>
              {scorebug.minute && (
                <span className="text-emerald-300 border-l border-white/20 pl-1.5">
                  {scorebug.minute}
                </span>
              )}
            </div>
          )}

          {/* Live Aspect Safe Frame & Lower-Third Preview */}
          {activeUrl && activeOverlayTitle && !isLiveMode && (
            <div
              className={`pointer-events-none absolute left-3 z-[4] max-w-[78%] px-2.5 py-1 rounded bg-black/75 border border-white/15 text-[11px] font-semibold text-white ${
                scorebug?.enabled ? 'top-12' : 'top-3'
              }`}
            >
              {activeOverlayTitle}
            </div>
          )}
          {activeUrl && activeSubtitleText && !isLiveMode && (
            <div className="pointer-events-none absolute bottom-4 inset-x-4 z-[4] flex justify-center">
              <span className="px-3 py-1 rounded bg-black/80 text-xs font-medium text-white text-center max-w-[90%] leading-snug">
                {activeSubtitleText}
              </span>
            </div>
          )}

          {/* Live Audio VU-Meter */}
          {activeUrl && (
            <div
              aria-hidden="true"
              title="Medidor de audio (VU)"
              className="pointer-events-none absolute right-2 bottom-2 z-[4] h-14 w-2 rounded-full bg-black/70 border border-white/15 overflow-hidden flex flex-col justify-end p-[1px]"
            >
              <div
                style={{ height: `${Math.round(vuLevel * 100)}%` }}
                className={`w-full rounded-full transition-all duration-75 ${
                  vuLevel > 0.85
                    ? 'bg-rose-500'
                    : vuLevel > 0.62
                      ? 'bg-amber-400'
                      : 'bg-emerald-400'
                }`}
              />
            </div>
          )}
          {showSafeZones && (
            <div aria-hidden="true" className="pointer-events-none absolute inset-0 z-10">
              {/* 90% Broadcast Title-Safe Frame */}
              <div className="absolute inset-[5%] border border-dashed border-cyan-400/55 rounded-sm" />
              {/* Rule of Thirds Grid */}
              <div className="absolute inset-y-0 left-1/3 w-px bg-white/15" />
              <div className="absolute inset-y-0 left-2/3 w-px bg-white/15" />
              <div className="absolute inset-x-0 top-1/3 h-px bg-white/15" />
              <div className="absolute inset-x-0 top-2/3 h-px bg-white/15" />
              {/* 9:16 Social Vertical Crop Guide when editing 16:9 */}
              {aspectRatio === '16:9' && (
                <div className="absolute inset-y-0 left-1/2 -translate-x-1/2 w-[31.6%] border-x border-amber-400/65 bg-amber-400/[0.04]">
                  <span className="absolute top-1.5 left-1/2 -translate-x-1/2 px-1.5 py-0.5 rounded bg-black/75 text-[9px] font-mono text-amber-300 whitespace-nowrap">
                    9:16 Reel
                  </span>
                </div>
              )}
              {aspectRatio === '9:16' && (
                <>
                  <div className="absolute inset-x-0 top-0 h-[12%] bg-red-500/15 border-b border-dashed border-red-400/50" />
                  <div className="absolute inset-x-0 bottom-0 h-[22%] bg-red-500/15 border-t border-dashed border-red-400/50" />
                </>
              )}
            </div>
          )}

          {effectiveError && (
            <div className="absolute inset-x-3 bottom-3 px-3 py-2 rounded-lg bg-amber-950/90 border border-amber-500/40 text-[11px] text-amber-100">
              {effectiveError}
            </div>
          )}
        </div>
        )}
      </div>

      {/* Hardware Transport Deck */}
      <div className="px-3 py-2 border-t border-white/[0.08] bg-[#0D0F17] flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            disabled={!activeUrl}
            onClick={() => seekDelta(-5)}
            title="Retroceder 5s (J)"
            className="h-8 px-2.5 rounded-md bg-white/[0.05] hover:bg-white/[0.11] disabled:opacity-35 text-xs font-mono text-zinc-200 inline-flex items-center gap-1 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>5s</span>
          </button>
          <button
            type="button"
            disabled={!activeUrl}
            onClick={togglePlay}
            title="Reproducir / Pausar (Espacio)"
            className="h-8 w-10 rounded-md bg-violet-600 hover:bg-violet-500 disabled:opacity-35 text-white flex items-center justify-center cursor-pointer"
          >
            {isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4 ml-0.5" />}
          </button>
          <button
            type="button"
            disabled={!activeUrl}
            onClick={() => seekDelta(5)}
            title="Avanzar 5s (L)"
            className="h-8 px-2.5 rounded-md bg-white/[0.05] hover:bg-white/[0.11] disabled:opacity-35 text-xs font-mono text-zinc-200 inline-flex items-center gap-1 cursor-pointer"
          >
            <span>5s</span>
            <RotateCw className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => {
              const v = videoRef.current;
              const next = !isMuted;
              setIsMuted(next);
              if (v) v.muted = next;
            }}
            aria-label={isMuted ? 'Activar audio' : 'Silenciar monitor'}
            className="h-8 w-8 rounded-md bg-white/[0.05] hover:bg-white/[0.11] text-zinc-300 flex items-center justify-center cursor-pointer"
          >
            {isMuted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
          </button>
        </div>

        {isLiveMode && liveSource ? (
          <div className="flex flex-wrap items-center gap-1.5">
            {(liveSource.category === 'cine' || liveSource.category === 'serie') && onImportVodSceneFromLive ? (
              <button
                type="button"
                onClick={() => onImportVodSceneFromLive(liveSource, currentTimeSec)}
                className="h-8 px-3 rounded-md bg-emerald-600 hover:bg-emerald-500 text-xs font-semibold text-white inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Video className="w-3.5 h-3.5" />
                <span>+ Escena 35s a Timeline V1</span>
              </button>
            ) : (
              <>
                {!runningRecording && (
                  <button
                    type="button"
                    onClick={() => onStartRecordingFromLive(liveSource)}
                    className="h-8 px-3 rounded-md bg-red-600 hover:bg-red-500 text-xs font-semibold text-white inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Video className="w-3.5 h-3.5" />
                    <span>Grabar Directo (DVR)</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => onCaptureMomentFromLive(liveSource)}
                  className="h-8 px-3 rounded-md bg-violet-600/25 hover:bg-violet-600/40 border border-violet-400/40 text-xs font-semibold text-violet-100 inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Camera className="w-3.5 h-3.5" />
                  <span>Capturar Gol / Momento (28s)</span>
                </button>
              </>
            )}
          </div>
        ) : (
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={!selectedClip}
              onClick={() => onMarkIn(currentTimeSec)}
              title="Marcar Entrada [I]"
              className="h-8 px-2.5 rounded-md bg-white/[0.05] hover:bg-white/[0.11] disabled:opacity-35 text-xs font-mono text-zinc-200 cursor-pointer"
            >
              [I] Entrada
            </button>
            <button
              type="button"
              disabled={!selectedClip}
              onClick={() => onMarkOut(currentTimeSec)}
              title="Marcar Salida [O]"
              className="h-8 px-2.5 rounded-md bg-white/[0.05] hover:bg-white/[0.11] disabled:opacity-35 text-xs font-mono text-zinc-200 cursor-pointer"
            >
              [O] Salida
            </button>
            <button
              type="button"
              disabled={!selectedClip}
              onClick={() => onSplitAtPlayhead(currentTimeSec)}
              title="Dividir clip en el punto actual"
              className="h-8 px-2.5 rounded-md bg-white/[0.05] hover:bg-white/[0.11] disabled:opacity-35 text-xs text-zinc-200 inline-flex items-center gap-1 cursor-pointer"
            >
              <Scissors className="w-3.5 h-3.5 text-violet-300" />
              <span>Cortar aquí</span>
            </button>
          </div>
        )}
        <button
          type="button"
          onClick={() => setShowMacroDeck((prev) => !prev)}
          aria-expanded={showMacroDeck}
          className={`h-8 px-2.5 rounded-md border text-[11px] font-mono inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
            showMacroDeck
              ? 'bg-cyan-500/20 border-cyan-400/50 text-cyan-100'
              : 'bg-white/[0.04] hover:bg-white/[0.09] border-white/[0.08] text-zinc-300'
          }`}
        >
          <LayoutGrid className="w-3.5 h-3.5" />
          <span>Macros 4×3</span>
          {showMacroDeck ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
        </button>
      </div>

      {/* Collapsible Broadcast Macro Deck 4x3 */}
      {showMacroDeck && (
        <div className="px-3 py-2.5 border-t border-white/[0.08] bg-[#090B12] space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-[10px] font-mono uppercase tracking-wider text-zinc-400">
              Consola Broadcast · 12 Macros Físicas
            </span>
            {macroFeedback && (
              <span className="text-[11px] font-mono text-cyan-200 truncate max-w-[340px]">
                {macroFeedback}
              </span>
            )}
          </div>
          <div className="grid grid-cols-3 sm:grid-cols-4 gap-1.5">
            {(
              [
                { id: 'smpte', label: 'SMPTE HD 5s', sub: 'FFmpeg 1kHz' },
                { id: 'split', label: 'Cortar [S]', sub: 'Playhead' },
                { id: 'mark_in', label: 'Entrada [I]', sub: 'Trim In' },
                { id: 'mark_out', label: 'Salida [O]', sub: 'Trim Out' },
                { id: 'stage3d', label: 'Escena 3D', sub: show3DStage ? 'Activa' : 'Spline/Plan' },
                { id: 'safezones', label: 'Guías 90%', sub: showSafeZones ? 'ON' : 'OFF' },
                { id: 'lut_split', label: 'LUT Split', sub: compareBeforeAfter ? 'ON' : 'Antes/Desp' },
                { id: 'snapshot', label: 'PNG HD', sub: 'Miniatura' },
                { id: 'jump_back', label: 'Salto -5s', sub: 'Tecla J' },
                { id: 'jump_fwd', label: 'Salto +5s', sub: 'Tecla L' },
                { id: 'mute', label: isMuted ? 'Unmute' : 'Mute', sub: 'Monitor' },
                { id: 'capture28', label: 'DVR 28s', sub: 'Directo' },
              ] as const
            ).map((btn) => {
              const st = macroStates[btn.id] || 'idle';
              const stateCls =
                st === 'working'
                  ? 'border-amber-400/60 bg-amber-500/15 text-amber-100'
                  : st === 'needs_approval'
                    ? 'border-rose-400/70 bg-rose-500/20 text-rose-100'
                    : st === 'done'
                      ? 'border-emerald-400/60 bg-emerald-500/15 text-emerald-100'
                      : 'border-white/[0.08] bg-[#121521] hover:bg-[#191D2E] text-zinc-200';
              return (
                <button
                  key={btn.id}
                  type="button"
                  disabled={st === 'working'}
                  onClick={() => handleMacroTrigger(btn.id)}
                  className={`px-2 py-1.5 rounded-lg border text-left transition-colors cursor-pointer disabled:opacity-60 ${stateCls}`}
                >
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-[11px] font-semibold truncate">{btn.label}</span>
                    <span className="text-[9px] font-mono uppercase opacity-75">
                      {st === 'working'
                        ? 'RUN'
                        : st === 'needs_approval'
                          ? 'CONF'
                          : st === 'done'
                            ? 'OK'
                            : ''}
                    </span>
                  </div>
                  <p className="text-[9px] font-mono text-zinc-400 truncate">{btn.sub}</p>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </section>
  );
};
