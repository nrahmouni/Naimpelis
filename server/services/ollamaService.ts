import { ENV } from '../config/env.ts';
import { emitStructuredLog } from '../utils/logger.ts';
import { observability } from './observabilityService.ts';

export interface OllamaChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export interface OllamaCapabilityDescriptor {
  id: string;
  feature: string;
  scope: 'movies' | 'series' | 'channels' | 'sports' | 'catalog' | 'assistant' | 'cinestudio' | 'admin';
  endpoint: string;
  engine: 'qwen2.5:1.5b';
  purpose: string;
}

export interface OllamaFallbackDescriptor {
  feature: string;
  fallbackEngine: string;
  trigger: string;
}

export interface OllamaStatusSnapshot {
  configured: boolean;
  baseUrl: string;
  model: string;
  timeoutMs: number;
  keepAlive: number | string;
  numCtx: number;
  maxConcurrent: number;
  maxQueue: number;
  activeRequests: number;
  queuedRequests: number;
  healthy: boolean;
  modelAvailable: boolean;
  installedModels: string[];
  lastHealthCheckAt: number | null;
  lastHealthLatencyMs: number | null;
  totalCalls: number;
  successCalls: number;
  fallbackCalls: number;
  timeoutCalls: number;
  errorCalls: number;
  busyRejectedCalls: number;
  lastLatencyMs: number | null;
  avgLatencyMs: number | null;
  lastError: string | null;
  capabilities: OllamaCapabilityDescriptor[];
  fallbackResponsibilities: OllamaFallbackDescriptor[];
  activeIntegrations: Array<{
    feature: string;
    endpoint: string;
    purpose: string;
  }>;
  excludedHotPaths: string[];
}

export type OllamaCallFailureReason =
  | 'disabled'
  | 'busy'
  | 'timeout'
  | 'abort'
  | 'http_error'
  | 'network_error'
  | 'invalid_json';

export type OllamaCallResult<T> =
  | { ok: true; data: T; rawText: string; durationMs: number; model: string }
  | {
      ok: false;
      reason: OllamaCallFailureReason;
      error: string;
      durationMs: number;
    };

export const OLLAMA_NUM_CTX = 2048;
export const OLLAMA_KEEP_ALIVE_PAYLOAD = -1;
const MAX_CONCURRENT_OLLAMA = 1;
const MAX_QUEUE_OLLAMA = 3;
const MAX_PREDICT_GENERATE = 104;
const MAX_PREDICT_CHAT = 96;
const MAX_EFFECTIVE_TIMEOUT_MS = 30_000;
const SLOW_CALL_THRESHOLD_MS = 8000;

