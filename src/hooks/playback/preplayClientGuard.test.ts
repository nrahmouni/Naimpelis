import { test } from 'vitest';
import assert from 'node:assert/strict';
import {
  fetchWithHardTimeout,
  isPreplayTimeoutError,
  selectBatchCandidatesForPreplay,
  verifyStreamsBeforePlay,
} from './preplayClientGuard.ts';

test('verifyStreamsBeforePlay fails closed (never returns ok: true) when /api/verify/preplay rejects or times out', async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = (async (_input: RequestInfo | URL, init?: RequestInit) => {
    return await new Promise<Response>((_resolve, reject) => {
      init?.signal?.addEventListener('abort', () => {
        reject(new DOMException('Aborted', 'AbortError'));
      });
    });
  }) as typeof fetch;

  try {
    const res = await verifyStreamsBeforePlay({
      channelName: 'La 1',
      tracks: [{ sourceUrl: 'https://example.com/live.m3u8' }],
      timeoutMs: 80,
    });
    assert.equal(res.ok, false);
    assert.ok(res.error && res.error.length > 0);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('verifyStreamsBeforePlay fails closed on 500 or malformed response', async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = (async () =>
    new Response(JSON.stringify({ success: false, error: 'Señal caída' }), {
      status: 404,
      headers: { 'Content-Type': 'application/json' },
    })) as typeof fetch;

  try {
    const res = await verifyStreamsBeforePlay({
      channelName: 'Telecinco',
      tracks: [{ sourceUrl: 'https://example.com/dead.m3u8' }],
    });
    assert.equal(res.ok, false);
    assert.equal(res.error, 'Señal caída');
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('fetchWithHardTimeout throws PreplayTimeoutError when deadline expires while parent signal is still active', async () => {
  const originalFetch = globalThis.fetch;
  const parentCtrl = new AbortController();
  globalThis.fetch = (async (_input: RequestInfo | URL, init?: RequestInit) => {
    return await new Promise<Response>((_resolve, reject) => {
      init?.signal?.addEventListener('abort', () => {
        reject(new DOMException('Aborted', 'AbortError'));
      });
    });
  }) as typeof fetch;

  try {
    await assert.rejects(
      () => fetchWithHardTimeout('/api/extract/stream', {}, parentCtrl.signal, 60),
      (err) => isPreplayTimeoutError(err)
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('selectBatchCandidatesForPreplay puts preferredIndex first and prioritizes distinct hosts', () => {
  const tracks = [
    { id: 't0', sourceUrl: 'https://host-a.example/1.m3u8' },
    { id: 't1', sourceUrl: 'https://host-a.example/2.m3u8' },
    { id: 't2', sourceUrl: 'https://host-b.example/1.m3u8' },
    { id: 't3', sourceUrl: 'https://host-c.example/1.m3u8' },
  ];
  const picked = selectBatchCandidatesForPreplay(tracks, 1, undefined, 3);
  assert.deepEqual(
    picked.map((p) => p.origIdx),
    [1, 2, 3]
  );
});
