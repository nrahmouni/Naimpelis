/**
 * @module server/services/rbtv/rbtvTeamCrestResolver
 * @description Resolves verified official team crests for RBTV+ football matches
 * using our live sports providers (FotMob + ESPN Global scoreboard index) and
 * strips dead/unresolvable RBTV CDN domains (`*.tcrbg61levl.cfd`) so the client
 * never stalls on DNS errors.
 *
 * Strictly enforces category compatibility (never matching women/U23/reserve squads
 * to senior clubs) to prevent wrong crest or fixture associations.
 */
import {
  areFootballFixtureCategoriesCompatible,
  doFootballTeamNamesMatch,
  fetchFotmobDayIndex,
  getMadridDateKey,
  normalizeFootballToken,
} from '../footballHelpers/teamMatchingAndFotmobDay.ts';
import { fetchEspnGlobalDayIndex } from '../footballHelpers/liveScoreFallback.ts';
import type { RbtvLiveMatchItem } from './rbtvProtoDecoder.ts';

interface CrestEntry {
  name: string;
  logoUrl: string;
}

const DEAD_RBTV_LOGO_HOST_RE =
  /(?:^|\.)(?:tcrbg61levl\.cfd|rbtvplus\d+\.skin|fctv33go\.help)$/i;

const CREST_INDEX_TTL_MS = 5 * 60 * 1000;
let cachedIndex: {
  ts: number;
  byExactToken: Map<string, string>;
  entries: CrestEntry[];
} | null = null;
let inFlightBuild: Promise<typeof cachedIndex> | null = null;

export function isDeadRbtvCrestUrl(url?: string | null): boolean {
  const clean = String(url || '').trim();
  if (!clean) return true;
  try {
    const parsed = new URL(clean);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return true;
    return DEAD_RBTV_LOGO_HOST_RE.test(parsed.hostname);
  } catch {
    return true;
  }
}

async function getTeamCrestIndex(): Promise<{
  byExactToken: Map<string, string>;
  entries: CrestEntry[];
}> {
  const now = Date.now();
  if (cachedIndex && now - cachedIndex.ts < CREST_INDEX_TTL_MS) {
    return cachedIndex;
  }
  if (inFlightBuild) {
    const res = await inFlightBuild;
    return res ?? { byExactToken: new Map(), entries: [] };
  }

  inFlightBuild = (async () => {
    const byExactToken = new Map<string, string>();
    const entries: CrestEntry[] = [];
    const seenTokens = new Set<string>();

    const registerTeam = (nameRaw?: string | null, logoRaw?: string | null) => {
      const name = String(nameRaw || '').trim();
      const logo = String(logoRaw || '').trim();
      if (!name || !logo || isDeadRbtvCrestUrl(logo)) return;
      const token = normalizeFootballToken(name);
      if (!token || token.length < 3) return;
      if (!byExactToken.has(token)) {
        byExactToken.set(token, logo);
      }
      if (!seenTokens.has(token)) {
        seenTokens.add(token);
        entries.push({ name, logoUrl: logo });
      }
    };

    const todayKey = getMadridDateKey(0);
    const tomorrowKey = getMadridDateKey(1);
    const yesterdayKey = getMadridDateKey(-1);

    const [fmToday, fmTomorrow, fmYesterday, espnToday, espnTomorrow] = await Promise.all([
      fetchFotmobDayIndex(todayKey).catch(() => []),
      fetchFotmobDayIndex(tomorrowKey).catch(() => []),
      fetchFotmobDayIndex(yesterdayKey).catch(() => []),
      fetchEspnGlobalDayIndex(todayKey).catch(() => []),
      fetchEspnGlobalDayIndex(tomorrowKey).catch(() => []),
    ]);

    for (const m of [...espnToday, ...espnTomorrow]) {
      registerTeam(m.homeTeam, m.homeLogo);
      registerTeam(m.awayTeam, m.awayLogo);
    }
    for (const m of [...fmToday, ...fmTomorrow, ...fmYesterday]) {
      registerTeam(m.homeName, m.homeLogo);
      registerTeam(m.awayName, m.awayLogo);
    }

    cachedIndex = { ts: Date.now(), byExactToken, entries };
    return cachedIndex;
  })().finally(() => {
    inFlightBuild = null;
  });

  const built = await inFlightBuild;
  return built ?? { byExactToken: new Map(), entries: [] };
}

function lookupCrestForTeam(
  teamName: string,
  index: { byExactToken: Map<string, string>; entries: CrestEntry[] }
): string {
  const cleanName = String(teamName || '').trim();
  if (!cleanName) return '';
  const token = normalizeFootballToken(cleanName);
  if (!token) return '';

  const exact = index.byExactToken.get(token);
  if (exact) return exact;

  for (const entry of index.entries) {
    if (!areFootballFixtureCategoriesCompatible(cleanName, entry.name)) continue;
    if (doFootballTeamNamesMatch(cleanName, entry.name)) {
      return entry.logoUrl;
    }
  }
  return '';
}

/**
 * Enriches RBTV+ football matches with verified official crests from ESPN / FotMob
 * and removes broken RBTV CDN crest/competition URLs.
 */
export async function enrichRbtvMatchCrests(
  matches: RbtvLiveMatchItem[]
): Promise<RbtvLiveMatchItem[]> {
  if (!matches.length) return matches;

  let index: { byExactToken: Map<string, string>; entries: CrestEntry[] };
  try {
    index = await Promise.race([
      getTeamCrestIndex(),
      new Promise<{ byExactToken: Map<string, string>; entries: CrestEntry[] }>((resolve) =>
        setTimeout(() => resolve({ byExactToken: new Map(), entries: [] }), 2200)
      ),
    ]);
  } catch {
    index = { byExactToken: new Map(), entries: [] };
  }

  return matches.map((m) => {
    const cleanCompLogo = isDeadRbtvCrestUrl(m.competitionLogoUrl) ? '' : m.competitionLogoUrl;
    const cleanCountryFlag = isDeadRbtvCrestUrl(m.countryFlagUrl) ? '' : m.countryFlagUrl;

    const enrichTeam = (team: RbtvLiveMatchItem['homeTeam']) => {
      if (!team) return null;
      const official = m.sportType === 1 ? lookupCrestForTeam(team.name, index) : '';
      if (official) {
        return { ...team, logoUrl: official };
      }
      return {
        ...team,
        logoUrl: isDeadRbtvCrestUrl(team.logoUrl) ? '' : team.logoUrl,
      };
    };

    return {
      ...m,
      competitionLogoUrl: cleanCompLogo,
      countryFlagUrl: cleanCountryFlag,
      homeTeam: enrichTeam(m.homeTeam),
      awayTeam: enrichTeam(m.awayTeam),
    };
  });
}
