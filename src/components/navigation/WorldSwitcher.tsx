import React, { useEffect, useId, useRef, useState } from 'react';
import { ChevronDown, Compass, Globe, Server } from 'lucide-react';
import type { AppLanguage } from '../../types';
import type { PrimaryWorldId, WorldId } from '../../store/useAppStore';
import { pickLang } from '../../utils/i18n';
import { triggerHaptic } from '../../utils/haptics';
import { useBackInterceptor } from '../../lib/backInterceptor';
import {
  RiffanCinemaIcon,
  RiffanGamesIcon,
  RiffanHomeIcon,
  RiffanMusicIcon,
  RiffanPartyIcon,
  RiffanSportsIcon,
  RiffanTvIcon,
  type RiffanNavIconProps as RiffanIconProps,
} from '../ui/RiffanNavIcons';

interface WorldSwitcherProps {
  lang: AppLanguage;
  activeWorld: Exclude<WorldId, 'entry'>;
  onSelectWorld: (world: WorldId) => void;
  onPreloadWorld?: (world: PrimaryWorldId) => void;
}

interface SwitcherItem {
  id: WorldId;
  label: string;
  group: 'primary' | 'platform';
  icon: React.ComponentType<RiffanIconProps>;
}

export const WorldSwitcher: React.FC<WorldSwitcherProps> = React.memo(({
  lang,
  activeWorld,
  onSelectWorld,
  onPreloadWorld,
}) => {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);
  const popoverId = useId();

  useBackInterceptor(open, `world-switcher-${popoverId}`, () => setOpen(false), {
    priority: 19,
  });

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: PointerEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
        return;
      }
      if (!popoverRef.current) return;
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp' || e.key === 'Home' || e.key === 'End') {
        const buttons = Array.from(
          popoverRef.current.querySelectorAll<HTMLButtonElement>('button:not(:disabled)')
        );
        if (!buttons.length) return;
        e.preventDefault();
        const curIdx = buttons.findIndex((b) => b === document.activeElement);
        if (e.key === 'Home') {
          buttons[0].focus();
        } else if (e.key === 'End') {
          buttons[buttons.length - 1].focus();
        } else if (e.key === 'ArrowDown') {
          buttons[curIdx >= 0 ? (curIdx + 1) % buttons.length : 0].focus();
        } else {
          buttons[curIdx > 0 ? curIdx - 1 : buttons.length - 1].focus();
        }
      }
    };
    window.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  const { primaryItems, platformItems } = React.useMemo(() => {
    const items: SwitcherItem[] = [
    {
      id: 'entry',
      label: pickLang(lang, { es: 'Inicio', ca: 'Inici', en: 'Home', zh: '首页' }),
      group: 'primary',
      icon: RiffanHomeIcon,
    },
    {
      id: 'cine',
      label: pickLang(lang, { es: 'Cine y Series', ca: 'Cinema i Sèries', en: 'Movies & TV', zh: '影视' }),
      group: 'primary',
      icon: RiffanCinemaIcon,
    },
    {
      id: 'tv',
      label: pickLang(lang, { es: 'TV en Directo', ca: 'TV en Directe', en: 'Live TV', zh: '直播' }),
      group: 'primary',
      icon: RiffanTvIcon,
    },
    {
      id: 'futbol',
      label: pickLang(lang, { es: 'Fútbol', ca: 'Futbol', en: 'Football', zh: '足球' }),
      group: 'primary',
      icon: RiffanSportsIcon,
    },
    {
      id: 'champions',
      label: 'Champions 4x',
      group: 'primary',
      icon: RiffanSportsIcon,
    },
    {
      id: 'music',
      label: pickLang(lang, { es: 'Música', ca: 'Música', en: 'Music', zh: '音乐' }),
      group: 'primary',
      icon: RiffanMusicIcon,
    },
    {
      id: 'juegos',
      label: pickLang(lang, { es: 'Juegos', ca: 'Jocs', en: 'Games', zh: '游戏' }),
      group: 'primary',
      icon: RiffanGamesIcon,
    },
    {
      id: 'sala',
      label: pickLang(lang, { es: 'Sala Party', ca: 'Sala Party', en: 'Watch Party', zh: '房间' }),
      group: 'primary',
      icon: RiffanPartyIcon,
    },
    {
      id: 'movistardazn',
      label: 'DAZN & M+',
      group: 'platform',
      icon: RiffanSportsIcon,
    },
    {
      id: 'atresplayer',
      label: 'Atresmedia',
      group: 'platform',
      icon: RiffanTvIcon,
    },
    {
      id: 'clipbox',
      label: 'ClipBox',
      group: 'platform',
      icon: Server,
    },
    {
      id: 'hktw',
      label: 'HK · TW',
      group: 'platform',
      icon: Globe,
    },
    {
      id: 'china',
      label: 'China TV',
      group: 'platform',
      icon: Globe,
    },
    {
      id: 'server',
      label: pickLang(lang, { es: 'Servidores', ca: 'Servidors', en: 'Servers', zh: '服务器' }),
      group: 'platform',
      icon: Server,
    },
    {
      id: 'mas',
      label: pickLang(lang, { es: 'Explorar todo', ca: 'Explorar tot', en: 'Explore all', zh: '全部' }),
      group: 'platform',
      icon: Compass,
    },
    ];
    return {
      primaryItems: items.filter((i) => i.group === 'primary'),
      platformItems: items.filter((i) => i.group === 'platform'),
    };
  }, [lang]);

  return (
    <div ref={containerRef} className="relative flex items-center gap-1 min-w-0">
      {/* Desktop Compact Inline Quick Worlds */}
      <nav
        aria-label={pickLang(lang, { es: 'Cambiar de mundo', ca: 'Canviar de món', en: 'Switch world' })}
        className="hidden lg:flex items-center gap-1 min-w-0"
      >
        {primaryItems
          .filter((i) => i.id !== 'entry' && i.id !== 'champions' && i.id !== 'sala')
          .map((item) => {
            const active = item.id === activeWorld;
            return (
              <button
                key={item.id}
                type="button"
                data-tv-focusable="true"
                aria-current={active ? 'page' : undefined}
                onPointerEnter={() => {
                  if (item.id !== 'entry' && item.id !== 'youtube') {
                    onPreloadWorld?.(item.id);
                  }
                }}
                onClick={() => {
                  triggerHaptic('light');
                  onSelectWorld(item.id);
                }}
                className={`min-h-9 px-3 rounded-xl text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  active
                    ? 'bg-white text-zinc-950'
                    : 'text-zinc-300 hover:text-white hover:bg-white/[0.07]'
                }`}
              >
                {item.label}
              </button>
            );
          })}
      </nav>

      {/* Glass WorldSwitcher Popover Trigger (Desktop + Mobile) */}
      <button
        type="button"
        data-tv-focusable="true"
        aria-expanded={open}
        aria-controls={popoverId}
        onClick={() => {
          triggerHaptic('light');
          setOpen((v) => !v);
        }}
        className={`min-h-9 px-3 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap shrink-0 ${
          open
            ? 'bg-white/[0.14] text-white'
            : 'bg-white/[0.05] hover:bg-white/[0.1] text-zinc-200 hover:text-white'
        }`}
      >
        <Compass className="w-3.5 h-3.5 text-[#C4B5FD] shrink-0" />
        <span className="hidden sm:inline">
          {pickLang(lang, { es: 'Mundos', ca: 'Mons', en: 'Worlds', zh: '频道' })}
        </span>
        <ChevronDown className={`w-3.5 h-3.5 transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>

      {open && (
        <div
          ref={popoverRef}
          id={popoverId}
          role="dialog"
          aria-label={pickLang(lang, { es: 'Selector de mundos', ca: 'Selector de mons', en: 'World switcher' })}
          className="fixed sm:absolute right-3 sm:right-0 top-14 sm:top-full sm:mt-2 w-[min(92vw,340px)] rounded-2xl bg-[#0B0B10]/98 backdrop-blur-2xl ring-1 ring-white/[0.08] shadow-[0_24px_64px_rgba(0,0,0,0.92)] p-3 space-y-3 z-50 animate-fade-in"
        >
          <div className="space-y-1.5">
            <p className="text-[11px] font-semibold text-[var(--text-muted)] px-1">
              {pickLang(lang, { es: 'Mundos principales', ca: 'Mons principals', en: 'Core worlds' })}
            </p>
            <div className="grid grid-cols-2 gap-1.5">
              {primaryItems.map((item) => {
                const Icon = item.icon;
                const active = item.id === activeWorld;
                return (
                  <button
                    key={item.id}
                    type="button"
                    data-tv-focusable="true"
                    onPointerEnter={() => {
                      if (item.id !== 'entry' && item.id !== 'youtube') {
                        onPreloadWorld?.(item.id);
                      }
                    }}
                    onClick={() => {
                      triggerHaptic('light');
                      setOpen(false);
                      onSelectWorld(item.id);
                    }}
                    className={`min-h-10 px-2.5 py-2 rounded-[var(--radius-md)] border text-left flex items-center gap-2 text-xs font-semibold cursor-pointer transition-colors ${
                      active
                        ? 'bg-[var(--brand-primary)]/20 border-[var(--brand-primary)]/50 text-white'
                        : 'bg-white/[0.03] border-transparent hover:bg-white/[0.08] text-zinc-200 hover:text-white'
                    }`}
                  >
                    <Icon className={`w-3.5 h-3.5 shrink-0 ${active ? 'text-[var(--brand-glow)]' : 'text-zinc-400'}`} />
                    <span className="truncate">{item.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="border-t border-[var(--border-subtle)] pt-2.5 space-y-1.5">
            <p className="text-[11px] font-semibold text-[var(--text-muted)] px-1">
              {pickLang(lang, { es: 'Plataformas y servidores', ca: 'Plataformes i servidors', en: 'Platforms & servers' })}
            </p>
            <div className="grid grid-cols-2 gap-1.5">
              {platformItems.map((item) => {
                const Icon = item.icon;
                const active = item.id === activeWorld;
                return (
                  <button
                    key={item.id}
                    type="button"
                    data-tv-focusable="true"
                    onPointerEnter={() => {
                      if (item.id !== 'entry' && item.id !== 'youtube') {
                        onPreloadWorld?.(item.id);
                      }
                    }}
                    onClick={() => {
                      triggerHaptic('light');
                      setOpen(false);
                      onSelectWorld(item.id);
                    }}
                    className={`min-h-9 px-2.5 py-1.5 rounded-[var(--radius-md)] border text-left flex items-center gap-2 text-[11px] font-semibold cursor-pointer transition-colors ${
                      active
                        ? 'bg-[var(--brand-primary)]/20 border-[var(--brand-primary)]/50 text-white'
                        : 'bg-white/[0.02] border-transparent hover:bg-white/[0.07] text-zinc-300 hover:text-white'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5 shrink-0 text-zinc-400" />
                    <span className="truncate">{item.label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
});
WorldSwitcher.displayName = 'WorldSwitcher';
