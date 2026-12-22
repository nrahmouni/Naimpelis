/**
 * @module shared/rbtvCompetitionFilters
 * @description Strict competition filters for RBTV+ ("En directo") football views
 * and ESPN league slug inference so RBTV matches load lineups & standings cleanly.
 */

export type RbtvCompetitionFilterId =
  | ''
  | 'laliga'
  | 'barca_madrid'
  | 'champions'
  | 'premier'
  | 'seriea'
  | 'europa'
  | 'bundesliga';

function norm(raw?: string | null): string {
  return String(raw || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

const WOMEN_RE =
  /\b(?:women|woman|womens|femenin[oa]?|femeni|feminines|femminile|frauen|damen|kvinder|damer|liga\s*f|wsl|nwsl|wchampions|w)\b/;

const YOUTH_OR_RESERVE_RE =
  /\b(?:u1[5-9]|u2[0-3]|sub\s*1[5-9]|sub\s*2[0-3]|youth|juvenil|primavera|academy|revelacao|reserves?|castilla|atletic|madrileno|jong|ii|iii)\b|\s[bc]$/;

export function isWomenOrYouthFootballMatch(input: {
  competitionName?: string;
  countryName?: string;
  leagueSlug?: string;
  homeTeam?: string;
  awayTeam?: string;
  title?: string;
}): boolean {
  const hay = norm(
    `${input.leagueSlug || ''} ${input.competitionName || ''} ${input.homeTeam || ''} ${input.awayTeam || ''} ${input.title || ''}`
  );
  if (!hay) return false;
  return WOMEN_RE.test(hay) || YOUTH_OR_RESERVE_RE.test(hay);
}

export function isBarcaOrRealMadridFootballMatch(input: {
  sportType?: number;
  homeTeam?: string;
  awayTeam?: string;
  title?: string;
  competitionName?: string;
}): boolean {
  if (typeof input.sportType === 'number' && input.sportType !== 1) return false;
  const teamHay = norm(`${input.homeTeam || ''} ${input.awayTeam || ''} ${input.title || ''}`);
  const fullHay = norm(`${teamHay} ${input.competitionName || ''}`);
  if (!teamHay) return false;
  if (
    /\b(?:guayaquil|ecuador|barcelona sc|baloncesto|basket|basketball|euroliga|euroleague|acb|handball|balonmano|futsal|hockey)\b/.test(
      fullHay
    )
  ) {
    return false;
  }
  if (WOMEN_RE.test(fullHay) || YOUTH_OR_RESERVE_RE.test(fullHay)) return false;
  return /\b(?:fc barcelona|barcelona|barca|real madrid|r madrid|real madrid cf)\b/.test(teamHay);
}

export interface RbtvCompetitionFilterCandidate {
  sportType?: number;
  countryName?: string;
  competitionName?: string;
  leagueSlug?: string;
  homeTeam?: string;
  awayTeam?: string;
  title?: string;
}

/**
 * Strict competition matcher that avoids cross-country false positives
 * (e.g. Egypt/Burkina/Jordan Premier League, Saudi Primera División,
 * Brazil Serie A, Women's/Youth Champions League, Real Madrid Basketball).
 */
export function matchesRbtvCompetitionFilter(
  candidate: RbtvCompetitionFilterCandidate,
  filterId: RbtvCompetitionFilterId
): boolean {
  if (!filterId) return true;
  if (typeof candidate.sportType === 'number' && candidate.sportType !== 1) return false;

  const country = norm(candidate.countryName);
  const comp = norm(candidate.competitionName);
  const slug = norm(candidate.leagueSlug);
  const full = `${country} ${comp} ${slug}`.trim();

  if (filterId === 'barca_madrid') {
    return isBarcaOrRealMadridFootballMatch(candidate);
  }

  // All flagship competition filters below are strictly senior men's football
  if (isWomenOrYouthFootballMatch(candidate)) return false;

  if (filterId === 'laliga') {
    if (slug === 'esp 1') return true;
    if (/\b(?:hypermotion|laliga\s*2|la\s*liga\s*2|segunda|rfef|copa|supercopa)\b/.test(comp)) {
      return false;
    }
    const isSpain =
      country === 'espana' ||
      country === 'spain' ||
      /\b(?:spanish|espana|spain|laliga\s*ea|la\s*liga\s*ea)\b/.test(comp);
    if (!isSpain && !/\blaliga\b/.test(comp)) return false;
    return (
      /\b(?:laliga|la liga|primera division)\b/.test(comp) &&
      (isSpain || !country || country === 'espana' || country === 'spain')
    );
  }

  if (filterId === 'champions') {
    if (slug === 'uefa champions') return true;
    if (/\b(?:afc|caf|concacaf|ofc|asia|asian|africa|african|arab|gulf|oceania|women|wchampions|youth)\b/.test(full)) {
      return false;
    }
    const hasChampions =
      /\b(?:uefa champions|champions league|liga de campeones)\b/.test(comp);
    if (!hasChampions) return false;
    // Allow UEFA / Europe / empty country, reject non-European countries
    if (country && !/\b(?:europa|europe|uefa|internacional|international)\b/.test(country)) {
      return false;
    }
    return true;
  }

  if (filterId === 'premier') {
    if (slug === 'eng 1') return true;
    if (/\b(?:premier league 2|championship|league one|league two|fa cup|carabao|efl|trophy)\b/.test(comp)) {
      return false;
    }
    const isEngland =
      country === 'inglaterra' ||
      country === 'england' ||
      country === 'reino unido' ||
      country === 'united kingdom' ||
      /\b(?:english premier|epl)\b/.test(comp);
    if (!isEngland) return false;
    return /\b(?:premier league|english premier|epl)\b/.test(comp);
  }

  if (filterId === 'seriea') {
    if (slug === 'ita 1') return true;
    if (/\b(?:serie b|serie c|coppa|supercoppa|supercopa)\b/.test(comp)) {
      return false;
    }
    const isItaly =
      country === 'italia' ||
      country === 'italy' ||
      /\b(?:italian serie a|serie a tim|serie a enilive)\b/.test(comp);
    if (!isItaly) return false;
    return /\bserie a\b/.test(comp);
  }

  if (filterId === 'europa') {
    if (slug === 'uefa europa') return true;
    if (/\b(?:conference|youth|women)\b/.test(full)) return false;
    return /\beuropa league\b/.test(comp);
  }

  if (filterId === 'bundesliga') {
    if (slug === 'ger 1') return true;
    if (/\b(?:2 bundesliga|bundesliga 2|3 liga|pokal|austria|austriaca)\b/.test(full)) {
      return false;
    }
    const isGermany =
      country === 'alemania' || country === 'germany' || /\bgerman bundesliga\b/.test(comp);
    if (!isGermany) return false;
    return /\bbundesliga\b/.test(comp);
  }

  return true;
}

/**
 * Infers an ESPN soccer leagueSlug from RBTV country + competition metadata so
 * `/api/sports/match-details` resolves official lineups and standings accurately.
 */
export function inferEspnLeagueSlugFromRbtv(
  countryName?: string | null,
  competitionName?: string | null
): string | undefined {
  const country = norm(countryName);
  const comp = norm(competitionName);
  const full = `${country} ${comp}`.trim();
  if (!comp) return undefined;

  const isWomen = WOMEN_RE.test(full);

  // European & international competitions
  if (/\b(?:champions league|liga de campeones)\b/.test(comp) && !/\b(?:afc|caf|concacaf|ofc)\b/.test(full)) {
    return isWomen ? 'uefa.wchampions' : 'uefa.champions';
  }
  if (/\bconference league\b/.test(comp)) return 'uefa.europa.conf';
  if (/\beuropa league\b/.test(comp)) return 'uefa.europa';
  if (/\bnations league|liga de naciones\b/.test(comp)) return 'uefa.nations';
  if (/\blibertadores\b/.test(comp)) return 'conmebol.libertadores';
  if (/\bsudamericana\b/.test(comp)) return 'conmebol.sudamericana';

  // Spain
  if (country === 'espana' || country === 'spain' || /\b(?:spanish|laliga|copa del rey)\b/.test(comp)) {
    if (isWomen || /\bliga f\b/.test(comp)) return 'esp.w.1';
    if (/\b(?:hypermotion|laliga 2|la liga 2|segunda)\b/.test(comp)) return 'esp.2';
    if (/\bcopa del rey\b/.test(comp)) return 'esp.copa_del_rey';
    if (/\bsupercopa\b/.test(comp)) return 'esp.super_cup';
    if (/\b(?:laliga|la liga|primera division)\b/.test(comp)) return 'esp.1';
  }

  // England
  if (country === 'inglaterra' || country === 'england' || /\benglish\b/.test(comp)) {
    if (isWomen || /\bwsl\b/.test(comp)) return 'eng.w.1';
    if (/\bpremier league\b/.test(comp)) return 'eng.1';
    if (/\bchampionship\b/.test(comp)) return 'eng.2';
    if (/\bleague one\b/.test(comp)) return 'eng.3';
    if (/\bleague two\b/.test(comp)) return 'eng.4';
    if (/\bfa cup\b/.test(comp)) return 'eng.fa';
    if (/\b(?:carabao|efl cup|league cup)\b/.test(comp)) return 'eng.league_cup';
    if (/\btrophy\b/.test(comp)) return 'eng.trophy';
  }

  // Italy
  if (country === 'italia' || country === 'italy' || /\bitalian\b/.test(comp)) {
    if (/\bsupercop(?:a|pa)\b/.test(comp)) return 'ita.super_cup';
    if (/\bcop(?:a|pa)\b/.test(comp)) return 'ita.coppa_italia';
    if (/\bserie b\b/.test(comp)) return 'ita.2';
    if (/\bserie a\b/.test(comp)) return 'ita.1';
  }

  // Germany
  if (country === 'alemania' || country === 'germany' || /\bgerman\b/.test(comp)) {
    if (/\b(?:pokal|copa)\b/.test(comp)) return 'ger.dfb_pokal';
    if (/\b(?:2 bundesliga|bundesliga 2)\b/.test(comp)) return 'ger.2';
    if (/\bbundesliga\b/.test(comp)) return 'ger.1';
  }

  // France
  if (country === 'francia' || country === 'france' || /\bfrench\b/.test(comp)) {
    if (/\b(?:coupe|copa)\b/.test(comp)) return 'fra.coupe_de_france';
    if (/\bligue 2\b/.test(comp)) return 'fra.2';
    if (/\bligue 1\b/.test(comp)) return 'fra.1';
  }

  // Portugal
  if (country === 'portugal' || /\bportuguese\b/.test(comp)) {
    if (/\b(?:liga portugal 2|segunda|liga 2)\b/.test(comp)) return 'por.2';
    if (/\b(?:primeira|liga portugal)\b/.test(comp)) return 'por.1';
  }

  // Netherlands, Turkey, Scotland, Americas
  if ((country === 'paises bajos' || country === 'netherlands' || /\beredivisie\b/.test(comp)) && /\beredivisie\b/.test(comp)) {
    return 'ned.1';
  }
  if ((country === 'turquia' || country === 'turkey') && /\bsuper\s*lig\b/.test(comp)) {
    return 'tur.1';
  }
  if ((country === 'escocia' || country === 'scotland') && /\bpremiership\b/.test(comp)) {
    return 'sco.1';
  }
  if (/\bliga mx\b/.test(comp)) return isWomen ? 'mex.w.1' : 'mex.1';
  if (/\bmls\b/.test(comp)) return 'usa.1';
  if ((country === 'brasil' || country === 'brazil') && /\b(?:serie a|brasileirao)\b/.test(comp)) {
    return 'bra.1';
  }
  if ((country === 'argentina') && /\b(?:liga profesional|primera)\b/.test(comp)) {
    return 'arg.1';
  }

  return undefined;
}

/**
 * Maps domestic cup/supercup slugs to their parent top-flight league slug so
 * the Standings tab still displays real league table context during cup matches.
 */
export const DOMESTIC_CUP_TO_LEAGUE_SLUG: Readonly<Record<string, string>> = {
  'ita.super_cup': 'ita.1',
  'ita.coppa_italia': 'ita.1',
  'esp.super_cup': 'esp.1',
  'esp.copa_del_rey': 'esp.1',
  'eng.fa': 'eng.1',
  'eng.league_cup': 'eng.1',
  'eng.charity': 'eng.1',
  'ger.dfb_pokal': 'ger.1',
  'ger.super_cup': 'ger.1',
  'fra.coupe_de_france': 'fra.1',
  'fra.super_cup': 'fra.1',
  'por.taca.portugal': 'por.1',
  'ned.cup': 'ned.1',
};
