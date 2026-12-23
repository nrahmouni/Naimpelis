/**
 * @module server/services/screenplay/screenplayParser
 * @description Deterministic multi-format screenplay parser, cleaner, classifier, and relevance scorer.
 * Supports PDF (pure JS text streams + optional local pdftotext/tesseract), HTML, TXT, FDX, Fountain, and DOCX.
 * Zero AI calls. Zero external paid APIs.
 */

import crypto from 'crypto';
import { execFile } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';
import zlib from 'zlib';
import JSZip from 'jszip';
import {
  getDocumentTypeLabel,
  type ScreenplayClassificationResult,
  type ScreenplayDialogueLine,
  type ScreenplayDocumentType,
  type ScreenplayFileFormat,
  type ScreenplayMovieQuery,
  type ScreenplayParsedScene,
  type ScreenplayQualityFlags,
} from '../../../shared/screenplayTypes.ts';

export const MAX_SCREENPLAY_FILE_BYTES = 18 * 1024 * 1024; // 18 MB
export const MAX_SCREENPLAY_TEXT_CHARS = 1_200_000;

const SLUGLINE_RE =
  /^\s*(?:\d+[A-Z]?\.?\s+)?((?:INT\.?\/EXT\.?|EXT\.?\/INT\.?|I\/E\.?|INT\.?|EXT\.?|EST\.?)\s+[^\n]{2,140})$/i;
const SCENE_TRANSITION_RE =
  /^\s*(?:FADE IN:|FADE OUT\.?|CUT TO:|SMASH CUT TO:|MATCH CUT TO:|DISSOLVE TO:|IRIS OUT\.?|THE END\.?|CONTINUES:?|CONTINUED:?|INTERCUT:?)\s*$/i;
const CHARACTER_CUE_RE =
  /^[A-ZÁÉÍÓÚÑÜ][A-ZÁÉÍÓÚÑÜ0-9 .'\-()\/]{1,42}$/;
const SRT_TIMESTAMP_LINE_RE =
  /^\d{2}:\d{2}:\d{2}[.,]\d{3}\s*-->\s*\d{2}:\d{2}:\d{2}[.,]\d{3}/;
const EMOTIONAL_WORDS_RE =
  /\b(whispers?|shouts?|screams?|sobs?|crying|cries|tears?|trembling|shaken|terrified|panicked|angry|furious|stunned|shocked|smiles?|grins?|laughs?|stares?|hesitates?|breathless|exhausted|desperate|susurra|grita|llora|lágrimas|temblando|aterrorizad[oa]|enfadad[oa]|sorprendid[oa]|sonríe|ríe|duda|desesperad[oa]|silencio)\b/i;
const NON_CHARACTER_HEADINGS = new Set<string>([
  'FADE IN',
  'FADE OUT',
  'CUT TO',
  'SMASH CUT TO',
  'DISSOLVE TO',
  'MATCH CUT TO',
  'THE END',
  'CONTINUED',
  'MORE',
  'OMITTED',
  'SUPER',
  'TITLE',
  'CHYRON',
  'MONTAGE',
  'SERIES OF SHOTS',
  'BACK TO SCENE',
  'LATER',
  'CONTINUOUS',
  'INTERCUT',
  'BEGIN FLASHBACK',
  'END FLASHBACK',
  'FLASHBACK',
  'END MONTAGE',
  'ACT ONE',
  'ACT TWO',
  'ACT THREE',
  'TEASER',
  'TAG',
]);

const SPANISH_STOPWORDS = new Set([
  'el', 'la', 'los', 'las', 'de', 'del', 'que', 'en', 'un', 'una', 'por', 'con', 'para', 'no', 'es', 'al', 'se', 'como', 'más', 'pero', 'su', 'sus', 'esta', 'este', 'está', 'están', 'hay', 'todo', 'muy', 'cuando', 'sobre', 'entre',
]);
const ENGLISH_STOPWORDS = new Set([
  'the', 'and', 'of', 'to', 'in', 'is', 'that', 'for', 'it', 'on', 'with', 'as', 'his', 'her', 'at', 'be', 'from', 'but', 'not', 'have', 'this', 'are', 'you', 'was', 'he', 'she', 'they', 'we', 'all', 'what', 'when',
]);

export function normalizeUtf8Text(raw: string): string {
  return String(raw || '')
    .replace(/^\uFEFF/, '')
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .replace(/\u00A0/g, ' ')
    .replace(/[“”]/g, '"')
    .replace(/[‘’]/g, "'")
    .replace(/[ \t]+$/gm, '')
    .replace(/\n{4,}/g, '\n\n\n')
    .trim()
    .slice(0, MAX_SCREENPLAY_TEXT_CHARS);
}

export function computeContentHash(text: string): string {
  const canonical = normalizeUtf8Text(text)
    .toLowerCase()
    .replace(/\s+/g, ' ');
  return crypto.createHash('sha256').update(canonical, 'utf8').digest('hex');
}

export function detectLanguageDeterministic(text: string): string {
  const tokens = text
    .slice(0, 24_000)
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .match(/[a-z]{2,15}/g);
  if (!tokens || tokens.length === 0) return 'en';
  let esHits = 0;
  let enHits = 0;
  for (const t of tokens) {
    if (SPANISH_STOPWORDS.has(t)) esHits += 1;
    if (ENGLISH_STOPWORDS.has(t)) enHits += 1;
  }
  if (esHits > enHits * 1.15 && esHits >= 12) return 'es';
  if (enHits >= 10) return 'en';
  return esHits > enHits ? 'es' : 'en';
}

export function detectScreenplayFormat(opts: {
  fileName?: string;
  mimeType?: string;
  buffer?: Buffer;
  url?: string;
}): ScreenplayFileFormat {
  const mime = String(opts.mimeType || '').toLowerCase();
  const fileName = String(opts.fileName || '').trim().toLowerCase();
  const url = String(opts.url || '').trim().toLowerCase();
  const ref = `${fileName} ${url}`.trim();
  const head = opts.buffer ? opts.buffer.subarray(0, 32) : null;
  const hasExt = (extPattern: string) =>
    new RegExp(`\\.(?:${extPattern})(?:[?#\\s]|$)`, 'i').test(ref);

  if (head && head.length >= 5 && head.subarray(0, 5).toString('latin1') === '%PDF-') {
    return 'pdf';
  }
  if (mime.includes('pdf') || hasExt('pdf')) return 'pdf';
  if (mime.includes('wordprocessingml') || hasExt('docx')) {
    return 'docx';
  }
  if (head && head.length >= 4 && head[0] === 0x50 && head[1] === 0x4b && /\.docx/i.test(ref)) {
    return 'docx';
  }
  if (hasExt('fdx') || mime.includes('finaldraft')) return 'fdx';
  if (hasExt('fountain|spmd')) return 'fountain';
  if (hasExt('srt') || mime.includes('subrip')) return 'srt';
  if (mime.includes('html') || hasExt('html?')) return 'html';
  if (mime.includes('plain') || hasExt('txt')) return 'txt';

  if (opts.buffer) {
    const sample = opts.buffer.subarray(0, 1024).toString('utf8').trimStart();
    if (/^<\?xml|<FinalDraft/i.test(sample) && /<FinalDraft/i.test(sample)) return 'fdx';
    if (/^<!doctype\s+html|^<html/i.test(sample)) return 'html';
    if (/^\d+\s*\n\d{2}:\d{2}:\d{2}[.,]\d{3}\s*-->/.test(sample)) return 'srt';
  }

  return 'unknown';
}

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&#(\d+);/g, (_m, n) => {
      const code = Number.parseInt(n, 10);
      return Number.isFinite(code) && code > 0 && code < 0x10ffff
        ? String.fromCodePoint(code)
        : ' ';
    })
    .replace(/&#x([0-9a-f]+);/gi, (_m, h) => {
      const code = Number.parseInt(h, 16);
      return Number.isFinite(code) && code > 0 && code < 0x10ffff
        ? String.fromCodePoint(code)
        : ' ';
    });
}

