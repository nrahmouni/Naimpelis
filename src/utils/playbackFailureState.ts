import type { StreamTrack } from '../types';

export function normalizeFailureTrackUrl(rawUrl?: string): string {
  const s = String(rawUrl || '').trim();
  if (!s) return '';
  return s.replace(/([?&])remux=1(?:&|$)/gi, '$1').replace(/[?&]$/, '');
}

export function getFailureStreamKey(input: {
  isLive?: boolean;
  title?: string;
  season?: number;
  episode?: number;
  tracks?: Array<{ sourceUrl?: string }>;
  rawSourceUrl?: string;
}): string {
  const normTitle = String(input.title || '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
  if (input.isLive) {
    return normTitle || 'live-stream';
  }
  if (normTitle) {
    const s = Number.isFinite(input.season) && (input.season || 0) > 0 ? Math.floor(input.season!) : 0;
    const e = Number.isFinite(input.episode) && (input.episode || 0) > 0 ? Math.floor(input.episode!) : 0;
    return `vod:${normTitle}:${s}:${e}`;
  }
  const firstTrackUrl = normalizeFailureTrackUrl(input.tracks?.[0]?.sourceUrl);
  return firstTrackUrl || normalizeFailureTrackUrl(input.rawSourceUrl) || 'vod-stream';
}

export function pickNextVodBackupTrackIndex(
  tracks: StreamTrack[],
  activeTrackIndex: number,
  failedUrls: ReadonlySet<string>
): number {
  if (!Array.isArray(tracks) || tracks.length <= 1) return -1;
  const currentTrack = tracks[activeTrackIndex];
  const currentLang = String(currentTrack?.lang || '').toUpperCase();

  const isNonNative = (tr: StreamTrack) =>
    tr.resolverType === 'web_embed' ||
    tr.resolverType === 'youtube' ||
    tr.resolverType === 'cloud_browser';

  const isUnfailed = (tr: StreamTrack, idx: number) => {
    if (idx === activeTrackIndex) return false;
    const normSource = normalizeFailureTrackUrl(tr.sourceUrl);
    const normResolved = normalizeFailureTrackUrl(tr.resolvedStreamUrl);
    if (normSource && failedUrls.has(normSource)) return false;
    if (normResolved && failedUrls.has(normResolved)) return false;
    return true;
  };

  const candidates = tracks
    .map((tr, idx) => ({ tr, idx }))
    .filter(({ tr, idx }) => isUnfailed(tr, idx) && Boolean(currentLang) && String(tr.lang || '').toUpperCase() === currentLang);

  const preferred =
    candidates.find(
      ({ tr }) =>
        !isNonNative(tr) &&
        tr.resolverType !== 'direct_mp4' &&
        String(tr.lang || '').toUpperCase() === currentLang
    ) ||
    candidates.find(({ tr }) => !isNonNative(tr) && tr.resolverType !== 'direct_mp4') ||
    candidates.find(
      ({ tr }) => !isNonNative(tr) && String(tr.lang || '').toUpperCase() === currentLang
    ) ||
    candidates.find(({ tr }) => !isNonNative(tr));

  return preferred ? preferred.idx : -1;
}
