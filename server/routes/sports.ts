/**
 * @module server/routes/sports
 * @description Live sports agenda feeds (24/7 multiplexes, StreamXHD, RojaDirecta), ESPN + FotMob scoreboards, football matchboard, and live match telemetry.
 */
import type { Express } from 'express';
import { applyEdgeCacheHeaders } from '../middleware/errorHandler.ts';
import { logger } from '../utils/logger.ts';
import {
  areFootballFixtureCategoriesCompatible,
  getRegionLabelFromCcode as getFotmobRegionLabel,
  doFootballTeamNamesMatch,
  fetchFotmobDayIndex,
  fetchRealFootballMatchDetails,
} from '../services/footballLiveService.ts';
import { subscribeMatchEventsStream } from '../services/liveGoalStreamService.ts';
import {
  fetchEspnGlobalDayIndex,
  fetchLiveScoreLiveIndex,
  findEspnGlobalMatchInPool,
  findLiveScoreMatchInPool,
  normalizeSpanishLiveStatusLabel,
} from '../services/footballHelpers/liveScoreFallback.ts';
import { channelHealthMonitor, probeChannelTrack } from '../services/channelHealthMonitor.ts';
import {
  dispatchFootballBoardAlerts,
  startFootballGoalPushWatcher,
} from '../services/footballGoalPushService.ts';
import {
  getPermanent247SportsMatches,
  SOCCER_BOARD_LEAGUES,
  type SoccerLeagueFeedDef,
} from './sportsHelpers/sportsChannels247.ts';
import { fetchLiveSportsAgendaFeeds } from './sportsHelpers/sportsAgendaScraper.ts';
import { attachAuthorizedSportsSignals, attachAuthorizedSportsSignalsToMatches, getAuthorizedSportsSignals, isAuthorizedRbtvTrack } from '../services/rbtv/authorizedSportsFeed.ts';
import { isRetiredOctopusSportsSignal } from '../../shared/retiredLiveSignals.ts';
import {
  formatCanonicalKickoffTime,
  resolveCanonicalMatchState,
  sanitizeMatchScoreValue,
} from '../../shared/sportsMatchState.ts';
import {
  normalizeTeamToken,
  resolveTeamBadgeUrl,
  doesScrapedEventMatchFixture,
  buildFootballMatchChannels,
  buildVerifiedTvGuideSummary,
  resolveVerifiedSpanishBroadcasterBadge,
  isFeaturedSpanishClubMatch,
  sortTracksWithDaznPriority,
  sanitizeScrapedChannelLabel,
  resolvePreferredSportsTrackLang,
  type PreferredSportsTrackLang,
} from './sportsHelpers/footballTeamMatcher.ts';
import {
  fetchExtendedFootballCalendar,
  formatDateLabelInTimeZone,
  formatKickoffTimeInTimeZone,
  formatSpanishMatchdayLabel,
  getDateKeyInTimeZone,
  resolveCalendarScopeMode,
  sanitizeTimeZone,
  translateFootballStatusLabel,
} from './sportsHelpers/upcomingCalendarHelper.ts';
import { ensureEpgScheduleReady, extractEspnCompBroadcastNames, runWithConcurrency, verifySingleFixtureTvSchedule } from '../services/tvScheduleVerifier.ts';
import { fetchLeagueStandings } from '../services/footballHelpers/standingsParser.ts';
import { TDT_DAZN_AND_MOVISTAR_SPORTS_CHANNELS } from '../data/tdtDaznSportsChannels.ts';
import { TDT_NATIONAL_AND_PAY_CHANNELS } from '../data/tdtNationalAndPayChannels.ts';
import { registerChiringuitoRoutes } from './chiringuitoRoutes.ts';
import { extractLiveSportsHlsDirect } from '../extractors/sportsExtractor.ts';
import { livePushHub } from '../services/livePushHub.ts';
import { getHydratedHkTwLiveChannels } from '../services/providers/asianSportsBroadcasters.ts';
import {
  findWarmSportsChannelTracks,
  getAllWarmProviderCatalogs,
  onWarmCatalogUpdated,
  waitForWarmLiveCatalogs,
} from '../services/providers/xtreamMultiProviderService.ts';
import { getOrGenerateMatchStats } from '../services/matchStatsService.ts';
import { fetchFutbolVivoCatalog } from '../services/futbolVivoService.ts';
import { redisGetJson, redisSetJson } from '../db/redisClient.ts';
import {
  getOrRevalidateV1,
  REDIS_V1_KEYS,
  REDIS_V1_TTL_SECONDS,
} from '../services/redisCatalogCache.ts';
import {
  getLeagueStandingsCached,
  getMatchCenterInsightsCached,
  getSportsNewsFeedCached,
  loadFallbackBoardMatchesFromPostgres,
  persistBoardMatchesToPostgres,
} from '../services/sportsEditorialService.ts';

interface CachedFootballBoardEnvelope {
  dateKey: string;
  matches: unknown[];
  ts: number;
  warmCount: number;
}

const championsHubCache = new Map<string, { payload: any; ts: number }>();

let cachedSportsSchedule: { matches: any[]; ts: number } | null = null;
let liveScoresCache: { matches: any[]; ts: number } | null = null;
let cachedFootballBoard: { dateKey: string; matches: any[]; ts: number } | null = null;
const inFlightFootballBoards = new Map<string, Promise<{ dateKey: string; matches: any[] }>>();

export { getPermanent247SportsMatches, fetchLiveSportsAgendaFeeds };

export function getCachedSportsMatches(): any[] {
  return cachedSportsSchedule?.matches || [];
}

export function getCachedFootballBoardSnapshot(): { dateKey: string; matches: any[]; ts: number } | null {
  return cachedFootballBoard;
}

const BLOCKED_1001_TRACK_RE = /(?:^|[^0-9])1001(?:[^0-9]|$)/i;
const THIRD_PARTY_SCRAPER_TRACK_RE =
  /(?:streamxhd\.sbs|streamxhd1\.com|footunder\.online|tilinhd|rojadirecta)/i;

function isBlocked1001Track(ch: { label?: string; sourceUrl?: string } | null | undefined): boolean {
  if (!ch) return true;
  return (
    BLOCKED_1001_TRACK_RE.test(String(ch.label || '')) ||
    /\b1001\b/i.test(String(ch.sourceUrl || ''))
  );
}

export function orderBoardChannels(
  channels: any[],
  leagueSlug?: string,
  preferredLang: PreferredSportsTrackLang = 'ES'
) {
  const clean = (channels || []).filter(
    (c: any) => !isBlocked1001Track(c) && !isRetiredOctopusSportsSignal(c)
  );
  const healthChecked = channelHealthMonitor.prioritizeTracks(clean);
  const alive = healthChecked.filter((c: any) => c.health?.status !== 'down');
  const down = healthChecked.filter((c: any) => c.health?.status === 'down');
  const prioritized = sortTracksWithDaznPriority(alive, leagueSlug, preferredLang);
  const healthRank = (c: any) => {
    const st = c?.health?.status;
    if (st === 'up') return 0;
    if (st === 'degraded') return 1;
    return 2; // unknown / unchecked
  };
  const matchSourcePriority = (c: any) => {
    const idLow = String(c?.id || '').toLowerCase();
    const lblLow = String(c?.label || '').toLowerCase();
    const srcLow = String(c?.sourceUrl || '').toLowerCase();
    if (
      srcLow.startsWith('/api/futbolvivo/') ||
      idLow.includes('futbolvivo') ||
      lblLow.includes('futbolvivo')
    ) {
      return 0;
    }
    if (
      idLow.includes('-rbtv-') ||
      lblLow.startsWith('rbtv+') ||
      /\brbtv\b/i.test(lblLow)
    ) {
      return 1;
    }
    return 2;
  };
  const langOrder = (c: any) => {
    const l = String(c?.lang || 'ES').toUpperCase();
    if (preferredLang === 'EN') return l === 'EN' ? 0 : l === 'ES' ? 1 : 2;
    if (preferredLang === 'ZH') return l === 'ZH' ? 0 : l === 'HK' || l === 'TW' ? 1 : l === 'ES' ? 2 : 3;
    return l === 'ES' || l === 'CAT' ? 0 : l === 'EN' ? 1 : 2;
  };
  const indexed = prioritized.map((c: any, idx: number) => ({
    c,
    idx,
    matchPrio: matchSourcePriority(c),
    authorizedRank: isAuthorizedRbtvTrack(c) ? 0 : 1,
    langRank: langOrder(c),
    hRank: healthRank(c),
    latBucket: healthRank(c) === 0 ? Math.floor(Number(c?.health?.latencyMs || 1200) / 400) : 0,
  }));
  indexed.sort(
    (a, b) =>
      // Compare measured health across event feeds before choosing a brand.
      // Generic 24/7 stations must not displace a fixture-specific feed.
      Number(a.matchPrio === 2) - Number(b.matchPrio === 2) ||
      a.hRank - b.hRank ||
      a.authorizedRank - b.authorizedRank ||
      a.langRank - b.langRank ||
      b.matchPrio - a.matchPrio ||
      a.latBucket - b.latBucket ||
      a.idx - b.idx
  );
  return [...indexed.map((x) => x.c), ...down];
}

