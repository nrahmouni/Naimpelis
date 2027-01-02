/**
 * @module hooks/useVoiceSearch
 * @description MEJORA 69 — Búsqueda por voz con Web Speech API (SpeechRecognition).
 * Envolvente segura: detecta soporte del navegador, gestiona permisos de micrófono,
 * emisores de eventos (interim/final/error) y limpieza al desmontar. No lanza
 * excepciones si la API no existe (iOS Safari parcial, Firefox, TV): el caller
 * decide ocultar el botón del micrófono con `supported`.
 */

import { useCallback, useEffect, useRef, useState } from 'react';

export type VoiceSearchState = 'idle' | 'listening' | 'processing' | 'error';

export interface UseVoiceSearchOptions {
  /** Idioma BCP-47 del reconocedor (p. ej. 'es-ES', 'en-US'). Default 'es-ES'. */
  lang?: string;
  /** Llamado cuando el recognition produce un resultado final. */
  onResult: (transcript: string) => void;
  /** Continuo (varias frases) vs una sola. Default false (una frase). */
  continuous?: boolean;
}

export interface UseVoiceSearchResult {
  supported: boolean;
  state: VoiceSearchState;
  /** Texto interim (parcial) mientras se habla. */
  interimTranscript: string;
  /** Último transcript final capturado. */
  finalTranscript: string;
  /** Clave estable del error (`not-allowed`, `network`, ...) para que el caller traduzca. Null si no hay error. */
  errorCode: string | null;
  /** Inicia la escucha. No-op si ya se está escuchando o no hay soporte. */
  start: () => void;
  /** Detiene la escucha activa (espera el resultado final pendiente). */
  stop: () => void;
  /** Corta la escucha de inmediato sin esperar resultado (al cerrar el modal). */
  abort: () => void;
  /** Alterna start/stop. */
  toggle: () => void;
}

interface SpeechRecognitionAlternativeLike {
  transcript: string;
  confidence: number;
}
interface SpeechRecognitionResultLike {
  readonly length: number;
  item(index: number): SpeechRecognitionAlternativeLike;
  readonly isFinal: boolean;
}
interface SpeechRecognitionEventLike extends Event {
  resultIndex: number;
  results: {
    readonly length: number;
    [index: number]: SpeechRecognitionResultLike;
  };
}
interface SpeechRecognitionErrorEventLike extends Event {
  error: string;
  message?: string;
}
interface SpeechRecognitionLike extends EventTarget {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  start(): void;
  stop(): void;
  abort(): void;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: SpeechRecognitionErrorEventLike) => void) | null;
  onend: (() => void) | null;
  onstart: (() => void) | null;
}
type SpeechRecognitionCtor = new () => SpeechRecognitionLike;

function getSpeechRecognitionCtor(): SpeechRecognitionCtor | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as Record<string, unknown>;
  const ctor = (w.SpeechRecognition || w.webkitSpeechRecognition) as SpeechRecognitionCtor | undefined;
  return typeof ctor === 'function' ? ctor : null;
}


export function useVoiceSearch(options: UseVoiceSearchOptions): UseVoiceSearchResult {
  const { lang = 'es-ES', onResult, continuous = false } = options;
  const [supported] = useState<boolean>(() => getSpeechRecognitionCtor() !== null);
  const [state, setState] = useState<VoiceSearchState>('idle');
  const [interimTranscript, setInterimTranscript] = useState('');
  const [finalTranscript, setFinalTranscript] = useState('');
  const [errorCode, setErrorCode] = useState<string | null>(null);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const onResultRef = useRef(onResult);
  onResultRef.current = onResult;

  const stop = useCallback(() => {
    const rec = recognitionRef.current;
    if (!rec) return;
    try {
      rec.stop();
    } catch {
      // ignore double-stop
    }
    setState((prev) => (prev === 'listening' ? 'processing' : prev));
  }, []);

  const abort = useCallback(() => {
    const rec = recognitionRef.current;
    if (!rec) return;
    try {
      rec.abort();
    } catch {
      // ignore
    }
    recognitionRef.current = null;
    setState('idle');
    setInterimTranscript('');
  }, []);

  const start = useCallback(() => {
    if (!supported) return;
    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) return;
    // Limpia una sesión anterior colgada antes de abrir una nueva.
    if (recognitionRef.current) {
      try {
        recognitionRef.current.abort();
      } catch {
        // ignore
      }
      recognitionRef.current = null;
    }
    setErrorCode(null);
    setInterimTranscript('');
    try {
      const rec = new Ctor();
      rec.lang = lang;
      rec.continuous = continuous;
      rec.interimResults = true;
      rec.maxAlternatives = 1;
      rec.onstart = () => {
        setState('listening');
      };
      rec.onresult = (event) => {
        let interim = '';
        let final = '';
        for (let i = event.resultIndex; i < event.results.length; i++) {
          const result = event.results[i];
          const transcript = result.item(0)?.transcript ?? '';
          if (result.isFinal) final += transcript;
          else interim += transcript;
        }
        if (interim) setInterimTranscript(interim);
        if (final.trim()) {
          const clean = final.trim();
          setFinalTranscript(clean);
          setInterimTranscript('');
          setState('processing');
          onResultRef.current(clean);
        }
      };
      rec.onerror = (event) => {
        const key = String(event?.error || '');
        if (key === 'aborted') {
          setState('idle');
          return;
        }
        // El caller traduce la clave con su i18n (fix reviewer #4).
        setErrorCode(key || 'unknown');
        setState('error');
      };
      rec.onend = () => {
        setState((prev) => (prev === 'error' ? prev : 'idle'));
        recognitionRef.current = null;
      };
      recognitionRef.current = rec;
      rec.start();
    } catch {
      setErrorCode('start-failed');
      setState('error');
    }
  }, [supported, lang, continuous]);

  const toggle = useCallback(() => {
    if (state === 'listening') stop();
    else start();
  }, [state, start, stop]);

  useEffect(() => {
    return () => {
      const rec = recognitionRef.current;
      if (!rec) return;
      try {
        rec.abort();
      } catch {
        // ignore
      }
      recognitionRef.current = null;
    };
  }, []);

  return { supported, state, interimTranscript, finalTranscript, errorCode, start, stop, abort, toggle };
}

export default useVoiceSearch;