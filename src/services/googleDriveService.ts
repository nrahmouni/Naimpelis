import { GoogleAuthProvider, onAuthStateChanged, signInWithPopup, signOut } from 'firebase/auth';
import { auth } from '../firebase';

/**
 * Strictly request ONLY the non-restricted `drive.file` scope so Google OAuth
 * never mixes incompatible scopes (e.g. youtube.readonly) or triggers restricted-scope blocks.
 */
export const DRIVE_SCOPES = ['https://www.googleapis.com/auth/drive.file'] as const;

export type RiffanDriveFolderKind = 'goals' | 'match_recaps' | 'movie_recaps';

export interface RiffanDriveFolders {
  rootId: string;
  goalsId: string;
  matchRecapsId: string;
  movieRecapsId: string;
}

export interface DriveLibraryItem {
  id: string;
  name: string;
  mimeType: string;
  sizeBytes: number;
  createdTime: string;
  modifiedTime: string;
  webViewLink?: string;
  thumbnailLink?: string;
  folderKind: RiffanDriveFolderKind;
  parentFolderName?: string;
  appProperties?: Record<string, string>;
}

export const DRIVE_PROVIDER_CUSTOM_PARAMS = {
  prompt: 'consent select_account',
  include_granted_scopes: 'true',
} as const;

// Non-secret hint remembering which Google email already granted Drive scope (never stores any OAuth token)
const DRIVE_LINKED_EMAIL_HINT_KEY = 'riffantv_drive_linked_email_v1';

export interface ClientServerDriveSyncStatus {
  mode: 'permanent_refresh_token' | 'live_session' | 'queued_offline';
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
    folderKind: RiffanDriveFolderKind;
    queuedAt: number;
    attempts: number;
    lastError?: string;
  }>;
}

export function getDriveLinkedEmailHint(): string {
  if (typeof localStorage === 'undefined') return '';
  try {
    return String(localStorage.getItem(DRIVE_LINKED_EMAIL_HINT_KEY) || '').trim();
  } catch {
    return '';
  }
}

function setDriveLinkedEmailHint(email: string | null): void {
  if (typeof localStorage === 'undefined') return;
  try {
    const clean = String(email || '').trim().toLowerCase();
    if (clean) {
      localStorage.setItem(DRIVE_LINKED_EMAIL_HINT_KEY, clean);
    } else {
      localStorage.removeItem(DRIVE_LINKED_EMAIL_HINT_KEY);
    }
  } catch {
    // ignore storage restriction
  }
}

function createConfiguredDriveProvider(): GoogleAuthProvider {
  const provider = new GoogleAuthProvider();
  for (const scope of DRIVE_SCOPES) {
    provider.addScope(scope);
  }
  const hintedEmail = getDriveLinkedEmailHint();
  if (hintedEmail) {
    provider.setCustomParameters({
      prompt: 'select_account',
      include_granted_scopes: 'true',
      login_hint: hintedEmail,
    });
  } else {
    provider.setCustomParameters({ ...DRIVE_PROVIDER_CUSTOM_PARAMS });
  }
  return provider;
}

// Strict in-memory token cache (never persisted in localStorage/sessionStorage)
let cachedDriveAccessToken: string | null = null;
let cachedFolders: RiffanDriveFolders | null = null;
let driveAuthListenerRegistered = false;

export class DriveAuthRequiredError extends Error {
  constructor(message = 'Conecta tu cuenta de Google Drive para continuar.') {
    super(message);
    this.name = 'DriveAuthRequiredError';
  }
}

export function initDriveAuthCleanup(
  onSignedOut?: () => void,
  onSignedIn?: (email: string) => void
): void {
  if (driveAuthListenerRegistered || typeof window === 'undefined') return;
  driveAuthListenerRegistered = true;
  onAuthStateChanged(auth, (user) => {
    if (!user) {
      cachedDriveAccessToken = null;
      cachedFolders = null;
      onSignedOut?.();
    } else if (!user.isAnonymous && user.email) {
      onSignedIn?.(user.email);
    }
  });
}

