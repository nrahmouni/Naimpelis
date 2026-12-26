import { detectVodAudioFromMarkup } from './httpHelperParts/vodAudioMarkup.ts';
import { detectVodAudioLanguage, getVodAudioLabel, type VodAudioLanguage } from '../../shared/vodAudioLanguage.ts';
import { LruTtlCache } from '../utils/lruCache.ts';
import {
  areTitlesStrictlyEqual,
  CHROME_UA,
  decodeBasicHtmlEntities,
  fetchTextWithCurlFallback,
  fetchTextWithStatusAndCurlFallback,
  normalizeTitleForMatch,
  type TrackRecord,
} from './httpHelpers.ts';
import {
  isLearnedEntityInCooldown,
  recordSignalOutcome,
} from '../services/signalLearningEngine.ts';

const seriesMetroTrackCache = new LruTtlCache<string, TrackRecord[]>(300, 30 * 60 * 1000);
const seriesMetroSlugCache = new LruTtlCache<string, string | null>(200, 60 * 60 * 1000);
const archiveMetaCache = new LruTtlCache<string, ArchiveFileEntry[]>(100, 6 * 60 * 60 * 1000);

interface ArchiveFileEntry {
  name: string;
  format?: string;
}

const LQSA_ARCHIVE_SEASON_ITEMS: Record<number, string[]> = {
  1: ['spanish-neighborhood-sitcom-s01-remaster', 'lqsa_20260416'],
  2: ['spanish-neighborhood-sitcom-s02-remaster'],
  3: ['spanish-neighborhood-sitcom-s03-remaster'],
  4: ['spanish-neighborhood-sitcom-s04-remaster'],
  5: ['spanish-neighborhood-sitcom-s05-remaster_202611'],
  11: ['temporada-11-LQSA'],
};

export const SERIES_METRO_MIRRORS = [
  'https://www3.seriesmetro.net',
  'https://www2.seriesmetro.net',
  'https://seriesmetro.net',
  'https://magistv24.com',
];

interface SeriesMetroMirrorCooldown {
  fails: number;
  until: number;
}

const SERIES_METRO_MIRROR_COOLDOWN_MS = 3 * 60 * 1000;
const SERIES_METRO_MIRROR_COOLDOWN_MAX = 12;
const seriesMetroMirrorCooldownMap = new Map<string, SeriesMetroMirrorCooldown>();

export function resetSeriesMetroCaches(): void {
  seriesMetroTrackCache.clear();
  seriesMetroSlugCache.clear();
  seriesMetroMirrorCooldownMap.clear();
}

function isSeriesMetroMirrorCoolingDown(origin: string): boolean {
  if (isLearnedEntityInCooldown('vod', 'vod_mirror', `seriesmetro:${origin}`)) {
    return true;
  }
  const st = seriesMetroMirrorCooldownMap.get(origin);
  if (!st) return false;
  if (st.until <= Date.now()) {
    if (st.until > 0) seriesMetroMirrorCooldownMap.delete(origin);
    return false;
  }
  return true;
}

function recordSeriesMetroMirrorOutcome(
  origin: string,
  ok: boolean,
  latencyMs?: number,
  httpStatus?: number | null,
  errorMessage?: string,
  htmlSnippet?: string
): void {
  recordSignalOutcome({
    domain: 'vod',
    entityType: 'vod_mirror',
    entityKey: `seriesmetro:${origin}`,
    ok,
    latencyMs,
    httpStatus,
    errorMessage,
    htmlSnippet,
    source: 'runtime',
  });
  if (ok) {
    seriesMetroMirrorCooldownMap.delete(origin);
    return;
  }
  const prev = seriesMetroMirrorCooldownMap.get(origin);
  const fails = (prev?.fails || 0) + 1;
  const isChallenge = httpStatus === 403 || errorMessage === 'waf_cloudflare_challenge';
  if (seriesMetroMirrorCooldownMap.size >= SERIES_METRO_MIRROR_COOLDOWN_MAX && !prev) {
    const oldest = seriesMetroMirrorCooldownMap.keys().next().value;
    if (oldest) seriesMetroMirrorCooldownMap.delete(oldest);
  }
  seriesMetroMirrorCooldownMap.set(origin, {
    fails,
    until: isChallenge || fails >= 2 ? Date.now() + SERIES_METRO_MIRROR_COOLDOWN_MS : 0,
  });
}