const OLLAMA_CAPABILITIES: readonly OllamaCapabilityDescriptor[] = [
  {
    id: 'vod_normalize_disambiguate',
    feature: 'Normalización, corrección y desambiguación de películas y series',
    scope: 'movies',
    endpoint: '/api/catalog/movies · /api/catalog/series · /api/ai/request-movie',
    engine: 'qwen2.5:1.5b',
    purpose:
      'Corrige erratas fonéticas/teclado, propone títulos alternativos ES/EN y distingue película vs serie cuando falla la caché exacta.',
  },
  {
    id: 'channels_and_sports_assist',
    feature: 'Resolución semántica de canales TV y fútbol/deportes en vivo',
    scope: 'sports',
    endpoint: '/api/ai/voice-assistant · /api/catalog/channels · /api/sports/*',
    engine: 'qwen2.5:1.5b',
    purpose:
      'Detecta canales TDT/temáticos, equipos, competiciones y sinónimos deportivos para dirigir al reproductor o listado correcto.',
  },
  {
    id: 'catalog_schedule_summary',
    feature: 'Resúmenes rápidos y sugerencias de catálogo/programación',
    scope: 'catalog',
    endpoint: '/api/admin/ollama/test (summary) · summarizeOrSuggestWithOllama',
    engine: 'qwen2.5:1.5b',
    purpose:
      'Genera sugerencias breves y resúmenes acotados sobre películas, series, canales y agenda deportiva en español.',
  },
  {
    id: 'whitelisted_voice_assistant',
    feature: 'Asistente conversacional con acciones en lista blanca',
    scope: 'assistant',
    endpoint: '/api/ai/voice-assistant',
    engine: 'qwen2.5:1.5b',
    purpose:
      'Planifica intents seguros (play_channel, play_match, play_movie, play_series, play_music, open_world, player_control, chat).',
  },
  {
    id: 'cine_studio_script_and_shots',
    feature: 'Cine Studio / cinepro: guiones, sinopsis, ideas y prompts de plano/luz',
    scope: 'cinestudio',
    endpoint: '/api/cinestudio/projects/analyze · /api/cinestudio/projects/:id/ai-assist',
    engine: 'qwen2.5:1.5b',
    purpose:
      'Genera y mejora guiones en español, sinopsis anti-spoiler, ideas de escenas, prompts de plano/cámara/iluminación, diálogos, títulos virales, hashtags y estructura de secuencias.',
  },
  {
    id: 'cine_studio_copilot_and_curation',
    feature: 'Cine Studio Copiloto IA y curación NLE',
    scope: 'cinestudio',
    endpoint: '/api/cinestudio/projects/:id/copilot · /api/cinestudio/ai/capabilities',
    engine: 'qwen2.5:1.5b',
    purpose:
      'Interpreta órdenes de edición y curación narrativa manteniendo reglas deterministas NLE para ritmo, formato 9:16/16:9 y filtros.',
  },
  {
    id: 'admin_diagnostics_and_copy',
    feature: 'Diagnóstico interactivo y subtítulos breves en /admin',
    scope: 'admin',
    endpoint: '/api/admin/ollama/status · /api/admin/ollama/test · /api/admin/data-files/generate-asset',
    engine: 'qwen2.5:1.5b',
    purpose:
      'Pruebas en vivo de latencia CPU, verificación de capacidades reales y generación acotada de subtítulos promocionales.',
  },
];

const OLLAMA_FALLBACK_RESPONSIBILITIES: readonly OllamaFallbackDescriptor[] = [
  {
    feature: 'Búsqueda local exacta y scoring fuzzy en catálogo VOD/TDT',
    fallbackEngine: 'catalogIndexAndScoring.ts (determinista)',
    trigger: 'Primera pasada sin IA y respaldo inmediato ante timeout o cola llena.',
  },
  {
    feature: 'Controles de reproductor y navegación directa entre mundos',
    fallbackEngine: 'fallbackPlanner.ts (reglas rápidas 0 ms)',
    trigger: 'Comandos directos (pausa, volumen, pantalla completa, abrir cine/fútbol/tv/música).',
  },
  {
    feature: 'Cine Studio / cinepro: guiones, prompts de plano/cámara, títulos y edición NLE',
    fallbackEngine: 'cineStudioOllamaService.ts + cineStudioEngine.ts (plantillas deterministas)',
    trigger: 'Cuando OLLAMA_BASE_URL está inactivo, la cola (max 3) está llena, vence timeout o JSON inválido.',
  },
  {
    feature: 'Planificador de voz y resúmenes de respaldo',
    fallbackEngine: 'buildFallbackVoicePlan + plantillas deterministas',
    trigger: 'Cuando OLLAMA_BASE_URL está desactivado, cola llena (>3), aborto/timeout o JSON inválido.',
  },
];

const OLLAMA_EXCLUDED_HOT_PATHS: readonly string[] = [
  '/api/hls-proxy/* (manifiestos .m3u8 y reescritura directa sin IA)',
  '/api/ts-proxy/* (streaming binario de segmentos .ts/.m4s sin IA)',
  '/api/dvb-live/* y FFmpeg transcoder (baja latencia y aislamiento CPU/RAM)',
  'Cine Studio render FFmpeg / slice HLS / TTS sync (aislado de Ollama)',
  '/api/providers/live|sub|seg/* (proxies Xtream en tiempo real)',
  'Arranque HTTP del servidor (bind inmediato sin bloquear en Ollama)',
];

