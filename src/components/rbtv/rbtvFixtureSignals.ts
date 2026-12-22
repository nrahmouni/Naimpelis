import type { AppLanguage, SportsMatch, StreamTrack } from '../../types';
import type { RbtvLiveCatalogResponse, RbtvLiveMatchItem, RbtvMatchStreamsResponse } from './rbtvTypes';
import { isNativeRbtvSignal, matchesFootballFixtureIdentity, fixtureKickoffMs, type FootballFixtureTarget } from '../../../shared/footballFixtureIdentity';
import { detectRbtvChannelLang, prioritizeRbtvChannels } from '../../../shared/rbtvChannelPriority';
import { inferEspnLeagueSlugFromRbtv } from '../../../shared/rbtvCompetitionFilters';

export function formatKickoffTime(kickoffMs: number): string {
  if (!kickoffMs || !Number.isFinite(kickoffMs)) return '--:--';
  try {
    const d = new Date(kickoffMs);
    const hh = String(d.getHours()).padStart(2, '0');
    const mm = String(d.getMinutes()).padStart(2, '0');
    return `${hh}:${mm}`;
  } catch {
    return '--:--';
  }
}

function mapRbtvSportToAppSport(sportType: number): SportsMatch['sport'] {
  if (sportType === 1) return 'soccer';
  if (sportType === 2) return 'basketball';
  if (sportType === 3) return 'tennis';
  if (sportType === 7) return 'motor';
  return 'other';
}

export function buildRbtvProxyUrl(rawUrl: string, referer: string): string {
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.startsWith('/')) return trimmed;
  const refParam =
    referer && /^https?:\/\//i.test(referer)
      ? `&referer=${encodeURIComponent(referer)}`
      : '';
  return `/api/hls-proxy/stream.m3u8?url=${encodeURIComponent(trimmed)}${refParam}`;
}

export function buildSportsMatchFromRbtv(
  item: RbtvLiveMatchItem,
  resolved: RbtvMatchStreamsResponse
): SportsMatch {
  const tracks: StreamTrack[] = [];
  const orderedChannels = prioritizeRbtvChannels(resolved.channels || []);

  for (const ch of orderedChannels) {
    const detectedLang = detectRbtvChannelLang(ch.label);
    if (ch.signedPrimaryUrl) {
      tracks.push({
        id: `rbtv-live-${item.matchId}-${ch.streamId}-p`,
        label: `RBTV+ · ${ch.label}`,
        lang: detectedLang,
        quality: 'HD',
        sourceUrl: buildRbtvProxyUrl(ch.signedPrimaryUrl, ch.referer),
        referer: ch.referer,
        resolverType: 'direct_hls',
      });
    }
    ch.signedBackupUrls.forEach((backupUrl, bIdx) => {
      tracks.push({
        id: `rbtv-live-${item.matchId}-${ch.streamId}-b${bIdx}`,
        label: `RBTV+ · ${ch.label} (Mirror ${bIdx + 1})`,
        lang: detectedLang,
        quality: 'HD',
        sourceUrl: buildRbtvProxyUrl(backupUrl, ch.referer),
        referer: ch.referer,
        resolverType: 'direct_hls',
      });
    });
  }

  const competitionLabel = item.countryName
    ? `${item.countryName}: ${item.competitionName}`
    : item.competitionName;
  const inferredLeagueSlug =
    item.sportType === 1
      ? inferEspnLeagueSlugFromRbtv(item.countryName, item.competitionName)
      : undefined;

  return {
    id: `rbtv-match-${item.matchId}`,
    title: item.title,
    competition: competitionLabel,
    sport: mapRbtvSportToAppSport(item.sportType),
    time: item.minuteText || formatKickoffTime(item.kickoffMs),
    isLive: item.phase === 'live',
    channels: tracks,
    matchMeta:
      item.homeTeam && item.awayTeam
        ? {
            homeTeam: item.homeTeam.name,
            awayTeam: item.awayTeam.name,
            homeLogo: item.homeTeam.logoUrl || undefined,
            awayLogo: item.awayTeam.logoUrl || undefined,
            homeScore: item.homeScore !== null ? String(item.homeScore) : undefined,
            awayScore: item.awayScore !== null ? String(item.awayScore) : undefined,
            leagueName: competitionLabel,
            leagueSlug: inferredLeagueSlug,
            statusState: item.phase,
            kickoffMs: item.kickoffMs,
          }
        : undefined,
  };
}


export type RbtvFootballTarget = FootballFixtureTarget & { statusState?: string };

function matchingRbtvFixtures(target: RbtvFootballTarget, matches: readonly RbtvLiveMatchItem[]): RbtvLiveMatchItem[] {
  if (target.statusState !== 'live') return [];
  const candidates = matches.filter(item => {
    // The dedicated board also permits resolving a live event whose stream flag has not updated.
    if (item.sportType !== 1 || item.phase !== 'live' || !Number.isSafeInteger(item.matchId) ||
        item.matchId <= 0 || !item.homeTeam?.name || !item.awayTeam?.name) return false;
    const source = { homeTeam: item.homeTeam.name, awayTeam: item.awayTeam.name,
      competition: item.competitionName, kickoffMs: item.kickoffMs };
    return matchesFootballFixtureIdentity(target, source) ||
      (Boolean(item.countryName) && matchesFootballFixtureIdentity(target,
        { ...source, competition: item.countryName + ': ' + item.competitionName }));
  });
  return [...new Map(candidates.map(m => [m.matchId, m])).values()];
}

export function findUniqueRbtvFootballFixture(
  target: RbtvFootballTarget, matches: readonly RbtvLiveMatchItem[],
): RbtvLiveMatchItem | undefined {
  const unique = matchingRbtvFixtures(target, matches);
  return unique.length === 1 ? unique[0] : undefined;
}

