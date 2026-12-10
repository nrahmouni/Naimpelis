import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { ENV } from '../config/env.ts';

export type ObservabilityLevel = 'info' | 'warn' | 'error';

export type ObservabilityComponent =
  | 'stream'
  | 'hls-proxy'
  | 'ffmpeg'
  | 'catalog'
  | 'ollama'
  | 'database'
  | 'redis'
  | 'storage'
  | 'http'
  | 'frontend';

export interface ObservabilityEvent {
  id: string;
  timestamp: string;
  ts: number;
  level: ObservabilityLevel;
  component: ObservabilityComponent;
  requestId?: string;
  durationMs?: number;
  message: string;
  context?: Record<string, unknown>;
}

export interface SubsystemHealthSummary {
  component: ObservabilityComponent;
  label: string;
  status: 'healthy' | 'degraded' | 'error';
  lastEventAt: number | null;
  lastErrorAt: number | null;
  lastErrorMessage: string | null;
  recentErrorCount: number;
  recentWarnCount: number;
  totalErrors: number;
  totalWarnings: number;
  lastLatencyMs: number | null;
  avgLatencyMs: number | null;
}

export interface ObservabilityQueryOptions {
  level?: ObservabilityLevel | 'all';
  component?: ObservabilityComponent | 'all';
  q?: string;
  limit?: number;
  source?: 'memory' | 'disk';
}

export interface LogFilesStats {
  logsDir: string;
  appLogBytes: number;
  errorsLogBytes: number;
  totalLogBytes: number;
  maxAppLogBytes: number;
  maxErrorsLogBytes: number;
}

const ALL_COMPONENTS: ReadonlyArray<{ id: ObservabilityComponent; label: string }> = [
  { id: 'stream', label: 'Streaming / Proveedores' },
  { id: 'hls-proxy', label: 'Proxy HLS / TS' },
  { id: 'ffmpeg', label: 'FFmpeg / DVR' },
  { id: 'catalog', label: 'Catálogo VOD / IPTV' },
  { id: 'ollama', label: 'IA Ollama (qwen2.5:1.5b)' },
  { id: 'database', label: 'PostgreSQL 18' },
  { id: 'redis', label: 'Redis 8 (Caché/Locks)' },
  { id: 'storage', label: 'Disco / Datos (/app/data)' },
  { id: 'http', label: 'API HTTP / Servidor' },
  { id: 'frontend', label: 'Cliente / Reproductor' },
];

const MAX_RING_EVENTS = 600;
const RECENT_WINDOW_MS = 15 * 60 * 1000;
const MAX_APP_LOG_BYTES = 4 * 1024 * 1024;
const MAX_ERR_LOG_BYTES = 2 * 1024 * 1024;

function getLogsDir(): string {
  const base = path.resolve(ENV.dataDir);
  const logsDir = path.resolve(base, 'logs');
  if (logsDir !== base && !logsDir.startsWith(base + path.sep)) {
    throw new Error('Invalid logs dir resolution');
  }
  return logsDir;
}

function extractUrlPassword(rawUrl: string): string {
  if (!rawUrl) return '';
  try {
    return decodeURIComponent(new URL(rawUrl).password || '');
  } catch {
    return '';
  }
}

const extraRuntimeSecretTokens = new Set<string>();

export function registerExtraSecretTokens(tokens: ReadonlyArray<string | undefined | null>): void {
  for (const raw of tokens) {
    const clean = String(raw || '').trim();
    if (clean.length >= 5) {
      extraRuntimeSecretTokens.add(clean);
    }
  }
}

