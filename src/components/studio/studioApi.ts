import type { CatalogMovie, TvSeriesDetails } from '../../types';
import type {
  AiDirectorPlan,
  CloudStudioProjectSummary,
  DriveQuotaInfo,
  StudioActiveRecording,
  StudioAiDirectorCategory,
  StudioAiDirectorTone,
  StudioAspectRatio,
  StudioAsset,
  StudioAudioCleanPreset,
  StudioBootstrapResponse,
  StudioClipAnalysis,
  StudioClipSourceKind,
  StudioColorGrade,
  StudioCropMode,
  StudioResolution,
  StudioScorebugOverlay,
  StudioTransition,
  ZeroAiHighlightCandidate,
} from './studioCoreBundle';

export interface StudioAuthSession {
  token: string;
  mediaToken: string;
  email: string;
  exp: number;
}

let refreshTokenHandler: (() => Promise<string | null>) | null = null;

export function registerStudioTokenRefresher(
  handler: (() => Promise<string | null>) | null
): void {
  refreshTokenHandler = handler;
}

async function studioFetchJson<T>(
  url: string,
  token: string,
  init?: RequestInit
): Promise<T> {
  const exec = async (activeToken: string) => {
    const headers = new Headers(init?.headers || {});
    if (activeToken) {
      headers.set('Authorization', `Bearer ${activeToken}`);
    }
    return fetch(url, {
      ...init,
      headers,
    });
  };

  let res = await exec(token);
  if (res.status === 401 && refreshTokenHandler) {
    const fresh = await refreshTokenHandler().catch(() => null);
    if (fresh && fresh !== token) {
      res = await exec(fresh);
    }
  }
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
  file: File,
  onProgress?: (pct: number) => void
): Promise<StudioAsset> {
  const dotIdx = file.name.lastIndexOf('.');
  const baseName = (dotIdx > 0 ? file.name.slice(0, dotIdx) : file.name).trim() || 'Clip Subido';
  const ext = dotIdx > 0 ? file.name.slice(dotIdx + 1).toLowerCase() : 'mp4';
  const qs = new URLSearchParams({
    title: baseName.slice(0, 56),
    ext: ext.replace(/[^a-z0-9]/g, '').slice(0, 8) || 'mp4',
  });
  const uploadUrl = `/api/studio/upload?${qs.toString()}`;

  const runXhr = (activeToken: string) =>
    new Promise<{ status: number; data: { ok?: boolean; asset?: StudioAsset; error?: string } }>(
      (resolve, reject) => {
        const xhr = new XMLHttpRequest();
        xhr.open('POST', uploadUrl, true);
        xhr.setRequestHeader('Authorization', `Bearer ${activeToken}`);
        xhr.setRequestHeader('Content-Type', file.type || 'video/mp4');
        xhr.upload.onprogress = (ev) => {
          if (ev.lengthComputable && ev.total > 0) {
            onProgress?.(Math.min(99, Math.round((ev.loaded / ev.total) * 100)));
          }
        };
        xhr.onload = () => {
          let parsed: { ok?: boolean; asset?: StudioAsset; error?: string } = {};
          try {
            parsed = JSON.parse(xhr.responseText || '{}');
          } catch {
            // ignore non-JSON
          }
          resolve({ status: xhr.status, data: parsed });
        };
        xhr.onerror = () => reject(new Error('Error de red al subir el archivo.'));
        xhr.ontimeout = () => reject(new Error('Tiempo de subida agotado.'));
        xhr.send(file);
      }
    );

  if (typeof XMLHttpRequest !== 'undefined') {
    let result = await runXhr(token);
    if (result.status === 401 && refreshTokenHandler) {
      const fresh = await refreshTokenHandler().catch(() => null);
      if (fresh) result = await runXhr(fresh);
    }
    if (result.status < 200 || result.status >= 300 || !result.data.ok || !result.data.asset) {
      throw new Error(result.data.error || 'No se pudo subir el archivo multimedia.');
    }
    onProgress?.(100);
    return result.data.asset;
  }

  const res = await fetch(uploadUrl, {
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
  const data = await studioFetchJson<{
    ok: boolean;
    durationSec: number;
    thumbnails: Array<{ timeSec: number; dataUrl: string } | string>;
    audioPeaks: number[];
  }>('/api/studio/analyze', token, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const rawThumbs = Array.isArray(data.thumbnails) ? data.thumbnails : [];
  const dur = Math.max(1, Number(data.durationSec) || 1);
  const normalizedThumbs = rawThumbs
    .map((item, idx) => {
      if (typeof item === 'string') {
        return {
          timeSec: Number((((idx + 0.5) * dur) / Math.max(1, rawThumbs.length)).toFixed(1)),
          dataUrl: item,
        };
      }
      if (item && typeof item.dataUrl === 'string') {
        return { timeSec: Number(item.timeSec) || 0, dataUrl: item.dataUrl };
      }
      return null;
    })
    .filter((v): v is { timeSec: number; dataUrl: string } => Boolean(v));
  return {
    durationSec: dur,
    thumbnails: normalizedThumbs,
    audioPeaks: Array.isArray(data.audioPeaks) ? data.audioPeaks : [],
  };
}

export async function importVodClipToStudio(
  token: string,
  payload: {
    streamUrl: string;
    title: string;
    startSec?: number;
    durationSec?: number;
    aspectRatio?: '16:9' | '9:16';
    cropMode?: 'letterbox' | 'smart_pan';
    category?: string;
  }
): Promise<StudioAsset> {
  const data = await studioFetchJson<{ asset: StudioAsset }>(
    '/api/studio/import-vod',
    token,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }
  );
  return data.asset;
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
    smartCopy?: boolean;
    audioDucking?: boolean;
    audioPreset?: StudioAudioCleanPreset;
    scorebug?: StudioScorebugOverlay;
    splitPartSec?: number;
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
      kenBurns?: boolean;
      fadeInSec?: number;
      fadeOutSec?: number;
    }>;
  },
  onProgress?: (pct: number, message: string) => void
): Promise<StudioAsset> {
  const startData = await studioFetchJson<{
    asset?: StudioAsset;
    job?: {
      id: string;
      status: 'running' | 'completed' | 'failed';
      progressPct: number;
      statusMessage: string;
      asset?: StudioAsset;
      error?: string;
    };
  }>('/api/studio/render-project?async=1', token, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...payload, async: true }),
  });

  if (startData.asset) {
    onProgress?.(100, 'MP4 listo.');
    return startData.asset;
  }
  const jobId = startData.job?.id;
  if (!jobId) {
    throw new Error('No se recibió identificador de trabajo de exportación.');
  }
  onProgress?.(startData.job?.progressPct || 5, startData.job?.statusMessage || 'Renderizando proyecto...');

  let consecutivePollFailures = 0;
  for (let i = 0; i < 200; i += 1) {
    await new Promise((r) => setTimeout(r, 1600));
    try {
      const poll = await studioFetchJson<{
        job: {
          status: 'running' | 'completed' | 'failed';
          progressPct: number;
          statusMessage: string;
          asset?: StudioAsset;
          error?: string;
        };
      }>(`/api/studio/render-project/${encodeURIComponent(jobId)}`, token, {
        cache: 'no-store',
      });
      consecutivePollFailures = 0;
      onProgress?.(poll.job.progressPct || 10, poll.job.statusMessage || 'Renderizando...');
      if (poll.job.status === 'completed' && poll.job.asset) {
        return poll.job.asset;
      }
      if (poll.job.status === 'failed') {
        throw new Error(poll.job.error || 'No se pudo renderizar el proyecto en MP4.');
      }
    } catch (pollErr) {
      const msg = (pollErr as Error)?.message || '';
      const isTerminalRenderErr =
        msg.includes('No se pudo renderizar') ||
        msg.includes('Faltan archivos') ||
        msg.includes('verificación de formato');
      if (isTerminalRenderErr || consecutivePollFailures >= 5) {
        throw pollErr;
      }
      consecutivePollFailures += 1;
      onProgress?.(10, `Reconectando con servidor de renderizado (${consecutivePollFailures}/5)...`);
    }
  }
  throw new Error('Tiempo de espera agotado al exportar el proyecto.');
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

