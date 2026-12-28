import { freeAiApiKey, freeAiBaseUrl, freeAiChatModel, freeAiConfigured } from './freeAiProvider.ts';
import { amdTokenFactoryApiKey, amdTokenFactoryBaseUrl, amdTokenFactoryConfigured, amdTokenFactoryDefaultModel } from './amdTokenFactoryProvider.ts';
import { logger } from '../utils/logger.ts';
import {
  mergeDiscoveryIntent,
  parseDiscoveryQuery,
  type DiscoveryAudioVariant,
  type DiscoveryIntent,
} from '../../shared/riffanDiscovery.ts';
import { DISCOVERY_INTENT_TTL_MS, discoveryCacheGet, discoveryCacheSet } from './riffanDiscoveryCache.ts';
import { getAmdTokenLabConfig } from './amdTokenLab.ts';
import { isKaggleTpuReady, kaggleTpuApiKey, kaggleTpuBaseUrl, kaggleTpuConfigured, kaggleTpuModel } from './kaggleTpuProvider.ts';

export type DiscoveryAiProviderId = 'nvidia' | 'sambanova' | 'groq' | 'cloudflare' | 'amd' | 'kilo' | 'ovhcloud' | 'kaggle-tpu' | 'freeai' | 'amd-factory';

export interface DiscoveryAiAttempt {
  provider: DiscoveryAiProviderId;
  baseUrl: string;
  apiKey: string;
  model: string;
  anonymous?: boolean;
}

const NVIDIA_BASE = 'https://integrate.api.nvidia.com/v1';
const GROQ_BASE = 'https://api.groq.com/openai/v1';
const KILO_BASE = 'https://ai-gateway.kilo.ai/api/v1';
const OVH_BASE = 'https://oai.endpoints.kepler.ai.cloud.ovh.net/v1';
const DISCOVERY_CHAT_MAX_TOKENS = 400;
const NVIDIA_DISCOVERY_MAX_TOKENS = 1200;

const providerHits = new Map<DiscoveryAiProviderId, number[]>();

let fetchImpl: typeof fetch = fetch;

export function setDiscoveryFetchForTests(next: typeof fetch | null): void {
  fetchImpl = next ?? fetch;
}

export function resetDiscoveryRateLimitForTests(): void {
  providerHits.clear();
}

export function isDiscoveryAiEnabled(): boolean {
  return /^(1|true|yes)$/i.test(String(process.env.RIFFAN_DISCOVERY_AI_ENABLED || '').trim());
}

export function discoveryAiRpm(): number {
  const raw = Number(process.env.RIFFAN_DISCOVERY_AI_RPM || 4);
  return Number.isFinite(raw) ? Math.max(1, Math.min(30, Math.round(raw))) : 4;
}

export function discoveryAiMaxAttempts(): number {
  const raw = Number(process.env.RIFFAN_DISCOVERY_AI_MAX_ATTEMPTS || 2);
  return Number.isFinite(raw) ? Math.max(1, Math.min(4, Math.round(raw))) : 2;
}

function env(name: string): string {
  return process.env[name]?.trim() || '';
}

