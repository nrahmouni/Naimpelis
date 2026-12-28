import {shouldHandleNavigation,tabHref} from '../utils/semanticNavigation';
import React, { useEffect, useState } from 'react';
import {
  Bookmark,
  Clapperboard,
  Film,
  Gamepad2,
  Home,
  Keyboard,
  Bot,
  Box,
  Music,
  PanelLeftClose,
  PanelLeftOpen,
  Settings,
  Sparkles,
  Trophy,
  Tv,
  User,
  Users,
  Video,
} from 'lucide-react';
import type { AppLanguage } from '../types';
import type { ClipboxTabKey } from './AppClipboxNav';
import { pickLang } from '../utils/i18n';
import { useIsOwnerFullAccess } from '../hooks/useOwnerAccess';
import { triggerHaptic } from '../utils/haptics';
import { openKeyboardShortcutsModal } from './ui/A11yUtilities';

const RAIL_COLLAPSED_STORAGE_KEY = 'rtv_rail_collapsed_v1';

interface Props {
  lang: AppLanguage;
  activeTab: ClipboxTabKey | null;
  onSelectTab: (tab: ClipboxTabKey) => void;
  onSearch: () => void;
  onParty: () => void;
  onOpenSettings?: () => void;
  onOpenProfile?: () => void;
}

/**
 * Persistent adaptive desktop/tablet navigation rail (T-09, T-13, T-14, T-48).
 * Collapsible on desktop (>1024px: 230px <-> 72px) and compact 72px icon rail on tablet.
 */
