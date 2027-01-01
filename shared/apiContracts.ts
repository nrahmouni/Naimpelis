/**
 * @module shared/apiContracts
 * @description Contratos de API tipados y validados (Zod v4) para los endpoints
 * principales de RiffanTV. Modelados a partir de los handlers reales en
 * `server/routes/streamExtractRoutes.ts`, `server/routes/catalog/*`,
 * `server/routes/health.ts` y `server.ts` (`/api/ai/request-movie`).
 *
 * Principios:
 * - **Permisos, no restrictivos**: los shapes reales devuelven URLs relativas
 *   (proxies `/api/hls-proxy/...`, posters `/icon.svg`) y campos extra según
 *   rama de código, por eso los objetos usan `.passthrough()` y las URLs se
 *   validan como strings no vacías (ver `httpUrlSchema`).
 * - Los query params llegan como strings desde Express; los esquemas de query
 *   aceptan string o número (`z.coerce`) sin inventar defaults que el handler
 *   no aplica (ej. `page` no tiene default en `/api/catalog/movies`).
 * - Tipos `Request`/`Response` inferidos con `z.infer` para consumir desde
 *   frontend y backend sin duplicar definiciones.
 */
import { z } from 'zod';

// ============================================================================
// Primitivos compartidos
// ============================================================================

/**
 * URL laxa: el servidor emite tanto absolutas (`https://…`) como relativas
 * (`/api/hls-proxy/…`, `/icon.svg`). Rechaza strings vacíos/blank.
 */
const httpUrlSchema = z.string().trim().min(1).max(4000);

/** Query param numérico entero no negativo (Express entrega strings). */
const nonNegativeIntString = z.union([z.number().int().nonnegative(), z.string().regex(/^\d+$/)]);

/** Modo iframe sandbox: el handler real solo compara contra `'1'`. */
const flag01 = z.union([z.literal('0'), z.literal('1'), z.boolean()]);

/** Idiomas de audio VOD admitidos por `detectVodAudioLanguage`. */
export const vodAudioLanguageSchema = z.enum([
  'ES',
  'CAT',
  'LAT',
  'VOSE',
  'EN',
  'FR',
  'DE',
  'IT',
  'PT',
  'AR',
]);
export type VodAudioLanguage = z.infer<typeof vodAudioLanguageSchema>;

/** Tipo de media usado en extract/catálogos. */
export const mediaTypeSchema = z.enum(['movie', 'tv']);

/** Fase de búsqueda progresiva (`executeUniversalSearch`). */
export const searchPhaseSchema = z.enum(['fast', 'full']);

/** `resolverType` aceptado por los tracks y hints de extracción. */
export const resolverTypeSchema = z.enum([
  'movidy_embed',
  'vidhide_hls',
  'vest_hls',
  'embed_sniff',
  'bingetrix_en',
  'sports_channel',
  'tdt_hls',
  'elahmad_live',
  'mediaset_live',
  'direct_hls',
  'direct_mp4',
  'youtube',
  'web_embed',
  'cloud_browser',
]);

// ============================================================================
// 1. GET /api/extract/stream
//    (server/routes/streamExtractRoutes.ts:166)
// ============================================================================

/**
 * Query params de `/api/extract/stream`. Todos opcionales: el handler exige al
 * menos uno de `url`/`movidyUrl`/`gnulaUrl`/`vestUrl`/`directUrl`/`title`/
 * `tmdbId` (validación fuera del esquema, responde 400 `{ success:false }`).
 */
