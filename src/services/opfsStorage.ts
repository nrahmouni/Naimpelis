/**
 * Origin Private File System (OPFS) Storage Engine for Offline Movies and Streams
 * Provides fast, persistent, quota-safe local file storage without IndexedDB blob bloat.
 */

export interface OpfsOfflineItemMeta {
  id: string;
  title: string;
  contentType: string; // 'movie' | 'episode' | 'audio'
  sizeBytes: number;
  mimeType: string;
  savedAt: number;
  durationSec?: number;
  poster?: string;
}

export function isOpfsSupported(): boolean {
  return typeof navigator !== 'undefined' && typeof navigator.storage?.getDirectory === 'function';
}

const META_INDEX_FILE = 'riffan_opfs_catalog_v1.json';

async function getOpfsRoot(): Promise<FileSystemDirectoryHandle | null> {
  if (!isOpfsSupported()) return null;
  try {
    return await navigator.storage.getDirectory();
  } catch {
    return null;
  }
}

export async function listOpfsOfflineItems(): Promise<OpfsOfflineItemMeta[]> {
  const root = await getOpfsRoot();
  if (!root) return [];
  try {
    const fileHandle = await root.getFileHandle(META_INDEX_FILE);
    const file = await fileHandle.getFile();
    const text = await file.text();
    const parsed = JSON.parse(text);
    return Array.isArray(parsed) ? (parsed as OpfsOfflineItemMeta[]) : [];
  } catch {
    return [];
  }
}

async function saveOpfsIndex(items: OpfsOfflineItemMeta[]): Promise<void> {
  const root = await getOpfsRoot();
  if (!root) return;
  try {
    const fileHandle = await root.getFileHandle(META_INDEX_FILE, { create: true });
    const writable = await fileHandle.createWritable();
    await writable.write(JSON.stringify(items, null, 2));
    await writable.close();
  } catch {
    // quiet fallback
  }
}

export async function saveMediaToOpfs(
  meta: Omit<OpfsOfflineItemMeta, 'savedAt' | 'sizeBytes'>,
  streamOrBlob: Blob | Response,
  onProgress?: (receivedBytes: number, totalBytes: number) => void
): Promise<boolean> {
  const root = await getOpfsRoot();
  if (!root) return false;

  const fileName = `media_${meta.id.replace(/[^a-zA-Z0-9_-]/g, '_')}.bin`;

  try {
    const fileHandle = await root.getFileHandle(fileName, { create: true });
    const writable = await fileHandle.createWritable();

    let totalWritten = 0;

    if (streamOrBlob instanceof Blob) {
      await writable.write(streamOrBlob);
      totalWritten = streamOrBlob.size;
    } else {
      const response = streamOrBlob;
      const contentLength = Number(response.headers.get('content-length') || 0);
      const reader = response.body?.getReader();

      if (reader) {
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          if (value) {
            await writable.write(value);
            totalWritten += value.byteLength;
            if (onProgress) onProgress(totalWritten, contentLength || totalWritten);
          }
        }
      } else {
        const blob = await response.blob();
        await writable.write(blob);
        totalWritten = blob.size;
      }
    }

    await writable.close();

    const existing = await listOpfsOfflineItems();
    const filtered = existing.filter((it) => it.id !== meta.id);
    const updated: OpfsOfflineItemMeta = {
      ...meta,
      sizeBytes: totalWritten,
      savedAt: Date.now(),
    };
    filtered.push(updated);
    await saveOpfsIndex(filtered);

    return true;
  } catch {
    return false;
  }
}

export async function getOpfsMediaBlobUrl(id: string): Promise<string | null> {
  const root = await getOpfsRoot();
  if (!root) return null;
  const fileName = `media_${id.replace(/[^a-zA-Z0-9_-]/g, '_')}.bin`;
  try {
    const fileHandle = await root.getFileHandle(fileName);
    const file = await fileHandle.getFile();
    return URL.createObjectURL(file);
  } catch {
    return null;
  }
}

export async function deleteOpfsMedia(id: string): Promise<boolean> {
  const root = await getOpfsRoot();
  if (!root) return false;
  const fileName = `media_${id.replace(/[^a-zA-Z0-9_-]/g, '_')}.bin`;
  try {
    await root.removeEntry(fileName);
    const existing = await listOpfsOfflineItems();
    const filtered = existing.filter((it) => it.id !== id);
    await saveOpfsIndex(filtered);
    return true;
  } catch {
    return false;
  }
}

export async function getOpfsStorageMetrics(): Promise<{
  supported: boolean;
  itemCount: number;
  totalSizeBytes: number;
  quotaBytes: number;
  usageBytes: number;
}> {
  if (!isOpfsSupported()) {
    return { supported: false, itemCount: 0, totalSizeBytes: 0, quotaBytes: 0, usageBytes: 0 };
  }
  const items = await listOpfsOfflineItems();
  const totalSizeBytes = items.reduce((acc, it) => acc + (it.sizeBytes || 0), 0);
  let quotaBytes = 0;
  let usageBytes = totalSizeBytes;
  if (navigator.storage?.estimate) {
    try {
      const est = await navigator.storage.estimate();
      quotaBytes = est.quota || 0;
      usageBytes = est.usage || totalSizeBytes;
    } catch {
      // ignore
    }
  }
  return {
    supported: true,
    itemCount: items.length,
    totalSizeBytes,
    quotaBytes,
    usageBytes,
  };
}
