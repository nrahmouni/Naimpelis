/**
 * @module utils/seoJsonLd
 * @description MEJORA 85 (oleada 9) — JSON-LD dinámico (Schema.org) para SEO.
 *
 * La SPA no tiene SSR, así que el JSON-LD de la ficha actual (Movie/TVSeries +
 * VideoObject) se inyecta en `<head>` cuando se abre una ficha y se retira al
 * cerrarla. El JSON-LD estático (WebSite + Organization) vive en index.html.
 *
 * Singleton por página: siempre hay como máximo un `<script id="rtv-jsonld-dynamic">`
 * en el DOM; `setSeoJsonLd` lo reemplaza atómicamente y `clearSeoJsonLd` lo borra.
 */

const MANAGED_SCRIPT_ID = 'rtv-jsonld-dynamic';

export interface SeoTitleInput {
  title: string;
  description?: string;
  poster?: string;
  releaseYear?: number | string;
  genres?: string[];
  ratingValue?: number;
  mediaType?: 'movie' | 'tv';
}

function buildGraph(input: SeoTitleInput): Record<string, unknown> {
  const isSeries = input.mediaType === 'tv';
  const node: Record<string, unknown> = {
    '@type': [isSeries ? 'TVSeries' : 'Movie', 'VideoObject'],
    name: input.title,
  };
  if (input.description) node.description = input.description.slice(0, 300);
  if (input.poster) node.image = input.poster;
  if (input.releaseYear) {
    node[isSeries ? 'startDate' : 'datePublished'] = String(input.releaseYear);
  }
  if (input.genres && input.genres.length > 0) node.genre = input.genres.join(', ');
  if (typeof input.ratingValue === 'number' && input.ratingValue > 0) {
    node.aggregateRating = {
      '@type': 'AggregateRating',
      ratingValue: input.ratingValue.toFixed(1),
      bestRating: 10,
      worstRating: 1,
    };
  }
  node.url =
    typeof window !== 'undefined' ? window.location.href : 'https://riffantv.duckdns.org/';
  node.inLanguage = 'es';
  return {
    '@context': 'https://schema.org',
    '@graph': [node],
  };
}

/** Inyecta (o reemplaza) el JSON-LD dinámico de la ficha actual. */
export function setSeoJsonLd(input: SeoTitleInput): void {
  if (typeof document === 'undefined') return;
  try {
    let script = document.getElementById(MANAGED_SCRIPT_ID) as HTMLScriptElement | null;
    if (!script) {
      script = document.createElement('script');
      script.type = 'application/ld+json';
      script.id = MANAGED_SCRIPT_ID;
      document.head.appendChild(script);
    }
    script.textContent = JSON.stringify(buildGraph(input));
  } catch {
    // SEO nunca debe romper la app.
  }
}

/** Retira el JSON-LD dinámico (al cerrar la ficha). */
export function clearSeoJsonLd(): void {
  if (typeof document === 'undefined') return;
  try {
    document.getElementById(MANAGED_SCRIPT_ID)?.remove();
  } catch {
    // ignore
  }
}