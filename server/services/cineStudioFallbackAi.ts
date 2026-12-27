import { logger } from '../utils/logger.ts';

export class CineStudioFallbackAiError extends Error {
  constructor(public readonly status: number, message: string) {
    super(message);
  }
}

export function isOpenRouterFallbackUrl(baseUrl: string): boolean {
  try {
    return new URL(baseUrl).hostname.toLowerCase().endsWith('openrouter.ai');
  } catch {
    return /openrouter\.ai/i.test(baseUrl);
  }
}

export function assertFreeFallbackModel(baseUrl: string, model: string): void {
  if (isOpenRouterFallbackUrl(baseUrl) && !model.endsWith(':free')) {
    throw new CineStudioFallbackAiError(
      400,
      'El modelo de respaldo de OpenRouter debe terminar en :free para evitar uso de pago.'
    );
  }
}

export function getCineStudioFallbackAiConfig(): { baseUrl: string; apiKey: string; model: string } | null {
  const baseUrl = process.env.CINESTUDIO_FALLBACK_AI_BASE_URL?.trim();
  const apiKey = process.env.CINESTUDIO_FALLBACK_AI_API_KEY?.trim();
  const model = process.env.CINESTUDIO_FALLBACK_AI_MODEL?.trim();
  if (!baseUrl || !apiKey || !model) return null;
  assertFreeFallbackModel(baseUrl, model);
  return { baseUrl: baseUrl.replace(/\/+$/, ''), apiKey, model };
}

export function hasCineStudioFallbackAi(): boolean {
  try {
    return Boolean(getCineStudioFallbackAiConfig());
  } catch {
    return false;
  }
}

function chatCompletionsUrl(baseUrl: string): string {
  return /\/chat\/completions$/i.test(baseUrl) ? baseUrl : baseUrl + '/chat/completions';
}

export async function cineStudioFallbackChat(opts: {
  messages: Array<{ role: 'system' | 'assistant' | 'user'; content: unknown }>;
  maxTokens: number;
  timeoutMs: number;
  signal?: AbortSignal;
}): Promise<{ text: string; model: string }> {
  const config = getCineStudioFallbackAiConfig();
  if (!config) throw new CineStudioFallbackAiError(503, 'El proveedor de respaldo de IA no está configurado.');
  const started = Date.now();
  const timeout = AbortSignal.timeout(opts.timeoutMs);
  const response = await fetch(chatCompletionsUrl(config.baseUrl), {
    method: 'POST',
    redirect: 'error',
    headers: { Authorization: 'Bearer ' + config.apiKey, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: config.model,
      messages: opts.messages,
      max_tokens: opts.maxTokens,
      temperature: 0.3,
      stream: false,
    }),
    signal: opts.signal ? AbortSignal.any([opts.signal, timeout]) : timeout,
  });
  const status = response.status;
  if (!response.ok) {
    await response.body?.cancel().catch(() => {});
    logger.info({ provider: 'fallback', model: config.model, status, elapsedMs: Date.now() - started }, 'cinestudio_fallback_ai_request');
    throw new CineStudioFallbackAiError(status, 'El proveedor de respaldo no pudo procesar la solicitud.');
  }
  const data = await response.json() as {
    choices?: Array<{ message?: { content?: string }; finish_reason?: string }>;
    usage?: { prompt_tokens?: number; completion_tokens?: number; cost?: number };
  };
  logger.info({
    provider: 'fallback',
    model: config.model,
    status,
    elapsedMs: Date.now() - started,
    promptTokens: data.usage?.prompt_tokens,
    completionTokens: data.usage?.completion_tokens,
    cost: data.usage?.cost,
  }, 'cinestudio_fallback_ai_request');
  const choice = data.choices?.[0];
  const text = choice?.message?.content?.trim();
  if (!text || choice?.finish_reason === 'length') {
    throw new CineStudioFallbackAiError(502, 'El proveedor de respaldo devolvió una respuesta incompleta.');
  }
  return { text, model: config.model };
}

export function isCineStudioFallbackEligibleStatus(status: number, retryAfterSec?: number): boolean {
  if (status === 401 || status === 402 || status === 403) return true;
  if (status === 429) return retryAfterSec == null;
  return status >= 500 && status <= 599;
}
