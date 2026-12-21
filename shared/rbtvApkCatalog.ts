import { matchesFootballFixtureIdentity } from './footballFixtureIdentity.ts';

export type ApkSport = 'football' | 'basketball' | 'tennis' | 'volleyball' | 'motor' | 'baseball' | 'cricket' | 'hockey' | 'darts' | 'other' | 'unknown';
export type ApkPhase = 'live' | 'upcoming' | 'finished' | 'unknown';

export interface ApkEvent {
  id: string;
  sport: ApkSport;
  sportHint: 'provided' | 'league' | 'unknown';
  phase: ApkPhase;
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

function classifySport(e: Record<string, unknown>, league: string | null): Pick<ApkEvent, 'sport' | 'sportHint'> {
  const name = field(e.sport ?? e.sportType)?.toLowerCase();
  const names: Record<string, ApkSport> = { '1': 'football', '2': 'basketball', '3': 'tennis',
    soccer: 'football', football: 'football', basketball: 'basketball', tennis: 'tennis', volleyball: 'volleyball',
    motor: 'motor', motorsport: 'motor', baseball: 'baseball', cricket: 'cricket', hockey: 'hockey', darts: 'darts', other: 'other' };
  if (name && Object.prototype.hasOwnProperty.call(names, name)) return { sport: names[name], sportHint: 'provided' };
  const key = (league || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const rules: Array<[ApkSport, RegExp]> = [
    ['basketball', /\b(?:basketball|nba|wnba|euroleague|eurocup basketball|liga acb|basket)\b/],
    ['tennis', /\b(?:tennis|atp|wta|davis cup|billie jean king cup)\b/],
    ['volleyball', /\b(?:volleyball|voleibol)\b/],
    ['motor', /\b(?:formula 1|motogp|nascar|motorsport|indycar|world rally)\b/],
    ['baseball', /\b(?:baseball|mlb)\b/], ['cricket', /\bcricket\b/],
    ['hockey', /\b(?:ice hockey|field hockey|nhl)\b/], ['darts', /\b(?:darts|dardos)\b/],
    ['football', /\b(?:soccer|association football|laliga|la liga|spanish primera division|spanish segunda division|spanish primera liga|portuguese primeira liga|portuguese primeria liga|english premier league|israel premier league|uefa champions league|uefa europa league|german bundesliga|italian serie a|french ligue 1|copa del rey|copa libertadores)\b/],
  ];
  const matched = rules.filter(([,rule]) => rule.test(key));
  return matched.length === 1 ? { sport: matched[0][0], sportHint: 'league' } : { sport: 'unknown', sportHint: 'unknown' };
}

function classifyPhase(e: Record<string, unknown>, minute: string | null): ApkPhase {
  const explicit = field(e.phase ?? e.statusState ?? e.status)?.toLowerCase();
  if (explicit && ['finished','ft','final','full time'].includes(explicit)) return 'finished';
  if (explicit && ['upcoming','scheduled','not started'].includes(explicit)) return 'upcoming';
  if (explicit && ['live','in progress','ongoing'].includes(explicit)) return 'live';
  if (minute && /^(?:ft|aet|final|finished|full time)$/i.test(minute)) return 'finished';
  if (minute && /^(?:\d{1,3}(?:\+\d{1,2})?['’]?|ht|half time|live)$/i.test(minute)) return 'live';
  return 'unknown';
}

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
    const league = field(e.league), minute = field(e.minute);
    events.push({ id, home, away, description, league, time: field(e.time), minute,
      ...classifySport(e, league), phase: classifyPhase(e, minute),
      homeScore: field(e.homeScore), awayScore: field(e.awayScore) });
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
