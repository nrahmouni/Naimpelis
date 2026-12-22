export interface FotmobMatchSummary {
  fotmobId: string;
  leagueId: number;
  leagueName: string;
  ccode: string;
  homeId: number;
  homeName: string;
  homeScore: string;
  homeRedCards: number;
  awayId: number;
  awayName: string;
  awayScore: string;
  awayRedCards: number;
  utcTime: string;
  kickoffTime: string;
  kickoffMs: number;
  statusState: 'live' | 'upcoming' | 'finished';
  statusLabel: string;
  homeLogo: string;
  awayLogo: string;
  regionFlagUrl: string;
}

export const FOTMOB_HEADERS = {
  'User-Agent':
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  Accept: 'application/json, text/plain, */*',
  'Accept-Language': 'es-ES,es;q=0.9,en;q=0.8',
  Referer: 'https://www.fotmob.com/',
};

const fotmobDayCache = new Map<string, { matches: FotmobMatchSummary[]; ts: number }>();

const CCODE_TO_FLAG: Record<string, string> = {
  ESP: 'es',
  ENG: 'gb-eng',
  ITA: 'it',
  GER: 'de',
  DEU: 'de',
  FRA: 'fr',
  POR: 'pt',
  NED: 'nl',
  BEL: 'be',
  TUR: 'tr',
  SCO: 'gb-sct',
  WAL: 'gb-wls',
  SUI: 'ch',
  CHE: 'ch',
  AUT: 'at',
  DEN: 'dk',
  SWE: 'se',
  NOR: 'no',
  POL: 'pl',
  GRE: 'gr',
  RUS: 'ru',
  UKR: 'ua',
  CRO: 'hr',
  CZE: 'cz',
  ROU: 'ro',
  HUN: 'hu',
  SRB: 'rs',
  IRL: 'ie',
  ARG: 'ar',
  BRA: 'br',
  COL: 'co',
  MEX: 'mx',
  USA: 'us',
  URU: 'uy',
  CHI: 'cl',
  CHL: 'cl',
  PER: 'pe',
  ECU: 'ec',
  PAR: 'py',
  VEN: 've',
  BOL: 'bo',
  CAN: 'ca',
  INT: 'eu',
  EUR: 'eu',
  SAM: 'ar',
  SAU: 'sa',
  QAT: 'qa',
  UAE: 'ae',
  MAR: 'ma',
  EGY: 'eg',
  ALG: 'dz',
  TUN: 'tn',
  JPN: 'jp',
  KOR: 'kr',
  AUS: 'au',
};

const CCODE_TO_REGION: Record<string, string> = {
  ESP: 'España',
  ENG: 'Inglaterra',
  ITA: 'Italia',
  GER: 'Alemania',
  DEU: 'Alemania',
  FRA: 'Francia',
  POR: 'Portugal',
  NED: 'Países Bajos',
  BEL: 'Bélgica',
  TUR: 'Turquía',
  SCO: 'Escocia',
  SUI: 'Suiza',
  AUT: 'Austria',
  POL: 'Polonia',
  GRE: 'Grecia',
  ARG: 'Argentina',
  BRA: 'Brasil',
  COL: 'Colombia',
  MEX: 'México',
  ECU: 'Ecuador',
  CHI: 'Chile',
  CHL: 'Chile',
  PER: 'Perú',
  URU: 'Uruguay',
  USA: 'EE. UU.',
  INT: 'Internacional',
  EUR: 'Europa',
  SAM: 'Sudamérica',
  SAU: 'Arabia Saudí',
};

