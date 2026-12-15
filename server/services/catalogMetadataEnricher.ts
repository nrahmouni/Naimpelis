/**
 * @module server/services/catalogMetadataEnricher
 * @description Fast deterministic metadata normalization for VOD titles, sports competitions,
 * and match-to-channel pairing with immutable DIAL 54 Priority #1 protection.
 */
import { normalizeTextForDedupe } from '../db/masterCatalogRepository.ts';
import { MOVISTAR_LALIGA_CHANNEL_ID } from './streamWarmupService.ts';

export interface SemanticTitleEnrichment {
  canonicalTitle: string;
  normalizedTitle: string;
  year: number | null;
  enriched: boolean;
  durationMs: number;
}

export interface CompetitionEnrichment {
  canonicalCompetition: string;
  sport: string;
  enriched: boolean;
  durationMs: number;
}

export interface EventChannelMatchRecommendation {
  channelId: string;
  priorityRank: number;
  confidence: number;
  reason: string;
}

const DETERMINISTIC_COMPETITION_RULES: Array<{ re: RegExp; name: string; sport: string }> = [
  { re: /laliga\s*(?:ea\s*sports)?|primera\s*divisi[oó]n|spain.*la\s*liga/i, name: 'LaLiga EA Sports', sport: 'football' },
  { re: /hypermotion|segunda\s*divisi[oó]n|laliga\s*2/i, name: 'LaLiga Hypermotion', sport: 'football' },
  { re: /champions\s*league|ucl|liga\s*de\s*campeones/i, name: 'UEFA Champions League', sport: 'football' },
  { re: /europa\s*league|uel/i, name: 'UEFA Europa League', sport: 'football' },
  { re: /conference\s*league/i, name: 'UEFA Conference League', sport: 'football' },
  { re: /premier\s*league|epl/i, name: 'Premier League', sport: 'football' },
  { re: /copa\s*del\s*rey/i, name: 'Copa del Rey', sport: 'football' },
  { re: /serie\s*a/i, name: 'Serie A', sport: 'football' },
  { re: /bundesliga/i, name: 'Bundesliga', sport: 'football' },
  { re: /ligue\s*1/i, name: 'Ligue 1', sport: 'football' },
  { re: /formula\s*1|\bf1\b/i, name: 'Fórmula 1', sport: 'motor' },
  { re: /motogp|moto\s*gp/i, name: 'MotoGP', sport: 'motor' },
  { re: /\bnba\b/i, name: 'NBA', sport: 'basketball' },
  { re: /euroliga|euroleague/i, name: 'Euroliga', sport: 'basketball' },
  { re: /\bacb\b|liga\s*endesa/i, name: 'Liga Endesa ACB', sport: 'basketball' },
  { re: /atp|wta|roland\s*garros|wimbledon|us\s*open|australian\s*open/i, name: 'Tenis ATP / WTA', sport: 'tennis' },
];

export function cleanTitleDeterministic(rawTitle: string): { title: string; year: number | null } {
  const raw = String(rawTitle || '').trim();
  const yearMatch = raw.match(/\b((?:19|20)\d{2})\b/);
  const year = yearMatch ? Number.parseInt(yearMatch[1], 10) : null;
  const cleaned = raw
    .replace(/\[[^\]]*\]/g, ' ')
    .replace(/\((?:19|20)\d{2}\)/g, ' ')
    .replace(
      /\b(?:1080p|720p|480p|2160p|4k|uhd|fhd|hdrip|bluray|bdrip|webrip|web-dl|castellano|latino|vose|dual|multi|espa[nñ]ol|hevc|x264|x265|h264|h265)\b/gi,
      ' '
    )
    .replace(/[._|]+/g, ' ')
    .replace(/\s{2,}/g, ' ')
    .trim();
  return { title: cleaned || raw, year };
}

export async function enrichVodTitleDeterministic(
  rawTitle: string,
  _mediaType: 'movie' | 'series'
): Promise<SemanticTitleEnrichment> {
  const det = cleanTitleDeterministic(rawTitle);
  const changed = det.title !== String(rawTitle || '').trim();
  return {
    canonicalTitle: det.title,
    normalizedTitle: normalizeTextForDedupe(det.title),
    year: det.year,
    enriched: changed,
    durationMs: 0,
  };
}

export async function normalizeCompetitionDeterministic(
  rawCompetition: string,
  defaultSport = 'football'
): Promise<CompetitionEnrichment> {
  const raw = String(rawCompetition || '').trim();
  for (const rule of DETERMINISTIC_COMPETITION_RULES) {
    if (rule.re.test(raw)) {
      return {
        canonicalCompetition: rule.name,
        sport: rule.sport,
        enriched: rule.name !== raw,
        durationMs: 0,
      };
    }
  }
  return {
    canonicalCompetition: raw || 'Deporte en Directo',
    sport: defaultSport,
    enriched: false,
    durationMs: 0,
  };
}