export const extractStreamQuerySchema = z.object({
  /** Enlace directo a extraer (puede ser absoluta o ruta de proxy interna). */
  url: z.string().trim().min(1).max(4000).optional(),
  /** URL de origen Movidy. */
  movidyUrl: z.string().trim().min(1).max(4000).optional(),
  /** URL de origen GnulaHD. */
  gnulaUrl: z.string().trim().min(1).max(4000).optional(),
  /** URL de espejo Vest (dramasfree/321moviesfree). */
  vestUrl: z.string().trim().min(1).max(4000).optional(),
  /** URL de reproducción directa ya resuelta. */
  directUrl: z.string().trim().min(1).max(4000).optional(),
  /** Pista del extractor a priorizar. */
  resolverType: resolverTypeSchema.optional(),
  /** Idioma de audio preferido (alias: `lang`). */
  preferLang: z.string().trim().max(8).optional(),
  lang: z.string().trim().max(8).optional(),
  /** Idioma del origen, se normaliza a mayúsculas. */
  sourceLang: z.string().trim().max(8).optional(),
  /** Categoría del origen (filtrado interno). */
  sourceCategory: z.string().trim().max(64).optional(),
  /** Pista de título para búsqueda cuando no hay URL. */
  title: z.string().trim().max(240).optional(),
  /** ID de canal en vivo. */
  channelId: z.string().trim().max(96).optional(),
  /** Programa esperado (validación EPG). */
  expectedProgram: z.string().trim().max(160).optional(),
  /** Título original como pista adicional. */
  origTitle: z.string().trim().max(240).optional(),
  /** Año de estreno; el handler solo acepta 19xx/20xx. */
  year: z.string().regex(/^(?:19|20)\d{2}$/).optional(),
  /** Tipo de media (alias: `type`). */
  mediaType: mediaTypeSchema.optional(),
  type: mediaTypeSchema.optional(),
  /** ID TMDB (solo dígitos). */
  tmdbId: z.string().regex(/^\d{1,12}$/).optional(),
  /** Número de temporada (TV). */
  season: nonNegativeIntString.optional(),
  /** Número de episodio (TV). */
  episode: nonNegativeIntString.optional(),
  /** Título del episodio como pista. */
  episodeTitle: z.string().trim().max(200).optional(),
  /** Ejecución dentro de iframe sandbox. */
  sandboxed: flag01.optional(),
  /** Fuerza re-extracción ignorando caché (alias: `forceSpanish`). */
  force: flag01.optional(),
  forceSpanish: flag01.optional(),
  /** Solo fuentes directas (sin embeds). */
  directOnly: flag01.optional(),
  /** Omite la espera de subtítulos (alias interno `prefetch`). */
  prefetch: flag01.optional(),
  /** URLs a excluir, separadas por `|` (máx. 10 tras filtrado). */
  excludeUrls: z.string().trim().max(16384).optional(),
  /** Solicita más fuentes cuando `force=1`. */
  moreSources: flag01.optional(),
  /** ID de sondeo (32 hex) para coalescer búsquedas VOD lentas. */
  pollId: z.string().regex(/^[a-f0-9]{32}$/).optional(),
  /** Devuelve URLs de proxy absolutas en la respuesta. */
  abs: flag01.optional(),
});

export type ExtractStreamQuery = z.infer<typeof extractStreamQuerySchema>;

/** Pista de audio/resolución de un track extraído (TrackRecord del servidor). */
export const streamTrackSchema = z.object({
  id: z.string().min(1),
  label: z.string(),
  lang: z.string(),
  quality: z.string().optional(),
  sourceUrl: z.string(),
  pageUrl: z.string().optional(),
  referer: z.string().optional(),
  resolverType: resolverTypeSchema.optional(),
  resolvedStreamUrl: z.string().optional(),
  health: z
    .object({
      status: z.enum(['up', 'degraded', 'down', 'unknown']),
      latencyMs: z.number().finite().nonnegative().optional(),
      failCount: z.number().int().nonnegative().optional(),
      checkedAt: z.number().finite().optional(),
      statusCode: z.number().int().optional(),
    })
    .passthrough()
    .optional(),
});

export type StreamTrack = z.infer<typeof streamTrackSchema>;

/** Pista de subtítulos devuelta por la extracción. */
export const streamSubtitleSchema = z.object({
  id: z.string(),
  label: z.string(),
  lang: z.string(),
  url: z.string(),
});

export type StreamSubtitle = z.infer<typeof streamSubtitleSchema>;

/**
 * Respuesta 200 de `/api/extract/stream` (`ExtractedStreamResult` formateado
 * para cliente). `.passthrough()` porque el payload incluye campos de
 * verificación EPG y futuros sin romper consumidores.
 */
