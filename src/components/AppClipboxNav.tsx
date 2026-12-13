import React, { useEffect, useMemo, useRef } from 'react';
import {
  Bookmark,
  ChevronLeft,
  Film,
  Gamepad2,
  HardDrive,
  Home,
  Landmark,
  Menu,
  Music,
  Search,
  Server,
  Settings,
  Trophy,
  Tv,
  Users,
  X,
} from 'lucide-react';
import type { AppLanguage } from '../types';
import type { CineSubTab, PrimaryWorldId, WorldId } from '../store/useAppStore';
import { pickLang } from '../utils/i18n';
import { triggerHaptic } from '../utils/haptics';
import { useBackInterceptor } from '../lib/backInterceptor';
import { useFocusTrap } from '../utils/useFocusTrap';
import { getMonogramInitials } from './MobileViewportGuard';

export type ClipboxTabKey =
  | 'inicio'
  | 'tv'
  | 'peliculas'
  | 'series'
  | 'futbol'
  | 'music'
  | 'juegos'
  | 'servidores'
  | 'mi_lista';

export function resolveActiveClipboxTab(params: {
  activeWorld: WorldId;
  cineTab: CineSubTab;
  showWatchlistOnly: boolean;
}): ClipboxTabKey | null {
  const { activeWorld, cineTab, showWatchlistOnly } = params;
  if (activeWorld === 'entry') return 'inicio';
  if (activeWorld === 'tv') return 'tv';
  if (activeWorld === 'futbol' || activeWorld === 'champions' || activeWorld === 'movistardazn') {
    return 'futbol';
  }
  if (activeWorld === 'music') return 'music';
  if (activeWorld === 'juegos') return 'juegos';
  if (activeWorld === 'server') return 'servidores';
  if (activeWorld === 'cine') {
    if (showWatchlistOnly) return 'mi_lista';
    return cineTab === 'series' ? 'series' : 'peliculas';
  }
  return null;
}

interface ClipboxTopBarProps {
  lang: AppLanguage;
  activeWorld: WorldId;
  activeTab?: ClipboxTabKey | null;
  profileName: string;
  profileColor?: string;
  photoURL?: string | null;
  unreadNotificationsCount: number;
  sessionMode?: 'solo' | 'party';
  participantsCount?: number;
  onSelectTab?: (tab: ClipboxTabKey) => void;
  onOpenSala?: () => void;
  onOpenDrawer: () => void;
  drawerOpen?: boolean;
  onBackStep: () => void;
  onLogoClick: () => void;
  onOpenSearch: () => void;
  onOpenProfile: () => void;
}

