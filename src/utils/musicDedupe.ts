import type { MusicTrack } from '../types/music';

function normalizeKey(value: string | undefined): string {
  return String(value || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

export function dedupeMusicTracks(tracks: MusicTrack[]): MusicTrack[] {
  const seen = new Set<string>();
  const out: MusicTrack[] = [];
  for (const track of tracks) {
    if (!track || !track.title) continue;
    const key = track.id
      ? `id:${track.id}`
      : `${normalizeKey(track.title)}::${normalizeKey(track.artist?.name)}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(track);
  }
  return out;
}

export function encodeMusicTrackShare(track: MusicTrack): string {
  try {
    const json = JSON.stringify({
      id: track.id,
      title: track.title,
      durationSec: track.durationSec || 0,
      artist: track.artist,
      album: track.album,
      previewUrl: track.previewUrl,
      streamUrl: track.streamUrl,
    });
    const bytes = new TextEncoder().encode(json);
    let binary = '';
    for (let i = 0; i < bytes.length; i += 1) {
      binary += String.fromCharCode(bytes[i]);
    }
    return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
  } catch {
    return encodeURIComponent(track.title || track.id || '');
  }
}

export function decodeMusicTrackShare(param: string): MusicTrack | null {
  const raw = String(param || '').trim();
  if (!raw) return null;

  try {
    const b64 = raw.replace(/-/g, '+').replace(/_/g, '/');
    const padLen = (4 - (b64.length % 4)) % 4;
    const padded = b64 + '='.repeat(padLen);
    const binary = atob(padded);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) {
      bytes[i] = binary.charCodeAt(i);
    }
    const parsed = JSON.parse(new TextDecoder().decode(bytes)) as Partial<MusicTrack>;
    if (parsed && typeof parsed.title === 'string' && parsed.title.trim()) {
      return {
        id: String(parsed.id || `shared-${Date.now()}`),
        title: parsed.title,
        durationSec: Number(parsed.durationSec) || 0,
        artist: {
          id: String(parsed.artist?.id || 'artist-shared'),
          name: String(parsed.artist?.name || 'Riffan Music'),
          picture: parsed.artist?.picture,
        },
        album: {
          id: parsed.album?.id,
          title: parsed.album?.title,
          cover: parsed.album?.cover,
          coverXl: parsed.album?.coverXl,
        },
        previewUrl: parsed.previewUrl,
        streamUrl: parsed.streamUrl,
      };
    }
  } catch {
    // Fallback to JSON URI decode below
  }

  try {
    const decoded = decodeURIComponent(raw);
    if (decoded.startsWith('{')) {
      const parsed = JSON.parse(decoded) as Partial<MusicTrack>;
      if (parsed && typeof parsed.title === 'string') {
        return {
          id: String(parsed.id || `shared-${Date.now()}`),
          title: parsed.title,
          durationSec: Number(parsed.durationSec) || 0,
          artist: {
            id: String(parsed.artist?.id || 'artist-shared'),
            name: String(parsed.artist?.name || 'Riffan Music'),
            picture: parsed.artist?.picture,
          },
          album: parsed.album || {},
          previewUrl: parsed.previewUrl,
          streamUrl: parsed.streamUrl,
        };
      }
    }
  } catch {
    // Not serialized JSON
  }

  return null;
}
