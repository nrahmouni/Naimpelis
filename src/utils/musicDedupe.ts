import type { MusicTrack } from '../types/music';

export function decodeMusicTrackShare(encoded: string): MusicTrack | null {
  const raw = String(encoded || '').trim();
  if (!raw) return null;
  try {
    const normalized = raw.replace(/-/g, '+').replace(/_/g, '/');
    const pad = normalized.length % 4 === 0 ? '' : '='.repeat(4 - (normalized.length % 4));
    const binary = atob(normalized + pad);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) {
      bytes[i] = binary.charCodeAt(i);
    }
    const jsonStr = new TextDecoder().decode(bytes);
    const parsed = JSON.parse(jsonStr) as {
      id?: string;
      title?: string;
      t?: string;
      artist?: string | { id?: string; name?: string };
      a?: string;
      album?: string | { id?: string; title?: string; cover?: string };
      cover?: string;
      c?: string;
      durationSec?: number;
      youtubeVideoId?: string;
      v?: string;
      streamUrl?: string;
      source?: MusicTrack['source'];
    };
    const title = parsed.title || parsed.t;
    if (!title) return null;
    const artistName =
      typeof parsed.artist === 'string'
        ? parsed.artist
        : parsed.artist?.name || parsed.a || 'Artista';
    const artistId =
      typeof parsed.artist === 'object' && parsed.artist?.id
        ? parsed.artist.id
        : `artist-${artistName.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;
    const cover =
      parsed.cover ||
      parsed.c ||
      (typeof parsed.album === 'object' ? parsed.album?.cover : '') ||
      '';
    const albumTitle =
      typeof parsed.album === 'string'
        ? parsed.album
        : parsed.album?.title || title;
    const albumId =
      typeof parsed.album === 'object' && parsed.album?.id
        ? parsed.album.id
        : `album-${albumTitle.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;
    const ytId = parsed.youtubeVideoId || parsed.v;
    return {
      id: parsed.id || (ytId ? `yt-${ytId}` : `shared-${Date.now()}`),
      title,
      artist: { id: artistId, name: artistName },
      album: { id: albumId, title: albumTitle, cover },
      durationSec: typeof parsed.durationSec === 'number' ? parsed.durationSec : 0,
      youtubeVideoId: ytId,
      streamUrl: parsed.streamUrl,
      source: parsed.source || 'youtube_music',
    };
  } catch {
    return null;
  }
}
