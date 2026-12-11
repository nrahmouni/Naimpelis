import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, Search, X } from 'lucide-react';

export interface InputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  icon?: React.ReactNode;
  rightElement?: React.ReactNode;
  error?: string;
}

export const Input = React.forwardRef<HTMLInputElement, InputProps>(
  ({ label, icon, rightElement, error, id, className = '', ...props }, ref) => {
    const fallbackId = React.useId();
    const inputId = id || fallbackId;
    const errorId = `${inputId}-error`;
    return (
      <div className="space-y-1.5 w-full">
        {label && (
          <label htmlFor={inputId} className="block text-xs font-semibold text-zinc-300">
            {label}
          </label>
        )}
        <div className="relative flex items-center w-full group">
          {icon && (
            <div className="absolute left-3.5 text-zinc-500 group-focus-within:text-[#A78BFA] transition-colors pointer-events-none flex items-center justify-center">
              {icon}
            </div>
          )}
          <input
            ref={ref}
            id={inputId}
            aria-invalid={error ? true : props['aria-invalid']}
            aria-describedby={error ? errorId : props['aria-describedby']}
            {...props}
            className={`w-full min-h-12 ${icon ? 'pl-10' : 'pl-4'} ${
              rightElement ? 'pr-12' : 'pr-4'
            } py-2.5 rounded-xl bg-[#050508] hover:bg-[#0B0B10] focus:bg-[#0B0B10] border ${
              error
                ? 'border-rose-500/70 focus:border-rose-400 focus:ring-2 focus:ring-rose-500/25'
                : 'border-white/[0.1] focus:border-[#9146FF] focus:ring-2 focus:ring-[#9146FF]/25'
            } text-sm text-white placeholder:text-zinc-500 focus:outline-none transition-all duration-150 ${className}`}
          />
          {rightElement && (
            <div className="absolute right-1.5 flex items-center justify-center">
              {rightElement}
            </div>
          )}
        </div>
        {error && (
          <p id={errorId} role="alert" className="text-[11px] font-medium text-rose-400">
            {error}
          </p>
        )}
      </div>
    );
  }
);
Input.displayName = 'Input';

export interface SelectOption {
  value: string;
  label: string;
}

export interface SelectProps extends React.SelectHTMLAttributes<HTMLSelectElement> {
  label?: string;
  options: SelectOption[];
  error?: string;
}

export const Select: React.FC<SelectProps> = ({
  label,
  options,
  error,
  id,
  className = '',
  ...props
}) => {
  const fallbackId = React.useId();
  const selectId = id || fallbackId;
  const errorId = `${selectId}-error`;
  return (
    <div className="space-y-1.5 w-full">
      {label && (
        <label htmlFor={selectId} className="block text-xs font-semibold text-zinc-300">
          {label}
        </label>
      )}
      <select
        id={selectId}
        aria-invalid={error ? true : props['aria-invalid']}
        aria-describedby={error ? errorId : props['aria-describedby']}
        {...props}
        className={`w-full min-h-12 px-3.5 py-2.5 rounded-xl bg-[#050508] hover:bg-[#0B0B10] focus:bg-[#0B0B10] border ${
          error
            ? 'border-rose-500/70 focus:border-rose-400 focus:ring-2 focus:ring-rose-500/25'
            : 'border-white/[0.1] focus:border-[#9146FF] focus:ring-2 focus:ring-[#9146FF]/25'
        } text-sm text-white focus:outline-none transition-all ${className}`}
      >
        {options.map((opt) => (
          <option key={opt.value} value={opt.value} className="bg-[#000000] text-white">
            {opt.label}
          </option>
        ))}
      </select>
      {error && (
        <p id={errorId} role="alert" className="text-[11px] font-medium text-rose-400">
          {error}
        </p>
      )}
    </div>
  );
};

export type ToneVariant = 'neutral' | 'brand' | 'cyan' | 'live' | 'win' | 'warn';

const TONE_CLASSES: Record<ToneVariant, string> = {
  neutral: 'bg-white/[0.06] border-white/15 text-zinc-200',
  brand: 'bg-[#7C3AED]/20 border-[#7C3AED]/45 text-violet-200',
  cyan: 'bg-sky-500/18 border-sky-400/40 text-sky-200',
  live: 'bg-rose-500/20 border-rose-400/45 text-rose-200',
  win: 'bg-emerald-500/20 border-emerald-400/40 text-emerald-200',
  warn: 'bg-amber-500/20 border-amber-400/40 text-amber-200',
};

export interface TagProps {
  children: React.ReactNode;
  tone?: ToneVariant;
  className?: string;
}

