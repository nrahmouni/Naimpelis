import { logger } from '../utils/logger.ts';
import {
  AMD_TOKENLAB_DEFAULT_SCRIPT_MODEL,
  amdTokenLabScriptFallbackModel,
} from '../../shared/amdTokenLabModels.ts';
import { AmdTokenLabError, amdChat, hasAmdTokenLab, type AmdMessage } from './amdTokenLab.ts';

export class CineStudioFallbackAiError extends Error {
  constructor(public readonly status: number, message: string) {
    super(message);
  }
}

export type FreeCascadeProviderId =
  | 'amd'
  | 'openrouter'
  | 'cloudflare'
  | 'groq'
  | 'nvidia'
  | 'sambanova'
  | 'zai'
  | 'custom';

export interface FreeCascadeAttempt {
  provider: FreeCascadeProviderId;
  baseUrl: string;
  apiKey: string;
  model: string;
}

const OPENROUTER_BASE_URL = 'https://openrouter.ai/api/v1';
const OPENROUTER_DEFAULT_MODEL = 'z-ai/glm-5.3:free';
const OPENROUTER_SECONDARY_MODEL = 'google/gemma-4-31b-it:free';
const GROQ_BASE_URL = 'https://api.groq.com/openai/v1';
const GROQ_DEFAULT_MODEL = 'openai/gpt-oss-120b';
const NVIDIA_BASE_URL = 'https://integrate.api.nvidia.com/v1';
const NVIDIA_DEFAULT_MODEL = 'nvidia/nemotron-3.5-super-vl-120b-a12b';
const SAMBANOVA_BASE_URL = 'https://api.sambanova.ai/v1';
const SAMBANOVA_DEFAULT_MODEL = 'gemma-4-31B-it';
const ZAI_DEFAULT_BASE_URL = 'https://api.z.ai/api/paas/v4';
const ZAI_DEFAULT_MODEL = 'glm-4.7-flash';
const ZAI_FREE_MODELS = new Set(['glm-4.7-flash', 'glm-4.5-flash', 'glm-4.6v-flash']);
const CLOUDFLARE_DEFAULT_MODEL = '@cf/google/gemma-4-26b-a4b-it';

export function isOpenRouterFallbackUrl(baseUrl: string): boolean {
  try {
    return new URL(baseUrl).hostname.toLowerCase().endsWith('openrouter.ai');
  } catch {
    return /openrouter\.ai/i.test(baseUrl);
  }
}

export function isZaiFallbackUrl(baseUrl: string): boolean {
  try {
    const host = new URL(baseUrl).hostname.toLowerCase();
    return host === 'api.z.ai' || host.endsWith('.z.ai');
  } catch {
    return /api\.z\.ai/i.test(baseUrl);
  }
}

export function isCloudflareFallbackUrl(baseUrl: string): boolean {
  try {
    return new URL(baseUrl).hostname.toLowerCase().endsWith('cloudflare.com');
  } catch {
    return /cloudflare\.com/i.test(baseUrl);
  }
}

export function assertFreeFallbackModel(baseUrl: string, model: string): void {
  if (isOpenRouterFallbackUrl(baseUrl) && !model.endsWith(':free')) {
    throw new CineStudioFallbackAiError(
      400,
      'El modelo de respaldo de OpenRouter debe terminar en :free para evitar uso de pago.'
    );
  }
  if (isZaiFallbackUrl(baseUrl) && !ZAI_FREE_MODELS.has(model.toLowerCase())) {
    throw new CineStudioFallbackAiError(
      400,
      'El modelo de Z.ai debe ser un Flash gratuito (glm-4.7-flash, glm-4.5-flash o glm-4.6v-flash).'
    );
  }
  if (isCloudflareFallbackUrl(baseUrl) && !model.startsWith('@cf/')) {
    throw new CineStudioFallbackAiError(
      400,
      'El modelo de Cloudflare Workers AI debe usar el prefijo @cf/ para permanecer en el cupo gratuito.'
    );
  }
}