function collectRuntimeSecretTokens(): string[] {
  const candidates = [
    ENV.jwtSecret,
    ENV.adminPassword,
    ENV.belixXtreamPass,
    ENV.urbanVpnApiPass,
    ENV.spainProxyUrl,
    extractUrlPassword(ENV.spainProxyUrl),
    ENV.streamEgressProxyUrl,
    extractUrlPassword(ENV.streamEgressProxyUrl),
    ENV.githubToken,
    ENV.spotifyClientSecret,
    ENV.vapidPrivateKey,
    ENV.googleClientSecret,
    ENV.redisPassword,
    extractUrlPassword(ENV.redisUrl),
    process.env.DATABASE_URL || '',
    extractUrlPassword(process.env.DATABASE_URL || ''),
    process.env.PGPASSWORD || '',
    process.env.SQL_PASSWORD || '',
    process.env.REDIS_URL || '',
    process.env.REDIS_PASSWORD || '',
    process.env.STREAM_EGRESS_PROXY_URL || '',
    process.env.GITHUB_TOKEN || '',
    process.env.GOOGLE_CLIENT_SECRET || '',
    process.env.GEMINI_API_KEY || '',
    process.env.ADMIN_PASSCODE || '',
    process.env.ADMIN_SESSION_SECRET || '',
    process.env.INTERNAL_METRICS_TOKEN || '',
    process.env.UPSTASH_REDIS_REST_TOKEN || '',
    ...extraRuntimeSecretTokens,
  ];
  return Array.from(
    new Set(
      candidates
        .map((v) => String(v || '').trim())
        .filter((v) => v.length >= 5)
    )
  );
}

export function redactSensitiveText(input: unknown): string {
  if (typeof input !== 'string') return '';
  let out = input
    .replace(
      /((?:postgres(?:ql)?|rediss?|socks5h?|https?):\/\/[^:@\s/]+:)([^@\s/]+)(@)/gi,
      '$1[REDACTED]$3'
    )
    .replace(
      /\b((?:DATABASE_URL|PGPASSWORD|SQL_PASSWORD|REDIS_URL|REDIS_PASSWORD|GOOGLE_CLIENT_SECRET|JWT_SECRET|ADMIN_PASSWORD|STREAM_EGRESS_PROXY_URL|RIFFAN_SPAIN_PROXY_URL|GITHUB_TOKEN)\s*=\s*)[^\s,;]+/gi,
      '$1[REDACTED]'
    )
    .replace(/\bgh[pousr]_[A-Za-z0-9_]{20,}\b/g, '[REDACTED_TOKEN]')
    .replace(
      /([?&](?:pass|password|pwd|access_token|refresh_token|client_secret|token|api_key|apikey|key|secret|jwt|session)=)[^&\s]+/gi,
      '$1[REDACTED]'
    )
    .replace(
      /(https?:\/\/[^/\s]+\/(?:live|movie|series|timeshift)\/)([^/\s]+)\/([^/\s]+)(\/)/gi,
      '$1[REDACTED]/[REDACTED]$4'
    )
    .replace(/(Authorization:\s*Bearer\s+)[^\s,;]+/gi, '$1[REDACTED]')
    .replace(/(\bBearer\s+)[A-Za-z0-9._~+/-]{8,}=*/gi, '$1[REDACTED]')
    .replace(/((?:Cookie|Set-Cookie):\s*)[^\r\n]+/gi, '$1[REDACTED]')
    .replace(/\bGOCSPX-[A-Za-z0-9_-]{10,}\b/g, '[REDACTED_SECRET]')
    .replace(/\bAIza[0-9A-Za-z_-]{20,}\b/g, '[REDACTED_KEY]')
    .replace(/\bsk-[A-Za-z0-9_-]{16,}\b/g, '[REDACTED_KEY]')
    .replace(/\beyJ[A-Za-z0-9_-]{12,}\.[A-Za-z0-9_-]{12,}\.[A-Za-z0-9_-]{8,}\b/g, '[REDACTED_JWT]')
    .replace(/\b([a-zA-Z0-9._%+-]{2})[a-zA-Z0-9._%+-]*@([a-zA-Z0-9.-]+\.[a-zA-Z]{2,})/g, '$1***@$2');

  for (const secret of collectRuntimeSecretTokens()) {
    if (out.includes(secret)) {
      out = out.split(secret).join('[REDACTED]');
    }
  }
  return out;
}

const SENSITIVE_KEY_PATTERN =
  /^(?:password|pass|pwd|secret|token|jwt|jwtSecret|adminPassword|accessToken|refreshToken|clientSecret|googleClientSecret|databaseUrl|pgPassword|redisUrl|redisPassword|authorization|cookie|setCookie|apiKey|apikey|pin|pinCode|tvAuthToken|vapidPrivateKey)$/i;

