import React from 'react';
import type { AppLanguage, StreamTrack } from '../../types';
import { pickLang } from '../../utils/i18n';
import { getFeedHealth } from './playbackRecoveryPolicy';

export function SourceHealthLabel({
  track,
  lang,
  now,
  activePlayback = false,
}: {
  track: StreamTrack;
  lang: AppLanguage;
  now?: number;
  activePlayback?: boolean;
}) {
  const rawState = getFeedHealth(track, now);
  const state = rawState === 'unchecked' && activePlayback ? 'available' : rawState;
  const label =
    rawState === 'unchecked' && activePlayback
      ? pickLang(lang, { es: 'En reproducción', ca: 'En reproducció', en: 'Playing now' })
      : state === 'available'
      ? pickLang(lang, { es: 'Conexión comprobada', ca: 'Connexió comprovada', en: 'Connection checked' })
      : state === 'degraded'
      ? pickLang(lang, { es: 'Conexión inestable', ca: 'Connexió inestable', en: 'Unstable connection' })
      : state === 'unavailable'
      ? pickLang(lang, { es: 'No disponible', ca: 'No disponible', en: 'Unavailable' })
      : pickLang(lang, { es: 'Sin comprobación reciente', ca: 'Sense comprovació recent', en: 'Not recently checked' });
  const color =
    state === 'available'
      ? 'text-emerald-300'
      : state === 'degraded'
      ? 'text-amber-300'
      : state === 'unavailable'
      ? 'text-rose-300'
      : 'text-zinc-400';
  const checkedAt = track.health?.checkedAt ?? track.health?.lastCheckedAt;
  const checkedTitle =
    typeof checkedAt === 'number' && Number.isFinite(checkedAt)
      ? pickLang(lang, { es: 'Última comprobación: ', ca: 'Última comprovació: ', en: 'Last checked: ' }) +
        new Date(checkedAt).toLocaleString(lang === 'ca' ? 'ca-ES' : lang === 'es' ? 'es-ES' : 'en-GB')
      : undefined;
  return (
    <span title={checkedTitle} className={color + ' text-xs font-medium'}>
      {label}
      {rawState === 'available' &&
      typeof track.health?.latencyMs === 'number' &&
      Number.isFinite(track.health.latencyMs) &&
      track.health.latencyMs > 0
        ? ' · ' + Math.round(track.health.latencyMs) + ' ms'
        : ''}
    </span>
  );
}

