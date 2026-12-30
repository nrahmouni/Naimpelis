import { logger } from '../utils/logger.ts';
import {
  AMD_TOKENLAB_DEFAULT_SCRIPT_MODEL,
  amdTokenLabScriptFallbackModel,
} from '../../shared/amdTokenLabModels.ts';
import { AmdTokenLabError, amdChat, hasAmdTokenLab, type AmdMessage } from './amdTokenLab.ts';
import {
  isKaggleTpuFreeModel,
  isKaggleTpuReady,
  kaggleTpuApiKey,
  kaggleTpuBaseUrl,
  kaggleTpuConfigured,
  kaggleTpuModel,
} from './kaggleTpuProvider.ts';
import {
  isAmdTokenFactoryFallbackUrl,
  isAmdTokenFactoryModel,
} from '../../shared/amdTokenFactoryModels.ts';
import { isFreeAiFallbackUrl, isFreeAiModel } from '../../shared/freeAiModels.ts';
import {
  amdTokenFactoryApiKey,
  amdTokenFactoryBaseUrl,
  amdTokenFactoryConfigured,
  amdTokenFactoryModels,
} from './amdTokenFactoryProvider.ts';
import {
  freeAiApiKey,
  freeAiBaseUrl,
  freeAiCascadeModels,
  freeAiConfigured,
} from './freeAiProvider.ts';
import { routeAiChat, type AiChatMessage, type AiChatTask } from './riffanAiHubService.ts';

export class CineStudioFallbackAiError extends Error {
  constructor(public readonly status: number, message: string, public readonly retryAfterSec?: number) {
    super(message);
  }
}

export type FreeCascadeProviderId =
  | 'kaggle-tpu'
  | 'nvidia'
  | 'freeai'
  | 'groq'
  | 'cloudflare'
  | 'amd'
  | 'amd-factory'
  | 'requesty'
  | 'openrouter'
  | 'sambanova'
  | 'zai'
  | 'kilo'
  | 'vaaya'
  | 'ovhcloud'
  | 'custom';

