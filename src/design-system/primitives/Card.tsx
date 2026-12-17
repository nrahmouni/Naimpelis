import React from 'react';
import { motion } from 'motion/react';
import { Button } from './ActionPrimitives';
import { RiffanSpinner } from '../icons/RiffanIcons';

export interface CardProps extends React.HTMLAttributes<HTMLDivElement> {
  elevated?: boolean;
  interactive?: boolean;
  children: React.ReactNode;
}

export const Card: React.FC<CardProps> = ({
  elevated = false,
  interactive = false,
  children,
  className = '',
  ...props
}) => (
  <div
    {...props}
    className={`rounded-[var(--radius-lg)] border border-[var(--border-subtle)] ${
      elevated
        ? 'bg-[var(--bg-elevated)] shadow-[var(--shadow-elevation-2)]'
        : 'bg-[var(--bg-surface)]'
    } ${
      interactive
        ? 'hover:border-[var(--brand-glow)]/45 transition-colors duration-150 cursor-pointer'
        : ''
    } ${className}`}
  >
    {children}
  </div>
);

export interface EmptyStateProps {
  icon: React.ReactNode;
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
}

export const EmptyState: React.FC<EmptyStateProps> = ({
  icon,
  title,
  description,
  actionLabel,
  onAction,
}) => (
  <motion.div
    initial={{ opacity: 0, y: 8 }}
    animate={{ opacity: 1, y: 0 }}
    transition={{ duration: 0.22 }}
    className="py-12 px-6 rounded-[var(--radius-xl)] bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-center max-w-md mx-auto my-4 flex flex-col items-center shadow-[var(--shadow-elevation-1)]"
  >
    <div className="w-14 h-14 rounded-[var(--radius-lg)] bg-[var(--brand-primary)]/15 border border-[var(--brand-primary)]/35 flex items-center justify-center text-[var(--brand-glow)] mb-3.5">
      {icon}
    </div>
    <h4 className="font-display text-base font-bold text-[var(--text-primary)] tracking-tight">{title}</h4>
    <p className="text-xs text-[var(--text-secondary)] mt-1.5 leading-relaxed">{description}</p>
    {actionLabel && onAction && (
      <div className="mt-4">
        <Button variant="secondary" onClick={onAction}>
          {actionLabel}
        </Button>
      </div>
    )}
  </motion.div>
);

export const EmptyStateCard = EmptyState;
export type EmptyStateCardProps = EmptyStateProps;

export interface ProgressBarProps {
  value: number;
  max?: number;
  tone?: 'brand' | 'cyan' | 'live' | 'win';
  className?: string;
  label?: string;
}

const PROGRESS_TONES = {
  brand: 'bg-[var(--brand-primary)]',
  cyan: 'bg-[var(--accent-cyan)]',
  live: 'bg-[var(--semantic-live)]',
  win: 'bg-[var(--semantic-win)]',
} as const;

export const ProgressBar: React.FC<ProgressBarProps> = ({
  value,
  max = 100,
  tone = 'brand',
  className = '',
  label,
}) => {
  const pct = Number.isFinite(value) && Number.isFinite(max) && max > 0 ? Math.max(0, Math.min(100, (value / max) * 100)) : 0;
  return (
    <div
      role="progressbar"
      aria-valuenow={Math.round(pct)}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-label={label}
      className={`w-full h-1.5 rounded-full bg-white/[0.12] overflow-hidden ${className}`}
    >
      <div
        className={`h-full w-full rounded-full rtv-motion-progress ${PROGRESS_TONES[tone]}`}
        style={{ transform: `scaleX(${pct / 100})` }}
      />
    </div>
  );
};

export interface SpinnerProps {
  size?: number;
  className?: string;
}

export const Spinner: React.FC<SpinnerProps> = ({ size = 20, className = '' }) => (
  <RiffanSpinner size={size} className={className} />
);
