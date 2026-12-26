import React, { useId, useRef } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion, useReducedMotion, useDragControls } from 'motion/react';
import type { AppLanguage } from '../../types';
export { HapticTvRemote, type HapticTvRemoteProps } from './HapticTvRemote';
import { pickLang } from '../../utils/i18n';
import { useFocusTrap } from '../../utils/useFocusTrap';
import { useBackInterceptor } from '../../lib/backInterceptor';
import { useSuppressFloatingBubble } from '../../utils/useSuppressFloatingBubble';
import { PosterImage } from './PosterImage';
import {
  RiffanCloseIcon,
  RiffanSpinner,
} from './RiffanIcons';

// ============================================================================
// 1. SINGLE SOURCE OF TRUTH: BUTTONS & INPUTS (Min 48px Touch Target)
// ============================================================================

export interface PrimaryButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  children: React.ReactNode;
  fullWidth?: boolean;
  size?: 'sm' | 'md' | 'lg';
  variant?: 'primary' | 'glass' | 'danger' | 'ghost' | 'secondary';
  loading?: boolean;
}

export const PrimaryButton: React.FC<PrimaryButtonProps> = ({
  children,
  fullWidth = false,
  size = 'md',
  variant = 'primary',
  loading = false,
  disabled,
  className = '',
  ...props
}) => {
  const sizeClass =
    size === 'lg'
      ? 'min-h-12 px-6 py-3 text-sm rounded-xl'
      : size === 'sm'
      ? 'min-h-11 px-3 py-1.5 text-sm rounded-lg'
      : 'min-h-11 px-4 py-2.5 text-sm rounded-xl';
  const variantClass =
    variant === 'glass'
      ? 'bg-white/[0.08] hover:bg-white/[0.14] border border-white/[0.16] text-white'
      : variant === 'danger'
      ? 'bg-rose-600 hover:bg-rose-500 border border-rose-400/40 text-white'
      : variant === 'ghost'
      ? 'bg-transparent hover:bg-white/[0.08] text-zinc-300 hover:text-white'
      : variant === 'secondary'
      ? 'bg-[var(--bg-surface)] hover:bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-[var(--text-primary)]'
      : 'rtv-cta-primary';
  return (
    <button
      {...props}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={`group relative overflow-hidden inline-flex items-center justify-center gap-2 font-display font-bold tracking-tight ${variantClass} active:scale-[0.98] transition-all duration-150 disabled:opacity-45 disabled:pointer-events-none select-none cursor-pointer ${
        fullWidth ? 'w-full' : ''
      } ${sizeClass} ${className}`}
    >
      {loading ? <RiffanSpinner size={16} tone="current" className="shrink-0" /> : null}
      {children}
    </button>
  );
};

export interface SecondaryButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  children: React.ReactNode;
  fullWidth?: boolean;
  active?: boolean;
  size?: 'md' | 'lg';
  loading?: boolean;
}

export const SecondaryButton: React.FC<SecondaryButtonProps> = ({
  children,
  fullWidth = false,
  active = false,
  size = 'md',
  loading = false,
  disabled,
  className = '',
  ...props
}) => {
  const sizeClass =
    size === 'lg'
      ? 'min-h-12 px-6 py-3 text-sm rounded-xl'
      : 'min-h-11 px-4 py-2.5 text-sm rounded-xl';
  return (
    <button
      {...props}
      disabled={disabled || loading}
      className={`inline-flex items-center justify-center gap-2 font-semibold active:scale-[0.98] transition-all duration-150 disabled:opacity-45 disabled:pointer-events-none select-none cursor-pointer border ${
        active
          ? 'bg-white/[0.12] border-white/30 text-white'
          : 'bg-[var(--bg-surface)] hover:bg-[#14141C] border-white/[0.1] hover:border-white/[0.22] text-zinc-200 hover:text-white'
      } ${fullWidth ? 'w-full' : ''} ${sizeClass} ${className}`}
    >
      {loading ? <RiffanSpinner size={16} className="shrink-0" /> : null}
      {children}
    </button>
  );
};

export interface IconButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  children: React.ReactNode;
  active?: boolean;
  variant?: 'glass' | 'ghost' | 'crimson';
}

