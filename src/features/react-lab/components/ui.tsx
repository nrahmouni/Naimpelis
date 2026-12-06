import React, { memo } from 'react';

export type AcademyTone = 'neutral' | 'accent' | 'success' | 'warning' | 'danger';

const TONE_CLASS: Readonly<Record<AcademyTone, string>> = {
  neutral: 'rl-tone-neutral',
  accent: 'rl-tone-accent',
  success: 'rl-tone-success',
  warning: 'rl-tone-warning',
  danger: 'rl-tone-danger',
};

const PROGRESS_FILL_CLASS: Readonly<Record<AcademyTone, string>> = {
  neutral: 'rl-progress-fill-neutral',
  accent: 'rl-progress-fill-accent',
  success: 'rl-progress-fill-success',
  warning: 'rl-progress-fill-warning',
  danger: 'rl-progress-fill-danger',
};

const DISPLAY_CLASS_RE = /(^|\s)(hidden|block|flex|inline-flex|grid|inline-block)\b/;

export const AcademyCard: React.FC<{
  children: React.ReactNode;
  className?: string;
  elevated?: boolean;
}> = memo(({ children, className = '', elevated = false }) => (
  <div className={`${elevated ? 'rl-surface-elevated' : 'rl-card'} rounded-xl ${className}`}>
    {children}
  </div>
));
AcademyCard.displayName = 'AcademyCard';

export const AcademyButton: React.FC<
  React.ButtonHTMLAttributes<HTMLButtonElement> & {
    variant?: 'primary' | 'secondary' | 'ghost';
    size?: 'sm' | 'md' | 'lg';
  }
> = memo(({ variant = 'secondary', size = 'md', className = '', children, ...props }) => {
  const variantClass =
    variant === 'primary'
      ? 'rl-btn-primary font-semibold'
      : variant === 'ghost'
        ? 'rl-btn-ghost font-medium'
        : 'rl-btn-secondary font-medium';
  const sizeClass =
    size === 'sm'
      ? 'px-3 py-1.5 text-xs'
      : size === 'lg'
        ? 'px-5 py-3 text-sm'
        : 'px-4 py-2 text-xs';
  const displayPrefix = DISPLAY_CLASS_RE.test(className) ? '' : 'inline-flex ';
  return (
    <button
      type="button"
      className={`${displayPrefix}items-center justify-center gap-2 rounded-lg whitespace-nowrap disabled:opacity-50 disabled:cursor-not-allowed ${variantClass} ${sizeClass} ${className}`}
      {...props}
    >
      {children}
    </button>
  );
});
AcademyButton.displayName = 'AcademyButton';

export const StatusLabel: React.FC<{
  tone?: AcademyTone;
  children: React.ReactNode;
  className?: string;
}> = memo(({ tone = 'neutral', children, className = '' }) => (
  <span
    className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 text-[11px] font-medium whitespace-nowrap ${TONE_CLASS[tone]} ${className}`}
  >
    {children}
  </span>
));
StatusLabel.displayName = 'StatusLabel';

export const ProgressBar: React.FC<{
  value: number;
  tone?: AcademyTone;
  label?: string;
  heightClass?: string;
}> = memo(({ value, tone = 'accent', label, heightClass = 'h-2' }) => {
  const clamped = Math.max(0, Math.min(100, value));
  return (
    <div className="space-y-1">
      {label && (
        <div className="flex items-center justify-between text-xs">
          <span className="rl-text-secondary">{label}</span>
          <span className="font-mono tabular-nums rl-text-primary">{clamped}%</span>
        </div>
      )}
      <div
        role="progressbar"
        aria-valuenow={clamped}
        aria-valuemin={0}
        aria-valuemax={100}
        className={`rl-progress-track w-full overflow-hidden rounded-full ${heightClass}`}
      >
        <div
          style={{ width: `${clamped}%` }}
          className={`h-full rounded-full transition-[width] duration-300 ${PROGRESS_FILL_CLASS[tone]}`}
        />
      </div>
    </div>
  );
});
ProgressBar.displayName = 'ProgressBar';

export const ContextualTabs: React.FC<{
  items: ReadonlyArray<{ id: string; label: string; badge?: string }>;
  activeId: string;
  onSelect: (id: string) => void;
  ariaLabel: string;
}> = memo(({ items, activeId, onSelect, ariaLabel }) => (
  <div
    role="tablist"
    aria-label={ariaLabel}
    className="rl-border-b flex items-center gap-1 overflow-x-auto no-scrollbar pb-2"
  >
    {items.map((item) => {
      const active = item.id === activeId;
      return (
        <button
          key={item.id}
          type="button"
          role="tab"
          aria-selected={active}
          onClick={() => onSelect(item.id)}
          className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
            active ? 'rl-tab-btn-active' : 'rl-tab-btn'
          }`}
        >
          <span>{item.label}</span>
          {item.badge && (
            <span className="font-mono text-[11px] opacity-80">{item.badge}</span>
          )}
        </button>
      );
    })}
  </div>
));
ContextualTabs.displayName = 'ContextualTabs';

export const EmptyStatePanel: React.FC<{
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
}> = memo(({ title, description, actionLabel, onAction }) => (
  <div
    style={{ borderColor: 'var(--rl-border-strong)' }}
    className="rl-surface-elevated rounded-xl border border-dashed p-6 text-center space-y-2.5"
  >
    <div className="text-sm font-semibold rl-text-primary">{title}</div>
    <p className="mx-auto max-w-md text-xs rl-text-secondary leading-relaxed">
      {description}
    </p>
    {actionLabel && onAction && (
      <div className="pt-1">
        <AcademyButton variant="primary" size="sm" onClick={onAction}>
          {actionLabel}
        </AcademyButton>
      </div>
    )}
  </div>
));
EmptyStatePanel.displayName = 'EmptyStatePanel';
