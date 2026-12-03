import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertTriangle,
  Check,
  CloudUpload,
  Download,
  Link,
  Loader2,
  MessageCircle,
  RotateCcw,
  Send,
  X,
} from 'lucide-react';
import { useBackInterceptor } from '../../lib/backInterceptor';
import { useDriveStore } from '../../store/useDriveStore';
import type { AppLanguage } from '../../types';
import { pickLang } from '../../utils/i18n';
import { triggerHaptic } from '../../utils/haptics';
import {
  acquireSingleHardwareDecoder,
  classifyHttpOrMediaFailure,
  normalizeAndValidateVideoSource,
  releaseHtmlVideoElement,
  type VideoModuleState,
} from '../../utils/videoPlaybackStateMachine';

interface SharedGoalMetadata {
  id: string;
  title: string;
  matchTitle: string;
  minuteLabel: string;
  scoreLabel: string;
  aspectRatio: '16:9' | '9:16';
  cropMode: 'letterbox' | 'smart_pan';
  durationSec: number;
  createdAt: number;
  fileName: string;
  videoUrl: string;
  posterUrl?: string;
}

interface SharedGoalModalProps {
  clipId: string | null;
  lang: AppLanguage;
  onClose: () => void;
}

const SAFE_CLIP_ID_RE = /^[a-zA-Z0-9_-]{4,80}$/;

