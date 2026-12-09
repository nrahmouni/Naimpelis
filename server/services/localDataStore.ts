import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { ENV } from '../config/env.ts';
import { logger } from '../utils/logger.ts';

const writeChains = new Map<string, Promise<void>>();

export function getDataDir(): string {
  return ENV.dataDir;
}

export function resolveDataPath(...segments: string[]): string {
  const baseDir = path.resolve(getDataDir());
  const target = path.resolve(baseDir, ...segments);
  if (target !== baseDir && !target.startsWith(baseDir + path.sep)) {
    throw new Error('Path traversal outside DATA_DIR is forbidden');
  }
  return target;
}

export function ensureDataDirSync(...segments: string[]): string {
  const dir = segments.length > 0 ? resolveDataPath(...segments) : path.resolve(getDataDir());
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true, mode: 0o750 });
  }
  return dir;
}

export async function ensureDataDir(...segments: string[]): Promise<string> {
  const dir = segments.length > 0 ? resolveDataPath(...segments) : path.resolve(getDataDir());
  await fs.promises.mkdir(dir, { recursive: true, mode: 0o750 });
  return dir;
}

export function readJsonFileSync<T>(relativePath: string, fallback: T): T {
  try {
    const fullPath = resolveDataPath(relativePath);
    if (!fs.existsSync(fullPath)) return fallback;
    const raw = fs.readFileSync(fullPath, 'utf8');
    if (!raw.trim()) return fallback;
    return JSON.parse(raw) as T;
  } catch (err) {
    const isCorruptJson = err instanceof SyntaxError;
    if (isCorruptJson) {
      logger.warn(
        { component: 'storage', relativePath, err: err.message },
        'local_data_corrupt_json_sync'
      );
    } else {
      logger.warn(
        { component: 'storage', relativePath, err: err instanceof Error ? err.message : String(err) },
        'local_data_read_sync_failed'
      );
    }
    return fallback;
  }
}

export async function readJsonFile<T>(relativePath: string, fallback: T): Promise<T> {
  try {
    const fullPath = resolveDataPath(relativePath);
    if (!fs.existsSync(fullPath)) return fallback;
    const raw = await fs.promises.readFile(fullPath, 'utf8');
    if (!raw.trim()) return fallback;
    return JSON.parse(raw) as T;
  } catch (err) {
    const isCorruptJson = err instanceof SyntaxError;
    if (isCorruptJson) {
      logger.warn(
        { component: 'storage', relativePath, err: err.message },
        'local_data_corrupt_json'
      );
    } else {
      logger.warn(
        { component: 'storage', relativePath, err: err instanceof Error ? err.message : String(err) },
        'local_data_read_failed'
      );
    }
    return fallback;
  }
}

export function writeJsonFileAtomic(
  relativePath: string,
  value: unknown,
  options?: { mode?: number; pretty?: boolean }
): Promise<void> {
  const fullPath = resolveDataPath(relativePath);
  const mode = options?.mode ?? 0o600;
  const serialized = options?.pretty ? JSON.stringify(value, null, 2) : JSON.stringify(value);

  const prev = writeChains.get(fullPath) ?? Promise.resolve();
  const next = prev
    .catch(() => {})
    .then(async () => {
      try {
        const parentDir = path.dirname(fullPath);
        await fs.promises.mkdir(parentDir, { recursive: true, mode: 0o750 });
        const tmpPath = `${fullPath}.${process.pid}.${crypto.randomBytes(4).toString('hex')}.tmp`;
        await fs.promises.writeFile(tmpPath, serialized, { encoding: 'utf8', mode });
        await fs.promises.rename(tmpPath, fullPath);
      } catch (err) {
        logger.error(
          {
            component: 'storage',
            relativePath,
            err: err instanceof Error ? err.message : String(err),
          },
          'local_data_write_failed'
        );
        throw err;
      }
    })
    .finally(() => {
      if (writeChains.get(fullPath) === next) {
        writeChains.delete(fullPath);
      }
    });

  writeChains.set(fullPath, next);
  return next;
}

export async function deleteDataFile(relativePath: string): Promise<void> {
  try {
    const fullPath = resolveDataPath(relativePath);
    await fs.promises.rm(fullPath, { force: true });
  } catch {
    // ignore missing file
  }
}

export function safeFileKey(raw: string): string {
  return crypto.createHash('sha256').update(String(raw || '')).digest('hex').slice(0, 40);
}