export function sanitizeContextValue(value: unknown, depth = 0): unknown {
  if (value === null || value === undefined) return value;
  if (typeof value === 'string') return redactSensitiveText(value).slice(0, 800);
  if (typeof value === 'number' || typeof value === 'boolean') return value;
  if (value instanceof Error) {
    return {
      name: value.name,
      message: redactSensitiveText(value.message).slice(0, 500),
    };
  }
  if (depth >= 3) return '[truncated]';
  if (Array.isArray(value)) {
    return value.slice(0, 12).map((item) => sanitizeContextValue(item, depth + 1));
  }
  if (typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>).slice(0, 24)) {
      if (SENSITIVE_KEY_PATTERN.test(k)) {
        out[k] = '[REDACTED]';
      } else {
        out[k] = sanitizeContextValue(v, depth + 1);
      }
    }
    return out;
  }
  return String(value).slice(0, 200);
}

export function sanitizeContextRecord(
  context?: Record<string, unknown>
): Record<string, unknown> | undefined {
  if (!context) return undefined;
  const sanitized = sanitizeContextValue(context, 0);
  if (sanitized && typeof sanitized === 'object' && !Array.isArray(sanitized)) {
    const rec = sanitized as Record<string, unknown>;
    return Object.keys(rec).length > 0 ? rec : undefined;
  }
  return undefined;
}

interface InternalSubsystemState {
  component: ObservabilityComponent;
  label: string;
  lastEventAt: number | null;
  lastErrorAt: number | null;
  lastErrorMessage: string | null;
  totalErrors: number;
  totalWarnings: number;
  lastLatencyMs: number | null;
  latencySamples: number[];
  recentEventTimestamps: Array<{ ts: number; level: ObservabilityLevel }>;
}

class ObservabilityService {
  private readonly ringBuffer: ObservabilityEvent[] = [];
  private readonly subsystems = new Map<ObservabilityComponent, InternalSubsystemState>();
  private writeQueue: Promise<void> = Promise.resolve();
  private diskWritesDisabled = false;

  constructor() {
    for (const item of ALL_COMPONENTS) {
      this.subsystems.set(item.id, {
        component: item.id,
        label: item.label,
        lastEventAt: null,
        lastErrorAt: null,
        lastErrorMessage: null,
        totalErrors: 0,
        totalWarnings: 0,
        lastLatencyMs: null,
        latencySamples: [],
        recentEventTimestamps: [],
      });
    }
    this.hydrateFromDiskSync();
  }

  private hydrateFromDiskSync(): void {
    if (process.env.NODE_ENV === 'test' || process.env.VITEST) return;
    try {
      const appLogPath = path.join(getLogsDir(), 'app.log');
      if (!fs.existsSync(appLogPath)) return;
      const st = fs.statSync(appLogPath);
      const readBytes = Math.min(st.size, 256 * 1024);
      if (readBytes <= 0) return;
      const fd = fs.openSync(appLogPath, 'r');
      try {
        const buf = Buffer.alloc(readBytes);
        fs.readSync(fd, buf, 0, readBytes, st.size - readBytes);
        const lines = buf.toString('utf8').split('\n').filter((l) => l.trim().startsWith('{'));
        const now = Date.now();
        const cutoff = now - RECENT_WINDOW_MS;
        const parsed: ObservabilityEvent[] = [];
        for (let i = lines.length - 1; i >= 0 && parsed.length < 150; i--) {
          try {
            const obj = JSON.parse(lines[i]) as ObservabilityEvent;
            if (obj && typeof obj.message === 'string' && typeof obj.ts === 'number') {
              parsed.push(obj);
            }
          } catch {
            // skip partial tail line
          }
        }
        // parsed is newest-first; apply oldest-first to subsystem state so lastEventAt/lastErrorMessage settle on newest
        for (let i = parsed.length - 1; i >= 0; i--) {
          const ev = parsed[i];
          const sub = this.subsystems.get(ev.component);
          if (!sub) continue;
          sub.lastEventAt = Math.max(sub.lastEventAt ?? 0, ev.ts);
          if (ev.ts >= cutoff) {
            sub.recentEventTimestamps.push({ ts: ev.ts, level: ev.level });
          }
          if (ev.level === 'error') {
            sub.totalErrors += 1;
            sub.lastErrorAt = ev.ts;
            sub.lastErrorMessage = ev.message;
          } else if (ev.level === 'warn') {
            sub.totalWarnings += 1;
            if (!sub.lastErrorAt || ev.ts - sub.lastErrorAt > 300_000) {
              sub.lastErrorAt = ev.ts;
              sub.lastErrorMessage = ev.message;
            }
          }
          if (typeof ev.durationMs === 'number' && Number.isFinite(ev.durationMs)) {
            sub.lastLatencyMs = ev.durationMs;
            sub.latencySamples.push(ev.durationMs);
            if (sub.latencySamples.length > 40) {
              sub.latencySamples.shift();
            }
          }
        }
        this.ringBuffer.push(...parsed.slice(0, MAX_RING_EVENTS));
      } finally {
        fs.closeSync(fd);
      }
    } catch {
      // keep clean empty buffer on first boot or permission restrictions
    }
  }