const TEAM_NORMALIZE_ALIASES: Record<string, string[]> = {
  espana: ['espana', 'spain'],
  spain: ['espana', 'spain'],
  francia: ['francia', 'france'],
  france: ['francia', 'france'],
  inglaterra: ['inglaterra', 'england'],
  england: ['inglaterra', 'england'],
  alemania: ['alemania', 'germany'],
  germany: ['alemania', 'germany'],
  italia: ['italia', 'italy'],
  italy: ['italia', 'italy'],
  paises_bajos: ['paises bajos', 'holanda', 'netherlands'],
  netherlands: ['paises bajos', 'holanda', 'netherlands'],
  croacia: ['croacia', 'croatia'],
  croatia: ['croacia', 'croatia'],
  republica_checa: ['republica checa', 'chequia', 'czechia', 'czech republic'],
  czechia: ['republica checa', 'chequia', 'czechia'],
  belgica: ['belgica', 'belgium'],
  belgium: ['belgica', 'belgium'],
  suiza: ['suiza', 'switzerland'],
  switzerland: ['suiza', 'switzerland'],
  escocia: ['escocia', 'scotland'],
  scotland: ['escocia', 'scotland'],
  gales: ['gales', 'wales'],
  wales: ['gales', 'wales'],
  dinamarca: ['dinamarca', 'denmark'],
  denmark: ['dinamarca', 'denmark'],
  suecia: ['suecia', 'sweden'],
  sweden: ['suecia', 'sweden'],
  noruega: ['noruega', 'norway'],
  norway: ['noruega', 'norway'],
  polonia: ['polonia', 'poland'],
  poland: ['polonia', 'poland'],
  grecia: ['grecia', 'greece'],
  greece: ['grecia', 'greece'],
  turquia: ['turquia', 'turkey', 'turkiye'],
  turkiye: ['turquia', 'turkey', 'turkiye'],
  hungria: ['hungria', 'hungary'],
  hungary: ['hungria', 'hungary'],
  ucrania: ['ucrania', 'ukraine'],
  ukraine: ['ucrania', 'ukraine'],
  rumania: ['rumania', 'romania'],
  romania: ['rumania', 'romania'],
  eslovaquia: ['eslovaquia', 'slovakia'],
  slovakia: ['eslovaquia', 'slovakia'],
  eslovenia: ['eslovenia', 'slovenia'],
  slovenia: ['eslovenia', 'slovenia'],
  irlanda: ['irlanda', 'ireland', 'republic of ireland'],
  ireland: ['irlanda', 'ireland', 'republic of ireland'],
  irlanda_del_norte: ['irlanda del norte', 'northern ireland'],
  northern_ireland: ['irlanda del norte', 'northern ireland'],
  estados_unidos: ['estados unidos', 'usa', 'united states'],
  united_states: ['estados unidos', 'usa', 'united states'],
  brasil: ['brasil', 'brazil'],
  brazil: ['brasil', 'brazil'],
  marruecos: ['marruecos', 'morocco'],
  morocco: ['marruecos', 'morocco'],
  argelia: ['argelia', 'algeria'],
  algeria: ['argelia', 'algeria'],
  egipto: ['egipto', 'egypt'],
  egypt: ['egipto', 'egypt'],
  costa_de_marfil: ['costa de marfil', 'ivory coast', 'cote divoire'],
  sudafrica: ['sudafrica', 'south africa'],
  japon: ['japon', 'japan'],
  corea_del_sur: ['corea del sur', 'south korea'],
  atletico_madrid: ['atletico madrid', 'atletico de madrid', 'atletico'],
  athletic_club: ['athletic club', 'athletic bilbao', 'athletic'],
  real_madrid: ['real madrid', 'real madrid cf'],
  fc_barcelona: ['fc barcelona', 'barcelona', 'barca'],
  psg: ['psg', 'paris saint germain', 'paris sg', 'paris st germain'],
  inter: ['inter', 'inter milan', 'inter de milan', 'internazionale', 'fc internazionale'],
  inter_de_milan: ['inter', 'inter milan', 'inter de milan', 'internazionale', 'fc internazionale'],
  internazionale: ['inter', 'inter milan', 'inter de milan', 'internazionale', 'fc internazionale'],
  ac_milan: ['ac milan', 'milan', 'a c milan'],
  a_c_milan: ['ac milan', 'milan', 'a c milan'],
  s_s_lazio: ['lazio', 'ss lazio', 's s lazio'],
  ss_lazio: ['lazio', 'ss lazio', 's s lazio'],
  lazio: ['lazio', 'ss lazio', 's s lazio'],
  a_s_roma: ['roma', 'as roma', 'a s roma'],
  as_roma: ['roma', 'as roma', 'a s roma'],
  roma: ['roma', 'as roma', 'a s roma'],
  napoles: ['napoli', 'napoles', 'ssc napoli'],
  napoli: ['napoli', 'napoles', 'ssc napoli'],
  ssc_napoli: ['napoli', 'napoles', 'ssc napoli'],
  turin: ['torino', 'turin', 'torino fc'],
  torino: ['torino', 'turin', 'torino fc'],
  juventus: ['juventus', 'juve', 'juventus fc'],
  bayern: ['bayern', 'bayern munich', 'bayern de munich', 'bayern munchen', 'fc bayern'],
  bayern_munich: ['bayern', 'bayern munich', 'bayern de munich', 'bayern munchen', 'fc bayern'],
  bayern_de_munich: ['bayern', 'bayern munich', 'bayern de munich', 'bayern munchen', 'fc bayern'],
  bayern_munchen: ['bayern', 'bayern munich', 'bayern de munich', 'bayern munchen', 'fc bayern'],
  vienna: ['vienna', 'austria wien', 'viena', 'fkv'],
  viena: ['vienna', 'austria wien', 'viena'],
  austria_wien: ['austria wien', 'vienna', 'viena', 'austria vienna'],
  austria_vienna: ['austria wien', 'vienna', 'viena', 'austria vienna'],
  koge: ['koge', 'hb koge', 'hb koege', 'koge kvinder'],
  hb_koge: ['hb koge', 'koge', 'hb koege', 'koge kvinder'],
  paris_fc: ['paris fc', 'pfc'],
  lyon: ['lyon', 'olympique lyonnais', 'olympique de lyon', 'ol lyon'],
  olympique_de_lyon: ['lyon', 'olympique lyonnais', 'olympique de lyon', 'ol lyon'],
  marseille: ['marseille', 'marsella', 'olympique marseille', 'olympique de marsella'],
  marsella: ['marseille', 'marsella', 'olympique marseille', 'olympique de marsella'],
  olympique_de_marsella: ['marseille', 'marsella', 'olympique marseille', 'olympique de marsella'],
  servette: ['servette', 'servette chenois'],
  celta: ['celta', 'celta de vigo', 'celta vigo'],
  celta_vigo: ['celta', 'celta de vigo', 'celta vigo'],
  osasuna: ['osasuna', 'ca osasuna'],
  betis: ['betis', 'real betis', 'real betis balompie'],
  real_betis: ['betis', 'real betis', 'real betis balompie'],
  real_betis_balompie: ['betis', 'real betis', 'real betis balompie'],
  sevilla: ['sevilla', 'sevilla fc'],
  valencia: ['valencia', 'valencia cf'],
  espanyol: ['espanyol', 'rcd espanyol'],
  mallorca: ['mallorca', 'rcd mallorca'],
  man_utd: ['manchester united', 'manchester utd', 'man utd', 'man united'],
  man_united: ['manchester united', 'manchester utd', 'man utd', 'man united'],
  manchester_utd: ['manchester united', 'manchester utd', 'man utd', 'man united'],
  manchester_united: ['manchester united', 'manchester utd', 'man utd', 'man united'],
  man_city: ['manchester city', 'man city'],
  manchester_city: ['manchester city', 'man city'],
  spurs: ['tottenham', 'tottenham hotspur', 'spurs'],
  tottenham: ['tottenham', 'tottenham hotspur', 'spurs'],
  tottenham_hotspur: ['tottenham', 'tottenham hotspur', 'spurs'],
  nottm_forest: ['nottingham forest', 'nottm forest', 'forest'],
  nottingham_forest: ['nottingham forest', 'nottm forest'],
  wolves: ['wolverhampton', 'wolverhampton wanderers', 'wolves'],
  wolverhampton: ['wolverhampton', 'wolverhampton wanderers', 'wolves'],
  wolverhampton_wanderers: ['wolverhampton', 'wolverhampton wanderers', 'wolves'],
  brighton: ['brighton', 'brighton and hove albion', 'brighton hove'],
  newcastle: ['newcastle', 'newcastle united', 'newcastle utd'],
  newcastle_united: ['newcastle', 'newcastle united', 'newcastle utd'],
  west_ham: ['west ham', 'west ham united'],
  aston_villa: ['aston villa'],
  crystal_palace: ['crystal palace'],
  leeds: ['leeds', 'leeds united'],
  r_sociedad: ['real sociedad', 'r sociedad'],
  real_sociedad: ['real sociedad', 'r sociedad'],
  r_oviedo: ['real oviedo', 'oviedo'],
  real_oviedo: ['real oviedo', 'oviedo'],
  deportivo: ['deportivo', 'deportivo la coruna', 'deportivo a coruna'],
  alaves: ['alaves', 'deportivo alaves'],
  deportivo_alaves: ['alaves', 'deportivo alaves'],
  atletico: ['atletico madrid', 'atletico de madrid', 'atletico', 'at madrid'],
  atl_madrid: ['atletico madrid', 'atletico de madrid', 'atletico'],
  atletico_de_madrid: ['atletico madrid', 'atletico de madrid', 'atletico'],
  athletic: ['athletic club', 'athletic bilbao', 'athletic de bilbao', 'athletic'],
  ath_bilbao: ['athletic club', 'athletic bilbao', 'athletic de bilbao', 'athletic'],
  athletic_bilbao: ['athletic club', 'athletic bilbao', 'athletic de bilbao', 'athletic'],
  athletic_de_bilbao: ['athletic club', 'athletic bilbao', 'athletic de bilbao', 'athletic'],
  rayo: ['rayo vallecano', 'rayo'],
  rayo_vallecano: ['rayo vallecano', 'rayo'],
  paris_saint_germain: ['psg', 'paris saint germain', 'paris sg', 'paris st germain'],
  inter_milan: ['inter', 'inter milan', 'inter de milan', 'internazionale', 'fc internazionale'],
  milan: ['ac milan', 'milan', 'a c milan'],
  frankfurt: ['eintracht frankfurt', 'frankfurt'],
  eintracht_frankfurt: ['eintracht frankfurt', 'frankfurt'],
  stuttgart: ['vfb stuttgart', 'stuttgart'],
  vfb_stuttgart: ['vfb stuttgart', 'stuttgart'],
  dortmund: ['dortmund', 'borussia dortmund', 'bvb'],
  borussia_dortmund: ['dortmund', 'borussia dortmund', 'bvb'],
  leverkusen: ['leverkusen', 'bayer leverkusen', 'bayer 04 leverkusen'],
  bayer_leverkusen: ['leverkusen', 'bayer leverkusen', 'bayer 04 leverkusen'],
  bayer_04_leverkusen: ['leverkusen', 'bayer leverkusen', 'bayer 04 leverkusen'],
  sporting: ['sporting cp', 'sporting lisbon', 'sporting de lisboa', 'sporting lisboa', 'sporting'],
  sporting_cp: ['sporting cp', 'sporting lisbon', 'sporting de lisboa', 'sporting lisboa', 'sporting'],
  sporting_de_lisboa: ['sporting cp', 'sporting lisbon', 'sporting de lisboa', 'sporting lisboa', 'sporting'],
  sporting_lisboa: ['sporting cp', 'sporting lisbon', 'sporting de lisboa', 'sporting lisboa', 'sporting'],
  oporto: ['porto', 'fc porto', 'oporto'],
  fc_porto: ['porto', 'fc porto', 'oporto'],
  porto: ['porto', 'fc porto', 'oporto'],
  estoril_praia: ['estoril', 'estoril praia'],
  estoril: ['estoril', 'estoril praia'],
  estrella_roja: ['crvena zvezda', 'red star belgrade', 'estrella roja'],
  america_de_cali: ['america de cali', 'america cali', 'cd america'],
  america_cali: ['america de cali', 'america cali', 'cd america'],
  millonarios: ['millonarios', 'millonarios fc'],
  atletico_nacional: ['atletico nacional', 'atl nacional'],
  atl_nacional: ['atletico nacional', 'atl nacional'],
  santa_fe: ['santa fe', 'independiente santa fe', 'ind santa fe'],
  independiente_medellin: ['independiente medellin', 'ind medellin', 'medellin'],
  ind_medellin: ['independiente medellin', 'ind medellin', 'medellin'],
  junior: ['junior', 'atletico junior', 'junior de barranquilla'],
};

