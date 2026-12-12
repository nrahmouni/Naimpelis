import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../firebase', () => ({
  auth: { currentUser: { uid: 'user-1' } },
  buildAuthHeaders: (extra: Record<string, string>) => extra,
}));

import { updateCloudWatchProgressOnly, upsertCloudWatchHistory } from './cloudMediaSync';

describe('cloud watch history', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('creates history and saves progress using the authenticated API', async () => {
    const request = vi.fn().mockResolvedValue({ ok: true, status: 200 });
    vi.stubGlobal('fetch', request);
    await upsertCloudWatchHistory({
      id: 'movie-42', title: 'Movie', mediaType: 'movie', poster: '/icon.svg',
      resumeTimeSec: 10, durationSec: 1000, watchedAt: 1, preferLang: 'ES',
    });
    await updateCloudWatchProgressOnly('movie-42', 60, 1000, true);
    expect(request).toHaveBeenNthCalledWith(1, '/api/user/watch-history', expect.objectContaining({ method: 'PUT' }));
    expect(request).toHaveBeenNthCalledWith(2, '/api/user/watch-history/movie-42/progress', expect.objectContaining({ method: 'PATCH' }));
  });
});