export function canResolveRbtvFootballSignals(target: RbtvFootballTarget): boolean {
  return target.statusState === 'live' && !!target.homeTeam?.trim() && !!target.awayTeam?.trim() &&
    !!(target.leagueName || target.leagueSlug || target.competition || target.groupTitle) &&
    fixtureKickoffMs(target) !== undefined;
}

/** One row per stable signal ID, not per URL: primary, mirror and independent providers remain selectable. */
export function mergeRbtvFootballSignals(existing: readonly StreamTrack[], native: readonly StreamTrack[]): StreamTrack[] {
  const seenIds = new Set<string>();
  const result: StreamTrack[] = [];
  const oldNative = existing.filter(isNativeRbtvSignal);
  const preferred = native.length ? native : oldNative;
  for (const track of [...preferred, ...existing.filter(t => !isNativeRbtvSignal(t))]) {
    if (!track.sourceUrl || seenIds.has(track.id)) continue;
    seenIds.add(track.id); result.push(track);
  }
  return result;
}

/** Keep all same-fixture choices in the player even when preplay skips one.
 * Preplay results are not permission to remove a provider's independently selectable track. */
export function retainSportsPlayerSignals(
  tracks: readonly StreamTrack[], selectedIndex: number, resolvedUrl: string,
  failedIndices: ReadonlySet<number>, discardedUrls: ReadonlySet<string>,
): { tracks: StreamTrack[]; activeIndex: number } {
  const combined = tracks.some(isNativeRbtvSignal);
  const selected = tracks[selectedIndex];
  const visible = tracks.map((track, idx) =>
    idx === selectedIndex ? { ...track, resolvedStreamUrl: resolvedUrl } : track)
    .filter((track, idx) => idx === selectedIndex || combined ||
      (!failedIndices.has(idx) && !discardedUrls.has(track.sourceUrl)));
  return { tracks: visible, activeIndex: Math.max(0, visible.findIndex(t => t.id === selected?.id)) };
}

const CATALOG_TTL_MS = 15_000;
const STREAM_TTL_MS = 10_000;
const catalogCache = new Map<string, { expiresAt: number; work: Promise<RbtvLiveMatchItem[]> }>();
const streamsCache = new Map<string, { expiresAt: number; work: Promise<StreamTrack[]> }>();

function getApiLang(lang: AppLanguage) { return lang === 'en' ? 'en' : 'es'; }

/** The existing RBTV catalog is only queried on a user-initiated football action. */
async function getFootballCatalog(lang: AppLanguage, sportType: 0 | 1): Promise<RbtvLiveMatchItem[]> {
  const apiLang = getApiLang(lang);
  const key = sportType + ':' + apiLang;
  const old = catalogCache.get(key);
  if (old && old.expiresAt > Date.now()) return old.work;
  const work: Promise<RbtvLiveMatchItem[]> = (async () => {
    const res = await fetch('/api/rbtv/live-matches?sportType=' + sportType + '&lang=' + apiLang, { signal: AbortSignal.timeout(12000) });
    const data = await res.json() as RbtvLiveCatalogResponse;
    if (!res.ok || !data.success || !Array.isArray(data.matches)) throw new Error('RBTV catalog unavailable');
    return data.matches;
  })().catch(error => { if (catalogCache.get(key)?.work === work) catalogCache.delete(key); throw error; });
  catalogCache.set(key, { expiresAt: Date.now() + CATALOG_TTL_MS, work });
  return work;
}

/** Same existing provider route as the dedicated RBTV screen, no new resolver. */
export async function fetchRbtvMatchStreamsForItem(item: RbtvLiveMatchItem, lang: AppLanguage, signal?: AbortSignal): Promise<RbtvMatchStreamsResponse> {
  const pathParam = item.relativePath ? '&path=' + encodeURIComponent(item.relativePath) : '';
  const res = await fetch('/api/rbtv/match-streams?matchId=' + item.matchId + '&sportType=' + item.sportType + '&lang=' + getApiLang(lang) + pathParam, {
    signal, cache: 'no-store',
  });
  const data = await res.json().catch(() => null) as RbtvMatchStreamsResponse | null;
  if (!res.ok || !data?.success || data.matchId !== item.matchId || !Array.isArray(data.channels)) {
    throw new Error(data?.error || 'RBTV signal list unavailable');
  }
  return data;
}

export async function resolveRbtvFootballSignals(target: RbtvFootballTarget, lang: AppLanguage): Promise<StreamTrack[]> {
  if (!canResolveRbtvFootballSignals(target)) return [];
  // Use the same all-sports catalogue as the dedicated RBTV screen first.
  const all = await getFootballCatalog(lang, 0).catch(() => []);
  let candidates = matchingRbtvFixtures(target, all);
  if (candidates.length === 0) candidates = matchingRbtvFixtures(target, await getFootballCatalog(lang, 1));
  if (candidates.length !== 1) return [];
  const native = candidates[0];
  const key = native.matchId + ':' + getApiLang(lang);
  const old = streamsCache.get(key);
  if (old && old.expiresAt > Date.now()) return old.work;
  // Bound memory, and never cache signed URLs in the persisted football board.
  for (const [k,v] of streamsCache) if (v.expiresAt <= Date.now()) streamsCache.delete(k);
  const work: Promise<StreamTrack[]> = fetchRbtvMatchStreamsForItem(native, lang, AbortSignal.timeout(20000))
    .then(data => buildSportsMatchFromRbtv(native, data).channels)
    .catch(error => { if (streamsCache.get(key)?.work === work) streamsCache.delete(key); throw error; });
  streamsCache.set(key, { expiresAt: Date.now() + STREAM_TTL_MS, work });
  return work;
}
