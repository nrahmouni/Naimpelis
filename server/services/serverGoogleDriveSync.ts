import crypto from 'crypto';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { ENV } from '../config/env.ts';
import { logger } from '../utils/logger.ts';
import { getAllowedCreatorStudioEmail } from './creatorStudioAuth.ts';
import {
  isDistributedStoreEnabled,
  loadDistributedKey,
  saveDistributedKey,
} from './distributedStore.ts';

export type ServerDriveFolderKind = 'goals' | 'match_recaps' | 'movie_recaps';
export type ServerDriveSyncMode = 'permanent_refresh_token' | 'live_session' | 'queued_offline';

export interface EnqueueServerDriveUploadInput {
  riffanRefId: string;
  filePath: string;
  fileName: string;
  title: string;
  folderKind: ServerDriveFolderKind;
  subfolderName?: string;
  mimeType?: string;
  appProperties?: Record<string, string>;
}

export interface ServerDriveOutboxItem {
  id: string;
  riffanRefId: string;
  filePath: string;
  fileName: string;
  title: string;
  mimeType: string;
  folderKind: ServerDriveFolderKind;
  subfolderName?: string;
  appProperties?: Record<string, string>;
  queuedAt: number;
  attempts: number;
  lastAttemptAt?: number;
  nextRetryAt?: number;
  lastError?: string;
}

export interface SyncedDriveRefEntry {
  riffanRefId: string;
  driveFileId: string;
  fileName: string;
  webViewLink?: string;
  folderKind: ServerDriveFolderKind;
  uploadedAt: number;
}

export interface ServerDriveSyncStatus {
  mode: ServerDriveSyncMode;
  ownerEmail: string;
  permanentConfigured: boolean;
  permanentError: string | null;
  liveSessionActive: boolean;
  liveSessionExpiresAt: number | null;
  pendingOutboxCount: number;
  uploadedCount: number;
  lastUploadAt: number | null;
  lastUploadTitle: string | null;
  lastError: string | null;
  pendingItems: Array<{
    id: string;
    title: string;
    fileName: string;
    folderKind: ServerDriveFolderKind;
    queuedAt: number;
    attempts: number;
    lastError?: string;
  }>;
}

interface CachedFolderTree {
  rootId: string;
  goalsId: string;
  matchRecapsId: string;
  movieRecapsId: string;
  subfolders: Map<string, string>;
}

interface LiveOwnerDriveSession {
  accessToken: string;
  email: string;
  syncedAt: number;
  expiresAt: number;
}

const STORAGE_DIR = process.env.DRIVE_SYNC_STORAGE_DIR
  ? path.resolve(process.env.DRIVE_SYNC_STORAGE_DIR)
  : path.join(os.tmpdir(), 'riffantv-drive-sync');
const OUTBOX_FILE = path.resolve(STORAGE_DIR, 'outbox.json');
const SYNCED_REFS_FILE = path.resolve(STORAGE_DIR, 'synced-refs.json');

const REDIS_OUTBOX_KEY = 'drive_sync_outbox_v1';
const REDIS_SYNCED_REFS_KEY = 'drive_sync_synced_refs_v1';
const MAX_OUTBOX_ITEMS = 120;
const MAX_SYNCED_REFS = 400;
const MAX_UPLOAD_ATTEMPTS = 8;
const CHUNK_SIZE_BYTES = 8 * 1024 * 1024; // 8 MiB (256 KiB aligned for Drive API)
const WORKER_INTERVAL_MS = 45_000;

let storageReadyPromise: Promise<void> | null = null;
let outboxQueue: ServerDriveOutboxItem[] = [];
let syncedRefs = new Map<string, SyncedDriveRefEntry>();
let liveOwnerSession: LiveOwnerDriveSession | null = null;

let cachedPermanentAccessToken: { token: string; expiresAt: number } | null = null;
let permanentAuthError: string | null = null;
let folderTreeCache: CachedFolderTree | null = null;

let lastUploadAt: number | null = null;
let lastUploadTitle: string | null = null;
let lastSyncError: string | null = null;

let flushInFlight: Promise<{
  flushed: number;
  skippedMissing: number;
  failed: number;
  pendingCount: number;
  mode: ServerDriveSyncMode;
}> | null = null;
let workerTimer: ReturnType<typeof setInterval> | null = null;
let persistSeq = Promise.resolve();

