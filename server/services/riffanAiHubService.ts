/**
 * @module server/services/riffanAiHubService
 * Unified client for the private Contabo Riffan AI Gateway (:18799).
 * All API keys remain strictly on the host (/root/.config/opencode/secrets/*);
 * RiffanTV never stores or exposes provider secrets.
 */

export type AiChatTask = 'fast' | 'code' | 'orchestrator' | 'vision';

export interface AiChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string | Array<Record<string, unknown>>;
}

export interface AiChatOptions {
  task?: AiChatTask;
  prompt?: string;
  messages?: AiChatMessage[];
  maxTokens?: number;
  temperature?: number;
  enableThinking?: boolean;
  timeoutMs?: number;
}

export interface AiChatResult {
  ok: boolean;
  task: string;
  provider?: string;
  model?: string;
  latency_ms?: number;
  attempts?: number;
  content?: string;
  usage?: Record<string, unknown>;
  error?: string;
  details?: string[];
}

const DEFAULT_GATEWAY_URL = (
  process.env.RIFFAN_AI_GATEWAY_URL || 'http://172.18.0.1:18799'
).replace(/\/+$/, '');

async function gatewayFetchJson<T>(
  path: string,
  init: RequestInit & { timeoutMs?: number } = {},
): Promise<T> {
  const { timeoutMs = 45_000, ...rest } = init;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(`${DEFAULT_GATEWAY_URL}${path}`, {
      ...rest,
      signal: controller.signal,
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        ...(rest.headers || {}),
      },
    });
    const text = await res.text();
    let parsed: unknown;
    try {
      parsed = text ? JSON.parse(text) : {};
    } catch {
      parsed = { ok: false, error: `invalid_json_http_${res.status}`, raw: text.slice(0, 300) };
    }
    return parsed as T;
  } finally {
    clearTimeout(timer);
  }
}

export async function getAiHubHealth(): Promise<Record<string, unknown>> {
  return gatewayFetchJson('/health', { method: 'GET', timeoutMs: 5_000 });
}

export async function getAiHubCatalog(): Promise<Record<string, unknown>> {
  return gatewayFetchJson('/ai/catalog', { method: 'GET', timeoutMs: 8_000 });
}

export async function routeAiChat(opts: AiChatOptions): Promise<AiChatResult> {
  return gatewayFetchJson<AiChatResult>('/ai/route', {
    method: 'POST',
    timeoutMs: opts.timeoutMs ?? 45_000,
    body: JSON.stringify({
      task: opts.task ?? 'fast',
      prompt: opts.prompt,
      messages: opts.messages,
      max_tokens: opts.maxTokens ?? 800,
      temperature: opts.temperature ?? 0.2,
      enable_thinking: opts.enableThinking ?? false,
    }),
  });
}

export async function rerankCatalogPassages(
  query: string,
  passages: string[],
): Promise<Record<string, unknown>> {
  return gatewayFetchJson('/ai/route', {
    method: 'POST',
    timeoutMs: 30_000,
    body: JSON.stringify({ task: 'rerank', query, passages }),
  });
}

export async function evaluateActionSafety(
  state: string,
  questions?: Record<string, unknown>,
): Promise<Record<string, unknown>> {
  return gatewayFetchJson('/ai/route', {
    method: 'POST',
    timeoutMs: 30_000,
    body: JSON.stringify({ task: 'safety', state, questions }),
  });
}

export async function generateFlux3Image(params: {
  prompt: string;
  width?: number;
  height?: number;
  steps?: number;
}): Promise<Record<string, unknown>> {
  return gatewayFetchJson('/ai/route', {
    method: 'POST',
    timeoutMs: 95_000,
    body: JSON.stringify({
      task: 'image',
      prompt: params.prompt,
      width: params.width ?? 1024,
      height: params.height ?? 1024,
      steps: params.steps ?? 28,
    }),
  });
}

export async function generateTrellis3D(imageDataUri: string): Promise<Record<string, unknown>> {
  return gatewayFetchJson('/ai/route', {
    method: 'POST',
    timeoutMs: 185_000,
    body: JSON.stringify({ task: '3d', image: imageDataUri }),
  });
}

export async function invokeCosmos3Nano(prompt: string): Promise<Record<string, unknown>> {
  return gatewayFetchJson('/ai/route', {
    method: 'POST',
    timeoutMs: 185_000,
    body: JSON.stringify({ task: 'cosmos', prompt }),
  });
}
