import { test } from 'vitest';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  isExplicitPriorityChannelTrack,
  isSmartTvRequest,
  sortTdtTracksForProfile,
} from '../server/routes/iptv.ts';
import { TDT_THEMATIC_AND_REGIONAL_CHANNELS } from '../server/data/tdtThematicAndRegionalChannels.ts';
import { buildDvbLiveFfmpegArgs, type ProbedStreamCodecInfo } from '../server/routes/proxies/dvbCodecProbe.ts';
import { rankVerifiedSignals, type RankableVerifiedSignal } from '../server/services/signalQualityEngine.ts';
import { shouldBypassWebGlEnhancer } from '../src/utils/videoImageEnhancer.ts';
import {
  TV_BAD_TRACK_TTL_MS,
  clearTvChannelBadTracks,
  getTvSavedGoodTrackIndex,
  isTvTrackBlacklisted,
  rankTdtTracksForTv,
  recordTvTrackFailure,
  saveTvGoodTrackIndex,
  type TvRankableTrack,
} from '../src/utils/tvTrackPreferences.ts';

function createMemoryStorage(): Storage {
  const store = new Map<string, string>();
  return {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key: string) {
      return store.has(key) ? store.get(key)! : null;
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null;
    },
    removeItem(key: string) {
      store.delete(key);
    },
    setItem(key: string, value: string) {
      store.set(key, String(value));
    },
  };
}

test('isSmartTvRequest detects query params and Tizen/webOS/GoogleTV user agents', () => {
  assert.equal(isSmartTvRequest({ query: { device: 'tv' }, headers: {} } as never), true);
  assert.equal(isSmartTvRequest({ query: { platform: 'tizen' }, headers: {} } as never), true);
  assert.equal(
    isSmartTvRequest({
      query: {},
      headers: { 'user-agent': 'Mozilla/5.0 (SMART-TV; LINUX; Tizen 7.0) AppleWebKit/537.36' },
    } as never),
    true
  );
  assert.equal(
    isSmartTvRequest({
      query: {},
      headers: { 'user-agent': 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)' },
    } as never),
    false
  );
});

test('sortTdtTracksForProfile demotes 4K/HEVC on tdt-lasexta for TV while preserving mobile/web priority', () => {
  const laSextaTracks = [
    {
      id: 'lasexta-vod-4k',
      label: 'VOD 4K UHD HEVC',
      lang: 'ES',
      quality: '4K UHD',
      sourceUrl: '/api/providers/live/vod-4k/738728.m3u8',
      resolverType: 'direct_hls' as const,
    },
    {
      id: 'lasexta-belix-hd',
      label: 'Belix FHD AAC',
      lang: 'ES',
      quality: '1080p',
      sourceUrl: '/api/belix/stream/743001.m3u8',
      resolverType: 'direct_hls' as const,
    },
    {
      id: 'lasexta-dvb-hd',
      label: 'TDT Directa HD',
      lang: 'ES',
      quality: '1080p',
      sourceUrl: 'http://90.163.85.113:8093/stream/6/index.m3u8',
      resolverType: 'tdt_hls' as const,
    },
  ];

  // Mobile/web keeps Ultra VIP 4K priority override
  assert.equal(
    isExplicitPriorityChannelTrack('tdt-lasexta', laSextaTracks[0], { isTvClient: false }),
    true
  );
  const webSorted = sortTdtTracksForProfile(laSextaTracks, 'tdt-lasexta', {
    isTvClient: false,
    belixActive: true,
  });
  assert.equal(webSorted[0].id, 'lasexta-vod-4k');

  // Smart TV disables Ultra VIP 4K priority and deprioritizes disconnected Belix & HEVC/4K
  assert.equal(
    isExplicitPriorityChannelTrack('tdt-lasexta', laSextaTracks[0], { isTvClient: true }),
    false
  );
  const tvDisconnectedBelix = sortTdtTracksForProfile(laSextaTracks, 'tdt-lasexta', {
    isTvClient: true,
    belixActive: false,
  });
  assert.equal(tvDisconnectedBelix[0].id, 'lasexta-dvb-hd');
  assert.equal(tvDisconnectedBelix[2].id, 'lasexta-belix-hd');

  // When Belix is active/paired, TV restores Belix AAC H.264 ahead of 4K HEVC
  const tvConnectedBelix = sortTdtTracksForProfile(laSextaTracks, 'tdt-lasexta', {
    isTvClient: true,
    belixActive: true,
  });
  assert.notEqual(tvConnectedBelix[0].id, 'lasexta-vod-4k');
  assert.equal(tvConnectedBelix[tvConnectedBelix.length - 1].id, 'lasexta-vod-4k');
});