export function getInMemoryDriveToken(): string | null {
  return cachedDriveAccessToken;
}

export function clearInMemoryDriveToken(): void {
  cachedDriveAccessToken = null;
  cachedFolders = null;
}

export async function syncDriveTokenToServer(
  accessToken: string,
  email: string
): Promise<ClientServerDriveSyncStatus | null> {
  try {
    const idToken = await auth.currentUser?.getIdToken().catch(() => '');
    if (!idToken) return null;
    const res = await fetch('/api/drive/server-sync/session', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${idToken}`,
      },
      body: JSON.stringify({
        accessToken,
        email,
        expiresInSec: 3300,
      }),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { ok?: boolean; status?: ClientServerDriveSyncStatus };
    return data?.ok && data.status ? data.status : null;
  } catch {
    return null;
  }
}

export async function fetchServerDriveSyncStatus(): Promise<ClientServerDriveSyncStatus | null> {
  try {
    const idToken = await auth.currentUser?.getIdToken().catch(() => '');
    if (!idToken) return null;
    const res = await fetch('/api/drive/server-sync/status', {
      method: 'GET',
      cache: 'no-store',
      headers: {
        Authorization: `Bearer ${idToken}`,
      },
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { ok?: boolean; status?: ClientServerDriveSyncStatus };
    return data?.ok && data.status ? data.status : null;
  } catch {
    return null;
  }
}

export async function flushServerDriveSync(): Promise<{
  flushed: number;
  pendingCount: number;
  status: ClientServerDriveSyncStatus | null;
} | null> {
  try {
    const idToken = await auth.currentUser?.getIdToken().catch(() => '');
    if (!idToken) return null;
    const res = await fetch('/api/drive/server-sync/flush', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${idToken}`,
      },
    });
    if (!res.ok) return null;
    const data = (await res.json()) as {
      ok?: boolean;
      result?: { flushed: number; pendingCount: number };
      status?: ClientServerDriveSyncStatus;
    };
    if (!data?.ok) return null;
    return {
      flushed: data.result?.flushed ?? 0,
      pendingCount: data.result?.pendingCount ?? 0,
      status: data.status ?? null,
    };
  } catch {
    return null;
  }
}