export const IconButton: React.FC<IconButtonProps> = ({
  children,
  active = false,
  variant = 'glass',
  className = '',
  ...props
}) => {
  const variantClasses =
    variant === 'crimson'
      ? 'rtv-cta-primary'
      : variant === 'ghost'
      ? active
        ? 'bg-white/[0.12] text-white'
        : 'bg-transparent hover:bg-white/[0.08] text-zinc-400 hover:text-white'
      : active
      ? 'bg-white/[0.14] border border-white/25 text-white'
      : 'bg-[var(--bg-surface)] hover:bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-[var(--text-primary)]';

  return (
    <button
      {...props}
      className={`min-h-11 min-w-11 rounded-xl inline-flex items-center justify-center active:scale-95 transition-all duration-150 select-none cursor-pointer shrink-0 ${variantClasses} ${className}`}
    >
      {children}
    </button>
  );
};

export interface StandardInputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  icon?: React.ReactNode;
  rightElement?: React.ReactNode;
}

export const StandardInput = React.forwardRef<HTMLInputElement, StandardInputProps>(
  ({ icon, rightElement, className = '', ...props }, ref) => {
    return (
      <div className="relative flex items-center w-full group">
        {icon && (
          <div className="absolute left-3.5 text-zinc-500 group-focus-within:text-white transition-colors pointer-events-none flex items-center justify-center">
            {icon}
          </div>
        )}
        <input
          ref={ref}
          {...props}
          className={`w-full min-h-12 ${icon ? 'pl-10' : 'pl-4'} ${
            rightElement ? 'pr-12' : 'pr-4'
          } py-2.5 rounded-xl bg-[var(--bg-surface)] hover:bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-base text-[var(--text-primary)] placeholder:text-[var(--text-secondary)] focus-visible:outline-2 focus-visible:outline-[var(--brand-glow)] transition-all duration-150 ${className}`}
        />
        {rightElement && (
          <div className="absolute right-1.5 flex items-center justify-center">
            {rightElement}
          </div>
        )}
      </div>
    );
  }
);
StandardInput.displayName = 'StandardInput';

// ============================================================================
// 2. PROGRESSIVE DISCLOSURE: SPRING-ANIMATED UNIVERSAL BOTTOM SHEET
// ============================================================================

export interface BottomSheetProps {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  icon?: React.ReactNode;
  children: React.ReactNode;
  footer?: React.ReactNode;
  maxWidth?: string;
  lang?: AppLanguage;
}

