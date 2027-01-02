import { test } from 'vitest';
import assert from 'node:assert/strict';
import { isBenignManifestRangeHeader } from '../server/services/turboSegmentValidator.ts';
import { TurboCacheEngine } from '../server/services/turboCacheEngine.ts';
import { parseTurboRoutes } from '../server/services/turboStreamRouting.ts';
import { ChannelHealthMonitor } from '../server/services/channelHealthMonitor.ts';

test('isBenignManifestRangeHeader accepts empty and zero-offset startup probes while rejecting mid-file slices', () => {
  assert.equal(isBenignManifestRangeHeader(''), true);
  assert.equal(isBenignManifestRangeHeader('bytes=0-'), true);
  assert.equal(isBenignManifestRangeHeader('bytes=0-511'), true);
  assert.equal(isBenignManifestRangeHeader('bytes=0-65535'), true);

  assert.equal(isBenignManifestRangeHeader('bytes=0-15'), false);
  assert.equal(isBenignManifestRangeHeader('bytes=500-'), false);
  assert.equal(isBenignManifestRangeHeader('bytes=100-999'), false);
  assert.equal(isBenignManifestRangeHeader('bytes=-128'), false);
  assert.equal(isBenignManifestRangeHeader('bytes=0-1,4-7'), false);
  assert.equal(isBenignManifestRangeHeader('items=0-10'), false);
});

test('TurboCacheEngine caches live master manifests for 8s while preserving 1s TARGETDURATION:4 live playlist TTL', () => {
  const cache = new TurboCacheEngine();
  const now = 1_700_000_000_000;
  const master = '#EXTM3U\n#EXT-X-STREAM-INF:BANDWIDTH=1200000\nvariant.m3u8\n';
  const liveChild = '#EXTM3U\n#EXT-X-TARGETDURATION:4\n#EXTINF:4,\nseg.ts\n';

  assert.equal(cache.computePlaylistTtlMs(master, true, false, now + 300_000, now), 8000);
  assert.equal(cache.computePlaylistTtlMs(liveChild, false, false, now + 300_000, now), 1000);
});

test('parseTurboRoutes preserves optional preferDirect flag without altering route id stability', () => {
  const sourceUrl = 'https://cdn.example.com/live/master.m3u8';
  const gatewayPath = '/m3u-stream/live/u/p/1.m3u8';
  const baseMap = parseTurboRoutes(
    JSON.stringify([{ sourceUrl, gatewayPath, kind: 'live-hls', audience: 'public-authorized' }])
  );
  const directMap = parseTurboRoutes(
    JSON.stringify([
      {
        sourceUrl,
        gatewayPath,
        kind: 'live-hls',
        audience: 'public-authorized',
        preferDirect: true,
      },
    ])
  );

  const baseRoute = baseMap.get(sourceUrl);
  const directRoute = directMap.get(sourceUrl);
  assert.ok(baseRoute);
  assert.ok(directRoute);
  assert.equal(baseRoute.id, directRoute.id);
  assert.equal(baseRoute.preferDirect, undefined);
  assert.equal(directRoute.preferDirect, true);
});

test('ChannelHealthMonitor prioritizes fast verified up tracks ahead of sluggish (>2000ms) or degraded tracks', () => {
  const monitor = new ChannelHealthMonitor();
  const now = Date.now();
  const tracks = [
    {
      id: 'slow-https',
      label: 'Slow CDN',
      lang: 'ES',
      quality: '1080p',
      sourceUrl: 'https://cdn.example.com/slow.m3u8',
      resolverType: 'tdt_hls',
      health: { status: 'up' as const, latencyMs: 2450, checkedAt: now },
    },
    {
      id: 'degraded-fast',
      label: 'Degraded Signal',
      lang: 'ES',
      quality: '1080p',
      sourceUrl: '/api/providers/live/24tv/1.m3u8',
      resolverType: 'tdt_hls',
      health: { status: 'degraded' as const, latencyMs: 900, checkedAt: now },
    },
    {
      id: 'fast-provider',
      label: 'Fast Provider',
      lang: 'ES',
      quality: '1080p',
      sourceUrl: '/api/providers/live/vod-4k/2.m3u8',
      resolverType: 'tdt_hls',
      health: { status: 'up' as const, latencyMs: 280, checkedAt: now },
    },
  ];

  const ordered = monitor.prioritizeTracks(tracks);
  assert.deepEqual(
    ordered.map((t) => t.id),
    ['fast-provider', 'slow-https', 'degraded-fast']
  );
});
