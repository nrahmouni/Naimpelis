import type { TrackRecord } from '../../extractors/httpHelpers.ts';
import { assertSafeProxyUrl } from '../../utils/ssrfGuard.ts';

export interface AuthorizedSportsSignal {
  matchId: string;
  kickoffMs: number;
  expiresAt: number;
  track: TrackRecord;
  fixture?: FootballFixtureIdentity;
}

interface FootballFixtureIdentity {
  homeTeam: string;
  awayTeam: string;
  competition: string;
}

type SignalMatch = {
  id?: string;
  homeTeam?: string;
  awayTeam?: string;
  leagueName?: string;
  leagueSlug?: string;
  competition?: string;
  sport?: string;
  statusState?: string;
  isLive?: boolean;
  is247Channel?: boolean;
  kickoffMs?: number;
  matchMeta?: { statusState?: string; kickoffMs?: number };
  channels?: TrackRecord[];
};

const normalize = (raw: string) => raw.normalize('NFD')
  .replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

const TEAM_ALIASES: Record<string, string> = {
  'athletic': 'athletic bilbao', 'athletic club': 'athletic bilbao', 'ath bilbao': 'athletic bilbao',
  'betis': 'real betis', 'real betis balompie': 'real betis',
  'atletico': 'atletico madrid', 'atletico de madrid': 'atletico madrid', 'atl madrid': 'atletico madrid',
  'barca': 'barcelona', 'barcelone': 'barcelona',
  'celta': 'celta vigo', 'celta de vigo': 'celta vigo',
  'man utd': 'manchester united', 'manchester utd': 'manchester united', 'man city': 'manchester city',
  'psg': 'paris saint germain', 'paris sg': 'paris saint germain', 'paris st germain': 'paris saint germain',
  'inter': 'inter milan', 'internazionale': 'inter milan', 'ac milan': 'milan',
  'bayern munchen': 'bayern munich', 'bayern': 'bayern munich',
};
function teamKey(raw: string): string {
  // Do not discard squad/age/gender qualifiers, or match just one common word.
  const key = normalize(raw).replace(/^(?:(?:fc|cf|cd|rcd|sc|ac|ca|ud|sd) )+/, '')
    .replace(/(?: (?:fc|cf|cd|rcd|sc|ac|ca|ud|sd))+$/, '');
  return TEAM_ALIASES[key] || key;
}
const COMPETITION_ALIASES: Record<string, string> = {
  'esp 1': 'spain laliga', 'laliga': 'spain laliga', 'la liga': 'spain laliga',
  'spanish primera division': 'spain laliga', 'spain spanish primera division': 'spain laliga',
  'spain la liga': 'spain laliga', 'primera division de espana': 'spain laliga',
  'spain laliga': 'spain laliga', 'spanish primera liga': 'spain laliga',
  'spain spanish primera liga': 'spain laliga', 'primera division espana': 'spain laliga',
  'esp 2': 'spain laliga 2', 'laliga 2': 'spain laliga 2', 'la liga 2': 'spain laliga 2',
  'spanish segunda division': 'spain laliga 2', 'spain spanish segunda division': 'spain laliga 2',
  'hypermotion': 'spain laliga 2', 'laliga hypermotion': 'spain laliga 2',
  'eng 1': 'england premier league', 'english premier league': 'england premier league',
  'england english premier league': 'england premier league',
  'ita 1': 'italy serie a', 'italian serie a': 'italy serie a', 'italy italian serie a': 'italy serie a',
  'ger 1': 'germany bundesliga', 'german bundesliga': 'germany bundesliga', 'germany german bundesliga': 'germany bundesliga',
  'fra 1': 'france ligue 1', 'french ligue 1': 'france ligue 1', 'france french ligue 1': 'france ligue 1',
  'por 1': 'portugal primeira liga', 'portuguese primeira liga': 'portugal primeira liga', 'portugal portuguese primeira liga': 'portugal primeira liga',
  'uefa champions': 'uefa champions league', 'liga de campeones': 'uefa champions league',
  'uefa europa': 'uefa europa league',
};
const competitionKey = (raw: string) => {
  const key = normalize(raw);
  return COMPETITION_ALIASES[key] || key;
};
const stringField = (v: unknown) => typeof v === 'string' ? v.trim().slice(0, 200) : '';
function readFixture(value: Record<string, unknown>): FootballFixtureIdentity | undefined {
  const homeTeam = stringField(value.homeTeam), awayTeam = stringField(value.awayTeam);
  const competition = stringField(value.competition);
  return homeTeam && awayTeam && competition ? { homeTeam, awayTeam, competition } : undefined;
}
function isEligibleMatch(match: SignalMatch): boolean {
  const state = match.statusState || match.matchMeta?.statusState;
  return !!match.id && !match.is247Channel && (state ? state === 'live' : match.isLive === true) &&
    Number.isFinite(match.kickoffMs ?? match.matchMeta?.kickoffMs);
}
function signalMatches(match: SignalMatch, signal: AuthorizedSportsSignal, now: number): boolean {
  if (!isEligibleMatch(match) || signal.expiresAt <= now) return false;
  const kickoff = (match.kickoffMs ?? match.matchMeta?.kickoffMs)!;
  if (signal.matchId === match.id) return Math.abs(signal.kickoffMs - kickoff) <= 60_000;
  if (!signal.fixture || (match.sport && !['soccer', 'football'].includes(match.sport))) return false;
  if (Math.abs(signal.kickoffMs - kickoff) > 15 * 60_000) return false;
  const home = teamKey(match.homeTeam || ''), away = teamKey(match.awayTeam || '');
  const sourceHome = teamKey(signal.fixture.homeTeam), sourceAway = teamKey(signal.fixture.awayTeam);
  const competition = competitionKey(signal.fixture.competition);
  const targetCompetitions = [match.leagueName, match.leagueSlug, match.competition].filter(Boolean).map(v => competitionKey(v!));
  return !!home && !!away && home !== away && !!competition && targetCompetitions.includes(competition) &&
    ((home === sourceHome && away === sourceAway) || (home === sourceAway && away === sourceHome));
}