export const extractStreamResponseSchema = z.object({
  success: z.boolean(),
  mode: z.enum(['hls', 'direct', 'youtube', 'embed', 'cloud']).optional(),
  streamUrl: z.string().optional(),
  rawStreamUrl: z.string().optional(),
  referer: z.string().optional(),
  youtubeId: z.string().optional(),
  title: z.string().optional(),
  poster: z.string().optional(),
  backdrop: z.string().optional(),
  tracks: z.array(streamTrackSchema).optional(),
  tmdbId: z.number().int().positive().optional(),
  movidyUrl: z.string().optional(),
  gnulaUrl: z.string().optional(),
  subtitles: z.array(streamSubtitleSchema).optional(),
  requestedLang: z.string().optional(),
  resolvedLang: z.string().optional(),
  resolvedLabel: z.string().optional(),
  languageFallbackUsed: z.boolean().optional(),
  availableLanguages: z.array(z.string()).optional(),
  verification: z
    .object({
      signalVerified: z.boolean(),
      signalReason: z.string().optional(),
      signalLatencyMs: z.number().finite().nonnegative(),
      langVerified: z.boolean(),
      requestedLang: z.string(),
      resolvedLang: z.string(),
      detectedAudioLangs: z.array(z.string()),
      languageFallbackUsed: z.boolean(),
      epgVerified: z.boolean(),
      epgMatched: z.boolean(),
      epgChannelId: z.string().nullable(),
      epgChannelName: z.string().nullable(),
      epgCurrentProgram: z.string().nullable(),
      epgNextProgram: z.string().nullable(),
      epgTimeWindow: z.string().nullable(),
      epgMismatchReason: z.string().optional(),
      epgSuggestedChannelId: z.string().nullable().optional(),
      epgSuggestedChannelName: z.string().nullable().optional(),
    })
    .passthrough()
    .optional(),
  /** Correlación inyectada por `formatExtractResponseForClient`. */
  requestId: z.string().optional(),
  expiresAt: z.number().finite().optional(),
});

export type ExtractStreamResponse = z.infer<typeof extractStreamResponseSchema>;

/**
 * Respuesta de error de `/api/extract/stream` (400/422/502/503/504 y 202 pending).
 * Incluye los códigos reales: `SOURCE_UNCONFIRMED`, `SOURCE_SEARCH_TIMEOUT`.
 */
export const extractStreamErrorSchema = z.object({
  success: z.literal(false),
  error: z.string(),
  code: z.string().optional(),
  retryable: z.boolean().optional(),
  canUseCloudBrowser: z.boolean().optional(),
  /** 202: la búsqueda sigue en curso; reintenta tras `retryAfterMs`. */
  pending: z.boolean().optional(),
  retryAfterMs: z.number().finite().nonnegative().optional(),
  brokenGreenFeed: z.boolean().optional(),
});

export type ExtractStreamError = z.infer<typeof extractStreamErrorSchema>;

// ============================================================================
// 2. GET /api/catalog/movies  y  3. GET /api/catalog/series
//    (server/routes/catalog/moviesAndBingetrixHandler.ts, seriesCatalogHandler.ts)
// ============================================================================

/** Query params comunes de catálogos (`/api/catalog/movies` y `/series`). */
export const catalogListQuerySchema = z.object({
  /** Texto de búsqueda libre. */
  query: z.string().trim().max(200).optional(),
  /** Filtro de proveedor (`all` por defecto en el handler). */
  provider: z.string().trim().max(48).optional(),
  /** Categoría TMDB (`trending` por defecto). */
  category: z.string().trim().max(48).optional(),
  /** Orden (`popular`, `4k`, etc.; el handler normaliza a minúsculas). */
  sort: z.string().trim().max(32).optional(),
  /** Página (1..100 tras clamp del handler). */
  page: nonNegativeIntString.optional(),
  /** Idioma (solo series: `es`/`en`). */
  lang: z.string().trim().max(8).optional(),
  /** Fase de búsqueda progresiva. */
  phase: searchPhaseSchema.optional(),
});

export type CatalogListQuery = z.infer<typeof catalogListQuerySchema>;

/**
 * Item de catálogo (`CatalogMovie` de `src/typesMediaAndSports.ts`).
 * Campos opcionales solo donde el tipo real lo es; posters pueden ser rutas
 * relativas (`/icon.svg`) o de TMDB.
 */
