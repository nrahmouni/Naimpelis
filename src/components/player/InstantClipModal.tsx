import React, { useState, useEffect } from 'react';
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
} from 'lucide-react';
import {
  recordInstantClipFromVideo,
  shareClipToSocial,
  type GeneratedClipResult,
} from '../../utils/instantClipRecorder';
import { triggerHaptic } from '../../utils/haptics';

interface InstantClipModalProps {
  isOpen: boolean;
  onClose: () => void;
  videoElement: HTMLVideoElement | null;
  streamTitle?: string;
  currentTimestampSec?: number;
}

export const InstantClipModal: React.FC<InstantClipModalProps> = ({
  isOpen,
  onClose,
  videoElement,
  streamTitle = 'RiffanTV Highlights',
  currentTimestampSec = 0,
}) => {
  const [aspectRatio, setAspectRatio] = useState<'16:9' | '9:16'>('16:9');
  const [durationSec, setDurationSec] = useState<15 | 30>(15);
  const [isRecording, setIsRecording] = useState(false);
  const [progress, setProgress] = useState(0);
  const [clipResult, setClipResult] = useState<GeneratedClipResult | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [copiedLink, setCopiedLink] = useState(false);

  // Trigger recording when opened if not recorded yet
  useEffect(() => {
    if (!isOpen) {
      if (clipResult) {
        URL.revokeObjectURL(clipResult.blobUrl);
        setClipResult(null);
      }
      setIsRecording(false);
      setProgress(0);
      setErrorMsg(null);
      return;
    }

    if (!videoElement) {
      setErrorMsg('No se detectó el reproductor de vídeo activo.');
      return;
    }

    handleStartRecording(durationSec, aspectRatio);
  }, [isOpen]);

  const handleStartRecording = async (dur: number, ratio: '16:9' | '9:16') => {
    if (!videoElement) return;
    setIsRecording(true);
    setProgress(0);
    setErrorMsg(null);
    if (clipResult) {
      URL.revokeObjectURL(clipResult.blobUrl);
      setClipResult(null);
    }

    try {
      const res = await recordInstantClipFromVideo({
        videoElement,
        durationSec: dur,
        aspectRatio: ratio,
        title: streamTitle,
        watermarkText: 'RiffanTV HD',
        onProgress: (pct) => setProgress(pct),
      });
      setClipResult(res);
      triggerHaptic('success');
    } catch {
      setErrorMsg('Error al capturar el clip del vídeo.');
      triggerHaptic('warning');
    } finally {
      setIsRecording(false);
    }
  };

  if (!isOpen) return null;

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-[290] bg-black/80 backdrop-blur-md flex items-center justify-center p-3 sm:p-5 animate-fade-in"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Generador de Clips de 30s"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md bg-[#111117] border border-white/15 rounded-3xl p-5 shadow-[0_24px_60px_rgba(0,0,0,0.9)] flex flex-col gap-4 text-white select-none animate-scale-in overflow-hidden"
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-white/10 pb-3">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-purple-500/20 border border-purple-400/40 flex items-center justify-center text-purple-300">
              <Scissors className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-xs font-bold leading-tight">Instant Clip & Share</h3>
              <p className="text-[10px] text-zinc-400">Recorte en Vivo de 15s / 30s</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-lg hover:bg-white/10 flex items-center justify-center text-zinc-400 hover:text-white cursor-pointer"
            aria-label="Cerrar modal de clip"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Ratio & Duration Switchers */}
        <div className="flex items-center justify-between gap-2">
          {/* Aspect Ratio */}
          <div className="flex items-center gap-1 bg-white/[0.04] p-1 rounded-xl border border-white/5">
            <button
              type="button"
              disabled={isRecording}
              onClick={() => {
                setAspectRatio('16:9');
                handleStartRecording(durationSec, '16:9');
              }}
              className={`px-2.5 py-1 rounded-lg text-[10px] font-bold flex items-center gap-1 transition-all cursor-pointer ${
                aspectRatio === '16:9'
                  ? 'bg-[#9146FF] text-white shadow'
                  : 'text-zinc-400 hover:text-white'
              }`}
            >
              <Monitor className="w-3 h-3" />
              <span>16:9 Paisaje</span>
            </button>

            <button
              type="button"
              disabled={isRecording}
              onClick={() => {
                setAspectRatio('9:16');
                handleStartRecording(durationSec, '9:16');
              }}
              className={`px-2.5 py-1 rounded-lg text-[10px] font-bold flex items-center gap-1 transition-all cursor-pointer ${
                aspectRatio === '9:16'
                  ? 'bg-[#9146FF] text-white shadow'
                  : 'text-zinc-400 hover:text-white'
              }`}
            >
              <Smartphone className="w-3 h-3" />
              <span>9:16 Vertical</span>
            </button>
          </div>

          {/* Duration */}
          <div className="flex items-center gap-1 bg-white/[0.04] p-1 rounded-xl border border-white/5">
            {[15, 30].map((dur) => (
              <button
                key={dur}
                type="button"
                disabled={isRecording}
                onClick={() => {
                  setDurationSec(dur as 15 | 30);
                  handleStartRecording(dur, aspectRatio);
                }}
                className={`px-2.5 py-1 rounded-lg text-[10px] font-mono font-bold transition-all cursor-pointer ${
                  durationSec === dur
                    ? 'bg-purple-500 text-white shadow'
                    : 'text-zinc-400 hover:text-white'
                }`}
              >
                {dur}s
              </button>
            ))}
          </div>
        </div>

        {/* Video Preview or Recording Progress */}
        <div className="relative w-full rounded-2xl bg-black border border-white/10 overflow-hidden flex items-center justify-center min-h-[200px] max-h-[300px]">
          {isRecording && (
            <div className="flex flex-col items-center gap-3 p-6 text-center">
              <div className="w-12 h-12 rounded-full border-2 border-purple-500 border-t-transparent animate-spin" />
              <div className="space-y-1">
                <p className="text-xs font-bold text-white">Generando clip en alta definición...</p>
                <p className="text-[10px] font-mono text-purple-400">{progress}% completado</p>
              </div>
              <div className="w-48 h-1.5 rounded-full bg-white/10 overflow-hidden">
                <div
                  className="bg-purple-500 h-full transition-all duration-150"
                  style={{ width: `${progress}%` }}
                />
              </div>
            </div>
          )}

          {errorMsg && !isRecording && (
            <div className="p-4 text-center space-y-2">
              <p className="text-rose-400 text-xs font-semibold">{errorMsg}</p>
              <button
                type="button"
                onClick={() => handleStartRecording(durationSec, aspectRatio)}
                className="px-3 py-1.5 rounded-xl bg-white/10 text-xs font-bold hover:bg-white/20 cursor-pointer"
              >
                Reintentar
              </button>
            </div>
          )}

          {clipResult && !isRecording && (
            <video
              src={clipResult.blobUrl}
              autoPlay
              loop
              playsInline
              controls
              className={`w-full max-h-[300px] object-contain rounded-xl ${
                aspectRatio === '9:16' ? 'max-w-[200px] mx-auto' : ''
              }`}
            />
          )}
        </div>

        {/* Social Sharing Actions */}
        {clipResult && (
          <div className="space-y-2 pt-1">
            <div className="grid grid-cols-2 gap-2">
              {/* WhatsApp */}
              <button
                type="button"
                onClick={async () => {
                  triggerHaptic('medium');
                  await shareClipToSocial({
                    clip: clipResult,
                    title: streamTitle,
                    targetUrl: window.location.href,
                    platform: 'whatsapp',
                  });
                }}
                className="h-11 rounded-2xl bg-[#25D366]/20 hover:bg-[#25D366]/30 border border-[#25D366]/40 text-[#25D366] text-xs font-bold flex items-center justify-center gap-2 cursor-pointer active:scale-95 transition-transform"
              >
                <MessageCircle className="w-4 h-4" />
                <span>WhatsApp</span>
              </button>

              {/* Telegram */}
              <button
                type="button"
                onClick={async () => {
                  triggerHaptic('medium');
                  await shareClipToSocial({
                    clip: clipResult,
                    title: streamTitle,
                    targetUrl: window.location.href,
                    platform: 'telegram',
                  });
                }}
                className="h-11 rounded-2xl bg-[#0088cc]/20 hover:bg-[#0088cc]/30 border border-[#0088cc]/40 text-[#0088cc] text-xs font-bold flex items-center justify-center gap-2 cursor-pointer active:scale-95 transition-transform"
              >
                <Send className="w-4 h-4" />
                <span>Telegram</span>
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2">
              {/* Download MP4/WebM */}
              <button
                type="button"
                onClick={async () => {
                  triggerHaptic('light');
                  await shareClipToSocial({ clip: clipResult });
                }}
                className="h-10 rounded-xl bg-white/[0.06] hover:bg-white/15 border border-white/10 text-zinc-200 text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer active:scale-95 transition-transform"
              >
                <Download className="w-4 h-4 text-sky-400" />
                <span>Descargar Vídeo</span>
              </button>

              {/* Native Mobile Share / Timestamp Link */}
              <button
                type="button"
                onClick={async () => {
                  triggerHaptic('light');
                  if (typeof navigator.share === 'function') {
                    await shareClipToSocial({ clip: clipResult, platform: 'native' });
                  } else {
                    const url = `${window.location.origin}${window.location.pathname}?t=${Math.floor(currentTimestampSec)}`;
                    await navigator.clipboard.writeText(url);
                    setCopiedLink(true);
                    setTimeout(() => setCopiedLink(false), 2000);
                  }
                }}
                className="h-10 rounded-xl bg-white/[0.06] hover:bg-white/15 border border-white/10 text-zinc-200 text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer active:scale-95 transition-transform"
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
          </div>
        )}
      </div>
    </div>
  );
};
