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
  'tottenham hotspur': 'tottenham', 'spurs': 'tottenham', 'wolverhampton wanderers': 'wolves',
  'wolverhampton': 'wolves', 'newcastle utd': 'newcastle united', 'real madrid cf': 'real madrid',
  'oporto': 'porto', 'fc oporto': 'porto', 'futebol clube do porto': 'porto',
  'porto fc': 'porto', 'famalicao': 'famalicao', 'futebol clube de famalicao': 'famalicao',
  'sporting cp': 'sporting lisbon', 'sporting lisboa': 'sporting lisbon', 'sporting portugal': 'sporting lisbon',
  'sl benfica': 'benfica', 'sport lisboa e benfica': 'benfica',
  'nottingham forest': 'nottingham forest', 'nottm forest': 'nottingham forest',
};
function teamKey(raw: string): string {
  // Do not discard squad/age/gender qualifiers, or match just one common word.
  const normalized = normalize(raw);
  if (Object.prototype.hasOwnProperty.call(TEAM_ALIASES, normalized)) return TEAM_ALIASES[normalized];
  const key = normalized
    .replace(/^(?:(?:football club|futebol clube|club de futbol|fc|cf|cd|rcd|sc|ac|ca|ud|sd|fk|sk|nk|sl) )+/, '')
    .replace(/(?: (?:football club|futebol clube|club de futbol|fc|cf|cd|rcd|sc|ac|ca|ud|sd|fk|sk|nk|sl))+$/, '')
    .replace(/\butd\b/g, 'united');
  return Object.prototype.hasOwnProperty.call(TEAM_ALIASES, key) ? TEAM_ALIASES[key] : key;
}
const COMPETITION_ALIASES: Record<string, string> = {
  'esp 1': 'spain laliga', 'laliga': 'spain laliga', 'la liga': 'spain laliga',
  'spanish primera division': 'spain laliga', 'spain spanish primera division': 'spain laliga',
  'spain la liga': 'spain laliga', 'primera division de espana': 'spain laliga',
  'spain laliga': 'spain laliga', 'laliga ea sports': 'spain laliga', 'spain laliga ea sports': 'spain laliga', 'spanish primera liga': 'spain laliga',
  'spain spanish primera liga': 'spain laliga', 'primera division espana': 'spain laliga',
  'esp 2': 'spain laliga 2', 'laliga 2': 'spain laliga 2', 'la liga 2': 'spain laliga 2',
  'spanish segunda division': 'spain laliga 2', 'spain spanish segunda division': 'spain laliga 2',
  'hypermotion': 'spain laliga 2', 'spain laliga hypermotion': 'spain laliga 2', 'laliga hypermotion': 'spain laliga 2',
  'eng 1': 'england premier league', 'english premier league': 'england premier league',
  'england english premier league': 'england premier league', 'england premier league': 'england premier league',
  'ita 1': 'italy serie a', 'italian serie a': 'italy serie a', 'italy italian serie a': 'italy serie a',
  'ger 1': 'germany bundesliga', 'german bundesliga': 'germany bundesliga', 'germany german bundesliga': 'germany bundesliga',
  'fra 1': 'france ligue 1', 'french ligue 1': 'france ligue 1', 'france french ligue 1': 'france ligue 1',
  'por 1': 'portugal primeira liga', 'portuguese primeira liga': 'portugal primeira liga', 'portugal portuguese primeira liga': 'portugal primeira liga',
  'primeira liga': 'portugal primeira liga', 'liga portugal': 'portugal primeira liga',
  'liga portugal betclic': 'portugal primeira liga', 'portuguese liga': 'portugal primeira liga',
  'portugal liga portugal': 'portugal primeira liga', 'portugal liga portugal betclic': 'portugal primeira liga',
  'portuguese primeria liga': 'portugal primeira liga', 'portugal portuguese primeria liga': 'portugal primeira liga',
  'portuguese premier league': 'portugal primeira liga', 'portugal portuguese premier league': 'portugal primeira liga',
  'por 2': 'portugal segunda liga', 'liga portugal 2': 'portugal segunda liga',
  'portuguese segunda liga': 'portugal segunda liga', 'portugal portuguese segunda liga': 'portugal segunda liga',
  'england premier league 1': 'england premier league',
  'ita serie a': 'italy serie a', 'italy serie a': 'italy serie a',
  'germany bundesliga': 'germany bundesliga',
  'ligue 1': 'france ligue 1', 'france ligue 1': 'france ligue 1',
  'ned 1': 'netherlands eredivisie', 'eredivisie': 'netherlands eredivisie',
  'dutch eredivisie': 'netherlands eredivisie', 'netherlands dutch eredivisie': 'netherlands eredivisie',
  'bel 1': 'belgium first division a', 'belgian pro league': 'belgium first division a',
  'belgium belgian pro league': 'belgium first division a', 'belgium jupiler pro league': 'belgium first division a',
  'uefa champions': 'uefa champions league', 'champions league': 'uefa champions league', 'liga de campeones': 'uefa champions league',
  'uefa europa': 'uefa europa league', 'europa league': 'uefa europa league',
};
const competitionKey = (raw: string) => {
  const key = normalize(raw).replace(/^espana /, 'spain ').replace(/^inglaterra /, 'england ')
    .replace(/^alemania /, 'germany ').replace(/^francia /, 'france ').replace(/^italia /, 'italy ')
    .replace(/^paises bajos /, 'netherlands ').replace(/^belgica /, 'belgium ');
  return Object.prototype.hasOwnProperty.call(COMPETITION_ALIASES, key) ? COMPETITION_ALIASES[key] : key;
};

