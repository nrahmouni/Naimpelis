import React, { useEffect, useRef, useState } from 'react';
import { Download, Keyboard, Mic, MoreHorizontal, Share2, Users } from 'lucide-react';
import { openKeyboardShortcutsModal } from '../ui/A11yUtilities';
import type { AppLanguage } from '../../types';
import type { WorldId } from '../../store/useAppStore';
import { pickLang } from '../../utils/i18n';
import { useSwipeBack } from '../../lib/viewTransition';
import {
  getActiveBackInterceptorCount,
  tryConsumeBackInterceptor,
  useBackInterceptor,
} from '../../lib/backInterceptor';
import { RiffanMusicLogo } from '../music/RiffanMusicLogo';
import { AppErrorBoundary } from '../AppErrorBoundary';
import { MatchRowSkeleton, SkeletonPosterGrid } from '../ui/DesignSystem';
import { ChannelRowSkeleton } from '../ui/Skeleton';
import { RiffanBackIcon, RiffanCloseIcon, RiffanSearchIcon } from '../ui/RiffanIcons';
import { applyAmbientTint } from '../../utils/ambientBackdrop';

interface WorldShellProps {
  world: Exclude<WorldId, 'entry'>;
  title: string;
  lang: AppLanguage;
  onBack: () => void;
  onGoHome: () => void;
  searchValue?: string;
  onSearchChange?: (val: string) => void;
  searchPlaceholder?: string;
  headerActions?: React.ReactNode;
  quickActions?: React.ReactNode;
  onOpenVoiceAssistant?: () => void;
  sessionMode?: 'solo' | 'party';
  onUpgradeSoloToParty?: () => void;
  onShareWorld?: () => void;
  fullHeight?: boolean;
  className?: string;
  children: React.ReactNode;
}

