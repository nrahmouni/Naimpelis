import React from 'react';
import { Film, Globe, Home, Tv, Users } from 'lucide-react';
import type { AppLanguage } from '../../types';
import type { PrimaryWorldId, WorldId } from '../../store/useAppStore';
import { pickLang } from '../../utils/i18n';
import { triggerHaptic } from '../../utils/haptics';

interface ObsidianMobileNavProps {
  lang: AppLanguage;
  activeWorld: WorldId;
  liveMatchesCount: number;
  participantsCount: number;
  sessionMode: 'solo' | 'party';
  forceMobileView?: boolean;
  onGoHome: () => void;
  onSelectWorld: (world: PrimaryWorldId) => void;
}

export const ObsidianMobileNav: React.FC<ObsidianMobileNavProps> = ({
  lang,
  activeWorld,
  liveMatchesCount,
  participantsCount,
  sessionMode,
  forceMobileView = false,
  onGoHome,
  onSelectWorld,
}) => {
  const tabs: Array<{
    id: 'entry' | PrimaryWorldId;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    badge?: string;
    liveDot?: boolean;
  }> = [
    {
      id: 'entry',
      label: pickLang(lang, { es: 'Inicio', ca: 'Inici', en: 'Home', zh: '首页' }),
      icon: Home,
    },
    {
      id: 'tv',
      label: pickLang(lang, { es: 'TV', ca: 'TV', en: 'TV', zh: '直播' }),
      icon: Tv,
      liveDot: true,
    },
    {
      id: 'cine',
      label: pickLang(lang, { es: 'Cine', ca: 'Cine', en: 'Movies', zh: '影视' }),
      icon: Film,
    },
    {
      id: 'futbol',
      label: pickLang(lang, { es: 'Fútbol', ca: 'Futbol', en: 'Football', zh: '足球' }),
      icon: Globe,
      badge: liveMatchesCount > 0 ? String(liveMatchesCount) : undefined,
      liveDot: liveMatchesCount > 0,
    },
    {
      id: 'sala',
      label: pickLang(lang, { es: 'Sala', ca: 'Sala', en: 'Room', zh: '房间' }),
      icon: Users,
      badge: sessionMode === 'party' && participantsCount > 0 ? String(participantsCount) : undefined,
    },
  ];

  return (
    <nav
      aria-label={pickLang(lang, { es: 'Navegación móvil', ca: 'Navegació mòbil', en: 'Mobile navigation' })}
      className={`${forceMobileView ? 'flex' : 'flex lg:hidden'} shrink-0 z-30 h-[54px] pb-safe px-2 bg-[#09090F]/96 backdrop-blur-xl border-t border-white/[0.08] items-center justify-around gap-1`}
    >
      {tabs.map((tab) => {
        const Icon = tab.icon;
        const active = activeWorld === tab.id;
        return (
          <button
            key={tab.id}
            type="button"
            onClick={() => {
              triggerHaptic('light');
              if (tab.id === 'entry') onGoHome();
              else onSelectWorld(tab.id);
            }}
            aria-current={active ? 'page' : undefined}
            className={`relative min-h-[44px] min-w-[48px] flex-1 max-w-[84px] rounded-xl flex flex-col items-center justify-center gap-0.5 cursor-pointer active:scale-95 transition-colors ${
              active ? 'text-white bg-[#7C3AED]/18' : 'text-zinc-400 hover:text-zinc-200'
            }`}
          >
            <span className="relative">
              <Icon className={`w-[18px] h-[18px] ${active ? 'text-[#A78BFA]' : ''}`} />
              {tab.liveDot && (
                <span className="absolute -top-0.5 -right-1 w-1.5 h-1.5 rounded-full bg-[#E11D48]" />
              )}
              {tab.badge && !tab.liveDot && (
                <span className="absolute -top-1 -right-2.5 px-1 rounded-full bg-[#7C3AED] text-[9px] font-bold text-white leading-tight tabular-nums">
                  {tab.badge}
                </span>
              )}
            </span>
            <span className={`text-[10px] font-semibold leading-none truncate ${active ? 'text-white' : ''}`}>
              {tab.label}
            </span>
          </button>
        );
      })}
    </nav>
  );
};
