import fs from 'node:fs';
import path from 'node:path';
import { ROOT_DIR } from '../config/env.ts';
import { logger } from '../utils/logger.ts';
import {
  WORLD2CODE_DEMOS,
  buildLocalFallbackWorldHtml,
  extractPlayableWorldHtml,
  isCompleteWorldHtml,
  isWorld2CodeDemoId,
  type World2CodeDemoId,
} from '../../shared/world2code.ts';
import { executeAiChat } from './aichat/aichatRuntime.ts';
import { publicErrorMessage } from './aichat/aichatSecrets.ts';

const PLAYER_ROOT_CANDIDATES = [
  path.resolve(ROOT_DIR, 'public', 'vendor', 'world2code'),
  path.resolve(ROOT_DIR, 'dist', 'vendor', 'world2code'),
  path.resolve(process.cwd(), 'public', 'vendor', 'world2code'),
];

const TEXT_EXTENSIONS = new Set(['.js', '.json', '.html', '.css', '.md', '.txt']);
export const MAX_CODE_PREVIEW_CHARS = 180_000;
export const MAX_STUDIO_PROMPT_CHARS = 4000;
export const MAX_STUDIO_HTML_CHARS = 120_000;
export const MAX_STUDIO_HTML_PROMPT_CHARS = 32_000;
const MAX_STUDIO_HTML_BYTES = 200_000;
const MAX_STUDIO_REPLY_CHARS = 2000;
const MIN_STUDIO_PROMPT_CHARS = 4;
/** Total time budget for a studio request; kept below the 90 s API deadline. */
const STUDIO_BUDGET_MS = 80_000;
const STUDIO_RETRY_MIN_REMAINING_MS = 35_000;
const STUDIO_MAX_TOKENS = 4096;
const STUDIO_TIMEOUT_WARNING = 'La generación superó el tiempo máximo.';
const STUDIO_FS_FALLBACK_REASON = 'No se pudo generar el mundo con IA.';
const STUDIO_DEFAULT_FALLBACK_REASON = 'Ningún proveedor de IA devolvió un mundo válido.';

export class World2CodeStudioError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

let cachedRoot: string | null | undefined;

export function resolveWorld2CodePlayerRoot(): string | null {
  if (cachedRoot !== undefined) return cachedRoot;
  cachedRoot =
    PLAYER_ROOT_CANDIDATES.find((candidate) => fs.existsSync(path.join(candidate, 'index.html'))) || null;
  return cachedRoot;
}

/** Test helper: forget the cached player root and file indexes. */
export function resetWorld2CodeCachesForTests(): void {
  cachedRoot = undefined;
  codeIndexCache.clear();
  promptsCache.clear();
}

function safeJoin(root: string, ...parts: string[]): string {
  const resolved = path.resolve(root, ...parts);
  const relative = path.relative(root, resolved);
  if (relative.startsWith('..') || path.isAbsolute(relative)) {
    throw new World2CodeStudioError(400, 'Ruta de mundo no válida');
  }
  return resolved;
}

export function listWorld2CodeCatalog() {
  const root = resolveWorld2CodePlayerRoot();
  return {
    playerReady: Boolean(root),
    playerBase: '/vendor/world2code',
    demos: WORLD2CODE_DEMOS,
    upstream: {
      repo: 'https://github.com/Westlake-AGI-Lab/World2Code',
      agentStatus: 'coming_soon',
    },
  };
}

interface PromptsCacheEntry {
  fileMtimeMs: number;
  value: unknown;
}

interface CodeIndexCacheEntry {
  dirMtimeMs: number;
  maxFileMtimeMs: number;
  value: World2CodeCodeFileMeta[];
}

const promptsCache = new Map<string, PromptsCacheEntry>();
const codeIndexCache = new Map<string, CodeIndexCacheEntry>();

const FILE_UNAVAILABLE_MESSAGE = 'Archivo no disponible.';

