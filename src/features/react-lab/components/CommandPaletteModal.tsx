import React, { useEffect, useMemo, useRef, useState } from 'react';

export interface CommandPaletteItem {
  id: string;
  group: string;
  label: string;
  shortcut?: string;
  onSelect: () => void;
}

interface CommandPaletteModalProps {
  open: boolean;
  items: CommandPaletteItem[];
  onClose: () => void;
}

export const CommandPaletteModal: React.FC<CommandPaletteModalProps> = ({
  open,
  items,
  onClose,
}) => {
  const [query, setQuery] = useState<string>('');
  const [activeIndex, setActiveIndex] = useState<number>(0);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!open) return;
    setQuery('');
    setActiveIndex(0);
    requestAnimationFrame(() => inputRef.current?.focus());
  }, [open]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return items;
    return items.filter(
      (item) =>
        item.label.toLowerCase().includes(q) || item.group.toLowerCase().includes(q)
    );
  }, [items, query]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query]);

  if (!open) return null;

  const handleKeyDown = (ev: React.KeyboardEvent<HTMLDivElement>) => {
    if (ev.key === 'Escape') {
      ev.preventDefault();
      onClose();
      return;
    }
    if (ev.key === 'ArrowDown') {
      ev.preventDefault();
      setActiveIndex((i) => Math.min(filtered.length - 1, i + 1));
    } else if (ev.key === 'ArrowUp') {
      ev.preventDefault();
      setActiveIndex((i) => Math.max(0, i - 1));
    } else if (ev.key === 'Enter' && filtered[activeIndex]) {
      ev.preventDefault();
      filtered[activeIndex].onSelect();
      onClose();
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Paleta de comandos del laboratorio"
      onKeyDown={handleKeyDown}
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/80 px-4 pt-20"
      onClick={onClose}
    >
      <div
        className="w-full max-w-xl rounded-lg border border-[#262626] bg-[#0A0A0A] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="border-b border-[#1F1F1F] p-3">
          <input
            ref={inputRef}
            aria-label="Buscar reto, archivo o acción"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Buscar reto, archivo o acción (Ctrl/Cmd+K)..."
            className="w-full rounded border border-[#1F1F1F] bg-[#000000] px-3 py-2 text-xs text-[#F5F5F5] focus:border-[#525252] focus:outline-none"
          />
        </div>
        <div className="max-h-80 overflow-y-auto p-2 custom-scrollbar">
          {filtered.length === 0 ? (
            <div className="p-4 text-center text-xs text-[#A3A3A3]">
              Sin resultados para &ldquo;{query}&rdquo;.
            </div>
          ) : (
            filtered.map((item, idx) => (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  item.onSelect();
                  onClose();
                }}
                className={`flex w-full items-center justify-between gap-3 rounded px-3 py-2 text-left text-xs ${
                  idx === activeIndex
                    ? 'bg-[#1F1F1F] text-[#F5F5F5]'
                    : 'text-[#D4D4D4] hover:bg-[#141414]'
                }`}
              >
                <span className="min-w-0 truncate">
                  <span className="mr-2 font-mono text-[10px] text-[#737373]">
                    {item.group}
                  </span>
                  {item.label}
                </span>
                {item.shortcut && (
                  <kbd className="shrink-0 rounded border border-[#262626] bg-[#000000] px-1.5 py-0.5 font-mono text-[10px] text-[#A3A3A3]">
                    {item.shortcut}
                  </kbd>
                )}
              </button>
            ))
          )}
        </div>
      </div>
    </div>
  );
};
