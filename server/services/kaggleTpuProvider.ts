// Inline local type: `shared/aichat.ts` was removed in commit 311e3d77
// ("remove AICHAT ... completely") but this import was left behind, breaking
// `tsc -p tsconfig.server.json`. Kept identical to the removed shared type.
type AiChatLiveStatus =
  | 'idle'
  | 'queued'
  | 'starting'
  | 'online'
  | 'degraded'
  | 'offline'
  | 'error'
  | 'unconfigured'
  | 'unknown'
  | 'stopped';

const KAGGLE_TPU_FREE_MODELS = new Set([
  'glm-5.3-flash',
  'glm53-flash',
  'qwen3.8-27b',
  'qwen38-27b',
]);

const DEFAULT_KAGGLE_TPU_MODEL = 'glm-5.3-flash';
const DEFAULT_HEALTH_TIMEOUT_MS = 1_200;

function env(name: string): string {
  return process.env[name]?.trim() || '';
}

function trimSlash(value: string): string {
  return value.replace(/\/+$/, '');
}

export function kaggleTpuBaseUrl(): string {
  return trimSlash(env('KAGGLE_TPU_BASE_URL'));
}

export function kaggleTpuConfigured(): boolean {
  return Boolean(kaggleTpuBaseUrl());
}

export function kaggleTpuModel(): string {
  const requested = env('KAGGLE_TPU_MODEL') || DEFAULT_KAGGLE_TPU_MODEL;
  return KAGGLE_TPU_FREE_MODELS.has(requested) ? requested : DEFAULT_KAGGLE_TPU_MODEL;
}

export function kaggleTpuApiKey(): string {
  return env('KAGGLE_TPU_API_KEY');
}

export function isKaggleTpuFreeModel(model: string): boolean {
  return KAGGLE_TPU_FREE_MODELS.has(model.trim());
}

export function kaggleTpuHealthUrl(baseUrl = kaggleTpuBaseUrl()): string {
  const trimmed = trimSlash(baseUrl);
  if (!trimmed) return '';
  return trimmed.replace(/\/v1$/i, '') + '/health';
}

export function kaggleTpuHealthTimeoutMs(): number {
  const raw = Number(process.env.KAGGLE_TPU_HEALTH_TIMEOUT_MS || DEFAULT_HEALTH_TIMEOUT_MS);
  return Number.isFinite(raw) ? Math.max(250, Math.min(5_000, Math.round(raw))) : DEFAULT_HEALTH_TIMEOUT_MS;
}

export interface KaggleTpuHealthSnapshot {
  reachable: boolean;
  httpStatus: number;
  ok: boolean;
  state: string;
  upstreamReady: boolean;
  model: string | null;
  detail: string;
  live: AiChatLiveStatus;
}

export function mapKaggleHealthToLive(input: {
  reachable: boolean;
  httpStatus: number;
  ok?: boolean;
  state?: string;
  upstreamReady?: boolean;
}): AiChatLiveStatus {
  if (!input.reachable) {
    return input.httpStatus ? 'error' : 'offline';
  }
  const state = String(input.state || '').trim().toLowerCase();
  if (input.upstreamReady === true || state === 'ready' || state === 'online' || state === 'running') {
    return 'online';
  }
  if (state === 'queued' || state === 'pending' || state === 'queue' || state === 'waiting') {
    return 'queued';
  }
  if (
    state === 'starting' ||
    state === 'booting' ||
    state === 'initializing' ||
    state === 'warming' ||
    state === 'boot'
  ) {
    return 'starting';
  }
  if (state === 'error' || state === 'failed' || state === 'failure') {
    return 'error';
  }
  if (state === 'idle' || state === 'stopped' || state === 'offline' || !state) {
    return 'idle';
  }
  return input.upstreamReady ? 'online' : 'idle';
}

export function kaggleLiveDetail(snapshot: Pick<KaggleTpuHealthSnapshot, 'live' | 'detail' | 'state'>): string {
  if (snapshot.detail) return snapshot.detail;
  switch (snapshot.live) {
    case 'online':
      return 'TPU lista';
    case 'idle':
      return 'En espera · Encender';
    case 'queued':
    case 'starting':
      return 'En cola / iniciando (6–22 min)';
    case 'offline':
      return 'Bridge no alcanzable';
    case 'error':
      return 'Error del bridge Kaggle';
    default:
      return snapshot.state || 'Estado desconocido';
  }
}

export async function readKaggleTpuHealth(
  baseUrl = kaggleTpuBaseUrl(),
  fetchImpl: typeof fetch = fetch,
  timeoutMs = Math.max(kaggleTpuHealthTimeoutMs(), 5_000),
): Promise<KaggleTpuHealthSnapshot> {
  const healthUrl = kaggleTpuHealthUrl(baseUrl);
  if (!healthUrl) {
    return {
      reachable: false,
      httpStatus: 0,
      ok: false,
      state: '',
      upstreamReady: false,
      model: null,
      detail: 'Kaggle TPU Bridge no está configurado.',
      live: 'unconfigured',
    };
  }
  try {
    const response = await fetchImpl(healthUrl, {
      method: 'GET',
      redirect: 'error',
      signal: AbortSignal.timeout(timeoutMs),
    });
    const raw = await response.text().catch(() => '');
    type HealthBody = {
      ok?: boolean;
      state?: string;
      upstreamReady?: boolean;
      model?: string;
      detail?: string;
    };
    let data: HealthBody | null = null;
    try {
      data = raw ? JSON.parse(raw) as HealthBody : null;
    } catch {
      data = null;
    }
    const reachable = true;
    const state = String(data?.state || '');
    const upstreamReady = data?.upstreamReady === true;
    const live = mapKaggleHealthToLive({
      reachable,
      httpStatus: response.status,
      ok: data?.ok,
      state,
      upstreamReady,
    });
    const snapshot: KaggleTpuHealthSnapshot = {
      reachable,
      httpStatus: response.status,
      ok: data?.ok === true || response.ok,
      state,
      upstreamReady,
      model: typeof data?.model === 'string' ? data.model : null,
      detail: typeof data?.detail === 'string' ? data.detail : '',
      live: response.ok || data ? live : (response.status ? 'error' : 'offline'),
    };
    snapshot.detail = kaggleLiveDetail(snapshot);
    if (!response.ok && !data) {
      snapshot.live = response.status === 401 || response.status === 403 ? 'error' : 'offline';
      snapshot.detail = `Bridge HTTP ${response.status}`;
    }
    return snapshot;
  } catch {
    return {
      reachable: false,
      httpStatus: 0,
      ok: false,
      state: '',
      upstreamReady: false,
      model: null,
      detail: 'Bridge no alcanzable',
      live: 'offline',
    };
  }
}

export async function isKaggleTpuReady(
  baseUrl = kaggleTpuBaseUrl(),
  fetchImpl: typeof fetch = fetch,
): Promise<boolean> {
  const snapshot = await readKaggleTpuHealth(baseUrl, fetchImpl, kaggleTpuHealthTimeoutMs());
  return snapshot.live === 'online' && (snapshot.upstreamReady || snapshot.state === 'ready');
}
