import { readFile } from 'node:fs/promises';
import { logger } from '../../utils/logger.ts';
import { getAmdTokenLabConfig } from '../amdTokenLab.ts';

const NVIDIA_CHAT_URL = 'https://integrate.api.nvidia.com/v1/chat/completions';
const OVH_CHAT_URL = 'https://oai.endpoints.kepler.ai.cloud.ovh.net/v1/chat/completions';
const OVH_VISION_MODEL = 'qwen3-vl-30b-a3b';
const ERROR_SNIPPET_MAX = 180;

export interface NvidiaVisionScore {
  index: number;
  score: number;
  reason: string;
}

export interface NvidiaVisionAttempt {
  scores: NvidiaVisionScore[] | null;
  reason: string | null;
}

let fetchImpl: typeof fetch = fetch;

export function setNvidiaVisionFetchForTests(next: typeof fetch | null): void {
  fetchImpl = next ?? fetch;
}

export function nvidiaVisionConfigured(): boolean {
  return Boolean(process.env.NVIDIA_NIM_API_KEY?.trim());
}

export function nvidiaVisionModel(): string {
  const requested = process.env.NVIDIA_NIM_MODEL?.trim() || 'nvidia/nemotron-3.5-super-vl-120b-a12b';
  if (/nemotron-3-ultra-550b/i.test(requested)) return 'nvidia/nemotron-3.5-super-vl-120b-a12b';
  return requested;
}

function ovhVisionEnabled(): boolean {
  const raw = process.env.OVHCLOUD_ANON_ENABLED?.trim() || '';
  return !/^(0|false|no|off)$/i.test(raw);
}

export function buildNvidiaVisionPayload(options: {
  prompt: string;
  images: Array<{ mime: 'image/jpeg' | 'image/png'; base64: string }>;
  model?: string;
}) {
  const model = options.model || nvidiaVisionModel();
  const payload: Record<string, unknown> = {
    model,
    temperature: 0.1,
    max_tokens: 500,
    messages: [
      {
        role: 'user',
        content: [
          { type: 'text', text: options.prompt },
          ...options.images.map((image) => ({
            type: 'image_url',
            image_url: { url: `data:${image.mime};base64,${image.base64}` },
          })),
        ],
      },
    ],
  };
  if (/nemotron/i.test(model)) {
    payload.chat_template_kwargs = { enable_thinking: false };
  }
  return payload;
}

export function sanitizeNvidiaVisionSnippet(raw: string): string {
  return String(raw || '')
    .replace(/Bearer\s+[A-Za-z0-9._\-]+/gi, 'Bearer [redacted]')
    .replace(/nvapi-[A-Za-z0-9_\-]+/gi, '[redacted]')
    .replace(/api[_-]?key["']?\s*[:=]\s*["']?[^"'&\s]+/gi, 'api_key=[redacted]')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, ERROR_SNIPPET_MAX);
}

function isTimeoutError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const name = String((error as { name?: string }).name || '');
  const message = String((error as { message?: string }).message || '');
  return name === 'TimeoutError' || name === 'AbortError' || /timeout|aborted/i.test(message);
}

function warnNvidiaVisionFailure(reason: string, extra: Record<string, unknown> = {}): void {
  if (process.env.NODE_ENV !== 'production') console.warn('[cinestudio] nvidia vision fallback', { reason, ...extra });
}

async function readErrorSnippet(response: Response): Promise<string> {
  try {
    return sanitizeNvidiaVisionSnippet(await response.text());
  } catch {
    return '';
  }
}

async function readVisionImages(files: string[]): Promise<Array<{ mime: 'image/jpeg' | 'image/png'; base64: string }>> {
  return Promise.all(
    files.map(async (file) => ({
      mime: file.endsWith('.png') ? ('image/png' as const) : ('image/jpeg' as const),
      base64: (await readFile(file)).toString('base64'),
    })),
  );
}