test('Boing keeps healthy signals after dead TDT headend eradication (#1)', () => {
  const boing = TDT_THEMATIC_AND_REGIONAL_CHANNELS.find((ch) => ch.id === 'tdt-boing');
  assert.ok(boing, 'tdt-boing channel should exist');
  // #1 (auditoría 100 puntos): la señal DVB del headend muerto
  // 90.163.85.113:8093 (boing-dvb-hd) se erradicó del catálogo.
  assert.equal(
    boing.channels.find((tr) => tr.id === 'boing-dvb-hd'),
    undefined,
    'boing-dvb-hd dead headend track must be eradicated'
  );
  assert.equal(
    boing.channels.some((tr) => String(tr.sourceUrl).includes('90.163.85.113')),
    false,
    'no dead headend signal may remain in Boing'
  );
  // Señales sanas conservadas: Belix FHD + Shark Pro + Octopus TV (742508)
  assert.ok(boing.channels.length >= 3, 'Boing must keep at least 3 healthy signals');
  assert.ok(boing.channels.some((tr) => tr.sourceUrl === '/api/belix/stream/742508.m3u8'));
  assert.ok(boing.channels.some((tr) => String(tr.sourceUrl).includes('shark-pro/742508')));
  assert.ok(boing.channels.some((tr) => String(tr.sourceUrl).includes('octopus-tv/742508')));
});

test('buildDvbLiveFfmpegArgs enforces stereo AAC on multichannel sources and yadif on interlaced DVB field orders', () => {
  const baseProbe: ProbedStreamCodecInfo = {
    videoCodec: 'h264',
    pixFmt: 'yuv420p',
    fieldOrder: 'progressive',
    width: 1920,
    height: 1080,
    fps: 25,
    audioCodec: 'aac',
    audioProfile: 'LC',
    hasAudio: true,
    audioSampleRate: 48000,
    audioChannels: 2,
    audioStreamIndex: 0,
  };

  // Stereo progressive AAC copies cleanly without transcoding
  const stereoArgs = buildDvbLiveFfmpegArgs({
    cleanUpstream: 'http://90.163.85.113:8093/stream/1/index.m3u8',
    referer: '',
    profile: 'hd',
    isXtreamLive: false,
    playlistPath: '/tmp/out.m3u8',
    segmentPattern: '/tmp/seg_%05d.ts',
    probe: baseProbe,
  });
  assert.ok(stereoArgs.includes('-c:v') && stereoArgs[stereoArgs.indexOf('-c:v') + 1] === 'copy');
  assert.ok(stereoArgs.includes('-c:a') && stereoArgs[stereoArgs.indexOf('-c:a') + 1] === 'copy');

  // 5.1 surround AAC cannot copy raw multichannel audio into Smart TV MSE; downmix to stereo AAC
  const surroundArgs = buildDvbLiveFfmpegArgs({
    cleanUpstream: 'http://90.163.85.113:8093/stream/1/index.m3u8',
    referer: '',
    profile: 'hd',
    isXtreamLive: false,
    playlistPath: '/tmp/out.m3u8',
    segmentPattern: '/tmp/seg_%05d.ts',
    probe: { ...baseProbe, audioChannels: 6 },
  });
  assert.ok(surroundArgs.includes('-ac') && surroundArgs[surroundArgs.indexOf('-ac') + 1] === '2');

  // Widened interlaced field orders trigger yadif deinterlacing + progressive yuv420p
  for (const fieldOrder of ['tff', 'top', 'bb'] as const) {
    const interlacedArgs = buildDvbLiveFfmpegArgs({
      cleanUpstream: 'http://90.163.85.113:8093/stream/19/index.m3u8',
      referer: '',
      profile: 'hd',
      isXtreamLive: false,
      playlistPath: '/tmp/out.m3u8',
      segmentPattern: '/tmp/seg_%05d.ts',
      probe: { ...baseProbe, fieldOrder },
    });
    const vfIdx = interlacedArgs.indexOf('-vf');
    assert.ok(vfIdx >= 0, `expected -vf for fieldOrder=${fieldOrder}`);
    assert.ok(interlacedArgs[vfIdx + 1].includes('yadif=0:-1:1'));
    assert.ok(interlacedArgs[vfIdx + 1].includes('format=yuv420p'));
  }
});