export function isAuthorizedRbtvTrack(track: { id?: string }): boolean {
  return String(track.id || '').startsWith('authorized-rbtv-');
}

const MAX_ENTRIES = 500;
const MAX_BODY_BYTES = 512 * 1024;
const CACHE_MS = 20_000;

/** Only an operator-configured, licensed feed is accepted. API inventory URLs are not video. */
export function parseAuthorizedSportsFeed(payload: unknown, allowedHosts: ReadonlySet<string>, now = Date.now()): AuthorizedSportsSignal[] {
  const entries = (payload as { signals?: unknown } | null)?.signals;
  if (!Array.isArray(entries)) return [];
  const result: AuthorizedSportsSignal[] = [];
  const seen = new Set<string>();
  for (const entry of entries.slice(0, MAX_ENTRIES)) {
    if (!entry || typeof entry !== 'object') continue;
    const { matchId, kickoffMs, expiresAt, streamUrl, id, label, lang, quality } = entry;
    if (typeof matchId !== 'string' || !matchId.trim() || matchId.length > 200 ||
        typeof id !== 'string' || !/^[a-zA-Z0-9_-]{1,100}$/.test(id) ||
        typeof kickoffMs !== 'number' || !Number.isFinite(kickoffMs) ||
        typeof expiresAt !== 'number' || !Number.isFinite(expiresAt) ||
        expiresAt <= now || Math.abs(kickoffMs - now) > 24 * 60 * 60 * 1000 ||
        typeof streamUrl !== 'string' || streamUrl.length > 4096) continue;
    let url: URL;
    try { url = new URL(streamUrl); } catch { continue; }
    if (url.protocol !== 'https:' || url.username || url.password || url.hash || (url.port && url.port !== '443') ||
        !allowedHosts.has(url.hostname.toLowerCase()) ||
        !/\.m3u8$/i.test(url.pathname)) continue;
    const key = matchId + '\\n' + kickoffMs + '\\n' + url.href;
    if (seen.has(key)) continue;
    seen.add(key);
    result.push({
      matchId, kickoffMs, expiresAt,
      fixture: entry.sport === 'soccer' || entry.sport === 'football' ? readFixture(entry) : undefined,
      track: {
        id: 'authorized-rbtv-' + id,
        label: 'RBTV+ · ' + (typeof label === 'string' && label.trim() ? label.trim().slice(0,80) : 'Señal'),
        lang: typeof lang === 'string' && /^[a-zA-Z]{2,3}$/.test(lang) ? lang.toUpperCase() : 'UND',
        quality: typeof quality === 'string' ? quality.slice(0,20) : undefined,
        sourceUrl: url.href,
        resolverType: 'direct_hls',
      }
    });
  }
  return result;
}

export function attachAuthorizedSportsSignals<T extends SignalMatch>(
  match: T, signals: readonly AuthorizedSportsSignal[], now = Date.now(),
): TrackRecord[] {
  const existing = (match.channels || []).filter(t => !isAuthorizedRbtvTrack(t));
  if (!isEligibleMatch(match)) return existing;
  const seen = new Set(existing.map(t => t.sourceUrl));
  const seenIds = new Set(existing.map(t => t.id));
  const preferred: TrackRecord[] = [];
  for (const signal of signals) {
    if (!signalMatches(match, signal, now) || seen.has(signal.track.sourceUrl) || seenIds.has(signal.track.id)) continue;
    seen.add(signal.track.sourceUrl);
    seenIds.add(signal.track.id);
    preferred.push(signal.track);
  }
  return [...preferred, ...existing];
}

