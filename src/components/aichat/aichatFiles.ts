import JSZip from 'jszip';
import type { AiChatAttachment } from '../../../shared/aichat';

export const AICHAT_TEXT_EXTENSIONS = new Set([
  'md', 'markdown', 'txt', 'json', 'jsonl', 'srt', 'vtt', 'ass', 'sub',
  'csv', 'tsv', 'yaml', 'yml', 'xml', 'html', 'htm', 'css', 'svg',
  'js', 'mjs', 'cjs', 'ts', 'tsx', 'jsx', 'py', 'sh', 'sql', 'ini', 'conf', 'env', 'log', 'toml',
]);

export const AICHAT_FILE_ACCEPT =
  'image/*,.jpg,.jpeg,.png,.webp,.gif,.heic,.heif,.zip,.md,.markdown,.json,.srt,.vtt,.txt,.csv,.tsv,.yaml,.yml,.xml,.log,.ts,.tsx,.js,.py,.sql,.html,.css';

const MAX_ZIP_BYTES = 25 * 1024 * 1024;
const MAX_SINGLE_TEXT_BYTES = 8 * 1024 * 1024;
const MAX_ZIP_ENTRIES_INSPECTED = 200;
const MAX_FILES_PER_ZIP = 20;
const MAX_CHARS_PER_FILE = 45_000;
const MAX_TOTAL_CHARS = 120_000;

export function getExtension(filename: string): string {
  const clean = filename.trim().toLowerCase();
  const dot = clean.lastIndexOf('.');
  return dot > 0 ? clean.slice(dot + 1) : '';
}

export function isImageFile(file: File): boolean {
  if (file.type.startsWith('image/')) return true;
  return /^(jpg|jpeg|png|webp|gif|bmp|avif|heic|heif)$/i.test(getExtension(file.name));
}

export function isZipFile(file: File): boolean {
  if (file.type === 'application/zip' || file.type === 'application/x-zip-compressed') return true;
  return getExtension(file.name) === 'zip';
}

export function isSupportedTextFile(filename: string, mimeType = ''): boolean {
  const ext = getExtension(filename);
  if (AICHAT_TEXT_EXTENSIONS.has(ext)) return true;
  if (mimeType.startsWith('text/')) return true;
  if (mimeType === 'application/json' || mimeType === 'application/xml' || mimeType === 'application/x-subrip') {
    return true;
  }
  return false;
}

export function sanitizeZipEntryPath(rawPath: string): string | null {
  const normalized = rawPath.replace(/\\/g, '/').replace(/[\u0000-\u001f\u007f]/g, '').trim();
  if (!normalized || normalized.endsWith('/') || normalized.startsWith('/') || /^[a-zA-Z]:/.test(normalized)) {
    return null;
  }
  const parts = normalized.split('/').filter((segment) => segment.length > 0 && segment !== '.');
  if (!parts.length) return null;
  if (parts.some((segment) => segment === '..')) return null;
  if (parts[0] === '__MACOSX' || parts.includes('.git') || parts.includes('node_modules')) return null;
  const base = parts[parts.length - 1];
  if (base === '.DS_Store' || base.startsWith('._')) return null;
  return parts.join('/');
}

/**
 * Compacts large SRT/VTT subtitle files so ~3x more dialogue fits in the LLM context
 * while preserving exact start timestamps for scene/moment analysis.
 */
export function compactSubtitleText(raw: string, maxChars: number): { text: string; truncated: boolean } {
  const normalized = raw.replace(/\r\n/g, '\n').trim();
  if (normalized.length <= maxChars) {
    return { text: normalized, truncated: false };
  }
  const blocks = normalized.split(/\n{2,}/);
  const compactLines: string[] = [];
  for (const block of blocks) {
    const lines = block.split('\n').map((line) => line.trim()).filter(Boolean);
    if (!lines.length) continue;
    const timeLine = lines.find((line) => line.includes('-->'));
    const startTs = timeLine ? timeLine.split('-->')[0].trim().replace(/,\d+$/, '') : '';
    const textLines = lines.filter((line) => !/^\d+$/.test(line) && !line.includes('-->') && line !== 'WEBVTT');
    if (!textLines.length) continue;
    const dialogue = textLines.join(' ').replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
    if (!dialogue) continue;
    compactLines.push(startTs ? `[${startTs}] ${dialogue}` : dialogue);
  }
  const joined = compactLines.join('\n');
  if (joined.length <= maxChars) {
    return { text: joined, truncated: false };
  }
  return {
    text: joined.slice(0, maxChars) + '\n... [subtítulos recortados por límite de tamaño]',
    truncated: true,
  };
}

