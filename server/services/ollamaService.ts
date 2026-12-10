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
  scope: 'movies' | 'series' | 'channels' | 'sports' | 'catalog' | 'assistant' | 'admin';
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
const MAX_PREDICT_GENERATE = 180;
const MAX_PREDICT_CHAT = 220;
const SLOW_CALL_THRESHOLD_MS = 5000;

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
    feature: 'Planificador de voz y resúmenes de respaldo',
    fallbackEngine: 'buildFallbackVoicePlan + plantillas deterministas',
    trigger: 'Cuando OLLAMA_BASE_URL está desactivado, cola llena (>3), aborto/timeout o JSON inválido.',
  },
];

const OLLAMA_EXCLUDED_HOT_PATHS: readonly string[] = [
  '/api/hls-proxy/* (manifiestos .m3u8 y reescritura directa sin IA)',
  '/api/ts-proxy/* (streaming binario de segmentos .ts/.m4s sin IA)',
  '/api/dvb-live/* y FFmpeg transcoder (baja latencia y aislamiento CPU/RAM)',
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

  getSystemCapabilitiesPrompt(): string {
    return [
      `Modelo activo: ${ENV.ollamaModel} (keep_alive=${String(this.getKeepAliveValue())}, num_ctx=${OLLAMA_NUM_CTX}).`,
      'Tareas activas de qwen2.5:1.5b en RiffanTV:',
      '1) Películas y series VOD: normalización, corrección ortográfica ES/EN y desambiguación (/api/catalog/movies, /api/catalog/series, /api/ai/request-movie).',
      '2) Canales TV y fútbol/deportes en directo: reconocimiento de canales, equipos, competiciones y sugerencias (/api/ai/voice-assistant, /api/catalog/channels, /api/sports/*).',
      '3) Resúmenes rápidos y sugerencias breves de catálogo/programación (summarizeOrSuggestWithOllama y /api/admin/ollama/test).',
      '4) Asistente con lista blanca estricta de intents (play_channel, play_match, play_movie, play_series, play_music, open_world, player_control, chat).',
      '5) Diagnóstico en vivo y subtítulos cortos en /admin.',
      'Fallback determinista: búsqueda exacta/fuzzy, controles directos del reproductor (0 ms) y respaldo si Ollama excede timeout o está ocupado.',
      'Excluido por aislamiento CPU/RAM: /api/hls-proxy/*, /api/ts-proxy/*, /api/dvb-live/*, FFmpeg y /api/providers/*.',
    ].join('\n');
  }

  private acquireSlot(): Promise<boolean> {
    if (this.activeRequests < MAX_CONCURRENT_OLLAMA) {
      this.activeRequests += 1;
      return Promise.resolve(true);
    }
    if (this.waiters.length >= MAX_QUEUE_OLLAMA) {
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
    requestId?: string;
    durationMs: number;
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
        model: ENV.ollamaModel,
        usedOllama: params.usedOllama,
        fallbackUsed: params.fallbackUsed,
        reason: params.reason,
        keepAlive: this.getKeepAliveValue(),
        numCtx: OLLAMA_NUM_CTX,
        timeoutMs: ENV.ollamaTimeoutMs,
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
    requestId?: string;
  }): Promise<OllamaCallResult<T>> {
    this.totalCalls += 1;
    const t0 = Date.now();
    if (!this.isConfigured()) {
      this.fallbackCalls += 1;
      this.emitCallTelemetry({
        mode: 'generate',
        purpose: options.purpose,
        requestId: options.requestId,
        durationMs: 0,
        usedOllama: false,
        fallbackUsed: true,
        reason: 'disabled',
        error: 'OLLAMA_BASE_URL no configurado',
      });
      return { ok: false, reason: 'disabled', error: 'Ollama disabled', durationMs: 0 };
    }

    const granted = await this.acquireSlot();
    if (!granted) {
      this.busyRejectedCalls += 1;
      this.fallbackCalls += 1;
      const durationMs = Date.now() - t0;
      this.emitCallTelemetry({
        mode: 'generate',
        purpose: options.purpose,
        requestId: options.requestId,
        durationMs,
        usedOllama: false,
        fallbackUsed: true,
        reason: 'busy',
        error: `Concurrency queue full (${this.waiters.length}/${MAX_QUEUE_OLLAMA})`,
      });
      return {
        ok: false,
        reason: 'busy',
        error: 'Ollama concurrency queue full; deterministic fallback active',
        durationMs,
      };
    }

    const ctrl = new AbortController();
    const timeoutMs = ENV.ollamaTimeoutMs;
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      ctrl.abort();
    }, timeoutMs);

    const boundedPredict = Math.min(
      MAX_PREDICT_GENERATE,
      Math.max(16, Math.round(options.maxTokens ?? 160))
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
          requestId: options.requestId,
          durationMs,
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
          requestId: options.requestId,
          durationMs,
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
          requestId: options.requestId,
          durationMs,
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
        requestId: options.requestId,
        durationMs,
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
    requestId?: string;
  }): Promise<OllamaCallResult<string>> {
    this.totalCalls += 1;
    const t0 = Date.now();
    if (!this.isConfigured()) {
      this.fallbackCalls += 1;
      this.emitCallTelemetry({
        mode: 'chat',
        purpose: options.purpose,
        requestId: options.requestId,
        durationMs: 0,
        usedOllama: false,
        fallbackUsed: true,
        reason: 'disabled',
        error: 'OLLAMA_BASE_URL no configurado',
      });
      return { ok: false, reason: 'disabled', error: 'Ollama disabled', durationMs: 0 };
    }

    const granted = await this.acquireSlot();
    if (!granted) {
      this.busyRejectedCalls += 1;
      this.fallbackCalls += 1;
      const durationMs = Date.now() - t0;
      this.emitCallTelemetry({
        mode: 'chat',
        purpose: options.purpose,
        requestId: options.requestId,
        durationMs,
        usedOllama: false,
        fallbackUsed: true,
        reason: 'busy',
        error: `Concurrency queue full (${this.waiters.length}/${MAX_QUEUE_OLLAMA})`,
      });
      return {
        ok: false,
        reason: 'busy',
        error: 'Ollama busy; fallback used',
        durationMs,
      };
    }

    const ctrl = new AbortController();
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      ctrl.abort();
    }, ENV.ollamaTimeoutMs);

    const boundedPredict = Math.min(
      MAX_PREDICT_CHAT,
      Math.max(16, Math.round(options.maxTokens ?? 180))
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
          requestId: options.requestId,
          durationMs,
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
        requestId: options.requestId,
        durationMs,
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
        requestId: options.requestId,
        durationMs,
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
