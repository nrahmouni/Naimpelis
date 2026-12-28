import { logger } from '../../utils/logger.ts';
import type {
  AiChatFallbackStep,
  AiChatLiveStatus,
  AiChatProviderHealth,
  AiChatProviderId,
  AiChatTokenUsage,
} from '../../../shared/aichat.ts';
import {
  autoCascadeTargets,
  defaultModelForProvider,
  isProviderConfigured,
  kaggleOrigin,
  listPublicModels,
  publicProviderHealthSkeleton,
  resolveRuntimeTarget,
  type AiChatRuntimeTarget,
} from './aichatCatalog.ts';
import { isKaggleTpuReady } from '../kaggleTpuProvider.ts';
import { formatCatalogContext, searchAiChatCatalog } from './aichatCatalogContext.ts';
import { collectConfiguredSecrets, publicErrorMessage, redactSecrets } from './aichatSecrets.ts';

export interface AiChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export interface AiChatRequest {
  provider?: string;
  model?: string;
  messages: AiChatMessage[];
  systemPrompt?: string;
  temperature?: number;
  maxTokens?: number;
  imageDataUrl?: string;
  includeCatalogContext?: boolean;
  stream?: boolean;
  signal?: AbortSignal;
}

export interface AiChatResult {
  reply: string;
  providerUsed: string;
  modelUsed: string;
  latencyMs: number;
  tokenUsage: AiChatTokenUsage | null;
  fallbackChain: AiChatFallbackStep[];
  catalogHits?: number;
}

export class AiChatError extends Error {
  constructor(
    public readonly status: number,
    message: string,
    public readonly retryWithAuto = true,
    public readonly fallbackChain: AiChatFallbackStep[] = [],
  ) {
    super(message);
  }
}

let fetchImpl: typeof fetch = fetch;
const healthCache = new Map<string, { at: number; health: AiChatProviderHealth }>();
const HEALTH_TTL_MS = 20_000;

export function setAiChatFetchForTests(next: typeof fetch | null): void {
  fetchImpl = next ?? fetch;
}

export function resetAiChatHealthCacheForTests(): void {
  healthCache.clear();
}

function chatCompletionsUrl(baseUrl: string): string {
  return /\/chat\/completions$/i.test(baseUrl) ? baseUrl : `${baseUrl.replace(/\/+$/, '')}/chat/completions`;
}

function modelsUrl(baseUrl: string): string {
  return `${baseUrl.replace(/\/+$/, '')}/models`;
}

function clampTemperature(value: unknown): number {
  const num = Number(value);
  if (!Number.isFinite(num)) return 0.6;
  return Math.min(1.5, Math.max(0, num));
}

function clampMaxTokens(value: unknown): number {
  const num = Number(value);
  if (!Number.isFinite(num)) return 1200;
  return Math.min(4096, Math.max(64, Math.round(num)));
}

export function parseImageDataUrl(raw: unknown): { mime: string; dataUrl: string } | null {
  if (typeof raw !== 'string') return null;
  const value = raw.trim();
  const match = value.match(/^data:(image\/(?:jpeg|jpg|png|webp|gif));base64,([A-Za-z0-9+/=\s]+)$/i);
  if (!match) return null;
  const base64 = match[2].replace(/\s+/g, '');
  if (base64.length < 32 || base64.length > 11_000_000) return null;
  const mime = match[1].toLowerCase() === 'image/jpg' ? 'image/jpeg' : match[1].toLowerCase();
  return { mime, dataUrl: `data:${mime};base64,${base64}` };
}

function sanitizeMessages(messages: unknown): AiChatMessage[] {
  if (!Array.isArray(messages)) return [];
  const out: AiChatMessage[] = [];
  for (const item of messages.slice(-24)) {
    if (!item || typeof item !== 'object') continue;
    const role = (item as { role?: unknown }).role;
    const content = (item as { content?: unknown }).content;
    if ((role !== 'user' && role !== 'assistant' && role !== 'system') || typeof content !== 'string') continue;
    const text = content.trim().slice(0, 16_000);
    if (!text) continue;
    out.push({ role, content: text });
  }
  return out;
}

function usageFrom(data: { usage?: { prompt_tokens?: number; completion_tokens?: number; total_tokens?: number } }): AiChatTokenUsage | null {
  if (!data.usage) return null;
  const promptTokens = data.usage.prompt_tokens;
  const completionTokens = data.usage.completion_tokens;
  const totalTokens = data.usage.total_tokens ?? (
    Number.isFinite(promptTokens) && Number.isFinite(completionTokens)
      ? Number(promptTokens) + Number(completionTokens)
      : undefined
  );
  if (promptTokens == null && completionTokens == null && totalTokens == null) return null;
  return { promptTokens, completionTokens, totalTokens };
}