export interface FootballFixtureIdentity {
  homeTeam: string;
  awayTeam: string;
  competition: string;
}

export interface FootballFixtureTarget {
  homeTeam?: string;
  awayTeam?: string;
  leagueName?: string;
  leagueSlug?: string;
  competition?: string;
  groupTitle?: string;
  kickoffMs?: number;
  kickoffIso?: string;
}

export function fixtureKickoffMs(target: Pick<FootballFixtureTarget, 'kickoffMs' | 'kickoffIso'>): number | undefined {
  if (typeof target.kickoffMs === 'number' && Number.isFinite(target.kickoffMs) && target.kickoffMs > 0) return target.kickoffMs;
  // Only parse an ISO timestamp with an explicit UTC offset; never guess local time.
  const iso = target.kickoffIso || '';
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:?\d{2})$/i.test(iso)) return;
  const value = Date.parse(iso);
  return Number.isFinite(value) && value > 0 ? value : undefined;
}

/** Conservative cross-provider match. Never conflate different squads or leagues. */
export function matchesFootballFixtureIdentity(target: FootballFixtureTarget,
  source: FootballFixtureIdentity & { kickoffMs: number }): boolean {
  const kickoff = fixtureKickoffMs(target);
  if (kickoff === undefined || !Number.isFinite(source.kickoffMs) || source.kickoffMs <= 0 ||
      Math.abs(kickoff - source.kickoffMs) > 15 * 60_000) return false;
  const home = teamKey(target.homeTeam || ''), away = teamKey(target.awayTeam || '');
  const sourceHome = teamKey(source.homeTeam), sourceAway = teamKey(source.awayTeam);
  const competition = competitionKey(source.competition);
  const targets = [target.leagueName, target.leagueSlug, target.competition, target.groupTitle]
    .filter((v): v is string => Boolean(v)).map(competitionKey);
  return !!home && !!away && home !== away && !!competition && targets.includes(competition) &&
    ((home === sourceHome && away === sourceAway) || (home === sourceAway && away === sourceHome));
}

export function isNativeRbtvSignal(track: { id?: string }): boolean {
  return /^rbtv-live-\d+-\d+-(?:p|b\d+)$/.test(String(track.id || ''));
}

/** A channel or a stale live flag cannot start a future fixture. Never promote by time alone. */
export function scheduledFixture<T extends {
  statusState?: string; kickoffMs?: number; kickoffIso?: string;
}>(item: T, now = Date.now()): T {
  if (item.statusState !== 'live') return item;
  const raw = fixtureKickoffMs(item);
  const kickoff = raw && raw >= 1e9 && raw < 1e10 ? raw * 1000 : raw;
  if (!kickoff || kickoff <= now) return item;
  return { ...item, kickoffMs: kickoff, statusState: 'upcoming', statusLabel: 'Por empezar',
    isLive: false, homeScore: '-', awayScore: '-' };
}