export function extractTextFromHtml(html: string): string {
  let cleaned = String(html || '');
  // Prefer <pre> screenplay block (IMSDb / DailyScript standard!)
  const preMatches = [...cleaned.matchAll(/<pre\b[^>]*>([\s\S]*?)<\/pre>/gi)];
  const bestPre = preMatches
    .map((m) => m[1] || '')
    .sort((a, b) => b.length - a.length)[0];
  if (bestPre && bestPre.length > 2_000) {
    cleaned = bestPre
      .replace(/<script\b[\s\S]*?<\/script>/gi, '')
      .replace(/<style\b[\s\S]*?<\/style>/gi, '')
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<\/?(?:b|i|u|span|font|a|em|strong|td|tr|div|p)[^>]*>/gi, (tag) =>
        /^<\/(?:p|div|tr)/i.test(tag) ? '\n' : ''
      )
      .replace(/<[^>]+>/g, '');
    return normalizeUtf8Text(decodeHtmlEntities(cleaned));
  }

  // Otherwise strip chrome (scripts, styles, nav, headers, footers, ads, forms)
  cleaned = cleaned
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<(script|style|noscript|svg|iframe|nav|header|footer|aside|form|button)\b[\s\S]*?<\/\1>/gi, '\n')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|li|tr|h[1-6]|blockquote|pre)>/gi, '\n')
    .replace(/<[^>]+>/g, '');

  const decoded = decodeHtmlEntities(cleaned);
  return stripBoilerplateLines(normalizeUtf8Text(decoded));
}

export function extractTextFromFdx(xml: string): string {
  const paragraphs = [...String(xml || '').matchAll(/<Paragraph\b([^>]*)>([\s\S]*?)<\/Paragraph>/gi)];
  if (paragraphs.length === 0) {
    return normalizeUtf8Text(decodeHtmlEntities(String(xml || '').replace(/<[^>]+>/g, '\n')));
  }
  const outLines: string[] = [];
  for (const match of paragraphs) {
    const attrs = match[1] || '';
    const inner = match[2] || '';
    const typeMatch = attrs.match(/\bType="([^"]+)"/i);
    const paraType = (typeMatch?.[1] || '').toLowerCase();
    const texts = [...inner.matchAll(/<Text\b[^>]*>([\s\S]*?)<\/Text>/gi)]
      .map((t) => decodeHtmlEntities((t[1] || '').replace(/<[^>]+>/g, '')))
      .join('');
    const line = texts.replace(/\s+/g, ' ').trim();
    if (!line) continue;

    if (paraType.includes('scene heading')) {
      outLines.push('', line.toUpperCase());
    } else if (paraType === 'character') {
      outLines.push('', `                    ${line.toUpperCase()}`);
    } else if (paraType === 'parenthetical') {
      outLines.push(`               ${line.startsWith('(') ? line : `(${line})`}`);
    } else if (paraType === 'dialogue') {
      outLines.push(`          ${line}`);
    } else if (paraType === 'transition') {
      outLines.push('', `                                        ${line.toUpperCase()}`);
    } else {
      outLines.push('', line);
    }
  }
  return normalizeUtf8Text(outLines.join('\n'));
}

