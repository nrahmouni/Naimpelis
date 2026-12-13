import { test } from 'vitest';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { rankCandidateTracks } from '../server/services/trackRankingService.ts';
import { sortTracksWithDaznPriority } from '../server/routes/sportsHelpers/footballTeamMatcher.ts';
import { parseAppRoute } from '../src/shared/dedicatedRoutes.ts';
import {
  computeEpisodeRailScrollLeft,
  sortSeasonEpisodesAscending,
} from '../src/utils/seriesDockHelpers.ts';

test('ClipBox tracks integrate in catalog ranking without preempting MOVIDY or SeriesMetro ES priority', () => {
  const tracks = [
    {
      id: 'clipbox-vl-hls-movie-550',
      label: 'ClipBox · Original HD HLS',
      lang: 'EN' as const,
      quality: '1080p HLS',
      sourceUrl: 'https://vidlink.pro/master.m3u8',
      resolvedStreamUrl: '/api/hls-proxy?url=https%3A%2F%2Fvidlink.pro%2Fmaster.m3u8',
      resolverType: 'direct_hls' as const,
    },
    {
      id: 'clipbox-vl-hls-es-fallback',
      label: 'ClipBox · Castellano HD',
      lang: 'ES' as const,
      quality: '1080p HLS',
      sourceUrl: 'https://vidlink.pro/es.m3u8',
      resolvedStreamUrl: '/api/hls-proxy?url=https%3A%2F%2Fvidlink.pro%2Fes.m3u8',
      resolverType: 'direct_hls' as const,
    },
    {
      id: 'movidy-1',
      label: 'MOVIDY · Castellano HD',
      lang: 'ES' as const,
      quality: '1080p',
      sourceUrl: 'https://movidy.work/ver/test',
      resolvedStreamUrl: '/api/hls-proxy?url=https%3A%2F%2Fcdn.movidy.test%2Fes.m3u8',
      resolverType: 'movidy_embed' as const,
    },
    {
      id: 'seriesmetro-1',
      label: 'SeriesMetro · Castellano HD',
      lang: 'ES' as const,
      quality: '1080p',
      sourceUrl: 'https://seriesmetro.test/ep1',
      resolvedStreamUrl: '/api/hls-proxy?url=https%3A%2F%2Fcdn.seriesmetro.test%2Fes.m3u8',
      resolverType: 'vidhide_hls' as const,
    },
  ];

  const rankedEs = rankCandidateTracks({
    allDiscovered: tracks,
    preferLang: 'ES',
    isVestLink: false,
    hasExplicitMovidyUrl: false,
    hasExplicitGnulaUrl: false,
    healthMap: {},
  });

  assert.deepEqual(
    rankedEs.orderedTracks.slice(0, 2).map((t) => t.id).sort(),
    ['movidy-1', 'seriesmetro-1']
  );
  assert.ok(rankedEs.orderedTracks.some((t) => t.id === 'clipbox-vl-hls-movie-550'));

  const rankedEn = rankCandidateTracks({
    allDiscovered: tracks,
    preferLang: 'EN',
    isVestLink: false,
    hasExplicitMovidyUrl: false,
    hasExplicitGnulaUrl: false,
    healthMap: {},
  });
  assert.equal(rankedEn.orderedTracks[0].id, 'clipbox-vl-hls-movie-550');
});

test('FutbolVivo and RBTV+ tracks prioritize ahead of secondary DAZN and Movistar football broadcasters', () => {
  const candidates = [
    {
      id: 'match1-es-mlaliga',
      label: 'M+ LaLiga HD (Español)',
      lang: 'ES',
      quality: '1080p',
      resolverType: 'sports_channel',
    },
    {
      id: 'match1-rbtv-1',
      label: 'RBTV+ · DAZN LaLiga HD',
      lang: 'ES',
      quality: '1080p',
      resolverType: 'direct_hls',
    },
    {
      id: 'match1-epg-daznll',
      label: 'DAZN LaLiga HD (Oficial · Guía TV)',
      lang: 'ES',
      quality: '1080p',
      resolverType: 'tdt_hls',
    },
    {
      id: 'match1-fv-1',
      label: 'FutbolVivo · DAZN LaLiga FHD',
      lang: 'ES',
      quality: '1080p',
      resolverType: 'direct_hls',
    },
  ];

  const sorted = sortTracksWithDaznPriority(candidates, 'esp.1', 'ES');
  assert.equal(sorted[0].id, 'match1-fv-1');
  assert.equal(sorted[1].id, 'match1-rbtv-1');
  assert.equal(sorted[2].id, 'match1-epg-daznll');
  assert.equal(sorted[3].id, 'match1-es-mlaliga');
});

test('Series episodes dock sorts ascending and computes scroll framing for previous + current + next', () => {
  const unordered = [
    { id: '3', seasonNumber: 2, episodeNumber: 4, title: 'Ep 4', still: '', overview: '' },
    { id: '1', seasonNumber: 2, episodeNumber: 2, title: 'Ep 2', still: '', overview: '' },
    { id: '2', seasonNumber: 2, episodeNumber: 3, title: 'Ep 3', still: '', overview: '' },
  ];
  const sorted = sortSeasonEpisodesAscending(unordered);
  assert.deepEqual(
    sorted.map((e) => e.episodeNumber),
    [2, 3, 4]
  );

  const scrollLeft = computeEpisodeRailScrollLeft({
    railClientWidth: 720,
    activeOffsetLeft: 630,
    activeOffsetWidth: 205,
    railScrollWidth: 2200,
  });
  // Must scroll left enough to keep previous chapter visible on the left of active episode (414 < 630)
  assert.ok(scrollLeft > 0 && scrollLeft < 630);
});

test('Legacy standalone /clipbox and /rbtv routes redirect cleanly to /cine and /futbol', () => {
  const clipboxRoute = parseAppRoute('/clipbox', '');
  assert.deepEqual(clipboxRoute, {
    kind: 'world',
    world: 'cine',
    cineTab: 'movies',
    roomId: undefined,
  });

  const rbtvRoute = parseAppRoute('/rbtv', '');
  assert.deepEqual(rbtvRoute, {
    kind: 'world',
    world: 'futbol',
    roomId: undefined,
  });
});

test('APK Google Sign-In regression guards remain intact in useCloudSyncSubscriptions and cloudAuthAndProfile', () => {
  const hookSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/hooks/useCloudSyncSubscriptions.ts'),
    'utf8'
  );
  assert.match(hookSrc, /import\s+\{\s*useAppStore[^}]*\}\s+from\s+['"]\.\.\/store\/useAppStore['"]/);

  const authSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/services/cloudSync/cloudAuthAndProfile.ts'),
    'utf8'
  );
  assert.match(authSrc, /export\s+async\s+function\s+signInWithGoogleAccountDetailed/);
  assert.match(authSrc, /requestLocalAuthModal/);
});