function getDriveEnvConfig() {
  const clientId = String(process.env.GOOGLE_DRIVE_CLIENT_ID || ENV.googleDriveClientId || '').trim();
  const clientSecret = String(
    process.env.GOOGLE_DRIVE_CLIENT_SECRET || ENV.googleDriveClientSecret || ''
  ).trim();
  const refreshToken = String(
    process.env.GOOGLE_DRIVE_REFRESH_TOKEN || ENV.googleDriveRefreshToken || ''
  ).trim();
  const rootFolderId = String(
    process.env.GOOGLE_DRIVE_ROOT_FOLDER_ID || ENV.googleDriveRootFolderId || ''
  ).trim();
  return { clientId, clientSecret, refreshToken, rootFolderId };
}

export function hasPermanentDriveRefreshConfig(): boolean {
  const cfg = getDriveEnvConfig();
  return Boolean(cfg.clientId && cfg.clientSecret && cfg.refreshToken);
}

function escapeDriveQueryValue(val: string): string {
  return String(val || '').replace(/\\/g, '\\\\').replace(/'/g, "\\'");
}

function normalizeFileName(name: string, fallback = 'riffantv_video.mp4'): string {
  const cleaned = String(name || '')
    .replace(/[/\\:*?"<>|\r\n]+/g, '_')
    .trim()
    .slice(0, 120);
  return cleaned || fallback;
}

function normalizeRefId(raw: string): string {
  return String(raw || '')
    .trim()
    .replace(/[^\w:.-]/g, '_')
    .slice(0, 120);
}

async function ensureStorageReady(): Promise<void> {
  if (!storageReadyPromise) {
    storageReadyPromise = (async () => {
      await fs.promises.mkdir(STORAGE_DIR, { recursive: true });

      let loadedOutbox: ServerDriveOutboxItem[] | null = null;
      let loadedRefs: SyncedDriveRefEntry[] | null = null;

      if (fs.existsSync(OUTBOX_FILE)) {
        try {
          const raw = JSON.parse(await fs.promises.readFile(OUTBOX_FILE, 'utf8'));
          if (Array.isArray(raw)) loadedOutbox = raw as ServerDriveOutboxItem[];
        } catch {
          loadedOutbox = null;
        }
      }
      if (!loadedOutbox && isDistributedStoreEnabled()) {
        const remote = await loadDistributedKey<ServerDriveOutboxItem[]>(REDIS_OUTBOX_KEY);
        if (Array.isArray(remote)) loadedOutbox = remote;
      }
      if (Array.isArray(loadedOutbox)) {
        outboxQueue = loadedOutbox
          .filter((item) => item && typeof item.riffanRefId === 'string' && typeof item.filePath === 'string')
          .slice(0, MAX_OUTBOX_ITEMS);
      }

      if (fs.existsSync(SYNCED_REFS_FILE)) {
        try {
          const raw = JSON.parse(await fs.promises.readFile(SYNCED_REFS_FILE, 'utf8'));
          if (Array.isArray(raw)) loadedRefs = raw as SyncedDriveRefEntry[];
        } catch {
          loadedRefs = null;
        }
      }
      if (!loadedRefs && isDistributedStoreEnabled()) {
        const remote = await loadDistributedKey<SyncedDriveRefEntry[]>(REDIS_SYNCED_REFS_KEY);
        if (Array.isArray(remote)) loadedRefs = remote;
      }
      if (Array.isArray(loadedRefs)) {
        for (const entry of loadedRefs.slice(-MAX_SYNCED_REFS)) {
          if (entry && typeof entry.riffanRefId === 'string' && entry.driveFileId) {
            syncedRefs.set(entry.riffanRefId, entry);
            if (!lastUploadAt || entry.uploadedAt > lastUploadAt) {
              lastUploadAt = entry.uploadedAt;
              lastUploadTitle = entry.fileName;
            }
          }
        }
      }
    })();
  }
  await storageReadyPromise;
}

function schedulePersistState(): Promise<void> {
  const outboxSnapshot = outboxQueue.slice(0, MAX_OUTBOX_ITEMS);
  const refsSnapshot = Array.from(syncedRefs.values()).slice(-MAX_SYNCED_REFS);
  persistSeq = persistSeq
    .then(async () => {
      await fs.promises.mkdir(STORAGE_DIR, { recursive: true });
      await Promise.all([
        fs.promises.writeFile(OUTBOX_FILE, JSON.stringify(outboxSnapshot, null, 2), 'utf8'),
        fs.promises.writeFile(SYNCED_REFS_FILE, JSON.stringify(refsSnapshot, null, 2), 'utf8'),
      ]);
      if (isDistributedStoreEnabled()) {
        await Promise.all([
          saveDistributedKey(REDIS_OUTBOX_KEY, outboxSnapshot, 30 * 86_400),
          saveDistributedKey(REDIS_SYNCED_REFS_KEY, refsSnapshot, 30 * 86_400),
        ]);
      }
    })
    .catch((err) => {
      logger.warn({ err: (err as Error)?.message }, 'drive_sync_persist_failed');
    });
  return persistSeq;
}

function isLiveSessionValid(now = Date.now()): boolean {
  return Boolean(liveOwnerSession && liveOwnerSession.expiresAt > now + 15_000);
}

function computeSyncMode(now = Date.now()): ServerDriveSyncMode {
  if (hasPermanentDriveRefreshConfig() && !permanentAuthError) {
    return 'permanent_refresh_token';
  }
  if (isLiveSessionValid(now)) {
    return 'live_session';
  }
  return 'queued_offline';
}

async function mintPermanentDriveAccessToken(forceRefresh = false): Promise<string | null> {
  if (!hasPermanentDriveRefreshConfig()) return null;
  const now = Date.now();
  if (!forceRefresh && cachedPermanentAccessToken && cachedPermanentAccessToken.expiresAt > now + 90_000) {
    return cachedPermanentAccessToken.token;
  }

  const cfg = getDriveEnvConfig();
  try {
    const body = new URLSearchParams({
      client_id: cfg.clientId,
      client_secret: cfg.clientSecret,
      refresh_token: cfg.refreshToken,
      grant_type: 'refresh_token',
    });

    const res = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: body.toString(),
      signal: AbortSignal.timeout(12_000),
    });

    const data = (await res.json().catch(() => null)) as {
      access_token?: string;
      expires_in?: number;
      error?: string;
      error_description?: string;
    } | null;

    if (!res.ok || !data?.access_token) {
      const code = data?.error || `http_${res.status}`;
      permanentAuthError =
        code === 'invalid_grant'
          ? 'El refresh token permanente de Google Drive fue revocado o caducó. Renuévalo en Secrets.'
          : `Error renovando token Drive (${code}).`;
      cachedPermanentAccessToken = null;
      logger.warn({ code }, 'permanent_drive_refresh_failed');
      return null;
    }

    const ttlSec = Math.max(120, Math.min(3600, Number(data.expires_in) || 3500));
    cachedPermanentAccessToken = {
      token: data.access_token,
      expiresAt: Date.now() + ttlSec * 1000,
    };
    permanentAuthError = null;
    return data.access_token;
  } catch (err) {
    logger.warn({ err: (err as Error)?.message }, 'permanent_drive_refresh_network_error');
    return null;
  }
}

async function resolveActiveDriveAccessToken(forceRefresh = false): Promise<string | null> {
  if (hasPermanentDriveRefreshConfig()) {
    const permToken = await mintPermanentDriveAccessToken(forceRefresh);
    if (permToken) return permToken;
  }
  if (isLiveSessionValid()) {
    return liveOwnerSession!.accessToken;
  }
  return null;
}

class DriveUnauthorizedError extends Error {
  constructor(message = 'Google Drive token unauthorized') {
    super(message);
    this.name = 'DriveUnauthorizedError';
  }
}

async function driveApiFetch(
  token: string,
  url: string,
  init: RequestInit = {}
): Promise<Response> {
  const headers = new Headers(init.headers);
  headers.set('Authorization', `Bearer ${token}`);
  const res = await fetch(url, {
    ...init,
    headers,
    signal: init.signal || AbortSignal.timeout(30_000),
  });
  if (res.status === 401) {
    throw new DriveUnauthorizedError();
  }
  return res;
}

async function findOrCreateDriveFolder(
  token: string,
  name: string,
  parentId?: string
): Promise<string> {
  const safeName = escapeDriveQueryValue(name);
  const parentClause = parentId
    ? ` and '${escapeDriveQueryValue(parentId)}' in parents`
    : " and 'root' in parents";
  const q = `name='${safeName}' and mimeType='application/vnd.google-apps.folder' and trashed=false${parentClause}`;

  const searchRes = await driveApiFetch(
    token,
    `https://www.googleapis.com/drive/v3/files?q=${encodeURIComponent(q)}&fields=files(id,name)&pageSize=5`
  );
  if (!searchRes.ok) {
    const txt = await searchRes.text().catch(() => '');
    throw new Error(`Drive carpeta "${name}" error (${searchRes.status}): ${txt.slice(0, 100)}`);
  }
  const searchJson = (await searchRes.json()) as { files?: Array<{ id: string }> };
  if (searchJson.files?.[0]?.id) {
    return searchJson.files[0].id;
  }

  const createRes = await driveApiFetch(
    token,
    'https://www.googleapis.com/drive/v3/files?fields=id,name',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name,
        mimeType: 'application/vnd.google-apps.folder',
        ...(parentId ? { parents: [parentId] } : {}),
        appProperties: { riffanRoot: '1' },
      }),
    }
  );
  if (!createRes.ok) {
    const txt = await createRes.text().catch(() => '');
    throw new Error(`No se pudo crear carpeta "${name}" en Drive (${createRes.status}): ${txt.slice(0, 100)}`);
  }
  const created = (await createRes.json()) as { id: string };
  return created.id;
}

