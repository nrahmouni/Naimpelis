import React from 'react';
import { Clapperboard, Compass, Home, Trophy, Tv } from 'lucide-react';
import type { AppLanguage } from '../../types';
import type { PrimaryWorldId, WorldId } from '../../store/useAppStore';
import { pickLang } from '../../utils/i18n';
import { triggerHaptic } from '../../utils/haptics';

export type MainPillarId = 'entry' | 'tv' | 'futbol' | 'cine' | 'mas';

export function resolveMainPillar(world: WorldId): MainPillarId {
  if (world === 'entry') return 'entry';
  if (
    world === 'tv' ||
    world === 'atresplayer' ||
    world === 'rbtv' ||
    world === 'belix' ||
    world === 'hktw' ||
    world === 'china'
  ) {
    return 'tv';
  }
  if (world === 'futbol' || world === 'champions' || world === 'movistardazn') {
    return 'futbol';
  }
  if (world === 'cine' || world === 'clipbox') {
    return 'cine';
  }
  return 'mas';
}

interface MobileBottomNavProps {
  lang: AppLanguage;
  activeWorld: WorldId;
  onSelectPillar: (target: 'entry' | PrimaryWorldId) => void;
  onPreloadWorld?: (world: PrimaryWorldId) => void;
}

export const MobileBottomNav: React.FC<MobileBottomNavProps> = ({
  lang,
  activeWorld,
  onSelectPillar,
  onPreloadWorld,
}) => {
  const currentPillar = resolveMainPillar(activeWorld);

  const items: Array<{
    id: MainPillarId;
    target: 'entry' | PrimaryWorldId;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    {
      id: 'entry',
      target: 'entry',
      label: pickLang(lang, { es: 'Inicio', ca: 'Inici', en: 'Home', zh: '首页' }),
      icon: Home,
    },
    {
      id: 'tv',
      target: 'tv',
      label: pickLang(lang, { es: 'Directo', ca: 'Directe', en: 'Live TV', zh: '直播' }),
      icon: Tv,
    },
    {
      id: 'futbol',
      target: 'futbol',
      label: pickLang(lang, { es: 'Fútbol', ca: 'Futbol', en: 'Football', zh: '足球' }),
      icon: Trophy,
    },
    {
      id: 'cine',
      target: 'cine',
      label: pickLang(lang, { es: 'Cine', ca: 'Cinema', en: 'Cinema', zh: '影视' }),
      icon: Clapperboard,
    },
    {
      id: 'mas',
      target: 'mas',
      label: pickLang(lang, { es: 'Más', ca: 'Més', en: 'More', zh: '更多' }),
      icon: Compass,
    },
  ];

  return (
    <nav
      aria-label={pickLang(lang, {
        es: 'Navegación principal móvil',
        ca: 'Navegació principal mòbil',
        en: 'Mobile primary navigation',
      })}
      data-testid="mobile-bottom-nav"
      className="fixed bottom-0 left-0 right-0 z-40 md:hidden bg-[#040406]/95 backdrop-blur-2xl border-t border-white/[0.08] pb-safe"
    >
      <div className="grid grid-cols-5 items-center h-[54px] max-w-xl mx-auto px-1">
        {items.map((item) => {
          const Icon = item.icon;
          const isActive = currentPillar === item.id;
          return (
            <button
              key={item.id}
              type="button"
              data-tv-focusable="true"
              aria-current={isActive ? 'page' : undefined}
              onPointerEnter={() => {
                if (item.target !== 'entry') onPreloadWorld?.(item.target);
              }}
              onTouchStart={() => {
                if (item.target !== 'entry') onPreloadWorld?.(item.target);
              }}
              onClick={() => {
                triggerHaptic('light');
                onSelectPillar(item.target);
              }}
              className={`relative min-h-11 min-w-11 h-full flex flex-col items-center justify-center gap-0.5 cursor-pointer active:scale-95 transition-colors whitespace-nowrap ${
                isActive ? 'text-white' : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              {isActive && (
                <span
                  aria-hidden="true"
                  className="absolute top-0 left-1/2 -translate-x-1/2 w-7 h-[2px] rounded-full bg-[#7C3AED]"
                />
              )}
              <Icon
                className={`w-[19px] h-[19px] shrink-0 transition-colors ${
                  isActive ? 'text-[#A78BFA]' : 'text-zinc-400'
                }`}
              />
              <span
                className={`text-[10px] leading-none tracking-tight ${
                  isActive ? 'font-bold text-white' : 'font-medium text-zinc-400'
                }`}
              >
                {item.label}
              </span>
            </button>
          );
        })}
      </div>
    </nav>
  );
};