const STOPWORDS = new Set([
  'fc',
  'cf',
  'cd',
  'ud',
  'sd',
  'rc',
  'ca',
  'sc',
  'ac',
  'club',
  'real',
  'atletico',
  'deportivo',
  'united',
  'city',
  'sporting',
  'madrid',
  'manchester',
  'paris',
  'milan',
  'inter',
  'athletic',
  'san',
  'de',
  'la',
  'el',
  'del',
  'los',
  'las',
  'les',
  'the',
  'w',
  'women',
  'fem',
  'femenino',
  'femenina',
  'feminines',
  'kvinder',
  'damen',
  'frauen',
  'damer',
]);

export function normalizeFootballToken(raw: string): string {
  return String(raw || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function escapeFotmobRe(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function hasFotmobWholePhrase(hay: string, phrase: string): boolean {
  if (!phrase) return false;
  return new RegExp(`(?:^|\\s)${escapeFotmobRe(phrase)}(?:$|\\s)`).test(hay);
}

const YOUTH_AGE_GROUP_RE =
  /\b(u1[6-9]|u2[0-3]|sub\s*1[6-9]|sub\s*2[0-3]|youth|juvenil|primavera|academy)\b/;

const RESERVE_SQUAD_RE =
  /(?:^|\s)(?:castilla|atletic|madrileno|reserves?|jong|ii|iii)(?:$|\s)|\s[bc]$/;

const WOMEN_COMPETITION_OR_TEAM_RE =
  /\b(wchampions|women|woman|womens|femenin[oa]?|femeni|feminines|kvinder|damen|frauen|damer|liga\s*f|wsl|nwsl|w)\b/;

export function isYouthOrReserveFootballText(raw: string): boolean {
  const norm = normalizeFootballToken(raw);
  if (!norm) return false;
  return YOUTH_AGE_GROUP_RE.test(norm) || RESERVE_SQUAD_RE.test(norm);
}

export function isWomenFootballText(raw: string): boolean {
  const norm = normalizeFootballToken(raw);
  if (!norm) return false;
  return WOMEN_COMPETITION_OR_TEAM_RE.test(norm);
}

/**
 * Ensures two fixtures belong to compatible football categories (e.g. never cross-match
 * UEFA Youth League U19 or Women's fixtures onto a senior men's Champions League fixture).
 */
export function areFootballFixtureCategoriesCompatible(
  targetContext: string,
  candidateContext: string
): boolean {
  const targetYouth = isYouthOrReserveFootballText(targetContext);
  const candidateYouth = isYouthOrReserveFootballText(candidateContext);
  if (targetYouth !== candidateYouth) return false;

  const targetWomen = isWomenFootballText(targetContext);
  const candidateWomen = isWomenFootballText(candidateContext);
  if (targetWomen !== candidateWomen) {
    // Allow matching only if target is explicitly women's and candidate lacks gender tag
    // (some feeds omit "(W)" on women's league fixtures), NEVER allow a women's candidate
    // to overwrite a non-women's (senior men's) fixture.
    if (!targetWomen && candidateWomen) return false;
  }

  return true;
}

function hasFotmobClubConflict(a: string, b: string): boolean {
  const aYouthMatch = a.match(YOUTH_AGE_GROUP_RE);
  const bYouthMatch = b.match(YOUTH_AGE_GROUP_RE);
  if (Boolean(aYouthMatch) !== Boolean(bYouthMatch)) return true;
  if (aYouthMatch && bYouthMatch) {
    const aAge = aYouthMatch[1].replace(/\s+/g, '');
    const bAge = bYouthMatch[1].replace(/\s+/g, '');
    if (aAge !== bAge) return true;
  }

  const aReserve = RESERVE_SQUAD_RE.test(a);
  const bReserve = RESERVE_SQUAD_RE.test(b);
  if (aReserve !== bReserve) return true;

  const aRealMadrid = /\breal madrid\b/.test(a);
  const bRealMadrid = /\breal madrid\b/.test(b);
  const aAtleti = /\b(?:atletico(?: de)? madrid|atl madrid|at madrid|atleti)\b/.test(a);
  const bAtleti = /\b(?:atletico(?: de)? madrid|atl madrid|at madrid|atleti)\b/.test(b);
  if ((aRealMadrid && bAtleti && !bRealMadrid) || (bRealMadrid && aAtleti && !aRealMadrid)) return true;

  const aManUtd = /\b(?:manchester united|manchester utd|man utd)\b/.test(a);
  const bManUtd = /\b(?:manchester united|manchester utd|man utd)\b/.test(b);
  const aManCity = /\b(?:manchester city|man city)\b/.test(a);
  const bManCity = /\b(?:manchester city|man city)\b/.test(b);
  if ((aManUtd && bManCity) || (bManUtd && aManCity)) return true;

  const aInter = /\b(?:inter(?: de)? milan|internazionale)\b|^inter$/.test(a);
  const bInter = /\b(?:inter(?: de)? milan|internazionale)\b|^inter$/.test(b);
  const aMilan = /\b(?:ac|a c) milan\b|^milan$/.test(a);
  const bMilan = /\b(?:ac|a c) milan\b|^milan$/.test(b);
  if ((aInter && bMilan) || (bInter && aMilan)) return true;

  const aPsg = /\b(?:psg|paris saint germain|paris st germain|paris sg)\b/.test(a);
  const bPsg = /\b(?:psg|paris saint germain|paris st germain|paris sg)\b/.test(b);
  const aParisFc = /\bparis fc\b|\bpfc\b/.test(a);
  const bParisFc = /\bparis fc\b|\bpfc\b/.test(b);
  if ((aPsg && bParisFc) || (bPsg && aParisFc)) return true;

  const aAtletico = /\b(?:atletico(?: de)? madrid|atl madrid|at madrid|atleti)\b|^atletico$/.test(a);
  const bAtletico = /\b(?:atletico(?: de)? madrid|atl madrid|at madrid|atleti)\b|^atletico$/.test(b);
  const aAthletic = /\b(?:athletic club|athletic bilbao|ath bilbao)\b|^athletic$/.test(a);
  const bAthletic = /\b(?:athletic club|athletic bilbao|ath bilbao)\b|^athletic$/.test(b);
  if ((aAtletico && bAthletic) || (bAtletico && aAthletic)) return true;

  return false;
}

export function doFootballTeamNamesMatch(aRaw: string, bRaw: string): boolean {
  const a = normalizeFootballToken(aRaw);
  const b = normalizeFootballToken(bRaw);
  if (!a || !b) return false;
  if (hasFotmobClubConflict(a, b)) return false;
  if (a === b) return true;

  if (
    (hasFotmobWholePhrase(a, b) || hasFotmobWholePhrase(b, a)) &&
    !STOPWORDS.has(a) &&
    !STOPWORDS.has(b) &&
    Math.min(a.length, b.length) >= 4
  ) {
    return true;
  }

  const aUnderscore = a.replace(/\s+/g, '_');
  const bUnderscore = b.replace(/\s+/g, '_');
  const aAliases = TEAM_NORMALIZE_ALIASES[aUnderscore] || [a];
  const bAliases = TEAM_NORMALIZE_ALIASES[bUnderscore] || [b];
  for (const al of aAliases) {
    for (const bl of bAliases) {
      if (al === bl) return true;
      if (
        (hasFotmobWholePhrase(al, bl) || hasFotmobWholePhrase(bl, al)) &&
        !STOPWORDS.has(al) &&
        !STOPWORDS.has(bl) &&
        Math.min(al.length, bl.length) >= 4
      ) {
        return true;
      }
    }
  }

  const aTokens = a.split(' ').filter((w) => w.length >= 4 && !STOPWORDS.has(w));
  const bTokens = b.split(' ').filter((w) => w.length >= 4 && !STOPWORDS.has(w));
  return aTokens.some((tok) => bTokens.includes(tok));
}

export function getMadridDateKey(dayOffset = 0): string {
  const d = new Date();
  d.setDate(d.getDate() + dayOffset);
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Madrid' })
    .format(d)
    .replace(/-/g, '');
}

let fotmobAuthBlockedUntil = 0;

export function isFotmobAuthBlocked(): boolean {
  return Date.now() < fotmobAuthBlockedUntil;
}

export function markFotmobAuthBlocked(durationMs = 10 * 60 * 1000): void {
  fotmobAuthBlockedUntil = Math.max(fotmobAuthBlockedUntil, Date.now() + durationMs);
}

export async function fetchFotmobDayIndex(dateKeyInput?: string): Promise<FotmobMatchSummary[]> {
  const madridToday = getMadridDateKey(0);
  const dateKey =
    dateKeyInput && /^\d{8}$/.test(dateKeyInput) ? dateKeyInput : madridToday;
  const isToday = dateKey === madridToday;
  const ttlMs = isToday ? 20 * 1000 : 5 * 60 * 1000;

  const cached = fotmobDayCache.get(dateKey);
  if (cached && Date.now() - cached.ts < ttlMs) {
    return cached.matches;
  }
  if (isFotmobAuthBlocked()) {
    return cached?.matches || [];
  }

  try {
    const res = await fetch(`https://www.fotmob.com/api/data/matches?date=${dateKey}`, {
      headers: FOTMOB_HEADERS,
      signal: AbortSignal.timeout(4000),
    });
    if (res.status === 401 || res.status === 403) {
      markFotmobAuthBlocked();
      return cached?.matches || [];
    }
    if (!res.ok) return cached?.matches || [];
    const data = (await res.json()) as { leagues?: any[] };
    const leagues = Array.isArray(data?.leagues) ? data.leagues : [];

    const madridTimeFmt = new Intl.DateTimeFormat('es-ES', {
      timeZone: 'Europe/Madrid',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    });

    const out: FotmobMatchSummary[] = [];
    for (const lg of leagues) {
      const leagueId = Number(lg?.primaryId || lg?.id || 0);
      const leagueName = String(lg?.name || 'Fútbol').trim();
      const ccode = String(lg?.ccode || 'INT').toUpperCase();
      const flagIso = CCODE_TO_FLAG[ccode] || 'eu';
      const regionFlagUrl = `https://flagcdn.com/w40/${flagIso}.png`;

      const rawMatches = Array.isArray(lg?.matches) ? lg.matches : [];
      for (const m of rawMatches) {
        const fotmobId = String(m?.id || '').trim();
        if (!fotmobId) continue;

        const homeId = Number(m?.home?.id || 0);
        const awayId = Number(m?.away?.id || 0);
        const homeName = String(m?.home?.name || 'Local').trim();
        const awayName = String(m?.away?.name || 'Visitante').trim();

        const st = m?.status || {};
        const started = Boolean(st.started);
        const finished = Boolean(st.finished);
        const cancelled = Boolean(st.cancelled);
        const statusState: 'live' | 'upcoming' | 'finished' =
          finished || cancelled ? 'finished' : started ? 'live' : 'upcoming';

        const utcStr = String(st.utcTime || '');
        const kickoffDate = utcStr ? new Date(utcStr) : new Date(Number(m?.timeTS || Date.now()));
        const kickoffTime = Number.isNaN(kickoffDate.getTime())
          ? '20:45'
          : madridTimeFmt.format(kickoffDate);

        let statusLabel = '';
        if (statusState === 'live') {
          const raw = String(st?.liveTime?.short || st?.reason?.short || 'EN VIVO').trim();
          if (/^(ht|half-time|half time|half_time|descanso)$/i.test(raw)) {
            statusLabel = 'Descanso';
          } else {
            statusLabel = raw;
          }
        } else if (statusState === 'finished') {
          const raw = String(st?.reason?.short || 'FT').trim();
          if (cancelled || /^can(cel.*)?$/i.test(raw)) {
            statusLabel = 'Cancelado';
          } else if (/^(ppd|pst|postponed)$/i.test(raw)) {
            statusLabel = 'Aplazado';
          } else if (/^(susp|suspended|abd|abandoned)$/i.test(raw)) {
            statusLabel = 'Suspendido';
          } else if (/pen/i.test(raw)) {
            statusLabel = 'Penaltis';
          } else if (/aet/i.test(raw)) {
            statusLabel = 'Prórroga';
          } else {
            statusLabel = /^(ft|full-time|full time|finished)$/i.test(raw) ? 'Final' : raw;
          }
        } else {
          statusLabel = 'Por empezar';
        }

        const homeScore =
          statusState === 'upcoming' ? '-' : String(m?.home?.score ?? '0');
        const awayScore =
          statusState === 'upcoming' ? '-' : String(m?.away?.score ?? '0');

        out.push({
          fotmobId,
          leagueId,
          leagueName,
          ccode,
          homeId,
          homeName,
          homeScore,
          homeRedCards: Number(m?.home?.redCards || 0),
          awayId,
          awayName,
          awayScore,
          awayRedCards: Number(m?.away?.redCards || 0),
          utcTime: utcStr,
          kickoffTime,
          kickoffMs: Number.isNaN(kickoffDate.getTime()) ? Date.now() : kickoffDate.getTime(),
          statusState,
          statusLabel,
          homeLogo: homeId
            ? `https://images.fotmob.com/image_resources/logo/teamlogo/${homeId}_small.png`
            : '',
          awayLogo: awayId
            ? `https://images.fotmob.com/image_resources/logo/teamlogo/${awayId}_small.png`
            : '',
          regionFlagUrl,
        });
      }
    }

    fotmobDayCache.set(dateKey, { matches: out, ts: Date.now() });
    return out;
  } catch {
    return cached?.matches || [];
  }
}

export function getRegionLabelFromCcode(ccode: string): string {
  return CCODE_TO_REGION[ccode.toUpperCase()] || 'Internacional';
}

export async function findMatchingFotmobFixture(params: {
  homeTeam?: string;
  awayTeam?: string;
  dateKey?: string;
  kickoffMs?: number;
  competitionContext?: string;
}): Promise<FotmobMatchSummary | null> {
  const { homeTeam, awayTeam, dateKey, kickoffMs, competitionContext } = params;
  if (!homeTeam || !awayTeam) return null;

  const targetContext = `${competitionContext || ''} ${homeTeam} ${awayTeam}`;
  const targetKickoffMs = Number(kickoffMs || 0);
  const maxDriftMs = 2.5 * 60 * 60 * 1000;

  const isCompatible = (m: FotmobMatchSummary) => {
    const candidateContext = `${m.leagueName || ''} ${m.homeName} ${m.awayName}`;
    if (!areFootballFixtureCategoriesCompatible(targetContext, candidateContext)) {
      return false;
    }
    if (targetKickoffMs > 0 && m.kickoffMs > 0 && Math.abs(targetKickoffMs - m.kickoffMs) > maxDriftMs) {
      return false;
    }
    return true;
  };

  const candidateDates = Array.from(
    new Set(
      [dateKey, getMadridDateKey(0), getMadridDateKey(-1), getMadridDateKey(1)].filter(
        Boolean
      ) as string[]
    )
  );

  for (const dk of candidateDates) {
    const matches = await fetchFotmobDayIndex(dk);
    const direct = matches.find(
      (m) =>
        isCompatible(m) &&
        doFootballTeamNamesMatch(homeTeam, m.homeName) &&
        doFootballTeamNamesMatch(awayTeam, m.awayName)
    );
    if (direct) return direct;

    const swapped = matches.find(
      (m) =>
        isCompatible(m) &&
        doFootballTeamNamesMatch(homeTeam, m.awayName) &&
        doFootballTeamNamesMatch(awayTeam, m.homeName)
    );
    if (swapped) return swapped;
  }
  return null;
}
