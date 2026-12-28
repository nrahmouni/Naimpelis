import type { AiChatAttachment } from '../../../shared/aichat.ts';

export const AICHAT_MAX_ATTACHMENTS = 24;
export const AICHAT_MAX_FILE_CHARS = 45_000;
export const AICHAT_MAX_TOTAL_ATTACHMENT_CHARS = 120_000;
export const AICHAT_COMPACT_TOTAL_CHARS = 14_000;

export function sanitizeAttachmentName(raw: string): string {
  const normalized = raw
    .replace(/\\/g, '/')
    .replace(/[\u0000-\u001f\u007f]/g, '')
    .trim();
  const safeParts = normalized
    .split('/')
    .map((segment) => segment.trim())
    .filter((segment) => segment && segment !== '.' && segment !== '..');
  const joined = safeParts.join('/').slice(0, 140);
  return joined || 'archivo.txt';
}

export function sanitizeAiChatAttachments(raw: unknown): AiChatAttachment[] {
  if (!Array.isArray(raw)) return [];
  const out: AiChatAttachment[] = [];
  let totalChars = 0;

  for (const item of raw.slice(0, AICHAT_MAX_ATTACHMENTS)) {
    if (!item || typeof item !== 'object') continue;
    const record = item as {
      name?: unknown;
      content?: unknown;
      sizeBytes?: unknown;
      sourceArchive?: unknown;
      truncated?: unknown;
    };
    if (typeof record.name !== 'string' || typeof record.content !== 'string') continue;
    const remaining = AICHAT_MAX_TOTAL_ATTACHMENT_CHARS - totalChars;
    if (remaining <= 200) break;

    const name = sanitizeAttachmentName(record.name);
    const cleaned = record.content.replace(/\u0000/g, '').trim();
    if (!cleaned) continue;

    const allowedChars = Math.min(AICHAT_MAX_FILE_CHARS, remaining);
    const wasTruncated = Boolean(record.truncated) || cleaned.length > allowedChars;
    const content = cleaned.length > allowedChars ? cleaned.slice(0, allowedChars) : cleaned;
    totalChars += content.length;

    const attachment: AiChatAttachment = {
      name,
      content,
      truncated: wasTruncated || undefined,
    };
    if (typeof record.sizeBytes === 'number' && Number.isFinite(record.sizeBytes) && record.sizeBytes >= 0) {
      attachment.sizeBytes = Math.round(record.sizeBytes);
    }
    if (typeof record.sourceArchive === 'string' && record.sourceArchive.trim()) {
      attachment.sourceArchive = sanitizeAttachmentName(record.sourceArchive);
    }
    out.push(attachment);
  }

  return out;
}

export function formatAttachmentsForContext(
  attachments: AiChatAttachment[],
  options?: { maxTotalChars?: number },
): string {
  if (!attachments.length) return '';
  const budget = Math.max(2_000, options?.maxTotalChars ?? AICHAT_MAX_TOTAL_ATTACHMENT_CHARS);
  const perFileCap = Math.max(1_000, Math.floor(budget / Math.min(attachments.length, 4)));

  const headerLines = [
    'ARCHIVOS ADJUNTOS REALES DEL USUARIO (disponibles directamente en este contexto; úsalos como fuente primaria sin decir que no tienes acceso a archivos):',
    'Nota de entregables: Si el usuario solicita archivos descargables (.json, .md, .srt, .txt, .zip), entrega cada archivo en un bloque de código etiquetado con su nombre, por ejemplo ```json:script_v4.json o ```markdown:README.md — la interfaz de AICHAT permite al usuario descargar cada archivo individualmente o todos juntos en un .zip.',
    `Archivos incluidos (${attachments.length}): ${attachments.map((item) => item.name).join(', ')}`,
  ];

  const blocks: string[] = [headerLines.join('\n')];
  let used = 0;

  for (const file of attachments) {
    const remaining = budget - used;
    if (remaining <= 240) {
      blocks.push(`<<<FILE: ${file.name} (omitido por límite de contexto del modelo)>>>`);
      continue;
    }
    const maxLen = Math.min(file.content.length, perFileCap, remaining);
    const body = file.content.slice(0, maxLen);
    const truncated = Boolean(file.truncated) || maxLen < file.content.length;
    const origin = file.sourceArchive ? ` · origen: ${file.sourceArchive}` : '';
    const truncNote = truncated ? ' · [recortado por longitud]' : '';
    blocks.push(`<<<FILE: ${file.name}${origin}${truncNote}>>>\n${body}\n<<<END FILE: ${file.name}>>>`);
    used += body.length;
  }

  return blocks.join('\n\n');
}