export const catalogItemSchema = z.object({
  id: z.string().min(1),
  tmdbId: z.number().int().positive().optional().nullable(),
  imdbId: z.string().optional().nullable(),
  mediaType: mediaTypeSchema.optional(),
  seasonNumber: z.number().int().positive().optional(),
  episodeNumber: z.number().int().positive().optional(),
  title: z.string().min(1),
  originalTitle: z.string().optional(),
  altTitle: z.string().optional().nullable(),
  alternativeTitles: z.array(z.string()).optional(),
  year: z.string(),
  releaseDate: z.string().optional().nullable(),
  rating: z.string().optional(),
  overview: z.string().optional(),
  poster: z.string().optional(),
  backdrop: z.string().optional(),
  movidyUrl: z.string().optional(),
  gnulaUrl: z.string().optional(),
  seriesMetroUrl: z.string().optional(),
  vestUrl: z.string().optional(),
  bingetrixUrl: z.string().optional(),
  directPlaybackUrl: z.string().optional(),
  languages: z.array(z.string()).optional(),
  platform: z.string().optional(),
  is4k: z.boolean().optional(),
  quality: z.string().optional(),
  popularity: z.number().optional(),
  voteCount: z.number().optional(),
  seasonsCount: z.number().int().nonnegative().optional(),
  genres: z.array(z.string()).optional(),
  availabilityStatus: z.string().optional(),
  playableSources: z.array(z.string()).optional(),
  catalogSources: z.array(z.string()).optional(),
  addedAt: z.number().finite().optional(),
});

export type CatalogItem = z.infer<typeof catalogItemSchema>;

/** Respuesta de `/api/catalog/movies`. */
export const catalogMoviesResponseSchema = z.object({
  success: z.boolean(),
  movies: z.array(catalogItemSchema),
  hasMore: z.boolean().optional(),
  page: z.number().int().positive().optional(),
  /** Presente en la rama de búsqueda universal (page 1). */
  complete: z.boolean().optional(),
  degradedSources: z.array(z.string()).optional(),
});

export type CatalogMoviesResponse = z.infer<typeof catalogMoviesResponseSchema>;

/** Respuesta de `/api/catalog/series`. */
export const catalogSeriesResponseSchema = z.object({
  success: z.boolean(),
  series: z.array(catalogItemSchema),
  hasMore: z.boolean().optional(),
  page: z.number().int().positive().optional(),
  complete: z.boolean().optional(),
  degradedSources: z.array(z.string()).optional(),
});

export type CatalogSeriesResponse = z.infer<typeof catalogSeriesResponseSchema>;

// ============================================================================
// 4. GET /api/catalog/tv/:tmdbId
//    (server/routes/catalog/tvDetailsHandler.ts:378)
// ============================================================================

/** Params y query de detalles de serie TMDB. */
export const tvDetailsParamsSchema = z.object({
  /** ID TMDB; el handler acepta `^[1-9]\d{0,9}$` o `'0'` (fallback por título). */
  tmdbId: z.string().regex(/^([1-9]\d{0,9}|0)$/),
});

export const tvDetailsQuerySchema = z.object({
  season: nonNegativeIntString.optional(),
  lang: z.string().trim().max(8).optional(),
  force: flag01.optional(),
  forceSpanish: flag01.optional(),
  title: z.string().trim().max(240).optional(),
  origTitle: z.string().trim().max(240).optional(),
  year: z.string().regex(/^(?:19|20)\d{2}$/).optional(),
  gnulaUrl: z.string().trim().min(1).max(4000).optional(),
  movidyUrl: z.string().trim().min(1).max(4000).optional(),
});

export type TvDetailsParams = z.infer<typeof tvDetailsParamsSchema>;
export type TvDetailsQuery = z.infer<typeof tvDetailsQuerySchema>;

/** Episodio dentro de la jerarquía de serie. */
export const tvEpisodeSchema = z
  .object({
    id: z.string().optional(),
    episodeNumber: z.number().int().positive().optional(),
    seasonNumber: z.number().int().positive().optional(),
    title: z.string().optional(),
    overview: z.string().optional(),
    still: z.string().optional(),
    airDate: z.string().optional(),
    runtime: z.number().finite().nonnegative().optional(),
  })
  .passthrough();

export type TvEpisode = z.infer<typeof tvEpisodeSchema>;

/**
 * Payload de detalles de serie. Estructura laxa a propósito: existe una rama
 * `resolveSeriesDetailsWithoutTmdb` que devuelve shapes parcialmente
 * distintos; el contrato fija los campos comunes y tolera el resto.
 */
export const tvDetailsPayloadSchema = z
  .object({
    tmdbId: z.number().int().nonnegative().optional(),
    title: z.string().optional(),
    originalTitle: z.string().optional(),
    year: z.string().optional(),
    overview: z.string().optional(),
    poster: z.string().optional(),
    backdrop: z.string().optional(),
    seasons: z.array(z.unknown()).optional(),
    episodes: z.array(tvEpisodeSchema).optional(),
    episodeLoadFailed: z.boolean().optional(),
  })
  .passthrough();

