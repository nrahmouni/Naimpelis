import assert from 'node:assert/strict';
import { test } from 'vitest';
import {
  resolveKnownUpstreamReferer,
  shouldBypassNodeFetch,
} from '../../extractors/httpHelperParts/curlAndH2Client.ts';
import { enforceRangePolicy, resolveDomainHeaderProfile } from './domainHeaderProfiles.ts';
import {
  notifyVodPlaybackPosition,
  registerVodPlaylistSegments,
  trackInFlightVodPrefetch,
} from './liveManifestWarmCache.ts';
import {
  isVodHostThrottled,
  recordVodHostThroughput,
  resetVodHostCircuitBreakerForTest,
} from '../../services/vodHostCircuitBreaker.ts';
import { isHostMarkedRangeUnsupported } from './rangeAcceleratedFetch.ts';

test('Movidy ibra.lat uses native Node keep-alive instead of curl subprocess and resolves canonical Referer/Origin', () => {
  const segUrl =
    'https://sj5.ibra.lat/?s=ih9O0qpqbqp0LSVKEAYGMni2fSVdhMVA35o4vOvHeUHZNCJsdI8Z6r1mjXzBJubNAAR5onM';
  const manifestUrl = 'https://sj5.ibra.lat/9d/d8/9d8f8e25ef8.m3u8';

  assert.equal(shouldBypassNodeFetch(segUrl), false);
  assert.equal(shouldBypassNodeFetch(manifestUrl), false);
  assert.equal(resolveKnownUpstreamReferer(segUrl, ''), 'https://nupload.me/');

  const ibraProfile = resolveDomainHeaderProfile(segUrl, {});
  assert.equal(ibraProfile.profileId, 'movidy-ibra');
  assert.equal(ibraProfile.headers.Referer, 'https://nupload.me/');
  assert.equal(ibraProfile.headers.Origin, 'https://nupload.me');

  const vimeosUrl =
    'https://s11.vimeos.net/hls2/pg/02/00015/0f223cakkz0u_,n,h,x,.urlset/master.m3u8?pg=abc&po=vimeos.net';
  assert.equal(resolveKnownUpstreamReferer(vimeosUrl, ''), 'https://vimeos.net/');
  const vimeosProfile = resolveDomainHeaderProfile(vimeosUrl, {});
  assert.equal(vimeosProfile.profileId, 'vimeos');
  assert.equal(vimeosProfile.headers.Referer, 'https://vimeos.net/');
  assert.equal(vimeosProfile.headers.Origin, 'https://vimeos.net');
});

test('vodHostCircuitBreaker does not hardcode Vidara 97bf1.com as throttled and rangeAcceleratedFetch permanently blocks Range on 97bf1.com', () => {
  resetVodHostCircuitBreakerForTest();
  const vidaraSeg = 'https://s14-s1001604.97bf1.com/hls/abc/seg_1920x960_000.css?token=xyz';

  // Must not be hardcoded as throttled and must NEVER receive synthetic or client Range headers
  assert.equal(isVodHostThrottled(vidaraSeg), false);
  assert.equal(isHostMarkedRangeUnsupported(vidaraSeg), true);
  assert.equal(
    enforceRangePolicy(vidaraSeg, { Range: 'bytes=0-524287', Referer: 'https://vidaraa.cc/' }).Range,
    undefined
  );
  assert.equal(
    enforceRangePolicy('https://vidaraa.cc/hls/seg_0.ts', { Range: 'bytes=0-4095' }).Range,
    undefined
  );

  // Fast segment (<250ms, e.g. 1.28 MB in 80ms) must be recorded instead of dropped
  recordVodHostThroughput(vidaraSeg, 1_280_000, 80);
  recordVodHostThroughput(vidaraSeg, 3_600_000, 525);
  assert.equal(isVodHostThrottled(vidaraSeg), false);

  // Empirically throttled host (<550 KB/s across >=2 samples) IS marked throttled
  const slowSeg = 'https://slow-edge.example.invalid/hls/seg_001.ts';
  recordVodHostThroughput(slowSeg, 200 * 1024, 1000);
  recordVodHostThroughput(slowSeg, 200 * 1024, 1000);
  assert.equal(isVodHostThrottled(slowSeg), true);

  resetVodHostCircuitBreakerForTest();
});

test('notifyVodPlaybackPosition aborts stale in-flight lookahead prefetches immediately on seek while keeping in-window segments', () => {
  const base = 'https://cdn-seek-test.example.invalid/hls';
  const urls = Array.from({ length: 40 }, (_, i) => `${base}/seg_${i}.ts`);
  registerVodPlaylistSegments(urls, `${base}/`);

  const ctrlOld1 = new AbortController();
  const ctrlOld2 = new AbortController();
  const ctrlNear = new AbortController();
  const ctrlTooFar = new AbortController();

  const cleanup1 = trackInFlightVodPrefetch(urls[1], ctrlOld1, 'cdn-seek-test.example.invalid');
  const cleanup2 = trackInFlightVodPrefetch(urls[2], ctrlOld2, 'cdn-seek-test.example.invalid');
  const cleanupNear = trackInFlightVodPrefetch(urls[32], ctrlNear, 'cdn-seek-test.example.invalid');
  const cleanupFar = trackInFlightVodPrefetch(urls[39], ctrlTooFar, 'cdn-seek-test.example.invalid');

  try {
    // Seek to seg_30: seg_1, seg_2, seg_39 are outside [30, 36] and must abort; seg_32 stays alive
    const cancelled = notifyVodPlaybackPosition(urls[30]);
    assert.equal(cancelled, 3);
    assert.equal(ctrlOld1.signal.aborted, true);
    assert.equal(ctrlOld2.signal.aborted, true);
    assert.equal(ctrlTooFar.signal.aborted, true);
    assert.equal(ctrlNear.signal.aborted, false);
  } finally {
    cleanup1();
    cleanup2();
    cleanupNear();
    cleanupFar();
  }
});
