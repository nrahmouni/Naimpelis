import React, { useId } from 'react';
import { RIFFAN_MARK_STEM, RIFFAN_MARK_BODY, RIFFAN_MARK_LEG } from '../design-system/brandGeometry';

export function RibbonMark({ mono = false, compact = false }: { mono?: boolean; compact?: boolean }) {
  const id = 'fold' + useId().replace(/:/g, '');
  const ink = (name: string) => (mono ? 'currentColor' : `url(#${id}${name})`);

  return (
    <g transform={compact ? 'translate(-22 -22) scale(1.086)' : undefined}>
      {!mono && (
        <defs>
          <linearGradient id={`${id}spine`} x1="15%" y1="0%" x2="35%" y2="100%">
            <stop offset="0%" stopColor={compact ? '#6D28D9' : '#3B1178'} />
            <stop offset="34%" stopColor={compact ? '#A76BFF' : '#9146FF'} />
            <stop offset="70%" stopColor={compact ? '#7C3AED' : '#6D28D9'} />
            <stop offset="100%" stopColor={compact ? '#4C1D95' : '#311066'} />
          </linearGradient>
          <linearGradient id={`${id}sash`} x1="0%" y1="0%" x2="92%" y2="100%">
            <stop offset="8%" stopColor={compact ? '#6D28D9' : '#4C1D95'} />
            <stop offset="36%" stopColor="#9146FF" />
            <stop offset="70%" stopColor="#6366F1" />
            <stop offset="100%" stopColor="#38BDF8" />
          </linearGradient>
          <linearGradient id={`${id}silk`} x1="0%" y1="0%" x2="88%" y2="100%">
            <stop offset="0%" stopColor="#FFFFFF" />
            <stop offset="46%" stopColor="#FAF8FF" />
            <stop offset="78%" stopColor={compact ? '#EDE7FF' : '#DDD4FF'} />
            <stop offset="100%" stopColor={compact ? '#D4C7FF' : '#B5A6FA'} />
          </linearGradient>
          {!compact && <>
            <clipPath id={`${id}markClip`}>
              <path d={RIFFAN_MARK_STEM}/><path d={RIFFAN_MARK_LEG}/><path d={RIFFAN_MARK_BODY}/>
            </clipPath>
            <linearGradient id={`${id}sheen`} x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0"/>
              <stop offset="48%" stopColor="#E0F2FE" stopOpacity=".5"/>
              <stop offset="100%" stopColor="#FFFFFF" stopOpacity="0"/>
            </linearGradient>
          </>}
          {!compact && (
            <linearGradient id={`${id}crease`} x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#09080F" stopOpacity="0.46" />
              <stop offset="100%" stopColor="#09080F" stopOpacity="0" />
            </linearGradient>
          )}
        </defs>
      )}
      <path d={RIFFAN_MARK_STEM} fill={ink('spine')} />
      <path d={RIFFAN_MARK_LEG} fill={ink('sash')} />
      {!mono && !compact && (
        <path d="M211 252L282 243L312 287L238 292Z" fill={ink('crease')} />
      )}
      <path d={RIFFAN_MARK_BODY} fill={ink('silk')} />
      {!mono && !compact && <g clipPath={`url(#${id}markClip)`} aria-hidden="true">
        <rect className="rtv-brand-vector-sheen" x="-190" y="-20" width="160" height="552" fill={`url(#${id}sheen)`} opacity="0"/>
      </g>}
    </g>
  );
}
