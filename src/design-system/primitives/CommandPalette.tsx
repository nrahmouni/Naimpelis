import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'motion/react';
import { Command, Search, X } from '../icons/RiffanIcons';
import { useFocusTrap } from '../../utils/useFocusTrap';
import { useBackInterceptor } from '../../lib/backInterceptor';

export interface CommandPaletteItem {
  id: string;
  label: string;
  subtitle?: string;
  group?: string;
  shortcut?: string;
  icon?: React.ReactNode;
  onSelect: () => void;
}

export interface CommandPaletteProps {
  isOpen: boolean;
  onClose: () => void;
  items: CommandPaletteItem[];
  placeholder?: string;
  query?: string;
  onQueryChange?: (q: string) => void;
  emptyLabel?: string;
}

/**
 * Riffan OS v2 CommandPalette — One of the 4 official .glass-panel surfaces.
 * Supports Cmd/Ctrl+K global toggle, ArrowUp/ArrowDown selection, Enter activation, and Escape close.
 */
export const CommandPalette: React.FC<CommandPaletteProps> = ({
  isOpen,
  onClose,
  items,
  placeholder = 'Buscar películas, canales, partidos, juegos o comandos…',
  query: controlledQuery,
  onQueryChange,
  emptyLabel = 'Sin resultados para esta búsqueda.',
}) => {
  const [internalQuery, setInternalQuery] = useState('');
  const [selectedIndex, setSelectedIndex] = useState(0);
  const panelRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const listRef = useRef<HTMLDivElement | null>(null);

  const query = controlledQuery !== undefined ? controlledQuery : internalQuery;
  const setQuery = (val: string) => {
    if (onQueryChange) onQueryChange(val);
    else setInternalQuery(val);
    setSelectedIndex(0);
  };

  useFocusTrap(isOpen, onClose, panelRef);
  useBackInterceptor(isOpen, 'ds-command-palette', onClose, { priority: 35, lockScroll: true });

  useEffect(() => {
    if (!isOpen) return;
    const t = setTimeout(() => inputRef.current?.focus(), 30);
    return () => clearTimeout(t);
  }, [isOpen]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return items.slice(0, 18);
    return items
      .filter(
        (it) =>
          it.label.toLowerCase().includes(q) ||
          (it.subtitle && it.subtitle.toLowerCase().includes(q)) ||
          (it.group && it.group.toLowerCase().includes(q))
      )
      .slice(0, 24);
  }, [items, query]);

  useEffect(() => {
    if (!isOpen) return;
    const activeEl = listRef.current?.querySelector<HTMLElement>('[data-selected="true"]');
    activeEl?.scrollIntoView({ block: 'nearest' });
  }, [isOpen, selectedIndex, filtered.length]);

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setSelectedIndex((idx) => (filtered.length === 0 ? 0 : (idx + 1) % filtered.length));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setSelectedIndex((idx) =>
        filtered.length === 0 ? 0 : (idx - 1 + filtered.length) % filtered.length
      );
    } else if (e.key === 'Enter' && filtered[selectedIndex]) {
      e.preventDefault();
      filtered[selectedIndex].onSelect();
      onClose();
    }
  };

  const modal = (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.14 }}
          className="fixed inset-0 z-[255] bg-black/85 backdrop-blur-sm flex items-start justify-center pt-[10dvh] px-4"
          onClick={onClose}
        >
          <motion.div
            ref={panelRef}
            role="dialog"
            aria-modal="true"
            aria-label="Paleta de comandos RiffanTV"
            tabIndex={-1}
            initial={{ opacity: 0, scale: 0.97, y: -8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.98, y: -6 }}
            transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
            onClick={(e) => e.stopPropagation()}
            onKeyDown={handleKeyDown}
            className="w-full max-w-xl rounded-[var(--radius-xl)] bg-[#000000]/96 border border-white/[0.12] shadow-[var(--shadow-elevation-3)] overflow-hidden outline-none"
          >
            <div className="flex items-center gap-3 px-4 py-3.5 border-b border-[var(--border-subtle)]">
              <Search className="w-4 h-4 text-[var(--brand-glow)] shrink-0" />
              <input
                ref={inputRef}
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={placeholder}
                className="w-full bg-transparent text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none"
              />
              <kbd className="hidden sm:inline-flex items-center gap-1 px-2 py-0.5 rounded-[var(--radius-sm)] bg-white/[0.06] border border-[var(--border-subtle)] text-[10px] font-mono text-[var(--text-muted)]">
                ESC
              </kbd>
              <button
                type="button"
                onClick={onClose}
                aria-label="Cerrar paleta"
                className="p-1.5 rounded-full text-[var(--text-muted)] hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div
              ref={listRef}
              role="listbox"
              aria-label="Resultados de comandos"
              className="max-h-[54dvh] overflow-y-auto custom-scrollbar p-2 space-y-1"
            >
              {filtered.length === 0 ? (
                <div className="py-10 text-center text-xs text-[var(--text-muted)]">{emptyLabel}</div>
              ) : (
                filtered.map((item, idx) => {
                  const active = idx === selectedIndex;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      role="option"
                      aria-selected={active}
                      data-selected={active ? 'true' : undefined}
                      onMouseEnter={() => setSelectedIndex(idx)}
                      onClick={() => {
                        item.onSelect();
                        onClose();
                      }}
                      className={`w-full min-h-11 px-3 py-2 rounded-[var(--radius-md)] flex items-center justify-between gap-3 text-left cursor-pointer transition-colors ${
                        active
                          ? 'bg-[var(--brand-primary)]/20 border border-[var(--brand-primary)]/45 text-white'
                          : 'border border-transparent text-[var(--text-secondary)] hover:bg-white/[0.05]'
                      }`}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        {item.icon ? (
                          <span className="shrink-0 text-[var(--brand-glow)]">{item.icon}</span>
                        ) : (
                          <Command className="w-4 h-4 shrink-0 text-[var(--text-muted)]" />
                        )}
                        <div className="min-w-0">
                          <div className="text-xs sm:text-sm font-semibold text-[var(--text-primary)] truncate">
                            {item.label}
                          </div>
                          {(item.subtitle || item.group) && (
                            <div className="text-[11px] text-[var(--text-muted)] truncate">
                              {[item.group, item.subtitle].filter(Boolean).join(' · ')}
                            </div>
                          )}
                        </div>
                      </div>
                      {item.shortcut && (
                        <kbd className="shrink-0 px-2 py-0.5 rounded-[var(--radius-sm)] bg-white/[0.06] border border-[var(--border-subtle)] text-[10px] font-mono text-[var(--text-secondary)]">
                          {item.shortcut}
                        </kbd>
                      )}
                    </button>
                  );
                })
              )}
            </div>
            <div className="px-4 py-2 border-t border-white/[0.08] bg-[#050508] flex items-center justify-between text-[11px] text-zinc-400">
              <span className="tabular-nums">
                {filtered.length} {filtered.length === 1 ? 'resultado' : 'resultados'}
              </span>
              <span className="hidden sm:inline-flex items-center gap-2">
                <span>↑↓ navegar</span>
                <span>·</span>
                <span>↵ abrir</span>
                <span>·</span>
                <span>Esc cerrar</span>
              </span>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );

  if (typeof document !== 'undefined') {
    return createPortal(modal, document.body);
  }
  return modal;
};
