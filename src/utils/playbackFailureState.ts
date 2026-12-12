import type { StreamTrack } from '../types';

export function getFailureStreamKey(params: {
  isLive?: boolean;
  title?: string;
  season?: number;
  episode?: number;
  tmdbId?: number;
  channelId?: string;
}): string {
  const kind = params.isLive ? 'live' : 'vod';
  const base =
    params.channelId ||
    (params.tmdbId ? `tmdb-${params.tmdbId}` : '') ||
    (params.title || 'unknown').trim().toLowerCase();
  const epPart =
    typeof params.season === 'number' && typeof params.episode === 'number'
      ? `:s${params.season}e${params.episode}`
      : '';
  return `${kind}:${base}${epPart}`;
}

export function normalizeFailureTrackUrl(url?: string | null): string {
  const raw = String(url || '').trim();
  if (!raw) return '';
  try {
    const parsed = new URL(raw, 'https://riffantv.local');
    const nested = parsed.searchParams.get('url') || parsed.searchParams.get('target');
    if (nested) return nested.trim();
    return `${parsed.origin}${parsed.pathname}${parsed.search}`;
  } catch {
    return raw;
  }
}

export function pickNextVodBackupTrackIndex(
  tracks: StreamTrack[],
  activeTrackIndex: number,
  failedUrls: Set<string>
): number {
  if (!Array.isArray(tracks) || tracks.length <= 1) return -1;
  for (let offset = 1; offset < tracks.length; offset += 1) {
    const idx = (activeTrackIndex + offset) % tracks.length;
    const tr = tracks[idx];
    if (!tr) continue;
    const normSrc = normalizeFailureTrackUrl(tr.sourceUrl);
    const normResolved = normalizeFailureTrackUrl(tr.resolvedStreamUrl);
    if (normSrc && failedUrls.has(normSrc)) continue;
    if (normResolved && failedUrls.has(normResolved)) continue;
    return idx;
  }
  return -1;
}
