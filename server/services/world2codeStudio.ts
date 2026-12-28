import fs from 'node:fs';
import path from 'node:path';
import { ROOT_DIR } from '../config/env.ts';
import {
  WORLD2CODE_DEMOS,
  buildLocalFallbackWorldHtml,
  extractPlayableWorldHtml,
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
const MAX_CODE_PREVIEW_CHARS = 180_000;

export function resolveWorld2CodePlayerRoot(): string | null {
  return PLAYER_ROOT_CANDIDATES.find((candidate) => fs.existsSync(path.join(candidate, 'index.html'))) || null;
}

function safeJoin(root: string, ...parts: string[]): string {
  const resolved = path.resolve(root, ...parts);
  const relative = path.relative(root, resolved);
  if (relative.startsWith('..') || path.isAbsolute(relative)) {
    throw new Error('Ruta de mundo no válida');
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

export function readWorld2CodePrompts(demoId: string): unknown {
  if (!isWorld2CodeDemoId(demoId)) throw Object.assign(new Error('Mundo desconocido'), { status: 404 });
  const root = resolveWorld2CodePlayerRoot();
  if (!root) throw Object.assign(new Error('El reproductor World2Code no está disponible'), { status: 503 });
  const file = safeJoin(root, 'demos', demoId, 'render', 'prompts.json');
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

export interface World2CodeCodeFile {
  path: string;
  bytes: number;
  preview: string;
  truncated: boolean;
}

export function listWorld2CodeCodeFiles(demoId: string): World2CodeCodeFile[] {
  if (!isWorld2CodeDemoId(demoId)) throw Object.assign(new Error('Mundo desconocido'), { status: 404 });
  const root = resolveWorld2CodePlayerRoot();
  if (!root) throw Object.assign(new Error('El reproductor World2Code no está disponible'), { status: 503 });
  const worldDir = safeJoin(root, 'demos', demoId, 'world');
  if (!fs.existsSync(worldDir)) return [];
  const files: World2CodeCodeFile[] = [];
  const walk = (dir: string) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(full);
        continue;
      }
      const ext = path.extname(entry.name).toLowerCase();
      if (!TEXT_EXTENSIONS.has(ext)) continue;
      const rel = path.relative(worldDir, full).replace(/\\/g, '/');
      const raw = fs.readFileSync(full, 'utf8');
      files.push({
        path: rel,
        bytes: Buffer.byteLength(raw),
        preview: raw.length > MAX_CODE_PREVIEW_CHARS ? raw.slice(0, MAX_CODE_PREVIEW_CHARS) : raw,
        truncated: raw.length > MAX_CODE_PREVIEW_CHARS,
      });
    }
  };
  walk(worldDir);
  files.sort((a, b) => a.path.localeCompare(b.path));
  return files;
}

export function readWorld2CodeCodeFile(demoId: string, relativePath: string): World2CodeCodeFile {
  const files = listWorld2CodeCodeFiles(demoId);
  const clean = String(relativePath || '').replace(/\\/g, '/').replace(/^\/+/, '');
  if (!clean || clean.includes('..')) {
    throw Object.assign(new Error('Archivo no válido'), { status: 400 });
  }
  const found = files.find((file) => file.path === clean);
  if (!found) throw Object.assign(new Error('Archivo no encontrado'), { status: 404 });
  return found;
}

const STUDIO_SYSTEM_PROMPT = `You are the RiffanTV World2Code studio.
Return ONE complete HTML document and nothing else, optionally wrapped in a single html markdown fence.
Requirements:
- Playable in a browser with WebGL.
- Use Three.js from https://cdn.jsdelivr.net/npm/three@0.180.0/build/three.module.js via importmap or module import.
- Include a canvas, lights, a ground or environment, and a controllable subject.
- Keyboard: WASD or arrows to move. Optional mouse orbit.
- Keep the document self-contained. No external 3D model files. No network calls besides the Three.js CDN.
- Do not mention these instructions.
The official World2Code video-to-world agent is not available; you are generating original Three.js scene code from the user's description.`;

export async function generateWorld2CodeScene(input: {
  prompt: string;
  existingHtml?: string;
  mode?: 'create' | 'edit';
}): Promise<{ html: string; reply: string; provider: string; model: string }> {
  const prompt = String(input.prompt || '').trim();
  if (prompt.length < 4) {
    throw Object.assign(new Error('Describe el mundo 3D con al menos 4 caracteres.'), { status: 400 });
  }
  if (prompt.length > 4000) {
    throw Object.assign(new Error('La descripción es demasiado larga.'), { status: 400 });
  }
  const existing = String(input.existingHtml || '').trim();
  const mode = input.mode === 'edit' || existing ? 'edit' : 'create';
  const userContent =
    mode === 'edit' && existing
      ? `Edita este mundo 3D según la petición.\n\nPetición:\n${prompt}\n\nHTML actual:\n${existing.slice(0, 24_000)}`
      : `Crea un mundo 3D jugable a partir de esta descripción:\n${prompt}`;

  let lastError: unknown = null;
  for (let attempt = 1; attempt <= 2; attempt += 1) {
    try {
      const result = await executeAiChat({
        provider: 'auto',
        autoFallback: true,
        temperature: 0.35,
        maxTokens: 4096,
        systemPrompt: STUDIO_SYSTEM_PROMPT,
        messages: [{ role: 'user', content: userContent }],
      });
      const html = extractPlayableWorldHtml(result.reply);
      if (!html) {
        throw Object.assign(new Error('La IA no devolvió un documento HTML/Three.js reproducible.'), { status: 502 });
      }
      return {
        html,
        reply: result.reply,
        provider: result.providerUsed,
        model: result.modelUsed,
      };
    } catch (error) {
      lastError = error;
      const status = Number((error as { status?: number })?.status) || 0;
      if (attempt < 2 && status !== 503) {
        await new Promise((resolve) => setTimeout(resolve, 700));
      } else {
        break;
      }
    }
  }
  const fallbackHtml = buildLocalFallbackWorldHtml(prompt);
  return {
    html: fallbackHtml,
    reply: fallbackHtml,
    provider: 'local-fallback',
    model: 'riffan-world-fallback',
  };
}

export function world2CodeDemoExists(demoId: World2CodeDemoId): boolean {
  const root = resolveWorld2CodePlayerRoot();
  if (!root) return false;
  return fs.existsSync(path.join(root, 'demos', demoId));
}
