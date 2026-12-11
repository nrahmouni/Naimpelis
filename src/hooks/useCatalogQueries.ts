import { useEffect } from 'react';
import { QueryClient, useQuery } from '@tanstack/react-query';
import type {
  FootballMatchboardItem,
  LiveScoreMatch,
  SportsMatch,
} from '../types';

import { isFirstTeamBarcaOrMadridMatch } from '../components/home/barcaMadridHomeHelper';
import {
  formatLocalDateKey,
  formatLocalKickoffTime,
  getDeviceTimeZone,
} from '../utils/localMatchTime';

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 60_000,
      gcTime: 10 * 60_000,
      retry: 2,
      refetchOnWindowFocus: false,
    },
  },
});

const FOOTBALL_BOARD_CACHE_PREFIX = 'riffan_football_board_v3:';
const LIVE_SCORES_CACHE_KEY = 'riffan_live_scores_v2';
const SNAPSHOT_TTL_MS = 12 * 60 * 60 * 1000;
export const LIVE_SCORE_FRESHNESS_MS = 60_000;

interface CachedBoardSnapshot {
  ts: number;
  matches: FootballMatchboardItem[];
}

interface CachedScoresSnapshot {
  ts: number;
  scores: LiveScoreMatch[];
}

function isValidBoardSnapshot(value: unknown): value is CachedBoardSnapshot {
  if (!value || typeof value !== 'object') return false;
  const candidate = value as Record<string, unknown>;
  return Array.isArray(candidate.matches) && typeof candidate.ts === 'number';
}

function isValidScoresSnapshot(value: unknown): value is CachedScoresSnapshot {
  if (!value || typeof value !== 'object') return false;
  const candidate = value as Record<string, unknown>;
  return Array.isArray(candidate.scores) && typeof candidate.ts === 'number';
}

export function getSharedSseStatus(): {
  connected: boolean;
  subscribers: number;
  clientId: string | null;
} {
  return {
    connected: sharedPushConnected,
    subscribers: sharedPushSubscribers,
    clientId: sharedPushClientId,
  };
}

export function readCachedFootballBoardSnapshotWithMeta(
  dateKey: string,
  scope: string,
  lang: string
): { matches: FootballMatchboardItem[]; ts: number; isLiveScoreStale: boolean } {
  if (typeof localStorage === 'undefined') {
    return { matches: [], ts: 0, isLiveScoreStale: false };
  }
  const now = Date.now();
  try {
    const exactKey = `${FOOTBALL_BOARD_CACHE_PREFIX}${dateKey}:${scope}:${lang}`;
    const raw = localStorage.getItem(exactKey);
    if (raw) {
      const parsed: unknown = JSON.parse(raw);
      if (isValidBoardSnapshot(parsed) && now - parsed.ts < SNAPSHOT_TTL_MS) {
        return {
          matches: parsed.matches,
          ts: parsed.ts,
          isLiveScoreStale: now - parsed.ts > LIVE_SCORE_FRESHNESS_MS,
        };
      }
    }
    if (scope === 'daily') {
      const fallbackRaw = localStorage.getItem(`${FOOTBALL_BOARD_CACHE_PREFIX}latest:${lang}`);
      if (fallbackRaw) {
        const parsed: unknown = JSON.parse(fallbackRaw);
        if (isValidBoardSnapshot(parsed) && now - parsed.ts < SNAPSHOT_TTL_MS) {
          return {
            matches: parsed.matches,
            ts: parsed.ts,
            isLiveScoreStale: now - parsed.ts > LIVE_SCORE_FRESHNESS_MS,
          };
        }
      }
    }
  } catch {
    // ignore corrupt cache
  }
  return { matches: [], ts: 0, isLiveScoreStale: false };
}

export function readCachedFootballBoardSnapshot(
  dateKey: string,
  scope: string,
  lang: string
): FootballMatchboardItem[] {
  return readCachedFootballBoardSnapshotWithMeta(dateKey, scope, lang).matches;
}

export function writeCachedFootballBoardSnapshot(
  dateKey: string,
  scope: string,
  lang: string,
  matches: FootballMatchboardItem[]
): void {
  if (typeof localStorage === 'undefined' || !Array.isArray(matches) || matches.length === 0) return;
  try {
    const payload = JSON.stringify({ ts: Date.now(), dateKey, matches: matches.slice(0, 90) });
    localStorage.setItem(`${FOOTBALL_BOARD_CACHE_PREFIX}${dateKey}:${scope}:${lang}`, payload);
    if (scope === 'daily') {
      localStorage.setItem(`${FOOTBALL_BOARD_CACHE_PREFIX}latest:${lang}`, payload);
    }
  } catch {
    // ignore storage quota errors
  }
}

