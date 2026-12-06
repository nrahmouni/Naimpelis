import test from 'node:test';
import assert from 'node:assert/strict';
import { parseTrackQualityScore } from '../src/components/player/trackLabelUtils.ts';
import { buildDvbLiveFfmpegArgs } from '../server/routes/proxies/dvbCodecProbe.ts';
import { extractTrackDedupKey } from '../server/services/providers/xtreamSignalSelector.ts';
import {
  buildDiversePreplayOrder,
  DEAD_SCRAPER_URL_RE,
} from '../server/services/prePlaybackVerifier.ts';
import {
  ACTIVE_PROVIDER_SUMMARIES,
  DEFAULT_PROVIDER_SUMMARIES,
} from '../src/config/publicProviderSummaries.ts';

test('parseTrackQualityScore ignores server names VOD 4K and Dana 4K Pro while keeping real 4K', () => {
  assert.equal(parseTrackQualityScore('1080p', 'Telecinco · VOD 4K · 1080p FHD'), 300);
  assert.equal(parseTrackQualityScore('720p', 'Antena 3 · VOD 4K · 720p HD'), 200);
  assert.equal(parseTrackQualityScore(undefined, 'La 1 · Dana 4K Pro · FHD'), 300);
  assert.equal(parseTrackQualityScore('4K', 'Telecinco · Señal 4K UHD'), 400);
});

test('buildDvbLiveFfmpegArgs omits -re for pipe:0 Xtream live inputs to prevent HLS segment timeouts', () => {
  const args = buildDvbLiveFfmpegArgs({
    cleanUpstream: 'http://star4u.vip:8080/live/u/p/743021.ts',
    inputUrl: 'pipe:0',
    referer: '',
    profile: 'fast',
    isXtreamLive: true,
    playlistPath: '/tmp/test_stream.m3u8',
    segmentPattern: '/tmp/test_seg_%05d.ts',
    probe: {
      videoCodec: 'h264',
      audioCodec: 'aac',
      width: 1920,
      height: 1080,
      fps: 25,
      fieldOrder: 'progressive',
      audioChannels: 2,
      sampleRate: 48000,
    },
  });
  assert.equal(args.includes('-re'), false);
  assert.ok(args.includes('-f'));
  assert.ok(args.includes('mpegts'));
});

test('extractTrackDedupKey collapses shared panel clones across Shark/Octopus/Belix and VOD4K/SultVO', () => {
  const belixKey = extractTrackDedupKey('/api/belix/stream/743021.m3u8');
  const sharkKey = extractTrackDedupKey('/api/providers/live/shark-pro/743021.m3u8');
  const octopusKey = extractTrackDedupKey('/api/providers/live/octopus-tv/743021.m3u8');
  assert.equal(belixKey, 'shark_panel:743021');
  assert.equal(sharkKey, belixKey);
  assert.equal(octopusKey, belixKey);

  const vod4kKey = extractTrackDedupKey('/api/providers/live/vod-4k/397601.m3u8');
  const sultVoKey = extractTrackDedupKey('/api/providers/live/sult-vo/397601.m3u8');
  assert.equal(vod4kKey, 'vod4k_panel:397601');
  assert.equal(sultVoKey, vod4kKey);
});

test('buildDiversePreplayOrder interleaves diverse panels ahead of duplicate same-panel tracks', () => {
  const candidates = [
    { tr: { sourceUrl: '/api/belix/stream/1001.m3u8' }, id: 'b1' },
    { tr: { sourceUrl: '/api/belix/stream/1002.m3u8' }, id: 'b2' },
    { tr: { sourceUrl: '/api/belix/stream/1003.m3u8' }, id: 'b3' },
    { tr: { sourceUrl: '/api/providers/live/vod-4k/2001.m3u8' }, id: 'v1' },
    { tr: { sourceUrl: 'https://rtvelivestream.rtve.es/rtvesec/tdp/tdp_main.m3u8' }, id: 'rtve' },
  ];
  const ordered = buildDiversePreplayOrder(candidates);
  assert.equal(ordered[0].id, 'b1');
  assert.notEqual(ordered[1].id, 'b2');
  assert.notEqual(ordered[2].id, 'b3');
  assert.equal(ordered.length, candidates.length);
});

test('DEAD_SCRAPER_URL_RE catches dead third-party domains and ACTIVE_PROVIDER_SUMMARIES exposes 6 active servers', () => {
  assert.equal(DEAD_SCRAPER_URL_RE.test('https://streamxhd.sbs/live1.php?stream=mlaliga'), true);
  assert.equal(DEAD_SCRAPER_URL_RE.test('https://footunder.online/tvtodo/daznf1.php'), true);
  assert.equal(DEAD_SCRAPER_URL_RE.test('http://freem3u.xyz/hk/kix.m3u8'), true);
  assert.equal(DEAD_SCRAPER_URL_RE.test('https://rtvelivestream.rtve.es/rtvesec/la1/la1_main.m3u8'), false);

  assert.equal(ACTIVE_PROVIDER_SUMMARIES.length, 6);
  assert.equal(DEFAULT_PROVIDER_SUMMARIES.length, 11);
});