export async function matchSportsEventToChannels(params: {
  title: string;
  competition: string;
  homeTeam?: string;
  awayTeam?: string;
  availableChannels: Array<{ id: string; name: string; dial: number; category?: string }>;
}): Promise<EventChannelMatchRecommendation[]> {
  const byId = new Map(params.availableChannels.map((c) => [c.id.toLowerCase(), c]));
  const hay = `${params.competition} ${params.title} ${params.homeTeam || ''} ${params.awayTeam || ''}`.toLowerCase();
  const picks: EventChannelMatchRecommendation[] = [];
  const addPick = (id: string, priorityRank: number, confidence: number, reason: string) => {
    const cleanId = id.toLowerCase();
    if (!byId.has(cleanId)) return;
    if (picks.some((p) => p.channelId === cleanId)) return;
    picks.push({ channelId: cleanId, priorityRank, confidence, reason });
  };

  // Deterministic high-precision pairing rules (DIAL 54 ALWAYS #1 for LaLiga!)
  if (
    /laliga\s*(?:ea\s*sports)?|primera\s*divisi[oó]n|barcelona|real\s*madrid|atl[eé]tico|sevilla|betis|valencia|villarreal|athletic/i.test(
      hay
    ) &&
    !/hypermotion|segunda/i.test(hay)
  ) {
    addPick(MOVISTAR_LALIGA_CHANNEL_ID, 1, 0.99, 'Priority #1 DIAL 54 · LaLiga EA Sports');
    addPick('dazn-laliga', 2, 0.92, 'Alternativa DAZN LaLiga');
    addPick('mplus-laliga2', 3, 0.85, 'Respaldo M+ LaLiga 2');
  }
  if (/hypermotion|segunda\s*divisi[oó]n/i.test(hay)) {
    addPick('mplus-hypermotion', 1, 0.95, 'LaLiga Hypermotion');
    addPick('mplus-hypermotion2', 2, 0.85, 'Respaldo Hypermotion 2');
  }
  if (/champions|europa\s*league|conference\s*league|uefa/i.test(hay)) {
    addPick('mplus-champions', 1, 0.97, 'UEFA · M+ Liga de Campeones');
    addPick('mplus-champions2', 2, 0.88, 'Respaldo M+ Liga de Campeones 2');
    addPick('mplus-canal', 3, 0.8, 'Movistar Plus+');
  }
  if (/premier\s*league|arsenal|chelsea|liverpool|manchester|tottenham/i.test(hay)) {
    addPick('dazn-1', 1, 0.93, 'Premier League · DAZN 1');
    addPick('dazn-2', 2, 0.85, 'Respaldo DAZN 2');
    addPick('uk-sky-premier', 3, 0.82, 'Sky Sports Premier League');
  }
  if (/f[oó]rmula\s*1|\bf1\b|gran\s*premio/i.test(hay)) {
    addPick('dazn-f1', 1, 0.98, 'Fórmula 1 · DAZN F1');
    addPick('uk-sky-f1', 2, 0.85, 'Respaldo Sky Sports F1');
  }
  if (/motogp|moto\s*gp/i.test(hay)) {
    addPick('dazn-1', 1, 0.94, 'MotoGP · DAZN 1');
  }
  if (/copa\s*del\s*rey|selecci[oó]n\s*espa[nñ]ola|espa[nñ]a\s*vs/i.test(hay)) {
    addPick('tdt-la1', 1, 0.94, 'RTVE La 1');
    addPick('tdt-teledeporte', 2, 0.88, 'Teledeporte RTVE');
    addPick('mplus-canal', 3, 0.82, 'Movistar Plus+');
  }
  if (/nba|euroliga|acb|baloncesto|basket|tenis|atp|wta/i.test(hay)) {
    addPick('mplus-deportes', 1, 0.92, 'M+ Deportes');
    addPick('mplus-vamos', 2, 0.86, 'M+ Vamos');
    addPick('mplus-eurosport1', 3, 0.82, 'Eurosport 1');
  }

  // Final guaranteed sports fallback so events never remain unlinked
  if (picks.length === 0) {
    addPick('mplus-vamos', 1, 0.65, 'Fallback deportivo M+ Vamos');
    addPick(MOVISTAR_LALIGA_CHANNEL_ID, 2, 0.6, 'Respaldo DIAL 54');
  }

  return picks;
}
