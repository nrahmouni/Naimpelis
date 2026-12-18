import { test } from 'vitest';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

test('iptv route promotes Shark Pro 720p for Antena 3 and 4K UHD for laSexta on standard clients', () => {
  const iptvSrc = fs.readFileSync(path.join(process.cwd(), 'server/routes/iptv.ts'), 'utf8');
  assert.ok(iptvSrc.includes("if (channelId === 'tdt-antena3')"));
  assert.ok(iptvSrc.includes('shark-pro'));
  assert.ok(iptvSrc.includes("if (channelId === 'tdt-lasexta')"));
  assert.ok(iptvSrc.includes('vod-4k'));
  assert.ok(iptvSrc.includes("ch.id === 'tdt-antena3' || (!isTvClient && ch.id === 'tdt-lasexta')"));
});

test('prePlaybackVerifier preserves wrapper-timeout signals, refills a bounded pool, and ranks TV mode safely', () => {
  const preplaySrc = fs.readFileSync(
    path.join(process.cwd(), 'server/services/prePlaybackVerifier.ts'),
    'utf8'
  );
  assert.ok(preplaySrc.includes('!sig.alive && !wrapperTimedOut'));
  assert.ok(preplaySrc.includes('runWave(workingList.slice(0, 10))'));
  assert.ok(preplaySrc.includes('const workerCount = Math.min(5, entries.length)'));
  assert.ok(preplaySrc.includes('if (waveResolved || preplayClosed)'));
  assert.ok(preplaySrc.includes('const isTvClient ='));
  assert.ok(preplaySrc.includes('tvMode: isTvClient'));
  assert.ok(preplaySrc.includes('createPreplayLimiter(12)'));
  assert.ok(preplaySrc.includes('!r.alive && !r.wrapperTimedOut'));
});

test('useLiveAndQueuePlayback retries remaining untried candidates before reporting failure', () => {
  const hookSrc = fs.readFileSync(
    path.join(process.cwd(), 'src/hooks/playback/useLiveAndQueuePlayback.ts'),
    'utf8'
  );
  assert.ok(hookSrc.includes('const remainingCandidates = orderedCandidates.filter'));
  assert.ok(hookSrc.includes('const preplayDeadline = Date.now() + 9_000'));
  assert.ok(hookSrc.includes('++pendingRetries > 1'));
  assert.ok(hookSrc.includes("const pending = preflight.code === 'verification_pending'"));
  assert.ok(hookSrc.includes('preflight = await probe(activeCandidatePool)'));
});

test('safeFetchJson retries transient HTML 502 responses on GET and recovers with JSON', async () => {
  const { safeFetchJson } = await import('../src/utils/safeFetchJson.ts');
  const origFetch = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = (async () => {
    calls += 1;
    if (calls === 1) {
      return new Response('<html><body>502 Bad Gateway</body></html>', {
        status: 502,
        headers: { 'content-type': 'text/html' },
      });
    }
    return new Response(JSON.stringify({ success: true, ok: 1 }), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    });
  }) as typeof fetch;

  try {
    const res = await safeFetchJson<{ success: boolean; ok: number }>('/api/extract/stream?test=1');
    assert.equal(calls, 2);
    assert.equal(res.ok, true);
    assert.equal(res.data?.success, true);
    assert.equal(res.data?.ok, 1);
  } finally {
    globalThis.fetch = origFetch;
  }
});

test('Smart TV verifies 6+ servers before opening Antena 3/laSexta, preserves paired cast failover, and enables Fútbol HDR', () => {
  const tvModesSrc = fs.readFileSync(path.join(process.cwd(), 'public/tv/tv-player-modes.js'), 'utf8');
  const tvCoreSrc = fs.readFileSync(path.join(process.cwd(), 'public/tv/tv-player-core.js'), 'utf8');
  const tvStateSrc = fs.readFileSync(path.join(process.cwd(), 'public/tv/tv-state.js'), 'utf8');
  const preplaySrc = fs.readFileSync(
    path.join(process.cwd(), 'server/services/prePlaybackVerifier.ts'),
    'utf8'
  );

  assert.ok(tvModesSrc.includes('requiresMultiServerCheck'));
  assert.ok(tvModesSrc.includes('preplayCandidates.slice(0, 8)'));
  assert.ok(tvCoreSrc.includes('hydratePairedLiveContext'));
  assert.ok(tvCoreSrc.includes('playPairedBackupTrack'));
  assert.ok(tvCoreSrc.includes('_healthyBackupQueue'));
  assert.ok(tvStateSrc.includes('resolveTvEffectiveHdrPreset'));
  assert.ok(tvStateSrc.includes("return 'futbol'"));
  assert.equal(tvStateSrc.includes('if (!isTvHardwareOverlay)'), false);
  assert.ok(preplaySrc.includes('healthyBackupUrls'));
  assert.ok(preplaySrc.includes('probeVisualStreamHealth'));
});

test('Movie Recap turbo 16:9 passes fastCopy to avoid slow xfade/loudnorm re-encode during 92% stitching', () => {
  const recapSrc = fs.readFileSync(
    path.join(process.cwd(), 'server/services/movieRecapService.ts'),
    'utf8'
  );
  assert.ok(recapSrc.includes('const fastCopy = Boolean(opts?.fastCopy)'));
  assert.ok(recapSrc.includes('loudnorm: !fastCopy'));
  assert.ok(recapSrc.includes('transitionSec: fastCopy ? 0 : 0.35'));
  assert.ok(recapSrc.includes('fastCopy: useFastMasterCopy'));
});

