import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Check, Download, Loader2, RefreshCw, Subtitles } from 'lucide-react';
import type { AppLanguage } from '../../types';
import { pickLang } from '../../utils/i18n';
import {
  convertSubtitleToSrt,
  formatSubtitleSourceLabel,
  suggestSrtFileName,
  type RemoteSubtitleTrack,
} from '../../../shared/studioChatPrompt';

interface MovieSubtitlesPanelProps {
  tmdbId?: number;
  title: string;
  year?: string;
  mediaType?: 'movie' | 'tv';
  season?: number;
  episode?: number;
  lang: AppLanguage;
  active?: boolean;
  onTracksCountChange?: (count: number) => void;
}

export const MovieSubtitlesPanel: React.FC<MovieSubtitlesPanelProps> = ({
  tmdbId,
  title,
  year,
  mediaType = 'movie',
  season,
  episode,
  lang,
  active = true,
  onTracksCountChange,
}) => {
  const [tracks, setTracks] = useState<RemoteSubtitleTrack[]>([]);
  const [status, setStatus] = useState<'idle' | 'loading' | 'done' | 'error'>('idle');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [doneId, setDoneId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const searchAbortRef = useRef<AbortController | null>(null);
  const downloadAbortRef = useRef<AbortController | null>(null);
  const doneTimerRef = useRef<number | null>(null);
  const revokeTimersRef = useRef<number[]>([]);
  const lastSearchKeyRef = useRef<string>('');
  const onTracksCountChangeRef = useRef(onTracksCountChange);

  useEffect(() => {
    onTracksCountChangeRef.current = onTracksCountChange;
  }, [onTracksCountChange]);

  useEffect(() => {
    return () => {
      searchAbortRef.current?.abort();
      downloadAbortRef.current?.abort();
      if (doneTimerRef.current !== null) {
        window.clearTimeout(doneTimerRef.current);
      }
      for (const timer of revokeTimersRef.current) {
        window.clearTimeout(timer);
      }
      revokeTimersRef.current = [];
    };
  }, []);

  const searchKey = `${tmdbId || 0}|${mediaType}|${season || 0}|${episode || 0}|${title.trim().toLowerCase()}`;

  const fetchTracks = useCallback(async () => {
    const cleanTmdb = tmdbId ? String(tmdbId).replace(/\D/g, '') : '';
    const cleanTitle = title.trim();
    if (!cleanTmdb && !cleanTitle) return;

    searchAbortRef.current?.abort();
    const ctrl = new AbortController();
    searchAbortRef.current = ctrl;
    setStatus('loading');
    setFeedback(null);

    try {
      const qs = new URLSearchParams();
      if (cleanTmdb) qs.set('tmdbId', cleanTmdb);
      if (cleanTitle) qs.set('title', cleanTitle);
      if (year) {
        const cleanYear = String(year).replace(/\D/g, '').slice(0, 4);
        if (cleanYear) qs.set('year', cleanYear);
      }
      qs.set('mediaType', mediaType === 'tv' ? 'tv' : 'movie');
      if (mediaType === 'tv') {
        if (season && season > 0) qs.set('season', String(Math.floor(season)));
        if (episode && episode > 0) qs.set('episode', String(Math.floor(episode)));
      }

      const res = await fetch(`/api/subtitles/search?${qs.toString()}`, {
        signal: ctrl.signal,
      });
      if (ctrl.signal.aborted) return;
      if (!res.ok) {
        setStatus('error');
        return;
      }
      const json = (await res.json()) as { tracks?: unknown };
      if (ctrl.signal.aborted) return;

      const parsed: RemoteSubtitleTrack[] = Array.isArray(json.tracks)
        ? json.tracks
            .filter((item): item is RemoteSubtitleTrack => {
              if (!item || typeof item !== 'object') return false;
              const rec = item as Record<string, unknown>;
              return (
                typeof rec.id === 'string' &&
                typeof rec.label === 'string' &&
                typeof rec.lang === 'string' &&
                typeof rec.url === 'string' &&
                rec.url.trim().length > 0
              );
            })
            .map((t) => ({
              id: t.id,
              label: t.label,
              lang: t.lang,
              url: t.url,
              ...(typeof t.source === 'string' ? { source: t.source } : {}),
            }))
        : [];
      setTracks(parsed);
      setStatus('done');
      onTracksCountChangeRef.current?.(parsed.length);
    } catch {
      if (!ctrl.signal.aborted) {
        setStatus('error');
      }
    }
  }, [tmdbId, title, mediaType, season, episode]);

  // Reset tracks when switching movie.
  useEffect(() => {
    if (lastSearchKeyRef.current !== searchKey) {
      lastSearchKeyRef.current = '';
      searchAbortRef.current?.abort();
      downloadAbortRef.current?.abort();
      setTracks([]);
      setStatus('idle');
      setBusyId(null);
      setDoneId(null);
      setFeedback(null);
      onTracksCountChangeRef.current?.(0);
    }
  }, [searchKey]);

  // Trigger fetch lazily when panel becomes active for the current movie.
  useEffect(() => {
    if (!active) return;
    if (lastSearchKeyRef.current === searchKey) return;
    lastSearchKeyRef.current = searchKey;
    void fetchTracks();
  }, [active, searchKey, fetchTracks]);

  const handleDownload = async (track: RemoteSubtitleTrack) => {
    if (busyId) return;
    downloadAbortRef.current?.abort();
    const ctrl = new AbortController();
    downloadAbortRef.current = ctrl;
    setBusyId(track.id);
    setFeedback(null);

    try {
      const res = await fetch(track.url, { signal: ctrl.signal });
      if (ctrl.signal.aborted) return;
      if (!res.ok) {
        setFeedback(
          pickLang(lang, {
            es: 'No se pudo descargar este subtítulo. Prueba otra pista.',
            ca: 'No s’ha pogut descarregar aquest subtítol. Prova una altra pista.',
            en: 'Could not download this subtitle. Try another track.',
          })
        );
        return;
      }
      const rawText = await res.text();
      if (ctrl.signal.aborted) return;
      const srtContent = convertSubtitleToSrt(rawText);
      if (!srtContent) {
        setFeedback(
          pickLang(lang, {
            es: 'El archivo recibido no tiene formato válido.',
            ca: 'El fitxer rebut no té un format vàlid.',
            en: 'Received file is not a valid subtitle.',
          })
        );
        return;
      }

      const fileName = suggestSrtFileName(
        title,
        year,
        track.lang,
        mediaType === 'tv' ? { season, episode } : undefined
      );
      const blob = new Blob([srtContent], { type: 'application/x-subrip;charset=utf-8' });
      const objectUrl = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = objectUrl;
      link.download = fileName;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);

      const timer = window.setTimeout(() => {
        URL.revokeObjectURL(objectUrl);
        revokeTimersRef.current = revokeTimersRef.current.filter((t) => t !== timer);
      }, 1500);
      revokeTimersRef.current.push(timer);

      setDoneId(track.id);
      if (doneTimerRef.current !== null) {
        window.clearTimeout(doneTimerRef.current);
      }
      doneTimerRef.current = window.setTimeout(() => {
        setDoneId(null);
        doneTimerRef.current = null;
      }, 2400);
    } catch {
      if (!ctrl.signal.aborted) {
        setFeedback(
          pickLang(lang, {
            es: 'Error al descargar el subtítulo. Prueba con otra opción.',
            ca: 'Error en descarregar el subtítol. Prova una altra opció.',
            en: 'Failed to download subtitle. Try another option.',
          })
        );
      }
    } finally {
      if (!ctrl.signal.aborted) {
        setBusyId(null);
      }
    }
  };

  return (
    <div className="space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-xs font-semibold text-zinc-200">
          <Subtitles className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
          <span>
            {pickLang(lang, {
              es: 'Subtítulos disponibles (.SRT)',
              ca: 'Subtítols disponibles (.SRT)',
              en: 'Available subtitles (.SRT)',
            })}
          </span>
          {status === 'done' && tracks.length > 0 && (
            <span className="font-mono text-[10px] text-emerald-300 tabular-nums">
              ({tracks.length})
            </span>
          )}
        </div>

        <button
          type="button"
          disabled={status === 'loading'}
          onClick={() => void fetchTracks()}
          className="min-h-8 px-2.5 rounded-lg bg-white/[0.05] hover:bg-white/[0.1] border border-white/[0.1] disabled:opacity-50 text-[11px] font-semibold text-zinc-200 inline-flex items-center gap-1.5 cursor-pointer transition-colors"
        >
          {status === 'loading' ? (
            <Loader2 className="w-3 h-3 animate-spin" />
          ) : (
            <RefreshCw className="w-3 h-3" />
          )}
          <span>
            {pickLang(lang, {
              es: status === 'loading' ? 'Buscando…' : 'Actualizar',
              ca: status === 'loading' ? 'Cercant…' : 'Actualitzar',
              en: status === 'loading' ? 'Searching…' : 'Refresh',
            })}
          </span>
        </button>
      </div>

      {feedback && <p className="text-xs text-amber-300">{feedback}</p>}

      {status === 'loading' && tracks.length === 0 && (
        <div className="flex items-center gap-2 py-2 text-xs text-zinc-400">
          <Loader2 className="w-3.5 h-3.5 animate-spin text-emerald-400" />
          <span>
            {pickLang(lang, {
              es: 'Buscando en OpenSubtitles, SubDL y ClipBox…',
              ca: 'Cercant a OpenSubtitles, SubDL i ClipBox…',
              en: 'Searching OpenSubtitles, SubDL & ClipBox…',
            })}
          </span>
        </div>
      )}

      {status === 'error' && (
        <p className="text-xs text-amber-300 py-1">
          {pickLang(lang, {
            es: 'No se pudieron consultar los subtítulos ahora mismo.',
            ca: 'No s’han pogut consultar els subtítols ara mateix.',
            en: 'Could not search subtitles right now.',
          })}
        </p>
      )}

      {status === 'done' && tracks.length === 0 && (
        <p className="text-xs text-zinc-400 py-1">
          {pickLang(lang, {
            es: 'No se encontraron subtítulos para este título.',
            ca: 'No s’han trobat subtítols per a aquest títol.',
            en: 'No subtitles found for this title.',
          })}
        </p>
      )}

      {tracks.length > 0 && (
        <div className="max-h-52 overflow-y-auto space-y-1.5 pr-1">
          {tracks.map((track) => {
            const isBusy = busyId === track.id;
            const isDone = doneId === track.id;
            return (
              <div
                key={track.id}
                className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-white/[0.03] border border-white/[0.08]"
              >
                <div className="min-w-0 flex items-center gap-2">
                  <span className="px-1.5 py-0.5 rounded bg-white/[0.08] font-mono text-[10px] font-bold text-white shrink-0">
                    {track.lang}
                  </span>
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-zinc-100 truncate">{track.label}</p>
                    <p className="text-[10px] text-zinc-400 truncate">
                      {formatSubtitleSourceLabel(track.source)}
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  disabled={busyId !== null}
                  onClick={() => void handleDownload(track)}
                  className={`min-h-8 px-2.5 rounded-lg text-[11px] font-semibold inline-flex items-center gap-1 shrink-0 cursor-pointer transition-colors disabled:opacity-50 ${
                    isDone
                      ? 'bg-emerald-600/30 border border-emerald-400/40 text-emerald-200'
                      : 'bg-white/[0.08] hover:bg-white/[0.16] text-white'
                  }`}
                >
                  {isBusy ? (
                    <Loader2 className="w-3 h-3 animate-spin" />
                  ) : isDone ? (
                    <Check className="w-3 h-3" />
                  ) : (
                    <Download className="w-3 h-3" />
                  )}
                  <span>{isDone ? 'SRT ✓' : '.SRT'}</span>
                </button>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
