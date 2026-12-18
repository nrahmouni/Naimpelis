import { indexedCatalogCache } from '../../services/catalogRefreshHelpers/catalogIndexAndScoring.ts';
import { searchIndexedCatalog } from '../../services/catalogRefreshService.ts';
import { isPostgresReady, pgQuery } from '../../db/postgresClient.ts';
import {
  fetchGnulaPageMetadata,
  GNULA_MIRRORS,
  verifyGnulaMetaMatch,
} from '../../extractors/gnulaHelpers/gnulaMirrorsAndParser.ts';
import { findGnulaHdUrlByTitle } from '../../extractors/gnulaHdExtractor.ts';
import { fetchMovidyPageMetadata, findMovidyUrlByTitle } from '../../extractors/bingetrixMovidy.ts';

type Seed = {
  title: string;
  originalTitle: string;
  year: string;
  overview: string;
  poster: string;
  backdrop: string;
  gnulaUrl: string;
};

async function findSeed(id: string): Promise<Seed | undefined> {
  const entry = indexedCatalogCache.get('tv:' + id);
  if (entry?.gnulaUrl) return { ...entry, gnulaUrl: entry.gnulaUrl };
  if (!isPostgresReady()) return;
  const result = await pgQuery<Seed>(
    `SELECT title, original_title AS "originalTitle", year::text, overview,
            poster_url AS poster, backdrop_url AS backdrop, metadata->>'gnulaUrl' AS "gnulaUrl"
       FROM series WHERE tmdb_id = $1 AND is_active AND merged_into_id IS NULL
         AND metadata->>'gnulaUrl' IS NOT NULL ORDER BY updated_at DESC LIMIT 1`,
    [Number(id)],
    'series_episode_seed'
  );
  return result?.rows[0];
}

function isAllowedGnulaUrl(rawUrl: string): string {
  const clean = String(rawUrl || '').trim();
  if (!clean) return '';
  try {
    const parsed = new URL(clean);
    if (!GNULA_MIRRORS.includes(parsed.origin) || parsed.username || parsed.password) return '';
    return parsed.href;
  } catch {
    return '';
  }
}

function isAllowedMovidyUrl(rawUrl: string): string {
  const clean = String(rawUrl || '').trim();
  if (!clean) return '';
  try {
    const parsed = new URL(clean);
    if (!/movidy\./i.test(parsed.hostname) || parsed.username || parsed.password) return '';
    return parsed.href;
  } catch {
    return '';
  }
}

function buildSeasonsAndEpisodesFromMap(
  episodeUrls: Record<string, string>,
  idPrefix: string,
  requestedSeason: number,
  en: boolean
) {
  const numbers = new Map<number, number[]>();
  for (const key of Object.keys(episodeUrls)) {
    const match = /^(\d{1,3})x([1-9]\d{0,4})$/.exec(key);
    if (!match) continue;
    const n = Number(match[1]);
    const list = numbers.get(n);
    if (list) {
      list.push(Number(match[2]));
    } else {
      numbers.set(n, [Number(match[2])]);
    }
  }
  if (!numbers.size) return null;
  const sortedSeasonNums = [...numbers.keys()].sort((a, b) => a - b);
  const activeSeason = numbers.has(requestedSeason) ? requestedSeason : sortedSeasonNums[0];
  const seasons = sortedSeasonNums.map((seasonNumber) => ({
    seasonNumber,
    name: (en ? 'Season ' : 'Temporada ') + seasonNumber,
    episodeCount: (numbers.get(seasonNumber) || []).length,
  }));
  const episodes = (numbers.get(activeSeason) || [])
    .sort((a, b) => a - b)
    .map((episodeNumber) => ({
      id: `ep-${idPrefix}-${activeSeason}-${episodeNumber}`,
      seasonNumber: activeSeason,
      episodeNumber,
      title: (en ? 'Episode ' : 'Capítulo ') + episodeNumber,
      overview: '',
      still: '',
    }));
  return { seasons, activeSeason, episodes };
}

// Only server-indexed references. A series page is metadata, never a playback URL.
export async function indexedSeriesDetails(id: string, season: number, en: boolean) {
  const seed = await findSeed(id);
  const safeGnula = isAllowedGnulaUrl(seed?.gnulaUrl || '');
  if (!seed || !safeGnula) return null;
  const meta = await fetchGnulaPageMetadata(safeGnula);
  if (
    !meta?.isTvShow ||
    !verifyGnulaMetaMatch(meta, {
      titleHints: [seed.title, seed.originalTitle].filter(Boolean),
      expectedMediaType: 'tv',
      expectedYear: seed.year,
    }).ok
  ) {
    return null;
  }

  const built = buildSeasonsAndEpisodesFromMap(meta.episodeUrls, id, season, en);
  if (!built) return null;
  return {
    tmdbId: Number(id),
    title: seed.title,
    originalTitle: seed.originalTitle || meta.origTitle || seed.title,
    year: seed.year || meta.year,
    overview: seed.overview || meta.overview,
    poster: seed.poster || '',
    backdrop: seed.backdrop || '',
    rating: meta.rating || '',
    seasons: built.seasons,
    activeSeason: built.activeSeason,
    episodes: built.episodes,
    gnulaUrl: safeGnula,
  };
}

