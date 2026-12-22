/**
 * @module server/services/rbtv/rbtvTeamCrestResolver
 * @description Resolves verified official team crests for RBTV+ matches using:
 * 1. ESPN Global scoreboard day index (+ FotMob index when reachable)
 * 2. ESPN public team search API (cached, fast official PNG crests)
 * 3. TheSportsDB v1 public API (cached, covers minor/regional clubs)
 * Strips dead/unresolvable RBTV CDN domains (`*.tcrbg61levl.cfd`, etc.) so the
 * client never stalls on DNS errors.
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

interface CrestIndex {
  ts: number;
  byExactToken: Map<string, string>;
  entries: CrestEntry[];
}

interface LogoCacheEntry {
  logoUrl: string;
  ts: number;
}

interface EspnSearchLogo {
  href?: string;
}

interface EspnSearchItem {
  id?: string;
  displayName?: string;
  name?: string;
  sport?: string;
  logos?: EspnSearchLogo[];
}

interface EspnSearchResponse {
  items?: EspnSearchItem[];
}

interface SportsDbTeam {
  strTeam?: string;
  strSport?: string;
  strBadge?: string;
  strLogo?: string;
}

interface SportsDbResponse {
  teams?: SportsDbTeam[] | null;
}

const DEAD_RBTV_LOGO_HOST_RE =
  /(?:^|\.)(?:tcrbg61levl\.cfd|rbtvplus\d+\.skin|fctv33go\.help)$/i;

const CREST_INDEX_TTL_MS = 5 * 60 * 1000;
const TEAM_LOGO_HIT_TTL_MS = 24 * 60 * 60 * 1000;
const TEAM_LOGO_MISS_TTL_MS = 30 * 60 * 1000;
const MAX_TEAM_LOGO_CACHE_SIZE = 2000;
const LOOKUP_REQUEST_TIMEOUT_MS = 2600;
const LOOKUP_BATCH_BUDGET_MS = 2800;
const LOOKUP_CONCURRENCY = 4;
const MAX_SYNC_LOOKUPS_PER_CALL = 24;

const EMPTY_INDEX: CrestIndex = {
  ts: 0,
  byExactToken: new Map<string, string>(),
  entries: [],
};

let cachedIndex: CrestIndex | null = null;
let inFlightBuild: Promise<CrestIndex> | null = null;
const teamLogoCache = new Map<string, LogoCacheEntry>();
const inFlightTeamLookups = new Map<string, Promise<string>>();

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

function getCacheKey(teamName: string, sportType: number): string {
  return `${sportType}:${normalizeFootballToken(teamName)}`;
}

function getCachedTeamLogo(cacheKey: string): string | undefined {
  const hit = teamLogoCache.get(cacheKey);
  if (!hit) return undefined;
  const ttl = hit.logoUrl ? TEAM_LOGO_HIT_TTL_MS : TEAM_LOGO_MISS_TTL_MS;
  if (Date.now() - hit.ts >= ttl) {
    teamLogoCache.delete(cacheKey);
    return undefined;
  }
  return hit.logoUrl;
}

function setCachedTeamLogo(cacheKey: string, logoUrl: string): void {
  if (teamLogoCache.size >= MAX_TEAM_LOGO_CACHE_SIZE) {
    const oldestKey = teamLogoCache.keys().next().value;
    if (oldestKey !== undefined) {
      teamLogoCache.delete(oldestKey);
    }
  }
  teamLogoCache.set(cacheKey, { logoUrl, ts: Date.now() });
}

function cleanSearchQueryCandidates(rawName: string): string[] {
  const trimmed = String(rawName || '').trim();
  if (!trimmed) return [];
  const candidates: string[] = [];
  const add = (val: string) => {
    const c = val.replace(/\s+/g, ' ').trim();
    if (c.length >= 2 && !candidates.includes(c)) {
      candidates.push(c);
    }
  };

  // Strip trailing parenthetical country hints like "Goa (Ind)" or "ATK Mohun Bagan (Ind)"
  const withoutParens = trimmed.replace(/\s*\([^)]{1,12}\)\s*$/g, '').trim();
  // Strip noisy "Final Putri:" style event prefixes when present
  const withoutColonPrefix = withoutParens.replace(/^[^:]{2,24}:\s*/g, '').trim();

  add(withoutColonPrefix);
  add(withoutParens);
  add(trimmed);

  // Strip common commercial sponsor prefix like "ATK Mohun Bagan" -> "Mohun Bagan"
  const withoutPrefix = withoutColonPrefix.replace(/^(?:atk|sc|fc|cf|cd|ud|ac|fk|sk|bk|if)\s+/i, '').trim();
  if (withoutPrefix.length >= 4) {
    add(withoutPrefix);
  }
  return candidates.slice(0, 2);
}