export const BottomSheet: React.FC<BottomSheetProps> = ({
  isOpen,
  onClose,
  title,
  subtitle,
  icon,
  children,
  footer,
  maxWidth = 'sm:max-w-lg',
  lang = 'es',
}) => {
  const reduceMotion = useReducedMotion();
  const dragControls = useDragControls();
  const sheetRef = useRef<HTMLDivElement | null>(null);
  const titleId = useId();
  useFocusTrap(isOpen, onClose, sheetRef);
  useSuppressFloatingBubble(isOpen);
  useBackInterceptor(isOpen, `bottom-sheet-${titleId}`, onClose, {
    priority: 25,
    lockScroll: true,
  });

  const content = (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.15, ease: 'easeOut' }}
          className="fixed inset-0 z-[235] bg-black/76 backdrop-blur-md flex items-end sm:items-center justify-center sm:p-4 overflow-x-clip"
          onClick={onClose}
        >
          <motion.div
            ref={sheetRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby={titleId}
            tabIndex={-1}
            drag={reduceMotion ? false : 'y'}
            dragListener={false}
            dragControls={dragControls}
            dragConstraints={{ top: 0, bottom: 0 }}
            dragElastic={{ top: 0, bottom: 0.45 }}
            onDragEnd={(_, info) => {
              if (info.offset.y > 90 || info.velocity.y > 480) {
                onClose();
              }
            }}
            initial={{ opacity: 0, y: reduceMotion ? 0 : 32, scale: reduceMotion ? 1 : 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: reduceMotion ? 0 : 20, scale: reduceMotion ? 1 : 0.98 }}
            transition={
              reduceMotion
                ? { duration: 0 }
                : { type: 'spring', stiffness: 420, damping: 36 }
            }
            className={`rtv-system-sheet relative w-full min-w-0 max-w-full ${maxWidth} rounded-t-[28px] sm:rounded-[28px] bg-[#0A0A10]/94 backdrop-blur-2xl border-t sm:border border-white/[0.14] shadow-[0_-20px_70px_rgba(0,0,0,0.92)] overflow-hidden flex flex-col max-h-[88dvh] outline-none`}
            onClick={(e) => e.stopPropagation()}
          >
            {/* Top specular glass hairline */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-white/28 to-transparent"
            />
            {/* Drag handle for mobile swipe-to-dismiss feel */}
            <div onPointerDown={(event) => { if (!reduceMotion) dragControls.start(event); }} className="pt-3 pb-2 flex justify-center sm:hidden touch-none shrink-0">
              <div className="w-10 h-1 rounded-full bg-white/25" />
            </div>

            {/* Sticky Header — draggable on mobile for native iOS sheet physics */}
            <div
              onPointerDown={(event) => {
                if (reduceMotion) return;
                const target = event.target as HTMLElement | null;
                if (target?.closest('button, a, input, select, textarea')) return;
                dragControls.start(event);
              }}
              className="shrink-0 px-4 sm:px-5 py-3.5 border-b border-white/[0.08] flex items-center justify-between gap-3 min-w-0 bg-transparent touch-none sm:touch-auto"
            >
              <div className="flex items-center gap-3 min-w-0">
                {icon && (
                  <div className="w-9 h-9 rounded-xl bg-white/[0.06] border border-white/[0.12] flex items-center justify-center text-white shrink-0">
                    {icon}
                  </div>
                )}
                <div className="min-w-0">
                  <h3 id={titleId} className="font-display text-lg font-semibold text-[var(--text-primary)] tracking-tight leading-snug">
                    {title}
                  </h3>
                  {subtitle && (
                    <p className="text-xs text-zinc-400 leading-snug mt-0.5">{subtitle}</p>
                  )}
                </div>
              </div>
              <IconButton
                onClick={onClose}
                variant="ghost"
                data-tv-close="true"
                className="text-zinc-300 hover:text-white"
                aria-label={pickLang(lang, { es: 'Cerrar', ca: 'Tancar', en: 'Close' })}
              >
                <RiffanCloseIcon size={20} tone="current" animate="hover" />
              </IconButton>
            </div>

            {/* Body */}
            <div
              className={`p-4 sm:p-5 overflow-y-auto overflow-x-clip min-w-0 w-full custom-scrollbar space-y-4 ${
                footer ? 'pb-4' : 'pb-[max(1.25rem,env(safe-area-inset-bottom))]'
              }`}
            >
              {children}
            </div>

            {/* Optional Sticky Bottom Footer */}
            {footer && (
              <div className="shrink-0 px-4 sm:px-5 py-3.5 border-t border-white/[0.08] bg-black/40 backdrop-blur-md pb-[max(0.875rem,env(safe-area-inset-bottom))]">
                {footer}
              </div>
            )}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );

  if (typeof document !== 'undefined') {
    return createPortal(content, document.body);
  }
  return content;
};

// ============================================================================
// 3. FLOATING SPRING-SLIDING SEGMENTED CONTROL
// ============================================================================

export interface SegmentedOption<T extends string> {
  id: T;
  label: string;
  icon?: React.ReactNode;
  badge?: string | number;
}

export interface SegmentedControlProps<T extends string> {
  options: SegmentedOption<T>[];
  value: T;
  onChange: (value: T) => void;
  className?: string;
  layoutId?: string;
  compact?: boolean;
}