export async function resolveSeriesDetailsWithoutTmdb(opts: {
  tmdbId?: number;
  title?: string;
  originalTitle?: string;
  year?: string;
  gnulaUrl?: string;
  movidyUrl?: string;
  season: number;
  en: boolean;
}) {
  const cleanTitle = String(opts.title || '').trim();
  const cleanOrig = String(opts.originalTitle || '').trim();
  const cleanYear = /^(?:19|20)\d{2}$/.test(String(opts.year || '').trim())
    ? String(opts.year || '').trim()
    : '';
  let safeGnula = isAllowedGnulaUrl(opts.gnulaUrl || '');
  let safeMovidy = isAllowedMovidyUrl(opts.movidyUrl || '');
  let seedPoster = '';
  let seedBackdrop = '';
  let seedOverview = '';
  let resolvedTmdbId = typeof opts.tmdbId === 'number' && opts.tmdbId > 0 ? opts.tmdbId : 0;

  if ((!safeGnula || !safeMovidy) && cleanTitle.length >= 2) {
    const idxHits = searchIndexedCatalog(cleanTitle, { mediaType: 'tv', limit: 8 });
    const normTarget = cleanTitle
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, ' ')
      .trim();
    const matchedIdx = idxHits.find((entry) => {
      const entryNorm = String(entry.title || '')
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[^a-z0-9]+/g, ' ')
        .trim();
      return entryNorm === normTarget || (safeMovidy && entry.movidyUrl === safeMovidy) || (safeGnula && entry.gnulaUrl === safeGnula);
    });
    if (matchedIdx) {
      if (!safeGnula && matchedIdx.gnulaUrl) safeGnula = isAllowedGnulaUrl(matchedIdx.gnulaUrl);
      if (!safeMovidy && matchedIdx.movidyUrl) safeMovidy = isAllowedMovidyUrl(matchedIdx.movidyUrl);
      if (!resolvedTmdbId && matchedIdx.tmdbId && matchedIdx.tmdbId > 0) resolvedTmdbId = matchedIdx.tmdbId;
      seedPoster = matchedIdx.poster || '';
      seedBackdrop = matchedIdx.backdrop || '';
      seedOverview = matchedIdx.overview || '';
    }
  }

  const hints = [cleanTitle, cleanOrig].filter(Boolean);
  if (!safeGnula && hints.length > 0) {
    const foundGnula = await findGnulaHdUrlByTitle(hints, cleanYear || undefined, {
      titleHints: hints,
      expectedMediaType: 'tv',
    }).catch(() => '');
    safeGnula = isAllowedGnulaUrl(foundGnula || '');
  }
  if (!safeMovidy && cleanTitle) {
    const foundMovidy = await findMovidyUrlByTitle(cleanTitle, cleanYear || undefined, {
      titleHints: hints,
      expectedMediaType: 'tv',
    }).catch(() => '');
    safeMovidy = isAllowedMovidyUrl(foundMovidy || '');
  }

  const [gnulaMeta, movidyMeta] = await Promise.all([
    safeGnula ? fetchGnulaPageMetadata(safeGnula).catch(() => null) : Promise.resolve(null),
    safeMovidy ? fetchMovidyPageMetadata(safeMovidy).catch(() => null) : Promise.resolve(null),
  ]);

  const slugId = (cleanTitle || gnulaMeta?.cleanTitle || movidyMeta?.cleanTitle || 'series')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40) || 'series';
  const idPrefix = resolvedTmdbId > 0 ? String(resolvedTmdbId) : slugId;

  const fromGnula = gnulaMeta?.episodeUrls
    ? buildSeasonsAndEpisodesFromMap(gnulaMeta.episodeUrls, idPrefix, opts.season, opts.en)
    : null;

  const fallbackSeason = Math.max(1, opts.season || 1);
  const seasons = fromGnula?.seasons || [
    {
      seasonNumber: fallbackSeason,
      name: (opts.en ? 'Season ' : 'Temporada ') + fallbackSeason,
      episodeCount: 10,
    },
  ];
  const activeSeason = fromGnula?.activeSeason || fallbackSeason;
  const episodes = fromGnula?.episodes ||
    Array.from({ length: 10 }, (_, idx) => {
      const episodeNumber = idx + 1;
      return {
        id: `ep-${idPrefix}-${activeSeason}-${episodeNumber}`,
        seasonNumber: activeSeason,
        episodeNumber,
        title: (opts.en ? 'Episode ' : 'Capítulo ') + episodeNumber,
        overview: '',
        still: '',
      };
    });

  if (!gnulaMeta && !movidyMeta && !cleanTitle) return null;

  const proxyImg = (raw?: string) => {
    const u = String(raw || '').trim();
    if (!u) return '';
    return u.startsWith('/api/img-proxy') ? u : `/api/img-proxy?url=${encodeURIComponent(u)}`;
  };

  return {
    tmdbId: resolvedTmdbId,
    title: cleanTitle || gnulaMeta?.cleanTitle || movidyMeta?.cleanTitle || 'Serie',
    originalTitle:
      cleanOrig ||
      gnulaMeta?.origTitle ||
      gnulaMeta?.cleanTitle ||
      movidyMeta?.cleanTitle ||
      cleanTitle ||
      '',
    year: cleanYear || gnulaMeta?.year || movidyMeta?.year || 'TV',
    rating: gnulaMeta?.rating || '',
    overview: seedOverview || movidyMeta?.overview || gnulaMeta?.overview || '',
    poster: seedPoster || proxyImg(gnulaMeta?.poster),
    backdrop: seedBackdrop || proxyImg(gnulaMeta?.backdrop || gnulaMeta?.poster),
    seasons,
    activeSeason,
    episodes,
    ...(safeGnula ? { gnulaUrl: safeGnula } : {}),
    ...(safeMovidy ? { movidyUrl: safeMovidy } : {}),
  };
}
