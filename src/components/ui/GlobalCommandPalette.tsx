import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Clapperboard,
  Clock,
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
import { useIsOwnerFullAccess } from '../../hooks/useOwnerAccess';

const RECENT_SEARCHES_KEY = 'rtv_recent_searches_v1';
const QUICK_SUGGESTIONS = ['LaLiga', 'Champions', 'Movistar', 'Nitro GP'];

function loadRecentSearches(): string[] {
  try {
    const raw = localStorage.getItem(RECENT_SEARCHES_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed)
      ? parsed.filter((s): s is string => typeof s === 'string' && s.trim().length > 0).slice(0, 6)
      : [];
  } catch {
    return [];
  }
}

function saveRecentSearch(term: string): string[] {
  const clean = term.trim();
  if (!clean) return loadRecentSearches();
  const next = [clean, ...loadRecentSearches().filter((s) => s.toLowerCase() !== clean.toLowerCase())].slice(0, 6);
  try {
    localStorage.setItem(RECENT_SEARCHES_KEY, JSON.stringify(next));
  } catch {
    // ignore storage errors
  }
  return next;
}

export interface GlobalCommandPaletteProps {
  open: boolean;
  items: ReadonlyArray<CommandPaletteItem>;
  onClose: () => void;
  onSelect: (item: CommandPaletteItem) => void;
  placeholder?: string;
}

