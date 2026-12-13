import React, { useId } from 'react';
import { RIFFAN_MARK_STEM, RIFFAN_MARK_BODY, RIFFAN_MARK_LEG } from '../design-system/brandGeometry';

export function RibbonMark({ mono = false, compact = false }: { mono?: boolean; compact?: boolean }) {
  const id = 'fold' + useId().replace(/:/g, '');
  const ink = (name: string) => mono ? 'currentColor' : 'url(#' + id + name + ')';
  return <>
    {!mono && <defs>
      <linearGradient id={id+"spine"} x1="0%" y1="0%" x2="0%" y2="100%">
      <stop offset="0%" stopColor={compact ? '#4C1D95' : '#2E1065'}/>
      <stop offset="32%" stopColor="#9D63FF"/>
      <stop offset="64%" stopColor="#7C3AED"/>
      <stop offset="100%" stopColor="#4C1D95"/>
      </linearGradient>
      <linearGradient id={id+"sash"} x1="0%" y1="0%" x2="88%" y2="100%">
      <stop offset="10%" stopColor="#431887"/>
      <stop offset="38%" stopColor="#9146FF"/>
      <stop offset="72%" stopColor="#6078FF"/>
      <stop offset="100%" stopColor="#38BDF8"/>
      </linearGradient>
      <linearGradient id={id+"silk"} x1="0%" y1="0%" x2="85%" y2="100%">
      <stop offset="0%" stopColor="#FFFFFF"/>
      <stop offset="38%" stopColor="#F8F6FF"/>
      <stop offset="70%" stopColor={compact ? '#E4DCFF' : '#D5CBFF'}/>
      <stop offset="100%" stopColor={compact ? '#C4B5FD' : '#A99CF5'}/>
      </linearGradient>
      </defs>}
    <path d={RIFFAN_MARK_STEM} fill={ink('spine')} />
    <path d={RIFFAN_MARK_LEG} fill={ink('sash')} />
    <path d={RIFFAN_MARK_BODY} fill={ink('silk')} />
  </>;
}
