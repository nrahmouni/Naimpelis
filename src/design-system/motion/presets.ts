import type { Transition } from 'motion/react';

export const RIFFAN_EASE = [0.22, 1, 0.36, 1] as const;

export const RIFFAN_SPRING: Transition = {
  type: 'spring',
  stiffness: 380,
  damping: 32,
  mass: 0.9,
};

export const RIFFAN_FAST_TRANSITION: Transition = {
  duration: 0.16,
  ease: RIFFAN_EASE,
};

export const RIFFAN_BASE_TRANSITION: Transition = {
  duration: 0.24,
  ease: RIFFAN_EASE,
};

export const RIFFAN_SLOW_TRANSITION: Transition = {
  duration: 0.36,
  ease: RIFFAN_EASE,
};

export const motionFadeScale = {
  initial: { opacity: 0, scale: 0.97 },
  animate: { opacity: 1, scale: 1 },
  exit: { opacity: 0, scale: 0.98 },
  transition: RIFFAN_FAST_TRANSITION,
};

export const motionSheetUp = {
  initial: { opacity: 0, y: 20 },
  animate: { opacity: 1, y: 0 },
  exit: { opacity: 0, y: 14 },
  transition: RIFFAN_FAST_TRANSITION,
};

export const motionFade = {
  initial: { opacity: 0 },
  animate: { opacity: 1 },
  exit: { opacity: 0 },
  transition: RIFFAN_FAST_TRANSITION,
};

export function prefersReducedMotion(): boolean {
  if (typeof document !== 'undefined') {
    if (document.documentElement.getAttribute('data-reduced-motion') === 'true') {
      return true;
    }
  }
  if (typeof window !== 'undefined' && window.matchMedia) {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  }
  return false;
}
