import { logger } from '../utils/logger.ts';
import {
  broadcastPushNotification,
  listAllPushSubscriptions,
} from './pushNotificationService.ts';

export interface LiveFootballMatchSnapshot {
  id: string;
  homeTeam: string;
  awayTeam: string;
  homeScore?: string;
  awayScore?: string;
  statusState?: 'live' | 'upcoming' | 'finished' | string;
  statusText?: string;
  leagueName?: string;
  redCardsHome?: number;
  redCardsAway?: number;
}

export interface DetectedFootballPushAlert {
  dedupeKey: string;
  matchId: string;
  kind: 'kickoff' | 'goal' | 'red_card';
  title: string;
  body: string;
  url: string;
}

interface PreviousMatchState {
  statusState: string;
  homeScoreNum: number;
  awayScoreNum: number;
  redHome: number;
  redAway: number;
}

const previousMatches = new Map<string, PreviousMatchState>();
const sentAlertKeys = new Set<string>();
let pollTimer: ReturnType<typeof setInterval> | null = null;

function parseScoreInt(raw: string | undefined): number {
  const n = Number.parseInt(String(raw ?? '').trim(), 10);
  return Number.isFinite(n) && n >= 0 ? n : 0;
}

export function evaluateFootballPushAlerts(
  matches: LiveFootballMatchSnapshot[],
  stateMap: Map<string, PreviousMatchState> = previousMatches,
  dedupeSet: Set<string> = sentAlertKeys
): DetectedFootballPushAlert[] {
  const alerts: DetectedFootballPushAlert[] = [];

  for (const m of matches) {
    if (!m || !m.id || !m.homeTeam || !m.awayTeam) continue;
    const id = String(m.id);
    const status = String(m.statusState || 'upcoming').toLowerCase();
    const homeScoreNum = parseScoreInt(m.homeScore);
    const awayScoreNum = parseScoreInt(m.awayScore);
    const redHome = Number(m.redCardsHome || 0);
    const redAway = Number(m.redCardsAway || 0);

    const prev = stateMap.get(id);
    if (!prev) {
      stateMap.set(id, {
        statusState: status,
        homeScoreNum,
        awayScoreNum,
        redHome,
        redAway,
      });
      continue;
    }

    const matchLabel = `${m.homeTeam} vs ${m.awayTeam}`;
    const leagueSuffix = m.leagueName ? ` · ${m.leagueName}` : '';
    const matchUrl = `/futbol?match=${encodeURIComponent(id)}`;

    if (prev.statusState === 'upcoming' && status === 'live') {
      const dedupeKey = `kickoff:${id}`;
      if (!dedupeSet.has(dedupeKey)) {
        dedupeSet.add(dedupeKey);
        alerts.push({
          dedupeKey,
          matchId: id,
          kind: 'kickoff',
          title: `¡Arranca el partido! ${matchLabel}`,
          body: `Ya en directo en RiffanTV${leagueSuffix}`,
          url: matchUrl,
        });
      }
    }

    if (
      status === 'live' &&
      (homeScoreNum > prev.homeScoreNum || awayScoreNum > prev.awayScoreNum)
    ) {
      const scorerTeam = homeScoreNum > prev.homeScoreNum ? m.homeTeam : m.awayTeam;
      const dedupeKey = `goal:${id}:${homeScoreNum}-${awayScoreNum}`;
      if (!dedupeSet.has(dedupeKey)) {
        dedupeSet.add(dedupeKey);
        alerts.push({
          dedupeKey,
          matchId: id,
          kind: 'goal',
          title: `⚽ ¡GOL de ${scorerTeam}!`,
          body: `${m.homeTeam} ${homeScoreNum} - ${awayScoreNum} ${m.awayTeam}${
            m.statusText ? ` (${m.statusText})` : ''
          }`,
          url: matchUrl,
        });
      }
    }

    if (status === 'live' && (redHome > prev.redHome || redAway > prev.redAway)) {
      const cardTeam = redHome > prev.redHome ? m.homeTeam : m.awayTeam;
      const dedupeKey = `red:${id}:${redHome}-${redAway}`;
      if (!dedupeSet.has(dedupeKey)) {
        dedupeSet.add(dedupeKey);
        alerts.push({
          dedupeKey,
          matchId: id,
          kind: 'red_card',
          title: `🟥 Tarjeta roja · ${cardTeam}`,
          body: `${m.homeTeam} ${homeScoreNum} - ${awayScoreNum} ${m.awayTeam}${leagueSuffix}`,
          url: matchUrl,
        });
      }
    }

    stateMap.set(id, {
      statusState: status,
      homeScoreNum,
      awayScoreNum,
      redHome,
      redAway,
    });
  }

  if (dedupeSet.size > 1500) {
    const excess = dedupeSet.size - 1000;
    let i = 0;
    for (const k of dedupeSet) {
      if (i++ >= excess) break;
      dedupeSet.delete(k);
    }
  }
  if (stateMap.size > 600) {
    const firstKey = stateMap.keys().next().value;
    if (firstKey) stateMap.delete(firstKey);
  }

  return alerts;
}

export async function dispatchFootballBoardAlerts(
  matches: LiveFootballMatchSnapshot[]
): Promise<number> {
  if (!Array.isArray(matches) || matches.length === 0) return 0;
  const alerts = evaluateFootballPushAlerts(matches);
  if (alerts.length === 0) return 0;

  const subs = listAllPushSubscriptions();
  const hasFootballSubscribers = subs.some((s) => s.prefs?.football !== false);
  if (!hasFootballSubscribers) return 0;

  let totalDelivered = 0;
  for (const alert of alerts.slice(0, 4)) {
    try {
      const result = await broadcastPushNotification({
        category: 'football',
        title: alert.title,
        body: alert.body,
        url: alert.url,
        tag: `riffan-football-${alert.matchId}`,
        renotify: alert.kind === 'goal',
      });
      totalDelivered += result.sent;
    } catch (err) {
      logger.debug({ err, matchId: alert.matchId }, 'football_goal_push_dispatch_failed');
    }
  }
  return totalDelivered;
}

export function startFootballGoalPushWatcher(
  getBoardMatches: () => LiveFootballMatchSnapshot[],
  intervalMs = 60_000
): void {
  if (pollTimer) return;
  pollTimer = setInterval(() => {
    try {
      const matches = getBoardMatches();
      if (matches.length > 0) {
        void dispatchFootballBoardAlerts(matches).catch(() => {});
      }
    } catch {
      // ignore scheduler cycle errors
    }
  }, Math.max(25_000, intervalMs));
  pollTimer.unref?.();
}

export function stopFootballGoalPushWatcher(): void {
  if (pollTimer) {
    clearInterval(pollTimer);
    pollTimer = null;
  }
}

export function resetFootballPushStateForTest(): void {
  previousMatches.clear();
  sentAlertKeys.clear();
}