export function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
  className = '',
  layoutId,
  compact = false,
}: SegmentedControlProps<T>) {
  const reduceMotion = useReducedMotion();
  const autoId = useId();
  const pillId = layoutId || `seg-pill-${autoId}`;

  return (
    <div
      role="tablist"
      className={`rtv-segmented ${
        compact
          ? 'w-auto max-w-full min-w-0 inline-flex p-1 rounded-xl gap-1'
          : 'w-full min-w-0 p-1 rounded-xl flex items-center gap-1'
      } bg-[var(--bg-surface)] border border-[var(--border-subtle)] items-center overflow-x-auto no-scrollbar ${className}`}
    >
      {options.map((option) => {
        const isActive = option.id === value;
        return (
          <button
            key={option.id}
            type="button"
            role="tab"
            aria-selected={isActive}
            aria-pressed={isActive}
            onClick={() => onChange(option.id)}
            className={`relative flex items-center justify-center select-none cursor-pointer active:scale-[0.98] transition-colors duration-150 ${
              compact
                ? 'flex-none min-h-11 px-3.5 py-2 rounded-lg text-[13px] sm:text-sm font-medium gap-1.5 whitespace-nowrap'
                : 'flex-1 min-w-0 overflow-hidden min-h-11 px-2 sm:px-3.5 py-2 rounded-lg text-[12px] sm:text-sm font-medium gap-1 whitespace-nowrap'
            } ${isActive ? 'text-white !font-bold' : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'}`}
          >
            {isActive && (
              <motion.span
                layoutId={reduceMotion ? undefined : pillId}
                transition={reduceMotion ? { duration: 0 } : { type: 'spring', stiffness: 520, damping: 36, mass: 0.8 }}
                className="absolute inset-0 rounded-full bg-white/[0.16] border border-white/30 shadow-[inset_0_1px_0_rgba(255,255,255,0.36),0_4px_14px_rgba(0,0,0,0.32)] pointer-events-none"
                aria-hidden="true"
              />
            )}
            <span className="relative z-10 flex items-center justify-center gap-1.5 min-w-0 max-w-full overflow-hidden pointer-events-none">
              {option.icon && <span className="shrink-0">{option.icon}</span>}
              <span className="truncate whitespace-nowrap leading-tight text-center">{option.label}</span>
              {option.badge !== undefined && option.badge !== 0 && option.badge !== '0' && (
                <span
                  className={`text-[10px] font-mono font-bold leading-none tabular-nums shrink-0 ${
                    isActive ? 'text-white/85' : 'text-zinc-400'
                  }`}
                >
                  · {option.badge}
                </span>
              )}
            </span>
          </button>
        );
      })}
    </div>
  );
}

// ============================================================================
// 4. VISUAL STATES: SKELETON LOADERS & FRIENDLY EMPTY STATES
// ============================================================================

export const SkeletonPosterGrid: React.FC<{ count?: number; aspect?: 'poster' | 'video' }> = ({
  count = 10,
  aspect = 'poster',
}) => {
  return (
    <div
      className={
        aspect === 'poster'
          ? 'grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 lg:grid-cols-5 gap-3.5 sm:gap-4'
          : 'grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4'
      }
    >
      {Array.from({ length: count }).map((_, idx) => (
        <div
          key={idx}
          className={`relative overflow-hidden rounded-xl bg-[#141418] skeleton-shimmer ${
            aspect === 'poster' ? 'aspect-[2/3]' : 'aspect-video'
          }`}
        >
          <div className="absolute inset-x-0 bottom-0 p-3 space-y-2 bg-gradient-to-t from-black/75 to-transparent">
            <div className="h-3.5 w-3/4 rounded-full bg-white/10" />
            <div className="h-2.5 w-1/2 rounded-full bg-white/10" />
          </div>
        </div>
      ))}
    </div>
  );
};

export const MatchRowSkeleton: React.FC<{ rows?: number }> = ({ rows = 4 }) => (
  <div className="space-y-3" aria-busy="true">
    {Array.from({ length: rows }).map((_, idx) => (
      <div
        key={idx}
        className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 px-4 sm:px-5 py-4 rounded-xl bg-[#141418] skeleton-shimmer"
      >
        <div className="flex items-center gap-4 min-w-0 flex-1">
          <div className="h-5 w-14 rounded-md bg-white/[0.08] shrink-0" />
          <div className="flex items-center gap-3 min-w-0 flex-1">
            <div className="w-9 h-9 rounded-full bg-white/[0.08] shrink-0" />
            <div className="h-4 w-28 rounded-md bg-white/[0.08]" />
            <div className="h-6 w-14 rounded-lg bg-white/[0.1] shrink-0" />
            <div className="h-4 w-28 rounded-md bg-white/[0.08]" />
            <div className="w-9 h-9 rounded-full bg-white/[0.08] shrink-0 hidden sm:block" />
          </div>
        </div>
        <div className="h-9 w-28 rounded-lg bg-white/[0.09] shrink-0" />
      </div>
    ))}
  </div>
);

export interface EmptyStateCardProps {
  icon: React.ReactNode;
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
}

export const EmptyStateCard: React.FC<EmptyStateCardProps> = ({
  icon,
  title,
  description,
  actionLabel,
  onAction,
}) => {
  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.25 }}
      className="rtv-obsidian-empty py-12 px-6 rounded-3xl bg-[#0D0D12] border border-white/[0.08] text-center max-w-md mx-auto my-4 flex flex-col items-center shadow-[inset_0_1px_0_rgba(255,255,255,0.05)]"
    >
      <div className="rtv-obsidian-state-icon w-14 h-14 rounded-2xl bg-[#9146FF]/15 border border-[#9146FF]/35 flex items-center justify-center text-[#A78BFA] mb-3.5 shadow-inner">
        {icon}
      </div>
      <h4 className="font-display text-base font-bold text-white tracking-tight">{title}</h4>
      <p className="text-xs text-zinc-400 mt-1.5 leading-relaxed">{description}</p>
      {actionLabel && onAction && (
        <div className="mt-4">
          <SecondaryButton onClick={onAction}>{actionLabel}</SecondaryButton>
        </div>
      )}
    </motion.div>
  );
};

