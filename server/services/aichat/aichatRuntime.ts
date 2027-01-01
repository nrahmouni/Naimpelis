import { logger } from '../../utils/logger.ts';
import type {
  AiChatAttachment,
  AiChatFallbackStep,
  AiChatLiveStatus,
  AiChatProviderHealth,
  AiChatProviderId,
  AiChatTokenUsage,
  AiChatWebSource,
} from '../../../shared/aichat.ts';
import { AICHAT_AUTO_CASCADE } from '../../../shared/aichat.ts';
import {
  createSseParser,
  extractDeltaContent,
  extractFinishReason,
} from '../../../shared/aichatSse.ts';
import {
  autoCascadeTargets,
  cloudflareHealthUrl,
  cloudflareImageRunUrl,
  defaultModelForProvider,
  findImageGenTargets,
  findVisionTarget,
  isProviderConfigured,
  isKnownProviderId,
  kaggleOrigin,
  listPublicModels,
  OVH_VISION_MODEL,
  publicProviderHealthSkeleton,
  resolveRuntimeTarget,
  type AiChatRuntimeTarget,
} from './aichatCatalog.ts';
import {
  buildImageSseStream,
  decodeCloudflareImageToDataUrl,
  detectImageGenerationIntent,
  extractImagePrompt,
} from './aichatImageGen.ts';
import {
  AICHAT_COMPACT_TOTAL_CHARS,
  formatAttachmentsForContext,
  sanitizeAiChatAttachments,
} from './aichatAttachments.ts';
import {
  formatWebSearchForContext,
  runAiChatWebSearch,
  type AiChatWebSearchResult,
} from './aichatWebSearch.ts';
import { kaggleTpuApiKey, readKaggleTpuHealth } from '../kaggleTpuProvider.ts';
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
  attachments?: AiChatAttachment[];
  includeCatalogContext?: boolean;
  webSearch?: boolean;
  stream?: boolean;
  deepReasoning?: boolean;
  autoFallback?: boolean;
  signal?: AbortSignal;
  precomputedWebSearch?: AiChatWebSearchResult;
}