function mapRawBoardToSportsMatches(
  rawItems: FootballMatchboardItem[],
  tz: string
): SportsMatch[] {
  return rawItems.map((item) => {
    const localKickoffTime = formatLocalKickoffTime(
      (item.kickoffMs ?? 0) > 0 ? item.kickoffMs : item.kickoffIso,
      item.kickoffTime,
      tz
    );
    return {
      id: item.id,
      title: `${item.homeTeam} vs ${item.awayTeam}`,
      competition: item.groupTitle,
      sport: 'soccer',
      time:
        item.statusState === 'live'
          ? item.statusLabel || 'EN VIVO'
          : localKickoffTime,
      isLive: item.statusState === 'live',
      is247Channel: false,
      channels: item.channels || [],
      matchMeta: {
        eventId: item.eventId,
        fotmobMatchId: item.fotmobMatchId,
        leagueSlug: item.leagueSlug,
        leagueName: item.leagueName,
        homeTeam: item.homeTeam,
        awayTeam: item.awayTeam,
        homeShort: item.homeShort,
        awayShort: item.awayShort,
        homeLogo: item.homeLogo,
        awayLogo: item.awayLogo,
        homeScore: item.homeScore,
        awayScore: item.awayScore,
        statusState: item.statusState,
        statusLabel: item.statusLabel,
        kickoffMs: item.kickoffMs,
        kickoffIso: item.kickoffIso,
        kickoffTime: localKickoffTime,
        spanishBroadcaster: item.spanishBroadcaster,
      },
    };
  });
}

let sharedPushSource: EventSource | null = null;
let sharedPushSubscribers = 0;
let sharedPushConnected = false;
let sharedPushClientId: string | null = null;
let pendingMatchSubscription: Record<string, string | undefined> | null = null;

async function syncMatchSubscriptionOnServer(
  clientId: string,
  sub: Record<string, string | undefined> | null
): Promise<void> {
  try {
    await fetch('/api/events/match-subscribe', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(sub ? { clientId, ...sub } : { clientId, clear: true }),
    });
  } catch {
    // non-fatal; initial details fetch + visibility fallback still keep view hydrated
  }
}

export function subscribeMatchOnSharedSse(
  matchParams: {
    eventId?: string;
    fotmobMatchId?: string;
    leagueSlug?: string;
    homeTeam?: string;
    awayTeam?: string;
    dateKey?: string;
  } | null
): void {
  pendingMatchSubscription = matchParams ? { ...matchParams } : null;
  if (sharedPushClientId) {
    void syncMatchSubscriptionOnServer(sharedPushClientId, pendingMatchSubscription);
  }
}

export function useLiveCatalogPush(enabled: boolean) {
  useEffect(() => {
    if (!enabled || typeof window === 'undefined' || typeof EventSource === 'undefined') {
      return undefined;
    }
    sharedPushSubscribers += 1;
    if (!sharedPushSource) {
      try {
        const dispatchSseJson = (windowEventName: string, rawData: string) => {
          try {
            const detail = JSON.parse(rawData || '{}');
            window.dispatchEvent(new CustomEvent(windowEventName, { detail }));
          } catch {
            // ignore malformed SSE payload
          }
        };
        const es = new EventSource('/api/events/stream');
        es.addEventListener('connected', (ev) => {
          sharedPushConnected = true;
          try {
            const parsed = JSON.parse((ev as MessageEvent).data || '{}') as { id?: string };
            if (typeof parsed?.id === 'string' && parsed.id) {
              sharedPushClientId = parsed.id;
              if (pendingMatchSubscription) {
                void syncMatchSubscriptionOnServer(sharedPushClientId, pendingMatchSubscription);
              }
            }
          } catch {
            // ignore
          }
        });
        es.addEventListener('scores:update', () => {
          void queryClient.invalidateQueries({ queryKey: ['sports', 'live-scores'] });
        });
        es.addEventListener('football-board:update', () => {
          void queryClient.invalidateQueries({ queryKey: ['sports', 'football-board-home'] });
        });
        es.addEventListener('auto_goal:saved', (ev) => {
          dispatchSseJson('riffan:auto-goal-saved', (ev as MessageEvent).data);
        });
        es.addEventListener('auto_goal:var_cancelled', (ev) => {
          dispatchSseJson('riffan:auto-goal-var-cancelled', (ev as MessageEvent).data);
        });
        es.addEventListener('match_recap:saved', (ev) => {
          dispatchSseJson('riffan:match-recap-saved', (ev as MessageEvent).data);
        });
        es.addEventListener('match:snapshot', (ev) => {
          dispatchSseJson('riffan:match-snapshot', (ev as MessageEvent).data);
        });
        es.addEventListener('match:goal', (ev) => {
          dispatchSseJson('riffan:match-goal', (ev as MessageEvent).data);
        });
        es.addEventListener('match:goal_disallowed', (ev) => {
          dispatchSseJson('riffan:match-goal-disallowed', (ev as MessageEvent).data);
        });
        es.addEventListener('feature-flags:update', (ev) => {
          try {
            const payload = JSON.parse((ev as MessageEvent).data || '{}');
            if (payload?.flags) {
              void import('./useFeatureFlag').then(({ useFeatureFlagStore }) => {
                useFeatureFlagStore.getState().applyFlagUpdate(payload.flags, payload.descriptors);
              });
            }
          } catch {
            // ignore malformed SSE payload
          }
        });
        es.onerror = () => {
          sharedPushConnected = false;
          sharedPushClientId = null;
        };
        sharedPushSource = es;
      } catch {
        sharedPushConnected = false;
        sharedPushClientId = null;
      }
    }

    const handleOnlineReconnect = () => {
      void queryClient.invalidateQueries({ queryKey: ['sports'] });
    };
    window.addEventListener('online', handleOnlineReconnect);

    return () => {
      window.removeEventListener('online', handleOnlineReconnect);
      sharedPushSubscribers = Math.max(0, sharedPushSubscribers - 1);
      if (sharedPushSubscribers === 0 && sharedPushSource) {
        sharedPushSource.close();
        sharedPushSource = null;
        sharedPushConnected = false;
        sharedPushClientId = null;
      }
    };
  }, [enabled]);
}

