import { LruTtlCache } from '../utils/lruCache.ts';
import {
  CHROME_UA,
  decodeBasicHtmlEntities,
  fetchTextWithCurlFallback,
  normalizeTitleForMatch,
  type TrackRecord,
} from './httpHelpers.ts';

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

const SERIES_METRO_MIRRORS = ['https://www3.seriesmetro.net', 'https://magistv24.com'];
const seriesMetroCatalogCache = new LruTtlCache<string, { items: any[]; hasMore: boolean }>(120, 8 * 60 * 1000);

const KIDS_ANIME_ALIAS_PAIRS: Array<[string, string]> = [
  ['patrulla canina', 'paw patrol'],
  ['bob esponja', 'spongebob squarepants'],
  ['el asombroso mundo de gumball', 'the amazing world of gumball'],
  ['hora de aventuras', 'adventure time'],
  ['prodigiosa las aventuras de ladybug', 'miraculous tales of ladybug cat noir'],
  ['ladybug', 'miraculous'],
  ['los simpson', 'the simpsons'],
  ['la casa de mickey mouse', 'mickey mouse clubhouse'],
  ['historias corrientes', 'regular show'],
  ['gravity falls', 'gravity falls un verano de misterios'],
  ['dragon ball z', 'bola de dragon z'],
  ['dragon ball super', 'dragon ball'],
  ['guardianes de la noche', 'kimetsu no yaiba'],
  ['ataque a los titanes', 'shingeki no kyojin'],
  ['mi vecino totoro', 'my neighbor totoro'],
  ['del reves', 'inside out'],
  ['los increibles', 'the incredibles'],
  ['buscando a nemo', 'finding nemo'],
  ['como entrenar a tu dragon', 'how to train your dragon'],
  ['gru mi villano favorito', 'despicable me'],
  ['super mario bros la pelicula', 'the super mario bros movie'],
];

function expandSeriesMetroTitleHints(hints: string[]): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  const add = (val: string) => {
    const clean = String(val || '').replace(/\s*\([^)]*\)/g, '').trim();
    const norm = normalizeTitleForMatch(clean);
    if (!norm || seen.has(norm)) return;
    seen.add(norm);
    out.push(clean);
  };
  for (const h of hints) {
    add(h);
    const normH = normalizeTitleForMatch(h);
    for (const [esAlias, enAlias] of KIDS_ANIME_ALIAS_PAIRS) {
      if (normH.includes(esAlias)) add(enAlias);
      if (normH.includes(enAlias)) add(esAlias);
    }
  }
  return out;
}

function toKebabSlug(title: string): string {
  return normalizeTitleForMatch(String(title || '').replace(/\s*\([^)]*\)/g, ''))
    .replace(/\s+/g, '-')
    .replace(/^-+|-+$/g, '');
}

