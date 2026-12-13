import { isRetiredMovistarLaLigaOctopusSignal } from '../../shared/retiredLiveSignals';
/**
 * Shared Smart TV / Tizen track ranking, failure blacklisting (20 min TTL),
 * and good-track memory helpers.
 */

export const TV_BAD_TRACKS_STORAGE_KEY = 'riffan_tv_bad_tracks_v1';
export const TV_GOOD_TRACK_STORAGE_KEY = 'riffan_tv_good_track_v1';
export const TV_BAD_TRACK_TTL_MS = 20 * 60 * 1000;

export interface TvBadTrackEntry {
  expiresAt: number;
  reason?: string;
}

export interface TvRankableTrack {
  id?: string;
  label?: string;
  quality?: string;
  lang?: string;
  sourceUrl: string;
  resolverType?: string;
}

function getSafeStorage(): Storage | null {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage;
    }
  } catch {
    // ignore storage errors on restricted TV sandboxes
  }
  return null;
}

export function extractTvTrackHostKey(rawUrl: string): string {
  const raw = String(rawUrl || '').trim();
  if (!raw) return '';
  if (raw.startsWith('/api/belix/stream/')) {
    return 'belix-stream';
  }
  if (raw.startsWith('/api/providers/live/')) {
    const parts = raw.split('/');
    return `prov-${parts[4] || 'unknown'}`;
  }
  if (raw.startsWith('/api/hls-proxy') || raw.startsWith('/api/ts-proxy') || raw.startsWith('/api/dvb-live')) {
    try {
      const parsed = new URL(raw, 'http://localhost');
      const inner = parsed.searchParams.get('url');
      if (inner) return extractTvTrackHostKey(inner);
    } catch {
      return raw.slice(0, 64);
    }
  }
  try {
    const u = new URL(raw, 'http://localhost');
    return u.host || raw.slice(0, 64);
  } catch {
    return raw.slice(0, 64);
  }
}

export function isTargetMovistarLaLigaChannel(
  channelIdOrName?: string,
  dial?: number
): boolean {
  if (dial === 54) return true;
  const raw = String(channelIdOrName || '').trim().toLowerCase();
  if (!raw) return false;
  if (raw === 'mplus-laliga') return true;
  return (
    /(?:movistar\s*laliga|m\+\s*laliga|dial\s*54)/i.test(raw) &&
    !/(?:movistar\s*laliga|m\+\s*laliga)\s*(?:[2-9]|1\d)\b/i.test(raw)
  );
}

export function isPriorityMovistarLaLigaVod4kTrack(
  channelIdOrName: string | undefined,
  track: Pick<TvRankableTrack, 'id' | 'label' | 'sourceUrl'>,
  dial?: number
): boolean {
  const src = String(track.sourceUrl || '').trim();
  const id = String(track.id || '').trim().toLowerCase();
  const label = String(track.label || '').trim();
  const isExactVod4kTrack =
    /\/api\/providers\/live\/vod-4k\/397519(?:\.m3u8)?$/i.test(src) ||
    id === 'mlaliga-vod4k' ||
    id.endsWith('-mlaliga-vod4k') ||
    /M\+\s*LaLiga\s*FHD\s*·\s*VOD\s*4K/i.test(label);
  if (!isExactVod4kTrack) return false;
  return isTargetMovistarLaLigaChannel(channelIdOrName, dial) || /M\+\s*LaLiga/i.test(label) || id.includes('mlaliga');
}

export function isHevcOr4kTrackCandidate(track: Pick<TvRankableTrack, 'id' | 'label' | 'quality' | 'sourceUrl'>): boolean {
  if (isPriorityMovistarLaLigaVod4kTrack('mplus-laliga', track)) {
    return false;
  }
  const text = `${track.label || ''} ${track.quality || ''}`;
  return /\b(?:hevc|h\.?265|x265|4k|uhd|2160)\b/i.test(text);
}

