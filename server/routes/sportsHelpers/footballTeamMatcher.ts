import { type TrackRecord } from '../../extractors/httpHelpers.ts';
import { findEpgVerifiedBroadcastersForFixture } from '../../services/epgService.ts';
import type { VerifiedMatchTvSchedule } from '../../services/tvScheduleVerifier.ts';
import { findWarmAsianBroadcasterTracks } from '../../services/providers/asianSportsBroadcasters.ts';
import {
  findWarmMatchEventTracks,
  findWarmSportsChannelTracks,
  inferProviderQualityMeta,
} from '../../services/providers/xtreamMultiProviderService.ts';
import {
  getCuratedRbtvChannels,
  isDisallowedRbtvTrack,
} from '../../services/rbtv/rbtvLiveCurator.ts';
import { findFutbolVivoTracksForFixture } from '../../services/futbolVivoService.ts';
import type { SoccerLeagueFeedDef } from './sportsChannels247.ts';

const COUNTRY_NAME_TO_ISO2: Record<string, string> = {
  espana: 'es', spain: 'es', francia: 'fr', france: 'fr', italia: 'it', italy: 'it',
  alemania: 'de', germany: 'de', inglaterra: 'gb-eng', england: 'gb-eng', escocia: 'gb-sct',
  gales: 'gb-wls', portugal: 'pt', croacia: 'hr', croatia: 'hr', republica_checa: 'cz',
  chequia: 'cz', czechia: 'cz', montenegro: 'me', letonia: 'lv', latvia: 'lv', albania: 'al',
  finlandia: 'fi', finland: 'fi', san_marino: 'sm', bielorrusia: 'by', belarus: 'by',
  paises_bajos: 'nl', holanda: 'nl', belgica: 'be', suiza: 'ch', austria: 'at', dinamarca: 'dk',
  suecia: 'se', noruega: 'no', polonia: 'pl', turquia: 'tr', grecia: 'gr', serbia: 'rs',
  rumania: 'ro', ucrania: 'ua', hungria: 'hu', irlanda: 'ie', islandia: 'is', eslovaquia: 'sk',
  eslovenia: 'si', georgia: 'ge', armenia: 'am', chipre: 'cy', rusia: 'ru', brasil: 'br',
  argentina: 'ar', uruguay: 'uy', colombia: 'co', chile: 'cl', paraguay: 'py', peru: 'pe',
  ecuador: 'ec', venezuela: 've', bolivia: 'bo', mexico: 'mx', estados_unidos: 'us', canada: 'ca',
  japon: 'jp', marruecos: 'ma', nigeria: 'ng', senegal: 'sn', egipto: 'eg', camerun: 'cm',
  ghana: 'gh', argelia: 'dz', tunez: 'tn',
};

export function normalizeTeamToken(raw: string): string {
  const withoutStage = String(raw || '')
    .split(/\s*\|\s*/)[0]
    .replace(/\b(?:octavos|cuartos|semifinal(?:es)?|final(?:es)?|quarterfinal(?:s)?|round\s+of\s+\d+)\b.*$/i, '')
    .trim();
  return withoutStage
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
}

export function resolveTeamBadgeUrl(teamObj: any, isInternational: boolean): string | undefined {
  const directLogo = String(teamObj?.logo || teamObj?.logos?.[0]?.href || '').trim();
  if (directLogo.startsWith('http')) {
    return directLogo;
  }
  if (isInternational) {
    const slug = normalizeTeamToken(teamObj?.displayName || teamObj?.shortDisplayName || '');
    const iso = COUNTRY_NAME_TO_ISO2[slug];
    if (iso) return `https://flagcdn.com/w40/${iso}.png`;
  }
  return undefined;
}

const BILINGUAL_TEAM_ALIASES: Record<string, string[]> = {
  espana: ['espana', 'spain'],
  francia: ['francia', 'france'],
  italia: ['italia', 'italy'],
  inglaterra: ['inglaterra', 'england'],
  alemania: ['alemania', 'germany'],
  paises_bajos: ['paises bajos', 'holanda', 'netherlands'],
  escocia: ['escocia', 'scotland'],
  gales: ['gales', 'wales'],
  suiza: ['suiza', 'switzerland'],
  suecia: ['suecia', 'sweden'],
  dinamarca: ['dinamarca', 'denmark'],
  noruega: ['noruega', 'norway'],
  polonia: ['polonia', 'poland'],
  turquia: ['turquia', 'turkey', 'turkiye'],
  grecia: ['grecia', 'greece'],
  hungria: ['hungria', 'hungary'],
  belgica: ['belgica', 'belgium'],
  croacia: ['croacia', 'croatia'],
  republica_checa: ['republica checa', 'chequia', 'czech', 'czechia'],
  letonia: ['letonia', 'latvia'],
  finlandia: ['finlandia', 'finland'],
  bielorrusia: ['bielorrusia', 'belarus'],
  eslovaquia: ['eslovaquia', 'slovakia'],
  eslovenia: ['eslovenia', 'slovenia'],
  islandia: ['islandia', 'iceland'],
  irlanda: ['irlanda', 'ireland'],
  ucrania: ['ucrania', 'ukraine'],
  rumania: ['rumania', 'romania'],
  rusia: ['rusia', 'russia'],
  chipre: ['chipre', 'cyprus'],
  estados_unidos: ['estados unidos', 'usa', 'united states'],
  brasil: ['brasil', 'brazil'],
  marruecos: ['marruecos', 'morocco'],
  argelia: ['argelia', 'algeria'],
  egipto: ['egipto', 'egypt'],
  tunez: ['tunez', 'tunisia'],
  camerun: ['camerun', 'cameroon'],
  costa_de_marfil: ['costa de marfil', 'ivory coast', 'cote divoire'],
  sudafrica: ['sudafrica', 'south africa'],
  japon: ['japon', 'japan'],
  corea_del_sur: ['corea del sur', 'south korea', 'korea'],
  vienna: ['vienna', 'austria wien', 'viena', 'fkv'],
  viena: ['vienna', 'austria wien', 'viena'],
  austria_wien: ['austria wien', 'vienna', 'viena', 'austria vienna'],
  austria_vienna: ['austria wien', 'vienna', 'viena', 'austria vienna'],
  koge: ['koge', 'hb koge', 'hb koege', 'koge kvinder'],
  hb_koge: ['hb koge', 'koge', 'hb koege', 'koge kvinder'],
  paris_fc: ['paris fc', 'paris', 'pfc'],
  lyon: ['lyon', 'olympique lyonnais', 'ol lyon'],
  servette: ['servette', 'servette chenois'],
  bayern: ['bayern', 'bayern munich', 'bayern munchen'],
  bayern_munich: ['bayern', 'bayern munich', 'bayern munchen'],
  bayern_munchen: ['bayern', 'bayern munich', 'bayern munchen'],
  celta: ['celta', 'celta de vigo', 'celta vigo'],
  celta_vigo: ['celta', 'celta de vigo', 'celta vigo'],
  osasuna: ['osasuna', 'ca osasuna'],
  betis: ['betis', 'real betis'],
  sevilla: ['sevilla', 'sevilla fc'],
  valencia: ['valencia', 'valencia cf'],
  espanyol: ['espanyol', 'rcd espanyol'],
  mallorca: ['mallorca', 'rcd mallorca'],
  man_utd: ['manchester united', 'manchester utd', 'man utd'],
  manchester_utd: ['manchester united', 'manchester utd', 'man utd'],
  manchester_united: ['manchester united', 'manchester utd', 'man utd'],
  man_city: ['manchester city', 'man city'],
  manchester_city: ['manchester city', 'man city'],
  spurs: ['tottenham', 'tottenham hotspur', 'spurs'],
  tottenham: ['tottenham', 'tottenham hotspur', 'spurs'],
  tottenham_hotspur: ['tottenham', 'tottenham hotspur', 'spurs'],
  nottm_forest: ['nottingham forest', 'nottm forest', 'forest'],
  nottingham_forest: ['nottingham forest', 'nottm forest', 'forest'],
  wolves: ['wolverhampton', 'wolverhampton wanderers', 'wolves'],
  wolverhampton: ['wolverhampton', 'wolverhampton wanderers', 'wolves'],
  wolverhampton_wanderers: ['wolverhampton', 'wolverhampton wanderers', 'wolves'],
  brighton: ['brighton', 'brighton and hove albion', 'brighton hove'],
  newcastle: ['newcastle', 'newcastle united', 'newcastle utd'],
  newcastle_united: ['newcastle', 'newcastle united', 'newcastle utd'],
  west_ham: ['west ham', 'west ham united'],
  aston_villa: ['aston villa', 'villa'],
  crystal_palace: ['crystal palace', 'palace'],
  hull: ['hull city', 'hull'],
  hull_city: ['hull city', 'hull'],
  leeds: ['leeds', 'leeds united'],
  barcelona: ['barcelona', 'fc barcelona', 'fc barcelone', 'barcelone', 'barca'],
  fc_barcelona: ['barcelona', 'fc barcelona', 'fc barcelone', 'barcelone', 'barca'],
  fc_barcelone: ['barcelona', 'fc barcelona', 'fc barcelone', 'barcelone', 'barca'],
  barcelone: ['barcelona', 'fc barcelona', 'fc barcelone', 'barcelone', 'barca'],
  r_sociedad: ['real sociedad', 'r sociedad'],
  real_sociedad: ['real sociedad', 'r sociedad'],
  r_oviedo: ['real oviedo', 'oviedo'],
  real_oviedo: ['real oviedo', 'oviedo'],
  deportivo: ['deportivo', 'deportivo la coruna', 'deportivo a coruna'],
  alaves: ['alaves', 'deportivo alaves'],
  deportivo_alaves: ['alaves', 'deportivo alaves'],
  atletico: ['atletico madrid', 'atletico de madrid', 'atletico', 'at madrid'],
  atl_madrid: ['atletico madrid', 'atletico de madrid', 'atletico'],
  atletico_madrid: ['atletico madrid', 'atletico de madrid', 'atletico'],
  athletic: ['athletic club', 'athletic bilbao', 'athletic'],
  athletic_club: ['athletic club', 'athletic bilbao', 'athletic'],
  ath_bilbao: ['athletic club', 'athletic bilbao', 'athletic'],
  rayo: ['rayo vallecano', 'rayo'],
  rayo_vallecano: ['rayo vallecano', 'rayo'],
  psg: ['paris saint germain', 'paris st germain', 'psg'],
  paris_saint_germain: ['paris saint germain', 'paris st germain', 'psg'],
  inter: ['inter', 'inter milan', 'internazionale'],
  inter_milan: ['inter', 'inter milan', 'internazionale'],
  milan: ['milan', 'ac milan'],
  ac_milan: ['milan', 'ac milan'],
  frankfurt: ['eintracht frankfurt', 'frankfurt'],
  eintracht_frankfurt: ['eintracht frankfurt', 'frankfurt'],
  stuttgart: ['vfb stuttgart', 'stuttgart'],
  vfb_stuttgart: ['vfb stuttgart', 'stuttgart'],
  sporting: ['sporting cp', 'sporting lisbon', 'sporting'],
  sporting_cp: ['sporting cp', 'sporting lisbon', 'sporting'],
  america_de_cali: ['america de cali', 'america cali', 'cd america'],
  america_cali: ['america de cali', 'america cali', 'cd america'],
  millonarios: ['millonarios', 'millonarios fc'],
};

