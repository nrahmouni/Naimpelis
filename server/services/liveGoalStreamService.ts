import type { Request, Response } from 'express';
import type { FootballMatchDetails, FootballMatchTimelineEvent } from '../../src/types.ts';
import { fetchRealFootballMatchDetails } from './footballLiveService.ts';
import { livePushHub } from './livePushHub.ts';
import { logger } from '../utils/logger.ts';

export interface LiveGoalSseEvent {
  id: string;
  matchKey: string;
  clock: string;
  teamSide: 'home' | 'away' | 'neutral';
  teamName: string;
  playerName: string;
  homeScore: number;
  awayScore: number;
  detectedAt: number;
}

export interface LiveDisallowedGoalSseEvent {
  id: string;
  matchKey: string;
  previousHomeScore: number;
  previousAwayScore: number;
  homeScore: number;
  awayScore: number;
  reason: string;
  detectedAt: number;
}

export interface LiveMatchStreamQuery {
  eventId?: string;
  fotmobMatchId?: string;
  leagueSlug?: string;
  homeTeam?: string;
  awayTeam?: string;
  dateKey?: string;
}

interface MatchWatcherState {
  key: string;
  params: LiveMatchStreamQuery;
  clients: Set<Response>;
  sharedSubscribers: Set<string>;
  lastSnapshot: FootballMatchDetails | null;
  lastSnapshotJson: string;
  pollTimer: ReturnType<typeof setInterval> | null;
  pingTimer: ReturnType<typeof setInterval> | null;
  inFlight: boolean;
}

const POLL_INTERVAL_MS = 4_500;
const HEARTBEAT_INTERVAL_MS = 15_000;
const watchers = new Map<string, MatchWatcherState>();

livePushHub.onMatchSubscriptionClosed((clientId, prevKey) => {
  detachSharedSseMatchSubscriber(clientId, prevKey);
});

export function buildCanonicalWatchMatchKey(params: LiveMatchStreamQuery): string {
  const fotmob = String(params.fotmobMatchId || '').replace(/\D/g, '');
  const event = String(params.eventId || '').trim();
  const home = String(params.homeTeam || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_|_$/g, '');
  const away = String(params.awayTeam || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_|_$/g, '');

  if (fotmob) return `fm:${fotmob}`;
  if (/^\d+$/.test(event)) return `espn:${event}`;
  if (home || away) return `teams:${home}__${away}`;
  return `evt:${event || 'unknown'}`;
}

function parseScoreNum(raw: string | undefined): number {
  const n = Number.parseInt(String(raw ?? ''), 10);
  return Number.isFinite(n) && n >= 0 ? n : 0;
}

function isVarDisallowedEvent(ev: FootballMatchTimelineEvent): boolean {
  if (ev.type === 'var') {
    const text = `${ev.typeLabel || ''} ${ev.detailText || ''} ${ev.playerName || ''}`.toLowerCase();
    if (/disallowed|no goal|anulado|invalidado|offside|fuera de juego|handball|mano|foul|falta/i.test(text)) {
      return true;
    }
  }
  return false;
}

export interface MatchDiffResult {
  changed: boolean;
  goalEvents: LiveGoalSseEvent[];
  disallowedGoalEvents: LiveDisallowedGoalSseEvent[];
}

