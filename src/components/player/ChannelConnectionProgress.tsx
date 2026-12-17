import React from 'react';
import type { AppLanguage } from '../../types';
import { pickLang } from '../../utils/i18n';
import './channelConnectionProgress.css';

export type ConnectionPhase = 'connecting' | 'buffering' | 'recovering' | 'reconnecting' | 'switching';
interface Props {
  lang: AppLanguage;
  phase: ConnectionPhase;
  title?: string;
  compact?: boolean;
  active: boolean;
  canComplete: boolean;
  videoRef?: React.RefObject<HTMLVideoElement | null>;
  onCancel?: () => void;
  onTimeout?: () => void;
  live?: boolean;
  timeoutMs?: number;
}

// UX estimate, NOT a measurement of transferred data. Only a ready video
// may complete this estimate. A slow or failed stream never reaches 100.
export function estimateConnectionProgress(elapsedMs: number, phase: ConnectionPhase): number {
  const floor = phase === 'buffering' ? 62 : phase === 'connecting' ? 8 : 24;
  return Math.min(94, Math.max(floor, Math.round(8 + 87 * (1 - Math.exp(-Math.max(0, elapsedMs) / 2600)))));
}

export function ChannelConnectionProgress({ lang, phase, title, compact, active, canComplete, videoRef, onCancel, onTimeout, live = true, timeoutMs = 20_000 }: Props) {
  const [progress, setProgress] = React.useState(8);
  const [completing, setCompleting] = React.useState(false);
  const hadActive = React.useRef(false);
  const startedAt = React.useRef(0);
  const phaseRef = React.useRef(phase);
  const canCompleteRef = React.useRef(canComplete);
  const timeoutRef = React.useRef(onTimeout);
  timeoutRef.current = onTimeout;
  const budgetRef = React.useRef(timeoutMs);
  budgetRef.current = timeoutMs;
  phaseRef.current = phase;
  canCompleteRef.current = canComplete;
  React.useEffect(() => {
    if (active) {
      if (!hadActive.current) {
        startedAt.current = Date.now();
        setProgress(8);
      }
      hadActive.current = true;
      setCompleting(false);
      const started = startedAt.current;
      const timer = window.setInterval(() => {
        const elapsed = Date.now() - started;
        if (elapsed >= budgetRef.current && timeoutRef.current) {
          window.clearInterval(timer);
          timeoutRef.current();
          return;
        }
        const estimate = estimateConnectionProgress(elapsed, phaseRef.current);
        setProgress(old => Math.max(old, estimate));
      }, 100);
      return () => window.clearInterval(timer);
    }
    const wasLoading = hadActive.current;
    hadActive.current = false;
    const video = videoRef?.current;
    if (wasLoading && canCompleteRef.current && video && video.readyState >= 2 && !video.paused && !video.ended && video.videoWidth > 0) {
      setProgress(100);
      setCompleting(true);
      const timer = window.setTimeout(() => setCompleting(false), 220);
      return () => window.clearTimeout(timer);
    }
    setCompleting(false);
  }, [active, videoRef]);

  if (!active && !completing) return null;
  const done = !active && completing;
  const shown = done ? 100 : Math.min(94, progress);
  const label = done
    ? pickLang(lang, { es: 'Reproduciendo', ca: 'Reproduint', en: 'Playing' })
    : !live ? pickLang(lang, { es: 'Preparando reproducción', ca: 'Preparant reproducció', en: 'Preparing playback' })
    : phase === 'switching'
      ? pickLang(lang, { es: 'Sincronizando emisión', ca: 'Sincronitzant emissió', en: 'Synchronizing stream' })
      : phase === 'recovering' || phase === 'reconnecting'
        ? pickLang(lang, { es: 'Sincronizando emisión', ca: 'Sincronitzant emissió', en: 'Synchronizing stream' })
        : phase === 'buffering'
          ? pickLang(lang, { es: 'Sincronizando emisión', ca: 'Sincronitzant emissió', en: 'Synchronizing stream' })
          : pickLang(lang, { es: 'Conectando', ca: 'Connectant', en: 'Connecting' });
  return (
    <div className={'rtv-live-connection-overlay' + (done ? ' is-done' : '') + (compact ? ' is-compact' : '')}>
      <div className="rtv-connection-progress" data-phase={done ? 'ready' : phase}>
        {!compact && title && <div className="rtv-connection-title">{title}</div>}
        <div className="rtv-connection-meta">
          <span className="rtv-connection-label" role="status">{label}</span>
          <span className="rtv-connection-percent" aria-hidden="true">{shown}%</span>
        </div>
        <div className="rtv-connection-track" role="progressbar" aria-label={label} aria-valuetext={done ? label : pickLang(lang, { es: 'Progreso estimado: ' + shown + '%', ca: 'Progrés estimat: ' + shown + '%', en: 'Estimated progress: ' + shown + '%' })}>
          <div className="rtv-connection-beam" style={{ width: shown + '%' }} />
        </div>
        {active && onCancel && <button type="button" className="rtv-connection-cancel" onClick={e => { e.stopPropagation(); onCancel(); }}>{pickLang(lang, { es: 'Cancelar', ca: 'Cancel·lar', en: 'Cancel' })}</button>}
      </div>
    </div>
  );
}