export async function clearServerDriveSession(): Promise<ClientServerDriveSyncStatus | null> {
  try {
    const idToken = await auth.currentUser?.getIdToken().catch(() => '');
    if (!idToken) return null;
    const res = await fetch('/api/drive/server-sync/session', {
      method: 'DELETE',
      headers: {
        Authorization: `Bearer ${idToken}`,
      },
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { ok?: boolean; status?: ClientServerDriveSyncStatus };
    return data?.ok && data.status ? data.status : null;
  } catch {
    return null;
  }
}

export async function signInWithGoogleDrive(): Promise<{
  email: string;
  displayName: string;
  photoURL: string | null;
  serverSyncStatus: ClientServerDriveSyncStatus | null;
}> {
  initDriveAuthCleanup();
  const driveGoogleProvider = createConfiguredDriveProvider();
  let result;
  try {
    result = await signInWithPopup(auth, driveGoogleProvider);
  } catch (err: unknown) {
    const code =
      typeof err === 'object' && err && 'code' in err
        ? String((err as { code?: unknown }).code || '')
        : '';
    const rawMsg = err instanceof Error ? err.message : String(err || '');

    if (code === 'auth/popup-blocked') {
      throw new Error(
        'El navegador bloqueó la ventana de Google. Permite los popups e inténtalo de nuevo.'
      );
    }
    if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
      throw new Error(
        'Se canceló el inicio de sesión con Google antes de completar los permisos de Drive.'
      );
    }
    if (code === 'auth/unauthorized-domain') {
      throw new Error(
        'Este dominio no está autorizado en Firebase Authentication (Authorized domains).'
      );
    }
    if (/invalid_request|cannot be requested together/i.test(rawMsg)) {
      throw new Error(
        'Google rechazó la combinación de permisos OAuth. Recarga la página e inicia sesión solo con Drive.'
      );
    }
    if (/access_denied|403/i.test(rawMsg)) {
      throw new Error(
        'Google bloqueó el acceso (modo prueba). Asegúrate de estar en Test users de Google Cloud Console.'
      );
    }
    throw new Error('No se pudo autorizar Google Drive. Inténtalo de nuevo.');
  }

  const cred = GoogleAuthProvider.credentialFromResult(result);
  if (!cred?.accessToken) {
    throw new Error(
      'Google no devolvió el token de acceso para Google Drive. Acepta los permisos e inténtalo de nuevo.'
    );
  }

  cachedDriveAccessToken = cred.accessToken;
  cachedFolders = null;
  const email = result.user.email || '';
  if (email) {
    setDriveLinkedEmailHint(email);
  }
  const serverSyncStatus = await syncDriveTokenToServer(cred.accessToken, email);

  return {
    email,
    displayName: result.user.displayName || email || 'Usuario Google',
    photoURL: result.user.photoURL || null,
    serverSyncStatus,
  };
}

export async function disconnectGoogleDrive(): Promise<void> {
  await clearServerDriveSession().catch(() => null);
  clearInMemoryDriveToken();
  setDriveLinkedEmailHint(null);
  await signOut(auth).catch(() => {});
}

async function driveFetch(url: string, init: RequestInit = {}): Promise<Response> {
  const token = cachedDriveAccessToken;
  if (!token) {
    throw new DriveAuthRequiredError();
  }
  const headers = new Headers(init.headers);
  headers.set('Authorization', `Bearer ${token}`);

  const res = await fetch(url, { ...init, headers });
  if (res.status === 401) {
    cachedDriveAccessToken = null;
    cachedFolders = null;
    throw new DriveAuthRequiredError('Tu sesión de Google Drive caducó. Conecta de nuevo.');
  }
  return res;
}

function escapeDriveQueryValue(val: string): string {
  return String(val || '').replace(/\\/g, '\\\\').replace(/'/g, "\\'");
}

async function findOrCreateDriveFolder(name: string, parentId?: string): Promise<string> {
  const safeName = escapeDriveQueryValue(name);
  const parentClause = parentId
    ? ` and '${escapeDriveQueryValue(parentId)}' in parents`
    : " and 'root' in parents";
  const q = `name='${safeName}' and mimeType='application/vnd.google-apps.folder' and trashed=false${parentClause}`;

  const searchRes = await driveFetch(
    `https://www.googleapis.com/drive/v3/files?q=${encodeURIComponent(q)}&fields=files(id,name)&pageSize=5`
  );
  if (!searchRes.ok) {
    const errText = await searchRes.text().catch(() => '');
    throw new Error(`No se pudo consultar la carpeta "${name}" en Drive (${searchRes.status}): ${errText.slice(0, 120)}`);
  }
  const searchJson = (await searchRes.json()) as { files?: Array<{ id: string; name: string }> };
  if (Array.isArray(searchJson.files) && searchJson.files[0]?.id) {
    return searchJson.files[0].id;
  }

  const createRes = await driveFetch('https://www.googleapis.com/drive/v3/files?fields=id,name', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name,
      mimeType: 'application/vnd.google-apps.folder',
      ...(parentId ? { parents: [parentId] } : {}),
      appProperties: { riffanRoot: '1' },
    }),
  });
  if (!createRes.ok) {
    throw new Error(`No se pudo crear la carpeta "${name}" en Google Drive.`);
  }
  const created = (await createRes.json()) as { id: string };
  return created.id;
}

export async function ensureRiffanDriveFolders(): Promise<RiffanDriveFolders> {
  if (cachedFolders && cachedDriveAccessToken) {
    return cachedFolders;
  }
  const rootId = await findOrCreateDriveFolder('RiffanTV');
  const [goalsId, matchRecapsId, movieRecapsId] = await Promise.all([
    findOrCreateDriveFolder('Goles', rootId),
    findOrCreateDriveFolder('Resúmenes de Partidos', rootId),
    findOrCreateDriveFolder('Resúmenes de Películas', rootId),
  ]);
  cachedFolders = { rootId, goalsId, matchRecapsId, movieRecapsId };
  return cachedFolders;
}