function toUnavailableFileError(error: unknown): World2CodeStudioError {
  if (error instanceof World2CodeStudioError) return error;
  const code = (error as NodeJS.ErrnoException | null)?.code;
  const status = code === 'ENOENT' || code === 'ENOTDIR' ? 404 : 503;
  return new World2CodeStudioError(status, FILE_UNAVAILABLE_MESSAGE);
}

function statFileMtime(file: string): number {
  try {
    return fs.statSync(file).mtimeMs;
  } catch (error) {
    throw toUnavailableFileError(error);
  }
}

function statDirMtime(dir: string): number {
  try {
    return fs.statSync(dir).mtimeMs;
  } catch {
    return 0;
  }
}

export function readWorld2CodePrompts(demoId: string): unknown {
  if (!isWorld2CodeDemoId(demoId)) throw new World2CodeStudioError(404, 'Mundo desconocido');
  const root = resolveWorld2CodePlayerRoot();
  if (!root) throw new World2CodeStudioError(503, 'El reproductor World2Code no está disponible');
  const dir = safeJoin(root, 'demos', demoId, 'render');
  const file = safeJoin(dir, 'prompts.json');
  const mtime = statFileMtime(file);
  const cached = promptsCache.get(demoId);
  if (cached && cached.fileMtimeMs === mtime) return cached.value;
  let value: unknown;
  try {
    value = JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (error) {
    throw toUnavailableFileError(error);
  }
  promptsCache.set(demoId, { fileMtimeMs: mtime, value });
  return value;
}

export interface World2CodeCodeFileMeta {
  path: string;
  bytes: number;
  truncated: boolean;
}

export interface World2CodeCodeFile extends World2CodeCodeFileMeta {
  preview: string;
}

function currentMaxFileMtime(worldDir: string, files: World2CodeCodeFileMeta[]): number {
  let max = 0;
  for (const file of files) {
    try {
      const stat = fs.statSync(path.join(worldDir, file.path));
      if (stat.mtimeMs > max) max = stat.mtimeMs;
    } catch {
      return -1;
    }
  }
  return max;
}

function indexWorld2CodeCodeFiles(demoId: World2CodeDemoId, worldDir: string): World2CodeCodeFileMeta[] {
  const dirMtimeMs = statDirMtime(worldDir);
  const cached = codeIndexCache.get(demoId);
  if (cached && cached.dirMtimeMs === dirMtimeMs) {
    const currentMax = currentMaxFileMtime(worldDir, cached.value);
    if (currentMax >= 0 && currentMax === cached.maxFileMtimeMs) return cached.value;
  }

  const files: World2CodeCodeFileMeta[] = [];
  let maxFileMtimeMs = 0;
  const walk = (dir: string) => {
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(full);
        continue;
      }
      if (!entry.isFile()) continue;
      const ext = path.extname(entry.name).toLowerCase();
      if (!TEXT_EXTENSIONS.has(ext)) continue;
      let size = 0;
      let fileMtimeMs = 0;
      try {
        const stat = fs.statSync(full);
        size = stat.size;
        fileMtimeMs = stat.mtimeMs;
      } catch {
        continue;
      }
      if (fileMtimeMs > maxFileMtimeMs) maxFileMtimeMs = fileMtimeMs;
      const rel = path.relative(worldDir, full).replace(/\\/g, '/');
      files.push({
        path: rel,
        bytes: size,
        truncated: size > MAX_CODE_PREVIEW_CHARS,
      });
    }
  };
  walk(worldDir);
  files.sort((a, b) => a.path.localeCompare(b.path));
  codeIndexCache.set(demoId, { dirMtimeMs, maxFileMtimeMs, value: files });
  return files;
}

/** Lists metadata only (no file contents are read), cached by directory and max file mtime. */
export function listWorld2CodeCodeFiles(demoId: string): World2CodeCodeFileMeta[] {
  if (!isWorld2CodeDemoId(demoId)) throw new World2CodeStudioError(404, 'Mundo desconocido');
  const root = resolveWorld2CodePlayerRoot();
  if (!root) throw new World2CodeStudioError(503, 'El reproductor World2Code no está disponible');
  const worldDir = safeJoin(root, 'demos', demoId, 'world');
  if (!fs.existsSync(worldDir)) return [];
  return indexWorld2CodeCodeFiles(demoId, worldDir);
}

