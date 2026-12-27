import React, { useCallback, useEffect, useRef, useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { ArrowLeft, Download, Keyboard, MoreHorizontal, Share2, Users } from 'lucide-react';
import { openKeyboardShortcutsModal } from '../ui/A11yUtilities';
import type { AppLanguage } from '../../types';
import { useAppStore, type WorldId } from '../../store/useAppStore';
import { pickLang } from '../../utils/i18n';
import { useSwipeBack } from '../../lib/viewTransition';
import {
  getActiveBackInterceptorCount,
  tryConsumeBackInterceptor,
  useBackInterceptor,
} from '../../lib/backInterceptor';
import { AppErrorBoundary } from '../AppErrorBoundary';
import { SkeletonPosterGrid } from '../ui/DesignSystem';
import { ChannelRowSkeleton, GameGridSkeleton, MatchListSkeleton } from '../ui/Skeleton';
import { RiffanCloseIcon, RiffanSearchIcon } from '../ui/RiffanIcons';
import { applyAmbientTint } from '../../utils/ambientBackdrop';
import { recordSectionAbandonMetric, recordSectionLoadMetric } from '../../utils/uxQualityMetrics';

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
  hideHeader?: boolean;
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
  hideHeader = false,
  children,
}) => {
  const [searchOpen, setSearchOpen] = useState(false);
  const [moreMenuOpen, setMoreMenuOpen] = useState(false);
  const reduceMotion = useReducedMotion();
  const desktopSearchInputRef = useRef<HTMLInputElement>(null);
  const sharedHeaderSearch = world === 'cine' || world === 'tv' || world === 'futbol' || world === 'youtube';
  const mobileSearchInputRef = useRef<HTMLInputElement>(null);
  const mobileFocusTimerRef = useRef<number | null>(null);
  const moreMenuRef = useRef<HTMLDivElement>(null);
  const mobileMoreMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    return () => {
      if (mobileFocusTimerRef.current !== null) {
        window.clearTimeout(mobileFocusTimerRef.current);
      }
    };
  }, []);

  const isSearchModeActive = Boolean(
    onSearchChange && (searchOpen || searchValue.trim().length > 0)
  );

  useEffect(() => {
    if (!sharedHeaderSearch || !onSearchChange) return;
    const openSearch = (event: Event) => {
      if ((event as CustomEvent<string>).detail !== world) return;
      event.preventDefault();
      setMoreMenuOpen(false);
      setSearchOpen(true);
      window.requestAnimationFrame(() => {
        if (window.innerWidth < 768) {
          mobileSearchInputRef.current?.focus();
        } else {
          desktopSearchInputRef.current?.focus();
        }
      });
    };
    window.addEventListener('rtv:open-section-search', openSearch);
    return () => window.removeEventListener('rtv:open-section-search', openSearch);
  }, [sharedHeaderSearch, onSearchChange, world]);

  useEffect(() => {
    const toggleMoreMenu = (event: Event) => {
      if ((event as CustomEvent<string>).detail !== world) return;
      setMoreMenuOpen((prev) => !prev);
    };
    window.addEventListener('rtv:toggle-world-more-menu', toggleMoreMenu);
    return () => window.removeEventListener('rtv:toggle-world-more-menu', toggleMoreMenu);
  }, [world]);

  useEffect(() => {
    useAppStore.getState().setMobileSearchActive(isSearchModeActive);
    return () => {
      useAppStore.getState().setMobileSearchActive(false);
    };
  }, [isSearchModeActive]);

  useEffect(() => {
    if (sharedHeaderSearch && searchOpen) {
      window.requestAnimationFrame(() => {
        if (window.innerWidth < 768) {
          mobileSearchInputRef.current?.focus();
        } else {
          desktopSearchInputRef.current?.focus();
        }
      });
    }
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
    const enteredAt = performance.now();
    const raf = window.requestAnimationFrame(() => {
      recordSectionLoadMetric(world, performance.now() - enteredAt);
    });
    return () => {
      window.cancelAnimationFrame(raf);
      const dwellMs = performance.now() - enteredAt;
      if (dwellMs > 200 && dwellMs < 2500) {
        recordSectionAbandonMetric(world, dwellMs);
      }
    };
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
      const target = e.target as Node;
      const inDesktopMenu = moreMenuRef.current?.contains(target) ?? false;
      const inMobileMenu = mobileMoreMenuRef.current?.contains(target) ?? false;
      if (!inDesktopMenu && !inMobileMenu) {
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

  const handleClearSearchTextOnly = useCallback(() => {
    onSearchChange?.('');
    setSearchOpen(true);
    window.requestAnimationFrame(() => {
      if (window.innerWidth < 768) {
        mobileSearchInputRef.current?.focus();
      } else {
        desktopSearchInputRef.current?.focus();
      }
    });
  }, [onSearchChange]);

  const handleExitSearchMode = useCallback(() => {
    mobileSearchInputRef.current?.blur();
    desktopSearchInputRef.current?.blur();
    setSearchOpen(false);
    onSearchChange?.('');
    useAppStore.getState().setMobileSearchActive(false);
  }, [onSearchChange]);

  useBackInterceptor(
    isSearchModeActive,
    `world-search-${world}`,
    handleExitSearchMode,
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
        className="absolute right-0 mt-2 w-60 rounded-2xl bg-[#0B0B11]/92 backdrop-blur-2xl border border-white/[0.14] shadow-[0_20px_56px_rgba(0,0,0,0.95)] p-1.5 space-y-1 z-50 animate-fade-in"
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
    <motion.div
      key={world}
      initial={reduceMotion ? false : { opacity: 0, y: 8, scale: 0.994 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={reduceMotion ? { duration: 0 } : { duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
      {...swipeHandlers}
      data-world={world}
      className={`rtv-world-shell relative w-full flex flex-col ${
        fullHeight
          ? 'flex-1 min-h-0 h-full overflow-hidden'
          : isMusicWorld
          ? 'min-h-[100dvh]'
          : 'min-h-0'
      } ${className}`}
    >
      <div
        aria-hidden="true"
        className="rtv-world-ambient pointer-events-none absolute inset-x-0 top-0 h-[340px] z-0 transition-[background] duration-700 ease-out"
        style={{
          background:
            'radial-gradient(ellipse 105% 76% at 50% -12%, rgba(var(--ambient-rgb, 139, 92, 246), 0.34) 0%, rgba(var(--ambient-rgb, 139, 92, 246), 0.12) 44%, rgba(0, 0, 0, 0) 78%)',
        }}
      />

      {/* Mobile Header-Takeover Search Bar: replaces main header seamlessly with zero wasted space */}
      {!isMusicWorld && isSearchModeActive && (
        <div
          data-testid="mobile-search-takeover"
          role="search"
          className="md:hidden sticky top-0 z-40 w-full h-14 px-2 bg-[#000000] border-b border-white/[0.08] flex items-center gap-1.5 shrink-0"
        >
          <button
            type="button"
            data-testid="mobile-search-back"
            onClick={handleExitSearchMode}
            aria-label={pickLang(lang, {
              es: 'Salir de búsqueda',
              ca: 'Sortir de la cerca',
              en: 'Exit search',
            })}
            className="min-w-11 min-h-11 w-11 h-11 rounded-xl hover:bg-white/[0.08] flex items-center justify-center text-zinc-200 hover:text-white cursor-pointer active:scale-95 transition-colors shrink-0"
          >
            <ArrowLeft className="w-5 h-5 pointer-events-none" aria-hidden="true" />
          </button>

          <div className="relative flex-1 min-w-0 h-10 rounded-xl bg-[#13131A] border border-white/[0.12] focus-within:border-[#A78BFA]/70 flex items-center transition-colors">
            <RiffanSearchIcon
              size={15}
              animate="none"
              className="ml-3 mr-2 shrink-0 pointer-events-none text-zinc-400"
            />
            <input
              ref={mobileSearchInputRef}
              type="search"
              autoFocus
              aria-label={searchPlaceholder || pickLang(lang, { es: 'Buscar', ca: 'Cercar', en: 'Search' })}
              value={searchValue}
              onFocus={() => setSearchOpen(true)}
              onChange={(e) => onSearchChange?.(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Escape') {
                  e.preventDefault();
                  handleExitSearchMode();
                }
              }}
              placeholder={
                searchPlaceholder ||
                pickLang(lang, {
                  es: 'Buscar aquí...',
                  ca: 'Cercar aquí...',
                  en: 'Search here...',
                })
              }
              className="flex-1 min-w-0 h-full bg-transparent text-base text-white placeholder:text-[#9CA3B5] !outline-none focus:!outline-none focus-visible:!outline-none pr-1"
            />
            {searchValue.length > 0 && (
              <button
                type="button"
                data-testid="mobile-search-clear"
                onClick={handleClearSearchTextOnly}
                aria-label={pickLang(lang, {
                  es: 'Limpiar texto',
                  ca: 'Netejar text',
                  en: 'Clear text',
                })}
                className="min-w-10 min-h-10 w-10 h-10 rounded-lg hover:bg-white/10 flex items-center justify-center text-zinc-300 hover:text-white cursor-pointer shrink-0"
              >
                <RiffanCloseIcon size={14} animate="none" />
              </button>
            )}
          </div>
        </div>
      )}

      {/* Mobile More-Options Dropdown anchored cleanly below header trigger (no wasted row) */}
      {!isMusicWorld && world !== 'cinestudio' && !hideHeader && hasSecondaryActions && moreMenuOpen && (
        <div
          ref={mobileMoreMenuRef}
          className="lg:hidden fixed top-13 right-3 z-50"
        >
          {renderMoreMenuDropdown()}
        </div>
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
                  : 'px-3 sm:px-6 lg:px-10 pt-2 sm:pt-5 pb-3 md:pb-4'
              }`
        }
      >
        {!isMusicWorld && (() => {
          const isBottomNavWorld =
            world === 'cine' ||
            world === 'tv' ||
            world === 'futbol' ||
            world === 'juegos' ||
            world === 'youtube';
          const hasInlineSearchTrigger = Boolean(onSearchChange && !sharedHeaderSearch);

          // Eliminate empty black strip above bottom-nav worlds on mobile (< lg):
          // secondary actions (...) live cleanly in ClipboxTopBar on mobile.
          if (hideHeader || world === 'cinestudio') {
            return <h1 className="sr-only">{title}</h1>;
          }

          const hideRowOnMobile =
            isBottomNavWorld && !hasInlineSearchTrigger && !quickActions;

          return (
            <>
              <h1 className="sr-only">{title}</h1>
              <div
                className={`rtv-world-heading ${
                hideRowOnMobile
                  ? isSearchModeActive
                    ? 'hidden md:block mb-0 md:mb-3 lg:mb-4'
                    : 'hidden lg:block mb-0 lg:mb-4'
                  : isSearchModeActive
                    ? 'hidden md:block mb-2 sm:mb-4'
                    : 'mb-2 sm:mb-4'
              } space-y-2 ${sharedHeaderSearch ? 'rtv-context-heading' : ''} ${fullHeight && world === 'sala' ? 'px-3 sm:px-6 lg:px-10 pt-2 sm:pt-5' : ''}`}
            >
              <div
                className={`rtv-world-heading-row flex items-center justify-between gap-2 ${
                  hideRowOnMobile ? 'hidden lg:flex' : ''
                }`}
              >
                <div aria-hidden="true"
                  className={`rtv-world-title font-display font-bold text-2xl sm:text-3xl lg:text-[32px] text-[var(--text-primary)] tracking-tight break-words min-w-0 ${
                    isBottomNavWorld ? 'sr-only lg:not-sr-only' : ''
                  }`}
                >
                  {title}
                </div>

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
                          className="w-full h-11 pl-9 pr-11 rounded-xl bg-[#0E0E14] border border-white/[0.10] focus-visible:border-[#A78BFA]/70 text-xs sm:text-[13px] text-white placeholder:text-zinc-500 focus-visible:outline-2 focus-visible:outline-[#A78BFA] transition-colors"
                        />
                        {searchValue.trim().length > 0 && (
                          <button
                            type="button"
                            onClick={handleClearSearchTextOnly}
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
                              if (mobileFocusTimerRef.current !== null) {
                                window.clearTimeout(mobileFocusTimerRef.current);
                              }
                              mobileFocusTimerRef.current = window.setTimeout(() => {
                                mobileFocusTimerRef.current = null;
                                mobileSearchInputRef.current?.focus();
                              }, 40);
                            }
                            return next;
                          });
                        }}
                        aria-expanded={isSearchModeActive}
                        aria-label={pickLang(lang, { es: 'Buscar', ca: 'Cercar', en: 'Search' })}
                        className={`sm:hidden min-w-10 min-h-10 rounded-xl border border-white/[0.08] flex items-center justify-center cursor-pointer active:scale-95 transition-colors ${
                          isSearchModeActive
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
                        className={`min-w-10 min-h-10 rounded-xl border border-white/[0.08] flex items-center justify-center cursor-pointer active:scale-95 transition-colors ${
                          moreMenuOpen
                            ? 'bg-white/[0.16] text-white'
                            : 'bg-[#12121A] hover:bg-white/[0.12] text-zinc-200 hover:text-white'
                        }`}
                      >
                        <MoreHorizontal className="w-4 h-4" />
                      </button>
                      <div className="hidden lg:block">{renderMoreMenuDropdown()}</div>
                    </div>
                  )}
                </div>
              </div>

              {/* Desktop / Tablet (md+) contextual search bar */}
              {onSearchChange && sharedHeaderSearch && isSearchModeActive && (
                <div className="hidden md:block rtv-context-search relative">
                  <RiffanSearchIcon
                    size={15}
                    animate="none"
                    className="absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none text-zinc-400"
                  />
                  <input
                    ref={desktopSearchInputRef}
                    type="search"
                    aria-label={searchPlaceholder || pickLang(lang, { es: 'Buscar', ca: 'Cercar', en: 'Search' })}
                    value={searchValue}
                    onChange={(e) => onSearchChange(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Escape') {
                        e.preventDefault();
                        handleExitSearchMode();
                      }
                    }}
                    placeholder={
                      searchPlaceholder ||
                      pickLang(lang, {
                        es: 'Buscar aquí...',
                        ca: 'Cercar aquí...',
                        en: 'Search here...',
                      })
                    }
                    className="w-full h-11 pl-10 pr-10 rounded-xl bg-[#13131A] border border-white/[0.10] focus-visible:border-[#A78BFA]/70 text-sm text-white placeholder:text-[#9CA3B5] focus-visible:outline-2 focus-visible:outline-[#C4B5FD] transition-colors"
                  />
                  <button
                    type="button"
                    onClick={searchValue.length > 0 ? handleClearSearchTextOnly : handleExitSearchMode}
                    aria-label={
                      searchValue.length > 0
                        ? pickLang(lang, { es: 'Limpiar búsqueda', ca: 'Netejar cerca', en: 'Clear search' })
                        : pickLang(lang, { es: 'Cerrar búsqueda', ca: 'Tancar cerca', en: 'Close search' })
                    }
                    className="absolute right-1 top-1/2 -translate-y-1/2 min-w-9 min-h-9 rounded-lg hover:bg-white/10 flex items-center justify-center text-zinc-300 hover:text-white cursor-pointer"
                  >
                    <RiffanCloseIcon size={14} animate="none" />
                  </button>
                </div>
              )}
            </div>
            </>
          );
        })()}

        <AppErrorBoundary resetKey={world}>
          <React.Suspense
            fallback={
              <div className="py-4 min-h-[68dvh]">
                {world === 'tv' ? (
                  <ChannelRowSkeleton rows={6} />
                ) : world === 'futbol' ? (
                  <MatchListSkeleton count={5} />
                ) : world === 'juegos' ? (
                  <GameGridSkeleton count={8} />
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
    </motion.div>
  );
};
