import type { AppLanguage, FootballMatchboardItem, SportsMatch, StreamTrack } from '../../types';
import type { RbtvLiveCatalogResponse, RbtvLiveMatchItem, RbtvMatchStreamsResponse } from './rbtvTypes';
import { isNativeRbtvSignal, matchesFootballFixtureIdentity } from '../../../shared/footballFixtureIdentity';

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

  for (const ch of resolved.channels) {
    if (ch.signedPrimaryUrl) {
      tracks.push({
        id: `rbtv-live-${item.matchId}-${ch.streamId}-p`,
        label: `RBTV+ · ${ch.label}`,
        lang: 'UND',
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
        lang: 'UND',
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
            statusState: item.phase,
            kickoffMs: item.kickoffMs,
          }
        : undefined,
  };
}


export function findUniqueRbtvFootballFixture(
  target: FootballMatchboardItem, matches: readonly RbtvLiveMatchItem[],
): RbtvLiveMatchItem | undefined {
  if (target.statusState !== 'live') return;
  const candidates = matches.filter(item => {
    if (item.sportType !== 1 || item.phase !== 'live' || !item.hasStream ||
        !item.homeTeam?.name || !item.awayTeam?.name) return false;
    const source = { homeTeam: item.homeTeam.name, awayTeam: item.awayTeam.name,
      competition: item.competitionName, kickoffMs: item.kickoffMs };
    return matchesFootballFixtureIdentity(target, source) ||
      (Boolean(item.countryName) && matchesFootballFixtureIdentity(target,
        { ...source, competition: item.countryName + ': ' + item.competitionName }));
  });
  const unique = new Map(candidates.map(m => [m.matchId, m]));
  return unique.size === 1 ? [...unique.values()][0] : undefined;
}

/** Preserve every distinct source (including mirrors), retain other providers, and
 * never change the normal football match's identity or statistics. */
export function mergeRbtvFootballSignals(existing: readonly StreamTrack[], native: readonly StreamTrack[]): StreamTrack[] {
  const seenIds = new Set<string>();
  const seenUrls = new Set<string>();
  const result: StreamTrack[] = [];
  for (const track of [...native, ...existing.filter(t => !isNativeRbtvSignal(t))]) {
    if (!track.sourceUrl || seenUrls.has(track.sourceUrl) || seenIds.has(track.id)) continue;
    seenIds.add(track.id); seenUrls.add(track.sourceUrl); result.push(track);
  }
  return result;
}

const CATALOG_TTL_MS = 15_000;
const STREAM_TTL_MS = 10_000;
const catalogCache = new Map<string, { expiresAt: number; work: Promise<RbtvLiveMatchItem[]> }>();
const streamsCache = new Map<string, { expiresAt: number; work: Promise<StreamTrack[]> }>();

function getApiLang(lang: AppLanguage) { return lang === 'en' ? 'en' : 'es'; }

/** The existing RBTV catalog is only queried on a user-initiated football action. */
async function getFootballCatalog(lang: AppLanguage): Promise<RbtvLiveMatchItem[]> {
  const apiLang = getApiLang(lang);
  const old = catalogCache.get(apiLang);
  if (old && old.expiresAt > Date.now()) return old.work;
  const work: Promise<RbtvLiveMatchItem[]> = (async () => {
    const res = await fetch('/api/rbtv/live-matches?sportType=1&lang=' + apiLang, { signal: AbortSignal.timeout(6000) });
    const data = await res.json() as RbtvLiveCatalogResponse;
    if (!res.ok || !data.success || !Array.isArray(data.matches)) throw new Error('RBTV catalog unavailable');
    return data.matches;
  })().catch(error => { if (catalogCache.get(apiLang)?.work === work) catalogCache.delete(apiLang); throw error; });
  catalogCache.set(apiLang, { expiresAt: Date.now() + CATALOG_TTL_MS, work });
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

export async function resolveRbtvFootballSignals(target: FootballMatchboardItem, lang: AppLanguage): Promise<StreamTrack[]> {
  if (target.statusState !== 'live') return [];
  const catalog = await getFootballCatalog(lang);
  const native = findUniqueRbtvFootballFixture(target, catalog);
  if (!native) return [];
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