const STREAMXHD_CODE_TO_FLAG_ISO: Record<string, string> = {
  ES: 'es', ESP: 'es', SP: 'es', ESPAÑA: 'es', ESPANA: 'es',
  ENG: 'gb-eng', ING: 'gb-eng', UK: 'gb-eng', GBR: 'gb-eng', EN: 'gb-eng', INGLATERRA: 'gb-eng',
  SCO: 'gb-sct', ESC: 'gb-sct', ESCOCIA: 'gb-sct',
  WAL: 'gb-wls', GAL: 'gb-wls',
  ALE: 'de', GER: 'de', DEU: 'de', DE: 'de', ALEMANIA: 'de',
  FRA: 'fr', FR: 'fr', FRANCIA: 'fr',
  ITA: 'it', IT: 'it', ITALIA: 'it',
  POR: 'pt', PT: 'pt', PORTUGAL: 'pt',
  TUR: 'tr', TR: 'tr', TURQUÍA: 'tr', TURQUIA: 'tr',
  NED: 'nl', HOL: 'nl', NL: 'nl',
  BEL: 'be', BE: 'be', BÉLGICA: 'be', BELGICA: 'be',
  SUI: 'ch', CHE: 'ch',
  AUT: 'at', AT: 'at', AUSTRIA: 'at',
  DEN: 'dk', DIN: 'dk', DK: 'dk',
  SWE: 'se', SUE: 'se', SE: 'se',
  NOR: 'no', NO: 'no',
  POL: 'pl', PL: 'pl', POLONIA: 'pl',
  GRE: 'gr', GR: 'gr', GRECIA: 'gr',
  RUS: 'ru', RU: 'ru',
  UKR: 'ua', UCR: 'ua', UA: 'ua',
  CRO: 'hr', HR: 'hr',
  CZE: 'cz', CZ: 'cz',
  ROU: 'ro', RUM: 'ro', RO: 'ro',
  HUN: 'hu', HU: 'hu',
  SRB: 'rs', SER: 'rs', RS: 'rs',
  COL: 'co', COLOMBIA: 'co', ARG: 'ar', ARGENTINA: 'ar',
  MEX: 'mx', MÉXICO: 'mx', MEXICO: 'mx',
  CHL: 'cl', CHI: 'cl', CHILE: 'cl',
  PER: 'pe', PERÚ: 'pe', PERU: 'pe',
  BRA: 'br', BRASIL: 'br', URU: 'uy', URUGUAY: 'uy',
  ECU: 'ec', ECUA: 'ec', ECUADOR: 'ec',
  PAR: 'py', VEN: 've', BOL: 'bo',
  USA: 'us', EEUU: 'us', CAN: 'ca',
  MAR: 'ma', MOR: 'ma', EGY: 'eg', ALG: 'dz', TUN: 'tn', NGA: 'ng', SEN: 'sn',
  SAU: 'sa', KSA: 'sa', QAT: 'qa', UAE: 'ae', EAU: 'ae',
  JPN: 'jp', KOR: 'kr', AUS: 'au',
  EUR: 'eu', EUROPA: 'eu', UEFA: 'eu', UCL: 'eu', UEL: 'eu', UECL: 'eu',
};

function resolveSportsFlagIso(codeUpper: string, leagueTxt: string): string {
  const mapped = STREAMXHD_CODE_TO_FLAG_ISO[codeUpper];
  if (mapped) return mapped;
  if (codeUpper === 'CH') {
    return /champions/i.test(leagueTxt) ? 'eu' : 'ch';
  }
  const low = leagueTxt.toLowerCase();
  if (/\b(?:laliga|la liga|copa del rey|hypermotion|supercopa de espa|rfef)\b/.test(low)) return 'es';
  if (/\b(?:premier league|championship|fa cup|carabao|efl|league one|league two)\b/.test(low)) return 'gb-eng';
  if (/\b(?:bundesliga|dfb[\s-]*pokal)\b/.test(low)) return 'de';
  if (/\b(?:serie [ab]|coppa italia)\b/.test(low)) return 'it';
  if (/\b(?:ligue [12]|coupe de france)\b/.test(low)) return 'fr';
  if (/\b(?:primeira liga|liga portugal)\b/.test(low)) return 'pt';
  if (/\b(?:eredivisie|knvb)\b/.test(low)) return 'nl';
  if (/\b(?:super lig|süper lig|superliga turqu)\b/.test(low)) return 'tr';
  if (/\b(?:ligapro|serie a ecuador)\b/.test(low)) return 'ec';
  if (/\b(?:liga betplay)\b/.test(low)) return 'co';
  if (/\b(?:liga mx)\b/.test(low)) return 'mx';
  if (/\b(?:brasileirao|brasileir|copa do brasil)\b/.test(low)) return 'br';
  if (/\b(?:liga profesional|copa argentina|primera nacional)\b/.test(low)) return 'ar';
  if (/\b(?:champions league|europa league|conference league|nations league|eurocopa)\b/.test(low)) return 'eu';
  return 'un';
}

function shiftDateKey(dateKey: string, deltaDays: number): string {
  const y = Number(dateKey.slice(0, 4));
  const m = Number(dateKey.slice(4, 6)) - 1;
  const d = Number(dateKey.slice(6, 8));
  const shifted = new Date(Date.UTC(y, m, d + deltaDays, 12, 0, 0));
  return shifted.toISOString().slice(0, 10).replace(/-/g, '');
}

const footballBoardByTzDateCache = new Map<
  string,
  { dateKey: string; matches: any[]; ts: number; warmCount?: number }
>();

onWarmCatalogUpdated(() => {
  for (const [key, entry] of footballBoardByTzDateCache.entries()) {
    footballBoardByTzDateCache.set(key, {
      ...entry,
      ts: Math.min(entry.ts, Date.now() - 25 * 1000),
    });
  }
  championsHubCache.clear();
  cachedSportsSchedule = null;
});

export async function getFootballBoardMatches(opts?: {
  date?: string;
  calendar?: string;
  league?: string;
  team?: string;
  lang?: string;
  tz?: string;
  forceRefresh?: boolean;
}): Promise<{ dateKey: string; timeZone: string; calendarScope?: string; matches: any[] }> {
  const safeTz = sanitizeTimeZone(opts?.tz);
  const requestedDate = String(opts?.date || '').replace(/\D/g, '').slice(0, 8);
  const localToday = getDateKeyInTimeZone(new Date(), safeTz);
  const dateKey = requestedDate.length === 8 ? requestedDate : localToday;
  const isToday = dateKey === localToday;
  const cacheTtlMs = isToday ? 18 * 1000 : 2 * 60 * 1000;
  const preferredLang = resolvePreferredSportsTrackLang(opts?.lang);

  const calendarScope = resolveCalendarScopeMode({
    calendar: typeof opts?.calendar === 'string' ? opts.calendar : '',
    league: typeof opts?.league === 'string' ? opts.league : '',
    team: typeof opts?.team === 'string' ? opts.team : '',
  });

  if (calendarScope) {
    const redisKey = REDIS_V1_KEYS.sportsBoard(calendarScope.key, localToday, preferredLang);
    try {
      const swr = await getOrRevalidateV1<any[]>({
        key: redisKey,
        ttlSeconds: 300,
        staleSeconds: 6 * 3600,
        skipCache: Boolean(opts?.forceRefresh),
        fetcher: async () => {
          const liveFeeds = await Promise.race([
              fetchLiveSportsAgendaFeeds().catch(() => ({
                rojaMatches: [],
                streamXhdFootball: [],
              })),
              new Promise<{ rojaMatches: any[]; streamXhdFootball: any[] }>((resolve) => {
                const t = setTimeout(() => resolve({ rojaMatches: [], streamXhdFootball: [] }), 900);
                t.unref?.();
              }),
            ]);
          let raceTimer: ReturnType<typeof setTimeout> | null = null;
          const calendarItems = await Promise.race([
            fetchExtendedFootballCalendar(calendarScope, liveFeeds.rojaMatches, safeTz),
            new Promise<any[]>((resolve) => {
              raceTimer = setTimeout(() => resolve([]), 8500);
              raceTimer.unref?.();
            }),
          ]).finally(() => {
            if (raceTimer) clearTimeout(raceTimer);
          });
          const resolvedItems =
            calendarItems.length > 0
              ? calendarItems
              : await loadFallbackBoardMatchesFromPostgres(calendarScope.key).catch(() => []);
          if (resolvedItems.length === 0) {
            // Never cache empty arrays into L1/Redis when ESPN or timeout temporarily returned 0 fixtures.
            throw new Error(`empty_calendar_scope:${calendarScope.key}`);
          }
          const prioritized = resolvedItems.map((m) => ({
            ...m,
            channels: orderBoardChannels(
              (m.channels || []).filter((c: any) => !isAuthorizedRbtvTrack(c)),
              typeof m.leagueSlug === 'string' ? m.leagueSlug : undefined,
              preferredLang
            ),
          }));
          void persistBoardMatchesToPostgres(prioritized).catch(() => {});
          return prioritized;
        },
      });
      return {
        dateKey,
        timeZone: safeTz,
        calendarScope: calendarScope.key,
        matches: attachAuthorizedSportsSignalsToMatches(swr.data, await getAuthorizedSportsSignals()).map(m => ({
          ...m,
          channels: orderBoardChannels(
            m.channels,
            typeof m.leagueSlug === 'string' ? m.leagueSlug : undefined,
            preferredLang
          ),
        })),
      };
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : String(err || '');
      if (!errMsg.startsWith('empty_calendar_scope:')) {
        logger.warn({ err, scope: calendarScope.key }, 'extended_football_calendar_error');
      }
      const pgFallback = await loadFallbackBoardMatchesFromPostgres(calendarScope.key).catch(() => []);
      return {
        dateKey,
        timeZone: safeTz,
        calendarScope: calendarScope.key,
        matches: attachAuthorizedSportsSignalsToMatches(pgFallback, await getAuthorizedSportsSignals()).map(m => ({
          ...m,
          channels: orderBoardChannels(
            m.channels,
            typeof m.leagueSlug === 'string' ? m.leagueSlug : undefined,
            preferredLang
          ),
        })),
      };
    }
  }

  const authorizedSignals = isToday ? await getAuthorizedSportsSignals() : [];

  const staleWindowMs = isToday ? 6 * 60 * 60 * 1000 : 12 * 60 * 60 * 1000;
  const localizeAndPrioritizeBoard = (matches: any[]) =>
    attachAuthorizedSportsSignalsToMatches(matches, authorizedSignals).map((m) => {
      const hasValidKickoff = Number(m.kickoffMs || 0) > 0;
      const d = hasValidKickoff ? new Date(m.kickoffMs) : m.kickoffIso ? new Date(m.kickoffIso) : null;
      const localizedTime =
        d && !Number.isNaN(d.getTime()) ? formatKickoffTimeInTimeZone(d, safeTz) : m.kickoffTime;
      const localizedDateLabel =
        d && !Number.isNaN(d.getTime())
          ? formatDateLabelInTimeZone(d, safeTz, localToday)
          : m.kickoffDateLabel;
      let fixedFlagUrl = m.regionFlagUrl;
      if (typeof fixedFlagUrl === 'string' && fixedFlagUrl.includes('/un.png')) {
        const prefixCode = String(m.regionName || String(m.groupTitle || '').split(':')[0] || '').trim().toUpperCase();
        const inferredIso = resolveSportsFlagIso(prefixCode, String(m.leagueName || m.groupTitle || ''));
        if (inferredIso !== 'un') {
          fixedFlagUrl = `https://flagcdn.com/w40/${inferredIso}.png`;
        }
      }
      return {
        ...m,
        regionFlagUrl: fixedFlagUrl,
        kickoffTime: localizedTime,
        kickoffDateLabel: localizedDateLabel,
        channels: orderBoardChannels(m.channels, m.leagueSlug, preferredLang),
      };
    });

  const flightKey = `${dateKey}:${safeTz}`;
  const triggerSingleFlightFetch = () => {
    const existing = inFlightFootballBoards.get(flightKey);
    if (existing) return existing;
    const job = fetchAndCacheFootballBoard({
      dateKey,
      isToday,
      localToday,
      timeZone: safeTz,
      preferredLang,
    }).finally(() => {
      if (inFlightFootballBoards.get(flightKey) === job) {
        inFlightFootballBoards.delete(flightKey);
      }
    });
    inFlightFootballBoards.set(flightKey, job);
    return job;
  };

  const currentWarmLiveCount = getAllWarmProviderCatalogs().filter(
    (c) => c.liveStreams.length > 0
  ).length;
  const cachedEntry = footballBoardByTzDateCache.get(flightKey);
  const cacheUnderWarmed =
    cachedEntry && (cachedEntry.warmCount || 0) < Math.min(4, currentWarmLiveCount);
  if (!opts?.forceRefresh && cachedEntry && cachedEntry.dateKey === dateKey) {
    const ageMs = Date.now() - cachedEntry.ts;
    if (!cacheUnderWarmed && ageMs < cacheTtlMs) {
      return { dateKey, timeZone: safeTz, matches: localizeAndPrioritizeBoard(cachedEntry.matches) };
    }
    if (ageMs < staleWindowMs && cachedEntry.matches.length > 0) {
      void triggerSingleFlightFetch().catch(() => undefined);
      return { dateKey, timeZone: safeTz, matches: localizeAndPrioritizeBoard(cachedEntry.matches) };
    }
  }

  if (!opts?.forceRefresh && !process.env.VITEST && process.env.NODE_ENV !== 'test') {
    const redisBoard = await redisGetJson<CachedFootballBoardEnvelope>(
      `sports:football-board:${flightKey}`
    ).catch(() => null);
    if (
      redisBoard &&
      redisBoard.dateKey === dateKey &&
      Array.isArray(redisBoard.matches) &&
      redisBoard.matches.length > 0
    ) {
      footballBoardByTzDateCache.set(flightKey, redisBoard as typeof cachedEntry extends undefined ? never : NonNullable<typeof cachedEntry>);
      if (Date.now() - redisBoard.ts >= cacheTtlMs) {
        void triggerSingleFlightFetch().catch(() => undefined);
      }
      return {
        dateKey,
        timeZone: safeTz,
        matches: localizeAndPrioritizeBoard(redisBoard.matches),
      };
    }
  }

  const board = await triggerSingleFlightFetch();
  return { dateKey: board.dateKey, timeZone: safeTz, matches: localizeAndPrioritizeBoard(board.matches) };
}

