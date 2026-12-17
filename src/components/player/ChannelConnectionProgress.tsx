import React from 'react';
import type { AppLanguage } from '../../types';
import { pickLang } from '../../utils/i18n';
import './channelConnectionProgress.css';

type Phase = 'connecting' | 'buffering' | 'recovering' | 'reconnecting' | 'switching';

interface Props {
  lang: AppLanguage;
  phase: Phase;
  title?: string;
  compact?: boolean;
  inline?: boolean;
}

// Indeterminate progress: actual startup and recovery events choose the phase.
// Playback events already remove the overlay; no timer simulates completion.
export function ChannelConnectionProgress({ lang, phase, title, compact, inline }: Props) {
  const label = phase === 'switching'
    ? pickLang(lang, { es: 'Cambiando señal', ca: 'Canviant senyal', en: 'Switching source' })
    : phase === 'recovering' || phase === 'reconnecting'
      ? pickLang(lang, { es: 'Restableciendo conexión', ca: 'Restablint connexió', en: 'Restoring connection' })
      : phase === 'buffering'
        ? pickLang(lang, { es: 'Sincronizando emisión', ca: 'Sincronitzant emissió', en: 'Synchronizing stream' })
        : pickLang(lang, { es: 'Conectando', ca: 'Connectant', en: 'Connecting' });
  return (
    <div className={'rtv-connection-progress' + (inline ? ' is-inline' : '') + (compact ? ' is-compact' : '')} data-phase={phase}>
      {!compact && title && <div className="rtv-connection-title">{title}</div>}
      {!compact && <div className="rtv-connection-label">{label}</div>}
      <div className="rtv-connection-track" role="progressbar" aria-label={label}>
        <div className="rtv-connection-beam" />
      </div>
    </div>
  );
}