interface QueueWaiter {
  resolve: (granted: boolean) => void;
}

class OllamaService {
  private activeRequests = 0;
  private readonly waiters: QueueWaiter[] = [];

  private healthy = false;
  private modelAvailable = false;
  private installedModels: string[] = [];
  private lastHealthCheckAt: number | null = null;
  private lastHealthLatencyMs: number | null = null;

  private totalCalls = 0;
  private successCalls = 0;
  private fallbackCalls = 0;
  private timeoutCalls = 0;
  private errorCalls = 0;
  private busyRejectedCalls = 0;
  private lastLatencyMs: number | null = null;
  private readonly latencyWindow: number[] = [];
  private lastError: string | null = null;

  isConfigured(): boolean {
    return Boolean(ENV.ollamaBaseUrl && ENV.ollamaModel);
  }

  getKeepAliveValue(): number | string {
    const raw = ENV.ollamaKeepAlive;
    if (typeof raw === 'number' && Number.isFinite(raw)) {
      return raw;
    }
    const str = String(raw ?? '').trim();
    if (!str || str === '-1') return OLLAMA_KEEP_ALIVE_PAYLOAD;
    if (/^-?\d+$/.test(str)) return Number.parseInt(str, 10);
    return str;
  }

  constructor() {
    if (!process.env.VITEST && process.env.NODE_ENV !== 'test') {
      const timer = setTimeout(() => {
        void this.prewarm();
      }, 1500);
      timer.unref?.();
    }
  }

