/**
 * @module LongPressActionMenu
 * @description Subtle MaterialGlass contextual action sheet triggered by holding
 * any interactive card, channel, player control, or shortcut across RiffanTV.
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Bookmark,
  BookmarkCheck,
  Check,
  Copy,
  Play,
  Search,
  Share2,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import {
  LONG_PRESS_MENU_EVENT,
  computePopoverPosition,
  findGlobalSearchTrigger,
  findQuickSettingsTrigger,
  inspectLongPressTarget,
  type LongPressDescriptor,
  type LongPressMenuEventDetail,
} from '../../utils/longPressActions';
import { triggerHaptic } from '../../utils/haptics';
import { useFocusTrap } from '../../utils/useFocusTrap';

interface ActiveMenuState {
  target: HTMLElement;
  clientX: number;
  clientY: number;
  descriptor: LongPressDescriptor;
}

interface ActionRow {
  id: string;
  label: string;
  hint?: string;
  icon: React.ReactNode;
  accent?: boolean;
  run: () => void | Promise<void>;
}

async function copyTextSafe(text: string): Promise<boolean> {
  if (!text) return false;
  try {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fallback below
  }
  try {
    const area = document.createElement('textarea');
    area.value = text;
    area.setAttribute('readonly', 'true');
    area.style.position = 'fixed';
    area.style.opacity = '0';
    document.body.appendChild(area);
    area.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(area);
    return ok;
  } catch {
    return false;
  }
}

export const LongPressActionMenu: React.FC = () => {
  const [menuState, setMenuState] = useState<ActiveMenuState | null>(null);
  const [toastText, setToastText] = useState<string | null>(null);
  const [isCompactViewport, setIsCompactViewport] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth < 768 : false
  );
  const toastTimerRef = useRef<number | null>(null);
  const menuPanelRef = useRef<HTMLDivElement | null>(null);

  const showToast = useCallback((message: string) => {
    setToastText(message);
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setToastText(null);
      toastTimerRef.current = null;
    }, 1900);
  }, []);

  const closeMenu = useCallback(() => {
    setMenuState(null);
  }, []);

  useFocusTrap(menuState !== null, closeMenu, menuPanelRef);

  useEffect(() => {
    const handleResize = () => {
      setIsCompactViewport(window.innerWidth < 768);
    };
    window.addEventListener('resize', handleResize, { passive: true });
    return () => {
      window.removeEventListener('resize', handleResize);
    };
  }, []);

  useEffect(() => {
    const handleLongPressEvent = (ev: Event) => {
      const customEv = ev as CustomEvent<LongPressMenuEventDetail>;
      const detail = customEv.detail;
      if (!detail || !(detail.target instanceof HTMLElement)) return;
      if (!document.contains(detail.target)) return;

      const descriptor = inspectLongPressTarget(detail.target);
      if (!descriptor) return;

      setMenuState({
        target: detail.target,
        clientX: detail.clientX,
        clientY: detail.clientY,
        descriptor,
      });
    };

    window.addEventListener(LONG_PRESS_MENU_EVENT, handleLongPressEvent);
    return () => {
      window.removeEventListener(LONG_PRESS_MENU_EVENT, handleLongPressEvent);
    };
  }, []);

  useEffect(() => {
    if (!menuState) return;
    const handleKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') {
        ev.preventDefault();
        closeMenu();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [menuState, closeMenu]);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  const triggerTargetPrimaryClick = useCallback((target: HTMLElement) => {
    target.dataset.mgBypassSuppress = 'true';
    window.setTimeout(() => {
      if (document.contains(target)) {
        target.click();
      }
      window.setTimeout(() => {
        delete target.dataset.mgBypassSuppress;
      }, 60);
    }, 20);
  }, []);

  const actions = useMemo<ActionRow[]>(() => {
    if (!menuState) return [];
    const { target, descriptor } = menuState;
    const rows: ActionRow[] = [];
    const targetUrl = descriptor.href || window.location.href;

    const primaryLabel =
      descriptor.kind === 'media-card'
        ? 'Abrir / Reproducir'
        : descriptor.kind === 'live-item'
          ? 'Ver emisión ahora'
          : descriptor.kind === 'player-control'
            ? 'Ejecutar control'
            : 'Abrir';

    rows.push({
      id: 'primary',
      label: primaryLabel,
      icon: <Play className="w-4 h-4 text-[#C4B5FD]" />,
      accent: true,
      run: () => {
        triggerHaptic('light');
        closeMenu();
        triggerTargetPrimaryClick(target);
      },
    });

    if (descriptor.saveButton) {
      const saveBtn = descriptor.saveButton;
      const wasSaved = descriptor.isSaved;
      rows.push({
        id: 'watchlist',
        label: wasSaved ? 'Quitar de Mi lista' : 'Guardar en Mi lista',
        icon: wasSaved ? (
          <BookmarkCheck className="w-4 h-4 text-emerald-300" />
        ) : (
          <Bookmark className="w-4 h-4 text-sky-300" />
        ),
        run: () => {
          triggerHaptic('medium');
          closeMenu();
          triggerTargetPrimaryClick(saveBtn);
          showToast(wasSaved ? 'Quitado de Mi lista' : 'Guardado en Mi lista');
        },
      });
    }

    if (descriptor.kind === 'player-control' && descriptor.hasQuickSettings) {
      rows.push({
        id: 'quick-settings',
        label: 'Ajustes rápidos',
        hint: 'Audio, subtítulos e imagen',
        icon: <SlidersHorizontal className="w-4 h-4 text-[#C4B5FD]" />,
        run: () => {
          triggerHaptic('light');
          closeMenu();
          const trigger = findQuickSettingsTrigger();
          if (trigger) {
            triggerTargetPrimaryClick(trigger);
          }
        },
      });
    }

    if (descriptor.hasSearchTrigger && descriptor.kind !== 'player-control') {
      rows.push({
        id: 'search',
        label: descriptor.kind === 'live-item' ? 'Buscar otro canal' : 'Abrir buscador',
        icon: <Search className="w-4 h-4 text-zinc-300" />,
        run: () => {
          triggerHaptic('light');
          closeMenu();
          const searchBtn = findGlobalSearchTrigger();
          if (searchBtn) {
            triggerTargetPrimaryClick(searchBtn);
          }
        },
      });
    }

    rows.push({
      id: 'copy-link',
      label: descriptor.href ? 'Copiar enlace' : 'Copiar dirección actual',
      icon: <Copy className="w-4 h-4 text-zinc-300" />,
      run: async () => {
        triggerHaptic('light');
        closeMenu();
        const copied = await copyTextSafe(targetUrl);
        showToast(copied ? 'Enlace copiado' : 'No se pudo copiar el enlace');
      },
    });

    rows.push({
      id: 'share',
      label: 'Compartir',
      icon: <Share2 className="w-4 h-4 text-zinc-300" />,
      run: async () => {
        triggerHaptic('light');
        closeMenu();
        if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
          try {
            await navigator.share({
              title: descriptor.title,
              text: `${descriptor.title} · RiffanTV`,
              url: targetUrl,
            });
            return;
          } catch {
            // Fall through to clipboard copy if user dismissed or share blocked
          }
        }
        const copied = await copyTextSafe(`${descriptor.title} — ${targetUrl}`);
        showToast(copied ? 'Copiado para compartir' : 'No se pudo compartir');
      },
    });

    return rows;
  }, [menuState, closeMenu, showToast, triggerTargetPrimaryClick]);

  const desktopStyle = useMemo<React.CSSProperties | undefined>(() => {
    if (!menuState || isCompactViewport || typeof window === 'undefined') return undefined;
    const estWidth = 276;
    const estHeight = 72 + actions.length * 46;
    const pos = computePopoverPosition(
      menuState.clientX,
      menuState.clientY,
      window.innerWidth,
      window.innerHeight,
      estWidth,
      estHeight,
      14
    );
    return {
      left: `${pos.left}px`,
      top: `${pos.top}px`,
      width: `${estWidth}px`,
    };
  }, [menuState, isCompactViewport, actions.length]);

  return (
    <>
      {menuState && (
        <div
          data-longpress-menu="true"
          className="fixed inset-0 z-[260] pointer-events-auto"
          onClick={closeMenu}
        >
          <div
            aria-hidden="true"
            className="absolute inset-0 bg-black/40 animate-fade-in"
          />

          <div
            ref={menuPanelRef}
            role="menu"
            aria-modal="true"
            aria-label={`Opciones rápidas para ${menuState.descriptor.title}`}
            data-longpress-menu="true"
            onClick={(e) => e.stopPropagation()}
            style={desktopStyle}
            className={`rtv-longpress-menu overflow-hidden text-white ${
              isCompactViewport
                ? 'fixed left-3 right-3 bottom-[max(0.85rem,env(safe-area-inset-bottom))] rounded-2xl animate-sheet-up'
                : 'fixed rounded-2xl animate-scale-in'
            }`}
          >
            <div className="px-3.5 py-2.5 border-b border-white/[0.08] flex items-center justify-between gap-2.5">
              <div className="min-w-0">
                <p className="text-[11px] font-medium text-zinc-400 leading-tight truncate">
                  {menuState.descriptor.subtitle}
                </p>
                <p className="text-sm font-semibold text-white leading-snug truncate">
                  {menuState.descriptor.title}
                </p>
              </div>
              <button
                type="button"
                data-longpress-menu="true"
                onClick={closeMenu}
                aria-label="Cerrar menú rápido"
                className="w-8 h-8 rounded-full bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.08] flex items-center justify-center text-zinc-300 hover:text-white shrink-0 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="p-1.5 space-y-0.5">
              {actions.map((action) => (
                <button
                  key={action.id}
                  type="button"
                  role="menuitem"
                  data-longpress-menu="true"
                  onClick={() => {
                    void action.run();
                  }}
                  className={`w-full min-h-11 px-3 py-2 rounded-xl flex items-center justify-between gap-3 text-left text-[13px] font-medium transition-colors cursor-pointer ${
                    action.accent
                      ? 'bg-white/[0.07] hover:bg-white/[0.12] text-white'
                      : 'hover:bg-white/[0.07] text-zinc-200 hover:text-white'
                  }`}
                >
                  <span className="flex items-center gap-2.5 min-w-0">
                    <span className="shrink-0">{action.icon}</span>
                    <span className="truncate">{action.label}</span>
                  </span>
                  {action.hint && (
                    <span className="text-[11px] text-zinc-400 shrink-0 hidden sm:inline">
                      {action.hint}
                    </span>
                  )}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {toastText && (
        <div
          role="status"
          aria-live="polite"
          data-longpress-toast="true"
          className="rtv-longpress-menu fixed left-1/2 -translate-x-1/2 bottom-[max(4.75rem,calc(env(safe-area-inset-bottom)+3.75rem))] z-[270] px-3.5 py-2 rounded-full flex items-center gap-2 text-xs font-medium text-white pointer-events-none"
        >
          <Check className="w-3.5 h-3.5 text-emerald-300 shrink-0" />
          <span>{toastText}</span>
        </div>
      )}
    </>
  );
};