export function extractTextFromFountain(fountain: string): string {
  let text = normalizeUtf8Text(fountain);
  // Remove Fountain boneyard comments /* ... */ and notes [[ ... ]]
  text = text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\[\[[\s\S]*?\]\]/g, '');
  // Convert forced scene headings (.INT. ROOM) -> INT. ROOM
  const lines = text.split('\n').map((raw) => {
    const trimmed = raw.trim();
    if (/^\.[A-Za-z0-9]/.test(trimmed) && !trimmed.startsWith('..')) {
      return trimmed.slice(1).toUpperCase();
    }
    if (/^@[A-Za-z]/.test(trimmed)) {
      return `                    ${trimmed.slice(1).toUpperCase()}`;
    }
    if (/^>.*<$/.test(trimmed)) {
      return trimmed.slice(1, -1).trim();
    }
    if (/^>/.test(trimmed)) {
      return `                                        ${trimmed.slice(1).trim().toUpperCase()}`;
    }
    return raw.replace(/\*\*\*|\*\*|\*/g, '');
  });
  return normalizeUtf8Text(lines.join('\n'));
}

export async function extractTextFromDocxBuffer(buf: Buffer): Promise<string> {
  const zip = await JSZip.loadAsync(buf);
  const docXml = await zip.file('word/document.xml')?.async('string');
  if (!docXml) {
    throw new Error('El archivo DOCX no contiene word/document.xml válido.');
  }
  const paragraphs = docXml.split(/<\/w:p>/i);
  const lines: string[] = [];
  for (const para of paragraphs) {
    const runs = [...para.matchAll(/<w:t\b[^>]*>([\s\S]*?)<\/w:t>/gi)]
      .map((m) => decodeHtmlEntities(m[1] || ''))
      .join('');
    const clean = runs.replace(/\s+/g, ' ').trim();
    if (clean) lines.push(clean);
  }
  return normalizeUtf8Text(lines.join('\n'));
}

function unescapePdfLiteral(raw: string): string {
  return raw
    .replace(/\\n/g, '\n')
    .replace(/\\r/g, '\r')
    .replace(/\\t/g, '\t')
    .replace(/\\b/g, '')
    .replace(/\\f/g, '\n')
    .replace(/\\\(/g, '(')
    .replace(/\\\)/g, ')')
    .replace(/\\\\/g, '\\')
    .replace(/\\([0-7]{1,3})/g, (_m, oct) => {
      const code = Number.parseInt(oct, 8);
      return Number.isFinite(code) && code >= 32 && code < 256
        ? String.fromCharCode(code)
        : ' ';
    });
}

function extractPdfOperatorsText(content: string): string {
  const pieces: string[] = [];
  const textBlocks = [...content.matchAll(/BT\b([\s\S]*?)\bET\b/g)];
  const targets = textBlocks.length > 0 ? textBlocks.map((b) => b[1]) : [content];

  for (const block of targets) {
    const lineChunks: string[] = [];
    const tjRegex = /\(([^()\\]*(?:\\.[^()\\]*)*)\)\s*Tj|\[([\s\S]*?)\]\s*TJ|\bT\*\b|(-?\d+(?:\.\d+)?)\s+(-?\d+(?:\.\d+)?)\s+Td/g;
    let m: RegExpExecArray | null;
    while ((m = tjRegex.exec(block)) !== null) {
      if (m[1] !== undefined) {
        lineChunks.push(unescapePdfLiteral(m[1]));
      } else if (m[2] !== undefined) {
        const arr = m[2];
        const parts = [...arr.matchAll(/\(([^()\\]*(?:\\.[^()\\]*)*)\)|(-?\d+(?:\.\d+)?)/g)];
        let joined = '';
        for (const p of parts) {
          if (p[1] !== undefined) {
            joined += unescapePdfLiteral(p[1]);
          } else if (p[2] !== undefined && Number(p[2]) < -180) {
            joined += ' ';
          }
        }
        lineChunks.push(joined);
      } else if (m[4] !== undefined) {
        const dy = Number(m[4]);
        if (Number.isFinite(dy) && Math.abs(dy) >= 6) {
          lineChunks.push('\n');
        } else {
          lineChunks.push(' ');
        }
      } else {
        lineChunks.push('\n');
      }
    }
    const merged = lineChunks.join('').replace(/[ \t]{2,}/g, ' ').trim();
    if (merged) pieces.push(merged);
  }
  return pieces.join('\n');
}

function tryExecLocalTool(
  bin: string,
  args: string[],
  timeoutMs = 15_000
): Promise<string | null> {
  return new Promise((resolve) => {
    execFile(bin, args, { timeout: timeoutMs, maxBuffer: 8 * 1024 * 1024 }, (err, stdout) => {
      if (err) {
        resolve(null);
        return;
      }
      const out = String(stdout || '').trim();
      resolve(out.length > 0 ? out : null);
    });
  });
}