export async function prewarmTodayFootballBoard(): Promise<void> {
  try {
    const board = await getFootballBoardMatches({ lang: 'ES' });
    if (Array.isArray(board.matches) && board.matches.length > 0) {
      void persistBoardMatchesToPostgres(board.matches).catch(() => {});
    }
    // Pre-warm flagship competition scopes sequentially in the background to avoid cold-boot ESPN/DNS contention
    void (async () => {
      for (const scope of ['laliga', 'barca_madrid', 'champions'] as const) {
        await getFootballBoardMatches({ calendar: scope, lang: 'ES' }).catch(() => undefined);
      }
      await Promise.allSettled([
        getLeagueStandingsCached('esp.1'),
        getLeagueStandingsCached('uefa.champions'),
        getSportsNewsFeedCached('all'),
      ]);
    })();
    const topTracks = (board.matches || [])
      .filter((m: any) => m.statusState === 'live' || isFeaturedSpanishClubMatch(m.homeTeam || '', m.awayTeam || ''))
      .slice(0, 3)
      .flatMap((m: any) => (Array.isArray(m.channels) ? m.channels.slice(0, 1) : []))
      .map((ch: any) => String(ch?.sourceUrl || '').trim())
      .filter((u: string) => u.startsWith('http'));
    if (topTracks.length > 0) {
      void Promise.allSettled(
        Array.from(new Set(topTracks)).slice(0, 3).map((u) => extractLiveSportsHlsDirect(u))
      );
    }
  } catch {
    // non-fatal background prewarm
  }
}

export async function getLiveVoiceMatches() {
  if (cachedSportsSchedule && cachedSportsSchedule.matches.length > 0) {
    return cachedSportsSchedule.matches;
  }
  const permanent = getPermanent247SportsMatches();
  try {
    const { rojaMatches } = await fetchLiveSportsAgendaFeeds();
    return [...permanent, ...rojaMatches];
  } catch {
    return permanent;
  }
}