export function diffFootballMatchSnapshots(
  matchKey: string,
  prev: FootballMatchDetails | null,
  next: FootballMatchDetails,
  nowMs = Date.now()
): MatchDiffResult {
  if (!prev) {
    return { changed: true, goalEvents: [], disallowedGoalEvents: [] };
  }

  const prevHome = parseScoreNum(prev.homeScore);
  const prevAway = parseScoreNum(prev.awayScore);
  const nextHome = parseScoreNum(next.homeScore);
  const nextAway = parseScoreNum(next.awayScore);

  const prevEvents = Array.isArray(prev.events) ? prev.events : [];
  const nextEvents = Array.isArray(next.events) ? next.events : [];
  const prevIds = new Set(prevEvents.map((e) => e.id || `${e.type}-${e.clock}-${e.playerName}`));
  const prevGoals = prevEvents.filter((e) => e.type === 'goal');
  const nextGoals = nextEvents.filter((e) => e.type === 'goal');

  const goalEvents: LiveGoalSseEvent[] = [];
  const disallowedGoalEvents: LiveDisallowedGoalSseEvent[] = [];

  const scoreDropped = nextHome < prevHome || nextAway < prevAway;
  const newDisallowedVar = nextEvents.find(
    (ev) => !prevIds.has(ev.id || `${ev.type}-${ev.clock}-${ev.playerName}`) && isVarDisallowedEvent(ev)
  );

  if (scoreDropped || newDisallowedVar) {
    disallowedGoalEvents.push({
      id: `var_${matchKey}_${nowMs}`,
      matchKey,
      previousHomeScore: prevHome,
      previousAwayScore: prevAway,
      homeScore: nextHome,
      awayScore: nextAway,
      reason: newDisallowedVar?.detailText || newDisallowedVar?.typeLabel || 'VAR · Gol anulado',
      detectedAt: nowMs,
    });
  } else {
    const scoreIncreased = nextHome > prevHome || nextAway > prevAway;
    const newlyAddedGoals = nextGoals.filter(
      (g) => !prevIds.has(g.id || `${g.type}-${g.clock}-${g.playerName}`)
    );

    if (
      scoreIncreased ||
      (nextGoals.length > prevGoals.length &&
        newlyAddedGoals.length > 0 &&
        nextHome + nextAway > 0)
    ) {
      const latestGoal =
        newlyAddedGoals[newlyAddedGoals.length - 1] || nextGoals[nextGoals.length - 1];
      const teamSide: 'home' | 'away' | 'neutral' =
        nextHome > prevHome
          ? 'home'
          : nextAway > prevAway
          ? 'away'
          : latestGoal?.side || 'neutral';
      const teamName =
        teamSide === 'home'
          ? next.homeShort || next.homeTeam || 'Local'
          : teamSide === 'away'
          ? next.awayShort || next.awayTeam || 'Visitante'
          : '';

      goalEvents.push({
        id: latestGoal?.id || `goal_${matchKey}_${nextHome}_${nextAway}_${nextGoals.length}`,
        matchKey,
        clock: latestGoal?.clock || next.statusLabel || 'EN VIVO',
        teamSide,
        teamName,
        playerName: latestGoal?.playerName || teamName || 'Gol',
        homeScore: nextHome,
        awayScore: nextAway,
        detectedAt: nowMs,
      });
    }
  }

  const changed =
    prev.homeScore !== next.homeScore ||
    prev.awayScore !== next.awayScore ||
    prev.statusState !== next.statusState ||
    prev.statusLabel !== next.statusLabel ||
    prevEvents.length !== nextEvents.length ||
    goalEvents.length > 0 ||
    disallowedGoalEvents.length > 0 ||
    (prev.stats?.length || 0) !== (next.stats?.length || 0);

  return { changed, goalEvents, disallowedGoalEvents };
}

function writeSseFrame(res: Response, eventName: string, data: unknown): void {
  if (res.writableEnded || res.destroyed) return;
  try {
    res.write(`event: ${eventName}\ndata: ${JSON.stringify(data)}\n\n`);
  } catch {
    // ignore broken pipe; close handler cleans up client
  }
}

function broadcastToWatcher(watcher: MatchWatcherState, eventName: string, payload: unknown): void {
  for (const client of watcher.clients) {
    writeSseFrame(client, eventName, payload);
  }
}

async function pollWatcherOnce(watcher: MatchWatcherState): Promise<void> {
  if (watcher.inFlight || (watcher.clients.size === 0 && watcher.sharedSubscribers.size === 0)) return;
  watcher.inFlight = true;
  try {
    const details = await fetchRealFootballMatchDetails({
      eventId: watcher.params.eventId,
      fotmobMatchId: watcher.params.fotmobMatchId,
      leagueSlug: watcher.params.leagueSlug,
      homeTeam: watcher.params.homeTeam,
      awayTeam: watcher.params.awayTeam,
      dateKey: watcher.params.dateKey,
      maxCacheAgeMs: 4_000,
    });

    const diff = diffFootballMatchSnapshots(watcher.key, watcher.lastSnapshot, details);
    watcher.lastSnapshot = details;
    const nextJson = JSON.stringify({ details });

    if (diff.changed || nextJson !== watcher.lastSnapshotJson) {
      watcher.lastSnapshotJson = nextJson;
      broadcastToWatcher(watcher, 'snapshot', { details });
      livePushHub.broadcastToMatchSubscribers(watcher.key, 'match:snapshot', {
        matchKey: watcher.key,
        details,
      });
    }

    for (const g of diff.goalEvents) {
      broadcastToWatcher(watcher, 'goal', g);
      livePushHub.broadcastToMatchSubscribers(watcher.key, 'match:goal', g);
    }
    for (const varEv of diff.disallowedGoalEvents) {
      broadcastToWatcher(watcher, 'goal_disallowed', varEv);
      livePushHub.broadcastToMatchSubscribers(watcher.key, 'match:goal_disallowed', varEv);
    }
  } catch (err) {
    logger.debug({ err: (err as Error)?.message, key: watcher.key }, 'live_goal_sse_poll_error');
  } finally {
    watcher.inFlight = false;
  }
}

