import type {
  FootballMatchCommentaryItem,
  FootballMatchLineupPlayer,
  FootballMatchLineupTeam,
  FootballMatchStatItem,
  FootballMatchTimelineEvent,
  FootballStandingsData,
} from '../../../src/types.ts';
import { normalizeFootballToken } from './teamMatchingAndFotmobDay.ts';
import { normalizeSpanishLiveStatusLabel } from './liveScoreFallback.ts';
import { parseEspnStandingsFallback } from './standingsParser.ts';

interface EspnRosterStat {
  name?: string;
  value?: number | string;
  displayValue?: number | string;
}

function readStatNum(statsList: EspnRosterStat[], name: string): number {
  const item = statsList.find((s) => s?.name === name);
  if (!item) return 0;
  const parsed = Number(item.value ?? item.displayValue ?? 0);
  return Number.isFinite(parsed) ? parsed : 0;
}

function buildShortPlayerName(fullName: string): string {
  const parts = fullName.trim().split(/\s+/).filter(Boolean);
  if (parts.length <= 1) return fullName.trim();
  const last = parts[parts.length - 1];
  return last.length <= 2 && parts.length >= 2
    ? `${parts[parts.length - 2]} ${last}`
    : last;
}

function computeFormationRowCoords(
  starters: Array<{ formationPlace: number; position: string }>,
  formationRaw?: string
): Array<{ x: number; y: number }> {
  const total = starters.length;
  if (total === 0) return [];

  const parsedLines = String(formationRaw || '')
    .split('-')
    .map((n) => parseInt(n, 10))
    .filter((n) => Number.isFinite(n) && n > 0);
  const lineSum = parsedLines.reduce((acc, n) => acc + n, 0);
  const rows: number[] =
    lineSum === Math.max(0, total - 1)
      ? [1, ...parsedLines]
      : total >= 11
      ? [1, 4, 3, 3]
      : [1, Math.max(1, Math.floor((total - 1) / 2)), Math.max(1, total - 1 - Math.floor((total - 1) / 2))];

  // Sort starters by ESPN formationPlace (1 = GK, 2..N = defenders->mids->forwards) when available
  const indexed = starters.map((s, originalIdx) => ({
    originalIdx,
    place: s.formationPlace > 0 ? s.formationPlace : s.position === 'G' || s.position === 'GK' ? 1 : 50 + originalIdx,
  }));
  indexed.sort((a, b) => a.place - b.place);

  const coords: Array<{ x: number; y: number }> = new Array(total);
  let cursor = 0;
  const totalRows = rows.length;
  for (let r = 0; r < totalRows; r++) {
    const countInRow = rows[r];
    const y =
      r === 0
        ? 0.11
        : 0.27 + ((r - 1) / Math.max(1, totalRows - 2)) * 0.56;
    for (let c = 0; c < countInRow && cursor < indexed.length; c++) {
      const slot = indexed[cursor++];
      const x =
        countInRow === 1
          ? 0.5
          : 0.14 + (c / (countInRow - 1)) * 0.72;
      coords[slot.originalIdx] = {
        x: Number(x.toFixed(3)),
        y: Number(y.toFixed(3)),
      };
    }
  }

  for (let i = 0; i < total; i++) {
    if (!coords[i]) {
      coords[i] = { x: 0.5, y: 0.5 };
    }
  }
  return coords;
}

function computeEspnPlayerRating(params: {
  isPlayed: boolean;
  isGoalkeeper: boolean;
  goals: number;
  assists: number;
  shotsOnTarget: number;
  totalShots: number;
  saves: number;
  goalsConceded: number;
  yellowCards: number;
  redCards: number;
  foulsCommitted: number;
  foulsSuffered: number;
  teamGoalDiff: number;
  statusState: 'live' | 'upcoming' | 'finished';
}): string | undefined {
  if (!params.isPlayed || params.statusState === 'upcoming') return undefined;
  let score = 6.5;
  score += params.goals * 1.1;
  score += params.assists * 0.7;
  score += Math.min(0.6, params.shotsOnTarget * 0.22);
  score += Math.min(0.25, Math.max(0, params.totalShots - params.shotsOnTarget) * 0.06);
  if (params.isGoalkeeper) {
    score += Math.min(1.4, params.saves * 0.32);
    if (params.goalsConceded === 0) score += 0.45;
    else score -= Math.min(1.2, params.goalsConceded * 0.28);
  } else if (params.goalsConceded === 0 && params.teamGoalDiff >= 0) {
    score += 0.18;
  }
  score += Math.min(0.3, params.foulsSuffered * 0.08);
  score -= Math.min(0.45, params.foulsCommitted * 0.12);
  score -= params.yellowCards * 0.35;
  score -= params.redCards * 1.4;
  if (params.teamGoalDiff > 0) score += Math.min(0.3, params.teamGoalDiff * 0.12);
  else if (params.teamGoalDiff < 0) score -= Math.min(0.3, Math.abs(params.teamGoalDiff) * 0.1);

  const clamped = Math.max(5.0, Math.min(9.9, score));
  return clamped.toFixed(1);
}