export async function scrapeSeriesMetroCatalog(opts: {
  mediaType: 'movie' | 'tv';
  category?: string;
  page?: number;
  query?: string;
}): Promise<{ items: any[]; hasMore: boolean }> {
  const mediaType = opts.mediaType === 'movie' ? 'movie' : 'tv';
  const category = String(opts.category || 'trending').toLowerCase().trim();
  const page = Math.max(1, Math.min(20, Number(opts.page) || 1));
  const query = String(opts.query || '').trim();
  const cacheKey = `${mediaType}|${category}|${page}|${query.toLowerCase()}`;
  const cached = seriesMetroCatalogCache.get(cacheKey);
  if (cached) return cached;

  const pageSeg = page > 1 ? `page/${page}/` : '';
  let candidatePaths: string[] = [];
  if (query) {
    candidatePaths = [`/${pageSeg}?s=${encodeURIComponent(query)}`];
  } else if (category === 'kids') {
    candidatePaths = mediaType === 'movie'
      ? [`/category/animacion/${pageSeg}`, `/category/familia/${pageSeg}`, `/category/ninos/${pageSeg}`]
      : [`/category/ninos/${pageSeg}`, `/category/kids/${pageSeg}`, `/category/animacion/${pageSeg}`];
  } else if (category === 'anime' || category === 'animacion') {
    candidatePaths = [`/category/animacion/${pageSeg}`, `/category/animation/${pageSeg}`];
  } else {
    candidatePaths = mediaType === 'movie'
      ? [`/cartelera-peliculas/${pageSeg}`]
      : [`/cartelera-series/${pageSeg}`];
  }

  const items: any[] = [];
  const seenUrls = new Set<string>();
  let hasMore = false;

  for (const origin of SERIES_METRO_MIRRORS) {
    for (const relPath of candidatePaths.slice(0, 2)) {
      const html = await fetchTextWithCurlFallback(
        `${origin}${relPath}`,
        { 'User-Agent': CHROME_UA, Referer: `${origin}/`, 'Accept-Language': 'es-ES,es;q=0.9' },
        3800
      ).catch(() => '');
      if (!html) continue;

      if (/class="[^"]*next page-numbers[^"]*"|rel="next"/i.test(html)) {
        hasMore = true;
      }

      const articleRe = /<article\b[^>]*>([\s\S]*?)<\/article>/gi;
      let am: RegExpExecArray | null;
      while ((am = articleRe.exec(html)) !== null && items.length < 36) {
        const block = am[1];
        const linkMatch = block.match(/href="(https?:\/\/[^"]+\/(pelicula|serie)\/([^"\/]+)\/?)"/i);
        if (!linkMatch) continue;
        const url = decodeBasicHtmlEntities(linkMatch[1]).trim();
        const urlKind = linkMatch[2].toLowerCase() === 'pelicula' ? 'movie' : 'tv';
        const slug = linkMatch[3];
        if (urlKind !== mediaType) continue;
        if (seenUrls.has(url)) continue;

        const titleMatch = block.match(/<h[23][^>]*class="[^"]*entry-title[^"]*"[^>]*>([\s\S]*?)<\/h[23]>/i);
        const rawTitle = titleMatch
          ? decodeBasicHtmlEntities(titleMatch[1].replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim()
          : '';
        if (!rawTitle) continue;
        const cleanTitle = rawTitle.replace(/\s*\((?:19|20)\d{2}\)\s*$/g, '').trim() || rawTitle;

        const imgMatch = block.match(/<img[^>]+(?:data-src|src)="([^"]+)"/i);
        let poster = imgMatch ? decodeBasicHtmlEntities(imgMatch[1]).trim() : '';
        if (poster.startsWith('//')) poster = `https:${poster}`;
        if (poster && !/^https?:\/\//i.test(poster)) poster = `${origin}${poster.startsWith('/') ? '' : '/'}${poster}`;

        const yearMatch = block.match(/<span[^>]*class="[^"]*year[^"]*"[^>]*>(\d{4})<\/span>/i) || rawTitle.match(/\(((?:19|20)\d{2})\)/);
        const year = yearMatch ? yearMatch[1] : (mediaType === 'movie' ? 'HD' : 'TV');
        const voteMatch = block.match(/TMDB<\/span>\s*([0-9]+(?:\.[0-9]+)?)/i);
        const rating = voteMatch ? voteMatch[1] : '';

        seenUrls.add(url);
        items.push({
          id: `sm-${mediaType}-${slug}`,
          mediaType,
          title: cleanTitle,
          originalTitle: cleanTitle,
          year,
          rating,
          overview: mediaType === 'movie'
            ? 'Película disponible en SeriesMetro HD (Castellano, Latino y VOSE).'
            : 'Serie disponible en SeriesMetro HD (Castellano, Latino y VOSE).',
          poster,
          backdrop: poster,
          seriesMetroUrl: url,
          languages: ['Castellano', 'Latino', 'VOSE'],
          platform: 'SeriesMetro HD',
          quality: '1080p HD',
        });
      }
    }
    if (items.length > 0) break;
  }

  const out = { items, hasMore };
  if (items.length > 0) seriesMetroCatalogCache.set(cacheKey, out);
  return out;
}

function mapSeriesMetroOptionLang(labelText: string): { lang: 'ES' | 'LAT' | 'VOSE'; label: string } {
  const low = normalizeTitleForMatch(labelText);
  if (low.includes('latino') || low.includes('lat')) {
    return { lang: 'LAT', label: 'Latino' };
  }
  if (low.includes('sub') || low.includes('vose') || low.includes('ingles')) {
    return { lang: 'VOSE', label: 'Subtitulado' };
  }
  return { lang: 'ES', label: 'Castellano' };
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

export function parseSeriesMetroEpisodeOptions(
  epHtml: string
): Array<{ optionIndex: number; trembedUrl: string; lang: 'ES' | 'LAT' | 'VOSE'; langLabel: string }> {
  if (!epHtml) return [];
  const results: Array<{
    optionIndex: number;
    trembedUrl: string;
    lang: 'ES' | 'LAT' | 'VOSE';
    langLabel: string;
  }> = [];

  const optionLabels = new Map<string, string>();
  const tabListMatch = epHtml.match(/<ul[^>]*class="[^"]*aa-tbs-video[^"]*"[^>]*>([\s\S]*?)<\/ul>/i);
  if (tabListMatch?.[1]) {
    const tabRe = /<a[^>]*href="#(options-\d+)"[^>]*>([\s\S]*?)<\/a>/gi;
    let tm: RegExpExecArray | null;
    while ((tm = tabRe.exec(tabListMatch[1])) !== null) {
      const optId = tm[1];
      const text = decodeBasicHtmlEntities(tm[2].replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
      optionLabels.set(optId, text);
    }
  }

  const panelRe =
    /<div[^>]*id="(options-(\d+))"[^>]*class="[^"]*video[^"]*"[^>]*>[\s\S]*?<iframe[^>]+(?:data-src|src)="([^"]+)"/gi;
  let pm: RegExpExecArray | null;
  while ((pm = panelRe.exec(epHtml)) !== null) {
    const optId = pm[1];
    const optIdx = parseInt(pm[2], 10) || 0;
    const rawEmbed = decodeBasicHtmlEntities(pm[3]).trim();
    if (!rawEmbed || !rawEmbed.includes('trembed=')) continue;
    const labelText = optionLabels.get(optId) || 'Castellano';
    const mapped = mapSeriesMetroOptionLang(labelText);
    if (!results.some((r) => r.trembedUrl === rawEmbed)) {
      results.push({
        optionIndex: optIdx,
        trembedUrl: rawEmbed,
        lang: mapped.lang,
        langLabel: mapped.label,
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
          lang: 'ES',
          langLabel: 'Castellano',
        });
      }
    }
  }

  return results;
}

async function resolveSeriesMetroSlugForMirror(
  origin: string,
  titleHints: string[],
  mediaType: 'movie' | 'tv'
): Promise<string | null> {
  const expandedHints = expandSeriesMetroTitleHints(titleHints);
  const pathSeg = mediaType === 'movie' ? 'pelicula' : 'serie';
  const mainNorm = normalizeTitleForMatch(expandedHints[0] || '');
  const cacheKey = `${origin}|${mediaType}|${mainNorm}`;
  if (seriesMetroSlugCache.has(cacheKey)) {
    return seriesMetroSlugCache.get(cacheKey) || null;
  }

  const directSlugs = Array.from(
    new Set(expandedHints.map((t) => toKebabSlug(t)).filter((s) => s.length >= 2))
  );

  const directResults = await Promise.all(
    directSlugs.slice(0, 3).map(async (slug) => {
      const testUrl = `${origin}/${pathSeg}/${slug}/`;
      const html = await fetchTextWithCurlFallback(
        testUrl,
        { 'User-Agent': CHROME_UA, Referer: `${origin}/` },
        4200
      ).catch(() => '');
      if (
        html &&
        (html.includes('data-post=') || html.includes('trembed=')) &&
        !/Page not found|Página no encontrada/i.test(html)
      ) {
        return slug;
      }
      return null;
    })
  );
  const matchedDirectSlug = directResults.find((s): s is string => Boolean(s));
  if (matchedDirectSlug) {
    seriesMetroSlugCache.set(cacheKey, matchedDirectSlug);
    return matchedDirectSlug;
  }

  const linkRe = new RegExp(`href="(?:https?:\\/\\/[^"]+)?\\/${pathSeg}\\/([a-z0-9-]+)\\/?"`, 'i');
  for (const hint of expandedHints.slice(0, 3)) {
    const clean = String(hint || '').replace(/\s*\([^)]*\)/g, '').trim();
    if (clean.length < 2) continue;
    const sHtml = await fetchTextWithCurlFallback(
      `${origin}/?s=${encodeURIComponent(clean)}`,
      { 'User-Agent': CHROME_UA, Referer: `${origin}/` },
      4200
    ).catch(() => '');
    if (!sHtml) continue;
    const m = sHtml.match(linkRe);
    if (m?.[1]) {
      seriesMetroSlugCache.set(cacheKey, m[1]);
      return m[1];
    }
  }

  seriesMetroSlugCache.set(cacheKey, null);
  return null;
}