export const WorldShell: React.FC<WorldShellProps> = ({
  world,
  title,
  lang,
  onBack,
  onGoHome,
  searchValue = '',
  onSearchChange,
  searchPlaceholder,
  headerActions,
  quickActions,
  onOpenVoiceAssistant,
  sessionMode,
  onUpgradeSoloToParty,
  onShareWorld,
  fullHeight = false,
  className = '',
  children,
}) => {
  const [searchOpen, setSearchOpen] = useState(false);
  const [moreMenuOpen, setMoreMenuOpen] = useState(false);
  const desktopSearchInputRef = useRef<HTMLInputElement>(null);
  const sharedHeaderSearch = world === 'cine' || world === 'tv' || world === 'futbol' || world === 'youtube';
  const mobileSearchInputRef = useRef<HTMLInputElement>(null);
  const moreMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!sharedHeaderSearch || !onSearchChange) return;
    const openSearch = (event: Event) => {
      if ((event as CustomEvent<string>).detail !== world) return;
      event.preventDefault();
      setSearchOpen(true);
      mobileSearchInputRef.current?.focus();
    };
    window.addEventListener('rtv:open-section-search', openSearch);
    return () => window.removeEventListener('rtv:open-section-search', openSearch);
  }, [sharedHeaderSearch, onSearchChange, world]);

  useEffect(() => {
    if (sharedHeaderSearch && searchOpen) mobileSearchInputRef.current?.focus();
  }, [sharedHeaderSearch, searchOpen]);

  const handleHeaderBack = () => {
    if (getActiveBackInterceptorCount() > 0 && tryConsumeBackInterceptor()) {
      return;
    }
    onBack();
  };

  const swipeHandlers = useSwipeBack(handleHeaderBack, true);

  useEffect(() => {
    applyAmbientTint(world);
  }, [world]);

  useEffect(() => {
    setSearchOpen(false);
    setMoreMenuOpen(false);
  }, [world]);

  useEffect(() => {
    if (!onSearchChange) {
      setSearchOpen(false);
    }
  }, [world, onSearchChange]);

  useEffect(() => {
    if (!moreMenuOpen) return;
    const handlePointerDown = (e: PointerEvent) => {
      if (moreMenuRef.current && !moreMenuRef.current.contains(e.target as Node)) {
        setMoreMenuOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMoreMenuOpen(false);
    };
    window.addEventListener('pointerdown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('pointerdown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [moreMenuOpen]);

  const handleCollapseSearchBar = () => setSearchOpen(false);

  const handleClearSearchAndClose = () => {
    setSearchOpen(false);
    onSearchChange?.('');
  };

  useBackInterceptor(
    Boolean(onSearchChange && searchOpen),
    `world-search-${world}`,
    handleCollapseSearchBar,
    { priority: 6 }
  );

  useBackInterceptor(
    moreMenuOpen,
    `world-more-menu-${world}`,
    () => setMoreMenuOpen(false),
    { priority: 20 }
  );

  const showWatchPartyAction = Boolean(
    sessionMode === 'solo' && onUpgradeSoloToParty && world !== 'sala'
  );
  const hasSecondaryActions = Boolean(
    headerActions || showWatchPartyAction || onShareWorld || onOpenVoiceAssistant
  );

  const isMusicWorld = world === 'music';

  const renderMoreMenuDropdown = () =>
    moreMenuOpen && (
      <div
        role="menu"
        className="absolute right-0 mt-2 w-60 rounded-xl bg-[#000000] border border-white/[0.12] shadow-[0_18px_48px_rgba(0,0,0,0.95)] p-1.5 space-y-1 z-50 animate-fade-in"
      >
        {headerActions && <div className="px-1 py-0.5 flex flex-wrap gap-1">{headerActions}</div>}
        {showWatchPartyAction && onUpgradeSoloToParty && (
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              setMoreMenuOpen(false);
              onUpgradeSoloToParty();
            }}
            className="w-full min-h-11 px-3 rounded-xl hover:bg-[#9146FF]/18 text-left text-xs font-semibold text-white flex items-center gap-2.5 cursor-pointer transition-colors"
          >
            <Users className="w-4 h-4 text-[#A78BFA] shrink-0" />
            <span>
              {pickLang(lang, {
                es: 'Ver con amigos',
                ca: 'Veure amb amics',
                en: 'Watch with friends',
              })}
            </span>
          </button>
        )}
        {onShareWorld && (
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              setMoreMenuOpen(false);
              onShareWorld();
            }}
            className="w-full min-h-11 px-3 rounded-xl hover:bg-white/[0.07] text-left text-xs font-semibold text-zinc-100 flex items-center gap-2.5 cursor-pointer transition-colors"
          >
            <Share2 className="w-4 h-4 text-zinc-300 shrink-0" />
            <span>
              {pickLang(lang, {
                es: 'Compartir enlace',
                ca: 'Compartir enllaç',
                en: 'Share link',
              })}
            </span>
          </button>
        )}
        {onOpenVoiceAssistant && (
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              setMoreMenuOpen(false);
              onOpenVoiceAssistant();
            }}
            className="w-full min-h-11 px-3 rounded-xl hover:bg-white/[0.07] text-left text-xs font-semibold text-zinc-100 flex items-center gap-2.5 cursor-pointer transition-colors"
          >
            <Mic className="w-4 h-4 shrink-0 text-[#C4B5FD]" />
            <span>
              {pickLang(lang, {
                es: 'Asistente por voz',
                ca: 'Assistent per veu',
                en: 'Voice assistant',
              })}
            </span>
          </button>
        )}
        <button
          type="button"
          role="menuitem"
          onClick={() => {
            setMoreMenuOpen(false);
            window.dispatchEvent(new CustomEvent('riffan:open-install'));
          }}
          className="w-full min-h-11 px-3 rounded-xl text-left text-xs font-semibold text-zinc-100 hover:bg-white/[0.07] flex items-center gap-2.5 cursor-pointer transition-colors"
        >
          <Download className="w-4 h-4 shrink-0 text-[#A78BFA]" />
          <span>
            {pickLang(lang, {
              es: 'Instalar App (APK · PWA)',
              ca: 'Instal·lar App (APK · PWA)',
              en: 'Install App (APK · PWA)',
            })}
          </span>
        </button>
        <button
          type="button"
          role="menuitem"
          onClick={() => {
            setMoreMenuOpen(false);
            openKeyboardShortcutsModal();
          }}
          className="w-full min-h-11 px-3 rounded-xl text-left text-xs font-semibold text-zinc-200 hover:text-white hover:bg-white/[0.07] flex items-center gap-2.5 cursor-pointer transition-colors"
        >
          <Keyboard className="w-4 h-4 shrink-0 text-zinc-300" />
          <span>
            {pickLang(lang, {
              es: 'Atajos de teclado (?)',
              ca: 'Dreceres de teclat (?)',
              en: 'Keyboard shortcuts (?)',
            })}
          </span>
        </button>
      </div>
    );

  return (
    <div
      {...swipeHandlers}
      data-world={world}
      className={`rtv-world-shell relative w-full flex flex-col ${
        fullHeight
          ? 'flex-1 min-h-0 h-full overflow-hidden'
          : isMusicWorld
          ? 'min-h-[100dvh]'
          : 'min-h-[calc(100dvh-3.5rem)] pb-8'
      } ${className}`}
    >
      <div
        aria-hidden="true"
        className="rtv-world-ambient pointer-events-none absolute inset-x-0 top-0 h-64 z-0"
        style={{
          background:
            'radial-gradient(ellipse 68% 90% at 50% 0%, var(--ambient-poster-glow, rgba(145, 70, 255, 0.14)) 0%, rgba(0, 0, 0, 0) 76%)',
        }}
      />
      {isMusicWorld && (
        <header className="relative z-30 shrink-0 px-3 sm:px-6 pt-2 pb-1 pointer-events-none">
          <div className="w-full flex items-center justify-between gap-2">
            {searchOpen && onSearchChange ? (
              <div className="pointer-events-auto w-full max-w-md ml-auto flex items-center gap-1 min-h-12 px-2 rounded-xl bg-[#111116]/95 border border-[#9146FF]/45">
                <RiffanSearchIcon size={14} animate="always" className="text-zinc-400 shrink-0" />
                <input
                  ref={mobileSearchInputRef}
                  type="search"
                  aria-label={searchPlaceholder || pickLang(lang, { es: 'Buscar', ca: 'Cercar', en: 'Search' })}
                  value={searchValue}
                  onChange={(e) => onSearchChange(e.target.value)}
                  placeholder={searchPlaceholder || 'Buscar música...'}
                  className="w-full h-7 px-1 bg-transparent text-xs text-white placeholder:text-zinc-400 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={searchValue.trim() ? handleClearSearchAndClose : handleCollapseSearchBar}
                  aria-label={pickLang(lang, { es: "Cerrar búsqueda", ca: "Tancar cerca", en: "Close search" })}
                  className="w-11 h-11 rounded-xl hover:bg-white/10 flex items-center justify-center text-zinc-200 cursor-pointer shrink-0"
                >
                  <RiffanCloseIcon size={14} animate="none" />
                </button>
              </div>
            ) : (
              <>
                <div className="pointer-events-auto inline-flex items-center gap-1 min-h-12 pl-1 pr-2.5 rounded-xl bg-[#0C0C0F]/90  border border-white/10">
                  <button
                    type="button"
                    onClick={handleHeaderBack}
                    aria-label={pickLang(lang, { es: 'Volver', ca: 'Tornar', en: 'Back' })}
                    className="w-11 h-11 rounded-xl hover:bg-white/10 flex items-center justify-center text-zinc-200 cursor-pointer"
                  >
                    <RiffanBackIcon size={14} animate="none" />
                  </button>
                  <button
                    type="button"
                    onClick={onGoHome}
                    aria-label="Riffan Music"
                    className="flex items-center gap-1.5 cursor-pointer"
                  >
                    <RiffanMusicLogo variant="full" size={15} withFrame={false} animated />
                  </button>
                </div>

                <div className="pointer-events-auto inline-flex items-center gap-1 min-h-12 px-1 rounded-xl bg-[#0C0C0F]/90  border border-white/10">
                  {quickActions}
                  {onSearchChange && (
                    <button
                      type="button"
                      onClick={() => {
                        setSearchOpen(true);
                        window.setTimeout(() => mobileSearchInputRef.current?.focus(), 60);
                      }}
                      aria-label={pickLang(lang, { es: 'Buscar en esta sección', ca: 'Cercar en aquesta secció', en: 'Search this section' })}
                      className="w-11 h-11 rounded-xl hover:bg-white/10 flex items-center justify-center text-zinc-200 cursor-pointer"
                    >
                      <RiffanSearchIcon size={14} animate="none" />
                    </button>
                  )}
                  {hasSecondaryActions && (
                    <div ref={moreMenuRef} className="relative">
                      <button
                        type="button"
                        onClick={() => setMoreMenuOpen((v) => !v)}
                        aria-expanded={moreMenuOpen}
                        aria-haspopup="menu"
                        aria-label={pickLang(lang, { es: 'Más opciones', ca: 'Més opcions', en: 'More options' })}
                        className="w-11 h-11 rounded-xl hover:bg-white/10 flex items-center justify-center text-zinc-200 cursor-pointer"
                      >
                        <MoreHorizontal className="w-3.5 h-3.5" />
                      </button>
                      {renderMoreMenuDropdown()}
                    </div>
                  )}
                </div>
              </>
            )}
          </div>
        </header>
      )}

      <main
        id="main-world-content"
        tabIndex={-1}
        className={
          isMusicWorld
            ? 'w-full max-w-none flex-1 min-w-0 px-0 pt-0 pb-0 focus:outline-none'
            : `w-full max-w-[1600px] mx-auto focus:outline-none ${
                fullHeight
                  ? 'flex-1 min-h-0 flex flex-col overflow-hidden'
                  : 'px-3 sm:px-6 lg:px-10 pt-2 sm:pt-5 pb-24 md:pb-12'
              }`
        }
      >
        {!isMusicWorld && (() => {
          const isBottomNavWorld =
            world === 'inicio' ||
            world === 'cine' ||
            world === 'tv' ||
            world === 'futbol' ||
            world === 'perfil';
          const hasInlineSearchTrigger = Boolean(onSearchChange && !sharedHeaderSearch);

          const dockInlineOnMobile = world === 'futbol' && !searchOpen && !searchValue.trim();
          const hideRowOnMobile =
            (isBottomNavWorld && !hasInlineSearchTrigger && !quickActions && !hasSecondaryActions) ||
            (world === 'tv' && !hasInlineSearchTrigger && !quickActions && !searchOpen && !searchValue.trim());

          return (
            <div
              className={`rtv-world-heading ${
                dockInlineOnMobile
                  ? 'mb-0 lg:mb-4 relative z-10 lg:static'
                  : hideRowOnMobile
                  ? 'mb-0 lg:mb-4'
                  : 'mb-2 sm:mb-4'
              } space-y-2 ${sharedHeaderSearch ? 'rtv-context-heading' : ''}`}
            >
              <div
                className={`rtv-world-heading-row flex items-center justify-between gap-2 ${
                  hideRowOnMobile
                    ? 'hidden lg:flex'
                    : dockInlineOnMobile
                    ? 'h-11 -mb-11 lg:h-auto lg:mb-0 pointer-events-none lg:pointer-events-auto'
                    : ''
                }`}
              >
                <h1
                  className={`rtv-world-title font-semibold text-2xl sm:text-3xl lg:text-[32px] text-[var(--text-primary)] tracking-tight break-words min-w-0 ${
                    isBottomNavWorld ? 'sr-only lg:not-sr-only' : ''
                  }`}
                >
                  {title}
                </h1>

                <div
                  className={`rtv-world-actions flex items-center gap-1.5 shrink-0 pointer-events-auto ${
                    isBottomNavWorld ? 'ml-auto' : ''
                  }`}
                >
                  {onSearchChange && !sharedHeaderSearch && (
                    <>
                      <div className="hidden sm:block relative w-64 md:w-80">
                        <RiffanSearchIcon
                          size={14}
                          animate="none"
                          className="absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none text-zinc-500"
                        />
                        <input
                          ref={desktopSearchInputRef}
                          type="search"
                          aria-label={searchPlaceholder || pickLang(lang, { es: 'Buscar', ca: 'Cercar', en: 'Search' })}
                          value={searchValue}
                          onChange={(e) => onSearchChange(e.target.value)}
                          placeholder={
                            searchPlaceholder ||
                            pickLang(lang, {
                              es: 'Buscar aquí...',
                              ca: 'Cercar aquí...',
                              en: 'Search here...',
                            })
                          }
                          className="w-full h-11 pl-9 pr-11 rounded-xl bg-[#0E0E14] text-xs sm:text-[13px] text-white placeholder:text-zinc-500 focus-visible:outline-2 focus-visible:outline-[#A78BFA] transition-colors"
                        />
                        {searchValue.trim().length > 0 && (
                          <button
                            type="button"
                            onClick={handleClearSearchAndClose}
                            aria-label={pickLang(lang, { es: 'Limpiar búsqueda', ca: 'Netejar cerca', en: 'Clear search' })}
                            className="absolute right-1.5 top-1/2 -translate-y-1/2 min-w-9 min-h-9 rounded-lg hover:bg-white/10 flex items-center justify-center text-zinc-300 hover:text-white cursor-pointer"
                          >
                            <RiffanCloseIcon size={13} animate="none" />
                          </button>
                        )}
                      </div>

                      <button
                        type="button"
                        onClick={() => {
                          setSearchOpen((prev) => {
                            const next = !prev;
                            if (next) {
                              window.setTimeout(() => mobileSearchInputRef.current?.focus(), 40);
                            }
                            return next;
                          });
                        }}
                        aria-expanded={searchOpen || searchValue.trim().length > 0}
                        aria-label={pickLang(lang, { es: 'Buscar', ca: 'Cercar', en: 'Search' })}
                        className={`sm:hidden min-w-10 min-h-10 rounded-xl flex items-center justify-center cursor-pointer active:scale-95 transition-colors ${
                          searchOpen || searchValue.trim().length > 0
                            ? 'bg-white/12 text-white'
                            : 'bg-[#12121A] hover:bg-white/10 text-[var(--text-primary)]'
                        }`}
                      >
                        <RiffanSearchIcon size={15} animate="none" />
                      </button>
                    </>
                  )}

                  {quickActions}

                  {hasSecondaryActions && (
                    <div ref={moreMenuRef} className="relative">
                      <button
                        type="button"
                        onClick={() => setMoreMenuOpen((v) => !v)}
                        aria-expanded={moreMenuOpen}
                        aria-haspopup="menu"
                        aria-label={pickLang(lang, { es: 'Más opciones', ca: 'Més opcions', en: 'More options' })}
                        className={`min-w-9 min-h-9 rounded-xl flex items-center justify-center cursor-pointer active:scale-95 transition-colors ${
                          moreMenuOpen
                            ? 'bg-white/[0.16] text-white'
                            : 'bg-[#12121A] hover:bg-white/[0.12] text-zinc-200 hover:text-white'
                        }`}
                      >
                        <MoreHorizontal className="w-4 h-4" />
                      </button>
                      {renderMoreMenuDropdown()}
                    </div>
                  )}
                </div>
              </div>

              {onSearchChange && (searchOpen || searchValue.trim().length > 0) && (
                <div className={sharedHeaderSearch ? 'rtv-context-search relative' : 'sm:hidden relative'}>
                  <RiffanSearchIcon
                    size={15}
                    animate="none"
                    className="absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none text-zinc-400"
                  />
                  <input
                    ref={mobileSearchInputRef}
                    type="search"
                    aria-label={searchPlaceholder || pickLang(lang, { es: 'Buscar', ca: 'Cercar', en: 'Search' })}
                    value={searchValue}
                    onChange={(e) => onSearchChange(e.target.value)}
                    placeholder={
                      searchPlaceholder ||
                      pickLang(lang, {
                        es: 'Buscar aquí...',
                        ca: 'Cercar aquí...',
                        en: 'Search here...',
                      })
                    }
                    className="w-full h-11 pl-10 pr-10 rounded-xl bg-[#13131A] text-sm text-white placeholder:text-[#9CA3B5] focus-visible:outline-2 focus-visible:outline-[#C4B5FD] transition-colors"
                  />
                  <button
                    type="button"
                    onClick={searchValue.trim() ? handleClearSearchAndClose : handleCollapseSearchBar}
                    aria-label={pickLang(lang, { es: 'Cerrar búsqueda', ca: 'Tancar cerca', en: 'Close search' })}
                    className="absolute right-1 top-1/2 -translate-y-1/2 min-w-9 min-h-9 rounded-lg hover:bg-white/10 flex items-center justify-center text-zinc-300 hover:text-white cursor-pointer"
                  >
                    <RiffanCloseIcon size={14} animate="none" />
                  </button>
                </div>
              )}
            </div>
          );
        })()}

        <AppErrorBoundary resetKey={world}>
          <React.Suspense
            fallback={
              <div className="py-4">
                {world === 'tv' ? (
                  <ChannelRowSkeleton rows={6} />
                ) : world === 'futbol' ? (
                  <MatchRowSkeleton rows={4} />
                ) : (
                  <SkeletonPosterGrid count={10} aspect="poster" />
                )}
              </div>
            }
          >
            {children}
          </React.Suspense>
        </AppErrorBoundary>
      </main>
    </div>
  );
};