function disposeWatcher(key: string): void {
  const watcher = watchers.get(key);
  if (!watcher) return;
  if (watcher.pollTimer) {
    clearInterval(watcher.pollTimer);
    watcher.pollTimer = null;
  }
  if (watcher.pingTimer) {
    clearInterval(watcher.pingTimer);
    watcher.pingTimer = null;
  }
  watchers.delete(key);
}

function createOrGetWatcher(params: LiveMatchStreamQuery): MatchWatcherState {
  const key = buildCanonicalWatchMatchKey(params);
  let watcher = watchers.get(key);
  if (!watcher) {
    watcher = {
      key,
      params,
      clients: new Set<Response>(),
      sharedSubscribers: new Set<string>(),
      lastSnapshot: null,
      lastSnapshotJson: '',
      pollTimer: null,
      pingTimer: null,
      inFlight: false,
    };
    watchers.set(key, watcher);

    watcher.pollTimer = setInterval(() => {
      void pollWatcherOnce(watcher!);
    }, POLL_INTERVAL_MS);
    watcher.pollTimer.unref?.();

    watcher.pingTimer = setInterval(() => {
      for (const client of watcher!.clients) {
        if (!client.writableEnded && !client.destroyed) {
          try {
            client.write(`: ping ${Date.now()}\n\n`);
          } catch {
            // ignore
          }
        }
      }
    }, HEARTBEAT_INTERVAL_MS);
    watcher.pingTimer.unref?.();
  }
  return watcher;
}

export function detachSharedSseMatchSubscriber(clientId: string, explicitMatchKey?: string): void {
  if (explicitMatchKey) {
    const watcher = watchers.get(explicitMatchKey);
    if (watcher) {
      watcher.sharedSubscribers.delete(clientId);
      if (watcher.clients.size === 0 && watcher.sharedSubscribers.size === 0) {
        disposeWatcher(explicitMatchKey);
      }
    }
    return;
  }
  const prevKey = livePushHub.setPublicClientMatch(clientId, null);
  for (const [key, watcher] of watchers.entries()) {
    if (watcher.sharedSubscribers.delete(clientId) || key === prevKey) {
      if (watcher.clients.size === 0 && watcher.sharedSubscribers.size === 0) {
        disposeWatcher(key);
      }
    }
  }
}

export function attachSharedSseMatchSubscriber(
  clientId: string,
  params: LiveMatchStreamQuery
): string {
  const nextKey = buildCanonicalWatchMatchKey(params);
  const prevKey = livePushHub.setPublicClientMatch(clientId, nextKey);
  if (prevKey && prevKey !== nextKey) {
    detachSharedSseMatchSubscriber(clientId, prevKey);
  }
  const watcher = createOrGetWatcher(params);
  watcher.sharedSubscribers.add(clientId);
  if (watcher.lastSnapshot) {
    livePushHub.sendToPublicClient(clientId, 'match:snapshot', {
      matchKey: watcher.key,
      details: watcher.lastSnapshot,
    });
  } else {
    void pollWatcherOnce(watcher);
  }
  return watcher.key;
}

export function subscribeMatchEventsStream(
  req: Request,
  res: Response,
  params: LiveMatchStreamQuery
): void {
  req.setTimeout(0);
  res.setTimeout(0);

  res.status(200);
  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-store, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders?.();

  const watcher = createOrGetWatcher(params);
  const key = watcher.key;

  watcher.clients.add(res);
  res.write(`retry: 3500\n\n`);

  if (watcher.lastSnapshot) {
    writeSseFrame(res, 'snapshot', { details: watcher.lastSnapshot });
  } else {
    void pollWatcherOnce(watcher);
  }

  const cleanupClient = () => {
    const active = watchers.get(key);
    if (!active) return;
    active.clients.delete(res);
    if (active.clients.size === 0 && active.sharedSubscribers.size === 0) {
      disposeWatcher(key);
    }
  };

  req.on('close', cleanupClient);
  req.on('error', cleanupClient);
  res.on('close', cleanupClient);
}

export function shutdownAllMatchEventWatchers(): void {
  for (const key of Array.from(watchers.keys())) {
    const watcher = watchers.get(key);
    if (watcher) {
      for (const client of watcher.clients) {
        try {
          client.end();
        } catch {
          // ignore
        }
      }
    }
    disposeWatcher(key);
  }
}
