/**
 * @module server/services/verifiedCatalogService
 * @description Passive & background verification of playable movies/series in PostgreSQL (`metadata.verifiedPlayable`)
 * + automatic HD release alert fulfillment when a theatrical-only movie gets its first verified stream.
 */
import { pgQuery } from '../db/postgresClient.ts';
import { logger } from '../utils/logger.ts';

export interface RecordVerifiedPlayableInput {
  mediaType: 'movie' | 'tv';
  tmdbId: number;
  lang: string;
  mode?: string;
  quality?: string;
}

const recentVerifiedCache = new Map<string, number>();
const VERIFY_DEDUPE_MS = 15 * 60 * 1000;
let alertFulfillmentCallback: ((tmdbId: number, lang: string) => Promise<void>) | null = null;

export function registerReleaseAlertFulfillmentHook(
  cb: (tmdbId: number, lang: string) => Promise<void>
): void {
  alertFulfillmentCallback = cb;
}

export function recordVerifiedPlayableMedia(input: RecordVerifiedPlayableInput): void {
  const tmdbId = Number(input.tmdbId);
  if (!Number.isFinite(tmdbId) || tmdbId <= 0) return;
  const normalizedLang = String(input.lang || 'ES').trim().toUpperCase().slice(0, 8) || 'ES';
  const key = `${input.mediaType}:${tmdbId}:${normalizedLang}`;
  const now = Date.now();
  const prevAt = recentVerifiedCache.get(key) || 0;
  if (now - prevAt < VERIFY_DEDUPE_MS) return;
  if (recentVerifiedCache.size >= 1000) recentVerifiedCache.clear();
  recentVerifiedCache.set(key, now);

  const table = input.mediaType === 'tv' ? 'series' : 'movies';
  const patch = {
    verifiedPlayable: {
      lastLang: normalizedLang,
      lastMode: input.mode || 'hls',
      lastQuality: input.quality || '1080p',
      verifiedAt: now,
    },
  };

  void pgQuery(
    `UPDATE ${table}
     SET metadata = COALESCE(metadata, '{}'::jsonb) || $2::jsonb,
         is_active = true,
         updated_at = $3
     WHERE tmdb_id = $1`,
    [tmdbId, JSON.stringify(patch), now],
    'verified_catalog_stamp'
  ).catch((err) => {
    logger.debug({ err, tmdbId, table }, 'verified_catalog_stamp_skipped');
  });

  if (input.mediaType === 'movie' && (normalizedLang === 'ES' || normalizedLang === 'LAT') && alertFulfillmentCallback) {
    void alertFulfillmentCallback(tmdbId, normalizedLang).catch(() => {});
  }
}