async function fetchAndCacheFootballBoard(opts: {
  dateKey: string;
  isToday: boolean;
  localToday: string;
  timeZone: string;
  preferredLang: PreferredSportsTrackLang;
}): Promise<{ dateKey: string; matches: any[] }> {
  const { dateKey, isToday, localToday, timeZone, preferredLang } = opts;

    try {
      const fetchEspnDates = isToday
        ? [shiftDateKey(dateKey, -1), dateKey]
        : timeZone === 'Europe/Madrid'
        ? [dateKey]
        : [shiftDateKey(dateKey, -1), dateKey, shiftDateKey(dateKey, 1)];

      const hasWarmLiveAlready = getAllWarmProviderCatalogs().some(
        (c) => c.liveStreams.length > 0
      );

      const [
        liveFeeds,
        fotmobMatches,
        fotmobYesterdayMatches,
        liveScoreItems,
        espnGlobalItems,
        _epgReady,
        _warmLiveReady,
        _futbolVivoReady,
        ...responses
      ] = await Promise.all([
        isToday
          ? Promise.race([
              fetchLiveSportsAgendaFeeds(),
              new Promise<{ rojaMatches: any[]; streamXhdFootball: any[] }>((resolve) =>
                setTimeout(() => resolve({ rojaMatches: [], streamXhdFootball: [] }), 2200)
              ),
            ])
          : Promise.resolve({ rojaMatches: [], streamXhdFootball: [] }),
        Promise.race([
          fetchFotmobDayIndex(dateKey).catch(() => []),
          new Promise<any[]>((resolve) => setTimeout(() => resolve([]), 2000)),
        ]),
        isToday
          ? Promise.race([
              fetchFotmobDayIndex(shiftDateKey(dateKey, -1)).catch(() => []),
              new Promise<any[]>((resolve) => setTimeout(() => resolve([]), 1800)),
            ])
          : Promise.resolve([] as any[]),
        isToday
          ? Promise.race([
              fetchLiveScoreLiveIndex().catch(() => []),
              new Promise<any[]>((resolve) => setTimeout(() => resolve([]), 2000)),
            ])
          : Promise.resolve([] as any[]),
        isToday
          ? Promise.race([
              Promise.all([
                fetchEspnGlobalDayIndex(dateKey),
                fetchEspnGlobalDayIndex(shiftDateKey(dateKey, -1)),
              ])
                .then(([todayList, prevList]) => [...todayList, ...prevList])
                .catch(() => []),
              new Promise<any[]>((resolve) => setTimeout(() => resolve([]), 2200)),
            ])
          : Promise.resolve([] as any[]),
        ensureEpgScheduleReady(350),
        hasWarmLiveAlready
          ? Promise.resolve([])
          : waitForWarmLiveCatalogs(350).catch(() => []),
        isToday && !process.env.VITEST
          ? Promise.race([
              fetchFutbolVivoCatalog().catch(() => null),
              new Promise<null>((resolve) => setTimeout(() => resolve(null), 1600)),
            ])
          : Promise.resolve(null),
        ...SOCCER_BOARD_LEAGUES.flatMap((league) =>
          fetchEspnDates.map((espnDate) =>
            fetch(
              `https://site.web.api.espn.com/apis/site/v2/sports/soccer/${league.slug}/scoreboard?dates=${espnDate}&lang=es&region=es`,
              { signal: AbortSignal.timeout(3200) }
            )
              .then((r) => (r.ok ? r.json() : null))
              .then((json) => ({ league, json }))
              .catch(() => ({ league, json: null }))
          )
        ),
      ]);

      const scrapedMatches = liveFeeds.rojaMatches;
      const items: any[] = [];
      const seenEventIds = new Set<string>();
      const matchedFotmobIds = new Set<string>();
      const knownFinishedFixtures: Array<{ homeTeam: string; awayTeam: string }> = [];

      const MAX_FEED_KICKOFF_DRIFT_MS = 2.5 * 60 * 60 * 1000;
      const FUTURE_LIVE_GUARD_MS = 20 * 60 * 1000;
      const boardBuildNowMs = Date.now();

      const findFotmobMatch = (
        homeName: string,
        awayName: string,
        pool = fotmobMatches,
        opts?: { kickoffMs?: number; competitionContext?: string }
      ) => {
        const targetKickoffMs = Number(opts?.kickoffMs || 0);
        const targetContext = `${opts?.competitionContext || ''} ${homeName} ${awayName}`;
        return pool.find((fm) => {
          const candidateContext = `${fm.leagueName || ''} ${fm.homeName} ${fm.awayName}`;
          if (!areFootballFixtureCategoriesCompatible(targetContext, candidateContext)) {
            return false;
          }
          if (
            targetKickoffMs > 0 &&
            fm.kickoffMs > 0 &&
            Math.abs(targetKickoffMs - fm.kickoffMs) > MAX_FEED_KICKOFF_DRIFT_MS
          ) {
            return false;
          }
          return (
            (doFootballTeamNamesMatch(homeName, fm.homeName) &&
              doFootballTeamNamesMatch(awayName, fm.awayName)) ||
            (doFootballTeamNamesMatch(homeName, fm.awayName) &&
              doFootballTeamNamesMatch(awayName, fm.homeName))
          );
        });
      };

      for (const { league, json } of responses) {
        const events: any[] = Array.isArray(json?.events) ? json.events : [];
        const espnLeagueLogo = String(json?.leagues?.[0]?.logos?.[0]?.href || '').trim() || undefined;
        const isInternational =
          league.slug.startsWith('uefa.nations') || league.slug.startsWith('fifa.');

        for (const ev of events) {
          const eventId = String(ev?.id || '').trim();
          if (!eventId || seenEventIds.has(eventId)) continue;
          seenEventIds.add(eventId);

          const comp = ev?.competitions?.[0];
          const competitors: any[] = Array.isArray(comp?.competitors) ? comp.competitors : [];
          const home = competitors.find((c) => c.homeAway === 'home') || competitors[0];
          const away = competitors.find((c) => c.homeAway === 'away') || competitors[1];
          if (!home || !away) continue;

          const kickoffDate = ev?.date ? new Date(ev.date) : new Date();
          const kickoffTime = Number.isNaN(kickoffDate.getTime())
            ? '20:45'
            : formatKickoffTimeInTimeZone(kickoffDate, timeZone);

          const rawState = String(ev?.status?.type?.state || '').toLowerCase();
          const statusName = String(ev?.status?.type?.name || '');
          let statusState: 'live' | 'upcoming' | 'finished' =
            rawState === 'in' ? 'live' : rawState === 'post' ? 'finished' : 'upcoming';

          const rawHomeName = String(home.team?.shortDisplayName || home.team?.displayName || '').trim();
          const rawAwayName = String(away.team?.shortDisplayName || away.team?.displayName || '').trim();
          if (statusState === 'finished' && rawHomeName && rawAwayName) {
            knownFinishedFixtures.push({ homeTeam: rawHomeName, awayTeam: rawAwayName });
          }

          // Filter cross-midnight ESPN dates down to the exact requested local day (keeping currently live fixtures)
          if (
            fetchEspnDates.length > 1 &&
            statusState !== 'live' &&
            !Number.isNaN(kickoffDate.getTime()) &&
            getDateKeyInTimeZone(kickoffDate, timeZone) !== dateKey
          ) {
            continue;
          }

          let statusLabel = translateFootballStatusLabel(
            statusState === 'live'
              ? statusName.includes('HALFTIME')
                ? 'HT'
                : String(ev?.status?.displayClock || ev?.status?.type?.shortDetail || '').trim()
              : statusName || String(ev?.status?.type?.shortDetail || ''),
            statusState
          );

          const homeTeam = String(
            home.team?.shortDisplayName || home.team?.displayName || 'Local'
          ).trim();
          const awayTeam = String(
            away.team?.shortDisplayName || away.team?.displayName || 'Visitante'
          ).trim();

          const espnKickoffMs = !Number.isNaN(kickoffDate.getTime()) ? kickoffDate.getTime() : 0;
          const espnCompetitionContext = `${league.slug} ${league.leagueName}`;
          const isAuthoritativelyFarInFuture =
            espnKickoffMs > 0 &&
            rawState !== 'in' &&
            espnKickoffMs - boardBuildNowMs > FUTURE_LIVE_GUARD_MS;

          const fm = findFotmobMatch(homeTeam, awayTeam, fotmobMatches, {
            kickoffMs: espnKickoffMs,
            competitionContext: espnCompetitionContext,
          });
          const ls = findLiveScoreMatchInPool(liveScoreItems, homeTeam, awayTeam, {
            kickoffMs: espnKickoffMs,
            competitionContext: espnCompetitionContext,
            nowMs: boardBuildNowMs,
          });
          if (fm) {
            matchedFotmobIds.add(fm.fotmobId);
            if (!isAuthoritativelyFarInFuture) {
              if (fm.statusState === 'live') {
                statusState = 'live';
                if (fm.statusLabel) {
                  statusLabel = normalizeSpanishLiveStatusLabel(fm.statusLabel, 'live');
                }
              } else if (fm.statusState === 'finished' && statusState !== 'finished') {
                statusState = 'finished';
                statusLabel = fm.statusLabel && !/^(ft|full-time)$/i.test(fm.statusLabel)
                  ? translateFootballStatusLabel(fm.statusLabel, 'finished')
                  : 'Final';
              }
            }
          }
          if (!isAuthoritativelyFarInFuture && ls && (ls.statusState === 'live' || ls.statusState === 'finished')) {
            if (statusState === 'upcoming' || ls.statusState === 'live' || ls.statusState === 'finished') {
              statusState = ls.statusState;
              statusLabel = ls.statusLabel || statusLabel;
            }
          }
          if (isAuthoritativelyFarInFuture) {
            statusState = 'upcoming';
            statusLabel = 'Por empezar';
          }
          const canonicalEspn = resolveCanonicalMatchState({
            rawState: statusState,
            kickoffMs: espnKickoffMs || fm?.kickoffMs || 0,
            nowMs: boardBuildNowMs,
            authoritativeLive: rawState === 'in' || fm?.statusState === 'live' || ls?.statusState === 'live',
            authoritativeFinished: rawState === 'post' || fm?.statusState === 'finished' || ls?.statusState === 'finished',
          });
          statusState = canonicalEspn.statusState;
          statusLabel = normalizeSpanishLiveStatusLabel(statusLabel, statusState);

          const resolvedHomeScore = sanitizeMatchScoreValue(
            ls && ls.statusState !== 'upcoming'
              ? ls.homeScore
              : fm && fm.statusState !== 'upcoming'
              ? fm.homeScore
              : String(home.score ?? '0'),
            statusState
          );
          const resolvedAwayScore = sanitizeMatchScoreValue(
            ls && ls.statusState !== 'upcoming'
              ? ls.awayScore
              : fm && fm.statusState !== 'upcoming'
              ? fm.awayScore
              : String(away.score ?? '0'),
            statusState
          );

          const kickoffMs = espnKickoffMs || fm?.kickoffMs || 0;
          const localizedKickoffDate = kickoffMs > 0 ? new Date(kickoffMs) : kickoffDate;
          const localizedTime = formatKickoffTimeInTimeZone(localizedKickoffDate, timeZone);
          const espnBroadcasts = extractEspnCompBroadcastNames(comp);

          const matchdayLabel = formatSpanishMatchdayLabel(
            comp?.round?.number ?? comp?.notes?.[0]?.text,
            league.slug
          );

          items.push({
            id: `fb-${eventId}`,
            eventId,
            fotmobMatchId: fm?.fotmobId,
            leagueSlug: league.slug,
            regionName: league.regionName,
            leagueName: league.leagueName,
            groupTitle: `${league.regionName}: ${league.leagueName}`,
            regionFlagUrl: league.regionFlagUrl,
            leagueLogoUrl: espnLeagueLogo,
            priority: league.priority,
            kickoffIso: localizedKickoffDate.toISOString(),
            kickoffTime: localizedTime || kickoffTime,
            kickoffMs,
            kickoffDateLabel: formatDateLabelInTimeZone(localizedKickoffDate, timeZone, localToday),
            statusState,
            statusLabel,
            matchdayLabel,
            spanishBroadcaster: null as ReturnType<typeof resolveVerifiedSpanishBroadcasterBadge>,
            verifiedTvGuide: { checked: false } as ReturnType<typeof buildVerifiedTvGuideSummary>,
            homeTeam,
            awayTeam,
            homeShort: String(home.team?.abbreviation || homeTeam.slice(0, 3)).toUpperCase(),
            awayShort: String(away.team?.abbreviation || awayTeam.slice(0, 3)).toUpperCase(),
            homeLogo: resolveTeamBadgeUrl(home.team, isInternational) || fm?.homeLogo,
            awayLogo: resolveTeamBadgeUrl(away.team, isInternational) || fm?.awayLogo,
            homeScore: resolvedHomeScore,
            awayScore: resolvedAwayScore,
            homeRedCards: fm?.homeRedCards || 0,
            awayRedCards: fm?.awayRedCards || 0,
            channels: [] as ReturnType<typeof buildFootballMatchChannels>,
            _leagueDef: league,
            _espnBroadcasts: espnBroadcasts,
          });
        }
      }

      if (isToday && liveFeeds.streamXhdFootball.length > 0) {
        const nowMs = Date.now();
        for (let idx = 0; idx < liveFeeds.streamXhdFootball.length; idx++) {
          const sx = liveFeeds.streamXhdFootball[idx];
          const existingItem = items.find((it) => {
            if (it.kickoffMs && sx.kickoffMs && Math.abs(it.kickoffMs - sx.kickoffMs) > 6 * 3600_000) {
              return false;
            }
            return (
              doesScrapedEventMatchFixture(it.homeTeam, it.awayTeam, sx) ||
              (doFootballTeamNamesMatch(it.homeTeam, sx.homeTeam) && doFootballTeamNamesMatch(it.awayTeam, sx.awayTeam)) ||
              (doFootballTeamNamesMatch(it.homeTeam, sx.awayTeam) && doFootballTeamNamesMatch(it.awayTeam, sx.homeTeam))
            );
          });
          if (existingItem) {
            // Merge direct streams into existing non-finished item avoiding duplicate URLs
            if (existingItem.statusState !== 'finished' && Array.isArray(sx.channels)) {
              let fIdx = existingItem.channels.length + 1;
              for (const ch of sx.channels) {
                if (!existingItem.channels.some((c: any) => c.sourceUrl === ch.sourceUrl)) {
                  existingItem.channels.push({
                    ...ch,
                    label: sanitizeScrapedChannelLabel(ch.label, fIdx++),
                  });
                }
              }
            }
            continue;
          }

          // Skip fixtures already known to be finished on ESPN (including yesterday's late matches)
          const finishedOnEspn = knownFinishedFixtures.some(
            (kf) =>
              (doFootballTeamNamesMatch(kf.homeTeam, sx.homeTeam) &&
                doFootballTeamNamesMatch(kf.awayTeam, sx.awayTeam)) ||
              (doFootballTeamNamesMatch(kf.homeTeam, sx.awayTeam) &&
                doFootballTeamNamesMatch(kf.awayTeam, sx.homeTeam))
          );
          if (finishedOnEspn) continue;

          const sxMatchOpts = {
            kickoffMs: Number(sx.kickoffMs || 0) || undefined,
            competitionContext: sx.leagueName || '',
            nowMs,
          };
          const fmToday = findFotmobMatch(sx.homeTeam, sx.awayTeam, fotmobMatches, sxMatchOpts);
          const fmPrev = fmToday
            ? undefined
            : findFotmobMatch(sx.homeTeam, sx.awayTeam, fotmobYesterdayMatches, sxMatchOpts);
          const fm = fmToday || fmPrev;
          if (fmToday) matchedFotmobIds.add(fmToday.fotmobId);

          const eg = findEspnGlobalMatchInPool(espnGlobalItems, sx.homeTeam, sx.awayTeam, sxMatchOpts);
          const ls = findLiveScoreMatchInPool(liveScoreItems, sx.homeTeam, sx.awayTeam, sxMatchOpts);

          if (fm?.statusState === 'finished' || eg?.statusState === 'finished' || ls?.statusState === 'finished') {
            continue;
          }

          const sxKickoffMs = Number(sx.kickoffMs || 0);
          if (
            sxKickoffMs > 0 &&
            nowMs - sxKickoffMs > 130 * 60 * 1000 &&
            fm?.statusState !== 'live' &&
            eg?.statusState !== 'live' &&
            ls?.statusState !== 'live'
          ) {
            // Already finished >2h10m ago (stale scraper row)
            continue;
          }

          const resolvedKickoffMs = fm?.kickoffMs || eg?.kickoffMs || (sxKickoffMs > 0 ? sxKickoffMs : 0);
          const authoritativeSxState = ls?.statusState || fm?.statusState || eg?.statusState || null;
          if (!fm && !eg && !ls && !resolvedKickoffMs) {
            if (
              /\b(?:laliga|champions|premier|serie\s*a|bundesliga|ligue\s*1|europa\s*league)\b/i.test(
                sx.leagueName || ''
              )
            ) {
              // Major European leagues are covered by ESPN; never invent phantom live rows without timestamp
              continue;
            }
          }
          const canonicalSx = resolveCanonicalMatchState({
            rawState: authoritativeSxState,
            kickoffMs: resolvedKickoffMs,
            nowMs,
            authoritativeLive:
              ls?.statusState === 'live' || fm?.statusState === 'live' || eg?.statusState === 'live',
            authoritativeFinished: false,
          });
          let sxStatusState: 'live' | 'upcoming' | 'finished' = canonicalSx.statusState;
          let sxStatusLabel = normalizeSpanishLiveStatusLabel(
            sxStatusState === 'upcoming'
              ? 'Por empezar'
              : sxStatusState === 'finished'
              ? 'Final'
              : ls?.statusLabel || eg?.statusLabel || fm?.statusLabel || 'EN VIVO',
            sxStatusState
          );

          if (sxStatusState === 'finished') continue;
          if (
            sxStatusState === 'upcoming' &&
            resolvedKickoffMs > 0 &&
            getDateKeyInTimeZone(new Date(resolvedKickoffMs), timeZone) !== dateKey
          ) {
            continue;
          }

          const resolvedDateObj = resolvedKickoffMs > 0 ? new Date(resolvedKickoffMs) : new Date();
          const formattedLocalTime =
            resolvedKickoffMs > 0
              ? formatKickoffTimeInTimeZone(resolvedDateObj, timeZone)
              : sx.timeStr || 'EN VIVO';

          const sxId = `sxhd-${idx + 1}-${normalizeTeamToken(sx.homeTeam).slice(0, 8)}`;
          const codeUpper = String(sx.code || '').trim().toUpperCase();
          const sxLeagueRaw = String(eg?.tournamentName || fm?.leagueName || sx.leagueName || '');
          const flagIso = resolveSportsFlagIso(codeUpper, sxLeagueRaw);

          const sanitizedSxChannels = (sx.channels || []).map((ch: any, cIdx: number) => ({
            ...ch,
            label: sanitizeScrapedChannelLabel(ch.label, cIdx + 1),
          }));

          const sxSlug = eg?.leagueSlug || (fm ? `fotmob.${fm.leagueId}` : `live.${normalizeTeamToken(sx.leagueName || 'directo')}`);
          const sxRegion = fm ? getFotmobRegionLabel(fm.ccode) : codeUpper || 'Internacional';
          const sxLeagueName = eg?.tournamentName || fm?.leagueName || sx.leagueName || 'Fútbol en Vivo';
          const sxFlag =
            fm?.regionFlagUrl && !fm.regionFlagUrl.includes('/un.png')
              ? fm.regionFlagUrl
              : `https://flagcdn.com/w40/${flagIso}.png`;
          const sxPriority = codeUpper === 'ES' || fm?.ccode === 'ESP' || fm?.ccode === 'EUR' ? 5 : 22;
          const sxLeagueDef: SoccerLeagueFeedDef = {
            slug: sxSlug,
            regionName: sxRegion,
            leagueName: sxLeagueName,
            regionFlagUrl: sxFlag,
            priority: sxPriority,
            broadcasterProfile: /laliga/i.test(sxLeagueName)
              ? 'laliga'
              : fm?.ccode === 'ESP'
              ? 'laliga'
              : fm?.ccode === 'INT'
              ? 'spain_nt'
              : 'europe',
          };

          const resolvedHomeName = eg?.homeTeam || fm?.homeName || sx.homeTeam;
          const resolvedAwayName = eg?.awayTeam || fm?.awayName || sx.awayTeam;
          const sxHomeScore =
            ls && ls.statusState !== 'upcoming'
              ? ls.homeScore
              : eg && eg.statusState !== 'upcoming'
              ? eg.homeScore
              : fm && fm.statusState !== 'upcoming'
              ? fm.homeScore
              : '-';
          const sxAwayScore =
            ls && ls.statusState !== 'upcoming'
              ? ls.awayScore
              : eg && eg.statusState !== 'upcoming'
              ? eg.awayScore
              : fm && fm.statusState !== 'upcoming'
              ? fm.awayScore
              : '-';

          items.push({
            id: eg?.eventId ? `fb-${eg.eventId}` : `fb-${sxId}`,
            eventId: eg?.eventId || fm?.fotmobId || sxId,
            fotmobMatchId: fm?.fotmobId,
            leagueSlug: sxSlug,
            regionName: sxRegion,
            leagueName: sxLeagueName,
            groupTitle: `${codeUpper || 'En Vivo'}: ${sxLeagueName}`,
            regionFlagUrl: sxFlag,
            priority: sxPriority,
            kickoffIso: fm?.utcTime || resolvedDateObj.toISOString(),
            kickoffTime: fm?.kickoffTime || formattedLocalTime,
            kickoffMs: resolvedKickoffMs || nowMs,
            statusState: sxStatusState,
            statusLabel: sxStatusLabel,
            homeTeam: resolvedHomeName,
            awayTeam: resolvedAwayName,
            homeShort: eg?.homeShort || resolvedHomeName.slice(0, 3).toUpperCase(),
            awayShort: eg?.awayShort || resolvedAwayName.slice(0, 3).toUpperCase(),
            homeLogo: fm?.homeLogo || sx.homeLogo || eg?.homeLogo,
            awayLogo: fm?.awayLogo || sx.awayLogo || eg?.awayLogo,
            homeScore: sxHomeScore,
            awayScore: sxAwayScore,
            homeRedCards: fm?.homeRedCards || 0,
            awayRedCards: fm?.awayRedCards || 0,
            channels: sanitizedSxChannels,
            _leagueDef: sxLeagueDef,
            _espnBroadcasts: [] as string[],
          });
        }
      }

      for (const fm of fotmobMatches) {
        if (matchedFotmobIds.has(fm.fotmobId)) continue;
        const fmContext = `${fm.leagueName || ''} ${fm.homeName} ${fm.awayName}`;
        const alreadyInBoard = items.find((it) => {
          const itContext = `${it.leagueSlug || ''} ${it.leagueName || ''} ${it.homeTeam} ${it.awayTeam}`;
          if (!areFootballFixtureCategoriesCompatible(itContext, fmContext)) {
            return false;
          }
          if (
            it.kickoffMs > 0 &&
            fm.kickoffMs > 0 &&
            Math.abs(it.kickoffMs - fm.kickoffMs) > MAX_FEED_KICKOFF_DRIFT_MS
          ) {
            return false;
          }
          return (
            (doFootballTeamNamesMatch(it.homeTeam, fm.homeName) && doFootballTeamNamesMatch(it.awayTeam, fm.awayName)) ||
            (doFootballTeamNamesMatch(it.homeTeam, fm.awayName) && doFootballTeamNamesMatch(it.awayTeam, fm.homeName))
          );
        });
        if (alreadyInBoard) {
          matchedFotmobIds.add(fm.fotmobId);
          if (!alreadyInBoard.fotmobMatchId) alreadyInBoard.fotmobMatchId = fm.fotmobId;
          const boardFarInFuture =
            alreadyInBoard.kickoffMs > 0 &&
            alreadyInBoard.kickoffMs - boardBuildNowMs > FUTURE_LIVE_GUARD_MS;
          if (fm.statusState === 'live' && !boardFarInFuture) {
            alreadyInBoard.statusState = 'live';
            if (fm.statusLabel) alreadyInBoard.statusLabel = fm.statusLabel;
            alreadyInBoard.homeScore = fm.homeScore;
            alreadyInBoard.awayScore = fm.awayScore;
          }
          continue;
        }

        if (fm.statusState !== 'live' && fm.ccode !== 'INT' && fm.ccode !== 'ESP' && fm.ccode !== 'EUR') {
          continue;
        }
        const pseudoLeague: SoccerLeagueFeedDef = {
          slug: `fotmob.${fm.leagueId}`,
          regionName: getFotmobRegionLabel(fm.ccode),
          leagueName: fm.leagueName,
          regionFlagUrl: fm.regionFlagUrl,
          priority: fm.statusState === 'live' ? 11 : 28,
          broadcasterProfile: fm.ccode === 'ESP' ? 'laliga' : fm.ccode === 'INT' ? 'spain_nt' : 'europe',
        };
        items.push({
          id: `fb-fm-${fm.fotmobId}`,
          eventId: fm.fotmobId,
          fotmobMatchId: fm.fotmobId,
          leagueSlug: pseudoLeague.slug,
          regionName: pseudoLeague.regionName,
          leagueName: fm.leagueName,
          groupTitle: `${pseudoLeague.regionName}: ${fm.leagueName}`,
          regionFlagUrl: fm.regionFlagUrl,
          priority: pseudoLeague.priority,
          kickoffIso: fm.utcTime || new Date().toISOString(),
          kickoffTime: fm.kickoffTime,
          kickoffMs: fm.kickoffMs,
          statusState: fm.statusState,
          statusLabel: fm.statusLabel,
          matchdayLabel: fm.leagueName || 'Fútbol en Directo',
          spanishBroadcaster: null as ReturnType<typeof resolveVerifiedSpanishBroadcasterBadge>,
          verifiedTvGuide: { checked: false } as ReturnType<typeof buildVerifiedTvGuideSummary>,
          homeTeam: fm.homeName,
          awayTeam: fm.awayName,
          homeShort: fm.homeName.slice(0, 3).toUpperCase(),
          awayShort: fm.awayName.slice(0, 3).toUpperCase(),
          homeLogo: fm.homeLogo,
          awayLogo: fm.awayLogo,
          homeScore: fm.homeScore,
          awayScore: fm.awayScore,
          homeRedCards: fm.homeRedCards,
          awayRedCards: fm.awayRedCards,
          channels: [] as ReturnType<typeof buildFootballMatchChannels>,
          _leagueDef: pseudoLeague,
          _espnBroadcasts: [] as string[],
        });
      }

      // Verify real TV programming for every non-finished match BEFORE recommending channels (capped so cold loads stay fast)
      const verifyTargets = items.filter((it) => it.statusState !== 'finished' && it._leagueDef);
      await Promise.race([
        runWithConcurrency(verifyTargets, 12, async (it) => {
          const verifiedSchedule = await verifySingleFixtureTvSchedule({
            homeTeam: it.homeTeam,
            awayTeam: it.awayTeam,
            kickoffMs: it.kickoffMs,
            fotmobMatchId: it.fotmobMatchId,
            espnBroadcasts: it._espnBroadcasts || [],
            queryExternalListings: true,
          });
          it.spanishBroadcaster = resolveVerifiedSpanishBroadcasterBadge(verifiedSchedule);
          it.verifiedTvGuide = buildVerifiedTvGuideSummary(verifiedSchedule);
          const verifiedChannels = buildFootballMatchChannels({
            matchId: it.id,
            homeTeam: it.homeTeam,
            awayTeam: it.awayTeam,
            statusState: it.statusState,
            league: it._leagueDef,
            scrapedMatches,
            kickoffMs: it.kickoffMs,
            preferredLang,
            verifiedSchedule,
          });
          const existingUrls = new Set(verifiedChannels.map((c) => c.sourceUrl));
          for (const extraCh of it.channels || []) {
            if (!extraCh?.sourceUrl || existingUrls.has(extraCh.sourceUrl)) continue;
            if (isBlocked1001Track(extraCh)) continue;
            existingUrls.add(extraCh.sourceUrl);
            verifiedChannels.push(extraCh);
          }
          it.channels = verifiedChannels;
          it._enriched = true;
        }),
        new Promise<void>((resolve) => setTimeout(resolve, 2600)),
      ]);
      // Ensure any unverified targets due to the soft cap still receive instant EPG/fallback channels
      for (const it of verifyTargets) {
        if (!it._enriched && it._leagueDef) {
          const fastSchedule = await verifySingleFixtureTvSchedule({
            homeTeam: it.homeTeam,
            awayTeam: it.awayTeam,
            kickoffMs: it.kickoffMs,
            fotmobMatchId: it.fotmobMatchId,
            espnBroadcasts: it._espnBroadcasts || [],
            queryExternalListings: false,
          });
          it.spanishBroadcaster = resolveVerifiedSpanishBroadcasterBadge(fastSchedule);
          it.verifiedTvGuide = buildVerifiedTvGuideSummary(fastSchedule);
          const fallbackChannels = buildFootballMatchChannels({
            matchId: it.id,
            homeTeam: it.homeTeam,
            awayTeam: it.awayTeam,
            statusState: it.statusState,
            league: it._leagueDef,
            scrapedMatches,
            kickoffMs: it.kickoffMs,
            preferredLang,
            verifiedSchedule: fastSchedule,
          });
          const seenFallback = new Set(fallbackChannels.map((c) => c.sourceUrl));
          for (const extraCh of it.channels || []) {
            if (!extraCh?.sourceUrl || seenFallback.has(extraCh.sourceUrl)) continue;
            if (isBlocked1001Track(extraCh)) continue;
            seenFallback.add(extraCh.sourceUrl);
            fallbackChannels.push(extraCh);
          }
          it.channels = fallbackChannels;
          it._enriched = true;
        }
      }

      const cleanItems = items.map((it) => {
        const copy = { ...it };
        delete copy._leagueDef;
        delete copy._espnBroadcasts;
        delete copy._enriched;
        return copy;
      });

      cleanItems.sort((a, b) => {
        const rank = (s: string) => (s === 'live' ? 0 : s === 'upcoming' ? 1 : 2);
        if (rank(a.statusState) !== rank(b.statusState)) {
          return rank(a.statusState) - rank(b.statusState);
        }
      const aFeat = isFeaturedSpanishClubMatch(a.homeTeam, a.awayTeam, `${a.leagueSlug} ${a.leagueName}`) ? 0 : 1;
      const bFeat = isFeaturedSpanishClubMatch(b.homeTeam, b.awayTeam, `${b.leagueSlug} ${b.leagueName}`) ? 0 : 1;
      if (aFeat !== bFeat) return aFeat - bFeat;
      if (a.priority !== b.priority) return a.priority - b.priority;
      return a.kickoffMs - b.kickoffMs;
    });

    const warmCountNow = getAllWarmProviderCatalogs().filter((c) => c.liveStreams.length > 0).length;
    const boardEntry = { dateKey, matches: cleanItems, ts: Date.now(), warmCount: warmCountNow };
    footballBoardByTzDateCache.set(`${dateKey}:${timeZone}`, boardEntry);
    if (!process.env.VITEST && process.env.NODE_ENV !== 'test' && cleanItems.length > 0) {
      void redisSetJson(`sports:football-board:${dateKey}:${timeZone}`, boardEntry, 180).catch(
        () => {}
      );
    }
    if (footballBoardByTzDateCache.size > 24) {
      const oldestKey = footballBoardByTzDateCache.keys().next().value;
      if (oldestKey) footballBoardByTzDateCache.delete(oldestKey);
    }
    if (isToday && timeZone === 'Europe/Madrid') {
      cachedFootballBoard = boardEntry;
    } else if (isToday && !cachedFootballBoard) {
      cachedFootballBoard = boardEntry;
    }
    livePushHub.broadcastPublic('football-board:update', {
      dateKey,
      count: cleanItems.length,
      ts: boardEntry.ts,
    });
    if (isToday) {
      void dispatchFootballBoardAlerts(cleanItems).catch(() => {});
    }
    const prioritizedItems = cleanItems.map((m) => ({
      ...m,
      channels: orderBoardChannels(m.channels || [], m.leagueSlug, preferredLang),
    }));
    return { dateKey, matches: prioritizedItems };
  } catch (err) {
    logger.warn({ err, dateKey }, 'football_matchboard_fetch_error');
    const fallbackEntry = footballBoardByTzDateCache.get(`${dateKey}:${timeZone}`) || cachedFootballBoard;
    const fallbackItems = (fallbackEntry?.matches || []).map((m: any) => ({
      ...m,
      channels: orderBoardChannels(m.channels || [], m.leagueSlug, preferredLang),
    }));
    return { dateKey, matches: fallbackItems };
  }
}