export const Tag: React.FC<TagProps> = ({ children, tone = 'neutral', className = '' }) => (
  <span
    className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md border text-[11px] font-semibold tracking-tight whitespace-nowrap ${TONE_CLASSES[tone]} ${className}`}
  >
    {children}
  </span>
);

export const Badge: React.FC<TagProps> = ({ children, tone = 'neutral', className = '' }) => (
  <span
    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[10px] font-mono font-bold uppercase tracking-wider whitespace-nowrap ${TONE_CLASSES[tone]} ${className}`}
  >
    {children}
  </span>
);

export const LiveBadge: React.FC<{
  compact?: boolean;
  label?: string;
  viewers?: number;
  telemetry?: string;
}> = ({
  compact = false,
  label = 'LIVE',
  viewers,
  telemetry,
}) => (
  <span
    className={`inline-flex items-center gap-1.5 rounded-md bg-rose-600/90 border border-rose-300/40 text-white font-mono font-bold uppercase tracking-wider ${
      compact ? 'px-1.5 py-0.5 text-[10px]' : 'px-2 py-0.5 text-[11px]'
    }`}
  >
    <span className="w-1.5 h-1.5 rounded-full bg-white animate-pulse" />
    <span>{label}</span>
    {typeof viewers === 'number' && (
      <span className="opacity-85 font-normal tabular-nums">· {viewers.toLocaleString('es-ES')}</span>
    )}
    {telemetry && <span className="opacity-75 font-normal">· {telemetry}</span>}
  </span>
);

export interface AvatarProps {
  name: string;
  size?: 'sm' | 'md' | 'lg';
  color?: string;
  online?: boolean;
}

export const Avatar: React.FC<AvatarProps> = ({
  name,
  size = 'md',
  color = '#7C3AED',
  online,
}) => {
  const dim = size === 'sm' ? 'w-8 h-8 text-xs' : size === 'lg' ? 'w-12 h-12 text-base' : 'w-10 h-10 text-sm';
  const initials = (name || 'TV')
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() || '')
    .join('') || 'TV';

  return (
    <div className="relative inline-flex shrink-0">
      <div
        className={`${dim} rounded-xl border border-white/20 font-display font-bold text-white flex items-center justify-center shadow-inner`}
        style={{ backgroundColor: color }}
      >
        {initials}
      </div>
      {typeof online === 'boolean' && (
        <span
          className={`absolute -bottom-0.5 -right-0.5 w-3 h-3 rounded-full border-2 border-[#08080C] ${
            online ? 'bg-emerald-400' : 'bg-zinc-500'
          }`}
        />
      )}
    </div>
  );
};

export const Divider: React.FC<{ label?: string; className?: string }> = ({
  label,
  className = '',
}) => (
  <div className={`flex items-center gap-3 py-1 ${className}`}>
    <div className="h-px flex-1 bg-white/[0.08]" />
    {label && (
      <span className="text-[11px] font-mono uppercase tracking-wider text-zinc-400 shrink-0">
        {label}
      </span>
    )}
    <div className="h-px flex-1 bg-white/[0.08]" />
  </div>
);

export const ProgressBar: React.FC<{
  value: number;
  tone?: 'brand' | 'win' | 'warn';
  label?: string;
}> = ({ value, tone = 'brand', label }) => {
  const pct = Math.max(0, Math.min(100, Number(value) || 0));
  const fillClass =
    tone === 'win'
      ? 'bg-emerald-500'
      : tone === 'warn'
      ? 'bg-amber-500'
      : 'bg-[#7C3AED]';

  return (
    <div className="space-y-1.5 w-full">
      {label && (
        <div className="flex items-center justify-between text-xs text-zinc-300">
          <span>{label}</span>
          <span className="font-mono text-zinc-400 tabular-nums">{Math.round(pct)}%</span>
        </div>
      )}
      <div className="h-2 rounded-md bg-white/[0.07] overflow-hidden border border-white/[0.06]">
        <div
          className={`h-full transition-all duration-300 ${fillClass}`}
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  );
};

export interface TabsItem<T extends string> {
  id: T;
  label: string;
  badge?: string | number;
}