function extractReply(data: {
  choices?: Array<{ message?: { content?: unknown }; text?: string }>;
}): string {
  const content = data.choices?.[0]?.message?.content;
  if (typeof content === 'string') return content.trim();
  if (Array.isArray(content)) {
    return content
      .map((part) => (part && typeof part === 'object' && 'text' in part ? String((part as { text?: unknown }).text || '') : ''))
      .join('')
      .trim();
  }
  return String(data.choices?.[0]?.text || '').trim();
}

function buildUpstreamMessages(
  messages: AiChatMessage[],
  systemPrompt: string,
  catalogBlock: string,
  imageDataUrl: string | null,
  vision: boolean,
): Array<{ role: string; content: unknown }> {
  const systemParts = [systemPrompt.trim(), catalogBlock.trim()].filter(Boolean);
  const upstream: Array<{ role: string; content: unknown }> = [];
  if (systemParts.length) {
    upstream.push({ role: 'system', content: systemParts.join('\n\n') });
  }
  for (const message of messages) {
    if (message.role === 'system') continue;
    upstream.push({ role: message.role, content: message.content });
  }
  if (imageDataUrl && vision && upstream.length) {
    const last = upstream[upstream.length - 1];
    if (last.role === 'user') {
      last.content = [
        { type: 'text', text: typeof last.content === 'string' ? last.content : 'Describe esta imagen.' },
        { type: 'image_url', image_url: { url: imageDataUrl } },
      ];
    }
  }
  return upstream;
}

async function readErrorSnippet(response: Response): Promise<string> {
  try {
    return redactSecrets(await response.text(), collectConfiguredSecrets()).slice(0, 180);
  } catch {
    return '';
  }
}

async function callTarget(
  target: AiChatRuntimeTarget,
  opts: {
    messages: Array<{ role: string; content: unknown }>;
    temperature: number;
    maxTokens: number;
    timeoutMs: number;
    signal?: AbortSignal;
    stream?: boolean;
  },
): Promise<{ reply: string; usage: AiChatTokenUsage | null; latencyMs: number; streamBody?: ReadableStream<Uint8Array> | null }> {
  const started = Date.now();
  const timeout = AbortSignal.timeout(opts.timeoutMs);
  const signal = opts.signal ? AbortSignal.any([opts.signal, timeout]) : timeout;
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (!target.anonymous && target.apiKey) {
    headers.Authorization = `Bearer ${target.apiKey}`;
  }
  if (target.providerId === 'openrouter' || target.providerId === 'requesty') {
    headers['HTTP-Referer'] = process.env.PUBLIC_BASE_URL?.trim() || 'https://riffantv.duckdns.org';
    headers['X-Title'] = 'RiffanTV AICHAT';
  }

  const response = await fetchImpl(chatCompletionsUrl(target.baseUrl), {
    method: 'POST',
    redirect: 'error',
    headers,
    body: JSON.stringify({
      model: target.modelId,
      messages: opts.messages,
      temperature: opts.temperature,
      max_tokens: opts.maxTokens,
      stream: Boolean(opts.stream),
    }),
    signal,
  });

  if (!response.ok) {
    const snippet = await readErrorSnippet(response);
    throw new AiChatError(
      response.status,
      `${target.providerLabel} respondió ${response.status}${snippet ? `: ${snippet}` : ''}`,
    );
  }

  if (opts.stream && response.body) {
    return { reply: '', usage: null, latencyMs: Date.now() - started, streamBody: response.body };
  }

  let data: {
    choices?: Array<{ message?: { content?: unknown }; text?: string }>;
    usage?: { prompt_tokens?: number; completion_tokens?: number; total_tokens?: number };
  };
  try {
    data = await response.json() as typeof data;
  } catch {
    throw new AiChatError(502, `${target.providerLabel} devolvió JSON inválido.`);
  }
  const reply = extractReply(data);
  if (!reply) {
    throw new AiChatError(502, `${target.providerLabel} devolvió una respuesta vacía.`);
  }
  return { reply, usage: usageFrom(data), latencyMs: Date.now() - started };
}

