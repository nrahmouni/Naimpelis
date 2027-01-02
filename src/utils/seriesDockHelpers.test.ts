import assert from 'node:assert/strict';
import { test } from 'vitest';
import {
  buildTvSeriesDetailsFromProviderInfo,
  parsePositiveTmdbId,
  parseProviderDurationMinutes,
} from './seriesDockHelpers.ts';

test('parsePositiveTmdbId parses valid positive numbers and digit strings', () => {
  assert.equal(parsePositiveTmdbId(46648), 46648);
  assert.equal(parsePositiveTmdbId('46648'), 46648);
  assert.equal(parsePositiveTmdbId('tmdb:46648'), 46648);
  assert.equal(parsePositiveTmdbId(0), 0);
  assert.equal(parsePositiveTmdbId(-5), 0);
  assert.equal(parsePositiveTmdbId(''), 0);
  assert.equal(parsePositiveTmdbId(null), 0);
  assert.equal(parsePositiveTmdbId(undefined), 0);
});

test('parseProviderDurationMinutes parses hh:mm:ss, mm:ss, and minute strings', () => {
  assert.equal(parseProviderDurationMinutes('01:02:15'), 62);
  assert.equal(parseProviderDurationMinutes('59:30'), 59);
  assert.equal(parseProviderDurationMinutes('55 min'), 55);
  assert.equal(parseProviderDurationMinutes('42m'), 42);
  assert.equal(parseProviderDurationMinutes(''), undefined);
  assert.equal(parseProviderDurationMinutes(undefined), undefined);
});

test('buildTvSeriesDetailsFromProviderInfo maps all seasons and episodes with lookup', () => {
  const { details, episodeLookup } = buildTvSeriesDetailsFromProviderInfo(
    {
      providerId: 'belix',
      providerName: 'Belix TV',
      seriesId: '991',
      title: 'True Detective',
      plot: 'Anthology crime drama',
      poster: 'https://example.com/poster.jpg',
      seasons: [2, 1],
      episodesBySeason: {
        '1': [
          {
            id: 'ep-1',
            episodeId: '101',
            season: 1,
            episodeNum: 1,
            title: 'The Long Bright Dark',
            duration: '00:59:00',
            ext: 'mp4',
            playbackUrl: '/api/providers/series-stream/belix/101.mp4',
          },
          {
            id: 'ep-2',
            episodeId: '102',
            season: 1,
            episodeNum: 2,
            title: 'Seeing Things',
            duration: '58m',
            ext: 'mp4',
            playbackUrl: '/api/providers/series-stream/belix/102.mp4',
          },
        ],
        '2': [
          {
            id: 'ep-3',
            episodeId: '201',
            season: 2,
            episodeNum: 1,
            title: 'The Western Book of the Dead',
            ext: 'mp4',
            playbackUrl: '/api/providers/series-stream/belix/201.mp4',
          },
        ],
      },
    },
    1,
    {
      tmdbId: 0,
      seriesTitle: 'True Detective',
      season: 1,
      episode: 1,
      providerId: 'belix',
      providerSeriesId: '991',
      providerYear: '2014',
    }
  );

  assert.equal(details.activeSeason, 1);
  assert.deepEqual(
    details.seasons.map((s) => ({ seasonNumber: s.seasonNumber, episodeCount: s.episodeCount })),
    [
      { seasonNumber: 1, episodeCount: 2 },
      { seasonNumber: 2, episodeCount: 1 },
    ]
  );
  assert.equal(details.episodes.length, 2);
  assert.equal(details.episodes[0].runtime, 59);
  assert.equal(details.episodes[1].runtime, 58);
  assert.equal(details.year, '2014');
  assert.equal(
    episodeLookup.get('1x2')?.playbackUrl,
    '/api/providers/series-stream/belix/102.mp4'
  );
});
