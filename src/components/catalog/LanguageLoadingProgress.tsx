import React from 'react';
import type { AppLanguage } from '../../types';
import { pickLang } from '../../utils/i18n';
import '../player/channelConnectionProgress.css';

export function estimateLanguageProgress(elapsedMs: number): number {
  return Math.min(94,Math.round(8+87*(1-Math.exp(-Math.max(0,elapsedMs)/3500))));
}
export function LanguageLoadingProgress({lang,active,confirmed,compact=false}:{lang:AppLanguage;active:boolean;confirmed:boolean;compact?:boolean}) {
  if (!active && !confirmed) return null;
  const label = active
    ? pickLang(lang, { es: 'Buscando idiomas…', ca: 'Cercant idiomes…', en: 'Checking languages…' })
    : pickLang(lang, { es: 'Idiomas encontrados', ca: 'Idiomes trobats', en: 'Languages found' });
  if (!active) return <span className="sr-only" role="status">{label}</span>;
  return (
    <div className={'rtv-language-progress' + (compact ? ' is-compact' : '')}>
      <span className="rtv-connection-label" role="status">{label}</span>
      <div className="rtv-connection-track" role="progressbar" aria-label={label}>
        <div className="rtv-connection-beam rtv-language-scan" />
      </div>
    </div>
  );
}
