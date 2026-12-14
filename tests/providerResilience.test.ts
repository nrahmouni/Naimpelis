import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import {
  clearProviderRuntimeStateForTest, fetchXtreamJsonAction, probeProviderStreamAlive,
} from '../server/services/providers/xtreamMultiProviderService';

const request = vi.hoisted(() => vi.fn());
vi.mock('../server/utils/tlsFetch.ts', () => ({ streamingFetch: request }));
vi.mock('../server/utils/ssrfGuard.ts', async (load) => ({
  ...await load<typeof import('../server/utils/ssrfGuard.ts')>(),
  assertSafeProxyUrl: async (url: string) => new URL(url),
}));

beforeEach(() => {
  clearProviderRuntimeStateForTest();
  request.mockReset();
});
afterEach(() => vi.useRealTimers());

it.each([404, 503, 504, 401, 403])('classifies upstream HTTP %i by scope', async status => {
  request.mockResolvedValueOnce(new Response(null, {status}));
  const result = await fetchXtreamJsonAction('https://example.test', {
    username:'fixture', password:'unused', active:true
  });
  expect(result).toMatchObject({ok:false, status, accountRejected:[401,403].includes(status)});
});

it.each(['vod','series-stream'])('rechecks %s after a short outage and handles split media headers',async kind => {
  vi.useFakeTimers();
  const url = '/api/providers/' + kind + '/vod-4k/999.mp4';
  request.mockImplementation(async () => new Response(null,{status:503}));
  expect(await probeProviderStreamAlive(url)).toBe(false);
  const attempts = request.mock.calls.length;
  expect(attempts).toBeGreaterThan(0);
  expect(await probeProviderStreamAlive(url)).toBe(false);
  expect(request).toHaveBeenCalledTimes(attempts);
  await vi.advanceTimersByTimeAsync(2100);
  request.mockImplementation(async () => new Response(new ReadableStream({
    start(c) {
      c.enqueue(Uint8Array.from([0,0,0,24]));
      c.enqueue(new TextEncoder().encode('ftypisom0000isom'));
      c.close();
    }
  })));
  expect(await probeProviderStreamAlive(url)).toBe(true);
  expect(await probeProviderStreamAlive(url)).toBe(true);
  expect(request).toHaveBeenCalledTimes(attempts + 1);
});
