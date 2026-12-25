import { CHROME_UA, buildTsProxyUrl, type TrackRecord } from './httpHelpers.ts';
import { unpackVidhideToHls } from './vidhideHelpers/directHostUnpackers.ts';
import { logger } from '../utils/logger.ts';
import {
  type GnulaPageMetadata,
  fetchGnulaPageMetadata,
  fetchGnulaPathWithMirrorFailover,
  getActiveGnulaOrigin,
  gnrdUnpack,
  normalizeGnulaUrl,
  verifyGnulaMetaMatch,
} from './gnulaHelpers/gnulaMirrorsAndParser.ts';
import { recordSignalOutcome, rememberVodIdentity } from '../services/signalLearningEngine.ts';
import { isVodHostInCooldown } from '../services/vodHostCircuitBreaker.ts';

export * from './gnulaHelpers/gnulaMirrorsAndParser.ts';
export * from './gnulaHelpers/gnulaSearchAndCatalog.ts';

export function getGnulaHostPriority(rawUrl: string): number {
  const low = rawUrl.toLowerCase();
  if (/vidhide|smoothpre|earnvids|morencius/i.test(low)) return 0;
  if (/filelions/i.test(low)) return 1;
  if (/streamwish|hglink|hlswish|wishembed|fastream/i.test(low)) return 2;
  if (/vidaraa?\.[a-z]+/i.test(low)) return 3;
  if (/byse|bysevepoin/i.test(low)) return 4;
  if (/voe\.[a-z]+/i.test(low)) return 5;
  return 6;
}

function resolveGnulaServerHostLabel(rawTitle: string, srcUrl: string): string {
  const low = srcUrl.toLowerCase();
  const hostTag = /byse|bysevepoin/i.test(low)
    ? 'Byse'
    : /vidaraa?\.[a-z]+/i.test(low)
    ? 'Vidara'
    : /vidhide|smoothpre|earnvids|morencius/i.test(low)
    ? 'VidHide'
    : /filelions/i.test(low)
    ? 'FileLions'
    : /streamwish|hglink|hlswish|wishembed/i.test(low)
    ? 'StreamWish'
    : /fastream/i.test(low)
    ? 'Fastream'
    : /voe\.[a-z]+/i.test(low)
    ? 'VOE'
    : /ok\.ru/i.test(low)
    ? 'OK.ru'
    : '';
  const cleaned = String(rawTitle || '').trim();
  const isGeneric =
    !cleaned ||
    /^(?:servidor|server|opci[oó]n|hd|fhd|full\s*hd|srv)\s*\d*$/i.test(cleaned);
  if (hostTag) {
    return isGeneric ? hostTag : `${cleaned} · ${hostTag}`;
  }
  return cleaned || 'HLS';
}

/**
 * Extracts streaming tracks from a Gnula HD movie or series page in HLS
 * (unpacking Byse/Vidara/Vidhide/Streamwish/Filelions concurrently across mirrors)
 */