const FILTER_TABS: ReadonlyArray<{ id: CommandItemKind | 'all'; label: string; labelEn: string }> = [
  { id: 'all', label: 'Todo', labelEn: 'All' },
  { id: 'channel', label: 'TV Directo', labelEn: 'Live TV' },
  { id: 'match', label: 'Fútbol', labelEn: 'Sports' },
  { id: 'movie', label: 'Cine', labelEn: 'Movies' },
  { id: 'game', label: 'Juegos', labelEn: 'Games' },
  { id: 'cinestudio', label: 'CineStudio', labelEn: 'CineStudio' },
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
  items: allItems,
  onClose,
  onSelect,
  placeholder: placeholderProp,
}) => {
  const isOwner = useIsOwnerFullAccess();
  const isEn = typeof document !== 'undefined' && document.documentElement.lang === 'en';
  const items = useMemo(
    () => (isOwner ? allItems : allItems.filter((it) => it.kind !== 'game' && it.kind !== 'cinestudio')),
    [allItems, isOwner]
  );
  const placeholder =
    placeholderProp ??
    (isOwner
      ? isEn
        ? 'Dial a channel (e.g. 54) or search TV, sports, movies, games or CineStudio...'
        : 'Marca un dial (ej. 54) o busca canales, fútbol, cine, juegos o CineStudio...'
      : isEn
        ? 'Dial a channel (e.g. 54) or search TV, sports, movies or music...'
        : 'Marca un dial (ej. 54) o busca canales, fútbol, cine o música...');
  const [query, setQuery] = useState('');
  const [kindFilter, setKindFilter] = useState<CommandItemKind | 'all'>('all');
  const [activeIndex, setActiveIndex] = useState(0);
  const [recentSearches, setRecentSearches] = useState<string[]>(loadRecentSearches);
  const inputRef = useRef<HTMLInputElement>(null);

  const handleSelectItem = (item: CommandPaletteItem) => {
    if (query.trim()) {
      setRecentSearches(saveRecentSearch(query));
    } else if (item.title) {
      setRecentSearches(saveRecentSearch(item.title));
    }
    onSelect(item);
    onClose();
  };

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
        handleSelectItem(results[activeIndex].item);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, results, activeIndex, onClose, onSelect, query]);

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
            className="min-w-11 min-h-11 rounded-xl hover:bg-white/[0.08] flex items-center justify-center text-[#C2C6D4] hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="px-4 py-2 border-b border-white/[0.06] flex items-center gap-1.5 overflow-x-auto no-scrollbar">
          {FILTER_TABS.filter((t) => isOwner || (t.id !== 'game' && t.id !== 'cinestudio')).map((tab) => {
            const active = kindFilter === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setKindFilter(tab.id)}
                className={`min-h-10 px-3.5 rounded-xl text-[13px] font-medium whitespace-nowrap cursor-pointer transition-colors ${
                  active
                    ? 'bg-white text-black font-semibold'
                    : 'text-[#C2C6D4] hover:text-white hover:bg-white/[0.06]'
                }`}
              >
                {isEn ? tab.labelEn : tab.label}
              </button>
            );
          })}
        </div>

        {!query.trim() && (recentSearches.length > 0 || QUICK_SUGGESTIONS.length > 0) && (
          <div className="px-4 py-3 border-b border-white/[0.06] space-y-2.5">
            {recentSearches.length > 0 && (
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs text-[#A1A6B8]">
                  <span className="inline-flex items-center gap-1.5 font-semibold">
                    <Clock className="w-3.5 h-3.5" aria-hidden="true" />
                    Búsquedas recientes
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setRecentSearches([]);
                      try {
                        localStorage.removeItem(RECENT_SEARCHES_KEY);
                      } catch {
                        // ignore
                      }
                    }}
                    className="text-[#C4B5FD] hover:text-white cursor-pointer font-semibold"
                  >
                    Borrar
                  </button>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {recentSearches.map((term) => (
                    <button
                      key={term}
                      type="button"
                      onClick={() => setQuery(term)}
                      className="min-h-9 px-3 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] text-[13px] font-medium text-zinc-200 cursor-pointer transition-colors"
                    >
                      {term}
                    </button>
                  ))}
                </div>
              </div>
            )}
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-xs font-semibold text-[#A1A6B8] mr-1">Sugerencias:</span>
              {QUICK_SUGGESTIONS.map((term) => (
                <button
                  key={term}
                  type="button"
                  onClick={() => setQuery(term)}
                  className="min-h-9 px-3 rounded-lg bg-[#9146FF]/12 hover:bg-[#9146FF]/22 text-[13px] font-medium text-[#D8B4FE] cursor-pointer transition-colors"
                >
                  {term}
                </button>
              ))}
            </div>
          </div>
        )}

        <div className="max-h-[52vh] overflow-y-auto py-1.5">
          {results.length === 0 ? (
            <div className="px-5 py-10 text-center space-y-3">
              <p className="text-sm font-semibold text-white">
                No hay resultados para &laquo;{query}&raquo;
              </p>
              <p className="text-[13px] text-[#C2C6D4]">
                Prueba con otro término o explora una categoría diferente.
              </p>
              <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                {kindFilter !== 'all' && (
                  <button
                    type="button"
                    onClick={() => setKindFilter('all')}
                    className="min-h-10 px-4 rounded-xl bg-white text-black text-[13px] font-semibold cursor-pointer"
                  >
                    Buscar en todo
                  </button>
                )}
                {QUICK_SUGGESTIONS.slice(0, 3).map((term) => (
                  <button
                    key={`empty-${term}`}
                    type="button"
                    onClick={() => {
                      setKindFilter('all');
                      setQuery(term);
                    }}
                    className="min-h-10 px-3.5 rounded-xl bg-white/[0.08] hover:bg-white/[0.14] text-[13px] font-semibold text-zinc-200 cursor-pointer"
                  >
                    {term}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            results.map((entry, idx) => {
              const selected = idx === activeIndex;
              return (
                <button
                  key={`${entry.item.kind}-${entry.item.id}`}
                  type="button"
                  onMouseEnter={() => setActiveIndex(idx)}
                  onClick={() => handleSelectItem(entry.item)}
                  className={`w-full min-h-12 px-4 py-2.5 flex items-center justify-between gap-3 text-left cursor-pointer transition-colors ${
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
                        <div className="text-[13px] text-[#C2C6D4] truncate">
                          {entry.item.subtitle}
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-2 text-[13px] text-[#C2C6D4] shrink-0 tabular-nums">
                    {typeof entry.item.dial === 'number' && (
                      <span className="font-mono text-zinc-300">Dial {entry.item.dial}</span>
                    )}
                    {entry.item.isLive && (
                      <span className="inline-flex items-center gap-1 text-[#FF3B30] font-semibold">
                        <span className="w-1.5 h-1.5 rounded-full bg-[#FF3B30]" />
                        En directo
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
