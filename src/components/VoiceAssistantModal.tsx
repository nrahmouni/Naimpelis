import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Send } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import type {
  AppLanguage,
  CatalogMovie,
  SpanishTdtChannel,
  SportsMatch,
  WatchHistoryItem,
} from '../types';
import { pickLang } from '../utils/i18n';
import { triggerHaptic } from '../utils/haptics';
import { useGlobalEscape } from '../utils/useGlobalEscape';
import { useBackInterceptor } from '../lib/backInterceptor';
import { VoiceCandidateCards } from './voice/voiceCoreBundle';
import { VoiceHeaderBar, VoiceOrbAndThread } from './voice/VoiceChatPanel';
import { useVoiceAssistantEngine } from './voice/voiceCoreBundle';
import {
  getQuickVoiceChips,
  type VoiceAssistantAppAction,
  type VoiceCandidateItem,
} from './voice/voiceCoreBundle';
import { useSileroVadEngine } from './voice/useSileroVadEngine';
import { VivoraMiniAvatar } from './studio/VivoraAndVideo3DPanel';

export type { VoiceCandidateItem, VoiceAssistantAppAction };

interface VoiceAssistantModalProps {
  isOpen: boolean;
  onClose: () => void;
  lang: AppLanguage;
  userName: string;
  activeMediaTitle?: string;
  watchHistory?: WatchHistoryItem[];
  onPlayMovie: (movie: CatalogMovie, preferLang?: 'ES' | 'LAT' | 'VOSE' | 'EN') => void;
  onPlaySeries: (series: CatalogMovie, targetSeason?: number, targetEpisode?: number) => void;
  onPlayChannel: (channel: SpanishTdtChannel) => void;
  onPlayMatch: (match: SportsMatch) => void;
  onAppAction?: (action: VoiceAssistantAppAction) => void;
}