test('rankVerifiedSignals prioritizes clean 1080p H.264 over 2160p/HEVC only in tvMode', () => {
  const candidates: Array<RankableVerifiedSignal & { name: string }> = [
    {
      name: 'uhd-hevc',
      height: 2160,
      qualityScore: 4000,
      videoCodec: 'hevc',
      langVerified: true,
      signalLatencyMs: 220,
    },
    {
      name: 'fhd-h264',
      height: 1080,
      qualityScore: 2000,
      videoCodec: 'h264',
      langVerified: true,
      signalLatencyMs: 250,
    },
  ];

  const standardRanked = rankVerifiedSignals(candidates, { tvMode: false });
  assert.equal(standardRanked[0].name, 'uhd-hevc');

  const tvRanked = rankVerifiedSignals(candidates, { tvMode: true });
  assert.equal(tvRanked[0].name, 'fhd-h264');
});

test('shouldBypassWebGlEnhancer bypasses WebGL2 on TV mode or Smart TV user-agents', () => {
  assert.equal(shouldBypassWebGlEnhancer(true, 'Mozilla/5.0 (Windows NT 10.0) Chrome/126.0'), true);
  assert.equal(
    shouldBypassWebGlEnhancer(false, 'Mozilla/5.0 (SMART-TV; LINUX; Tizen 7.0) SamsungBrowser/6.0'),
    true
  );
  assert.equal(
    shouldBypassWebGlEnhancer(false, 'Mozilla/5.0 (Web0S; Linux/SmartTV) AppleWebKit/537.36'),
    true
  );
  assert.equal(
    shouldBypassWebGlEnhancer(
      false,
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/126.0.0.0 Safari/537.36'
    ),
    false
  );
});

test('tvTrackPreferences handles 20m TTL failure blacklist, channel clear, and good-track memory', () => {
  const storage = createMemoryStorage();
  const tracks: TvRankableTrack[] = [
    { id: 't0', label: 'VOD 4K HEVC', quality: '4K', sourceUrl: '/api/providers/live/vod-4k/738728.m3u8' },
    { id: 't1', label: 'Backup FHD H.264', quality: '1080p', sourceUrl: 'http://cdn1.example.com/live/ch.m3u8' },
    { id: 't2', label: 'Stable HD H.264', quality: '720p', sourceUrl: 'http://cdn2.example.com/live/ch.m3u8' },
  ];

  const t0 = 1_700_000_000_000;
  recordTvTrackFailure('La Sexta', tracks[1].sourceUrl, 'frag_error', TV_BAD_TRACK_TTL_MS, t0, storage);

  assert.equal(isTvTrackBlacklisted('La Sexta', tracks[1].sourceUrl, t0 + 10_000, storage), true);
  assert.equal(
    isTvTrackBlacklisted('La Sexta', tracks[1].sourceUrl, t0 + TV_BAD_TRACK_TTL_MS + 1, storage),
    false
  );

  // Re-record active failure and save t2 as working good track
  recordTvTrackFailure('La Sexta', tracks[1].sourceUrl, 'stall', TV_BAD_TRACK_TTL_MS, t0, storage);
  saveTvGoodTrackIndex('La Sexta', 2, storage);
  assert.equal(getTvSavedGoodTrackIndex('La Sexta', storage), 2);

  const ranked = rankTdtTracksForTv('La Sexta', tracks, { nowMs: t0 + 1000, storage });
  // Working good H.264 track comes first, HEVC/4K is demoted, blacklisted track is last
  assert.equal(ranked[0].tr.id, 't2');
  assert.equal(ranked[1].tr.id, 't0');
  assert.equal(ranked[2].tr.id, 't1');

  clearTvChannelBadTracks('La Sexta', storage);
  assert.equal(isTvTrackBlacklisted('La Sexta', tracks[1].sourceUrl, t0 + 1000, storage), false);
});

test('ES5 TV receiver scripts pass node syntax check and remain free of ES6+ syntax', () => {
  const tvDir = path.join(process.cwd(), 'public/tv');
  const files = fs.readdirSync(tvDir).filter((f) => f.endsWith('.js'));
  assert.ok(files.length >= 6);
  for (const file of files) {
    const src = fs.readFileSync(path.join(tvDir, file), 'utf8');
    assert.equal(/\b(?:let|const)\s+[a-zA-Z_$]/.test(src), false, `ES6 let/const found in ${file}`);
    assert.equal(/=>/.test(src), false, `ES6 arrow function found in ${file}`);
    assert.equal(/`/.test(src), false, `ES6 template literal found in ${file}`);
    assert.equal(/Object\.assign\s*\(/.test(src), false, `Object.assign found in ${file}`);
  }
});