/** Reconcile provider IDs without attaching a signal to two different fixtures. */
export function attachAuthorizedSportsSignalsToMatches<T extends SignalMatch>(
  matches: readonly T[], signals: readonly AuthorizedSportsSignal[], now = Date.now(),
): Array<T & { channels: TrackRecord[] }> {
  const assigned = new Map<string, AuthorizedSportsSignal[]>();
  for (const signal of signals) {
    const exact = matches.filter(m => m.id === signal.matchId && signalMatches(m, signal, now));
    const candidates = exact.length ? exact : matches.filter(m => signalMatches(m, signal, now));
    const ids = new Set(candidates.map(m => m.id!));
    if (ids.size !== 1) continue;
    const id = [...ids][0];
    const group = assigned.get(id) || [];
    group.push(signal);
    assigned.set(id, group);
  }
  return matches.map(m => ({ ...m, channels: attachAuthorizedSportsSignals(m, assigned.get(m.id || '') || [], now) }));
}
let snapshot: AuthorizedSportsSignal[] = [];
let lastAttempt = 0;
let configuration = '';
let flight: Promise<AuthorizedSportsSignal[]> | null = null;

async function boundedJson(response: Response): Promise<unknown> {
  const reader = response.body?.getReader();
  if (!reader) throw new Error('Empty feed');
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > MAX_BODY_BYTES) throw new Error('Feed exceeds size limit');
      chunks.push(value);
    }
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } finally { await reader.cancel().catch(() => undefined); }
}


// Reuse only the fixture metadata of the existing RBTV board when the licensed
// feed identifies events by RBTV's numeric ID rather than our ESPN/FotMob ID.
// Never resolve or obtain playback links from this metadata catalog.
async function enrichAuthorizedFixtureMetadata(signals: AuthorizedSportsSignal[]): Promise<AuthorizedSportsSignal[]> {
  const numeric = signals.some(s => !s.fixture && /^\d{1,10}$/.test(s.matchId));
  if (!numeric) return signals;
  try {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const catalog = await Promise.race([
      import('./rbtvLiveFeedService.ts').then(m => m.fetchRbtvLiveCatalog(1, 'es')),
      new Promise<null>(resolve => { timer = setTimeout(() => resolve(null), 1200); }),
    ]).finally(() => { if (timer) clearTimeout(timer); });
    if (!catalog) return signals;
    const events = new Map(catalog.matches.filter(m => m.sportType === 1 && m.phase === 'live').map(m => [String(m.matchId), m]));
    return signals.map(s => {
      if (s.fixture) return s;
      const event = events.get(s.matchId);
      if (!event || !event.homeTeam?.name || !event.awayTeam?.name ||
          !event.competitionName || Math.abs(event.kickoffMs - s.kickoffMs) > 60_000) return s;
      return { ...s, fixture: {
        homeTeam: event.homeTeam.name, awayTeam: event.awayTeam.name,
        competition: event.competitionName.includes(':') || !event.countryName
          ? event.competitionName : `${event.countryName}: ${event.competitionName}`,
      } };
    });
  } catch { return signals; }
}

export function getAuthorizedSportsSignals(): Promise<AuthorizedSportsSignal[]> {
  const endpoint = process.env.RBTV_AUTHORIZED_FEED_URL?.trim() || '';
  const hosts = (process.env.RBTV_AUTHORIZED_STREAM_HOSTS || '').split(',').map(h => h.trim().toLowerCase()).filter(Boolean);
  if (!endpoint || !hosts.length) return Promise.resolve([]);
  const token = process.env.RBTV_AUTHORIZED_FEED_TOKEN?.trim() || '';
  const key = endpoint + '|' + hosts.join(',') + '|' + token;
  if (key !== configuration) { configuration = key; snapshot = []; lastAttempt = 0; flight = null; }
  if (flight) return flight;
  if (Date.now() - lastAttempt < CACHE_MS) return Promise.resolve(snapshot.filter(s => s.expiresAt > Date.now()));
  lastAttempt = Date.now();
  const task = (async () => {
    try {
      const url = await assertSafeProxyUrl(endpoint);
      if (url.protocol !== 'https:' || url.username || url.password) return [];
      const response = await fetch(url.href, { redirect: 'error', signal: AbortSignal.timeout(2500), headers: { Accept: 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) } });
      if (!response.ok || !response.headers.get('content-type')?.toLowerCase().includes('application/json')) { await response.body?.cancel(); return []; }
      const parsed = parseAuthorizedSportsFeed(await boundedJson(response), new Set(hosts));
      // Check outbound URL safety before passing any link to the playback system.
      const safety = new Map<string, boolean>();
      const valid: AuthorizedSportsSignal[] = [];
      for (const signal of parsed) {
        const host = new URL(signal.track.sourceUrl).hostname;
        if (!safety.has(host)) {
          try { await assertSafeProxyUrl(signal.track.sourceUrl); safety.set(host, true); }
          catch { safety.set(host, false); }
        }
        if (safety.get(host)) valid.push(signal);
      }
      return enrichAuthorizedFixtureMetadata(valid);
    } catch { return []; }
  })().then(valid => {
    if (configuration === key) snapshot = valid;
    return valid;
  }).finally(() => { if (flight === task) flight = null; });
  flight = task;
  return task;
}
