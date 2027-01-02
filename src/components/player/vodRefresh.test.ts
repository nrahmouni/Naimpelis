import { expect, it } from 'vitest';
import type { VideoState, StreamTrack } from '../../types';
import { applySources, refreshParams, vodKey } from './vodRefresh';

const track = { sourceUrl: 'a', resolverType: 'direct_hls', lang: 'ES' } as StreamTrack;
const video = { title: 'Dark · 1x01', seriesMeta: { seriesTitle: 'Dark', season: 1, episode: 1 },
  tracks: [track], activeTrackIndex: 0, url: 'playing', currentTime: 164 } as VideoState;

it('forces a new search for the selected episode and language', () => {
  expect(Object.fromEntries(refreshParams(video, 'LAT'))).toMatchObject({
    force:'1', moreSources:'1', mediaType:'tv', title:'Dark', season:'1', episode:'1', preferLang:'LAT',
  });
});
it('keeps movie identity without episode parameters', () => {
  const params = refreshParams({...video, seriesMeta: undefined, tmdbId: 238, title:'The Godfather'}, 'ES');
  expect(params.get('tmdbId')).toBe('238');
  expect(params.has('episode')).toBe(false);
});
it('appends only new sources and keeps active playback', () => {
  const b = {...track, sourceUrl:'b'};
  expect(applySources(video, vodKey(video), [track,b,b])).toEqual({...video, tracks:[track,b]});
  expect(applySources(video, vodKey(video), [track])).toBe(video);
});
it('ignores late responses after episode changes', () => {
  const next = {...video, seriesMeta:{...video.seriesMeta!, episode:2}};
  expect(applySources(next, vodKey(video), [{...track, sourceUrl:'b'}])).toBe(next);
});

import { onlyProviderSources } from './vodRefresh';
it('retries provider-only episodes but leaves mixed results alone', () => {
  const direct = {...track, sourceUrl:'/api/providers/series-stream/belix/1.mp4'};
  expect(onlyProviderSources([direct])).toBe(true);
  expect(onlyProviderSources([direct, track])).toBe(false);
  expect(onlyProviderSources([])).toBe(false);
});