function trimSlash(value: string): string {
  return value.replace(/\/+$/, '');
}

function env(name: string): string {
  return process.env[name]?.trim() || '';
}

function pushAttempt(
  attempts: FreeCascadeAttempt[],
  attempt: FreeCascadeAttempt,
): void {
  try {
    assertFreeFallbackModel(attempt.baseUrl, attempt.model);
  } catch (error) {
    logger.warn({
      provider: attempt.provider,
      model: attempt.model,
      reason: error instanceof Error ? error.message : 'paid_model_blocked',
    }, 'cinestudio_free_cascade_skipped_paid_model');
    return;
  }
  if (attempts.some((row) => row.provider === attempt.provider && row.model === attempt.model)) return;
  attempts.push(attempt);
}

export function listFreeCascadeAttempts(amdPrimary?: string): FreeCascadeAttempt[] {
  const attempts: FreeCascadeAttempt[] = [];

  if (hasAmdTokenLab()) {
    const primary = amdPrimary?.trim() || AMD_TOKENLAB_DEFAULT_SCRIPT_MODEL;
    const amdKey = env('AMD_TOKENLAB_API_KEY') || env('CINESTUDIO_TOKENLAB_API_KEY');
    pushAttempt(attempts, {
      provider: 'amd',
      baseUrl: 'https://api.tokenlab.amd.com/v1',
      apiKey: amdKey,
      model: primary,
    });
    const secondary = amdTokenLabScriptFallbackModel(primary);
    if (secondary !== primary) {
      pushAttempt(attempts, {
        provider: 'amd',
        baseUrl: 'https://api.tokenlab.amd.com/v1',
        apiKey: amdKey,
        model: secondary,
      });
    }
  }

  const openRouterKey = env('OPENROUTER_API_KEY');
  if (openRouterKey) {
    const primary = env('OPENROUTER_AI_MODEL') || OPENROUTER_DEFAULT_MODEL;
    pushAttempt(attempts, {
      provider: 'openrouter',
      baseUrl: OPENROUTER_BASE_URL,
      apiKey: openRouterKey,
      model: primary,
    });
    pushAttempt(attempts, {
      provider: 'openrouter',
      baseUrl: OPENROUTER_BASE_URL,
      apiKey: openRouterKey,
      model: OPENROUTER_SECONDARY_MODEL,
    });
  }

  const cloudflareAccount = env('CLOUDFLARE_ACCOUNT_ID');
  const cloudflareToken = env('CLOUDFLARE_API_TOKEN');
  if (cloudflareAccount && cloudflareToken) {
    pushAttempt(attempts, {
      provider: 'cloudflare',
      baseUrl: `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(cloudflareAccount)}/ai/v1`,
      apiKey: cloudflareToken,
      model: env('CLOUDFLARE_AI_MODEL') || CLOUDFLARE_DEFAULT_MODEL,
    });
  }

  const groqKey = env('GROQ_API_KEY');
  if (groqKey) {
    pushAttempt(attempts, {
      provider: 'groq',
      baseUrl: GROQ_BASE_URL,
      apiKey: groqKey,
      model: env('GROQ_AI_MODEL') || GROQ_DEFAULT_MODEL,
    });
  }

  const nvidiaKey = env('NVIDIA_NIM_API_KEY');
  if (nvidiaKey) {
    pushAttempt(attempts, {
      provider: 'nvidia',
      baseUrl: NVIDIA_BASE_URL,
      apiKey: nvidiaKey,
      model: env('NVIDIA_NIM_MODEL') || NVIDIA_DEFAULT_MODEL,
    });
  }

  const sambaKey = env('SAMBANOVA_API_KEY');
  if (sambaKey) {
    pushAttempt(attempts, {
      provider: 'sambanova',
      baseUrl: SAMBANOVA_BASE_URL,
      apiKey: sambaKey,
      model: env('SAMBANOVA_AI_MODEL') || SAMBANOVA_DEFAULT_MODEL,
    });
  }

  const zaiKey = env('ZAI_API_KEY');
  if (zaiKey) {
    pushAttempt(attempts, {
      provider: 'zai',
      baseUrl: trimSlash(env('ZAI_AI_BASE_URL') || ZAI_DEFAULT_BASE_URL),
      apiKey: zaiKey,
      model: env('ZAI_AI_MODEL') || ZAI_DEFAULT_MODEL,
    });
  }

  try {
    const custom = getCineStudioFallbackAiConfig();
    if (custom) {
      pushAttempt(attempts, {
        provider: 'custom',
        baseUrl: custom.baseUrl,
        apiKey: custom.apiKey,
        model: custom.model,
      });
    }
  } catch (error) {
    logger.warn({
      reason: error instanceof Error ? error.message : 'paid_custom_fallback_blocked',
    }, 'cinestudio_free_cascade_skipped_paid_model');
  }

  return attempts;
}