export function listDiscoveryAiAttempts(): DiscoveryAiAttempt[] {
  const attempts: DiscoveryAiAttempt[] = [];
  const groq = env('GROQ_API_KEY');
  if (groq) {
    attempts.push({
      provider: 'groq',
      baseUrl: GROQ_BASE,
      apiKey: groq,
      model: env('GROQ_AI_MODEL') || 'openai/gpt-oss-120b',
    });
  }
  if (freeAiConfigured()) {
    attempts.push({
      provider: 'freeai',
      apiKey: freeAiApiKey(),
      baseUrl: freeAiBaseUrl(),
      model: freeAiChatModel(),
    });
  }
  const cfAccount = env('CLOUDFLARE_ACCOUNT_ID');
  const cfToken = env('CLOUDFLARE_API_TOKEN');
  if (cfAccount && cfToken) {
    attempts.push({
      provider: 'cloudflare',
      baseUrl: `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(cfAccount)}/ai/v1`,
      apiKey: cfToken,
      model: env('CLOUDFLARE_AI_MODEL') || '@cf/meta/llama-3.3-70b-instruct-fp8-fast',
    });
  }
  if (kaggleTpuConfigured()) {
    const apiKey = kaggleTpuApiKey();
    attempts.push({
      provider: 'kaggle-tpu',
      baseUrl: kaggleTpuBaseUrl(),
      apiKey,
      model: kaggleTpuModel(),
      anonymous: !apiKey,
    });
  }
  const nvidia = env('NVIDIA_NIM_API_KEY');
  if (nvidia) {
    attempts.push({
      provider: 'nvidia',
      baseUrl: NVIDIA_BASE,
      apiKey: nvidia,
      model: (() => {
        const requested = env('NVIDIA_NIM_MODEL') || 'nvidia/nemotron-3.5-super-vl-120b-a12b';
        return /nemotron-3-ultra-550b/i.test(requested) ? 'nvidia/nemotron-3.5-lightning-30b-a3b' : requested;
      })(),
    });
  }
  const amdCfg = getAmdTokenLabConfig();
  if (amdCfg) {
    attempts.push({
      provider: 'amd',
      baseUrl: amdCfg.baseUrl,
      apiKey: amdCfg.apiKey,
      model: amdCfg.models.fast,
    });
  }
  if (amdTokenFactoryConfigured()) {
    attempts.push({
      provider: 'amd-factory',
      apiKey: amdTokenFactoryApiKey(),
      baseUrl: amdTokenFactoryBaseUrl(),
      model: amdTokenFactoryDefaultModel(),
    });
  }
  const kiloKey = env('KILO_API_KEY');
  if (kiloKey || /^(1|true|yes)$/i.test(env('KILO_FREE_ENABLED'))) {
    attempts.push({
      provider: 'kilo',
      baseUrl: KILO_BASE,
      apiKey: kiloKey,
      model: env('KILO_AI_MODEL') || 'kilo-auto/free',
      anonymous: !kiloKey,
    });
  }
  if (/^(1|true|yes)$/i.test(env('OVHCLOUD_ANON_ENABLED'))) {
    attempts.push({
      provider: 'ovhcloud',
      baseUrl: OVH_BASE,
      apiKey: '',
      model: env('OVHCLOUD_AI_MODEL') || 'Qwen3.8-27B',
      anonymous: true,
    });
  }
  return attempts;
}

export function allowDiscoveryProviderRequest(provider: DiscoveryAiProviderId, now = Date.now()): boolean {
  const windowMs = 60_000;
  const hits = (providerHits.get(provider) || []).filter((ts) => ts > now - windowMs);
  if (hits.length >= discoveryAiRpm()) {
    providerHits.set(provider, hits);
    return false;
  }
  hits.push(now);
  providerHits.set(provider, hits);
  return true;
}

function parseJsonObject(text: string): Record<string, unknown> | null {
  const trimmed = text.trim().replace(/^```(?:json)?/i, '').replace(/```$/, '').trim();
  try {
    const parsed = JSON.parse(trimmed) as unknown;
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : null;
  } catch {
    const match = trimmed.match(/\{[\s\S]*\}/);
    if (!match) return null;
    try {
      return JSON.parse(match[0]) as Record<string, unknown>;
    } catch {
      return null;
    }
  }
}

function asText(value: unknown): string {
  if (typeof value === 'string') return value.trim();
  if (Array.isArray(value)) {
    return value
      .map((part) => {
        if (typeof part === 'string') return part;
        if (part && typeof part === 'object' && typeof (part as { text?: unknown }).text === 'string') {
          return (part as { text: string }).text;
        }
        return '';
      })
      .join('\n')
      .trim();
  }
  return '';
}

export function extractDiscoveryChatText(data: unknown): string {
  if (!data || typeof data !== 'object') return '';
  const choice = (data as { choices?: Array<Record<string, unknown>> }).choices?.[0];
  if (!choice) return '';
  const message = (choice.message && typeof choice.message === 'object' ? choice.message : {}) as Record<string, unknown>;
  const candidates = [
    asText(message.content),
    asText(message.reasoning_content),
    asText(message.reasoning),
    asText(choice.reasoning_content),
    asText(choice.reasoning),
    asText((data as { reasoning_content?: unknown }).reasoning_content),
  ];
  for (const text of candidates) {
    if (text && parseJsonObject(text)) return text;
  }
  return candidates.find(Boolean) || '';
}

function discoveryMaxTokens(provider: DiscoveryAiProviderId): number {
  return provider === 'nvidia' ? NVIDIA_DISCOVERY_MAX_TOKENS : DISCOVERY_CHAT_MAX_TOKENS;
}

function discoveryChatBody(attempt: DiscoveryAiAttempt, prompt: string, suppressThinking: boolean): Record<string, unknown> {
  const body: Record<string, unknown> = {
    model: attempt.model,
    temperature: 0.1,
    max_tokens: discoveryMaxTokens(attempt.provider),
    messages: [
      {
        role: 'system',
        content:
          'Parse a movie/series discovery query into compact JSON. Keys: genres (English TMDB names), moods, yearFrom, yearTo, maxRuntimeMin, minRuntimeMin, audio (castellano|latino|spanish|vose|english|null), mediaType (movie|tv|all), keywords. No markdown.',
      },
      { role: 'user', content: prompt },
    ],
  };
  if (attempt.provider === 'nvidia' && suppressThinking) {
    body.chat_template_kwargs = { enable_thinking: false };
    body.reasoning_effort = 'low';
  }
  if (attempt.provider === 'groq' && /gpt-oss/i.test(attempt.model)) {
    body.reasoning_effort = 'low';
  }
  return body;
}