function matchesEspnSport(espnSport: string | undefined, rbtvSportType: number): boolean {
  const s = String(espnSport || '').toLowerCase();
  if (!s) return true;
  if (rbtvSportType === 1) return s === 'soccer';
  if (rbtvSportType === 2) return s === 'basketball';
  if (rbtvSportType === 3) return s === 'football';
  if (rbtvSportType === 4) return s === 'baseball';
  if (rbtvSportType === 5) return s === 'hockey';
  return true;
}

function matchesSportsDbSport(sdbSport: string | undefined, rbtvSportType: number): boolean {
  const s = String(sdbSport || '').toLowerCase();
  if (!s) return false;
  if (rbtvSportType === 1) return s === 'soccer';
  if (rbtvSportType === 2) return s === 'basketball';
  if (rbtvSportType === 3) return s === 'american football';
  if (rbtvSportType === 4) return s === 'baseball';
  if (rbtvSportType === 5) return s === 'ice hockey';
  if (rbtvSportType === 13) return s === 'volleyball';
  return true;
}

function isCandidateNameMatch(queryName: string, candidateName: string): boolean {
  if (!areFootballFixtureCategoriesCompatible(queryName, candidateName)) return false;
  if (doFootballTeamNamesMatch(queryName, candidateName)) return true;

  const qNorm = normalizeFootballToken(queryName.replace(/\s*\([^)]{1,12}\)\s*$/g, ''));
  const cNorm = normalizeFootballToken(candidateName);
  if (!qNorm || !cNorm) return false;
  if (qNorm === cNorm) return true;

  // Allow safe substring match when query has >= 5 chars (e.g. "Zarzis" -> "ES Zarzis",
  // "Esperance Tunis" -> "Esperance de Tunis", "ATK Mohun Bagan" -> "Mohun Bagan Super Giant")
  const qWords = qNorm.split(/\s+/).filter((w) => w.length >= 3 && !/^(atk|fc|cf|sc|ac|fk|sk|es|de|club)$/.test(w));
  const cWords = new Set(cNorm.split(/\s+/).filter(Boolean));
  if (qWords.length > 0 && qWords.every((w) => cWords.has(w))) {
    return true;
  }
  return false;
}

async function fetchEspnTeamSearchLogo(query: string, originalName: string, sportType: number): Promise<string> {
  const url = `https://site.web.api.espn.com/apis/common/v3/search?query=${encodeURIComponent(query)}&limit=4&type=team`;
  try {
    const resp = await fetch(url, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (compatible; RiffanTV/1.0)',
        Accept: 'application/json',
      },
      signal: AbortSignal.timeout(LOOKUP_REQUEST_TIMEOUT_MS),
    });
    if (!resp.ok) return '';
    const data = (await resp.json()) as EspnSearchResponse;
    const items = Array.isArray(data.items) ? data.items : [];
    for (const item of items) {
      if (!matchesEspnSport(item.sport, sportType)) continue;
      const itemName = String(item.displayName || item.name || '').trim();
      if (!itemName || !isCandidateNameMatch(originalName, itemName)) continue;
      const href = String(item.logos?.[0]?.href || '').trim();
      if (href && !isDeadRbtvCrestUrl(href)) {
        return href;
      }
    }
  } catch {
    return '';
  }
  return '';
}

