import React from 'react';
import type { AppLanguage, StreamTrack } from '../../types';
import { pickLang } from '../../utils/i18n';
import { getFeedHealth } from './playbackRecoveryPolicy';

export function SourceHealthLabel({track,lang,now}:{track:StreamTrack;lang:AppLanguage;now?:number}) {
  const state=getFeedHealth(track, now);
  const label=state==='available'
    ? pickLang(lang,{es:'Conexión comprobada',ca:'Connexió comprovada',en:'Connection checked'})
    : state==='degraded'
    ? pickLang(lang,{es:'Conexión inestable',ca:'Connexió inestable',en:'Unstable connection'})
    : state==='unavailable'
    ? pickLang(lang,{es:'No disponible',ca:'No disponible',en:'Unavailable'})
    : pickLang(lang,{es:'Sin comprobación reciente',ca:'Sense comprovació recent',en:'Not recently checked'});
  const color=state==='available'?'text-emerald-300':state==='degraded'?'text-amber-300':state==='unavailable'?'text-rose-300':'text-zinc-400';
  return <span className={color+' text-xs font-medium'}>{label}{state==='available'&&typeof track.health?.latencyMs==='number'&&Number.isFinite(track.health.latencyMs)&&track.health.latencyMs>0?' · '+Math.round(track.health.latencyMs)+' ms':''}</span>;
}
