/**
 * @module server/services/canonicalChannelSeal
 * @description Server-side strict channel identity seal + 30-min WrongChannelQuarantine registry.
 * Prevents cross-channel failover, wrong multiplex leakage (LaLiga vs LaLiga 2),
 * and quarantines cross-wired or slate-locked upstreams.
 */
import { LruTtlCache } from '../utils/lruCache.ts';
import {
  createCanonicalChannelSeal,
  extractMultiplexNumber,
  filterTracksByStrictChannelSeal,
  isForeignVariantChannel,
  isTrackMatchingChannelSeal,
  normalizeChannelIdentitySlug,
  type CanonicalChannelSeal,
  type SealTrackCandidate,
} from '../../src/shared/canonicalChannelSeal.ts';

export {
  createCanonicalChannelSeal,
  extractMultiplexNumber,
  filterTracksByStrictChannelSeal,
  isForeignVariantChannel,
  isTrackMatchingChannelSeal,
  normalizeChannelIdentitySlug,
  type CanonicalChannelSeal,
  type SealTrackCandidate,
};

export interface WrongChannelQuarantineEntry {
  sourceKey: string;
  canonicalSlug: string;
  reason: string;
  quarantinedAt: number;
  expiresAt: number;
}

const WRONG_CHANNEL_QUARANTINE_TTL_MS = 30 * 60 * 1000;
const wrongChannelQuarantine = new LruTtlCache<string, WrongChannelQuarantineEntry>(
  1000,
  WRONG_CHANNEL_QUARANTINE_TTL_MS
);

function buildQuarantineKey(canonicalSlug: string, sourceUrl: string): string {
  const cleanSrc = String(sourceUrl || '').trim().replace(/[?#].*$/, '');
  return `${canonicalSlug.toLowerCase()}::${cleanSrc.toLowerCase()}`;
}

export function quarantineWrongChannelSource(
  canonicalSlug: string,
  sourceUrl: string,
  reason: string,
  ttlMs = WRONG_CHANNEL_QUARANTINE_TTL_MS
): WrongChannelQuarantineEntry {
  const key = buildQuarantineKey(canonicalSlug, sourceUrl);
  const now = Date.now();
  const entry: WrongChannelQuarantineEntry = {
    sourceKey: key,
    canonicalSlug,
    reason,
    quarantinedAt: now,
    expiresAt: now + ttlMs,
  };
  wrongChannelQuarantine.set(key, entry, ttlMs);
  return entry;
}

export function isSourceQuarantined(canonicalSlug: string, sourceUrl: string): boolean {
  const cleanSrc = String(sourceUrl || '').trim();
  if (!cleanSrc) return false;
  const key = buildQuarantineKey(canonicalSlug, cleanSrc);
  const entry = wrongChannelQuarantine.get(key);
  if (!entry) return false;
  if (Date.now() > entry.expiresAt) {
    wrongChannelQuarantine.delete(key);
    return false;
  }
  return true;
}

export function clearWrongChannelQuarantine(canonicalSlug?: string, sourceUrl?: string): void {
  if (!canonicalSlug || !sourceUrl) {
    wrongChannelQuarantine.clear();
    return;
  }
  wrongChannelQuarantine.delete(buildQuarantineKey(canonicalSlug, sourceUrl));
}

export function getWrongChannelQuarantineCount(): number {
  return wrongChannelQuarantine.size;
}

/**
 * Enforces strict channel identity and excludes quarantined wrong-channel / slate sources.
 */
export function enforceStrictChannelSelection<T extends SealTrackCandidate>(
  seal: CanonicalChannelSeal,
  tracks: T[]
): { accepted: T[]; rejected: Array<{ track: T; reason: string }> } {
  const accepted: T[] = [];
  const rejected: Array<{ track: T; reason: string }> = [];

  for (const track of tracks || []) {
    const src = String(
      track.resolvedStreamUrl || track.sourceUrl || track.streamUrl || track.url || ''
    ).trim();
    if (src && isSourceQuarantined(seal.canonicalSlug, src)) {
      rejected.push({ track, reason: 'wrong_channel_quarantined' });
      continue;
    }
    if (!isTrackMatchingChannelSeal(seal, track)) {
      rejected.push({ track, reason: 'canonical_channel_seal_mismatch' });
      continue;
    }
    accepted.push(track);
  }

  return { accepted, rejected };
}
