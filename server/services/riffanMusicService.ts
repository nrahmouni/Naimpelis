export interface MusicCatalogTrack {
  id: string;
  title: string;
  artist: { id: string; name: string; picture?: string };
  album: { id: string; title: string; cover?: string; coverXl?: string };
  durationSec: number;
  previewUrl?: string;
  streamUrl?: string;
  genre?: string;
  year?: string;
}

export interface MusicCatalogSearchResult {
  tracks: MusicCatalogTrack[];
  artists: Array<{ id: string; name: string; picture?: string }>;
  albums: Array<{ id: string; title: string; cover?: string; artistName?: string }>;
  playlists: Array<{ id: string; title: string; cover?: string; trackCount?: number }>;
}

export async function searchMusicCatalog(
  rawQuery: string,
  _kind: 'all' | 'track' | 'artist' | 'album' | 'playlist' = 'all'
): Promise<MusicCatalogSearchResult> {
  const query = String(rawQuery || '').trim();
  if (!query) {
    return { tracks: [], artists: [], albums: [], playlists: [] };
  }

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 4500);
    const url = `https://itunes.apple.com/search?term=${encodeURIComponent(query)}&media=music&entity=song&limit=20`;
    const resp = await fetch(url, { signal: controller.signal });
    clearTimeout(timer);

    if (!resp.ok) {
      return { tracks: [], artists: [], albums: [], playlists: [] };
    }
    const json = (await resp.json()) as {
      results?: Array<{
        trackId?: number;
        trackName?: string;
        artistId?: number;
        artistName?: string;
        collectionId?: number;
        collectionName?: string;
        artworkUrl100?: string;
        previewUrl?: string;
        trackTimeMillis?: number;
        primaryGenreName?: string;
        releaseDate?: string;
      }>;
    };

    const tracks: MusicCatalogTrack[] = [];
    const artistsMap = new Map<string, { id: string; name: string; picture?: string }>();
    const albumsMap = new Map<string, { id: string; title: string; cover?: string; artistName?: string }>();

    for (const row of json.results || []) {
      if (!row.trackId || !row.trackName) continue;
      const cover = row.artworkUrl100 ? row.artworkUrl100.replace('100x100bb', '600x600bb') : undefined;
      const artistId = String(row.artistId || row.artistName || 'artist');
      const albumId = String(row.collectionId || row.collectionName || 'album');
      tracks.push({
        id: `itm-${row.trackId}`,
        title: row.trackName,
        artist: { id: artistId, name: row.artistName || 'Artista', picture: cover },
        album: {
          id: albumId,
          title: row.collectionName || 'Single',
          cover: row.artworkUrl100,
          coverXl: cover,
        },
        durationSec: Math.max(30, Math.round((row.trackTimeMillis || 180_000) / 1000)),
        previewUrl: row.previewUrl,
        streamUrl: row.previewUrl,
        genre: row.primaryGenreName,
        year: row.releaseDate ? row.releaseDate.slice(0, 4) : undefined,
      });
      if (!artistsMap.has(artistId)) {
        artistsMap.set(artistId, { id: artistId, name: row.artistName || 'Artista', picture: cover });
      }
      if (row.collectionName && !albumsMap.has(albumId)) {
        albumsMap.set(albumId, {
          id: albumId,
          title: row.collectionName,
          cover,
          artistName: row.artistName,
        });
      }
    }

    return {
      tracks,
      artists: Array.from(artistsMap.values()).slice(0, 8),
      albums: Array.from(albumsMap.values()).slice(0, 8),
      playlists: [],
    };
  } catch {
    return { tracks: [], artists: [], albums: [], playlists: [] };
  }
}
