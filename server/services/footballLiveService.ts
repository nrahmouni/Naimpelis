import type {
  FootballMatchDetails,
  FootballMatchShotItem,
  FootballMomentumPoint,
} from '../../src/types.ts';
import {
  FOTMOB_HEADERS,
  doFootballTeamNamesMatch,
  findMatchingFotmobFixture,
  isFotmobAuthBlocked,
  markFotmobAuthBlocked,
} from './footballHelpers/teamMatchingAndFotmobDay.ts';
import { parseEspnSummaryFallback } from './footballHelpers/espnSummaryFallback.ts';
import { mergeMatchSnapshot } from '../../shared/footballMatchSnapshot.ts';
import {
  fetchFotmobLiveCommentary,
  parseFotmobEvents,
  parseFotmobLineupTeam,
  parseFotmobPeriodStats,
} from './footballHelpers/fotmobDetailsParsers.ts';
import { fetchLeagueStandings } from './footballHelpers/standingsParser.ts';
import {
  findMatchingEspnGlobalFixture,
  findMatchingLiveScoreFixture,
} from './footballHelpers/liveScoreFallback.ts';

export * from './footballHelpers/teamMatchingAndFotmobDay.ts';

const fotmobDetailsCache = new Map<string, { details: FootballMatchDetails; ts: number }>();