export async function extractGnulaHdTracks(
  pageUrl: string,
  opts?: {
    tmdbId?: string | number;
    expectedYear?: string;
    expectedTitleHints?: string[];
    expectedDirector?: string;
    expectedRuntimeMin?: number;
    mediaType?: 'movie' | 'tv';
    season?: number;
    episode?: number;
    preferLang?: string;
    skipUnpack?: boolean;
  }
): Promise<TrackRecord[]> {
  try {
    let targetUrl = normalizeGnulaUrl(pageUrl);
    if (!targetUrl) return [];

    // Fast path for TV episodes: when pageUrl is a series hub (/ver/<slug>/), probe the episode page directly in parallel with the hub page!
    const slugFromVer = targetUrl.match(/\/ver\/([a-z0-9-]+)\/?$/i)?.[1] || '';
    const isTvHint = opts?.mediaType === 'tv';
    const sNum = Math.max(1, opts?.season || 1);
    const eNum = Math.max(1, opts?.episode || 1);
    const epPadded = String(eNum).padStart(2, '0');
    const activeOrigin = getActiveGnulaOrigin();

    let meta: GnulaPageMetadata | null = null;
    if (isTvHint && slugFromVer) {
      // Probe the zero-padded episode URL directly first (single request, ~350ms) so we don't double-hit
      // GnulaHD's WordPress rate-limiter; only fall back to the series hub if the direct URL misses.
      const directEpUrlPadded = `${activeOrigin}/${slugFromVer}-${sNum}x${epPadded}/`;
      const paddedMeta = await fetchGnulaPageMetadata(directEpUrlPadded).catch(() => null);
      const fastEp = paddedMeta?.pid && paddedMeta?.token ? paddedMeta : null;
      if (fastEp) {
        meta = fastEp;
        targetUrl = fastEp.resolvedUrl || directEpUrlPadded;
      } else {
        const hubMeta = await fetchGnulaPageMetadata(targetUrl).catch(() => null);
        if (hubMeta && opts?.expectedTitleHints && opts.expectedTitleHints.length > 0 && hubMeta.cleanTitle) {
          const check = verifyGnulaMetaMatch(hubMeta, {
            titleHints: opts.expectedTitleHints,
            expectedYear: opts.expectedYear,
            expectedDirector: opts.expectedDirector,
            expectedRuntimeMin: opts.expectedRuntimeMin,
            expectedMediaType: opts.mediaType,
          });
          if (!check.ok && !(opts.expectedYear && hubMeta.year === opts.expectedYear)) {
            return [];
          }
        }
        meta = hubMeta;
      }
    } else {
      meta = await fetchGnulaPageMetadata(targetUrl);
    }

    if (!meta) return [];

    if (opts?.expectedTitleHints && opts.expectedTitleHints.length > 0 && meta.cleanTitle && !meta.pid) {
      const check = verifyGnulaMetaMatch(meta, {
        titleHints: opts.expectedTitleHints,
        expectedYear: opts.expectedYear,
        expectedDirector: opts.expectedDirector,
        expectedRuntimeMin: opts.expectedRuntimeMin,
        expectedMediaType: opts.mediaType,
      });
      if (!check.ok && !(opts.expectedYear && meta.year === opts.expectedYear)) {
        return [];
      }
    }

    // If TV series hub (/ver/<slug>/ without _gnrdPid), navigate to the specific episode page
    if ((opts?.mediaType === 'tv' || meta.isTvShow) && (!meta.pid || !meta.token)) {
      const epKey = `${sNum}x${eNum}`;
      const slug = targetUrl.split('/ver/')[1]?.replace(/\//g, '') || '';

      const epCandidates = [
        meta.episodeUrls[epKey],
        slug ? `${activeOrigin}/${slug}-${sNum}x${epPadded}/` : '',
        slug ? `${activeOrigin}/${slug}-${sNum}x${eNum}/` : '',
      ].filter(Boolean);

      const uniqueCandidates = Array.from(new Set(epCandidates));
      let epMeta: GnulaPageMetadata | null = null;
      if (uniqueCandidates.length > 0) {
        try {
          const winner = await Promise.any(
            uniqueCandidates.map(async (epUrl) => {
              const candidateMeta = await fetchGnulaPageMetadata(epUrl).catch(() => null);
              if (candidateMeta && candidateMeta.pid && candidateMeta.token) {
                return { meta: candidateMeta, url: candidateMeta.resolvedUrl || epUrl };
              }
              throw new Error('gnula_episode_candidate_missing');
            })
          );
          epMeta = winner.meta;
          targetUrl = winner.url;
        } catch {
          epMeta = null;
        }
      }
      if (!epMeta) return [];
      meta = epMeta;
    }

    if (!meta.pid || !meta.token) return [];

    const metaPid = meta.pid;
    let preferredOrigin = '';
    try {
      preferredOrigin = new URL(targetUrl).origin;
    } catch {
      preferredOrigin = activeOrigin;
    }
    const playerPath = `/wp-json/gnrd/v1/player?id=${metaPid}&t=${encodeURIComponent(meta.token)}`;
    const playerRes = await fetchGnulaPathWithMirrorFailover(playerPath, {
      referer: targetUrl,
      preferredOrigin,
      acceptJson: true,
      timeoutMs: 6800,
    });
    if (!playerRes?.text) return [];

    const json = JSON.parse(playerRes.text) as { p?: unknown; d?: unknown };
    const rawPayload = json?.p ?? json?.d;
    if (!rawPayload) return [];

    interface GnulaLangPayloadItem {
      label?: string;
      name?: string;
      flag?: string;
      servers?: Array<{ title?: string; src?: string }>;
    }

    const unpacked =
      typeof rawPayload === 'string'
        ? gnrdUnpack(rawPayload)
        : (rawPayload as { langs?: GnulaLangPayloadItem[] } | GnulaLangPayloadItem[]);
    const langsPayload: GnulaLangPayloadItem[] = Array.isArray(
      (unpacked as { langs?: GnulaLangPayloadItem[] })?.langs
    )
      ? ((unpacked as { langs?: GnulaLangPayloadItem[] }).langs ?? [])
      : Array.isArray(unpacked)
      ? unpacked
      : [];
    if (langsPayload.length === 0) return [];

    interface CandidateServerJob {
      lang: 'ES' | 'LAT' | 'VOSE';
      srvTitle: string;
      srcUrl: string;
      sIdx: number;
      hostPriority: number;
    }

    const jobs: CandidateServerJob[] = [];

    for (const langItem of langsPayload) {
      const rawLang = String(langItem.label || langItem.name || '').toLowerCase();
      let trackLang: 'ES' | 'LAT' | 'VOSE' = 'ES';
      if (rawLang.includes('latino') || langItem.flag === 'MX') {
        trackLang = 'LAT';
      } else if (rawLang.includes('sub') || langItem.flag === 'US') {
        trackLang = 'VOSE';
      } else if (rawLang.includes('castellano') || rawLang.includes('espa') || langItem.flag === 'ES') {
        trackLang = 'ES';
      }

      const servers = Array.isArray(langItem.servers) ? langItem.servers : [];
      servers.forEach((srv, sIdx) => {
        const srcUrl = String(srv?.src || '').trim();
        if (!srcUrl.startsWith('http')) return;
        jobs.push({
          lang: trackLang,
          srvTitle: String(srv?.title || 'HD').trim(),
          srcUrl,
          sIdx,
          hostPriority: getGnulaHostPriority(srcUrl),
        });
      });
    }

    const langDisplay = (lang: 'ES' | 'LAT' | 'VOSE') =>
      lang === 'ES' ? 'Castellano' : lang === 'LAT' ? 'Español Latino' : 'Subtitulado VOSE';

    const isUnpackableHlsHost = (url: string): boolean =>
      /byse|bysevepoin|vidaraa?\.[a-z]+|morencius|vidhide|smoothpre|earnvids|streamwish|filelions|hglink|hlswish|wishembed|fastream/i.test(
        url.toLowerCase()
      );
    const unpackableJobs = jobs.filter((j) => isUnpackableHlsHost(j.srcUrl));
    const prefLangUp = String(opts?.preferLang || 'ES').trim().toUpperCase();
    const targetEagerLang: 'ES' | 'LAT' | 'VOSE' =
      (prefLangUp === 'LAT' || prefLangUp === 'VOSE' || prefLangUp === 'ES') &&
      unpackableJobs.some((j) => j.lang === prefLangUp)
        ? (prefLangUp as 'ES' | 'LAT' | 'VOSE')
        : unpackableJobs.some((j) => j.lang === 'ES')
        ? 'ES'
        : unpackableJobs.some((j) => j.lang === 'LAT')
        ? 'LAT'
        : unpackableJobs[0]?.lang || jobs[0]?.lang || 'ES';

    const eagerTargetCandidates = unpackableJobs
      .filter((j) => j.lang === targetEagerLang && !isVodHostInCooldown(j.srcUrl))
      .sort((a, b) => a.hostPriority - b.hostPriority || a.sIdx - b.sIdx);
    // Eagerly unpack only the single highest-priority healthy host for the preferred language
    // (e.g. Vidara) so slow or WAF-blocked secondary hosts (e.g. Byse) never add 2-3s to Promise.all.
    const primaryEagerSrcUrl = eagerTargetCandidates[0]?.srcUrl || '';

    const resolvedItems = await Promise.all(
      jobs.map(async (job): Promise<{ track: TrackRecord; hostPriority: number } | null> => {
        const { lang, srvTitle, srcUrl, sIdx, hostPriority } = job;
        const low = srcUrl.toLowerCase();

        const hostLabel = resolveGnulaServerHostLabel(srvTitle, srcUrl);

        if (/byse|bysevepoin|vidaraa?\.[a-z]+|morencius|vidhide|smoothpre|earnvids|streamwish|filelions|hglink|hlswish|wishembed|fastream/i.test(low)) {
          // Only eagerly unpack the preferred language's single top healthy host; backups unpack on demand if selected
          const inCooldown = isVodHostInCooldown(srcUrl);
          const shouldEagerUnpack =
            !opts?.skipUnpack &&
            !inCooldown &&
            Boolean(primaryEagerSrcUrl) &&
            srcUrl === primaryEagerSrcUrl;
          let directHls: Awaited<ReturnType<typeof unpackVidhideToHls>> = null;
          if (shouldEagerUnpack) {
            let unpackTimer: ReturnType<typeof setTimeout> | null = null;
            directHls = await Promise.race([
              unpackVidhideToHls(srcUrl).catch(() => null),
              new Promise<null>((r) => {
                unpackTimer = setTimeout(() => r(null), 3200);
                unpackTimer.unref?.();
              }),
            ]).finally(() => {
              if (unpackTimer) clearTimeout(unpackTimer);
            });
          }
          if (directHls) {
            return {
              hostPriority,
              track: {
                id: `gnula-hls-${metaPid}-${lang.toLowerCase()}-${sIdx + 1}`,
                label: `${langDisplay(lang)} HD · GnulaHD (${hostLabel})`,
                lang,
                quality: '1080p HLS',
                resolvedStreamUrl: directHls.proxyUrl,
                sourceUrl: srcUrl,
                resolverType: 'direct_hls',
              },
            };
          }
          // Keep vidhide_hls resolver so primary playback / track switching unpacks on demand cleanly,
          // but demote hosts that are in cooldown or already failed eager unpack below working mirrors.
          const effectivePriority = inCooldown || shouldEagerUnpack ? hostPriority + 10 : hostPriority;
          return {
            hostPriority: effectivePriority,
            track: {
              id: `gnula-vidhide-${metaPid}-${lang.toLowerCase()}-${sIdx + 1}`,
              label: `${langDisplay(lang)} HD · GnulaHD (${hostLabel})`,
              lang,
              quality: '1080p',
              sourceUrl: srcUrl,
              resolverType: 'vidhide_hls',
            },
          };
        }

        if (/voe\.[a-z]+/i.test(low)) {
          return {
            hostPriority,
            track: {
              id: `gnula-voe-${metaPid}-${lang.toLowerCase()}-${sIdx + 1}`,
              label: `${langDisplay(lang)} · GnulaHD (VOE)`,
              lang,
              quality: 'HD',
              sourceUrl: srcUrl,
              resolverType: 'embed_sniff',
            },
          };
        }

        // Inspect unknown leftover servers: promote real (>5MB) MP4 streams to native direct_mp4, drop broken/binary web_embed junk
        try {
          const probeRes = await fetch(srcUrl, {
            method: 'GET',
            redirect: 'follow',
            headers: {
              Range: 'bytes=0-1023',
              Referer: targetUrl,
              'User-Agent': CHROME_UA,
            },
            signal: AbortSignal.timeout(1400),
          });
          const finalUrl = String(probeRes.url || srcUrl);
          const ct = String(probeRes.headers.get('content-type') || '').toLowerCase();
          const cr = String(probeRes.headers.get('content-range') || '');
          const totalSizeMatch = cr.match(/\/(\d+)\s*$/);
          const totalBytes = totalSizeMatch
            ? parseInt(totalSizeMatch[1], 10)
            : parseInt(String(probeRes.headers.get('content-length') || '0'), 10) || 0;
          const buf = Buffer.from(await probeRes.arrayBuffer());
          const hasMp4Magic = buf.length >= 8 && buf.subarray(4, 8).toString('ascii') === 'ftyp';
          const isAviso = /aviso\.mp4/i.test(finalUrl);
          if (
            probeRes.ok &&
            !isAviso &&
            (ct.startsWith('video/mp4') || hasMp4Magic || /\.mp4(\?|$)/i.test(finalUrl)) &&
            (totalBytes === 0 || totalBytes >= 5 * 1024 * 1024)
          ) {
            return {
              hostPriority,
              track: {
                id: `gnula-mp4-${metaPid}-${lang.toLowerCase()}-${sIdx + 1}`,
                label: `${langDisplay(lang)} HD · GnulaHD (${srvTitle || 'MP4'})`,
                lang,
                quality: '1080p MP4',
                resolvedStreamUrl: buildTsProxyUrl(finalUrl, targetUrl),
                sourceUrl: finalUrl,
                resolverType: 'direct_mp4',
              },
            };
          }
        } catch {
          // ignore probe error and drop unknown server
        }
        return null;
      })
    );

    const langOrder: Record<string, number> = { ES: 1, LAT: 2, VOSE: 3 };
    const resolverRank = (rt: string) =>
      rt === 'direct_hls' ? 0 : rt === 'vidhide_hls' ? 1 : rt === 'embed_sniff' ? 2 : 3;

    const tracks = resolvedItems
      .filter((x): x is { track: TrackRecord; hostPriority: number } => Boolean(x))
      .sort((a, b) => {
        const rDiff = resolverRank(a.track.resolverType) - resolverRank(b.track.resolverType);
        if (rDiff !== 0) return rDiff;
        const lDiff = (langOrder[a.track.lang] || 9) - (langOrder[b.track.lang] || 9);
        if (lDiff !== 0) return lDiff;
        return a.hostPriority - b.hostPriority;
      })
      .map((x) => x.track);

    if (tracks.length > 0 && opts?.tmdbId) {
      rememberVodIdentity({
        mediaType: opts.mediaType === 'tv' ? 'tv' : 'movie',
        tmdbId: opts.tmdbId,
        sourceFamily: 'gnula',
        canonicalUrl: targetUrl,
        verifiedLangs: tracks.map((t) => t.lang),
      });
    }
    recordSignalOutcome({
      domain: 'vod',
      entityType: 'vod_extractor',
      entityKey: 'gnula',
      ok: tracks.length > 0,
      errorClass: tracks.length > 0 ? 'none' : 'item_not_found_404',
      source: 'runtime',
    });

    return tracks;
  } catch (err) {
    logger.warn({ err }, 'extractGnulaHdTracks_error');
    return [];
  }
}