export const VoiceAssistantModal: React.FC<VoiceAssistantModalProps> = ({
  isOpen,
  onClose,
  lang,
  userName,
  activeMediaTitle = '',
  watchHistory = [],
  onPlayMovie,
  onPlaySeries,
  onPlayChannel,
  onPlayMatch,
  onAppAction,
}) => {
  useGlobalEscape(onClose, isOpen);
  useBackInterceptor(isOpen, 'voice-assistant-modal', onClose, {
    priority: 24,
    lockScroll: true,
  });

  const cleanName =
    (userName || '').trim() ||
    pickLang(lang, { es: 'amigo', ca: 'amic', en: 'friend', zh: '朋友' });

  const initialGreeting = useMemo(
    () =>
      pickLang(lang, {
        es: `Hola ${cleanName}. Pídeme cualquier peli, serie, canal, partido o háblame de lo que quieras.`,
        ca: `Hola ${cleanName}. Demana’m qualsevol pel·lícula, sèrie, canal, partit o parla’m del que vulguis.`,
        en: `Hi ${cleanName}. Ask me to play movies, series, live channels, matches, or chat with me about anything.`,
        zh: `你好 ${cleanName}。你可以让我播放电影、剧集、直播频道、足球比赛，或者和我聊任何话题。`,
      }),
    [lang, cleanName]
  );

  const engine = useVoiceAssistantEngine({
    isOpen,
    lang,
    cleanName,
    initialGreeting,
    activeMediaTitle,
    watchHistory,
    onClose,
    onPlayMovie,
    onPlaySeries,
    onPlayChannel,
    onPlayMatch,
    onAppAction,
  });

  const inputRef = useRef<HTMLInputElement>(null);
  const chatScrollRef = useRef<HTMLDivElement>(null);
  const pttHoldActiveRef = useRef(false);
  const pttStartedAtRef = useRef(0);
  const [pttActive, setPttActive] = useState(false);
  const [showVivoraAvatar, setShowVivoraAvatar] = useState(false);

  // Silero VAD (@ricky0123/vad-web) automatic speech detection & barge-in when Hands-Free is enabled
  const vad = useSileroVadEngine({
    enabled: Boolean(isOpen && engine.handsFree),
    onSpeechStart: () => {
      if (engine.isSpeaking) {
        engine.stopSpeechOutput();
      }
      if (!engine.isListening && !engine.isRecordingAudio && !engine.isThinking) {
        engine.startListening();
      }
    },
    onSpeechEnd: () => {
      if (engine.isRecordingAudio) {
        engine.stopRecordingAndSend();
      }
    },
  });

  // Unmute Barge-In: immediately cancel any active TTS or Live audio before listening
  const beginPushToTalk = useCallback(() => {
    if (pttHoldActiveRef.current) return;
    pttHoldActiveRef.current = true;
    pttStartedAtRef.current = Date.now();
    setPttActive(true);
    triggerHaptic('medium');
    engine.stopSpeechOutput();
    if (!engine.isListening && !engine.isRecordingAudio) {
      engine.startListening();
    }
  }, [engine]);

  const endPushToTalk = useCallback(() => {
    if (!pttHoldActiveRef.current) return;
    const heldMs = Date.now() - pttStartedAtRef.current;
    pttHoldActiveRef.current = false;
    setPttActive(false);
    // Only stop automatically if user held as Push-to-Talk (>240ms); short taps remain toggle
    if (heldMs >= 240) {
      if (engine.isRecordingAudio) {
        engine.stopRecordingAndSend();
      } else if (engine.isListening) {
        engine.stopListening();
      }
    }
  }, [engine]);

  // Global Spacebar Push-to-Talk + Unmute Barge-In while modal is open
  useEffect(() => {
    if (!isOpen) {
      pttHoldActiveRef.current = false;
      setPttActive(false);
      return;
    }
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.code !== 'Space' || e.repeat) return;
      const activeTag = (document.activeElement?.tagName || '').toLowerCase();
      if (activeTag === 'input' || activeTag === 'textarea' || activeTag === 'select') return;
      e.preventDefault();
      beginPushToTalk();
    };
    const handleKeyUp = (e: KeyboardEvent) => {
      if (e.code !== 'Space') return;
      if (!pttHoldActiveRef.current) return;
      e.preventDefault();
      endPushToTalk();
    };
    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
    };
  }, [beginPushToTalk, endPushToTalk, isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const prevOverflow = document.body.style.overflow;
    const prevTouchAction = document.body.style.touchAction;
    document.body.style.overflow = 'hidden';
    document.body.style.touchAction = 'none';
    return () => {
      document.body.style.overflow = prevOverflow;
      document.body.style.touchAction = prevTouchAction;
    };
  }, [isOpen]);

  useEffect(() => {
    if (chatScrollRef.current) {
      chatScrollRef.current.scrollTo({
        top: chatScrollRef.current.scrollHeight,
        behavior: 'smooth',
      });
    }
  }, [engine.messages.length]);

  const quickChips = useMemo(() => getQuickVoiceChips(lang), [lang]);

  if (!isOpen) return null;

  return (
    <AnimatePresence>
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        role="dialog"
        aria-modal="true"
        aria-labelledby="voice-assistant-title"
        onClick={onClose}
        className="fixed inset-0 z-[120] flex items-center justify-center p-2 sm:p-4 bg-black/80 overflow-hidden select-none"
      >
        <motion.div
          initial={{ y: 20, opacity: 0, scale: 0.98 }}
          animate={{ y: 0, opacity: 1, scale: 1 }}
          exit={{ y: 20, opacity: 0, scale: 0.98 }}
          transition={{ type: 'spring', stiffness: 320, damping: 28 }}
          className="relative w-full max-w-xl h-[86dvh] max-h-[720px] rounded-xl bg-[var(--bg-surface)]/95 border border-white/[0.1] shadow-[0_24px_80px_rgba(0,0,0,0.95)] flex flex-col overflow-hidden text-white overscroll-contain"
          onClick={(e) => e.stopPropagation()}
        >
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -top-24 left-1/2 -translate-x-1/2 w-80 h-44 rounded-full bg-gradient-to-b from-white/[0.08] via-white/[0.02] to-transparent blur-3xl"
          />

          <VoiceHeaderBar
            lang={lang}
            liveStatus={engine.liveStatus}
            isListening={engine.isListening}
            useLiveApi={engine.useLiveApi}
            handsFree={engine.handsFree}
            voiceMuted={engine.voiceMuted}
            canClearMessages={engine.messages.length > 1}
            onToggleLiveApi={() => {
              triggerHaptic('light');
              const next = !engine.useLiveApi;
              engine.setUseLiveApi(next);
              if (!next) {
                engine.stopGeminiLiveSession();
                engine.setIsListening(false);
              }
            }}
            onToggleHandsFree={() => {
              triggerHaptic('light');
              engine.setHandsFree((prev) => !prev);
            }}
            onToggleMute={() => {
              const next = !engine.voiceMuted;
              engine.setVoiceMuted(next);
              if (next) engine.stopSpeechOutput();
            }}
            onClearMessages={() => {
              engine.stopSpeechOutput();
              engine.setMessages([{ id: 'greeting-reset', role: 'assistant', text: initialGreeting }]);
              engine.setItems([]);
            }}
            onClose={onClose}
          />

          <div
            ref={chatScrollRef}
            className="relative z-10 flex-1 overflow-y-auto p-4 sm:p-5 space-y-4 no-scrollbar overscroll-contain"
          >
            <div className="flex items-center justify-between gap-2 pb-1 border-b border-white/[0.06]">
              <button
                type="button"
                onClick={() => setShowVivoraAvatar((v) => !v)}
                className="text-[11px] font-medium text-zinc-300 hover:text-white transition-colors cursor-pointer"
              >
                {showVivoraAvatar ? 'Ocultar Avatar Lip-Sync' : 'Activar Avatar Parlante (Vivora)'}
              </button>
              {showVivoraAvatar && (
                <span className="text-[10px] text-zinc-400">
                  {engine.isSpeaking ? 'Hablando' : vad.isSpeaking ? 'Escuchando' : 'Listo'}
                </span>
              )}
            </div>
            {showVivoraAvatar && (
              <div className="flex justify-center py-1">
                <VivoraMiniAvatar
                  isSpeaking={engine.isSpeaking}
                  audioLevel={vad.isSpeaking ? 0.55 : 0}
                  size={84}
                />
              </div>
            )}
            <VoiceOrbAndThread
              lang={lang}
              liveStatus={engine.liveStatus}
              isListening={engine.isListening}
              isRecordingAudio={engine.isRecordingAudio}
              isThinking={engine.isThinking}
              isSpeaking={engine.isSpeaking}
              interimText={
                engine.interimText ||
                (vad.active && vad.isSpeaking
                  ? pickLang(lang, {
                      es: 'Voz detectada (Silero VAD)…',
                      ca: 'Veu detectada (Silero VAD)…',
                      en: 'Speech detected (Silero VAD)…',
                      zh: '检测到语音 (Silero VAD)…',
                    })
                  : '')
              }
              messages={engine.messages}
              micNotice={engine.micNotice}
              pttActive={pttActive}
              onPttStart={beginPushToTalk}
              onPttEnd={endPushToTalk}
              onMicTap={() => {
                triggerHaptic('medium');
                // Unmute Barge-In: interrupt speech output immediately on mic tap
                if (engine.isSpeaking) {
                  engine.stopSpeechOutput();
                  engine.startListening();
                  return;
                }
                if (engine.isRecordingAudio) {
                  engine.stopRecordingAndSend();
                } else if (engine.isListening) {
                  engine.stopListening();
                } else {
                  engine.startListening();
                }
              }}
            />

            <VoiceCandidateCards
              lang={lang}
              items={engine.items}
              showQuickChips={engine.messages.length <= 2 && engine.items.length === 0}
              quickChips={quickChips}
              onTriggerCandidatePlay={engine.triggerCandidatePlay}
              onSelectQuickChip={(chip) => void engine.submitVoiceQuery(chip)}
            />
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              const clean = engine.inputText.trim();
              if (!clean || engine.isThinking) return;
              engine.stopSpeechOutput();
              engine.sendLiveOrQueryText(clean);
            }}
            className="relative z-10 p-3 bg-[var(--bg-obsidian)] border-t border-white/[0.08] flex items-center gap-2"
          >
            <input
              ref={inputRef}
              type="text"
              value={engine.inputText}
              onChange={(e) => engine.setInputText(e.target.value)}
              placeholder={pickLang(lang, {
                es: 'Escribe o mantén Espacio para hablar (Barge-In)...',
                ca: 'Escriu o mantén Espai per parlar...',
                en: 'Type or hold Spacebar for Push-to-Talk (Barge-In)...',
                zh: '输入或按住空格键对讲（支持随时打断）...',
              })}
              className="flex-1 min-h-11 px-4 rounded-full bg-white/[0.06] border border-white/[0.1] focus:border-white/35 text-xs sm:text-sm text-white placeholder:text-zinc-500 outline-none transition-colors"
            />
            <button
              type="submit"
              disabled={!engine.inputText.trim() || engine.isThinking}
              className="w-11 h-11 rounded-full rtv-cta-primary disabled:opacity-30 flex items-center justify-center shrink-0 transition-all cursor-pointer"
            >
              <Send className="w-4 h-4" />
            </button>
          </form>
        </motion.div>
      </motion.div>
    </AnimatePresence>
  );
};