  async prewarm(): Promise<boolean> {
    if (!this.isConfigured() || process.env.VITEST || process.env.NODE_ENV === 'test') {
      return false;
    }
    const t0 = Date.now();
    try {
      emitStructuredLog({
        level: 'info',
        component: 'ollama',
        message: 'ollama_prewarm_started',
        context: {
          model: ENV.ollamaModel,
          baseUrl: ENV.ollamaBaseUrl,
          keepAlive: this.getKeepAliveValue(),
          numCtx: OLLAMA_NUM_CTX,
        },
      });
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 12_000);
      const resp = await fetch(`${ENV.ollamaBaseUrl}/api/generate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: ctrl.signal,
        body: JSON.stringify({
          model: ENV.ollamaModel,
          prompt: '1',
          stream: false,
          keep_alive: OLLAMA_KEEP_ALIVE_PAYLOAD,
          options: {
            temperature: 0.1,
            num_predict: 2,
            num_ctx: OLLAMA_NUM_CTX,
          },
        }),
      }).finally(() => clearTimeout(timer));
      const elapsed = Date.now() - t0;
      if (resp.ok) {
        this.healthy = true;
        this.modelAvailable = true;
        emitStructuredLog({
          level: 'info',
          component: 'ollama',
          durationMs: elapsed,
          message: 'ollama_prewarm_complete',
          context: {
            model: ENV.ollamaModel,
            keepAlive: this.getKeepAliveValue(),
            numCtx: OLLAMA_NUM_CTX,
          },
        });
        return true;
      }
      emitStructuredLog({
        level: 'warn',
        component: 'ollama',
        durationMs: elapsed,
        message: 'ollama_prewarm_http_rejected',
        context: { status: resp.status },
      });
      return false;
    } catch (err) {
      const elapsed = Date.now() - t0;
      const errMsg = err instanceof Error ? err.message : String(err);
      this.healthy = false;
      this.lastError = errMsg;
      emitStructuredLog({
        level: 'info',
        component: 'ollama',
        durationMs: elapsed,
        message: 'ollama_prewarm_skipped',
        context: { error: errMsg },
      });
      return false;
    }
  }

  getSystemCapabilitiesPrompt(): string {
    return [
      `Modelo ${ENV.ollamaModel} (keep_alive=${String(this.getKeepAliveValue())}, num_ctx=${OLLAMA_NUM_CTX}).`,
      'IA activa: normalización VOD, canales/deportes, Cine Studio (guiones/planos/copiloto) y voz con lista blanca.',
      'Fallback determinista: búsqueda local, controles 0 ms y plantillas.',
      'Excluido de IA: HLS/TS proxy, streaming en vivo y FFmpeg.',
    ].join('\n');
  }

  private acquireSlot(allowQueue = true): Promise<boolean> {
    if (this.activeRequests < MAX_CONCURRENT_OLLAMA) {
      this.activeRequests += 1;
      return Promise.resolve(true);
    }
    if (!allowQueue || this.waiters.length >= MAX_QUEUE_OLLAMA) {
      return Promise.resolve(false);
    }
    return new Promise<boolean>((resolve) => {
      this.waiters.push({ resolve });
    });
  }

  private releaseSlot(): void {
    const next = this.waiters.shift();
    if (next) {
      next.resolve(true);
      return;
    }
    this.activeRequests = Math.max(0, this.activeRequests - 1);
  }

  private recordDuration(durationMs: number): void {
    const ms = Math.max(0, Math.round(durationMs));
    this.lastLatencyMs = ms;
    this.latencyWindow.push(ms);
    if (this.latencyWindow.length > 40) {
      this.latencyWindow.shift();
    }
    observability.recordLatency('ollama', ms);
  }

  private emitCallTelemetry(params: {
    mode: 'generate' | 'chat';
    purpose: string;
    source?: string;
    action?: string;
    projectId?: string;
    requestId?: string;
    durationMs: number;
    queueWaitMs?: number;
    timeoutMs?: number;
    usedOllama: boolean;
    fallbackUsed: boolean;
    reason: 'ok' | OllamaCallFailureReason;
    httpStatus?: number;
    error?: string;
  }): void {
    const isWarning = !params.usedOllama || params.durationMs >= SLOW_CALL_THRESHOLD_MS;
    const message = params.usedOllama
      ? params.durationMs >= SLOW_CALL_THRESHOLD_MS
        ? `ollama_${params.mode}_slow_ok`
        : `ollama_${params.mode}_ok`
      : `ollama_${params.mode}_${params.reason}_fallback`;

    emitStructuredLog({
      level: isWarning ? 'warn' : 'info',
      component: 'ollama',
      requestId: params.requestId,
      durationMs: params.durationMs,
      message,
      context: {
        mode: params.mode,
        purpose: params.purpose,
        source: params.source || 'core',
        action: params.action || params.purpose,
        ...(params.projectId ? { projectId: params.projectId } : {}),
        model: ENV.ollamaModel,
        usedOllama: params.usedOllama,
        fallbackUsed: params.fallbackUsed,
        reason: params.reason,
        ...(!params.usedOllama ? { fallbackReason: params.reason } : {}),
        keepAlive: this.getKeepAliveValue(),
        numCtx: OLLAMA_NUM_CTX,
        timeoutMs: params.timeoutMs ?? ENV.ollamaTimeoutMs,
        ...(typeof params.queueWaitMs === 'number' && params.queueWaitMs > 0
          ? { queueWaitMs: params.queueWaitMs }
          : {}),
        ...(typeof params.httpStatus === 'number' ? { httpStatus: params.httpStatus } : {}),
        ...(params.error ? { error: params.error } : {}),
      },
    });
  }

  async checkHealth(force = false): Promise<{
    healthy: boolean;
    modelAvailable: boolean;
    installedModels: string[];
    latencyMs: number;
    error?: string;
  }> {
    const now = Date.now();
    if (!force && this.lastHealthCheckAt && now - this.lastHealthCheckAt < 12_000) {
      return {
        healthy: this.healthy,
        modelAvailable: this.modelAvailable,
        installedModels: [...this.installedModels],
        latencyMs: this.lastHealthLatencyMs ?? 0,
      };
    }

    if (!this.isConfigured()) {
      return {
        healthy: false,
        modelAvailable: false,
        installedModels: [],
        latencyMs: 0,
        error: 'OLLAMA_BASE_URL no configurado',
      };
    }

    const t0 = Date.now();
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), Math.min(ENV.ollamaTimeoutMs, 4000));
    try {
      const resp = await fetch(`${ENV.ollamaBaseUrl}/api/tags`, {
        method: 'GET',
        signal: ctrl.signal,
      });
      const latencyMs = Date.now() - t0;
      this.lastHealthCheckAt = Date.now();
      this.lastHealthLatencyMs = latencyMs;

      if (!resp.ok) {
        this.healthy = false;
        this.modelAvailable = false;
        this.lastError = `Ollama HTTP ${resp.status}`;
        emitStructuredLog({
          level: 'warn',
          component: 'ollama',
          durationMs: latencyMs,
          message: `ollama_health_http_${resp.status}`,
          context: { model: ENV.ollamaModel, baseUrl: ENV.ollamaBaseUrl },
        });
        return {
          healthy: false,
          modelAvailable: false,
          installedModels: [],
          latencyMs,
          error: this.lastError,
        };
      }

      const json = (await resp.json()) as {
        models?: Array<{ name?: string; model?: string }>;
      };
      const names = Array.isArray(json.models)
        ? json.models
            .map((m) => String(m.name || m.model || '').trim())
            .filter(Boolean)
        : [];
      this.installedModels = names;
      this.healthy = true;
      this.modelAvailable = names.some(
        (n) => n === ENV.ollamaModel || n.startsWith(`${ENV.ollamaModel}:`) || n.includes(ENV.ollamaModel)
      );
      this.lastError = this.modelAvailable
        ? null
        : `Modelo ${ENV.ollamaModel} no encontrado en /api/tags`;
      return {
        healthy: this.healthy,
        modelAvailable: this.modelAvailable,
        installedModels: names,
        latencyMs,
        error: this.lastError || undefined,
      };
    } catch (err) {
      const latencyMs = Date.now() - t0;
      const errMsg = err instanceof Error ? err.message : String(err);
      this.healthy = false;
      this.modelAvailable = false;
      this.lastHealthCheckAt = Date.now();
      this.lastHealthLatencyMs = latencyMs;
      this.lastError = errMsg;
      emitStructuredLog({
        level: 'warn',
        component: 'ollama',
        durationMs: latencyMs,
        message: 'ollama_health_unreachable',
        context: { model: ENV.ollamaModel, error: errMsg },
      });
      return {
        healthy: false,
        modelAvailable: false,
        installedModels: [],
        latencyMs,
        error: errMsg,
      };
    } finally {
      clearTimeout(timer);
    }
  }

  async generateJson<T>(options: {
    prompt: string;
    system?: string;
    maxTokens?: number;
    temperature?: number;
    purpose: string;
    source?: string;
    action?: string;
    projectId?: string;
    requestId?: string;
    allowQueue?: boolean;
    timeoutMs?: number;
  }): Promise<OllamaCallResult<T>> {
    this.totalCalls += 1;
    const t0 = Date.now();
    if (!this.isConfigured()) {
      this.fallbackCalls += 1;
      this.emitCallTelemetry({
        mode: 'generate',
        purpose: options.purpose,
        source: options.source,
        action: options.action,
        projectId: options.projectId,
        requestId: options.requestId,
        durationMs: 0,
        usedOllama: false,
        fallbackUsed: true,
        reason: 'disabled',
        error: 'OLLAMA_BASE_URL no configurado',
      });
      return { ok: false, reason: 'disabled', error: 'Ollama disabled', durationMs: 0 };
    }

    const granted = await this.acquireSlot(options.allowQueue !== false);
    if (!granted) {
      this.busyRejectedCalls += 1;
      this.fallbackCalls += 1;
      const durationMs = Date.now() - t0;
      this.emitCallTelemetry({
        mode: 'generate',
        purpose: options.purpose,
        source: options.source,
        action: options.action,
        projectId: options.projectId,
        requestId: options.requestId,
        durationMs,
        usedOllama: false,
        fallbackUsed: true,
        reason: 'busy',
        error:
          options.allowQueue === false
            ? 'Inferencia activa en curso (rechazo sin encolar)'
            : `Concurrency queue full (${this.waiters.length}/${MAX_QUEUE_OLLAMA})`,
      });
      return {
        ok: false,
        reason: 'busy',
        error: 'Ollama ocupado con otra inferencia en CPU; respaldo determinista activo',
        durationMs,
      };
    }

    const queueWaitMs = Math.max(0, Date.now() - t0);
    const ctrl = new AbortController();
    const timeoutMs = Math.min(options.timeoutMs ?? ENV.ollamaTimeoutMs, MAX_EFFECTIVE_TIMEOUT_MS);
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      ctrl.abort();
    }, timeoutMs);

    const boundedPredict = Math.min(
      MAX_PREDICT_GENERATE,
      Math.max(16, Math.round(options.maxTokens ?? 96))
    );

    try {
      const resp = await fetch(`${ENV.ollamaBaseUrl}/api/generate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: ctrl.signal,
        body: JSON.stringify({
          model: ENV.ollamaModel,
          system: options.system || undefined,
          prompt: options.prompt,
          format: 'json',
          stream: false,
          keep_alive: OLLAMA_KEEP_ALIVE_PAYLOAD,
          options: {
            temperature: options.temperature ?? 0.15,
            num_predict: boundedPredict,
            num_ctx: OLLAMA_NUM_CTX,
          },
        }),
      });

