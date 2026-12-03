import type { CatalogMovie, TvSeriesDetails } from '../../types';
import type {
  AiDirectorPlan,
  StudioActiveRecording,
  StudioAiDirectorCategory,
  StudioAiDirectorTone,
  StudioAspectRatio,
  StudioAsset,
  StudioBootstrapResponse,
  StudioClipAnalysis,
  StudioClipSourceKind,
  StudioColorGrade,
  StudioCropMode,
  StudioResolution,
  StudioTransition,
} from './studioTypes';

export interface StudioAuthSession {
  token: string;
  mediaToken: string;
  email: string;
  exp: number;
}

async function studioFetchJson<T>(
  url: string,
  token: string,
  init?: RequestInit
): Promise<T> {
  const headers = new Headers(init?.headers || {});
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }
  const res = await fetch(url, {
    ...init,
    headers,
  });
  const data = (await res.json().catch(() => ({}))) as T & { ok?: boolean; error?: string };
  if (!res.ok || data.ok === false) {
    throw new Error(data.error || `Error HTTP ${res.status}`);
  }
  return data;
}

export function buildStudioMediaUrl(
  assetId: string,
  mediaToken: string,
  kind: 'video' | 'poster',
  download = false
): string {
  const encodedId = encodeURIComponent(assetId);
  const path =
    kind === 'poster'
      ? `/api/studio/media/${encodedId}/poster.jpg`
      : `/api/studio/media/${encodedId}/video.mp4`;
  const qs = new URLSearchParams();
  if (mediaToken) qs.set('mt', mediaToken);
  if (download && kind === 'video') qs.set('download', '1');
  const q = qs.toString();
  return q ? `${path}?${q}` : path;
}

export async function exchangeStudioSession(idToken: string): Promise<StudioAuthSession> {
  const res = await fetch('/api/studio/auth/session', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ idToken }),
  });
  const data = (await res.json().catch(() => ({}))) as {
    ok?: boolean;
    token?: string;
    mediaToken?: string;
    claims?: { email?: string; exp?: number };
    error?: string;
  };
  if (!res.ok || !data.ok || !data.token || !data.mediaToken) {
    throw new Error(data.error || 'Acceso al Estudio Pro denegado.');
  }
  return {
    token: data.token,
    mediaToken: data.mediaToken,
    email: data.claims?.email || '',
    exp: data.claims?.exp || 0,
  };
}

export async function fetchStudioBootstrap(token: string): Promise<StudioBootstrapResponse> {
  return studioFetchJson<StudioBootstrapResponse>('/api/studio/bootstrap', token, {
    cache: 'no-store',
  });
}

export async function fetchActiveRecordings(token: string): Promise<StudioActiveRecording[]> {
  const data = await studioFetchJson<{ recordings: StudioActiveRecording[] }>(
    '/api/studio/recordings',
    token,
    { cache: 'no-store' }
  );
  return Array.isArray(data.recordings) ? data.recordings : [];
}

export async function startStudioRecording(
  token: string,
  payload: {
    streamUrl?: string;
    resolverType?: string;
    tracks?: Array<{ id?: string; label?: string; lang?: string; sourceUrl: string; resolverType?: string }>;
    extractQuery?: string;
    title: string;
    channelName?: string;
    category?: string;
    aspectRatio?: StudioAspectRatio;
    maxDurationSec?: number;
  }
): Promise<StudioActiveRecording> {
  const data = await studioFetchJson<{ recording: StudioActiveRecording }>(
    '/api/studio/record/start',
    token,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }
  );
  return data.recording;
}

export async function stopStudioRecording(
  token: string,
  recId: string
): Promise<{ recording: StudioActiveRecording; asset: StudioAsset | null }> {
  return studioFetchJson<{ recording: StudioActiveRecording; asset: StudioAsset | null }>(
    `/api/studio/record/${encodeURIComponent(recId)}/stop`,
    token,
    { method: 'POST' }
  );
}

export async function captureLiveMoment(
  token: string,
  payload: {
    streamUrl?: string;
    resolverType?: string;
    tracks?: Array<{ id?: string; label?: string; lang?: string; sourceUrl: string; resolverType?: string }>;
    extractQuery?: string;
    durationSec?: number;
    aspectRatio?: '16:9' | '9:16';
    cropMode?: 'letterbox' | 'smart_pan';
    title?: string;
    scoreLabel?: string;
    channelName?: string;
    autoCenterAudio?: boolean;
  }
): Promise<StudioAsset> {
  const data = await studioFetchJson<{ asset: StudioAsset }>(
    '/api/studio/capture-moment',
    token,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }
  );
  return data.asset;
}