export interface AiChatResult {
  reply: string;
  providerUsed: string;
  modelUsed: string;
  latencyMs: number;
  tokenUsage: AiChatTokenUsage | null;
  fallbackChain: AiChatFallbackStep[];
  catalogHits?: number;
  generatedImageDataUrl?: string;
  webSources?: AiChatWebSource[];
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

interface ModelOutcome {
  at: number;
  ok: boolean;
  status: number;
  live: AiChatLiveStatus;
  detail: string;
}

interface CooldownEntry {
  until: number;
  status: number;
  reason: string;
}

let fetchImpl: typeof fetch = fetch;
const healthCache = new Map<string, { at: number; health: AiChatProviderHealth }>();
const modelOutcomes = new Map<string, ModelOutcome>();
const modelCooldowns = new Map<string, CooldownEntry>();

export const AICHAT_TTFT_TIMEOUT_MS = 20_000;
export const AICHAT_INTER_CHUNK_TIMEOUT_MS = 25_000;
export const AICHAT_MAX_DURATION_MS = 120_000;
export const AICHAT_AUTO_BUDGET_MS = 75_000;
export const AICHAT_HEALTH_TIMEOUT_MS = 5_000;
export const AICHAT_HEALTH_TTL_MS = 60_000;
const COOLDOWN_MS = 180_000;

let timeoutOverrides: Partial<{
  ttftMs: number;
  interChunkMs: number;
  maxMs: number;
  autoBudgetMs: number;
}> | null = null;

export function setAiChatFetchForTests(next: typeof fetch | null): void {
  fetchImpl = next ?? fetch;
}

export function setAiChatTimeoutsForTests(next: typeof timeoutOverrides): void {
  timeoutOverrides = next;
}

export function resetAiChatHealthCacheForTests(): void {
  healthCache.clear();
  modelOutcomes.clear();
  modelCooldowns.clear();
}

function ttftTimeoutMs(): number {
  return timeoutOverrides?.ttftMs ?? AICHAT_TTFT_TIMEOUT_MS;
}
function interChunkTimeoutMs(): number {
  return timeoutOverrides?.interChunkMs ?? AICHAT_INTER_CHUNK_TIMEOUT_MS;
}
function maxDurationMs(): number {
  return timeoutOverrides?.maxMs ?? AICHAT_MAX_DURATION_MS;
}
function autoBudgetMs(): number {
  return timeoutOverrides?.autoBudgetMs ?? AICHAT_AUTO_BUDGET_MS;
}

function modelKey(providerId: string, modelId: string): string {
  return `${providerId}:${modelId}`;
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

function clampMaxTokens(value: unknown, deepReasoning: boolean): number {
  if (deepReasoning) return 4096;
  const num = Number(value);
  if (!Number.isFinite(num)) return 1200;
  return Math.min(4096, Math.max(64, Math.round(num)));
}

export function parseImageDataUrl(raw: unknown): { mime: string; dataUrl: string } | null {
  if (typeof raw !== 'string') return null;
  const value = raw.trim();
  const match = value.match(/^data:(image\/(?:jpeg|jpg|png|webp|gif|bmp|avif));base64,([A-Za-z0-9+/=\s]+)$/i);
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
  choices?: Array<{ message?: { content?: unknown }; text?: string; finish_reason?: string }>;
}): { reply: string; finishReason: string | null } {
  const choice = data.choices?.[0];
  const finishReason = typeof choice?.finish_reason === 'string' ? choice.finish_reason : null;
  const content = choice?.message?.content;
  if (typeof content === 'string') return { reply: content.trim(), finishReason };
  if (Array.isArray(content)) {
    return {
      reply: content
        .map((part) => (part && typeof part === 'object' && 'text' in part ? String((part as { text?: unknown }).text || '') : ''))
        .join('')
        .trim(),
      finishReason,
    };
  }
  return { reply: String(choice?.text || '').trim(), finishReason };
}

function buildUpstreamMessages(
  messages: AiChatMessage[],
  systemPrompt: string,
  catalogBlock: string,
  attachments: AiChatAttachment[],
  webSearchBlock: string,
  imageDataUrl: string | null,
  vision: boolean,
  providerId?: AiChatProviderId,
): Array<{ role: string; content: unknown }> {
  const attachmentsBlock = attachments.length
    ? formatAttachmentsForContext(
        attachments,
        providerId === 'cloudflare' ? { maxTotalChars: AICHAT_COMPACT_TOTAL_CHARS } : undefined,
      )
    : '';
  const systemParts = [
    systemPrompt.trim(),
    catalogBlock.trim(),
    webSearchBlock.trim(),
    attachmentsBlock.trim(),
  ].filter(Boolean);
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

function isTimeoutError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const name = String((error as { name?: string }).name || '');
  const message = String((error as { message?: string }).message || '');
  return name === 'TimeoutError' || name === 'AbortError' || /aborted|timeout|timed out/i.test(message);
}

function timeoutMessage(target: AiChatRuntimeTarget): string {
  return `${target.providerLabel} tardó demasiado en responder; prueba Auto o activa streaming`;
}

function isNvidiaNemotron(target: AiChatRuntimeTarget): boolean {
  return target.providerId === 'nvidia' && /^nvidia\/nemotron-/i.test(target.modelId);
}

function isGroqGptOss(target: AiChatRuntimeTarget): boolean {
  return target.providerId === 'groq' && /^openai\/gpt-oss-/i.test(target.modelId);
}

export function buildUpstreamChatBody(
  target: AiChatRuntimeTarget,
  opts: {
    messages: Array<{ role: string; content: unknown }>;
    temperature: number;
    maxTokens: number;
    stream?: boolean;
    deepReasoning?: boolean;
  },
): Record<string, unknown> {
  const deepReasoning = Boolean(opts.deepReasoning);
  const body: Record<string, unknown> = {
    model: target.modelId,
    messages: opts.messages,
    temperature: opts.temperature,
    max_tokens: clampMaxTokens(opts.maxTokens, deepReasoning),
    stream: Boolean(opts.stream || deepReasoning),
  };
  if (isNvidiaNemotron(target)) {
    body.chat_template_kwargs = { enable_thinking: deepReasoning };
  }
  if (isGroqGptOss(target)) {
    body.reasoning_effort = deepReasoning ? 'high' : 'low';
  }
  return body;
}

function recordOutcome(target: AiChatRuntimeTarget, ok: boolean, status: number, detail: string): void {
  const live: AiChatLiveStatus = ok
    ? 'online'
    : status === 404 || status === 402
      ? 'offline'
      : 'degraded';
  modelOutcomes.set(modelKey(target.providerId, target.modelId), {
    at: Date.now(),
    ok,
    status,
    live,
    detail,
  });
  if (!ok && (status === 404 || status === 402 || status === 429 || status === 504 || status >= 500)) {
    modelCooldowns.set(modelKey(target.providerId, target.modelId), {
      until: Date.now() + COOLDOWN_MS,
      status,
      reason: detail,
    });
  }
  if (ok) modelCooldowns.delete(modelKey(target.providerId, target.modelId));
  healthCache.delete(target.providerId);
}

function cooldownFor(target: AiChatRuntimeTarget): CooldownEntry | null {
  const entry = modelCooldowns.get(modelKey(target.providerId, target.modelId));
  if (!entry) return null;
  if (Date.now() >= entry.until) {
    modelCooldowns.delete(modelKey(target.providerId, target.modelId));
    return null;
  }
  return entry;
}

export function getAiChatModelOutcomesForTests(): Record<string, ModelOutcome> {
  return Object.fromEntries(modelOutcomes.entries());
}

class StreamTimeoutController {
  readonly controller = new AbortController();
  private ttftTimer: ReturnType<typeof setTimeout> | null = null;
  private idleTimer: ReturnType<typeof setTimeout> | null = null;
  private maxTimer: ReturnType<typeof setTimeout> | null = null;
  private sawContent = false;
  timedOut = false;

  constructor(private readonly parent?: AbortSignal, initialTimeoutMs?: number) {
    if (parent) {
      if (parent.aborted) this.controller.abort();
      else parent.addEventListener('abort', () => this.controller.abort(), { once: true });
    }
    this.maxTimer = setTimeout(() => this.fail(), maxDurationMs());
    this.ttftTimer = setTimeout(() => this.fail(), initialTimeoutMs ?? ttftTimeoutMs());
  }

  get signal(): AbortSignal {
    return this.controller.signal;
  }

  markVisibleContent(): void {
    this.sawContent = true;
    if (this.ttftTimer) clearTimeout(this.ttftTimer);
    this.ttftTimer = null;
    this.bumpIdle();
  }

  bumpIdle(): void {
    if (!this.sawContent) return;
    if (this.idleTimer) clearTimeout(this.idleTimer);
    this.idleTimer = setTimeout(() => this.fail(), interChunkTimeoutMs());
  }

  dispose(): void {
    if (this.ttftTimer) clearTimeout(this.ttftTimer);
    if (this.idleTimer) clearTimeout(this.idleTimer);
    if (this.maxTimer) clearTimeout(this.maxTimer);
  }

