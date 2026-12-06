import React from 'react';

export interface DividerProps {
  orientation?: 'horizontal' | 'vertical';
  label?: string;
  className?: string;
}

export const Divider: React.FC<DividerProps> = ({
  orientation = 'horizontal',
  label,
  className = '',
}) => {
  if (orientation === 'vertical') {
    return (
      <div
        role="separator"
        aria-orientation="vertical"
        className={`w-px self-stretch bg-[var(--border-subtle)] ${className}`}
      />
    );
  }

  if (label) {
    return (
      <div role="separator" className={`flex items-center gap-3 ${className}`}>
        <div className="h-px flex-1 bg-[var(--border-subtle)]" />
        <span className="text-[11px] font-mono uppercase tracking-wider text-[var(--text-muted)]">
          {label}
        </span>
        <div className="h-px flex-1 bg-[var(--border-subtle)]" />
      </div>
    );
  }

  return <hr className={`border-0 h-px w-full bg-[var(--border-subtle)] ${className}`} />;
};
