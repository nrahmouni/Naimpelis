import React from 'react';
import { Check, ChevronDown } from '../icons/RiffanIcons';

export interface SwitchProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label?: string;
  description?: string;
  disabled?: boolean;
  className?: string;
}

export const Switch: React.FC<SwitchProps> = ({
  checked,
  onChange,
  label,
  description,
  disabled = false,
  className = '',
}) => (
  <button
    type="button"
    role="switch"
    aria-checked={checked}
    disabled={disabled}
    onClick={() => onChange(!checked)}
    className={`w-full min-h-11 flex items-center justify-between gap-3 text-left cursor-pointer disabled:opacity-50 ${className}`}
  >
    {(label || description) && (
      <span className="min-w-0">
        {label && <span className="block text-xs sm:text-sm font-semibold text-[var(--text-primary)]">{label}</span>}
        {description && <span className="block text-[11px] text-[var(--text-secondary)]">{description}</span>}
      </span>
    )}
    <span
      className={`relative w-11 h-6 rounded-full shrink-0 transition-colors duration-150 border ${
        checked
          ? 'bg-[var(--brand-primary)] border-[var(--brand-glow)]/50'
          : 'bg-white/[0.12] border-[var(--border-subtle)]'
      }`}
    >
      <span
        className={`absolute top-0.5 w-4.5 h-4.5 rounded-full bg-white shadow transition-transform duration-150 ${
          checked ? 'translate-x-5.5' : 'translate-x-0.5'
        }`}
      />
    </span>
  </button>
);

export interface CheckboxProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label: string;
  disabled?: boolean;
  className?: string;
}

export const Checkbox: React.FC<CheckboxProps> = ({
  checked,
  onChange,
  label,
  disabled = false,
  className = '',
}) => (
  <button
    type="button"
    role="checkbox"
    aria-checked={checked}
    disabled={disabled}
    onClick={() => onChange(!checked)}
    className={`min-h-10 inline-flex items-center gap-2.5 text-left cursor-pointer disabled:opacity-50 ${className}`}
  >
    <span
      className={`w-5 h-5 rounded-[var(--radius-sm)] border flex items-center justify-center transition-colors ${
        checked
          ? 'bg-[var(--brand-primary)] border-[var(--brand-glow)] text-white'
          : 'bg-[var(--bg-surface)] border-[var(--border-strong)] text-transparent'
      }`}
    >
      <Check className="w-3.5 h-3.5" />
    </span>
    <span className="text-xs sm:text-sm text-[var(--text-primary)]">{label}</span>
  </button>
);

export interface RadioOption<T extends string> {
  value: T;
  label: string;
}

export interface RadioProps<T extends string> {
  options: RadioOption<T>[];
  value: T;
  onChange: (value: T) => void;
  name: string;
  className?: string;
}

export function Radio<T extends string>({
  options,
  value,
  onChange,
  className = '',
}: RadioProps<T>) {
  return (
    <div role="radiogroup" className={`flex flex-wrap gap-2 ${className}`}>
      {options.map((opt) => {
        const selected = opt.value === value;
        return (
          <button
            key={opt.value}
            type="button"
            role="radio"
            aria-checked={selected}
            onClick={() => onChange(opt.value)}
            className={`min-h-10 px-3.5 rounded-[var(--radius-md)] border inline-flex items-center gap-2 text-xs font-semibold cursor-pointer transition-colors ${
              selected
                ? 'bg-[var(--brand-primary)]/20 border-[var(--brand-primary)] text-white'
                : 'bg-[var(--bg-surface)] border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-white'
            }`}
          >
            <span
              className={`w-3.5 h-3.5 rounded-full border flex items-center justify-center ${
                selected ? 'border-[var(--brand-glow)]' : 'border-[var(--text-muted)]'
              }`}
            >
              {selected && <span className="w-2 h-2 rounded-full bg-[var(--brand-glow)]" />}
            </span>
            <span>{opt.label}</span>
          </button>
        );
      })}
    </div>
  );
}

export interface SelectOption {
  value: string;
  label: string;
}

export interface SelectProps extends React.SelectHTMLAttributes<HTMLSelectElement> {
  options: SelectOption[];
  label?: string;
}

export const Select: React.FC<SelectProps> = ({ options, label, className = '', id, ...props }) => {
  const autoId = React.useId();
  const selectId = id || autoId;
  return (
    <div className="w-full space-y-1.5">
      {label && (
        <label htmlFor={selectId} className="block text-xs font-semibold text-[var(--text-secondary)]">
          {label}
        </label>
      )}
      <div className="relative">
        <select
          id={selectId}
          {...props}
          className={`w-full min-h-11 pl-3.5 pr-9 rounded-[var(--radius-md)] bg-[var(--bg-surface)] border border-[var(--border-subtle)] focus:border-[var(--brand-glow)] text-xs sm:text-sm text-[var(--text-primary)] appearance-none focus:outline-none cursor-pointer ${className}`}
        >
          {options.map((opt) => (
            <option key={opt.value} value={opt.value} className="bg-[var(--bg-surface)] text-white">
              {opt.label}
            </option>
          ))}
        </select>
        <ChevronDown className="w-4 h-4 text-[var(--text-muted)] pointer-events-none absolute right-3 top-1/2 -translate-y-1/2" />
      </div>
    </div>
  );
};