export function registerSportsRoutes(app: Express): void {
  registerChiringuitoRoutes(app);
  startFootballGoalPushWatcher(() => cachedFootballBoard?.matches || [], 60_000);
  channelHealthMonitor.onHealthChange(() => {
    // Do NOT clear footballBoardByTzDateCache: getFootballBoardMatches dynamically calls
    // localizeAndPrioritizeBoard() -> orderBoardChannels() on every read using live track health.
    championsHubCache.clear();
  });

  app.get('/api/catalog/sports', async (_req, res) => {
    const authorizedSignals = await getAuthorizedSportsSignals();
    const withAuthorizedSignals = (events: any[]) => events.map(ev => ({ ...ev, channels: attachAuthorizedSportsSignals(ev, authorizedSignals) }));
    const isEligibleAgendaEvent = (ev: any): boolean => {
      if (!ev) return false;
      if (ev.is247Channel) return true;
      const hay = `${ev.competition || ''} ${ev.title || ''}`.toLowerCase();
      if (
        /\b(?:ecuador|ecu\.|liga\s*pro|ligapro|ecua|aucas|guayaquil|barcelona\s*sc|conmebol|campeonato\s*ecuatoriano|serie\s*a\s*ecuador)\b/i.test(
          hay
        )
      ) {
        return false;
      }
      if (
        /\b(?:castilla|barca\s*atletic|atletic|femenin|women|u17|u19|u20|u21|primera\s*federacion|segunda\s*federacion)\b/i.test(
          hay
        )
      ) {
        return false;
      }
      const nowMs = Date.now();
      const kickoffMs = Number(ev.kickoffMs || 0);
      if (kickoffMs > 0 && nowMs > kickoffMs + 130 * 60 * 1000) {
        return false;
      }
      const boardMatches = cachedFootballBoard?.matches || [];
      if (boardMatches.length > 0 && ev.homeTeam && ev.awayTeam) {
        const boardHit = boardMatches.find(
          (bm: any) =>
            (doFootballTeamNamesMatch(ev.homeTeam, bm.homeTeam) &&
              doFootballTeamNamesMatch(ev.awayTeam, bm.awayTeam)) ||
            (doFootballTeamNamesMatch(ev.homeTeam, bm.awayTeam) &&
              doFootballTeamNamesMatch(ev.awayTeam, bm.homeTeam))
        );
        if (boardHit && boardHit.statusState === 'finished') {
          return false;
        }
      }
      return true;
    };

    const normalizeAgendaEventState = (ev: any): any => {
      if (!ev || ev.is247Channel) return ev;
      const nowMs = Date.now();
      const boardMatches = cachedFootballBoard?.matches || [];
      const [parsedHome, parsedAway] = String(ev.title || '').split(/\s+vs\.?\s+/i);
      const evHome = String(ev.homeTeam || ev.matchMeta?.homeTeam || parsedHome || '').trim();
      const evAway = String(ev.awayTeam || ev.matchMeta?.awayTeam || parsedAway || '').trim();

      const boardHit =
        boardMatches.length > 0 && evHome && evAway
          ? boardMatches.find(
              (bm: any) =>
                areFootballFixtureCategoriesCompatible(`${evHome} ${evAway}`, `${bm.homeTeam} ${bm.awayTeam}`) &&
                ((doFootballTeamNamesMatch(evHome, bm.homeTeam) &&
                  doFootballTeamNamesMatch(evAway, bm.awayTeam)) ||
                  (doFootballTeamNamesMatch(evHome, bm.awayTeam) &&
                    doFootballTeamNamesMatch(evAway, bm.homeTeam)))
            )
          : undefined;

      const kickoffMs = Number(boardHit?.kickoffMs || ev.kickoffMs || ev.matchMeta?.kickoffMs || 0);
      const kickoffIso =
        boardHit?.kickoffIso ||
        ev.matchMeta?.kickoffIso ||
        (kickoffMs > 0 ? new Date(kickoffMs).toISOString() : undefined);

      const canonical = resolveCanonicalMatchState({
        rawState: boardHit?.statusState || ev.matchMeta?.statusState || (ev.isLive ? 'live' : 'upcoming'),
        isLiveFlag: Boolean(boardHit ? boardHit.statusState === 'live' : ev.isLive),
        kickoffMs,
        kickoffIso,
        nowMs,
        authoritativeLive: boardHit?.statusState === 'live',
        authoritativeFinished: boardHit?.statusState === 'finished',
      });

      const localTime =
        boardHit?.kickoffTime ||
        (kickoffMs > 0 ? formatCanonicalKickoffTime(kickoffMs, 'Europe/Madrid', ev.time || '') : ev.time || '');

      return {
        ...ev,
        kickoffMs: kickoffMs || ev.kickoffMs,
        time: canonical.isLive ? (boardHit?.statusLabel || 'EN DIRECTO') : localTime,
        isLive: canonical.isLive,
        matchMeta: {
          ...(ev.matchMeta || {}),
          homeTeam: boardHit?.homeTeam || evHome || ev.matchMeta?.homeTeam,
          awayTeam: boardHit?.awayTeam || evAway || ev.matchMeta?.awayTeam,
          homeLogo: boardHit?.homeLogo || ev.matchMeta?.homeLogo,
          awayLogo: boardHit?.awayLogo || ev.matchMeta?.awayLogo,
          homeScore: sanitizeMatchScoreValue(boardHit?.homeScore ?? ev.matchMeta?.homeScore, canonical.statusState),
          awayScore: sanitizeMatchScoreValue(boardHit?.awayScore ?? ev.matchMeta?.awayScore, canonical.statusState),
          statusState: canonical.statusState,
          statusLabel: boardHit?.statusLabel || ev.matchMeta?.statusLabel,
          kickoffTime: localTime,
          kickoffIso,
          kickoffMs: kickoffMs || undefined,
          leagueName: boardHit?.leagueName || ev.matchMeta?.leagueName || ev.competition,
          leagueSlug: boardHit?.leagueSlug || ev.matchMeta?.leagueSlug,
        },
      };
    };

    const prioritizeAgendaEvents = (events: any[]): any[] => {
      const topLeagueRe = /\b(?:laliga|la liga|champions|premier|copa del rey|europa league|formula 1|f1|motogp|nba)\b/i;
      const filtered = events
        .map(normalizeAgendaEventState)
        .filter((ev) => isEligibleAgendaEvent(ev) && ev.matchMeta?.statusState !== 'finished');
      return filtered.sort((a, b) => {
        if (Boolean(a.is247Channel) !== Boolean(b.is247Channel)) {
          return a.is247Channel ? -1 : 1;
        }
        const aLive = a.isLive ? 1 : 0;
        const bLive = b.isLive ? 1 : 0;
        if (bLive !== aLive) return bLive - aLive;
        const aTop = topLeagueRe.test(`${a.competition || ''} ${a.title || ''}`) ? 1 : 0;
        const bTop = topLeagueRe.test(`${b.competition || ''} ${b.title || ''}`) ? 1 : 0;
        if (bTop !== aTop) return bTop - aTop;
        return (Number(a.kickoffMs || 0) || 0) - (Number(b.kickoffMs || 0) || 0);
      });
    };

    if (cachedSportsSchedule && Date.now() - cachedSportsSchedule.ts < 90 * 1000) {
      return res.json({
        success: true,
        events: channelHealthMonitor.prioritizeChannels(withAuthorizedSignals(prioritizeAgendaEvents(cachedSportsSchedule.matches))),
      });
    }
    if (getAllWarmProviderCatalogs().filter((c) => c.liveStreams.length > 0).length < 4) {
      await waitForWarmLiveCatalogs(2_600).catch(() => []);
    }
    const permanentChannels = getPermanent247SportsMatches().map((m) => {
      let kws: string[] = [];
      let langs: string[] = ['ES'];
      if (m.id.includes('laliga')) {
        kws = ['m+ laliga', 'movistar laliga', 'dazn laliga', 'hypermotion'];
        langs = ['ES'];
      } else if (m.id.includes('champions')) {
        kws = ['liga de campeones', 'm+ campeones', 'movistar liga de campeones'];
        langs = ['ES'];
      } else if (m.id.includes('f1')) {
        kws = ['dazn f1', 'movistar f1', 'sky sports f1'];
        langs = ['ES', 'EN'];
      } else if (m.id.includes('nba') || m.id.includes('tennis')) {
        kws = ['movistar deportes', 'm+ deportes', 'vamos', 'eurosport 1', 'eurosport 2', 'teledeporte'];
        langs = ['ES'];
      } else if (m.id.includes('uk')) {
        kws = ['sky sports main event', 'sky sports premier league', 'sky sports football', 'tnt sports 1'];
        langs = ['EN'];
      }
      if (kws.length === 0) return m;
      const extraTracks = findWarmSportsChannelTracks(kws, langs, 8, true);
      if (extraTracks.length === 0) return m;
      const seenU = new Set((m.channels || []).map((c: any) => c.sourceUrl));
      return {
        ...m,
        channels: [
          ...extraTracks.filter((tr) => !seenU.has(tr.sourceUrl)),
          ...(m.channels || []),
        ],
      };
    });
    const hkTwSportsEvents = getHydratedHkTwLiveChannels().map((ch) => ({
      id: ch.id,
      title: ch.name,
      competition: ch.network,
      sport: 'soccer' as const,
      time: 'EN VIVO 24/7',
      isLive: true,
      is247Channel: true,
      channels: ch.channels,
    }));
    const { rojaMatches } = await fetchLiveSportsAgendaFeeds();
    const cleanedRoja = prioritizeAgendaEvents(rojaMatches).slice(0, 40);
    const combined = [...permanentChannels, ...hkTwSportsEvents, ...cleanedRoja];
    cachedSportsSchedule = { matches: combined, ts: Date.now() };
    res.json({ success: true, events: channelHealthMonitor.prioritizeChannels(withAuthorizedSignals(combined)) });
  });

  let inFlightScoresRefresh: Promise<unknown[]> | null = null;

  const refreshLiveScores = (): Promise<unknown[]> => {
    if (inFlightScoresRefresh) return inFlightScoresRefresh;
    const feeds: { url: string; league: string; sport: 'soccer' | 'basketball' }[] = [
      { url: 'https://site.web.api.espn.com/apis/site/v2/sports/soccer/esp.1/scoreboard', league: 'LaLiga', sport: 'soccer' },
      { url: 'https://site.web.api.espn.com/apis/site/v2/sports/soccer/uefa.champions/scoreboard', league: 'Champions', sport: 'soccer' },
      { url: 'https://site.web.api.espn.com/apis/site/v2/sports/soccer/eng.1/scoreboard', league: 'Premier', sport: 'soccer' },
      { url: 'https://site.web.api.espn.com/apis/site/v2/sports/basketball/nba/scoreboard', league: 'NBA', sport: 'basketball' },
    ];
    inFlightScoresRefresh = (async () => {
      const responses = await Promise.all(
        feeds.map((f) =>
          fetch(f.url, { signal: AbortSignal.timeout(3500) })
            .then((r) => (r.ok ? r.json() : null))
            .then((json) => ({ feed: f, json }))
            .catch(() => ({ feed: f, json: null }))
        )
      );
      const parsed: any[] = [];
      for (const { feed, json } of responses) {
        const events: any[] = Array.isArray(json?.events) ? json.events : [];
        for (const ev of events.slice(0, 6)) {
          const comp = ev?.competitions?.[0];
          const competitors: any[] = Array.isArray(comp?.competitors) ? comp.competitors : [];
          const home = competitors.find((c) => c.homeAway === 'home') || competitors[0];
          const away = competitors.find((c) => c.homeAway === 'away') || competitors[1];
          if (!home || !away) continue;
          const stateStr = String(ev?.status?.type?.state || '');
          const isLive = stateStr === 'in';
          const shortDetail = ev?.status?.type?.shortDetail || ev?.status?.displayClock || (isLive ? 'EN JUEGO' : '');
          parsed.push({
            id: `${feed.league}-${ev.id}`,
            league: feed.league,
            sport: feed.sport,
            homeTeam: home.team?.shortDisplayName || home.team?.displayName || 'Local',
            awayTeam: away.team?.shortDisplayName || away.team?.displayName || 'Visitante',
            homeScore: stateStr === 'pre' ? '-' : String(home.score ?? '0'),
            awayScore: stateStr === 'pre' ? '-' : String(away.score ?? '0'),
            homeLogo: home.team?.logo || undefined,
            awayLogo: away.team?.logo || undefined,
            statusText: shortDetail,
            isLive,
          });
        }
      }
      parsed.sort((a, b) => Number(b.isLive) - Number(a.isLive));
      const nextMatches = parsed.slice(0, 18);
      liveScoresCache = { matches: nextMatches, ts: Date.now() };
      livePushHub.broadcastPublic('scores:update', {
        count: liveScoresCache.matches.length,
        ts: liveScoresCache.ts,
      });
      return nextMatches;
    })().finally(() => {
      inFlightScoresRefresh = null;
    });
    return inFlightScoresRefresh;
  };

  app.get('/api/sports/scores', async (_req, res) => {
    const ageMs = liveScoresCache ? Date.now() - liveScoresCache.ts : Number.POSITIVE_INFINITY;
    if (liveScoresCache && ageMs < 45 * 1000) {
      res.setHeader('Cache-Control', 'public, max-age=30');
      return res.json({ success: true, scores: liveScoresCache.matches });
    }
    if (liveScoresCache && ageMs < 10 * 60 * 1000) {
      void refreshLiveScores().catch(() => []);
      res.setHeader('Cache-Control', 'public, max-age=20');
      return res.json({ success: true, scores: liveScoresCache.matches });
    }
    try {
      const scores = await refreshLiveScores();
      res.setHeader('Cache-Control', 'public, max-age=30');
      res.json({ success: true, scores });
    } catch {
      res.json({ success: true, scores: liveScoresCache?.matches || [] });
    }
  });

  app.get('/api/sports/football-board', async (req, res) => {
    const forceRefresh = req.query.refresh === '1';
    if (forceRefresh) {
      res.setHeader('Cache-Control', 'no-store');
    } else {
      applyEdgeCacheHeaders(res, 15, 5, 30);
    }
    const result = await getFootballBoardMatches({
      date: typeof req.query.date === 'string' ? req.query.date : undefined,
      calendar: typeof req.query.calendar === 'string' ? req.query.calendar : undefined,
      league: typeof req.query.league === 'string' ? req.query.league : undefined,
      team: typeof req.query.team === 'string' ? req.query.team : undefined,
      lang: typeof req.query.lang === 'string' ? req.query.lang : undefined,
      tz: typeof req.query.tz === 'string' ? req.query.tz : undefined,
      forceRefresh,
    });
    return res.json({ success: true, ...result });
  });

  app.get('/api/sports/champions-hub', async (req, res) => {
    const rawLang = typeof req.query.lang === 'string' ? req.query.lang.trim().toUpperCase() : 'ES';
    const langKey = rawLang === 'EN' || rawLang === 'ZH' ? rawLang : 'ES';
    const forceRefresh = req.query.refresh === '1';
    if (forceRefresh) {
      res.setHeader('Cache-Control', 'no-store');
    } else {
      applyEdgeCacheHeaders(res, 20, 10, 45);
    }

    const cached = championsHubCache.get(langKey);
    if (!forceRefresh && cached && Date.now() - cached.ts < 20 * 1000) {
      return res.json({ success: true, ...cached.payload });
    }

    try {
      const [boardSettled, standingsSettled] = await Promise.allSettled([
        getFootballBoardMatches({ calendar: 'champions', lang: langKey, forceRefresh }),
        fetchLeagueStandings({
          leagueSlug: 'uefa.champions',
          tournamentName: 'UEFA Champions League',
        }),
      ]);

      const board =
        boardSettled.status === 'fulfilled'
          ? boardSettled.value
          : { dateKey: '', matches: [] };
      const standings = standingsSettled.status === 'fulfilled' ? standingsSettled.value : null;

      const mplusChampions = TDT_NATIONAL_AND_PAY_CHANNELS.find((c) => c.id === 'mplus-champions');
      const daznChannels = TDT_DAZN_AND_MOVISTAR_SPORTS_CHANNELS.filter((c) =>
        ['dazn-1', 'dazn-2', 'dazn-3', 'dazn-4'].includes(c.id)
      );
      const permanentMux = getPermanent247SportsMatches().filter((m) =>
        ['mux-champions', 'mux-uk-sports'].includes(m.id)
      );

      const multiplexChannels = [
        ...(mplusChampions
          ? [
              {
                id: mplusChampions.id,
                name: mplusChampions.name,
                shortMark: mplusChampions.shortMark,
                network: mplusChampions.network,
                quality: mplusChampions.quality,
                description: mplusChampions.description,
                channels: orderBoardChannels(mplusChampions.channels, 'uefa.champions', langKey),
              },
            ]
          : []),
        ...permanentMux.map((mux) => ({
          id: mux.id,
          name: mux.title,
          shortMark: mux.id === 'mux-champions' ? 'MULTI UCL' : 'UK SPORT',
          network: mux.competition,
          quality: '1080p HD',
          description: mux.competition,
          channels: orderBoardChannels(mux.channels || [], 'uefa.champions', langKey),
        })),
        ...daznChannels.map((ch) => ({
          id: ch.id,
          name: ch.name,
          shortMark: ch.shortMark,
          network: ch.network,
          quality: ch.quality,
          description: ch.description,
          channels: orderBoardChannels(ch.channels, 'uefa.champions', langKey),
        })),
      ];

      const payload = {
        dateKey: board.dateKey || '',
        matches: Array.isArray(board.matches) ? board.matches : [],
        standings,
        multiplexChannels,
      };
      championsHubCache.set(langKey, { payload, ts: Date.now() });
      return res.json({ success: true, ...payload });
    } catch (err) {
      logger.warn({ err }, 'champions_hub_fetch_error');
      return res.json({
        success: true,
        dateKey: '',
        matches: [],
        standings: null,
        multiplexChannels: [],
      });
    }
  });

  app.get('/api/sports/match-events/stream', (req, res) => {
    const eventId = String(req.query.eventId || '').trim();
    const fotmobMatchId = String(req.query.fotmobMatchId || '').trim();
    const leagueSlug = String(req.query.leagueSlug || 'all').replace(/[^a-z0-9._-]/gi, '') || 'all';
    const homeTeam = String(req.query.homeTeam || '').trim();
    const awayTeam = String(req.query.awayTeam || '').trim();
    const dateKey = String(req.query.date || '').replace(/\D/g, '').slice(0, 8);
    if (!eventId && !fotmobMatchId && !(homeTeam && awayTeam)) {
      return res.status(400).json({ success: false, error: 'Missing eventId or team info' });
    }
    subscribeMatchEventsStream(req, res, {
      eventId: eventId || undefined,
      fotmobMatchId: fotmobMatchId || undefined,
      leagueSlug,
      homeTeam: homeTeam || undefined,
      awayTeam: awayTeam || undefined,
      dateKey: dateKey || undefined,
    });
  });

  app.get('/api/sports/match-details', async (req, res) => {
    const eventId = String(req.query.eventId || '').trim();
    const fotmobMatchId = String(req.query.fotmobMatchId || '').trim();
    const leagueSlug = String(req.query.leagueSlug || 'all').replace(/[^a-z0-9._-]/gi, '') || 'all';
    const homeTeam = String(req.query.homeTeam || '').trim();
    const awayTeam = String(req.query.awayTeam || '').trim();
    const dateKey = String(req.query.date || '').replace(/\D/g, '').slice(0, 8);
    if (!eventId && !fotmobMatchId && !(homeTeam && awayTeam)) {
      return res.status(400).json({ success: false, error: 'Missing eventId or team info' });
    }
    try {
      const details = await fetchRealFootballMatchDetails({
        eventId, fotmobMatchId, leagueSlug, homeTeam, awayTeam, dateKey: dateKey || undefined,
      });
      if (details.source === 'none') {
        res.setHeader('Cache-Control', 'no-store');
        return res.status(503).json({success:false,error:'Datos del partido todavía no disponibles.'});
      }
      applyEdgeCacheHeaders(res, 20, 8, 40);
      res.json({ success: true, details });
    } catch (err) {
      logger.warn({ err, eventId, fotmobMatchId }, 'match_details_fetch_error');
      res.setHeader('Cache-Control', 'no-store');
      res.status(503).json({ success: false, error: 'Datos del partido temporalmente no disponibles.' });
    }
  });

  app.get('/api/sports/match-stats', (req, res) => {
    const matchId = String(req.query.matchId || req.query.id || 'default').trim();
    const homeTeam = String(req.query.homeTeam || 'Local').trim();
    const awayTeam = String(req.query.awayTeam || 'Visitante').trim();
    const homeScore = Number(req.query.homeScore || 0);
    const awayScore = Number(req.query.awayScore || 0);

    const stats = getOrGenerateMatchStats(matchId, homeTeam, awayTeam, homeScore, awayScore);
    applyEdgeCacheHeaders(res, 30, 15, 60);
    res.json({ success: true, stats });
  });

  // Sofascore-inspired Live Standings (PostgreSQL + Redis v1 5m SWR)
  app.get('/api/sports/standings', async (req, res) => {
    const league = String(req.query.league || 'esp.1').trim();
    try {
      const standings = await getLeagueStandingsCached(league);
      applyEdgeCacheHeaders(res, 120, 60, 300);
      res.json({ success: true, standings });
    } catch (err) {
      logger.warn({ err, league }, 'sports_standings_route_error');
      res.status(500).json({ success: false, error: 'No se pudo cargar la clasificación.' });
    }
  });

  // Sports Editorial News & Matchday Previews (PostgreSQL + Redis v1 5m SWR)
  app.get('/api/sports/news', async (req, res) => {
    const league = String(req.query.league || 'all').trim();
    try {
      const articles = await getSportsNewsFeedCached(league);
      applyEdgeCacheHeaders(res, 120, 60, 300);
      res.json({ success: true, count: articles.length, articles });
    } catch (err) {
      logger.warn({ err, league }, 'sports_news_route_error');
      res.json({ success: true, count: 0, articles: [] });
    }
  });

  // Match Center Insights: Form5, H2H, Momentum Curve, Key Facts & Contextual Mini-Table
  app.get('/api/sports/match-insights', async (req, res) => {
    const eventId = String(req.query.eventId || '').trim();
    const homeTeam = String(req.query.homeTeam || 'Local').trim();
    const awayTeam = String(req.query.awayTeam || 'Visitante').trim();
    const leagueSlug = String(req.query.leagueSlug || 'esp.1').trim();
    if (!eventId && !(homeTeam && awayTeam)) {
      return res.status(400).json({ success: false, error: 'Missing eventId or team names' });
    }
    try {
      const insights = await getMatchCenterInsightsCached({
        eventId: eventId || `${homeTeam}_${awayTeam}`,
        homeTeam,
        awayTeam,
        leagueSlug,
      });
      applyEdgeCacheHeaders(res, 60, 30, 120);
      return res.json({ success: true, insights });
    } catch (err) {
      logger.warn({ err, eventId }, 'sports_match_insights_error');
      return res.json({ success: true, insights: null });
    }
  });

  app.post('/api/sports/verify-match-channels', async (req, res) => {
    try {
      const body = (req.body && typeof req.body === 'object' ? req.body : {}) as {
        channels?: Array<{
          id?: string;
          label?: string;
          lang?: string;
          quality?: string;
          sourceUrl?: string;
          resolvedStreamUrl?: string;
          resolverType?: string;
        }>;
        leagueSlug?: string;
        preferredLang?: string;
        force?: boolean;
      };
      const rawList = Array.isArray(body.channels) ? body.channels.slice(0, 18) : [];
      const leagueSlug = String(body.leagueSlug || 'uefa.champions').trim();
      const preferredLang = resolvePreferredSportsTrackLang(String(body.preferredLang || 'es'));
      const force = Boolean(body.force);

      const safeTracks = rawList.filter((ch) => {
        if (!ch || typeof ch.sourceUrl !== 'string') return false;
        if (isBlocked1001Track(ch)) return false;
        const u = ch.sourceUrl.trim();
        return (
          u.startsWith('/api/providers/live/') ||
          u.startsWith('/api/belix/stream/') ||
          u.startsWith('/api/iptv/live/') ||
          /^https:\/\/(?:rtvelivestream\.rtve\.es|directes-tv-int\.3catdirectes\.cat|rmtv\.akamaized\.net|d2w9q46ikgrcwx\.cloudfront\.net)\//i.test(
            u
          )
        );
      });

      const prioritizedInitial = orderBoardChannels(safeTracks, leagueSlug, preferredLang);
      const toProbe = prioritizedInitial.slice(0, 10);

      await runWithConcurrency(toProbe, 5, async (track) => {
        const prev = force ? undefined : channelHealthMonitor.getTrackHealth(track.sourceUrl);
        const health = await probeChannelTrack(
          {
            sourceUrl: track.sourceUrl,
            resolverType: track.resolverType,
          },
          {
            timeoutMs: 3200,
            previous: prev,
          }
        );
        channelHealthMonitor.setTrackHealth(track.sourceUrl, health);
      });

      const reordered = orderBoardChannels(safeTracks, leagueSlug, preferredLang);
      const summary = {
        up: reordered.filter((c: any) => c.health?.status === 'up').length,
        degraded: reordered.filter((c: any) => c.health?.status === 'degraded').length,
        down: reordered.filter((c: any) => c.health?.status === 'down').length,
        unknown: reordered.filter((c: any) => !c.health?.status || c.health.status === 'unknown').length,
      };
      return res.json({
        ok: true,
        success: true,
        checkedAt: Date.now(),
        channels: reordered,
        summary,
      });
    } catch (err) {
      logger.warn({ err }, 'verify_match_channels_error');
      return res.status(500).json({ ok: false, success: false, error: 'Verification failed' });
    }
  });
}
