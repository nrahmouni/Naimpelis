import { LruTtlCache } from '../../utils/lruCache.ts';
import { SOCCER_BOARD_LEAGUES, type SoccerLeagueFeedDef } from './sportsChannels247.ts';
import {
  buildFootballMatchChannels,
  buildVerifiedTvGuideSummary,
  isFeaturedSpanishClubMatch,
  resolveVerifiedSpanishBroadcasterBadge,
  resolveTeamBadgeUrl,
} from './footballTeamMatcher.ts';
import {
  areFootballFixtureCategoriesCompatible,
  doFootballTeamNamesMatch,
  fetchFotmobDayIndex,
} from '../../services/footballLiveService.ts';
import {
  ensureEpgScheduleReady,
  extractEspnCompBroadcastNames,
  runWithConcurrency,
  verifySingleFixtureTvSchedule,
} from '../../services/tvScheduleVerifier.ts';
import {
  loadFallbackBoardMatchesFromPostgres,
  persistBoardMatchesToPostgres,
} from '../../services/sportsEditorialService.ts';

export type CalendarScopeMode =
  | { kind: 'league'; key: string; slug: string }
  | { kind: 'team'; key: string; teamIds: string[] };

const extendedCalendarCache = new LruTtlCache<string, any[]>(80, 5 * 60 * 1000);
const staleExtendedCalendarCache = new LruTtlCache<string, any[]>(80, 24 * 60 * 60 * 1000);

export function sanitizeTimeZone(rawTz?: string): string {
  const candidate = String(rawTz || '').trim();
  if (!candidate) return 'Europe/Madrid';
  try {
    new Intl.DateTimeFormat('en-CA', { timeZone: candidate }).format(new Date());
    return candidate;
  } catch {
    return 'Europe/Madrid';
  }
}

export function getDateKeyInTimeZone(d: Date = new Date(), timeZone = 'Europe/Madrid'): string {
  const tz = sanitizeTimeZone(timeZone);
  return new Intl.DateTimeFormat('en-CA', { timeZone: tz })
    .format(d)
    .replace(/-/g, '');
}

