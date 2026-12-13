import { afterEach, describe, expect, it, vi } from 'vitest';
import { requestCatalogPart } from '../src/utils/requestCatalogPart';

afterEach(() => vi.unstubAllGlobals());

describe('independent home catalogue requests', () => {
  it('displays a successful section while another request is still pending', async () => {
    let release!: (response: Response) => void;
    vi.stubGlobal('fetch', vi.fn((url: string) => url === '/slow'
      ? new Promise<Response>((resolve) => { release = resolve; })
      : Promise.resolve(new Response(JSON.stringify({ items: ['channel'] }), { status: 200 }))));
    const slow = requestCatalogPart('/slow', vi.fn());
    const show = vi.fn();
    await requestCatalogPart('/fast', show);
    expect(show).toHaveBeenCalledWith({ items: ['channel'] });
    release(new Response(null, { status: 503 }));
    await slow;
  });

  it('does not prevent another section from loading when a request fails', async () => {
    vi.stubGlobal('fetch', vi.fn((url: string) => url === '/broken'
      ? Promise.reject(new Error('offline'))
      : Promise.resolve(new Response('{"items":[1]}', { status: 200 }))));
    const show = vi.fn();
    await Promise.all([requestCatalogPart('/broken', vi.fn()), requestCatalogPart('/working', show)]);
    expect(show).toHaveBeenCalledWith({ items: [1] });
  });
});
