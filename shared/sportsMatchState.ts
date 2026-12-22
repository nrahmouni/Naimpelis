/**
 * @module shared/sportsMatchState
 * @description Single source of truth for sports match status, dates, timezones,
 * and score normalization across backend routes, RBTV+ feeds, React UI, and Smart TV.
 *
 * Guarantees:
 * - Future matches (> 5 min before kickoff) are NEVER classified as 'live',
 *   regardless of stream/signal availability.
 * - Signal availability (channels.length > 0 / hasStream) NEVER implies 'live'.
 * - Upcoming matches ALWAYS render neutral '-' scores (never '0 - 0').
 * - Stale unverified matches (> 140 min past kickoff) do not remain stuck in 'live'.
 */

export type CanonicalMatchStatus = 'live' | 'upcoming' | 'finished';

export const FUTURE_LIVE_GUARD_MS = 5 * 60 * 1000;
export const STALE_UNVERIFIED_LIVE_MS = 140 * 60 * 1000;

export interface MatchStateInput {
  rawState?: string | null;
  statusCode?: number | null;
  isLiveFlag?: boolean | null;
  is247Channel?: boolean | null;
  kickoffMs?: number | null;
  kickoffIso?: string | null;
  nowMs?: number;
  /** True only when an authoritative live provider (ESPN/FotMob/LiveScore) actively confirms in-play */
  authoritativeLive?: boolean;
  /** True when an authoritative provider confirms FT/AET/PEN */
  authoritativeFinished?: boolean;
}

export interface CanonicalMatchStateResult {
  statusState: CanonicalMatchStatus;
  isLive: boolean;
  kickoffMs: number;
}

export function parseCanonicalKickoffMs(
  kickoffMs?: number | null,
  kickoffIso?: string | null
): number {
  if (typeof kickoffMs === 'number' && Number.isFinite(kickoffMs) && kickoffMs > 0) {
    return kickoffMs;
  }
  const iso = String(kickoffIso || '').trim();
  if (!iso) return 0;
  // Require explicit timezone offset or Z to avoid silent host-timezone drift
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:?\d{2})$/i.test(iso)) {
    return 0;
  }
  const parsed = Date.parse(iso);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
}

function normalizeRawStateToken(raw?: string | null): CanonicalMatchStatus | null {
  const s = String(raw || '').trim().toLowerCase();
  if (!s) return null;
  if (s === 'live' || s === 'in' || s === 'in_play' || s === 'playing' || s === 'ht') {
    return 'live';
  }
  if (
    s === 'finished' ||
    s === 'post' ||
    s === 'ft' ||
    s === 'ended' ||
    s === 'final' ||
    s === 'cancelled' ||
    s === 'canceled' ||
    s === 'postponed' ||
    s === 'abandoned'
  ) {
    return 'finished';
  }
  if (s === 'upcoming' || s === 'pre' || s === 'scheduled' || s === 'not_started' || s === 'ns') {
    return 'upcoming';
  }
  return null;
}

export function resolveCanonicalMatchState(input: MatchStateInput): CanonicalMatchStateResult {
  const nowMs =
    typeof input.nowMs === 'number' && Number.isFinite(input.nowMs) ? input.nowMs : Date.now();
  const kickoffMs = parseCanonicalKickoffMs(input.kickoffMs, input.kickoffIso);

  if (input.is247Channel) {
    return { statusState: 'live', isLive: true, kickoffMs };
  }

  // Authoritative finished always wins unless match is clearly rescheduled far into the future
  if (input.authoritativeFinished && !(kickoffMs > 0 && kickoffMs - nowMs > FUTURE_LIVE_GUARD_MS)) {
    return { statusState: 'finished', isLive: false, kickoffMs };
  }

  let candidate: CanonicalMatchStatus | null = normalizeRawStateToken(input.rawState);

  if (!candidate && typeof input.statusCode === 'number' && Number.isFinite(input.statusCode)) {
    if (input.statusCode === 0) candidate = 'upcoming';
    else if (input.statusCode >= 10000) candidate = 'finished';
    else if (input.statusCode >= 101 && input.statusCode <= 199) candidate = 'live';
    else if (input.statusCode > 0 && input.statusCode < 100) candidate = 'live';
  }

  if (!candidate) {
    if (input.authoritativeLive || input.isLiveFlag === true) {
      candidate = 'live';
    } else if (kickoffMs > 0) {
      if (kickoffMs > nowMs + FUTURE_LIVE_GUARD_MS) candidate = 'upcoming';
      else if (nowMs - kickoffMs > STALE_UNVERIFIED_LIVE_MS) candidate = 'finished';
      else candidate = 'upcoming';
    } else {
      candidate = 'upcoming';
    }
  }

  // HARD GUARD 1: A future match (> 5 min ahead of kickoff) can NEVER be live.
  if (kickoffMs > 0 && kickoffMs - nowMs > FUTURE_LIVE_GUARD_MS) {
    return { statusState: 'upcoming', isLive: false, kickoffMs };
  }

  // HARD GUARD 2: An unverified match > 2h20m past kickoff cannot stay live.
  if (
    candidate === 'live' &&
    !input.authoritativeLive &&
    kickoffMs > 0 &&
    nowMs - kickoffMs > STALE_UNVERIFIED_LIVE_MS
  ) {
    return { statusState: 'finished', isLive: false, kickoffMs };
  }

  return {
    statusState: candidate,
    isLive: candidate === 'live',
    kickoffMs,
  };
}