function readFileHead(file: string, maxChars: number): string {
  const fd = fs.openSync(file, 'r');
  try {
    // Worst case UTF-8 uses 4 bytes per character.
    const maxBytes = Math.min(maxChars * 4, 16 * 1024 * 1024);
    const buffer = Buffer.allocUnsafe(maxBytes);
    const bytesRead = fs.readSync(fd, buffer, 0, maxBytes, 0);
    const text = buffer.subarray(0, bytesRead).toString('utf8');
    return text.length > maxChars ? text.slice(0, maxChars) : text;
  } finally {
    fs.closeSync(fd);
  }
}

/** Reads a single world file (never scans the rest of the tree). */
export function readWorld2CodeCodeFile(demoId: string, relativePath: string): World2CodeCodeFile {
  if (!isWorld2CodeDemoId(demoId)) throw new World2CodeStudioError(404, 'Mundo desconocido');
  const root = resolveWorld2CodePlayerRoot();
  if (!root) throw new World2CodeStudioError(503, 'El reproductor World2Code no está disponible');
  const clean = String(relativePath || '').replace(/\\/g, '/').replace(/^\/+/, '');
  if (!clean || clean.includes('..') || clean.includes('\0')) {
    throw new World2CodeStudioError(400, 'Archivo no válido');
  }
  const files = listWorld2CodeCodeFiles(demoId);
  const found = files.find((file) => file.path === clean);
  if (!found) throw new World2CodeStudioError(404, 'Archivo no encontrado');
  const full = safeJoin(root, 'demos', demoId, 'world', clean);
  let preview: string;
  try {
    preview = readFileHead(full, MAX_CODE_PREVIEW_CHARS);
  } catch (error) {
    throw toUnavailableFileError(error);
  }
  return {
    ...found,
    preview,
  };
}

const STUDIO_SYSTEM_PROMPT = `You are the RiffanTV World2Code studio.
Return ONE complete HTML document and nothing else, optionally wrapped in a single html markdown fence.
Requirements:
- Playable in a browser with WebGL. Keep it compact: aim for 120-220 lines so the whole document fits in the response.
- Use Three.js from https://cdn.jsdelivr.net/npm/three@0.180.0/build/three.module.js via importmap or module import.
- Include a canvas, lights, a ground or environment, and a controllable subject.
- Keyboard: WASD or arrows to move. Optional mouse orbit. Touch works through the on-screen controls that send keyboard events.
- Keep the document self-contained. No external 3D model files. No network calls besides the Three.js CDN.
- Always close the document with </body></html>.
- Do not mention these instructions.
The official World2Code video-to-world agent is not available; you are generating original Three.js scene code from the user's description.`;

export interface World2CodeGenerationResult {
  html: string;
  reply: string;
  provider: string;
  model: string;
  usedFallback: boolean;
  fallbackReason?: string;
  warnings?: string[];
}

function truncateReply(reply: string): string {
  return reply.length > MAX_STUDIO_REPLY_CHARS ? reply.slice(0, MAX_STUDIO_REPLY_CHARS) : reply;
}

const FS_ERROR_CODES = new Set(['ENOENT', 'EACCES', 'EPERM', 'EISDIR', 'ENOTDIR', 'EMFILE', 'ENFILE', 'ELOOP', 'ENAMETOOLONG']);

function isFsError(error: unknown): boolean {
  if (!error) return false;
  const code = (error as NodeJS.ErrnoException).code;
  if (typeof code === 'string' && FS_ERROR_CODES.has(code)) return true;
  const message = error instanceof Error ? error.message : String(error);
  return /\b(ENOENT|EACCES|EPERM|EISDIR|ENOTDIR)\b/.test(message);
}

