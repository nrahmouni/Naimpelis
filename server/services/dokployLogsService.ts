import fs from 'fs';
import http from 'http';
import { ENV } from '../config/env.ts';
import { loadRecentStreamInterruptions } from '../db/repositories.ts';
import { observability, redactSensitiveText } from './observabilityService.ts';

export type DokployServiceTag =
  | 'riffantv'
  | 'postgres'
  | 'redis'
  | 'ollama'
  | 'dokploy'
  | 'other';

export interface DockerContainerSummary {
  id: string;
  name: string;
  image: string;
  state: string;
  status: string;
  serviceTag: DokployServiceTag;
}

export interface DokployLogEntry {
  id: string;
  ts: number;
  timestamp: string;
  level: 'error' | 'warn' | 'info';
  source: 'docker' | 'local-app' | 'postgres-cuts';
  service: DokployServiceTag;
  containerName: string;
  message: string;
}

export interface DokployLogsQueryOptions {
  service?: DokployServiceTag | 'all';
  level?: 'all' | 'error' | 'warn';
  q?: string;
  limit?: number;
  containerId?: string;
  socketPathOverride?: string;
}

export interface DokployLogsQueryResponse {
  ok: true;
  ts: number;
  dockerSocketPath: string;
  dockerSocketAvailable: boolean;
  dockerSocketError: string | null;
  setupInstructions: string[];
  containers: DockerContainerSummary[];
  entries: DokployLogEntry[];
  counts: {
    total: number;
    errors: number;
    warnings: number;
  };
}

interface RawDockerContainer {
  Id?: string;
  Names?: string[];
  Image?: string;
  State?: string;
  Status?: string;
}

export function classifyProjectServiceTag(name: string, image: string): DokployServiceTag {
  const hay = `${name} ${image}`.toLowerCase();
  if (hay.includes('postgres') || hay.includes('9yhkmb')) return 'postgres';
  if (hay.includes('redis') || hay.includes('zh9hfm')) return 'redis';
  if (hay.includes('ollama') || hay.includes('gmmovx') || hay.includes('qwen')) return 'ollama';
  if (hay.includes('dokploy') || hay.includes('traefik')) return 'dokploy';
  if (hay.includes('riffantv') || hay.includes('riffan-engine') || hay.includes('riffan')) {
    return 'riffantv';
  }
  return 'other';
}

export function demuxDockerLogPayload(buf: Buffer): string[] {
  if (!buf || buf.length === 0) return [];
  const lines: string[] = [];

  // Docker Engine multiplexed framing: [streamType(1), 0, 0, 0, size(4 BE)] + payload
  let offset = 0;
  let validFrames = 0;
  const framedChunks: string[] = [];

  while (offset + 8 <= buf.length) {
    const streamType = buf[offset];
    const zero1 = buf[offset + 1];
    const zero2 = buf[offset + 2];
    const zero3 = buf[offset + 3];
    const payloadSize = buf.readUInt32BE(offset + 4);
    if (
      (streamType === 1 || streamType === 2 || streamType === 0) &&
      zero1 === 0 &&
      zero2 === 0 &&
      zero3 === 0 &&
      payloadSize > 0 &&
      offset + 8 + payloadSize <= buf.length
    ) {
      const chunk = buf.subarray(offset + 8, offset + 8 + payloadSize).toString('utf8');
      framedChunks.push(chunk);
      validFrames += 1;
      offset += 8 + payloadSize;
    } else {
      break;
    }
  }

  const text = validFrames > 0 && offset === buf.length ? framedChunks.join('') : buf.toString('utf8');
  for (const rawLine of text.split(/\r?\n/)) {
    const clean = rawLine.trim();
    if (clean) lines.push(clean);
  }
  return lines;
}

function inferLogLineLevel(line: string): 'error' | 'warn' | 'info' {
  const lower = line.toLowerCase();
  if (
    lower.includes('error') ||
    lower.includes('fatal') ||
    lower.includes('panic') ||
    lower.includes('exception') ||
    lower.includes('econnrefused') ||
    lower.includes('oom') ||
    lower.includes('err ')
  ) {
    return 'error';
  }
  if (lower.includes('warn') || lower.includes('timeout') || lower.includes('degraded') || lower.includes('retry')) {
    return 'warn';
  }
  return 'info';
}