// HapticTvRemote extracted to ./HapticTvRemote.tsx and re-exported above.

// ============================================================================
// 6. REUSABLE UI PRIMITIVES: Button, Chip, Card, Poster, Skeleton, Error
// ============================================================================

export const Button = PrimaryButton;

export interface ChipProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  active?: boolean;
  children: React.ReactNode;
}

export const Chip: React.FC<ChipProps> = ({
  active = false,
  children,
  className = '',
  ...props
}) => (
  <button
    type="button"
    {...props}
    className={`min-h-10 px-4 rounded-full text-xs font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer active:scale-95 transition-all duration-150 border disabled:opacity-45 disabled:pointer-events-none ${
      active
        ? 'bg-white border-white text-black shadow-[0_4px_14px_rgba(255,255,255,0.16)]'
        : 'bg-white/[0.06] hover:bg-white/[0.13] border-white/[0.11] hover:border-white/[0.22] text-zinc-200 hover:text-white'
    } ${className}`}
  >
    {children}
  </button>
);

export interface CardProps extends React.HTMLAttributes<HTMLDivElement> {
  elevated?: boolean;
  children: React.ReactNode;
}

export const Card: React.FC<CardProps> = ({
  elevated = false,
  children,
  className = '',
  ...props
}) => (
  <div
    {...props}
    className={`rounded-2xl border border-white/[0.09] ${
      elevated ? 'bg-[#111116] shadow-[0_14px_36px_rgba(0,0,0,0.75)]' : 'bg-[var(--bg-surface)]'
    } ${className}`}
  >
    {children}
  </div>
);

export interface PosterProps {
  src?: string | null;
  title: string;
  subtitle?: string;
  onClick?: () => void;
  topRight?: React.ReactNode;
  aspect?: 'poster' | 'video';
  className?: string;
}

export const Poster: React.FC<PosterProps> = ({
  src,
  title,
  subtitle,
  onClick,
  topRight,
  aspect = 'poster',
  className = '',
}) => (
  <div
    className={`group relative overflow-hidden rounded-xl bg-[var(--bg-surface)] border border-white/[0.09] hover:border-white/30 transition-colors ${
      aspect === 'poster' ? 'aspect-[2/3]' : 'aspect-video'
    } ${className}`}
  >
    <button
      type="button"
      onClick={onClick}
      aria-label={title}
      className="absolute inset-0 z-0 cursor-pointer rounded-xl"
    />
    <div className="absolute inset-0 z-[1] pointer-events-none">
      <PosterImage
        src={src}
        alt={title}
        aspect={aspect}
        imgClassName="sm:group-hover:scale-105 transition-transform duration-300"
        fallbackTitle={title}
      />
    </div>
    {topRight && <div className="absolute top-2 right-2 z-10">{topRight}</div>}
    <div className="absolute inset-x-0 bottom-0 z-[2] pt-14 pb-3 px-3 bg-gradient-to-t from-black/95 via-black/75 to-transparent pointer-events-none">
      <div className="font-display font-bold text-xs sm:text-sm text-white leading-snug">
        {title}
      </div>
      {subtitle && (
        <div className="text-[11px] text-zinc-300 mt-0.5 tabular-nums">{subtitle}</div>
      )}
    </div>
  </div>
);

export const Skeleton = SkeletonPosterGrid;
export const EmptyState = EmptyStateCard;

export const Segmented = SegmentedControl;

export {
  Avatar,
  Badge,
  Checkbox,
  CommandPalette,
  Divider,
  Input,
  LiveBadge,
  MediaCard,
  Modal,
  ProgressBar,
  Radio,
  Rail,
  Select,
  Switch,
  Tabs,
  Tag,
  toast,
  type AvatarProps,
  type CommandPaletteItem,
  type InputProps,
  type SelectOption,
  type SelectProps,
  type TabsItem,
  type TagProps,
  type ToneVariant,
} from './DesignPrimitives';
