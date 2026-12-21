import {shouldHandleNavigation,tabHref} from '../utils/semanticNavigation';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Bot,
  Clapperboard,
  Grid2x2,
  HardDrive,
  Landmark,
  Menu,
  MoreHorizontal,
  Radio,
  Search,
  Server,
  Settings,
  X,
} from 'lucide-react';
import type { AppLanguage } from '../types';
import type { CineSubTab, PrimaryWorldId, WorldId } from '../store/useAppStore';
import { pickLang } from '../utils/i18n';
import { triggerHaptic } from '../utils/haptics';
import { useBackInterceptor } from '../lib/backInterceptor';
import { useFocusTrap } from '../utils/useFocusTrap';
import { RiffanBrandLogo } from './NaimBrandLogo';
import { getMonogramInitials } from './MobileViewportGuard';
import { formatFooterVersionLabel } from '../utils/versionSync';
import {
  RiffanCinemaIcon,
  RiffanGamesIcon,
  RiffanHomeIcon,
  RiffanMusicIcon,
  RiffanPartyIcon,
  RiffanSportsIcon,
  RiffanStudioIcon,
  RiffanTvIcon,
  RiffanWatchlistIcon,
  type RiffanNavIconProps as RiffanIconProps,
} from './ui/RiffanNavIcons';