export function sanitizeMatchScoreValue(
  rawScore: unknown,
  statusState: CanonicalMatchStatus
): string {
  if (statusState === 'upcoming') return '-';
  if (rawScore === null || rawScore === undefined) return '-';
  const clean = String(rawScore).trim();
  if (!clean || clean === '•' || clean === '·' || clean === 'null' || clean === 'undefined') {
    return '-';
  }
  return clean;
}

export function normalizeCanonicalTimeZone(raw?: string | null, fallback = 'Europe/Madrid'): string {
  const candidate = String(raw || '').trim();
  if (!candidate) return fallback;
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: candidate }).format(new Date());
    return candidate;
  } catch {
    return fallback;
  }
}

export function formatCanonicalKickoffTime(
  kickoffMsOrIso?: number | string | null,
  timeZone = 'Europe/Madrid',
  fallback = ''
): string {
  const ms =
    typeof kickoffMsOrIso === 'number'
      ? kickoffMsOrIso
      : parseCanonicalKickoffMs(undefined, kickoffMsOrIso);
  if (!ms || !Number.isFinite(ms)) return fallback;
  try {
    const safeTz = normalizeCanonicalTimeZone(timeZone);
    return new Intl.DateTimeFormat('es-ES', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
      timeZone: safeTz,
    }).format(new Date(ms));
  } catch {
    return fallback;
  }
}

export function getCanonicalDateKey(date: Date | number, timeZone = 'Europe/Madrid'): string {
  const d = typeof date === 'number' ? new Date(date) : date;
  if (Number.isNaN(d.getTime())) return '';
  const safeTz = normalizeCanonicalTimeZone(timeZone);
  const parts = new Intl.DateTimeFormat('en-CA', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    timeZone: safeTz,
  }).formatToParts(d);
  const year = parts.find((p) => p.type === 'year')?.value || '2026';
  const month = parts.find((p) => p.type === 'month')?.value || '01';
  const day = parts.find((p) => p.type === 'day')?.value || '01';
  return `${year}${month}${day}`;
}

export function formatCanonicalStatusLabel(
  statusState: CanonicalMatchStatus,
  rawLabel?: string | null,
  lang: 'es' | 'ca' | 'en' | 'zh' | 'rif' = 'es'
): string {
  const clean = String(rawLabel || '').trim();
  if (statusState === 'upcoming') {
    if (lang === 'en') return 'Scheduled';
    if (lang === 'ca') return 'Per començar';
    if (lang === 'zh') return '未开赛';
    if (lang === 'rif') return 'Ad yebdu';
    return 'Por empezar';
  }
  if (statusState === 'finished') {
    if (clean && !/^(?:por empezar|scheduled|en vivo|en directo|live)$/i.test(clean)) {
      return clean;
    }
    if (lang === 'en') return 'Full Time';
    if (lang === 'ca') return 'Final';
    if (lang === 'zh') return '已结束';
    return 'Final';
  }
  // Live
  if (clean && !/^(?:por empezar|scheduled|programado|final|full time|ft)$/i.test(clean)) {
    return clean;
  }
  if (lang === 'en') return 'Live';
  if (lang === 'ca') return 'En directe';
  if (lang === 'zh') return '直播中';
  if (lang === 'rif') return 'Srid';
  return 'En directo';
}