const GENERIC_TEAM_STOPWORDS = new Set([
  'fc', 'cf', 'sc', 'ac', 'cd', 'ud', 'sd', 'ca', 'rc', 'rcd', 'club', 'real', 'united', 'city',
  'sporting', 'atletico', 'deportivo', 'nacional', 'union', 'america', 'racing', 'independiente',
  'republica', 'san', 'santa', 'st', 'al', 'de', 'del', 'la', 'el', 'los', 'las', 'les', 'the',
  'madrid', 'manchester', 'paris', 'milan', 'inter', 'athletic', 'barca',
  'women', 'w', 'femenino', 'femenina', 'fem', 'feminines', 'kvinder', 'damen', 'frauen', 'damer',
  'u21', 'u20', 'u19', 'u17',
  'final', 'finals', 'semifinal', 'semifinals', 'quarterfinal', 'quarterfinals', 'octavos', 'cuartos',
  'round', 'ronda', 'matchday', 'jornada', 'cup', 'copa', 'world', 'mundial', 'league', 'liga',
  'group', 'grupo', 'playoff', 'playoffs', 'davis', 'open',
]);

function escapeRegExpTeam(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function hasWholeWordOrPhrase(spaceText: string, phrase: string): boolean {
  const clean = String(phrase || '').trim();
  if (!clean) return false;
  return new RegExp(`(?:^|\\s)${escapeRegExpTeam(clean)}(?:$|\\s)`).test(spaceText);
}

function hasAmbiguousClubConflict(boardSpace: string, candSpace: string): boolean {
  const bIsRealMadrid = /\breal madrid\b/.test(boardSpace);
  const cIsRealMadrid = /\breal madrid\b/.test(candSpace);
  const bIsAtleti = /\b(?:atletico(?: de)? madrid|atl madrid|at madrid|atleti)\b/.test(boardSpace);
  const cIsAtleti = /\b(?:atletico(?: de)? madrid|atl madrid|at madrid|atleti)\b/.test(candSpace);
  if ((bIsRealMadrid && cIsAtleti && !cIsRealMadrid) || (cIsRealMadrid && bIsAtleti && !bIsRealMadrid)) {
    return true;
  }

  const bIsManUtd = /\b(?:manchester united|manchester utd|man utd)\b/.test(boardSpace);
  const cIsManUtd = /\b(?:manchester united|manchester utd|man utd)\b/.test(candSpace);
  const bIsManCity = /\b(?:manchester city|man city)\b/.test(boardSpace);
  const cIsManCity = /\b(?:manchester city|man city)\b/.test(candSpace);
  if ((bIsManUtd && cIsManCity) || (cIsManUtd && bIsManCity)) return true;

  const bIsInter = /\b(?:inter milan|internazionale)\b|^inter$/.test(boardSpace);
  const cIsInter = /\b(?:inter milan|internazionale)\b|^inter$/.test(candSpace);
  const bIsAcMilan = /\bac milan\b|^milan$/.test(boardSpace);
  const cIsAcMilan = /\bac milan\b|^milan$/.test(candSpace);
  if ((bIsInter && cIsAcMilan) || (cIsInter && bIsAcMilan)) return true;

  const bIsPsg = /\b(?:psg|paris saint germain|paris st germain|paris sg)\b/.test(boardSpace);
  const cIsPsg = /\b(?:psg|paris saint germain|paris st germain|paris sg)\b/.test(candSpace);
  const bIsParisFc = /\bparis fc\b|\bpfc\b/.test(boardSpace);
  const cIsParisFc = /\bparis fc\b|\bpfc\b/.test(candSpace);
  if ((bIsPsg && cIsParisFc) || (cIsPsg && bIsParisFc)) return true;

  const bIsVillarreal = /\bvillarreal\b/.test(boardSpace);
  const cIsVillarreal = /\bvillarreal\b/.test(candSpace);
  const bIsVilla = /\b(?:aston )?villa\b/.test(boardSpace);
  const cIsVilla = /\b(?:aston )?villa\b/.test(candSpace);
  if ((bIsVillarreal && cIsVilla && !cIsVillarreal) || (cIsVillarreal && bIsVilla && !bIsVillarreal)) {
    return true;
  }

  const bIsWomen = /\b(?:women|femenino|femenina|femeni|fem|kvinder|damen|frauen|damer)\b/.test(boardSpace);
  const cIsWomen = /\b(?:women|femenino|femenina|femeni|fem|kvinder|damen|frauen|damer)\b/.test(candSpace);
  if (bIsWomen !== cIsWomen && (cIsWomen || bIsWomen)) {
    // Only treat as conflict when one is explicitly flagged as a women's squad vs men's squad
    if (/\b(?:barcelona|real madrid|atletico|arsenal|chelsea|bayern|lyon|psg|manchester|juventus|roma|milan)\b/.test(boardSpace)) {
      return true;
    }
  }

  return false;
}

export function doesSingleTeamMatchCandidate(
  boardTeamRaw: string,
  candidateSideRaw: string
): boolean {
  const boardSlug = normalizeTeamToken(boardTeamRaw);
  const candSlug = normalizeTeamToken(candidateSideRaw);
  const candSpace = candSlug.replace(/_/g, ' ');
  const boardSpace = boardSlug.replace(/_/g, ' ');
  if (!boardSpace || !candSpace) return false;
  if (hasAmbiguousClubConflict(boardSpace, candSpace)) return false;

  if (
    candSpace === boardSpace ||
    hasWholeWordOrPhrase(candSpace, boardSpace) ||
    hasWholeWordOrPhrase(boardSpace, candSpace)
  ) {
    if (GENERIC_TEAM_STOPWORDS.has(candSpace) || GENERIC_TEAM_STOPWORDS.has(boardSpace)) {
      return candSpace === boardSpace;
    }
    return true;
  }

  const boardAliases = BILINGUAL_TEAM_ALIASES[boardSlug];
  if (
    boardAliases &&
    boardAliases.some(
      (al) =>
        candSpace === al ||
        hasWholeWordOrPhrase(candSpace, al) ||
        hasWholeWordOrPhrase(al, candSpace)
    )
  ) {
    return true;
  }
  const candAliases = BILINGUAL_TEAM_ALIASES[candSlug];
  if (
    candAliases &&
    candAliases.some(
      (al) =>
        boardSpace === al ||
        hasWholeWordOrPhrase(boardSpace, al) ||
        hasWholeWordOrPhrase(al, boardSpace)
    )
  ) {
    return true;
  }

  const distinctiveTokens = boardSpace
    .split(' ')
    .filter((w) => w.length >= 4 && !GENERIC_TEAM_STOPWORDS.has(w));
  if (distinctiveTokens.length === 0) return false;
  return distinctiveTokens.some((tok) => {
    const aliasList = BILINGUAL_TEAM_ALIASES[tok] || [tok];
    return aliasList.some((al) => hasWholeWordOrPhrase(candSpace, al));
  });
}

export function doesScrapedEventMatchFixture(
  homeTeam: string,
  awayTeam: string,
  scrapedEvent: { title?: string; homeTeam?: string; awayTeam?: string }
): boolean {
  if (scrapedEvent.homeTeam && scrapedEvent.awayTeam) {
    return (
      (doesSingleTeamMatchCandidate(homeTeam, scrapedEvent.homeTeam) &&
        doesSingleTeamMatchCandidate(awayTeam, scrapedEvent.awayTeam)) ||
      (doesSingleTeamMatchCandidate(homeTeam, scrapedEvent.awayTeam) &&
        doesSingleTeamMatchCandidate(awayTeam, scrapedEvent.homeTeam))
    );
  }

  const rawTitle = String(scrapedEvent.title || '');
  const parts = rawTitle.split(/\s+(?:vs\.?|v\.?|-|contra)\s+/i);
  if (parts.length >= 2) {
    const sideA = parts[0].trim();
    const sideB = parts.slice(1).join(' ').trim();
    return (
      (doesSingleTeamMatchCandidate(homeTeam, sideA) &&
        doesSingleTeamMatchCandidate(awayTeam, sideB)) ||
      (doesSingleTeamMatchCandidate(homeTeam, sideB) &&
        doesSingleTeamMatchCandidate(awayTeam, sideA))
    );
  }
  return false;
}

export type PreferredSportsTrackLang = 'ES' | 'EN' | 'ZH';

export function resolvePreferredSportsTrackLang(appLang?: string): PreferredSportsTrackLang {
  const clean = String(appLang || 'es').toLowerCase().trim();
  if (clean === 'en' || clean.startsWith('en-')) return 'EN';
  if (clean === 'zh' || clean.startsWith('zh-')) return 'ZH';
  return 'ES'; // es, ca, rif -> Spanish broadcasters recommended
}

const NON_FIRST_TEAM_TOKEN_RE =
  /(^|_)(b|c|w|ii|iii|u17|u19|u20|u21|u23|sub_?\d+|castilla|barca_atletic|atletic|madrileno|juvenil|femenino|femenina|femeni|women|woman|sc|guayaquil|ecuador|san_luis|mineiro|nacional|paranaense|tucuman|futsal|baloncesto|basketball)($|_)/;

export function isSpainNationalTeam(homeTeam: string, awayTeam: string): boolean {
  const h = normalizeTeamToken(homeTeam);
  const a = normalizeTeamToken(awayTeam);
  const checkSide = (tok: string) =>
    Boolean(tok) &&
    !NON_FIRST_TEAM_TOKEN_RE.test(tok) &&
    !tok.includes('espanyol') &&
    /(^|_)(espana|spain|seleccion_espanola|seleccion_de_espana|la_roja)($|_)/.test(tok);
  return checkSide(h) || checkSide(a);
}

export function isFeaturedSpanishClubMatch(
  homeTeam: string,
  awayTeam: string,
  leagueSlugOrName?: string
): boolean {
  const compTok = normalizeTeamToken(leagueSlugOrName || '');
  if (
    compTok &&
    /(ecu_|conmebol_|liga_pro|copa_ecuador|barcelona_sc|guayaquil|femenin|women|u17|u19|u20|u21|u23|juvenil|futsal|basketball|baloncesto|euroliga|acb)/.test(
      compTok
    )
  ) {
    return false;
  }

  const checkFeaturedSide = (rawTeam: string): boolean => {
    const tok = normalizeTeamToken(rawTeam);
    if (!tok || NON_FIRST_TEAM_TOKEN_RE.test(tok)) return false;
    if (tok.includes('espanyol') || tok.includes('athletic')) return false;
    return (
      /^(fc_)?barcelona$/.test(tok) ||
      /^(fc_)?barca$/.test(tok) ||
      /^real_madrid(_cf)?$/.test(tok) ||
      /^(club_)?atletico(_de)?_madrid$|^atl_madrid$/.test(tok) ||
      /(^|_)(espana|spain|seleccion_espanola|seleccion_de_espana|la_roja)($|_)/.test(tok)
    );
  };

  return checkFeaturedSide(homeTeam) || checkFeaturedSide(awayTeam);
}

export function sortTracksWithDaznPriority<
  T extends {
    id?: string;
    label?: string;
    lang?: string;
    resolverType?: string;
    quality?: string;
    sourceUrl?: string;
    resolvedStreamUrl?: string;
  }
>(
  tracks: T[],
  leagueSlug?: string,
  preferredLang: PreferredSportsTrackLang = 'ES'
): T[] {
  const slugLower = String(leagueSlug || '').toLowerCase();
  const isLaLiga = slugLower === 'esp.1';
  const isPremier = slugLower === 'eng.1';

  const sorted = tracks
    .map((tr, idx) => {
      const idLow = String(tr.id || '').toLowerCase();
      const lbl = String(tr.label || '').toLowerCase();
      const srcLow = String(tr.resolvedStreamUrl || tr.sourceUrl || '').toLowerCase();
      const trLang = String(tr.lang || '').toUpperCase();
      const isHk =
        trLang === 'HK' ||
        /\b(?:now\s*tv|now\s*sports|now\s*player|bein.*hk|hong\s*kong|tvb|viutv|rthk|hoy)\b|香港|翡翠|明珠|粵語|廣東話/.test(
          lbl
        );
      const isTw =
        trLang === 'TW' ||
        /\b(?:elta|hami\s*video|dazn.*taiwan|taiwan|taiw[aá]n|eleven.*tw|videoland|mod)\b|愛爾達|緯來|博斯|繁體|台灣|臺灣/.test(
          lbl
        );
      const isZh =
        trLang === 'ZH' ||
        /中文|汉语|国语|cctv|风云|广东|btv|央视|东方|湖南|浙江|江苏|咪咕|migu|五星|体育|gdty|fyzq|tjtv/.test(
          lbl
        );
      const isEn =
        trLang === 'EN' ||
        /\(uk\)|\buk\b|sky sports|talksport|cbs sports|fifa\+|eurosport.*uk/i.test(lbl);
      const isDaznLaLiga = /\bdazn\b.*la\s*liga/.test(lbl);
      const isDazn = /\bdazn\b/.test(lbl);
      const isMovistar = /\bmovistar\b|\bm\+|\bla\s*liga\s*(?:tv|fhd|hd|1|2)\b/i.test(lbl);
      const isRtve = /\bla 1\b|\bteledeporte\b|\brtve\b/.test(lbl);
      const isEs =
        trLang === 'ES' ||
        trLang === 'CAT' ||
        (!trLang && !isZh && !isEn && !isHk && !isTw);
      const isEpgVerifiedTrack = idLow.includes('-epg-') || lbl.includes('oficial · guía tv');
      const isRbtvBackup = idLow.includes('-rbtv-') || lbl.startsWith('rbtv+');
      const isScrapedUnverified = /-live-\d+$/.test(idLow) || idLow.startsWith('sxhd-');
      const isDirectNative = tr.resolverType === 'tdt_hls' || tr.resolverType === 'direct_hls';
      const isWarmProviderServer =
        idLow.startsWith('xt-') ||
        idLow.includes('-xt-') ||
        srcLow.startsWith('/api/providers/live/') ||
        srcLow.startsWith('/api/iptv/live/');
      const isOfficialTdt =
        isDirectNative &&
        /(?:rtvelivestream\.rtve\.es|3catdirectes\.cat|eitb\.eus|rmtv\.akamaized\.net)/i.test(srcLow);
      const isScraperHost =
        /(?:footunder\.online|streamxhd\.sbs|streamxhd1\.com|tilinhd|rojadirecta)/i.test(srcLow) ||
        tr.resolverType === 'sports_channel';
      const rawTitlePart = lbl.split(' · ')[0] || lbl;
      const qualityLower = String(tr.quality || '').toLowerCase();
      const mseRiskPenalty =
        isWarmProviderServer &&
        (/\b(?:hevc|h\.?265|x265|raw)\b/i.test(lbl) ||
          /^(?:4k|2160p?|uhd)\b/i.test(qualityLower) ||
          /(?:\b4k\b|\buhd\b|\b2160p?\b|\|4k\|)/i.test(rawTitlePart))
          ? 1
          : 0;
      const qualityScore = inferProviderQualityMeta(String(tr.quality || tr.label || '')).score;

      const isMovistarChampions =
        /(?:m\+|movistar)\s*(?:liga\s*de\s*campeones|lcampeons|campeones)|\bliga\s*de\s*campeones\b|\blcampeons\b/i.test(
          lbl
        );
      const isMovistarPlus = /\b(?:movistar\s*plus\+?|m\+\s*plus|m\+\s*2\s*plus)\b/i.test(lbl);
      const isChampionsOrEuropa = slugLower.includes('champions') || slugLower.includes('europa');

      let tier = 6;
      if (preferredLang === 'EN') {
        const isSkyPl = /sky sports premier league/.test(lbl);
        const isSky = /sky sports/.test(lbl);
        if (isEn) {
          if (isPremier && isSkyPl) tier = 0;
          else if (isSky) tier = 1;
          else tier = 2;
        } else if (isEs) {
          tier = 3;
        } else if (isHk || isTw) {
          tier = 4;
        } else {
          tier = 5;
        }
      } else if (preferredLang === 'ZH') {
        if (isZh) {
          tier = /cctv|风云/.test(lbl) ? 0 : 1;
        } else if (isHk || isTw) {
          tier = 2;
        } else if (isEs) {
          tier = 3;
        } else if (isEn) {
          tier = 4;
        } else {
          tier = 5;
        }
      } else {
        // Preferred ES (used for es, ca, rif)
        if (isChampionsOrEuropa) {
          tier = isMovistarChampions
            ? 0
            : isMovistarPlus
              ? 1
              : isMovistar
                ? 2
                : isDazn
                  ? 3
                  : isRtve
                    ? 4
                    : isEs
                      ? 5
                      : isEn
                        ? 6
                        : 7;
        } else if (isLaLiga) {
          tier = isDaznLaLiga ? 0 : isDazn ? 1 : isMovistar ? 2 : isEs ? 3 : isEn ? 4 : isHk || isTw ? 5 : 6;
        } else if (slugLower.startsWith('uefa.nations') || slugLower.startsWith('fifa.') || slugLower.startsWith('uefa.euro')) {
          tier = isRtve ? 0 : isDazn ? 1 : isMovistar ? 2 : isEs ? 3 : isEn ? 4 : isHk || isTw ? 5 : 6;
        } else {
          tier = isDazn ? 0 : isMovistar ? 1 : isRtve ? 2 : isEs ? 3 : isEn ? 4 : isHk || isTw ? 5 : 6;
        }
      }

      // Keep primary preferred-language tracks strictly ahead of secondary languages
      const langBucket =
        preferredLang === 'EN'
          ? isEn
            ? 0
            : isEs
              ? 1
              : 2
          : preferredLang === 'ZH'
            ? isZh
              ? 0
              : isHk || isTw
                ? 1
                : isEs
                  ? 2
                  : 3
            : isEs
              ? 0
              : isEn
                ? 1
                : 2;

      // RBTV+ always stays below primary confirmed broadcasters as an optional backup server
      if (isRbtvBackup) {
        if (preferredLang === 'EN') {
          tier = Math.max(tier, isEn ? 2 : 3);
        } else {
          tier = Math.max(tier, isEn ? 4 : 3);
        }
      }

      // Real warm IPTV servers & Official TDT streams ALWAYS outrank third-party HTML scrapers
      const sourceTrustRank = isRbtvBackup
        ? 4
        : isOfficialTdt || isWarmProviderServer
          ? 0
          : isDirectNative && !isScraperHost
            ? 1
            : isEpgVerifiedTrack || isScraperHost
              ? isScrapedUnverified
                ? 3
                : 2
              : isScrapedUnverified
                ? 3
                : 1;

      const isPrimaryMovistarLaLigaVod4k =
        /\/api\/providers\/live\/vod-4k\/397519(?:\.m3u8)?$/i.test(srcLow) ||
        idLow.includes('mlaliga-vod4k') ||
        /m\+\s*laliga\s*fhd\s*·\s*vod\s*4k/i.test(lbl);

      return {
        tr,
        langBucket,
        tier,
        sourceTrustRank,
        mseRiskPenalty,
        rbtvPenalty: isRbtvBackup ? 1 : 0,
        mplusLaLigaVod4kRank: isPrimaryMovistarLaLigaVod4k ? 0 : 1,
        directBonus: isDirectNative ? 0 : 1,
        qualityScore,
        idx,
      };
    })
    .sort(
      (a, b) =>
        a.rbtvPenalty - b.rbtvPenalty ||
        a.langBucket - b.langBucket ||
        a.sourceTrustRank - b.sourceTrustRank ||
        a.mseRiskPenalty - b.mseRiskPenalty ||
        a.tier - b.tier ||
        a.mplusLaLigaVod4kRank - b.mplusLaLigaVod4kRank ||
        a.directBonus - b.directBonus ||
        b.qualityScore - a.qualityScore ||
        a.idx - b.idx
    );

  // Interleave IPTV server providers round-robin within identical priority buckets
  // so 5 streams from a single server never crowd out alternative working servers.
  const interleaved: typeof sorted = [];
  let cursor = 0;
  while (cursor < sorted.length) {
    const head = sorted[cursor];
    let end = cursor + 1;
    while (
      end < sorted.length &&
      sorted[end].rbtvPenalty === head.rbtvPenalty &&
      sorted[end].langBucket === head.langBucket &&
      sorted[end].sourceTrustRank === head.sourceTrustRank &&
      sorted[end].mseRiskPenalty === head.mseRiskPenalty &&
      sorted[end].tier === head.tier
    ) {
      end += 1;
    }
    if (end - cursor > 2 && head.sourceTrustRank === 0) {
      const bucket = sorted.slice(cursor, end);
      const queues = new Map<string, typeof bucket>();
      const queueOrder: string[] = [];
      bucket.forEach((entry, k) => {
        const src = String(entry.tr.resolvedStreamUrl || entry.tr.sourceUrl || '');
        const provMatch = src.match(/^\/api\/providers\/live\/([^/]+)\//);
        const provKey = provMatch ? decodeURIComponent(provMatch[1]).toLowerCase() : `other-${k}`;
        let list = queues.get(provKey);
        if (!list) {
          list = [];
          queues.set(provKey, list);
          queueOrder.push(provKey);
        }
        list.push(entry);
      });
      if (queueOrder.length > 1) {
        let addedAny = true;
        while (addedAny) {
          addedAny = false;
          for (const pk of queueOrder) {
            const list = queues.get(pk)!;
            const nextItem = list.shift();
            if (nextItem) {
              interleaved.push(nextItem);
              addedAny = true;
            }
          }
        }
      } else {
        interleaved.push(...bucket);
      }
    } else {
      for (let i = cursor; i < end; i++) {
        interleaved.push(sorted[i]);
      }
    }
    cursor = end;
  }

  return interleaved.map((x) => x.tr);
}

export interface VerifiedSpanishBroadcasterBadge {
  name: string;
  brand: 'movistar' | 'dazn' | 'dazn_mplus' | 'rtve';
  badgeColor: string;
}

export interface VerifiedTvGuideSummary {
  checked: boolean;
  es?: string[];
  en?: string[];
  zh?: string[];
  hk?: string[];
  tw?: string[];
}

function cleanDisplayBroadcasterNames(rawNames: string[], maxItems = 2): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const raw of rawNames) {
    let cleaned = String(raw || '')
      .replace(/\s*\(Oficial\s*·\s*Guía\s*TV\)/gi, '')
      .replace(/\bLaLiga TV Bar\b/gi, '')
      .replace(/\bM\+\s*LALIGA HDR\b/gi, 'M+ LaLiga')
      .replace(/\bM\+\s*LALIGA\b/gi, 'M+ LaLiga')
      .replace(/\bM\+\s*#Vamos Bar\b/gi, '')
      .replace(/\bOrange Fútbol \d+\b/gi, '')
      .replace(/\bReplay(?:\s+YouTube)?\b/gi, '')
      .replace(/\bSky Sports\+ app\b/gi, '')
      .replace(/\bNOW\b/gi, '')
      .replace(/\bSky Sports Main Event UHD\b/gi, '')
      .replace(/\bSky Sports UHD \d+\b/gi, '')
      .replace(/\bPremier Sports Player\b/gi, 'Premier Sports')
      .replace(/\s*1080p|\s*720p|\s*HD/gi, '')
      .replace(/\s*\(UK\)/gi, '')
      .trim();
    if (!cleaned) continue;
    // Skip bare generic "DAZN" when "DAZN LaLiga" or "DAZN 1" is already in the list
    if (/^dazn$/i.test(cleaned) && rawNames.some((n) => /dazn\s*(laliga|\d)/i.test(n))) {
      continue;
    }
    const normKey = cleaned.toLowerCase();
    if (seen.has(normKey)) continue;
    seen.add(normKey);
    out.push(cleaned);
    if (out.length >= maxItems) break;
  }
  return out;
}

export function resolveVerifiedSpanishBroadcasterBadge(
  verifiedSchedule?: VerifiedMatchTvSchedule | null
): VerifiedSpanishBroadcasterBadge | null {
  if (!verifiedSchedule) return null;
  const rawEs = [
    ...verifiedSchedule.esBroadcasterNames,
    ...verifiedSchedule.epgMatches.filter((e) => e.lang === 'ES').map((e) => e.channelLabel),
  ];
  if (rawEs.length === 0) return null;

  const joined = rawEs.join(' | ').toLowerCase();
  const hasDazn = /\bdazn\b/i.test(joined);
  const hasMovistar = /\b(movistar|m\+\s*laliga|m\+\s*liga|m\+\s*vamos|hypermotion)\b/i.test(joined);
  const hasRtve = /\b(la 1|teledeporte|rtve|esport3|cuatro|telecinco|la 2)\b/i.test(joined);

  const displayNames = cleanDisplayBroadcasterNames(rawEs, 2);
  if (displayNames.length === 0) return null;

  if (hasRtve && !hasDazn && !hasMovistar) {
    return { name: displayNames.join(' · '), brand: 'rtve', badgeColor: '#38BDF8' };
  }
  if (hasDazn && hasMovistar) {
    return { name: displayNames.join(' · '), brand: 'dazn_mplus', badgeColor: '#F59E0B' };
  }
  if (hasDazn) {
    return { name: displayNames.join(' · '), brand: 'dazn', badgeColor: '#F59E0B' };
  }
  if (hasMovistar) {
    return { name: displayNames.join(' · '), brand: 'movistar', badgeColor: '#00A9E0' };
  }
  return { name: displayNames.join(' · '), brand: 'movistar', badgeColor: '#94A3B8' };
}

export function buildVerifiedTvGuideSummary(
  verifiedSchedule?: VerifiedMatchTvSchedule | null
): VerifiedTvGuideSummary {
  if (!verifiedSchedule) return { checked: false };
  const es = cleanDisplayBroadcasterNames(
    [
      ...verifiedSchedule.esBroadcasterNames,
      ...verifiedSchedule.epgMatches.filter((e) => e.lang === 'ES').map((e) => e.channelLabel),
    ],
    3
  );
  const en = cleanDisplayBroadcasterNames(
    [
      ...verifiedSchedule.enBroadcasterNames,
      ...verifiedSchedule.epgMatches.filter((e) => e.lang === 'EN').map((e) => e.channelLabel),
    ],
    3
  );
  const zh = cleanDisplayBroadcasterNames(verifiedSchedule.zhBroadcasterNames, 3);
  const hk = cleanDisplayBroadcasterNames(verifiedSchedule.hkBroadcasterNames || [], 4);
  const tw = cleanDisplayBroadcasterNames(verifiedSchedule.twBroadcasterNames || [], 4);
  return {
    checked: verifiedSchedule.checked,
    ...(es.length > 0 ? { es } : {}),
    ...(en.length > 0 ? { en } : {}),
    ...(zh.length > 0 ? { zh } : {}),
    ...(hk.length > 0 ? { hk } : {}),
    ...(tw.length > 0 ? { tw } : {}),
  };
}

export function resolveMatchSpanishBroadcaster(
  leagueSlug: string,
  groupTitle?: string,
  verifiedSchedule?: VerifiedMatchTvSchedule | null
): VerifiedSpanishBroadcasterBadge | null {
  if (verifiedSchedule) {
    return resolveVerifiedSpanishBroadcasterBadge(verifiedSchedule);
  }
  const slug = String(leagueSlug || '').toLowerCase();
  const title = String(groupTitle || '').toLowerCase();
  if (slug.includes('wchampions') || slug.includes('femenin') || title.includes('women')) {
    return null;
  }
  return null;
}

export function sanitizeScrapedChannelLabel(rawLabel?: string, idx = 1): string {
  const lbl = String(rawLabel || '').trim();
  if (
    !lbl ||
    /^(disney\s*\+?|star\s*\+?|vix\s*\+?|paramount\s*\+?|hbo\s*max|peacock|flow|directv\s*go)$/i.test(lbl)
  ) {
    return `Señal Directo ${idx} (HD)`;
  }
  return lbl
    .replace(/\b(disney\s*\+|star\s*\+|vix\s*\+|paramount\s*\+|peacock)\b/gi, 'Directo')
    .replace(/\s+/g, ' ')
    .trim();
}

function mapConfirmedSpanishBroadcasterToTracks(
  matchId: string,
  broadcasterName: string,
  pushTrack: (tr: TrackRecord) => void,
  allowServerFallback = false
): void {
  const b = broadcasterName.toLowerCase();

  if (allowServerFallback && /\bdazn\s*laliga\b/.test(b)) {
    pushTrack({
      id: `${matchId}-es-daznll-vod4k`,
      label: 'DAZN LaLiga FHD · VOD 4K',
      lang: 'ES',
      quality: '1080p',
      sourceUrl: '/api/providers/live/vod-4k/397509.m3u8',
      resolverType: 'tdt_hls',
    });
    pushTrack({
      id: `${matchId}-es-daznll-sharkpro`,
      label: 'DAZN LaLiga / DAZN 1 FHD · Shark Pro',
      lang: 'ES',
      quality: '1080p',
      sourceUrl: '/api/providers/live/shark-pro/729724.m3u8',
      resolverType: 'tdt_hls',
    });
    pushTrack({
      id: `${matchId}-es-daznll-octopus`,
      label: 'DAZN LaLiga FHD · Octopus TV',
      lang: 'ES',
      quality: '1080p',
      sourceUrl: '/api/providers/live/octopus-tv/729724.m3u8',
      resolverType: 'tdt_hls',
    });
    return;
  }

  if (allowServerFallback && /m\+\s*laliga|movistar\s*laliga/.test(b) && !/(?:m\+\s*laliga|movistar\s*laliga)\s*(?:[2-9]|1\d)\b/.test(b)) {
    pushTrack({
      id: `${matchId}-es-mlaliga-vod4k`,
      label: 'M+ LaLiga FHD · VOD 4K',
      lang: 'ES',
      quality: '1080p',
      sourceUrl: '/api/providers/live/vod-4k/397519.m3u8',
      resolverType: 'tdt_hls',
    });
    pushTrack({
      id: `${matchId}-es-mlaliga-octopus`,
      label: 'M+ LaLiga FHD · Octopus TV',
      lang: 'ES',
      quality: '1080p',
      sourceUrl: '/api/providers/live/octopus-tv/729724.m3u8',
      resolverType: 'tdt_hls',
    });
    return;
  }

  if (allowServerFallback && /movistar\s*plus\+|m\+\s*plus|^movistar\+$/.test(b)) {
    pushTrack({
      id: `${matchId}-es-mplus`,
      label: 'Movistar Plus+ FHD · Shark Pro',
      lang: 'ES',
      quality: '1080p',
      sourceUrl: '/api/providers/live/shark-pro/742765.m3u8',
      resolverType: 'tdt_hls',
    });
    pushTrack({
      id: `${matchId}-es-mplus-bk`,
      label: 'Movistar Plus+ HD · Octopus TV',
      lang: 'ES',
      quality: '1080p',
      sourceUrl: '/api/providers/live/octopus-tv/742765.m3u8',
      resolverType: 'tdt_hls',
    });
    return;
  }

  if (allowServerFallback && /\bdazn\s*1\b/.test(b)) {
    pushTrack({
      id: `${matchId}-es-dazn1-vod4k`,
      label: 'DAZN 1 FHD · VOD 4K',
      lang: 'ES',
      quality: '1080p',
      sourceUrl: '/api/providers/live/vod-4k/397509.m3u8',
      resolverType: 'tdt_hls',
    });
    pushTrack({
      id: `${matchId}-es-dazn1-sharkpro`,
      label: 'DAZN 1 FHD · Shark Pro',
      lang: 'ES',
      quality: '1080p',
      sourceUrl: '/api/providers/live/shark-pro/729724.m3u8',
      resolverType: 'tdt_hls',
    });
    pushTrack({
      id: `${matchId}-es-dazn1-octopus`,
      label: 'DAZN 1 FHD · Octopus TV',
      lang: 'ES',
      quality: '1080p',
      sourceUrl: '/api/providers/live/octopus-tv/729724.m3u8',
      resolverType: 'tdt_hls',
    });
    return;
  }
  if (allowServerFallback && /\bdazn\s*2\b/.test(b)) {
    pushTrack({
      id: `${matchId}-es-dazn2`,
      label: 'DAZN 2 FHD · Shark Pro',
      lang: 'ES',
      quality: '1080p',
      sourceUrl: '/api/providers/live/shark-pro/742788.m3u8',
      resolverType: 'tdt_hls',
    });
    pushTrack({
      id: `${matchId}-es-dazn2-oct`,
      label: 'DAZN 2 FHD · Octopus TV',
      lang: 'ES',
      quality: '1080p',
      sourceUrl: '/api/providers/live/octopus-tv/742788.m3u8',
      resolverType: 'tdt_hls',
    });
    return;
  }
  if (allowServerFallback && /\bdazn\s*3\b/.test(b)) {
    pushTrack({
      id: `${matchId}-es-dazn3-vod4k`,
      label: 'DAZN 3 FHD · VOD 4K',
      lang: 'ES',
      quality: '1080p',
      sourceUrl: '/api/providers/live/vod-4k/397509.m3u8',
      resolverType: 'tdt_hls',
    });
    pushTrack({
      id: `${matchId}-es-dazn3`,
      label: 'DAZN 3 FHD · Shark Pro',
      lang: 'ES',
      quality: '1080p',
      sourceUrl: '/api/providers/live/shark-pro/742787.m3u8',
      resolverType: 'tdt_hls',
    });
    return;
  }
  if (allowServerFallback && /\bdazn\s*4\b/.test(b)) {
    pushTrack({
      id: `${matchId}-es-dazn4-vod4k`,
      label: 'DAZN 4 FHD · VOD 4K',
      lang: 'ES',
      quality: '1080p',
      sourceUrl: '/api/providers/live/vod-4k/397509.m3u8',
      resolverType: 'tdt_hls',
    });
    pushTrack({
      id: `${matchId}-es-dazn4`,
      label: 'DAZN 4 FHD · Shark Pro',
      lang: 'ES',
      quality: '1080p',
      sourceUrl: '/api/providers/live/shark-pro/742788.m3u8',
      resolverType: 'tdt_hls',
    });
    return;
  }

  if (
    allowServerFallback &&
    /m\+\s*liga\s*de\s*campeones|movistar.*campeones|m\+\s*campeones/.test(b) &&
    !/(?:liga\s*de\s*campeones|campeones)\s*(?:[2-9]|1\d)\b/.test(b)
  ) {
    pushTrack({
      id: `${matchId}-es-mucl-vod4k`,
      label: 'M+ Liga de Campeones HD · VOD 4K',
      lang: 'ES',
      quality: '1080p',
      sourceUrl: '/api/providers/live/vod-4k/397489.m3u8',
      resolverType: 'tdt_hls',
    });
    pushTrack({
      id: `${matchId}-es-mucl-sharkpro`,
      label: 'M+ Liga de Campeones FHD · Shark Pro',
      lang: 'ES',
      quality: '1080p',
      sourceUrl: '/api/providers/live/shark-pro/742765.m3u8',
      resolverType: 'tdt_hls',
    });
    pushTrack({
      id: `${matchId}-es-mucl-octopus`,
      label: 'M+ Liga de Campeones FHD · Octopus TV',
      lang: 'ES',
      quality: '1080p',
      sourceUrl: '/api/providers/live/octopus-tv/742765.m3u8',
      resolverType: 'tdt_hls',
    });
    return;
  }

  if (allowServerFallback && /vamos/.test(b) && !/bar/.test(b)) {
    pushTrack({
      id: `${matchId}-es-vamos`,
      label: 'Movistar Vamos FHD · Shark Pro',
      lang: 'ES',
      quality: '1080p',
      sourceUrl: '/api/providers/live/shark-pro/742687.m3u8',
      resolverType: 'tdt_hls',
    });
    pushTrack({
      id: `${matchId}-es-vamos-oct`,
      label: 'Movistar Vamos FHD · Octopus TV',
      lang: 'ES',
      quality: '1080p',
      sourceUrl: '/api/providers/live/octopus-tv/742687.m3u8',
      resolverType: 'tdt_hls',
    });
    return;
  }

  if (allowServerFallback && /hypermotion/.test(b)) {
    pushTrack({
      id: `${matchId}-es-mhyper`,
      label: 'LaLiga TV Hypermotion FHD · VOD 4K',
      lang: 'ES',
      quality: '1080p',
      sourceUrl: '/api/providers/live/vod-4k/397468.m3u8',
      resolverType: 'tdt_hls',
    });
    pushTrack({
      id: `${matchId}-es-mhyper2`,
      label: 'LaLiga Hypermotion HD · Shark Pro',
      lang: 'ES',
      quality: '1080p',
      sourceUrl: '/api/providers/live/shark-pro/729724.m3u8',
      resolverType: 'tdt_hls',
    });
    return;
  }

  if (/\bla\s*1\b|rtve\s*1|tve\s*1/.test(b)) {
    pushTrack({
      id: `${matchId}-es-la1`,
      label: 'La 1 RTVE 1080p (Oficial)',
      lang: 'ES',
      quality: '1080p',
      sourceUrl: 'https://rtvelivestream.rtve.es/rtvesec/la1/la1_main.m3u8',
      resolverType: 'tdt_hls',
    });
    return;
  }

  if (/teledeporte|\btdp\b/.test(b)) {
    pushTrack({
      id: `${matchId}-es-tdp`,
      label: 'Teledeporte RTVE HD (Oficial)',
      lang: 'ES',
      quality: '1080p',
      sourceUrl: 'https://rtvelivestream.rtve.es/rtvesec/tdp/tdp_main.m3u8',
      resolverType: 'tdt_hls',
    });
    return;
  }

  if (/esport\s*3/.test(b)) {
    pushTrack({
      id: `${matchId}-es-esport3`,
      label: 'Esport3 HD (Catalunya)',
      lang: 'ES',
      quality: '1080p',
      sourceUrl: 'https://directes-tv-int.3catdirectes.cat/live-origin/esport3-hls/master.m3u8',
      resolverType: 'tdt_hls',
    });
    return;
  }

  if (/real\s*madrid\s*tv/.test(b)) {
    pushTrack({
      id: `${matchId}-es-rmtv`,
      label: 'Real Madrid TV HD',
      lang: 'ES',
      quality: '1080p',
      sourceUrl: 'https://rmtv.akamaized.net/hls/live/2043153/rmtv-es-web/master.m3u8',
      resolverType: 'tdt_hls',
    });
  }
}

function mapConfirmedEnglishBroadcasterToTracks(
  matchId: string,
  broadcasterName: string,
  pushTrack: (tr: TrackRecord) => void,
  allowServerFallback = false
): void {
  const b = broadcasterName.toLowerCase();

  if (allowServerFallback && /sky sports|tnt sports/.test(b) && !/tnt\s*sports\s*(?:[2-9]|1\d)\b/.test(b)) {
    const isSkyPremier = /sky\s*sports\s*premier/i.test(broadcasterName);
    pushTrack({
      id: `${matchId}-en-tnt`,
      label: isSkyPremier
        ? 'Sky Sports Premier League / TNT Sports HD · Shark Pro'
        : 'TNT Sports / UK Football HD · Shark Pro',
      lang: 'EN',
      quality: '1080p',
      sourceUrl: '/api/providers/live/shark-pro/772143.m3u8',
      resolverType: 'tdt_hls',
    });
    return;
  }

  if (/bein\s*sports?/i.test(b)) {
    const isBeinEs = /\b(?:ñ|espanol|español|es|xtra\s*es)\b/i.test(b);
    if (isBeinEs) {
      pushTrack({
        id: `${matchId}-bein-es-xtra`,
        label: 'beIN SPORTS en Español (Alternativa Confirmada)',
        lang: 'ES',
        quality: '1080p',
        sourceUrl: 'https://dc1644a9jazgj.cloudfront.net/beIN_Sports_Xtra_Espanol.m3u8',
        resolverType: 'tdt_hls',
      });
    }
    if (allowServerFallback) {
      pushTrack({
        id: `${matchId}-bein-live-sharkpro`,
        label: `${broadcasterName.trim()} HD · Alternativa Confirmada`,
        lang: isBeinEs ? 'ES' : 'EN',
        quality: '1080p',
        sourceUrl: '/api/providers/live/shark-pro/769033.m3u8',
        resolverType: 'tdt_hls',
      });
    }
    pushTrack({
      id: `${matchId}-bein-xtra-en`,
      label: 'beIN SPORTS XTRA HD · Alternativa',
      lang: 'EN',
      quality: '1080p',
      sourceUrl: 'https://bein-xtra-bein.amagi.tv/playlist.m3u8',
      resolverType: 'tdt_hls',
    });
    return;
  }

  if (/fifa\+/.test(b)) {
    pushTrack({
      id: `${matchId}-en-fifaplus`,
      label: 'FIFA+ English 1080p',
      lang: 'EN',
      quality: '1080p',
      sourceUrl:
        'https://d2w9q46ikgrcwx.cloudfront.net/v1/master/3722c60a815c199d9c0ef36c5b73da68a62b09d1/cc-of5cbk3sav3w5/v1/sysdata_s_p_a_fifa_7/samsungheadend_us/latest/main/hls/playlist.m3u8',
      resolverType: 'tdt_hls',
    });
  }
}

function mapConfirmedChineseBroadcasterToTracks(
  matchId: string,
  broadcasterName: string,
  pushTrack: (tr: TrackRecord) => void
): void {
  const b = broadcasterName.toLowerCase();

  if (/cctv-?5\+|cctv5\+|体育赛事/.test(b)) {
    pushTrack({
      id: `${matchId}-zh-cctv5p`,
      label: '中文直播 · CCTV-5+ 体育赛事',
      lang: 'ZH',
      quality: '720p',
      sourceUrl: 'http://38.75.136.137:98/gslb/dsdqbv/cctv5p.m3u8?auth=test20251009',
      resolverType: 'tdt_hls',
    });
    return;
  }

  if (/cctv-?5|cctv5/.test(b)) {
    pushTrack({
      id: `${matchId}-zh-cctv5`,
      label: '中文直播 · CCTV-5 体育 HD',
      lang: 'ZH',
      quality: '1080p',
      sourceUrl: 'http://38.75.136.137:98/gslb/dsdqbv/cctv5hd.m3u8?auth=test20251009',
      resolverType: 'tdt_hls',
    });
    return;
  }

  if (/cctv-?16|cctv16/.test(b)) {
    pushTrack({
      id: `${matchId}-zh-cctv16`,
      label: '中文直播 · CCTV-16 HD',
      lang: 'ZH',
      quality: '720p',
      sourceUrl: 'http://38.75.136.137:98/gslb/dsdqbv/cctv16hd.m3u8?auth=test20251009',
      resolverType: 'tdt_hls',
    });
    return;
  }

  if (/风云足球/.test(b)) {
    pushTrack({
      id: `${matchId}-zh-fyzq`,
      label: '中文直播 · 风云足球 1080p',
      lang: 'ZH',
      quality: '1080p',
      sourceUrl: 'http://38.75.136.137:98/gslb/dsdqpub/fyzq.m3u8?auth=testpub',
      resolverType: 'tdt_hls',
    });
    return;
  }

  if (/广东体育/.test(b)) {
    pushTrack({
      id: `${matchId}-zh-gdty`,
      label: '粤/中文 · 广东体育 HD',
      lang: 'ZH',
      quality: '720p',
      sourceUrl: 'http://38.75.136.137:98/gslb/dsdqpub/gdty.m3u8?auth=testpub',
      resolverType: 'tdt_hls',
    });
  }
}

export function buildFootballMatchChannels(params: {
  matchId: string;
  homeTeam: string;
  awayTeam: string;
  statusState: 'live' | 'upcoming' | 'finished';
  league: SoccerLeagueFeedDef;
  scrapedMatches: any[];
  kickoffMs?: number;
  preferredLang?: PreferredSportsTrackLang;
  verifiedSchedule?: VerifiedMatchTvSchedule | null;
}): TrackRecord[] {
  const {
    matchId,
    homeTeam,
    awayTeam,
    statusState,
    league,
    scrapedMatches,
    kickoffMs,
    preferredLang = 'ES',
    verifiedSchedule,
  } = params;
  if (statusState === 'finished') return [];

  const channels: TrackRecord[] = [];
  const seenUrls = new Set<string>();

  const pushTrack = (track: TrackRecord) => {
    const rawUrl = String(track.sourceUrl || '').trim();
    if (!rawUrl || seenUrls.has(rawUrl)) return;
    if (
      track.resolverType === 'web_embed' ||
      /(?:vidrock|vidsrc|2embed|vidfast|vidlink|embed|streamxhd\.sbs|streamxhd1\.com|footunder\.online|tilinhd|rojadirecta)/i.test(rawUrl)
    ) {
      return;
    }
    if (/\bnow\s*(?:tv|sports|player|63\d|64\d)\b/i.test(String(track.label || ''))) {
      return;
    }
    if (/(?:^|[^0-9])1001(?:[^0-9]|$)/i.test(String(track.label || '')) || /\b1001\b/i.test(rawUrl)) {
      return;
    }
    seenUrls.add(rawUrl);
    channels.push(track);
  };

  const targetKickoff = kickoffMs && kickoffMs > 0 ? kickoffMs : Date.now();
  const isTargetYouthFixture = /\b(?:youth\s*league|u-?1[6-9]|u-?2[0-3]|sub-?\s*1[6-9]|sub-?\s*2[0-3]|juvenil)\b/i.test(
    `${league.slug || ''} ${league.leagueName || ''} ${homeTeam} ${awayTeam}`
  );
  const epgMatches =
    verifiedSchedule?.epgMatches && verifiedSchedule.epgMatches.length > 0
      ? verifiedSchedule.epgMatches
      : findEpgVerifiedBroadcastersForFixture(homeTeam, awayTeam, targetKickoff);

  // 1. DIRECT MATCH-EVENT STREAMS IN WARM IPTV SERVERS (e.g. DAZN ES Events, Prime Video Events, LaLiga+ Events)
  for (const xtEvent of findWarmMatchEventTracks({
    homeTeam,
    awayTeam,
    kickoffMs: targetKickoff,
    preferredLangs: [preferredLang],
    limit: 10,
    matchesFixtureTitle: (title) => {
      if (!isTargetYouthFixture && /\b(?:youth\s*league|u-?1[6-9]|u-?2[0-3]|juvenil)\b/i.test(title)) {
        return false;
      }
      return doesScrapedEventMatchFixture(homeTeam, awayTeam, { title });
    },
  })) {
    pushTrack({
      ...xtEvent,
      id: `${matchId}-${xtEvent.id}`,
    });
  }

  // 1b. DIRECT MATCH-EVENT STREAMS FROM FUTBOLVIVO LIVE CATALOG (Latin + Kora + GSC direct HLS)
  for (const fvTrack of findFutbolVivoTracksForFixture({
    matchId,
    homeTeam,
    awayTeam,
    kickoffMs: targetKickoff,
    leagueContext: league.leagueName,
    preferredLang: preferredLang === 'EN' ? 'EN' : preferredLang === 'ZH' ? 'ZH' : 'ES',
    limit: 6,
    matchesFixture: (candidate) => {
      if (
        !isTargetYouthFixture &&
        /\b(?:youth\s*league|u-?1[6-9]|u-?2[0-3]|juvenil)\b/i.test(
          `${candidate.leagueName} ${candidate.title}`
        )
      ) {
        return false;
      }
      return doesScrapedEventMatchFixture(homeTeam, awayTeam, candidate);
    },
  })) {
    pushTrack(fvTrack);
  }

  // 2. WARM SERVER SPORTS FEEDS MATCHING CONFIRMED BROADCASTERS (DIRECT HLS, NO EMBEDS)
  const allEsNames = [
    ...(verifiedSchedule?.esBroadcasterNames || []),
    ...epgMatches.filter((e) => e.lang === 'ES').map((e) => e.channelLabel),
  ];
  if (allEsNames.length > 0) {
    const esKeywords = allEsNames.flatMap((name) => {
      const low = name.toLowerCase();
      const numMatch = low.match(/\b([2-9]|1\d)\b/);
      const numSuffix = numMatch ? numMatch[1] : '';
      if (/dazn\s*la\s*liga/.test(low)) {
        return numSuffix
          ? [`dazn laliga ${numSuffix}`, `dazn la liga ${numSuffix}`]
          : ['dazn laliga', 'dazn la liga', 'dazn 1', 'm+ laliga'];
      }
      if (/m\+\s*la\s*liga|movistar\s*la\s*liga/.test(low)) {
        return numSuffix
          ? [
              `m+ laliga ${numSuffix}`,
              `m+ la liga ${numSuffix}`,
              `movistar laliga ${numSuffix}`,
              `movistar la liga ${numSuffix}`,
              `laliga ${numSuffix}`,
              `la liga ${numSuffix}`,
            ]
          : [
              'm+ laliga',
              'm+ la liga',
              'movistar laliga',
              'movistar la liga',
              'laliga tv',
              'la liga tv',
              'es: la liga',
            ];
      }
      if (/copa\s*del\s*rey/.test(low)) {
        return ['m+ copa del rey', 'copa del rey', 'movistar copa del rey', 'la 1', 'teledeporte'];
      }
      if (/campeones/.test(low)) {
        return numSuffix
          ? [`liga de campeones ${numSuffix}`, `lcampeons ${numSuffix}`, `campeones ${numSuffix}`]
          : ['liga de campeones', 'lcampeons', 'm+ campeones', 'movistar liga de campeones'];
      }
      if (/hypermotion/.test(low)) {
        return numSuffix ? [`hypermotion ${numSuffix}`] : ['hypermotion', 'laliga smartbank'];
      }
      if (/dazn\s*[1-4]/.test(low)) return [low.replace(/\s+/g, ' ').trim()];
      if (/vamos/.test(low)) return numSuffix ? [`vamos ${numSuffix}`] : ['movistar vamos', 'vamos'];
      if (/movistar\s*plus|m\+\s*plus|movistar\+|#0/.test(low)) return ['movistar plus', 'm+ plus', 'm+ 2 plus', 'm+'];
      if (/\bgol\b|gol\s*play|gol\s*mundial/.test(low)) return ['gol play', 'gol mundial', 'gol'];
      if (/la 1/.test(low)) return ['la 1', 'tve 1'];
      if (/teledeporte|\btdp\b/.test(low)) return ['teledeporte', 'tdp'];
      return [name];
    });
    for (const xt of findWarmSportsChannelTracks(esKeywords, ['ES'], 16, true)) {
      pushTrack({
        ...xt,
        id: `${matchId}-${xt.id}`,
      });
    }
  }

  // 2b. REAL XMLTV EPG SCHEDULE MATCHES (using verified IPTV server streams)
  for (const epgMatch of epgMatches) {
    pushTrack({
      id: `${matchId}-epg-${epgMatch.channelId}`,
      label: `${epgMatch.channelLabel} (Guía TV)`,
      lang: epgMatch.lang,
      quality: '1080p',
      sourceUrl: epgMatch.sourceUrl,
      resolverType: epgMatch.resolverType,
    });
  }

  // 3. REAL CONFIRMED SPANISH TV LISTING CHANNELS (official TDT + verified IPTV servers)
  for (const esName of verifiedSchedule?.esBroadcasterNames || []) {
    mapConfirmedSpanishBroadcasterToTracks(matchId, esName, pushTrack, true);
  }

  // 4. REAL CONFIRMED ENGLISH / UK TV LISTING CHANNELS (FotMob GB / ESPN EN + Warm Providers)
  const enNames = verifiedSchedule?.enBroadcasterNames || [];
  if (enNames.length > 0) {
    for (const xt of findWarmSportsChannelTracks(enNames, ['EN'], 6, true)) {
      pushTrack({
        ...xt,
        id: `${matchId}-${xt.id}`,
      });
    }
  }
  for (const enName of enNames) {
    mapConfirmedEnglishBroadcasterToTracks(matchId, enName, pushTrack, true);
  }

  // 5. CONFIRMED HONG KONG & TAIWAN TV CHANNELS (Only if confirmed in fixture TV guide)
  for (const hkName of verifiedSchedule?.hkBroadcasterNames || []) {
    if (/\bnow\s*(?:tv|sports|player|63\d|64\d)\b/i.test(hkName)) continue;
    for (const xt of findWarmAsianBroadcasterTracks(hkName, matchId, 'HK')) {
      pushTrack(xt);
    }
  }
  for (const twName of verifiedSchedule?.twBroadcasterNames || []) {
    for (const xt of findWarmAsianBroadcasterTracks(twName, matchId, 'TW')) {
      pushTrack(xt);
    }
  }

  // 6. REAL CONFIRMED CHINESE TV CHANNELS (Only when confirmed by CNTV EPG / verified guide)
  const confirmedZhNames = verifiedSchedule?.zhBroadcasterNames || [];
  for (const zhName of confirmedZhNames) {
    mapConfirmedChineseBroadcasterToTracks(matchId, zhName, pushTrack);
  }
  if (confirmedZhNames.length > 0) {
    for (const xt of findWarmSportsChannelTracks(confirmedZhNames, ['ZH'], 4, true)) {
      pushTrack({
        ...xt,
        id: `${matchId}-${xt.id}`,
        lang: 'ZH',
      });
    }
  }

  // 6b. LEAGUE-AWARE WARM IPTV SERVER FALLBACK
  const isWarmIptvOrTdtUrl = (tr: TrackRecord): boolean => {
    const u = String(tr.sourceUrl || '').trim();
    const isScraperHost = /(?:streamxhd\.sbs|streamxhd1\.com|footunder\.online|tilinhd\.lol|rojadirecta|rbtv)/i.test(u);
    return (
      !isScraperHost &&
      tr.resolverType !== 'sports_channel' &&
      (/^\/api\/(?:providers\/live|iptv\/live|belix\/stream|futbolvivo\/live)\//i.test(u) ||
        (tr.resolverType === 'tdt_hls' && (tr.lang === 'ES' || tr.lang === 'EN')))
    );
  };
  const slugForFallback = String(league.slug || '').toLowerCase();
  const hasEsIptvYet = channels.some((tr) => tr.lang === 'ES' && isWarmIptvOrTdtUrl(tr));
  const hasEnIptvYet = channels.some((tr) => tr.lang === 'EN' && isWarmIptvOrTdtUrl(tr));

  if (!hasEsIptvYet && !(verifiedSchedule?.esBroadcasterNames && verifiedSchedule.esBroadcasterNames.length > 0)) {
    let leagueEsKeywords: string[] = [];
    if (slugForFallback === 'esp.1') {
      leagueEsKeywords = ['dazn laliga', 'dazn la liga', 'dazn 1', 'm+ laliga', 'movistar laliga', 'laliga tv'];
    } else if (slugForFallback === 'esp.2') {
      leagueEsKeywords = ['hypermotion', 'laliga hypermotion'];
    } else if (slugForFallback.includes('copa_del_rey') || slugForFallback.includes('super_cup')) {
      leagueEsKeywords = ['m+ copa del rey', 'copa del rey', 'm+ plus', 'movistar plus', 'vamos', 'la 1', 'teledeporte', 'gol'];
    } else if (slugForFallback === 'eng.1') {
      leagueEsKeywords = ['dazn 1', 'dazn 2', 'dazn 3', 'dazn 4', 'm+ plus', 'movistar plus'];
    } else if (slugForFallback.startsWith('eng.')) {
      leagueEsKeywords = ['dazn 1', 'dazn 2', 'm+ plus', 'vamos'];
    } else if (slugForFallback.includes('champions')) {
      leagueEsKeywords = ['liga de campeones', 'lcampeons', 'm+ plus', 'movistar plus', 'dazn 1', 'dazn 2'];
    } else if (slugForFallback.includes('europa')) {
      leagueEsKeywords = ['liga de campeones', 'lcampeons', 'm+ plus', 'vamos', 'gol'];
    } else if (slugForFallback === 'ita.1' || slugForFallback === 'ger.1' || slugForFallback === 'fra.1') {
      leagueEsKeywords = ['dazn 1', 'dazn 2', 'vamos', 'm+ plus'];
    } else if (
      !/\b(f1|formula\s*1|motogp|moto\s*2|moto\s*3|nba|cricket|ufc|boxing|boxeo|nfl|tenis|tennis|golf|padel|baloncesto|basketball|euroliga|acb|nhl|hockey|mlb|baseball|beisbol|rugby)\b/i.test(
        `${slugForFallback} ${league.leagueName || ''} ${league.regionName || ''}`
      )
    ) {
      leagueEsKeywords = ['dazn 1', 'dazn 2', 'm+ plus', 'vamos', 'la 1', 'teledeporte', 'gol'];
    }
    if (leagueEsKeywords.length > 0) {
      for (const xt of findWarmSportsChannelTracks(leagueEsKeywords, ['ES'], 10, true)) {
        pushTrack({
          ...xt,
          id: `${matchId}-${xt.id}`,
        });
      }
    }
  }

  const isClubFriendlyOrUkTeam =
    slugForFallback.includes('friendly') ||
    /\b(sunderland|arsenal|chelsea|liverpool|manchester|tottenham|newcastle|aston villa|everton|west ham|leeds|leicester|brighton|brentford|fulham|wolves|crystal palace|nottingham|bournemouth|celtic|rangers|england|scotland|wales)\b/i.test(
      `${homeTeam} ${awayTeam}`
    );

  if (
    !hasEnIptvYet &&
    (slugForFallback.startsWith('eng.') ||
      slugForFallback.includes('champions') ||
      slugForFallback === 'esp.1' ||
      isClubFriendlyOrUkTeam)
  ) {
    const leagueEnKeywords =
      slugForFallback === 'eng.1'
        ? ['sky sports premier league', 'sky sports football', 'tnt sports 1', 'tnt sports 2', 'sky sports main event']
        : slugForFallback.startsWith('eng.') || isClubFriendlyOrUkTeam
          ? ['tnt sports 1', 'tnt sports 2', 'sky sports football', 'itv 1', 'bbc one']
          : slugForFallback.includes('champions')
            ? ['tnt sports 1', 'tnt sports 2', 'tnt sports 3']
            : ['premier sports 1', 'laliga tv uk'];
    for (const xt of findWarmSportsChannelTracks(leagueEnKeywords, ['EN'], 6, true)) {
      pushTrack({
        ...xt,
        id: `${matchId}-${xt.id}`,
      });
    }
  }

  const isPrimaryIptvOrTdtTrack = (tr: TrackRecord): boolean => {
    const u = String(tr.sourceUrl || '').trim();
    const isScraperHost = /(?:streamxhd\.sbs|streamxhd1\.com|footunder\.online|tilinhd\.lol|rojadirecta|rbtv)/i.test(u);
    return (
      !isScraperHost &&
      tr.resolverType !== 'sports_channel' &&
      (/^\/api\/(?:providers\/live|iptv\/live|belix\/stream|futbolvivo\/live)\//i.test(u) ||
        (tr.resolverType === 'tdt_hls' && (tr.lang === 'ES' || tr.lang === 'EN')))
    );
  };
  const hasPrimaryEsIptv = channels.some((tr) => tr.lang === 'ES' && isPrimaryIptvOrTdtTrack(tr));
  const hasPrimaryEnIptv = channels.some((tr) => tr.lang === 'EN' && isPrimaryIptvOrTdtTrack(tr));
  const hasPrimaryIptvOrTdt = hasPrimaryEsIptv || hasPrimaryEnIptv;

  if (!hasPrimaryIptvOrTdt) {
    // 7. LIVE SCRAPED FEEDS FROM MATCH AGENDA (Only when no primary ES/EN IPTV/TDT feed exists)
    let feedCounter = 1;
    for (const sm of scrapedMatches) {
      if (sm.is247Channel) continue;
      if (doesScrapedEventMatchFixture(homeTeam, awayTeam, sm)) {
        for (const ch of sm.channels || []) {
          const cleanedLabel = sanitizeScrapedChannelLabel(ch.label, feedCounter++);
          pushTrack({
            id: `${matchId}-live-${channels.length + 1}`,
            label: cleanedLabel,
            lang: ch.lang || 'ES',
            quality: ch.quality || '1080p',
            sourceUrl: ch.sourceUrl,
            resolverType: ch.resolverType || 'sports_channel',
          });
        }
      }
    }

    // 8. OPTIONAL RBTV+ CURATED BACKUP SERVERS (strictly scoped to matching sport/competition; never inject LaLiga/Champions onto NHL, NBA, Americas, or unrelated leagues)
    if (channels.length > 0) {
      try {
        const nonFootballSportRe =
          /\b(f1|formula\s*1|motogp|moto\s*2|moto\s*3|nba|cricket|ufc|boxing|boxeo|nfl|tenis|tennis|golf|padel|baloncesto|basketball|euroliga|acb|nhl|hockey|mlb|baseball|beisbol|rugby)\b/i;
        const slugLower = String(league.slug || '').toLowerCase();
        const matchSportBlob = `${slugLower} ${league.leagueName || ''} ${league.regionName || ''}`.toLowerCase();
        const isNonFootballMatch = nonFootballSportRe.test(matchSportBlob);

        if (!isNonFootballMatch) {
          const isSpanishLaLiga = slugLower === 'esp.1';
          const isSpanishHypermotion = slugLower === 'esp.2';
          const isSpanishCopa = slugLower.includes('copa_del_rey') || slugLower.includes('super_cup');
          const isUefaComp = slugLower.startsWith('uefa.');
          const isMajorEuroLeague =
            slugLower === 'eng.1' ||
            slugLower === 'eng.fa' ||
            slugLower === 'ita.1' ||
            slugLower === 'ger.1' ||
            slugLower === 'fra.1';
          const isAmericasComp =
            league.broadcasterProfile === 'americas' ||
            /^(?:arg|bra|chi|col|mex|per|uru|usa|conmebol|fifa\.worldq\.conmebol)\b/i.test(slugLower);

          const isRelevantRbtvChannel = (chText: string): boolean => {
            if (nonFootballSportRe.test(chText)) return false;
            if (isSpanishLaLiga) {
              return /\b(dazn\s*la\s*liga|m\+\s*la\s*liga|movistar\s*la\s*liga|laliga)\b/i.test(chText) && !/hypermotion/i.test(chText);
            }
            if (isSpanishHypermotion) {
              return /hypermotion/i.test(chText);
            }
            if (isSpanishCopa) {
              return /(copa\s*del\s*rey|movistar\s*plus|m\+\s*vamos|la\s*1|teledeporte|gol)/i.test(chText);
            }
            if (isUefaComp) {
              return /(campeones|champions|dazn\s*[12]\b|bein|tnt\s*sports)/i.test(chText) && !/laliga|hypermotion/i.test(chText);
            }
            if (isMajorEuroLeague) {
              return /(tnt\s*sports|sky\s*sports|dazn\s*[1-4]\b|eurosport)/i.test(chText) && !/laliga|hypermotion/i.test(chText);
            }
            if (isAmericasComp) {
              return /\b(espn\b|dsports|tnt\s*sports)\b/i.test(chText) && !/laliga|campeones|dazn|movistar|bein/i.test(chText);
            }
            return false;
          };

          const curatedRbtv = getCuratedRbtvChannels();
          let addedRbtv = 0;
          for (const rCh of curatedRbtv) {
            if (addedRbtv >= 3) break;
            const chText = `${rCh.name} ${rCh.network}`.toLowerCase();
            if (!isRelevantRbtvChannel(chText)) continue;
            const primaryTrack = (rCh.channels || []).find(
              (tr) => !isDisallowedRbtvTrack(tr) && isRelevantRbtvChannel(String(tr.label || chText).toLowerCase())
            );
            if (!primaryTrack) continue;
            const cleanLabel = String(primaryTrack.label || rCh.name)
              .replace(/^RBTV\+\s*·\s*/i, '')
              .trim();
            const inferredLang =
              primaryTrack.lang ||
              (/\b(uk|sky sports|tnt|espn\b|bein english|fox|cbs)\b/i.test(cleanLabel) ? 'EN' : 'ES');
            const beforeLen = channels.length;
            pushTrack({
              ...primaryTrack,
              id: `${matchId}-rbtv-${addedRbtv + 1}`,
              label: `RBTV+ · ${cleanLabel}`,
              lang: inferredLang,
            });
            if (channels.length > beforeLen) {
              addedRbtv += 1;
            }
          }
        }
      } catch {
        // Non-fatal: keep match channels intact
      }
    }
  }

  if (channels.length === 0) return [];

  const hasDaznLaLigaSchedule = allEsNames.some((n) => /dazn\s*la\s*liga/i.test(n));
  const hasMovistarLaLigaSchedule = allEsNames.some((n) => /movistar\s*la\s*liga|m\+\s*la\s*liga/i.test(n));
  let finalChannels = channels;
  if (hasDaznLaLigaSchedule && !hasMovistarLaLigaSchedule) {
    finalChannels = channels.filter((tr) => !/movistar\s*la\s*liga|m\+\s*la\s*liga/i.test(tr.label || ''));
  } else if (hasMovistarLaLigaSchedule && !hasDaznLaLigaSchedule) {
    finalChannels = channels.filter((tr) => !/dazn\s*la\s*liga/i.test(tr.label || ''));
  }

  // Order by preferred language and broadcaster priority without discarding any verified feed,
  // keeping RBTV+ backup multiplexes strictly after primary & live-scraped match feeds.
  const isRbtvBackupTrack = (c: TrackRecord) => {
    const idLow = String(c.id || '').toLowerCase();
    const lblLow = String(c.label || '').toLowerCase();
    return idLow.includes('-rbtv-') || lblLow.startsWith('rbtv+');
  };
  const sorted = sortTracksWithDaznPriority(finalChannels, league.slug, preferredLang);
  const primaryTracks = sorted.filter((c) => !isRbtvBackupTrack(c));
  const rbtvBackups = sorted.filter((c) => isRbtvBackupTrack(c)).slice(0, 3);
  const esTracks = primaryTracks.filter((c) => c.lang === 'ES').slice(0, 16);
  const enTracks = primaryTracks.filter((c) => c.lang === 'EN').slice(0, 6);
  const hkTwTracks = primaryTracks.filter((c) => c.lang === 'HK' || c.lang === 'TW').slice(0, 6);
  const zhTracks = primaryTracks.filter((c) => c.lang === 'ZH').slice(0, 4);
  const others = primaryTracks
    .filter((c) => c.lang !== 'ES' && c.lang !== 'EN' && c.lang !== 'ZH' && c.lang !== 'HK' && c.lang !== 'TW')
    .slice(0, 4);

  return preferredLang === 'EN'
    ? [...enTracks, ...esTracks, ...hkTwTracks, ...zhTracks, ...others, ...rbtvBackups]
    : preferredLang === 'ZH'
      ? [...zhTracks, ...hkTwTracks, ...esTracks, ...enTracks, ...others, ...rbtvBackups]
      : [...esTracks, ...enTracks, ...hkTwTracks, ...zhTracks, ...others, ...rbtvBackups];
}