async function prepareConversation(req: AiChatRequest): Promise<{
  messages: AiChatMessage[];
  systemPrompt: string;
  catalogBlock: string;
  catalogHits: number;
  image: { mime: string; dataUrl: string } | null;
}> {
  const messages = sanitizeMessages(req.messages);
  if (!messages.some((message) => message.role === 'user')) {
    throw new AiChatError(400, 'Envía al menos un mensaje de usuario.', false);
  }
  const image = parseImageDataUrl(req.imageDataUrl);
  if (req.imageDataUrl && !image) {
    throw new AiChatError(400, 'La imagen debe ser un data URL JPEG, PNG, WEBP o GIF.', false);
  }
  let catalogBlock = '';
  let catalogHits = 0;
  if (req.includeCatalogContext) {
    const lastUser = [...messages].reverse().find((message) => message.role === 'user');
    const hits = lastUser ? await searchAiChatCatalog(lastUser.content, 8) : [];
    catalogHits = hits.length;
    catalogBlock = formatCatalogContext(hits);
  }
  return {
    messages,
    systemPrompt: String(req.systemPrompt || '').trim().slice(0, 4000),
    catalogBlock,
    catalogHits,
    image,
  };
}

function pickForcedTarget(provider: string | undefined, model: string | undefined, vision: boolean): AiChatRuntimeTarget {
  const providerId = (provider || 'auto') as AiChatProviderId;
  if (providerId === 'auto') {
    throw new AiChatError(400, 'Usa el modo Auto o elige un proveedor concreto.', false);
  }
  if (!isProviderConfigured(providerId as Exclude<AiChatProviderId, 'auto'>)) {
    throw new AiChatError(503, `El proveedor ${providerId} no está configurado en el servidor.`);
  }
  let target = resolveRuntimeTarget(providerId as Exclude<AiChatProviderId, 'auto'>, model);
  if (!target) {
    throw new AiChatError(400, 'Modelo o proveedor no disponible.');
  }
  if (vision && !target.vision) {
    const visionTarget = resolveRuntimeTarget(providerId as Exclude<AiChatProviderId, 'auto'>, defaultModelForProvider(providerId as Exclude<AiChatProviderId, 'auto'>) || undefined);
    const catalogVision = autoCascadeTargets({ vision: true }).find((item) => item.providerId === providerId);
    target = catalogVision || visionTarget || target;
    if (!target.vision) {
      throw new AiChatError(400, `${target.providerLabel} no admite visión con el modelo seleccionado. Prueba NVIDIA NIM Vision.`);
    }
  }
  return target;
}

export async function executeAiChat(req: AiChatRequest): Promise<AiChatResult> {
  const prepared = await prepareConversation(req);
  const temperature = clampTemperature(req.temperature);
  const maxTokens = clampMaxTokens(req.maxTokens);
  const wantsVision = Boolean(prepared.image);
  const provider = String(req.provider || 'auto');
  const fallbackChain: AiChatFallbackStep[] = [];
  const started = Date.now();

  const runOne = async (target: AiChatRuntimeTarget) => {
    const upstream = buildUpstreamMessages(
      prepared.messages,
      prepared.systemPrompt,
      prepared.catalogBlock,
      prepared.image?.dataUrl || null,
      target.vision,
    );
    return callTarget(target, {
      messages: upstream,
      temperature,
      maxTokens,
      timeoutMs: target.providerId === 'kaggle' ? 70_000 : 45_000,
      signal: req.signal,
    });
  };

  if (provider !== 'auto') {
    const target = pickForcedTarget(provider, req.model, wantsVision);
    try {
      const result = await runOne(target);
      return {
        reply: result.reply,
        providerUsed: target.providerId,
        modelUsed: target.modelId,
        latencyMs: result.latencyMs,
        tokenUsage: result.usage,
        fallbackChain,
        catalogHits: prepared.catalogHits,
      };
    } catch (error) {
      const status = error instanceof AiChatError ? error.status : 502;
      throw new AiChatError(
        status,
        publicErrorMessage(error, `${target.providerLabel} no pudo responder.`),
        true,
        [{ providerId: target.providerId, modelId: target.modelId, ok: false, status, reason: publicErrorMessage(error) }],
      );
    }
  }

  const targets = autoCascadeTargets({ vision: wantsVision });
  if (!targets.length) {
    throw new AiChatError(503, 'No hay ningún proveedor de IA 100% gratuito configurado.', false);
  }

  let lastError: unknown;
  for (const target of targets) {
    try {
      const result = await runOne(target);
      fallbackChain.push({
        providerId: target.providerId,
        modelId: target.modelId,
        ok: true,
        latencyMs: result.latencyMs,
      });
      return {
        reply: result.reply,
        providerUsed: target.providerId,
        modelUsed: target.modelId,
        latencyMs: Date.now() - started,
        tokenUsage: result.usage,
        fallbackChain,
        catalogHits: prepared.catalogHits,
      };
    } catch (error) {
      lastError = error;
      const status = error instanceof AiChatError ? error.status : 502;
      fallbackChain.push({
        providerId: target.providerId,
        modelId: target.modelId,
        ok: false,
        status,
        reason: publicErrorMessage(error),
      });
      logger.warn({
        provider: target.providerId,
        model: target.modelId,
        status,
      }, 'aichat_auto_failover');
    }
  }

  throw new AiChatError(
    lastError instanceof AiChatError ? lastError.status : 502,
    publicErrorMessage(lastError, 'Ningún proveedor gratuito de Auto pudo responder.'),
    false,
    fallbackChain,
  );
}