async function fetchSportsDbTeamLogo(query: string, originalName: string, sportType: number): Promise<string> {
  const url = `https://www.thesportsdb.com/api/v1/json/123/searchteams.php?t=${encodeURIComponent(query)}`;
  try {
    const resp = await fetch(url, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (compatible; RiffanTV/1.0)',
        Accept: 'application/json',
      },
      signal: AbortSignal.timeout(LOOKUP_REQUEST_TIMEOUT_MS),
    });
    if (!resp.ok) return '';
    const text = await resp.text();
    if (!text.startsWith('{')) return '';
    const data = JSON.parse(text) as SportsDbResponse;
    const teams = Array.isArray(data.teams) ? data.teams : [];
    for (const team of teams) {
      if (!matchesSportsDbSport(team.strSport, sportType)) continue;
      const teamName = String(team.strTeam || '').trim();
      if (!teamName || !isCandidateNameMatch(originalName, teamName)) continue;
      const badge = String(team.strBadge || team.strLogo || '').trim();
      if (badge && !isDeadRbtvCrestUrl(badge)) {
        return badge;
      }
    }
  } catch {
    return '';
  }
  return '';
}

async function resolveTeamLogoRemote(teamName: string, sportType: number): Promise<string> {
  const cacheKey = getCacheKey(teamName, sportType);
  if (!cacheKey || cacheKey.endsWith(':')) return '';

  const cached = getCachedTeamLogo(cacheKey);
  if (cached !== undefined) return cached;

  const existing = inFlightTeamLookups.get(cacheKey);
  if (existing) return existing;

  const task = (async (): Promise<string> => {
    const queries = cleanSearchQueryCandidates(teamName);
    for (const query of queries) {
      const sdbLogo = await fetchSportsDbTeamLogo(query, teamName, sportType);
      if (sdbLogo) {
        setCachedTeamLogo(cacheKey, sdbLogo);
        return sdbLogo;
      }
      const espnLogo = await fetchEspnTeamSearchLogo(query, teamName, sportType);
      if (espnLogo) {
        setCachedTeamLogo(cacheKey, espnLogo);
        return espnLogo;
      }
    }
    setCachedTeamLogo(cacheKey, '');
    return '';
  })().finally(() => {
    inFlightTeamLookups.delete(cacheKey);
  });

  inFlightTeamLookups.set(cacheKey, task);
  return task;
}

async function runBoundedLookups(
  targets: Array<{ name: string; sportType: number }>,
  budgetMs: number
): Promise<Map<string, string>> {
  const resolved = new Map<string, string>();
  if (!targets.length) return resolved;

  const deadline = Date.now() + budgetMs;
  let cursor = 0;

  const worker = async (): Promise<void> => {
    while (cursor < targets.length && Date.now() < deadline) {
      const idx = cursor++;
      const target = targets[idx];
      if (!target) break;
      const cacheKey = getCacheKey(target.name, target.sportType);
      const logo = await resolveTeamLogoRemote(target.name, target.sportType);
      if (logo) {
        resolved.set(cacheKey, logo);
      }
    }
  };

  const workers = Array.from(
    { length: Math.min(LOOKUP_CONCURRENCY, targets.length) },
    () => worker()
  );
  await Promise.all(workers);
  return resolved;
}

async function getTeamCrestIndex(): Promise<CrestIndex> {
  const now = Date.now();
  if (cachedIndex && now - cachedIndex.ts < CREST_INDEX_TTL_MS) {
    return cachedIndex;
  }
  if (inFlightBuild) {
    return inFlightBuild;
  }

  inFlightBuild = (async (): Promise<CrestIndex> => {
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

    const [espnToday, espnTomorrow, fmToday] = await Promise.all([
      fetchEspnGlobalDayIndex(todayKey).catch(() => []),
      fetchEspnGlobalDayIndex(tomorrowKey).catch(() => []),
      fetchFotmobDayIndex(todayKey).catch(() => []),
    ]);

    for (const m of [...espnToday, ...espnTomorrow]) {
      registerTeam(m.homeTeam, m.homeLogo);
      registerTeam(m.awayTeam, m.awayLogo);
    }
    for (const m of fmToday) {
      registerTeam(m.homeName, m.homeLogo);
      registerTeam(m.awayName, m.awayLogo);
    }

    const built: CrestIndex = { ts: Date.now(), byExactToken, entries };
    cachedIndex = built;
    return built;
  })().finally(() => {
    inFlightBuild = null;
  });

  return inFlightBuild;
}

