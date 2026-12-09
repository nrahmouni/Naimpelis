import { auth } from '../firebase';
import type { MusicTrack } from '../types/music';

export const YOUTUBE_READONLY_SCOPE = 'https://www.googleapis.com/auth/youtube.readonly';

export interface OAuthImportedPlaylist {
  id: string;
  name: string;
  description: string;
  cover?: string;
  tracks: MusicTrack[];
}

export interface FullOAuthImportResult {
  ok: boolean;
  provider: 'spotify' | 'youtube_music';
  accountLabel: string;
  likedTracks: MusicTrack[];
  playlists: OAuthImportedPlaylist[];
  favoriteArtists: string[];
  favoriteGenres: string[];
  totalTracksImported: number;
  error?: string;
}

export interface SpotifyOAuthStatus {
  configured: boolean;
  pkceMode?: boolean;
  activeCallbackUrl: string;
  devCallbackUrl: string;
  scopes: string[];
}

export const YOUTUBE_PROVIDER_CUSTOM_PARAMS = {
  prompt: 'consent select_account',
  include_granted_scopes: 'false',
} as const;

// Tokens held strictly in JS memory (never persisted in localStorage/sessionStorage)
let cachedSpotifySessionToken: string | null = null;
let authListenerInitialized = false;

export function initMusicOAuthMemoryCleanup(): void {
  if (authListenerInitialized || typeof window === 'undefined') return;
  authListenerInitialized = true;
  auth.onAuthStateChanged((user) => {
    if (!user) {
      cachedSpotifySessionToken = null;
    }
  });
}

export async function fetchSpotifyOAuthStatus(): Promise<SpotifyOAuthStatus> {
  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  const res = await fetch(
    `/api/music/oauth/spotify/status?origin=${encodeURIComponent(origin)}`,
    { cache: 'no-store' }
  );
  if (!res.ok) {
    throw new Error('No se pudo consultar el estado de Spotify OAuth.');
  }
  const data = (await res.json()) as {
    configured?: boolean;
    pkceMode?: boolean;
    activeCallbackUrl?: string;
    devCallbackUrl?: string;
    scopes?: string[];
  };
  return {
    configured: Boolean(data?.configured),
    pkceMode: Boolean(data?.pkceMode),
    activeCallbackUrl: String(data?.activeCallbackUrl || ''),
    devCallbackUrl: String(data?.devCallbackUrl || ''),
    scopes: Array.isArray(data?.scopes) ? data.scopes : [],
  };
}

export async function connectAndImportYoutubeAccount(): Promise<FullOAuthImportResult> {
  initMusicOAuthMemoryCleanup();
  throw new Error(
    'El inicio de sesión con Google/YouTube está desactivado en modo servidor propio. Usa la pestaña "Enlace" para importar cualquier playlist pública de YouTube sin credenciales.'
  );
}

export async function connectAndImportSpotifyAccount(): Promise<FullOAuthImportResult> {
  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  const urlRes = await fetch(
    `/api/music/oauth/spotify/url?origin=${encodeURIComponent(origin)}`,
    { cache: 'no-store' }
  );
  const urlData = (await urlRes.json().catch(() => null)) as {
    url?: string;
    error?: string;
  } | null;
  if (!urlRes.ok || !urlData?.url) {
    throw new Error(
      urlData?.error || 'Spotify OAuth no está configurado en el servidor todavía.'
    );
  }

  const popup = window.open(
    String(urlData.url),
    'riffan_spotify_oauth',
    'width=540,height=740,menubar=no,toolbar=no,status=no'
  );

  if (!popup) {
    throw new Error(
      'El navegador bloqueó el popup de Spotify. Permite ventanas emergentes e inténtalo de nuevo.'
    );
  }

  const sessionToken = await new Promise<string>((resolve, reject) => {
    let settled = false;

    const cleanup = () => {
      window.removeEventListener('message', onMessage);
      window.clearInterval(closedPoll);
      window.clearTimeout(timeoutTimer);
    };

    const fail = (msg: string) => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(new Error(msg));
    };

    const onMessage = (event: MessageEvent) => {
      const msgOrigin = String(event.origin || '');
      if (msgOrigin !== window.location.origin) return;

      const payloadData = event.data as {
        type?: string;
        sessionToken?: string;
        error?: string;
      } | null;

      if (payloadData?.type === 'SPOTIFY_OAUTH_SUCCESS' && payloadData.sessionToken) {
        if (settled) return;
        settled = true;
        cleanup();
        resolve(String(payloadData.sessionToken));
      } else if (payloadData?.type === 'SPOTIFY_OAUTH_ERROR') {
        fail(String(payloadData.error || 'No se completó el inicio de sesión en Spotify.'));
      }
    };

    const closedPoll = window.setInterval(() => {
      try {
        if (popup.closed && !settled) {
          fail('Has cerrado la ventana de Spotify antes de completar la conexión.');
        }
      } catch {
        // Cross-origin popup check can throw momentarily while redirecting
      }
    }, 500);

    const timeoutTimer = window.setTimeout(() => {
      fail('Se agotó el tiempo de espera al conectar con Spotify.');
    }, 180_000);

    window.addEventListener('message', onMessage);
  });

  cachedSpotifySessionToken = sessionToken;

  const importRes = await fetch('/api/music/oauth/spotify/import', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${cachedSpotifySessionToken}`,
      'Content-Type': 'application/json',
    },
  });

  const payload = (await importRes.json().catch(() => null)) as FullOAuthImportResult | null;
  if (!importRes.ok || !payload?.ok) {
    cachedSpotifySessionToken = null;
    throw new Error(
      payload?.error || 'No se pudieron importar tus canciones y gustos de Spotify.'
    );
  }

  return payload;
}