/**
 * Extracts text from a PDF buffer without heavy dependencies.
 * Order:
 * 1. Host `pdftotext` if installed (layout-preserving, best for screenplays).
 * 2. Pure-JS FlateDecode content stream extractor (handles standard screenplay PDFs).
 * 3. Optional local OCR via `pdftoppm` + `tesseract` if requested and available.
 */
export async function extractTextFromPdfBuffer(
  buf: Buffer,
  opts?: { allowLocalOcr?: boolean }
): Promise<{ text: string; ocrUsed: boolean; ocrRecommended: boolean }> {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cinestudio-pdf-'));
  const pdfPath = path.join(tmpDir, 'input.pdf');
  try {
    fs.writeFileSync(pdfPath, buf);
    const pdftotextOut = await tryExecLocalTool('pdftotext', ['-layout', pdfPath, '-'], 20_000);
    if (pdftotextOut && pdftotextOut.length > 300) {
      return {
        text: normalizeUtf8Text(pdftotextOut),
        ocrUsed: false,
        ocrRecommended: false,
      };
    }

    // Pure-JS stream inflate fallback
    const latin = buf.toString('latin1');
    const extractedChunks: string[] = [];
    const streamRe = /stream\r?\n([\s\S]*?)\r?\nendstream/g;
    let match: RegExpExecArray | null;
    while ((match = streamRe.exec(latin)) !== null) {
      const streamStart = match.index + match[0].indexOf(match[1]);
      const rawSlice = buf.subarray(streamStart, streamStart + match[1].length);
      let decoded = '';
      try {
        decoded = zlib.inflateSync(rawSlice).toString('latin1');
      } catch {
        try {
          decoded = zlib.inflateRawSync(rawSlice).toString('latin1');
        } catch {
          decoded = match[1];
        }
      }
      if (decoded.includes('BT') || decoded.includes('Tj') || decoded.includes('TJ')) {
        const piece = extractPdfOperatorsText(decoded);
        if (piece.length > 8) extractedChunks.push(piece);
      }
    }

    const combined = normalizeUtf8Text(extractedChunks.join('\n'));
    if (combined.length >= 250) {
      return {
        text: combined,
        ocrUsed: false,
        ocrRecommended: false,
      };
    }

    if (opts?.allowLocalOcr) {
      const ppmOk = await tryExecLocalTool('pdftoppm', ['-png', '-r', '150', '-l', '30', pdfPath, path.join(tmpDir, 'page')], 25_000);
      if (ppmOk !== null || fs.readdirSync(tmpDir).some((f) => f.endsWith('.png'))) {
        const pages = fs
          .readdirSync(tmpDir)
          .filter((f) => f.endsWith('.png'))
          .sort()
          .slice(0, 30);
        const ocrTexts: string[] = [];
        for (const pageFile of pages) {
          const ocrOut = await tryExecLocalTool('tesseract', [path.join(tmpDir, pageFile), 'stdout'], 12_000);
          if (ocrOut) ocrTexts.push(ocrOut);
        }
        const ocrCombined = normalizeUtf8Text(ocrTexts.join('\n\n'));
        if (ocrCombined.length >= 100) {
          return { text: ocrCombined, ocrUsed: true, ocrRecommended: false };
        }
      }
    }

    return {
      text: combined,
      ocrUsed: false,
      ocrRecommended: combined.length < 250,
    };
  } finally {
    try {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    } catch {
      // ignore cleanup
    }
  }
}

export function stripBoilerplateLines(raw: string): string {
  const lines = normalizeUtf8Text(raw).split('\n');
  const out: string[] = [];
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) {
      out.push('');
      continue;
    }
    if (
      /^(cookie policy|privacy policy|terms of service|accept all cookies|subscribe to|follow us on|copyright ©|all rights reserved|back to (?:top|scripts|index)|home\s*\|\s*|advertisement|sponsored)/i.test(
        trimmed
      )
    ) {
      continue;
    }
    if (/^(imsdb|scriptslug|simplyscripts|scripts\.com|dailyscript)\b.*(menu|search|login|sign in)/i.test(trimmed)) {
      continue;
    }
    out.push(line);
  }
  return normalizeUtf8Text(out.join('\n'));
}

export async function extractScreenplayTextFromBuffer(opts: {
  buffer: Buffer;
  format: ScreenplayFileFormat;
  allowLocalOcr?: boolean;
}): Promise<{ text: string; ocrUsed: boolean; ocrRecommended: boolean }> {
  if (opts.buffer.length > MAX_SCREENPLAY_FILE_BYTES) {
    throw new Error('El archivo excede el límite permitido de 18 MB.');
  }

  switch (opts.format) {
    case 'pdf':
      return extractTextFromPdfBuffer(opts.buffer, { allowLocalOcr: opts.allowLocalOcr });
    case 'docx':
      return {
        text: await extractTextFromDocxBuffer(opts.buffer),
        ocrUsed: false,
        ocrRecommended: false,
      };
    case 'fdx':
      return {
        text: extractTextFromFdx(opts.buffer.toString('utf8')),
        ocrUsed: false,
        ocrRecommended: false,
      };
    case 'fountain':
      return {
        text: extractTextFromFountain(opts.buffer.toString('utf8')),
        ocrUsed: false,
        ocrRecommended: false,
      };
    case 'html':
      return {
        text: extractTextFromHtml(opts.buffer.toString('utf8')),
        ocrUsed: false,
        ocrRecommended: false,
      };
    default:
      return {
        text: stripBoilerplateLines(opts.buffer.toString('utf8')),
        ocrUsed: false,
        ocrRecommended: false,
      };
  }
}

