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

export async function isKaggleTpuReady(
  baseUrl = kaggleTpuBaseUrl(),
  fetchImpl: typeof fetch = fetch,
): Promise<boolean> {
  const healthUrl = kaggleTpuHealthUrl(baseUrl);
  if (!healthUrl) return false;
  try {
    const response = await fetchImpl(healthUrl, {
      method: 'GET',
      redirect: 'error',
      signal: AbortSignal.timeout(kaggleTpuHealthTimeoutMs()),
    });
    if (!response.ok) {
      await response.body?.cancel().catch(() => {});
      return false;
    }
    const data = (await response.json().catch(() => null)) as
      | { state?: string; upstreamReady?: boolean }
      | null;
    if (!data) return false;
    if (data.upstreamReady === true) return true;
    return data.state === 'ready';
  } catch {
    return false;
  }
}
