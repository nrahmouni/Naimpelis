import React, { useId } from 'react';
import { RIFFAN_MARK_STEM, RIFFAN_MARK_BODY, RIFFAN_MARK_LEG } from '../design-system/brandGeometry';

export function RibbonMark({ mono = false }: { mono?: boolean }) {
  const id = 'fold' + useId().replace(/:/g, '');
  const ink = (name: string) => mono ? 'currentColor' : 'url(#' + id + name + ')';
  return <>
    {!mono && <defs>
      <linearGradient id={id+"spine"} x1="0%" y1="0%" x2="0%" y2="100%">
      <stop offset="0%" stopColor="#30125E"/>
      <stop offset="30%" stopColor="#9A61FF"/>
      <stop offset="58%" stopColor="#7940EA"/>
      <stop offset="100%" stopColor="#492195"/>
      </linearGradient>
      <linearGradient id={id+"sash"} x1="0%" y1="0%" x2="85%" y2="100%">
      <stop offset="12%" stopColor="#32105B"/>
      <stop offset="35%" stopColor="#853CFF"/>
      <stop offset="70%" stopColor="#6475FF"/>
      <stop offset="100%" stopColor="#34CCFF"/>
      </linearGradient>
      <linearGradient id={id+"silk"} x1="0%" y1="0%" x2="85%" y2="100%">
      <stop offset="0%" stopColor="#FFFFFF"/>
      <stop offset="30%" stopColor="#F5F2FF"/>
      <stop offset="58%" stopColor="#CBC2FF"/>
      <stop offset="100%" stopColor="#A39AF0"/>
      </linearGradient>
      </defs>}
    <path d={RIFFAN_MARK_STEM} fill={ink('spine')} />
    <path d={RIFFAN_MARK_LEG} fill={ink('sash')} />
    <path d={RIFFAN_MARK_BODY} fill={ink('silk')} />
  </>;
}