export function getCineStudioFallbackAiConfig(): { baseUrl: string; apiKey: string; model: string } | null {
  const baseUrl = env('CINESTUDIO_FALLBACK_AI_BASE_URL');
  const apiKey = env('CINESTUDIO_FALLBACK_AI_API_KEY');
  const model = env('CINESTUDIO_FALLBACK_AI_MODEL');
  if (!baseUrl || !apiKey || !model) return null;
  assertFreeFallbackModel(baseUrl, model);
  return { baseUrl: trimSlash(baseUrl), apiKey, model };
}

export function hasCineStudioFallbackAi(): boolean {
  try {
    return listFreeCascadeAttempts().some((attempt) => attempt.provider !== 'amd');
  } catch {
    return false;
  }
}

export function hasAnyFreeCascadeProvider(): boolean {
  return listFreeCascadeAttempts().length > 0;
}

function chatCompletionsUrl(baseUrl: string): string {
  return /\/chat\/completions$/i.test(baseUrl) ? baseUrl : trimSlash(baseUrl) + '/chat/completions';
}

export function isCineStudioFallbackEligibleStatus(status: number, _retryAfterSec?: number): boolean {
  if ([401, 402, 403, 404, 429].includes(status)) return true;
  return status >= 500 && status <= 599;
}

function isFailoverError(error: unknown): boolean {
  if (error instanceof AmdTokenLabError || error instanceof CineStudioFallbackAiError) {
    return isCineStudioFallbackEligibleStatus(error.status) || error.status === 502;
  }
  if (error instanceof SyntaxError) return true;
  if (error instanceof Error) {
    return /JSON|incompleta|inválido|no válido|Unexpected token|guion sin partes|fetch failed|ECONNRESET|ETIMEDOUT/i.test(error.message);
  }
  return false;
}