export type TvDetailsPayload = z.infer<typeof tvDetailsPayloadSchema>;

/** Respuesta de `/api/catalog/tv/:tmdbId` (200; los errores van 400/404 `{ success:false }`). */
export const tvDetailsResponseSchema = z.object({
  success: z.boolean(),
  details: tvDetailsPayloadSchema.optional(),
  error: z.string().optional(),
});

export type TvDetailsResponse = z.infer<typeof tvDetailsResponseSchema>;

// ============================================================================
// 5. GET /api/health  (también /health, /healthz, /_ah/health)
//    (server/routes/health.ts:178)
// ============================================================================

/**
 * Respuesta de health/readiness. `.passthrough()` en sub-objetos porque
 * `runtimeMetrics`/`mediaPlane` evolucionan con release frecuenciales.
 */
export const healthResponseSchema = z
  .object({
    ok: z.literal(true),
    appName: z.string(),
    service: z.string(),
    version: z.string(),
    tag: z.string(),
    channel: z.string(),
    uptimeSec: z.number().finite().nonnegative(),
    rooms: z.number().int().nonnegative(),
    clients: z.number().int().nonnegative(),
    eventLoopP95Ms: z.number().finite().nonnegative(),
    storageDriver: z.string(),
    postgres: z
      .object({
        configured: z.boolean(),
        ready: z.boolean(),
        latencyMs: z.number().finite().nullable().optional(),
      })
      .passthrough(),
    redis: z
      .object({
        configured: z.boolean(),
        ready: z.boolean(),
        mode: z.string(),
        latencyMs: z.number().finite().nullable().optional(),
      })
      .passthrough(),
    worker: z
      .object({
        mode: z.enum(['worker-thread', 'in-process']).optional(),
        healthy: z.boolean().optional(),
        sweepsCompleted: z.number().int().nonnegative().optional(),
      })
      .passthrough(),
    workerPlane: z.string(),
    synthetic: z.unknown().optional(),
    sse: z
      .object({
        publicSseClients: z.number().int().nonnegative().optional(),
        adminSseClients: z.number().int().nonnegative().optional(),
      })
      .passthrough()
      .optional(),
    mediaPlane: z.unknown().optional(),
    microservices: z
      .array(
        z
          .object({
            id: z.string(),
            status: z.enum(['healthy', 'degraded', 'open-circuit']),
            avgLatencyMs: z.number().finite().nonnegative(),
            requestsTotal: z.number().int().nonnegative(),
          })
          .passthrough()
      )
      .optional(),
    channelHealth: z.unknown().optional(),
    ts: z.number().finite().positive(),
  })
  .passthrough();

export type HealthResponse = z.infer<typeof healthResponseSchema>;

/** Respuesta de `GET /api/metrics/qoe/summary`. */
export const qoeSummaryResponseSchema = z
  .object({
    count: z.number().int().nonnegative(),
    p50StartupMs: z.number().finite().nonnegative(),
    p95StartupMs: z.number().finite().nonnegative(),
    avgRebuffers: z.number().finite().nonnegative(),
  })
  .passthrough();

export type QoeSummaryResponse = z.infer<typeof qoeSummaryResponseSchema>;

// ============================================================================
// 6. POST /api/metrics/qoe
//    (server/routes/health.ts:606; espeja qoeBodySchema del servidor)
// ============================================================================

/**
 * Body de telemetría QoE. Espeja `qoeBodySchema` de `server/routes/health.ts`
 * (mismos límites) para que cliente y servidor validen igual.
 */
export const qoeRequestBodySchema = z.object({
  vertical: z.enum(['tv', 'cine']).optional(),
  platform: z.enum(['web', 'android-mobile', 'android-tv', 'smart-tv']).optional(),
  startupMs: z.number().finite().min(0).max(60_000),
  rebufferCount: z.number().finite().min(0).max(100).optional(),
  rebufferMs: z.number().finite().min(0).max(600_000).optional(),
  resolution: z.string().max(24).optional(),
  stallFailoverUsed: z.boolean().optional(),
  sourceUrl: z.string().max(600).optional(),
  requestId: z.string().max(64).optional(),
  failed: z.boolean().optional(),
});

export type QoeRequestBody = z.infer<typeof qoeRequestBodySchema>;