async function ensureRiffanFoldersOnServer(token: string): Promise<CachedFolderTree> {
  if (folderTreeCache) return folderTreeCache;
  const cfg = getDriveEnvConfig();
  const rootId = cfg.rootFolderId || (await findOrCreateDriveFolder(token, 'RiffanTV'));
  const [goalsId, matchRecapsId, movieRecapsId] = await Promise.all([
    findOrCreateDriveFolder(token, 'Goles', rootId),
    findOrCreateDriveFolder(token, 'Resúmenes de Partidos', rootId),
    findOrCreateDriveFolder(token, 'Resúmenes de Películas', rootId),
  ]);
  folderTreeCache = {
    rootId,
    goalsId,
    matchRecapsId,
    movieRecapsId,
    subfolders: new Map<string, string>(),
  };
  return folderTreeCache;
}

async function resolveTargetFolderId(
  token: string,
  folderKind: ServerDriveFolderKind,
  subfolderName?: string
): Promise<string> {
  const tree = await ensureRiffanFoldersOnServer(token);
  const baseId =
    folderKind === 'goals'
      ? tree.goalsId
      : folderKind === 'match_recaps'
        ? tree.matchRecapsId
        : tree.movieRecapsId;

  const cleanSub = String(subfolderName || '').trim().slice(0, 70);
  if (!cleanSub) return baseId;

  const cacheKey = `${baseId}:${cleanSub}`;
  const cachedSub = tree.subfolders.get(cacheKey);
  if (cachedSub) return cachedSub;

  const subId = await findOrCreateDriveFolder(token, cleanSub, baseId);
  tree.subfolders.set(cacheKey, subId);
  return subId;
}

