import { logger } from '../utils/logger.ts';
import {
  AMD_TOKENLAB_DEFAULT_DECISION_MODEL,
  AMD_TOKENLAB_DEFAULT_SCRIPT_MODEL,
  AMD_TOKENLAB_DEFAULT_VISION_MODEL,
  AMD_TOKENLAB_MAX_REQUESTS_PER_MINUTE,
} from '../../shared/amdTokenLabModels.ts';

const base = 'https://api.tokenlab.amd.com/v1';
type Task = 'text' | 'vision' | 'decision';
type Image = { type: 'image_url'; image_url: { url: string } };
type Text = { type: 'text'; text: string };
export type AmdMessage = { role: 'system' | 'assistant' | 'user'; content: string | Array<Text | Image> };
export type AmdQuestion = { type: 'score'; instructions: string; criteria: string[] };
export type AmdAnswer = { confidence?: number; probabilities?: Record<string, number> };
const defaults = {
  text: AMD_TOKENLAB_DEFAULT_SCRIPT_MODEL,
  vision: AMD_TOKENLAB_DEFAULT_VISION_MODEL,
  decision: AMD_TOKENLAB_DEFAULT_DECISION_MODEL,
};
let active = 0;
let heavy = 0;
const recentRequests: number[] = [];

export function amdTokenLabRequestsPerMinute(): number {
  const configuredLimit = Number(process.env.AMD_TOKENLAB_REQUESTS_PER_MINUTE || AMD_TOKENLAB_MAX_REQUESTS_PER_MINUTE);
  return Number.isFinite(configuredLimit)
    ? Math.min(AMD_TOKENLAB_MAX_REQUESTS_PER_MINUTE, Math.max(1, Math.floor(configuredLimit)))
    : AMD_TOKENLAB_MAX_REQUESTS_PER_MINUTE;
}

function apiKey(): string | undefined {
  return process.env.AMD_TOKENLAB_API_KEY?.trim() || process.env.CINESTUDIO_TOKENLAB_API_KEY?.trim();
}
export function hasAmdTokenLab(): boolean {
  return Boolean(apiKey());
}

export function getAmdTokenLabConfig(): {
  baseUrl: string;
  apiKey: string;
  models: { fast: string; vision: string };
} | null {
  const key = apiKey();
  if (!key) return null;
  return {
    baseUrl: base,
    apiKey: key,
    models: {
      fast: modelFor('text'),
      vision: modelFor('vision'),
    },
  };
}
export class AmdTokenLabError extends Error {
  constructor(
    public readonly status: number,
    message: string,
    public readonly retryAfterSec?: number,
  ) { super(message); }
}

export function parseRetryAfterHeader(value: string | null): number | undefined {
  if (!value) return undefined;
  const seconds = Number(value);
  if (Number.isFinite(seconds) && seconds >= 0) return Math.min(120, Math.max(0, Math.ceil(seconds)));
  const dateMs = Date.parse(value);
  if (!Number.isFinite(dateMs)) return undefined;
  return Math.min(120, Math.max(0, Math.ceil((dateMs - Date.now()) / 1000)));
}

async function request<T>(task: Task, endpoint: string, model: string, payload: object, timeoutMs: number, signal?: AbortSignal): Promise<T> {
  const key = apiKey();
  if (!key) throw new AmdTokenLabError(503, 'AMD Token Lab no está configurado.');
  const isHeavy = timeoutMs > 25_000 || task === 'vision';
  if (active >= 2 || (isHeavy && heavy > 0)) throw new AmdTokenLabError(429, 'AMD está ocupado. Vuelve a intentarlo en unos segundos.', 3);
  if (signal?.aborted) throw signal.reason;
  const started = Date.now();
  while (recentRequests.length && recentRequests[0] <= started - 60_000) recentRequests.shift();
  const requestLimit = amdTokenLabRequestsPerMinute();
  if (recentRequests.length >= requestLimit) throw new AmdTokenLabError(429, 'Se alcanzó el límite de solicitudes AMD del servidor.', 8);
  recentRequests.push(started);
  const timeout = AbortSignal.timeout(timeoutMs);
  active++;
  if (isHeavy) heavy++;
  let status = 0;
  let usage: { prompt_tokens?: number; completion_tokens?: number; cost?: number } | undefined;
  try {
    const response = await fetch(base + endpoint, {
      method: 'POST', redirect: 'error',
      headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' },
      body: JSON.stringify({ model, ...payload }),
      signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
    });
    status = response.status;
    if (!response.ok) {
      const retryAfterSec = status === 429 ? parseRetryAfterHeader(response.headers.get('Retry-After')) : undefined;
      await response.body?.cancel().catch(() => {});
      const message = status === 401 || status === 403 ? 'AMD rechazó la clave del servidor.'
        : status === 429
          ? (retryAfterSec == null
            ? 'AMD agotó los puntos disponibles.'
            : 'AMD alcanzó su cuota. Vuelve a intentarlo en unos segundos.')
          : 'AMD no pudo procesar la solicitud.';
      throw new AmdTokenLabError(status, message, retryAfterSec);
    }
    const data = await response.json() as T & { usage?: { prompt_tokens?: number; completion_tokens?: number; cost?: number } };
    usage = data.usage;
    return data;
  } finally {
    active--;
    if (isHeavy) heavy--;
    logger.info({
      task, model, status, elapsedMs: Date.now() - started,
      promptTokens: usage?.prompt_tokens,
      completionTokens: usage?.completion_tokens,
      cost: usage?.cost,
    }, 'amd_tokenlab_request');
  }
}
function modelFor(task: Task): string {
  return process.env['AMD_TOKENLAB_' + task.toUpperCase() + '_MODEL']?.trim() || defaults[task];
}
export async function amdChat(opts: {
  messages: AmdMessage[]; task?: 'text' | 'vision'; model?: string; maxTokens: number;
  timeoutMs: number; signal?: AbortSignal;
}): Promise<{ text: string; model: string }> {
  const task = opts.task || 'text';
  const model = opts.model || modelFor(task);
  const data = await request<{ choices?: Array<{ message?: { content?: string }; finish_reason?: string }> }>(
    task, '/chat/completions', model,
    { messages: opts.messages, max_tokens: opts.maxTokens, temperature: 0.3, stream: false },
    opts.timeoutMs, opts.signal
  );
  const choice = data.choices?.[0];
  const text = choice?.message?.content?.trim();
  if (!text || choice?.finish_reason === 'length') throw new AmdTokenLabError(502, 'AMD devolvió una respuesta incompleta.');
  return { text, model };
}
export async function amdDecide(state: object, questions: Record<string, AmdQuestion>, signal?: AbortSignal) {
  const model = modelFor('decision');
  const data = await request<{ answers?: Record<string, AmdAnswer> }>(
    'decision', '/systemone', model, { state, questions }, 15_000, signal
  );
  return data.answers || {};
}
export function parseAmdObject(text: string): Record<string, unknown> {
  const parsed: unknown = JSON.parse(text.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, ''));
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('AMD devolvió un formato inválido.');
  return parsed as Record<string, unknown>;
}
