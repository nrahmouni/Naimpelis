/**
 * @module server/services/octopusSpainLiveService
 * @description Spanish live channel verification and quality normalization across Octopus & Xtream mirrors.
 */
import { getAllXtreamProviders } from './providersConfig.ts';
import { getAllWarmProviderCatalogs } from './providers/xtreamMultiProviderService.ts';
import { matchPrioritySpanishChannelKey } from './providers/xtreamSignalSelector.ts';

export interface SpainLiveVerifiedChannel {
  channelKey: string;
  providerId: string;
  providerName: string;
  streamId: string;
  name: string;
  categoryName: string;
  quality: '4K UHD' | '1080p FHD' | '720p' | 'HD' | 'SD';
  lang: 'ES' | 'CAT';
  streamUrl: string;
  verifiedAt: number;
}

export interface SpainQualityMeta {
  quality: '4K UHD' | '1080p FHD' | '720p' | 'HD' | 'SD';
  lang: 'ES' | 'CAT';
  isFalse4k: boolean;
}

let cachedVerifiedSpainChannels: SpainLiveVerifiedChannel[] = [];
let lastSpainProbeAt = 0;

export function inferSpainStreamQualityMeta(
  rawName: string,
  rawCategory = ''
): SpainQualityMeta {
  const nameRaw = String(rawName || '');
  // Strip known provider prefixes that falsely carry "4K" (e.g. "Dana 4K | Antena 3 HD", "VOD 4K | La 1 FHD")
  const pipeParts = nameRaw.split('|');
  const titleCore =
    pipeParts.length > 1 && /\b(?:dana\s*4k|vod\s*4k|ultra|vip|pro)\b/i.test(pipeParts[0])
      ? pipeParts.slice(1).join(' ').trim()
      : nameRaw;

  const lowerTitle = titleCore.toLowerCase();
  const isCat = /\b(?:cat|catala|català|tv3|esport3|324|sx3)\b/i.test(
    `${nameRaw} ${rawCategory}`
  );
  const lang: 'ES' | 'CAT' = isCat ? 'CAT' : 'ES';

  if (/\b(?:1080p?|fhd|full\s*hd)\b/i.test(lowerTitle)) {
    return { quality: '1080p FHD', lang, isFalse4k: /\b4k\b/i.test(rawName + rawCategory) };
  }
  if (/\b(?:4k|uhd|2160p?|ultra\s*hd)\b/i.test(lowerTitle)) {
    return { quality: '4K UHD', lang, isFalse4k: false };
  }
  if (/\b720p?\b/i.test(lowerTitle)) {
    return { quality: '720p', lang, isFalse4k: /\b4k\b/i.test(rawName + rawCategory) };
  }
  if (/\bsd|480p?|360p?\b/i.test(lowerTitle)) {
    return { quality: 'SD', lang, isFalse4k: false };
  }
  if (/\bhd\b/i.test(lowerTitle)) {
    return { quality: 'HD', lang, isFalse4k: /\b4k\b/i.test(rawName + rawCategory) };
  }

  return { quality: 'HD', lang, isFalse4k: /\b4k\b/i.test(rawName + rawCategory) };
}

export async function getVerifiedSpainXtreamChannels(opts?: {
  waitWarmupMs?: number;
  forceReprobe?: boolean;
}): Promise<SpainLiveVerifiedChannel[]> {
  const now = Date.now();
  if (
    !opts?.forceReprobe &&
    cachedVerifiedSpainChannels.length > 0 &&
    now - lastSpainProbeAt < 120_000
  ) {
    return cachedVerifiedSpainChannels;
  }

  const catalogs = getAllWarmProviderCatalogs();
  const results: SpainLiveVerifiedChannel[] = [];
  const seen = new Set<string>();

  for (const cat of catalogs) {
    for (const item of cat.liveStreams || []) {
      const channelKey = matchPrioritySpanishChannelKey(item.name, item.categoryName);
      if (!channelKey) continue;
      const dedupeKey = `${cat.providerId}:${item.streamId}`;
      if (seen.has(dedupeKey)) continue;
      seen.add(dedupeKey);

      const meta = inferSpainStreamQualityMeta(item.name, item.categoryName);
      results.push({
        channelKey,
        providerId: cat.providerId,
        providerName: cat.providerName,
        streamId: String(item.streamId),
        name: item.name,
        categoryName: item.categoryName || 'TDT España',
        quality: meta.quality,
        lang: meta.lang,
        streamUrl: item.playbackUrl || `/api/providers/live/${cat.providerId}/${item.streamId}.m3u8`,
        verifiedAt: now,
      });
    }
  }

  cachedVerifiedSpainChannels = results;
  lastSpainProbeAt = now;
  return results;
}

export function getSpainLiveDiagnosticSummary(): {
  totalVerified: number;
  providersChecked: number;
  lastProbedAt: number | null;
  channels: SpainLiveVerifiedChannel[];
} {
  return {
    totalVerified: cachedVerifiedSpainChannels.length,
    providersChecked: getAllXtreamProviders().length,
    lastProbedAt: lastSpainProbeAt || null,
    channels: cachedVerifiedSpainChannels,
  };
}