async function chat(attempt: DiscoveryAiAttempt, prompt: string, signal?: AbortSignal): Promise<string> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (!attempt.anonymous && attempt.apiKey) headers.Authorization = 'Bearer ' + attempt.apiKey;
  const url = attempt.baseUrl.replace(/\/+$/, '') + '/chat/completions';
  const timeout = AbortSignal.timeout(12_000);
  const requestSignal = signal ? AbortSignal.any([signal, timeout]) : timeout;
  const post = (suppressThinking: boolean) =>
    fetchImpl(url, {
      method: 'POST',
      redirect: 'error',
      headers,
      body: JSON.stringify(discoveryChatBody(attempt, prompt, suppressThinking)),
      signal: requestSignal,
    });

  let response = await post(attempt.provider === 'nvidia');
  if (attempt.provider === 'nvidia' && response.status === 400) {
    await response.body?.cancel().catch(() => {});
    response = await post(false);
  }
  if (!response.ok) {
    await response.body?.cancel().catch(() => {});
    throw new Error('discovery_ai_' + response.status);
  }
  const data = (await response.json()) as unknown;
  const choice = (data as {choices?: Array<{finish_reason?: string; message?: {content?: unknown}}>} | null)?.choices?.[0];
  if (choice?.finish_reason === 'length') throw new Error('discovery_ai_truncated');
  const text = attempt.provider === 'freeai' || attempt.provider === 'amd-factory'
    ? asText(choice?.message?.content)
    : extractDiscoveryChatText(data);
  if (!text) throw new Error('discovery_ai_empty');
  return text;
}

function asAudio(value: unknown): DiscoveryAudioVariant | null {
  const raw = String(value || '').toLowerCase();
  if (raw === 'castellano' || raw === 'latino' || raw === 'spanish' || raw === 'vose' || raw === 'english') return raw;
  return null;
}

export async function enrichDiscoveryIntentWithAi(
  query: string,
  base: DiscoveryIntent,
  signal?: AbortSignal,
): Promise<{ intent: DiscoveryIntent; provider: DiscoveryAiProviderId | null; cached: boolean }> {
  if (!isDiscoveryAiEnabled()) return { intent: base, provider: null, cached: false };
  const cacheKey = 'riffan:discovery:intent:' + base.normalized;
  const cached = await discoveryCacheGet<{ intent: Partial<DiscoveryIntent>; provider: DiscoveryAiProviderId }>(cacheKey);
  if (cached?.intent && cached.provider) {
    return { intent: mergeDiscoveryIntent(base, cached.intent), provider: cached.provider, cached: true };
  }

  const attempts = listDiscoveryAiAttempts();
  let used = 0;
  const maxAttempts = discoveryAiMaxAttempts();
  for (const attempt of attempts) {
    if (used >= maxAttempts) break;
    if (attempt.provider === 'kaggle-tpu') {
      const ready = await isKaggleTpuReady(attempt.baseUrl, fetchImpl);
      if (!ready) continue;
    }
    if (!allowDiscoveryProviderRequest(attempt.provider)) continue;
    used += 1;
    try {
      const text = await chat(attempt, query, signal);
      const parsed = parseJsonObject(text);
      if (!parsed) throw new Error('discovery_ai_json');
      const extra: Partial<DiscoveryIntent> = {
        genres: Array.isArray(parsed.genres) ? parsed.genres.map(String) : undefined,
        moods: Array.isArray(parsed.moods) ? parsed.moods.map(String) : undefined,
        yearFrom: typeof parsed.yearFrom === 'number' ? parsed.yearFrom : undefined,
        yearTo: typeof parsed.yearTo === 'number' ? parsed.yearTo : undefined,
        maxRuntimeMin: typeof parsed.maxRuntimeMin === 'number' ? parsed.maxRuntimeMin : undefined,
        minRuntimeMin: typeof parsed.minRuntimeMin === 'number' ? parsed.minRuntimeMin : undefined,
        audio: asAudio(parsed.audio),
        mediaType: parsed.mediaType === 'tv' || parsed.mediaType === 'movie' ? parsed.mediaType : undefined,
        keywords: Array.isArray(parsed.keywords) ? parsed.keywords.map(String) : undefined,
      };
      const intent = mergeDiscoveryIntent(base, extra);
      await discoveryCacheSet(cacheKey, { intent: extra, provider: attempt.provider }, DISCOVERY_INTENT_TTL_MS);
      return { intent, provider: attempt.provider, cached: false };
    } catch (error) {
      logger.info(
        { provider: attempt.provider, reason: error instanceof Error ? error.message : 'ai_failed' },
        'riffan_discovery_ai_failover',
      );
    }
  }
  return { intent: base, provider: null, cached: false };
}