export const SharedGoalModal: React.FC<SharedGoalModalProps> = ({ clipId, lang, onClose }) => {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [clip, setClip] = useState<SharedGoalMetadata | null>(null);
  const [fetchNonce, setFetchNonce] = useState(0);
  const [videoRetryNonce, setVideoRetryNonce] = useState(0);
  const [clipVideoState, setClipVideoState] = useState<VideoModuleState>({ status: 'idle' });
  const clipVideoRef = useRef<HTMLVideoElement | null>(null);
  const [copied, setCopied] = useState(false);
  const [savingDrive, setSavingDrive] = useState(false);
  const [savedDrive, setSavedDrive] = useState(false);

  useBackInterceptor(Boolean(clipId), 'shared-goal-modal', onClose, { priority: 40 });

  useEffect(() => {
    const videoEl = clipVideoRef.current;
    if (!clipId) {
      setClip(null);
      setError(null);
      setClipVideoState({ status: 'idle' });
      return () => {
        if (videoEl) releaseHtmlVideoElement(videoEl);
      };
    }
    if (!SAFE_CLIP_ID_RE.test(clipId)) {
      setError(
        pickLang(lang, {
          es: 'Identificador de gol no válido.',
          ca: 'Identificador de gol no vàlid.',
          en: 'Invalid goal clip ID.',
        })
      );
      return () => {
        if (videoEl) releaseHtmlVideoElement(videoEl);
      };
    }

    const ctrl = new AbortController();
    setLoading(true);
    setError(null);
    setClip(null);
    setClipVideoState({ status: 'loading', label: 'Cargando metadatos del gol...' });

    fetch(`/api/clips/shared/${encodeURIComponent(clipId)}`, { signal: ctrl.signal })
      .then(async (res) => {
        if (!res.ok) throw new Error('not_found');
        const data = (await res.json()) as { ok?: boolean; success?: boolean; clip?: SharedGoalMetadata };
        if ((!data?.ok && !data?.success) || !data?.clip) throw new Error('not_found');
        const validation = normalizeAndValidateVideoSource(data.clip.videoUrl, 'direct');
        if (!validation.valid) {
          throw new Error('invalid_video_source');
        }
        setClip({ ...data.clip, videoUrl: validation.normalizedUrl });
        setClipVideoState({ status: 'loading', label: 'Cargando reproducción MP4...' });
      })
      .catch((err) => {
        if ((err as Error)?.name === 'AbortError') return;
        const isInvalidSource = (err as Error)?.message === 'invalid_video_source';
        setError(
          isInvalidSource
            ? pickLang(lang, {
                es: 'La URL del vídeo del gol no es válida o está dañada.',
                ca: 'La URL del vídeo del gol no és vàlida.',
                en: 'The goal video source URL is invalid or corrupted.',
              })
            : pickLang(lang, {
                es: 'Este clip de gol ya expiró o no está disponible en el servidor.',
                ca: 'Aquest clip de gol ja ha expirat o no està disponible.',
                en: 'This goal clip has expired or is no longer available.',
              })
        );
        setClipVideoState({ status: 'idle' });
      })
      .finally(() => {
        if (!ctrl.signal.aborted) setLoading(false);
      });

    return () => {
      ctrl.abort();
      if (videoEl) releaseHtmlVideoElement(videoEl);
    };
  }, [clipId, lang, fetchNonce]);

  useEffect(() => {
    const videoEl = clipVideoRef.current;
    if (!clip?.videoUrl) {
      return () => {
        if (videoEl) releaseHtmlVideoElement(videoEl);
      };
    }
    const releaseDecoderSlot = acquireSingleHardwareDecoder('shared-goal-preview', () => {
      if (clipVideoRef.current) releaseHtmlVideoElement(clipVideoRef.current);
    });
    return () => {
      releaseDecoderSlot();
      if (videoEl) releaseHtmlVideoElement(videoEl);
    };
  }, [clip?.videoUrl, videoRetryNonce]);

  useEffect(() => {
    if (!clipId) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [clipId, onClose]);

  if (!clipId || typeof document === 'undefined') return null;

  const shareUrl =
    typeof window !== 'undefined'
      ? `${window.location.origin}/gol/${encodeURIComponent(clipId)}`
      : `/gol/${encodeURIComponent(clipId)}`;

  const handleDownload = () => {
    if (!clip) return;
    triggerHaptic('medium');
    const a = document.createElement('a');
    a.href = clip.videoUrl;
    a.download = clip.fileName || `riffantv_${clip.id}.mp4`;
    a.style.display = 'none';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  };

  const handleCopyLink = () => {
    triggerHaptic('light');
    if (navigator.clipboard?.writeText) {
      void navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    }
  };

  const handleSharePlatform = (platform: 'whatsapp' | 'telegram') => {
    if (!clip) return;
    triggerHaptic('medium');
    const text = `⚽ ${clip.title} · ${clip.matchTitle} (${clip.scoreLabel}) ${shareUrl}`;
    const target =
      platform === 'whatsapp'
        ? `https://api.whatsapp.com/send?text=${encodeURIComponent(text)}`
        : `https://t.me/share/url?url=${encodeURIComponent(shareUrl)}&text=${encodeURIComponent(text)}`;
    const a = document.createElement('a');
    a.href = target;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    a.style.display = 'none';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  };

  const handleSaveToDrive = async () => {
    if (!clip || savingDrive) return;
    triggerHaptic('medium');
    setSavingDrive(true);
    try {
      const ok = await useDriveStore.getState().uploadUrlToDrive({
        videoUrl: clip.videoUrl,
        title: `${clip.matchTitle} · ${clip.title}`,
        fileName: clip.fileName || `riffantv_${clip.id}.mp4`,
        folderKind: 'goals',
        subfolderName: clip.matchTitle,
        riffanRefId: `shared-goal:${clip.id}`,
      });
      if (ok) setSavedDrive(true);
    } finally {
      setSavingDrive(false);
    }
  };

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label={clip?.title || 'Clip de Gol RiffanTV'}
      className="fixed inset-0 z-[10060] bg-[#000000]/95 backdrop-blur-md flex items-center justify-center p-3 sm:p-5 animate-fade-in"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-2xl rounded-2xl bg-[#000000] border border-white/15 shadow-[0_24px_80px_rgba(0,0,0,0.95)] overflow-hidden flex flex-col max-h-[92dvh]">
        <div className="px-4 py-3 border-b border-white/[0.08] flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <img
              src="/logo-mark.png"
              alt="RiffanTV"
              className="w-6 h-6 rounded-md border border-white/15 shrink-0"
            />
            <div className="min-w-0">
              <h2 className="text-sm font-extrabold text-white truncate">
                {clip?.title ||
                  pickLang(lang, {
                    es: 'Repetición de Gol',
                    ca: 'Repetició de Gol',
                    en: 'Goal Replay',
                  })}
              </h2>
              {clip && (
                <p className="text-xs text-zinc-400 truncate tabular-nums">
                  {clip.matchTitle} · {clip.minuteLabel} · {clip.scoreLabel} · {clip.durationSec}s
                </p>
              )}
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label={pickLang(lang, { es: 'Cerrar', ca: 'Tancar', en: 'Close' })}
            className="min-w-11 min-h-11 rounded-xl bg-white/[0.08] hover:bg-white/[0.16] text-zinc-300 hover:text-white flex items-center justify-center cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-3 sm:p-4 flex-1 overflow-y-auto flex flex-col items-center justify-center gap-3 bg-[#000000]">
          {loading && (
            <div className="w-full py-16 bg-[#000000] rounded-xl flex flex-col items-center gap-3 text-zinc-300 text-xs">
              <Loader2 className="w-6 h-6 animate-spin text-emerald-400" />
              <span>
                {pickLang(lang, {
                  es: 'Cargando repetición oficial MP4...',
                  ca: 'Carregant repetició oficial MP4...',
                  en: 'Loading official MP4 replay...',
                })}
              </span>
            </div>
          )}

          {!loading && error && (
            <div
              role="alert"
              className="w-full py-12 px-4 bg-[#000000] rounded-xl border border-white/10 text-center flex flex-col items-center gap-3"
            >
              <AlertTriangle className="w-6 h-6 text-amber-400" />
              <p className="text-sm font-semibold text-white max-w-md">{error}</p>
              <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                {SAFE_CLIP_ID_RE.test(clipId) && (
                  <button
                    type="button"
                    onClick={() => setFetchNonce((n) => n + 1)}
                    className="min-h-11 px-4 rounded-xl bg-white text-black hover:bg-zinc-200 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>{pickLang(lang, { es: 'Reintentar', ca: 'Reintentar', en: 'Retry' })}</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={onClose}
                  className="min-h-11 px-4 rounded-xl bg-[#000000] border border-white/20 text-white hover:bg-white/10 text-xs font-bold cursor-pointer"
                >
                  {pickLang(lang, { es: 'Volver al catálogo', ca: 'Tornar', en: 'Back' })}
                </button>
              </div>
            </div>
          )}

          {!loading && clip && (
            <>
              <div className="relative w-full flex justify-center bg-[#000000] rounded-xl overflow-hidden border border-white/[0.08]">
                {clipVideoState.status !== 'error' && (
                  <video
                    ref={clipVideoRef}
                    key={`${clip.id}-${clip.videoUrl}-${videoRetryNonce}`}
                    src={clip.videoUrl}
                    poster={clip.posterUrl}
                    controls
                    autoPlay
                    loop
                    playsInline
                    onLoadStart={() =>
                      setClipVideoState({ status: 'loading', label: 'Cargando vídeo MP4...' })
                    }
                    onWaiting={() => setClipVideoState({ status: 'buffering' })}
                    onStalled={() => setClipVideoState({ status: 'buffering' })}
                    onCanPlay={() => setClipVideoState({ status: 'playing' })}
                    onPlaying={() => setClipVideoState({ status: 'playing' })}
                    onError={(e) => {
                      const mediaCode = e.currentTarget.error?.code;
                      const mediaMsg = e.currentTarget.error?.message;
                      const isCrossOrigin =
                        typeof window !== 'undefined' &&
                        /^https?:\/\//i.test(clip.videoUrl) &&
                        !clip.videoUrl.startsWith(window.location.origin);
                      const classified = classifyHttpOrMediaFailure({
                        mediaErrorCode: mediaCode,
                        mediaErrorMessage: mediaMsg,
                        isCrossOrigin,
                      });
                      setClipVideoState({
                        status: 'error',
                        kind: classified.kind,
                        message:
                          classified.kind === 'network'
                            ? pickLang(lang, {
                                es: 'No se pudo cargar el archivo MP4 del gol.',
                                ca: 'No s’ha pogut carregar el vídeo MP4 del gol.',
                                en: 'Failed to load the goal MP4 video.',
                              })
                            : classified.message,
                        retryable: classified.retryable,
                      });
                    }}
                    className={`bg-[#000000] object-contain ${
                      clip.aspectRatio === '9:16'
                        ? 'aspect-[9/16] max-h-[54dvh] w-auto'
                        : 'aspect-video w-full max-h-[54dvh]'
                    }`}
                  />
                )}

                {(clipVideoState.status === 'loading' ||
                  clipVideoState.status === 'buffering') && (
                  <div
                    role="status"
                    className="pointer-events-none absolute top-3 left-1/2 -translate-x-1/2 px-3 py-1.5 rounded-full bg-[#000000] border border-white/20 text-[11px] font-semibold text-white inline-flex items-center gap-1.5"
                  >
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-emerald-400" />
                    <span>
                      {clipVideoState.status === 'loading'
                        ? clipVideoState.label
                        : 'Almacenando búfer...'}
                    </span>
                  </div>
                )}

                {clipVideoState.status === 'error' && (
                  <div
                    role="alert"
                    className="w-full min-h-[220px] bg-[#000000] flex flex-col items-center justify-center gap-3 p-6 text-center"
                  >
                    <AlertTriangle className="w-6 h-6 text-amber-400" />
                    <p className="text-xs font-semibold text-white max-w-sm">
                      {clipVideoState.message}
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        triggerHaptic('light');
                        setClipVideoState({ status: 'loading', label: 'Reintentando MP4...' });
                        setVideoRetryNonce((n) => n + 1);
                      }}
                      className="min-h-10 px-4 rounded-xl bg-white text-black hover:bg-zinc-200 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>Reintentar reproducción</span>
                    </button>
                  </div>
                )}
              </div>

              <div className="w-full flex flex-wrap items-center justify-between gap-2 pt-1">
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={handleDownload}
                    className="min-h-11 px-4 rounded-xl bg-white text-black hover:bg-zinc-200 text-xs font-extrabold inline-flex items-center gap-2 cursor-pointer"
                  >
                    <Download className="w-4 h-4" />
                    <span>Descargar MP4</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleSharePlatform('whatsapp')}
                    className="min-h-11 px-3.5 rounded-xl bg-[#25D366]/20 hover:bg-[#25D366]/35 border border-[#25D366]/45 text-[#25D366] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <MessageCircle className="w-4 h-4" />
                    <span>WhatsApp</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleSharePlatform('telegram')}
                    className="min-h-11 px-3.5 rounded-xl bg-[#0088cc]/20 hover:bg-[#0088cc]/35 border border-[#0088cc]/45 text-[#38BDF8] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Send className="w-4 h-4" />
                    <span>Telegram</span>
                  </button>
                  <button
                    type="button"
                    disabled={savingDrive}
                    onClick={() => void handleSaveToDrive()}
                    className="min-h-11 px-3.5 rounded-xl bg-emerald-500/20 hover:bg-emerald-500/35 disabled:opacity-60 border border-emerald-400/45 text-emerald-200 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    {savingDrive ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : savedDrive ? (
                      <Check className="w-4 h-4" />
                    ) : (
                      <CloudUpload className="w-4 h-4" />
                    )}
                    <span>{savedDrive ? 'En Mi Drive' : 'Guardar en Mi Drive'}</span>
                  </button>
                </div>

                <button
                  type="button"
                  onClick={handleCopyLink}
                  className="min-h-11 px-3.5 rounded-xl bg-white/[0.08] hover:bg-white/[0.15] border border-white/10 text-xs font-bold text-zinc-200 inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Link className="w-4 h-4" />
                  <span>{copied ? 'Enlace copiado' : 'Copiar /gol'}</span>
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
};
