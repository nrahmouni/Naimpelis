/**
 * @module server/services/cineStudioJobQueueService
 * @description Persistent file-backed job queue for CineStudio Pro 3.0 heavy multimedia jobs
 * (Reference Pack generation & external-worker handoff). Provides atomic persistence across
 * browser reloads and container restarts, lease + heartbeat ownership, idempotency, cooperative
 * cross-process cancellation, and strict heavy-job concurrency limits (default = 1) so RiffanTV
 * streaming stays responsive on 4 vCPU / 8 GiB VPS deployments.
 */

import crypto from 'crypto';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { ENV } from '../config/env';
import type { ReferencePackPhaseTimings, ReferencePackProgressDetails } from './cineStudioReferencePackService';

export type CineStudioQueueJobStatus =
  | 'queued'
  | 'running'
  | 'completed'
  | 'incomplete'
  | 'failed'
  | 'cancelled';

export interface PersistedRefPackJobRecord {
  jobId: string;
  projectId: string;
  idempotencyKey: string;
  kind: 'refpack_v3';
  status: CineStudioQueueJobStatus;
  phase: ReferencePackProgressDetails['phase'] | 'queued' | 'done';
  progressPct: number;
  message: string;
  error?: string;
  createdAt: number;
  startedAt?: number;
  updatedAt: number;
  completedAt?: number;
  elapsedMs: number;
  processedUpToMs: number;
  totalDurationMs: number;
  validFramesCount: number;
  provisionalCoveragePct: number;
  failedBlocksCount: number;
  speedX: number | null;
  etaSec: number | null;
  cacheStatus: 'cold' | 'warm' | 'unknown';
  phaseTimingsMs: Partial<ReferencePackPhaseTimings>;
  qualityGatePassed?: boolean;
  qualityGateStatus?: 'ready' | 'incomplete' | 'failed';
  qualityGateReasons?: string[];
  diagnosticZipFileName?: string;
  hasResumableCheckpoint?: boolean;
  cancelRequested?: boolean;
  leaseOwner?: string;
  leaseExpiresAt?: number;
  heartbeatAt?: number;
  attempts?: number;
  maxAttempts?: number;
  payload: Record<string, unknown>;
}

const DEFAULT_LEASE_MS = 45_000;
const WORKER_INSTANCE_ID = `${os.hostname()}-${process.pid}-${crypto.randomBytes(3).toString('hex')}`;

export function getCineStudioQueueDir(overrideRoot?: string): string {
  return path.resolve(overrideRoot || path.join(ENV.dataDir, 'cinestudio-queue'));
}

function getJobFilePath(projectId: string, overrideRoot?: string): string {
  const dir = getCineStudioQueueDir(overrideRoot);
  const safeId = projectId.replace(/[^a-zA-Z0-9_-]/g, '');
  if (!safeId || safeId !== projectId) {
    throw new Error('Invalid CineStudio projectId for job queue');
  }
  const target = path.resolve(dir, `refpack_${safeId}.json`);
  if (!target.startsWith(dir + path.sep)) {
    throw new Error('Queue path traversal blocked');
  }
  return target;
}

async function writeJsonAtomic(filePath: string, data: unknown): Promise<void> {
  await fs.promises.mkdir(path.dirname(filePath), { recursive: true });
  const tmp = `${filePath}.tmp.${process.pid}.${crypto.randomBytes(3).toString('hex')}`;
  await fs.promises.writeFile(tmp, JSON.stringify(data, null, 2), 'utf8');
  await fs.promises.rename(tmp, filePath);
}

const DEFAULT_MAX_JOB_ATTEMPTS = 3;
const STALE_LEASE_LOCK_MS = 15_000;