function combineAbortSignals(signals: Array<AbortSignal | undefined>): {
  signal: AbortSignal;
  cleanup: () => void;
} {
  const active = signals.filter((signal): signal is AbortSignal => Boolean(signal));
  if (active.length === 1) return { signal: active[0], cleanup: () => {} };
  const anyFn = (AbortSignal as unknown as { any?: (signals: AbortSignal[]) => AbortSignal }).any;
  if (typeof anyFn === 'function') {
    return { signal: anyFn.call(AbortSignal, active), cleanup: () => {} };
  }
  const controller = new AbortController();
  const listeners: Array<{ signal: AbortSignal; handler: () => void }> = [];
  for (const signal of active) {
    if (signal.aborted) {
      controller.abort();
      break;
    }
    const handler = () => controller.abort();
    signal.addEventListener('abort', handler, { once: true });
    listeners.push({ signal, handler });
  }
  return {
    signal: controller.signal,
    cleanup: () => {
      for (const { signal, handler } of listeners) signal.removeEventListener('abort', handler);
    },
  };
}

function raceWithAbort<T>(promise: Promise<T>, signal: AbortSignal): Promise<T> {
  if (signal.aborted) return Promise.reject(new Error('La operación fue cancelada.'));
  return new Promise<T>((resolve, reject) => {
    const onAbort = () => reject(new Error('La operación fue cancelada.'));
    signal.addEventListener('abort', onAbort, { once: true });
    promise.then(
      (value) => {
        signal.removeEventListener('abort', onAbort);
        resolve(value);
      },
      (error) => {
        signal.removeEventListener('abort', onAbort);
        reject(error);
      }
    );
  });
}

function buildFallbackResult(prompt: string, reason: string, warnings: string[]): World2CodeGenerationResult {
  logger.warn({ stage: 'world2code_studio_fallback', reason }, 'world2code_studio_fallback');
  const html = buildLocalFallbackWorldHtml(prompt);
  return {
    html,
    reply: truncateReply(html),
    provider: 'local-fallback',
    model: 'riffan-world-fallback',
    usedFallback: true,
    fallbackReason: reason,
    warnings: warnings.length ? warnings : undefined,
  };
}

