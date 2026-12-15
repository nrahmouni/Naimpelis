import {shouldHandleNavigation,pillarHref} from '../../utils/semanticNavigation';
import React from 'react';
import { Compass } from 'lucide-react';
import type { AppLanguage } from '../../types';
import type { PrimaryWorldId, WorldId } from '../../store/useAppStore';
import { pickLang } from '../../utils/i18n';
import { triggerHaptic } from '../../utils/haptics';
import {
  RiffanCinemaIcon,
  RiffanHomeIcon,
  RiffanSportsIcon,
  RiffanTvIcon,
  type RiffanNavIconProps as RiffanIconProps,
} from '../ui/RiffanNavIcons';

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
  liveMatchesCount?: number;
  onSelectPillar: (target: 'entry' | PrimaryWorldId) => void;
  onPreloadWorld?: (world: PrimaryWorldId) => void;
}

export const MobileBottomNav: React.FC<MobileBottomNavProps> = React.memo(({
  lang,
  activeWorld,
  liveMatchesCount = 0,
  onSelectPillar,
  onPreloadWorld,
}) => {
  const currentPillar = resolveMainPillar(activeWorld);

  const items = React.useMemo<
    Array<{
      id: MainPillarId;
      target: 'entry' | PrimaryWorldId;
      label: string;
      icon: React.ComponentType<RiffanIconProps>;
      hasLiveDot?: boolean;
    }>
  >(
    () => [
      {
        id: 'entry',
        target: 'entry',
        label: pickLang(lang, { es: 'Inicio', ca: 'Inici', en: 'Home', zh: '首页' }),
        icon: RiffanHomeIcon,
      },
      {
        id: 'tv',
        target: 'tv',
        label: pickLang(lang, { es: 'Directo', ca: 'Directe', en: 'Live TV', zh: '直播' }),
        icon: RiffanTvIcon,
      },
      {
        id: 'futbol',
        target: 'futbol',
        label: pickLang(lang, { es: 'Deportes', ca: 'Esports', en: 'Sports', zh: '体育' }),
        icon: RiffanSportsIcon,
        hasLiveDot: liveMatchesCount > 0,
      },
      {
        id: 'cine',
        target: 'cine',
        label: pickLang(lang, { es: 'Cine', ca: 'Cinema', en: 'Cinema', zh: '影视' }),
        icon: RiffanCinemaIcon,
      },
      {
        id: 'mas',
        target: 'mas',
        label: pickLang(lang, { es: 'Más', ca: 'Més', en: 'More', zh: '更多' }),
        icon: Compass,
      },
    ],
    [lang, liveMatchesCount]
  );

  return (
    <nav
      aria-label={pickLang(lang, {
        es: 'Navegación principal móvil',
        ca: 'Navegació principal mòbil',
        en: 'Mobile primary navigation',
      })}
      data-testid="mobile-bottom-nav"
      className="rtv-mobile-navigation fixed bottom-0 left-0 right-0 z-40 md:hidden bg-[#000000]/96 backdrop-blur-xl border-t border-white/[0.08] pb-safe shadow-[0_-12px_32px_rgba(0,0,0,0.8)]"
    >
      <div className="grid grid-cols-5 items-center h-[54px] max-w-xl mx-auto px-1">
        {items.map((item) => {
          const Icon = item.icon;
          const isActive = currentPillar === item.id;
          return (
            <a
              key={item.id}
              href={pillarHref(item.target)}
              data-tv-focusable="true"
              aria-current={isActive ? 'page' : undefined}
              onPointerEnter={() => {
                if (item.target !== 'entry') onPreloadWorld?.(item.target);
              }}
              onTouchStart={() => {
                if (item.target !== 'entry') onPreloadWorld?.(item.target);
              }}
              onClick={e => {
                if(!shouldHandleNavigation(e))return;
                e.preventDefault();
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
                  className="absolute top-0 left-1/2 -translate-x-1/2 w-8 h-[2px] rounded-full bg-[var(--brand-primary)] shadow-[0_0_10px_rgba(145,70,255,0.85)]"
                />
              )}
              <span className="relative inline-flex items-center justify-center">
                <Icon
                  filled={isActive}
                  className={`w-[20px] h-[20px] shrink-0 transition-colors ${
                    isActive ? 'text-[#C4B5FD]' : 'text-zinc-400'
                  }`}
                />
                {item.hasLiveDot && (
                  <span
                    aria-hidden="true"
                    className="absolute -top-0.5 -right-1.5 w-1.5 h-1.5 rounded-full bg-rose-500 ring-2 ring-[#000000]"
                  />
                )}
              </span>
              <span
                className={`text-[10px] leading-none tracking-tight ${
                  isActive ? 'font-bold text-white' : 'font-medium text-zinc-400'
                }`}
              >
                {item.label}
              </span>
            </a>
          );
        })}
      </div>
    </nav>
  );
});
MobileBottomNav.displayName = 'MobileBottomNav';
