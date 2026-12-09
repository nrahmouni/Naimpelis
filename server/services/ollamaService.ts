import { ENV } from '../config/env.ts';
import { emitStructuredLog } from '../utils/logger.ts';
import { observability } from './observabilityService.ts';

export interface OllamaChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export interface OllamaStatusSnapshot {
  configured: boolean;
  baseUrl: string;
  model: string;
  timeoutMs: number;
  keepAlive: string;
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
  activeIntegrations: Array<{
    feature: string;
    endpoint: string;
    purpose: string;
  }>;
  excludedHotPaths: string[];
}

export type OllamaCallResult<T> =
  | { ok: true; data: T; rawText: string; durationMs: number; model: string }
  | {
      ok: false;
      reason: 'disabled' | 'busy' | 'timeout' | 'http_error' | 'network_error' | 'invalid_json';
      error: string;
      durationMs: number;
    };

const MAX_CONCURRENT_OLLAMA = 1;
const MAX_QUEUE_OLLAMA = 3;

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
    const timer = setTimeout(() => ctrl.abort(), Math.min(ENV.ollamaTimeoutMs, 3500));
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
      return { ok: false, reason: 'disabled', error: 'Ollama disabled', durationMs: 0 };
    }

    const granted = await this.acquireSlot();
    if (!granted) {
      this.busyRejectedCalls += 1;
      this.fallbackCalls += 1;
      const durationMs = Date.now() - t0;
      emitStructuredLog({
        level: 'warn',
        component: 'ollama',
        requestId: options.requestId,
        durationMs,
        message: 'ollama_concurrency_busy_fallback',
        context: { purpose: options.purpose, model: ENV.ollamaModel, queue: this.waiters.length },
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
    const timer = setTimeout(() => ctrl.abort(), timeoutMs);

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
          keep_alive: ENV.ollamaKeepAlive,
          options: {
            temperature: options.temperature ?? 0.15,
            num_predict: options.maxTokens ?? 220,
            num_ctx: 2048,
          },
        }),
      });

      const durationMs = Date.now() - t0;
      this.recordDuration(durationMs);

      if (!resp.ok) {
        this.errorCalls += 1;
        this.fallbackCalls += 1;
        this.lastError = `HTTP ${resp.status}`;
        emitStructuredLog({
          level: 'warn',
          component: 'ollama',
          requestId: options.requestId,
          durationMs,
          message: `ollama_generate_http_${resp.status}`,
          context: { purpose: options.purpose, model: ENV.ollamaModel, keepAlive: ENV.ollamaKeepAlive },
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
        if (durationMs >= 2500) {
          emitStructuredLog({
            level: 'warn',
            component: 'ollama',
            requestId: options.requestId,
            durationMs,
            message: 'ollama_generate_slow',
            context: { purpose: options.purpose, model: ENV.ollamaModel, keepAlive: ENV.ollamaKeepAlive },
          });
        }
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
        emitStructuredLog({
          level: 'warn',
          component: 'ollama',
          requestId: options.requestId,
          durationMs,
          message: 'ollama_invalid_json_fallback',
          context: { purpose: options.purpose, model: ENV.ollamaModel },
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
      const isTimeout = err instanceof Error && (err.name === 'AbortError' || /abort|timeout/i.test(err.message));
      if (isTimeout) {
        this.timeoutCalls += 1;
      } else {
        this.errorCalls += 1;
      }
      this.fallbackCalls += 1;
      const msg = err instanceof Error ? err.message : String(err);
      this.lastError = msg;
      emitStructuredLog({
        level: 'warn',
        component: 'ollama',
        requestId: options.requestId,
        durationMs,
        message: isTimeout ? 'ollama_timeout_fallback' : 'ollama_network_error_fallback',
        context: {
          purpose: options.purpose,
          model: ENV.ollamaModel,
          keepAlive: ENV.ollamaKeepAlive,
          timeoutMs,
          error: msg,
        },
      });
      return {
        ok: false,
        reason: isTimeout ? 'timeout' : 'network_error',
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
      return { ok: false, reason: 'disabled', error: 'Ollama disabled', durationMs: 0 };
    }

    const granted = await this.acquireSlot();
    if (!granted) {
      this.busyRejectedCalls += 1;
      this.fallbackCalls += 1;
      return {
        ok: false,
        reason: 'busy',
        error: 'Ollama busy; fallback used',
        durationMs: Date.now() - t0,
      };
    }

    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), ENV.ollamaTimeoutMs);

    try {
      const resp = await fetch(`${ENV.ollamaBaseUrl}/api/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: ctrl.signal,
        body: JSON.stringify({
          model: ENV.ollamaModel,
          messages: options.messages,
          stream: false,
          keep_alive: ENV.ollamaKeepAlive,
          options: {
            temperature: options.temperature ?? 0.35,
            num_predict: options.maxTokens ?? 260,
            num_ctx: 2048,
          },
        }),
      });

      const durationMs = Date.now() - t0;
      this.recordDuration(durationMs);

      if (!resp.ok) {
        this.errorCalls += 1;
        this.fallbackCalls += 1;
        this.lastError = `HTTP ${resp.status}`;
        emitStructuredLog({
          level: 'warn',
          component: 'ollama',
          requestId: options.requestId,
          durationMs,
          message: `ollama_chat_http_${resp.status}`,
          context: { purpose: options.purpose, model: ENV.ollamaModel },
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
      return {
        ok: true,
        data: text,
        rawText: text,
        durationMs,
        model: ENV.ollamaModel,
      };
    } catch (err) {
      const durationMs = Date.now() - t0;
      const isTimeout = err instanceof Error && (err.name === 'AbortError' || /abort|timeout/i.test(err.message));
      if (isTimeout) this.timeoutCalls += 1;
      else this.errorCalls += 1;
      this.fallbackCalls += 1;
      const msg = err instanceof Error ? err.message : String(err);
      this.lastError = msg;
      emitStructuredLog({
        level: 'warn',
        component: 'ollama',
        requestId: options.requestId,
        durationMs,
        message: isTimeout ? 'ollama_chat_timeout_fallback' : 'ollama_chat_error_fallback',
        context: { purpose: options.purpose, model: ENV.ollamaModel, error: msg },
      });
      return {
        ok: false,
        reason: isTimeout ? 'timeout' : 'network_error',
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
      keepAlive: ENV.ollamaKeepAlive,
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
      activeIntegrations: [
        {
          feature: 'Normalización y corrección de búsqueda VOD/Series',
          endpoint: '/api/catalog/movies · /api/catalog/series · /api/ai/request-movie',
          purpose: 'Corrige erratas, propone títulos alternativos ES/EN y desambigua película vs serie tras fallar caché exacta.',
        },
        {
          feature: 'Asistente conversacional y lista blanca de acciones',
          endpoint: '/api/ai/voice-assistant',
          purpose: 'Resuelve intención y respuesta natural cuando no hay clave Gemini o como respaldo local instantáneo.',
        },
        {
          feature: 'Diagnóstico y pruebas en vivo en Consola Admin',
          endpoint: '/api/admin/ollama/status · /api/admin/ollama/test',
          purpose: 'Verificación de disponibilidad, latencia real del contenedor Docker y test interactivo.',
        },
      ],
      excludedHotPaths: [
        '/api/hls-proxy/* (manifiestos .m3u8 y reescritura directa)',
        '/api/ts-proxy/* (streaming binario de segmentos .ts/.m4s)',
        '/api/dvb-live/* y FFmpeg transcoder (baja latencia y prioridad CPU/RAM)',
        '/api/providers/live|sub|seg/* (proxies Xtream en tiempo real)',
        'Arranque HTTP del servidor (bind inmediato sin bloquear en Ollama)',
      ],
    };
  }
}

export const ollamaService = new OllamaService();
