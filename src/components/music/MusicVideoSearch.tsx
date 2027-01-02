import React, { useEffect, useState } from 'react';
import { YouTubeWorldView } from '../catalog/YouTubeWorldView';
import type { YouTubeSearchItem } from '../../types';
import { pickLang } from '../../utils/i18n';
import { useMusicStore } from '../../store/useMusicStore';

export type VideoActions = Pick<React.ComponentProps<typeof YouTubeWorldView>, 'onPlayVideo' | 'onAddToQueue'>;
type Props = VideoActions & Pick<React.ComponentProps<typeof YouTubeWorldView>, 'lang' | 'onSelectTopic'> & { query: string };

export function MusicVideoSearch({query, lang, onPlayVideo, ...actions}: Props) {
  const [results, setResults] = useState<YouTubeSearchItem[]>([]);
  const [status, setStatus] = useState<'loading'|'ready'|'disabled'|'error'>('loading');
  useEffect(() => {
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const response = await fetch('/api/catalog/youtube?q=' + encodeURIComponent(query), {signal: controller.signal});
        if (!response.ok) throw new Error();
        const data = await response.json();
        if (controller.signal.aborted) return;
        if (!Array.isArray(data.videos)) throw new Error();
        setResults(data.videos);
        setStatus(data.disabled ? 'disabled' : 'ready');
      } catch {
        if (!controller.signal.aborted) setStatus('error');
      }
    }, 300);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [query]);
  return <>
    <YouTubeWorldView {...actions} lang={lang} debouncedQuery={query} results={results}
      loading={status === 'loading'} onPlayVideo={video => {
        useMusicStore.getState().setIsPlaying(false);
        onPlayVideo(video);
      }} />
    {status !== 'loading' && !results.length && <div role="status" className="p-5 text-sm text-zinc-300">
      {status === 'disabled' ? pickLang(lang, {es:'Búsqueda desactivada. Pega un enlace de YouTube.',ca:'Cerca desactivada. Enganxa un enllaç de YouTube.',en:'Search disabled. Paste a YouTube link.'})
        : status === 'error' ? pickLang(lang,{es:'Error al buscar vídeos.',ca:'Error en cercar vídeos.',en:'Video search failed.'})
        : pickLang(lang,{es:'Sin vídeos. Prueba otro término o pega un enlace.',ca:'Sense vídeos. Prova un altre terme o enganxa un enllaç.',en:'No videos. Try another term or paste a link.'})}
    </div>}
  </>;
}