export async function executeAiChatCompare(req: AiChatRequest & { targets: Array<{ provider: string; model?: string }> }): Promise<{
  results: Array<AiChatResult & { ok: boolean; error?: string }>;
}> {
  const uniqueTargets = req.targets
    .filter((item) => item && typeof item.provider === 'string' && item.provider !== 'auto')
    .slice(0, 3);
  if (uniqueTargets.length < 2) {
    throw new AiChatError(400, 'El modo Arena necesita 2 o 3 modelos gratuitos.', false);
  }
  const results = await Promise.all(uniqueTargets.map(async (item) => {
    try {
      const result = await executeAiChat({
        ...req,
        provider: item.provider,
        model: item.model,
      });
      return { ...result, ok: true };
    } catch (error) {
      return {
        reply: '',
        providerUsed: item.provider,
        modelUsed: item.model || '',
        latencyMs: 0,
        tokenUsage: null,
        fallbackChain: error instanceof AiChatError ? error.fallbackChain : [],
        ok: false,
        error: publicErrorMessage(error),
      };
    }
  }));
  return { results };
}

export async function openAiChatStream(req: AiChatRequest): Promise<{
  target: AiChatRuntimeTarget;
  body: ReadableStream<Uint8Array>;
  fallbackChain: AiChatFallbackStep[];
}> {
  const prepared = await prepareConversation(req);
  const wantsVision = Boolean(prepared.image);
  const provider = String(req.provider || 'auto');
  const fallbackChain: AiChatFallbackStep[] = [];
  const targets = provider === 'auto'
    ? autoCascadeTargets({ vision: wantsVision })
    : [pickForcedTarget(provider, req.model, wantsVision)];
  if (!targets.length) {
    throw new AiChatError(503, 'No hay ningún proveedor de IA 100% gratuito configurado.', false);
  }

  let lastError: unknown;
  for (const target of targets) {
    try {
      const upstream = buildUpstreamMessages(
        prepared.messages,
        prepared.systemPrompt,
        prepared.catalogBlock,
        prepared.image?.dataUrl || null,
        target.vision,
      );
      const result = await callTarget(target, {
        messages: upstream,
        temperature: clampTemperature(req.temperature),
        maxTokens: clampMaxTokens(req.maxTokens),
        timeoutMs: 70_000,
        signal: req.signal,
        stream: true,
      });
      if (!result.streamBody) {
        throw new AiChatError(502, 'El proveedor no abrió el stream.');
      }
      fallbackChain.push({ providerId: target.providerId, modelId: target.modelId, ok: true, latencyMs: result.latencyMs });
      return { target, body: result.streamBody, fallbackChain };
    } catch (error) {
      lastError = error;
      fallbackChain.push({
        providerId: target.providerId,
        modelId: target.modelId,
        ok: false,
        status: error instanceof AiChatError ? error.status : 502,
        reason: publicErrorMessage(error),
      });
      if (provider !== 'auto') break;
    }
  }

  throw new AiChatError(
    lastError instanceof AiChatError ? lastError.status : 502,
    publicErrorMessage(lastError, 'No se pudo abrir el stream de AICHAT.'),
    provider !== 'auto',
    fallbackChain,
  );
}