function lookupCrestForTeam(teamName: string, index: CrestIndex): string {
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
 * Enriches RBTV+ matches with verified official crests from ESPN / FotMob / TheSportsDB
 * and removes broken RBTV CDN crest/competition URLs.
 */
export async function enrichRbtvMatchCrests(
  matches: RbtvLiveMatchItem[]
): Promise<RbtvLiveMatchItem[]> {
  if (!matches.length) return matches;

  let index: CrestIndex;
  try {
    index = await Promise.race([
      getTeamCrestIndex(),
      new Promise<CrestIndex>((resolve) =>
        setTimeout(() => resolve(EMPTY_INDEX), 1800)
      ),
    ]);
  } catch {
    index = EMPTY_INDEX;
  }

  // First pass: collect matches missing crests (prioritizing live matches first)
  const prioritized = [...matches].sort((a, b) => {
    const rank = (phase: RbtvLiveMatchItem['phase']) =>
      phase === 'live' ? 0 : phase === 'upcoming' ? 1 : 2;
    return rank(a.phase) - rank(b.phase);
  });

  const remoteLookupMap = new Map<string, string>();
  const missingTargets: Array<{ name: string; sportType: number }> = [];
  const seenMissing = new Set<string>();

  for (const m of prioritized) {
    for (const team of [m.homeTeam, m.awayTeam]) {
      if (!team?.name) continue;
      if (!isDeadRbtvCrestUrl(team.logoUrl)) continue;
      const fromIndex = m.sportType === 1 ? lookupCrestForTeam(team.name, index) : '';
      if (fromIndex) continue;

      const cacheKey = getCacheKey(team.name, m.sportType);
      const cached = getCachedTeamLogo(cacheKey);
      if (cached !== undefined) {
        if (cached) remoteLookupMap.set(cacheKey, cached);
        continue;
      }

      if (!seenMissing.has(cacheKey)) {
        seenMissing.add(cacheKey);
        missingTargets.push({ name: team.name, sportType: m.sportType });
      }
    }
  }

  if (missingTargets.length > 0) {
    const syncTargets = missingTargets.slice(0, MAX_SYNC_LOOKUPS_PER_CALL);
    const fetched = await runBoundedLookups(syncTargets, LOOKUP_BATCH_BUDGET_MS);
    for (const [k, v] of fetched.entries()) {
      remoteLookupMap.set(k, v);
    }

    // Warm remaining upcoming teams silently in background so next poll has them cached
    const overflowTargets = missingTargets.slice(MAX_SYNC_LOOKUPS_PER_CALL, MAX_SYNC_LOOKUPS_PER_CALL + 16);
    if (overflowTargets.length > 0) {
      void runBoundedLookups(overflowTargets, 5000).catch(() => {});
    }
  }

  return matches.map((m) => {
    const cleanCompLogo = isDeadRbtvCrestUrl(m.competitionLogoUrl) ? '' : m.competitionLogoUrl;
    const cleanCountryFlag = isDeadRbtvCrestUrl(m.countryFlagUrl) ? '' : m.countryFlagUrl;

    const enrichTeam = (team: RbtvLiveMatchItem['homeTeam']) => {
      if (!team) return null;
      if (!isDeadRbtvCrestUrl(team.logoUrl)) return team;

      const official = m.sportType === 1 ? lookupCrestForTeam(team.name, index) : '';
      if (official) {
        return { ...team, logoUrl: official };
      }

      const remote = remoteLookupMap.get(getCacheKey(team.name, m.sportType));
      if (remote) {
        return { ...team, logoUrl: remote };
      }

      return { ...team, logoUrl: '' };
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
