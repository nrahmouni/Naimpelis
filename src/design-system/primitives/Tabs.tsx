import React, { useId } from 'react';

export interface TabOption<T extends string> {
  id: T;
  label: string;
  icon?: React.ReactNode;
  badge?: string | number;
}

export interface TabsProps<T extends string> {
  items: TabOption<T>[];
  value: T;
  onChange: (value: T) => void;
  className?: string;
  /** MEJORA 53: label accesible real para el tablist (nunca un id interno). */
  ariaLabel?: string;
  /** Id del panel de contenido asociado (aria-controls en cada tab). */
  panelId?: string;
}

export function Tabs<T extends string>({
  items,
  value,
  onChange,
  className = '',
  ariaLabel,
  panelId,
}: TabsProps<T>) {
  const listId = useId();
  return (
    <div
      role="tablist"
      aria-label={ariaLabel || undefined}
      aria-labelledby={ariaLabel ? undefined : listId}
      className={`flex items-center gap-1.5 border-b border-[var(--border-subtle)] overflow-x-auto no-scrollbar ${className}`}
    >
      {items.map((item) => {
        const active = item.id === value;
        return (
          <button
            key={item.id}
            role="tab"
            type="button"
            id={`${listId}-tab-${item.id}`}
            aria-selected={active}
            aria-controls={panelId}
            tabIndex={active ? 0 : -1}
            onClick={() => onChange(item.id)}
            className={`relative min-h-11 px-4 py-2 text-xs sm:text-sm font-display font-bold whitespace-nowrap inline-flex items-center gap-2 cursor-pointer transition-colors ${
              active
                ? 'text-[var(--text-primary)]'
                : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
            }`}
          >
            {item.icon && <span className="shrink-0">{item.icon}</span>}
            <span>{item.label}</span>
            {item.badge !== undefined && (
              <span className="text-[10px] font-mono px-1.5 py-0.5 rounded-full bg-white/[0.08] text-[var(--text-secondary)]">
                {item.badge}
              </span>
            )}
            {active && (
              <span
                aria-hidden="true"
                className="absolute inset-x-2 bottom-0 h-0.5 rounded-full bg-[var(--brand-primary)]"
              />
            )}
          </button>
        );
      })}
    </div>
  );
}