async function findExistingFileInFolder(
  token: string,
  folderId: string,
  fileName: string,
  riffanRefId: string
): Promise<{ id: string; name: string; webViewLink?: string } | null> {
  if (riffanRefId) {
    const qRef = `'${escapeDriveQueryValue(folderId)}' in parents and trashed=false and appProperties has { key='riffanRefId' and value='${escapeDriveQueryValue(riffanRefId)}' }`;
    const r = await driveApiFetch(
      token,
      `https://www.googleapis.com/drive/v3/files?q=${encodeURIComponent(qRef)}&fields=files(id,name,webViewLink)&pageSize=3`
    );
    if (r.ok) {
      const data = (await r.json()) as { files?: Array<{ id: string; name: string; webViewLink?: string }> };
      if (data.files?.[0]?.id) return data.files[0];
    }
  }

  const qName = `'${escapeDriveQueryValue(folderId)}' in parents and trashed=false and name='${escapeDriveQueryValue(fileName)}'`;
  const r2 = await driveApiFetch(
    token,
    `https://www.googleapis.com/drive/v3/files?q=${encodeURIComponent(qName)}&fields=files(id,name,webViewLink)&pageSize=3`
  );
  if (r2.ok) {
    const data2 = (await r2.json()) as { files?: Array<{ id: string; name: string; webViewLink?: string }> };
    if (data2.files?.[0]?.id) return data2.files[0];
  }
  return null;
}