export interface FreeCascadeAttempt {
  provider: FreeCascadeProviderId;
  baseUrl: string;
  apiKey: string;
  model: string;
  anonymous?: boolean;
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
const CLOUDFLARE_DEFAULT_MODEL = '@cf/meta/llama-3.3-70b-instruct-fp8-fast';
const REQUESTY_BASE_URL = 'https://router.requesty.ai/v1';
const REQUESTY_DEFAULT_MODEL = 'google/gemma-4-31b-it';
const REQUESTY_FREE_MODELS = new Set([
  'google/gemma-4-31b-it',
  'gemma-4-31b-it',
  'nvidia/nemotron-3.5-super-vl-120b-a12b',
  'nvidia/nemotron-3.5-lightning-30b-a3b',
  'nvidia/nemotron-3-nano-omni-30b-a3b-reasoning',
]);
const KILO_BASE_URL = 'https://ai-gateway.kilo.ai/api/v1';
const KILO_DEFAULT_MODEL = 'kilo-auto/free';
const VAAYA_DEFAULT_BASE_URL = 'https://vaaya.ai/api/llm/v1';
const VAAYA_DEFAULT_MODEL = 'vaaya/free';
const OVH_BASE_URL = 'https://oai.endpoints.kepler.ai.cloud.ovh.net/v1';
const OVH_DEFAULT_MODEL = 'Qwen3.8-27B';
const OVH_FREE_MODELS = new Set([
  'gpt-oss-120b',
  'gpt-oss-20b',
  'Qwen3.8-27B',
  'Qwen3.6-27B',
  'qwen-3-8-27b',
  'qwen-3-6-27b',
  'qwen3-vl-30b-a3b',
]);
const ovhRecentRequests: number[] = [];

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

export function isRequestyFallbackUrl(baseUrl: string): boolean {
  try {
    return new URL(baseUrl).hostname.toLowerCase().endsWith('requesty.ai');
  } catch {
    return /requesty\.ai/i.test(baseUrl);
  }
}

export function isKiloFallbackUrl(baseUrl: string): boolean {
  try {
    return new URL(baseUrl).hostname.toLowerCase().includes('kilo.ai');
  } catch {
    return /kilo\.ai/i.test(baseUrl);
  }
}

export function isVaayaFallbackUrl(baseUrl: string): boolean {
  try {
    return new URL(baseUrl).hostname.toLowerCase().endsWith('vaaya.ai');
  } catch {
    return /vaaya\.ai/i.test(baseUrl);
  }
}

export function isOvhFallbackUrl(baseUrl: string): boolean {
  try {
    const host = new URL(baseUrl).hostname.toLowerCase();
    return host.includes('ovh.net') || host.includes('ovhcloud.com');
  } catch {
    return /ovh\.net|ovhcloud\.com/i.test(baseUrl);
  }
}

export function isKiloFreeModel(model: string): boolean {
  return model === 'kilo-auto/free' || model.endsWith(':free');
}

export function isVaayaFreeModel(model: string): boolean {
  return model === 'vaaya/free' || model.endsWith(':free');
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
  if (isRequestyFallbackUrl(baseUrl) && !REQUESTY_FREE_MODELS.has(model)) {
    throw new CineStudioFallbackAiError(
      400,
      'El modelo de Requesty debe estar en la lista gratuita (google/gemma-4-31b-it y equivalentes $0).'
    );
  }
  if (isKiloFallbackUrl(baseUrl) && !isKiloFreeModel(model)) {
    throw new CineStudioFallbackAiError(
      400,
      'El modelo de Kilo debe ser kilo-auto/free o terminar en :free.'
    );
  }
  if (isVaayaFallbackUrl(baseUrl) && !isVaayaFreeModel(model)) {
    throw new CineStudioFallbackAiError(
      400,
      'El modelo de Vaaya debe ser vaaya/free o terminar en :free.'
    );
  }
  if (isOvhFallbackUrl(baseUrl) && !OVH_FREE_MODELS.has(model)) {
    throw new CineStudioFallbackAiError(
      400,
      'El modelo anónimo de OVHcloud debe estar en la lista gratuita.'
    );
  }
  if (isKaggleTpuFallbackUrl(baseUrl) && !isKaggleTpuFreeModel(model)) {
    throw new CineStudioFallbackAiError(
      400,
      'El modelo de Kaggle TPU debe ser glm-5.3-flash o qwen3.8-27b.'
    );
  }
  if (isFreeAiFallbackUrl(baseUrl) && !isFreeAiModel(model)) {
    throw new CineStudioFallbackAiError(
      400,
      'El modelo de FreeAI.com debe estar en la lista gratuita verificada ($0).'
    );
  }
  if (isAmdTokenFactoryFallbackUrl(baseUrl) && (!amdTokenFactoryConfigured() || !isAmdTokenFactoryModel(model))) {
    throw new CineStudioFallbackAiError(
      400,
      'AMD Token Factory requiere confirmar el nivel gratuito y elegir un modelo permitido.'
    );
  }
}

export function isKaggleTpuFallbackUrl(baseUrl: string): boolean {
  try {
    const host = new URL(baseUrl).hostname.toLowerCase();
    return host === 'kaggle-tpu-bridge' || host.includes('kaggle-tpu');
  } catch {
    return /kaggle-tpu-bridge|kaggle-tpu/i.test(baseUrl);
  }
}

export function ovhAnonymousRequestsAllowed(): boolean {
  const now = Date.now();
  while (ovhRecentRequests.length && ovhRecentRequests[0] <= now - 60_000) ovhRecentRequests.shift();
  return ovhRecentRequests.length < 2;
}

export function noteOvhAnonymousRequest(): void {
  ovhRecentRequests.push(Date.now());
}

export function resetOvhAnonymousRateLimitForTests(): void {
  ovhRecentRequests.length = 0;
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

  if (kaggleTpuConfigured()) {
    const apiKey = kaggleTpuApiKey();
    pushAttempt(attempts, {
      provider: 'kaggle-tpu',
      baseUrl: kaggleTpuBaseUrl(),
      apiKey,
      model: kaggleTpuModel(),
      anonymous: !apiKey,
    });
  }

  const nvidiaKey = env('NVIDIA_NIM_API_KEY');
  if (nvidiaKey) {
    pushAttempt(attempts, {
      provider: 'nvidia',
      baseUrl: NVIDIA_BASE_URL,
      apiKey: nvidiaKey,
      model: (() => {
        const requested = env('NVIDIA_NIM_MODEL') || NVIDIA_DEFAULT_MODEL;
        return /nemotron-3-ultra-550b/i.test(requested) ? NVIDIA_DEFAULT_MODEL : requested;
      })(),
    });
  }

  if (freeAiConfigured()) {
    const apiKey = freeAiApiKey();
    const baseUrl = freeAiBaseUrl();
    for (const model of freeAiCascadeModels()) {
      pushAttempt(attempts, {
        provider: 'freeai',
        baseUrl,
        apiKey,
        model,
      });
    }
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

  if (amdTokenFactoryConfigured()) {
    const apiKey = amdTokenFactoryApiKey();
    const baseUrl = amdTokenFactoryBaseUrl();
    for (const model of amdTokenFactoryModels()) {
      pushAttempt(attempts, {
        provider: 'amd-factory',
        baseUrl,
        apiKey,
        model,
      });
    }
  }

  const requestyKey = env('REQUESTY_API_KEY');
  if (requestyKey) {
    pushAttempt(attempts, {
      provider: 'requesty',
      baseUrl: REQUESTY_BASE_URL,
      apiKey: requestyKey,
      model: env('REQUESTY_AI_MODEL') || REQUESTY_DEFAULT_MODEL,
    });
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

  const sambaKey = env('SAMBANOVA_API_KEY');
  const sambaEnabled = /^(1|true|yes)$/i.test(env('SAMBANOVA_FREE_ENABLED'));
  if (sambaKey && sambaEnabled) {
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

  const kiloKey = env('KILO_API_KEY');
  const kiloEnabled = Boolean(kiloKey) || /^(1|true|yes)$/i.test(env('KILO_FREE_ENABLED'));
  if (kiloEnabled) {
    pushAttempt(attempts, {
      provider: 'kilo',
      baseUrl: KILO_BASE_URL,
      apiKey: kiloKey,
      model: env('KILO_AI_MODEL') || KILO_DEFAULT_MODEL,
      anonymous: !kiloKey,
    });
  }

  const vaayaKey = env('VAAYA_API_KEY');
  if (vaayaKey) {
    pushAttempt(attempts, {
      provider: 'vaaya',
      baseUrl: trimSlash(env('VAAYA_BASE_URL') || VAAYA_DEFAULT_BASE_URL),
      apiKey: vaayaKey,
      model: env('VAAYA_MODEL') || VAAYA_DEFAULT_MODEL,
    });
  }

  if (/^(1|true|yes)$/i.test(env('OVHCLOUD_ANON_ENABLED'))) {
    pushAttempt(attempts, {
      provider: 'ovhcloud',
      baseUrl: OVH_BASE_URL,
      apiKey: '',
      model: env('OVHCLOUD_AI_MODEL') || OVH_DEFAULT_MODEL,
      anonymous: true,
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
  if (isOvhFallbackUrl(baseUrl)) {
    throw new CineStudioFallbackAiError(
      400,
      'OVHcloud solo se usa en modo anónimo con OVHCLOUD_ANON_ENABLED=true, nunca con una clave de pago.'
    );
  }
  assertFreeFallbackModel(baseUrl, model);
  return { baseUrl: trimSlash(baseUrl), apiKey, model };
}

export function hasCineStudioFallbackAi(): boolean {
  try {
    return listFreeCascadeAttempts().length > 0;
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
  if ([400, 401, 402, 403, 404, 408, 413, 422, 429].includes(status)) return true;
  return status >= 500 && status <= 599;
}

export function providerTimedOut(error: unknown): boolean {
  return error instanceof Error && (error.name === 'TimeoutError' || error.name === 'AbortError' ||
    /timed? ?out|ETIMEDOUT|UND_ERR_.*TIMEOUT/i.test(error.message));
}
function isFailoverError(error: unknown): boolean {
  if (providerTimedOut(error)) return true;
  if (error instanceof AmdTokenLabError || error instanceof CineStudioFallbackAiError) {
    return isCineStudioFallbackEligibleStatus(error.status) || error.status === 502;
  }
  if (error instanceof SyntaxError) return true;
  if (error instanceof Error) {
    return /JSON|incompleta|inválido|no válido|Unexpected token|guion sin partes|fetch failed|ECONNRESET|ECONNREFUSED|ETIMEDOUT|Kaggle TPU session is not active/i.test(error.message);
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
  if (attempt.provider === 'ovhcloud') {
    if (!ovhAnonymousRequestsAllowed()) {
      throw new CineStudioFallbackAiError(429, 'OVHcloud anónimo alcanzó el límite de 2 solicitudes por minuto.');
    }
    noteOvhAnonymousRequest();
  }
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (!attempt.anonymous && attempt.apiKey) {
    headers.Authorization = 'Bearer ' + attempt.apiKey;
  }
  if (attempt.provider === 'openrouter' || attempt.provider === 'requesty') {
    headers['HTTP-Referer'] = env('PUBLIC_BASE_URL') || 'https://riffantv.duckdns.org';
    headers['X-Title'] = 'CineStudio';
  }
  const payload: Record<string, unknown> = {
    model: attempt.model,
    messages: opts.messages,
    max_tokens: opts.maxTokens,
    temperature: 0.3,
    stream: false,
  };
  if (attempt.provider === 'nvidia' && /nemotron/i.test(attempt.model)) {
    payload.chat_template_kwargs = { enable_thinking: false };
  }
  if (attempt.provider === 'groq' && /gpt-oss/i.test(attempt.model)) {
    payload.reasoning_effort = 'low';
  }
  const response = await fetch(chatCompletionsUrl(attempt.baseUrl), {
    method: 'POST',
    redirect: 'error',
    headers,
    body: JSON.stringify(payload),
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
    const retry = response.headers.get('retry-after');
    const seconds = Number(retry) || (retry ? (Date.parse(retry)-Date.now())/1000 : 0);
    throw new CineStudioFallbackAiError(status, 'El proveedor gratuito no pudo procesar la solicitud.', Math.ceil(seconds) || undefined);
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

export interface StudioRouting {
  preferred?: string;
  onAttempt?: (provider: string, model: string) => void;
  blocked: Map<string, number>;
  lastSuccess?: string;
}

export function studioAttempts(primary?: string) {
  // Restrict production jobs to known free deployments. Custom URLs never receive scripts.
  return listFreeCascadeAttempts(primary).filter(({ provider, model }) => {
    if (provider === 'nvidia') return model === NVIDIA_DEFAULT_MODEL;
    if (provider === 'groq') return model === GROQ_DEFAULT_MODEL;
    if (provider === 'sambanova') return model === SAMBANOVA_DEFAULT_MODEL;
    if (provider === 'cloudflare') return [CLOUDFLARE_DEFAULT_MODEL,'@cf/meta/llama-3.3-70b-instruct-fp8-fast'].includes(model);
    return ['amd','freeai','amd-factory','kaggle-tpu','ovhcloud','kilo','openrouter'].includes(provider);
  });
}

const studioPauses = new Map<string,number>();
let aiGatewayDownUntil = 0;

function isAiGatewayEnabled(): boolean {
  if (process.env.RIFFAN_AI_GATEWAY_ENABLED === 'false') return false;
  if (process.env.NODE_ENV === 'test' && !process.env.RIFFAN_AI_GATEWAY_URL) return false;
  return Date.now() >= aiGatewayDownUntil;
}

function inferGatewayTask(
  messages: Array<{ role: string; content: unknown }>,
  maxTokens: number,
): AiChatTask {
  const hasImage = messages.some(
    (m) =>
      Array.isArray(m.content) &&
      m.content.some((part) => typeof part === 'object' && part !== null && 'image_url' in part),
  );
  if (hasImage) return 'vision';
  if (maxTokens <= 650) return 'fast';
  return 'code';
}

export async function cineStudioFreeCascadeChat(opts: {
  messages: AmdMessage[] | Array<{ role: 'system' | 'assistant' | 'user'; content: unknown }>;
  maxTokens: number;
  timeoutMs: number;
  signal?: AbortSignal;
  amdModel?: string;
  skipAmd?: boolean;
  validate?: (text: string) => void;
  routing?: StudioRouting;
}): Promise<{ text: string; model: string; provider: FreeCascadeProviderId }> {
  // Tier 0: Private Contabo Unified AI Gateway (12-key NVIDIA NIM rotation + AMD TokenLab fallback)
  if (isAiGatewayEnabled()) {
    try {
      opts.signal?.throwIfAborted();
      const task = inferGatewayTask(opts.messages, opts.maxTokens);
      const gw = await routeAiChat({
        task,
        messages: opts.messages as AiChatMessage[],
        maxTokens: opts.maxTokens,
        temperature: 0.2,
        timeoutMs: Math.min(opts.timeoutMs, 28_000),
      });
      const text = String(gw.content || '').trim();
      if (gw.ok && text) {
        opts.validate?.(text);
        const mappedProvider: FreeCascadeProviderId =
          gw.provider === 'amd-tokenlab' ? 'amd' : 'nvidia';
        return {
          text,
          model: gw.model || 'nvidia/nemotron-3-ultra-550b-a55b',
          provider: mappedProvider,
        };
      }
    } catch (gwErr) {
      if (opts.signal?.aborted) throw gwErr;
      // Trip brief cooldown if gateway is unreachable so existing cascade runs immediately
      aiGatewayDownUntil = Date.now() + 30_000;
    }
  }

  const route = opts.routing;
  const attempts = (route ? studioAttempts(opts.amdModel) : listFreeCascadeAttempts(opts.amdModel)).filter((attempt) => !(opts.skipAmd && attempt.provider === 'amd'));
  if (route) {
    const order = [route.lastSuccess, route.preferred, 'groq','amd','nvidia','sambanova','cloudflare','freeai','amd-factory','kaggle-tpu','kilo','ovhcloud','openrouter'];
    const rank = (a:FreeCascadeAttempt) => a.provider==='amd' && a.model!==opts.amdModel ? order.length : order.indexOf(a.provider);
    attempts.sort((a,b)=>rank(a)-rank(b));
  }
  if (!attempts.length) {
    throw new CineStudioFallbackAiError(503, 'No hay ningún proveedor de IA gratuito configurado.');
  }

  let lastError: unknown;
  let tried = 0;
  for (let index = 0; index < attempts.length; index++) {
    const attempt = attempts[index];
    opts.signal?.throwIfAborted();
    if (route) {
      if (tried >= 4) break;
      if ((route.blocked.get(attempt.provider) || 0)>Date.now() || (studioPauses.get(attempt.provider)||0)>Date.now()) continue;
      tried++;
      route.onAttempt?.(attempt.provider,attempt.model);
    }
    const timeoutMs = index === 0 ? opts.timeoutMs : Math.min(35_000, opts.timeoutMs);
    try {
      if (attempt.provider === 'kaggle-tpu') {
        const ready = await isKaggleTpuReady(attempt.baseUrl);
        if (!ready) {
          throw new CineStudioFallbackAiError(503, 'Kaggle TPU session is not active');
        }
      }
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
      try {
        opts.validate?.(result.text);
      } catch {
        throw new CineStudioFallbackAiError(502, 'El modelo devolvió un guion incompleto o con formato o duración incorrectos.');
      }
      if (route) route.lastSuccess=attempt.provider;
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
      if (route) {
        const status = error instanceof CineStudioFallbackAiError || error instanceof AmdTokenLabError ? error.status : 0;
        const retry = error instanceof CineStudioFallbackAiError || error instanceof AmdTokenLabError ? error.retryAfterSec : undefined;
        if(status===429 || status===401 || status===403 || status===402)
          studioPauses.set(attempt.provider,Date.now()+1000*Math.max(1,retry || (status===429?60:300)));
        if(providerTimedOut(error)||status===503) route.blocked.set(attempt.provider,Date.now()+60_000);
        logger.warn({provider:attempt.provider,model:attempt.model,status,timeout:providerTimedOut(error)},'cinestudio_script_attempt_failed');
      }
      lastError = error;
      if (!isFailoverError(error) || index === attempts.length - 1) throw error;
      logger.warn({
        provider: attempt.provider,
        model: attempt.model,
        next: attempts[index + 1]?.provider,
        reason: providerTimedOut(error) ? 'timeout' : 'provider_or_validation_error',
      }, 'cinestudio_free_cascade_failover');
    }
  }

  throw lastError instanceof Error ? lastError : new CineStudioFallbackAiError(429, 'Los proveedores gratuitos están en pausa. Vuelve a intentarlo en unos minutos.');
}
