import { matchesFootballFixtureIdentity } from './footballFixtureIdentity.ts';

export interface ApkEvent {
  id: string;
  league: string | null;
  home: string | null;
  away: string | null;
  description: string | null;
  time: string | null;
  minute: string | null;
  homeScore: string | null;
  awayScore: string | null;
}
export interface ApkCatalog {
  events: ApkEvent[];
  capturedAt: string | null;
  ageSeconds: number | null;
  stale: boolean;
  coverage: 'partial';
  endDetected: boolean;
  announcedLive: string | null;
}
interface WebFixture {
  matchId: number;
  sportType: number;
  kickoffMs: number;
  phase: string;
  hasStream: boolean;
  streamCount: number;
  competitionName: string;
  countryName: string;
  homeTeam: { name: string } | null;
  awayTeam: { name: string } | null;
}
const MAX_AGE = 180;
const obj = (v: unknown): Record<string, unknown> | null =>
  v && typeof v === 'object' && !Array.isArray(v) ? v as Record<string, unknown> : null;
const field = (v: unknown): string | null => {
  if (typeof v === 'string') return v.trim().slice(0, 500) || null;
  if (typeof v === 'number' && Number.isFinite(v)) return String(v);
  return null;
};

export function normalizeApkCatalog(payload: unknown, now = Date.now()): ApkCatalog {
  const d = obj(payload);
  if (!d || !Array.isArray(d.events)) throw new Error('Invalid APK catalog');
  const seen = new Set<string>();
  const events: ApkEvent[] = [];
  for (const raw of d.events.slice(0, 2000)) {
    const e = obj(raw);
    if (!e) continue;
    const id = field(e.id);
    if (!id || !/^[a-zA-Z0-9_-]{1,100}$/.test(id) || seen.has(id)) continue;
    const home = field(e.home), away = field(e.away), description = field(e.description);
    if (!(home && away) && !description) continue;
    seen.add(id);
    events.push({ id, home, away, description, league: field(e.league), time: field(e.time),
      minute: field(e.minute), homeScore: field(e.homeScore), awayScore: field(e.awayScore) });
  }
  const timestamp = typeof d.capturedAt === 'string' ? Date.parse(d.capturedAt) : NaN;
  const validTimestamp = Number.isFinite(timestamp) && timestamp <= now + 5000;
  const reportedAge = typeof d.ageSeconds === 'number' && Number.isFinite(d.ageSeconds) && d.ageSeconds >= 0
    ? d.ageSeconds : null;
  const calculatedAge = validTimestamp ? Math.max(0, (now - timestamp) / 1000) : null;
  const ageSeconds = calculatedAge === null && reportedAge === null ? null
    : Math.ceil(Math.max(calculatedAge ?? 0, reportedAge ?? 0));
  return { events, ageSeconds, capturedAt: validTimestamp ? new Date(timestamp).toISOString() : null,
    stale: d.stale === true || ageSeconds === null || ageSeconds > MAX_AGE ||
      (typeof d.capturedAt === 'string' && !validTimestamp),
    coverage: 'partial', endDetected: d.endDetected === true, announcedLive: field(d.announcedLive) };
}

const clockMinutes = (s: string | null) => {
  const m = /^(\d{1,2}):(\d{2})$/.exec(s || '');
  if (!m || Number(m[1]) > 23 || Number(m[2]) > 59) return null;
  return Number(m[1]) * 60 + Number(m[2]);
};
const exact = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  .toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

export function findApkWebFixture(catalog: ApkCatalog, eventId: string,
  fixtures: readonly WebFixture[], timeZone: string, now = Date.now()): WebFixture | undefined {
  if (catalog.stale || catalog.ageSeconds === null || catalog.ageSeconds > MAX_AGE) return;
  const target = catalog.events.find(e => e.id === eventId);
  if (!target || !target.home || !target.away || !target.league) return;
  let clock: Intl.DateTimeFormat;
  try {
    clock = new Intl.DateTimeFormat('en-GB', { timeZone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
  } catch { return; }
  const matches = (event: ApkEvent, item: WebFixture) => {
    if (!event.home || !event.away || !event.league || !item.homeTeam?.name || !item.awayTeam?.name ||
        !item.competitionName || !Number.isSafeInteger(item.matchId) || item.matchId <= 0 ||
        item.phase !== 'live' || !item.hasStream || !Number.isFinite(item.kickoffMs) ||
        item.kickoffMs < now - 6 * 3600000 || item.kickoffMs > now + 15 * 60000) return false;
    const a = clockMinutes(event.time), b = clockMinutes(clock.format(new Date(item.kickoffMs)));
    if (a === null || b === null || Math.min(Math.abs(a - b), 1440 - Math.abs(a - b)) > 15) return false;
    const competitions = [item.competitionName, item.countryName ? item.countryName + ': ' + item.competitionName : ''];
    if (item.sportType === 1) return competitions.filter(Boolean).some(competition =>
      matchesFootballFixtureIdentity({ homeTeam: event.home!, awayTeam: event.away!, competition: event.league!,
        kickoffMs: item.kickoffMs }, { homeTeam: item.homeTeam!.name, awayTeam: item.awayTeam!.name,
        competition, kickoffMs: item.kickoffMs }));
    // For other sports, no football aliases or relaxed matching are applied.
    return exact(event.home) === exact(item.homeTeam.name) && exact(event.away) === exact(item.awayTeam.name) &&
      competitions.filter(Boolean).some(competition => exact(competition) === exact(event.league!));
  };
  const candidates = fixtures.filter(f => matches(target, f));
  const unique = new Map(candidates.map(f => [f.matchId + ':' + f.sportType, f]));
  if (unique.size !== 1) return;
  const candidate = [...unique.values()][0];
  // The existing web deep link is keyed by numeric event ID only.
  if (fixtures.some(f => f.matchId === candidate.matchId && f.sportType !== candidate.sportType)) return;
  // Refuse to associate one web fixture with two different APK rows.
  if (catalog.events.filter(e => matches(e, candidate)).length !== 1) return;
  return candidate;
}