async function uploadLocalFileResumableToDrive(
  token: string,
  item: ServerDriveOutboxItem
): Promise<{ id: string; name: string; webViewLink?: string }> {
  const stat = await fs.promises.stat(item.filePath);
  const totalSize = stat.size;
  if (totalSize < 512) {
    throw new Error('Archivo demasiado pequeño o incompleto para subir a Drive.');
  }

  const targetFolderId = await resolveTargetFolderId(token, item.folderKind, item.subfolderName);
  const existing = await findExistingFileInFolder(
    token,
    targetFolderId,
    item.fileName,
    item.riffanRefId
  );
  if (existing) {
    return existing;
  }

  const mimeType = item.mimeType || 'video/mp4';
  const initRes = await driveApiFetch(
    token,
    'https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&fields=id,name,webViewLink',
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json; charset=UTF-8',
        'X-Upload-Content-Type': mimeType,
        'X-Upload-Content-Length': String(totalSize),
      },
      body: JSON.stringify({
        name: item.fileName,
        mimeType,
        parents: [targetFolderId],
        appProperties: {
          riffanKind: item.folderKind,
          riffanRefId: item.riffanRefId,
          riffanServerSync: '1',
          ...(item.appProperties || {}),
        },
      }),
    }
  );

  if (!initRes.ok) {
    const txt = await initRes.text().catch(() => '');
    throw new Error(`No se pudo iniciar subida resumable (${initRes.status}): ${txt.slice(0, 120)}`);
  }

  const uploadUrl = initRes.headers.get('Location');
  if (!uploadUrl) {
    throw new Error('Google Drive no devolvió la URL Location resumable.');
  }

  const fh = await fs.promises.open(item.filePath, 'r');
  try {
    let offset = 0;
    while (offset < totalSize) {
      const length = Math.min(CHUNK_SIZE_BYTES, totalSize - offset);
      const buf = Buffer.allocUnsafe(length);
      const { bytesRead } = await fh.read(buf, 0, length, offset);
      if (bytesRead <= 0) {
        throw new Error('Lectura EOF inesperada durante subida a Drive.');
      }
      const slice = bytesRead === length ? buf : buf.subarray(0, bytesRead);
      const end = offset + bytesRead;

      const chunkRes = await fetch(uploadUrl, {
        method: 'PUT',
        headers: {
          'Content-Type': mimeType,
          'Content-Range': `bytes ${offset}-${end - 1}/${totalSize}`,
        },
        body: slice,
        signal: AbortSignal.timeout(120_000),
      });

      if (chunkRes.status === 401) {
        throw new DriveUnauthorizedError();
      }
      if (chunkRes.status === 308) {
        offset = end;
        continue;
      }
      if (chunkRes.status === 200 || chunkRes.status === 201) {
        const saved = (await chunkRes.json()) as {
          id: string;
          name: string;
          webViewLink?: string;
        };
        return saved;
      }
      const errTxt = await chunkRes.text().catch(() => '');
      throw new Error(`Error subiendo chunk a Drive (${chunkRes.status}): ${errTxt.slice(0, 120)}`);
    }
    throw new Error('La subida resumable finalizó sin respuesta 200/201.');
  } finally {
    await fh.close().catch(() => {});
  }
}

export async function getServerDriveSyncStatus(): Promise<ServerDriveSyncStatus> {
  await ensureStorageReady();
  const now = Date.now();
  return {
    mode: computeSyncMode(now),
    ownerEmail: getAllowedCreatorStudioEmail(),
    permanentConfigured: hasPermanentDriveRefreshConfig(),
    permanentError: permanentAuthError,
    liveSessionActive: isLiveSessionValid(now),
    liveSessionExpiresAt: isLiveSessionValid(now) ? liveOwnerSession!.expiresAt : null,
    pendingOutboxCount: outboxQueue.length,
    uploadedCount: syncedRefs.size,
    lastUploadAt,
    lastUploadTitle,
    lastError: lastSyncError,
    pendingItems: outboxQueue.slice(0, 12).map((it) => ({
      id: it.id,
      title: it.title,
      fileName: it.fileName,
      folderKind: it.folderKind,
      queuedAt: it.queuedAt,
      attempts: it.attempts,
      lastError: it.lastError,
    })),
  };
}