export async function resolveStudioLiveStream(
  token: string,
  payload: {
    streamUrl?: string;
    resolverType?: string;
    title?: string;
    channelName?: string;
    preferLang?: string;
    tracks?: Array<{ id?: string; label?: string; lang?: string; sourceUrl: string; resolverType?: string }>;
  }
): Promise<{ streamUrl: string; backupStreamUrl?: string | null; mode: 'hls' | 'direct' }> {
  const data = await studioFetchJson<{
    streamUrl: string;
    backupStreamUrl?: string | null;
    mode?: 'hls' | 'direct';
  }>('/api/studio/resolve-live', token, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return {
    streamUrl: data.streamUrl,
    backupStreamUrl: data.backupStreamUrl || null,
    mode: data.mode === 'direct' ? 'direct' : 'hls',
  };
}

export async function uploadStudioMediaFile(
  token: string,
  file: File
): Promise<StudioAsset> {
  const dotIdx = file.name.lastIndexOf('.');
  const baseName = (dotIdx > 0 ? file.name.slice(0, dotIdx) : file.name).trim() || 'Clip Subido';
  const ext = dotIdx > 0 ? file.name.slice(dotIdx + 1).toLowerCase() : 'mp4';
  const qs = new URLSearchParams({
    title: baseName.slice(0, 56),
    ext: ext.replace(/[^a-z0-9]/g, '').slice(0, 8) || 'mp4',
  });
  const res = await fetch(`/api/studio/upload?${qs.toString()}`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': file.type || 'video/mp4',
    },
    body: file,
  });
  const data = (await res.json().catch(() => ({}))) as {
    ok?: boolean;
    asset?: StudioAsset;
    error?: string;
  };
  if (!res.ok || !data.ok || !data.asset) {
    throw new Error(data.error || 'No se pudo subir el archivo multimedia.');
  }
  return data.asset;
}

export async function analyzeStudioClip(
  token: string,
  payload: {
    sourceKind: StudioClipSourceKind;
    sourceId: string;
    partKey?: string;
  }
): Promise<StudioClipAnalysis> {
  const data = await studioFetchJson<StudioClipAnalysis & { ok: boolean }>(
    '/api/studio/analyze',
    token,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }
  );
  return {
    durationSec: data.durationSec,
    thumbnails: Array.isArray(data.thumbnails) ? data.thumbnails : [],
    audioPeaks: Array.isArray(data.audioPeaks) ? data.audioPeaks : [],
  };
}

export async function renderStudioProject(
  token: string,
  payload: {
    title: string;
    aspectRatio: StudioAspectRatio;
    resolution: StudioResolution;
    cropMode: StudioCropMode;
    transition: StudioTransition;
    watermark: boolean;
    loudnorm: boolean;
    introTitleCard?: string;
    audioTrackAssetId?: string;
    audioMixVolume?: number;
    clips: Array<{
      sourceKind: StudioClipSourceKind;
      sourceId: string;
      partKey?: string;
      label: string;
      inSec: number;
      outSec: number;
      speed: number;
      colorGrade: StudioColorGrade;
      overlayTitle: string;
      subtitleText: string;
      volume: number;
    }>;
  }
): Promise<StudioAsset> {
  const data = await studioFetchJson<{ asset: StudioAsset }>(
    '/api/studio/render-project',
    token,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }
  );
  return data.asset;
}

export async function generateAiDirectorScript(
  token: string,
  payload: {
    prompt: string;
    category: StudioAiDirectorCategory;
    tone: StudioAiDirectorTone;
    targetDurationSec: number;
    aspectRatio: StudioAspectRatio;
    referenceTitle?: string;
  }
): Promise<AiDirectorPlan> {
  const data = await studioFetchJson<{ plan: AiDirectorPlan }>(
    '/api/studio/ai-director',
    token,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }
  );
  return data.plan;
}

export async function launchStudioMovieRecap(
  token: string,
  payload: {
    tmdbId?: number;
    title: string;
    origTitle?: string;
    year?: string;
    poster?: string;
    layout: '2_parts' | '3_parts' | '4_parts' | '5_parts';
    speedMode: 'turbo' | 'hd';
    targetDurationMin: 3 | 4 | 5 | 6 | 10;
    aspectRatio: '16:9' | '9:16';
    spoilerFree: boolean;
    narrationEnabled: boolean;
    directUrl?: string;
    force?: boolean;
  }
) {
  return studioFetchJson<{ job: StudioBootstrapResponse['movieRecaps'][number] }>(
    '/api/studio/movie-recap',
    token,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }
  );
}

export async function launchStudioMatchRecap(
  token: string,
  payload: {
    matchKey?: string;
    homeTeam: string;
    awayTeam: string;
    scoreLabel?: string;
    aspectRatio: '16:9' | '9:16';
    resolution: StudioResolution;
    streamUrl?: string;
    recapKind: 'goals_reel' | 'full_match';
    targetDurationSec?: number;
  }
) {
  return studioFetchJson<{ recap: StudioBootstrapResponse['matchRecaps'][number] }>(
    '/api/studio/match-recap',
    token,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }
  );
}

