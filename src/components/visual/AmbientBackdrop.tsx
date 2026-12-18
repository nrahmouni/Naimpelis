/**
 * @module AmbientBackdrop
 * @description Living cinema Ambilight wash driven by an atomic Zustand v5 subscription
 * to useCineStore.ambient. Interpolates in GPU via OKLCH / color-mix() with zero re-renders
 * of sibling poster rows.
 */
import React from 'react';
import { useCineStore } from '../../core/cine/useCineStore';

export const AmbientBackdrop: React.FC<{ className?: string }> = ({ className = '' }) => {
  const ambient = useCineStore((s) => s.ambient);

  return (
    <div
      aria-hidden="true"
      data-cine-ambient={ambient.hex}
      style={
        {
          '--cine-ambient-rgb': ambient.rgb,
          '--cine-ambient-oklch': ambient.oklch,
          '--cine-ambient-tint': ambient.tint,
          '--cine-ambient-strong': ambient.strong,
        } as React.CSSProperties
      }
      className={`rtv-cine-ambient-backdrop pointer-events-none ${className}`}
    />
  );
};