export async function setLiveOwnerDriveSession(opts: {
  accessToken: string;
  email: string;
  expiresInSec?: number;
}): Promise<ServerDriveSyncStatus> {
  await ensureStorageReady();
  const token = String(opts.accessToken || '').trim();
  if (!token || token.length < 20 || token.length > 4096) {
    throw new Error('Token de Google Drive inválido.');
  }
  const ttlMs = Math.max(
    60_000,
    Math.min(3600_000, (Number(opts.expiresInSec) || 3300) * 1000)
  );
  liveOwnerSession = {
    accessToken: token,
    email: String(opts.email || getAllowedCreatorStudioEmail()).trim().toLowerCase(),
    syncedAt: Date.now(),
    expiresAt: Date.now() + ttlMs,
  };
  folderTreeCache = null;
  lastSyncError = null;
  logger.info({ email: liveOwnerSession.email, pendingOutbox: outboxQueue.length }, 'server_drive_live_session_synced');

  // Trigger async outbox flush immediately in background
  if (outboxQueue.length > 0) {
    void flushServerDriveOutbox();
  }
  return getServerDriveSyncStatus();
}

export async function clearLiveOwnerDriveSession(): Promise<ServerDriveSyncStatus> {
  await ensureStorageReady();
  liveOwnerSession = null;
  folderTreeCache = null;
  return getServerDriveSyncStatus();
}

export async function enqueueServerDriveUpload(
  input: EnqueueServerDriveUploadInput
): Promise<{ queued: boolean; reason?: string }> {
  await ensureStorageReady();
  const refId = normalizeRefId(input.riffanRefId);
  if (!refId) return { queued: false, reason: 'invalid_ref' };
  if (syncedRefs.has(refId)) {
    return { queued: false, reason: 'already_synced' };
  }
  if (!input.filePath || !fs.existsSync(input.filePath)) {
    return { queued: false, reason: 'missing_source_file' };
  }
  if (outboxQueue.some((it) => it.riffanRefId === refId)) {
    return { queued: false, reason: 'already_queued' };
  }

  const item: ServerDriveOutboxItem = {
    id: `drv_${crypto.randomUUID().slice(0, 12)}`,
    riffanRefId: refId,
    filePath: path.resolve(input.filePath),
    fileName: normalizeFileName(input.fileName, `${refId}.mp4`),
    title: String(input.title || input.fileName || refId).trim().slice(0, 100),
    mimeType: input.mimeType || 'video/mp4',
    folderKind: input.folderKind,
    subfolderName: input.subfolderName ? String(input.subfolderName).trim().slice(0, 70) : undefined,
    appProperties: input.appProperties,
    queuedAt: Date.now(),
    attempts: 0,
  };

  outboxQueue.push(item);
  if (outboxQueue.length > MAX_OUTBOX_ITEMS) {
    outboxQueue = outboxQueue.slice(-MAX_OUTBOX_ITEMS);
  }
  await schedulePersistState();

  const tokenAvailable = hasPermanentDriveRefreshConfig() || isLiveSessionValid();
  if (tokenAvailable) {
    void flushServerDriveOutbox();
  }

  return { queued: true };
}

