import React, { useRef, useEffect, useState } from 'react';
import type Hls from 'hls.js';
import { Volume2, VolumeX, ArrowLeftRight, X, Maximize2 } from 'lucide-react';
import type { SecondaryStreamState } from '../../types';
import { triggerHaptic } from '../../utils/haptics';
import { manifestTimeoutMs } from '../../../shared/liveManifestTiming';
import { loadHlsModule, supportsMseQuick } from '../../core/cine/hlsLoader';

const MAX_MINI_HLS_RECOVERIES = 2;

interface FloatingMiniPlayerProps {
  stream: SecondaryStreamState | null;
  onClose: () => void;
  onSwapWithMain?: (stream: SecondaryStreamState) => void;
  mainHasAudio?: boolean;
  onToggleAudioFocus?: () => void;
}

export const FloatingMiniPlayer: React.FC<FloatingMiniPlayerProps> = ({
  stream,
  onClose,
  onSwapWithMain,
  mainHasAudio = true,
  onToggleAudioFocus,
}) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const hlsRef = useRef<Hls | null>(null);
  const recoveryCountRef = useRef<number>(0);
  const [isAudioActive, setIsAudioActive] = useState(false);
  const [position, setPosition] = useState<'bottom-right' | 'bottom-left' | 'top-right'>('bottom-right');

  useEffect(() => {
    if (!stream || !videoRef.current) return;
    const video = videoRef.current;
    recoveryCountRef.current = 0;
    let cancelled = false;

    const needsHlsJs =
      (stream.mode === 'hls' || stream.url.includes('.m3u8')) &&
      supportsMseQuick() &&
      !video.canPlayType('application/vnd.apple.mpegurl');

    const init = async () => {
      if (needsHlsJs) {
        try {
          const HlsCtor = await loadHlsModule();
          if (cancelled) return;
          if (HlsCtor.isSupported()) {
            if (hlsRef.current) {
              hlsRef.current.destroy();
              hlsRef.current = null;
            }
            const isDvb = /[?&]dvb=1|\/dvb\//i.test(stream.url);
            const manifestMs = manifestTimeoutMs(stream.url, true, isDvb);
            const manifestRetry = { maxNumRetry: 1, retryDelayMs: 250, maxRetryDelayMs: 2000 };
            const manifestPolicy = {
              default: {
                maxTimeToFirstByteMs: manifestMs,
                maxLoadTimeMs: manifestMs,
                timeoutRetry: { ...manifestRetry },
                errorRetry: { ...manifestRetry },
              },
            };
            const hls = new HlsCtor({
              enableWorker: true,
              lowLatencyMode: false,
              maxLiveSyncPlaybackRate: 1,
              maxBufferLength: 24,
              maxMaxBufferLength: 48,
              backBufferLength: 30,
              manifestLoadPolicy: manifestPolicy,
              playlistLoadPolicy: manifestPolicy,
              fragLoadPolicy: {
                default: {
                  maxTimeToFirstByteMs: Math.max(8000, manifestMs),
                  maxLoadTimeMs: Math.max(12000, manifestMs + 2000),
                  timeoutRetry: { maxNumRetry: 2, retryDelayMs: 250, maxRetryDelayMs: 2000 },
                  errorRetry: { maxNumRetry: 2, retryDelayMs: 250, maxRetryDelayMs: 2000 },
                },
              },
            });
            hls.loadSource(stream.url);
            hls.attachMedia(video);
            hls.on(HlsCtor.Events.MANIFEST_PARSED, () => {
              if (!cancelled) void video.play().catch(() => {});
            });
            hls.on(HlsCtor.Events.ERROR, (_event, data) => {
              if (cancelled || !data.fatal) return;
              if (recoveryCountRef.current < MAX_MINI_HLS_RECOVERIES) {
                recoveryCountRef.current += 1;
                if (data.type === HlsCtor.ErrorTypes.NETWORK_ERROR) {
                  hls.startLoad();
                  return;
                }
                if (data.type === HlsCtor.ErrorTypes.MEDIA_ERROR) {
                  hls.recoverMediaError();
                  return;
                }
              }
              hls.destroy();
              if (hlsRef.current === hls) hlsRef.current = null;
            });
            hlsRef.current = hls;
            return;
          }
        } catch {
          if (cancelled) return;
        }
      }
      if (cancelled) return;
      video.src = stream.url;
      void video.play().catch(() => {});
    };

    void init();

    return () => {
      cancelled = true;
      if (hlsRef.current) {
        hlsRef.current.destroy();
        hlsRef.current = null;
      }
      video.pause();
      video.removeAttribute('src');
      video.load();
    };
  }, [stream?.url, stream?.mode]);

  if (!stream) return null;

  const posClass =
    position === 'bottom-right'
      ? 'bottom-[calc(5rem+env(safe-area-inset-bottom))] sm:bottom-6 right-3 sm:right-6'
      : position === 'bottom-left'
      ? 'bottom-[calc(5rem+env(safe-area-inset-bottom))] sm:bottom-6 left-3 sm:left-6'
      : 'top-16 right-3 sm:right-6';

  return (
    <div
      aria-label="Reproductor secundario flotante"
      className={`rtv-liquid-surface rtv-liquid-capsule fixed ${posClass} z-[170] w-60 sm:w-72 aspect-video rounded-2xl border border-white/[0.18] shadow-[0_24px_64px_rgba(0,0,0,0.92)] overflow-hidden group select-none transition-all duration-200 animate-scale-in`}
    >
      <video
        ref={videoRef}
        playsInline
        autoPlay
        muted={!isAudioActive}
        className="w-full h-full object-cover"
      />

      {/* Title overlay */}
      <div className="absolute top-0 inset-x-0 p-1.5 bg-gradient-to-b from-black/80 via-black/40 to-transparent flex items-center justify-between pointer-events-none opacity-100 [@media(hover:hover)]:opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 transition-opacity">
        <span className="text-[10px] font-bold text-white truncate max-w-[70%]">
          {stream.title}
        </span>
        <button
          type="button"
          onClick={() => {
            triggerHaptic('light');
            onClose();
          }}
          className="pointer-events-auto min-w-9 min-h-9 rounded-full bg-black/55 backdrop-blur-xl border border-white/[0.15] hover:bg-white/20 flex items-center justify-center text-zinc-200 hover:text-white cursor-pointer active:scale-90 transition-all"
          title="Cerrar segunda pantalla"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Quick controls bar */}
      <div className="absolute bottom-0 inset-x-0 p-1.5 bg-gradient-to-t from-black/85 via-black/50 to-transparent flex items-center justify-between opacity-100 [@media(hover:hover)]:opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 transition-opacity">
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => {
              triggerHaptic('medium');
              setIsAudioActive(!isAudioActive);
              if (onToggleAudioFocus) onToggleAudioFocus();
            }}
            className={`min-h-9 px-2.5 py-0.5 rounded-full backdrop-blur-xl font-mono text-[9px] font-bold border flex items-center gap-1 cursor-pointer active:scale-90 transition-all ${
              isAudioActive
                ? 'bg-emerald-500/35 border-emerald-400 text-emerald-100'
                : 'bg-black/60 border-white/20 text-zinc-200'
            }`}
          >
            {isAudioActive ? <Volume2 className="w-3 h-3" /> : <VolumeX className="w-3 h-3" />}
            <span>{isAudioActive ? 'AUDIO ON' : 'MUTED'}</span>
          </button>
        </div>

        <div className="flex items-center gap-1">
          {onSwapWithMain && (
            <button
              type="button"
              onClick={() => {
                triggerHaptic('light');
                onSwapWithMain(stream);
              }}
              className="min-w-9 min-h-9 grid place-items-center rounded-full bg-black/55 backdrop-blur-xl border border-white/[0.15] hover:bg-white/20 text-white cursor-pointer active:scale-90 transition-all"
              title="Intercambiar con reproductor principal"
            >
              <ArrowLeftRight className="w-3.5 h-3.5" />
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              setPosition((p) =>
                p === 'bottom-right' ? 'top-right' : p === 'top-right' ? 'bottom-left' : 'bottom-right'
              );
            }}
            className="min-w-10 min-h-10 grid place-items-center rounded-md bg-white/10 hover:bg-white/20 text-white cursor-pointer"
            title="Mover posición"
          >
            <Maximize2 className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
};