async function findExistingFileInFolder(
  folderId: string,
  fileName: string,
  riffanRefId?: string
): Promise<{ id: string; name: string } | null> {
  if (riffanRefId) {
    const qRef = `'${escapeDriveQueryValue(folderId)}' in parents and trashed=false and appProperties has { key='riffanRefId' and value='${escapeDriveQueryValue(riffanRefId)}' }`;
    const r = await driveFetch(
      `https://www.googleapis.com/drive/v3/files?q=${encodeURIComponent(qRef)}&fields=files(id,name)&pageSize=3`
    );
    if (r.ok) {
      const data = (await r.json()) as { files?: Array<{ id: string; name: string }> };
      if (data.files?.[0]?.id) return data.files[0];
    }
  }

  const qName = `'${escapeDriveQueryValue(folderId)}' in parents and trashed=false and name='${escapeDriveQueryValue(fileName)}'`;
  const r2 = await driveFetch(
    `https://www.googleapis.com/drive/v3/files?q=${encodeURIComponent(qName)}&fields=files(id,name)&pageSize=3`
  );
  if (r2.ok) {
    const data2 = (await r2.json()) as { files?: Array<{ id: string; name: string }> };
    if (data2.files?.[0]?.id) return data2.files[0];
  }
  return null;
}

export async function uploadBlobResumableToDrive(opts: {
  blob: Blob;
  fileName: string;
  folderKind: RiffanDriveFolderKind;
  subfolderName?: string;
  mimeType?: string;
  appProperties?: Record<string, string>;
  riffanRefId?: string;
  onProgress?: (pct: number) => void;
  onConfirmOverwrite?: (existingFileName: string) => Promise<boolean>;
}): Promise<{ id: string; name: string; webViewLink?: string }> {
  const token = cachedDriveAccessToken;
  if (!token) {
    throw new DriveAuthRequiredError();
  }

  const folders = await ensureRiffanDriveFolders();
  let targetFolderId =
    opts.folderKind === 'goals'
      ? folders.goalsId
      : opts.folderKind === 'match_recaps'
      ? folders.matchRecapsId
      : folders.movieRecapsId;

  if (opts.subfolderName?.trim()) {
    targetFolderId = await findOrCreateDriveFolder(
      opts.subfolderName.trim().slice(0, 70),
      targetFolderId
    );
  }

  const mimeType = opts.mimeType || opts.blob.type || 'video/mp4';
  const existing = await findExistingFileInFolder(targetFolderId, opts.fileName, opts.riffanRefId);

  let uploadEndpoint =
    'https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&fields=id,name,webViewLink';
  let initMethod: 'POST' | 'PATCH' = 'POST';
  const metadataBody: Record<string, unknown> = {
    name: opts.fileName,
    mimeType,
    appProperties: {
      riffanKind: opts.folderKind,
      ...(opts.riffanRefId ? { riffanRefId: opts.riffanRefId } : {}),
      ...(opts.appProperties || {}),
    },
  };

  if (existing) {
    if (opts.onConfirmOverwrite) {
      const confirmed = await opts.onConfirmOverwrite(existing.name);
      if (!confirmed) {
        throw new Error('Subida cancelada para no sobrescribir el archivo existente en Drive.');
      }
    }
    uploadEndpoint = `https://www.googleapis.com/upload/drive/v3/files/${encodeURIComponent(existing.id)}?uploadType=resumable&fields=id,name,webViewLink`;
    initMethod = 'PATCH';
  } else {
    metadataBody.parents = [targetFolderId];
  }

  const initRes = await driveFetch(uploadEndpoint, {
    method: initMethod,
    headers: {
      'Content-Type': 'application/json; charset=UTF-8',
      'X-Upload-Content-Type': mimeType,
      'X-Upload-Content-Length': String(opts.blob.size),
    },
    body: JSON.stringify(metadataBody),
  });

  if (!initRes.ok) {
    const msg = await initRes.text().catch(() => '');
    throw new Error(`No se pudo iniciar la subida a Google Drive (${initRes.status}): ${msg.slice(0, 120)}`);
  }

  const uploadUrl = initRes.headers.get('Location');
  if (!uploadUrl) {
    throw new Error('Google Drive no devolvió la URL de subida resumable.');
  }

  const totalSize = opts.blob.size;
  const CHUNK_SIZE = 8 * 1024 * 1024; // 8 MiB (multiple of 256 KiB required by Drive API)
  let offset = 0;

  opts.onProgress?.(3);

  while (offset < totalSize) {
    const end = Math.min(totalSize, offset + CHUNK_SIZE);
    const chunk = opts.blob.slice(offset, end);

    const chunkRes = await fetch(uploadUrl, {
      method: 'PUT',
      headers: {
        'Content-Type': mimeType,
        'Content-Range': `bytes ${offset}-${end - 1}/${totalSize}`,
      },
      body: chunk,
    });

    if (chunkRes.status === 308) {
      offset = end;
      opts.onProgress?.(Math.min(97, Math.round((offset / totalSize) * 100)));
      continue;
    }

    if (chunkRes.status === 200 || chunkRes.status === 201) {
      opts.onProgress?.(100);
      const saved = (await chunkRes.json()) as { id: string; name: string; webViewLink?: string };
      return saved;
    }

    if (chunkRes.status === 401) {
      cachedDriveAccessToken = null;
      throw new DriveAuthRequiredError();
    }

    const errTxt = await chunkRes.text().catch(() => '');
    throw new Error(`Error subiendo parte a Drive (${chunkRes.status}): ${errTxt.slice(0, 120)}`);
  }

  throw new Error('La subida a Google Drive finalizó de forma inesperada.');
}

