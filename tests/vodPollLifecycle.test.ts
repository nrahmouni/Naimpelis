import { expect, it, vi } from 'vitest';
import { registerStreamExtractRoute } from '../server/routes/streamExtractRoutes';
const extract = vi.hoisted(() => vi.fn());
vi.mock('../server/routes/streamExtractHelpers/catalogMediaExtractor.ts', () => ({
  handleCatalogMediaExtract: extract,
}));
vi.mock('../server/routes/streamExtractHelpers/directCasesHandler.ts', () => ({
  handleDirectExtractCases: vi.fn(),
}));
vi.mock('../server/services/distributedStore.ts', () => ({isDistributedStoreEnabled: () => false}));
vi.mock('../server/services/prePlaybackVerifier.ts', () => ({registerPrePlaybackRoutes: vi.fn()}));

it('delivers an error completed between polls once per search, with a fresh retry available', async () => {
  vi.useFakeTimers();
  try {
    let finish!: () => void;
    const pending = new Promise<void>(resolve => {finish = resolve;});
    extract.mockImplementation(async ({sendUnavailable}) => {
      await pending;
      sendUnavailable(503, {success:false,retryable:true});
    });
    const get = vi.fn();
    registerStreamExtractRoute({get,post:vi.fn()} as any, {getPublicOrigin:vi.fn(),rankCandidateTracks:vi.fn()});
    const route = get.mock.calls.find(([path]) => path === '/api/extract/stream')?.[1];
    expect(route).toBeTypeOf('function');
    const poll = async (id:string) => {
      const res = {set:vi.fn(),status:vi.fn().mockReturnThis(),json:vi.fn()};
      await route({query:{mediaType:'tv',tmdbId:'101',pollId:id.repeat(32)},headers:{}},res);
      return res.status.mock.calls[0][0];
    };
    const first = poll('a');
    await vi.advanceTimersByTimeAsync(3100);
    expect(await first).toBe(202);
    finish();
    await vi.advanceTimersByTimeAsync(50);
    expect(await poll('a')).toBe(503);
    expect(extract).toHaveBeenCalledTimes(1);
    expect(await poll('b')).toBe(503);
    expect(extract).toHaveBeenCalledTimes(2);
  } finally { vi.useRealTimers(); }
});
