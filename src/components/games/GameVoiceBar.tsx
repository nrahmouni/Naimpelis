import React from 'react';
import { Loader2, Mic, MicOff, PhoneCall, PhoneOff, Volume2 } from 'lucide-react';
import type { GameVoiceChatState } from '../../hooks/useGameVoiceChat';
import type { AppLanguage } from '../../types';
import { pickLang } from '../../utils/i18n';
import { triggerHaptic } from '../../utils/haptics';

interface VoiceWaveBarsProps {
  active: boolean;
  level?: number;
  size?: 'sm' | 'md';
}

export const VoiceWaveBars: React.FC<VoiceWaveBarsProps> = ({
  active,
  level = 0,
  size = 'sm',
}) => {
  const heightCls = size === 'md' ? 'h-4' : 'h-3';
  const clamped = Math.max(0.15, Math.min(1, level * 4 || (active ? 0.65 : 0.2)));
  const scales = [0.65, 1, 0.75];

  return (
    <span className={`inline-flex items-end gap-[2px] ${heightCls}`} aria-hidden="true">
      {scales.map((factor, idx) => (
        <span
          key={idx}
          className={`w-[2.5px] rounded-full transition-all duration-150 ${
            active ? 'bg-emerald-300' : 'bg-zinc-400/60'
          }`}
          style={{
            height: active ? `${Math.round(Math.max(28, clamped * factor * 100))}%` : '30%',
          }}
        />
      ))}
    </span>
  );
};

interface GameVoiceBarProps {
  lang: AppLanguage;
  voice: GameVoiceChatState;
  compact?: boolean;
}

export const GameVoiceBar: React.FC<GameVoiceBarProps> = ({
  lang,
  voice,
  compact = false,
}) => {
  const activeSpeakers = voice.speakingUserIds.length;
  const peerCount = voice.voicePeers.length;

  return (
    <div
      className={`flex items-center justify-between gap-2 rounded-xl border border-white/10 bg-white/[0.04] ${
        compact ? 'px-2.5 py-1.5' : 'px-3 py-2'
      }`}
    >
      <div className="flex items-center gap-2 min-w-0">
        <VoiceWaveBars
          active={voice.isJoined && !voice.isMuted && (voice.localAudioLevel > 0.05 || activeSpeakers > 0)}
          level={voice.localAudioLevel}
          size={compact ? 'sm' : 'md'}
        />
        <span className="text-xs font-semibold text-zinc-200 truncate">
          {voice.isJoined
            ? pickLang(lang, {
                es: `Voz activa (${Math.max(1, peerCount)})`,
                ca: `Veu activa (${Math.max(1, peerCount)})`,
                en: `Voice live (${Math.max(1, peerCount)})`,
              })
            : pickLang(lang, {
                es: peerCount > 0 ? `Voz en sala (${peerCount})` : 'Chat de voz de sala',
                ca: peerCount > 0 ? `Veu a la sala (${peerCount})` : 'Xat de veu de sala',
                en: peerCount > 0 ? `Room voice (${peerCount})` : 'Room voice chat',
              })}
        </span>
      </div>

      <div className="flex items-center gap-1.5 shrink-0">
        {voice.audioPlaybackBlocked && voice.isJoined && (
          <button
            type="button"
            onClick={() => voice.resumeRemoteAudio()}
            className="min-h-7 px-2 rounded-lg bg-amber-500/20 border border-amber-400/40 text-amber-200 text-[11px] font-bold flex items-center gap-1 cursor-pointer"
          >
            <Volume2 className="w-3 h-3" />
            <span>{pickLang(lang, { es: 'Activar audio', ca: 'Activar àudio', en: 'Unmute audio' })}</span>
          </button>
        )}

        {voice.isJoined ? (
          <>
            <button
              type="button"
              onClick={() => {
                triggerHaptic('light');
                voice.toggleMute();
              }}
              aria-pressed={voice.isMuted}
              className={`min-h-7 px-2.5 rounded-lg border text-[11px] font-bold flex items-center gap-1 cursor-pointer ${
                voice.isMuted
                  ? 'bg-rose-500/20 border-rose-400/45 text-rose-200'
                  : 'bg-emerald-500/20 border-emerald-400/45 text-emerald-200'
              }`}
            >
              {voice.isMuted ? <MicOff className="w-3.5 h-3.5" /> : <Mic className="w-3.5 h-3.5" />}
              {!compact && (
                <span>
                  {voice.isMuted
                    ? pickLang(lang, { es: 'Silenc.', ca: 'Silenc.', en: 'Muted' })
                    : pickLang(lang, { es: 'Micro', ca: 'Micro', en: 'Mic' })}
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={() => {
                triggerHaptic('medium');
                voice.leaveVoice();
              }}
              aria-label={pickLang(lang, { es: 'Salir de voz', ca: 'Sortir de veu', en: 'Leave voice' })}
              className="min-h-7 px-2 rounded-lg bg-rose-500/20 hover:bg-rose-500/35 border border-rose-400/45 text-rose-200 flex items-center cursor-pointer"
            >
              <PhoneOff className="w-3.5 h-3.5" />
            </button>
          </>
        ) : (
          <button
            type="button"
            disabled={voice.status === 'requesting'}
            onClick={() => {
              triggerHaptic('medium');
              void voice.joinVoice();
            }}
            className="min-h-7 px-2.5 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-400/45 text-emerald-200 text-[11px] font-bold flex items-center gap-1 cursor-pointer disabled:opacity-60"
          >
            {voice.status === 'requesting' ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <PhoneCall className="w-3.5 h-3.5" />
            )}
            <span>
              {pickLang(lang, {
                es: peerCount > 0 ? 'Unirse' : 'Conectar voz',
                ca: peerCount > 0 ? 'Unir-se' : 'Connectar veu',
                en: peerCount > 0 ? 'Join' : 'Join voice',
              })}
            </span>
          </button>
        )}
      </div>
    </div>
  );
};
