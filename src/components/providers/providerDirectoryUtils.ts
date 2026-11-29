import type { SpanishTdtChannel } from '../../types';
import type { ChinaSportRegionFilter } from '../../types/providers';

export type ProviderLangFilter = 'ALL' | 'ES' | 'VOSE' | 'LAT' | 'EN' | 'HK_TW';
export type ProviderSortMode = 'quality' | 'castellano';

export function scoreProviderQuality(name: string, categoryName: string): number {
  const hay = `${name} ${categoryName}`.toLowerCase();
  if (/\b(?:4k|uhd|2160p?|ultra\s*hd)\b/.test(hay)) return 400;
  if (/\b(?:1080p?|fhd|full\s*hd|hevc|bluray)\b/.test(hay)) return 300;
  if (/\b(?:720p?|hd\+)\b/.test(hay)) return 200;
  if (/\bhd\b/.test(hay)) return 160;
  if (/\b(?:sd|480p?|360p?)\b/.test(hay)) return 100;
  return 160;
}

export function getProviderQualityTag(score: number): string {
  if (score >= 400) return '4K UHD';
  if (score >= 300) return '1080p';
  if (score >= 200) return '720p';
  if (score <= 100) return 'SD';
  return 'HD';
}

export function inferProviderLangBucket(
  name: string,
  categoryName: string
): Exclude<ProviderLangFilter, 'ALL'> {
  const hay = `${name} ${categoryName}`.toLowerCase();
  if (/\b(?:vose|subtitul|sub\s*esp|dual\s*sub)\b/.test(hay)) return 'VOSE';
  if (/\b(?:hk|hong\s*kong|now\s*sports|now\s*player|tw|taiwan|taiwán|elta|hami|mod)\b/.test(hay)) {
    return 'HK_TW';
  }
  if (/\b(?:lat|latino|latin|mexico|méxico|argentina|colombia)\b/.test(hay)) return 'LAT';
  if (/\b(?:en|eng|english|uk|usa|us|sky\s*sports|tnt\s*sports|premier)\b/.test(hay)) return 'EN';
  return 'ES';
}

export function getCardLangLabel(name: string, categoryName: string, langTag?: string): string {
  if (langTag) {
    const up = langTag.toUpperCase();
    if (
      up === 'ES' ||
      up === 'CAT' ||
      up === 'LAT' ||
      up === 'VOSE' ||
      up === 'EN' ||
      up === 'HK' ||
      up === 'TW' ||
      up === 'ZH'
    ) {
      return up;
    }
  }
  const bucket = inferProviderLangBucket(name, categoryName);
  return bucket === 'HK_TW' ? 'HK/TW' : bucket;
}

export function sortByQualityOrCastellano<T extends { name: string; categoryName: string }>(
  items: T[],
  mode: ProviderSortMode
): T[] {
  return [...items].sort((a, b) => {
    const qA = scoreProviderQuality(a.name, a.categoryName);
    const qB = scoreProviderQuality(b.name, b.categoryName);
    const esA = inferProviderLangBucket(a.name, a.categoryName) === 'ES' ? 1 : 0;
    const esB = inferProviderLangBucket(b.name, b.categoryName) === 'ES' ? 1 : 0;
    if (mode === 'castellano') {
      if (esB !== esA) return esB - esA;
      return qB - qA;
    }
    if (qB !== qA) return qB - qA;
    return esB - esA;
  });
}

export function filterChinaSportChannels(
  channels: SpanishTdtChannel[],
  region: ChinaSportRegionFilter,
  query: string
): SpanishTdtChannel[] {
  const cleanQ = query.trim().toLowerCase();
  return channels.filter((ch) => {
    const code = String(ch.countryCode || '').toUpperCase();
    if (region !== 'ALL' && code !== region) {
      return false;
    }
    if (!cleanQ) return true;
    const hay = `${ch.name} ${ch.network || ''} ${ch.description || ''} ${ch.shortMark || ''} ${code}`.toLowerCase();
    return hay.includes(cleanQ);
  });
}

export function getChinaSportRegionLabel(countryCode?: string): string {
  const code = String(countryCode || '').toUpperCase();
  if (code === 'HK') return 'Hong Kong';
  if (code === 'TW') return 'Taiwán';
  if (code === 'CN' || code === 'ZH') return 'China (中文)';
  return 'Asia';
}