export async function uploadUrlResourceToDrive(opts: {
  videoUrl: string;
  fileName: string;
  folderKind: RiffanDriveFolderKind;
  subfolderName?: string;
  appProperties?: Record<string, string>;
  riffanRefId?: string;
  onProgress?: (pct: number) => void;
  onConfirmOverwrite?: (existingFileName: string) => Promise<boolean>;
}): Promise<{ id: string; name: string; webViewLink?: string }> {
  opts.onProgress?.(1);
  const res = await fetch(opts.videoUrl);
  if (!res.ok) {
    throw new Error(`No se pudo descargar el vídeo del servidor (${res.status}).`);
  }
  const blob = await res.blob();
  if (!blob || blob.size < 1024) {
    throw new Error('El vídeo generado está vacío o dañado.');
  }
  return uploadBlobResumableToDrive({
    blob,
    fileName: opts.fileName,
    folderKind: opts.folderKind,
    subfolderName: opts.subfolderName,
    mimeType: blob.type || 'video/mp4',
    appProperties: opts.appProperties,
    riffanRefId: opts.riffanRefId,
    onProgress: opts.onProgress,
    onConfirmOverwrite: opts.onConfirmOverwrite,
  });
}

async function listFilesInFolderTree(
  folderId: string,
  folderKind: RiffanDriveFolderKind,
  parentFolderName?: string
): Promise<DriveLibraryItem[]> {
  const q = `'${escapeDriveQueryValue(folderId)}' in parents and trashed=false`;
  const fields = 'files(id,name,mimeType,size,createdTime,modifiedTime,webViewLink,thumbnailLink,appProperties)';
  const res = await driveFetch(
    `https://www.googleapis.com/drive/v3/files?q=${encodeURIComponent(q)}&fields=${encodeURIComponent(fields)}&orderBy=createdTime%20desc&pageSize=60`
  );
  if (!res.ok) return [];
  const data = (await res.json()) as {
    files?: Array<{
      id: string;
      name: string;
      mimeType: string;
      size?: string;
      createdTime?: string;
      modifiedTime?: string;
      webViewLink?: string;
      thumbnailLink?: string;
      appProperties?: Record<string, string>;
    }>;
  };
  const items: DriveLibraryItem[] = [];
  const subFolders: Array<{ id: string; name: string }> = [];

  for (const f of data.files || []) {
    if (f.mimeType === 'application/vnd.google-apps.folder') {
      subFolders.push({ id: f.id, name: f.name });
      continue;
    }
    items.push({
      id: f.id,
      name: f.name,
      mimeType: f.mimeType || 'video/mp4',
      sizeBytes: Number(f.size || 0),
      createdTime: f.createdTime || '',
      modifiedTime: f.modifiedTime || '',
      webViewLink: f.webViewLink,
      thumbnailLink: f.thumbnailLink,
      folderKind,
      parentFolderName,
      appProperties: f.appProperties,
    });
  }

  // Recurse 1 level for movie recap subfolders (each movie has its own folder with Parte 1..4 + Completo)
  if (subFolders.length > 0) {
    const nested = await Promise.all(
      subFolders.slice(0, 15).map((sf) => listFilesInFolderTree(sf.id, folderKind, sf.name))
    );
    for (const group of nested) {
      items.push(...group);
    }
  }

  return items;
}

