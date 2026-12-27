import { randomUUID } from 'node:crypto';
import { redisGetJson, redisSetJson } from '../../db/redisClient.ts';
import type { LightweightMovieMetadata } from '../cineStudioLightweightService.ts';
import type { CineStudioSourceOption } from '../../../shared/cineStudioSourceResolver.ts';
import type { Input } from './types.ts';
import type { ResolvedRecapStreamCandidate as Candidate } from '../movieRecapService.ts';

type Identity = Pick<
  Input,
  'title' | 'year' | 'mediaType' | 'season' | 'episode' | 'catalogId' | 'tmdbId' | 'preferLang'
>;
const identity = (v: Identity) =>
  JSON.stringify([
    v.title.trim(),
    v.year || null,
    v.catalogId,
    v.tmdbId,
    v.mediaType,
    v.mediaType === 'tv' ? v.season : null,
    v.mediaType === 'tv' ? v.episode : null,
    v.preferLang.toLowerCase(),
  ]);
type Selection = { identity: string; origin: string; tracks: CineStudioSourceOption[]; active?: string };
const cacheKey = (owner: string, ref: string) => 'cinestudio:v4:probe:' + owner + ':' + ref;

// Only the authenticated server probe can issue a reference. Never use a client-supplied URL as a worker input.
export async function rememberProbe(owner: string, input: Identity, metadata: LightweightMovieMetadata) {
  const tracks = metadata.availableSources?.slice(0, 64) ?? [];
  if (!tracks.length) return;
  const { getLocalOrigin } = await import('../movieRecapService.ts');
  const ref = randomUUID();
  const value: Selection = {
    identity: identity(input),
    origin: getLocalOrigin(),
    tracks,
    active: metadata.activeSource?.streamUrl,
  };
  if (await redisSetJson(cacheKey(owner, ref), value, 300)) return ref;
}

export async function recallProbe(
  owner: string | undefined,
  input: Input,
): Promise<{ tracks: Candidate[]; manual?: Candidate }> {
  if (!owner || !input.sourceRef) return { tracks: [] };
  const stored = await redisGetJson<Selection>(cacheKey(owner, input.sourceRef));
  if (!stored || stored.identity !== identity(input)) return { tracks: [] };
  const { buildStreamCandidateFromUrl, getLocalOrigin } = await import('../movieRecapService.ts');
  const tracks: Candidate[] = [];
  let manual: Candidate | undefined;
  for (const [index, s] of stored.tracks.entries()) {
    if (s.healthy === false && index !== input.sourceIndex) continue;
    // A separate worker reaches the web origin using its internal service name.
    let url = s.streamUrl;
    if (url.startsWith(stored.origin + '/api/')) url = getLocalOrigin() + url.slice(stored.origin.length);
    const track = buildStreamCandidateFromUrl(url, s.lang, s.headers, {
      trackId: s.id,
      label: s.label,
      providerName: s.providerName,
      providerId: s.providerId,
      resolverType: s.resolverType,
      quality: s.quality,
      pageUrl: s.pageUrl,
      sourceUrl: s.sourceUrl,
    });
    if (!track) continue;
    if (index === input.sourceIndex) manual = track;
    if (s.streamUrl === stored.active) tracks.unshift(track);
    else tracks.push(track);
  }
  return { tracks, manual };
}