export async function synthesizeAiDirectorVoiceover(
  token: string,
  payload: {
    text: string;
    title?: string;
    voiceName?: string;
  }
): Promise<StudioAsset> {
  const data = await studioFetchJson<{ asset: StudioAsset }>(
    '/api/studio/ai-director/voiceover',
    token,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }
  );
  return data.asset;
}

export async function launchStudioMovieRecap(
  token: string,
  payload: {
    tmdbId?: number;
    title: string;
    origTitle?: string;
    year?: string;
    poster?: string;
    runtimeMin?: number;
    movidyUrl?: string;
    gnulaUrl?: string;
    vestUrl?: string;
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
    candidateStreamUrls?: string[];
    recapKind: 'goals_reel' | 'full_match';
    targetDurationSec?: number;
  }
) {
  const startRes = await studioFetchJson<{
    recap?: StudioBootstrapResponse['matchRecaps'][number];
    jobId?: string;
    status?: 'running' | 'completed' | 'failed';
  }>('/api/studio/match-recap?async=1', token, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...payload, async: true }),
  });

  if (startRes.recap) {
    return { recap: startRes.recap };
  }
  if (!startRes.jobId) {
    throw new Error('No se recibió identificador de trabajo del servidor.');
  }

  for (let i = 0; i < 120; i += 1) {
    await new Promise((r) => setTimeout(r, 2500));
    const poll = await studioFetchJson<{
      job: {
        status: 'running' | 'completed' | 'failed';
        recap?: StudioBootstrapResponse['matchRecaps'][number];
        error?: string;
      };
    }>(`/api/studio/match-recap/${encodeURIComponent(startRes.jobId)}`, token, {
      cache: 'no-store',
    });
    if (poll.job.status === 'completed' && poll.job.recap) {
      return { recap: poll.job.recap };
    }
    if (poll.job.status === 'failed') {
      throw new Error(poll.job.error || 'No se pudo compilar el resumen del partido.');
    }
  }
  throw new Error('Tiempo de espera agotado al compilar el resumen del partido.');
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

