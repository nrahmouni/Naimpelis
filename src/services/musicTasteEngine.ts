import type { ListeningStats, MusicTrack, TasteProfile } from '../types/music';

export interface TasteScoreInput {
  likedTracks: MusicTrack[];
  recentTracks: MusicTrack[];
  tasteProfile: TasteProfile;
  listeningStats?: ListeningStats;
}

export interface TasteRecommendationsResponse {
  hasPersonalSignals: boolean;
  title: string;
  subtitle: string;
  tracks: MusicTrack[];
}

export function rankTracksByTaste(tracks: MusicTrack[], input: TasteScoreInput): MusicTrack[] {
  if (!Array.isArray(tracks) || tracks.length === 0) return [];
  const favArtists = new Set(
    [
      ...(input.tasteProfile?.favoriteArtists || []),
      ...(input.likedTracks || []).map((t) => t.artist.name),
      ...(input.recentTracks || []).slice(0, 15).map((t) => t.artist.name),
    ].map((a) => a.trim().toLowerCase())
  );
  const likedIds = new Set((input.likedTracks || []).map((t) => t.id));

  return [...tracks].sort((a, b) => {
    let scoreA = 0;
    let scoreB = 0;
    if (favArtists.has(a.artist.name.trim().toLowerCase())) scoreA += 5;
    if (favArtists.has(b.artist.name.trim().toLowerCase())) scoreB += 5;
    if (likedIds.has(a.id)) scoreA += 3;
    if (likedIds.has(b.id)) scoreB += 3;
    scoreA += (a.rank || 0) * 0.0001;
    scoreB += (b.rank || 0) * 0.0001;
    return scoreB - scoreA;
  });
}

export async function fetchTasteRecommendationsFromServer(
  input: TasteScoreInput,
  seedTracks: MusicTrack[] = [],
  limit = 24
): Promise<TasteRecommendationsResponse> {
  const hasSignals =
    (input.likedTracks?.length || 0) > 0 ||
    (input.recentTracks?.length || 0) > 0 ||
    (input.tasteProfile?.favoriteArtists?.length || 0) > 0 ||
    (input.tasteProfile?.favoriteGenres?.length || 0) > 0;

  if (!hasSignals) {
    return { hasPersonalSignals: false, title: '', subtitle: '', tracks: [] };
  }

  try {
    const res = await fetch('/api/music/recommendations', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        favoriteArtists: input.tasteProfile?.favoriteArtists?.slice(0, 12) || [],
        favoriteGenres: input.tasteProfile?.favoriteGenres?.slice(0, 8) || [],
        recentArtists: (input.recentTracks || []).slice(0, 8).map((t) => t.artist.name),
        limit,
      }),
    });
    if (res.ok) {
      const data = (await res.json()) as Partial<TasteRecommendationsResponse>;
      if (Array.isArray(data.tracks) && data.tracks.length > 0) {
        return {
          hasPersonalSignals: true,
          title: data.title || 'Para ti',
          subtitle: data.subtitle || 'Basado en tu historial y artistas favoritos',
          tracks: data.tracks.slice(0, limit),
        };
      }
    }
  } catch {
    // fallback to local ranking
  }

  return {
    hasPersonalSignals: seedTracks.length > 0,
    title: 'Para ti',
    subtitle: 'Selección adaptada a tus gustos',
    tracks: rankTracksByTaste(seedTracks, input).slice(0, limit),
  };
}