      const durationMs = Date.now() - t0;
      this.recordDuration(durationMs);

      if (!resp.ok) {
        this.errorCalls += 1;
        this.fallbackCalls += 1;
        this.lastError = `HTTP ${resp.status}`;
        this.emitCallTelemetry({
          mode: 'generate',
          purpose: options.purpose,
          source: options.source,
          action: options.action,
          projectId: options.projectId,
          requestId: options.requestId,
          durationMs,
          queueWaitMs,
          timeoutMs,
          usedOllama: false,
          fallbackUsed: true,
          reason: 'http_error',
          httpStatus: resp.status,
          error: `HTTP ${resp.status}`,
        });
        return {
          ok: false,
          reason: 'http_error',
          error: `Ollama returned HTTP ${resp.status}`,
          durationMs,
        };
      }

      const payload = (await resp.json()) as { response?: string };
      const rawText = String(payload.response || '').trim();
      const jsonMatch = rawText.match(/\{[\s\S]*\}/);
      const candidate = jsonMatch ? jsonMatch[0] : rawText;
      try {
        const parsed = JSON.parse(candidate) as T;
        this.successCalls += 1;
        this.healthy = true;
        this.lastError = null;
        this.emitCallTelemetry({
          mode: 'generate',
          purpose: options.purpose,
          source: options.source,
          action: options.action,
          projectId: options.projectId,
          requestId: options.requestId,
          durationMs,
          queueWaitMs,
          timeoutMs,
          usedOllama: true,
          fallbackUsed: false,
          reason: 'ok',
        });
        return {
          ok: true,
          data: parsed,
          rawText,
          durationMs,
          model: ENV.ollamaModel,
        };
      } catch {
        this.errorCalls += 1;
        this.fallbackCalls += 1;
        this.lastError = 'Invalid JSON from model';
        this.emitCallTelemetry({
          mode: 'generate',
          purpose: options.purpose,
          source: options.source,
          action: options.action,
          projectId: options.projectId,
          requestId: options.requestId,
          durationMs,
          queueWaitMs,
          timeoutMs,
          usedOllama: false,
          fallbackUsed: true,
          reason: 'invalid_json',
          error: 'Model response could not be parsed as JSON',
        });
        return {
          ok: false,
          reason: 'invalid_json',
          error: 'Invalid JSON response from Ollama',
          durationMs,
        };
      }
    } catch (err) {
      const durationMs = Date.now() - t0;
      this.recordDuration(durationMs);
      const isAbortErr =
        err instanceof Error && (err.name === 'AbortError' || /abort|timeout/i.test(err.message));
      const reason: OllamaCallFailureReason = timedOut
        ? 'timeout'
        : isAbortErr
          ? 'abort'
          : 'network_error';
      if (reason === 'timeout' || reason === 'abort') {
        this.timeoutCalls += 1;
      } else {
        this.errorCalls += 1;
      }
      this.fallbackCalls += 1;
      const msg = err instanceof Error ? err.message : String(err);
      this.lastError = msg;
      this.emitCallTelemetry({
        mode: 'generate',
        purpose: options.purpose,
        source: options.source,
        action: options.action,
        projectId: options.projectId,
        requestId: options.requestId,
        durationMs,
        queueWaitMs,
        timeoutMs,
        usedOllama: false,
        fallbackUsed: true,
        reason,
        error: msg,
      });
      return {
        ok: false,
        reason,
        error: msg,
        durationMs,
      };
    } finally {
      clearTimeout(timer);
      this.releaseSlot();
    }
  }

  async chatText(options: {
    messages: OllamaChatMessage[];
    maxTokens?: number;
    temperature?: number;
    purpose: string;
    source?: string;
    action?: string;
    projectId?: string;
    requestId?: string;
    allowQueue?: boolean;
    timeoutMs?: number;
  }): Promise<OllamaCallResult<string>> {
    this.totalCalls += 1;
    const t0 = Date.now();
    if (!this.isConfigured()) {
      this.fallbackCalls += 1;
      this.emitCallTelemetry({
        mode: 'chat',
        purpose: options.purpose,
        source: options.source,
        action: options.action,
        projectId: options.projectId,
        requestId: options.requestId,
        durationMs: 0,
        usedOllama: false,
        fallbackUsed: true,
        reason: 'disabled',
        error: 'OLLAMA_BASE_URL no configurado',
      });
      return { ok: false, reason: 'disabled', error: 'Ollama disabled', durationMs: 0 };
    }

    const granted = await this.acquireSlot(options.allowQueue !== false);
    if (!granted) {
      this.busyRejectedCalls += 1;
      this.fallbackCalls += 1;
      const durationMs = Date.now() - t0;
      this.emitCallTelemetry({
        mode: 'chat',
        purpose: options.purpose,
        source: options.source,
        action: options.action,
        projectId: options.projectId,
        requestId: options.requestId,
        durationMs,
        usedOllama: false,
        fallbackUsed: true,
        reason: 'busy',
        error:
          options.allowQueue === false
            ? 'Inferencia activa en curso (rechazo sin encolar)'
            : `Concurrency queue full (${this.waiters.length}/${MAX_QUEUE_OLLAMA})`,
      });
      return {
        ok: false,
        reason: 'busy',
        error: 'Ollama ocupado con otra inferencia en CPU; respaldo determinista activo',
        durationMs,
      };
    }

    const queueWaitMs = Math.max(0, Date.now() - t0);
    const ctrl = new AbortController();
    const timeoutMs = Math.min(options.timeoutMs ?? ENV.ollamaTimeoutMs, MAX_EFFECTIVE_TIMEOUT_MS);
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      ctrl.abort();
    }, timeoutMs);

    const boundedPredict = Math.min(
      MAX_PREDICT_CHAT,
      Math.max(16, Math.round(options.maxTokens ?? 96))
    );

    try {
      const resp = await fetch(`${ENV.ollamaBaseUrl}/api/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: ctrl.signal,
        body: JSON.stringify({
          model: ENV.ollamaModel,
          messages: options.messages,
          stream: false,
          keep_alive: OLLAMA_KEEP_ALIVE_PAYLOAD,
          options: {
            temperature: options.temperature ?? 0.3,
            num_predict: boundedPredict,
            num_ctx: OLLAMA_NUM_CTX,
          },
        }),
      });

      const durationMs = Date.now() - t0;
      this.recordDuration(durationMs);

      if (!resp.ok) {
        this.errorCalls += 1;
        this.fallbackCalls += 1;
        this.lastError = `HTTP ${resp.status}`;
        this.emitCallTelemetry({
          mode: 'chat',
          purpose: options.purpose,
          source: options.source,
          action: options.action,
          projectId: options.projectId,
          requestId: options.requestId,
          durationMs,
          queueWaitMs,
          timeoutMs,
          usedOllama: false,
          fallbackUsed: true,
          reason: 'http_error',
          httpStatus: resp.status,
          error: `HTTP ${resp.status}`,
        });
        return {
          ok: false,
          reason: 'http_error',
          error: `Ollama HTTP ${resp.status}`,
          durationMs,
        };
      }

      const payload = (await resp.json()) as {
        message?: { content?: string };
      };
      const text = String(payload.message?.content || '').trim();
      this.successCalls += 1;
      this.healthy = true;
      this.lastError = null;
      this.emitCallTelemetry({
        mode: 'chat',
        purpose: options.purpose,
        source: options.source,
        action: options.action,
        projectId: options.projectId,
        requestId: options.requestId,
        durationMs,
        queueWaitMs,
        timeoutMs,
        usedOllama: true,
        fallbackUsed: false,
        reason: 'ok',
      });
      return {
        ok: true,
        data: text,
        rawText: text,
        durationMs,
        model: ENV.ollamaModel,
      };
    } catch (err) {
      const durationMs = Date.now() - t0;
      this.recordDuration(durationMs);
      const isAbortErr =
        err instanceof Error && (err.name === 'AbortError' || /abort|timeout/i.test(err.message));
      const reason: OllamaCallFailureReason = timedOut
        ? 'timeout'
        : isAbortErr
          ? 'abort'
          : 'network_error';
      if (reason === 'timeout' || reason === 'abort') {
        this.timeoutCalls += 1;
      } else {
        this.errorCalls += 1;
      }
      this.fallbackCalls += 1;
      const msg = err instanceof Error ? err.message : String(err);
      this.lastError = msg;
      this.emitCallTelemetry({
        mode: 'chat',
        purpose: options.purpose,
        source: options.source,
        action: options.action,
        projectId: options.projectId,
        requestId: options.requestId,
        durationMs,
        queueWaitMs,
        timeoutMs,
        usedOllama: false,
        fallbackUsed: true,
        reason,
        error: msg,
      });
      return {
        ok: false,
        reason,
        error: msg,
        durationMs,
      };
    } finally {
      clearTimeout(timer);
      this.releaseSlot();
    }
  }

  getStatusSnapshot(): OllamaStatusSnapshot {
    const avgLatencyMs =
      this.latencyWindow.length > 0
        ? Math.round(this.latencyWindow.reduce((a, b) => a + b, 0) / this.latencyWindow.length)
        : null;

    return {
      configured: this.isConfigured(),
      baseUrl: ENV.ollamaBaseUrl,
      model: ENV.ollamaModel,
      timeoutMs: ENV.ollamaTimeoutMs,
      keepAlive: this.getKeepAliveValue(),
      numCtx: OLLAMA_NUM_CTX,
      maxConcurrent: MAX_CONCURRENT_OLLAMA,
      maxQueue: MAX_QUEUE_OLLAMA,
      activeRequests: this.activeRequests,
      queuedRequests: this.waiters.length,
      healthy: this.healthy,
      modelAvailable: this.modelAvailable,
      installedModels: [...this.installedModels],
      lastHealthCheckAt: this.lastHealthCheckAt,
      lastHealthLatencyMs: this.lastHealthLatencyMs,
      totalCalls: this.totalCalls,
      successCalls: this.successCalls,
      fallbackCalls: this.fallbackCalls,
      timeoutCalls: this.timeoutCalls,
      errorCalls: this.errorCalls,
      busyRejectedCalls: this.busyRejectedCalls,
      lastLatencyMs: this.lastLatencyMs,
      avgLatencyMs,
      lastError: this.lastError,
      capabilities: OLLAMA_CAPABILITIES.map((c) => ({ ...c })),
      fallbackResponsibilities: OLLAMA_FALLBACK_RESPONSIBILITIES.map((f) => ({ ...f })),
      activeIntegrations: OLLAMA_CAPABILITIES.map((c) => ({
        feature: c.feature,
        endpoint: c.endpoint,
        purpose: c.purpose,
      })),
      excludedHotPaths: [...OLLAMA_EXCLUDED_HOT_PATHS],
    };
  }
}

export const ollamaService = new OllamaService();