function readCachedLiveScores(): LiveScoreMatch[] | undefined {
  if (typeof localStorage === 'undefined') return undefined;
  try {
    const raw = localStorage.getItem(LIVE_SCORES_CACHE_KEY);
    if (!raw) return undefined;
    const parsed: unknown = JSON.parse(raw);
    if (isValidScoresSnapshot(parsed) && Date.now() - parsed.ts < 30 * 60_000) {
      return parsed.scores;
    }
  } catch {
    // ignore corrupt cache
  }
  return undefined;
}

export function useLiveScoresQuery(enabled = true) {
  useLiveCatalogPush(enabled);

  return useQuery<LiveScoreMatch[]>({
    queryKey: ['sports', 'live-scores'],
    enabled,
    staleTime: 45_000,
    initialData: readCachedLiveScores,
    placeholderData: (prev) => prev,
    refetchIntervalInBackground: false,
    refetchInterval: () => {
      if (!enabled) return false;
      return sharedPushConnected ? 120_000 : 45_000;
    },
    queryFn: async ({ signal }) => {
      const res = await fetch('/api/sports/scores', { signal });
      if (!res.ok) throw new Error('Failed to load scores');
      const data = await res.json();
      const scores = Array.isArray(data?.scores) ? data.scores : [];
      if (typeof localStorage !== 'undefined' && scores.length > 0) {
        try {
          localStorage.setItem(LIVE_SCORES_CACHE_KEY, JSON.stringify({ ts: Date.now(), scores }));
        } catch {
          // ignore
        }
      }
      return scores;
    },
  });
}

export function useFootballBoardQuery(enabled = true, lang = 'es') {
  useLiveCatalogPush(enabled);
  const deviceTz = getDeviceTimeZone();
  const todayKey = formatLocalDateKey(new Date(), deviceTz);

  return useQuery<SportsMatch[]>({
    queryKey: ['sports', 'football-board-home', lang, deviceTz],
    enabled,
    staleTime: 45_000,
    initialData: () => {
      const cachedSnapshot = readCachedFootballBoardSnapshot(todayKey, 'daily', lang);
      return cachedSnapshot.length > 0
        ? mapRawBoardToSportsMatches(cachedSnapshot, deviceTz)
        : undefined;
    },
    placeholderData: (prev) => prev,
    refetchIntervalInBackground: false,
    refetchInterval: (query) => {
      if (!enabled) return false;
      const matches = query.state.data;
      if (Array.isArray(matches)) {
        const now = Date.now();
        const nearOrLiveFeatured = matches.some((m) => {
          if (!isFirstTeamBarcaOrMadridMatch(m)) return false;
          if (m.matchMeta?.statusState === 'live' || m.isLive) return true;
          const k = Number(m.matchMeta?.kickoffMs || 0);
          return k > 0 && k - now <= 35 * 60 * 1000 && k - now >= -150 * 60 * 1000;
        });
        if (nearOrLiveFeatured) return sharedPushConnected ? 45_000 : 25_000;
      }
      return sharedPushConnected ? 120_000 : 60_000;
    },
    queryFn: async ({ signal }) => {
      const tz = getDeviceTimeZone();
      const dateKey = formatLocalDateKey(new Date(), tz);
      const res = await fetch(
        `/api/sports/football-board?date=${dateKey}&lang=${encodeURIComponent(lang)}&tz=${encodeURIComponent(tz)}`,
        { signal }
      );
      if (!res.ok) throw new Error('Failed to load football board');
      const data = await res.json();
      const rawItems: FootballMatchboardItem[] = Array.isArray(data?.matches) ? data.matches : [];
      writeCachedFootballBoardSnapshot(dateKey, 'daily', lang, rawItems);
      return mapRawBoardToSportsMatches(rawItems, tz);
    },
  });
}

