import { createContext, type Dispatch, type SetStateAction } from 'react';
import type { VideoState, StreamTrack } from '../../types';

export const VodUpdate = createContext<Dispatch<SetStateAction<VideoState>> | null>(null);

export function vodKey(v: VideoState) {
  const s = v.seriesMeta;
  return JSON.stringify([v.isLive, v.tmdbId, v.title, s?.seriesTitle, s?.season, s?.episode, v.poster]);
}

export function refreshParams(v: VideoState, language: string) {
  const s = v.seriesMeta;
  const id = s?.tmdbId || v.tmdbId;
  return new URLSearchParams({
    force: '1', moreSources: '1', mediaType: s ? 'tv' : 'movie',
    title: s?.seriesTitle || v.title,
    preferLang: ['ES','LAT','EN','VOSE','CAT'].includes(language) ? language : 'ES',
    ...(id && id > 0 ? { tmdbId: String(id) } : {}),
    ...(s ? { season: String(s.season), episode: String(s.episode), episodeTitle: s.episodeTitle || '' } : {}),
    ...(v.vodHints?.year ? { year: v.vodHints.year } : {}),
    ...(v.vodHints?.origTitle ? { origTitle: v.vodHints.origTitle } : {}),
  });
}

export function appendSources(existing: StreamTrack[], incoming: StreamTrack[]) {
  const keys = (t: StreamTrack) => [t.sourceUrl, t.resolvedStreamUrl].filter(Boolean)
    .map(url => JSON.stringify([t.lang, url]));
  const seen = new Set(existing.flatMap(keys));
  const result = existing.slice();
  for (const t of incoming) {
    if (!t?.sourceUrl || !t.resolverType) continue;
    const ids = keys(t);
    if (ids.some(id => seen.has(id))) continue;
    ids.forEach(id => seen.add(id));
    result.push(t);
  }
  return result.length === existing.length ? existing : result;
}

export function applySources(current: VideoState, key: string, incoming: StreamTrack[]) {
  if (current.isLive || vodKey(current) !== key) return current;
  const tracks = appendSources(current.tracks, incoming);
  return tracks === current.tracks ? current : { ...current, tracks };
}

export function onlyProviderSources(tracks: StreamTrack[]) {
  return tracks.length > 0 && tracks.every(t =>
    [t.sourceUrl, t.resolvedStreamUrl].some(url => /^\/api\/(?:providers\/(?:series-stream|vod)|belix)\//i.test(url || ''))
  );
}
