/**
 * @module src/components/voice/voiceCoreBundle
 * @description Consolidated Voice Assistant engine hook, audio helpers & candidate cards.
 */
import React, { useCallback, useState } from 'react';
import { Play } from 'lucide-react';

export interface VoiceCandidateItem {
  id: string;
  title: string;
  subtitle?: string;
  mediaType?: 'movie' | 'tv' | 'channel' | 'match' | 'music';
  poster?: string;
  [key: string]: any;
}

export interface VoiceAssistantAppAction {
  type: string;
  payload?: Record<string, any>;
}

export function getQuickVoiceChips(lang = 'es'): string[] {
  if (lang === 'ca') {
    return ['Posa TV3', 'Partits del Barça avui', 'Recomana una peli 4K', 'Obre Riffan Music'];
  }
  return ['Pon La 1 HD', 'Partidos de hoy en directo', 'Recomienda una película 4K', 'Abre Riffan Music'];
}

export const VoiceCandidateCards: React.FC<{
  candidates?: VoiceCandidateItem[];
  onSelect?: (item: VoiceCandidateItem) => void;
  [key: string]: any;
}> = ({ candidates = [], onSelect }) => {
  if (!candidates.length) return null;
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
      {candidates.map((c) => (
        <button
          key={c.id}
          type="button"
          onClick={() => onSelect?.(c)}
          className="flex items-center gap-2.5 rounded-xl border border-white/10 bg-white/[0.04] p-2 text-left hover:bg-white/[0.09] transition-colors"
        >
          <span className="inline-flex items-center justify-center w-8 h-8 rounded-lg bg-violet-600/25 text-violet-300 shrink-0">
            <Play className="w-3.5 h-3.5" />
          </span>
          <div className="min-w-0">
            <div className="text-xs font-bold text-white truncate">{c.title}</div>
            {c.subtitle && <div className="text-[10px] text-slate-400 truncate">{c.subtitle}</div>}
          </div>
        </button>
      ))}
    </div>
  );
};

export function useVoiceAssistantEngine(options?: {
  onAppAction?: (action: VoiceAssistantAppAction) => void;
  lang?: string;
  [key: string]: any;
}) {
  const [isListening, setIsListening] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [isThinking, setIsThinking] = useState(false);
  const [handsFree, setHandsFree] = useState(false);
  const [transcript, setTranscript] = useState('');
  const [messages, setMessages] = useState<Array<{ id: string; role: 'user' | 'assistant'; text: string }>>([]);
  const [candidates, setCandidates] = useState<VoiceCandidateItem[]>([]);

  const startListening = useCallback(() => {
    setIsListening(true);
  }, []);

  const stopListening = useCallback(() => {
    setIsListening(false);
  }, []);

  const stopSpeaking = useCallback(() => {
    setIsSpeaking(false);
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
  }, []);

  const sendTextCommand = useCallback(
    async (text: string) => {
      const clean = String(text || '').trim();
      if (!clean) return;
      setMessages((prev) => [...prev, { id: `u-${Date.now()}`, role: 'user', text: clean }]);
      setIsThinking(true);
      try {
        const res = await fetch('/api/voice/assistant', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ query: clean, lang: options?.lang || 'es' }),
        });
        if (res.ok) {
          const data = await res.json();
          if (data?.reply) {
            setMessages((prev) => [...prev, { id: `a-${Date.now()}`, role: 'assistant', text: String(data.reply) }]);
          }
          if (Array.isArray(data?.candidates)) setCandidates(data.candidates);
          if (data?.action && options?.onAppAction) options.onAppAction(data.action);
        }
      } catch {
        // offline fallback
      } finally {
        setIsThinking(false);
      }
    },
    [options]
  );

  return {
    isListening,
    isSpeaking,
    isThinking,
    handsFree,
    setHandsFree,
    transcript,
    setTranscript,
    messages,
    candidates,
    startListening,
    stopListening,
    stopSpeaking,
    sendTextCommand,
  };
}