export function formatKickoffTimeInTimeZone(kickoffDate: Date, timeZone = 'Europe/Madrid'): string {
  if (Number.isNaN(kickoffDate.getTime())) return '20:45';
  const tz = sanitizeTimeZone(timeZone);
  const formatted = new Intl.DateTimeFormat('es-ES', {
    timeZone: tz,
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(kickoffDate);
  return formatted.startsWith('24:') ? `00:${formatted.slice(3)}` : formatted;
}

export function formatDateLabelInTimeZone(
  kickoffDate: Date,
  timeZone = 'Europe/Madrid',
  todayKey = getDateKeyInTimeZone(new Date(), timeZone)
): string {
  if (Number.isNaN(kickoffDate.getTime())) return '';
  const tz = sanitizeTimeZone(timeZone);
  const matchKey = getDateKeyInTimeZone(kickoffDate, tz);
  if (matchKey === todayKey) return 'Hoy';
  const tomorrowKey = getDateKeyInTimeZone(new Date(Date.now() + 86_400_000), tz);
  if (matchKey === tomorrowKey) return 'Mañana';
  const yesterdayKey = getDateKeyInTimeZone(new Date(Date.now() - 86_400_000), tz);
  if (matchKey === yesterdayKey) return 'Ayer';
  const raw = new Intl.DateTimeFormat('es-ES', {
    timeZone: tz,
    weekday: 'short',
    day: '2-digit',
    month: 'short',
  })
    .format(kickoffDate)
    .replace(/\./g, '');
  return raw.replace(/\s+/g, ' ').trim();
}

export function getMadridDateKey(d: Date = new Date()): string {
  return getDateKeyInTimeZone(d, 'Europe/Madrid');
}

export function formatMadridDateLabel(kickoffDate: Date, todayKey = getMadridDateKey()): string {
  return formatDateLabelInTimeZone(kickoffDate, 'Europe/Madrid', todayKey);
}

function normQuery(raw: string): string {
  return String(raw || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
}

export function resolveCalendarScopeMode(params: {
  calendar?: string;
  league?: string;
  team?: string;
}): CalendarScopeMode | null {
  const cal = normQuery(params.calendar || '');
  const lg = normQuery(params.league || '');
  const tm = normQuery(params.team || '');
  const combined = [cal, lg, tm].filter(Boolean).join(' ');
  if (!combined) return null;

  if (
    combined.includes('barca_madrid') ||
    combined.includes('barca madrid') ||
    combined.includes('clasico') ||
    (combined.includes('barc') && combined.includes('madrid'))
  ) {
    return { kind: 'team', key: 'barca_madrid', teamIds: ['83', '86'] };
  }
  if (
    /\b(espana|spain|seleccion|seleccion espanola|la roja)\b/.test(combined) &&
    !combined.includes('espanyol')
  ) {
    return { kind: 'team', key: 'espana', teamIds: ['164'] };
  }
  if (
    /\b(atletico|atleti|atl madrid|atletico madrid|atletico de madrid)\b/.test(combined) &&
    !combined.includes('athletic')
  ) {
    return { kind: 'team', key: 'atletico', teamIds: ['1068'] };
  }
  if (
    (combined.includes('barcelona') || combined === 'barca') &&
    !combined.includes('ecuador') &&
    !combined.includes('guayaquil') &&
    !combined.includes('barcelona sc')
  ) {
    return { kind: 'team', key: 'barcelona', teamIds: ['83'] };
  }
  if (combined.includes('real_madrid') || combined.includes('real madrid')) {
    return { kind: 'team', key: 'real_madrid', teamIds: ['86'] };
  }

  if (combined.includes('champions') || combined === 'uefa.champions') {
    return { kind: 'league', key: 'champions', slug: 'uefa.champions' };
  }
  if (combined.includes('europa') || combined === 'uefa.europa') {
    return { kind: 'league', key: 'europa', slug: 'uefa.europa' };
  }
  if (combined.includes('hypermotion') || combined === 'esp.2') {
    return { kind: 'league', key: 'hypermotion', slug: 'esp.2' };
  }
  if (combined.includes('laliga') || combined === 'esp.1') {
    return { kind: 'league', key: 'laliga', slug: 'esp.1' };
  }
  if (combined.includes('premier') || combined === 'eng.1') {
    return { kind: 'league', key: 'premier', slug: 'eng.1' };
  }
  if (combined.includes('serie a') || combined.includes('seriea') || combined === 'ita.1') {
    return { kind: 'league', key: 'seriea', slug: 'ita.1' };
  }
  if (combined.includes('bundesliga') || combined === 'ger.1') {
    return { kind: 'league', key: 'bundesliga', slug: 'ger.1' };
  }
  if (combined.includes('nations') || combined === 'uefa.nations') {
    return { kind: 'league', key: 'nations', slug: 'uefa.nations' };
  }
  if (combined === 'world' || combined.includes('mundial') || combined === 'fifa.world') {
    return { kind: 'league', key: 'world', slug: 'fifa.world' };
  }

  return null;
}

function findLeagueMeta(slug: string, fallbackName?: string): SoccerLeagueFeedDef {
  const lower = String(slug || '').toLowerCase();
  const known = SOCCER_BOARD_LEAGUES.find((l) => l.slug.toLowerCase() === lower);
  if (known) return known;
  return {
    slug: lower || 'soccer.all',
    regionName: lower.startsWith('esp.')
      ? 'España'
      : lower.startsWith('uefa.')
        ? 'Europa'
        : lower.startsWith('eng.')
          ? 'Inglaterra'
          : lower.startsWith('fifa.')
            ? 'Internacional'
            : 'Fútbol',
    leagueName: fallbackName || 'Competición',
    regionFlagUrl: lower.startsWith('esp.')
      ? 'https://flagcdn.com/w40/es.png'
      : lower.startsWith('eng.')
        ? 'https://flagcdn.com/w40/gb-eng.png'
        : lower.startsWith('fifa.')
          ? 'https://flagcdn.com/w40/un.png'
          : 'https://flagcdn.com/w40/eu.png',
    priority: lower.startsWith('fifa.') || lower.startsWith('uefa.nations') ? 3 : 12,
    broadcasterProfile: lower.startsWith('esp.')
      ? 'laliga'
      : lower.startsWith('fifa.') || lower.startsWith('uefa.nations')
        ? 'spain_nt'
        : 'europe',
  };
}

export function formatSpanishMatchdayLabel(rawRound: unknown, _leagueSlug?: string): string | undefined {
  const txt = String(rawRound ?? '').trim();
  if (!txt) return undefined;
  if (/^\d+$/.test(txt)) return `Jornada ${txt}`;
  if (/league phase|fase de liga/i.test(txt)) return 'Fase de Liga';
  if (/round of 16|octavos/i.test(txt)) return 'Octavos';
  if (/quarterfinal|cuartos/i.test(txt)) return 'Cuartos';
  if (/semifinal|semifinales/i.test(txt)) return 'Semifinales';
  if (/^final$/i.test(txt)) return 'Final';
  if (/knockout.*playoff|playoffs/i.test(txt)) return 'Playoffs';
  if (/group stage|fase de grupos/i.test(txt)) return 'Fase de Grupos';
  return undefined;
}

export function translateFootballStatusLabel(rawStatus: string, state: 'live' | 'upcoming' | 'finished'): string {
  const s = String(rawStatus || '').trim();
  if (/postponed|\bpst\b/i.test(s)) return 'Aplazado';
  if (/cancel|\bcan\b/i.test(s)) return 'Cancelado';
  if (/suspend|abandon/i.test(s)) return 'Suspendido';
  if (state === 'live') {
    if (/^(ht|half-time|half time)$/i.test(s)) return 'Descanso';
    return s || 'EN VIVO';
  }
  if (state === 'finished') {
    if (/pen/i.test(s)) return 'Penaltis';
    if (/aet/i.test(s)) return 'Prórroga';
    return 'Final';
  }
  if (/tbd/i.test(s)) return 'Por confirmar';
  return 'Por empezar';
}

function mapEspnEventToBoardItem(
  ev: any,
  leagueDef: SoccerLeagueFeedDef,
  scrapedMatches: any[],
  todayKey: string,
  espnLeagueLogo?: string,
  timeZone = 'Europe/Madrid'
) {
  const eventId = String(ev?.id || '').trim();
  const comp = ev?.competitions?.[0];
  const competitors: any[] = Array.isArray(comp?.competitors) ? comp.competitors : [];
  const home = competitors.find((c) => c.homeAway === 'home') || competitors[0];
  const away = competitors.find((c) => c.homeAway === 'away') || competitors[1];
  if (!eventId || !home || !away) return null;

  const kickoffDate = ev?.date ? new Date(ev.date) : new Date();
  const kickoffTime = Number.isNaN(kickoffDate.getTime())
    ? '20:45'
    : formatKickoffTimeInTimeZone(kickoffDate, timeZone);
  const kickoffDateLabel = formatDateLabelInTimeZone(kickoffDate, timeZone, todayKey);

  const stType = comp?.status?.type || ev?.status?.type || {};
  const rawState = String(stType?.state || '').toLowerCase();
  const statusName = String(stType?.name || '');
  const statusState: 'live' | 'upcoming' | 'finished' =
    rawState === 'in' ? 'live' : rawState === 'post' ? 'finished' : 'upcoming';

  const rawLiveClock = String(
    comp?.status?.displayClock || ev?.status?.displayClock || stType?.shortDetail || ''
  ).trim();
  const statusLabel =
    statusState === 'live'
      ? translateFootballStatusLabel(statusName.includes('HALFTIME') ? 'HT' : rawLiveClock, 'live')
      : translateFootballStatusLabel(statusName || stType?.shortDetail || '', statusState);

  const homeTeam = String(home.team?.shortDisplayName || home.team?.displayName || 'Local').trim();
  const awayTeam = String(away.team?.shortDisplayName || away.team?.displayName || 'Visitante').trim();
  const isInternational =
    leagueDef.slug.startsWith('uefa.nations') ||
    leagueDef.slug.startsWith('uefa.euro') ||
    leagueDef.slug.startsWith('fifa.');

  const kickoffMs = kickoffDate.getTime() || 0;
  const espnBroadcasts = extractEspnCompBroadcastNames(comp);

  const matchdayLabel = formatSpanishMatchdayLabel(
    comp?.round?.number ?? comp?.notes?.[0]?.text,
    leagueDef.slug
  );

  return {
    id: `fb-${eventId}`,
    eventId,
    leagueSlug: leagueDef.slug,
    regionName: leagueDef.regionName,
    leagueName: leagueDef.leagueName,
    groupTitle: `${leagueDef.regionName}: ${leagueDef.leagueName}`,
    regionFlagUrl: leagueDef.regionFlagUrl,
    leagueLogoUrl: espnLeagueLogo,
    priority: leagueDef.priority,
    kickoffIso: kickoffDate.toISOString(),
    kickoffTime,
    kickoffMs,
    kickoffDateLabel,
    statusState,
    statusLabel,
    matchdayLabel,
    spanishBroadcaster: null as ReturnType<typeof resolveVerifiedSpanishBroadcasterBadge>,
    verifiedTvGuide: { checked: false } as ReturnType<typeof buildVerifiedTvGuideSummary>,
    homeTeam,
    awayTeam,
    homeShort: String(home.team?.abbreviation || homeTeam.slice(0, 3)).toUpperCase(),
    awayShort: String(away.team?.abbreviation || awayTeam.slice(0, 3)).toUpperCase(),
    homeLogo: resolveTeamBadgeUrl(home.team, isInternational),
    awayLogo: resolveTeamBadgeUrl(away.team, isInternational),
    homeScore: statusState === 'upcoming' ? '-' : String(home.score?.displayValue ?? home.score ?? '0'),
    awayScore: statusState === 'upcoming' ? '-' : String(away.score?.displayValue ?? away.score ?? '0'),
    homeRedCards: 0,
    awayRedCards: 0,
    channels: [] as ReturnType<typeof buildFootballMatchChannels>,
    _leagueDef: leagueDef,
    _espnBroadcasts: espnBroadcasts,
  };
}

async function fetchJsonSafe(url: string, timeoutMs = 3200): Promise<any | null> {
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(timeoutMs) });
    return res.ok ? await res.json() : null;
  } catch {
    return null;
  }
}

