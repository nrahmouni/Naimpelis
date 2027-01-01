import { describe, expect, it } from 'vitest';
import {
  aiMovieRequestBodySchema,
  catalogMoviesResponseSchema,
  extractStreamQuerySchema,
  extractStreamResponseSchema,
  formatZodError,
  parseOrThrow,
  qoeRequestBodySchema,
  safeParse,
  tvDetailsResponseSchema,
  type ExtractStreamQuery,
} from './apiContracts';

describe('apiContracts: GET /api/extract/stream query', () => {
  it('acepta una query válida con URL, idioma y hints TV', () => {
    const query = {
      url: 'https://ejemplo.com/watch/movie',
      movidyUrl: 'https://movidy.example/embed/123',
      preferLang: 'ES',
      mediaType: 'tv',
      tmdbId: '60625',
      season: '2',
      episode: '5',
      year: '2024',
      force: '1',
    };
    const parsed = safeParse(extractStreamQuerySchema, query);
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect((parsed.data as ExtractStreamQuery).tmdbId).toBe('60625');
    }
  });

  it('acepta una query mínima solo con title', () => {
    const parsed = safeParse(extractStreamQuerySchema, { title: 'Interstellar' });
    expect(parsed.success).toBe(true);
  });

  it('rechaza un año inválido (formato no 19xx/20xx)', () => {
    const parsed = safeParse(extractStreamQuerySchema, { title: 'Dune', year: '99' });
    expect(parsed.success).toBe(false);
    if (!parsed.success) {
      expect(formatZodError(parsed.error)).toContain('year');
    }
  });

  it('rechaza un pollId con formato incorrecto', () => {
    const parsed = safeParse(extractStreamQuerySchema, { url: 'https://a.com/x', pollId: 'no-es-hex32' });
    expect(parsed.success).toBe(false);
  });

  it('rechaza flags que no son 0/1', () => {
    const parsed = safeParse(extractStreamQuerySchema, { title: 'X', force: 'yes' });
    expect(parsed.success).toBe(false);
  });
});

describe('apiContracts: respuesta de extract/stream', () => {
  it('valida un payload de éxito con tracks y subtítulos', () => {
    const payload = {
      success: true,
      mode: 'hls',
      streamUrl: '/api/hls-proxy/https://cdn.example/master.m3u8',
      requestId: 'req-abc123',
      expiresAt: Date.now() + 60_000,
      tracks: [
        {
          id: 't1',
          label: '1080p',
          lang: 'ES',
          sourceUrl: 'https://movidy.example/embed/1',
          resolverType: 'movidy_embed',
        },
      ],
      subtitles: [{ id: 's1', label: 'Español', lang: 'es', url: '/api/subs/1.vtt' }],
      resolvedLang: 'ES',
    };
    expect(safeParse(extractStreamResponseSchema, payload).success).toBe(true);
  });

  it('valida un error SOURCE_UNCONFIRMED del handler real', () => {
    const err = {
      success: false,
      code: 'SOURCE_UNCONFIRMED',
      retryable: true,
      canUseCloudBrowser: false,
      error: 'No hemos encontrado un enlace activo ahora mismo.',
    };
    // El error viaja por el mismo endpoint; el contrato de respuesta 200 usa
    // passthrough y también admite el shape de error con success:false.
    expect(safeParse(extractStreamResponseSchema, err).success).toBe(true);
  });
});

describe('apiContracts: catálogos', () => {
  it('rechaza una URL inválida en un item de catálogo (id/title obligatorios)', () => {
    const bad = { success: true, movies: [{ id: '', title: 123 }], hasMore: false, page: 1 };
    const parsed = safeParse(catalogMoviesResponseSchema, bad);
    expect(parsed.success).toBe(false);
  });

  it('acepta una respuesta de películas con item mínimo y campos opcionales', () => {
    const ok = {
      success: true,
      movies: [
        {
          id: 'tmdb-movie-603',
          tmdbId: 603,
          title: 'Matrix',
          year: '1999',
          poster: '/icon.svg',
        },
      ],
      hasMore: true,
      page: 2,
    };
    expect(safeParse(catalogMoviesResponseSchema, ok).success).toBe(true);
  });

  it('valida detalles de serie TMDB con episodes', () => {
    const ok = {
      success: true,
      details: {
        tmdbId: 1399,
        title: 'Game of Thrones',
        year: '2011',
        seasons: [{ seasonNumber: 1, name: 'Temporada 1' }],
        episodes: [{ id: 'ep1', episodeNumber: 1, seasonNumber: 1, title: 'Winter Is Coming' }],
      },
    };
    expect(safeParse(tvDetailsResponseSchema, ok).success).toBe(true);
  });
});

describe('apiContracts: métricas QoE', () => {
  it('acepta un sample QoE válido', () => {
    const ok = { vertical: 'tv', platform: 'web', startupMs: 1450, rebufferCount: 0, failed: false };
    expect(safeParse(qoeRequestBodySchema, ok).success).toBe(true);
  });

  it('rechaza startupMs fuera de rango (negativo)', () => {
    const bad = { startupMs: -5 };
    const parsed = safeParse(qoeRequestBodySchema, bad);
    expect(parsed.success).toBe(false);
    if (!parsed.success) {
      expect(formatZodError(parsed.error).length).toBeGreaterThan(0);
    }
  });

  it('rechaza startupMs ausente (requerido por el handler)', () => {
    expect(safeParse(qoeRequestBodySchema, { platform: 'web' }).success).toBe(false);
  });
});

describe('apiContracts: /api/ai/request-movie', () => {
  it('acepta una petición válida', () => {
    const ok = { query: 'El Padrino', mediaType: 'movie', lang: 'es' };
    expect(safeParse(aiMovieRequestBodySchema, ok).success).toBe(true);
  });

  it('rechaza una query de menos de 2 caracteres', () => {
    expect(safeParse(aiMovieRequestBodySchema, { query: 'a' }).success).toBe(false);
  });

  it('parseOrThrow lanza con payload inválido', () => {
    expect(() => parseOrThrow(aiMovieRequestBodySchema, { query: 'x' })).toThrow();
  });
});
