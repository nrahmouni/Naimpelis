import React, { useEffect } from 'react';
import {
  Bookmark,
  ChevronLeft,
  Clapperboard,
  Code2,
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
import { NaimBrandLogo } from './NaimBrandLogo';
import { getMonogramInitials } from './MobileViewportGuard';
import { preloadReactLab } from '../utils/reactLabPreload';

export type ClipboxTabKey =
  | 'inicio'
  | 'tv'
  | 'peliculas'
  | 'series'
  | 'futbol'
  | 'music'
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
  onBackStep: () => void;
  onLogoClick: () => void;
  onOpenSearch: () => void;
  onOpenProfile: () => void;
  onOpenReactLab?: () => void;
}

export const ClipboxTopBar: React.FC<ClipboxTopBarProps> = ({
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
  onBackStep,
  onLogoClick,
  onOpenSearch,
  onOpenProfile,
  onOpenReactLab,
}) => {
  const showBackArrow =
    activeWorld !== 'entry' &&
    activeWorld !== 'cine' &&
    activeWorld !== 'tv' &&
    activeWorld !== 'futbol' &&
    activeWorld !== 'server';

  const desktopTabs: Array<{ id: ClipboxTabKey; label: string }> = [
    { id: 'inicio', label: pickLang(lang, { es: 'Inicio', ca: 'Inici', en: 'Home' }) },
    { id: 'peliculas', label: pickLang(lang, { es: 'Cine & Series', ca: 'Cinema & Series', en: 'Movies & Series' }) },
    { id: 'tv', label: pickLang(lang, { es: 'TV en Vivo', ca: 'TV en Directe', en: 'Live TV' }) },
    { id: 'futbol', label: pickLang(lang, { es: 'Fútbol', ca: 'Futbol', en: 'Football' }) },
    { id: 'music', label: 'Riffan Music' },
    { id: 'servidores', label: pickLang(lang, { es: 'Servidores', ca: 'Servidors', en: 'Servers' }) },
  ];

  return (
    <header className="shrink-0 z-30 h-11 sm:h-12 bg-[#080910]/64 backdrop-blur-2xl backdrop-saturate-150 border-b border-white/[0.08] shadow-[0_6px_24px_rgba(0,0,0,0.42),inset_0_1px_0_rgba(255,255,255,0.06)] supports-[backdrop-filter]:bg-[#080910]/55">
      <div className="max-w-[1440px] mx-auto h-full px-2.5 sm:px-5 flex items-center justify-between gap-2">
        {/* Zone 1: Menu + Brand (+ contextual back) */}
        <div className="flex items-center gap-1.5 min-w-0 shrink-0">
          <button
            type="button"
            data-tv-focusable="true"
            onClick={() => {
              triggerHaptic('light');
              onOpenDrawer();
            }}
            aria-label={pickLang(lang, { es: 'Abrir menú', ca: 'Obrir menú', en: 'Open menu' })}
            className="w-8.5 h-8.5 sm:w-9 sm:h-9 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.09] flex items-center justify-center text-zinc-200 hover:text-white cursor-pointer active:scale-95 transition-all shrink-0"
          >
            <Menu className="w-4 h-4" />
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
              className="w-8.5 h-8.5 sm:w-9 sm:h-9 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.09] flex items-center justify-center text-zinc-300 hover:text-white cursor-pointer active:scale-95 transition-all shrink-0"
            >
              <ChevronLeft className="w-4 h-4" />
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
            className="h-8.5 px-1 flex items-center cursor-pointer active:scale-95 transition-transform shrink-0"
          >
            <NaimBrandLogo variant="full" size={22} />
          </button>
        </div>

        {/* Zone 2: Clean Single-Line Primary Nav (Desktop md+) */}
        {onSelectTab && (
          <nav
            aria-label={pickLang(lang, {
              es: 'Secciones principales',
              ca: 'Seccions principals',
              en: 'Primary sections',
            })}
            className="hidden md:flex items-center gap-0.5 min-w-0"
          >
            {desktopTabs.map(({ id, label }) => {
              const isActive = activeTab === id;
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
                  className={`relative h-8.5 px-3 rounded-lg text-[13px] font-medium whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                    isActive
                      ? 'text-white bg-white/[0.09] font-semibold'
                      : 'text-zinc-300/80 hover:text-white hover:bg-white/[0.05]'
                  }`}
                >
                  <span>{label}</span>
                  {isActive && (
                    <span
                      aria-hidden="true"
                      className="absolute bottom-0 inset-x-2.5 h-[2px] rounded-full bg-[#9146FF]"
                    />
                  )}
                </button>
              );
            })}
          </nav>
        )}

        {/* Zone 3: Consolidated Search, React Lab, Optional Watch Party & Profile */}
        <div className="flex items-center gap-1.5 shrink-0">
          {onOpenReactLab && (
            <button
              type="button"
              data-tv-focusable="true"
              onPointerEnter={() => preloadReactLab()}
              onClick={() => {
                triggerHaptic('medium');
                onOpenReactLab();
              }}
              className="hidden sm:inline-flex h-8.5 px-2.5 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-400/35 items-center gap-1.5 text-xs font-semibold text-emerald-300 hover:text-emerald-200 whitespace-nowrap shrink-0 cursor-pointer transition-all"
            >
              <Code2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
              <span>React Lab</span>
            </button>
          )}

          {onOpenSala && (
            <button
              type="button"
              data-tv-focusable="true"
              onClick={() => {
                triggerHaptic('light');
                onOpenSala();
              }}
              className="hidden sm:inline-flex h-8.5 px-2.5 rounded-xl bg-white/[0.06] hover:bg-[#9146FF]/20 border border-white/[0.09] hover:border-[#9146FF]/45 items-center gap-1.5 text-xs font-semibold text-zinc-200 hover:text-white whitespace-nowrap shrink-0 cursor-pointer transition-all"
            >
              <Users className="w-3.5 h-3.5 text-[#A78BFA] shrink-0" />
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
              onOpenSearch();
            }}
            aria-label={pickLang(lang, {
              es: 'Buscar en RiffanTV',
              ca: 'Cercar a RiffanTV',
              en: 'Search RiffanTV',
            })}
            className="h-8.5 px-2.5 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.09] flex items-center gap-1.5 text-zinc-200 hover:text-white cursor-pointer active:scale-95 transition-all whitespace-nowrap shrink-0"
          >
            <Search className="w-3.5 h-3.5 shrink-0" />
            <span className="hidden lg:inline text-xs font-medium text-zinc-300">
              {pickLang(lang, { es: 'Buscar', ca: 'Cercar', en: 'Search' })}
            </span>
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
            className="w-8.5 h-8.5 sm:w-9 sm:h-9 flex items-center justify-center cursor-pointer active:scale-95 transition-transform shrink-0"
          >
            <span
              className="relative w-7.5 h-7.5 rounded-full border border-white/25 flex items-center justify-center text-[11px] font-bold text-white shadow-sm"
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
                  className="absolute -top-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-[#38BDF8] ring-2 ring-[#07080C]"
                />
              )}
            </span>
          </button>
        </div>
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
  onOpenCreatorStudio?: () => void;
  onOpenReactLab?: () => void;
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
  onOpenCreatorStudio,
  onOpenReactLab,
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

  const primaryItems: Array<{
    id: ClipboxTabKey;
    label: string;
    Icon: React.FC<{ className?: string }>;
  }> = [
    { id: 'inicio', label: pickLang(lang, { es: 'Inicio', ca: 'Inici', en: 'Home' }), Icon: Home },
    { id: 'peliculas', label: pickLang(lang, { es: 'Cine & Series', ca: 'Cinema & Series', en: 'Movies & Series' }), Icon: Film },
    { id: 'tv', label: pickLang(lang, { es: 'TV en Vivo', ca: 'TV en Directe', en: 'Live TV' }), Icon: Tv },
    { id: 'futbol', label: pickLang(lang, { es: 'Fútbol y Deportes', ca: 'Futbol i Esports', en: 'Football' }), Icon: Trophy },
    { id: 'music', label: 'Riffan Music', Icon: Music },
    { id: 'mi_lista', label: pickLang(lang, { es: 'Mi lista', ca: 'La meva llista', en: 'My list' }), Icon: Bookmark },
  ];

  const secondaryWorlds: Array<{
    world: PrimaryWorldId;
    label: string;
    Icon: React.FC<{ className?: string }>;
  }> = [
    { world: 'server', label: pickLang(lang, { es: 'Servidores VIP', ca: 'Servidors VIP', en: 'VIP Servers' }), Icon: Server },
    { world: 'drive', label: pickLang(lang, { es: 'Mi Drive · Resúmenes', ca: 'El meu Drive · Resums', en: 'My Drive · Recaps' }), Icon: HardDrive },
    { world: 'sala', label: pickLang(lang, { es: 'Sala con Amigos', ca: 'Sala amb Amics', en: 'Watch Party' }), Icon: Users },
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
            <NaimBrandLogo variant="full" size={26} />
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
                  className={`w-full min-h-11 px-3.5 rounded-xl flex items-center gap-3 text-sm font-semibold cursor-pointer transition-colors ${
                    isActive
                      ? 'bg-[#9146FF] text-white'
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
            <button
              type="button"
              onClick={() => {
                triggerHaptic('medium');
                onClose();
                if (onOpenReactLab) {
                  onOpenReactLab();
                } else if (typeof window !== 'undefined') {
                  window.history.pushState({}, '', '/react');
                  window.dispatchEvent(new PopStateEvent('popstate'));
                }
              }}
              className="w-full min-h-11 px-3.5 rounded-xl flex items-center justify-between gap-2 text-xs sm:text-sm font-semibold text-emerald-100 bg-emerald-950/40 hover:bg-emerald-900/50 border border-emerald-500/35 cursor-pointer transition-colors"
            >
              <span className="flex items-center gap-3 min-w-0">
                <Code2 className="w-4 h-4 shrink-0 text-emerald-400" />
                <span className="truncate">
                  {pickLang(lang, { es: 'React & TS Architecture Lab', ca: 'React & TS Architecture Lab', en: 'React & TS Architecture Lab' })}
                </span>
              </span>
              <span className="text-[10px] font-mono text-emerald-400 font-bold shrink-0">LEARN</span>
            </button>
            {onOpenCreatorStudio && (
              <button
                type="button"
                onClick={() => {
                  triggerHaptic('medium');
                  onClose();
                  onOpenCreatorStudio();
                }}
                className="w-full min-h-11 px-3.5 rounded-xl flex items-center justify-between gap-2 text-xs sm:text-sm font-semibold text-violet-100 bg-violet-600/20 hover:bg-violet-600/30 border border-violet-400/35 cursor-pointer transition-colors"
              >
                <span className="flex items-center gap-3 min-w-0">
                  <Clapperboard className="w-4 h-4 shrink-0 text-violet-300" />
                  <span className="truncate">
                    {pickLang(lang, { es: 'Estudio de Vídeo Pro', ca: 'Estudi de Vídeo Pro', en: 'Pro Video Studio' })}
                  </span>
                </span>
                <span className="text-[10px] font-mono text-violet-300 shrink-0">PRO</span>
              </button>
            )}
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
  const items: Array<{
    id: ClipboxTabKey;
    label: string;
    Icon: React.FC<{ className?: string }>;
  }> = [
    { id: 'inicio', label: pickLang(lang, { es: 'Inicio', ca: 'Inici', en: 'Home' }), Icon: Home },
    { id: 'tv', label: 'TV', Icon: Tv },
    { id: 'futbol', label: pickLang(lang, { es: 'Fútbol', ca: 'Futbol', en: 'Football' }), Icon: Trophy },
    { id: 'peliculas', label: pickLang(lang, { es: 'Cine', ca: 'Cinema', en: 'Movies' }), Icon: Film },
    { id: 'music', label: 'Music', Icon: Music },
  ];

  return (
    <nav
      aria-label="Navegación móvil RiffanTV"
      className="md:hidden fixed bottom-0 inset-x-0 z-30 pb-safe bg-[#06060A]/96 backdrop-blur-xl border-t border-white/[0.08]"
    >
      <div className="max-w-lg mx-auto h-[54px] grid grid-cols-5 items-center px-1">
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
              className={`relative min-h-[44px] h-full flex flex-col items-center justify-center gap-0.5 cursor-pointer transition-colors ${
                isActive ? 'text-[#C4B5FD]' : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              {isActive && (
                <span
                  aria-hidden="true"
                  className="absolute top-0 inset-x-3 h-[2px] rounded-full bg-[#9146FF]"
                />
              )}
              <Icon className={`w-4.5 h-4.5 ${isActive ? 'stroke-[2.3] text-[#A78BFA]' : 'stroke-[1.8]'}`} />
              <span
                className={`text-[10px] font-semibold tracking-tight whitespace-nowrap leading-none ${
                  isActive ? 'text-white' : ''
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
};