async function ovhVisionRequest(options: {
  prompt: string;
  images: Array<{ mime: 'image/jpeg' | 'image/png'; base64: string }>;
  timeoutMs?: number;
  signal?: AbortSignal;
}): Promise<{ text: string | null; reason: string | null }> {
  if (!ovhVisionEnabled()) return { text: null, reason: 'ovh_disabled' };
  try {
    const timeout = AbortSignal.timeout(options.timeoutMs ?? 18_000);
    const signal = options.signal ? AbortSignal.any([options.signal, timeout]) : timeout;
    const response = await fetchImpl(OVH_CHAT_URL, {
      method: 'POST',
      redirect: 'error',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(
        buildNvidiaVisionPayload({
          prompt: options.prompt,
          images: options.images,
          model: OVH_VISION_MODEL,
        }),
      ),
      signal,
    });
    if (!response.ok) {
      const snippet = await readErrorSnippet(response);
      logger.info({ status: response.status, snippet }, 'cinestudio_ovh_vision_fallback');
      return { text: null, reason: 'ovh_http_' + response.status };
    }
    const data = (await response.json()) as { choices?: Array<{ message?: { content?: string } }> };
    const text = data.choices?.[0]?.message?.content?.trim() || '';
    if (!text) return { text: null, reason: 'ovh_empty' };
    return { text, reason: null };
  } catch (error) {
    options.signal?.throwIfAborted();
    logger.info(
      { reason: error instanceof Error ? error.message : 'ovh_vision_failed' },
      'cinestudio_ovh_vision_fallback',
    );
    return { text: null, reason: isTimeoutError(error) ? 'ovh_timeout' : 'ovh_error' };
  }
}

async function amdVisionRequest(options: {
  prompt: string;
  images: Array<{ mime: 'image/jpeg' | 'image/png'; base64: string }>;
  timeoutMs?: number;
  signal?: AbortSignal;
}): Promise<{ text: string | null; reason: string | null }> {
  const cfg = getAmdTokenLabConfig();
  if (!cfg) return { text: null, reason: 'amd_unconfigured' };
  try {
    const timeout = AbortSignal.timeout(options.timeoutMs ?? 18_000);
    const signal = options.signal ? AbortSignal.any([options.signal, timeout]) : timeout;
    const response = await fetchImpl(`${cfg.baseUrl.replace(/\/+$/, '')}/chat/completions`, {
      method: 'POST',
      redirect: 'error',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer ' + cfg.apiKey,
      },
      body: JSON.stringify(
        buildNvidiaVisionPayload({
          prompt: options.prompt,
          images: options.images,
          model: cfg.models.vision,
        }),
      ),
      signal,
    });
    if (!response.ok) {
      const snippet = await readErrorSnippet(response);
      logger.info({ status: response.status, snippet }, 'cinestudio_amd_vision_fallback');
      return { text: null, reason: 'amd_http_' + response.status };
    }
    const data = (await response.json()) as { choices?: Array<{ message?: { content?: string } }> };
    const text = data.choices?.[0]?.message?.content?.trim() || '';
    if (!text) return { text: null, reason: 'amd_empty' };
    return { text, reason: null };
  } catch (error) {
    options.signal?.throwIfAborted();
    logger.info(
      { reason: error instanceof Error ? error.message : 'amd_vision_failed' },
      'cinestudio_amd_vision_fallback',
    );
    return { text: null, reason: isTimeoutError(error) ? 'amd_timeout' : 'amd_error' };
  }
}

async function nvidiaVisionRequest(options: {
  prompt: string;
  files: string[];
  timeoutMs?: number;
  signal?: AbortSignal;
}): Promise<{ text: string | null; reason: string | null }> {
  const apiKey = process.env.NVIDIA_NIM_API_KEY?.trim();
  if (!options.files.length) return { text: null, reason: 'local_heuristic' };
  if (!apiKey) return { text: null, reason: 'nvidia_unconfigured' };

  let images: Array<{ mime: 'image/jpeg' | 'image/png'; base64: string }> = [];
  let nvidiaReason = 'nvidia_error';
  try {
    images = await readVisionImages(options.files);
    const timeout = AbortSignal.timeout(options.timeoutMs ?? 18_000);
    const signal = options.signal ? AbortSignal.any([options.signal, timeout]) : timeout;
    const response = await fetchImpl(NVIDIA_CHAT_URL, {
      method: 'POST',
      redirect: 'error',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer ' + apiKey,
      },
      body: JSON.stringify(
        buildNvidiaVisionPayload({
          prompt: options.prompt,
          images,
        }),
      ),
      signal,
    });
    if (!response.ok) {
      const snippet = await readErrorSnippet(response);
      nvidiaReason = 'nvidia_http_' + response.status;
      warnNvidiaVisionFailure(nvidiaReason, { status: response.status, snippet });
      logger.info({ status: response.status, reason: nvidiaReason, snippet }, 'cinestudio_nvidia_vision_fallback');
    } else {
      const data = (await response.json()) as { choices?: Array<{ message?: { content?: string } }> };
      const text = data.choices?.[0]?.message?.content?.trim() || '';
      if (text) return { text, reason: null };
      nvidiaReason = 'nvidia_empty';
      warnNvidiaVisionFailure(nvidiaReason);
    }
  } catch (error) {
    options.signal?.throwIfAborted();
    nvidiaReason = isTimeoutError(error) ? 'nvidia_timeout' : 'nvidia_error';
    warnNvidiaVisionFailure(nvidiaReason, {
      detail: sanitizeNvidiaVisionSnippet(error instanceof Error ? error.message : 'nvidia_vision_failed'),
    });
    logger.info(
      { reason: error instanceof Error ? error.message : 'nvidia_vision_failed' },
      'cinestudio_nvidia_vision_fallback',
    );
  }

  if (!images.length) {
    try {
      images = await readVisionImages(options.files);
    } catch {
      return { text: null, reason: nvidiaReason };
    }
  }
  const amd = await amdVisionRequest({
    prompt: options.prompt,
    images,
    timeoutMs: options.timeoutMs,
    signal: options.signal,
  });
  if (amd.text) return amd;

  const ovh = await ovhVisionRequest({
    prompt: options.prompt,
    images,
    timeoutMs: options.timeoutMs,
    signal: options.signal,
  });
  if (ovh.text) return ovh;
  return { text: null, reason: nvidiaReason };
}

