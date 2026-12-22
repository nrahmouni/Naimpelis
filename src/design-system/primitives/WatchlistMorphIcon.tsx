import React from 'react';
import { motion, useReducedMotion } from 'motion/react';

export interface WatchlistMorphIconProps {
  saved: boolean;
  size?: number;
  strokeWidth?: number;
  className?: string;
}

/**
 * Plus-to-tick vector morph inspired by Apple TV watchlist feedback
 * (21ar/open-ui references: shots/1702 and snippets/025).
 * Both strokes share a single viewBox anchor so the button never shifts layout,
 * and reduced-motion users get an immediate zero-overshoot swap.
 */
export const WatchlistMorphIcon: React.FC<WatchlistMorphIconProps> = ({
  saved,
  size = 18,
  strokeWidth = 2.2,
  className = '',
}) => {
  const reduceMotion = useReducedMotion();

  const transition = reduceMotion
    ? { duration: 0 }
    : { type: 'spring' as const, stiffness: 460, damping: 28, mass: 0.7 };

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 20 20"
      fill="none"
      aria-hidden="true"
      className={`shrink-0 ${className}`}
    >
      <motion.line
        initial={false}
        animate={
          saved
            ? { x1: 4.5, y1: 10.6, x2: 8.2, y2: 14.3 }
            : { x1: 4.2, y1: 10, x2: 15.8, y2: 10 }
        }
        transition={transition}
        stroke="currentColor"
        strokeWidth={strokeWidth}
        strokeLinecap="round"
      />
      <motion.line
        initial={false}
        animate={
          saved
            ? { x1: 8.2, y1: 14.3, x2: 15.8, y2: 6.2 }
            : { x1: 10, y1: 4.2, x2: 10, y2: 15.8 }
        }
        transition={
          reduceMotion
            ? { duration: 0 }
            : { type: 'spring' as const, stiffness: 460, damping: 28, mass: 0.7, delay: saved ? 0.03 : 0 }
        }
        stroke="currentColor"
        strokeWidth={strokeWidth}
        strokeLinecap="round"
      />
    </svg>
  );
};
