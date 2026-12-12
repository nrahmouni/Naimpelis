import type { ImportedTrackInput } from '../types/music';

export interface SpotifyOAuthStatus {
  configured: boolean;
  pkceMode: boolean;
  clientIdPresent?: boolean;
}

export interface ImportedOAuthPlaylist {
  id: string;
  name: string;
  description?: string;
  cover?: string;
  tracks: ImportedTrackInput[];
}

export interface FullOAuthImportResult {
  provider: 'spotify' | 'youtube_music';
  accountLabel: string;
  likedTracks: ImportedTrackInput[];
  playlists: ImportedOAuthPlaylist[];
  favoriteArtists: string[];
  favoriteGenres: string[];
  totalTracksImported: number;
}

let cleanupRegistered = false;

export function initMusicOAuthMemoryCleanup(): void {
  if (cleanupRegistered || typeof window === 'undefined') return;
  cleanupRegistered = true;
}

export async function fetchSpotifyOAuthStatus(): Promise<SpotifyOAuthStatus> {
  try {
    const res = await fetch('/api/music/oauth/spotify/status');
    if (res.ok) {
      const data = (await res.json()) as Partial<SpotifyOAuthStatus>;
      return {
        configured: Boolean(data.configured),
        pkceMode: Boolean(data.pkceMode),
        clientIdPresent: Boolean(data.clientIdPresent),
      };
    }
  } catch {
    // ignore
  }
  return { configured: false, pkceMode: true };
}

export async function connectAndImportSpotifyAccount(): Promise<FullOAuthImportResult> {
  const res = await fetch('/api/music/oauth/spotify/import', { method: 'POST' });
  if (!res.ok) {
    throw new Error(
      'La conexión directa con Spotify requiere configurar las credenciales OAuth en el servidor. Puedes importar tu archivo CSV/ZIP de Exportify al instante.'
    );
  }
  return (await res.json()) as FullOAuthImportResult;
}

export async function connectAndImportYoutubeAccount(): Promise<FullOAuthImportResult> {
  const res = await fetch('/api/music/oauth/youtube/import', { method: 'POST' });
  if (!res.ok) {
    throw new Error(
      'La conexión directa con YouTube Music requiere autorización OAuth activa. Puedes importar tu archivo CSV/JSON/ZIP de Google Takeout al instante.'
    );
  }
  return (await res.json()) as FullOAuthImportResult;
}