export async function publishStudioAssetShare(
  token: string,
  assetId: string,
  title?: string
): Promise<{ id: string; sharePath: string }> {
  return studioFetchJson<{ id: string; sharePath: string }>(
    `/api/studio/media/${encodeURIComponent(assetId)}/publish`,
    token,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title }),
    }
  );
}

export async function deleteStudioMediaAsset(token: string, assetId: string): Promise<void> {
  await studioFetchJson<{ ok: boolean }>(
    `/api/studio/media/${encodeURIComponent(assetId)}`,
    token,
    { method: 'DELETE' }
  );
}

export async function searchCatalogMoviesOrSeries(
  mediaType: 'movie' | 'series',
  query: string,
  callerSignal?: AbortSignal
): Promise<CatalogMovie[]> {
  const qs = new URLSearchParams({
    provider: 'all',
    category: 'trending',
    page: '1',
    lang: 'es',
  });
  if (query.trim()) qs.set('query', query.trim());
  const endpoint = mediaType === 'series' ? '/api/catalog/series' : '/api/catalog/movies';

  const timeoutController = new AbortController();
  const timeoutId = window.setTimeout(() => timeoutController.abort(), 15_000);
  const onCallerAbort = () => timeoutController.abort();
  callerSignal?.addEventListener('abort', onCallerAbort, { once: true });

  try {
    const res = await fetch(`${endpoint}?${qs.toString()}`, {
      signal: timeoutController.signal,
    });
    const data = (await res.json().catch(() => ({}))) as {
      movies?: CatalogMovie[];
      series?: CatalogMovie[];
      items?: CatalogMovie[];
      error?: string;
    };
    if (!res.ok) {
      throw new Error(data.error || `Error ${res.status} buscando en el catálogo.`);
    }
    const list = Array.isArray(data.movies)
      ? data.movies
      : Array.isArray(data.series)
        ? data.series
        : Array.isArray(data.items)
          ? data.items
          : [];
    return list;
  } finally {
    window.clearTimeout(timeoutId);
    callerSignal?.removeEventListener('abort', onCallerAbort);
  }
}

export async function fetchSeriesSeasonEpisodes(
  tmdbId: number,
  season: number
): Promise<TvSeriesDetails | null> {
  const res = await fetch(
    `/api/catalog/tv/${encodeURIComponent(String(tmdbId))}?season=${season}&lang=es`,
    { signal: AbortSignal.timeout(12_000) }
  );
  if (!res.ok) return null;
  const data = (await res.json().catch(() => null)) as TvSeriesDetails | null;
  return data;
}

export async function extractVodOrLiveStreamUrl(params: {
  mediaType: 'movie' | 'tv' | 'live';
  title: string;
  origTitle?: string;
  year?: string;
  tmdbId?: number;
  season?: number;
  episode?: number;
  directUrl?: string;
  movidyUrl?: string;
  gnulaUrl?: string;
  vestUrl?: string;
}): Promise<{ streamUrl: string; mode: 'hls' | 'direct' }> {
  if (
    params.directUrl &&
    (/^\/api\/(?:hls-proxy|vod-manifest|dvb-live)\b/i.test(params.directUrl) ||
      /^https?:\/\/[^?#]+\.(?:m3u8|mp4|mkv|webm)(?:[?#].*)?$/i.test(params.directUrl))
  ) {
    return {
      streamUrl: params.directUrl,
      mode: /\.(mp4|mkv|webm)(\?|$)/i.test(params.directUrl) ? 'direct' : 'hls',
    };
  }
  const qs = new URLSearchParams({
    mediaType: params.mediaType,
    title: params.title,
    preferLang: 'ES',
    directOnly: '1',
  });
  if (params.origTitle) qs.set('origTitle', params.origTitle);
  if (params.year) qs.set('year', params.year);
  if (params.tmdbId) qs.set('tmdbId', String(params.tmdbId));
  if (params.season) qs.set('season', String(params.season));
  if (params.episode) qs.set('episode', String(params.episode));
  if (params.directUrl) qs.set('directUrl', params.directUrl);
  if (params.movidyUrl) qs.set('movidyUrl', params.movidyUrl);
  if (params.gnulaUrl) qs.set('gnulaUrl', params.gnulaUrl);
  if (params.vestUrl) qs.set('vestUrl', params.vestUrl);
  const res = await fetch(`/api/extract/stream?${qs.toString()}`, {
    signal: AbortSignal.timeout(22_000),
  });
  const data = (await res.json().catch(() => ({}))) as {
    streamUrl?: string;
    mode?: string;
    error?: string;
  };
  if (!res.ok || !data.streamUrl || data.mode === 'embed' || data.mode === 'cloud') {
    throw new Error(
      data.error || 'No se encontró una señal directa reproducible para este título. Puedes generar un Resumen IA igualmente.'
    );
  }
  return {
    streamUrl: data.streamUrl,
    mode: data.mode === 'direct' ? 'direct' : 'hls',
  };
}