export async function attemptNvidiaVisionScores(options: {
  prompt: string;
  files: string[];
  timeoutMs?: number;
  signal?: AbortSignal;
}): Promise<NvidiaVisionAttempt> {
  const result = await nvidiaVisionRequest(options);
  if (!result.text) return { scores: null, reason: result.reason };
  const scores = parseVisionScores(result.text, options.files.length);
  if (!scores) {
    warnNvidiaVisionFailure('nvidia_unparsed');
    return { scores: null, reason: 'nvidia_unparsed' };
  }
  return { scores, reason: null };
}

export async function scoreFramesWithNvidiaVision(options: {
  prompt: string;
  files: string[];
  timeoutMs?: number;
  signal?: AbortSignal;
}): Promise<NvidiaVisionScore[] | null> {
  return (await attemptNvidiaVisionScores(options)).scores;
}

export function parseVisionScores(text: string, count: number): NvidiaVisionScore[] | null {
  const trimmed = text.trim().replace(/^```(?:json)?/i, '').replace(/```$/, '').trim();
  try {
    const parsed = JSON.parse(trimmed.match(/\{[\s\S]*\}|\[[\s\S]*\]/)?.[0] || trimmed) as unknown;
    const rows = Array.isArray(parsed)
      ? parsed
      : parsed && typeof parsed === 'object' && Array.isArray((parsed as { scores?: unknown }).scores)
        ? ((parsed as { scores: unknown[] }).scores)
        : parsed && typeof parsed === 'object' && typeof (parsed as { best?: unknown }).best === 'number'
          ? [{ index: (parsed as { best: number }).best, score: 10, reason: String((parsed as { reason?: string }).reason || '') }]
          : null;
    if (!rows) return null;
    const scores: NvidiaVisionScore[] = [];
    for (const row of rows) {
      if (!row || typeof row !== 'object') continue;
      const index = Number((row as { index?: unknown }).index);
      const score = Number((row as { score?: unknown }).score);
      if (!Number.isInteger(index) || index < 0 || index >= count || !Number.isFinite(score)) continue;
      scores.push({ index, score, reason: String((row as { reason?: unknown }).reason || '') });
    }
    return scores.length ? scores : null;
  } catch {
    return null;
  }
}

export async function nvidiaVisionChat(options: {
  prompt: string;
  files: string[];
  timeoutMs?: number;
  signal?: AbortSignal;
}): Promise<string | null> {
  return (await nvidiaVisionRequest(options)).text;
}

export async function reviewClipWithNvidiaVision(options: {
  files: string[];
  title: string;
  signal?: AbortSignal;
}): Promise<{ ok: boolean; reason: string } | null> {
  const scores = await scoreFramesWithNvidiaVision({
    files: options.files,
    signal: options.signal,
    prompt:
      'Evalúa estas muestras de un reel vertical. Comprueba nitidez, que no sean negras o fundidos, legibilidad de subtítulos y que caras/acción queden en zona segura. Responde JSON {"ok":true,"reason":"","scores":[{"index":0,"score":8,"reason":""}]}.',
  });
  if (!scores) return null;
  const average = scores.reduce((sum, row) => sum + row.score, 0) / scores.length;
  if (average < 4.2) return { ok: false, reason: scores[0]?.reason || 'muestras visuales débiles' };
  return { ok: true, reason: '' };
}
