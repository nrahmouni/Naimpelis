import {shouldHandleNavigation,tabHref} from '../utils/semanticNavigation';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { useIsOwnerFullAccess } from '../hooks/useOwnerAccess';
import {
  Bot,
  Clapperboard,
  Grid2x2,
  HardDrive,
  Menu,
  MoreHorizontal,
  Search,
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
  | 'cinestudio'
  | 'reelsstudio'
  | 'moneyprinter'
  | 'cinetic'
  | 'aichat'
  | 'world2code'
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
  if (activeWorld === 'cinestudio') return 'cinestudio';
  if (activeWorld === 'reelsstudio') return 'reelsstudio';
  if (activeWorld === 'moneyprinter') return 'moneyprinter';
  if (activeWorld === 'cinetic') return 'cinetic';
  if (activeWorld === 'aichat') return 'aichat';
  if (activeWorld === 'world2code') return 'world2code';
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
  isScrolled?: boolean;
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
  onBackStep: _onBackStep,
  onLogoClick,
  onOpenSearch,
  onOpenProfile,
  hiddenOnMobile = false,
  isScrolled = false,
  onOpenRiffi,
}) => {
  const reduceMotion = useReducedMotion();
  const isOwner = useIsOwnerFullAccess();
  const [avatarFailed, setAvatarFailed] = useState(false);

  useEffect(() => {
    setAvatarFailed(false);
  }, [photoURL]);
  const desktopTabs = useMemo<Array<{ id: ClipboxTabKey; label: string }>>(
    () => [
      { id: 'inicio', label: pickLang(lang, { es: 'Inicio', ca: 'Inici', en: 'Home' }) },
      { id: 'peliculas', label: pickLang(lang, { es: 'Cine', ca: 'Cinema', en: 'Cinema' }) },
      { id: 'tv', label: pickLang(lang, { es: 'TV', ca: 'TV', en: 'TV' }) },
      { id: 'futbol', label: pickLang(lang, { es: 'Deportes', ca: 'Esports', en: 'Sports' }) },
      { id: 'music', label: pickLang(lang, { es: 'Música', ca: 'Música', en: 'Music' }) },
      ...(isOwner
        ? [{ id: 'juegos' as const, label: pickLang(lang, { es: 'Juegos', ca: 'Jocs', en: 'Games' }) }]
        : []),
    ],
    [lang, isOwner]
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
      data-scrolled={isScrolled ? 'true' : 'false'}
      className={`rtv-premium-header relative shrink-0 z-40 h-12 md:h-14 transition-[background-color,border-color,box-shadow] duration-200 ${
        hiddenOnMobile ? 'hidden md:block' : ''
      }`}
    >
      <canvas className="rtv-header-light" width="1" height="1" aria-hidden="true" />
      <div className="max-w-[1600px] mx-auto h-full px-2.5 sm:px-6 lg:px-8 flex items-center justify-between gap-4">
        {/* Zone 1: Fixed-position navigation trigger + Brand */}
        <div className="flex items-center gap-1 min-w-0 shrink-0">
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
            className="lg:hidden w-11 h-11 rounded-full bg-transparent hover:bg-white/[0.08] flex items-center justify-center text-zinc-200 hover:text-white cursor-pointer transition-colors shrink-0"
          >
            <Menu className="w-[18px] h-[18px] pointer-events-none" aria-hidden="true" />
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
            className="rtv-header-brand h-10 px-1 flex items-center cursor-pointer active:scale-95 transition-transform shrink-0"
          >
            <span className="sm:hidden flex items-center">
              <RiffanBrandLogo variant="wordmark" size={24} withFrame={false} />
            </span>
            <span className="hidden sm:flex items-center">
              <RiffanBrandLogo variant="wordmark" size={28} withFrame={false} />
            </span>
          </a>
        </div>

        {/* Zone 2: Clean single-layer top nav track (Desktop md+) */}
        {onSelectTab && (
          <nav
            aria-label={pickLang(lang, {
              es: 'Secciones principales',
              ca: 'Seccions principals',
              en: 'Primary sections',
            })}
            className="rtv-desktop-tabs hidden md:flex items-center gap-1 min-w-0 overflow-x-auto rtv-nav-scroll"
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
                  className={`relative h-9 px-3.5 rounded-lg text-[13px] tracking-[-0.005em] whitespace-nowrap shrink-0 cursor-pointer transition-colors flex items-center ${
                    isActive
                      ? 'text-white font-semibold'
                      : 'text-zinc-400 font-medium hover:text-white'
                  }`}
                >
                  {isActive && (
                    <motion.span
                      layoutId={reduceMotion ? undefined : 'rtv-desktop-top-pill'}
                      transition={
                        reduceMotion
                          ? { duration: 0 }
                          : { type: 'spring', stiffness: 460, damping: 38 }
                      }
                      aria-hidden="true"
                      className="absolute inset-x-2 bottom-0.5 h-[2px] rounded-full bg-white"
                    />
                  )}
                  <span className="relative z-10">{label}</span>
                </a>
              );
            })}
          </nav>
        )}

        {/* Zone 3: Consolidated Glass Search, Optional Watch Party & Profile */}
        <div className="rtv-head-tools flex items-center gap-1.5 shrink-0">
          {isOwner && onSelectTab && (
            <a
              href={tabHref('cinestudio')}
              data-testid="header-cinestudio"
              data-tv-focusable="true"
              aria-label="CineStudio"
              title="CineStudio"
              aria-current={activeTab === 'cinestudio' ? 'page' : undefined}
              onClick={e => {
                if (!shouldHandleNavigation(e)) return;
                e.preventDefault();
                triggerHaptic('light');
                onSelectTab('cinestudio');
              }}
              className="rtv-header-studio items-center justify-center gap-2 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <RiffanStudioIcon className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>CineStudio</span>
            </a>
          )}
          {onOpenSala && (
            <button
              type="button"
              data-tv-focusable="true"
              onClick={() => {
                triggerHaptic('light');
                onOpenSala();
              }}
              className="rtv-header-party hidden xl:inline-flex h-9 px-3 rounded-full bg-white/[0.07] hover:bg-white/[0.13] border border-white/[0.08] items-center gap-1.5 text-xs font-medium text-zinc-200 hover:text-white whitespace-nowrap shrink-0 cursor-pointer active:scale-95 transition-all"
            >
              <RiffanPartyIcon className="w-3.5 h-3.5 text-zinc-300 shrink-0" />
              <span className="tabular-nums">
                {sessionMode === 'party'
                  ? `Sala · ${Math.max(1, participantsCount)}`
                  : pickLang(lang, { es: 'Sala', ca: 'Sala', en: 'Party' })}
              </span>
            </button>
          )}

          {isOwner && onOpenRiffi && (
            <button
              type="button"
              className="hidden md:flex items-center justify-center gap-1.5 h-9 min-w-9 xl:px-3 rounded-full bg-white/[0.07] hover:bg-white/[0.14] border border-white/[0.08] text-violet-300 active:scale-95 transition-all cursor-pointer"
              onClick={onOpenRiffi}
              aria-label="Riffi"
              title="Riffi"
            >
              <Bot size={17} />
              <span className="hidden xl:inline text-xs font-bold">Riffi</span>
            </button>
          )}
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
            className="w-11 h-11 lg:w-[272px] xl:w-[340px] lg:h-10 lg:px-3.5 rounded-full bg-white/[0.06] hover:bg-white/[0.11] border border-white/[0.09] hover:border-white/[0.16] flex items-center justify-center lg:justify-start gap-2.5 text-zinc-300 hover:text-white cursor-pointer transition-colors whitespace-nowrap shrink-0"
          >
            <Search className="w-4 h-4 shrink-0 text-zinc-400" aria-hidden="true" />
            <span className="hidden lg:inline text-[13px] font-medium text-zinc-400 truncate">
              {pickLang(lang, {
                es: 'Buscar películas, series, canales...',
                ca: 'Cercar pel·lícules, sèries, canals...',
                en: 'Search movies, series, channels...',
              })}
            </span>
            <kbd
              aria-hidden="true"
              className="hidden lg:inline-flex items-center justify-center ml-auto h-5 min-w-5 px-1.5 rounded bg-white/[0.07] border border-white/[0.1] text-[11px] font-mono text-zinc-400"
            >
              /
            </kbd>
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
              className="lg:hidden w-11 h-11 rounded-full bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.09] flex items-center justify-center text-zinc-200 hover:text-white cursor-pointer transition-colors shrink-0"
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
            className="h-11 min-w-11 px-0.5 rounded-full hover:bg-white/[0.08] flex items-center justify-center cursor-pointer transition-colors shrink-0"
          >
            <span
              className="relative w-8 h-8 rounded-full flex items-center justify-center text-[11px] font-bold text-white tracking-tight ring-1 ring-white/20 shadow-sm overflow-hidden"
              style={
                !photoURL || avatarFailed
                  ? {
                      background: profileColor
                        ? `linear-gradient(135deg, ${profileColor}, #271546)`
                        : 'linear-gradient(135deg, #7C3AED 0%, #3B1869 100%)',
                    }
                  : undefined
              }
            >
              {photoURL && !avatarFailed ? (
                <img
                  src={photoURL}
                  alt={profileName}
                  onError={() => setAvatarFailed(true)}
                  className="w-full h-full object-cover rounded-full"
                />
              ) : (
                <span>{getMonogramInitials(profileName)}</span>
              )}
              {unreadNotificationsCount > 0 && (
                <span
                  aria-hidden="true"
                  className="absolute top-0 right-0 w-2.5 h-2.5 rounded-full bg-[#38BDF8] ring-2 ring-[#000000]"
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
  const reduceMotion = useReducedMotion();
  const isOwner = useIsOwnerFullAccess();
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
    ...(isOwner
      ? [{ id: 'juegos' as const, label: pickLang(lang, { es: 'Juegos', ca: 'Jocs', en: 'Games' }), Icon: RiffanGamesIcon }]
      : []),
    { id: 'mi_lista', label: pickLang(lang, { es: 'Mi lista', ca: 'La meva llista', en: 'My list' }), Icon: RiffanWatchlistIcon },
  ];

  const creativeAndSocialWorlds: Array<{
    world: PrimaryWorldId;
    label: string;
    subtitle: string;
    Icon: React.FC<RiffanIconProps>;
  }> = [
    ...(isOwner
      ? [
          {
            world: 'cinestudio' as const,
            label: 'CineStudio',
            subtitle: pickLang(lang, { es: 'Crea vídeos y clips de películas', ca: 'Crea vídeos i clips de pel·lícules', en: 'Create movie videos and clips' }),
            Icon: RiffanStudioIcon,
          },
          {
            world: 'reelsstudio' as const,
            label: 'ReelsStudio',
            subtitle: pickLang(lang, { es: 'Crea reels verticales', ca: 'Crea reels verticals', en: 'Create vertical reels' }),
            Icon: Clapperboard,
          },
          {
            world: 'moneyprinter' as const,
            label: 'MoneyPrinter Turbo',
            subtitle: pickLang(lang, { es: 'Vídeos cortos automáticos gratis', ca: 'Vídeos curts automàtics gratuïts', en: 'Automatic free short videos' }),
            Icon: Clapperboard,
          },
          {
            world: 'cinetic' as const,
            label: 'Cinetic Studio',
            subtitle: pickLang(lang, { es: 'Anima la idea, monta música y edita el código', ca: 'Anima la idea, munta música i edita el codi', en: 'Animate the idea, score it, edit the code' }),
            Icon: Clapperboard,
          },
          {
            world: 'aichat' as const,
            label: 'AICHAT',
            subtitle: pickLang(lang, { es: 'Chat con todas tus IAs gratuitas', ca: 'Xat amb totes les teves IAs gratuïtes', en: 'Chat with every free AI model' }),
            Icon: Bot,
          },
        ]
      : []),
    {
      world: 'world2code',
      label: 'World2Code',
      subtitle: pickLang(lang, { es: 'Mundos 3D jugables y estudio con IA', ca: 'Mons 3D jugables i estudi amb IA', en: 'Playable 3D worlds and AI studio' }),
      Icon: RiffanGamesIcon,
    },
    {
      world: 'sala',
      label: pickLang(lang, { es: 'Ver en compañía', ca: 'Veure en companyia', en: 'Watch together' }),
      subtitle: pickLang(lang, { es: 'Salas sincronizadas con chat', ca: 'Sales sincronitzades amb xat', en: 'Synced rooms with chat' }),
      Icon: RiffanPartyIcon,
    },
  ];

  const sourceAndSpecialWorlds: Array<{
    world: PrimaryWorldId;
    label: string;
    Icon: React.FC<{ className?: string }>;
  }> = isOwner
    ? [
        { world: 'drive', label: pickLang(lang, { es: 'Mi Drive y resúmenes', ca: 'El meu Drive i resums', en: 'My Drive & recaps' }), Icon: HardDrive },
      ]
    : [];

  const languageOptions: Array<{ code: AppLanguage; label: string }> = [
    { code: 'es', label: 'Español' },
    { code: 'ca', label: 'Català' },
    { code: 'en', label: 'English' },
    { code: 'zh', label: '中文' },
    { code: 'rif', label: 'Tarifit' },
  ];

  return (
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-[110] flex">
          <motion.div
            aria-hidden="true"
            initial={reduceMotion ? false : { opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={reduceMotion ? undefined : { opacity: 0 }}
            transition={{ duration: 0.2 }}
            onClick={onClose}
            className="fixed inset-0 bg-black/75 backdrop-blur-md"
          />
          <motion.aside
            id="rtv-clipbox-drawer"
            ref={drawerRef}
            role="dialog"
            aria-modal="true"
            aria-label={pickLang(lang, { es: "Navegación RiffanTV", ca: "Navegació RiffanTV", en: "RiffanTV navigation" })}
            tabIndex={-1}
            initial={reduceMotion ? false : { x: '-100%' }}
            animate={{ x: 0 }}
            exit={reduceMotion ? undefined : { x: '-100%' }}
            transition={reduceMotion ? { duration: 0 } : { type: 'spring', stiffness: 400, damping: 38 }}
            className="relative z-10 w-[312px] max-w-[86vw] h-full rtv-nav-drawer flex flex-col justify-between overflow-y-auto custom-scrollbar pt-safe pb-safe outline-none"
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

          <nav className="px-3 space-y-1" aria-label={pickLang(lang, { es: 'Secciones', ca: 'Seccions', en: 'Sections' })}>
            <p className="px-2.5 pb-1 text-[11px] font-semibold uppercase tracking-[0.06em] text-zinc-500">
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
                  className={`w-full min-h-11 px-3 rounded-xl flex items-center gap-3 text-sm cursor-pointer transition-colors border ${
                    isActive
                      ? 'bg-white/[0.11] border-white/[0.12] text-white font-semibold'
                      : 'border-transparent text-zinc-300 font-medium hover:text-white hover:bg-white/[0.06]'
                  }`}
                >
                  <Icon className="w-4.5 h-4.5 shrink-0" />
                  <span className="truncate">{label}</span>
                </button>
              );
            })}
          </nav>

          <div className="px-3 space-y-1">
            <p className="px-2.5 pb-1 text-[11px] font-semibold uppercase tracking-[0.06em] text-zinc-500">
              {pickLang(lang, { es: isOwner ? 'Crear y compartir' : 'Compartir', ca: isOwner ? 'Crear i compartir' : 'Compartir', en: isOwner ? 'Create & share' : 'Share' })}
            </p>
            {creativeAndSocialWorlds.map(({ world, label, subtitle, Icon }) => {
              const isActive = activeWorld === world;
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
                  className={`w-full min-h-12 px-3 py-2 rounded-xl flex items-center gap-3 text-left cursor-pointer transition-colors border ${
                    isActive
                      ? 'bg-white/[0.11] border-white/[0.12] text-white'
                      : 'border-transparent text-zinc-300 hover:text-white hover:bg-white/[0.06]'
                  }`}
                >
                  <Icon className="w-4.5 h-4.5 shrink-0 text-[var(--brand-glow)]" />
                  <span className="min-w-0">
                    <span className="block text-sm font-medium leading-tight truncate">{label}</span>
                    <span className="block text-xs text-zinc-400 truncate">{subtitle}</span>
                  </span>
                </button>
              );
            })}
          </div>

          {sourceAndSpecialWorlds.length > 0 && (
          <div className="px-3 pb-2 space-y-1">
            <p className="px-2.5 pb-1 text-[11px] font-semibold uppercase tracking-[0.06em] text-zinc-500">
              {pickLang(lang, { es: 'Biblioteca', ca: 'Biblioteca', en: 'Library' })}
            </p>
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
                  className={`w-full min-h-11 px-3 rounded-xl flex items-center gap-3 text-sm cursor-pointer transition-colors border ${
                    isActive
                      ? 'bg-white/[0.11] border-white/[0.12] text-white font-semibold'
                      : 'border-transparent text-zinc-300 font-medium hover:text-white hover:bg-white/[0.06]'
                  }`}
                >
                  <Icon
                    className={`w-4 h-4 shrink-0 ${
                      isActive ? 'text-[var(--brand-glow)]' : 'text-zinc-400'
                    }`}
                  />
                  <span className="truncate">{label}</span>
                </button>
              );
            })}
          </div>
          )}
        </div>

        <div className="p-3 border-t border-white/[0.12] space-y-3 bg-white/[0.03]">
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
            <span>{pickLang(lang, { es: 'Ajustes', ca: 'Ajustos', en: 'Settings' })}</span>
          </button>

          <div className="px-1 pt-0.5 flex items-center justify-between text-[11px] text-zinc-500">
            <span data-testid="drawer-app-version" className="font-mono tabular-nums">
              {formatFooterVersionLabel()}
            </span>
          </div>
        </div>
      </motion.aside>
        </div>
      )}
    </AnimatePresence>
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
  const reduceMotion = useReducedMotion();
  const isOwner = useIsOwnerFullAccess();
  const moreDialogRef=useRef<HTMLDivElement>(null);
  useFocusTrap(moreOpen,()=>setMoreOpen(false),moreDialogRef);
  useBackInterceptor(moreOpen,'clipbox-more-navigation',()=>setMoreOpen(false),{priority:35,lockScroll:true});

  const items = useMemo<
    Array<{
      id: 'inicio' | 'peliculas' | 'tv' | 'futbol' | 'music' | 'cinestudio';
      label: string;
      Icon: React.FC<RiffanIconProps>;
    }>
  >(
    () => [
      { id: 'inicio', label: pickLang(lang, { es: 'Inicio', ca: 'Inici', en: 'Home' }), Icon: RiffanHomeIcon },
      { id: 'peliculas', label: pickLang(lang, { es: 'Cine', ca: 'Cinema', en: 'Cinema' }), Icon: RiffanCinemaIcon },
      { id: 'tv', label: 'TV', Icon: RiffanTvIcon },
      { id: 'futbol', label: pickLang(lang, { es: 'Deportes', ca: 'Esports', en: 'Sports' }), Icon: RiffanSportsIcon },
      ...(isOwner
        ? [{ id: 'cinestudio' as const, label: 'CineStudio', Icon: RiffanStudioIcon }]
        : [{ id: 'music' as const, label: pickLang(lang, { es: 'Música', ca: 'Música', en: 'Music' }), Icon: RiffanMusicIcon }]),
    ],
    [lang, isOwner]
  );

  const isMoreSectionActive =
    moreOpen ||
    activeTab === 'reelsstudio' ||
    activeTab === 'moneyprinter' ||
    activeTab === 'cinetic' ||
    activeTab === 'aichat' ||
    activeTab === 'world2code' ||
    (isOwner && activeTab === 'music') ||
    activeTab === 'trailers' ||
    activeTab === 'juegos' ||
    activeTab === 'mi_lista' ||
    activeTab === 'sala' ||
    activeTab === 'servidores';

  useEffect(() => {
    if (!moreOpen) return undefined;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMoreOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [moreOpen]);
  const moreDestinations: Array<{
    id: ClipboxTabKey | 'ajustes';
    label: string;
    subtitle: string;
    Icon: React.FC<{ className?: string }>;
  }> = [
    ...(isOwner
      ? [
          {
            id: 'reelsstudio' as const,
            label: 'ReelsStudio',
            subtitle: pickLang(lang, {
              es: 'Crea y edita reels verticales 9:16',
              ca: 'Crea i edita reels verticals 9:16',
              en: 'Create and edit vertical 9:16 reels',
            }),
            Icon: Clapperboard,
          },
          {
            id: 'moneyprinter' as const,
            label: 'MoneyPrinter Turbo',
            subtitle: pickLang(lang, {
              es: 'Guion IA + stock + voz → MP4',
              ca: 'Guió IA + stock + veu → MP4',
              en: 'AI script + stock + voice → MP4',
            }),
            Icon: Clapperboard,
          },
          {
            id: 'cinetic' as const,
            label: 'Cinetic Studio',
            subtitle: pickLang(lang, {
              es: 'Idea → animación, música y código',
              ca: 'Idea → animació, música i codi',
              en: 'Idea → animation, music and code',
            }),
            Icon: Clapperboard,
          },
          {
            id: 'aichat' as const,
            label: 'AICHAT',
            subtitle: pickLang(lang, {
              es: 'Prueba todos tus modelos de IA gratuitos',
              ca: 'Prova tots els teus models d\'IA gratuïts',
              en: 'Test every free AI model you have',
            }),
            Icon: Bot,
          },
        ]
      : []),
    {
      id: 'world2code',
      label: 'World2Code',
      subtitle: pickLang(lang, {
        es: 'Mundos 3D jugables, Replay, Take over y estudio IA',
        ca: 'Mons 3D jugables, Replay, Take over i estudi IA',
        en: 'Playable 3D worlds, Replay, Take over & AI studio',
      }),
      Icon: RiffanGamesIcon,
    },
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
      <AnimatePresence>
      {moreOpen && (
        <motion.div
          initial={reduceMotion ? false : { opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={reduceMotion ? undefined : { opacity: 0 }}
          transition={{ duration: 0.18 }}
          className="md:hidden fixed inset-0 z-[120] bg-black/72 backdrop-blur-md flex items-end"
          onClick={() => setMoreOpen(false)}
        >
          <motion.div
            ref={moreDialogRef}
            tabIndex={-1}
            role="dialog"
            aria-modal="true"
            aria-label={pickLang(lang, { es: 'Más secciones', ca: 'Més seccions', en: 'More sections' })}
            initial={reduceMotion ? false : { y: 48, opacity: 0.6 }}
            animate={{ y: 0, opacity: 1 }}
            exit={reduceMotion ? undefined : { y: 48, opacity: 0 }}
            transition={reduceMotion ? { duration: 0 } : { type: 'spring', stiffness: 420, damping: 36 }}
            onClick={(e) => e.stopPropagation()}
            className="rtv-more-sheet mg-glass-elevated w-full rounded-t-[28px] px-4 pt-3 pb-[max(1.25rem,env(safe-area-inset-bottom))] space-y-3"
          >
            <div className="mx-auto w-9 h-1 rounded-full bg-white/20 mb-1" aria-hidden="true" />
            <div className="flex items-center justify-between gap-2 pb-1">
              <h2 className="font-display text-base font-bold text-white">
                {pickLang(lang, { es: 'Más en RiffanTV', ca: 'Més a RiffanTV', en: 'More in RiffanTV' })}
              </h2>
              <button
                type="button"
                onClick={() => setMoreOpen(false)}
                aria-label={pickLang(lang, { es: 'Cerrar', ca: 'Tancar', en: 'Close' })}
                className="w-10 h-10 rounded-full bg-white/[0.08] hover:bg-white/[0.14] flex items-center justify-center text-zinc-200 active:scale-90 transition-all cursor-pointer"
              >
                <X className="w-4.5 h-4.5" aria-hidden="true" />
              </button>
            </div>
            <div className="rtv-more-list grid grid-cols-1 gap-2 max-h-[60dvh] overflow-y-auto">
              {isOwner && onOpenRiffi && <button type="button" onClick={()=>{setMoreOpen(false);onOpenRiffi();}} className="w-full min-h-14 px-3.5 py-3 rounded-2xl flex items-center gap-3 text-left bg-violet-500/15 border border-violet-400/30 text-white active:scale-[0.98] transition-all cursor-pointer">
                <Bot className="w-6 h-6 text-violet-300 shrink-0" aria-hidden="true"/>
                <span className="min-w-0"><span className="block text-sm font-bold">Riffi</span><span className="block text-xs text-zinc-300">{pickLang(lang,{es:'Tu mascota 3D · Modo caos',ca:'La teva mascota 3D · Mode caos',en:'Your 3D pet · Chaos mode'})}</span></span>
              </button>}
              {moreDestinations.filter(({ id }) => !items.some((item) => item.id === id)).map(({ id, label, subtitle, Icon }) => {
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
                    className={`w-full min-h-12 px-3.5 py-2.5 rounded-2xl flex items-center gap-3.5 text-left cursor-pointer transition-colors ${
                      selected
                        ? 'bg-white/[0.12] border border-white/[0.18] text-white'
                        : 'bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.06] text-white'
                    }`}
                  >
                    <Icon className="w-5 h-5 text-zinc-200 shrink-0" />
                    <span className="min-w-0">
                      <span className="block text-sm font-semibold text-white leading-tight">{label}</span>
                      <span className="block text-[13px] text-zinc-400 leading-snug break-words">{subtitle}</span>
                    </span>
                  </Destination>
                );
              })}
            </div>
          </motion.div>
        </motion.div>
      )}
      </AnimatePresence>

      <div
        aria-hidden="true"
        className="md:hidden pointer-events-none fixed bottom-0 inset-x-0 h-14 z-20 bg-gradient-to-t from-black/90 via-black/45 to-transparent"
      />
      <nav
        data-testid="app-main-bottom-nav"
        aria-label={pickLang(lang, { es: 'Navegación principal', ca: 'Navegació principal', en: 'Main navigation' })}
        className="rtv-main-bottom-nav md:hidden fixed bottom-0 inset-x-0 z-30 pointer-events-none px-3 pb-[max(8px,env(safe-area-inset-bottom))] flex justify-center"
      >
        <div
          data-count={items.length + (isOwner ? 1 : 0)}
          className="rtv-premium-bottom-nav rtv-floating-tabs pointer-events-auto relative w-full max-w-[404px] h-[54px] p-1 rounded-full grid grid-cols-5 items-center">
          {items.map(({ id, label, Icon }) => {
            const isActive = !moreOpen && (activeTab === id || (id === 'peliculas' && activeTab === 'series'));
            return (
              <a
                key={id}
                href={tabHref(id)}
                data-tv-focusable="true"
                data-nav-id={id}
                onClick={e => {
                  if(!shouldHandleNavigation(e))return;
                  e.preventDefault();
                  triggerHaptic('light');
                  setMoreOpen(false);
                  onSelectTab(id);
                }}
                aria-current={isActive ? 'page' : undefined}
                className={`relative min-w-0 h-full rounded-full flex flex-col items-center justify-center gap-0.5 cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white ${
                  isActive ? 'text-white' : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                {isActive && (
                  <motion.span
                    layoutId={reduceMotion ? undefined : 'rtv-floating-nav-pill'}
                    transition={
                      reduceMotion
                        ? { duration: 0 }
                        : { type: 'spring', stiffness: 460, damping: 34 }
                    }
                    aria-hidden="true"
                    className="rtv-nav-active-pill absolute inset-0.5 rounded-full bg-white/[0.13] border border-white/[0.12]"
                  />
                )}
                <Icon
                  aria-hidden="true"
                  filled={isActive}
                  className={`relative z-10 w-[18px] h-[18px] transition-colors duration-150 ${
                    isActive ? 'text-white' : 'text-zinc-400'
                  }`}
                />
                <span
                  className={`relative z-10 text-[11px] leading-none text-center max-w-full px-0.5 tracking-tight ${
                    isActive ? 'font-semibold text-white' : 'font-medium text-zinc-400'
                  }`}
                >
                  {label}
                </span>
              </a>
            );
          })}

          {isOwner && (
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
            className={`relative min-w-0 h-full rounded-full flex flex-col items-center justify-center gap-0.5 cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white ${
              isMoreSectionActive ? 'text-white' : 'text-zinc-400 hover:text-zinc-200'
            }`}
          >
            {isMoreSectionActive && (
              <motion.span
                layoutId={reduceMotion ? undefined : 'rtv-floating-nav-pill'}
                transition={
                  reduceMotion
                    ? { duration: 0 }
                    : { type: 'spring', stiffness: 460, damping: 34 }
                }
                aria-hidden="true"
                className="rtv-nav-active-pill absolute inset-0.5 rounded-full bg-white/[0.13] border border-white/[0.12]"
              />
            )}
            <Grid2x2
              aria-hidden="true"
              className={`relative z-10 w-[18px] h-[18px] transition-colors duration-150 ${
                isMoreSectionActive ? 'text-white' : 'text-zinc-400'
              }`}
            />
            <span
              className={`relative z-10 text-[11px] leading-none text-center max-w-full px-0.5 tracking-tight ${
                isMoreSectionActive ? 'font-semibold text-white' : 'font-medium text-zinc-400'
              }`}
            >
              {pickLang(lang, { es: 'Más', ca: 'Més', en: 'More' })}
            </span>
          </button>
          )}
        </div>
      </nav>
    </>
  );
});
ClipboxBottomNav.displayName = 'ClipboxBottomNav';
