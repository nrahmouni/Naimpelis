import React from 'react';

export interface InputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  icon?: React.ReactNode;
  rightElement?: React.ReactNode;
  error?: string | null;
  label?: string;
}

export const Input = React.forwardRef<HTMLInputElement, InputProps>(
  ({ icon, rightElement, error, label, id, className = '', ...props }, ref) => {
    const generatedId = React.useId();
    const inputId = id || generatedId;
    const errorId = `${inputId}-error`;
    return (
      <div className="w-full space-y-1.5">
        {label && (
          <label
            htmlFor={inputId}
            className="block text-xs font-semibold text-[var(--text-secondary)]"
          >
            {label}
          </label>
        )}
        <div className="relative flex items-center w-full group">
          {icon && (
            <div className="absolute left-3.5 text-[var(--text-muted)] group-focus-within:text-[var(--brand-glow)] transition-colors pointer-events-none flex items-center justify-center">
              {icon}
            </div>
          )}
          <input
            {...props}
            id={inputId}
            ref={ref}
            aria-invalid={error ? true : props['aria-invalid']}
            aria-describedby={
              error
                ? [props['aria-describedby'], errorId].filter(Boolean).join(' ')
                : props['aria-describedby']
            }
            className={`w-full min-h-12 ${icon ? 'pl-10' : 'pl-4'} ${
              rightElement ? 'pr-12' : 'pr-4'
            } py-2.5 rounded-[var(--radius-md)] bg-[var(--bg-surface)] hover:bg-[var(--bg-elevated)] focus:bg-[var(--bg-elevated)] border ${
              error
                ? 'border-[var(--semantic-error)] focus:border-[var(--semantic-error)]'
                : 'border-[var(--border-subtle)] focus:border-[var(--brand-glow)]'
            } text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none transition-all duration-150 ${className}`}
          />
          {rightElement && (
            <div className="absolute right-1.5 flex items-center justify-center">
              {rightElement}
            </div>
          )}
        </div>
        {error && (
          <p
            id={errorId}
            role="alert"
            className="text-[11px] font-medium text-[var(--semantic-error)]"
          >
            {error}
          </p>
        )}
      </div>
    );
  }
);
Input.displayName = 'Input';