function parseDockerTimestampedLine(line: string): { ts: number; timestamp: string; message: string } {
  const match = /^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z)\s+(.*)$/.exec(line);
  if (match) {
    const parsedTs = Date.parse(match[1]);
    if (Number.isFinite(parsedTs)) {
      return {
        ts: parsedTs,
        timestamp: new Date(parsedTs).toISOString(),
        message: match[2],
      };
    }
  }
  const now = Date.now();
  return {
    ts: now,
    timestamp: new Date(now).toISOString(),
    message: line,
  };
}

function dockerSocketGet(socketPath: string, endpoint: string, timeoutMs = 3500): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const req = http.request(
      {
        socketPath,
        path: endpoint,
        method: 'GET',
        headers: { Host: 'localhost' },
        timeout: timeoutMs,
      },
      (res) => {
        const chunks: Buffer[] = [];
        let totalBytes = 0;
        const maxBytes = 512 * 1024;
        res.on('data', (chunk: Buffer) => {
          if (totalBytes < maxBytes) {
            chunks.push(chunk);
            totalBytes += chunk.length;
          }
        });
        res.on('end', () => {
          if ((res.statusCode || 500) >= 400) {
            reject(new Error(`Docker API HTTP ${res.statusCode}`));
            return;
          }
          resolve(Buffer.concat(chunks));
        });
      }
    );
    req.on('timeout', () => {
      req.destroy(new Error('Docker socket timeout'));
    });
    req.on('error', reject);
    req.end();
  });
}

function buildDockerSocketSetupInstructions(socketPath: string): string[] {
  return [
    `En Dokploy -> Servicio riffantv-engine -> Mounts (Bind Mount): origen ${socketPath}, destino ${socketPath} (solo lectura :ro).`,
    `Asegura la variable de entorno DOCKER_SOCKET_PATH=${socketPath} y redeploy del servicio.`,
    'Mientras el socket no esté montado, el visor sigue mostrando logs locales de /app/data/logs y cortes registrados en PostgreSQL.',
  ];
}

