import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { ensureDataDir, getDataDir, resolveDataPath } from './localDataStore.ts';
import { emitStructuredLog } from '../utils/logger.ts';

export interface ManagedDataFileEntry {
  relativePath: string;
  name: string;
  folder: string;
  sizeBytes: number;
  updatedAt: number;
  isImage: boolean;
  protected: boolean;
  previewUrl?: string;
}

const GENERATED_IMAGES_DIR = 'generated-images';
const MAX_ASSET_BYTES = 2 * 1024 * 1024;
const PROTECTED_RELATIVE_FILES = new Set([
  'admin-users.json',
  'vapid-keys.json',
  'feature-flags.json',
]);

const ALLOWED_IMAGE_MIME_TO_EXT: Record<string, string> = {
  'image/svg+xml': 'svg',
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/webp': 'webp',
};

const EXT_TO_MIME: Record<string, string> = {
  '.svg': 'image/svg+xml; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.json': 'application/json; charset=utf-8',
};

function escapeXml(raw: string): string {
  return String(raw || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function sanitizeAssetFilename(filename: string): string {
  const base = path.basename(String(filename || '').trim());
  if (!base || base.includes('..') || !/^[a-zA-Z0-9._-]+$/.test(base)) {
    throw new Error('Invalid asset filename');
  }
  return base;
}

export async function saveGeneratedAssetBuffer(options: {
  slugHint: string;
  mimeType: string;
  buffer: Buffer;
  metadata?: Record<string, unknown>;
}): Promise<{ filename: string; relativePath: string; publicUrl: string; sizeBytes: number }> {
  const ext = ALLOWED_IMAGE_MIME_TO_EXT[options.mimeType.toLowerCase()];
  if (!ext) {
    throw new Error(`Unsupported asset mime type: ${options.mimeType}`);
  }
  if (!Buffer.isBuffer(options.buffer) || options.buffer.length === 0 || options.buffer.length > MAX_ASSET_BYTES) {
    throw new Error('Asset buffer empty or exceeds 2 MB cap');
  }

  await ensureDataDir(GENERATED_IMAGES_DIR);
  const slug =
    options.slugHint
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 36) || 'asset';
  const suffix = crypto.randomBytes(4).toString('hex');
  const filename = `${slug}-${suffix}.${ext}`;
  const relativePath = path.posix.join(GENERATED_IMAGES_DIR, filename);
  const fullPath = resolveDataPath(relativePath);

  await fs.promises.writeFile(fullPath, options.buffer, { mode: 0o640 });

  if (options.metadata) {
    const metaPath = resolveDataPath(path.posix.join(GENERATED_IMAGES_DIR, `${slug}-${suffix}.json`));
    await fs.promises.writeFile(
      metaPath,
      JSON.stringify(
        {
          filename,
          mimeType: options.mimeType,
          sizeBytes: options.buffer.length,
          createdAt: new Date().toISOString(),
          ...options.metadata,
        },
        null,
        2
      ),
      { encoding: 'utf8', mode: 0o640 }
    );
  }

  emitStructuredLog({
    level: 'info',
    component: 'storage',
    message: 'generated_asset_persisted',
    context: { relativePath, sizeBytes: options.buffer.length },
  });

  return {
    filename,
    relativePath,
    publicUrl: `/api/assets/generated/${encodeURIComponent(filename)}`,
    sizeBytes: options.buffer.length,
  };
}

export async function generatePromoCardSvgAsset(options: {
  title: string;
  subtitle?: string;
  badge?: string;
  accentHex?: string;
}): Promise<{ filename: string; relativePath: string; publicUrl: string; sizeBytes: number }> {
  const cleanTitle = options.title.trim().slice(0, 60) || 'RiffanTV';
  const cleanSub = (options.subtitle || 'Streaming & Live Hub').trim().slice(0, 72);
  const cleanBadge = (options.badge || 'HD').trim().slice(0, 18);
  const accent = /^#[0-9a-fA-F]{6}$/.test(String(options.accentHex || ''))
    ? String(options.accentHex)
    : '#7C3AED';

  const svg = `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="960" height="540" viewBox="0 0 960 540">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#090A0F"/>
      <stop offset="55%" stop-color="#131624"/>
      <stop offset="100%" stop-color="#1B1233"/>
    </linearGradient>
    <radialGradient id="glow" cx="82%" cy="22%" r="55%">
      <stop offset="0%" stop-color="${accent}" stop-opacity="0.38"/>
      <stop offset="100%" stop-color="${accent}" stop-opacity="0"/>
    </radialGradient>
  </defs>
  <rect width="960" height="540" fill="url(#bg)"/>
  <rect width="960" height="540" fill="url(#glow)"/>
  <rect x="36" y="36" width="888" height="468" rx="18" fill="none" stroke="rgba(255,255,255,0.12)" stroke-width="1.5"/>
  <rect x="72" y="88" width="136" height="32" rx="6" fill="${accent}"/>
  <text x="140" y="109" text-anchor="middle" font-family="system-ui,-apple-system,sans-serif" font-size="14" font-weight="700" fill="#FFFFFF">${escapeXml(cleanBadge)}</text>
  <text x="72" y="245" font-family="system-ui,-apple-system,sans-serif" font-size="48" font-weight="700" fill="#F8FAFC">${escapeXml(cleanTitle)}</text>
  <text x="72" y="302" font-family="system-ui,-apple-system,sans-serif" font-size="22" font-weight="400" fill="#CBD5E1">${escapeXml(cleanSub)}</text>
  <text x="72" y="452" font-family="monospace" font-size="15" fill="#94A3B8">RiffanTV Media Asset · ${new Date().toISOString().slice(0, 10)}</text>
</svg>`;

  return saveGeneratedAssetBuffer({
    slugHint: cleanTitle,
    mimeType: 'image/svg+xml',
    buffer: Buffer.from(svg, 'utf8'),
    metadata: { title: cleanTitle, subtitle: cleanSub, badge: cleanBadge },
  });
}

export async function readGeneratedAssetSafe(
  rawFilename: string
): Promise<{ fullPath: string; mimeType: string; sizeBytes: number } | null> {
  try {
    const clean = sanitizeAssetFilename(rawFilename);
    const fullPath = resolveDataPath(GENERATED_IMAGES_DIR, clean);
    const ext = path.extname(clean).toLowerCase();
    const mimeType = EXT_TO_MIME[ext];
    if (!mimeType) return null;
    const st = await fs.promises.stat(fullPath).catch(() => null);
    if (!st || !st.isFile()) return null;
    return { fullPath, mimeType, sizeBytes: st.size };
  } catch {
    return null;
  }
}

export async function listManagedDataFiles(): Promise<{
  dataDir: string;
  totalBytes: number;
  files: ManagedDataFileEntry[];
}> {
  const baseDir = path.resolve(getDataDir());
  await fs.promises.mkdir(baseDir, { recursive: true }).catch(() => {});

  const files: ManagedDataFileEntry[] = [];
  let totalBytes = 0;

  const walk = async (dir: string, relPrefix: string, depth: number): Promise<void> => {
    if (depth > 2) return;
    const entries = await fs.promises.readdir(dir, { withFileTypes: true }).catch(() => []);
    for (const entry of entries) {
      if (files.length >= 250) break;
      const rel = relPrefix ? path.posix.join(relPrefix, entry.name) : entry.name;
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        await walk(full, rel, depth + 1);
      } else if (entry.isFile()) {
        const st = await fs.promises.stat(full).catch(() => null);
        if (!st) continue;
        totalBytes += st.size;
        const folder = relPrefix || 'root';
        const ext = path.extname(entry.name).toLowerCase();
        const isImage = ['.svg', '.png', '.jpg', '.jpeg', '.webp'].includes(ext);
        files.push({
          relativePath: rel,
          name: entry.name,
          folder,
          sizeBytes: st.size,
          updatedAt: Math.round(st.mtimeMs),
          isImage,
          protected: PROTECTED_RELATIVE_FILES.has(rel),
          previewUrl:
            folder === GENERATED_IMAGES_DIR && isImage
              ? `/api/assets/generated/${encodeURIComponent(entry.name)}`
              : undefined,
        });
      }
    }
  };

  await walk(baseDir, '', 0);
  files.sort((a, b) => b.updatedAt - a.updatedAt);

  return {
    dataDir: baseDir,
    totalBytes,
    files,
  };
}

export async function deleteManagedDataFile(
  rawRelativePath: string
): Promise<{ ok: true } | { ok: false; error: string }> {
  const cleanRel = String(rawRelativePath || '')
    .replace(/\\/g, '/')
    .replace(/^\/+/, '')
    .trim();
  if (!cleanRel || cleanRel.includes('..')) {
    return { ok: false, error: 'Ruta inválida' };
  }
  if (PROTECTED_RELATIVE_FILES.has(cleanRel)) {
    return { ok: false, error: 'Archivo crítico protegido contra borrado' };
  }
  try {
    const fullPath = resolveDataPath(cleanRel);
    const st = await fs.promises.stat(fullPath).catch(() => null);
    if (!st || !st.isFile()) {
      return { ok: false, error: 'Archivo no encontrado' };
    }
    await fs.promises.rm(fullPath, { force: true });
    emitStructuredLog({
      level: 'info',
      component: 'storage',
      message: 'data_file_deleted',
      context: { relativePath: cleanRel },
    });
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Error al borrar archivo' };
  }
}