export async function fetchStudioDriveQuota(
  token: string,
  force = false
): Promise<{ quota: DriveQuotaInfo }> {
  return studioFetchJson<{ quota: DriveQuotaInfo }>(
    `/api/studio/drive-quota${force ? '?force=1' : ''}`,
    token,
    { cache: 'no-store' }
  );
}

export async function listCloudStudioProjects(
  token: string
): Promise<CloudStudioProjectSummary[]> {
  const data = await studioFetchJson<{ projects: CloudStudioProjectSummary[] }>(
    '/api/studio/projects',
    token,
    { cache: 'no-store' }
  );
  return Array.isArray(data.projects) ? data.projects : [];
}

export async function saveCloudStudioProject(
  token: string,
  payload: {
    id?: string;
    name: string;
    payload: Record<string, unknown>;
  }
): Promise<{
  id: string;
  name: string;
  updatedAt: number;
  syncedToDrive: boolean;
  driveFileId?: string;
}> {
  const data = await studioFetchJson<{
    project: {
      id: string;
      name: string;
      updatedAt: number;
      syncedToDrive: boolean;
      driveFileId?: string;
    };
  }>('/api/studio/projects', token, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return data.project;
}

export async function loadCloudStudioProject(
  token: string,
  projectId: string,
  driveFileId?: string
): Promise<{
  id: string;
  name: string;
  updatedAt: number;
  payload: Record<string, unknown>;
}> {
  const qs = driveFileId ? `?driveFileId=${encodeURIComponent(driveFileId)}` : '';
  const data = await studioFetchJson<{
    project: {
      id: string;
      name: string;
      updatedAt: number;
      payload: Record<string, unknown>;
    };
  }>(`/api/studio/projects/${encodeURIComponent(projectId)}${qs}`, token, {
    cache: 'no-store',
  });
  return data.project;
}

export async function detectZeroAiHighlights(
  token: string,
  payload: {
    sourceKind: StudioClipSourceKind;
    sourceId: string;
    partKey?: string;
    mode: 'football' | 'movie' | 'viral';
    maxHighlights?: number;
    clipDurationSec?: number;
  }
): Promise<{
  durationSec: number;
  sceneCutsCount: number;
  highlights: ZeroAiHighlightCandidate[];
}> {
  return studioFetchJson<{
    durationSec: number;
    sceneCutsCount: number;
    highlights: ZeroAiHighlightCandidate[];
  }>('/api/studio/zero-ai/detect-highlights', token, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
}

export async function exportStudioGif(
  token: string,
  payload: {
    sourceKind: StudioClipSourceKind;
    sourceId: string;
    partKey?: string;
    inSec: number;
    outSec: number;
    title?: string;
    width?: number;
    fps?: number;
  }
): Promise<{
  id: string;
  fileName: string;
  gifUrl: string;
  sizeBytes: number;
  queuedToDrive: boolean;
}> {
  return studioFetchJson<{
    id: string;
    fileName: string;
    gifUrl: string;
    sizeBytes: number;
    queuedToDrive: boolean;
  }>('/api/studio/zero-ai/export-gif', token, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
}

export async function batchExportStudioShorts(
  token: string,
  payload: {
    title: string;
    aspectRatio: StudioAspectRatio;
    resolution: StudioResolution;
    cropMode: StudioCropMode;
    watermark: boolean;
    audioPreset?: StudioAudioCleanPreset;
    scorebug?: StudioScorebugOverlay;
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
      kenBurns?: boolean;
      fadeInSec?: number;
      fadeOutSec?: number;
    }>;
  }
): Promise<StudioAsset[]> {
  const data = await studioFetchJson<{ assets: StudioAsset[] }>(
    '/api/studio/zero-ai/batch-shorts',
    token,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }
  );
  return Array.isArray(data.assets) ? data.assets : [];
}

export async function saveStudioSnapshot(
  token: string,
  payload: { dataUrl: string; title?: string }
): Promise<{ id: string; fileName: string; sizeBytes: number; queuedToDrive: boolean }> {
  return studioFetchJson<{ id: string; fileName: string; sizeBytes: number; queuedToDrive: boolean }>(
    '/api/studio/media/snapshot',
    token,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }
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
    (/^\/api\/(?:hls-proxy|vod-manifest|dvb-live|providers\/vod|providers\/series-stream|providers\/live|ts-proxy)\b/i.test(
      params.directUrl
    ) ||
      /^https?:\/\/[^?#]+\.(?:m3u8|mp4|mkv|webm|mov)(?:[?#].*)?$/i.test(params.directUrl))
  ) {
    return {
      streamUrl: params.directUrl,
      mode: /\.(mp4|m4v|mkv|webm|mov)(\?|$)/i.test(params.directUrl) ||
        /^\/api\/providers\/(?:vod|series-stream)\b/i.test(params.directUrl)
        ? 'direct'
        : 'hls',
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

// ============================================================================
// CREATOR STUDIO PRO EXTENSIONS (FFmpeg -14 LUFS, Concat, SMPTE, OpenMontage,
// Chatterbox Expressive Prosody, yt-dlp/MDM 5x/Scrapling)
// ============================================================================

export async function enhanceStudioAssetLufs(
  token: string,
  assetId: string
): Promise<{ asset: StudioAsset; targetLufs: number }> {
  return studioFetchJson<{ asset: StudioAsset; targetLufs: number }>(
    '/api/studio/podcast/enhance',
    token,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ assetId }),
    }
  );
}

export async function burnConcatCaptionsOnAsset(
  token: string,
  payload: { assetId: string; captionText: string; position?: 'bottom' | 'center' }
): Promise<{ asset: StudioAsset; caption: string }> {
  return studioFetchJson<{ asset: StudioAsset; caption: string }>(
    '/api/studio/concat/captions',
    token,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }
  );
}

export async function generateBananaVSmpteBars(
  token: string,
  durationSec = 4
): Promise<{ asset: StudioAsset }> {
  return studioFetchJson<{ asset: StudioAsset }>('/api/studio/bananav/smpte-bars', token, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ durationSec }),
  });
}

