import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, Play, X } from 'lucide-react';
import type { useAppController } from '../hooks/useAppController';
import type { StreamTrack } from '../types';
import { mergeCustomTdtTracks } from '../utils/customTdtSources';
import { canonicalizeHistoryItemId, sanitizeItemKey } from '../utils/storage';
import { sanitizeSavedResumeSec } from './player/playerAutoNextGuard';
import './PlaybackPicker.css';

type Controller = ReturnType<typeof useAppController>;
type Choice = { index: number; language: string; restart: boolean };
type Request = {
  kind: string; title: string; detail?: string; art?: string;
  tracks?: StreamTrack[]; initial?: number;
  language?: string; resume?: number;
  play: (choice: Choice) => Promise<void>;
};
const languages: Record<string, string> = {
  ES: 'Castellano', LAT: 'Latino', VOSE: 'Original subtitulada', EN: 'Inglés', CAT: 'Català',
};
function playbackOptions(opts: number | { startAtSec?: number; forceSpanish?: boolean } | undefined, restart: boolean, language: string) {
  if (typeof opts !== 'object') return restart ? 0 : opts;
  return { ...opts, startAtSec: restart ? 0 : opts.startAtSec, forceSpanish: language === 'ES' && opts.forceSpanish };
}
const join = (...parts: (string | undefined)[]) => parts.filter(Boolean).join(' · ');
const episodeLabel = (season?: number, episode?: number) =>
  season != null && episode != null ? 'T' + season + ' · E' + episode : '';

function healthLabel(track: StreamTrack) {
  const h = track.health;
  const age = Date.now() - (h?.checkedAt || h?.lastCheckedAt || 0);
  if (!h || age < 0 || age > 120000) return 'Sin comprobar';
  if (h.status === 'down') return 'Último intento fallido';
  if (h.status === 'degraded' || h.qoeFailures || h.qoeRebuffers) return 'Inestable';
  return h.status === 'up' || h.status === 'healthy' ? 'Respondió recientemente' : 'Sin comprobar';
}

