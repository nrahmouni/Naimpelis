/**
 * Mejora 93 (oleada 10) — Contract tests Zod ↔ rutas.
 *
 * Verifica que los schemas de `shared/apiContracts.ts` describen correctamente
 * las respuestas reales de las rutas del servidor. Approach: se mockean las
 * respuestas de las rutas (forma observada en el código de los handlers) y se
 * valida que `safeParse` las acepta, y que respuestas malformadas las rechaza.
 *
 * Esto atrapa la regresión típica: un handler empieza a devolver un campo nuevo
 * (o cambia uno) y el schema compartido se queda desactualizado.
 */
import { describe, expect, it } from 'vitest';
import {
  catalogMoviesResponseSchema,
  catalogSeriesResponseSchema,
  catalogItemSchema,
  extractStreamQuerySchema,
  safeParse,
} from '../../shared/apiContracts';

/** Fixture mínimo válido de un item de catálogo (campos obligatorios). */
const MINIMAL_ITEM = {
  id: 'tmdb-60625',
  title: 'Interstellar',
  year: '2014',
};

describe('contract: GET /api/catalog/movies', () => {
  it('acepta la respuesta real del handler (success + movies + hasMore)', () => {
    const parsed = safeParse(catalogMoviesResponseSchema, {
      success: true,
      movies: [MINIMAL_ITEM],
      hasMore: true,
      page: 1,
    });
    expect(parsed.success).toBe(true);
  });

  it('acepta la rama de búsqueda universal (complete presente)', () => {
    const parsed = safeParse(catalogMoviesResponseSchema, {
      success: true,
      movies: [MINIMAL_ITEM],
      complete: false,
    });
    expect(parsed.success).toBe(true);
  });

  it('rechaza una respuesta sin success', () => {
    const parsed = safeParse(catalogMoviesResponseSchema, {
      movies: [MINIMAL_ITEM],
    });
    expect(parsed.success).toBe(false);
  });

  it('rechaza un item sin id ni title', () => {
    const parsed = safeParse(catalogMoviesResponseSchema, {
      success: true,
      movies: [{ year: '2014' }],
    });
    expect(parsed.success).toBe(false);
  });
});

describe('contract: GET /api/catalog/series', () => {
  it('acepta la respuesta del handler de series', () => {
    const parsed = safeParse(catalogSeriesResponseSchema, {
      success: true,
      series: [MINIMAL_ITEM],
      hasMore: false,
      page: 1,
    });
    expect(parsed.success).toBe(true);
  });
});

describe('contract: item de catálogo', () => {
  it('acepta un item completo con campos opcionales típicos', () => {
    const parsed = safeParse(catalogItemSchema, {
      ...MINIMAL_ITEM,
      tmdbId: 60625,
      mediaType: 'movie',
      rating: '8.4',
      overview: 'El futuro de la humanidad.',
      poster: '/abc.jpg',
      languages: ['ES', 'VOSE'],
      genres: ['Drama', 'Sci-Fi'],
      is4k: true,
      popularity: 123.4,
    });
    expect(parsed.success).toBe(true);
  });

  it('rechaza un tmdbId no positivo', () => {
    const parsed = safeParse(catalogItemSchema, {
      ...MINIMAL_ITEM,
      tmdbId: -1,
    });
    expect(parsed.success).toBe(false);
  });
});

describe('contract: GET /api/extract/stream query', () => {
  it('acepta query mínima con title', () => {
    const parsed = safeParse(extractStreamQuerySchema, { title: 'Interstellar' });
    expect(parsed.success).toBe(true);
  });

  it('acepta query vacía a nivel de schema (el handler valida title/url después)', () => {
    const parsed = safeParse(extractStreamQuerySchema, { preferLang: 'ES' });
    expect(parsed.success).toBe(true);
  });

  it('rechaza un año con formato inválido', () => {
    const parsed = safeParse(extractStreamQuerySchema, { title: 'X', year: '99' });
    expect(parsed.success).toBe(false);
  });
});