export function DesktopNavigationRail({
  lang,
  activeTab,
  onSelectTab,
  onParty,
  onOpenSettings,
  onOpenProfile,
}: Props) {
  const isOwner = useIsOwnerFullAccess();
  // A manual preference wins; otherwise the rail adapts to available space.
  const [preference, setPreference] = useState<boolean | null>(() => {
    try {
      const stored = window.localStorage.getItem(RAIL_COLLAPSED_STORAGE_KEY);
      return stored === '1' ? true : stored === '0' ? false : null;
    } catch { return null; }
  });
  const [compact, setCompact] = useState(() => typeof window !== 'undefined' && window.innerWidth < 1280);
  useEffect(() => {
    if (typeof window.matchMedia !== 'function') {
      const update = () => setCompact(window.innerWidth < 1280);
      window.addEventListener('resize', update);
      update();
      return () => window.removeEventListener('resize', update);
    }
    const query = window.matchMedia('(max-width: 1279px)');
    const update = () => setCompact(query.matches);
    update();
    if (query.addEventListener) {
      query.addEventListener('change', update);
      return () => query.removeEventListener('change', update);
    }
    query.addListener(update);
    return () => query.removeListener(update);
  }, []);
  const collapsed = preference ?? compact;
  const toggleRail = () => {
    const next = !collapsed;
    setPreference(next);
    try { window.localStorage.setItem(RAIL_COLLAPSED_STORAGE_KEY, next ? '1' : '0'); } catch {}
  };

  const destinations = [
    { id: 'inicio', icon: Home, text: pickLang(lang, { es: 'Inicio', ca: 'Inici', en: 'Home' }) },
    { id: 'peliculas', icon: Film, text: pickLang(lang, { es: 'Cine', ca: 'Cinema', en: 'Cinema' }) },
    { id: 'tv', icon: Tv, text: pickLang(lang, { es: 'TV', ca: 'TV', en: 'TV' }) },
    { id: 'futbol', icon: Trophy, text: pickLang(lang, { es: 'Deportes', ca: 'Esports', en: 'Sports' }) },
    { id: 'music', icon: Music, text: pickLang(lang, { es: 'Música', ca: 'Música', en: 'Music' }) },
    { id: 'trailers', icon: Clapperboard, text: pickLang(lang, { es: 'Tráilers', ca: 'Tràilers', en: 'Trailers' }) },
    { id: 'world2code', icon: Box, text: 'World2Code' },
    ...(isOwner
      ? [
          { id: 'juegos' as const, icon: Gamepad2, text: pickLang(lang, { es: 'Juegos', ca: 'Jocs', en: 'Games' }) },
          { id: 'cinestudio' as const, icon: Sparkles, text: 'CineStudio' },
          { id: 'reelsstudio' as const, icon: Video, text: 'ReelsStudio' },
          { id: 'moneyprinter' as const, icon: Video, text: 'MoneyPrinter' },
          { id: 'cinetic' as const, icon: Sparkles, text: 'Cinetic' },
          { id: 'aichat' as const, icon: Bot, text: 'AICHAT' },
        ]
      : []),
  ] as const;

  const select = (id: ClipboxTabKey) => {
    triggerHaptic('light');
    onSelectTab(id);
  };

  const renderDestination = ({ id, icon: Icon, text }: (typeof destinations)[number]) => {
    const selected = id === activeTab || (id === 'peliculas' && activeTab === 'series');
    return (
      <a
        key={id}
        href={tabHref(id)}
        title={text}
        aria-label={text}
        aria-current={selected ? 'page' : undefined}
        data-nav-id={id}
        onClick={e=>{if(shouldHandleNavigation(e)){e.preventDefault();select(id);}}}
      >
        <Icon aria-hidden="true" size={18} className="shrink-0" />
        <span className="rtv-rail-label">{text}</span>
      </a>
    );
  };

  return (
    <aside
      data-collapsed={collapsed ? 'true' : 'false'}
      className="rtv-desktop-rail flex flex-col justify-between"
      aria-label={pickLang(lang, { es: 'Navegación lateral', ca: 'Navegació lateral', en: 'Side navigation' })}
    >
      <div className="space-y-5">
        <div className="rtv-rail-toggle-row px-1">
          <p className="rtv-rail-heading mb-0">
            {pickLang(lang, { es: 'Explorar', ca: 'Explorar', en: 'Explore' })}
          </p>
          <button
            type="button"
            onClick={() => {
              triggerHaptic('light');
              toggleRail();
            }}
            title={
              collapsed
                ? pickLang(lang, { es: 'Expandir menú lateral', ca: 'Expandir menú lateral', en: 'Expand sidebar' })
                : pickLang(lang, { es: 'Contraer menú lateral', ca: 'Contraure menú lateral', en: 'Collapse sidebar' })
            }
            aria-label={
              collapsed
                ? pickLang(lang, { es: 'Expandir menú lateral', ca: 'Expandir menú lateral', en: 'Expand sidebar' })
                : pickLang(lang, { es: 'Contraer menú lateral', ca: 'Contraure menú lateral', en: 'Collapse sidebar' })
            }
            aria-expanded={!collapsed}
            className="rtv-rail-toggle rounded-lg inline-flex items-center justify-center cursor-pointer transition-colors"
          >
            {collapsed ? (
              <PanelLeftOpen className="w-[18px] h-[18px]" aria-hidden="true" />
            ) : (
              <PanelLeftClose className="w-[18px] h-[18px]" aria-hidden="true" />
            )}
          </button>
        </div>

        <nav className="rtv-rail-group" aria-label={pickLang(lang, { es: 'Explorar', ca: 'Explorar', en: 'Explore' })}>
          {destinations.filter(({ id }) => id !== 'cinestudio' && id !== 'reelsstudio' && id !== 'moneyprinter' && id !== 'cinetic' && id !== 'aichat').map(renderDestination)}
        </nav>

        {isOwner && (
          <nav className="rtv-rail-group rtv-rail-create" aria-label={pickLang(lang, { es: 'Crear', ca: 'Crear', en: 'Create' })}>
            <p className="rtv-rail-heading">
              {pickLang(lang, { es: 'Crear', ca: 'Crear', en: 'Create' })}
            </p>
            {destinations.filter(({ id }) => id === 'cinestudio' || id === 'reelsstudio' || id === 'moneyprinter' || id === 'cinetic' || id === 'aichat').map(renderDestination)}
          </nav>
        )}

        <nav className="rtv-rail-group" aria-label={pickLang(lang, { es: 'Tu espacio', ca: 'El teu espai', en: 'Your space' })}>
          <p className="rtv-rail-heading">
            {pickLang(lang, { es: 'Tu espacio', ca: 'El teu espai', en: 'Your space' })}
          </p>
          <a
            href={tabHref('mi_lista')}
            title={pickLang(lang, { es: 'Mi lista', ca: 'La meva llista', en: 'My list' })}
            aria-label={pickLang(lang, { es: 'Mi lista', ca: 'La meva llista', en: 'My list' })}
            aria-current={activeTab === 'mi_lista' ? 'page' : undefined}
            onClick={e=>{if(shouldHandleNavigation(e)){e.preventDefault();select('mi_lista');}}}
          >
            <Bookmark size={18} aria-hidden="true" className="shrink-0" />
            <span className="rtv-rail-label">{pickLang(lang, { es: 'Mi lista', ca: 'La meva llista', en: 'My list' })}</span>
          </a>
          <button
            type="button"
            title={pickLang(lang, { es: 'Ver en compañía', ca: 'Veure en companyia', en: 'Watch together' })}
            aria-label={pickLang(lang, { es: 'Ver en compañía', ca: 'Veure en companyia', en: 'Watch together' })}
            aria-current={activeTab === 'sala' ? 'page' : undefined}
            onClick={() => {
              triggerHaptic('light');
              onParty();
            }}
          >
            <Users size={18} aria-hidden="true" className="shrink-0" />
            <span className="rtv-rail-label">{pickLang(lang, { es: 'Ver en compañía', ca: 'Veure en companyia', en: 'Watch together' })}</span>
          </button>
        </nav>
      </div>

      {/* Bottom utility group (T-14): Ajustes, Atajos, Cuenta */}
      <div className="rtv-rail-group pt-3 mt-4 border-t border-white/[0.06]">
        {onOpenSettings && (
          <button
            type="button"
            title={pickLang(lang, { es: 'Ajustes', ca: 'Ajustos', en: 'Settings' })}
            aria-label={pickLang(lang, { es: 'Ajustes', ca: 'Ajustos', en: 'Settings' })}
            onClick={() => {
              triggerHaptic('light');
              onOpenSettings();
            }}
          >
            <Settings size={18} aria-hidden="true" className="shrink-0" />
            <span className="rtv-rail-label">{pickLang(lang, { es: 'Ajustes', ca: 'Ajustos', en: 'Settings' })}</span>
          </button>
        )}
        <button
          type="button"
          title={pickLang(lang, { es: 'Atajos de teclado (?)', ca: 'Dreceres de teclat (?)', en: 'Keyboard shortcuts (?)' })}
          aria-label={pickLang(lang, { es: 'Atajos de teclado', ca: 'Dreceres de teclat', en: 'Keyboard shortcuts' })}
          onClick={() => {
            triggerHaptic('light');
            openKeyboardShortcutsModal();
          }}
        >
          <Keyboard size={18} aria-hidden="true" className="shrink-0" />
          <span className="rtv-rail-label flex-1">{pickLang(lang, { es: 'Atajos', ca: 'Dreceres', en: 'Shortcuts' })}</span>
          {!collapsed && (
            <kbd
              aria-hidden="true"
              className="rtv-rail-label text-[11px] font-mono text-zinc-500 px-1.5 py-0.5 rounded bg-white/[0.06] border border-white/[0.08]"
            >
              ?
            </kbd>
          )}
        </button>
        {onOpenProfile && (
          <button
            type="button"
            title={pickLang(lang, { es: 'Cuenta y perfil', ca: 'Compte i perfil', en: 'Account & profile' })}
            aria-label={pickLang(lang, { es: 'Cuenta y perfil', ca: 'Compte i perfil', en: 'Account & profile' })}
            onClick={() => {
              triggerHaptic('light');
              onOpenProfile();
            }}
          >
            <User size={18} aria-hidden="true" className="shrink-0" />
            <span className="rtv-rail-label">{pickLang(lang, { es: 'Cuenta', ca: 'Compte', en: 'Account' })}</span>
          </button>
        )}
      </div>
    </aside>
  );
}