export async function generateWorld2CodeScene(input: {
  prompt: string;
  existingHtml?: string;
  mode?: 'create' | 'edit';
  signal?: AbortSignal;
}): Promise<World2CodeGenerationResult> {
  const prompt = String(input.prompt || '').trim();
  if (prompt.length < MIN_STUDIO_PROMPT_CHARS) {
    throw new World2CodeStudioError(400, `Describe el mundo 3D con al menos ${MIN_STUDIO_PROMPT_CHARS} caracteres.`);
  }
  if (prompt.length > MAX_STUDIO_PROMPT_CHARS) {
    throw new World2CodeStudioError(400, `La descripción es demasiado larga (máximo ${MAX_STUDIO_PROMPT_CHARS} caracteres).`);
  }
  const requestedMode = input.mode === 'edit' ? 'edit' : 'create';
  const rawExisting = String(input.existingHtml || '').trim();
  if (rawExisting.length > MAX_STUDIO_HTML_CHARS) {
    throw new World2CodeStudioError(413, 'El código actual es demasiado grande para editarlo con IA.');
  }
  if (Buffer.byteLength(rawExisting, 'utf8') > MAX_STUDIO_HTML_BYTES) {
    throw new World2CodeStudioError(413, 'El código actual es demasiado grande para editarlo con IA.');
  }
  if (requestedMode === 'edit' && !rawExisting) {
    throw new World2CodeStudioError(400, 'No hay código actual que editar: crea primero un mundo o carga uno.');
  }
  const mode = requestedMode === 'edit' ? 'edit' : 'create';
  const warnings: string[] = [];
  let editHtmlForPrompt = rawExisting;
  if (mode === 'edit' && rawExisting.length > MAX_STUDIO_HTML_PROMPT_CHARS) {
    editHtmlForPrompt = `${rawExisting.slice(0, MAX_STUDIO_HTML_PROMPT_CHARS)}\n\n[HTML truncado a ${MAX_STUDIO_HTML_PROMPT_CHARS} caracteres de ${rawExisting.length}; devuelve igualmente el documento completo].`;
  }
  const userContent =
    mode === 'edit'
      ? `Edita este mundo 3D según la petición y devuelve el documento HTML completo.\n\nPetición:\n${prompt}\n\nHTML actual:\n${editHtmlForPrompt}`
      : `Crea un mundo 3D jugable a partir de esta descripción:\n${prompt}`;

  const deadline = Date.now() + STUDIO_BUDGET_MS;
  const budgetController = new AbortController();
  let budgetExceeded = false;
  const budgetTimer = setTimeout(() => {
    budgetExceeded = true;
    budgetController.abort();
  }, Math.max(0, deadline - Date.now()));
  const linkedSignal = combineAbortSignals([input.signal, budgetController.signal]);
  let lastError: unknown = null;
  let truncated = false;

  try {
    for (let attempt = 1; attempt <= 2; attempt += 1) {
      if (input.signal?.aborted) {
        throw new World2CodeStudioError(499, 'Generación cancelada.');
      }
      if (budgetExceeded || budgetController.signal.aborted) {
        budgetExceeded = true;
        break;
      }
      const remaining = deadline - Date.now();
      if (remaining <= 5_000) break;
      const startedAt = Date.now();
      try {
        const result = await raceWithAbort(
          executeAiChat({
            provider: 'auto',
            autoFallback: true,
            temperature: 0.35,
            maxTokens: STUDIO_MAX_TOKENS,
            systemPrompt: STUDIO_SYSTEM_PROMPT,
            messages: [{ role: 'user', content: userContent }],
            signal: linkedSignal.signal,
          }),
          linkedSignal.signal
        );
        const html = extractPlayableWorldHtml(result.reply);
        if (!html) {
          throw new World2CodeStudioError(502, 'La IA no devolvió un documento HTML/Three.js reproducible.');
        }
        if (!isCompleteWorldHtml(html)) {
          truncated = true;
          throw new World2CodeStudioError(
            502,
            'La IA devolvió un documento incompleto (sin cerrar o demasiado largo). Prueba con una descripción más sencilla.'
          );
        }
        return {
          html,
          reply: truncateReply(result.reply),
          provider: result.providerUsed,
          model: result.modelUsed,
          usedFallback: false,
          warnings: warnings.length ? warnings : undefined,
        };
      } catch (error) {
        lastError = error;
        if (input.signal?.aborted) {
          throw new World2CodeStudioError(499, 'Generación cancelada.');
        }
        if (budgetExceeded || budgetController.signal.aborted) {
          budgetExceeded = true;
          break;
        }
        const elapsed = Date.now() - startedAt;
        const left = deadline - Date.now();
        const status = Number((error as { status?: number })?.status) || 0;
        const retryable = status !== 499 && status !== 413 && !linkedSignal.signal.aborted;
        // Retry only when the first attempt failed fast and there is enough time budget left.
        if (attempt < 2 && retryable && left >= STUDIO_RETRY_MIN_REMAINING_MS && elapsed < 20_000) {
          await new Promise((resolve) => setTimeout(resolve, 500));
          continue;
        }
        break;
      }
    }
  } finally {
    clearTimeout(budgetTimer);
    linkedSignal.cleanup();
  }

  if (input.signal?.aborted) {
    throw new World2CodeStudioError(499, 'Generación cancelada.');
  }
  if (truncated) {
    warnings.push('La respuesta de la IA se cortó antes de completar el documento.');
  }
  if (budgetExceeded) {
    warnings.push(STUDIO_TIMEOUT_WARNING);
  }
  const reason = budgetExceeded
    ? STUDIO_TIMEOUT_WARNING
    : isFsError(lastError)
      ? STUDIO_FS_FALLBACK_REASON
      : publicErrorMessage(lastError, STUDIO_DEFAULT_FALLBACK_REASON);
  return buildFallbackResult(prompt, reason, warnings);
}

export function world2CodeDemoExists(demoId: World2CodeDemoId): boolean {
  const root = resolveWorld2CodePlayerRoot();
  if (!root) return false;
  return fs.existsSync(path.join(root, 'demos', demoId));
}
