import { expect, it, vi } from 'vitest';
import https from 'node:https';
import { fetchTmdbJson, fetchTmdbUrlJson } from '../server/services/tmdbService';

vi.mock('../server/config/env', () => ({ ENV: { tmdbApiKey: '' } }));

it('skips both TMDB HTTP paths without a configured key', async () => {
  const request = vi.spyOn(https, 'get').mockImplementation(() => { throw Error('unexpected GET'); });
  const fetchSpy = vi.spyOn(globalThis, 'fetch').mockRejectedValue(Error('unexpected fetch'));
  try {
    expect(await fetchTmdbJson('/tv/292741')).toBeNull();
    expect(await fetchTmdbUrlJson('https://api.themoviedb.org/3/tv/292741')).toBeNull();
    expect(request).not.toHaveBeenCalled();
    expect(fetchSpy).not.toHaveBeenCalled();
  } finally {
    vi.restoreAllMocks();
  }
});