function filePriority(safePath: string): number {
  const lower = safePath.toLowerCase();
  const base = lower.split('/').pop() || lower;
  if (base === 'readme.md' || base === 'instructions.md') return 0;
  if (base === 'manifest.json' || base === 'movie_metadata.json') return 1;
  if (lower.endsWith('.md') || lower.endsWith('.markdown')) return 2;
  if (lower.endsWith('.json')) return 3;
  if (lower.endsWith('.srt') || lower.endsWith('.vtt')) return 4;
  if (lower.endsWith('.txt')) return 5;
  return 6;
}

export async function extractAttachmentsFromZipBuffer(
  buffer: ArrayBuffer | Uint8Array,
  archiveName: string,
): Promise<{ attachments: AiChatAttachment[]; skippedCount: number }> {
  if (buffer.byteLength > MAX_ZIP_BYTES) {
    throw new Error('El archivo .zip supera el límite de 25 MB.');
  }
  const zip = await JSZip.loadAsync(buffer);
  const candidateEntries: Array<{ safePath: string; entry: JSZip.JSZipObject }> = [];
  let inspected = 0;
  let skippedCount = 0;

  for (const [rawPath, entry] of Object.entries(zip.files)) {
    if (entry.dir) continue;
    inspected += 1;
    if (inspected > MAX_ZIP_ENTRIES_INSPECTED) {
      skippedCount += 1;
      continue;
    }
    const safePath = sanitizeZipEntryPath(rawPath);
    if (!safePath || !isSupportedTextFile(safePath)) {
      skippedCount += 1;
      continue;
    }
    candidateEntries.push({ safePath, entry });
  }

  candidateEntries.sort((a, b) => {
    const prioDiff = filePriority(a.safePath) - filePriority(b.safePath);
    return prioDiff !== 0 ? prioDiff : a.safePath.localeCompare(b.safePath);
  });

  const attachments: AiChatAttachment[] = [];
  let totalChars = 0;

  for (const { safePath, entry } of candidateEntries.slice(0, MAX_FILES_PER_ZIP)) {
    const remaining = MAX_TOTAL_CHARS - totalChars;
    if (remaining <= 200) {
      skippedCount += 1;
      continue;
    }
    const rawText = await entry.async('string');
    if (rawText.includes('\u0000')) {
      skippedCount += 1;
      continue;
    }
    const ext = getExtension(safePath);
    const cap = Math.min(MAX_CHARS_PER_FILE, remaining);
    let content: string;
    let truncated = false;
    if (ext === 'srt' || ext === 'vtt') {
      const compacted = compactSubtitleText(rawText, cap);
      content = compacted.text;
      truncated = compacted.truncated;
    } else {
      const trimmed = rawText.trim();
      truncated = trimmed.length > cap;
      content = truncated ? trimmed.slice(0, cap) : trimmed;
    }
    if (!content) continue;
    totalChars += content.length;
    attachments.push({
      name: safePath,
      content,
      sizeBytes: rawText.length,
      sourceArchive: archiveName,
      truncated: truncated || undefined,
    });
  }

  if (!attachments.length) {
    throw new Error('El .zip no contiene archivos de texto legibles (.md, .json, .srt, .txt, código).');
  }

  return { attachments, skippedCount };
}

export async function readTextAttachmentFile(file: File): Promise<AiChatAttachment> {
  if (file.size > MAX_SINGLE_TEXT_BYTES) {
    throw new Error(`El archivo ${file.name} supera el límite de 8 MB.`);
  }
  const rawText = await file.text();
  if (rawText.includes('\u0000')) {
    throw new Error(`El archivo ${file.name} parece binario y no se puede leer como texto.`);
  }
  const ext = getExtension(file.name);
  let content: string;
  let truncated = false;
  if (ext === 'srt' || ext === 'vtt') {
    const compacted = compactSubtitleText(rawText, MAX_CHARS_PER_FILE);
    content = compacted.text;
    truncated = compacted.truncated;
  } else {
    const trimmed = rawText.trim();
    truncated = trimmed.length > MAX_CHARS_PER_FILE;
    content = truncated ? trimmed.slice(0, MAX_CHARS_PER_FILE) : trimmed;
  }
  if (!content) {
    throw new Error(`El archivo ${file.name} está vacío.`);
  }
  return {
    name: file.name,
    content,
    sizeBytes: file.size || rawText.length,
    truncated: truncated || undefined,
  };
}