export function readTvBadTrackMap(nowMs = Date.now(), storage: Storage | null = getSafeStorage()): Record<string, TvBadTrackEntry> {
  if (!storage) return {};
  try {
    const raw = storage.getItem(TV_BAD_TRACKS_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, TvBadTrackEntry>;
    if (!parsed || typeof parsed !== 'object') return {};
    const active: Record<string, TvBadTrackEntry> = {};
    let changed = false;
    for (const [k, v] of Object.entries(parsed)) {
      if (v && typeof v.expiresAt === 'number' && v.expiresAt > nowMs) {
        active[k] = v;
      } else {
        changed = true;
      }
    }
    if (changed) {
      storage.setItem(TV_BAD_TRACKS_STORAGE_KEY, JSON.stringify(active));
    }
    return active;
  } catch {
    return {};
  }
}

export function buildTvBadTrackKey(channelId: string, sourceUrl: string): string {
  const ch = String(channelId || 'live').trim().toLowerCase() || 'live';
  const hostKey = extractTvTrackHostKey(sourceUrl);
  return hostKey ? `${ch}|${hostKey}` : '';
}

export function isTvTrackBlacklisted(
  channelId: string,
  sourceUrl: string,
  nowMs = Date.now(),
  storage: Storage | null = getSafeStorage()
): boolean {
  const key = buildTvBadTrackKey(channelId, sourceUrl);
  if (!key) return false;
  const map = readTvBadTrackMap(nowMs, storage);
  const entry = map[key];
  return Boolean(entry && entry.expiresAt > nowMs);
}

export function recordTvTrackFailure(
  channelId: string,
  sourceUrl: string,
  reason = 'tv_playback_error',
  ttlMs = TV_BAD_TRACK_TTL_MS,
  nowMs = Date.now(),
  storage: Storage | null = getSafeStorage()
): void {
  if (!storage) return;
  const key = buildTvBadTrackKey(channelId, sourceUrl);
  if (!key) return;
  try {
    const map = readTvBadTrackMap(nowMs, storage);
    map[key] = { expiresAt: nowMs + ttlMs, reason: String(reason || '').slice(0, 60) };
    storage.setItem(TV_BAD_TRACKS_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // ignore quota errors
  }
}

export function clearTvChannelBadTracks(
  channelId: string,
  storage: Storage | null = getSafeStorage()
): void {
  if (!storage) return;
  const prefix = `${String(channelId || '').trim().toLowerCase()}|`;
  if (!prefix || prefix === '|') return;
  try {
    const map = readTvBadTrackMap(Date.now(), storage);
    let changed = false;
    for (const k of Object.keys(map)) {
      if (k.startsWith(prefix)) {
        delete map[k];
        changed = true;
      }
    }
    if (changed) {
      storage.setItem(TV_BAD_TRACKS_STORAGE_KEY, JSON.stringify(map));
    }
  } catch {
    // ignore
  }
}

export function getTvSavedGoodTrackIndex(
  channelId: string,
  storage: Storage | null = getSafeStorage()
): number | null {
  if (!storage || !channelId) return null;
  try {
    const raw = storage.getItem(TV_GOOD_TRACK_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Record<string, number>;
    const idx = parsed?.[channelId];
    return typeof idx === 'number' && Number.isInteger(idx) && idx >= 0 ? idx : null;
  } catch {
    return null;
  }
}

export function saveTvGoodTrackIndex(
  channelId: string,
  index: number,
  storage: Storage | null = getSafeStorage()
): void {
  if (!storage || !channelId || !Number.isInteger(index) || index < 0) return;
  try {
    const raw = storage.getItem(TV_GOOD_TRACK_STORAGE_KEY);
    const parsed = raw ? ((JSON.parse(raw) as Record<string, number>) || {}) : {};
    parsed[channelId] = index;
    storage.setItem(TV_GOOD_TRACK_STORAGE_KEY, JSON.stringify(parsed));
  } catch {
    // ignore
  }
}

export function rankTdtTracksForTv<T extends TvRankableTrack>(
  channelId: string,
  tracks: T[],
  options?: {
    preferredIndex?: number;
    nowMs?: number;
    storage?: Storage | null;
  }
): Array<{ tr: T; origIdx: number }> {
  const nowMs = options?.nowMs ?? Date.now();
  const storage = options?.storage !== undefined ? options.storage : getSafeStorage();
  const preferredIdx = options?.preferredIndex;
  const savedGoodIdx = getTvSavedGoodTrackIndex(channelId, storage);

  return tracks
    .map((tr, origIdx) => ({ tr, origIdx }))
    .filter(({tr}) => !isRetiredMovistarLaLigaOctopusSignal(tr, isTargetMovistarLaLigaChannel(channelId) ? 'mplus-laliga' : channelId))
    .sort((a, b) => {
      const score = (entry: { tr: T; origIdx: number }): number => {
        const blacklisted = isTvTrackBlacklisted(channelId, entry.tr.sourceUrl, nowMs, storage);
        if (blacklisted) return -10_000 + (tracks.length - entry.origIdx);

        if (typeof preferredIdx === 'number' && preferredIdx > 0 && entry.origIdx === preferredIdx) {
          return 50_000;
        }
        if (isPriorityMovistarLaLigaVod4kTrack(channelId, entry.tr)) {
          return 25_000 + (tracks.length - entry.origIdx);
        }
        const heavy = isHevcOr4kTrackCandidate(entry.tr);
        if (heavy) return -2_000 + (tracks.length - entry.origIdx);

        let s = 1_000 + (tracks.length - entry.origIdx);
        if (savedGoodIdx !== null && entry.origIdx === savedGoodIdx) {
          s += 5_000;
        }
        if (entry.origIdx === (preferredIdx ?? 0)) {
          s += 500;
        }
        return s;
      };
      return score(b) - score(a);
    });
}
