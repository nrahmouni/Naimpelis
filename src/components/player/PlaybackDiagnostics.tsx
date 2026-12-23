import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Activity, ChevronDown, X } from 'lucide-react';
import type { AppLanguage, StreamTrack } from '../../types';
import { pickLang } from '../../utils/i18n';
import { SourceHealthLabel } from './SourceHealthLabel';
import { extractTechnicalSourceInfo } from './trackLabelUtils';
import { getUxQualitySummary } from '../../utils/uxQualityMetrics';
import { getActivePlaybackDiagnosticError } from '../../utils/playbackDiagnosticTracer';
import { useVisibilityInterval } from '../../utils/visibilityInterval';
import { computeBufferedAheadSeconds } from './playbackRecoveryPolicy';

interface Snapshot {
  online: boolean;
  resolution: string | null;
  bufferedSeconds: number | null;
  errorCode: string | null;
}

function readSnapshot(video: HTMLVideoElement | null): Snapshot {
  const bufferedSeconds = video ? computeBufferedAheadSeconds(video.buffered, video.currentTime) : null;
  const mediaCode = video?.error?.code;
  const traceError = getActivePlaybackDiagnosticError();
  return {
    online: typeof navigator === 'undefined' || navigator.onLine !== false,
    resolution:
      video?.videoWidth && video.videoHeight ? `${video.videoWidth} × ${video.videoHeight}` : null,
    bufferedSeconds,
    errorCode:
      typeof mediaCode === 'number'
        ? traceError
          ? `MEDIA ${mediaCode} · ${traceError}`
          : `MEDIA ${mediaCode}`
        : traceError,
  };
}

interface Props {
  playbackFailed?: boolean;
  lang: AppLanguage;
  videoRef: React.RefObject<HTMLVideoElement | null>;
  track?: StreamTrack;
  className?: string;
  presentation?: 'inline' | 'sheet';
}