const SLUG_STOPWORDS = new Set(['el', 'la', 'los', 'las', 'de', 'del', 'y', 'en', 'the', 'of', 'and', 'a']);

export function doesSeriesMetroSlugMatchHints(slugWords: string, cleanHints: string[]): boolean {
  if (areTitlesStrictlyEqual(slugWords, cleanHints)) return true;
  const slugTokens = normalizeTitleForMatch(slugWords)
    .split(' ')
    .filter((w) => w.length >= 2 && !SLUG_STOPWORDS.has(w));
  if (slugTokens.length === 0) return false;

  for (const hint of cleanHints) {
    const hintTokens = normalizeTitleForMatch(hint)
      .split(' ')
      .filter((w) => w.length >= 2 && !SLUG_STOPWORDS.has(w));
    if (hintTokens.length < 2) continue;
    const slugSet = new Set(slugTokens);
    const shared = hintTokens.filter((t) => slugSet.has(t)).length;
    const minLen = Math.min(slugTokens.length, hintTokens.length);
    const maxLen = Math.max(slugTokens.length, hintTokens.length);
    if (shared >= 2 && shared / minLen >= 0.8 && shared / maxLen >= 0.65) {
      return true;
    }
  }
  return false;
}

function toKebabSlug(title: string): string {
  return normalizeTitleForMatch(String(title || '').replace(/\s*\([^)]*\)/g, ''))
    .replace(/\s+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function classifyEmbedResolver(embedUrl: string): TrackRecord['resolverType'] {
  const low = embedUrl.toLowerCase();
  if (
    /fastream\.|vidhide|smoothpre|earnvids|filelions|byse|vidaraa?\.|streamwish|hglink|hlswish|wishembed/i.test(
      low
    )
  ) {
    return 'vidhide_hls';
  }
  if (/voe\./i.test(low)) return 'embed_sniff';
  return 'web_embed';
}

const DIRECT_VIDEO_HOST_RE =
  /fastream\.|vidhide|smoothpre|earnvids|filelions|byse|bysevepoin|vidaraa?\.|streamwish|hglink|hlswish|wishembed|voe\./i;

export function parseSeriesMetroEpisodeOptions(
  epHtml: string
): Array<{ optionIndex: number; trembedUrl: string; lang: VodAudioLanguage | 'OTHER'; langLabel: string }> {
  if (!epHtml) return [];
  const results: Array<{
    optionIndex: number;
    trembedUrl: string;
    lang: VodAudioLanguage | 'OTHER';
    langLabel: string;
  }> = [];

  const optionLanguages = new Map<string, VodAudioLanguage>();
  const navs = epHtml.matchAll(/<ul[^>]*class=["'][^"']*(?:aa-tbs-video|TPlayerNv)[^"']*["'][^>]*>([\s\S]*?)<\/ul>/gi);
  for (const [, nav] of navs) {
    for (const [, attrs, rawId, content] of nav.matchAll(/<(?:a|li)\b([^>]*?(?:href|data-tplayernv)=["']#?([^"']+)["'][^>]*)>([\s\S]*?)<\/(?:a|li)>/gi)) {
      const language = detectVodAudioFromMarkup(attrs, content);
      if (language) optionLanguages.set(rawId.trim().toLowerCase(), language);
    }
  }

  const panelRe =
    /<div([^>]*id=["']((?:options-|Opt)(\d+))["'][^>]*)>(?:(?!<div[^>]*id=["'](?:options-|Opt)\d+["'])[\s\S]){0,600}?<iframe[^>]+(?:data-litespeed-src|data-lazy-src|data-src|src)=["']([^"']+)["']/gi;
  let pm: RegExpExecArray | null;
  while ((pm = panelRe.exec(epHtml)) !== null) {
    const optId = pm[2].toLowerCase();
    const optIdx = parseInt(pm[3], 10) || 0;
    const rawEmbed = decodeBasicHtmlEntities(pm[4]).trim();
    if (!rawEmbed || (!rawEmbed.includes('trembed=') && !DIRECT_VIDEO_HOST_RE.test(rawEmbed))) {
      continue;
    }
    const audioLang = optionLanguages.get(optId) || detectVodAudioFromMarkup(pm[1], '') || 'OTHER';
    if (!results.some((r) => r.trembedUrl === rawEmbed)) {
      results.push({
        optionIndex: optIdx,
        trembedUrl: rawEmbed,
        lang: audioLang,
        langLabel: getVodAudioLabel(audioLang),
      });
    }
  }

  if (results.length === 0) {
    const fallbackRe = /(https?:\/\/[^"'\s]+\/\?trembed=\d+[^"'\s]+)/gi;
    let fm: RegExpExecArray | null;
    let idx = 0;
    while ((fm = fallbackRe.exec(epHtml)) !== null) {
      const url = decodeBasicHtmlEntities(fm[1]).trim();
      if (!results.some((r) => r.trembedUrl === url)) {
        results.push({
          optionIndex: idx++,
          trembedUrl: url,
          lang: 'OTHER',
          langLabel: getVodAudioLabel('OTHER'),
        });
      }
    }
  }

  if (results.length === 0) {
    const directIframeRe = /<iframe[^>]+(?:data-litespeed-src|data-lazy-src|data-src|src)=["'](https?:\/\/[^"']+)["']/gi;
    let dm: RegExpExecArray | null;
    let idx = 0;
    while ((dm = directIframeRe.exec(epHtml)) !== null && results.length < 6) {
      const url = decodeBasicHtmlEntities(dm[1]).trim();
      if (!DIRECT_VIDEO_HOST_RE.test(url) || results.some((r) => r.trembedUrl === url)) continue;
      results.push({
        optionIndex: idx++,
        trembedUrl: url,
        lang: 'OTHER',
        langLabel: getVodAudioLabel('OTHER'),
      });
    }
  }

  return results;
}

import { unpackVidhideToHls } from './vidhideHelpers/directHostUnpackers.ts';

function resolveSeriesMetroHostTag(embedUrl: string): string {
  const low = embedUrl.toLowerCase();
  if (/fastream/i.test(low)) return 'Fastream';
  if (/byse|bysevepoin/i.test(low)) return 'Byse';
  if (/vidaraa?\./i.test(low)) return 'Vidara';
  if (/vidhide|smoothpre|earnvids|morencius/i.test(low)) return 'VidHide';
  if (/filelions/i.test(low)) return 'FileLions';
  if (/streamwish|hglink|hlswish|wishembed/i.test(low)) return 'StreamWish';
  if (/voe\./i.test(low)) return 'VOE';
  return 'HLS';
}

async function fetchSeriesMetroEpisodePage(
  origin: string,
  slug: string,
  season: number,
  episode: number
): Promise<{ epUrl: string; epHtml: string; slug: string } | null> {
  const epPad = String(episode).padStart(2, '0');
  const candidateUrls = Array.from(
    new Set([
      `${origin}/capitulo/${slug}-temporada-${season}-capitulo-${episode}/`,
      `${origin}/episodios/${slug}-${season}x${episode}/`,
      `${origin}/episodios/${slug}-${season}x${epPad}/`,
    ])
  );

  for (const epUrl of candidateUrls) {
    const started = Date.now();
    const { text: epHtml, status } = await fetchTextWithStatusAndCurlFallback(
      epUrl,
      {
        'User-Agent': CHROME_UA,
        Origin: origin,
        Referer: `${origin}/serie/${slug}/`,
        Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
        'Accept-Language': 'es-ES,es;q=0.9,en;q=0.8',
      },
      3600
    ).catch(() => ({ text: '', status: 0 }));
    const latencyMs = Date.now() - started;

    if (status === 404 || status === 410 || /Page not found|Página no encontrada/i.test(epHtml.slice(0, 1200))) {
      recordSeriesMetroMirrorOutcome(origin, true, latencyMs, 404);
      continue;
    }
    if (status === 403 || /Just a moment|cf-mitigated|challenges\.cloudflare\.com|Attention Required/i.test(epHtml.slice(0, 1200))) {
      recordSeriesMetroMirrorOutcome(origin, false, latencyMs, status || 403, 'waf_cloudflare_challenge', epHtml);
      return null;
    }

    if (
      epHtml &&
      (/trembed=|aa-tbs-video/i.test(epHtml) || DIRECT_VIDEO_HOST_RE.test(epHtml))
    ) {
      recordSeriesMetroMirrorOutcome(origin, true, latencyMs, status || 200);
      return { epUrl, epHtml, slug };
    }
  }
  return null;
}

async function resolveSeriesMetroEpisodeForMirror(
  origin: string,
  titleHints: string[],
  season: number,
  episode: number,
  forcedSlug?: string
): Promise<{ epUrl: string; epHtml: string; slug: string } | null> {
  if (!forcedSlug && isSeriesMetroMirrorCoolingDown(origin)) {
    return null;
  }
  if (forcedSlug) {
    return fetchSeriesMetroEpisodePage(origin, forcedSlug, season, episode);
  }

  const slugCacheKey = `${origin}|${normalizeTitleForMatch(titleHints[0] || '')}|${normalizeTitleForMatch(
    titleHints[1] || ''
  )}`;
  const cachedSlug = seriesMetroSlugCache.get(slugCacheKey);
  if (cachedSlug) {
    const hit = await fetchSeriesMetroEpisodePage(origin, cachedSlug, season, episode);
    if (hit) return hit;
  }

  // Test direct episode URLs for ALL title hints concurrently, resolving as soon as the first valid episode page responds
  const directSlugs = Array.from(
    new Set(titleHints.map((t) => toKebabSlug(t)).filter((s) => s.length >= 2))
  ).slice(0, 3);

  try {
    const directMatch = await Promise.any(
      directSlugs.map(async (slug) => {
        const res = await fetchSeriesMetroEpisodePage(origin, slug, season, episode);
        if (!res) throw new Error('miss');
        return res;
      })
    );
    if (directMatch) {
      seriesMetroSlugCache.set(slugCacheKey, directMatch.slug);
      return directMatch;
    }
  } catch {
    // None of the direct slugs hit; fall through to search unless Cloudflare tripped cooldown
  }

  if (isSeriesMetroMirrorCoolingDown(origin)) {
    return null;
  }

  // Fallback: parallel search across top title hints and probe unique /serie/ slugs for this exact episode
  const searchTerms = Array.from(
    new Set(
      titleHints
        .map((h) => String(h || '').replace(/\s*\([^)]*\)/g, '').trim())
        .filter((s) => s.length >= 2)
    )
  ).slice(0, 3);

  const searchHtmls = await Promise.all(
    searchTerms.map((term) =>
      fetchTextWithCurlFallback(
        `${origin}/?s=${encodeURIComponent(term)}`,
        { 'User-Agent': CHROME_UA, Referer: `${origin}/` },
        3800
      ).catch(() => '')
    )
  );

  const candidateSlugs: string[] = [];
  for (const sHtml of searchHtmls) {
    if (!sHtml) continue;
    const re = /href="(?:https?:\/\/[^"]+)?\/serie\/([a-z0-9-]+)\/?"/gi;
    let m: RegExpExecArray | null;
    while ((m = re.exec(sHtml)) !== null) {
      const s = m[1];
      if (!s || directSlugs.includes(s) || candidateSlugs.includes(s)) continue;
      const slugWords = s.replace(/-\d+$/, '').replace(/-/g, ' ').trim();
      const cleanHints = titleHints
        .map((h) => String(h || '').replace(/\s*\([^)]*\)/g, '').trim())
        .filter((h) => h.length >= 2);
      const matchesHint = doesSeriesMetroSlugMatchHints(slugWords, cleanHints);
      if (matchesHint) {
        candidateSlugs.push(s);
      }
    }
  }

  if (candidateSlugs.length > 0) {
    const searchHits = await Promise.all(
      candidateSlugs.slice(0, 5).map((slug) => fetchSeriesMetroEpisodePage(origin, slug, season, episode))
    );
    const matched = searchHits.find(Boolean) || null;
    if (matched) {
      seriesMetroSlugCache.set(slugCacheKey, matched.slug);
      return matched;
    }
  }

  return null;
}

export async function extractSeriesMetroTracks(opts: {
  tmdbId?: string | number | null;
  mediaType: 'movie' | 'tv';
  season?: number;
  episode?: number;
  titleHints: string[];
  preferLang?: string;
}): Promise<TrackRecord[]> {
  if (opts.mediaType !== 'tv' || !opts.titleHints?.length) return [];
  const season = Math.max(1, Number(opts.season) || 1);
  const episode = Math.max(1, Number(opts.episode) || 1);
  const prefLang = detectVodAudioLanguage(opts.preferLang) || 'ES';
  const cacheKey = `${String(opts.tmdbId || opts.titleHints[0])}:${season}x${episode}:${prefLang}`;
  const cached = seriesMetroTrackCache.get(cacheKey);
  if (cached) return cached;

  const isLqsa =
    String(opts.tmdbId || '') === '35338' ||
    opts.titleHints.some((h) => normalizeTitleForMatch(h).includes('la que se avecina'));

  const langScore = (l: string) => {
    const up = l.toUpperCase();
    if (up === prefLang) return 0;
    if (up === 'ES') return 1;
    if (up === 'LAT') return 2;
    if (up === 'VOSE') return 3;
    return 4;
  };

  const healthyMirrors = SERIES_METRO_MIRRORS.filter((origin) => !isSeriesMetroMirrorCoolingDown(origin));
  const candidateMirrors = healthyMirrors.length > 0 ? healthyMirrors : SERIES_METRO_MIRRORS;

  const mirrorAttempts = candidateMirrors.map(async (origin): Promise<TrackRecord[]> => {
    const epData = await resolveSeriesMetroEpisodeForMirror(
      origin,
      opts.titleHints,
      season,
      episode,
      isLqsa ? 'la-que-se-avecina' : undefined
    );
    if (!epData) {
      recordSeriesMetroMirrorOutcome(origin, false);
      throw new Error('seriesmetro_no_episode');
    }
    recordSeriesMetroMirrorOutcome(origin, true);

    const options = parseSeriesMetroEpisodeOptions(epData.epHtml);
    if (options.length === 0) throw new Error('seriesmetro_no_options');

    const orderedOpts = [...options].sort(
      (a, b) => langScore(a.lang) - langScore(b.lang) || a.optionIndex - b.optionIndex
    );

    const firstByLanguage = orderedOpts.filter((option, index) =>
      orderedOpts.findIndex(candidate => candidate.lang === option.lang) === index
    );
    const optionsToResolve = [...firstByLanguage, ...orderedOpts.filter(option => !firstByLanguage.includes(option))]
      .slice(0, 6)
      .sort((a, b) => langScore(a.lang) - langScore(b.lang));
    const resolvedTracks = await Promise.all(
      optionsToResolve.map(async (opt, idx): Promise<TrackRecord | null> => {
        let innerUrl = '';
        if (DIRECT_VIDEO_HOST_RE.test(opt.trembedUrl) && !opt.trembedUrl.includes('trembed=')) {
          innerUrl = opt.trembedUrl;
        } else {
          const tHtml = await fetchTextWithCurlFallback(
            opt.trembedUrl,
            {
              'User-Agent': CHROME_UA,
              Origin: origin,
              Referer: epData.epUrl,
              'Accept-Language': 'es-ES,es;q=0.9,en;q=0.8',
            },
            3200
          ).catch(() => '');
          if (!tHtml) return null;
          const innerSrcMatch = tHtml.match(/<iframe[^>]+(?:data-src|src)=["']([^"']+)["']/i);
          innerUrl = innerSrcMatch?.[1]
            ? decodeBasicHtmlEntities(innerSrcMatch[1]).trim()
            : '';
        }
        if (!innerUrl || !/^https?:\/\//i.test(innerUrl)) return null;

        const resolverType = classifyEmbedResolver(innerUrl);
        const hostTag = resolveSeriesMetroHostTag(innerUrl);
        const langName = getVodAudioLabel(opt.lang);

        // Eagerly unpack top 2 preferred-language options in parallel so failover is instant if host #0 is dead
        if (resolverType === 'vidhide_hls' && idx < 2) {
          let unpackTimeout: ReturnType<typeof setTimeout> | null = null;
          const unpacked = await Promise.race([
            unpackVidhideToHls(innerUrl, epData.epUrl).catch(() => null),
            new Promise<null>((r) => {
              unpackTimeout = setTimeout(() => r(null), 1900);
              unpackTimeout.unref?.();
            }),
          ]).finally(() => {
            if (unpackTimeout) clearTimeout(unpackTimeout);
          });
          if (unpacked?.proxyUrl) {
            return {
              id: `seriesmetro-hls-${epData.slug}-${season}x${episode}-${opt.lang.toLowerCase()}-${idx}`,
              label: `${langName} HD · SeriesMetro (${hostTag})`,
              lang: opt.lang,
              quality: '1080p HLS',
              sourceUrl: innerUrl,
              pageUrl: epData.epUrl,
              resolvedStreamUrl: unpacked.proxyUrl,
              referer: `${origin}/`,
              resolverType: 'direct_hls',
            };
          }
        }

        return {
          id: `seriesmetro-${epData.slug}-${season}x${episode}-${opt.lang.toLowerCase()}-${idx}`,
          label: `${langName} HD · SeriesMetro (${hostTag})`,
          lang: opt.lang,
          quality: '1080p',
          sourceUrl: innerUrl,
          pageUrl: epData.epUrl,
          referer: `${origin}/`,
          resolverType,
        };
      })
    );

    const tracks = resolvedTracks
      .filter((t): t is TrackRecord => Boolean(t))
      .sort((a, b) => {
        const resRank = (rt?: string) =>
          rt === 'direct_hls' ? 0 : rt === 'vidhide_hls' ? 1 : rt === 'embed_sniff' ? 2 : 3;
        return langScore(a.lang) - langScore(b.lang) || resRank(a.resolverType) - resRank(b.resolverType);
      });

    if (tracks.length === 0) throw new Error('seriesmetro_no_tracks');
    return tracks;
  });

  try {
    const firstTracks = await Promise.any(mirrorAttempts);
    let winningTracks = firstTracks;
    if (!firstTracks.some(track => track.lang === prefLang)) {
      let timer: ReturnType<typeof setTimeout> | undefined;
      try {
        const preferred = Promise.any(mirrorAttempts.map(async attempt => {
          const tracks = await attempt;
          if (!tracks.some(track => track.lang === prefLang)) throw new Error('seriesmetro_language_missing');
          return tracks;
        })).catch(() => firstTracks);
        winningTracks = await Promise.race([
          preferred,
          new Promise<TrackRecord[]>(resolve => { timer = setTimeout(() => resolve(firstTracks), 650); }),
        ]);
      } finally {
        clearTimeout(timer);
      }
    }
    if (winningTracks.length > 0) {
      seriesMetroTrackCache.set(cacheKey, winningTracks);
      return winningTracks;
    }
  } catch {
    // both mirrors failed
  }

  return [];
}

export function matchArchiveFileForEpisode(
  files: ArchiveFileEntry[],
  season: number,
  episode: number
): ArchiveFileEntry | null {
  const s = Math.max(1, season);
  const e = Math.max(1, episode);
  const epPad = String(e).padStart(2, '0');

  const matches = files.filter((f) => {
    const name = String(f.name || '');
    if (!/\.(mp4|m4v|webm)$/i.test(name)) return false;
    const base = name.split('/').pop() || name;
    if (new RegExp(`\\b0*${s}\\s*[xX]\\s*0*${e}\\b`).test(name)) return true;
    if (
      new RegExp(`(?:^|\\/)t0*${s}\\/0*${e}\\.(?:ia\\.)?(?:mp4|m4v|webm)$`, 'i').test(name)
    ) {
      return true;
    }
    if (
      new RegExp(
        `temporada\\s*0*${s}[^a-z0-9]{0,12}(?:cap[ií]tulo|cap\\.?|episodio|ep\\.?)\\s*0*${e}\\b`,
        'i'
      ).test(base)
    ) {
      return true;
    }
    if (s === 1 && new RegExp(`^0*${epPad}\\.(?:ia\\.)?(?:mp4|m4v|webm)$`, 'i').test(base)) {
      return true;
    }
    return false;
  });

  if (matches.length === 0) return null;

  // Prefer H.264 IA derivative (.ia.mp4 or explicit h.264 format) so HTML5/ExoPlayer plays cleanly without HEVC black-screen
  matches.sort((a, b) => {
    const score = (f: ArchiveFileEntry): number => {
      const fmt = String(f.format || '').toLowerCase();
      const low = f.name.toLowerCase();
      if (low.endsWith('.ia.mp4') || fmt === 'h.264 ia' || fmt === 'h.264') return 0;
      if (low.endsWith('.mp4')) return 1;
      return 2;
    };
    return score(a) - score(b);
  });

  return matches[0];
}

async function fetchArchiveItemFiles(identifier: string): Promise<ArchiveFileEntry[]> {
  const cached = archiveMetaCache.get(identifier);
  if (cached) return cached;
  try {
    const res = await fetch(`https://archive.org/metadata/${encodeURIComponent(identifier)}`, {
      headers: { 'User-Agent': CHROME_UA },
      signal: AbortSignal.timeout(4200),
    });
    if (!res.ok) return [];
    const json = (await res.json()) as {
      files?: Array<{ name?: unknown; format?: unknown }>;
    };
    const files: ArchiveFileEntry[] = Array.isArray(json?.files)
      ? json.files
          .filter((f) => Boolean(f?.name) && /\.(mp4|m4v|webm)$/i.test(String(f.name)))
          .map((f) => ({ name: String(f.name), format: f.format ? String(f.format) : undefined }))
      : [];
    if (files.length > 0) {
      archiveMetaCache.set(identifier, files);
    }
    return files;
  } catch {
    return [];
  }
}

export async function extractArchiveOrgSeriesTracks(opts: {
  tmdbId?: string | number | null;
  mediaType: 'movie' | 'tv';
  season?: number;
  episode?: number;
  titleHints: string[];
}): Promise<TrackRecord[]> {
  if (opts.mediaType !== 'tv') return [];
  const isLqsa =
    String(opts.tmdbId || '') === '35338' ||
    opts.titleHints.some((h) => normalizeTitleForMatch(h).includes('la que se avecina'));
  if (!isLqsa) return [];

  const season = Math.max(1, Number(opts.season) || 1);
  const episode = Math.max(1, Number(opts.episode) || 1);
  const identifiers = LQSA_ARCHIVE_SEASON_ITEMS[season];
  if (!identifiers || identifiers.length === 0) return [];

  const tracks: TrackRecord[] = [];
  for (const identifier of identifiers) {
    const files = await fetchArchiveItemFiles(identifier);
    const chosen = matchArchiveFileForEpisode(files, season, episode);
    if (!chosen) continue;

    const encodedPath = chosen.name
      .split('/')
      .map((seg) => encodeURIComponent(seg))
      .join('/');
    const directUrl = `https://archive.org/download/${encodeURIComponent(identifier)}/${encodedPath}`;
    tracks.push({
      id: `archive-lqsa-${season}x${episode}-${identifier}`,
      label: `Archive HD · T${season}x${String(episode).padStart(2, '0')} (Castellano)`,
      lang: 'ES',
      quality: '1080p',
      sourceUrl: directUrl,
      referer: 'https://archive.org/',
      resolverType: 'direct_mp4',
      resolvedStreamUrl: directUrl,
    });
    break;
  }

  return tracks;
}

export async function extractSpanishSeriesTracks(opts: {
  tmdbId?: string | number | null;
  mediaType: 'movie' | 'tv';
  season?: number;
  episode?: number;
  titleHints: string[];
  preferLang?: string;
}): Promise<TrackRecord[]> {
  const [metroTracks, archiveTracks] = await Promise.all([
    extractSeriesMetroTracks(opts).catch(() => [] as TrackRecord[]),
    extractArchiveOrgSeriesTracks(opts).catch(() => [] as TrackRecord[]),
  ]);
  return [...metroTracks, ...archiveTracks];
}
