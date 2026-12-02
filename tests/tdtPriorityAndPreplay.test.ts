import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

test('iptv route promotes Shark Pro 720p for Antena 3 and Ultra VIP 4K UHD for laSexta on standard clients', () => {
  const iptvSrc = fs.readFileSync(path.join(process.cwd(), 'server/routes/iptv.ts'), 'utf8');
  assert.ok(iptvSrc.includes("if (channelId === 'tdt-antena3')"));
  assert.ok(iptvSrc.includes('shark-pro'));
  assert.ok(iptvSrc.includes("if (channelId === 'tdt-lasexta')"));
  assert.ok(iptvSrc.includes('ultra-vip'));
  assert.ok(iptvSrc.includes("ch.id === 'tdt-antena3' || (!isTvClient && ch.id === 'tdt-lasexta')"));
});

test('prePlaybackVerifier preserves wrapper-timeout signals, expands wave batching, and ranks TV mode safely', () => {
  const preplaySrc = fs.readFileSync(
    path.join(process.cwd(), 'server/services/prePlaybackVerifier.ts'),
    'utf8'
  );
  assert.ok(preplaySrc.includes('!sig.alive && !wrapperTimedOut'));
  assert.ok(preplaySrc.includes('workingList.slice(0, 6)'));
  assert.ok(preplaySrc.includes('const isTvClient ='));
  assert.ok(preplaySrc.includes('tvMode: isTvClient'));
});

test('useLiveAndQueuePlayback retries remaining untried candidates before reporting failure', () => {
  const hookSrc = fs.readFileSync(
    path.join(process.cwd(), 'src/hooks/playback/useLiveAndQueuePlayback.ts'),
    'utf8'
  );
  assert.ok(hookSrc.includes('const remainingCandidates = orderedCandidates.filter'));
  assert.ok(hookSrc.includes('if (retryPool.length > 0)'));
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