function scoreEmbeddingVectors(
  documents: Array<{ id: string; text: string }>,
  vectors: number[][],
): Map<string, number> | null {
  if (vectors.length !== documents.length + 1) return null;
  const queryVec = vectors[0];
  const scores = new Map<string, number>();
  documents.forEach((doc, index) => {
    scores.set(doc.id, cosine(queryVec, vectors[index + 1]));
  });
  return scores;
}

export async function rerankWithNvidiaEmbeddings(
  query: string,
  documents: Array<{ id: string; text: string }>,
  signal?: AbortSignal,
): Promise<Map<string, number> | null> {
  if (!isDiscoveryAiEnabled() || documents.length === 0) return null;
  const inputs = [query, ...documents.map((doc) => doc.text.slice(0, 500))];

  const nvidiaKey = env('NVIDIA_NIM_API_KEY');
  if (nvidiaKey && allowDiscoveryProviderRequest('nvidia')) {
    try {
      const response = await fetchImpl(NVIDIA_BASE + '/embeddings', {
        method: 'POST',
        redirect: 'error',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + nvidiaKey },
        body: JSON.stringify({
          model: env('NVIDIA_NIM_EMBED_MODEL') || 'nvidia/nemotron-3.5-embed-8b',
          input: inputs,
          input_type: 'query',
          truncate: 'END',
        }),
        signal: signal ?? AbortSignal.timeout(12_000),
      });
      if (response.ok) {
        const data = (await response.json()) as { data?: Array<{ embedding?: number[] }> };
        const vectors = data.data?.map((row) => row.embedding).filter((row): row is number[] => Array.isArray(row)) || [];
        const scored = scoreEmbeddingVectors(documents, vectors);
        if (scored) return scored;
      } else {
        await response.body?.cancel().catch(() => {});
      }
    } catch {
      // fall through to Cloudflare bge-m3
    }
  }

  const cfAccount = env('CLOUDFLARE_ACCOUNT_ID');
  const cfToken = env('CLOUDFLARE_API_TOKEN');
  if (cfAccount && cfToken && allowDiscoveryProviderRequest('cloudflare')) {
    try {
      const response = await fetchImpl(
        `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(cfAccount)}/ai/run/@cf/baai/bge-m3`,
        {
          method: 'POST',
          redirect: 'error',
          headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + cfToken },
          body: JSON.stringify({ text: inputs }),
          signal: signal ?? AbortSignal.timeout(12_000),
        },
      );
      if (response.ok) {
        const data = (await response.json()) as { result?: { data?: number[][] } };
        const vectors = (data.result?.data || []).filter((row): row is number[] => Array.isArray(row));
        const scored = scoreEmbeddingVectors(documents, vectors);
        if (scored) return scored;
      } else {
        await response.body?.cancel().catch(() => {});
      }
    } catch {
      // fall through to OVHcloud anonymous bge-m3
    }
  }

  if (/^(1|true|yes)$/i.test(env('OVHCLOUD_ANON_ENABLED')) && allowDiscoveryProviderRequest('ovhcloud')) {
    try {
      const response = await fetchImpl(OVH_BASE + '/embeddings', {
        method: 'POST',
        redirect: 'error',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ model: 'bge-m3', input: inputs }),
        signal: signal ?? AbortSignal.timeout(12_000),
      });
      if (response.ok) {
        const data = (await response.json()) as { data?: Array<{ embedding?: number[] }> };
        const vectors = data.data?.map((row) => row.embedding).filter((row): row is number[] => Array.isArray(row)) || [];
        const scored = scoreEmbeddingVectors(documents, vectors);
        if (scored) return scored;
      } else {
        await response.body?.cancel().catch(() => {});
      }
    } catch {
      return null;
    }
  }

  return null;
}

function cosine(a: number[], b: number[]): number {
  const n = Math.min(a.length, b.length);
  let dot = 0;
  let na = 0;
  let nb = 0;
  for (let i = 0; i < n; i++) {
    dot += a[i] * b[i];
    na += a[i] * a[i];
    nb += b[i] * b[i];
  }
  if (!na || !nb) return 0;
  return dot / (Math.sqrt(na) * Math.sqrt(nb));
}

export function parseDiscoveryQueryForTests(query: string): DiscoveryIntent {
  return parseDiscoveryQuery(query);
}