  record(input: {
    level: ObservabilityLevel;
    component: ObservabilityComponent;
    message: string;
    requestId?: string;
    durationMs?: number;
    context?: Record<string, unknown>;
    skipDisk?: boolean;
  }): ObservabilityEvent {
    const now = Date.now();
    const cleanDuration =
      typeof input.durationMs === 'number' && Number.isFinite(input.durationMs)
        ? Math.max(0, Math.round(input.durationMs))
        : undefined;
    const cleanRequestId = input.requestId
      ? redactSensitiveText(input.requestId).slice(0, 64)
      : undefined;

    const event: ObservabilityEvent = {
      id: `obs-${now}-${crypto.randomBytes(3).toString('hex')}`,
      timestamp: new Date(now).toISOString(),
      ts: now,
      level: input.level,
      component: input.component,
      ...(cleanRequestId ? { requestId: cleanRequestId } : {}),
      ...(cleanDuration !== undefined ? { durationMs: cleanDuration } : {}),
      message: redactSensitiveText(input.message).slice(0, 500),
      ...(input.context ? { context: sanitizeContextRecord(input.context) } : {}),
    };

    this.ringBuffer.unshift(event);
    if (this.ringBuffer.length > MAX_RING_EVENTS) {
      this.ringBuffer.pop();
    }

    const sub = this.subsystems.get(input.component);
    if (sub) {
      sub.lastEventAt = now;
      sub.recentEventTimestamps.push({ ts: now, level: input.level });
      if (sub.recentEventTimestamps.length > 200) {
        sub.recentEventTimestamps.shift();
      }
      if (input.level === 'error') {
        sub.totalErrors += 1;
        sub.lastErrorAt = now;
        sub.lastErrorMessage = event.message;
      } else if (input.level === 'warn') {
        sub.totalWarnings += 1;
        if (!sub.lastErrorMessage || !sub.lastErrorAt || now - sub.lastErrorAt > 300_000) {
          sub.lastErrorAt = now;
          sub.lastErrorMessage = event.message;
        }
      }
      if (cleanDuration !== undefined) {
        sub.lastLatencyMs = cleanDuration;
        sub.latencySamples.push(cleanDuration);
        if (sub.latencySamples.length > 40) {
          sub.latencySamples.shift();
        }
      }
    }

    if (!input.skipDisk && process.env.NODE_ENV !== 'test' && !process.env.VITEST) {
      this.enqueueDiskAppend(event);
    }

    return event;
  }

  recordLatency(
    component: ObservabilityComponent,
    durationMs: number,
    meta?: { slowThresholdMs?: number; message?: string; requestId?: string; context?: Record<string, unknown> }
  ): void {
    const cleanMs = Math.max(0, Math.round(durationMs));
    const sub = this.subsystems.get(component);
    if (sub) {
      sub.lastLatencyMs = cleanMs;
      sub.latencySamples.push(cleanMs);
      if (sub.latencySamples.length > 40) {
        sub.latencySamples.shift();
      }
    }
    if (meta?.slowThresholdMs && cleanMs >= meta.slowThresholdMs) {
      this.record({
        level: 'warn',
        component,
        durationMs: cleanMs,
        requestId: meta.requestId,
        message: meta.message || `Latencia alta detectada en ${component} (${cleanMs} ms)`,
        context: meta.context,
      });
    }
  }