export function PlaybackDiagnostics({
  lang,
  videoRef,
  track,
  className,
  playbackFailed = false,
  presentation = 'inline',
}: Props) {
  const [open, setOpen] = useState(false);
  const [snapshot, setSnapshot] = useState<Snapshot>(() => readSnapshot(videoRef.current));

  useVisibilityInterval(() => {
    if (!open) return;
    setSnapshot(readSnapshot(videoRef.current));
  }, open ? 2000 : null);

  useEffect(() => {
    if (!open) return;
    const update = () => setSnapshot(readSnapshot(videoRef.current));
    update();
    window.addEventListener('online', update);
    window.addEventListener('offline', update);
    return () => {
      window.removeEventListener('online', update);
      window.removeEventListener('offline', update);
    };
  }, [open, videoRef]);

  useEffect(() => {
    if (!open || presentation !== 'sheet') return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open, presentation]);

  const unknown = pickLang(lang, { es: 'No disponible', ca: 'No disponible', en: 'Not available' });
  const titleLabel = pickLang(lang, {
    es: 'Diagnóstico técnico',
    ca: 'Diagnòstic tècnic',
    en: 'Technical diagnostics',
  });
  const closeLabel = pickLang(lang, { es: 'Cerrar diagnóstico', ca: 'Tancar diagnòstic', en: 'Close diagnostics' });
  const techInfo = extractTechnicalSourceInfo(track);
  const metrics = open ? getUxQualitySummary() : null;

  const diagnosticList = (
    <dl className="divide-y divide-white/[0.07] text-xs sm:text-[13px]">
      <div className="flex items-baseline justify-between gap-3 py-2">
        <dt className="text-[#A1A6B8] shrink-0">
          {pickLang(lang, { es: 'Conexión', ca: 'Connexió', en: 'Connection' })}
        </dt>
        <dd className={`text-right ${snapshot.online ? 'text-zinc-200' : 'text-amber-300'}`}>
          {snapshot.online
            ? pickLang(lang, { es: 'Red disponible', ca: 'Xarxa disponible', en: 'Network available' })
            : pickLang(lang, { es: 'Sin conexión', ca: 'Sense connexió', en: 'Offline' })}
        </dd>
      </div>
      <div className="flex items-baseline justify-between gap-3 py-2">
        <dt className="text-[#A1A6B8] shrink-0">
          {pickLang(lang, { es: 'Resolución real', ca: 'Resolució real', en: 'Actual resolution' })}
        </dt>
        <dd className="text-right text-zinc-200">{snapshot.resolution || unknown}</dd>
      </div>
      <div className="flex items-baseline justify-between gap-3 py-2">
        <dt className="text-[#A1A6B8] shrink-0">
          {pickLang(lang, { es: 'Búfer', ca: 'Búfer', en: 'Buffered' })}
        </dt>
        <dd className="text-right tabular-nums text-zinc-200">
          {snapshot.bufferedSeconds === null ? unknown : `${snapshot.bufferedSeconds.toFixed(1)} s`}
        </dd>
      </div>
      <div className="flex items-baseline justify-between gap-3 py-2">
        <dt className="text-[#A1A6B8] shrink-0">
          {pickLang(lang, { es: 'Último error', ca: 'Últim error', en: 'Last error' })}
        </dt>
        <dd className="min-w-0 break-all text-right font-mono tabular-nums text-zinc-200">
          {(playbackFailed && videoRef.current?.dataset.riffanManifestError) || snapshot.errorCode || (playbackFailed ? pickLang(lang, { es: 'Fallo de reproducción', ca: 'Error de reproducció', en: 'Playback failed' }) : '—')}
        </dd>
      </div>
      {track && (
        <>
          <div className="flex items-baseline justify-between gap-3 py-2">
            <dt className="text-[#A1A6B8] shrink-0">
              {pickLang(lang, { es: 'Proveedor técnico', ca: 'Proveïdor tècnic', en: 'Provider' })}
            </dt>
            <dd className="min-w-0 truncate text-right font-mono text-zinc-200">{techInfo.provider}</dd>
          </div>
          <div className="flex items-baseline justify-between gap-3 py-2">
            <dt className="text-[#A1A6B8] shrink-0">
              {pickLang(lang, { es: 'Host', ca: 'Host', en: 'Host' })}
            </dt>
            <dd className="min-w-0 truncate text-right font-mono text-zinc-300">{techInfo.host}</dd>
          </div>
          <div className="flex items-baseline justify-between gap-3 py-2">
            <dt className="text-[#A1A6B8] shrink-0">
              {pickLang(lang, { es: 'Estado de la fuente', ca: 'Estat de la font', en: 'Source status' })}
            </dt>
            <dd className="text-right">
              {playbackFailed ? <span className="text-rose-300">{pickLang(lang, { es: 'Sin reproducción', ca: 'Sense reproducció', en: 'Playback failed' })}</span> : <SourceHealthLabel track={track} lang={lang} />}
            </dd>
          </div>
        </>
      )}
      {metrics && (
        <>
          {metrics.lastTtffMs !== null && (
            <div className="flex items-baseline justify-between gap-3 py-2">
              <dt className="text-[#A1A6B8] shrink-0">
                {pickLang(lang, { es: 'Último arranque', ca: 'Últim arranc', en: 'Last TTFF' })}
              </dt>
              <dd className="text-right tabular-nums text-zinc-200">
                {(metrics.lastTtffMs / 1000).toFixed(2)} s
              </dd>
            </div>
          )}
          {metrics.avgTtffMs !== null && (
            <div className="flex items-baseline justify-between gap-3 py-2">
              <dt className="text-[#A1A6B8] shrink-0">
                {pickLang(lang, { es: 'Media arranque', ca: 'Mitjana arranc', en: 'Avg TTFF' })}
              </dt>
              <dd className="text-right tabular-nums text-zinc-300">
                {(metrics.avgTtffMs / 1000).toFixed(2)} s
              </dd>
            </div>
          )}
          {(['live', 'vod'] as const).map((kind) => {
            const frame = metrics.presentedFramePercentiles[kind];
            const startup = metrics.startupPercentiles[kind];
            const sample = frame.count ? frame : startup;
            if (!sample.count) return null;
            return (
              <div key={kind} className="flex items-baseline justify-between gap-3 py-2">
                <dt className="text-[#A1A6B8]">
                  {kind === 'live' ? pickLang(lang, { es: 'Directo', ca: 'Directe', en: 'Live' }) : 'VOD'} ·{' '}
                  {frame.count ? pickLang(lang, { es: 'Fotograma', ca: 'Fotograma', en: 'Frame' }) : 'Playing'} p50 / p95
                </dt>
                <dd className="text-right shrink-0 tabular-nums text-zinc-200">
                  {((sample.p50Ms ?? 0) / 1000).toFixed(2)} / {((sample.p95Ms ?? 0) / 1000).toFixed(2)} s{' '}
                  <span className="text-zinc-400">({sample.count})</span>
                </dd>
              </div>
            );
          })}
          <div className="flex items-baseline justify-between gap-3 py-2">
            <dt className="text-[#A1A6B8] shrink-0">
              {pickLang(lang, { es: 'Errores sesión', ca: 'Errors sessió', en: 'Session errors' })}
            </dt>
            <dd className="text-right tabular-nums text-zinc-300">{metrics.playbackErrors}</dd>
          </div>
          {metrics.avgSectionLoadMs !== null && (
            <div className="flex items-baseline justify-between gap-3 py-2">
              <dt className="text-[#A1A6B8] shrink-0">
                {pickLang(lang, { es: 'Carga media', ca: 'Càrrega mitjana', en: 'Avg load' })}
              </dt>
              <dd className="text-right tabular-nums text-zinc-300">{metrics.avgSectionLoadMs} ms</dd>
            </div>
          )}
        </>
      )}
    </dl>
  );

  if (presentation === 'sheet') {
    const sheetPortal =
      open && typeof document !== 'undefined'
        ? createPortal(
            <div
              className="fixed inset-0 z-[140] w-full max-w-full overflow-x-hidden bg-black/75 backdrop-blur-sm flex items-end sm:items-center justify-center px-2.5 pb-2.5 pt-4 sm:p-4 box-border"
              onClick={() => setOpen(false)}
            >
              <div
                role="dialog"
                aria-modal="true"
                aria-label={titleLabel}
                className="w-full max-w-full sm:max-w-md rounded-2xl border border-white/15 bg-[#101118] text-left shadow-2xl flex flex-col max-h-[82dvh] overflow-hidden box-border"
                onClick={(e) => e.stopPropagation()}
              >
                <div className="flex items-center justify-between gap-3 px-4 py-3 border-b border-white/10 shrink-0 min-w-0">
                  <div className="flex items-center gap-2 text-sm font-semibold text-white min-w-0">
                    <Activity size={16} aria-hidden="true" className="text-[#C5ACFF] shrink-0" />
                    <span className="truncate">{titleLabel}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setOpen(false)}
                    aria-label={closeLabel}
                    className="min-h-9 min-w-9 shrink-0 rounded-full bg-white/10 hover:bg-white/15 text-zinc-200 flex items-center justify-center cursor-pointer transition-colors"
                  >
                    <X size={16} aria-hidden="true" />
                  </button>
                </div>
                <div className="px-4 py-2 overflow-y-auto overflow-x-hidden overscroll-contain min-w-0">
                  {diagnosticList}
                </div>
              </div>
            </div>,
            document.body
          )
        : null;

    return (
      <>
        <button
          type="button"
          className={`inline-flex items-center justify-center gap-1.5 min-h-9 px-3 rounded-full border border-white/12 bg-white/[0.06] hover:bg-white/[0.12] text-xs text-zinc-200 cursor-pointer transition-colors ${className ?? ''}`}
          aria-expanded={open}
          aria-haspopup="dialog"
          onClick={() => setOpen(true)}
        >
          <Activity size={14} aria-hidden="true" className="shrink-0" />
          <span>{titleLabel}</span>
        </button>
        {sheetPortal}
      </>
    );
  }

  return (
    <div className={`w-full rounded-xl border border-white/15 bg-white/5 text-left ${className ?? 'max-w-sm'}`}>
      <button
        type="button"
        className="w-full min-h-10 px-3 flex items-center justify-between gap-2 text-xs sm:text-sm text-zinc-200 cursor-pointer"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
      >
        <Activity size={16} aria-hidden="true" />
        <span className="flex-1 text-left">{titleLabel}</span>
        <ChevronDown
          size={17}
          aria-hidden="true"
          className={open ? 'rotate-180 transition-transform' : 'transition-transform'}
        />
      </button>
      {open && <div className="px-3 pb-2">{diagnosticList}</div>}
    </div>
  );
}

