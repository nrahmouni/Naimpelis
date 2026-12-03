import React from 'react';

export type AcademyTone = 'neutral' | 'accent' | 'success' | 'warning' | 'danger';

export const AcademyCard: React.FC<{
  children: React.ReactNode;
  className?: string;
  elevated?: boolean;
}> = ({ children, className = '', elevated = false }) => (
  <div
    className={`${elevated ? 'rl-surface-elevated' : 'rl-card'} rounded-xl ${className}`}
  >
    {children}
  </div>
);

export const AcademyButton: React.FC<
  React.ButtonHTMLAttributes<HTMLButtonElement> & {
    variant?: 'primary' | 'secondary' | 'ghost';
    size?: 'sm' | 'md' | 'lg';
  }
> = ({ variant = 'secondary', size = 'md', className = '', children, ...props }) => {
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
  const hasDisplayClass =
    /(^|\s)(hidden|block|flex|inline-flex|grid|inline-block)\b/.test(className);
  return (
    <button
      type="button"
      className={`${hasDisplayClass ? '' : 'inline-flex '}items-center justify-center gap-2 rounded-lg whitespace-nowrap disabled:opacity-50 disabled:cursor-not-allowed ${variantClass} ${sizeClass} ${className}`}
      {...props}
    >
      {children}
    </button>
  );
};

export const StatusLabel: React.FC<{
  tone?: AcademyTone;
  children: React.ReactNode;
  className?: string;
}> = ({ tone = 'neutral', children, className = '' }) => {
  const styleMap: Record<AcademyTone, React.CSSProperties> = {
    neutral: {
      color: 'var(--rl-text-secondary)',
      backgroundColor: 'var(--rl-bg-elevated)',
      borderColor: 'var(--rl-border)',
    },
    accent: {
      color: 'var(--rl-accent-text)',
      backgroundColor: 'var(--rl-accent-soft)',
      borderColor: 'var(--rl-accent)',
    },
    success: {
      color: 'var(--rl-success-text)',
      backgroundColor: 'var(--rl-success-soft)',
      borderColor: 'var(--rl-success)',
    },
    warning: {
      color: 'var(--rl-warning-text)',
      backgroundColor: 'var(--rl-warning-soft)',
      borderColor: 'var(--rl-warning)',
    },
    danger: {
      color: 'var(--rl-danger-text)',
      backgroundColor: 'var(--rl-danger-soft)',
      borderColor: 'var(--rl-danger)',
    },
  };

  return (
    <span
      style={styleMap[tone]}
      className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 text-[11px] font-medium whitespace-nowrap ${className}`}
    >
      {children}
    </span>
  );
};

export const ProgressBar: React.FC<{
  value: number;
  tone?: AcademyTone;
  label?: string;
  heightClass?: string;
}> = ({ value, tone = 'accent', label, heightClass = 'h-2' }) => {
  const clamped = Math.max(0, Math.min(100, value));
  const fillColor =
    tone === 'success'
      ? 'var(--rl-success)'
      : tone === 'warning'
        ? 'var(--rl-warning)'
        : tone === 'danger'
          ? 'var(--rl-danger)'
          : 'var(--rl-accent)';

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
        style={{ backgroundColor: 'var(--rl-bg-elevated)' }}
        className={`w-full overflow-hidden rounded-full ${heightClass}`}
      >
        <div
          style={{ width: `${clamped}%`, backgroundColor: fillColor }}
          className="h-full rounded-full transition-[width] duration-300"
        />
      </div>
    </div>
  );
};

export const ContextualTabs: React.FC<{
  items: ReadonlyArray<{ id: string; label: string; badge?: string }>;
  activeId: string;
  onSelect: (id: string) => void;
  ariaLabel: string;
}> = ({ items, activeId, onSelect, ariaLabel }) => (
  <div
    role="tablist"
    aria-label={ariaLabel}
    style={{ borderBottom: '1px solid var(--rl-border)' }}
    className="flex items-center gap-1 overflow-x-auto no-scrollbar pb-2"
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
          style={
            active
              ? {
                  backgroundColor: 'var(--rl-accent-soft)',
                  color: 'var(--rl-accent-text)',
                  borderColor: 'var(--rl-accent)',
                }
              : {
                  backgroundColor: 'transparent',
                  color: 'var(--rl-text-secondary)',
                  borderColor: 'transparent',
                }
          }
          className="inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 transition-colors hover:opacity-90"
        >
          <span>{item.label}</span>
          {item.badge && (
            <span className="font-mono text-[11px] opacity-80">{item.badge}</span>
          )}
        </button>
      );
    })}
  </div>
);

export const EmptyStatePanel: React.FC<{
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
}> = ({ title, description, actionLabel, onAction }) => (
  <div
    style={{
      borderColor: 'var(--rl-border-strong)',
      backgroundColor: 'var(--rl-bg-elevated)',
    }}
    className="rounded-xl border border-dashed p-6 text-center space-y-2.5"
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
);
