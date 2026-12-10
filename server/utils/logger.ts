import pino from 'pino';
import {
  observability,
  redactSensitiveText,
  sanitizeContextValue,
  type ObservabilityComponent,
  type ObservabilityLevel,
} from '../services/observabilityService.ts';

export function maskSensitiveText(val: unknown): unknown {
  if (typeof val !== 'string') return val;
  return redactSensitiveText(val);
}

function sanitizeRecord(obj: Record<string, unknown>, depth = 0): Record<string, unknown> {
  const clean = sanitizeContextValue(obj, depth);
  if (clean && typeof clean === 'object' && !Array.isArray(clean)) {
    return clean as Record<string, unknown>;
  }
  return {};
}

function inferObservabilityComponent(message: string, meta?: Record<string, unknown>): ObservabilityComponent {
  const explicit = typeof meta?.component === 'string' ? meta.component : '';
  if (
    explicit === 'stream' ||
    explicit === 'hls-proxy' ||
    explicit === 'ffmpeg' ||
    explicit === 'catalog' ||
    explicit === 'ollama' ||
    explicit === 'database' ||
    explicit === 'redis' ||
    explicit === 'storage' ||
    explicit === 'http' ||
    explicit === 'frontend'
  ) {
    return explicit;
  }
  const m = message.toLowerCase();
  if (m.includes('hls_proxy')) return 'hls-proxy';
  if (m.includes('ts_proxy') || m.includes('provider_') || m.includes('stream_') || m.includes('iptv')) return 'stream';
  if (m.includes('dvb') || m.includes('ffmpeg')) return 'ffmpeg';
  if (m.includes('catalog')) return 'catalog';
  if (m.includes('ollama')) return 'ollama';
  if (m.includes('redis')) return 'redis';
  if (m.includes('postgres') || m.includes('pg_') || m.includes('database')) return 'database';
  if (m.includes('local_data') || m.includes('disk') || m.includes('storage')) return 'storage';
  if (m.includes('client_runtime')) return 'frontend';
  return 'http';
}

function forwardPinoToObservability(level: ObservabilityLevel, args: unknown[]): void {
  let meta: Record<string, unknown> | undefined;
  let message = '';

  for (const arg of args) {
    if (typeof arg === 'string') {
      message = message ? `${message} ${arg}` : arg;
    } else if (arg instanceof Error) {
      message = message ? `${message}: ${arg.message}` : arg.message;
      meta = { ...(meta || {}), errorName: arg.name, errorMessage: arg.message };
    } else if (arg && typeof arg === 'object' && !Array.isArray(arg)) {
      meta = { ...(meta || {}), ...(arg as Record<string, unknown>) };
    }
  }

  if (!message && meta && typeof meta.msg === 'string') {
    message = meta.msg;
  }
  if (!message) message = `${level}_event`;

  // Only persist warn/error or key operational info milestones automatically; explicit component calls go through emitLog
  if (level === 'warn' || level === 'error') {
    const reqId = typeof meta?.reqId === 'string'
      ? meta.reqId
      : typeof meta?.requestId === 'string'
        ? meta.requestId
        : undefined;
    const durationMs =
      typeof meta?.elapsedMs === 'number'
        ? meta.elapsedMs
        : typeof meta?.durationMs === 'number'
          ? meta.durationMs
          : undefined;
    observability.record({
      level,
      component: inferObservabilityComponent(message, meta),
      requestId: reqId,
      durationMs,
      message,
      context: meta,
    });
  }
}

export const logger = pino({
  level: process.env.LOG_LEVEL || 'info',
  redact: {
    paths: [
      'req.headers.authorization',
      'req.headers.cookie',
      'req.headers["x-api-key"]',
      'req.headers["x-internal-token"]',
      '*.pin',
      '*.pinCode',
      '*.tvAuthToken',
      '*.password',
      '*.pass',
      '*.pwd',
      '*.token',
      '*.accessToken',
      '*.refreshToken',
      '*.clientSecret',
      '*.googleClientSecret',
      '*.databaseUrl',
      '*.DATABASE_URL',
      '*.pgPassword',
      '*.PGPASSWORD',
      '*.redisUrl',
      '*.REDIS_URL',
      '*.redisPassword',
      '*.REDIS_PASSWORD',
      '*.secret',
      '*.jwtSecret',
      '*.adminPassword',
      '*.cookie',
      '*.setCookie',
      '*.email',
    ],
    censor: '[REDACTED]',
  },
  hooks: {
    logMethod(args, method, levelNum) {
      const sanitized = args.map((arg) => {
        if (typeof arg === 'string') return maskSensitiveText(arg);
        if (arg instanceof Error) {
          return { name: arg.name, message: redactSensitiveText(arg.message) };
        }
        if (arg && typeof arg === 'object' && !Array.isArray(arg)) {
          return sanitizeRecord(arg as Record<string, unknown>);
        }
        return arg;
      });
      if (levelNum >= 50) {
        forwardPinoToObservability('error', sanitized);
      } else if (levelNum >= 40) {
        forwardPinoToObservability('warn', sanitized);
      }
      return method.apply(this, sanitized as Parameters<typeof method>);
    },
  },
  base: {
    service: 'riffantv-engine',
  },
});

export function emitStructuredLog(input: {
  level: ObservabilityLevel;
  component: ObservabilityComponent;
  message: string;
  requestId?: string;
  durationMs?: number;
  context?: Record<string, unknown>;
}): void {
  const event = observability.record(input);
  const payload: Record<string, unknown> = {
    component: event.component,
    ...(event.requestId ? { requestId: event.requestId } : {}),
    ...(event.durationMs !== undefined ? { durationMs: event.durationMs } : {}),
    ...(event.context || {}),
  };
  // Use pino directly with skip-duplicate safeguard (for warn/error pino logs without calling observability twice? Notice hook runs on logger.warn!)
  // To emit to stdout cleanly for info without triggering double write, pino level 30 skips forwardPinoToObservability.
  if (input.level === 'info') {
    logger.info(payload, event.message);
  } else {
    const outStream = input.level === 'error' ? process.stderr : process.stdout;
    outStream.write(
      JSON.stringify({
        level: input.level === 'error' ? 50 : 40,
        time: event.ts,
        service: 'riffantv-engine',
        component: event.component,
        ...(event.requestId ? { requestId: event.requestId } : {}),
        ...(event.durationMs !== undefined ? { durationMs: event.durationMs } : {}),
        msg: event.message,
        ...(event.context || {}),
      }) + '\n'
    );
  }
}