export async function listRiffanDriveLibrary(): Promise<{
  folders: RiffanDriveFolders;
  items: DriveLibraryItem[];
}> {
  const folders = await ensureRiffanDriveFolders();
  const [goals, matchRecaps, movieRecaps] = await Promise.all([
    listFilesInFolderTree(folders.goalsId, 'goals', 'Goles'),
    listFilesInFolderTree(folders.matchRecapsId, 'match_recaps', 'Resúmenes de Partidos'),
    listFilesInFolderTree(folders.movieRecapsId, 'movie_recaps', 'Resúmenes de Películas'),
  ]);

  const items = [...goals, ...matchRecaps, ...movieRecaps].sort((a, b) =>
    (b.createdTime || '').localeCompare(a.createdTime || '')
  );
  return { folders, items };
}

export async function deleteFileFromGoogleDrive(fileId: string): Promise<void> {
  const res = await driveFetch(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}`,
    { method: 'DELETE' }
  );
  if (!res.ok && res.status !== 204 && res.status !== 404) {
    throw new Error(`No se pudo eliminar el archivo de Google Drive (${res.status}).`);
  }
}

export async function shareDriveFileAnyone(fileId: string): Promise<string> {
  const permRes = await driveFetch(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}/permissions`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ role: 'reader', type: 'anyone' }),
    }
  );
  if (!permRes.ok && permRes.status !== 409) {
    throw new Error(`No se pudo crear enlace público en Drive (${permRes.status}).`);
  }
  const metaRes = await driveFetch(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?fields=webViewLink`
  );
  if (metaRes.ok) {
    const data = (await metaRes.json()) as { webViewLink?: string };
    if (data.webViewLink) return data.webViewLink;
  }
  return `https://drive.google.com/file/d/${encodeURIComponent(fileId)}/view`;
}

export async function mintDrivePlaybackUrl(opts: {
  fileId: string;
  fileName: string;
  mimeType?: string;
}): Promise<string> {
  const token = cachedDriveAccessToken;
  if (!token) {
    throw new DriveAuthRequiredError();
  }
  const res = await fetch('/api/drive/playback-ticket', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({
      fileId: opts.fileId,
      fileName: opts.fileName,
      mimeType: opts.mimeType || 'video/mp4',
    }),
  });
  if (res.status === 401) {
    cachedDriveAccessToken = null;
    throw new DriveAuthRequiredError();
  }
  if (!res.ok) {
    throw new Error('No se pudo preparar la reproducción desde Google Drive.');
  }
  const data = (await res.json()) as { ok?: boolean; mediaUrl?: string };
  if (!data?.ok || !data?.mediaUrl) {
    throw new Error('Respuesta inválida al abrir el vídeo de Google Drive.');
  }
  return data.mediaUrl;
}