export function Tabs<T extends string>({
  value,
  onChange,
  items,
}: {
  value: T;
  onChange: (next: T) => void;
  items: TabsItem<T>[];
}) {
  return (
    <div className="flex items-center gap-1 border-b border-white/[0.1] overflow-x-auto">
      {items.map((item) => {
        const active = item.id === value;
        return (
          <button
            key={item.id}
            type="button"
            onClick={() => onChange(item.id)}
            className={`min-h-10 px-3.5 py-2 text-xs font-semibold border-b-2 transition-colors whitespace-nowrap cursor-pointer inline-flex items-center gap-1.5 ${
              active
                ? 'border-[#7C3AED] text-white'
                : 'border-transparent text-zinc-400 hover:text-white'
            }`}
          >
            <span>{item.label}</span>
            {item.badge !== undefined && (
              <span className="px-1.5 py-0.5 rounded bg-white/[0.08] text-[10px] font-mono tabular-nums">
                {item.badge}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}

export const Switch: React.FC<{
  checked: boolean;
  onChange: (next: boolean) => void;
  label: string;
  description?: string;
}> = ({ checked, onChange, label, description }) => (
  <button
    type="button"
    role="switch"
    aria-checked={checked}
    onClick={() => onChange(!checked)}
    className="w-full flex items-center justify-between gap-3 p-3 rounded-xl bg-[#0A0A0E] border border-white/[0.08] hover:border-white/20 text-left cursor-pointer transition-colors"
  >
    <div className="min-w-0">
      <p className="text-xs font-semibold text-white">{label}</p>
      {description && <p className="text-[11px] text-zinc-400 mt-0.5">{description}</p>}
    </div>
    <span
      className={`w-10 h-6 rounded-lg p-0.5 transition-colors shrink-0 flex items-center ${
        checked ? 'bg-[#7C3AED] justify-end' : 'bg-zinc-800 justify-start'
      }`}
    >
      <span className="w-5 h-5 rounded-md bg-white shadow" />
    </span>
  </button>
);

export const Checkbox: React.FC<{
  checked: boolean;
  onChange: (next: boolean) => void;
  label: string;
}> = ({ checked, onChange, label }) => (
  <button
    type="button"
    role="checkbox"
    aria-checked={checked}
    onClick={() => onChange(!checked)}
    className="inline-flex items-center gap-2 text-xs font-medium text-zinc-200 cursor-pointer"
  >
    <span
      className={`w-5 h-5 rounded-md border flex items-center justify-center transition-colors ${
        checked ? 'bg-[#7C3AED] border-[#7C3AED] text-white' : 'bg-[#0A0A0E] border-white/20'
      }`}
    >
      {checked && <Check className="w-3.5 h-3.5" />}
    </span>
    <span>{label}</span>
  </button>
);

export function Radio<T extends string = string>({
  value,
  onChange,
  options,
}: {
  name: string;
  value: T;
  onChange: (next: T) => void;
  options: Array<{ value: T; label: string }>;
}) {
  return (
    <div className="inline-flex items-center gap-3">
      {options.map((opt) => {
        const selected = opt.value === value;
        return (
          <button
            key={opt.value}
            type="button"
            role="radio"
            aria-checked={selected}
            onClick={() => onChange(opt.value)}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-200 cursor-pointer"
          >
            <span
              className={`w-4 h-4 rounded-full border flex items-center justify-center ${
                selected ? 'border-[#7C3AED]' : 'border-white/25'
              }`}
            >
              {selected && <span className="w-2 h-2 rounded-full bg-[#7C3AED]" />}
            </span>
            <span>{opt.label}</span>
          </button>
        );
      })}
    </div>
  );
}

export const Rail: React.FC<{
  title: string;
  subtitle?: string;
  children: React.ReactNode;
}> = ({ title, subtitle, children }) => (
  <div className="space-y-2.5">
    <div>
      <h4 className="font-display font-bold text-sm text-white">{title}</h4>
      {subtitle && <p className="text-xs text-zinc-400">{subtitle}</p>}
    </div>
    <div className="flex items-stretch gap-3 overflow-x-auto pb-2 custom-scrollbar">
      {children}
    </div>
  </div>
);

export const MediaCard: React.FC<{
  aspect?: '2/3' | '16/9' | '1/1';
  title: string;
  subtitle?: string;
  badge?: React.ReactNode;
  progressPercent?: number;
  onClick?: () => void;
}> = ({ aspect = '2/3', title, subtitle, badge, progressPercent, onClick }) => {
  const aspectClass =
    aspect === '16/9' ? 'aspect-video' : aspect === '1/1' ? 'aspect-square' : 'aspect-[2/3]';
  return (
    <button
      type="button"
      onClick={onClick}
      className={`w-full ${aspectClass} rtv-cv-auto relative overflow-hidden rounded-xl bg-gradient-to-br from-[#161724] to-[#09090D] border border-white/[0.1] hover:border-white/30 text-left flex flex-col justify-between p-3 cursor-pointer transition-all`}
    >
      <div className="flex justify-end">{badge}</div>
      <div className="space-y-1">
        <p className="font-display font-bold text-xs text-white truncate">{title}</p>
        {subtitle && <p className="text-[11px] text-zinc-400 truncate">{subtitle}</p>}
        {typeof progressPercent === 'number' && (
          <div className="h-1 rounded-full bg-white/15 overflow-hidden mt-1.5">
            <div
              className="h-full bg-[#7C3AED]"
              style={{ width: `${Math.max(0, Math.min(100, progressPercent))}%` }}
            />
          </div>
        )}
      </div>
    </button>
  );
};

export const Modal: React.FC<{
  isOpen: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
}> = ({ isOpen, onClose, title, subtitle, children, footer }) => {
  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const dialog = (
    <div
      className="fixed inset-0 z-[235] bg-black/85 backdrop-blur-xl flex items-end sm:items-center justify-center sm:p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        className="w-full sm:max-w-lg rounded-t-2xl sm:rounded-2xl bg-[#0A0A0E] border border-white/[0.1] shadow-2xl overflow-hidden flex flex-col max-h-[88dvh]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-3.5 border-b border-white/[0.09] flex items-center justify-between gap-3">
          <div className="min-w-0">
            <h3 className="font-display text-base font-bold text-white">{title}</h3>
            {subtitle && <p className="text-xs text-zinc-400 mt-0.5">{subtitle}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar"
            className="min-h-10 min-w-10 rounded-xl hover:bg-white/[0.08] flex items-center justify-center text-zinc-300 hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="p-5 overflow-y-auto space-y-4">{children}</div>
        {footer && (
          <div className="px-5 py-3.5 border-t border-white/[0.09] flex items-center justify-end gap-2">
            {footer}
          </div>
        )}
      </div>
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(dialog, document.body) : dialog;
};

export interface CommandPaletteItem {
  id: string;
  label: string;
  group?: string;
  shortcut?: string;
  onSelect: () => void;
}

export const CommandPalette: React.FC<{
  isOpen: boolean;
  onClose: () => void;
  items: CommandPaletteItem[];
}> = ({ isOpen, onClose, items }) => {
  const [query, setQuery] = useState('');

  useEffect(() => {
    if (!isOpen) setQuery('');
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const q = query.trim().toLowerCase();
  const filtered = q
    ? items.filter((i) => `${i.label} ${i.group || ''}`.toLowerCase().includes(q))
    : items;

  const node = (
    <div
      className="fixed inset-0 z-[260] bg-black/80 backdrop-blur-md flex items-start justify-center pt-20 px-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg rounded-2xl bg-[#0B0B10] border border-white/[0.12] shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="p-3 border-b border-white/[0.08] flex items-center gap-2.5">
          <Search className="w-4 h-4 text-zinc-400 shrink-0" />
          <input
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Buscar comando o mundo..."
            className="w-full bg-transparent text-sm text-white placeholder:text-zinc-500 focus:outline-none"
          />
        </div>
        <div className="p-2 max-h-72 overflow-y-auto space-y-1">
          {filtered.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                item.onSelect();
                onClose();
              }}
              className="w-full px-3 py-2.5 rounded-lg hover:bg-white/[0.07] flex items-center justify-between gap-2 text-left cursor-pointer"
            >
              <div>
                <p className="text-xs font-semibold text-white">{item.label}</p>
                {item.group && <p className="text-[10px] text-zinc-400">{item.group}</p>}
              </div>
              {item.shortcut && (
                <span className="px-1.5 py-0.5 rounded bg-white/[0.08] text-[10px] font-mono text-zinc-300">
                  {item.shortcut}
                </span>
              )}
            </button>
          ))}
        </div>
      </div>
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(node, document.body) : node;
};

function emitDesignToast(message: string, tone: 'success' | 'info' | 'warn') {
  if (typeof document === 'undefined') return;
  const el = document.createElement('div');
  el.textContent = message;
  el.className = `fixed bottom-5 right-5 z-[9999] px-4 py-2.5 rounded-xl border text-xs font-semibold shadow-2xl pointer-events-none ${
    tone === 'success'
      ? 'bg-emerald-950/95 border-emerald-400/40 text-emerald-100'
      : tone === 'warn'
      ? 'bg-amber-950/95 border-amber-400/40 text-amber-100'
      : 'bg-[#12121A]/95 border-white/20 text-white'
  }`;
  document.body.appendChild(el);
  window.setTimeout(() => {
    el.remove();
  }, 2400);
}

export const toast = {
  success: (msg: string) => emitDesignToast(msg, 'success'),
  info: (msg: string) => emitDesignToast(msg, 'info'),
  warn: (msg: string) => emitDesignToast(msg, 'warn'),
};