  private fail(): void {
    this.timedOut = true;
    this.controller.abort();
  }
}

async function readJsonBody(response: Response, target: AiChatRuntimeTarget, signal: AbortSignal): Promise<unknown> {
  try {
    const text = await response.text();
    if (signal.aborted) {
      throw new AiChatError(504, timeoutMessage(target));
    }
    try {
      return JSON.parse(text);
    } catch {
      throw new AiChatError(502, `${target.providerLabel} devolvió JSON inválido.`);
    }
  } catch (error) {
    if (error instanceof AiChatError) throw error;
    if (signal.aborted || isTimeoutError(error)) {
      throw new AiChatError(504, timeoutMessage(target));
    }
    throw new AiChatError(502, `${target.providerLabel} no pudo leer la respuesta.`);
  }
}

async function callTarget(
  target: AiChatRuntimeTarget,
  opts: {
    messages: Array<{ role: string; content: unknown }>;
    temperature: number;
    maxTokens: number;
    signal?: AbortSignal;
    stream?: boolean;
    deepReasoning?: boolean;
  },
): Promise<{
  reply: string;
  usage: AiChatTokenUsage | null;
  latencyMs: number;
  streamBody?: ReadableStream<Uint8Array> | null;
  timeouts?: StreamTimeoutController;
}> {
  const started = Date.now();
  const stream = Boolean(opts.stream || opts.deepReasoning);
  const initialTimeout = stream
    ? ttftTimeoutMs()
    : timeoutOverrides?.ttftMs != null
      ? timeoutOverrides.ttftMs
      : Math.max(ttftTimeoutMs(), 60_000);
  const timeouts = new StreamTimeoutController(opts.signal, target.providerId === 'ornith' ? maxDurationMs() : initialTimeout);
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (!target.anonymous && target.apiKey) {
    headers.Authorization = `Bearer ${target.apiKey}`;
  }
  if (target.providerId === 'openrouter' || target.providerId === 'requesty') {
    headers['HTTP-Referer'] = process.env.PUBLIC_BASE_URL?.trim() || 'https://riffantv.duckdns.org';
    headers['X-Title'] = 'RiffanTV AICHAT';
  }

  let response: Response;
  try {
    response = await fetchImpl(chatCompletionsUrl(target.baseUrl), {
      method: 'POST',
      redirect: 'error',
      headers,
      body: JSON.stringify(buildUpstreamChatBody(target, { ...opts, stream })),
      signal: timeouts.signal,
    });
  } catch (error) {
    timeouts.dispose();
    if (opts.signal?.aborted) throw error;
    if (timeouts.timedOut || isTimeoutError(error)) {
      throw new AiChatError(504, timeoutMessage(target));
    }
    throw new AiChatError(502, publicErrorMessage(error, `${target.providerLabel} no respondió.`));
  }

  if (!response.ok) {
    timeouts.dispose();
    const snippet = await readErrorSnippet(response);
    if (
      target.providerId === 'kaggle' &&
      (response.status === 503 || /tpu_inactive|session is not active/i.test(snippet))
    ) {
      throw new AiChatError(
        503,
        'La TPU de Kaggle está apagada. Enciéndela en Ajustes → TPU de Kaggle o elige otro modelo.',
      );
    }
    throw new AiChatError(
      response.status,
      `${target.providerLabel} respondió ${response.status}${snippet ? `: ${snippet}` : ''}`,
    );
  }

  if (stream && response.body) {
    return { reply: '', usage: null, latencyMs: Date.now() - started, streamBody: response.body, timeouts };
  }

  try {
    const data = await readJsonBody(response, target, timeouts.signal) as {
      choices?: Array<{ message?: { content?: unknown }; text?: string; finish_reason?: string }>;
      usage?: { prompt_tokens?: number; completion_tokens?: number; total_tokens?: number };
    };
    const extracted = extractReply(data);
    if (!extracted.reply) {
      if (extracted.finishReason === 'length') {
        throw new AiChatError(
          502,
          `${target.providerLabel} agotó los tokens de razonamiento sin texto visible. Prueba Auto o Razonamiento profundo.`,
        );
      }
      throw new AiChatError(502, `${target.providerLabel} devolvió una respuesta vacía.`);
    }
    timeouts.markVisibleContent();
    return { reply: extracted.reply, usage: usageFrom(data), latencyMs: Date.now() - started };
  } catch (error) {
    if (error instanceof AiChatError) throw error;
    if (timeouts.timedOut || timeouts.signal.aborted || isTimeoutError(error)) {
      throw new AiChatError(504, timeoutMessage(target));
    }
    throw error;
  } finally {
    timeouts.dispose();
  }
}

const AICHAT_IMAGE_GEN_TIMEOUT_MS = 45_000;

function lastUserPrompt(messages: AiChatMessage[]): string {
  for (let i = messages.length - 1; i >= 0; i -= 1) {
    if (messages[i].role === 'user' && messages[i].content.trim()) {
      return messages[i].content.trim();
    }
  }
  return '';
}

async function generateImageWithTarget(
  target: AiChatRuntimeTarget,
  rawPrompt: string,
  parentSignal?: AbortSignal,
): Promise<{ dataUrl: string; replyText: string; latencyMs: number }> {
  const prompt = extractImagePrompt(rawPrompt);
  if (!prompt) {
    throw new AiChatError(400, 'Describe la imagen que quieres generar.', false);
  }
  const url = target.providerId === 'cloudflare' ? cloudflareImageRunUrl(target.modelId) : '';
  if (!url) {
    throw new AiChatError(503, `${target.providerLabel} no está configurado para generar imágenes.`, false);
  }

  const started = Date.now();
  const controller = new AbortController();
  let timedOut = false;
  const onParentAbort = () => controller.abort();
  if (parentSignal) {
    if (parentSignal.aborted) controller.abort();
    else parentSignal.addEventListener('abort', onParentAbort, { once: true });
  }
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, AICHAT_IMAGE_GEN_TIMEOUT_MS);

