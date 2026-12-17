import {
  areFootballFixtureCategoriesCompatible,
  doFootballTeamNamesMatch,
  getMadridDateKey,
  normalizeFootballToken,
} from './teamMatchingAndFotmobDay.ts';

export interface LiveScoreFixtureHit {
  source: 'livescore';
  liveScoreId: string;
  tournamentName: string;
  homeTeam: string;
  awayTeam: string;
  homeScore: string;
  awayScore: string;
  statusState: 'live' | 'upcoming' | 'finished';
  statusLabel: string;
  kickoffMs?: number;
}

export interface FixtureMatchFilterOptions {
  kickoffMs?: number;
  competitionContext?: string;
  nowMs?: number;
}

const MAX_FEED_KICKOFF_DRIFT_MS = 2.5 * 60 * 60 * 1000;
const FUTURE_LIVE_BLOCK_WINDOW_MS = 20 * 60 * 1000;

export function parseLiveScoreEsdToMs(esdRaw: unknown): number {
  const s = String(esdRaw || '').replace(/\D/g, '');
  if (s.length < 14) return 0;
  const year = Number(s.slice(0, 4));
  const month = Number(s.slice(4, 6)) - 1;
  const day = Number(s.slice(6, 8));
  const hour = Number(s.slice(8, 10));
  const minute = Number(s.slice(10, 12));
  const second = Number(s.slice(12, 14));
  const ms = Date.UTC(year, month, day, hour, minute, second);
  return Number.isFinite(ms) && ms > 0 ? ms : 0;
}

export interface EspnGlobalFixtureHit {
  source: 'espn_global';
  eventId: string;
  leagueSlug: string;
  tournamentName?: string;
  venue?: string;
  homeTeam: string;
  awayTeam: string;
  homeShort?: string;
  awayShort?: string;
  homeLogo?: string;
  awayLogo?: string;
  homeScore: string;
  awayScore: string;
  statusState: 'live' | 'upcoming' | 'finished';
  statusLabel: string;
  kickoffMs: number;
}

const LIVE_SCORE_URL = 'https://prod-public-api.livescore.com/v1/api/app/live/soccer/0.00?MD=1';
let liveScoreCache: { items: LiveScoreFixtureHit[]; ts: number } | null = null;
let liveScoreInFlight: Promise<LiveScoreFixtureHit[]> | null = null;

const espnGlobalDayCache = new Map<string, { items: EspnGlobalFixtureHit[]; ts: number }>();
const espnGlobalInFlight = new Map<string, Promise<EspnGlobalFixtureHit[]>>();

function shiftDateKeyYmd(dateKey: string, deltaDays: number): string {
  const y = Number(dateKey.slice(0, 4));
  const m = Number(dateKey.slice(4, 6)) - 1;
  const d = Number(dateKey.slice(6, 8));
  const shifted = new Date(Date.UTC(y, m, d + deltaDays, 12, 0, 0));
  return shifted.toISOString().slice(0, 10).replace(/-/g, '');
}

export function normalizeSpanishLiveStatusLabel(rawInput: string, statusState: 'live' | 'upcoming' | 'finished'): string {
  const raw = String(rawInput || '').trim();
  if (!raw) {
    if (statusState === 'live') return 'EN VIVO';
    if (statusState === 'finished') return 'Final';
    return 'Por empezar';
  }
  const upper = raw.toUpperCase();
  if (/^(?:HT|HALF[\s_-]*TIME|HALFTIME|DESCANSO|ENTRETIEMPO|MEDIO TIEMPO)$/i.test(upper) || upper.includes('HALFTIME')) {
    return 'Descanso';
  }
  if (/^(?:FT|F|FINAL|FULL[\s_-]*TIME|FINISHED)$/i.test(upper) || upper === 'STATUS_FINAL' || upper === 'STATUS_FULL_TIME') {
    return 'Final';
  }
  if (/^(?:AET|ET|PRORROGA|PRÓRROGA)$/i.test(upper)) {
    return 'Prórroga';
  }
  if (/^(?:AP|PEN|PENALTIS|PENALTIES)$/i.test(upper)) {
    return 'Penaltis';
  }
  if (/^(?:NS|PRE|SCHEDULED|POR EMPEZAR)$/i.test(upper) || upper === 'STATUS_SCHEDULED') {
    return 'Por empezar';
  }
  if (/^(?:PST|PPD|POSTPONED|APLAZADO)$/i.test(upper)) {
    return 'Aplazado';
  }
  if (/^(?:CANC|CANCELLED|CANCELADO|ABN|ABANDONED)$/i.test(upper)) {
    return 'Cancelado';
  }
  if (/^(?:SUSP|SUSPENDED|SUSPENDIDO|INT)$/i.test(upper)) {
    return 'Suspendido';
  }
  return raw;
}