function Picker({ request: r, close }: { request: Request; close: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const started = useRef(false);
  const [language, setLanguage] = useState(r.language || 'ES');
  const [index, setIndex] = useState(r.initial ?? -1);
  const [restart, setRestart] = useState(false);
  const live = r.tracks !== undefined;
  const unavailable = live && !r.tracks?.some(track => track.sourceUrl);
  useEffect(() => {
    const node = dialog.current!;
    const previous = document.activeElement;
    if (typeof node.showModal === 'function') node.showModal();
    else node.setAttribute('open', '');
    node.querySelector<HTMLElement>('[data-primary]:enabled')?.focus();
    return () => {
      node.close?.();
      if (previous instanceof HTMLElement && previous.isConnected) previous.focus();
    };
  }, []);
  const start = () => {
    if (started.current || unavailable) return;
    started.current = true;
    close();
    void r.play({ index, language, restart });
  };
  return createPortal(
    <dialog ref={dialog} className="rtv-pick" aria-labelledby="pick-title"
      onCancel={close} onClick={e => { if (e.target === e.currentTarget) close(); }}
      onKeyDown={e => {
        e.stopPropagation();
        if (e.key === 'Escape') { e.preventDefault(); close(); }
        if (!['ArrowDown', 'ArrowUp'].includes(e.key) || e.target instanceof HTMLSelectElement) return;
        const buttons = Array.from(e.currentTarget.querySelectorAll<HTMLElement>('button:enabled, select'));
        const next = buttons[buttons.indexOf(e.target as HTMLElement) + (e.key === 'ArrowDown' ? 1 : -1)];
        if (next) { e.preventDefault(); next.focus(); }
      }}>
      <div className="pick-panel">
        <header>
          {r.art && <img src={r.art} alt="" onError={e => { e.currentTarget.hidden = true; }} />}
          <div><small>{r.kind}</small><h2 id="pick-title">{r.title}</h2><p>{r.detail}</p></div>
          <button aria-label="Cerrar" onClick={close}><X size={20}/></button>
        </header>
        <div className="pick-body">
          {unavailable ? <p>Este contenido aún no tiene señales para elegir.</p> : live ? <>
            <button aria-pressed={index === -1} onClick={() => setIndex(-1)}>
              <span>Automática<small>El reproductor prioriza la señal según su historial.</small></span>
              {index === -1 && <Check size={18}/>}
            </button>
            {r.tracks?.map((t, i) => t.sourceUrl && (
              <button key={i} aria-pressed={index === i} onClick={() => setIndex(i)}>
                <span>{i + 1} · {t.label && !/https?:/i.test(t.label) ? t.label : 'Señal'}
                  <small>{join(t.lang, t.quality, healthLabel(t))}</small>
                </span>{index === i && <Check size={18}/>}
              </button>
            ))}
          </> : <>
            {r.language && <label>Idioma preferido
              <select value={language} onChange={e => setLanguage(e.target.value)}>
                {Array.from(new Set([r.language, ...Object.keys(languages)])).map(code =>
                  <option key={code} value={code}>{languages[code] || code}</option>)}
              </select>
              <small>Depende de los audios que ofrezca la fuente.</small>
            </label>}
            {!!r.resume && <>
              <button aria-pressed={!restart} onClick={() => setRestart(false)}>
                Continuar en {Math.floor(r.resume / 60)}:{String(Math.floor(r.resume % 60)).padStart(2, '0')}
                {!restart && <Check size={18}/>}
              </button>
              <button aria-pressed={restart} onClick={() => setRestart(true)}>Desde el principio {restart && <Check size={18}/>}</button>
            </>}
          </>}
        </div>
        <footer><button data-primary onClick={unavailable ? close : start}>
          {!unavailable && <Play size={17} fill="currentColor"/>}
          {unavailable ? 'Volver' : live ? index < 0 ? 'Ver en automático' : 'Probar señal ' + (index + 1) : 'Reproducir'}
        </button></footer>
      </div>
    </dialog>, document.body);
}

// Only wrap catalog interactions. Recovery, remote commands and autoplay keep their original handlers.
export function usePlaybackPicker(c: Controller) {
  const [request, ask] = useState<Request | null>(null);
  const p = c.playback;
  const resume = (id: string, override?: number | { startAtSec?: number }) => {
    const saved = c.watchHistory.find(h => h.id === id);
    return (typeof override === 'number' ? override : override?.startAtSec)
      ?? sanitizeSavedResumeSec(saved?.resumeTimeSec, saved?.durationSec);
  };
  const playback: Controller['playback'] = {
    ...p,
    async handlePlayMovie(movie, lang, opts) {
      const id = canonicalizeHistoryItemId({ id: movie.id, mediaType: 'movie', tmdbId: movie.tmdbId });
      ask({ kind: 'Película', title: movie.title, art: movie.poster, detail: join(movie.year,
        movie.originalTitle !== movie.title ? movie.originalTitle : undefined),
        language: lang || 'ES', resume: resume(id, opts),
        play: ({ language, restart }) => p.handlePlayMovie(movie, language, playbackOptions(opts, restart, language)) });
    },
    async handlePlaySeriesEpisode(series, ep, lang, opts) {
      const id = sanitizeItemKey(['tv', series.tmdbId, ep.seasonNumber, ep.episodeNumber].join('-'));
      ask({ kind: join('Serie', series.year), title: series.title, art: series.poster,
        detail: join(episodeLabel(ep.seasonNumber, ep.episodeNumber), ep.title),
        language: lang || 'ES', resume: resume(id, opts),
        play: ({ language, restart }) => p.handlePlaySeriesEpisode(series, ep, language, playbackOptions(opts, restart, language)) });
    },
    async handleReplayHistoryItem(item, force) {
      ask({ kind: join(item.mediaType === 'tv' ? 'Serie' : 'Película', item.year),
        title: item.title, art: item.poster, detail: join(episodeLabel(item.season, item.episode), item.episodeTitle, item.preferLang),
        resume: force ? 0 : sanitizeSavedResumeSec(item.resumeTimeSec, item.durationSec),
        play: ({ restart }) => p.handleReplayHistoryItem(item, force || restart) });
    },
    async handlePlayFromProfileCatalog(item) {
      if (item.mediaType !== 'tv') return playback.handlePlayMovie(item);
      if (!item.tmdbId) return p.handlePlayFromProfileCatalog(item);
      const saved = c.watchHistory.find(h => h.mediaType === 'tv' && h.tmdbId && h.tmdbId === item.tmdbId);
      if (saved) return playback.handleReplayHistoryItem(saved);
      ask({ kind: join('Serie', item.year), title: item.title, art: item.poster,
        detail: 'T1 · E1', play: () => p.handlePlayFromProfileCatalog(item) });
    },
    async handlePlaySportsMatch(match, idx) {
      ask({ kind: 'Deportes', title: match.title, detail: join(match.competition, match.time),
        tracks: match.channels, initial: idx > 0 && match.channels[idx]?.sourceUrl ? idx : -1,
        play: ({ index }) => p.handlePlaySportsMatch(match, Math.max(index, 0), undefined, undefined, true, index >= 0) });
    },
    async handlePlayTdtChannel(channel, idx = 0, hint) {
      const tracks = mergeCustomTdtTracks(channel).channels;
      const initial = idx > 0 ? tracks.findIndex(t => t.sourceUrl === channel.channels[idx]?.sourceUrl) : -1;
      ask({ kind: channel.dial ? 'Dial ' + channel.dial : 'Televisión', title: channel.name,
        detail: join(channel.network, hint), art: channel.logoUrl, tracks, initial,
        play: ({ index }) => p.handlePlayTdtChannel(channel, Math.max(0, index), hint, undefined, true, undefined, tracks[index]?.sourceUrl) });
    },
    async handlePlayFavoriteChannel(fav) {
      ask({ kind: 'Favoritos', title: fav.title, art: fav.poster, detail: join(fav.competition, fav.channelLabel), play: () => p.handlePlayFavoriteChannel(fav) });
    },
  };
  return {
    catalog: { ...c, playback },
    picker: request && <Picker request={request} close={() => ask(null)} />,
  };
}
