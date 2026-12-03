/**
 * @module server/services/octopusSpainLiveService
 * @description Spanish Live TV & Sports channel prioritizer and orchestrator.
 * Enforces dynamic Health-Based Scoring and eliminates artificial favoritism for dana4k.
 * Prioritizes low-latency verified HLS sources (Ultra VIP, Octopus, VOD 4K, 24TV)
 * and guarantees diverse provider distribution across primary and backup slots.
 */

import { getProviderDiversityKey } from './liveSignalOrchestrator.ts';
import { isProviderCircuitOpen } from './providerCircuitBreaker.ts';

export const PROVIDER_PRIORITY_ORDER: readonly string[] = [
  'ultra-vip',   // Más rápido y estable según pruebas reales
  'octopus',
  'vod4k',
  '24tv',
  'primary',
  'dana4k',      // Bajar de prioridad (auth OK pero muchos timeouts de vídeo)
  'adtupac',
  '2m2h',
  'active-cdns',
  'sult-vo',
];

export function normalizeProviderId(idOrKey: string): string {
  const clean = String(idOrKey || '').trim().toLowerCase();
  if (clean.includes('ultra-vip') || clean.includes('ultravip')) return 'ultra-vip';
  if (clean.includes('octopus')) return 'octopus';
  if (clean.includes('vod-4k') || clean.includes('vod4k')) return 'vod4k';
  if (clean.includes('24tv')) return '24tv';
  if (clean.includes('dana')) return 'dana4k';
  if (clean.includes('adtupac')) return 'adtupac';
  if (clean.includes('2m2h')) return '2m2h';
  if (clean.includes('active-cdn') || clean.includes('activecdns')) return 'active-cdns';
  if (clean.includes('sult-vo') || clean.includes('sultvo')) return 'sult-vo';
  return clean || 'primary';
}

export function getProviderPriorityRank(providerId: string): number {
  const norm = normalizeProviderId(providerId);
  const idx = PROVIDER_PRIORITY_ORDER.indexOf(norm);
  return idx !== -1 ? idx : 99;
}

export interface LiveTrackQualityItem {
  id: string;
  label?: string;
  lang?: string;
  quality?: string;
  sourceUrl: string;
  resolvedStreamUrl?: string;
  resolverType?: string;
  health?: {
    status?: 'up' | 'degraded' | 'down' | 'unknown';
    latencyMs?: number;
    failCount?: number;
    qoeFailures?: number;
    videoCodec?: string;
  };
}

/**
 * Health & Speed Scoring without artificial dana4k favoritism.
 * Higher score = higher priority in playlist.
 */
export function calculateTrackLiveScore(track: LiveTrackQualityItem): number {
  let score = 1000;

  const providerKey = getProviderDiversityKey(track);
  const normProv = normalizeProviderId(providerKey);

  // Circuit breaker penalty
  if (isProviderCircuitOpen(providerKey)) {
    score -= 800;
  }

  // Health status base
  const status = track.health?.status || 'unknown';
  if (status === 'up') score += 300;
  else if (status === 'degraded') score -= 150;
  else if (status === 'down') score -= 600;

  // Latency penalty
  const latency = track.health?.latencyMs ?? 150;
  if (latency > 0) {
    score -= Math.min(300, Math.round(latency / 10));
  }

  // Provider priority based on real-world reliability (Ultra-VIP, Octopus, VOD4K first)
  const provRank = getProviderPriorityRank(normProv);
  score += Math.max(0, 300 - provRank * 35);

  // Resolution & codec bonus: low-latency 1080p FHD H.264
  const hay = `${track.label || ''} ${track.quality || ''} ${track.sourceUrl || ''}`.toLowerCase();
  if (hay.includes('1080') || hay.includes('fhd')) {
    score += 180;
  } else if (hay.includes('720') || hay.includes('hd')) {
    score += 120;
  } else if (hay.includes('4k') || hay.includes('uhd')) {
    // 4K has higher bitrates and occasional mobile codec stutter; modest bonus
    score += 100;
  }

  // Penalize heavy HEVC on general web platforms
  if (/\b(?:hevc|h\.?265|x265)\b/.test(hay)) {
    score -= 40;
  }

  // Native HLS bonus
  if (track.sourceUrl.includes('.m3u8') || track.resolverType === 'direct_hls' || track.resolverType === 'tdt_hls') {
    score += 80;
  }

  return score;
}

/**
 * Sorts live tracks by actual quality, speed, and health, enforcing provider diversity
 * so that single providers with multiple redundant streams don't crowd out backups.
 */
export function sortTracksByQualityAndSpeed<T extends LiveTrackQualityItem>(tracks: T[]): T[] {
  if (!Array.isArray(tracks) || tracks.length <= 1) return tracks;

  const scored = tracks.map((tr, originalIndex) => ({
    track: tr,
    score: calculateTrackLiveScore(tr),
    provider: normalizeProviderId(getProviderDiversityKey(tr)),
    originalIndex,
  }));

  scored.sort((a, b) => b.score - a.score || a.originalIndex - b.originalIndex);

  // Diversity pass: place the top track of each distinct provider first
  const primaryDiverse: typeof scored = [];
  const secondaryOverflow: typeof scored = [];
  const seenProviders = new Set<string>();

  for (const item of scored) {
    if (!seenProviders.has(item.provider)) {
      seenProviders.add(item.provider);
      primaryDiverse.push(item);
    } else {
      secondaryOverflow.push(item);
    }
  }

  return [...primaryDiverse, ...secondaryOverflow].map((item) => item.track);
}