  private enqueueDiskAppend(event: ObservabilityEvent): void {
    if (this.diskWritesDisabled) return;
    const line = JSON.stringify(event) + '\n';
    const isErrOrWarn = event.level === 'error' || event.level === 'warn';
    this.writeQueue = this.writeQueue
      .catch(() => {})
      .then(async () => {
        try {
          const logsDir = getLogsDir();
          await fs.promises.mkdir(logsDir, { recursive: true, mode: 0o750 });
          const appLogPath = path.join(logsDir, 'app.log');
          await this.appendWithRotation(appLogPath, line, MAX_APP_LOG_BYTES);
          if (isErrOrWarn) {
            const errLogPath = path.join(logsDir, 'errors.log');
            await this.appendWithRotation(errLogPath, line, MAX_ERR_LOG_BYTES);
          }
        } catch {
          // Do not recurse into logger if disk fails; keep service healthy in memory
        }
      });
  }

  private async appendWithRotation(filePath: string, line: string, maxBytes: number): Promise<void> {
    try {
      const st = await fs.promises.stat(filePath);
      if (st.size + Buffer.byteLength(line, 'utf8') > maxBytes) {
        const rotatedPath = `${filePath}.1`;
        await fs.promises.rm(rotatedPath, { force: true }).catch(() => {});
        await fs.promises.rename(filePath, rotatedPath).catch(() => {});
      }
    } catch {
      // file does not exist yet
    }
    await fs.promises.appendFile(filePath, line, { encoding: 'utf8', mode: 0o600 });
  }

  getSubsystemSummaries(): SubsystemHealthSummary[] {
    const now = Date.now();
    const cutoff = now - RECENT_WINDOW_MS;
    const summaries: SubsystemHealthSummary[] = [];

    for (const item of ALL_COMPONENTS) {
      const sub = this.subsystems.get(item.id);
      if (!sub) continue;
      let recentErrors = 0;
      let recentWarns = 0;
      for (const rec of sub.recentEventTimestamps) {
        if (rec.ts >= cutoff) {
          if (rec.level === 'error') recentErrors += 1;
          else if (rec.level === 'warn') recentWarns += 1;
        }
      }
      const status: 'healthy' | 'degraded' | 'error' =
        recentErrors >= 3 || (sub.lastErrorAt && now - sub.lastErrorAt < 120_000 && recentErrors >= 1)
          ? 'error'
          : recentErrors >= 1 || recentWarns >= 3
            ? 'degraded'
            : 'healthy';

      const avgLatencyMs =
        sub.latencySamples.length > 0
          ? Math.round(sub.latencySamples.reduce((a, b) => a + b, 0) / sub.latencySamples.length)
          : null;

      summaries.push({
        component: sub.component,
        label: sub.label,
        status,
        lastEventAt: sub.lastEventAt,
        lastErrorAt: sub.lastErrorAt,
        lastErrorMessage: sub.lastErrorMessage,
        recentErrorCount: recentErrors,
        recentWarnCount: recentWarns,
        totalErrors: sub.totalErrors,
        totalWarnings: sub.totalWarnings,
        lastLatencyMs: sub.lastLatencyMs,
        avgLatencyMs,
      });
    }

    return summaries;
  }

  getRecentEvents(limit = 80): ObservabilityEvent[] {
    const cap = Math.max(1, Math.min(MAX_RING_EVENTS, limit));
    return this.ringBuffer.slice(0, cap);
  }