export type ClipboxTabKey =
  | 'inicio'
  | 'tv'
  | 'peliculas'
  | 'series'
  | 'futbol'
  | 'music'
  | 'trailers'
  | 'juegos'
  | 'servidores'
  | 'mi_lista'
  | 'sala';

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
  if (activeWorld === 'trailers') return 'trailers';
  if (activeWorld === 'juegos') return 'juegos';
  if (activeWorld === 'server') return 'servidores';
  if (activeWorld === 'mi_lista') return 'mi_lista';
  if (activeWorld === 'sala') return 'sala';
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
  hiddenOnMobile?: boolean;
  onOpenRiffi?: () => void;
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
  hiddenOnMobile = false,
  onOpenRiffi,
}) => {
  const desktopTabs = useMemo<Array<{ id: ClipboxTabKey; label: string }>>(
    () => [
      { id: 'inicio', label: pickLang(lang, { es: 'Inicio', ca: 'Inici', en: 'Home' }) },
      { id: 'peliculas', label: pickLang(lang, { es: 'Cine', ca: 'Cinema', en: 'Cinema' }) },
      { id: 'tv', label: pickLang(lang, { es: 'TV', ca: 'TV', en: 'TV' }) },
      { id: 'futbol', label: pickLang(lang, { es: 'Deportes', ca: 'Esports', en: 'Sports' }) },
      { id: 'music', label: pickLang(lang, { es: 'Música', ca: 'Música', en: 'Music' }) },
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

  const showCompactMoreTrigger =
    activeWorld === 'cine' ||
    activeWorld === 'tv' ||
    activeWorld === 'futbol' ||
    activeWorld === 'juegos' ||
    activeWorld === 'youtube';

  const header = useRef<HTMLElement>(null);
  useEffect(() => {
    const node = header.current;
    const scroller = node?.parentElement?.querySelector<HTMLElement>('[data-workspace-scroll]');
    if (!node || !scroller) return;
    const update = () => {
      if (scroller.scrollTop > 80) node.toggleAttribute('data-compact', true);
      else if (scroller.scrollTop < 24) node.toggleAttribute('data-compact', false);
    };
    update();
    scroller.addEventListener('scroll', update, { passive: true });
    return () => scroller.removeEventListener('scroll', update);
  }, []);

  return (
    <header ref={header}
      data-testid="app-main-header"
      className={`rtv-premium-header relative shrink-0 z-40 h-[50px] md:h-14 bg-[var(--bg-obsidian)] border-b border-[var(--border-subtle)] ${
        hiddenOnMobile ? 'hidden md:block' : ''
      }`}
    >
      <canvas className="rtv-header-light" width="1" height="1" aria-hidden="true" />
      <div className="max-w-[1600px] mx-auto h-full px-3 sm:px-6 lg:px-8 flex items-center justify-between gap-3">
        {/* Zone 1: Fixed-position navigation trigger + Brand (T-18: zero logo shift) */}
        <div className="flex items-center gap-1.5 min-w-0 shrink-0">
          <button
            type="button"
            data-testid="mobile-menu-trigger"
            data-tv-focusable="true"
            aria-expanded={drawerOpen}
            aria-controls="rtv-clipbox-drawer"
            onClick={(e) => {
              e.stopPropagation();
              triggerHaptic('light');
              onOpenDrawer();
            }}
            title={pickLang(lang, { es: 'Abrir menú', ca: 'Obrir menú', en: 'Open menu' })}
            aria-label={pickLang(lang, { es: 'Abrir menú', ca: 'Obrir menú', en: 'Open menu' })}
            className="lg:hidden min-w-11 min-h-11 w-11 h-11 rounded-xl bg-transparent hover:bg-white/[0.07] flex items-center justify-center text-zinc-300 hover:text-white cursor-pointer active:scale-95 transition-colors shrink-0"
          >
            <Menu className="w-5 h-5 pointer-events-none" aria-hidden="true" />
          </button>

          <a
            href="/"
            data-tv-focusable="true"
            onClick={e => {
              if(!shouldHandleNavigation(e))return;
              e.preventDefault();
              triggerHaptic('light');
              onLogoClick();
            }}
            title="RiffanTV"
            aria-label="RiffanTV — Inicio"
            className="h-11 px-1 flex items-center cursor-pointer shrink-0"
          >
            <RiffanBrandLogo variant="wordmark" size={30} withFrame={false} />
          </a>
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
                <a
                  key={id}
                  href={tabHref(id)}
                  data-tv-focusable="true"
                  aria-current={isActive ? 'page' : undefined}
                  onClick={e => {
                    if(!shouldHandleNavigation(e))return;
                    e.preventDefault();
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
                </a>
              );
            })}
          </nav>
        )}

        {/* Zone 3: Consolidated Search, Optional Watch Party & Profile */}
        <div className="rtv-head-tools flex items-center gap-1.5 shrink-0">
          {onOpenSala && (
            <button
              type="button"
              data-tv-focusable="true"
              onClick={() => {
                triggerHaptic('light');
                onOpenSala();
              }}
              className="rtv-header-party hidden xl:inline-flex h-10 px-3 rounded-xl bg-white/[0.06] hover:bg-white/[0.11] items-center gap-1.5 text-xs font-medium text-zinc-200 hover:text-white whitespace-nowrap shrink-0 cursor-pointer transition-colors"
            >
              <RiffanPartyIcon className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
              <span className="tabular-nums">
                {sessionMode === 'party'
                  ? `Sala · ${Math.max(1, participantsCount)}`
                  : pickLang(lang, { es: 'Sala', ca: 'Sala', en: 'Party' })}
              </span>
            </button>
          )}

          {onOpenRiffi && <button type="button" className="hidden md:flex items-center justify-center gap-2 min-h-11 min-w-11 xl:px-3 rounded-xl text-violet-300 hover:bg-white/10" onClick={onOpenRiffi} aria-label="Riffi" title="Riffi"><Bot size={20}/><span className="hidden xl:inline text-sm font-bold">Riffi</span></button>}
          <button
            type="button"
            data-testid="header-search-trigger"
            data-tv-focusable="true"
            onClick={() => {
              triggerHaptic('light');
              const handled = !window.dispatchEvent(new CustomEvent('rtv:open-section-search', { detail: activeWorld, cancelable: true }));
              if (!handled) onOpenSearch();
            }}
            title={pickLang(lang, { es: 'Buscar (/)', ca: 'Cercar (/)', en: 'Search (/)' })}
            aria-label={pickLang(lang, {
              es: 'Buscar',
              ca: 'Cercar',
              en: 'Search',
            })}
            className="w-11 h-11 lg:w-auto lg:px-3.5 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] flex items-center justify-center lg:justify-start gap-2 text-zinc-200 hover:text-white cursor-pointer active:scale-95 transition-colors whitespace-nowrap shrink-0"
          >
            <Search className="w-4 h-4 shrink-0 text-zinc-300" aria-hidden="true" />
            <span className="hidden lg:inline text-[13px] font-medium">
              {pickLang(lang, { es: 'Buscar', ca: 'Cercar', en: 'Search' })}
            </span>
          </button>

          {showCompactMoreTrigger && (
            <button
              type="button"
              data-testid="header-more-options"
              onClick={(e) => {
                e.stopPropagation();
                triggerHaptic('light');
                window.dispatchEvent(
                  new CustomEvent('rtv:toggle-world-more-menu', { detail: activeWorld })
                );
              }}
              title={pickLang(lang, { es: 'Más opciones', ca: 'Més opcions', en: 'More options' })}
              aria-label={pickLang(lang, { es: 'Más opciones', ca: 'Més opcions', en: 'More options' })}
              className="lg:hidden w-11 h-11 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] flex items-center justify-center text-zinc-200 hover:text-white cursor-pointer active:scale-95 transition-colors shrink-0"
            >
              <MoreHorizontal className="w-4 h-4 pointer-events-none" aria-hidden="true" />
            </button>
          )}

          <button
            type="button"
            data-tv-focusable="true"
            onClick={() => {
              triggerHaptic('light');
              onOpenProfile();
            }}
            title={profileAriaLabel}
            aria-label={profileAriaLabel}
            className="h-11 min-w-11 px-1 rounded-full hover:bg-white/[0.06] flex items-center justify-center cursor-pointer active:scale-95 transition-all shrink-0"
          >
            <span
              className="relative w-8 h-8 rounded-full flex items-center justify-center text-[11px] font-bold text-white tracking-tight ring-1 ring-white/15"
              style={
                !photoURL
                  ? {
                      background: profileColor
                        ? `linear-gradient(135deg, ${profileColor}, #271546)`
                        : 'linear-gradient(135deg, #7C3AED 0%, #3B1869 100%)',
                    }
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
  futbolTab?: string;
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
  futbolTab,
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
    Icon: React.FC<RiffanIconProps>;
  }> = [
    { id: 'inicio', label: pickLang(lang, { es: 'Inicio', ca: 'Inici', en: 'Home' }), Icon: RiffanHomeIcon },
    { id: 'peliculas', label: pickLang(lang, { es: 'Cine', ca: 'Cinema', en: 'Cinema' }), Icon: RiffanCinemaIcon },
    { id: 'tv', label: pickLang(lang, { es: 'TV', ca: 'TV', en: 'TV' }), Icon: RiffanTvIcon },
    { id: 'futbol', label: pickLang(lang, { es: 'Deportes', ca: 'Esports', en: 'Sports' }), Icon: RiffanSportsIcon },
    { id: 'music', label: pickLang(lang,{es:'Música',ca:'Música',en:'Music'}), Icon: RiffanMusicIcon },
    { id: 'juegos', label: pickLang(lang, { es: 'Juegos', ca: 'Jocs', en: 'Games' }), Icon: RiffanGamesIcon },
    { id: 'mi_lista', label: pickLang(lang, { es: 'Mi lista', ca: 'La meva llista', en: 'My list' }), Icon: RiffanWatchlistIcon },
  ];

  const creativeAndSocialWorlds: Array<{
    world: PrimaryWorldId;
    label: string;
    subtitle: string;
    Icon: React.FC<RiffanIconProps>;
  }> = [
    {
      world: 'sala',
      label: pickLang(lang, { es: 'Ver en compañía', ca: 'Veure en companyia', en: 'Watch together' }),
      subtitle: pickLang(lang, { es: 'Ver juntos en tiempo real', ca: 'Veure junts en directe', en: 'Watch together live' }),
      Icon: RiffanPartyIcon,
    },
    {
      world: 'cinestudio',
      label: 'CineStudio',
      subtitle: pickLang(lang, { es: 'Edición y clips', ca: 'Edició i clips', en: 'Clips & studio' }),
      Icon: RiffanStudioIcon,
    },
  ];

  const sourceAndSpecialWorlds: Array<{
    world: PrimaryWorldId;
    label: string;
    Icon: React.FC<{ className?: string }>;
  }> = [
    { world: 'rbtv', label: 'RBTV+ Deportes', Icon: Radio },
    { world: 'server', label: pickLang(lang, { es: 'Servidores VIP', ca: 'Servidors VIP', en: 'VIP Servers' }), Icon: Server },
    { world: 'drive', label: pickLang(lang, { es: 'Mi Drive y resúmenes', ca: 'El meu Drive i resums', en: 'My Drive & recaps' }), Icon: HardDrive },
    { world: 'elecciones29n', label: 'Especial 29N', Icon: Landmark },
  ];

  const languageOptions: Array<{ code: AppLanguage; label: string }> = [
    { code: 'es', label: 'Español' },
    { code: 'ca', label: 'Català' },
    { code: 'en', label: 'English' },
    { code: 'zh', label: '中文' },
    { code: 'rif', label: 'Tarifit' },
  ];

  return (
    <div className="fixed inset-0 z-[110] flex">
      <div
        aria-hidden="true"
        onClick={onClose}
        className="fixed inset-0 bg-black/84"
      />
      <aside
        id="rtv-clipbox-drawer"
        ref={drawerRef}
        role="dialog"
        aria-modal="true"
        aria-label={pickLang(lang, { es: "Navegación RiffanTV", ca: "Navegació RiffanTV", en: "RiffanTV navigation" })}
        tabIndex={-1}
        className="relative z-10 w-[320px] max-w-[88vw] h-full bg-[var(--bg-surface)] border-r border-[var(--border-subtle)] rtv-nav-drawer flex flex-col justify-between overflow-y-auto custom-scrollbar pt-safe pb-safe outline-none"
      >
        <div className="space-y-4">
          <div className="h-16 px-4 border-b border-white/[0.06] flex items-center justify-between gap-2">
            <RiffanBrandLogo variant="full" size={30} withFrame={false} />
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

          {/* Mobile featured sub-brands: Music & Games directly highlighted */}
          <div className="px-3 md:hidden space-y-2">
            <p className="px-2 text-xs font-semibold text-[var(--text-secondary)]">
              {pickLang(lang, { es: 'Universo Riffan', ca: 'Univers Riffan', en: 'Riffan Universe' })}
            </p>
            <div className="grid grid-cols-2 gap-2">
              {primaryItems
                .filter((item) => item.id === 'music' || item.id === 'juegos')
                .map(({ id, label, Icon }) => {
                  const isActive = activeTab === id;
                  const accentClass =
                    id === 'music'
                      ? 'from-[#9146FF]/22 to-[#141418] text-[#D8B4FE]'
                      : 'from-[#A78BFA]/20 to-[#141418] text-[#E9D5FF]';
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
                      className={`p-3.5 rounded-xl bg-gradient-to-br ${accentClass} text-left flex flex-col gap-2 cursor-pointer transition-all ${
                        isActive ? 'ring-1 ring-[#A78BFA]/60' : 'hover:bg-[#1C1C22]'
                      }`}
                    >
                      <Icon className="w-5 h-5" />
                      <span className="text-sm font-bold text-white leading-tight">{label}</span>
                    </button>
                  );
                })}
            </div>
          </div>

          <nav className="px-3 space-y-1" aria-label={pickLang(lang, { es: 'Secciones', ca: 'Seccions', en: 'Sections' })}>
            <p className="px-2 pb-1 text-xs font-semibold text-[var(--text-secondary)]">
              {pickLang(lang, { es: 'Explorar', ca: 'Explorar', en: 'Explore' })}
            </p>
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
                  className={`w-full min-h-11 px-3 rounded-xl flex items-center gap-3 text-sm font-medium cursor-pointer transition-colors ${
                    isActive
                      ? 'bg-white text-zinc-950 font-semibold'
                      : 'text-zinc-200 hover:text-white hover:bg-white/[0.06]'
                  }`}
                >
                  <Icon className="w-4.5 h-4.5 shrink-0" />
                  <span className="truncate">{label}</span>
                </button>
              );
            })}
          </nav>

          <div className="px-3 space-y-1">
            <p className="px-2 pb-1 text-xs font-semibold text-[var(--text-secondary)]">
              {pickLang(lang, { es: 'Social y creación', ca: 'Social i creació', en: 'Social & studio' })}
            </p>
            {creativeAndSocialWorlds.map(({ world, label, subtitle, Icon }) => {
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
                  className={`w-full min-h-12 px-3 py-2 rounded-xl flex items-center gap-3 text-left cursor-pointer transition-colors ${
                    isActive
                      ? 'bg-[var(--brand-primary)]/15 text-white border border-[var(--brand-primary)]/40'
                      : 'text-zinc-200 hover:text-white hover:bg-white/[0.06]'
                  }`}
                >
                  <Icon className="w-4.5 h-4.5 shrink-0 text-[var(--brand-glow)]" />
                  <span className="min-w-0">
                    <span className="block text-sm font-medium leading-tight truncate">{label}</span>
                    <span className="block text-xs text-[var(--text-secondary)] truncate">{subtitle}</span>
                  </span>
                </button>
              );
            })}
          </div>

          <div className="px-3 pb-2 space-y-1">
            <p className="px-2 pb-1 text-xs font-semibold text-[var(--text-secondary)]">
              {pickLang(lang, { es: 'Fuentes y especiales', ca: 'Fonts i especials', en: 'Sources & specials' })}
            </p>
            <a
              href="/seccion/riffanmovies"
              className="w-full min-h-11 px-3 rounded-xl flex items-center gap-3 text-sm font-medium cursor-pointer transition-colors text-zinc-300 hover:text-white hover:bg-white/[0.06] focus-visible:outline focus-visible:outline-2 focus-visible:outline-white"
              onClick={() => triggerHaptic('light')}
            >
              <RiffanCinemaIcon className="w-4 h-4 shrink-0 text-zinc-400" />
              <span className="truncate">RiffanMovies</span>
            </a>
            <a
              href="/seccion/clipbox-apk"
              className="w-full min-h-11 px-3 rounded-xl flex items-center gap-3 text-sm font-medium cursor-pointer transition-colors text-zinc-300 hover:text-white hover:bg-white/[0.06] focus-visible:outline focus-visible:outline-2 focus-visible:outline-white"
              onClick={() => triggerHaptic('light')}
            >
              <RiffanTvIcon className="w-4 h-4 shrink-0 text-zinc-400" />
              <span className="truncate">ClipBox APK</span>
            </a>
            {sourceAndSpecialWorlds.map(({ world, label, Icon }) => {
              const isActive =
                activeWorld === world ||
                (world === 'rbtv' && activeWorld === 'futbol' && futbolTab === 'rbtv');
              return (
                <button
                  key={world}
                  type="button"
                  aria-current={isActive ? 'page' : undefined}
                  onClick={() => {
                    triggerHaptic('light');
                    onSelectWorld(world);
                    onClose();
                  }}
                  className={`w-full min-h-11 px-3 rounded-xl flex items-center gap-3 text-sm font-medium cursor-pointer transition-colors ${
                    isActive
                      ? 'bg-[#F59E0B]/15 text-white border border-[#F59E0B]/35'
                      : 'text-zinc-300 hover:text-white hover:bg-white/[0.06]'
                  }`}
                >
                  <Icon
                    className={`w-4 h-4 shrink-0 ${
                      isActive ? 'text-[#F59E0B]' : 'text-zinc-400'
                    }`}
                  />
                  <span className="truncate">{label}</span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="p-3 border-t border-white/[0.06] space-y-3 bg-[#070709]">
          <div className="space-y-1.5">
            <p className="px-1 text-xs font-medium text-[var(--text-secondary)]">
              {pickLang(lang, { es: 'Idioma de la aplicación', ca: 'Idioma de l’aplicació', en: 'App language' })}
            </p>
            <div
              role="group"
              aria-label={pickLang(lang, { es: 'Idioma', ca: 'Idioma', en: 'Language' })}
              className="flex flex-wrap gap-1.5"
            >
              {languageOptions.map(({ code, label }) => (
                <button
                  key={code}
                  type="button"
                  aria-pressed={lang === code}
                  onClick={() => {
                    triggerHaptic('light');
                    onChangeLang(code);
                  }}
                  className={`min-h-9 px-3 rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
                    lang === code
                      ? 'bg-[var(--brand-primary)] text-white'
                      : 'bg-white/[0.05] text-zinc-300 hover:text-white hover:bg-white/[0.1]'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              onClose();
              onOpenSettings();
            }}
            className="w-full min-h-11 px-3.5 rounded-xl bg-white/[0.05] hover:bg-white/[0.1] flex items-center gap-2.5 text-sm font-semibold text-zinc-100 cursor-pointer transition-colors"
          >
            <Settings className="w-4 h-4 text-zinc-400 shrink-0" />
            <span>{pickLang(lang, { es: 'Configuración', ca: 'Configuració', en: 'Settings' })}</span>
          </button>

          <div className="px-1 pt-0.5 flex items-center justify-between text-[11px] text-zinc-500">
            <span data-testid="drawer-app-version" className="font-mono tabular-nums">
              {formatFooterVersionLabel()}
            </span>
            <span className="text-zinc-600">OLED</span>
          </div>
        </div>
      </aside>
    </div>
  );
};

interface ClipboxBottomNavProps {
  lang: AppLanguage;
  activeTab: ClipboxTabKey | null;
  onSelectTab: (tab: ClipboxTabKey) => void;
  onOpenSettings?: () => void;
  onOpenRiffi?: () => void;
}

export const ClipboxBottomNav: React.FC<ClipboxBottomNavProps> = React.memo(({
  lang,
  activeTab,
  onSelectTab,
  onOpenSettings,
  onOpenRiffi,
}) => {
  const [moreOpen, setMoreOpen] = useState(false);
  const moreDialogRef=useRef<HTMLDivElement>(null);
  useFocusTrap(moreOpen,()=>setMoreOpen(false),moreDialogRef);
  useBackInterceptor(moreOpen,'clipbox-more-navigation',()=>setMoreOpen(false),{priority:35,lockScroll:true});

  const items = useMemo<
    Array<{
      id: 'inicio' | 'peliculas' | 'tv' | 'futbol';
      label: string;
      Icon: React.FC<RiffanIconProps>;
    }>
  >(
    () => [
      { id: 'inicio', label: pickLang(lang, { es: 'Inicio', ca: 'Inici', en: 'Home' }), Icon: RiffanHomeIcon },
      { id: 'peliculas', label: pickLang(lang, { es: 'Cine', ca: 'Cinema', en: 'Cinema' }), Icon: RiffanCinemaIcon },
      { id: 'tv', label: 'TV', Icon: RiffanTvIcon },
      { id: 'futbol', label: pickLang(lang, { es: 'Deportes', ca: 'Esports', en: 'Sports' }), Icon: RiffanSportsIcon },
    ],
    [lang]
  );

  const isMoreSectionActive =
    moreOpen ||
    activeTab === 'music' ||
    activeTab === 'trailers' ||
    activeTab === 'juegos' ||
    activeTab === 'mi_lista' ||
    activeTab === 'sala';

  const selectedPosition = isMoreSectionActive ? 4 : items.findIndex(({ id }) =>
    id === activeTab || (id === 'peliculas' && activeTab === 'series')
  );
  const moreDestinations: Array<{
    id: ClipboxTabKey | 'ajustes';
    label: string;
    subtitle: string;
    Icon: React.FC<{ className?: string }>;
  }> = [
    {
      id: 'music',
      label: pickLang(lang, { es: 'Música', ca: 'Música', en: 'Music' }),
      subtitle: pickLang(lang, { es: 'Canciones, listas y radios', ca: 'Cançons, llistes i ràdios', en: 'Songs, playlists & radio' }),
      Icon: RiffanMusicIcon,
    },
    {
      id: 'trailers',
      label: pickLang(lang, { es: 'Tráilers', ca: 'Tràilers', en: 'Trailers' }),
      subtitle: pickLang(lang, { es: 'Desliza, descubre y mira películas', ca: 'Llisca, descobreix i mira pel·lícules', en: 'Swipe, discover and watch movies' }),
      Icon: Clapperboard,
    },
    {
      id: 'juegos',
      label: pickLang(lang, { es: 'Juegos', ca: 'Jocs', en: 'Games' }),
      subtitle: pickLang(lang, { es: 'Arcade y multijugador', ca: 'Arcade i multijugador', en: 'Arcade & multiplayer' }),
      Icon: RiffanGamesIcon,
    },
    {
      id: 'mi_lista',
      label: pickLang(lang, { es: 'Mi lista', ca: 'La meva llista', en: 'My list' }),
      subtitle: pickLang(lang, { es: 'Guardados, canales e historial', ca: 'Desats, canals i historial', en: 'Saved, channels & history' }),
      Icon: RiffanWatchlistIcon,
    },
    {
      id: 'sala',
      label: pickLang(lang, { es: 'Ver en compañía', ca: 'Veure en companyia', en: 'Watch together' }),
      subtitle: pickLang(lang, { es: 'Salas sincronizadas con chat', ca: 'Sales sincronitzades amb xat', en: 'Synced rooms with chat' }),
      Icon: RiffanPartyIcon,
    },
    {
      id: 'ajustes',
      label: pickLang(lang, { es: 'Ajustes', ca: 'Ajustos', en: 'Settings' }),
      subtitle: pickLang(lang, { es: 'Idioma, reproducción y privacidad', ca: 'Idioma, reproducció i privadesa', en: 'Language, playback & privacy' }),
      Icon: Settings,
    },
  ];

  return (
    <>
      {moreOpen && (
        <div
          className="md:hidden fixed inset-0 z-[120] bg-black/80 flex items-end"
          onClick={() => setMoreOpen(false)}
        >
          <div
            ref={moreDialogRef}
            tabIndex={-1}
            role="dialog"
            aria-modal="true"
            aria-label={pickLang(lang, { es: 'Más secciones', ca: 'Més seccions', en: 'More sections' })}
            onClick={(e) => e.stopPropagation()}
            className="w-full rounded-t-2xl bg-[#0F1016] border-t border-white/12 p-4 pb-[max(1.25rem,env(safe-area-inset-bottom))] space-y-3 shadow-2xl animate-fade-in"
          >
            <div className="flex items-center justify-between gap-2 pb-1">
              <h2 className="font-display text-base font-bold text-white">
                {pickLang(lang, { es: 'Más en RiffanTV', ca: 'Més a RiffanTV', en: 'More in RiffanTV' })}
              </h2>
              <button
                type="button"
                onClick={() => setMoreOpen(false)}
                aria-label={pickLang(lang, { es: 'Cerrar', ca: 'Tancar', en: 'Close' })}
                className="w-11 h-11 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] flex items-center justify-center text-zinc-200 cursor-pointer"
              >
                <X className="w-5 h-5" aria-hidden="true" />
              </button>
            </div>
            <div className="grid grid-cols-1 gap-2 max-h-[60dvh] overflow-y-auto">
              {onOpenRiffi && <button type="button" onClick={()=>{setMoreOpen(false);onOpenRiffi();}} className="w-full min-h-14 px-3.5 py-3 rounded-xl flex items-center gap-3 text-left bg-violet-500/15 border border-violet-400/30 text-white">
                <Bot className="w-6 h-6 text-violet-300 shrink-0" aria-hidden="true"/>
                <span className="min-w-0"><span className="block text-sm font-bold">Riffi</span><span className="block text-xs text-zinc-300">{pickLang(lang,{es:'Tu mascota 3D · Modo caos',ca:'La teva mascota 3D · Mode caos',en:'Your 3D pet · Chaos mode'})}</span></span>
              </button>}
              {moreDestinations.map(({ id, label, subtitle, Icon }) => {
                const selected = id !== 'ajustes' && activeTab === id;
                const Destination=id==='ajustes'?'button':'a';
                return (
                  <Destination
                    key={id}
                    type={id==='ajustes'?'button':undefined}
                    href={id==='ajustes'?undefined:tabHref(id)}
                    aria-current={selected ? 'page' : undefined}
                    onClick={(event:React.MouseEvent<HTMLElement>) => {
                      if(id!=='ajustes'){if(!shouldHandleNavigation(event))return;event.preventDefault();}
                      triggerHaptic('light');
                      setMoreOpen(false);
                      if (id === 'ajustes') {
                        onOpenSettings?.();
                      } else {
                        onSelectTab(id);
                      }
                    }}
                    className={`w-full min-h-13 px-3.5 py-2.5 rounded-xl flex items-center gap-3 text-left cursor-pointer transition-colors ${
                      selected
                        ? 'bg-[#9146FF]/20 border border-[#9146FF]/45 text-white'
                        : 'bg-white/[0.04] hover:bg-white/[0.09] text-white'
                    }`}
                  >
                    <Icon className="w-5 h-5 text-[#C4B5FD] shrink-0" />
                    <span className="min-w-0">
                      <span className="block text-sm font-semibold text-white leading-tight">{label}</span>
                      <span className="block text-[13px] text-[#C2C6D4] truncate">{subtitle}</span>
                    </span>
                  </Destination>
                );
              })}
            </div>
          </div>
        </div>
      )}

      <nav
        aria-label={pickLang(lang, { es: 'Navegación principal', ca: 'Navegació principal', en: 'Main navigation' })}
        className="rtv-premium-bottom-nav rtv-floating-tabs md:hidden fixed bottom-0 inset-x-0 z-30 pb-safe bg-[#050508]/[0.98] border-t border-white/[0.06]"
      >
        <div className="relative max-w-lg mx-auto min-h-[60px] grid grid-cols-5 items-center px-1.5">
          {selectedPosition >= 0 && (
            <span aria-hidden="true" className="rtv-tab-indicator"
              style={{ transform: 'translateX(' + selectedPosition * 100 + '%)' }} />
          )}
          {items.map(({ id, label, Icon }) => {
            const isActive = !moreOpen && (activeTab === id || (id === 'peliculas' && activeTab === 'series'));
            return (
              <a
                key={id}
                href={tabHref(id)}
                data-tv-focusable="true"
                onClick={e => {
                  if(!shouldHandleNavigation(e))return;
                  e.preventDefault();
                  triggerHaptic('light');
                  setMoreOpen(false);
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
                    className="absolute top-0 left-1/2 -translate-x-1/2 w-8 h-[2px] rounded-full bg-gradient-to-r from-[#9146FF] via-[#6366F1] to-[#38BDF8]"
                  />
                )}
                <Icon
                  aria-hidden="true"
                  filled={isActive}
                  className={`w-[21px] h-[21px] transition-colors ${
                    isActive ? 'text-[#C4B5FD]' : 'text-[#A1A6B8]'
                  }`}
                />
                <span
                  className={`text-[12px] leading-tight text-center max-w-full px-0.5 ${
                    isActive ? 'font-semibold text-white' : 'font-medium text-[#A1A6B8]'
                  }`}
                >
                  {label}
                </span>
              </a>
            );
          })}

          <button
            type="button"
            data-tv-focusable="true"
            onClick={() => {
              triggerHaptic('light');
              setMoreOpen((v) => !v);
            }}
            data-selected={isMoreSectionActive}
            aria-expanded={moreOpen}
            aria-haspopup="dialog"
            aria-label={pickLang(lang, { es: 'Más secciones', ca: 'Més seccions', en: 'More sections' })}
            className={`relative min-w-0 min-h-[44px] h-full flex flex-col items-center justify-center gap-1 cursor-pointer transition-colors ${
              isMoreSectionActive ? 'text-white' : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            {isMoreSectionActive && (
              <span
                aria-hidden="true"
                className="absolute top-0 left-1/2 -translate-x-1/2 w-8 h-[2px] rounded-full bg-gradient-to-r from-[#9146FF] via-[#6366F1] to-[#38BDF8]"
              />
            )}
            <Grid2x2
              aria-hidden="true"
              className={`w-[21px] h-[21px] transition-colors ${
                isMoreSectionActive ? 'text-[#C4B5FD]' : 'text-[#A1A6B8]'
              }`}
            />
            <span
              className={`text-[12px] leading-tight text-center max-w-full px-0.5 ${
                isMoreSectionActive ? 'font-semibold text-white' : 'font-medium text-[#A1A6B8]'
              }`}
            >
              {pickLang(lang, { es: 'Más', ca: 'Més', en: 'More' })}
            </span>
          </button>
        </div>
      </nav>
    </>
  );
});
ClipboxBottomNav.displayName = 'ClipboxBottomNav';