function doesAmericaAliasMatch(aRaw: string, bRaw: string): boolean {
  if (doFootballTeamNamesMatch(aRaw, bRaw)) return true;
  const a = normalizeFootballToken(aRaw);
  const b = normalizeFootballToken(bRaw);
  if (!a || !b) return false;
  const isCaliA = a === 'america' || a === 'america de cali' || a === 'america cali';
  const isCaliB = b === 'america' || b === 'america de cali' || b === 'america cali';
  return isCaliA && isCaliB;
}

function mapLiveScoreStatus(epsRaw: string, esid?: number, epr?: number): {
  statusState: 'live' | 'upcoming' | 'finished';
  statusLabel: string;
} {
  const eps = String(epsRaw || '').trim();
  const upper = eps.toUpperCase();
  if (/^(?:FT|F|AET|AP|CANC|ABN|PST|PPD|SUSP)$/i.test(upper)) {
    return {
      statusState: 'finished',
      statusLabel: normalizeSpanishLiveStatusLabel(eps, 'finished'),
    };
  }
  if (/^(?:HT|HALF[\s_-]*TIME)$/i.test(upper)) {
    return { statusState: 'live', statusLabel: 'Descanso' };
  }
  if (/^\d+\s*(?:\+\s*\d+)?['′]?$/.test(eps)) {
    const cleanMin = eps.endsWith("'") || eps.endsWith('′') ? eps : `${eps}'`;
    return { statusState: 'live', statusLabel: cleanMin };
  }
  if (/^NS$/i.test(upper) || epr === 0) {
    return { statusState: 'upcoming', statusLabel: 'Por empezar' };
  }
  if (epr === 1 || esid === 2 || esid === 3 || esid === 10) {
    return { statusState: 'live', statusLabel: normalizeSpanishLiveStatusLabel(eps, 'live') };
  }
  if (epr === 2 || esid === 6) {
    return { statusState: 'finished', statusLabel: normalizeSpanishLiveStatusLabel(eps, 'finished') };
  }
  return { statusState: 'live', statusLabel: normalizeSpanishLiveStatusLabel(eps, 'live') };
}

export async function fetchLiveScoreLiveIndex(maxAgeMs = 12_000): Promise<LiveScoreFixtureHit[]> {
  if (liveScoreCache && Date.now() - liveScoreCache.ts < Math.max(1_000, maxAgeMs)) {
    return liveScoreCache.items;
  }
  if (liveScoreInFlight) return liveScoreInFlight;

  const job = (async () => {
    try {
      const res = await fetch(LIVE_SCORE_URL, {
        headers: {
          'User-Agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
          Accept: 'application/json',
        },
        signal: AbortSignal.timeout(3800),
      });
      if (!res.ok) return liveScoreCache?.items || [];
      const data = (await res.json()) as { Stages?: any[] };
      const stages = Array.isArray(data?.Stages) ? data.Stages : [];
      const out: LiveScoreFixtureHit[] = [];

      for (const st of stages) {
        const compName = [st?.Cnm, st?.Snm].filter(Boolean).join(' · ') || 'Fútbol en Directo';
        const events = Array.isArray(st?.Events) ? st.Events : [];
        for (const ev of events) {
          const homeName = String(ev?.T1?.[0]?.Nm || '').trim();
          const awayName = String(ev?.T2?.[0]?.Nm || '').trim();
          if (!homeName || !awayName) continue;

          const { statusState, statusLabel } = mapLiveScoreStatus(
            String(ev?.Eps || ''),
            Number(ev?.Esid),
            Number(ev?.Epr)
          );
          const homeScore = statusState === 'upcoming' ? '-' : String(ev?.Tr1 ?? '0');
          const awayScore = statusState === 'upcoming' ? '-' : String(ev?.Tr2 ?? '0');
          const kickoffMs = parseLiveScoreEsdToMs(ev?.Esd);
          out.push({
            source: 'livescore',
            liveScoreId: String(ev?.Eid || ''),
            tournamentName: compName,
            homeTeam: homeName,
            awayTeam: awayName,
            homeScore,
            awayScore,
            statusState,
            statusLabel,
            kickoffMs: kickoffMs || undefined,
          });
        }
      }

      liveScoreCache = { items: out, ts: Date.now() };
      return out;
    } catch {
      return liveScoreCache?.items || [];
    } finally {
      liveScoreInFlight = null;
    }
  })();

  liveScoreInFlight = job;
  return job;
}

export function findLiveScoreMatchInPool(
  items: LiveScoreFixtureHit[],
  homeTeam?: string,
  awayTeam?: string,
  opts?: FixtureMatchFilterOptions
): LiveScoreFixtureHit | null {
  if (!homeTeam || !awayTeam || !items.length) return null;
  const targetKickoffMs = Number(opts?.kickoffMs || 0);
  const nowMs = opts?.nowMs ?? Date.now();
  const targetContext = `${opts?.competitionContext || ''} ${homeTeam} ${awayTeam}`;

  const isCompatibleCandidate = (it: LiveScoreFixtureHit) => {
    const candidateContext = `${it.tournamentName || ''} ${it.homeTeam} ${it.awayTeam}`;
    if (!areFootballFixtureCategoriesCompatible(targetContext, candidateContext)) {
      return false;
    }
    const candKickoffMs = Number(it.kickoffMs || 0);
    if (targetKickoffMs > 0 && candKickoffMs > 0) {
      if (Math.abs(targetKickoffMs - candKickoffMs) > MAX_FEED_KICKOFF_DRIFT_MS) {
        return false;
      }
    }
    if (
      targetKickoffMs > 0 &&
      targetKickoffMs - nowMs > FUTURE_LIVE_BLOCK_WINDOW_MS &&
      (it.statusState === 'live' || it.statusState === 'finished')
    ) {
      return false;
    }
    return true;
  };

  const match =
    items.find(
      (it) =>
        isCompatibleCandidate(it) &&
        doesAmericaAliasMatch(homeTeam, it.homeTeam) &&
        doesAmericaAliasMatch(awayTeam, it.awayTeam)
    ) ||
    items.find(
      (it) =>
        isCompatibleCandidate(it) &&
        doesAmericaAliasMatch(homeTeam, it.awayTeam) &&
        doesAmericaAliasMatch(awayTeam, it.homeTeam)
    );
  return match || null;
}

export async function findMatchingLiveScoreFixture(params: {
  homeTeam?: string;
  awayTeam?: string;
  maxAgeMs?: number;
  kickoffMs?: number;
  competitionContext?: string;
}): Promise<LiveScoreFixtureHit | null> {
  const { homeTeam, awayTeam, maxAgeMs, kickoffMs, competitionContext } = params;
  if (!homeTeam || !awayTeam) return null;
  const items = await fetchLiveScoreLiveIndex(maxAgeMs);
  return findLiveScoreMatchInPool(items, homeTeam, awayTeam, { kickoffMs, competitionContext });
}

function extractEspnLeagueSlugFromEvent(ev: any): string {
  const links: any[] = Array.isArray(ev?.links) ? ev.links : [];
  for (const lk of links) {
    const href = String(lk?.href || '');
    const m = href.match(/\/league\/([a-z0-9._-]+)/i);
    if (m?.[1]) return m[1];
  }
  return 'all';
}

export async function fetchEspnGlobalDayIndex(dateKeyInput?: string): Promise<EspnGlobalFixtureHit[]> {
  const madridToday = getMadridDateKey(0);
  const dateKey = dateKeyInput && /^\d{8}$/.test(dateKeyInput) ? dateKeyInput : madridToday;
  const isNearLive = dateKey === madridToday || dateKey === shiftDateKeyYmd(madridToday, -1);
  const ttlMs = isNearLive ? 18_000 : 3 * 60 * 1000;

  const cached = espnGlobalDayCache.get(dateKey);
  if (cached && Date.now() - cached.ts < ttlMs) {
    return cached.items;
  }
  const existingFlight = espnGlobalInFlight.get(dateKey);
  if (existingFlight) return existingFlight;

  const job = (async () => {
    try {
      const res = await fetch(
        `https://site.web.api.espn.com/apis/site/v2/sports/soccer/all/scoreboard?dates=${dateKey}&lang=es&region=es`,
        { signal: AbortSignal.timeout(4800) }
      );
      if (!res.ok) return cached?.items || [];
      const data = (await res.json()) as { events?: any[] };
      const events = Array.isArray(data?.events) ? data.events : [];
      const out: EspnGlobalFixtureHit[] = [];

      for (const ev of events) {
        const eventId = String(ev?.id || '').trim();
        if (!eventId) continue;
        const comp = ev?.competitions?.[0];
        const competitors: any[] = Array.isArray(comp?.competitors) ? comp.competitors : [];
        const home = competitors.find((c) => c.homeAway === 'home') || competitors[0];
        const away = competitors.find((c) => c.homeAway === 'away') || competitors[1];
        if (!home || !away) continue;

        const homeTeam = String(home?.team?.shortDisplayName || home?.team?.displayName || '').trim();
        const awayTeam = String(away?.team?.shortDisplayName || away?.team?.displayName || '').trim();
        if (!homeTeam || !awayTeam) continue;

        const rawState = String(ev?.status?.type?.state || comp?.status?.type?.state || '').toLowerCase();
        const statusState: 'live' | 'upcoming' | 'finished' =
          rawState === 'in' ? 'live' : rawState === 'post' ? 'finished' : 'upcoming';
        const statusName = String(ev?.status?.type?.name || comp?.status?.type?.name || '');
        const rawStatus =
          statusState === 'live'
            ? statusName.includes('HALFTIME')
              ? 'HT'
              : String(ev?.status?.displayClock || ev?.status?.type?.shortDetail || '').trim()
            : statusName || String(ev?.status?.type?.shortDetail || '');
        const statusLabel = normalizeSpanishLiveStatusLabel(rawStatus, statusState);

        const kickoffMs = ev?.date ? new Date(ev.date).getTime() : 0;
        out.push({
          source: 'espn_global',
          eventId,
          leagueSlug: extractEspnLeagueSlugFromEvent(ev),
          tournamentName: ev?.competitions?.[0]?.notes?.[0]?.headline
            ? String(ev.competitions[0].notes[0].headline).trim()
            : undefined,
          venue: comp?.venue?.fullName ? String(comp.venue.fullName).trim() : undefined,
          homeTeam,
          awayTeam,
          homeShort: home?.team?.abbreviation ? String(home.team.abbreviation).toUpperCase() : undefined,
          awayShort: away?.team?.abbreviation ? String(away.team.abbreviation).toUpperCase() : undefined,
          homeLogo: String(home?.team?.logo || home?.team?.logos?.[0]?.href || '').trim() || undefined,
          awayLogo: String(away?.team?.logo || away?.team?.logos?.[0]?.href || '').trim() || undefined,
          homeScore: statusState === 'upcoming' ? '-' : String(home?.score ?? '0'),
          awayScore: statusState === 'upcoming' ? '-' : String(away?.score ?? '0'),
          statusState,
          statusLabel,
          kickoffMs: Number.isFinite(kickoffMs) ? kickoffMs : 0,
        });
      }

      espnGlobalDayCache.set(dateKey, { items: out, ts: Date.now() });
      return out;
    } catch {
      return cached?.items || [];
    } finally {
      espnGlobalInFlight.delete(dateKey);
    }
  })();

  espnGlobalInFlight.set(dateKey, job);
  return job;
}

export function findEspnGlobalMatchInPool(
  items: EspnGlobalFixtureHit[],
  homeTeam?: string,
  awayTeam?: string,
  opts?: FixtureMatchFilterOptions
): EspnGlobalFixtureHit | null {
  if (!homeTeam || !awayTeam || !items.length) return null;
  const targetKickoffMs = Number(opts?.kickoffMs || 0);
  const targetContext = `${opts?.competitionContext || ''} ${homeTeam} ${awayTeam}`;
  const candidates: EspnGlobalFixtureHit[] = [];
  for (const item of items) {
    const candidateContext = `${item.leagueSlug || ''} ${item.tournamentName || ''} ${item.homeTeam} ${item.awayTeam}`;
    if (!areFootballFixtureCategoriesCompatible(targetContext, candidateContext)) {
      continue;
    }
    if (
      targetKickoffMs > 0 &&
      item.kickoffMs > 0 &&
      Math.abs(targetKickoffMs - item.kickoffMs) > MAX_FEED_KICKOFF_DRIFT_MS
    ) {
      continue;
    }
    const matchesDirect =
      doesAmericaAliasMatch(homeTeam, item.homeTeam) &&
      doesAmericaAliasMatch(awayTeam, item.awayTeam);
    const matchesSwapped =
      doesAmericaAliasMatch(homeTeam, item.awayTeam) &&
      doesAmericaAliasMatch(awayTeam, item.homeTeam);
    if (matchesDirect || matchesSwapped) {
      candidates.push(item);
    }
  }
  if (candidates.length === 0) return null;
  const rank = (s: EspnGlobalFixtureHit['statusState']) => (s === 'live' ? 0 : s === 'upcoming' ? 1 : 2);
  candidates.sort((a, b) => rank(a.statusState) - rank(b.statusState));
  return candidates[0];
}

export async function findMatchingEspnGlobalFixture(params: {
  homeTeam?: string;
  awayTeam?: string;
  dateKey?: string;
  competitionContext?: string;
}): Promise<EspnGlobalFixtureHit | null> {
  const { homeTeam, awayTeam, dateKey, competitionContext } = params;
  if (!homeTeam || !awayTeam) return null;

  const baseDate = dateKey && /^\d{8}$/.test(dateKey) ? dateKey : getMadridDateKey(0);
  const candidateDates = Array.from(
    new Set([baseDate, shiftDateKeyYmd(baseDate, -1), shiftDateKeyYmd(baseDate, 1)])
  );

  const dayLists = await Promise.all(candidateDates.map((dk) => fetchEspnGlobalDayIndex(dk)));
  return findEspnGlobalMatchInPool(dayLists.flat(), homeTeam, awayTeam, { competitionContext });
}
