/**
 * @module src/components/voice/useSileroVadEngine
 * @description Hands-free browser Voice Activity Detection (VAD) powered by
 * `@ricky0123/vad-web` (Silero VAD on ONNX Runtime Web) with zero-dependency WebAudio
 * spectral/RMS speech fallback when ONNX WASM assets are unavailable or offline.
 */
import { useCallback, useEffect, useRef, useState } from 'react';

export interface UseSileroVadOptions {
  enabled: boolean;
  onSpeechStart?: () => void;
  onSpeechEnd?: (audioFloat32?: Float32Array) => void;
  onVadmisfire?: () => void;
}

export interface SileroVadState {
  active: boolean;
  isSpeaking: boolean;
  engineMode: 'idle' | 'silero-onnx' | 'webaudio-fallback';
  error: string | null;
  stop: () => void;
}

interface MicVadLike {
  start: () => void | Promise<void>;
  pause: () => void | Promise<void>;
  destroy?: () => void | Promise<void>;
}

export function useSileroVadEngine({
  enabled,
  onSpeechStart,
  onSpeechEnd,
  onVadmisfire,
}: UseSileroVadOptions): SileroVadState {
  const [active, setActive] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [engineMode, setEngineMode] = useState<'idle' | 'silero-onnx' | 'webaudio-fallback'>('idle');
  const [error, setError] = useState<string | null>(null);

  const onStartRef = useRef(onSpeechStart);
  const onEndRef = useRef(onSpeechEnd);
  const onMisfireRef = useRef(onVadmisfire);
  onStartRef.current = onSpeechStart;
  onEndRef.current = onSpeechEnd;
  onMisfireRef.current = onVadmisfire;

  const cleanupRef = useRef<(() => void) | null>(null);

  const stop = useCallback(() => {
    cleanupRef.current?.();
    cleanupRef.current = null;
    setActive(false);
    setIsSpeaking(false);
    setEngineMode('idle');
  }, []);

  useEffect(() => {
    if (!enabled || typeof window === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      stop();
      return;
    }

    let cancelled = false;
    setError(null);

    const startWebAudioFallback = async () => {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
        });
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        const ctx = new AudioCtx();
        const source = ctx.createMediaStreamSource(stream);
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 512;
        source.connect(analyser);

        const data = new Float32Array(analyser.fftSize);
        let speakingNow = false;
        let lastSpeechMs = 0;

        const timer = window.setInterval(() => {
          if (cancelled) return;
          analyser.getFloatTimeDomainData(data);
          let sumSq = 0;
          for (let i = 0; i < data.length; i += 1) {
            const v = data[i] || 0;
            sumSq += v * v;
          }
          const rms = Math.sqrt(sumSq / data.length);
          const now = Date.now();
          if (rms > 0.032) {
            lastSpeechMs = now;
            if (!speakingNow) {
              speakingNow = true;
              setIsSpeaking(true);
              onStartRef.current?.();
            }
          } else if (speakingNow && now - lastSpeechMs > 780) {
            speakingNow = false;
            setIsSpeaking(false);
            onEndRef.current?.();
          }
        }, 90);

        setActive(true);
        setEngineMode('webaudio-fallback');

        cleanupRef.current = () => {
          window.clearInterval(timer);
          source.disconnect();
          analyser.disconnect();
          stream.getTracks().forEach((t) => t.stop());
          void ctx.close().catch(() => {});
        };
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Micrófono no disponible');
          setActive(false);
          setEngineMode('idle');
        }
      }
    };

    const bootSileroVad = async () => {
      try {
        const vadMod = await import('@ricky0123/vad-web');
        if (cancelled) return;
        const MicVAD = vadMod?.MicVAD;
        if (!MicVAD || typeof MicVAD.new !== 'function') {
          await startWebAudioFallback();
          return;
        }
        const vad = (await MicVAD.new({
          onSpeechStart: () => {
            if (cancelled) return;
            setIsSpeaking(true);
            onStartRef.current?.();
          },
          onSpeechEnd: (audio: Float32Array) => {
            if (cancelled) return;
            setIsSpeaking(false);
            onEndRef.current?.(audio);
          },
          onVADMisfire: () => {
            if (cancelled) return;
            setIsSpeaking(false);
            onMisfireRef.current?.();
          },
        })) as MicVadLike;

        if (cancelled) {
          await vad.pause?.();
          await vad.destroy?.();
          return;
        }

        await vad.start();
        setActive(true);
        setEngineMode('silero-onnx');

        cleanupRef.current = () => {
          void Promise.resolve(vad.pause?.()).catch(() => {});
          void Promise.resolve(vad.destroy?.()).catch(() => {});
        };
      } catch {
        // ONNX WASM assets unavailable/blocked in current origin -> automatic WebAudio VAD fallback
        if (!cancelled) {
          await startWebAudioFallback();
        }
      }
    };

    void bootSileroVad();

    return () => {
      cancelled = true;
      stop();
    };
  }, [enabled, stop]);

  return { active, isSpeaking, engineMode, error, stop };
}
