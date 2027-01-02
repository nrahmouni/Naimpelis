/**
 * @vitest-environment jsdom
 * Mejora 85 (oleada 9): JSON-LD dinámico (src/utils/seoJsonLd.ts).
 * Verifica inyección, reemplazo atómico (singleton) y limpieza.
 */
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { setSeoJsonLd, clearSeoJsonLd } from '../src/utils/seoJsonLd';

function readJsonLd(): Record<string, unknown> | null {
  const script = document.getElementById('rtv-jsonld-dynamic');
  if (!script?.textContent) return null;
  return JSON.parse(script.textContent) as Record<string, unknown>;
}

describe('seoJsonLd', () => {
  beforeEach(() => {
    clearSeoJsonLd();
  });

  afterEach(() => {
    clearSeoJsonLd();
  });

  it('inyecta un script application/ld+json con Movie + VideoObject', () => {
    setSeoJsonLd({
      title: 'Interstellar',
      description: 'El futuro de la humanidad.',
      poster: 'https://example.com/p.jpg',
      releaseYear: '2014',
      genres: ['Drama', 'Sci-Fi'],
      ratingValue: 8.4,
      mediaType: 'movie',
    });
    const graph = readJsonLd();
    expect(graph).not.toBeNull();
    const nodes = graph?.['@graph'] as Array<Record<string, unknown>>;
    expect(nodes).toHaveLength(1);
    expect(nodes[0]['@type']).toEqual(['Movie', 'VideoObject']);
    expect(nodes[0].name).toBe('Interstellar');
    expect(nodes[0].datePublished).toBe('2014');
    expect(nodes[0].genre).toBe('Drama, Sci-Fi');
    expect(nodes[0].inLanguage).toBe('es');
    const rating = nodes[0].aggregateRating as Record<string, unknown>;
    expect(rating.ratingValue).toBe('8.4');
    expect(Number(rating.bestRating)).toBe(10);
  });

  it('usa TVSeries + startDate para series', () => {
    setSeoJsonLd({
      title: 'Breaking Bad',
      releaseYear: 2008,
      mediaType: 'tv',
    });
    const nodes = readJsonLd()?.['@graph'] as Array<Record<string, unknown>>;
    expect(nodes[0]['@type']).toEqual(['TVSeries', 'VideoObject']);
    expect(nodes[0].startDate).toBe('2008');
    expect(nodes[0].datePublished).toBeUndefined();
  });

  it('mantiene un único script (reemplazo atómico)', () => {
    setSeoJsonLd({ title: 'A' });
    setSeoJsonLd({ title: 'B' });
    const scripts = document.querySelectorAll('script#rtv-jsonld-dynamic');
    expect(scripts).toHaveLength(1);
    const nodes = readJsonLd()?.['@graph'] as Array<Record<string, unknown>>;
    expect(nodes[0].name).toBe('B');
  });

  it('clearSeoJsonLd retira el script del head', () => {
    setSeoJsonLd({ title: 'Temporal' });
    clearSeoJsonLd();
    expect(document.getElementById('rtv-jsonld-dynamic')).toBeNull();
  });

  it('no lanza con inputs vacíos ni caracteres especiales', () => {
    expect(() =>
      setSeoJsonLd({ title: '<script>alert(1)</script>', description: 'a'.repeat(500) })
    ).not.toThrow();
    const nodes = readJsonLd()?.['@graph'] as Array<Record<string, unknown>>;
    expect(String(nodes[0].description).length).toBeLessThanOrEqual(300);
  });
});