  try {
    let response: Response;
    try {
      response = await fetchImpl(url, {
        method: 'POST',
        redirect: 'error',
        headers: {
          Authorization: `Bearer ${target.apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ prompt, steps: 4 }),
        signal: controller.signal,
      });
    } catch (error) {
      if (parentSignal?.aborted) throw error;
      if (timedOut || isTimeoutError(error)) {
        throw new AiChatError(504, timeoutMessage(target));
      }
      throw new AiChatError(502, publicErrorMessage(error, `${target.providerLabel} no respondió.`));
    }

    if (!response.ok) {
      const snippet = await readErrorSnippet(response);
      throw new AiChatError(
        response.status,
        `${target.providerLabel} respondió ${response.status}${snippet ? `: ${snippet}` : ''}`,
      );
    }

    const buf = Buffer.from(await response.arrayBuffer());
    const dataUrl = decodeCloudflareImageToDataUrl(response.headers.get('content-type') || '', buf);
    if (!dataUrl) {
      throw new AiChatError(502, `${target.providerLabel} no devolvió una imagen válida.`);
    }

    return {
      dataUrl,
      replyText: `Imagen generada: ${prompt}`,
      latencyMs: Date.now() - started,
    };
  } finally {
    clearTimeout(timer);
    if (parentSignal) parentSignal.removeEventListener('abort', onParentAbort);
  }
}

async function runImageGenTargets(
  targets: AiChatRuntimeTarget[],
  rawPrompt: string,
  fallbackChain: AiChatFallbackStep[],
  signal?: AbortSignal,
): Promise<{
  target: AiChatRuntimeTarget;
  dataUrl: string;
  replyText: string;
  latencyMs: number;
}> {
  let lastError: unknown;
  for (const target of targets) {
    try {
      const generated = await generateImageWithTarget(target, rawPrompt, signal);
      recordOutcome(target, true, 200, 'Online');
      fallbackChain.push({
        providerId: target.providerId,
        modelId: target.modelId,
        ok: true,
        latencyMs: generated.latencyMs,
      });
      return { target, ...generated };
    } catch (error) {
      lastError = error;
      const status = error instanceof AiChatError ? error.status : isTimeoutError(error) ? 504 : 502;
      recordOutcome(target, false, status, publicErrorMessage(error));
      fallbackChain.push({
        providerId: target.providerId,
        modelId: target.modelId,
        ok: false,
        status,
        reason: publicErrorMessage(error),
      });
    }
  }
  throw new AiChatError(
    lastError instanceof AiChatError ? lastError.status : 502,
    publicErrorMessage(lastError, 'No se pudo generar la imagen.'),
    false,
    fallbackChain,
  );
}

async function prepareConversation(req: AiChatRequest): Promise<{
  messages: AiChatMessage[];
  systemPrompt: string;
  catalogBlock: string;
  catalogHits: number;
  attachments: AiChatAttachment[];
  webSearchBlock: string;
  webSources: AiChatWebSource[];
  image: { mime: string; dataUrl: string } | null;
}> {
  const messages = sanitizeMessages(req.messages);
  if (!messages.some((message) => message.role === 'user')) {
    throw new AiChatError(400, 'Envía al menos un mensaje de usuario.', false);
  }
  const image = parseImageDataUrl(req.imageDataUrl);
  if (req.imageDataUrl && !image) {
    throw new AiChatError(400, 'La imagen debe ser un data URL JPEG, PNG, WEBP, GIF, BMP o AVIF.', false);
  }
  const attachments = sanitizeAiChatAttachments(req.attachments);
  const lastUser = [...messages].reverse().find((message) => message.role === 'user');
  let catalogBlock = '';
  let catalogHits = 0;
  if (req.includeCatalogContext) {
    const hits = lastUser ? await searchAiChatCatalog(lastUser.content, 8) : [];
    catalogHits = hits.length;
    catalogBlock = formatCatalogContext(hits);
  }
  let webSearchBlock = '';
  let webSources: AiChatWebSource[] = [];
  if (req.webSearch && lastUser) {
    const webResult = req.precomputedWebSearch ?? (await runAiChatWebSearch(lastUser.content, req.signal));
    webSearchBlock = formatWebSearchForContext(webResult);
    webSources = webResult.sources;
  }
  return {
    messages,
    systemPrompt: String(req.systemPrompt || '').trim().slice(0, 4000),
    catalogBlock,
    catalogHits,
    attachments,
    webSearchBlock,
    webSources,
    image,
  };
}

function pickForcedTarget(provider: string | undefined, model: string | undefined, vision: boolean): AiChatRuntimeTarget {
  const providerId = (provider || 'auto') as AiChatProviderId;
  if (providerId === 'auto') {
    throw new AiChatError(400, 'Usa el modo Auto o elige un proveedor concreto.', false);
  }
  if (!isKnownForcedProvider(providerId)) {
    throw new AiChatError(400, 'Proveedor no válido.', false);
  }
  if (!isProviderConfigured(providerId)) {
    throw new AiChatError(503, `El proveedor ${providerId} no está configurado en el servidor.`);
  }
  if (model) {
    const exact = resolveRuntimeTarget(providerId, model);
    if (!exact) {
      throw new AiChatError(400, `El modelo ${model} no está disponible o está desactivado.`, false);
    }
    if (vision && !exact.vision) {
      const visionTarget = findVisionTarget(providerId);
      if (visionTarget) return visionTarget;
      throw new AiChatError(400, `${exact.providerLabel} no admite visión con el modelo seleccionado. Prueba Auto Vision u OVHcloud Qwen3 VL.`);
    }
    return exact;
  }
  let target = resolveRuntimeTarget(providerId, defaultModelForProvider(providerId) || undefined);
  if (!target) {
    throw new AiChatError(400, 'Modelo o proveedor no disponible.', false);
  }
  if (vision && !target.vision) {
    const visionTarget = findVisionTarget(providerId);
    if (!visionTarget) {
      throw new AiChatError(400, `${target.providerLabel} no admite visión con el modelo seleccionado. Prueba Auto Vision u OVHcloud Qwen3 VL.`);
    }
    target = visionTarget;
  }
  return target;
}

function isKnownForcedProvider(value: string): value is Exclude<AiChatProviderId, 'auto'> {
  return value !== 'auto' && isKnownProviderId(value);
}

async function kaggleReadyForAuto(): Promise<boolean> {
  if (!isProviderConfigured('kaggle')) return false;
  const health = await readKaggleTpuHealth(undefined, fetchImpl, AICHAT_HEALTH_TIMEOUT_MS);
  return health.live === 'online' && health.upstreamReady;
}

async function filterAutoTargets(targets: AiChatRuntimeTarget[], skipCooldown: boolean): Promise<{
  ready: AiChatRuntimeTarget[];
  skipped: AiChatFallbackStep[];
}> {
  const ready: AiChatRuntimeTarget[] = [];
  const skipped: AiChatFallbackStep[] = [];
  let kaggleOnline: boolean | null = null;
  for (const target of targets) {
    if (target.providerId === 'kaggle') {
      if (kaggleOnline == null) kaggleOnline = await kaggleReadyForAuto();
      if (!kaggleOnline) {
        skipped.push({
          providerId: target.providerId,
          modelId: target.modelId,
          ok: false,
          status: 503,
          reason: 'Kaggle TPU no está online; se omite en Auto.',
        });
        continue;
      }
    }
    if (skipCooldown) {
      const cooling = cooldownFor(target);
      if (cooling) {
        skipped.push({
          providerId: target.providerId,
          modelId: target.modelId,
          ok: false,
          status: cooling.status,
          reason: `En pausa temporal: ${cooling.reason}`,
        });
        continue;
      }
    }
    ready.push(target);
  }
  return { ready, skipped };
}

function concatReplayStream(
  prefix: Uint8Array[],
  reader: ReadableStreamDefaultReader<Uint8Array>,
  timeouts: StreamTimeoutController,
): ReadableStream<Uint8Array> {
  return new ReadableStream<Uint8Array>({
    async start(controller) {
      try {
        for (const chunk of prefix) controller.enqueue(chunk);
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          if (value) {
            timeouts.bumpIdle();
            controller.enqueue(value);
          }
        }
        controller.close();
      } catch (error) {
        controller.error(error);
      } finally {
        timeouts.dispose();
      }
    },
    cancel() {
      timeouts.controller.abort();
      timeouts.dispose();
      return reader.cancel();
    },
  });
}

async function awaitFirstVisibleToken(
  target: AiChatRuntimeTarget,
  body: ReadableStream<Uint8Array>,
  timeouts: StreamTimeoutController,
): Promise<{ stream: ReadableStream<Uint8Array>; firstText: string }> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  const parser = createSseParser();
  const prefix: Uint8Array[] = [];
  let visible = '';
  let finishReason: string | null = null;

  try {
    while (true) {
      if (timeouts.signal.aborted) {
        throw new AiChatError(504, timeoutMessage(target));
      }
      const { done, value } = await reader.read();
      if (done) break;
      if (!value) continue;
      prefix.push(value);
      timeouts.bumpIdle();
      const events = parser.push(decoder.decode(value, { stream: true }));
      for (const event of events) {
        if (event.event === 'error') {
          throw new AiChatError(502, `${target.providerLabel} cortó el stream: ${event.data.slice(0, 160)}`);
        }
        const delta = extractDeltaContent(event.data);
        if (delta) visible += delta;
        finishReason = extractFinishReason(event.data) || finishReason;
      }
      if (visible.trim()) {
        timeouts.markVisibleContent();
        return { stream: concatReplayStream(prefix, reader, timeouts), firstText: visible };
      }
    }
    const tail = parser.flush();
    for (const event of tail) {
      const delta = extractDeltaContent(event.data);
      if (delta) visible += delta;
      finishReason = extractFinishReason(event.data) || finishReason;
    }
    if (visible.trim()) {
      timeouts.markVisibleContent();
      return { stream: concatReplayStream(prefix, reader, timeouts), firstText: visible };
    }
    if (finishReason === 'length') {
      throw new AiChatError(
        502,
        `${target.providerLabel} agotó los tokens de razonamiento sin texto visible. Prueba Auto o Razonamiento profundo.`,
      );
    }
    throw new AiChatError(502, `${target.providerLabel} abrió el stream sin texto visible.`);
  } catch (error) {
    timeouts.dispose();
    try {
      await reader.cancel();
    } catch {
      // ignore
    }
    if (error instanceof AiChatError) throw error;
    if (timeouts.timedOut || isTimeoutError(error)) {
      throw new AiChatError(504, timeoutMessage(target));
    }
    throw new AiChatError(502, publicErrorMessage(error, `${target.providerLabel} no pudo iniciar el stream.`));
  }
}

async function collectStreamText(
  target: AiChatRuntimeTarget,
  body: ReadableStream<Uint8Array>,
  timeouts: StreamTimeoutController,
): Promise<string> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  const parser = createSseParser();
  let visible = '';
  let finishReason: string | null = null;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value) continue;
      const events = parser.push(decoder.decode(value, { stream: true }));
      for (const event of events) {
        const delta = extractDeltaContent(event.data);
        if (delta) {
          visible += delta;
          timeouts.markVisibleContent();
        }
        finishReason = extractFinishReason(event.data) || finishReason;
      }
    }
    for (const event of parser.flush()) {
      visible += extractDeltaContent(event.data);
      finishReason = extractFinishReason(event.data) || finishReason;
    }
  } finally {
    timeouts.dispose();
  }
  if (!visible.trim()) {
    if (finishReason === 'length') {
      throw new AiChatError(
        502,
        `${target.providerLabel} agotó los tokens de razonamiento sin texto visible. Prueba Auto o Razonamiento profundo.`,
      );
    }
    throw new AiChatError(502, `${target.providerLabel} devolvió una respuesta vacía.`);
  }
  return visible.trim();
}

export async function executeAiChat(req: AiChatRequest): Promise<AiChatResult> {
  const prepared = await prepareConversation(req);
  const temperature = clampTemperature(req.temperature);
  const deepReasoning = Boolean(req.deepReasoning);
  const maxTokens = clampMaxTokens(req.maxTokens, deepReasoning);
  const wantsVision = Boolean(prepared.image);
  const provider = String(req.provider || 'auto');
  const fallbackChain: AiChatFallbackStep[] = [];
  const started = Date.now();
  const useAuto = provider === 'auto' || Boolean(req.autoFallback);

  const runOne = async (target: AiChatRuntimeTarget) => {
    const upstream = buildUpstreamMessages(
      prepared.messages,
      prepared.systemPrompt,
      prepared.catalogBlock,
      prepared.attachments,
      prepared.webSearchBlock,
      prepared.image?.dataUrl || null,
      target.vision,
      target.providerId,
    );
    if (deepReasoning) {
      const opened = await callTarget(target, {
        messages: upstream,
        temperature,
        maxTokens,
        signal: req.signal,
        stream: true,
        deepReasoning,
      });
      if (!opened.streamBody || !opened.timeouts) {
        throw new AiChatError(502, 'El proveedor no abrió el stream.');
      }
      const reply = await collectStreamText(target, opened.streamBody, opened.timeouts);
      return { reply, usage: null, latencyMs: Date.now() - started };
    }
    return callTarget(target, {
      messages: upstream,
      temperature,
      maxTokens,
      signal: req.signal,
      deepReasoning,
    });
  };

  const attempt = async (target: AiChatRuntimeTarget) => {
    try {
      const result = await runOne(target);
      recordOutcome(target, true, 200, 'Online');
      return result;
    } catch (error) {
      const status = error instanceof AiChatError ? error.status : isTimeoutError(error) ? 504 : 502;
      recordOutcome(target, false, status, publicErrorMessage(error));
      throw error;
    }
  };

  if (!useAuto) {
    const target = pickForcedTarget(provider, req.model, wantsVision);
    if (target.imageGen) {
      const generated = await runImageGenTargets([target], lastUserPrompt(prepared.messages), fallbackChain, req.signal);
      return {
        reply: generated.replyText,
        providerUsed: generated.target.providerId,
        modelUsed: generated.target.modelId,
        latencyMs: generated.latencyMs,
        tokenUsage: null,
        fallbackChain,
        catalogHits: prepared.catalogHits,
        generatedImageDataUrl: generated.dataUrl,
      };
    }
    try {
      const result = await attempt(target);
      return {
        reply: result.reply,
        providerUsed: target.providerId,
        modelUsed: target.modelId,
        latencyMs: result.latencyMs,
        tokenUsage: result.usage,
        fallbackChain,
        catalogHits: prepared.catalogHits,
        webSources: prepared.webSources.length ? prepared.webSources : undefined,
      };
    } catch (error) {
      if (wantsVision && target.providerId === 'nvidia') {
        const ovhVision = resolveRuntimeTarget('ovhcloud', OVH_VISION_MODEL);
        if (ovhVision) {
          try {
            const result = await attempt(ovhVision);
            fallbackChain.push({
              providerId: target.providerId,
              modelId: target.modelId,
              ok: false,
              status: error instanceof AiChatError ? error.status : 502,
              reason: publicErrorMessage(error),
            });
            fallbackChain.push({
              providerId: ovhVision.providerId,
              modelId: ovhVision.modelId,
              ok: true,
              latencyMs: result.latencyMs,
            });
            return {
              reply: result.reply,
              providerUsed: ovhVision.providerId,
              modelUsed: ovhVision.modelId,
              latencyMs: Date.now() - started,
              tokenUsage: result.usage,
              fallbackChain,
              catalogHits: prepared.catalogHits,
              webSources: prepared.webSources.length ? prepared.webSources : undefined,
            };
          } catch {
            // fall through to original error
          }
        }
      }
      const status = error instanceof AiChatError ? error.status : isTimeoutError(error) ? 504 : 502;
      const errMsg = error instanceof AiChatError
        ? error.message
        : isTimeoutError(error)
          ? timeoutMessage(target)
          : publicErrorMessage(error, `${target.providerLabel} no pudo responder.`);
      throw new AiChatError(
        status,
        errMsg,
        true,
        [{ providerId: target.providerId, modelId: target.modelId, ok: false, status, reason: errMsg }],
      );
    }
  }

  const promptText = lastUserPrompt(prepared.messages);
  if (!wantsVision && prepared.attachments.length === 0 && detectImageGenerationIntent(promptText)) {
    const imageTargets = findImageGenTargets();
    if (imageTargets.length) {
      const generated = await runImageGenTargets(imageTargets, promptText, fallbackChain, req.signal);
      return {
        reply: generated.replyText,
        providerUsed: generated.target.providerId,
        modelUsed: generated.target.modelId,
        latencyMs: Date.now() - started,
        tokenUsage: null,
        fallbackChain,
        catalogHits: prepared.catalogHits,
        generatedImageDataUrl: generated.dataUrl,
      };
    }
  }

  const rawTargets = autoCascadeTargets({ vision: wantsVision });
  const { ready, skipped } = await filterAutoTargets(rawTargets, true);
  fallbackChain.push(...skipped);
  if (!ready.length) {
    throw new AiChatError(503, 'No hay ningún proveedor de IA 100% gratuito configurado y disponible.', false, fallbackChain);
  }

  let lastError: unknown;
  for (const target of ready) {
    if (Date.now() - started > autoBudgetMs()) {
      lastError = new AiChatError(504, 'Auto agotó el tiempo máximo de 75s sin un modelo gratuito disponible.');
      break;
    }
    try {
      const result = await attempt(target);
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
        webSources: prepared.webSources.length ? prepared.webSources : undefined,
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
  let precomputedWebSearch: AiChatWebSearchResult | undefined;
  if (req.webSearch) {
    const cleanMessages = sanitizeMessages(req.messages);
    const query = lastUserPrompt(cleanMessages);
    if (query) {
      precomputedWebSearch = await runAiChatWebSearch(query, req.signal);
    }
  }
  const results = await Promise.all(uniqueTargets.map(async (item) => {
    const itemStarted = Date.now();
    try {
      const result = await executeAiChat({
        ...req,
        provider: item.provider,
        model: item.model,
        precomputedWebSearch,
      });
      return { ...result, ok: true };
    } catch (error) {
      const errText = error instanceof AiChatError
        ? error.message
        : isTimeoutError(error)
          ? `${item.provider} tardó demasiado en responder; intenta con otro modelo o modo Auto.`
          : publicErrorMessage(error);
      return {
        reply: '',
        providerUsed: item.provider,
        modelUsed: item.model || '',
        latencyMs: Date.now() - itemStarted,
        tokenUsage: null,
        fallbackChain: error instanceof AiChatError ? error.fallbackChain : [],
        ok: false,
        error: errText,
      };
    }
  }));
  return { results };
}

export async function openAiChatStream(req: AiChatRequest): Promise<{
  target: AiChatRuntimeTarget;
  body: ReadableStream<Uint8Array>;
  fallbackChain: AiChatFallbackStep[];
  webSources: AiChatWebSource[];
}> {
  const prepared = await prepareConversation(req);
  const wantsVision = Boolean(prepared.image);
  const provider = String(req.provider || 'auto');
  const fallbackChain: AiChatFallbackStep[] = [];
  const started = Date.now();
  const useAuto = provider === 'auto' || Boolean(req.autoFallback);
  const promptText = lastUserPrompt(prepared.messages);

  if (!useAuto) {
    const forced = pickForcedTarget(provider, req.model, wantsVision);
    if (forced.imageGen) {
      const generated = await runImageGenTargets([forced], promptText, fallbackChain, req.signal);
      return {
        target: generated.target,
        body: buildImageSseStream({ dataUrl: generated.dataUrl, replyText: generated.replyText }),
        fallbackChain,
        webSources: [],
      };
    }
  } else if (!wantsVision && prepared.attachments.length === 0 && detectImageGenerationIntent(promptText)) {
    const imageTargets = findImageGenTargets();
    if (imageTargets.length) {
      const generated = await runImageGenTargets(imageTargets, promptText, fallbackChain, req.signal);
      return {
        target: generated.target,
        body: buildImageSseStream({ dataUrl: generated.dataUrl, replyText: generated.replyText }),
        fallbackChain,
        webSources: [],
      };
    }
  }

  const rawTargets = useAuto
    ? autoCascadeTargets({ vision: wantsVision })
    : [pickForcedTarget(provider, req.model, wantsVision)];
  const filtered = useAuto ? await filterAutoTargets(rawTargets, true) : { ready: rawTargets, skipped: [] as AiChatFallbackStep[] };
  fallbackChain.push(...filtered.skipped);
  if (!filtered.ready.length) {
    throw new AiChatError(503, 'No hay ningún proveedor de IA 100% gratuito configurado.', false, fallbackChain);
  }

  const deepReasoning = Boolean(req.deepReasoning);
  let lastError: unknown;
  const tryTarget = async (target: AiChatRuntimeTarget) => {
    const upstream = buildUpstreamMessages(
      prepared.messages,
      prepared.systemPrompt,
      prepared.catalogBlock,
      prepared.attachments,
      prepared.webSearchBlock,
      prepared.image?.dataUrl || null,
      target.vision,
      target.providerId,
    );
    const result = await callTarget(target, {
      messages: upstream,
      temperature: clampTemperature(req.temperature),
      maxTokens: clampMaxTokens(req.maxTokens, deepReasoning),
      signal: req.signal,
      stream: true,
      deepReasoning,
    });
    if (!result.streamBody || !result.timeouts) {
      throw new AiChatError(502, 'El proveedor no abrió el stream.');
    }
    const peeked = await awaitFirstVisibleToken(target, result.streamBody, result.timeouts);
    recordOutcome(target, true, 200, 'Online');
    fallbackChain.push({ providerId: target.providerId, modelId: target.modelId, ok: true, latencyMs: result.latencyMs });
    return { target, body: peeked.stream, fallbackChain, webSources: prepared.webSources };
  };

  for (const target of filtered.ready) {
    if (useAuto && Date.now() - started > autoBudgetMs()) {
      lastError = new AiChatError(504, 'Auto agotó el tiempo máximo de 75s sin un modelo gratuito disponible.');
      break;
    }
    try {
      return await tryTarget(target);
    } catch (error) {
      lastError = error;
      const status = error instanceof AiChatError ? error.status : 502;
      recordOutcome(target, false, status, publicErrorMessage(error));
      fallbackChain.push({
        providerId: target.providerId,
        modelId: target.modelId,
        ok: false,
        status,
        reason: publicErrorMessage(error),
      });
      if (!useAuto) {
        if (wantsVision && target.providerId === 'nvidia') {
          const ovhVision = resolveRuntimeTarget('ovhcloud', OVH_VISION_MODEL);
          if (ovhVision) {
            try {
              return await tryTarget(ovhVision);
            } catch (visionError) {
              lastError = visionError;
            }
          }
        }
        break;
      }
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

function overlayOutcome(providerId: string, health: AiChatProviderHealth): AiChatProviderHealth {
  const outcomes = [...modelOutcomes.entries()].filter(([key]) => key.startsWith(`${providerId}:`));
  if (!outcomes.length) return health;
  const latest = outcomes.sort((a, b) => b[1].at - a[1].at)[0][1];
  if (latest.ok) return health;
  if (Date.now() - latest.at > AICHAT_HEALTH_TTL_MS * 5) return health;
  return {
    ...health,
    live: latest.live,
    detail: latest.detail || health.detail,
  };
}

export function liveByModelSnapshot(): Partial<Record<string, { live: AiChatLiveStatus; detail?: string }>> {
  const out: Partial<Record<string, { live: AiChatLiveStatus; detail?: string }>> = {};
  for (const [key, outcome] of modelOutcomes.entries()) {
    if (outcome.ok) continue;
    out[key] = { live: outcome.live, detail: outcome.detail };
  }
  return out;
}

export async function probeProviderHealth(providerId: Exclude<AiChatProviderId, 'auto'>): Promise<AiChatProviderHealth> {
  const cached = healthCache.get(providerId);
  if (cached && Date.now() - cached.at < AICHAT_HEALTH_TTL_MS) return overlayOutcome(providerId, cached.health);

  const skeleton = publicProviderHealthSkeleton().find((item) => item.providerId === providerId)!;
  if (!skeleton.configured) {
    healthCache.set(providerId, { at: Date.now(), health: skeleton });
    return skeleton;
  }

  let live: AiChatLiveStatus = 'unknown';
  let latencyMs: number | null = null;
  let detail = 'Configurado';
  let state: string | null = null;
  let upstreamReady: boolean | null = null;
  let model: string | null = null;

  if (providerId === 'kaggle') {
    const snapshot = await readKaggleTpuHealth(undefined, fetchImpl, AICHAT_HEALTH_TIMEOUT_MS);
    latencyMs = null;
    live = snapshot.live;
    detail = snapshot.detail;
    state = snapshot.state || null;
    upstreamReady = snapshot.upstreamReady;
    model = snapshot.model;
  } else {
    const target = resolveRuntimeTarget(providerId);
    if (!target) {
      live = 'unconfigured';
      detail = 'Sin configurar';
    } else {
      const headers: Record<string, string> = {};
      if (!target.anonymous && target.apiKey) headers.Authorization = `Bearer ${target.apiKey}`;
      const url = providerId === 'cloudflare' ? cloudflareHealthUrl() : modelsUrl(target.baseUrl);
      const probe = await probeUrl(url, headers, AICHAT_HEALTH_TIMEOUT_MS);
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
        live = 'degraded';
        detail = `Health HTTP ${probe.status}`;
      } else {
        live = probe.status ? 'offline' : 'unknown';
        detail = probe.status ? `HTTP ${probe.status}` : 'Sin respuesta';
      }
    }
  }

  const health: AiChatProviderHealth = overlayOutcome(providerId, {
    ...skeleton,
    live,
    latencyMs,
    detail,
    state,
    upstreamReady,
    model,
  });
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
    models: listPublicModels(liveByProvider, liveByModelSnapshot()),
    providers,
    auto: {
      id: 'auto',
      label: 'Auto (Mejor disponible)',
      cascade: [...AICHAT_AUTO_CASCADE],
    },
  };
}

export async function controlKaggleBridge(
  action: 'start' | 'stop',
  options?: { model?: string; confirmRestart?: boolean },
): Promise<{
  ok: boolean;
  live: AiChatLiveStatus;
  detail: string;
  needsConfirmation?: boolean;
  currentModel?: string | null;
}> {
  const origin = kaggleOrigin();
  if (!origin) {
    throw new AiChatError(503, 'Kaggle TPU Bridge no está configurado.', false);
  }
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  const key = process.env.BRIDGE_ADMIN_TOKEN?.trim() || kaggleTpuApiKey();
  if (key) headers.Authorization = `Bearer ${key}`;

  const current = await readKaggleTpuHealth(undefined, fetchImpl, AICHAT_HEALTH_TIMEOUT_MS);
  const requestedModel = options?.model?.trim() || '';
  if (
    action === 'start' &&
    current.live === 'online' &&
    requestedModel &&
    current.model &&
    requestedModel !== current.model &&
    !options?.confirmRestart
  ) {
    return {
      ok: false,
      live: current.live,
      detail: `La TPU está ejecutando ${current.model}. Confirma para reiniciar con ${requestedModel}.`,
      needsConfirmation: true,
      currentModel: current.model,
    };
  }

  try {
    const response = await fetchImpl(`${origin}/${action}`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ action, model: requestedModel || current.model || undefined }),
      redirect: 'error',
      signal: AbortSignal.timeout(8000),
    });
    if (response.status === 401 || response.status === 403) {
      const snippet = await readErrorSnippet(response);
      throw new AiChatError(response.status, `El bridge Kaggle rechazó ${action}${snippet ? `: ${snippet}` : ''}`, false);
    }
    if (!(response.ok || response.status === 202)) {
      const snippet = await readErrorSnippet(response);
      throw new AiChatError(response.status || 502, `El bridge Kaggle no aceptó ${action}${snippet ? `: ${snippet}` : ''}.`, false);
    }
  } catch (error) {
    if (error instanceof AiChatError) throw error;
    throw new AiChatError(502, publicErrorMessage(error, `El bridge Kaggle no aceptó ${action}.`), false);
  }

  healthCache.delete('kaggle');
  const health = await probeProviderHealth('kaggle');
  return { ok: true, live: health.live, detail: health.detail, currentModel: health.model };
}