async function probeUrl(url: string, headers: Record<string, string>, timeoutMs: number): Promise<{ ok: boolean; status: number; latencyMs: number; body: string }> {
  const started = Date.now();
  try {
    const response = await fetchImpl(url, {
      method: 'GET',
      headers,
      redirect: 'error',
      signal: AbortSignal.timeout(timeoutMs),
    });
    const body = redactSecrets(await response.text().catch(() => ''), collectConfiguredSecrets()).slice(0, 240);
    return { ok: response.ok, status: response.status, latencyMs: Date.now() - started, body };
  } catch {
    return { ok: false, status: 0, latencyMs: Date.now() - started, body: '' };
  }
}

export async function probeProviderHealth(providerId: Exclude<AiChatProviderId, 'auto'>): Promise<AiChatProviderHealth> {
  const cached = healthCache.get(providerId);
  if (cached && Date.now() - cached.at < HEALTH_TTL_MS) return cached.health;

  const skeleton = publicProviderHealthSkeleton().find((item) => item.providerId === providerId)!;
  if (!skeleton.configured) {
    healthCache.set(providerId, { at: Date.now(), health: skeleton });
    return skeleton;
  }

  let live: AiChatLiveStatus = 'unknown';
  let latencyMs: number | null = null;
  let detail = 'Configurado';

  if (providerId === 'kaggle') {
    const started = Date.now();
    const ready = await isKaggleTpuReady(undefined, fetchImpl);
    latencyMs = Date.now() - started;
    if (ready) {
      live = 'online';
      detail = 'Active';
    } else {
      live = 'stopped';
      detail = 'Stopped';
    }
  } else {
    const target = resolveRuntimeTarget(providerId);
    if (!target) {
      live = 'unconfigured';
      detail = 'Sin configurar';
    } else {
      const headers: Record<string, string> = {};
      if (!target.anonymous && target.apiKey) headers.Authorization = `Bearer ${target.apiKey}`;
      const probe = await probeUrl(modelsUrl(target.baseUrl), headers, 2800);
      latencyMs = probe.latencyMs;
      if (probe.ok) {
        live = 'online';
        detail = 'Online';
      } else if (probe.status === 401 || probe.status === 403) {
        live = 'offline';
        detail = 'Clave rechazada';
      } else if (probe.status === 402) {
        live = 'offline';
        detail = 'Requiere pago — omitido';
      } else if (probe.status === 404 || probe.status === 405) {
        live = 'unknown';
        detail = 'Configurado';
      } else {
        live = probe.status ? 'offline' : 'unknown';
        detail = probe.status ? `HTTP ${probe.status}` : 'Sin respuesta';
      }
    }
  }

  const health: AiChatProviderHealth = { ...skeleton, live, latencyMs, detail };
  healthCache.set(providerId, { at: Date.now(), health });
  return health;
}

export async function listAiChatModelsPayload(): Promise<{
  models: ReturnType<typeof listPublicModels>;
  providers: AiChatProviderHealth[];
  auto: { id: 'auto'; label: string; cascade: string[] };
}> {
  const providers = await Promise.all(
    publicProviderHealthSkeleton().map((item) => probeProviderHealth(item.providerId)),
  );
  const liveByProvider = Object.fromEntries(providers.map((item) => [item.providerId, item.live]));
  return {
    models: listPublicModels(liveByProvider),
    providers,
    auto: {
      id: 'auto',
      label: 'Auto (Mejor disponible)',
      cascade: ['kaggle', 'nvidia', 'groq', 'cloudflare', 'amd'],
    },
  };
}

export async function controlKaggleBridge(action: 'start' | 'stop'): Promise<{ ok: boolean; live: AiChatLiveStatus; detail: string }> {
  const origin = kaggleOrigin();
  if (!origin) {
    throw new AiChatError(503, 'Kaggle TPU Bridge no está configurado.', false);
  }
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  const key = process.env.BRIDGE_ADMIN_TOKEN?.trim() || process.env.KAGGLE_TPU_API_KEY?.trim();
  if (key) headers.Authorization = `Bearer ${key}`;
  const paths = [`/${action}`, `/v1/${action}`, `/tpu/${action}`];
  let lastStatus = 0;
  for (const path of paths) {
    try {
      const response = await fetchImpl(`${origin}${path}`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ action }),
        redirect: 'error',
        signal: AbortSignal.timeout(8000),
      });
      lastStatus = response.status;
      if (response.ok || response.status === 202) {
        healthCache.delete('kaggle');
        const health = await probeProviderHealth('kaggle');
        return { ok: true, live: health.live, detail: health.detail };
      }
    } catch {
      lastStatus = 0;
    }
  }
  throw new AiChatError(lastStatus || 502, `El bridge Kaggle no aceptó ${action}.`, false);
}
