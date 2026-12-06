import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import {
  ProviderCircuitRegistry,
  adaptTrackUrlForPlatform,
  classifyTransportTier,
  detectClientPlatform,
  detectTrackDrmType,
  getCachedStreamCodecs,
  getProviderDiversityKey,
  isTrackDrmIncompatible,
  raceHedgedLiveTracks,
  selectDiverseLiveTracks,
  setCachedStreamCodecs,
  type OrchestratorTrackLike,
} from './liveSignalOrchestrator.ts';

describe('liveSignalOrchestrator', () => {
  it('guarantees >= 4 distinct providers at top track slots even when one provider repeats higher-scored tracks', () => {
    const registry = new ProviderCircuitRegistry();
    const tracks: OrchestratorTrackLike[] = [
      { id: 'x1', label: 'Xtream A #1', sourceUrl: '/api/providers/live/provA/101', resolverType: 'tdt_hls', health: { status: 'up', latencyMs: 120 } },
      { id: 'x2', label: 'Xtream A #2', sourceUrl: '/api/providers/live/provA/102', resolverType: 'tdt_hls', health: { status: 'up', latencyMs: 140 } },
      { id: 'x3', label: 'Xtream A #3', sourceUrl: '/api/providers/live/provA/103', resolverType: 'tdt_hls', health: { status: 'up', latencyMs: 160 } },
      { id: 'b1', label: 'Belix', sourceUrl: '/api/belix/stream/531071.m3u8', resolverType: 'direct_hls', health: { status: 'up', latencyMs: 320 } },
      { id: 'r1', label: 'RTVE', sourceUrl: 'https://rtvelivestream.rtve.es/rtvesec/la1/la1_main.m3u8', resolverType: 'tdt_hls', health: { status: 'up', latencyMs: 350 } },
      { id: 'a1', label: 'Atresplayer CDN', sourceUrl: 'https://edge1.atresmedia-cdn.example/live/a3.m3u8', resolverType: 'tdt_hls', health: { status: 'degraded', latencyMs: 700 } },
      { id: 'c1', label: 'Direct CDN B', sourceUrl: 'https://cdn-b.example.net/stream/hd.m3u8', resolverType: 'direct_hls', health: { status: 'up', latencyMs: 420 } },
    ];

    const ordered = selectDiverseLiveTracks(tracks, {
      platform: 'web',
      circuitRegistry: registry,
      minDistinctProviders: 4,
    });

    const top4Providers = new Set(ordered.slice(0, 4).map((tr) => getProviderDiversityKey(tr)));
    assert.equal(top4Providers.size, 4);
    // Repeat tracks from provA must be pushed after the primary distinct provider picks
    assert.ok(ordered.findIndex((t) => t.id === 'x2') >= 4);
    assert.ok(ordered.findIndex((t) => t.id === 'x3') >= 4);
  });

  it('transitions Circuit Breaker CLOSED -> OPEN -> HALF_OPEN -> CLOSED cleanly', () => {
    const registry = new ProviderCircuitRegistry({ cooldownMs: 5 * 60 * 1000, failureThreshold: 3 });
    const t0 = 1_000_000;

    assert.equal(registry.canAttempt('xtream:bad', t0), true);
    registry.recordFailure('xtream:bad', 'timeout', t0 + 10);
    registry.recordFailure('xtream:bad', 'timeout', t0 + 20);
    assert.equal(registry.getState('xtream:bad', t0 + 25).state, 'CLOSED');

    registry.recordFailure('xtream:bad', 'timeout', t0 + 30);
    assert.equal(registry.getState('xtream:bad', t0 + 31).state, 'OPEN');
    assert.equal(registry.canAttempt('xtream:bad', t0 + 60_000), false);

    // After 5 minute cooldown, circuit moves to HALF_OPEN for a single probe
    const afterCooldown = t0 + 30 + 5 * 60 * 1000 + 1;
    assert.equal(registry.canAttempt('xtream:bad', afterCooldown), true);
    assert.equal(registry.getState('xtream:bad', afterCooldown).state, 'HALF_OPEN');
    // Second concurrent attempt blocked while HALF_OPEN probe is active
    assert.equal(registry.canAttempt('xtream:bad', afterCooldown + 10), false);

    // First success advances HALF_OPEN probe counter (requires 2 consecutive successes to close)
    registry.recordSuccess('xtream:bad', afterCooldown + 50);
    assert.equal(registry.getState('xtream:bad', afterCooldown + 60).state, 'HALF_OPEN');
    assert.equal(registry.canAttempt('xtream:bad', afterCooldown + 70), true);
    registry.recordSuccess('xtream:bad', afterCooldown + 80);
    assert.equal(registry.getState('xtream:bad', afterCooldown + 90).state, 'CLOSED');
  });

  it('adapts URLs and HEVC priority for Smart TV (tizen/webos) and mobile platforms', () => {
    assert.equal(detectClientPlatform('Mozilla/5.0 (SMART-TV; Linux; Tizen 6.0)'), 'tizen');
    assert.equal(detectClientPlatform('Mozilla/5.0 (Web0S; Linux/SmartTV)'), 'webos');
    assert.equal(detectClientPlatform('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0)'), 'mobile');
    assert.equal(detectClientPlatform('Mozilla/5.0 (Macintosh; Intel Mac OS X)'), 'web');

    assert.equal(
      adaptTrackUrlForPlatform('/api/hls-proxy?url=https://foo.com/live.m3u8', 'tizen'),
      '/api/hls-proxy?url=https://foo.com/live.m3u8&aac=1'
    );
    assert.equal(
      adaptTrackUrlForPlatform('/api/hls-proxy?url=https://foo.com/live.m3u8', 'web'),
      '/api/hls-proxy?url=https://foo.com/live.m3u8'
    );

    const tracks: OrchestratorTrackLike[] = [
      {
        id: 'hevc-4k',
        label: 'La 1 UHD 4K HEVC',
        quality: '4K HEVC',
        sourceUrl: 'https://cdn-uhd.example.com/live/4k.m3u8',
        resolverType: 'tdt_hls',
        health: { status: 'up', latencyMs: 120, videoCodec: 'hev1.1.6.L150' },
      },
      {
        id: 'h264-hd',
        label: 'La 1 HD 1080p',
        quality: '1080p',
        sourceUrl: 'https://cdn-hd.example.com/live/hd.m3u8',
        resolverType: 'tdt_hls',
        health: { status: 'up', latencyMs: 240, videoCodec: 'avc1.640028' },
      },
    ];

    const tizenOrder = selectDiverseLiveTracks(tracks, { platform: 'tizen' });
    assert.equal(tizenOrder[0].id, 'h264-hd');
  });

  it('races Wave 1 and falls back to Wave 2 after wave2DelayMs when Wave 1 fails/stalls', async () => {
    const registry = new ProviderCircuitRegistry();
    const tracks: OrchestratorTrackLike[] = [
      { id: 'w1-a', sourceUrl: 'https://a-cdn.net/1.m3u8', resolverType: 'tdt_hls' },
      { id: 'w1-b', sourceUrl: 'https://b-cdn.net/1.m3u8', resolverType: 'tdt_hls' },
      { id: 'w1-c', sourceUrl: 'https://c-cdn.net/1.m3u8', resolverType: 'tdt_hls' },
      { id: 'w2-d', sourceUrl: 'https://d-cdn.net/1.m3u8', resolverType: 'tdt_hls' },
    ];

    const result = await raceHedgedLiveTracks(
      tracks,
      async (tr) => {
        if (tr.id.startsWith('w1-')) return null;
        return `/api/hls-proxy?url=${encodeURIComponent(tr.sourceUrl)}`;
      },
      {
        platform: 'webos',
        circuitRegistry: registry,
        wave2DelayMs: 25,
        hardDeadlineMs: 1000,
      }
    );

    assert.equal(result.winner?.id, 'w2-d');
    assert.equal(result.waveUsed, 2);
    assert.match(result.resolvedUrl || '', /&aac=1$/);
    assert.equal(classifyTransportTier(tracks[0]), 1);
  });

  it('caches stream codec metadata and enforces ES5 syntax across public/tv/*.js', () => {
    setCachedStreamCodecs('/api/hls-proxy?url=https%3A%2F%2Fcdn.example.com%2Fstream.m3u8', {
      videoCodec: 'avc1.640028',
      audioCodec: 'mp4a.40.2',
      width: 1920,
      height: 1080,
    });
    const hit = getCachedStreamCodecs('https://cdn.example.com/stream.m3u8');
    assert.equal(hit?.videoCodec, 'avc1.640028');
    assert.equal(hit?.height, 1080);

    const tvDir = path.resolve(process.cwd(), 'public/tv');
    const tvScripts = fs.readdirSync(tvDir).filter((f) => f.endsWith('.js'));
    assert.ok(tvScripts.length > 0);
    for (const file of tvScripts) {
      const code = fs.readFileSync(path.join(tvDir, file), 'utf8');
      // Must compile cleanly and reject ES6+ arrow/const/let/template literals
      assert.doesNotThrow(() => new vm.Script(code), `${file} failed JS parse`);
      assert.equal(/\b(?:const|let)\s+[A-Za-z_$]/.test(code), false, `${file} contains ES6 const/let`);
      assert.equal(/=>/.test(code), false, `${file} contains ES6 arrow function`);
      assert.equal(/`/.test(code), false, `${file} contains ES6 template literal`);
    }
  });

  it('detects Widevine/ClearKey DRM and prioritizes open compatible live tracks across platforms', () => {
    assert.equal(detectTrackDrmType({ sourceUrl: 'https://cdn.example/live/stream.mpd?drm=widevine' }), 'widevine');
    assert.equal(detectTrackDrmType({ sourceUrl: 'https://cdn.example/live/stream.mpd?clearkey=1234abcd' }), 'clearkey');
    assert.equal(detectTrackDrmType({ sourceUrl: 'https://cdn.example/live/index.m3u8' }), 'none');

    const widevineTrack: OrchestratorTrackLike = {
      id: 'wv-1',
      label: 'Movistar Widevine MPD',
      sourceUrl: 'https://drm.example.com/live/manifest.mpd?widevine=1',
      resolverType: 'dash',
      health: { status: 'up', latencyMs: 80 },
    };
    assert.equal(isTrackDrmIncompatible(detectTrackDrmType(widevineTrack), 'tizen'), true);
    assert.equal(isTrackDrmIncompatible(detectTrackDrmType(widevineTrack), 'web'), true);

    const mixedTracks: OrchestratorTrackLike[] = [
      widevineTrack,
      {
        id: 'ck-1',
        label: 'ClearKey Feed',
        sourceUrl: 'https://ck.example.com/live/manifest.mpd?clearkey=abc',
        resolverType: 'dash',
        health: { status: 'up', latencyMs: 90 },
      },
      {
        id: 'open-1',
        label: 'Open HLS 1',
        sourceUrl: 'https://open1.example.com/live/main.m3u8',
        resolverType: 'tdt_hls',
        health: { status: 'up', latencyMs: 250 },
      },
      {
        id: 'open-2',
        label: 'Open HLS 2',
        sourceUrl: 'https://open2.example.com/live/main.m3u8',
        resolverType: 'tdt_hls',
        health: { status: 'up', latencyMs: 310 },
      },
    ];

    const tizenRanked = selectDiverseLiveTracks(mixedTracks, { platform: 'tizen' });
    assert.deepEqual(
      tizenRanked.map((t) => t.id),
      ['open-1', 'open-2']
    );
  });
});