  async queryLogs(options: ObservabilityQueryOptions = {}): Promise<ObservabilityEvent[]> {
    const limit = Math.max(1, Math.min(300, options.limit ?? 120));
    const levelFilter = options.level && options.level !== 'all' ? options.level : null;
    const compFilter = options.component && options.component !== 'all' ? options.component : null;
    const q = (options.q || '').trim().toLowerCase();

    let sourceEvents: ObservabilityEvent[] = [];
    if (options.source === 'disk') {
      sourceEvents = await this.readDiskTail(350);
    } else {
      sourceEvents = this.ringBuffer;
      if (sourceEvents.length === 0) {
        sourceEvents = await this.readDiskTail(200);
      }
    }

    const filtered: ObservabilityEvent[] = [];
    for (const ev of sourceEvents) {
      if (levelFilter && ev.level !== levelFilter) continue;
      if (compFilter && ev.component !== compFilter) continue;
      if (q) {
        const hay = `${ev.message} ${ev.component} ${ev.requestId || ''} ${ev.context ? JSON.stringify(ev.context) : ''}`.toLowerCase();
        if (!hay.includes(q)) continue;
      }
      filtered.push(ev);
      if (filtered.length >= limit) break;
    }
    return filtered;
  }

  private async readDiskTail(maxLines: number): Promise<ObservabilityEvent[]> {
    try {
      const appLogPath = path.join(getLogsDir(), 'app.log');
      if (!fs.existsSync(appLogPath)) return [];
      const st = await fs.promises.stat(appLogPath);
      const readBytes = Math.min(st.size, 256 * 1024);
      if (readBytes <= 0) return [];
      const fh = await fs.promises.open(appLogPath, 'r');
      try {
        const buf = Buffer.alloc(readBytes);
        await fh.read(buf, 0, readBytes, st.size - readBytes);
        const lines = buf.toString('utf8').split('\n').filter((l) => l.trim().startsWith('{'));
        const parsed: ObservabilityEvent[] = [];
        for (let i = lines.length - 1; i >= 0 && parsed.length < maxLines; i--) {
          try {
            const obj = JSON.parse(lines[i]) as ObservabilityEvent;
            if (obj && typeof obj.message === 'string' && typeof obj.ts === 'number') {
              parsed.push(obj);
            }
          } catch {
            // ignore partial line at tail boundary
          }
        }
        return parsed;
      } finally {
        await fh.close();
      }
    } catch {
      return [];
    }
  }

  async getLogFilesStats(): Promise<LogFilesStats> {
    const logsDir = getLogsDir();
    const statSize = async (name: string): Promise<number> => {
      try {
        const st = await fs.promises.stat(path.join(logsDir, name));
        return st.size;
      } catch {
        return 0;
      }
    };
    const [appLogBytes, appRotBytes, errorsLogBytes, errRotBytes] = await Promise.all([
      statSize('app.log'),
      statSize('app.log.1'),
      statSize('errors.log'),
      statSize('errors.log.1'),
    ]);
    return {
      logsDir,
      appLogBytes: appLogBytes + appRotBytes,
      errorsLogBytes: errorsLogBytes + errRotBytes,
      totalLogBytes: appLogBytes + appRotBytes + errorsLogBytes + errRotBytes,
      maxAppLogBytes: MAX_APP_LOG_BYTES * 2,
      maxErrorsLogBytes: MAX_ERR_LOG_BYTES * 2,
    };
  }

  async clearLogs(actor = 'admin'): Promise<{ clearedFiles: string[] }> {
    const clearedFiles: string[] = [];
    this.ringBuffer.length = 0;
    await this.writeQueue.catch(() => {});

    const logsDir = getLogsDir();
    const candidates = ['app.log', 'app.log.1', 'errors.log', 'errors.log.1'];
    for (const file of candidates) {
      const fullPath = path.join(logsDir, file);
      try {
        if (fs.existsSync(fullPath)) {
          await fs.promises.rm(fullPath, { force: true });
          clearedFiles.push(file);
        }
      } catch {
        // ignore missing or locked
      }
    }

    for (const sub of this.subsystems.values()) {
      sub.recentEventTimestamps.length = 0;
      sub.lastErrorAt = null;
      sub.lastErrorMessage = null;
    }

    this.record({
      level: 'info',
      component: 'storage',
      message: `Logs rotados y limpiados por ${actor}`,
      context: { clearedFiles },
    });

    return { clearedFiles };
  }
}

export const observability = new ObservabilityService();