export function canonicalJsonStringify(value: unknown): string {
  if (value === null || typeof value !== 'object') {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map((item) => (item === undefined ? 'null' : canonicalJsonStringify(item))).join(',')}]`;
  }
  const obj = value as Record<string, unknown>;
  const keys = Object.keys(obj).sort();
  const entries: string[] = [];
  for (const key of keys) {
    const val = obj[key];
    if (val === undefined) continue;
    entries.push(`${JSON.stringify(key)}:${canonicalJsonStringify(val)}`);
  }
  return `{${entries.join(',')}}`;
}

export function computeRefPackIdempotencyKey(
  projectId: string,
  payload: Record<string, unknown>
): string {
  const digest = crypto
    .createHash('sha256')
    .update(canonicalJsonStringify({ projectId, payload }))
    .digest('hex')
    .slice(0, 16);
  return `${projectId}:${digest}`;
}

export function readPersistedRefPackJobSync(
  projectId: string,
  overrideRoot?: string
): PersistedRefPackJobRecord | null {
  try {
    const fp = getJobFilePath(projectId, overrideRoot);
    if (!fs.existsSync(fp)) return null;
    const raw = fs.readFileSync(fp, 'utf8');
    const parsed = JSON.parse(raw) as PersistedRefPackJobRecord;
    if (!parsed || parsed.projectId !== projectId) return null;
    return parsed;
  } catch {
    return null;
  }
}

export async function savePersistedRefPackJob(
  record: PersistedRefPackJobRecord,
  overrideRoot?: string
): Promise<void> {
  const fp = getJobFilePath(record.projectId, overrideRoot);
  await writeJsonAtomic(fp, {
    ...record,
    updatedAt: Date.now(),
  });
}

export async function enqueuePersistedRefPackJob(opts: {
  projectId: string;
  payload: Record<string, unknown>;
  overrideRoot?: string;
}): Promise<{ record: PersistedRefPackJobRecord; deduplicated: boolean }> {
  const idempotencyKey = computeRefPackIdempotencyKey(opts.projectId, opts.payload);
  const existing = readPersistedRefPackJobSync(opts.projectId, opts.overrideRoot);
  const now = Date.now();

  // Idempotent guard: if the exact same job is actively queued or running with a fresh lease, reuse it!
  if (
    existing &&
    existing.idempotencyKey === idempotencyKey &&
    (existing.status === 'queued' || existing.status === 'running') &&
    !existing.cancelRequested &&
    (!existing.leaseExpiresAt || existing.leaseExpiresAt > now)
  ) {
    return { record: existing, deduplicated: true };
  }

  const record: PersistedRefPackJobRecord = {
    jobId: `job_${Date.now().toString(36)}_${crypto.randomBytes(4).toString('hex')}`,
    projectId: opts.projectId,
    idempotencyKey,
    kind: 'refpack_v3',
    status: 'queued',
    phase: 'queued',
    progressPct: 1,
    message: 'Trabajo en cola esperando turno del motor multimedia…',
    createdAt: now,
    updatedAt: now,
    elapsedMs: 0,
    processedUpToMs: 0,
    totalDurationMs: 0,
    validFramesCount: 0,
    provisionalCoveragePct: 0,
    failedBlocksCount: 0,
    speedX: null,
    etaSec: null,
    cacheStatus: 'unknown',
    phaseTimingsMs: {},
    cancelRequested: false,
    attempts: 0,
    maxAttempts: DEFAULT_MAX_JOB_ATTEMPTS,
    payload: opts.payload,
  };

  await savePersistedRefPackJob(record, opts.overrideRoot);
  return { record, deduplicated: false };
}

export async function requestCancelPersistedRefPackJob(
  projectId: string,
  overrideRoot?: string
): Promise<boolean> {
  const existing = readPersistedRefPackJobSync(projectId, overrideRoot);
  if (!existing) return false;
  if (existing.status !== 'queued' && existing.status !== 'running') return false;
  existing.cancelRequested = true;
  if (existing.status === 'queued') {
    existing.status = 'cancelled';
    existing.phase = 'done';
    existing.message = 'Generación de paquete visual cancelada antes de iniciarse.';
    existing.completedAt = Date.now();
  } else {
    existing.message = 'Cancelando extracción y limpiando temporales…';
  }
  existing.updatedAt = Date.now();
  await savePersistedRefPackJob(existing, overrideRoot);
  return true;
}

export async function listQueuedOrStaleRefPackJobs(
  overrideRoot?: string
): Promise<PersistedRefPackJobRecord[]> {
  const dir = getCineStudioQueueDir(overrideRoot);
  if (!fs.existsSync(dir)) return [];
  const entries = await fs.promises.readdir(dir).catch(() => []);
  const out: PersistedRefPackJobRecord[] = [];
  const now = Date.now();

  for (const name of entries) {
    if (!name.startsWith('refpack_') || !name.endsWith('.json')) continue;
    try {
      const parsed = JSON.parse(
        await fs.promises.readFile(path.join(dir, name), 'utf8')
      ) as PersistedRefPackJobRecord;
      if (parsed.cancelRequested) continue;
      const attempts = parsed.attempts ?? 0;
      const maxAttempts = parsed.maxAttempts ?? DEFAULT_MAX_JOB_ATTEMPTS;
      if (attempts >= maxAttempts) continue;
      const isQueued = parsed.status === 'queued';
      const isStaleRunning =
        parsed.status === 'running' &&
        typeof parsed.leaseExpiresAt === 'number' &&
        parsed.leaseExpiresAt < now;
      if (isQueued || isStaleRunning) {
        out.push(parsed);
      }
    } catch {
      // ignore corrupted entry
    }
  }
  out.sort((a, b) => a.createdAt - b.createdAt);
  return out;
}

function getLeaseLockFilePath(projectId: string, overrideRoot?: string): string {
  const dir = getCineStudioQueueDir(overrideRoot);
  const safeId = projectId.replace(/[^a-zA-Z0-9_-]/g, '');
  if (!safeId || safeId !== projectId) {
    throw new Error('Invalid CineStudio projectId for lease lock');
  }
  const target = path.resolve(dir, `.lease_${safeId}.lock`);
  if (!target.startsWith(dir + path.sep)) {
    throw new Error('Queue lock path traversal blocked');
  }
  return target;
}

async function acquireAtomicFileLock(lockPath: string): Promise<boolean> {
  await fs.promises.mkdir(path.dirname(lockPath), { recursive: true });
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const fh = await fs.promises.open(lockPath, 'wx');
      try {
        await fh.writeFile(
          JSON.stringify({ owner: WORKER_INSTANCE_ID, pid: process.pid, acquiredAt: Date.now() }),
          'utf8'
        );
      } finally {
        await fh.close();
      }
      return true;
    } catch (err) {
      const code = (err as NodeJS.ErrnoException).code;
      if (code !== 'EEXIST') return false;
      const st = await fs.promises.stat(lockPath).catch(() => null);
      if (st && Date.now() - st.mtimeMs > STALE_LEASE_LOCK_MS && attempt === 0) {
        await fs.promises.rm(lockPath, { force: true }).catch(() => {});
        continue;
      }
      return false;
    }
  }
  return false;
}

export async function acquireJobLease(
  record: PersistedRefPackJobRecord,
  leaseMs = DEFAULT_LEASE_MS,
  overrideRoot?: string
): Promise<PersistedRefPackJobRecord | null> {
  const lockPath = getLeaseLockFilePath(record.projectId, overrideRoot);
  const locked = await acquireAtomicFileLock(lockPath);
  if (!locked) return null;

  try {
    const now = Date.now();
    const latest = readPersistedRefPackJobSync(record.projectId, overrideRoot) || record;
    if (latest.cancelRequested) return null;

    const isClaimable =
      latest.status === 'queued' ||
      (latest.status === 'running' &&
        (!latest.leaseExpiresAt || latest.leaseExpiresAt < now || latest.leaseOwner === WORKER_INSTANCE_ID));
    if (!isClaimable) return null;

    const maxAttempts = latest.maxAttempts ?? DEFAULT_MAX_JOB_ATTEMPTS;
    const nextAttempts = (latest.attempts ?? 0) + 1;
    if (nextAttempts > maxAttempts) {
      const exhausted: PersistedRefPackJobRecord = {
        ...latest,
        status: 'failed',
        phase: 'done',
        error: `Trabajo detenido tras alcanzar el límite de ${maxAttempts} intentos.`,
        message: `Trabajo fallido tras ${maxAttempts} intentos sin completarse.`,
        completedAt: now,
        updatedAt: now,
        leaseExpiresAt: undefined,
      };
      await savePersistedRefPackJob(exhausted, overrideRoot);
      return null;
    }

    const updated: PersistedRefPackJobRecord = {
      ...latest,
      status: 'running',
      startedAt: latest.startedAt || now,
      updatedAt: now,
      leaseOwner: WORKER_INSTANCE_ID,
      leaseExpiresAt: now + leaseMs,
      heartbeatAt: now,
      attempts: nextAttempts,
      maxAttempts,
    };
    await savePersistedRefPackJob(updated, overrideRoot);
    return updated;
  } finally {
    await fs.promises.rm(lockPath, { force: true }).catch(() => {});
  }
}

export async function renewJobLease(
  projectId: string,
  leaseMs = DEFAULT_LEASE_MS,
  overrideRoot?: string
): Promise<{ cancelled: boolean }> {
  const cur = readPersistedRefPackJobSync(projectId, overrideRoot);
  if (!cur) return { cancelled: true };
  if (cur.cancelRequested) return { cancelled: true };
  const now = Date.now();
  cur.leaseExpiresAt = now + leaseMs;
  cur.heartbeatAt = now;
  cur.updatedAt = now;
  await savePersistedRefPackJob(cur, overrideRoot);
  return { cancelled: false };
}

export async function writeWorkerHeartbeatFile(
  status: 'healthy' | 'busy' | 'stopping',
  activeJobId?: string | null,
  overrideRoot?: string
): Promise<void> {
  const dir = getCineStudioQueueDir(overrideRoot);
  const hbPath = path.join(dir, 'worker_heartbeat.json');
  await writeJsonAtomic(hbPath, {
    workerId: WORKER_INSTANCE_ID,
    status,
    activeJobId: activeJobId || null,
    pid: process.pid,
    updatedAt: Date.now(),
    isoTime: new Date().toISOString(),
  });
}

/**
 * In-process heavy-job semaphore guaranteeing max concurrent heavy CineStudio RefPack jobs
 * defaults to 1 (configurable via CINE_MAX_CONCURRENT_JOBS) so RiffanTV web & streaming
 * remain snappy on shared VPS nodes.
 */
class HeavyJobSemaphore {
  private active = 0;
  private readonly waiters: Array<() => void> = [];

  private getLimit(): number {
    return Math.max(1, Math.min(3, Number(process.env.CINE_MAX_CONCURRENT_JOBS) || 1));
  }

  async acquire(signal?: AbortSignal): Promise<() => void> {
    if (signal?.aborted) {
      throw new Error('Trabajo cancelado en cola.');
    }
    if (this.active < this.getLimit()) {
      this.active += 1;
      return this.makeReleaser();
    }
    await new Promise<void>((resolve, reject) => {
      const onSlot = () => {
        signal?.removeEventListener('abort', onAbort);
        resolve();
      };
      const onAbort = () => {
        const idx = this.waiters.indexOf(onSlot);
        if (idx >= 0) this.waiters.splice(idx, 1);
        reject(new Error('Trabajo cancelado mientras esperaba en cola.'));
      };
      signal?.addEventListener('abort', onAbort, { once: true });
      this.waiters.push(onSlot);
    });
    this.active += 1;
    return this.makeReleaser();
  }

  private makeReleaser(): () => void {
    let released = false;
    return () => {
      if (released) return;
      released = true;
      this.active = Math.max(0, this.active - 1);
      const next = this.waiters.shift();
      if (next) next();
    };
  }
}

export const cineStudioHeavyJobSemaphore = new HeavyJobSemaphore();
