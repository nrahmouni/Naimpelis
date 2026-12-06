import React, { useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  Film,
  Gamepad2,
  Globe,
  Home,
  Layers,
  Music2,
  PanelLeftClose,
  PanelLeftOpen,
  Search,
  Server,
  Trophy,
  Tv,
  Users,
} from 'lucide-react';
import type { AppLanguage } from '../../types';
import type { PrimaryWorldId, WorldId } from '../../store/useAppStore';
import { DEFAULT_PROVIDER_SUMMARIES } from '../../config/publicProviderSummaries';
import { pickLang } from '../../utils/i18n';
import { triggerHaptic } from '../../utils/haptics';
import { NaimBrandLogo } from '../NaimBrandLogo';

const SIDEBAR_COLLAPSED_KEY = 'riffan_obsidian_rail_collapsed_v1';

interface ObsidianSidebarRailProps {
  lang: AppLanguage;
  activeWorld: WorldId;
  activeServerId: string;
  liveMatchesCount: number;
  participantsCount: number;
  sessionMode: 'solo' | 'party';
  onGoHome: () => void;
  onSelectWorld: (world: PrimaryWorldId) => void;
  onOpenServerPortal: (serverId: string) => void;
  onOpenSearch: () => void;
  onPreloadWorld?: (world: PrimaryWorldId) => void;
}