export async function fetchExtendedFootballCalendar(
  scope: CalendarScopeMode,
  scrapedMatches: any[],
  timeZone = 'Europe/Madrid'
): Promise<any[]> {
  const safeTz = sanitizeTimeZone(timeZone);
  const todayKey = getDateKeyInTimeZone(new Date(), safeTz);
  const cacheKey = `${scope.key}:${todayKey}:${safeTz}`;
  const cached = extendedCalendarCache.get(cacheKey);
  if (cached && cached.length > 0) return cached;

  await ensureEpgScheduleReady(350);

  const itemsMap = new Map<string, any>();
  let validScheduleResponses = 0;
  const recent7DaysCutoffKey = getDateKeyInTimeZone(new Date(Date.now() - 10 * 86_400_000), safeTz);
  const future35DaysKey = getDateKeyInTimeZone(new Date(Date.now() + 35 * 86_400_000), safeTz);

  if (scope.kind === 'team') {
    const reqs = scope.teamIds.flatMap((teamId) => {
      const base = [
        fetchJsonSafe(`https://site.web.api.espn.com/apis/site/v2/sports/soccer/all/teams/${teamId}/schedule?fixture=true&lang=es&region=es`, 4200),
        fetchJsonSafe(`https://site.web.api.espn.com/apis/site/v2/sports/soccer/all/teams/${teamId}/schedule?lang=es&region=es`, 4200),
      ];
      if (teamId === '164') {
        base.push(
          fetchJsonSafe(`https://site.web.api.espn.com/apis/site/v2/sports/soccer/uefa.nations/teams/164/schedule?lang=es&region=es`, 3800),
          fetchJsonSafe(`https://site.web.api.espn.com/apis/site/v2/sports/soccer/fifa.worldq.uefa/teams/164/schedule?lang=es&region=es`, 3800)
        );
      }
      return base;
    });
    const results = await Promise.all(reqs);
    const recentFinishedFallback: any[] = [];

    for (const json of results) {
      if (Array.isArray(json?.events)) validScheduleResponses++;
      const events: any[] = Array.isArray(json?.events) ? json.events : [];
      for (const ev of events) {
        const eventId = String(ev?.id || '').trim();
        if (!eventId || itemsMap.has(eventId)) continue;

        const defaultSlug = scope.key === 'espana' ? 'uefa.nations' : 'esp.1';
        const leagueSlug = String(ev?.league?.slug || defaultSlug).toLowerCase();
        const leagueMeta = findLeagueMeta(
          leagueSlug,
          ev?.league?.shortName || ev?.league?.name
        );
        const mapped = mapEspnEventToBoardItem(
          ev,
          leagueMeta,
          scrapedMatches,
          todayKey,
          undefined,
          safeTz
        );
        if (!mapped) continue;
        if (
          !isFeaturedSpanishClubMatch(
            mapped.homeTeam,
            mapped.awayTeam,
            `${mapped.leagueSlug} ${mapped.leagueName}`
          )
        ) {
          continue;
        }

        const evDateKey = mapped.kickoffMs
          ? getDateKeyInTimeZone(new Date(mapped.kickoffMs), safeTz)
          : todayKey;

        // Keep live, all upcoming within 45 days, and recent finished within last 10 days
        if (mapped.statusState === 'finished') {
          if (evDateKey >= recent7DaysCutoffKey) {
            itemsMap.set(eventId, mapped);
          } else {
            recentFinishedFallback.push(mapped);
          }
          continue;
        }
        itemsMap.set(eventId, mapped);
      }
    }

    if (itemsMap.size === 0 && recentFinishedFallback.length > 0) {
      for (const item of recentFinishedFallback.slice(-8)) {
        itemsMap.set(item.eventId, item);
      }
    }
  } else {
    const leagueMeta = findLeagueMeta(scope.slug);
    // Fetch current matchday + full season calendar from site.web.api.espn.com (bypasses Akamai WAF on site.api.espn.com)
    const defaultBoard = await fetchJsonSafe(
      `https://site.web.api.espn.com/apis/site/v2/sports/soccer/${scope.slug}/scoreboard?lang=es&region=es`,
      4200
    );

    const scoreboards: any[] = defaultBoard ? [defaultBoard] : [];
    const targetDates: string[] = [];
    const seenDates = new Set<string>();
    const addDateKey = (dk: string) => {
      const clean = String(dk || '').replace(/[^0-9]/g, '').slice(0, 8);
      if (clean.length === 8 && !seenDates.has(clean)) {
        seenDates.add(clean);
        targetDates.push(clean);
      }
    };

    // 1. Extract exact upcoming & recent matchdays directly from ESPN's season calendar array (esp.1, eng.1, ita.1, uefa.*)
    const rawCal = defaultBoard?.leagues?.[0]?.calendar;
    if (Array.isArray(rawCal)) {
      const isoDates = rawCal
        .map((item: any) => {
          if (typeof item === 'string') return item;
          if (item && typeof item === 'object') {
            return String(item.startDate || item.value || item.date || '');
          }
          return '';
        })
        .map((iso: string) => iso.slice(0, 10).replace(/-/g, ''))
        .filter((dk: string) => /^\d{8}$/.test(dk))
        .sort();
      if (isoDates.length > 0) {
        const upcomingCal = isoDates.filter((d: string) => d >= todayKey).slice(0, 7);
        const recentCal = isoDates.filter((d: string) => d < todayKey && d >= recent7DaysCutoffKey).slice(-2);
        for (const d of [...upcomingCal, ...recentCal]) addDateKey(d);
      }
    }

    // 2. For tournament scopes (e.g. uefa.champions / uefa.europa) whose calendar uses phase entries,
    //    probe upcoming Tue/Wed/Thu matchdays across the next 48 days in parallel
    if (targetDates.length === 0) {
      const isEuropa = scope.slug.includes('europa') || scope.slug.includes('conference');
      const preferredWeekdays = isEuropa ? [4] : [2, 3];
      for (let d = 0; d <= 48 && targetDates.length < 10; d += 1) {
        const dt = new Date(Date.now() + d * 86_400_000);
        if (preferredWeekdays.includes(dt.getUTCDay())) {
          addDateKey(getDateKeyInTimeZone(dt, safeTz));
        }
      }
    }

    // Always include today + next 3 days if room remains
    for (let d = 0; d <= 3 && targetDates.length < 8; d += 1) {
      addDateKey(getDateKeyInTimeZone(new Date(Date.now() + d * 86_400_000), safeTz));
    }

    if (targetDates.length > 0) {
      const extraBoards = await Promise.all(
        targetDates.slice(0, 6).map((dk) =>
          fetchJsonSafe(
            `https://site.web.api.espn.com/apis/site/v2/sports/soccer/${scope.slug}/scoreboard?dates=${dk}&lang=es&region=es`,
            3200
          )
        )
      );
      for (const b of extraBoards) {
        if (b) scoreboards.push(b);
      }
    }

    const recentFinishedFallback: any[] = [];
    for (const board of scoreboards) {
      const espnLeagueLogo = String(board?.leagues?.[0]?.logos?.[0]?.href || '').trim() || undefined;
      if (Array.isArray(board?.events)) validScheduleResponses++;
      const events: any[] = Array.isArray(board?.events) ? board.events : [];
      for (const ev of events) {
        const eventId = String(ev?.id || '').trim();
        if (!eventId || itemsMap.has(eventId)) continue;
        const mapped = mapEspnEventToBoardItem(
          ev,
          leagueMeta,
          scrapedMatches,
          todayKey,
          espnLeagueLogo,
          safeTz
        );
        if (!mapped) continue;
        const evDateKey = mapped.kickoffMs
          ? getDateKeyInTimeZone(new Date(mapped.kickoffMs), safeTz)
          : todayKey;
        if (mapped.statusState === 'finished') {
          if (evDateKey >= recent7DaysCutoffKey) {
            itemsMap.set(eventId, mapped);
          } else {
            recentFinishedFallback.push(mapped);
          }
          continue;
        }
        itemsMap.set(eventId, mapped);
      }
    }

    if (itemsMap.size === 0 && recentFinishedFallback.length > 0) {
      recentFinishedFallback.sort((a, b) => (b.kickoffMs || 0) - (a.kickoffMs || 0));
      for (const item of recentFinishedFallback.slice(0, 16)) {
        itemsMap.set(item.eventId, item);
      }
    }
  }

  if (validScheduleResponses === 0 || itemsMap.size === 0) {
    const pgFallback = await loadFallbackBoardMatchesFromPostgres(scope.key).catch(() => []);
    if (pgFallback.length > 0) {
      return pgFallback;
    }
    const staleHit = staleExtendedCalendarCache.get(cacheKey);
    if (staleHit && staleHit.length > 0) {
      return staleHit;
    }
    if (validScheduleResponses === 0) {
      return [];
    }
  }

  const rawList = Array.from(itemsMap.values()).sort((a, b) => {
    const rank = (s: string) => (s === 'live' ? 0 : s === 'upcoming' ? 1 : 2);
    if (rank(a.statusState) !== rank(b.statusState)) {
      return rank(a.statusState) - rank(b.statusState);
    }
    if (a.statusState === 'finished') {
      return (b.kickoffMs || 0) - (a.kickoffMs || 0);
    }
    return (a.kickoffMs || 0) - (b.kickoffMs || 0);
  });

  // Always attach immediate channels for every fixture so zero rows lack 1-tap watch signals
  for (const it of rawList) {
    if (!Array.isArray(it.channels) || it.channels.length === 0) {
      it.channels = buildFootballMatchChannels({
        matchId: it.id,
        homeTeam: it.homeTeam,
        awayTeam: it.awayTeam,
        statusState: it.statusState,
        league: it._leagueDef,
        scrapedMatches,
        kickoffMs: it.kickoffMs,
      });
    }
  }

  // Soft-capped 1.4s verification for near-term fixtures so cold latency stays strictly < 4s
  const nearTermItems = rawList
    .filter((it) => {
      if (it.statusState === 'finished') return false;
      const diffDays = it.kickoffMs ? (it.kickoffMs - Date.now()) / 86_400_000 : 0;
      return diffDays >= -1 && diffDays <= 7;
    })
    .slice(0, 14);

  if (nearTermItems.length > 0) {
    await Promise.race([
      (async () => {
        const nearDates = Array.from(
          new Set(nearTermItems.map((it) => getDateKeyInTimeZone(new Date(it.kickoffMs || Date.now()), 'Europe/Madrid')))
        ).slice(0, 2);
        const fotmobByDate = new Map<string, Awaited<ReturnType<typeof fetchFotmobDayIndex>>>();
        await Promise.all(
          nearDates.map(async (dk) => {
            const list = await fetchFotmobDayIndex(dk).catch(() => []);
            fotmobByDate.set(dk, list);
          })
        );

        await runWithConcurrency(nearTermItems, 8, async (it) => {
          const dk = getDateKeyInTimeZone(new Date(it.kickoffMs || Date.now()), 'Europe/Madrid');
          const dayMatches = fotmobByDate.get(dk) || [];
          const itContext = `${it.leagueSlug || ''} ${it.leagueName || ''} ${it.homeTeam} ${it.awayTeam}`;
          const fm = dayMatches.find((m) => {
            const mContext = `${m.leagueName || ''} ${m.homeName} ${m.awayName}`;
            if (!areFootballFixtureCategoriesCompatible(itContext, mContext)) return false;
            if (it.kickoffMs > 0 && m.kickoffMs > 0 && Math.abs(it.kickoffMs - m.kickoffMs) > 2.5 * 3600_000) {
              return false;
            }
            return (
              (doFootballTeamNamesMatch(it.homeTeam, m.homeName) &&
                doFootballTeamNamesMatch(it.awayTeam, m.awayName)) ||
              (doFootballTeamNamesMatch(it.homeTeam, m.awayName) &&
                doFootballTeamNamesMatch(it.awayTeam, m.homeName))
            );
          });
          if (fm?.fotmobId) {
            it.fotmobMatchId = fm.fotmobId;
            if (!it.homeLogo && fm.homeLogo) it.homeLogo = fm.homeLogo;
            if (!it.awayLogo && fm.awayLogo) it.awayLogo = fm.awayLogo;
          }
          const verifiedSchedule = await verifySingleFixtureTvSchedule({
            homeTeam: it.homeTeam,
            awayTeam: it.awayTeam,
            kickoffMs: it.kickoffMs,
            fotmobMatchId: it.fotmobMatchId,
            espnBroadcasts: it._espnBroadcasts,
            queryExternalListings: false,
          });
          it.spanishBroadcaster = resolveVerifiedSpanishBroadcasterBadge(verifiedSchedule);
          it.verifiedTvGuide = buildVerifiedTvGuideSummary(verifiedSchedule);
          it.channels = buildFootballMatchChannels({
            matchId: it.id,
            homeTeam: it.homeTeam,
            awayTeam: it.awayTeam,
            statusState: it.statusState,
            league: it._leagueDef,
            scrapedMatches,
            kickoffMs: it.kickoffMs,
            verifiedSchedule,
          });
        });
      })(),
      new Promise<void>((resolve) => setTimeout(resolve, 750)),
    ]);
  }

  const list = rawList.map((it) => {
    const clean = { ...it };
    delete clean._leagueDef;
    delete clean._espnBroadcasts;
    return clean;
  });

  if (list.length > 0) {
    extendedCalendarCache.set(cacheKey, list);
    staleExtendedCalendarCache.set(cacheKey, list);
    void persistBoardMatchesToPostgres(list).catch(() => {});
  }
  return list;
}