export function parseEspnSummaryFallback(sj: any, eventId: string): {
  venue?: string;
  stats: FootballMatchStatItem[];
  events: FootballMatchTimelineEvent[];
  homeLineup?: FootballMatchLineupTeam;
  awayLineup?: FootballMatchLineupTeam;
  commentary: FootballMatchCommentaryItem[];
  standings?: FootballStandingsData;
  espnHeightsByName: Map<string, string>;
  statusState?: 'live' | 'upcoming' | 'finished';
  statusLabel?: string;
  homeScore?: string;
  awayScore?: string;
  homeTeam?: string;
  awayTeam?: string;
  homeLogo?: string;
  awayLogo?: string;
  tournamentName?: string;
} {
  const espnHeightsByName = new Map<string, string>();
  const comp = sj?.header?.competitions?.[0];
  const competitors: any[] = Array.isArray(comp?.competitors) ? comp.competitors : [];
  const homeComp = competitors.find((c) => c.homeAway === 'home') || competitors[0];
  const awayComp = competitors.find((c) => c.homeAway === 'away') || competitors[1];
  const homeTeamId = String(homeComp?.team?.id || homeComp?.id || '');
  const awayTeamId = String(awayComp?.team?.id || awayComp?.id || '');
  const homeName = String(
    homeComp?.team?.shortDisplayName || homeComp?.team?.displayName || ''
  ).trim();
  const awayName = String(
    awayComp?.team?.shortDisplayName || awayComp?.team?.displayName || ''
  ).trim();
  const homeLogo =
    String(homeComp?.team?.logos?.[0]?.href || homeComp?.team?.logo || '').trim() || undefined;
  const awayLogo =
    String(awayComp?.team?.logos?.[0]?.href || awayComp?.team?.logo || '').trim() || undefined;
  const tournamentName =
    String(sj?.header?.league?.name || comp?.notes?.[0]?.headline || '').trim() || undefined;

  const rawState = String(comp?.status?.type?.state || '').toLowerCase();
  const statusState: 'live' | 'upcoming' | 'finished' =
    rawState === 'in' ? 'live' : rawState === 'post' ? 'finished' : 'upcoming';
  const statusTypeName = String(comp?.status?.type?.name || '').toUpperCase();
  const rawStatus =
    statusState === 'live'
      ? statusTypeName.includes('HALFTIME')
        ? 'HT'
        : String(comp?.status?.displayClock || comp?.status?.type?.shortDetail || '').trim()
      : statusTypeName || String(comp?.status?.type?.shortDetail || '');
  const statusLabel = normalizeSpanishLiveStatusLabel(rawStatus, statusState);

  const homeScoreStr = statusState === 'upcoming' ? '-' : String(homeComp?.score ?? '0');
  const awayScoreStr = statusState === 'upcoming' ? '-' : String(awayComp?.score ?? '0');
  const homeScoreNum = Number(homeScoreStr) || 0;
  const awayScoreNum = Number(awayScoreStr) || 0;

  const boxTeams: any[] = Array.isArray(sj?.boxscore?.teams) ? sj.boxscore.teams : [];
  const homeStatsArr: any[] =
    boxTeams.find((t) => String(t?.team?.id || '') === homeTeamId)?.statistics ||
    boxTeams[0]?.statistics ||
    [];
  const awayStatsArr: any[] =
    boxTeams.find((t) => String(t?.team?.id || '') === awayTeamId)?.statistics ||
    boxTeams[1]?.statistics ||
    [];

  const statKeysOrder: { key: string; esLabel: string; isPct?: boolean }[] = [
    { key: 'possessionPct', esLabel: 'Posesión de balón', isPct: true },
    { key: 'totalShots', esLabel: 'Tiros totales' },
    { key: 'shotsOnTarget', esLabel: 'Tiros a puerta' },
    { key: 'shotPct', esLabel: 'Efectividad de tiro', isPct: true },
    { key: 'blockedShots', esLabel: 'Tiros bloqueados' },
    { key: 'saves', esLabel: 'Paradas' },
    { key: 'wonCorners', esLabel: 'Saques de esquina' },
    { key: 'totalPasses', esLabel: 'Pases totales' },
    { key: 'accuratePasses', esLabel: 'Pases precisos' },
    { key: 'passPct', esLabel: 'Precisión de pases', isPct: true },
    { key: 'totalCrosses', esLabel: 'Centros' },
    { key: 'accurateCrosses', esLabel: 'Centros precisos' },
    { key: 'accurateLongBalls', esLabel: 'Pases largos precisos' },
    { key: 'totalTackles', esLabel: 'Entradas' },
    { key: 'effectiveTackles', esLabel: 'Entradas ganadas' },
    { key: 'interceptions', esLabel: 'Intercepciones' },
    { key: 'totalClearance', esLabel: 'Despejes' },
    { key: 'foulsCommitted', esLabel: 'Faltas' },
    { key: 'offsides', esLabel: 'Fueras de juego' },
    { key: 'yellowCards', esLabel: 'Tarjetas amarillas' },
    { key: 'redCards', esLabel: 'Tarjetas rojas' },
  ];

  const stats: FootballMatchStatItem[] = [];
  const seenLabels = new Set<string>();
  for (const def of statKeysOrder) {
    const hs = homeStatsArr.find((s) => s?.name === def.key);
    const as = awayStatsArr.find((s) => s?.name === def.key);
    if (!hs && !as) continue;
    const label = def.esLabel || hs?.label || as?.label || def.key;
    if (seenLabels.has(label)) continue;
    seenLabels.add(label);

    const rawH = String(hs?.displayValue ?? '0').trim();
    const rawA = String(as?.displayValue ?? '0').trim();
    const hNum = parseFloat(rawH.replace(/[^0-9.]/g, '')) || 0;
    const aNum = parseFloat(rawA.replace(/[^0-9.]/g, '')) || 0;
    const hDisplay = def.isPct && !rawH.includes('%') ? `${Math.round(hNum)}%` : rawH;
    const aDisplay = def.isPct && !rawA.includes('%') ? `${Math.round(aNum)}%` : rawA;
    const sum = hNum + aNum;
    const homePct = sum > 0 ? Math.round((hNum / sum) * 100) : 50;
    stats.push({
      key: def.key,
      label,
      homeValue: hDisplay,
      awayValue: aDisplay,
      homePct,
      awayPct: 100 - homePct,
    });
  }

  const rawKeyEvents: any[] = Array.isArray(sj?.keyEvents)
    ? sj.keyEvents
    : Array.isArray(comp?.details)
    ? comp.details
    : [];

  const events: FootballMatchTimelineEvent[] = [];
  const subInByPlayerId = new Map<string, string>();
  const subOutByPlayerId = new Map<string, string>();

  for (let idx = 0; idx < rawKeyEvents.length; idx++) {
    const ke = rawKeyEvents[idx];
    const rawType = String(ke?.type?.type || ke?.type?.text || '').toLowerCase();
    const isGoal = Boolean(ke?.scoringPlay) || rawType.includes('goal') || rawType.includes('gol');
    const isRed = rawType.includes('red') || rawType.includes('roja');
    const isYellow = !isRed && (rawType.includes('yellow') || rawType.includes('amarilla'));
    const isSub = rawType.includes('sub') || rawType.includes('cambio');
    if (!isGoal && !isRed && !isYellow && !isSub) continue;

    const evTeamId = String(ke?.team?.id || '');
    const side: 'home' | 'away' | 'neutral' =
      evTeamId && evTeamId === homeTeamId
        ? 'home'
        : evTeamId && evTeamId === awayTeamId
        ? 'away'
        : 'neutral';
    const participants: any[] = Array.isArray(ke?.participants) ? ke.participants : [];
    const clockStr = String(ke?.clock?.displayValue || '').trim() || '•';
    const p0Id = String(participants[0]?.athlete?.id || '');
    const p1Id = String(participants[1]?.athlete?.id || '');
    if (isSub) {
      if (p0Id) subInByPlayerId.set(p0Id, clockStr);
      if (p1Id) subOutByPlayerId.set(p1Id, clockStr);
    }

    const playerName =
      String(
        participants[0]?.athlete?.displayName ||
          ke?.athletesInvolved?.[0]?.displayName ||
          ke?.shortText ||
          ''
      ).trim() || 'Jugador';
    const assistOrSubName =
      String(participants[1]?.athlete?.displayName || '').trim() || undefined;

    events.push({
      id: String(ke?.id || `espn-ev-${idx}`),
      clock: clockStr,
      type: isGoal
        ? 'goal'
        : isRed
        ? 'red-card'
        : isYellow
        ? 'yellow-card'
        : 'substitution',
      typeLabel: isGoal ? 'Gol' : isRed ? 'Roja' : isYellow ? 'Amarilla' : 'Cambio',
      playerName,
      assistOrSubName,
      side,
      detailText: String(ke?.shortText || ke?.text || '').trim() || undefined,
    });
  }

  const rosters: any[] = Array.isArray(sj?.rosters) ? sj.rosters : [];
  const parseEspnRoster = (
    rObj: any,
    fallbackName: string,
    side: 'home' | 'away'
  ): FootballMatchLineupTeam | undefined => {
    const rawList: any[] = Array.isArray(rObj?.roster) ? rObj.roster : [];
    if (rawList.length === 0) return undefined;

    const teamName = String(rObj?.team?.displayName || fallbackName).trim();
    const formation = rObj?.formation ? String(rObj.formation).trim() : undefined;
    const teamGoalDiff = side === 'home' ? homeScoreNum - awayScoreNum : awayScoreNum - homeScoreNum;
    const teamConceded = side === 'home' ? awayScoreNum : homeScoreNum;

    const mappedRaw = rawList.map((p, idx) => {
      const athleteId = String(p?.athlete?.id || `espn-p-${eventId}-${idx}`);
      const name = String(
        p?.athlete?.displayName || p?.athlete?.shortName || 'Jugador'
      ).trim();
      const shortName = String(
        p?.athlete?.shortName || buildShortPlayerName(name)
      ).trim();
      const displayHeight = String(p?.athlete?.displayHeight || '').trim() || undefined;
      if (displayHeight) {
        espnHeightsByName.set(normalizeFootballToken(name), displayHeight);
      }
      const statsList: EspnRosterStat[] = Array.isArray(p?.stats) ? p.stats : [];
      const position = String(p?.position?.abbreviation || 'JUG').trim();
      const starter = Boolean(p?.starter ?? idx < 11);
      const subbedIn = Boolean(p?.subbedIn) || subInByPlayerId.has(athleteId);
      const subbedOut = Boolean(p?.subbedOut) || subOutByPlayerId.has(athleteId);
      const isPlayed = starter || subbedIn || readStatNum(statsList, 'appearances') > 0;
      const goals = readStatNum(statsList, 'totalGoals');
      const assists = readStatNum(statsList, 'goalAssists');
      const shotsOnTarget = readStatNum(statsList, 'shotsOnTarget');
      const totalShots = readStatNum(statsList, 'totalShots');
      const saves = readStatNum(statsList, 'saves');
      const goalsConceded = readStatNum(statsList, 'goalsConceded') || (starter ? teamConceded : 0);
      const yellowCards = readStatNum(statsList, 'yellowCards');
      const redCards = readStatNum(statsList, 'redCards');
      const foulsCommitted = readStatNum(statsList, 'foulsCommitted');
      const foulsSuffered = readStatNum(statsList, 'foulsSuffered');
      const isGoalkeeper = position === 'G' || position === 'GK' || Number(p?.formationPlace) === 1;

      const rating = computeEspnPlayerRating({
        isPlayed,
        isGoalkeeper,
        goals,
        assists,
        shotsOnTarget,
        totalShots,
        saves,
        goalsConceded,
        yellowCards,
        redCards,
        foulsCommitted,
        foulsSuffered,
        teamGoalDiff,
        statusState,
      });

      const player: FootballMatchLineupPlayer = {
        id: athleteId,
        jersey: String(p?.jersey || idx + 1),
        name,
        shortName,
        position,
        starter,
        rating,
        club: teamName,
        height: displayHeight,
        goals: goals > 0 ? goals : undefined,
        assists: assists > 0 ? assists : undefined,
        yellowCard: yellowCards > 0 ? true : undefined,
        redCard: redCards > 0 ? true : undefined,
        subInMinute: subInByPlayerId.get(athleteId),
        subOutMinute: subOutByPlayerId.get(athleteId) || (subbedOut ? '•' : undefined),
        photoUrl: p?.athlete?.headshot?.href || undefined,
      };

      return {
        player,
        formationPlace: Number(p?.formationPlace || 0),
        position,
      };
    });

    const starterEntries = mappedRaw.filter((x) => x.player.starter);
    const subEntries = mappedRaw.filter((x) => !x.player.starter);
    const coords = computeFormationRowCoords(
      starterEntries.map((x) => ({
        formationPlace: x.formationPlace,
        position: x.position,
      })),
      formation
    );

    const starters: FootballMatchLineupPlayer[] = starterEntries.map((entry, idx) => ({
      ...entry.player,
      layout: coords[idx],
    }));
    const substitutes: FootballMatchLineupPlayer[] = subEntries.map((entry) => entry.player);

    const ratedValues = [...starters, ...substitutes]
      .map((pl) => (pl.rating ? parseFloat(pl.rating) : NaN))
      .filter((v) => Number.isFinite(v));
    const avgRating =
      ratedValues.length > 0
        ? (ratedValues.reduce((sum, v) => sum + v, 0) / ratedValues.length).toFixed(1)
        : undefined;

    return {
      teamName,
      formation,
      avgRating,
      starters,
      substitutes,
    };
  };

  const homeRoster = rosters.find((r) => r?.homeAway === 'home') || rosters[0];
  const awayRoster = rosters.find((r) => r?.homeAway === 'away') || rosters[1];
  const homeLineup = parseEspnRoster(homeRoster, homeName || 'Local', 'home');
  const awayLineup = parseEspnRoster(awayRoster, awayName || 'Visitante', 'away');

  if (homeLineup?.avgRating && awayLineup?.avgRating && !stats.some((s) => s.key === 'teamRating')) {
    const hVal = parseFloat(homeLineup.avgRating) || 0;
    const aVal = parseFloat(awayLineup.avgRating) || 0;
    const sum = hVal + aVal;
    const homePct = sum > 0 ? Math.round((hVal / sum) * 100) : 50;
    stats.unshift({
      key: 'teamRating',
      label: 'Valoración media (Rating)',
      homeValue: homeLineup.avgRating,
      awayValue: awayLineup.avgRating,
      homePct,
      awayPct: 100 - homePct,
    });
  }

  const standings = sj?.standings
    ? parseEspnStandingsFallback(sj.standings, {
        homeTeam: homeName || undefined,
        awayTeam: awayName || undefined,
        statusState,
        homeScore: homeScoreStr,
        awayScore: awayScoreStr,
        tournamentName,
      }) || undefined
    : undefined;

  const rawPlays: any[] = Array.isArray(sj?.plays)
    ? sj.plays
    : Array.isArray(sj?.commentary)
    ? sj.commentary
    : [];
  const commentary: FootballMatchCommentaryItem[] = rawPlays
    .filter((pl) => pl?.text || pl?.headline)
    .slice(0, 40)
    .map((pl, idx) => ({
      id: String(pl?.id || `espn-com-${idx}`),
      minute: String(pl?.clock?.displayValue || '•'),
      text: String(pl?.text || pl?.headline || '').trim(),
      isImportant: Boolean(pl?.scoringPlay || /gol|goal|red|roja/i.test(String(pl?.type?.text || ''))),
    }));

  return {
    venue: sj?.gameInfo?.venue?.fullName ? String(sj.gameInfo.venue.fullName) : undefined,
    stats,
    events,
    homeLineup,
    awayLineup,
    commentary,
    standings,
    espnHeightsByName,
    statusState,
    statusLabel,
    homeScore: homeScoreStr,
    awayScore: awayScoreStr,
    homeTeam: homeName || undefined,
    awayTeam: awayName || undefined,
    homeLogo,
    awayLogo,
    tournamentName,
  };
}
