import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { extractSafeTmdbId } from '../../../shared/cineStudioSourceResolver.ts';
import { fetchTmdbJson } from '../tmdbService.ts';
import type { Input, MusicMood, PlotContext, ResolvedMusicMood } from './types.ts';

interface TmdbCreditPerson {
  name?: string;
  character?: string;
}

interface TmdbDetailsPayload {
  overview?: string;
  tagline?: string;
  genres?: Array<{ name?: string }>;
  credits?: {
    cast?: TmdbCreditPerson[];
  };
}

const DARK_GENRES = /horror|terror|thriller|suspense|crime|crimen|mystery|misterio/i;
const DRAMA_GENRES = /drama|romance|family|familia|biography|history|historia|melodrama/i;

export function resolveMusicMood(
  requested: MusicMood | undefined,
  genres: string[] = [],
): ResolvedMusicMood {
  if (requested && requested !== 'auto') return requested;
  const joined = genres.join(' ');
  if (DARK_GENRES.test(joined)) return 'dark_thriller';
  if (DRAMA_GENRES.test(joined)) return 'emotional_drama';
  return 'epic_tension';
}

export function resolveMusicAssetPath(mood: ResolvedMusicMood): string | undefined {
  if (mood === 'none') return undefined;
  const filename = `${mood}.mp3`;
  const candidates = [
    join(process.cwd(), 'assets', 'music', filename),
    join(process.cwd(), 'public', 'assets', 'music', filename),
  ];
  for (const candidate of candidates) {
    if (existsSync(candidate)) return candidate;
  }
  return undefined;
}

/**
 * Fuentes de música para un mood resuelto.
 * Devuelve la pista larga `<mood>-long.mp3` cuando existe (bucle estable >=120 s)
 * y cae al archivo corto `<mood>.mp3` si no. `resolveMusicAssetPath` sigue
 * devolviendo siempre `<mood>.mp3` para no romper el contrato de los tests.
 * render.ts puede repetir el corto con crossfade si no hay versión larga.
 */
export function resolveMusicPlaylist(mood: ResolvedMusicMood): string[] {
  if (mood === 'none') return [];
  const short = resolveMusicAssetPath(mood);
  if (!short) return [];
  const long = short.replace(/\.mp3$/, '-long.mp3');
  return existsSync(long) ? [long] : [short];
}

export async function fetchPlotContext(
  input: Input,
  signal?: AbortSignal,
): Promise<PlotContext | undefined> {
  signal?.throwIfAborted();
  const tmdbId = extractSafeTmdbId(input.tmdbId, input.catalogId);
  if (!tmdbId) return undefined;

  const language = input.preferLang === 'en' ? 'en-US' : 'es-ES';
  const endpoint = `/${input.mediaType}/${tmdbId}`;

  try {
    const details = await fetchTmdbJson<TmdbDetailsPayload>(
      endpoint,
      { language, append_to_response: 'credits' },
      30 * 60 * 1000,
    );
    signal?.throwIfAborted();
    if (!details || typeof details !== 'object') return undefined;

    const overview = typeof details.overview === 'string' ? details.overview.trim().slice(0, 900) : undefined;
    const tagline = typeof details.tagline === 'string' ? details.tagline.trim().slice(0, 180) : undefined;
    const genres = Array.isArray(details.genres)
      ? details.genres
          .map((g) => (typeof g?.name === 'string' ? g.name.trim() : ''))
          .filter(Boolean)
          .slice(0, 6)
      : [];
    const cast = Array.isArray(details.credits?.cast)
      ? details.credits.cast
          .map((c) => ({
            actor: typeof c?.name === 'string' ? c.name.trim() : '',
            character: typeof c?.character === 'string' ? c.character.trim() : '',
          }))
          .filter((c) => c.actor && c.character)
          .slice(0, 8)
      : [];

    if (!overview && !genres.length && !cast.length) return undefined;
    return { overview, tagline, genres, cast };
  } catch {
    signal?.throwIfAborted();
    return undefined;
  }
}