export async function queryDokployAndContainerLogs(
  opts: DokployLogsQueryOptions = {}
): Promise<DokployLogsQueryResponse> {
  const socketPath = String(
    opts.socketPathOverride || process.env.DOCKER_SOCKET_PATH || ENV.dockerSocketPath || '/var/run/docker.sock'
  ).trim();
  const serviceFilter = opts.service && opts.service !== 'all' ? opts.service : 'all';
  const levelFilter = opts.level === 'error' || opts.level === 'warn' ? opts.level : 'all';
  const searchQuery = String(opts.q || '').trim().toLowerCase();
  const limit = Math.max(10, Math.min(250, Number(opts.limit) || 120));

  let dockerSocketAvailable = false;
  let dockerSocketError: string | null = null;
  const containers: DockerContainerSummary[] = [];
  const entries: DokployLogEntry[] = [];

  try {
    const stat = await fs.promises.stat(socketPath).catch(() => null);
    if (!stat) {
      dockerSocketError = `Socket ${socketPath} no montado en el contenedor`;
    } else {
      const listBuf = await dockerSocketGet(socketPath, '/containers/json?all=1');
      const rawList = JSON.parse(listBuf.toString('utf8')) as RawDockerContainer[];
      dockerSocketAvailable = true;

      for (const c of Array.isArray(rawList) ? rawList : []) {
        const id = String(c.Id || '').slice(0, 12);
        const rawName = (c.Names?.[0] || id || 'container').replace(/^\/+/, '');
        const image = String(c.Image || '');
        if (!id) continue;
        const serviceTag = classifyProjectServiceTag(rawName, image);
        containers.push({
          id,
          name: rawName,
          image,
          state: String(c.State || 'unknown'),
          status: String(c.Status || ''),
          serviceTag,
        });
      }

      const targetContainers = containers
        .filter((c) => {
          if (opts.containerId && c.id !== opts.containerId) return false;
          if (serviceFilter !== 'all' && c.serviceTag !== serviceFilter) return false;
          return c.serviceTag !== 'other' || Boolean(opts.containerId);
        })
        .slice(0, 6);

      const perContainerTail = Math.max(20, Math.min(80, Math.ceil(limit / Math.max(1, targetContainers.length))));
      await Promise.all(
        targetContainers.map(async (c) => {
          try {
            const logBuf = await dockerSocketGet(
              socketPath,
              `/containers/${encodeURIComponent(c.id)}/logs?stdout=1&stderr=1&timestamps=1&tail=${perContainerTail}`
            );
            const rawLines = demuxDockerLogPayload(logBuf);
            rawLines.forEach((rawLine, idx) => {
              const parsed = parseDockerTimestampedLine(rawLine);
              const safeMsg = redactSensitiveText(parsed.message).slice(0, 500);
              const level = inferLogLineLevel(safeMsg);
              entries.push({
                id: `docker_${c.id}_${parsed.ts}_${idx}`,
                ts: parsed.ts,
                timestamp: parsed.timestamp,
                level,
                source: 'docker',
                service: c.serviceTag,
                containerName: c.name,
                message: safeMsg,
              });
            });
          } catch (err) {
            entries.push({
              id: `docker_err_${c.id}_${Date.now()}`,
              ts: Date.now(),
              timestamp: new Date().toISOString(),
              level: 'warn',
              source: 'docker',
              service: c.serviceTag,
              containerName: c.name,
              message: redactSensitiveText(
                `No se pudieron leer logs del contenedor ${c.name}: ${(err as Error)?.message || 'error'}`
              ),
            });
          }
        })
      );
    }
  } catch (err) {
    dockerSocketAvailable = false;
    dockerSocketError = redactSensitiveText((err as Error)?.message || 'Error accediendo al socket Docker');
  }

  // Always merge local observability logs (memory + /app/data/logs)
  const localEvents = await observability
    .queryLogs({
      level: levelFilter === 'error' ? 'error' : levelFilter === 'warn' ? 'warn' : 'all',
      component: 'all',
      limit: 100,
      source: 'memory',
    })
    .catch(() => []);

  for (const ev of localEvents) {
    const mappedService: DokployServiceTag =
      ev.component === 'database'
        ? 'postgres'
        : ev.component === 'redis'
          ? 'redis'
          : ev.component === 'ollama'
            ? 'ollama'
            : 'riffantv';
    entries.push({
      id: `app_${ev.id}`,
      ts: ev.ts,
      timestamp: ev.timestamp,
      level: ev.level,
      source: 'local-app',
      service: mappedService,
      containerName: `riffantv-engine:${ev.component}`,
      message: redactSensitiveText(ev.message).slice(0, 500),
    });
  }

  // Merge recent PostgreSQL stream interruption records when available
  const pgCuts = await loadRecentStreamInterruptions(25).catch(() => null);
  if (pgCuts) {
    for (const cut of pgCuts) {
      entries.push({
        id: `pgcut_${cut.id}`,
        ts: cut.createdAt,
        timestamp: new Date(cut.createdAt).toISOString(),
        level: cut.wasHealthy ? 'warn' : 'error',
        source: 'postgres-cuts',
        service: 'riffantv',
        containerName: 'postgres:stream_interruptions',
        message: redactSensitiveText(
          `Corte de señal [${cut.channelName || cut.channelId || cut.sessionKey}] motivo=${cut.cutReason} stable=${cut.stableDurationMs}ms http=${cut.httpStatus ?? '-'}`
        ),
      });
    }
  }

  const filtered = entries
    .filter((entry) => {
      if (serviceFilter !== 'all' && entry.service !== serviceFilter) return false;
      if (levelFilter === 'error' && entry.level !== 'error') return false;
      if (levelFilter === 'warn' && entry.level !== 'warn' && entry.level !== 'error') return false;
      if (searchQuery) {
        const hay = `${entry.containerName} ${entry.service} ${entry.message}`.toLowerCase();
        if (!hay.includes(searchQuery)) return false;
      }
      return true;
    })
    .sort((a, b) => b.ts - a.ts)
    .slice(0, limit);

  let errors = 0;
  let warnings = 0;
  for (const e of filtered) {
    if (e.level === 'error') errors += 1;
    else if (e.level === 'warn') warnings += 1;
  }

  return {
    ok: true,
    ts: Date.now(),
    dockerSocketPath: socketPath,
    dockerSocketAvailable,
    dockerSocketError,
    setupInstructions: dockerSocketAvailable ? [] : buildDockerSocketSetupInstructions(socketPath),
    containers,
    entries: filtered,
    counts: {
      total: filtered.length,
      errors,
      warnings,
    },
  };
}
