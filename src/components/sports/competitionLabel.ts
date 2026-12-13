import type { AppLanguage } from '../../types';
import { pickLang } from '../../utils/i18n';

const COUNTRY_PREFIX_RE =
  /^(?:[A-Z]{2,3}|UEFA|FIFA|INT|EUR|EU|UK|USA|LAT|ESP|ENG|ITA|GER|FRA|POR|NED|BEL|SCO|TUR|GRE|ARG|BRA|MEX|KSA|Espa[ñn]a|Spain|Inglaterra|England|Italia|Italy|Alemania|Germany|Francia|France|Portugal|Holanda|Pa[ií]ses\s+Bajos|Netherlands|B[eé]lgica|Belgium|Escocia|Scotland|Turqu[ií]a|Turkey|Grecia|Greece|Argentina|Brasil|Brazil|M[eé]xico|Mexico|Europa|Europe|Mundo|World|Internacional|International)\s*[:|\-–—]\s*/i;

const CANONICAL_COMPETITIONS: Array<{
  pattern: RegExp;
  label: { es: string; ca: string; en: string };
}> = [
  {
    pattern: /^(?:laliga|la liga)(?:\s+ea\s+sports|\s+santander|\s+1)?$/i,
    label: { es: 'LaLiga EA Sports', ca: 'LaLiga EA Sports', en: 'LaLiga EA Sports' },
  },
  {
    pattern: /^(?:laliga\s*2|la liga\s*2|laliga\s+hypermotion|segunda\s+divisi[oó]n)$/i,
    label: { es: 'LaLiga Hypermotion', ca: 'LaLiga Hypermotion', en: 'LaLiga Hypermotion' },
  },
  {
    pattern: /^(?:uefa\s+)?champions\s+league$/i,
    label: { es: 'UEFA Champions League', ca: 'UEFA Champions League', en: 'UEFA Champions League' },
  },
  {
    pattern: /^(?:uefa\s+)?europa\s+league$/i,
    label: { es: 'UEFA Europa League', ca: 'UEFA Europa League', en: 'UEFA Europa League' },
  },
  {
    pattern: /^(?:uefa\s+)?(?:europa\s+)?conference\s+league$/i,
    label: { es: 'UEFA Conference League', ca: 'UEFA Conference League', en: 'UEFA Conference League' },
  },
  {
    pattern: /^premier\s+league$/i,
    label: { es: 'Premier League', ca: 'Premier League', en: 'Premier League' },
  },
  {
    pattern: /^serie\s+a(?:\s+tim|\s+enilive)?$/i,
    label: { es: 'Serie A', ca: 'Serie A', en: 'Serie A' },
  },
  {
    pattern: /^serie\s+b$/i,
    label: { es: 'Serie B', ca: 'Serie B', en: 'Serie B' },
  },
  {
    pattern: /^bundesliga(?:\s*1)?$/i,
    label: { es: 'Bundesliga', ca: 'Bundesliga', en: 'Bundesliga' },
  },
  {
    pattern: /^2\.?\s*bundesliga$/i,
    label: { es: '2. Bundesliga', ca: '2. Bundesliga', en: '2. Bundesliga' },
  },
  {
    pattern: /^ligue\s+1(?:\s+mcdonald'?s|\s+uber\s+eats)?$/i,
    label: { es: 'Ligue 1', ca: 'Ligue 1', en: 'Ligue 1' },
  },
  {
    pattern: /^liga\s+portugal|primeira\s+liga$/i,
    label: { es: 'Liga Portugal', ca: 'Liga Portugal', en: 'Liga Portugal' },
  },
  {
    pattern: /^eredivisie$/i,
    label: { es: 'Eredivisie', ca: 'Eredivisie', en: 'Eredivisie' },
  },
  {
    pattern: /^copa\s+del\s+rey$/i,
    label: { es: 'Copa del Rey', ca: 'Copa del Rei', en: 'Copa del Rey' },
  },
  {
    pattern: /^fa\s+cup$/i,
    label: { es: 'FA Cup', ca: 'FA Cup', en: 'FA Cup' },
  },
  {
    pattern: /^coppa\s+italia$/i,
    label: { es: 'Copa de Italia', ca: 'Copa d’Itàlia', en: 'Coppa Italia' },
  },
  {
    pattern: /^dfb[\s-]*pokal$/i,
    label: { es: 'Copa de Alemania', ca: 'Copa d’Alemanya', en: 'DFB-Pokal' },
  },
  {
    pattern: /^world\s+cup(?:\s+qualif\w*)?$/i,
    label: { es: 'Mundial', ca: 'Mundial', en: 'World Cup' },
  },
  {
    pattern: /^international\s+friendl(?:y|ies)|amistosos?\s+internacionales?$/i,
    label: { es: 'Amistosos internacionales', ca: 'Amistosos internacionals', en: 'International Friendlies' },
  },
  {
    pattern: /^nations\s+league|uefa\s+nations\s+league$/i,
    label: { es: 'Liga de Naciones', ca: 'Lliga de Nacions', en: 'UEFA Nations League' },
  },
];

/**
 * Normalizes raw API/IPTV competition titles (e.g. "IT: Serie A", "EN: Premier League")
 * into clean, localized editorial display names without technical prefixes.
 */
export function formatLocalizedCompetitionTitle(rawTitle: string, lang: AppLanguage = 'es'): string {
  const trimmed = String(rawTitle || '').trim();
  if (!trimmed) {
    return pickLang(lang, { es: 'Competición', ca: 'Competició', en: 'Competition' });
  }

  let cleaned = trimmed.replace(COUNTRY_PREFIX_RE, '').trim();
  // Strip repeated country prefixes like "EU: UEFA: Champions League"
  if (COUNTRY_PREFIX_RE.test(cleaned)) {
    cleaned = cleaned.replace(COUNTRY_PREFIX_RE, '').trim();
  }
  // Remove noisy trailing parenthetical country codes like "(IT)" or "[ES]"
  cleaned = cleaned.replace(/\s*[([][A-Z]{2,3}[)\]]\s*$/i, '').trim();

  if (!cleaned) {
    return trimmed;
  }

  for (const entry of CANONICAL_COMPETITIONS) {
    if (entry.pattern.test(cleaned)) {
      return pickLang(lang, entry.label);
    }
  }

  return cleaned;
}