export const ClipboxTopBar: React.FC<ClipboxTopBarProps> = React.memo(({
  lang,
  activeWorld,
  activeTab = null,
  profileName,
  profileColor,
  photoURL,
  unreadNotificationsCount,
  sessionMode = 'solo',
  participantsCount = 1,
  onSelectTab,
  onOpenSala,
  onOpenDrawer,
  drawerOpen = false,
  onBackStep,
  onLogoClick,
  onOpenSearch,
  onOpenProfile,
}) => {
  const showBackArrow = activeWorld !== 'entry';

  const desktopTabs = useMemo<Array<{ id: ClipboxTabKey; label: string }>>(
    () => [
      { id: 'inicio', label: pickLang(lang, { es: 'Inicio', ca: 'Inici', en: 'Home' }) },
      { id: 'peliculas', label: pickLang(lang, { es: 'Cine & Series', ca: 'Cinema & Series', en: 'Movies & Series' }) },
      { id: 'tv', label: pickLang(lang, { es: 'TV en Vivo', ca: 'TV en Directe', en: 'Live TV' }) },
      { id: 'futbol', label: pickLang(lang, { es: 'Fútbol', ca: 'Futbol', en: 'Football' }) },
      { id: 'music', label: 'Riffan Music' },
      { id: 'juegos', label: pickLang(lang, { es: 'Juegos', ca: 'Jocs', en: 'Games' }) },
    ],
    [lang]
  );

  const profileAriaLabel =
    unreadNotificationsCount > 0
      ? pickLang(lang, {
          es: `Menú de perfil (${unreadNotificationsCount} notificaciones sin leer)`,
          ca: `Menú de perfil (${unreadNotificationsCount} notificacions sense llegir)`,
          en: `Profile menu (${unreadNotificationsCount} unread notifications)`,
        })
      : pickLang(lang, {
          es: 'Menú de perfil',
          ca: 'Menú de perfil',
          en: 'Profile menu',
        });

  return (
    <header className="rtv-premium-header shrink-0 z-30 h-16 bg-[var(--bg-obsidian)] border-b border-[var(--border-subtle)]">
      <div className="max-w-[1600px] mx-auto h-full px-3 sm:px-6 lg:px-8 flex items-center justify-between gap-3">
        {/* Zone 1: Menu + Brand (+ contextual back) */}
        <div className="flex items-center gap-1.5 min-w-0 shrink-0">
          <button
            type="button"
            data-tv-focusable="true"
            aria-expanded={drawerOpen}
            aria-controls="rtv-clipbox-drawer"
            onClick={() => {
              triggerHaptic('light');
              onOpenDrawer();
            }}
            aria-label={pickLang(lang, { es: 'Abrir menú', ca: 'Obrir menú', en: 'Open menu' })}
            className="w-11 h-11 rounded-lg bg-transparent hover:bg-white/[0.07] flex items-center justify-center text-zinc-400 hover:text-white cursor-pointer active:scale-95 transition-colors shrink-0"
          >
            <Menu className="w-5 h-5" aria-hidden="true"/>
          </button>

          {showBackArrow && (
            <button
              type="button"
              data-tv-focusable="true"
              onClick={() => {
                triggerHaptic('light');
                onBackStep();
              }}
              aria-label={pickLang(lang, { es: 'Volver atrás', ca: 'Tornar enrere', en: 'Go back' })}
              className="w-11 h-11 rounded-lg bg-transparent hover:bg-white/[0.07] flex items-center justify-center text-zinc-400 hover:text-white cursor-pointer active:scale-95 transition-colors shrink-0"
            >
              <ChevronLeft className="w-5 h-5" aria-hidden="true"/>
            </button>
          )}

          <button
            type="button"
            data-tv-focusable="true"
            onClick={() => {
              triggerHaptic('light');
              onLogoClick();
            }}
            aria-label="RiffanTV"
            className="h-11 px-1 flex items-center cursor-pointer shrink-0"
          >
            <span className="font-semibold text-lg sm:text-xl tracking-tight text-[var(--text-primary)]">RiffanTV</span>
          </button>
        </div>

        {/* Zone 2: Clean Single-Indicator Primary Nav (Desktop md+) */}
        {onSelectTab && (
          <nav
            aria-label={pickLang(lang, {
              es: 'Secciones principales',
              ca: 'Seccions principals',
              en: 'Primary sections',
            })}
            className="rtv-desktop-tabs hidden md:flex items-center h-full gap-1 lg:gap-2 min-w-0 overflow-x-auto rtv-nav-scroll"
          >
            {desktopTabs.map(({ id, label }) => {
              const isActive = activeTab === id || (id === 'peliculas' && (activeTab === 'series'));
              return (
                <button
                  key={id}
                  type="button"
                  data-tv-focusable="true"
                  aria-current={isActive ? 'page' : undefined}
                  onClick={() => {
                    triggerHaptic('light');
                    onSelectTab(id);
                  }}
                  className={`relative h-full px-3 text-sm tracking-[-0.01em] whitespace-nowrap shrink-0 cursor-pointer transition-colors flex items-center ${
                    isActive
                      ? 'text-white font-semibold'
                      : 'text-zinc-400 font-medium hover:text-zinc-100'
                  }`}
                >
                  <span>{label}</span>
                  {isActive && (
                    <span
                      aria-hidden="true"
                      className="absolute bottom-0 inset-x-3 h-[2px] rounded-full bg-white"
                    />
                  )}
                </button>
              );
            })}
          </nav>
        )}

        {/* Zone 3: Consolidated Search, Optional Watch Party & Profile */}
        <div className="flex items-center gap-1.5 shrink-0">
          {onOpenSala && (
            <button
              type="button"
              data-tv-focusable="true"
              onClick={() => {
                triggerHaptic('light');
                onOpenSala();
              }}
              className="rtv-header-party hidden xl:inline-flex h-11 px-3 rounded-lg bg-white/[0.04] hover:bg-white/[0.09] border border-white/[0.08] items-center gap-1.5 text-xs font-medium text-zinc-200 hover:text-white whitespace-nowrap shrink-0 cursor-pointer transition-colors"
            >
              <Users className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
              <span className="tabular-nums">
                {sessionMode === 'party'
                  ? `Sala · ${Math.max(1, participantsCount)}`
                  : pickLang(lang, { es: 'Sala', ca: 'Sala', en: 'Party' })}
              </span>
            </button>
          )}

          <button
            type="button"
            data-tv-focusable="true"
            onClick={() => {
              triggerHaptic('light');
              const handled = !window.dispatchEvent(new CustomEvent('rtv:open-section-search', { detail: activeWorld, cancelable: true }));
              if (!handled) onOpenSearch();
            }}
            aria-label={pickLang(lang, {
              es: 'Buscar en RiffanTV',
              ca: 'Cercar a RiffanTV',
              en: 'Search RiffanTV',
            })}
            className="h-11 min-w-11 px-2.5 rounded-lg bg-white/[0.04] hover:bg-white/[0.09] border border-white/[0.08] flex items-center gap-2 text-zinc-300 hover:text-white cursor-pointer active:scale-95 transition-colors whitespace-nowrap shrink-0"
          >
            <Search className="w-3.5 h-3.5 shrink-0 text-zinc-400" />
            <span className="hidden lg:inline text-xs font-medium">
              {pickLang(lang, { es: 'Buscar', ca: 'Cercar', en: 'Search' })}
            </span>
            <kbd className="hidden xl:inline-flex items-center px-1.5 py-0.5 rounded bg-black/50 border border-white/[0.08] text-[10px] font-mono text-zinc-500">
              ⌘K
            </kbd>
          </button>

          <button
            type="button"
            data-tv-focusable="true"
            onClick={() => {
              triggerHaptic('light');
              onOpenProfile();
            }}
            aria-label={profileAriaLabel}
            className="w-11 h-11 flex items-center justify-center cursor-pointer active:scale-95 transition-transform shrink-0"
          >
            <span
              className="relative w-8 h-8 rounded-full bg-[#14141B] border border-white/[0.16] hover:border-white/30 flex items-center justify-center text-[11px] font-semibold text-zinc-100 tracking-tight transition-colors"
              style={
                profileColor && !photoURL
                  ? { boxShadow: `inset 0 0 0 1.5px ${profileColor}55` }
                  : undefined
              }
            >
              {photoURL ? (
                <img
                  src={photoURL}
                  alt={profileName}
                  className="w-full h-full object-cover rounded-full"
                />
              ) : (
                <span>{getMonogramInitials(profileName)}</span>
              )}
              {unreadNotificationsCount > 0 && (
                <span
                  aria-hidden="true"
                  className="absolute -top-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-[#38BDF8] ring-2 ring-[#000000]"
                />
              )}
            </span>
          </button>
        </div>
      </div>
    </header>
  );
});
ClipboxTopBar.displayName = 'ClipboxTopBar';

