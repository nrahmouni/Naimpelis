import React, { useContext, useEffect, useRef, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import type { AppLanguage, StreamTrack, VideoState } from '../../types';
import { pickLang } from '../../utils/i18n';
import { fetchVodSearchJson } from '../../utils/safeFetchJson';
import { appendSources, applySources, refreshParams, VodUpdate, vodKey } from './vodRefresh';

export function VodRefreshButton({ video, lang, language, showAll }: {
  video: VideoState; lang: AppLanguage; language: string; showAll: () => void;
}) {
  const update = useContext(VodUpdate);
  const request = useRef<AbortController | null>(null);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('');
  useEffect(() => () => request.current?.abort(), []);
  if (!update || video.isLive || !video.title) return null;
  async function search() {
    if (request.current || !update) return;
    const controller = new AbortController();
    request.current = controller;
    setBusy(true);
    setStatus('');
    try {
      const params = refreshParams(video, language);
      const { data } = await fetchVodSearchJson<{ tracks: StreamTrack[] }>(
        '/api/extract/stream?' + params, { signal: controller.signal, headers: { 'Cache-Control': 'no-cache' }, retries: 0 }
      );
      if (controller.signal.aborted) return;
      if (!Array.isArray(data?.tracks)) throw new Error();
      const added = appendSources(video.tracks, data.tracks).length - video.tracks.length;
      if (added) {
        const key = vodKey(video);
        update(current => applySources(current, key, data.tracks));
        showAll();
      }
      setStatus(added ? pickLang(lang, { es: 'Fuentes nuevas', ca: 'Fonts noves', en: 'New sources' }) + ' +' + added
        : pickLang(lang, { es: 'Sin fuentes nuevas', ca: 'Cap font nova', en: 'No new sources' }));
    } catch {
      if (!controller.signal.aborted) setStatus(pickLang(lang, { es: 'Error al buscar. Reintenta.', ca: 'Error de cerca. Torna-hi.', en: 'Search failed. Retry.' }));
    } finally {
      request.current = null;
      if (!controller.signal.aborted) setBusy(false);
    }
  }
  return <div className="shrink-0 px-3 pt-1">
    <button type="button" disabled={busy} onClick={search} aria-busy={busy}
      className="flex items-center justify-center gap-2 min-h-11 w-full rounded-xl border border-violet-400/30 bg-violet-500/15 text-violet-100 text-sm font-semibold hover:bg-violet-500/25 disabled:opacity-70">
      <RefreshCw size={16} className={busy ? 'animate-spin' : ''} />
      {busy ? pickLang(lang, { es: 'Buscando servidores…', ca: 'Cercant servidors…', en: 'Searching servers…' })
        : pickLang(lang, { es: 'Forzar búsqueda de más servidores', ca: 'Força la cerca de més servidors', en: 'Force search for more servers' })}
    </button>
    <div role="status" className="text-center text-xs text-violet-200">{status}</div>
  </div>;
}