export const ObsidianSidebarRail: React.FC<ObsidianSidebarRailProps> = ({
  lang,
  activeWorld,
  activeServerId,
  liveMatchesCount,
  participantsCount,
  sessionMode,
  onGoHome,
  onSelectWorld,
  onOpenServerPortal,
  onOpenSearch,
  onPreloadWorld,
}) => {
  const [collapsed, setCollapsed] = useState<boolean>(() => {
    try {
      return localStorage.getItem(SIDEBAR_COLLAPSED_KEY) === '1';
    } catch {
      return false;
    }
  });
  const [moreExpanded, setMoreExpanded] = useState<boolean>(
    () =>
      activeWorld === 'server' ||
      activeWorld === 'champions' ||
      activeWorld === 'china' ||
      activeWorld === 'music' ||
      activeWorld === 'juegos' ||
      activeWorld === 'mas'
  );

  const toggleCollapsed = () => {
    triggerHaptic('light');
    setCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(SIDEBAR_COLLAPSED_KEY, next ? '1' : '0');
      } catch {
        // ignore storage restrictions
      }
      return next;
    });
  };

  const navItems: Array<{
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
      label: pickLang(lang, { es: 'TV en Directo', ca: 'TV en Directe', en: 'Live TV', zh: '直播电视' }),
      icon: Tv,
      liveDot: true,
    },
    {
      id: 'futbol',
      label: pickLang(lang, { es: 'Fútbol', ca: 'Futbol', en: 'Football', zh: '足球' }),
      icon: Globe,
      badge: liveMatchesCount > 0 ? String(liveMatchesCount) : undefined,
      liveDot: liveMatchesCount > 0,
    },
    {
      id: 'cine',
      label: pickLang(lang, { es: 'Cine y Series', ca: 'Cine i Sèries', en: 'Movies & Series', zh: '影视库' }),
      icon: Film,
    },
    {
      id: 'sala',
      label: pickLang(lang, { es: 'Sala', ca: 'Sala', en: 'Watch Party', zh: '房间' }),
      icon: Users,
      badge: sessionMode === 'party' && participantsCount > 0 ? String(participantsCount) : undefined,
    },
  ];

  const secondaryItems: Array<{
    id: PrimaryWorldId;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    {
      id: 'music',
      label: 'Riffan Music',
      icon: Music2,
    },
    {
      id: 'champions',
      label: 'Champions 4x',
      icon: Trophy,
    },
    {
      id: 'juegos',
      label: pickLang(lang, { es: 'Juegos', ca: 'Jocs', en: 'Games', zh: '游戏' }),
      icon: Gamepad2,
    },
    {
      id: 'china',
      label: pickLang(lang, { es: 'China · CCTV', ca: 'Xina · CCTV', en: 'China · CCTV', zh: '中国频道' }),
      icon: Layers,
    },
  ];

  return (
    <aside
      aria-label={pickLang(lang, { es: 'Navegación principal', ca: 'Navegació principal', en: 'Main navigation' })}
      className={`hidden lg:flex flex-col shrink-0 h-full bg-[#09090F] border-r border-white/[0.08] transition-[width] duration-200 select-none ${
        collapsed ? 'w-[68px]' : 'w-[240px]'
      }`}
    >
      {/* Top Rail Header: Brand + Collapse */}
      <div className="h-14 px-3 border-b border-white/[0.08] flex items-center justify-between gap-2 shrink-0">
        {!collapsed && (
          <button
            type="button"
            onClick={() => {
              triggerHaptic('light');
              onGoHome();
            }}
            className="flex items-center min-h-10 px-1 rounded-xl cursor-pointer active:scale-95 transition-transform overflow-hidden"
            aria-label="RiffanTV"
          >
            <NaimBrandLogo variant="full" size={26} />
          </button>
        )}

        <button
          type="button"
          onClick={toggleCollapsed}
          aria-label={collapsed ? 'Expandir barra lateral' : 'Contraer barra lateral'}
          title={collapsed ? 'Expandir' : 'Contraer'}
          className={`w-9 h-9 rounded-xl bg-white/[0.04] hover:bg-white/[0.09] border border-white/[0.08] text-zinc-300 hover:text-white flex items-center justify-center cursor-pointer transition-colors shrink-0 ${
            collapsed ? 'mx-auto' : ''
          }`}
        >
          {collapsed ? <PanelLeftOpen className="w-4 h-4" /> : <PanelLeftClose className="w-4 h-4" />}
        </button>
      </div>

      {/* Quick Global Search Trigger */}
      <div className="px-2.5 pt-2.5 shrink-0">
        <button
          type="button"
          onClick={() => {
            triggerHaptic('light');
            onOpenSearch();
          }}
          title={pickLang(lang, { es: 'Buscar (Ctrl+K)', ca: 'Cercar (Ctrl+K)', en: 'Search (Ctrl+K)' })}
          className={`w-full min-h-10 rounded-xl bg-[#0D0D14] hover:bg-[#14141F] border border-white/[0.08] hover:border-[#7C3AED]/55 text-zinc-300 hover:text-white flex items-center cursor-pointer transition-colors ${
            collapsed ? 'justify-center px-0' : 'justify-between px-3 gap-2'
          }`}
        >
          <span className="flex items-center gap-2.5 min-w-0">
            <Search className="w-4 h-4 text-[#A78BFA] shrink-0" />
            {!collapsed && (
              <span className="text-xs font-medium truncate">
                {pickLang(lang, { es: 'Buscar catálogo...', ca: 'Cercar catàleg...', en: 'Search catalog...' })}
              </span>
            )}
          </span>
          {!collapsed && (
            <kbd className="font-mono text-[10px] text-zinc-500 px-1.5 py-0.5 rounded bg-white/[0.04] border border-white/[0.08]">
              ⌘K
            </kbd>
          )}
        </button>
      </div>

      {/* Scrollable Core Navigation + Collapsible More & Servers */}
      <nav className="flex-1 min-h-0 overflow-y-auto custom-scrollbar px-2.5 py-3 space-y-1">
        {navItems.map((item) => {
          const Icon = item.icon;
          const active = activeWorld === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onPointerEnter={() => {
                if (item.id !== 'entry') onPreloadWorld?.(item.id);
              }}
              onClick={() => {
                triggerHaptic('light');
                if (item.id === 'entry') onGoHome();
                else onSelectWorld(item.id);
              }}
              title={collapsed ? item.label : undefined}
              className={`w-full min-h-10 rounded-xl flex items-center cursor-pointer transition-colors border ${
                collapsed ? 'justify-center px-0' : 'justify-between px-3 gap-2.5'
              } ${
                active
                  ? 'bg-[#7C3AED] border-[#8B5CF6]/60 text-white'
                  : 'bg-transparent border-transparent hover:bg-white/[0.05] text-zinc-300 hover:text-white'
              }`}
            >
              <span className="flex items-center gap-2.5 min-w-0">
                <span className="relative shrink-0">
                  <Icon className="w-4 h-4" />
                  {item.liveDot && !active && (
                    <span className="absolute -top-0.5 -right-0.5 w-1.5 h-1.5 rounded-full bg-[#E11D48]" />
                  )}
                </span>
                {!collapsed && <span className="text-xs font-semibold truncate">{item.label}</span>}
              </span>
              {!collapsed && item.badge && (
                <span
                  className={`font-mono text-[10px] font-bold px-1.5 py-0.5 rounded-md tabular-nums ${
                    active ? 'bg-white/20 text-white' : 'bg-white/[0.06] text-zinc-300'
                  }`}
                >
                  {item.badge}
                </span>
              )}
            </button>
          );
        })}

        {/* Single Collapsible More Worlds & Servers Section */}
        <div className="pt-2 mt-2 border-t border-white/[0.08] space-y-1">
          <button
            type="button"
            onPointerEnter={() => onPreloadWorld?.('mas')}
            onClick={() => {
              triggerHaptic('light');
              if (collapsed) {
                onSelectWorld('mas');
              } else {
                setMoreExpanded((prev) => !prev);
              }
            }}
            title={collapsed ? 'Más y Servidores' : undefined}
            className={`w-full min-h-10 rounded-xl flex items-center cursor-pointer transition-colors border ${
              collapsed ? 'justify-center px-0' : 'justify-between px-3 gap-2'
            } ${
              activeWorld === 'server' || activeWorld === 'mas'
                ? 'bg-[#7C3AED]/20 border-[#7C3AED]/55 text-white'
                : 'bg-transparent border-transparent hover:bg-white/[0.05] text-zinc-300 hover:text-white'
            }`}
          >
            <span className="flex items-center gap-2.5 min-w-0">
              <Server className="w-4 h-4 text-[#A78BFA] shrink-0" />
              {!collapsed && (
                <span className="text-xs font-semibold truncate">
                  {pickLang(lang, { es: 'Más y Servidores', ca: 'Més i Servidors', en: 'More & Servers' })}
                </span>
              )}
            </span>
            {!collapsed &&
              (moreExpanded ? (
                <ChevronDown className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
              ) : (
                <ChevronRight className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
              ))}
          </button>

          {!collapsed && moreExpanded && (
            <div className="pl-2 space-y-0.5">
              {secondaryItems.map((item) => {
                const Icon = item.icon;
                const active = activeWorld === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onPointerEnter={() => onPreloadWorld?.(item.id)}
                    onClick={() => {
                      triggerHaptic('light');
                      onSelectWorld(item.id);
                    }}
                    className={`w-full min-h-8 px-2.5 rounded-lg text-left text-[11px] font-medium flex items-center gap-2 cursor-pointer transition-colors ${
                      active
                        ? 'bg-white/[0.1] text-white font-semibold'
                        : 'text-zinc-400 hover:text-white hover:bg-white/[0.04]'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">{item.label}</span>
                  </button>
                );
              })}

              <button
                type="button"
                onClick={() => {
                  triggerHaptic('light');
                  onOpenServerPortal('all');
                }}
                className={`w-full min-h-8 px-2.5 rounded-lg text-left text-[11px] font-semibold flex items-center gap-2 cursor-pointer transition-colors ${
                  activeWorld === 'server' && activeServerId === 'all'
                    ? 'bg-white/[0.1] text-white'
                    : 'text-zinc-300 hover:text-white hover:bg-white/[0.04]'
                }`}
              >
                <span className="w-1.5 h-1.5 rounded-full bg-[#7C3AED] shrink-0" />
                <span className="truncate">
                  {pickLang(lang, {
                    es: `Catálogo Total (${DEFAULT_PROVIDER_SUMMARIES.length})`,
                    ca: `Catàleg Total (${DEFAULT_PROVIDER_SUMMARIES.length})`,
                    en: `All Servers (${DEFAULT_PROVIDER_SUMMARIES.length})`,
                  })}
                </span>
              </button>

              <a
                href="/react"
                onClick={(e) => {
                  e.preventDefault();
                  triggerHaptic('medium');
                  if (typeof window !== 'undefined') {
                    window.location.href = '/react';
                  }
                }}
                className="w-full min-h-8 px-2.5 rounded-lg text-left text-[11px] font-semibold flex items-center justify-between gap-2 cursor-pointer transition-colors text-emerald-300 hover:text-white hover:bg-emerald-950/40"
              >
                <span className="flex items-center gap-2 truncate">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 shrink-0" />
                  <span className="truncate">React &amp; TS Lab</span>
                </span>
                <span className="text-[9px] font-mono font-bold px-1 rounded bg-emerald-500/20 text-emerald-300">
                  LEARN
                </span>
              </a>
            </div>
          )}
        </div>
      </nav>
    </aside>
  );
};
