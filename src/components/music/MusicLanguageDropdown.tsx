import React from 'react';
import { Globe } from 'lucide-react';
import { useMusicStore } from '../../store/useMusicStore';

const MUSIC_MARKET_LANGS = [
  { id: 'es', label: 'ES' },
  { id: 'en', label: 'EN' },
  { id: 'fr', label: 'FR' },
  { id: 'ar', label: 'AR' },
];

export const MusicLanguageDropdown: React.FC = () => {
  const musicLang = useMusicStore((s) => s.musicLang);
  const setMusicLang = useMusicStore((s) => s.setMusicLang);

  return (
    <div className="inline-flex items-center gap-1 px-1.5 h-7 rounded-full bg-white/[0.06] border border-white/10">
      <Globe className="w-3 h-3 text-[#60A5FA] ml-1" />
      <select
        aria-label="Idioma musical"
        value={musicLang}
        onChange={(e) => setMusicLang(e.target.value)}
        className="bg-transparent text-[11px] font-bold text-zinc-200 focus:outline-none cursor-pointer pr-1"
      >
        {MUSIC_MARKET_LANGS.map((opt) => (
          <option key={opt.id} value={opt.id} className="bg-[#12131C] text-white">
            {opt.label}
          </option>
        ))}
      </select>
    </div>
  );
};