interface ClipboxDrawerProps {
  open: boolean;
  lang: AppLanguage;
  activeTab: ClipboxTabKey | null;
  activeWorld: WorldId;
  onClose: () => void;
  onSelectMainTab: (tab: ClipboxTabKey) => void;
  onSelectWorld: (world: PrimaryWorldId) => void;
  onChangeLang: (lang: AppLanguage) => void;
  onOpenSettings: () => void;
}

export const ClipboxDrawer: React.FC<ClipboxDrawerProps> = ({
  open,
  lang,
  activeTab,
  activeWorld,
  onClose,
  onSelectMainTab,
  onSelectWorld,
  onChangeLang,
  onOpenSettings,
}) => {
  const drawerRef = useRef<HTMLElement | null>(null);
  useFocusTrap(open, onClose, drawerRef);
  useBackInterceptor(open, 'clipbox-nav-drawer', onClose, { priority: 25, lockScroll: true });

  useEffect(() => {
    if (!open) return undefined;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const primaryItems: Array<{
    id: ClipboxTabKey;
    label: string;
    Icon: React.FC<{ className?: string }>;
  }> = [
    { id: 'inicio', label: pickLang(lang, { es: 'Inicio', ca: 'Inici', en: 'Home' }), Icon: Home },
    { id: 'peliculas', label: pickLang(lang, { es: 'Cine & Series', ca: 'Cinema & Series', en: 'Movies & Series' }), Icon: Film },
    { id: 'tv', label: pickLang(lang, { es: 'TV en Vivo', ca: 'TV en Directe', en: 'Live TV' }), Icon: Tv },
    { id: 'futbol', label: pickLang(lang, { es: 'Fútbol y Deportes', ca: 'Futbol i Esports', en: 'Football' }), Icon: Trophy },
    { id: 'music', label: pickLang(lang,{es:'Música',ca:'Música',en:'Music'}), Icon: Music },
    { id: 'juegos', label: pickLang(lang, { es: 'Juegos', ca: 'Jocs', en: 'Games' }), Icon: Gamepad2 },
    { id: 'mi_lista', label: pickLang(lang, { es: 'Mi lista', ca: 'La meva llista', en: 'My list' }), Icon: Bookmark },
  ];

  const secondaryWorlds: Array<{
    world: PrimaryWorldId;
    label: string;
    Icon: React.FC<{ className?: string }>;
  }> = [
    { world: 'server', label: pickLang(lang, { es: 'Servidores VIP', ca: 'Servidors VIP', en: 'VIP Servers' }), Icon: Server },
    { world: 'drive', label: pickLang(lang, { es: 'Mi Drive · Resúmenes', ca: 'El meu Drive · Resums', en: 'My Drive · Recaps' }), Icon: HardDrive },
    { world: 'cinestudio', label: 'CineStudio Pro', Icon: Film },
    { world: 'sala', label: pickLang(lang, { es: 'Sala con Amigos', ca: 'Sala amb Amics', en: 'Watch Party' }), Icon: Users },
    { world: 'elecciones29n', label: 'Especial 29N', Icon: Landmark },
  ];

  return (
    <div className="fixed inset-0 z-[110] flex">
      <div
        aria-hidden="true"
        onClick={onClose}
        className="fixed inset-0 bg-black/80"
      />
      <aside
        id="rtv-clipbox-drawer"
        ref={drawerRef}
        role="dialog"
        aria-modal="true"
        aria-label={pickLang(lang, { es: "Navegación RiffanTV", ca: "Navegació RiffanTV", en: "RiffanTV navigation" })}
        tabIndex={-1}
        className="relative z-10 w-[320px] max-w-[90vw] h-full bg-[var(--bg-surface)] border-r border-[var(--border-subtle)] rtv-nav-drawer flex flex-col justify-between overflow-y-auto custom-scrollbar pt-safe pb-safe outline-none"
      >
        <div>
          <div className="h-14 px-4 border-b border-white/[0.08] flex items-center justify-between gap-2">
            <span className="font-semibold text-xl tracking-tight text-[var(--text-primary)]">RiffanTV</span>
            <button
              type="button"
              onClick={onClose}
              data-tv-close="true"
              aria-label={pickLang(lang, { es: 'Cerrar menú', ca: 'Tancar menú', en: 'Close menu' })}
              className="min-w-11 min-h-11 rounded-xl hover:bg-white/[0.08] flex items-center justify-center text-zinc-300 hover:text-white cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          <nav className="p-3 space-y-1" aria-label={pickLang(lang,{es:'Más secciones',ca:'Més seccions',en:'More sections'})}>
            {primaryItems.map(({ id, label, Icon }) => {
              const isActive = activeTab === id || (id === 'peliculas' && activeTab === 'series');
              return (
                <button
                  key={id}
                  type="button"
                  aria-current={isActive ? 'page' : undefined}
                  onClick={() => {
                    triggerHaptic('light');
                    onSelectMainTab(id);
                    onClose();
                  }}
                  className={`w-full min-h-11 px-3.5 rounded-lg items-center gap-3 text-sm font-medium cursor-pointer transition-colors ${id === 'music' || id === 'juegos' ? 'flex md:hidden' : id === 'mi_lista' ? 'hidden md:flex' : 'hidden'} ${
                    isActive
                      ? 'bg-white text-zinc-950'
                      : 'text-zinc-300 hover:text-white hover:bg-white/[0.06]'
                  }`}
                >
                  <Icon className="w-4.5 h-4.5 shrink-0" />
                  <span className="truncate">{label}</span>
                </button>
              );
            })}
          </nav>

          <div className="mx-4 my-2 border-t border-white/[0.08]" />

          <div className="px-3 pb-3 space-y-1">
            <p className="px-3 py-1 text-[11px] font-semibold text-[var(--text-secondary)] uppercase tracking-wider">
              {pickLang(lang, { es: 'Más espacios', ca: 'Més espais', en: 'More spaces' })}
            </p>
            {secondaryWorlds.map(({ world, label, Icon }) => {
              const isActive = activeWorld === world;
              return (
                <button
                  key={world}
                  type="button"
                  onClick={() => {
                    triggerHaptic('light');
                    onSelectWorld(world);
                    onClose();
                  }}
                  className={`w-full min-h-12 px-3.5 rounded-xl flex items-center gap-3 text-xs sm:text-sm font-medium cursor-pointer transition-colors ${
                    isActive
                      ? 'bg-white/[0.12] text-white border border-[#9146FF]/55'
                      : 'text-zinc-300 hover:text-white hover:bg-white/[0.06]'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0 text-zinc-400" />
                  <span className="truncate">{label}</span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="p-3 border-t border-white/[0.08] space-y-2.5">
          <div
            role="group"
            aria-label={pickLang(lang, { es: 'Idioma', ca: 'Idioma', en: 'Language' })}
            className="grid grid-cols-5 gap-1 bg-[#0B0B10] p-1 rounded-xl border border-white/[0.08]"
          >
            {(['es', 'ca', 'en', 'zh', 'rif'] as const).map((code) => (
              <button
                key={code}
                type="button"
                aria-pressed={lang === code}
                onClick={() => {
                  triggerHaptic('light');
                  onChangeLang(code);
                }}
                className={`min-h-11 rounded-lg text-xs font-bold uppercase cursor-pointer transition-colors ${
                  lang === code ? 'bg-[#9146FF] text-white' : 'text-zinc-400 hover:text-white'
                }`}
              >
                {code}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => {
              onClose();
              onOpenSettings();
            }}
            className="w-full min-h-11 px-3.5 rounded-xl bg-white/[0.05] hover:bg-white/[0.1] border border-white/[0.08] flex items-center gap-2.5 text-xs sm:text-sm font-semibold text-zinc-100 cursor-pointer transition-colors"
          >
            <Settings className="w-4 h-4 text-zinc-400 shrink-0" />
            <span>{pickLang(lang, { es: 'Configuración', ca: 'Configuració', en: 'Settings' })}</span>
          </button>
        </div>
      </aside>
    </div>
  );
};

interface ClipboxBottomNavProps {
  lang: AppLanguage;
  activeTab: ClipboxTabKey | null;
  onSelectTab: (tab: ClipboxTabKey) => void;
}

export const ClipboxBottomNav: React.FC<ClipboxBottomNavProps> = React.memo(({
  lang,
  activeTab,
  onSelectTab,
}) => {
  const items = useMemo<
    Array<{
      id: ClipboxTabKey;
      label: string;
      Icon: React.FC<{ className?: string }>;
    }>
  >(
    () => [
      { id: 'inicio', label: pickLang(lang, { es: 'Inicio', ca: 'Inici', en: 'Home' }), Icon: Home },
      { id: 'peliculas', label: pickLang(lang, { es: 'Cine', ca: 'Cinema', en: 'Movies' }), Icon: Film },
      { id: 'tv', label: 'TV', Icon: Tv },
      { id: 'futbol', label: pickLang(lang, { es: 'Deportes', ca: 'Esports', en: 'Sports' }), Icon: Trophy },
      { id: 'mi_lista', label: pickLang(lang, { es: 'Mi lista', ca: 'La meva llista', en: 'My list' }), Icon: Bookmark },
    ],
    [lang]
  );

  return (
    <nav
      aria-label={pickLang(lang, { es: 'Navegación principal', ca: 'Navegació principal', en: 'Main navigation' })}
      className="rtv-premium-bottom-nav md:hidden fixed bottom-0 inset-x-0 z-30 pb-safe bg-[var(--bg-obsidian)] border-t border-[var(--border-subtle)]"
    >
      <div className="max-w-lg mx-auto min-h-[68px] grid grid-cols-5 items-center px-1">
        {items.map(({ id, label, Icon }) => {
          const isActive = activeTab === id || (id === 'peliculas' && activeTab === 'series');
          return (
            <button
              key={id}
              type="button"
              data-tv-focusable="true"
              onClick={() => {
                triggerHaptic('light');
                onSelectTab(id);
              }}
              aria-current={isActive ? 'page' : undefined}
              className={`relative min-w-0 min-h-[44px] h-full flex flex-col items-center justify-center gap-1 cursor-pointer transition-colors ${
                isActive ? 'text-white' : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              {isActive && (
                <span
                  aria-hidden="true"
                  className="absolute top-0 left-1/2 -translate-x-1/2 w-6 h-[2px] rounded-full bg-white"
                />
              )}
              <Icon aria-hidden="true" className={`w-[22px] h-[22px] ${isActive ? 'stroke-[2.2] text-white' : 'stroke-[1.7]'}`} />
              <span
                className={`text-xs leading-tight text-center max-w-full px-0.5 ${
                  isActive ? 'font-semibold text-white' : 'font-medium text-[var(--text-secondary)]'
                }`}
              >
                {label}
              </span>
            </button>
          );
        })}
      </div>
    </nav>
  );
});
ClipboxBottomNav.displayName = 'ClipboxBottomNav';
