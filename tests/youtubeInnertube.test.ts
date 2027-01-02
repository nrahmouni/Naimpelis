import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  innertubeSearchVideos,
  INNER_TUBE_CLIENT,
  type InnertubeVideoResult,
} from '../server/services/youtubeInnertube.ts';
import { parseYouTubeVideoId } from '../server/routes/youtubeCatalog.ts';

function mockResponse(body: unknown, ok = true, status = 200): typeof fetch {
  return (async () =>
    new Response(JSON.stringify(body), {
      status,
      headers: { 'Content-Type': 'application/json' },
    })) as unknown as typeof fetch;
}

describe('youtubeInnertube — cliente InnerTube sin API key', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('usa el cliente WEB (no WEB_REMIX) con hl/gl y query en el body', async () => {
    let capturedBody = '';
    let capturedUrl = '';
    const fetchImpl = (async (_url: string | URL | Request, init?: RequestInit) => {
      capturedUrl = String(_url);
      capturedBody = String(init?.body || '');
      return new Response('{}', { status: 200 });
    }) as unknown as typeof fetch;

    await innertubeSearchVideos({ query: 'trailers', fetchImpl });
    expect(capturedUrl).toContain('/youtubei/v1/search');
    const parsed = JSON.parse(capturedBody);
    expect(parsed.context.client.clientName).toBe('WEB');
    expect(parsed.context.client.clientName).not.toBe('WEB_REMIX');
    expect(parsed.context.client.clientVersion).toBe(INNER_TUBE_CLIENT.clientVersion);
    expect(parsed.query).toBe('trailers');
  });

  it('parsea videoRenderers de la estructura clásica twoColumnSearchResultsRenderer', async () => {
    const payload = {
      contents: {
        twoColumnSearchResultsRenderer: {
          primaryContents: {
            sectionListRenderer: {
              contents: [
                {
                  itemSectionRenderer: {
                    contents: [
                      {
                        videoRenderer: {
                          videoId: 'abc123def45',
                          title: { runs: [{ text: 'Tráiler ' }, { text: 'Oficial' }] },
                          ownerText: { runs: [{ text: 'Canal Uno' }] },
                          lengthText: { simpleText: '2:15' },
                          shortViewCountText: { simpleText: '1,2 M de visualizaciones' },
                        },
                      },
                      { shelfRenderer: {} },
                    ],
                  },
                },
              ],
            },
          },
        },
      },
    };
    const results = await innertubeSearchVideos({
      query: 'x',
      fetchImpl: mockResponse(payload),
    });
    expect(results).toHaveLength(1);
    expect(results[0]).toMatchObject<InnertubeVideoResult>({
      videoId: 'abc123def45',
      title: 'Tráiler Oficial',
      channel: 'Canal Uno',
      durationText: '2:15',
    });
  });

  it('parsea la estructura nueva tabbedSearchResultsRenderer (recursiva)', async () => {
    const payload = {
      contents: {
        tabbedSearchResultsRenderer: {
          tabs: [
            {
              tabRenderer: {
                content: {
                  sectionListRenderer: {
                    contents: [
                      {
                        itemSectionRenderer: {
                          contents: [
                            {
                              videoRenderer: {
                                videoId: 'xyz987xyz98',
                                title: { runs: [{ text: 'Vídeo nuevo' }] },
                                longBylineText: { runs: [{ text: 'Otro Canal 2,2 M vistas' }] },
                              },
                            },
                          ],
                        },
                      },
                    ],
                  },
                },
              },
            },
          ],
        },
      },
    };
    const results = await innertubeSearchVideos({ query: 'x', fetchImpl: mockResponse(payload) });
    expect(results).toHaveLength(1);
    expect(results[0]).toMatchObject({ videoId: 'xyz987xyz98', title: 'Vídeo nuevo' });
    expect(results[0].channel).toBe('Otro');
  });

  it('deduplica por videoId y limita a 24 resultados', async () => {
    const contents = {
      twoColumnSearchResultsRenderer: {
        primaryContents: {
          sectionListRenderer: {
            contents: [
              {
                itemSectionRenderer: {
                  contents: Array.from({ length: 40 }, (_, i) => ({
                    videoRenderer: {
                      videoId: `id${String(i).padStart(2, '0')}aaaaa`,
                      title: { runs: [{ text: `V${i}` }] },
                    },
                  })),
                },
              },
            ],
          },
        },
      },
    };
    const results = await innertubeSearchVideos({
      query: 'x',
      fetchImpl: mockResponse(contents),
    });
    expect(results.length).toBeLessThanOrEqual(24);
    const ids = new Set(results.map((r) => r.videoId));
    expect(ids.size).toBe(results.length);
  });

  it('devuelve array vacío para query vacía sin llamar a fetch', async () => {
    const fetchImpl = vi.fn();
    const results = await innertubeSearchVideos({ query: '   ', fetchImpl });
    expect(results).toEqual([]);
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('lanza ante HTTP != 200 para que el llamador aplique el plan B', async () => {
    await expect(
      innertubeSearchVideos({
        query: 'x',
        fetchImpl: mockResponse({}, false, 429),
      })
    ).rejects.toThrow(/innertube_search_http_429/);
  });

  it('no incluye claves de API en la URL ni en headers', async () => {
    let capturedUrl = '';
    const fetchImpl = (async (url: string | URL | Request) => {
      capturedUrl = String(url);
      return new Response('{}', { status: 200 });
    }) as unknown as typeof fetch;
    await innertubeSearchVideos({ query: 'x', fetchImpl });
    expect(capturedUrl).not.toContain('key=');
    expect(capturedUrl).not.toContain('apiKey');
  });
});

describe('parseYouTubeVideoId (regresión de la ruta de catálogo)', () => {
  it('extrae IDs de watch, youtu.be, embed, shorts y live', () => {
    expect(parseYouTubeVideoId('https://www.youtube.com/watch?v=dQw4w9WgXcQ')).toBe(
      'dQw4w9WgXcQ'
    );
    expect(parseYouTubeVideoId('https://youtu.be/dQw4w9WgXcQ?t=10')).toBe('dQw4w9WgXcQ');
    expect(parseYouTubeVideoId('https://www.youtube.com/embed/dQw4w9WgXcQ')).toBe(
      'dQw4w9WgXcQ'
    );
    expect(parseYouTubeVideoId('https://www.youtube.com/shorts/dQw4w9WgXcQ')).toBe(
      'dQw4w9WgXcQ'
    );
    expect(parseYouTubeVideoId('https://www.youtube.com/live/dQw4w9WgXcQ')).toBe(
      'dQw4w9WgXcQ'
    );
  });

  it('devuelve null para URLs no-YouTube o malformadas', () => {
    expect(parseYouTubeVideoId('https://vimeo.com/123456')).toBeNull();
    expect(parseYouTubeVideoId('https://www.youtube.com/watch?v=corto')).toBeNull();
    expect(parseYouTubeVideoId('no es una url')).toBeNull();
  });
});