export async function flushServerDriveOutbox(): Promise<{
  flushed: number;
  skippedMissing: number;
  failed: number;
  pendingCount: number;
  mode: ServerDriveSyncMode;
}> {
  await ensureStorageReady();
  if (flushInFlight) return flushInFlight;

  flushInFlight = (async () => {
    let flushed = 0;
    let skippedMissing = 0;
    let failed = 0;

    try {
      const now = Date.now();
      // Drop entries whose source file no longer exists on disk
      const surviving: ServerDriveOutboxItem[] = [];
      for (const item of outboxQueue) {
        if (syncedRefs.has(item.riffanRefId)) continue;
        if (!item.filePath || !fs.existsSync(item.filePath)) {
          skippedMissing += 1;
          continue;
        }
        surviving.push(item);
      }
      if (surviving.length !== outboxQueue.length) {
        outboxQueue = surviving;
        await schedulePersistState();
      }

      if (outboxQueue.length === 0) {
        return {
          flushed: 0,
          skippedMissing,
          failed: 0,
          pendingCount: 0,
          mode: computeSyncMode(now),
        };
      }

      let token = await resolveActiveDriveAccessToken(false);
      if (!token) {
        return {
          flushed: 0,
          skippedMissing,
          failed: 0,
          pendingCount: outboxQueue.length,
          mode: computeSyncMode(now),
        };
      }

      const remaining: ServerDriveOutboxItem[] = [];
      for (let i = 0; i < outboxQueue.length; i += 1) {
        const item = outboxQueue[i];
        if (item.nextRetryAt && item.nextRetryAt > Date.now()) {
          remaining.push(item);
          continue;
        }
        if (!fs.existsSync(item.filePath)) {
          skippedMissing += 1;
          continue;
        }

        let uploaded: { id: string; name: string; webViewLink?: string } | null = null;
        try {
          uploaded = await uploadLocalFileResumableToDrive(token, item);
        } catch (err) {
          if (err instanceof DriveUnauthorizedError) {
            folderTreeCache = null;
            if (hasPermanentDriveRefreshConfig()) {
              const refreshed = await resolveActiveDriveAccessToken(true);
              if (refreshed) {
                token = refreshed;
                try {
                  uploaded = await uploadLocalFileResumableToDrive(token, item);
                } catch (retryErr) {
                  item.attempts += 1;
                  item.lastAttemptAt = Date.now();
                  item.lastError = (retryErr as Error)?.message || 'Error en Drive';
                  item.nextRetryAt = Date.now() + Math.min(600_000, 30_000 * 2 ** item.attempts);
                  lastSyncError = item.lastError;
                  failed += 1;
                  if (item.attempts < MAX_UPLOAD_ATTEMPTS) remaining.push(item);
                  continue;
                }
              }
            }
            if (!uploaded) {
              liveOwnerSession = null;
              item.lastAttemptAt = Date.now();
              item.lastError = 'Sesión de Drive caducada en servidor';
              remaining.push(item, ...outboxQueue.slice(i + 1));
              break;
            }
          } else {
            item.attempts += 1;
            item.lastAttemptAt = Date.now();
            item.lastError = (err as Error)?.message || 'Error subiendo vídeo a Drive';
            item.nextRetryAt = Date.now() + Math.min(600_000, 30_000 * 2 ** Math.min(5, item.attempts));
            lastSyncError = item.lastError;
            failed += 1;
            logger.warn(
              { refId: item.riffanRefId, attempts: item.attempts, err: item.lastError },
              'server_drive_upload_failed'
            );
            if (item.attempts < MAX_UPLOAD_ATTEMPTS) {
              remaining.push(item);
            }
            continue;
          }
        }

        if (uploaded) {
          syncedRefs.set(item.riffanRefId, {
            riffanRefId: item.riffanRefId,
            driveFileId: uploaded.id,
            fileName: uploaded.name || item.fileName,
            webViewLink: uploaded.webViewLink,
            folderKind: item.folderKind,
            uploadedAt: Date.now(),
          });
          if (syncedRefs.size > MAX_SYNCED_REFS) {
            const oldest = syncedRefs.keys().next().value;
            if (oldest) syncedRefs.delete(oldest);
          }
          lastUploadAt = Date.now();
          lastUploadTitle = item.title;
          lastSyncError = null;
          flushed += 1;
          logger.info(
            { refId: item.riffanRefId, driveFileId: uploaded.id, fileName: uploaded.name },
            'server_drive_upload_completed'
          );
        }
      }

      outboxQueue = remaining;
      await schedulePersistState();
      return {
        flushed,
        skippedMissing,
        failed,
        pendingCount: outboxQueue.length,
        mode: computeSyncMode(Date.now()),
      };
    } finally {
      flushInFlight = null;
    }
  })();

  return flushInFlight;
}

export async function initServerGoogleDriveSync(): Promise<void> {
  await ensureStorageReady();
  if (!workerTimer) {
    workerTimer = setInterval(() => {
      if (outboxQueue.length === 0) return;
      if (!hasPermanentDriveRefreshConfig() && !isLiveSessionValid()) return;
      void flushServerDriveOutbox();
    }, WORKER_INTERVAL_MS);
    workerTimer.unref?.();
  }
  if (outboxQueue.length > 0 && hasPermanentDriveRefreshConfig()) {
    void flushServerDriveOutbox();
  }
}

export function stopServerGoogleDriveSync(): void {
  if (workerTimer) {
    clearInterval(workerTimer);
    workerTimer = null;
  }
}
