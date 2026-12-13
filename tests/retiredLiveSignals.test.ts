import { describe, expect, it } from 'vitest';
import {
  isRetiredMovistarLaLigaOctopusSignal as retired,
  isRetiredOctopusSportsSignal,
} from '../shared/retiredLiveSignals';
import { rankTdtTracksForTv } from '../src/utils/tvTrackPreferences';
import { getPermanent247SportsMatches } from '../server/routes/sportsHelpers/sportsChannels247';
import { sortTracksWithDaznPriority } from '../server/routes/sportsHelpers/footballTeamMatcher';

const sourceUrl = '/api/providers/live/octopus-tv/729724.m3u8';

describe('permanent Octopus TV sports removal & FutbolVivo/RBTV match priority', () => {
  it('rejects DAZN LaLiga FHD · Octopus TV and all Octopus TV sports signals', () => {
    expect(retired({ id: 'mlaliga-octopus' })).toBe(true);
    expect(retired({ id: 'game-es-mlaliga-octopus' })).toBe(true);
    expect(retired({ label: 'Señal 2 M+ LaLiga FHD · Octopus TV' })).toBe(true);
    expect(retired({ label: 'DAZN LaLiga FHD · Octopus TV', sourceUrl })).toBe(true);
    expect(isRetiredOctopusSportsSignal({ sourceUrl: '/api/providers/live/octopus-tv/742674.m3u8' }, 'dazn-f1')).toBe(true);
    expect(retired({ sourceUrl: sourceUrl + '?cached=1' }, 'mplus-laliga')).toBe(true);
    expect(retired({ sourceUrl, label: 'Hypermotion FHD · Octopus TV' }, 'mplus-hypermotion')).toBe(true);
    expect(retired({ label: 'Antena 3 FHD · Octopus TV', sourceUrl: '/api/providers/live/octopus-tv/743023.m3u8' }, 'tdt-antena3')).toBe(false);
  });

  it('does not expose any Octopus sports source in permanent sports lists or cached TV selection', () => {
    expect(getPermanent247SportsMatches().flatMap((m) => m.channels).some((t) => retired(t))).toBe(false);
    const tracks = [
      { id: 'daznll-octopus', label: 'DAZN LaLiga FHD · Octopus TV', sourceUrl },
      { id: 'other', label: 'DAZN LaLiga FHD · VOD 4K', sourceUrl: '/api/providers/live/vod-4k/397509.m3u8' },
    ];
    expect(rankTdtTracksForTv('dazn-laliga', tracks, { storage: null, preferredIndex: 0 }).map((t) => t.origIdx)).toEqual([1]);
  });

  it('always prioritizes FutbolVivo first and RBTV second ahead of generic IPTV tracks for matches', () => {
    const sorted = sortTracksWithDaznPriority(
      [
        {
          id: 'match-es-vod4k',
          label: 'DAZN LaLiga FHD · VOD 4K',
          lang: 'ES',
          quality: '1080p',
          sourceUrl: '/api/providers/live/vod-4k/397509.m3u8',
          resolverType: 'tdt_hls',
        },
        {
          id: 'match-rbtv-1',
          label: 'RBTV+ · DAZN LaLiga',
          lang: 'ES',
          quality: '1080p',
          sourceUrl: 'https://rbtv.example/laliga.m3u8',
          resolverType: 'tdt_hls',
        },
        {
          id: 'match-fv-1',
          label: 'FutbolVivo · DAZN LaLiga ES',
          lang: 'ES',
          quality: '1080p',
          sourceUrl: '/api/futbolvivo/live/tok123.m3u8',
          resolverType: 'tdt_hls',
        },
      ],
      'esp.1',
      'ES'
    );
    expect(sorted.map((t) => t.id)).toEqual(['match-fv-1', 'match-rbtv-1', 'match-es-vod4k']);
  });
});
