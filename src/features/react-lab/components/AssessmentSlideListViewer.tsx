import React from 'react';

export type AssessmentViewMode = 'slide' | 'list';

interface AssessmentModeToggleProps {
  mode: AssessmentViewMode;
  onChangeMode: (mode: AssessmentViewMode) => void;
  compact?: boolean;
}

export const AssessmentModeToggle: React.FC<AssessmentModeToggleProps> = ({
  mode,
  onChangeMode,
  compact = false,
}) => {
  return (
    <div
      role="group"
      aria-label="Modo de visualización"
      className="inline-flex items-center rounded-lg border border-[var(--rl-border)] bg-[var(--rl-bg-elevated)] p-0.5"
    >
      <button
        type="button"
        onClick={() => onChangeMode('slide')}
        aria-pressed={mode === 'slide'}
        className={`rounded-md font-medium transition-colors whitespace-nowrap ${
          compact ? 'px-2 py-1 text-[11px]' : 'px-2.5 py-1 text-xs'
        } ${
          mode === 'slide'
            ? 'rl-pill-btn-active'
            : 'text-[var(--rl-text-secondary)] hover:text-[var(--rl-text-primary)]'
        }`}
      >
        Paso a paso
      </button>
      <button
        type="button"
        onClick={() => onChangeMode('list')}
        aria-pressed={mode === 'list'}
        className={`rounded-md font-medium transition-colors whitespace-nowrap ${
          compact ? 'px-2 py-1 text-[11px]' : 'px-2.5 py-1 text-xs'
        } ${
          mode === 'list'
            ? 'rl-pill-btn-active'
            : 'text-[var(--rl-text-secondary)] hover:text-[var(--rl-text-primary)]'
        }`}
      >
        Lista completa
      </button>
    </div>
  );
};

interface SlideDeckContainerProps<T> {
  items: readonly T[];
  activeIndex: number;
  onChangeIndex: (index: number) => void;
  getStatus?: (item: T, index: number) => 'passed' | 'failed' | 'pending';
  itemLabel?: string;
  compact?: boolean;
  renderItem: (item: T, index: number) => React.ReactNode;
}

export function SlideDeckContainer<T>({
  items,
  activeIndex,
  onChangeIndex,
  getStatus,
  itemLabel = 'Elemento',
  compact = false,
  renderItem,
}: SlideDeckContainerProps<T>): React.ReactElement | null {
  if (items.length === 0) return null;
  const safeIdx = Math.max(0, Math.min(activeIndex, items.length - 1));
  const current = items[safeIdx]!;

  return (
    <div className={compact ? 'space-y-2' : 'space-y-3'}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1">
          {items.map((item, idx) => {
            const status = getStatus ? getStatus(item, idx) : 'pending';
            const isActive = idx === safeIdx;
            const toneClass = isActive
              ? 'border-[var(--rl-accent)] bg-[var(--rl-accent)] text-white'
              : status === 'passed'
                ? 'border-emerald-500/40 bg-emerald-950/50 text-emerald-300'
                : status === 'failed'
                  ? 'border-red-500/40 bg-red-950/50 text-red-300'
                  : 'border-[#2b3245] bg-[#161a24] text-gray-300';
            return (
              <button
                key={idx}
                type="button"
                onClick={() => onChangeIndex(idx)}
                aria-label={`${itemLabel} ${idx + 1}`}
                className={`rounded border font-mono text-[10px] font-semibold transition-colors ${
                  compact ? 'h-6 min-w-6 px-1.5' : 'h-7 min-w-7 px-2'
                } ${toneClass}`}
              >
                {idx + 1}
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            disabled={safeIdx === 0}
            onClick={() => onChangeIndex(Math.max(0, safeIdx - 1))}
            className="rounded border border-[#2b3245] bg-[#161a24] px-2 py-1 text-[11px] text-gray-200 disabled:opacity-40"
          >
            ←
          </button>
          <span className="font-mono text-[10px] text-gray-400 tabular-nums">
            {safeIdx + 1}/{items.length}
          </span>
          <button
            type="button"
            disabled={safeIdx >= items.length - 1}
            onClick={() => onChangeIndex(Math.min(items.length - 1, safeIdx + 1))}
            className="rounded border border-[#2b3245] bg-[#161a24] px-2 py-1 text-[11px] text-gray-200 disabled:opacity-40"
          >
            →
          </button>
        </div>
      </div>

      {renderItem(current, safeIdx)}
    </div>
  );
}
