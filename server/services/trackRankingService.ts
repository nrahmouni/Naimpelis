import { detectVodAudioLanguage } from '../../shared/vodAudioLanguage.ts';
import type { TrackRecord } from '../extractors/httpHelpers.ts';
import type { TrackHealthInfo } from '../services/channelHealthMonitor.ts';
import {
  extractVodHostKey,
  getVodHostPenaltyScore,
  isVodHostInCooldown,
  isVodHostThrottled,
} from './vodHostCircuitBreaker.ts';
import { getLearnedEntityPenalty } from './signalLearningEngine.ts';

export type TrackHealthMapInput =
  | Record<string, TrackHealthInfo>
  | ReadonlyMap<string, TrackHealthInfo>;

export interface RankCandidateTracksInput {
  allDiscovered: TrackRecord[];
  preferLang: string;
  isVestLink: boolean;
  hasExplicitMovidyUrl: boolean;
  hasExplicitGnulaUrl: boolean;
  healthMap: TrackHealthMapInput;
}

export interface RankCandidateTracksOutput {
  orderedTracks: TrackRecord[];
  getLangScore: (trackLang: string) => number;
  sourcePriority: (tr: TrackRecord) => number;
  getTrackHealthScore: (tr: TrackRecord) => number;
}

export type RankCandidateTracksFn = (input: RankCandidateTracksInput) => RankCandidateTracksOutput;

/**
 * Normaliza variantes de código de idioma de tracks (CAST/ESP/SPA → ES, etc.)
 * a códigos canónicos de 2-3 letras. Se usa al rankear candidatos y al
 * resolver el idioma final para que un track "Castellano" etiquetado como ESP
 * o SPA cuente como ES y no dispare falsos languageFallbackUsed.
 */
export function normalizeTrackLangCode(raw: string): string {
  const clean = String(raw || '').trim().toUpperCase();
  if (!clean) return '';
  if (clean === 'ES' || clean === 'CAST' || clean === 'ESP' || clean === 'SPA' || clean === 'CASTELLANO' || clean === 'ES-ES') {
    return 'ES';
  }
  if (clean === 'CA' || clean === 'CAT' || clean === 'CATALAN' || clean === 'CATALÀ') {
    return 'CAT';
  }
  if (clean === 'LAT' || clean === 'LATINO' || clean === 'ES-419' || clean === 'ES-MX') {
    return 'LAT';
  }
  if (clean === 'EN' || clean === 'ENG' || clean === 'ENGLISH') {
    return 'EN';
  }
  if (clean === 'VOSE' || clean === 'SUB') {
    return 'VOSE';
  }
  return clean;
}

export function isXtreamProviderVodTrack(tr: TrackRecord | null | undefined): boolean {
  if (!tr) return false;
  const id = String(tr.id || '').toLowerCase();
  const resolved = String(tr.resolvedStreamUrl || '').toLowerCase();
  const src = String(tr.sourceUrl || '').toLowerCase();
  return (
    id.startsWith('provider-') ||
    id.startsWith('provider-clicked-') ||
    /^\/api\/providers\/(?:vod|series-stream)\//i.test(resolved) ||
    /^\/api\/providers\/(?:vod|series-stream)\//i.test(src)
  );
}

export function isCoreVodIntegrationTrack(tr: TrackRecord | null | undefined): boolean {
  if (!tr || isXtreamProviderVodTrack(tr)) return false;
  const id = String(tr.id || '').toLowerCase();
  const label = String(tr.label || '').toLowerCase();
  const rt = String(tr.resolverType || '').toLowerCase();
  return (
    id.startsWith('movidy-') ||
    id.startsWith('gnula-') ||
    id.startsWith('seriesmetro-') ||
    id.startsWith('spanish-') ||
    id.startsWith('bingetrix-') ||
    id.startsWith('vidbuzz-') ||
    id.startsWith('vidrock-') ||
    rt === 'movidy_embed' ||
    rt === 'bingetrix_en' ||
    /^(?:movidy|gnula|gnulahd|seriesmetro|bingetrix)\b/.test(label) ||
    /\b(?:movidy|gnulahd|gnula|seriesmetro|bingetrix)\b/.test(label)
  );
}

/**
 * Strict 3-tier VOD ranking model:
 * - Tier 0: Core VOD integrations (Movidy, Gnula, SeriesMetro, BingeTrix, VidBuzz/VidRock)
 * - Tier 1: Secondary/specialized VOD sources (Embed69, Vest, ClipBox, Archive, Dailymotion, LQSA, Authorized)
 * - Tier 2: Xtream provider VOD/Series fallbacks (`provider-*` / `/api/providers/`)
 */
export function getVodSourceTier(tr: TrackRecord | null | undefined): 0 | 1 | 2 {
  if (!tr) return 2;
  if (isXtreamProviderVodTrack(tr)) return 2;
  if (isCoreVodIntegrationTrack(tr)) return 0;
  return 1;
}