export async function extractSeriesMetroTracks(opts: {
  tmdbId?: string | number | null;
  mediaType: 'movie' | 'tv';
  season?: number;
  episode?: number;
  titleHints: string[];
  preferLang?: string;
  seriesMetroUrl?: string;
}): Promise<TrackRecord[]> {
  if (!opts.titleHints?.length && !opts.seriesMetroUrl) return [];
  const isMovie = opts.mediaType === 'movie';
  const season = Math.max(1, Number(opts.season) || 1);
  const episode = Math.max(1, Number(opts.episode) || 1);
  const prefLang = String(opts.preferLang || 'ES').trim().toUpperCase();
  const cacheKey = `${opts.mediaType}:${String(opts.tmdbId || opts.seriesMetroUrl || opts.titleHints[0])}:${isMovie ? 'mov' : `${season}x${episode}`}:${prefLang}`;
  const cached = seriesMetroTrackCache.get(cacheKey);
  if (cached) return cached;

  const isLqsa =
    !isMovie &&
    (String(opts.tmdbId || '') === '35338' ||
      opts.titleHints.some((h) => normalizeTitleForMatch(h).includes('la que se avecina')));

  for (const origin of SERIES_METRO_MIRRORS) {
    try {
      let slug = '';
      if (opts.seriesMetroUrl) {
        const mSlug = opts.seriesMetroUrl.match(/\/(?:pelicula|serie)\/([a-z0-9-]+)\/?/i);
        if (mSlug?.[1]) slug = mSlug[1];
      }
      if (!slug) {
        slug = isLqsa
          ? 'la-que-se-avecina'
          : (await resolveSeriesMetroSlugForMirror(origin, opts.titleHints, opts.mediaType)) || '';
      }
      if (!slug) continue;

      const targetPageUrl = isMovie
        ? `${origin}/pelicula/${slug}/`
        : `${origin}/capitulo/${slug}-temporada-${season}-capitulo-${episode}/`;
      const epHtml = await fetchTextWithCurlFallback(
        targetPageUrl,
        {
          'User-Agent': CHROME_UA,
          Referer: isMovie ? `${origin}/` : `${origin}/serie/${slug}/`,
          'Accept-Language': 'es-ES,es;q=0.9',
        },
        5000
      ).catch(() => '');

      if (!epHtml || /Page not found|Página no encontrada/i.test(epHtml)) continue;

      const options = parseSeriesMetroEpisodeOptions(epHtml);
      if (options.length === 0) continue;

      const langScore = (l: string) => {
        const up = l.toUpperCase();
        if (up === prefLang) return 0;
        if (up === 'ES') return 1;
        if (up === 'LAT') return 2;
        if (up === 'VOSE') return 3;
        return 4;
      };
      const orderedOpts = [...options].sort(
        (a, b) => langScore(a.lang) - langScore(b.lang) || a.optionIndex - b.optionIndex
      );

      const resolvedTracks = await Promise.all(
        orderedOpts.slice(0, 4).map(async (opt, idx): Promise<TrackRecord | null> => {
          const tHtml = await fetchTextWithCurlFallback(
            opt.trembedUrl,
            {
              'User-Agent': CHROME_UA,
              Referer: targetPageUrl,
              'Accept-Language': 'es-ES,es;q=0.9',
            },
            4500
          ).catch(() => '');
          if (!tHtml) return null;
          const innerSrcMatch = tHtml.match(/<iframe[^>]+src=["']([^"']+)["']/i);
          const innerUrl = innerSrcMatch?.[1]
            ? decodeBasicHtmlEntities(innerSrcMatch[1]).trim()
            : '';
          if (!innerUrl || !/^https?:\/\//i.test(innerUrl)) return null;

          const resolverType = classifyEmbedResolver(innerUrl);
          return {
            id: `seriesmetro-${slug}-${isMovie ? 'mov' : `${season}x${episode}`}-${opt.lang.toLowerCase()}-${idx}`,
            label: `SeriesMetro HD · ${opt.langLabel}`,
            lang: opt.lang,
            quality: '1080p',
            sourceUrl: innerUrl,
            referer: `${origin}/`,
            resolverType,
          };
        })
      );

      const tracks = resolvedTracks
        .filter((t): t is TrackRecord => Boolean(t))
        .sort((a, b) => {
          const lDiff = langScore(a.lang) - langScore(b.lang);
          if (lDiff !== 0) return lDiff;
          const resRank = (rt?: string) => (rt === 'vidhide_hls' ? 0 : rt === 'embed_sniff' ? 1 : 2);
          return resRank(a.resolverType) - resRank(b.resolverType);
        });
      if (tracks.length > 0) {
        seriesMetroTrackCache.set(cacheKey, tracks);
        return tracks;
      }
    } catch {
      // try next mirror
    }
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
    const json: any = await res.json();
    const files: ArchiveFileEntry[] = Array.isArray(json?.files)
      ? json.files
          .filter((f: any) => f?.name && /\.(mp4|m4v|webm)$/i.test(String(f.name)))
          .map((f: any) => ({ name: String(f.name), format: f.format ? String(f.format) : undefined }))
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
  seriesMetroUrl?: string;
}): Promise<TrackRecord[]> {
  const [metroTracks, archiveTracks] = await Promise.all([
    extractSeriesMetroTracks(opts).catch(() => [] as TrackRecord[]),
    opts.mediaType === 'tv'
      ? extractArchiveOrgSeriesTracks(opts).catch(() => [] as TrackRecord[])
      : Promise.resolve([] as TrackRecord[]),
  ]);
  return [...metroTracks, ...archiveTracks];
}