async function openAiCompatibleChat(
  attempt: FreeCascadeAttempt,
  opts: {
    messages: Array<{ role: 'system' | 'assistant' | 'user'; content: unknown }>;
    maxTokens: number;
    timeoutMs: number;
    signal?: AbortSignal;
  },
): Promise<{ text: string; model: string; provider: FreeCascadeProviderId }> {
  const started = Date.now();
  const timeout = AbortSignal.timeout(opts.timeoutMs);
  const headers: Record<string, string> = {
    Authorization: 'Bearer ' + attempt.apiKey,
    'Content-Type': 'application/json',
  };
  if (attempt.provider === 'openrouter') {
    headers['HTTP-Referer'] = env('PUBLIC_BASE_URL') || 'https://riffantv.duckdns.org';
    headers['X-Title'] = 'CineStudio';
  }
  const response = await fetch(chatCompletionsUrl(attempt.baseUrl), {
    method: 'POST',
    redirect: 'error',
    headers,
    body: JSON.stringify({
      model: attempt.model,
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
    logger.info({
      provider: attempt.provider,
      model: attempt.model,
      status,
      elapsedMs: Date.now() - started,
    }, 'cinestudio_free_cascade_request');
    throw new CineStudioFallbackAiError(status, 'El proveedor gratuito no pudo procesar la solicitud.');
  }
  let data: {
    choices?: Array<{ message?: { content?: string }; finish_reason?: string }>;
    usage?: { prompt_tokens?: number; completion_tokens?: number; cost?: number };
  };
  try {
    data = await response.json() as typeof data;
  } catch {
    throw new CineStudioFallbackAiError(502, 'El proveedor gratuito devolvió JSON inválido.');
  }
  logger.info({
    provider: attempt.provider,
    model: attempt.model,
    status,
    elapsedMs: Date.now() - started,
    promptTokens: data.usage?.prompt_tokens,
    completionTokens: data.usage?.completion_tokens,
    cost: data.usage?.cost,
  }, 'cinestudio_free_cascade_request');
  const choice = data.choices?.[0];
  const text = choice?.message?.content?.trim();
  if (!text || choice?.finish_reason === 'length') {
    throw new CineStudioFallbackAiError(502, 'El proveedor gratuito devolvió una respuesta incompleta.');
  }
  return { text, model: attempt.model, provider: attempt.provider };
}

export async function cineStudioFallbackChat(opts: {
  messages: Array<{ role: 'system' | 'assistant' | 'user'; content: unknown }>;
  maxTokens: number;
  timeoutMs: number;
  signal?: AbortSignal;
}): Promise<{ text: string; model: string }> {
  const result = await cineStudioFreeCascadeChat({ ...opts, skipAmd: true });
  return { text: result.text, model: result.model };
}

export async function cineStudioFreeCascadeChat(opts: {
  messages: AmdMessage[] | Array<{ role: 'system' | 'assistant' | 'user'; content: unknown }>;
  maxTokens: number;
  timeoutMs: number;
  signal?: AbortSignal;
  amdModel?: string;
  skipAmd?: boolean;
  validate?: (text: string) => void;
}): Promise<{ text: string; model: string; provider: FreeCascadeProviderId }> {
  const attempts = listFreeCascadeAttempts(opts.amdModel).filter((attempt) => !(opts.skipAmd && attempt.provider === 'amd'));
  if (!attempts.length) {
    throw new CineStudioFallbackAiError(503, 'No hay ningún proveedor de IA gratuito configurado.');
  }

  let lastError: unknown;
  for (let index = 0; index < attempts.length; index++) {
    const attempt = attempts[index];
    opts.signal?.throwIfAborted();
    const timeoutMs = index === 0 ? opts.timeoutMs : Math.min(35_000, opts.timeoutMs);
    try {
      const result = attempt.provider === 'amd'
        ? {
          ...(await amdChat({
            messages: opts.messages as AmdMessage[],
            model: attempt.model,
            maxTokens: opts.maxTokens,
            timeoutMs,
            signal: opts.signal,
          })),
          provider: 'amd' as const,
        }
        : await openAiCompatibleChat(attempt, { ...opts, timeoutMs });
      opts.validate?.(result.text);
      if (index > 0) {
        logger.warn({
          provider: attempt.provider,
          model: attempt.model,
          previous: attempts[index - 1]?.provider,
        }, 'cinestudio_free_cascade_failover');
      }
      return result;
    } catch (error) {
      opts.signal?.throwIfAborted();
      lastError = error;
      if (!isFailoverError(error) || index === attempts.length - 1) throw error;
      logger.warn({
        provider: attempt.provider,
        model: attempt.model,
        next: attempts[index + 1]?.provider,
        reason: error instanceof Error ? error.message : 'failover',
      }, 'cinestudio_free_cascade_failover');
    }
  }

  throw lastError instanceof Error ? lastError : new CineStudioFallbackAiError(502, 'Ningún proveedor gratuito devolvió un resultado válido.');
}
