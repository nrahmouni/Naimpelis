import { describe, it } from 'vitest';
import assert from 'node:assert/strict';
import type { StreamTrack } from '../types.ts';
import {
  getFailureStreamKey,
  normalizeFailureTrackUrl,
  pickNextVodBackupTrackIndex,
} from './playbackFailureState.ts';

describe('playbackFailureState pure helpers', () => {
  it('strips remux=1 cleanly when normalizing track URLs', () => {
    assert.equal(
      normalizeFailureTrackUrl('/api/providers/vod/shark-pro/123.mkv?remux=1'),
      '/api/providers/vod/shark-pro/123.mkv'
    );
    assert.equal(
      normalizeFailureTrackUrl('/api/providers/series-stream/octopus/456.mp4?remux=1&t=12'),
      '/api/providers/series-stream/octopus/456.mp4?t=12'
    );
    assert.equal(
      normalizeFailureTrackUrl('/api/providers/vod/24tv/789.mp4?foo=bar&remux=1'),
      '/api/providers/vod/24tv/789.mp4?foo=bar'
    );
  });

  it('produces an invariant failure stream key across server switches for VOD and episodes', () => {
    const key1 = getFailureStreamKey({
      isLive: false,
      title: 'El Señor de los Anillos: Los Anillos de Poder',
      season: 1,
      episode: 1,
      rawSourceUrl: '/api/providers/series-stream/24tv/101.mp4',
    });
    const key2 = getFailureStreamKey({
      isLive: false,
      title: '  El Señor de los Anillos: Los Anillos de Poder ',
      season: 1,
      episode: 1,
      rawSourceUrl: '/api/providers/series-stream/octopus/999.mp4?remux=1',
    });
    assert.equal(key1, key2);
    assert.equal(key1, 'vod:el señor de los anillos: los anillos de poder:1:1');
  });

  it('does not silently switch audio languages when the chosen language is exhausted', () => {
    const tracks: StreamTrack[] = [
      {id:'es',label:'ES',lang:'ES',sourceUrl:'https://example.com/es.mp4',resolverType:'direct_mp4'},
      {id:'lat',label:'LAT',lang:'LAT',sourceUrl:'https://example.com/lat.m3u8',resolverType:'direct_hls'},
      {id:'en',label:'EN',lang:'EN',sourceUrl:'https://example.com/en.mp4',resolverType:'direct_mp4'},
    ];
    assert.equal(pickNextVodBackupTrackIndex(tracks,0,new Set()),-1);
  });

  it('cycles through native tracks without ping-ponging and returns -1 once all backups fail', () => {
    const tracks: StreamTrack[] = [
      {
        id: 'srv-1',
        label: '24TV · ES · HD',
        lang: 'ES',
        sourceUrl: '/api/providers/series-stream/24tv/101.mp4',
        resolverType: 'direct_mp4',
      },
      {
        id: 'srv-2',
        label: 'Octopus · ES · 1080p',
        lang: 'ES',
        sourceUrl: '/api/providers/series-stream/octopus/102.mp4',
        resolverType: 'direct_mp4',
      },
      {
        id: 'srv-3',
        label: 'Movidy · ES · HLS',
        lang: 'ES',
        sourceUrl: 'https://movidy.example/m/1.m3u8',
        resolverType: 'direct_hls',
      },
      {
        id: 'srv-bad',
        label: 'VidRock Embed',
        lang: 'ES',
        sourceUrl: 'https://vidrock.net/embed/1',
        resolverType: 'web_embed',
      },
    ];

    const failed = new Set<string>();
    failed.add(normalizeFailureTrackUrl(tracks[0].sourceUrl));

    // Prefers verified HLS (srv-3, index 2) over direct_mp4 (srv-2, index 1)
    const next1 = pickNextVodBackupTrackIndex(tracks, 0, failed);
    assert.equal(next1, 2);

    failed.add(normalizeFailureTrackUrl(tracks[2].sourceUrl));
    const next2 = pickNextVodBackupTrackIndex(tracks, 2, failed);
    assert.equal(next2, 1);

    // Once srv-2 also fails (even if tested with ?remux=1), returns -1 and ignores web_embed
    failed.add(normalizeFailureTrackUrl(`${tracks[1].sourceUrl}?remux=1`));
    const exhausted = pickNextVodBackupTrackIndex(tracks, 1, failed);
    assert.equal(exhausted, -1);
  });
});
