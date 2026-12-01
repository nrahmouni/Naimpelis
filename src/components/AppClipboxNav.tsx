import React, { useEffect } from 'react';
import {
  Bookmark,
  ChevronLeft,
  Clapperboard,
  Film,
  Gamepad2,
  Home,
  Landmark,
  Menu,
  Music,
  Search,
  Server,
  Settings,
  Shield,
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
import { NaimBrandLogo } from './NaimBrandLogo';
import { getMonogramInitials } from './MobileViewportGuard';

export type ClipboxTabKey = 'inicio' | 'tv' | 'peliculas' | 'series' | 'futbol' | 'mi_lista';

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
  if (activeWorld === 'cine') {
    if (showWatchlistOnly) return 'mi_lista';
    return cineTab === 'series' ? 'series' : 'peliculas';
  }
  return null;
}

interface ClipboxTopBarProps {
  lang: AppLanguage;
  activeWorld: WorldId;
  profileName: string;
  profileColor?: string;
  photoURL?: string | null;
  unreadNotificationsCount: number;
  onOpenDrawer: () => void;
  onBackStep: () => void;
  onLogoClick: () => void;
  onOpenSearch: () => void;
  onOpenProfile: () => void;
}

export const ClipboxTopBar: React.FC<ClipboxTopBarProps> = ({
  lang,
  activeWorld,
  profileName,
  profileColor,
  photoURL,
  unreadNotificationsCount,
  onOpenDrawer,
  onBackStep,
  onLogoClick,
  onOpenSearch,
  onOpenProfile,
}) => {
  const showBackArrow =
    activeWorld !== 'entry' &&
    activeWorld !== 'cine' &&
    activeWorld !== 'tv' &&
    activeWorld !== 'futbol';

  return (
    <header className="shrink-0 z-30 h-13 sm:h-14 px-[max(0.75rem,env(safe-area-inset-left))] pr-[max(0.75rem,env(safe-area-inset-right))] sm:px-6 bg-[#050508]/94 backdrop-blur-2xl border-b border-[#9146FF]/20 shadow-[0_6px_28px_rgba(0,0,0,0.75),0_1px_0_rgba(145,70,255,0.16)] grid grid-cols-[1fr_auto_1fr] items-center gap-2">
      <div className="flex items-center gap-1.5 justify-start min-w-0">
        <button
          type="button"
          data-tv-focusable="true"
          onClick={() => {
            triggerHaptic('light');
            onOpenDrawer();
          }}
          aria-label={pickLang(lang, { es: 'Abrir menú', ca: 'Obrir menú', en: 'Open menu' })}
          className="min-w-10 min-h-10 rounded-full bg-white/[0.05] hover:bg-[#9146FF]/18 border border-white/[0.1] hover:border-[#9146FF]/45 flex items-center justify-center text-zinc-200 hover:text-white cursor-pointer active:scale-95 transition-all"
        >
          <Menu className="w-4.5 h-4.5" />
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
            className="min-w-10 min-h-10 rounded-full bg-white/[0.05] hover:bg-[#9146FF]/18 border border-white/[0.1] hover:border-[#9146FF]/45 flex items-center justify-center text-zinc-300 hover:text-white cursor-pointer active:scale-95 transition-all"
          >
            <ChevronLeft className="w-4.5 h-4.5" />
          </button>
        )}
      </div>

      <button
        type="button"
        data-tv-focusable="true"
        onClick={() => {
          triggerHaptic('light');
          onLogoClick();
        }}
        aria-label="RiffanTV"
        className="min-h-11 px-2.5 flex items-center justify-center cursor-pointer active:scale-95 transition-transform group"
      >
        <NaimBrandLogo variant="full" size={30} />
      </button>

      <div className="flex items-center gap-1.5 sm:gap-2 justify-end shrink-0">
        <button
          type="button"
          data-tv-focusable="true"
          onClick={() => {
            triggerHaptic('light');
            onOpenSearch();
          }}
          aria-label={pickLang(lang, {
            es: 'Buscar en RiffanTV',
            ca: 'Cercar a RiffanTV',
            en: 'Search RiffanTV',
          })}
          className="min-w-10 min-h-10 rounded-full bg-white/[0.05] hover:bg-[#9146FF]/18 border border-white/[0.1] hover:border-[#9146FF]/45 flex items-center justify-center text-zinc-200 hover:text-white cursor-pointer active:scale-95 transition-all"
        >
          <Search className="w-4.5 h-4.5" />
        </button>

        <button
          type="button"
          data-tv-focusable="true"
          onClick={() => {
            triggerHaptic('light');
            onOpenProfile();
          }}
          aria-label={pickLang(lang, {
            es: 'Menú de perfil',
            ca: 'Menú de perfil',
            en: 'Profile menu',
          })}
          className="min-w-10 min-h-10 flex items-center justify-center cursor-pointer active:scale-95 transition-transform"
        >
          <span
            className="relative w-8 h-8 sm:w-9 sm:h-9 rounded-full border border-[#A78BFA]/50 flex items-center justify-center text-xs font-bold text-white overflow-visible shadow-[0_0_0_2px_rgba(145,70,255,0.34),0_4px_14px_rgba(145,70,255,0.3)]"
            style={{ backgroundColor: profileColor || '#9146FF' }}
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
    </header>
  );
};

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
  useBackInterceptor(open, 'clipbox-nav-drawer', onClose, { priority: 25 });

  useEffect(() => {
    if (!open) return undefined;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const primaryItems: Array<{ id: ClipboxTabKey; label: string; Icon: React.FC<{ className?: string }> }> = [
    { id: 'inicio', label: pickLang(lang, { es: 'Inicio', ca: 'Inici', en: 'Home' }), Icon: Home },
    { id: 'tv', label: pickLang(lang, { es: 'TV en Vivo', ca: 'TV en Directe', en: 'Live TV' }), Icon: Tv },
    { id: 'peliculas', label: pickLang(lang, { es: 'Películas', ca: 'Pel·lícules', en: 'Movies' }), Icon: Film },
    { id: 'series', label: pickLang(lang, { es: 'Series', ca: 'Sèries', en: 'Series' }), Icon: Clapperboard },
    { id: 'futbol', label: pickLang(lang, { es: 'Fútbol', ca: 'Futbol', en: 'Football' }), Icon: Trophy },
    { id: 'mi_lista', label: pickLang(lang, { es: 'Mi lista', ca: 'La meva llista', en: 'My list' }), Icon: Bookmark },
  ];

  const secondaryWorlds: Array<{ world: PrimaryWorldId; label: string; Icon: React.FC<{ className?: string }> }> = [
    { world: 'server', label: pickLang(lang, { es: 'Servidores VIP · Catálogo Total', ca: 'Servidors VIP · Catàleg Total', en: 'VIP Servers · Full Catalog' }), Icon: Server },
    { world: 'clipbox', label: pickLang(lang, { es: 'Bóveda ClipBox', ca: 'Volta ClipBox', en: 'ClipBox Vault' }), Icon: Shield },
    { world: 'sala', label: pickLang(lang, { es: 'Sala con Amigos', ca: 'Sala amb Amics', en: 'Watch Party' }), Icon: Users },
    { world: 'music', label: 'Riffan Music', Icon: Music },
    { world: 'juegos', label: pickLang(lang, { es: 'Juegos', ca: 'Jocs', en: 'Games' }), Icon: Gamepad2 },
    { world: 'elecciones29n', label: 'Especial 29N', Icon: Landmark },
  ];

  return (
    <div className="fixed inset-0 z-[110] flex">
      <div
        aria-hidden="true"
        onClick={onClose}
        className="fixed inset-0 bg-black/75 backdrop-blur-sm animate-fade-in"
      />
      <aside
        role="dialog"
        aria-modal="true"
        aria-label="RiffanTV Navegación"
        className="relative z-10 w-72 max-w-[84vw] h-full bg-[#09090D] border-r border-white/[0.08] flex flex-col justify-between overflow-y-auto custom-scrollbar pt-safe pb-safe"
      >
        <div>
          <div className="h-14 px-4 border-b border-white/[0.08] flex items-center justify-between gap-2">
            <NaimBrandLogo variant="full" size={28} />
            <button
              type="button"
              onClick={onClose}
              aria-label={pickLang(lang, { es: 'Cerrar menú', ca: 'Tancar menú', en: 'Close menu' })}
              className="min-w-11 min-h-11 rounded-xl hover:bg-white/[0.08] flex items-center justify-center text-zinc-300 hover:text-white cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          <nav className="p-3 space-y-1">
            {primaryItems.map(({ id, label, Icon }) => {
              const isActive = activeTab === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => {
                    triggerHaptic('light');
                    onSelectMainTab(id);
                    onClose();
                  }}
                  className={`w-full min-h-11 px-3.5 rounded-xl flex items-center gap-3 text-sm font-semibold cursor-pointer transition-all ${
                    isActive
                      ? 'bg-gradient-to-r from-[#9146FF] to-[#7C3AED] text-white shadow-[0_6px_18px_rgba(145,70,255,0.35)]'
                      : 'text-zinc-200 hover:text-white hover:bg-white/[0.06]'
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
            <p className="px-3 py-1 text-[11px] font-semibold text-zinc-500 uppercase tracking-wider">
              {pickLang(lang, { es: 'Plataforma & Extras', ca: 'Plataforma & Extres', en: 'Platform & Extras' })}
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
                  className={`w-full min-h-11 px-3.5 rounded-xl flex items-center gap-3 text-xs sm:text-sm font-medium cursor-pointer transition-colors ${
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
          <div className="grid grid-cols-4 gap-1 bg-[#141418] p-1 rounded-xl border border-white/[0.06]">
            {(['es', 'ca', 'en', 'zh'] as const).map((code) => (
              <button
                key={code}
                type="button"
                onClick={() => {
                  triggerHaptic('light');
                  onChangeLang(code);
                }}
                className={`min-h-9 rounded-lg text-xs font-bold uppercase cursor-pointer transition-colors ${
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

export const ClipboxBottomNav: React.FC<ClipboxBottomNavProps> = ({
  lang,
  activeTab,
  onSelectTab,
}) => {
  const items: Array<{ id: ClipboxTabKey; label: string; Icon: React.FC<{ className?: string }> }> = [
    { id: 'inicio', label: pickLang(lang, { es: 'Inicio', ca: 'Inici', en: 'Home' }), Icon: Home },
    { id: 'tv', label: 'TV', Icon: Tv },
    { id: 'peliculas', label: pickLang(lang, { es: 'Películas', ca: 'Pelis', en: 'Movies' }), Icon: Film },
    { id: 'series', label: 'Series', Icon: Clapperboard },
    { id: 'futbol', label: pickLang(lang, { es: 'Fútbol', ca: 'Futbol', en: 'Football' }), Icon: Trophy },
    { id: 'mi_lista', label: pickLang(lang, { es: 'Mi lista', ca: 'Llista', en: 'My list' }), Icon: Bookmark },
  ];

  return (
    <nav
      aria-label="Navegación principal RiffanTV"
      className="fixed bottom-0 inset-x-0 z-30 pb-safe bg-[#050508]/95 backdrop-blur-2xl border-t border-[#9146FF]/22 shadow-[0_-8px_28px_rgba(0,0,0,0.75)]"
    >
      <div className="max-w-3xl mx-auto h-[54px] grid grid-cols-6 items-center px-1.5">
        {items.map(({ id, label, Icon }) => {
          const isActive = activeTab === id;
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
              className={`relative min-h-[44px] h-full flex flex-col items-center justify-center gap-0.5 cursor-pointer transition-colors ${
                isActive ? 'text-[#C4B5FD]' : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              {isActive && (
                <span
                  aria-hidden="true"
                  className="absolute top-0 inset-x-3 h-[2px] rounded-full bg-gradient-to-r from-[#9146FF] to-[#38BDF8] shadow-[0_0_10px_rgba(145,70,255,0.75)]"
                />
              )}
              <Icon className={`w-4.5 h-4.5 sm:w-5 sm:h-5 ${isActive ? 'stroke-[2.4] text-[#A78BFA]' : 'stroke-[1.8]'}`} />
              <span className={`text-[10px] sm:text-[11px] font-semibold tracking-tight whitespace-nowrap leading-none ${isActive ? 'text-white' : ''}`}>
                {label}
              </span>
            </button>
          );
        })}
      </div>
    </nav>
  );
};