function cleanCharacterName(raw: string): string {
  return raw
    .trim()
    .replace(/\s*\([^)]*\)\s*/g, ' ')
    .replace(/\s*(?:V\.O\.|O\.S\.|O\.C\.|CONT'D|CONT)\s*$/i, '')
    .replace(/[^A-ZÁÉÍÓÚÑÜ0-9 .'\-]/gi, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toUpperCase();
}

function looksLikeCharacterCue(trimmed: string, rawLine: string, nextTrimmed?: string): boolean {
  if (!trimmed || trimmed.length < 2 || trimmed.length > 42) return false;
  if (!CHARACTER_CUE_RE.test(trimmed)) return false;
  if (SLUGLINE_RE.test(trimmed) || SCENE_TRANSITION_RE.test(trimmed)) return false;
  const cleaned = cleanCharacterName(trimmed);
  if (!cleaned || NON_CHARACTER_HEADINGS.has(cleaned)) return false;
  if (/^\d+$/.test(cleaned) || /[.,;!?]$/.test(trimmed)) return false;
  if (!nextTrimmed || nextTrimmed.length === 0) return false;
  if (SLUGLINE_RE.test(nextTrimmed)) return false;
  // Exclude common sentence-only headers or uppercase action emphasis lines unless indented or short
  const indent = rawLine.length - rawLine.trimStart().length;
  const words = cleaned.split(/\s+/).filter(Boolean);
  if (words.length > 4) return false;
  if (indent >= 8) return true;
  // Accept unindented uppercase character cue when followed immediately by mixed-case dialogue or parenthetical
  return (
    nextTrimmed.startsWith('(') ||
    (/[a-záéíóúñ]/.test(nextTrimmed) && !/^[A-Z0-9 .'\-:]+$/.test(nextTrimmed))
  );
}

function parseSluglineMeta(heading: string): {
  intExt: ScreenplayParsedScene['intExt'];
  location: string;
  timeOfDay?: string;
} {
  const clean = heading.replace(/^\d+[A-Z]?\.?\s+/, '').replace(/\s+\d+[A-Z]?$/, '').trim();
  let intExt: ScreenplayParsedScene['intExt'] = 'OTHER';
  let rest = clean;
  if (/^INT\.?\/EXT\.?\s+/i.test(clean) || /^I\/E\.?\s+/i.test(clean)) {
    intExt = 'INT/EXT';
    rest = clean.replace(/^(?:INT\.?\/EXT\.?|I\/E\.?)\s+/i, '');
  } else if (/^EXT\.?\/INT\.?\s+/i.test(clean)) {
    intExt = 'EXT/INT';
    rest = clean.replace(/^EXT\.?\/INT\.?\s+/i, '');
  } else if (/^INT\.?\s+/i.test(clean)) {
    intExt = 'INT';
    rest = clean.replace(/^INT\.?\s+/i, '');
  } else if (/^EXT\.?\s+/i.test(clean) || /^EST\.?\s+/i.test(clean)) {
    intExt = 'EXT';
    rest = clean.replace(/^(?:EXT\.?|EST\.?)\s+/i, '');
  }

  const dashParts = rest.split(/\s+[-–—]\s+/);
  const location = (dashParts[0] || rest).trim();
  const timeOfDay =
    dashParts.length > 1 ? dashParts.slice(1).join(' - ').trim() : undefined;
  return { intExt, location, timeOfDay };
}

export function parseScreenplayStructure(rawText: string): {
  scenes: ScreenplayParsedScene[];
  characters: string[];
  cleanMarkdown: string;
} {
  const text = normalizeUtf8Text(rawText);
  const lines = text.split('\n');
  const scenes: ScreenplayParsedScene[] = [];
  const characterSet = new Set<string>();

  let currentScene: ScreenplayParsedScene | null = null;
  let pendingCharacter: string | null = null;
  let pendingParenthetical: string | undefined;
  let dialogueOrder = 0;

  const ensureScene = (heading: string): ScreenplayParsedScene => {
    const meta = parseSluglineMeta(heading);
    const num = scenes.length + 1;
    const sc: ScreenplayParsedScene = {
      sceneId: `sc_${String(num).padStart(3, '0')}`,
      sceneNumber: num,
      heading: heading.trim(),
      intExt: meta.intExt,
      location: meta.location || heading.trim(),
      ...(meta.timeOfDay ? { timeOfDay: meta.timeOfDay } : {}),
      characters: [],
      actionLines: [],
      actionSummary: '',
      emotionalNotes: [],
      nonDialogueBeats: [],
      dialogues: [],
      wordCount: 0,
    };
    scenes.push(sc);
    return sc;
  };

  for (let i = 0; i < lines.length; i += 1) {
    const rawLine = lines[i];
    const trimmed = rawLine.trim();

    if (!trimmed) {
      pendingCharacter = null;
      pendingParenthetical = undefined;
      continue;
    }

    // Ignore pure page numbers
    if (/^\d{1,3}\.?$/.test(trimmed)) continue;

    // Slugline
    const slugMatch = SLUGLINE_RE.exec(rawLine);
    if (slugMatch) {
      pendingCharacter = null;
      pendingParenthetical = undefined;
      currentScene = ensureScene(slugMatch[1].trim());
      continue;
    }

    // Inline transcript format "NAME: Dialogue text"
    const colonDialogue = /^([A-ZÁÉÍÓÚÑÜ][A-Za-zÁÉÍÓÚÑÜ0-9 .'\-]{1,28}):\s+(.{2,})$/.exec(trimmed);
    if (
      colonDialogue &&
      !SLUGLINE_RE.test(trimmed) &&
      !SRT_TIMESTAMP_LINE_RE.test(trimmed) &&
      !/^(http|https|note|scene|act|title|written|directed|by|draft|rev|date|fade|cut)/i.test(colonDialogue[1]) &&
      colonDialogue[1] === colonDialogue[1].toUpperCase()
    ) {
      if (!currentScene) currentScene = ensureScene('OPENING / UNHEADERED');
      const charName = cleanCharacterName(colonDialogue[1]);
      if (charName && !NON_CHARACTER_HEADINGS.has(charName)) {
        characterSet.add(charName);
        if (!currentScene.characters.includes(charName)) currentScene.characters.push(charName);
        dialogueOrder += 1;
        currentScene.dialogues.push({
          lineId: `dl_${String(dialogueOrder).padStart(4, '0')}`,
          character: charName,
          text: colonDialogue[2].trim(),
          orderIndex: dialogueOrder,
        });
        currentScene.wordCount += colonDialogue[2].trim().split(/\s+/).length;
        continue;
      }
    }

    if (SCENE_TRANSITION_RE.test(trimmed)) {
      pendingCharacter = null;
      pendingParenthetical = undefined;
      continue;
    }

    // Look ahead to next non-empty line
    let nextTrimmed: string | undefined;
    for (let j = i + 1; j < Math.min(lines.length, i + 3); j += 1) {
      const nt = lines[j].trim();
      if (nt) {
        nextTrimmed = nt;
        break;
      }
    }

    if (looksLikeCharacterCue(trimmed, rawLine, nextTrimmed)) {
      const charName = cleanCharacterName(trimmed);
      if (charName) {
        pendingCharacter = charName;
        pendingParenthetical = undefined;
        characterSet.add(charName);
        if (!currentScene) currentScene = ensureScene('OPENING / UNHEADERED');
        if (!currentScene.characters.includes(charName)) currentScene.characters.push(charName);
        continue;
      }
    }

    if (pendingCharacter) {
      if (/^\([^)]{1,80}\)$/.test(trimmed)) {
        pendingParenthetical = trimmed.slice(1, -1).trim();
        if (currentScene && EMOTIONAL_WORDS_RE.test(trimmed)) {
          currentScene.emotionalNotes.push(`${pendingCharacter}: ${pendingParenthetical}`);
        }
        continue;
      }
      if (!currentScene) currentScene = ensureScene('OPENING / UNHEADERED');
      dialogueOrder += 1;
      // Merge consecutive wrapped dialogue lines from same character block
      const prevDlg = currentScene.dialogues[currentScene.dialogues.length - 1];
      if (prevDlg && prevDlg.character === pendingCharacter && i > 0 && lines[i - 1].trim() !== '' && !looksLikeCharacterCue(lines[i - 1].trim(), lines[i - 1], trimmed)) {
        prevDlg.text = `${prevDlg.text} ${trimmed}`.replace(/\s+/g, ' ').trim();
      } else {
        currentScene.dialogues.push({
          lineId: `dl_${String(dialogueOrder).padStart(4, '0')}`,
          character: pendingCharacter,
          ...(pendingParenthetical ? { parenthetical: pendingParenthetical } : {}),
          text: trimmed,
          orderIndex: dialogueOrder,
        });
      }
      currentScene.wordCount += trimmed.split(/\s+/).length;
      continue;
    }

    // Action line (no dialogue speaker active)
    if (!currentScene) currentScene = ensureScene('OPENING / UNHEADERED');
    currentScene.actionLines.push(trimmed);
    currentScene.wordCount += trimmed.split(/\s+/).length;
    if (EMOTIONAL_WORDS_RE.test(trimmed) && currentScene.emotionalNotes.length < 6) {
      currentScene.emotionalNotes.push(trimmed.slice(0, 180));
    }
  }

  for (const sc of scenes) {
    const joinedAction = sc.actionLines.join(' ').replace(/\s+/g, ' ').trim();
    sc.actionSummary = joinedAction.slice(0, 420);
    if (sc.dialogues.length === 0 && joinedAction.length >= 16) {
      sc.nonDialogueBeats.push(joinedAction.slice(0, 220));
    } else if (sc.actionLines.length >= 3 && sc.actionLines.length > sc.dialogues.length) {
      sc.nonDialogueBeats.push(sc.actionLines.slice(0, 2).join(' ').slice(0, 220));
    }
  }

  // Produce clean, compact Markdown (no redundant whitespace, token-efficient)
  const mdLines: string[] = [];
  for (const sc of scenes.slice(0, 260)) {
    mdLines.push(`### Escena ${sc.sceneNumber}: ${sc.heading}`);
    if (sc.characters.length > 0) {
      mdLines.push(`*Personajes:* ${sc.characters.join(', ')}`);
    }
    if (sc.actionLines.length > 0) {
      mdLines.push(sc.actionLines.join(' ').replace(/\s+/g, ' ').trim().slice(0, 1200));
    }
    for (const dl of sc.dialogues.slice(0, 60)) {
      const paren = dl.parenthetical ? ` *(${dl.parenthetical})*` : '';
      mdLines.push(`**${dl.character}**${paren}: ${dl.text}`);
    }
    mdLines.push('');
  }

  return {
    scenes,
    characters: Array.from(characterSet).slice(0, 120),
    cleanMarkdown: mdLines.join('\n').trim(),
  };
}

function normalizeTitleForMatch(raw?: string): string {
  return String(raw || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

export function computeTitleSimilarity(queryTitle: string, candidateTitle: string): number {
  const a = normalizeTitleForMatch(queryTitle);
  const b = normalizeTitleForMatch(candidateTitle);
  if (!a || !b) return 0;
  if (a === b) return 1;
  if (b.includes(a) || a.includes(b)) {
    const ratio = Math.min(a.length, b.length) / Math.max(a.length, b.length);
    return Math.max(0.75, ratio);
  }
  const setA = new Set(a.split(' ').filter((w) => w.length > 1));
  const setB = new Set(b.split(' ').filter((w) => w.length > 1));
  if (setA.size === 0 || setB.size === 0) return 0;
  let inter = 0;
  for (const w of setA) if (setB.has(w)) inter += 1;
  return inter / new Set([...setA, ...setB]).size;
}

/**
 * Strictly deterministic document classifier and 0..100 relevance scorer.
 * Never classifies a plain dialogue transcript or SRT file as an original screenplay.
 */
export function classifyAndScoreScreenplay(opts: {
  text: string;
  format: ScreenplayFileFormat;
  candidateTitle?: string;
  candidateYear?: string;
  candidateAuthor?: string;
  sourceUrl?: string;
  query: ScreenplayMovieQuery;
  scenes?: ScreenplayParsedScene[];
}): ScreenplayClassificationResult {
  const text = normalizeUtf8Text(opts.text);
  const lines = text.split('\n');
  const wordCount = text ? text.split(/\s+/).filter(Boolean).length : 0;
  const parsed = opts.scenes ? { scenes: opts.scenes } : parseScreenplayStructure(text);
  const scenes = parsed.scenes;

  const sluglineCount = lines.filter((l) => SLUGLINE_RE.test(l)).length;
  const srtTimecodeCount = lines.filter((l) => SRT_TIMESTAMP_LINE_RE.test(l)).length;
  const dialogueCount = scenes.reduce((acc, s) => acc + s.dialogues.length, 0);
  const actionLinesCount = scenes.reduce((acc, s) => acc + s.actionLines.length, 0);
  const charCount = new Set(scenes.flatMap((s) => s.characters)).size;
  const emotionalCueCount = scenes.reduce((acc, s) => acc + s.emotionalNotes.length, 0);
  const nonDialogueBeatCount = scenes.reduce((acc, s) => acc + s.nonDialogueBeats.length, 0);
  const numberedSceneHeadings = lines.filter((l) => /^\s*\d+[A-Z]?\.?\s+(?:INT|EXT)\./i.test(l)).length;
  const mentionsDraft = /\b(first draft|early draft|preliminary draft|working draft|borrador|revised draft|\d{1,2}\/\d{1,2}\/(?:19|20)\d{2})\b/i.test(
    text.slice(0, 3_500)
  );
  const mentionsShooting = /\b(shooting script|final shooting|production draft|guion definitivo|guion de rodaje|continu[ei]ng|omitted|rev\.\s*\d)/i.test(
    text.slice(0, 5_000)
  );
  const mentionsTranscriptHint = /\b(transcript|subtitles|subtítulo|transcripci[óo]n|fullscript|movie transcript)\b/i.test(
    `${opts.sourceUrl || ''} ${opts.candidateTitle || ''} ${text.slice(0, 600)}`
  );

  // Deterministic classification hierarchy
  let documentType: ScreenplayDocumentType = 'unknown';
  if (opts.format === 'srt' || srtTimecodeCount >= 5) {
    documentType = 'subtitles';
  } else if (sluglineCount >= 12 && actionLinesCount >= 20 && charCount >= 2) {
    if (numberedSceneHeadings >= 8 || mentionsShooting) {
      documentType = 'shooting_script';
    } else if (mentionsDraft && !/\bfinal\b/i.test(text.slice(0, 2_500))) {
      documentType = 'draft_screenplay';
    } else if (dialogueCount >= 40 && actionLinesCount >= 40) {
      documentType = 'original_screenplay';
    } else {
      documentType = 'scene_action_script';
    }
  } else if (sluglineCount >= 3 && actionLinesCount >= 8) {
    documentType = 'scene_action_script';
  } else if (
    (dialogueCount >= 15 && actionLinesCount < Math.max(8, dialogueCount * 0.22)) ||
    (mentionsTranscriptHint && sluglineCount < 5)
  ) {
    documentType = 'dialogue_transcript';
  } else if (wordCount >= 120 && sluglineCount === 0 && dialogueCount < 10) {
    documentType = 'narrative_synopsis';
  } else if (dialogueCount >= 8) {
    documentType = 'dialogue_transcript';
  } else if (wordCount >= 40) {
    documentType = 'narrative_synopsis';
  }

  // Warnings & completeness
  const pageEstimate = Math.max(1, Math.round(wordCount / 220));
  const warnings: string[] = [];
  const isIncomplete =
    (documentType === 'original_screenplay' ||
      documentType === 'shooting_script' ||
      documentType === 'draft_screenplay' ||
      documentType === 'scene_action_script') &&
    (wordCount < 4_500 || scenes.length < 15);
  if (isIncomplete) {
    warnings.push(
      `Documento posiblemente incompleto (${wordCount} palabras, ${scenes.length} escenas detectadas).`
    );
  }
  if (documentType === 'dialogue_transcript') {
    warnings.push('Clasificado como transcripción de diálogos (carece de descripciones de acción/escenas completas).');
  }
  if (documentType === 'subtitles') {
    warnings.push('El archivo parece contener subtítulos con marcas de tiempo, no un guion cinematográfico.');
  }
  if (documentType === 'narrative_synopsis') {
    warnings.push('El documento parece una sinopsis narrativa sin estructura de escenas ni diálogos completos.');
  }

  // Relevance scoring (0..100)
  const queryTitles = [
    opts.query.title,
    opts.query.originalTitle,
    opts.query.translatedTitle,
    ...(opts.query.alternativeTitles || []),
  ].filter((t): t is string => Boolean(t && t.trim()));

  const candTitle = opts.candidateTitle || text.split('\n').slice(0, 6).join(' ');
  const bestTitleSim = queryTitles.reduce(
    (best, q) => Math.max(best, computeTitleSimilarity(q, candTitle)),
    0
  );
  const titleMatch = Math.round(bestTitleSim * 30);

  const queryYear = String(opts.query.year || '').replace(/\D/g, '').slice(0, 4);
  const candYearRaw = String(opts.candidateYear || '').replace(/\D/g, '').slice(0, 4);
  let yearMatch = 0;
  if (queryYear) {
    if (candYearRaw && candYearRaw === queryYear) yearMatch = 15;
    else if (text.slice(0, 4_000).includes(queryYear)) yearMatch = 12;
    else if (candYearRaw && candYearRaw !== queryYear) yearMatch = 0;
    else yearMatch = 6;
  } else {
    yearMatch = 8;
  }

  const queryAuthors = [opts.query.writer, opts.query.director]
    .filter((x): x is string => Boolean(x && x.trim()))
    .map((x) => normalizeTitleForMatch(x));
  const candAuthorNorm = normalizeTitleForMatch(`${opts.candidateAuthor || ''} ${text.slice(0, 2_500)}`);
  let authorMatch = 0;
  if (queryAuthors.length > 0 && candAuthorNorm) {
    const hit = queryAuthors.some((qa) =>
      qa.split(' ').filter((w) => w.length > 3).some((w) => candAuthorNorm.includes(w))
    );
    authorMatch = hit ? 10 : 0;
  } else {
    authorMatch = 4;
  }

  const typeScoreMap: Record<ScreenplayDocumentType, number> = {
    original_screenplay: 22,
    shooting_script: 22,
    draft_screenplay: 18,
    scene_action_script: 15,
    dialogue_transcript: 8,
    narrative_synopsis: 5,
    subtitles: 2,
    unknown: 1,
  };
  const documentTypeScore = typeScoreMap[documentType];

  let completenessScore = 0;
  if (wordCount >= 12_000 && scenes.length >= 45) completenessScore = 13;
  else if (wordCount >= 7_000 && scenes.length >= 25) completenessScore = 10;
  else if (wordCount >= 3_000 && scenes.length >= 10) completenessScore = 7;
  else if (wordCount >= 800) completenessScore = 4;
  else if (wordCount >= 150) completenessScore = 2;

  let qualityScore = 0;
  if (sluglineCount >= 10) qualityScore += 3;
  if (actionLinesCount >= 15) qualityScore += 3;
  if (emotionalCueCount >= 3) qualityScore += 2;
  if (nonDialogueBeatCount >= 2) qualityScore += 2;

  const relevanceScore = Math.max(
    0,
    Math.min(
      100,
      titleMatch + yearMatch + authorMatch + documentTypeScore + completenessScore + qualityScore
    )
  );

  const quality: ScreenplayQualityFlags = {
    isIncomplete,
    hasSluglines: sluglineCount >= 3,
    hasActions: actionLinesCount >= 5,
    hasCharacters: charCount >= 2,
    hasDialogues: dialogueCount >= 5,
    hasEmotionalCues: emotionalCueCount >= 1,
    hasNonDialogueBeats: nonDialogueBeatCount >= 1,
    pageEstimate,
    characterCount: charCount,
    wordCount,
    sceneCount: scenes.length,
    dialogueCount,
    warnings,
  };

  return {
    documentType,
    documentTypeLabel: getDocumentTypeLabel(documentType),
    relevanceScore,
    scoreBreakdown: {
      titleMatch,
      yearMatch,
      authorMatch,
      documentTypeScore,
      completenessScore,
      qualityScore,
    },
    quality,
  };
}