/** Respuesta 200 de `POST /api/metrics/qoe`. */
export const qoeResponseSchema = z.object({
  success: z.literal(true),
  requestId: z.string().optional(),
});

export type QoeResponse = z.infer<typeof qoeResponseSchema>;

// ============================================================================
// 7. POST /api/ai/request-movie  y  GET /api/ai/request-movie/:jobId
//    (server.ts:470-497; job = AiMovieRequestJob de aiMovieSearchHelpers.ts)
// ============================================================================

/**
 * Body de `/api/ai/request-movie`. `query` mínimo 2 chars (el handler responde
 * 400 con menos); `mediaType` inválido cae a `all`, aquí se modela estricto.
 */
export const aiMovieRequestBodySchema = z.object({
  query: z.string().trim().min(2).max(180),
  mediaType: z.enum(['movie', 'tv', 'all']).optional(),
  lang: z.string().trim().min(2).max(5).optional(),
});

export type AiMovieRequestBody = z.infer<typeof aiMovieRequestBodySchema>;

/** Estados del job de búsqueda IA (idénticos a `AiMovieJobStatus`). */
export const aiMovieJobStatusSchema = z.enum([
  'checking_catalog',
  'searching_ai',
  'verifying_sources',
  'found',
  'not_found',
  'error',
]);

export type AiMovieJobStatus = z.infer<typeof aiMovieJobStatusSchema>;

/** Job devuelto por POST (202) y polling GET. */
export const aiMovieJobSchema = z
  .object({
    jobId: z.string().min(1).max(32),
    query: z.string(),
    lang: z.string(),
    status: aiMovieJobStatusSchema,
    progressLabel: z.string(),
    steps: z.array(z.string()),
    inCatalogAlready: z.boolean(),
    streamReady: z.boolean(),
    sourcesFound: z.array(z.string()),
    item: catalogItemSchema.nullable(),
    aiNote: z.string().optional(),
    error: z.string().optional(),
    createdAt: z.number().finite().positive(),
    updatedAt: z.number().finite().positive(),
  })
  .passthrough();

export type AiMovieJob = z.infer<typeof aiMovieJobSchema>;

/** Respuesta 202 de POST y 200 de GET `/api/ai/request-movie`. */
export const aiMovieJobResponseSchema = z.object({
  success: z.literal(true),
  job: aiMovieJobSchema,
});

export type AiMovieJobResponse = z.infer<typeof aiMovieJobResponseSchema>;

/** Respuesta 404/400 de `/api/ai/request-movie`. */
export const aiMovieJobErrorResponseSchema = z.object({
  success: z.literal(false),
  error: z.string(),
});

export type AiMovieJobErrorResponse = z.infer<typeof aiMovieJobErrorResponseSchema>;

// ============================================================================
// Helpers de parseo seguros
// ============================================================================

type ParseResult<T> =
  | { success: true; data: T; error?: undefined }
  | { success: false; data?: undefined; error: z.ZodError };

/**
 * Parseo seguro genérico: envuelve `schema.safeParse` devolviendo un discriminated
 * union (`success: true | false`) sin lanzar excepciones. Úsalo en handlers o
 * clientes para validar payloads desconocidos sin `try/catch`.
 *
 * @example
 * const r = safeParse(qoeRequestBodySchema, req.body);
 * if (!r.success) return res.status(400).json({ success: false, error: 'invalid' });
 */
export function safeParse<T>(
  schema: z.ZodType<T>,
  data: unknown
): ParseResult<T> {
  const result = schema.safeParse(data);
  if (result.success) {
    return { success: true, data: result.data };
  }
  return { success: false, error: result.error };
}

/**
 * Variante que lanza `ZodError` si el payload es inválido. Úsala solo donde el
 * fallo debe interrumpir el flujo (tests, arranque, seeds).
 */
export function parseOrThrow<T>(schema: z.ZodType<T>, data: unknown): T {
  return schema.parse(data);
}

/**
 * Extrae un mensaje legible (en español) del `ZodError`, apto para responder
 * 400 al cliente sin exponer paths internos.
 */
export function formatZodError(error: z.ZodError, fallback = 'Payload inválido.'): string {
  const issue = error.issues?.[0];
  if (!issue) return fallback;
  const path = issue.path.length ? issue.path.join('.') : '';
  return path ? `${path}: ${issue.message}` : issue.message || fallback;
}
