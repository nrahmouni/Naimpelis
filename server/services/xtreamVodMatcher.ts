/**
 * @module server/services/xtreamVodMatcher
 * @description Matches warm Xtream VOD/Series & live sports channels from titles and sports requests.
 */
import { getAllWarmProviderCatalogs } from './providers/xtreamMultiProviderService.ts';

export interface XtreamSearchCandidate {
  id: string;
  providerId: string;
  providerName: string;
  kind: 'movie' | 'series' | 'live';
  title: string;
  streamUrl: string;
  lang: string;
  quality: string;
  score: number;
}

function normalizeTokenText(raw: string): string {
  return String(raw || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function querySearchIndexCandidates(
  titleHints: readonly string[],
  mediaType: 'movie' | 'tv' = 'movie',
  limit = 16
): XtreamSearchCandidate[] {
  const cleanHints = titleHints.map(normalizeTokenText).filter((h) => h.length >= 2);
  if (cleanHints.length === 0) return [];

  const catalogs = getAllWarmProviderCatalogs();
  const candidates: XtreamSearchCandidate[] = [];

  for (const cat of catalogs) {
    const items = mediaType === 'tv' ? cat.seriesList : cat.vodStreams;
    for (const item of items || []) {
      const normName = normalizeTokenText(item.name);
      if (!normName) continue;
      let bestScore = 0;
      for (const hint of cleanHints) {
        if (normName === hint) {
          bestScore = Math.max(bestScore, 100);
        } else if (normName.includes(hint)) {
          bestScore = Math.max(bestScore, 70);
        }
      }
      if (bestScore <= 0) continue;

      const itemId = 'streamId' in item ? item.streamId : item.seriesId;
      const streamUrl =
        'playbackUrl' in item
          ? item.playbackUrl
          : `/api/providers/series-info/${cat.providerId}/${item.seriesId}`;

      candidates.push({
        id: `${cat.providerId}-${itemId}`,
        providerId: cat.providerId,
        providerName: cat.providerName,
        kind: mediaType === 'tv' ? 'series' : 'movie',
        title: item.name,
        streamUrl,
        lang: item.langTag || 'ES',
        quality: item.qualityTag || 'HD',
        score: bestScore,
      });
    }
  }

  return candidates.sort((a, b) => b.score - a.score).slice(0, limit);
}

const KNOWN_BROADCASTER_PATTERNS: Array<{ re: RegExp; hints: string[] }> = [
  { re: /\bd\s*sports?\b|\bdirectv\b/i, hints: ['dsports', 'directv sports'] },
  { re: /\bdazn\s*la\s*liga\b/i, hints: ['dazn laliga', 'dazn la liga'] },
  { re: /\bdazn\s*f1\b/i, hints: ['dazn f1'] },
  { re: /\bdazn\b/i, hints: ['dazn', 'dazn 1', 'dazn 2'] },
  { re: /\bmovistar\s*(?:la\s*liga|liga\s*de\s*campeones|campeones|vamos|deportes|plus)?\b|\bm\.\s*laliga\b/i, hints: ['movistar laliga', 'movistar campeones', 'vamos'] },
  { re: /\bteledeporte\b|\btdp\b/i, hints: ['teledeporte', 'tdp'] },
  { re: /\btve\s*1\b|\bla\s*1\b/i, hints: ['la 1', 'tve 1'] },
  { re: /\bespn\b/i, hints: ['espn', 'espn 2'] },
  { re: /\btnt\s*sports?\b/i, hints: ['tnt sports'] },
  { re: /\bgol\s*play\b/i, hints: ['gol play'] },
  { re: /\bbein\s*sports?\b/i, hints: ['bein sports'] },
  { re: /\bfox\s*sports?\b/i, hints: ['fox sports'] },
];

export function extractXtreamLiveHintsFromSportsRequest(
  sourceUrl: string,
  label = '',
  title = ''
): string[] {
  const combined = `${label} ${title} ${sourceUrl}`;
  const out: string[] = [];
  const seen = new Set<string>();

  const pushHint = (h: string) => {
    const clean = h.trim();
    const low = clean.toLowerCase();
    if (!low || seen.has(low)) return;
    seen.add(low);
    out.push(clean);
  };

  for (const { re, hints } of KNOWN_BROADCASTER_PATTERNS) {
    if (re.test(combined)) {
      for (const h of hints) pushHint(h);
    }
  }

  for (const seg of String(label || '').split(/[·|/\-–]+/)) {
    const cleaned = seg
      .replace(/\b(?:live|en directo|directo|fhd|hd|uhd|4k|sd|es|lat|en|server|servidor)\b/gi, '')
      .trim();
    if (cleaned.length >= 3) {
      pushHint(cleaned);
    }
  }

  if (title.trim().length >= 3) {
    pushHint(title.trim());
  }

  return out;
}
