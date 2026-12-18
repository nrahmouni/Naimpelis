import React from 'react';
import { X } from 'lucide-react';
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
  onClose?: () => void;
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

// Integrate progress over elapsed time, not the current source's lifetime.
export function advanceConnectionProgress(previous: number, elapsedMs: number, phase: ConnectionPhase): number {
  const prior = Math.min(94, Math.max(8, previous));
  const slow = phase === 'switching' || phase === 'recovering' || phase === 'reconnecting';
  const elapsed = Math.min(1000, Math.max(0, elapsedMs));
  return Math.min(94, prior + (95-prior)*(1-Math.exp(-elapsed/(slow ? 6500 : 2600))));
}

export function ChannelConnectionProgress({ lang, phase, title, compact, active, canComplete, videoRef, onCancel, onClose, onTimeout, live = true, timeoutMs = 20_000 }: Props) {
  const [progress, setProgress] = React.useState(8);
  const [completing, setCompleting] = React.useState(false);
  const [holding, setHolding] = React.useState(false);
  const hadActive = React.useRef(false);
  const startedAt = React.useRef(0);
  const lastTickAt = React.useRef(0);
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
        lastTickAt.current = startedAt.current;
        setProgress(8);
      }
      hadActive.current = true;
      setHolding(true);
      setCompleting(false);
      const started = startedAt.current;
      const timer = window.setInterval(() => {
        const elapsed = Date.now() - started;
        if (elapsed >= budgetRef.current && timeoutRef.current) {
          window.clearInterval(timer);
          timeoutRef.current();
          return;
        }
        const now = Date.now();
        const delta = now - lastTickAt.current;
        lastTickAt.current = now;
        setProgress(old => advanceConnectionProgress(old, delta, phaseRef.current));
      }, 100);
      return () => window.clearInterval(timer);
    }
    if (!hadActive.current) return;
    // Keep ownership during short gaps between failed and replacement sources.
    // A successful presentation must survive the settle window.
    let finishTimer: number | undefined;
    const settleTimer = window.setTimeout(() => {
      hadActive.current = false;
      setHolding(false);
      const video = videoRef?.current;
      if (canCompleteRef.current && video && video.readyState >= 2 && !video.paused && !video.seeking && !video.ended && video.videoWidth > 0) {
        setProgress(100);
        setCompleting(true);
        finishTimer = window.setTimeout(() => setCompleting(false), 220);
      } else setCompleting(false);
    }, 350);
    return () => {
      window.clearTimeout(settleTimer);
      if (finishTimer !== undefined) window.clearTimeout(finishTimer);
    };
  }, [active, videoRef]);

  if (!active && !holding && !completing) return null;
  const done = !active && completing;
  const shown = done ? 100 : Math.min(94, Math.round(progress));
  const label = done
    ? pickLang(lang, { es: 'Reproduciendo', ca: 'Reproduint', en: 'Playing' })
    : live ? pickLang(lang, { es: 'Preparando emisión', ca: 'Preparant emissió', en: 'Preparing stream' })
    : pickLang(lang, { es: 'Preparando reproducción', ca: 'Preparant reproducció', en: 'Preparing playback' });
  const closeLabel = pickLang(lang, { es: 'Cerrar reproductor', ca: 'Tancar reproductor', en: 'Close player' });
  return (
    <div className={'rtv-live-connection-overlay' + (done ? ' is-done' : '') + (compact ? ' is-compact' : '')}>
      {!done && onClose && (
        <button
          type="button"
          className="rtv-connection-close"
          data-connection-close="true"
          onClick={e => {
            e.stopPropagation();
            onClose();
          }}
          aria-label={closeLabel}
          title={closeLabel}
        >
          <X size={compact ? 14 : 18} strokeWidth={2.25} aria-hidden="true" />
        </button>
      )}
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
