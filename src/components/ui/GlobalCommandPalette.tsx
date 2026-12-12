import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Clapperboard,
  Film,
  Gamepad2,
  Music,
  Search,
  Trophy,
  Tv,
  X,
  Zap,
} from 'lucide-react';
import {
  queryUnifiedCommands,
  type CommandItemKind,
  type CommandPaletteItem,
} from '../../../shared/commandPaletteEngine';

export interface GlobalCommandPaletteProps {
  open: boolean;
  items: ReadonlyArray<CommandPaletteItem>;
  onClose: () => void;
  onSelect: (item: CommandPaletteItem) => void;
  placeholder?: string;
}

const FILTER_TABS: ReadonlyArray<{ id: CommandItemKind | 'all'; label: string }> = [
  { id: 'all', label: 'Todo' },
  { id: 'channel', label: 'TV Directo' },
  { id: 'match', label: 'Fútbol' },
  { id: 'movie', label: 'Cine' },
  { id: 'game', label: 'Juegos' },
  { id: 'cinestudio', label: 'CineStudio' },
];

function KindIcon({ kind }: { kind: CommandItemKind }) {
  switch (kind) {
    case 'channel':
      return <Tv className="w-4 h-4 text-[#38BDF8] shrink-0" aria-hidden="true" />;
    case 'match':
      return <Trophy className="w-4 h-4 text-[#34C759] shrink-0" aria-hidden="true" />;
    case 'movie':
    case 'series':
      return <Film className="w-4 h-4 text-[#A78BFA] shrink-0" aria-hidden="true" />;
    case 'game':
      return <Gamepad2 className="w-4 h-4 text-[#C084FC] shrink-0" aria-hidden="true" />;
    case 'music':
      return <Music className="w-4 h-4 text-[#60A5FA] shrink-0" aria-hidden="true" />;
    case 'cinestudio':
      return <Clapperboard className="w-4 h-4 text-[#F59E0B] shrink-0" aria-hidden="true" />;
    default:
      return <Zap className="w-4 h-4 text-zinc-300 shrink-0" aria-hidden="true" />;
  }
}

export const GlobalCommandPalette: React.FC<GlobalCommandPaletteProps> = ({
  open,
  items,
  onClose,
  onSelect,
  placeholder = 'Marca un dial (ej. 54) o busca canales, fútbol, cine, juegos o CineStudio...',
}) => {
  const [query, setQuery] = useState('');
  const [kindFilter, setKindFilter] = useState<CommandItemKind | 'all'>('all');
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  const results = useMemo(
    () => queryUnifiedCommands(items, query, { kindFilter, limit: 12 }),
    [items, query, kindFilter]
  );

  useEffect(() => {
    if (!open) return;
    setQuery('');
    setKindFilter('all');
    setActiveIndex(0);
    const timer = window.setTimeout(() => {
      inputRef.current?.focus();
    }, 20);
    return () => window.clearTimeout(timer);
  }, [open]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query, kindFilter]);

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
        return;
      }
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setActiveIndex((prev) => (results.length > 0 ? (prev + 1) % results.length : 0));
        return;
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault();
        setActiveIndex((prev) =>
          results.length > 0 ? (prev - 1 + results.length) % results.length : 0
        );
        return;
      }
      if (e.key === 'Enter' && results[activeIndex]) {
        e.preventDefault();
        onSelect(results[activeIndex].item);
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, results, activeIndex, onClose, onSelect]);

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Buscador universal RiffanTV"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-50 bg-black/85 flex items-start justify-center pt-[10vh] px-4"
    >
      <div className="w-full max-w-2xl rounded-2xl bg-[#08080B] border border-white/[0.12] shadow-[0_28px_80px_rgba(0,0,0,0.95)] overflow-hidden">
        <div className="flex items-center gap-3 px-4 h-14 border-b border-white/[0.08]">
          <Search className="w-4 h-4 text-zinc-400 shrink-0" aria-hidden="true" />
          <input
            ref={inputRef}
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={placeholder}
            aria-label="Buscar en todos los mundos de RiffanTV"
            className="flex-1 bg-transparent text-sm text-[#F5F5F7] placeholder:text-zinc-500 focus:outline-none"
          />
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar buscador"
            className="w-9 h-9 rounded-lg hover:bg-white/[0.08] flex items-center justify-center text-zinc-300 hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="px-4 py-2 border-b border-white/[0.06] flex items-center gap-1 overflow-x-auto no-scrollbar">
          {FILTER_TABS.map((tab) => {
            const active = kindFilter === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setKindFilter(tab.id)}
                className={`h-8 px-3 rounded-lg text-xs font-medium whitespace-nowrap cursor-pointer transition-colors ${
                  active
                    ? 'bg-white text-black font-semibold'
                    : 'text-zinc-400 hover:text-white hover:bg-white/[0.06]'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        <div className="max-h-[52vh] overflow-y-auto py-1.5">
          {results.length === 0 ? (
            <div className="px-5 py-10 text-center text-sm text-zinc-400">
              Sin coincidencias para "{query}". Prueba con el dial 54, LaLiga, Champions o un juego.
            </div>
          ) : (
            results.map((entry, idx) => {
              const selected = idx === activeIndex;
              return (
                <button
                  key={`${entry.item.kind}-${entry.item.id}`}
                  type="button"
                  onMouseEnter={() => setActiveIndex(idx)}
                  onClick={() => {
                    onSelect(entry.item);
                    onClose();
                  }}
                  className={`w-full px-4 py-2.5 flex items-center justify-between gap-3 text-left cursor-pointer transition-colors ${
                    selected ? 'bg-white/[0.08]' : 'hover:bg-white/[0.04]'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <KindIcon kind={entry.item.kind} />
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-[#F5F5F7] truncate">
                        {entry.item.title}
                      </div>
                      {entry.item.subtitle && (
                        <div className="text-xs text-[#A1A1AA] truncate">
                          {entry.item.subtitle}
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-2 text-xs text-zinc-400 shrink-0 tabular-nums">
                    {typeof entry.item.dial === 'number' && (
                      <span className="font-mono text-zinc-300">DIAL {entry.item.dial}</span>
                    )}
                    {entry.item.isLive && (
                      <span className="inline-flex items-center gap-1 text-[#FF3B30] font-semibold">
                        <span className="w-1.5 h-1.5 rounded-full bg-[#FF3B30]" />
                        EN VIVO
                      </span>
                    )}
                  </div>
                </button>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
};