export interface OpenMontagePlanResponse {
  projectTitle: string;
  aspectRatio: StudioAspectRatio;
  piiRedactedCount: number;
  agents: Array<{ id: string; name: string; status: 'done'; output: string }>;
  phases: string[];
  scenes: AiDirectorPlan['scenes'];
}

export async function generateOpenMontageWorkflow(
  token: string,
  payload: { prompt: string; aspectRatio: StudioAspectRatio; durationSec: number }
): Promise<OpenMontagePlanResponse> {
  return studioFetchJson<OpenMontagePlanResponse>('/api/studio/openmontage/plan', token, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
}

export interface ChatterboxProsodyResponse {
  cleanScript: string;
  detectedTags: string[];
  exaggeration: number;
  cfgWeight: number;
  perthWatermarkId: string;
  segments: Array<{ text: string; tag: string | null; pitch: number; rate: number; energy: number }>;
  piiRedactedCount: number;
}

export async function analyzeChatterboxProsody(
  token: string,
  payload: { text: string; exaggeration: number; cfgWeight: number }
): Promise<ChatterboxProsodyResponse> {
  return studioFetchJson<ChatterboxProsodyResponse>('/api/studio/chatterbox/prosody', token, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
}

export async function inspectExternalMediaUrl(
  token: string,
  url: string,
  signal?: AbortSignal
): Promise<{
  url: string;
  host: string;
  contentType: string;
  contentLengthBytes: number;
  acceptRanges: boolean;
  isDirectMedia: boolean;
  recommendedPipeline: string;
  segments: number;
  plan: Array<{ segment: number; rangeHeader: string; bytes: number }>;
}> {
  return studioFetchJson('/api/studio/mdm/plan', token, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ url, segments: 5 }),
    signal,
  });
}