export function getSeriesProviderPriority(track: TrackRecord): number {
  const id = String(track.id || '').toLowerCase();
  const label = String(track.label || '');
  if (id.startsWith('movidy-') || track.resolverType === 'movidy_embed' || /\bMovidy\b/i.test(label)) return 0;
  if (id.startsWith('seriesmetro-') || id.startsWith('spanish-') || /\bSeriesMetro\b/i.test(label)) return 1;
  if (id.startsWith('gnula-') || /\bGnula(?:HD)?\b/i.test(label)) return 2;
  return 3;
}

function readHealthInfo(
  healthMap: TrackHealthMapInput,
  key: string
): TrackHealthInfo | undefined {
  if (!key) return undefined;
  if (healthMap instanceof Map) {
    return healthMap.get(key);
  }
  return (healthMap as Record<string, TrackHealthInfo>)[key];
}

export function rankCandidateTracks({
  allDiscovered,
  preferLang,
  isVestLink,
  hasExplicitMovidyUrl,
  hasExplicitGnulaUrl,
  healthMap,
}: RankCandidateTracksInput): RankCandidateTracksOutput {
  const getLangScore = (trackLang: string): number => {
    const tl = normalizeTrackLangCode(trackLang);
    const isUnknownForeign = tl === 'OTHER' || (tl !== 'EN' && tl !== 'ES' && tl !== 'LAT' && tl !== 'VOSE');
    if (isUnknownForeign) return 6;
    if (preferLang === 'EN') {
      if (tl === 'EN') return 1;
      if (tl === 'VOSE') return 2;
      if (tl === 'ES') return 3;
      if (tl === 'LAT') return 4;
      return 5;
    }
    if (preferLang === 'LAT') {
      if (tl === 'LAT') return 1;
      if (tl === 'ES') return 2;
      if (tl === 'VOSE') return 3;
      if (tl === 'EN') return 4;
      return 5;
    }
    if (preferLang === 'VOSE') {
      if (tl === 'VOSE') return 1;
      if (tl === 'EN') return 2;
      if (tl === 'ES') return 3;
      if (tl === 'LAT') return 4;
      return 5;
    }
    if (tl === 'ES') return 1;
    if (tl === 'LAT') return 2;
    if (tl === 'VOSE') return 3;
    if (tl === 'EN') return 4;
    return 5;
  };

  const qualityRank = (q?: string): number => {
    const s = String(q || '').toLowerCase();
    if (s.includes('4k') || s.includes('2160')) return 0;
    if (s.includes('1080')) return 1;
    if (s.includes('720') || s === 'hd') return 2;
    if (s.includes('480')) return 3;
    if (s.includes('380') || s.includes('360') || s.includes('288')) return 4;
    return 2;
  };

  const isRemuxContainer = (tr: TrackRecord): boolean => {
    const raw = `${tr.resolvedStreamUrl || ''} ${tr.sourceUrl || ''} ${tr.label || ''}`.toLowerCase();
    return /\.(?:mkv|avi)(?:$|[?#])|\b(?:mkv|avi)\b/i.test(raw);
  };

  const resolverPriority = (tr: TrackRecord): number => {
    const rt = tr.resolverType;
    if (isVestLink && rt === 'vest_hls') return 0;
    if (isRemuxContainer(tr)) return 4;
    if (
      rt === 'direct_mp4' &&
      (tr.id.startsWith('cm-lqsa-') ||
        tr.id.startsWith('ia-') ||
        tr.id.startsWith('archive-') ||
        tr.id.startsWith('bingetrix-'))
    ) {
      return 1;
    }
    if (rt === 'direct_hls' && qualityRank(tr.quality) >= 3) {
      return 2;
    }
    if (
      rt === 'vest_hls' ||
      rt === 'direct_hls' ||
      rt === 'vidhide_hls' ||
      rt === 'movidy_embed'
    ) {
      return 1;
    }
    if (rt === 'bingetrix_en' && /^\/api\//.test(String(tr.resolvedStreamUrl || ''))) {
      return 1;
    }
    if (rt === 'direct_mp4') return 2;
    if (rt === 'embed_sniff') return 3;
    if (rt === 'web_embed' || rt === 'bingetrix_en') return 4;
    return 5;
  };

  const isSeriesMetroTrack = (tr: TrackRecord): boolean =>
    tr.id.startsWith('seriesmetro-') ||
    tr.id.startsWith('spanish-') ||
    /^SeriesMetro\b/i.test(tr.label || '');

  const isBingetrixTrack = (tr: TrackRecord): boolean =>
    tr.id.startsWith('bingetrix-') ||
    tr.id.startsWith('vidbuzz-') ||
    /^Bingetrix\b/i.test(tr.label || '');

  const sourcePriority = (tr: TrackRecord): number => {
    if (isVestLink && tr.resolverType === 'vest_hls') return 0;
    if (tr.id.startsWith('movidy-') || tr.resolverType === 'movidy_embed') return 0;
    if (isBingetrixTrack(tr) || tr.resolverType === 'bingetrix_en') return 1;
    if (isSeriesMetroTrack(tr)) return 2;
    if (tr.id.startsWith('cm-lqsa-') && tr.resolverType === 'direct_mp4') return 2;
    if (tr.id.startsWith('gnula-')) return 3;
    if (tr.id.startsWith('vidrock-')) return 3;
    if (tr.id.startsWith('ia-')) return 4;
    if (tr.id.startsWith('dm-')) return 4;
    if (tr.id.startsWith('provider-') || tr.id.startsWith('provider-clicked-')) return 6;
    if (tr.id.startsWith('clipbox-')) return 4;
    if (tr.id.startsWith('archive-')) return 5;
    if (tr.id.startsWith('cm-lqsa-')) return 5;
    return 5;
  };

  const healthStatusRank = (status?: string): number => {
    if (status === 'up') return 0;
    if (status === 'unknown' || !status) return 1;
    if (status === 'degraded') return 2;
    return 3;
  };

  const getEffectiveDownPenalty = (tr: TrackRecord): number => {
    const key = String(tr.resolvedStreamUrl || tr.sourceUrl || '').trim();
    const info =
      readHealthInfo(healthMap, key) ||
      readHealthInfo(healthMap, String(tr.sourceUrl || '').trim());
    const hostCooldownPenalty =
      isVodHostInCooldown(tr.resolvedStreamUrl) || isVodHostInCooldown(tr.sourceUrl) ? 1 : 0;
    if (!info) return hostCooldownPenalty;
    if (info.status === 'down') return 2 + hostCooldownPenalty;
    if ((info.qoeFailures || 0) >= 2) return 1 + hostCooldownPenalty;
    return hostCooldownPenalty;
  };

  const isThrottledVodHost = (tr: TrackRecord): boolean => {
    if (isVodHostThrottled(tr.resolvedStreamUrl) || isVodHostThrottled(tr.sourceUrl)) {
      return true;
    }
    const raw = `${tr.resolvedStreamUrl || ''} ${tr.sourceUrl || ''} ${tr.label || ''}`.toLowerCase();
    return /vidaraa?\.[a-z]+|97bf1\.com|\bvidara\b/i.test(raw);
  };

  const getTrackHealthScore = (tr: TrackRecord): number => {
    const key = String(tr.resolvedStreamUrl || tr.sourceUrl || '').trim();
    const info =
      readHealthInfo(healthMap, key) ||
      readHealthInfo(healthMap, String(tr.sourceUrl || '').trim());
    const hostPenalty = Math.max(
      getVodHostPenaltyScore(tr.resolvedStreamUrl),
      getVodHostPenaltyScore(tr.sourceUrl)
    );
    const hostKey = extractVodHostKey(tr.resolvedStreamUrl || tr.sourceUrl);
    const learnedHostPenalty = hostKey
      ? getLearnedEntityPenalty('vod', 'vod_host', hostKey) * 1.5
      : 0;
    const throttledPenalty = isThrottledVodHost(tr) ? 250 : 0;
    if (!info) return 100 + hostPenalty + learnedHostPenalty + throttledPenalty;
    const statusBase = healthStatusRank(info.status) * 1000;
    const qoePenalty =
      (info.qoeFailures || 0) * 80 +
      (info.qoeRebuffers || 0) * 15 +
      (info.failCount || 0) * 50;
    const latencyScore = Math.min(400, Math.round((info.latencyMs || 150) / 10));
    return statusBase + qoePenalty + latencyScore + hostPenalty + learnedHostPenalty + throttledPenalty;
  };

  const orderedTracks: TrackRecord[] = allDiscovered.map((track) => {
    const lang = detectVodAudioLanguage(track.lang, track.label);
    return lang && lang !== track.lang ? { ...track, lang } : track;
  }).sort((a, b) => {
    const lDiff = getLangScore(a.lang) - getLangScore(b.lang);
    if (lDiff !== 0) return lDiff;
    const aIsWeb = a.resolverType === 'web_embed' || a.resolverType === 'embed_sniff';
    const bIsWeb = b.resolverType === 'web_embed' || b.resolverType === 'embed_sniff';
    if (aIsWeb !== bIsWeb) {
      return aIsWeb ? 1 : -1;
    }
    const tierDiff = getVodSourceTier(a) - getVodSourceTier(b);
    if (tierDiff !== 0) return tierDiff;
    const dDiff = getEffectiveDownPenalty(a) - getEffectiveDownPenalty(b);
    if (dDiff !== 0) return dDiff;
    const throttleDiff = (isThrottledVodHost(a) ? 1 : 0) - (isThrottledVodHost(b) ? 1 : 0);
    if (throttleDiff !== 0) return throttleDiff;
    const sA = sourcePriority(a);
    const sB = sourcePriority(b);
    const sDiff = sA - sB;
    if (sDiff !== 0) return sDiff;
    const rDiff = resolverPriority(a) - resolverPriority(b);
    if (rDiff !== 0) return rDiff;
    const qDiff = qualityRank(a.quality) - qualityRank(b.quality);
    if (qDiff !== 0) return qDiff;
    const hDiff = getTrackHealthScore(a) - getTrackHealthScore(b);
    if (hDiff !== 0) return hDiff;
    return String(a.id || '').localeCompare(String(b.id || ''));
  });

  return { orderedTracks, getLangScore, sourcePriority, getTrackHealthScore };
}