export async function fetchRealFootballMatchDetails(params: {
  eventId?: string;
  fotmobMatchId?: string;
  leagueSlug?: string;
  homeTeam?: string;
  awayTeam?: string;
  dateKey?: string;
  maxCacheAgeMs?: number;
}): Promise<FootballMatchDetails> {
  const cleanEventId = String(params.eventId || '').trim();
  let cleanLeagueSlug = String(params.leagueSlug || 'all').replace(/[^a-z0-9._-]/gi, '') || 'all';
  const requestedFotmobId = String(params.fotmobMatchId || '').replace(/\D/g, '');
  const ambiguousLeague = /^(all$|live\.|fotmob\.)/.test(cleanLeagueSlug);
  // FotMob and ESPN use independent numeric identifiers.
  let numericEspnId = /^\d+$/.test(cleanEventId) &&
    !(requestedFotmobId && cleanEventId === requestedFotmobId && ambiguousLeague)
    ? cleanEventId : '';

  const cacheKey = `${requestedFotmobId ? 'fotmob:' + requestedFotmobId : numericEspnId ? 'espn:' + numericEspnId : `teams:${params.homeTeam || ''}-${params.awayTeam || ''}`}:${cleanLeagueSlug}:${params.dateKey || ''}`;
  const cached = fotmobDetailsCache.get(cacheKey);
  if (cached) {
    const missingDetails = !cached.details.stats?.length ||
      !cached.details.homeLineup?.starters?.length || !cached.details.awayLineup?.starters?.length;
    const defaultTtl =
      missingDetails ? 10 * 1000 :
      cached.details.statusState === 'live'
        ? 12 * 1000
        : cached.details.source === 'none' || cached.details.statusState === 'upcoming'
        ? 10 * 1000
        : 3 * 60 * 1000;
    const ttl =
      typeof params.maxCacheAgeMs === 'number'
        ? Math.min(defaultTtl, Math.max(1_000, params.maxCacheAgeMs))
        : defaultTtl;
    if (Date.now() - cached.ts < ttl) {
      return cached.details;
    }
  }

  const cacheSnapshot = (incoming: FootballMatchDetails): FootballMatchDetails => {
    // Preserve known real details during partial upstream responses. A fully
    // unavailable provider must not keep refreshing the age of stale data.
    const previous = fotmobDetailsCache.get(cacheKey);
    if (incoming.source === 'none') {
      return previous && Date.now() - previous.ts < 120_000 ? previous.details : incoming;
    }
    const details = mergeMatchSnapshot(previous?.details || null, incoming);
    fotmobDetailsCache.set(cacheKey, { details, ts: Date.now() });
    if (fotmobDetailsCache.size > 512) {
      const oldest = fotmobDetailsCache.keys().next().value;
      if (oldest !== undefined) fotmobDetailsCache.delete(oldest);
    }
    return details;
  };

  let fotmobId = requestedFotmobId;
  const [matchedFotmob, matchedEspnGlobal, matchedLiveScore] = await Promise.all([
    !fotmobId && params.homeTeam && params.awayTeam
      ? findMatchingFotmobFixture({
          homeTeam: params.homeTeam,
          awayTeam: params.awayTeam,
          dateKey: params.dateKey,
          competitionContext: cleanLeagueSlug,
        }).catch(() => null)
      : Promise.resolve(null),
    (!numericEspnId || /^(all|live\.|fotmob\.)/.test(cleanLeagueSlug)) && params.homeTeam && params.awayTeam
      ? findMatchingEspnGlobalFixture({
          homeTeam: params.homeTeam,
          awayTeam: params.awayTeam,
          dateKey: params.dateKey,
          competitionContext: cleanLeagueSlug,
        }).catch(() => null)
      : Promise.resolve(null),
    params.homeTeam && params.awayTeam
      ? findMatchingLiveScoreFixture({
          homeTeam: params.homeTeam,
          awayTeam: params.awayTeam,
          maxAgeMs: params.maxCacheAgeMs,
          competitionContext: cleanLeagueSlug,
        }).catch(() => null)
      : Promise.resolve(null),
  ]);

  if (!fotmobId && matchedFotmob) {
    fotmobId = matchedFotmob.fotmobId;
  }
  if (matchedEspnGlobal?.eventId && (ambiguousLeague || !numericEspnId || numericEspnId === matchedEspnGlobal.eventId)) {
    numericEspnId = matchedEspnGlobal.eventId;
    if (matchedEspnGlobal.leagueSlug && matchedEspnGlobal.leagueSlug !== 'all') {
      cleanLeagueSlug = matchedEspnGlobal.leagueSlug;
    }
  }

  const espnSummaryLeague =
    cleanLeagueSlug.startsWith('live.') || cleanLeagueSlug.startsWith('fotmob.')
      ? 'all'
      : cleanLeagueSlug;

  // Validate team identity before accepting a summary, and retry with the
  // generic competition endpoint if the specific competition is unavailable.
  const fetchEspnSummary = async (id: string, league: string) => {
    for (const slug of Array.from(new Set([league, 'all']))) {
      const raw = await fetch(
        `https://site.web.api.espn.com/apis/site/v2/sports/soccer/${slug}/summary?event=${id}&lang=es&region=es`,
        { signal: AbortSignal.timeout(4500) }
      ).then(r => r.ok ? r.json() : null).catch(() => null);
      const competitors = raw?.header?.competitions?.[0]?.competitors;
      if (!Array.isArray(competitors) || competitors.length < 2) continue;
      const home = competitors.find((c: any) => c.homeAway === 'home');
      const away = competitors.find((c: any) => c.homeAway === 'away');
      const matches = (expected: string | undefined, team: any) =>
        !expected || [team?.shortDisplayName, team?.displayName, team?.name]
          .some(name => typeof name === 'string' && doFootballTeamNamesMatch(expected, name));
      if (!matches(params.homeTeam, home?.team) || !matches(params.awayTeam, away?.team)) continue;
      return raw;
    }
    return null;
  };

  const canCallFotmob = Boolean(fotmobId) && !isFotmobAuthBlocked();
  const [fotmobRaw, fotmobCommentary, espnRaw] = await Promise.all([
    canCallFotmob
      ? fetch(`https://www.fotmob.com/api/data/matchDetails?matchId=${fotmobId}`, {
          headers: FOTMOB_HEADERS,
          signal: AbortSignal.timeout(4500),
        })
          .then((r) => {
            if (r.status === 401 || r.status === 403) {
              markFotmobAuthBlocked();
              return null;
            }
            return r.ok ? r.json() : null;
          })
          .catch(() => null)
      : Promise.resolve(null),
    canCallFotmob ? fetchFotmobLiveCommentary(fotmobId) : Promise.resolve([]),
    numericEspnId
      ? fetchEspnSummary(numericEspnId, espnSummaryLeague)
      : Promise.resolve(null),
  ]);

  const espnParsed = espnRaw ? parseEspnSummaryFallback(espnRaw, numericEspnId) : null;

  if (fotmobRaw && (fotmobRaw.content || fotmobRaw.header)) {
    const header = fotmobRaw.header || {};
    const general = fotmobRaw.general || {};
    const content = fotmobRaw.content || {};
    const st = header.status || {};
    const teams: any[] = Array.isArray(header.teams) ? header.teams : [];
    const homeTeamObj = teams[0] || {};
    const awayTeamObj = teams[1] || {};
    const homeTeamId = Number(homeTeamObj.id || 0);
    const awayTeamId = Number(awayTeamObj.id || 0);
    const homeName = String(homeTeamObj.name || params.homeTeam || 'Local').trim();
    const awayName = String(awayTeamObj.name || params.awayTeam || 'Visitante').trim();

    const started = Boolean(st.started);
    const finished = Boolean(st.finished);
    const cancelled = Boolean(st.cancelled);
    const statusState: 'live' | 'upcoming' | 'finished' =
      finished || cancelled ? 'finished' : started ? 'live' : 'upcoming';

    let statusLabel = '';
    if (statusState === 'live') {
      const raw = String(st?.liveTime?.long || st?.liveTime?.short || st?.reason?.short || 'EN VIVO').trim();
      statusLabel = /^(ht|half-time|half time|half_time|descanso)$/i.test(raw) ? 'Descanso' : raw;
    } else if (statusState === 'finished') {
      const raw = String(st?.reason?.short || 'FT').trim();
      statusLabel = /^(ft|full-time|full time|finished)$/i.test(raw) ? 'Final' : raw;
    } else {
      statusLabel = 'Por empezar';
    }

    const homeLineup = parseFotmobLineupTeam(
      content?.lineup?.homeTeam,
      espnParsed?.espnHeightsByName
    );
    const awayLineup = parseFotmobLineupTeam(
      content?.lineup?.awayTeam,
      espnParsed?.espnHeightsByName
    );

    const periods = content?.stats?.Periods || {};
    const allStats = parseFotmobPeriodStats(
      periods.All,
      homeLineup?.avgRating,
      awayLineup?.avgRating
    );
    const firstHalfStats = parseFotmobPeriodStats(periods.FirstHalf);
    const secondHalfStats = parseFotmobPeriodStats(periods.SecondHalf);

    const rawShots: any[] = Array.isArray(content?.shotmap?.shots)
      ? content.shotmap.shots
      : [];
    const shotsMap: FootballMatchShotItem[] = rawShots.map((sh, idx) => {
      const isHomeShot = homeTeamId ? Number(sh?.teamId) === homeTeamId : true;
      const rawX = Number(sh?.x || 50);
      const rawY = Number(sh?.y || 34);
      const normX = Math.max(2, Math.min(98, (rawX / 105) * 100));
      const normY = Math.max(4, Math.min(96, (rawY / 68) * 100));
      const x = isHomeShot ? normX : 100 - normX;
      const y = isHomeShot ? normY : 100 - normY;

      const onGoalRaw = sh?.onGoalShot;
      const onGoalShot =
        onGoalRaw &&
        typeof onGoalRaw.x === 'number' &&
        typeof onGoalRaw.y === 'number'
          ? { x: onGoalRaw.x, y: onGoalRaw.y }
          : null;

      return {
        id: String(sh?.id || `shot-${idx}`),
        x,
        y,
        onTarget: Boolean(sh?.isOnTarget),
        isGoal: String(sh?.eventType || '').toLowerCase() === 'goal',
        isBlocked: Boolean(sh?.isBlocked),
        home: isHomeShot,
        minute: `${sh?.min ?? 0}${sh?.minAdded ? `+${sh.minAdded}` : ''}'`,
        player: String(sh?.playerName || 'Jugador').trim(),
        xG: typeof sh?.expectedGoals === 'number' ? +sh.expectedGoals.toFixed(2) : undefined,
        shotType: sh?.shotType ? String(sh.shotType) : undefined,
        situation: sh?.situation ? String(sh.situation) : undefined,
        period: sh?.period ? String(sh.period) : undefined,
        onGoalShot,
      };
    });

    const events = parseFotmobEvents(
      content?.matchFacts?.events?.events || [],
      homeName,
      awayName
    );
    const infoBox = content?.matchFacts?.infoBox || {};
    const venue = String(
      infoBox?.Stadium?.name || espnParsed?.venue || ''
    ).trim() || undefined;
    const referee = String(infoBox?.Referee?.text || '').trim() || undefined;
    const attendance = infoBox?.Attendance ? String(infoBox.Attendance) : undefined;

    const rawMomentum: any[] = Array.isArray(content?.momentum?.main?.data)
      ? content.momentum.main.data
      : [];
    const momentum: FootballMomentumPoint[] = rawMomentum
      .filter((m) => typeof m?.minute === 'number' && typeof m?.value === 'number')
      .map((m) => ({ minute: m.minute, value: m.value }));

    const commentary =
      fotmobCommentary.length > 0
        ? fotmobCommentary
        : espnParsed?.commentary || [];

    const resolvedStats = allStats.length > 0 ? allStats : espnParsed?.stats || [];
    const resolvedHomeLineup =
      homeLineup && homeLineup.starters.length > 0 ? homeLineup : espnParsed?.homeLineup;
    const resolvedAwayLineup =
      awayLineup && awayLineup.starters.length > 0 ? awayLineup : espnParsed?.awayLineup;

    const fotmobTableLeagueId = String(
      content?.table?.leagueId || general?.leagueId || ''
    ).replace(/\D/g, '');
    const fotmobParentLeagueId = String(
      content?.table?.parentLeagueId || general?.parentLeagueId || ''
    ).replace(/\D/g, '');
    const computedHomeScore = statusState === 'upcoming' ? '-' : String(homeTeamObj?.score ?? '0');
    const computedAwayScore = statusState === 'upcoming' ? '-' : String(awayTeamObj?.score ?? '0');

    const standings = await fetchLeagueStandings({
      leagueId: fotmobTableLeagueId || undefined,
      parentLeagueId: fotmobParentLeagueId || undefined,
      leagueSlug: cleanLeagueSlug,
      homeTeamId,
      awayTeamId,
      homeTeam: homeName,
      awayTeam: awayName,
      statusState,
      homeScore: computedHomeScore,
      awayScore: computedAwayScore,
      tournamentName: general?.leagueName ? String(general.leagueName) : undefined,
    });

    const details: FootballMatchDetails = {
      eventId: cleanEventId || fotmobId,
      fotmobMatchId: fotmobId,
      source: 'fotmob',
      venue,
      referee,
      attendance,
      tournamentName: general?.leagueName ? String(general.leagueName) : undefined,
      roundName: general?.leagueRoundName ? `Jornada ${general.leagueRoundName}` : undefined,
      statusState,
      statusLabel,
      homeTeam: homeName,
      awayTeam: awayName,
      homeShort: homeName.slice(0, 3).toUpperCase(),
      awayShort: awayName.slice(0, 3).toUpperCase(),
      homeLogo: homeTeamId
        ? `https://images.fotmob.com/image_resources/logo/teamlogo/${homeTeamId}_small.png`
        : undefined,
      awayLogo: awayTeamId
        ? `https://images.fotmob.com/image_resources/logo/teamlogo/${awayTeamId}_small.png`
        : undefined,
      homeScore: computedHomeScore,
      awayScore: computedAwayScore,
      homeColor: general?.teamColors?.darkMode?.home || '#22C55E',
      awayColor: general?.teamColors?.darkMode?.away || '#60A5FA',
      lineupsConfirmed: Boolean(
        resolvedHomeLineup && resolvedHomeLineup.starters.length >= 11
      ),
      stats: resolvedStats,
      statsByPeriod: {
        all: resolvedStats,
        firstHalf: firstHalfStats,
        secondHalf: secondHalfStats,
      },
      events: events.length > 0 ? events : espnParsed?.events || [],
      homeLineup: resolvedHomeLineup,
      awayLineup: resolvedAwayLineup,
      commentary,
      shotsMap,
      momentum: momentum.length > 0 ? momentum : undefined,
      standings,
      updatedAt: Date.now(),
    };

    return cacheSnapshot(details);
  }

  const baseState = espnParsed?.statusState || matchedEspnGlobal?.statusState || matchedLiveScore?.statusState;
  const preferLiveScore =
    Boolean(matchedLiveScore) &&
    (baseState !== 'live' ||
      matchedLiveScore?.statusLabel === 'Descanso' ||
      matchedLiveScore?.statusState === 'finished');

  const resolvedState = preferLiveScore
    ? matchedLiveScore!.statusState
    : baseState;
  const resolvedStatusLabel = preferLiveScore
    ? matchedLiveScore!.statusLabel
    : espnParsed?.statusLabel || matchedEspnGlobal?.statusLabel || matchedLiveScore?.statusLabel;
  const resolvedHomeScore = preferLiveScore
    ? matchedLiveScore!.homeScore
    : espnParsed?.homeScore ?? matchedEspnGlobal?.homeScore ?? matchedLiveScore?.homeScore;
  const resolvedAwayScore = preferLiveScore
    ? matchedLiveScore!.awayScore
    : espnParsed?.awayScore ?? matchedEspnGlobal?.awayScore ?? matchedLiveScore?.awayScore;
  const resolvedHomeTeam = espnParsed?.homeTeam || matchedEspnGlobal?.homeTeam || params.homeTeam;
  const resolvedAwayTeam = espnParsed?.awayTeam || matchedEspnGlobal?.awayTeam || params.awayTeam;
  const resolvedTournament =
    espnParsed?.tournamentName || matchedEspnGlobal?.tournamentName || matchedLiveScore?.tournamentName;

  const fallbackStandings =
    espnParsed?.standings ||
    (await fetchLeagueStandings({
      leagueSlug: espnSummaryLeague,
      homeTeam: resolvedHomeTeam,
      awayTeam: resolvedAwayTeam,
      statusState: resolvedState,
      homeScore: resolvedHomeScore,
      awayScore: resolvedAwayScore,
      tournamentName: resolvedTournament,
    }));

  const resolvedSource = espnParsed || matchedEspnGlobal
    ? 'espn'
    : matchedLiveScore ? 'livescore' : 'none';

  const fallbackDetails: FootballMatchDetails = {
    eventId: numericEspnId || cleanEventId || matchedLiveScore?.liveScoreId || '',
    fotmobMatchId: fotmobId || undefined,
    source: resolvedSource,
    venue: espnParsed?.venue || matchedEspnGlobal?.venue,
    tournamentName: resolvedTournament,
    statusState: resolvedState,
    statusLabel: resolvedStatusLabel,
    homeTeam: resolvedHomeTeam,
    awayTeam: resolvedAwayTeam,
    homeShort:
      matchedEspnGlobal?.homeShort ||
      (resolvedHomeTeam ? resolvedHomeTeam.slice(0, 3).toUpperCase() : undefined),
    awayShort:
      matchedEspnGlobal?.awayShort ||
      (resolvedAwayTeam ? resolvedAwayTeam.slice(0, 3).toUpperCase() : undefined),
    homeLogo: espnParsed?.homeLogo || matchedEspnGlobal?.homeLogo,
    awayLogo: espnParsed?.awayLogo || matchedEspnGlobal?.awayLogo,
    homeScore: resolvedHomeScore,
    awayScore: resolvedAwayScore,
    lineupsConfirmed: Boolean(
      espnParsed?.homeLineup && espnParsed.homeLineup.starters.length >= 11
    ),
    stats: espnParsed?.stats || [],
    statsByPeriod: {
      all: espnParsed?.stats || [],
      firstHalf: [],
      secondHalf: [],
    },
    events: espnParsed?.events || [],
    homeLineup: espnParsed?.homeLineup,
    awayLineup: espnParsed?.awayLineup,
    commentary: espnParsed?.commentary || [],
    shotsMap: [],
    standings: fallbackStandings,
    updatedAt: Date.now(),
  };

  return cacheSnapshot(fallbackDetails);
}
