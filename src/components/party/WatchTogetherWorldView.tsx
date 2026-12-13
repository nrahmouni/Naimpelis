import React, { useState } from 'react';
import { ArrowRight, Plus, Users } from 'lucide-react';
import type { AppLanguage } from '../../types';
import { pickLang } from '../../utils/i18n';
import { triggerHaptic } from '../../utils/haptics';

interface WatchTogetherWorldViewProps {
  lang: AppLanguage;
  sessionMode: 'solo' | 'party';
  roomId: string;
  participantsCount: number;
  onCreateRoom: () => void;
  onJoinRoomCode: (code: string) => void;
  renderActivePartySidebar: () => React.ReactNode;
}

export const WatchTogetherWorldView: React.FC<WatchTogetherWorldViewProps> = ({
  lang,
  sessionMode,
  roomId,
  participantsCount,
  onCreateRoom,
  onJoinRoomCode,
  renderActivePartySidebar,
}) => {
  const [joinCode, setJoinCode] = useState('');
  const [joinError, setJoinError] = useState<string | null>(null);

  if (sessionMode === 'party') {
    return (
      <div className="flex-1 min-h-0 flex flex-col">
        {renderActivePartySidebar()}
      </div>
    );
  }

  const handleSubmitJoin = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = joinCode.trim().toLowerCase().replace(/[^a-z0-9-_]/g, '');
    if (cleaned.length < 2) {
      setJoinError(
        pickLang(lang, {
          es: 'Introduce un código de sala válido (mínimo 2 caracteres).',
          ca: 'Introdueix un codi de sala vàlid (mínim 2 caràcters).',
          en: 'Enter a valid room code (at least 2 characters).',
        })
      );
      return;
    }
    setJoinError(null);
    triggerHaptic('medium');
    onJoinRoomCode(cleaned);
  };

  return (
    <div className="w-full max-w-2xl mx-auto py-6 sm:py-10 px-4 space-y-6">
      <div className="rounded-2xl bg-[#11121A] border border-white/[0.08] p-6 sm:p-8 space-y-6">
        <div className="flex items-start gap-4">
          <div className="w-12 h-12 rounded-2xl bg-[#9146FF]/18 border border-[#9146FF]/35 flex items-center justify-center text-[#C4B5FD] shrink-0">
            <Users className="w-6 h-6" aria-hidden="true" />
          </div>
          <div className="space-y-1.5">
            <h2 className="font-display text-xl sm:text-2xl font-bold text-white tracking-tight">
              {pickLang(lang, {
                es: 'Ver en compañía',
                ca: 'Veure en companyia',
                en: 'Watch together',
              })}
            </h2>
            <p className="text-sm text-[#C2C6D4] leading-relaxed">
              {pickLang(lang, {
                es: 'Crea una sala privada para ver películas, TV o partidos sincronizados con amigos, o únete a una existente con su código.',
                ca: 'Crea una sala privada per veure pel·lícules, TV o partits sincronitzats amb amics, o uneix-te amb un codi.',
                en: 'Create a private room to watch movies, live TV, or matches in sync with friends, or join an existing room with its code.',
              })}
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
          <div className="rounded-xl bg-white/[0.03] border border-white/[0.07] p-4 flex flex-col justify-between gap-4">
            <div className="space-y-1">
              <h3 className="text-base font-bold text-white">
                {pickLang(lang, { es: 'Nueva sala', ca: 'Nova sala', en: 'New room' })}
              </h3>
              <p className="text-[13px] text-[#C2C6D4] leading-relaxed">
                {pickLang(lang, {
                  es: 'Obtén un enlace para compartir y sincroniza la reproducción y el chat al instante.',
                  ca: 'Obtén un enllaç per compartir i sincronitza la reproducció i el xat.',
                  en: 'Get a shareable link and sync playback and chat instantly.',
                })}
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                triggerHaptic('success');
                onCreateRoom();
              }}
              className="w-full min-h-11 px-4 rounded-xl bg-white hover:bg-zinc-200 text-zinc-950 text-sm font-bold inline-flex items-center justify-center gap-2 cursor-pointer active:scale-[0.98] transition-all"
            >
              <Plus className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>{pickLang(lang, { es: 'Crear sala', ca: 'Crear sala', en: 'Create room' })}</span>
            </button>
          </div>

          <form
            onSubmit={handleSubmitJoin}
            className="rounded-xl bg-white/[0.03] border border-white/[0.07] p-4 flex flex-col justify-between gap-3"
          >
            <div className="space-y-2">
              <label htmlFor="rtv-join-room-code" className="block text-base font-bold text-white">
                {pickLang(lang, { es: 'Unirme con código', ca: 'Unir-me amb codi', en: 'Join with code' })}
              </label>
              <input
                id="rtv-join-room-code"
                type="text"
                value={joinCode}
                onChange={(e) => {
                  setJoinCode(e.target.value);
                  if (joinError) setJoinError(null);
                }}
                placeholder={pickLang(lang, { es: 'Ej. cine-noche', ca: 'Ex. cinema-nit', en: 'e.g. movie-night' })}
                className="w-full min-h-11 px-3.5 rounded-xl bg-[#0A0B10] border border-white/15 text-sm text-white placeholder:text-[#A1A6B8] focus-visible:outline-2 focus-visible:outline-[#C4B5FD]"
              />
              {joinError && <p className="text-[13px] text-[#F87171]">{joinError}</p>}
            </div>
            <button
              type="submit"
              className="w-full min-h-11 px-4 rounded-xl bg-white/12 hover:bg-white/20 border border-white/15 text-sm font-semibold text-white inline-flex items-center justify-center gap-2 cursor-pointer active:scale-[0.98] transition-all"
            >
              <span>{pickLang(lang, { es: 'Entrar a la sala', ca: 'Entrar a la sala', en: 'Join room' })}</span>
              <ArrowRight className="w-4 h-4 shrink-0" aria-hidden="true" />
            </button>
          </form>
        </div>

        {roomId && participantsCount > 1 && (
          <p className="text-[13px] text-[#C2C6D4]">
            {pickLang(lang, {
              es: `Sala reciente: ${roomId.toUpperCase()} · ${participantsCount} participantes`,
              ca: `Sala recent: ${roomId.toUpperCase()} · ${participantsCount} participants`,
              en: `Recent room: ${roomId.toUpperCase()} · ${participantsCount} participants`,
            })}
          </p>
        )}
      </div>
    </div>
  );
};
