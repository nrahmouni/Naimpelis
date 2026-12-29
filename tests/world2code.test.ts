import fs from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import express from 'express';
import { createServer } from 'node:http';
import {
  MAX_WORLD_HTML_CHARS,
  WORLD2CODE_DEMOS,
  WORLD2CODE_PREVIEW_BRIDGE_SCRIPT,
  buildLocalFallbackWorldHtml,
  buildStudioPreviewDocument,
  extractPlayableWorldHtml,
  injectStudioPreviewCsp,
  injectWorldTouchBridge,
  isCompleteWorldHtml,
  world2CodePlayerUrl,
} from '../shared/world2code';
import { buildCanonicalRoute, parseAppRoute } from '../src/shared/dedicatedRoutes';
import {
  buildContentSecurityPolicy,
  expressErrorHandler,
} from '../server/middleware/errorHandler';

vi.mock('../server/routes/authRoutes.ts', async () => {
  const actual = await vi.importActual<typeof import('../server/routes/authRoutes.ts')>('../server/routes/authRoutes.ts');
  let mode: 'owner' | 'other' | 'anon' = 'owner';
  return {
    ...actual,
    __setAuthMode: (next: 'owner' | 'other' | 'anon') => {
      mode = next;
    },
    requireLocalAuth: (
      req: { authUser?: unknown },
      res: { status: (code: number) => { json: (body: unknown) => void } },
      next: () => void
    ) => {
      if (mode === 'anon') {
        res.status(401).json({ ok: false, error: 'Autenticación requerida.' });
        return;
      }
      req.authUser = {
        uid: mode === 'owner' ? 'owner' : 'other',
        email: mode === 'owner' ? 'naimrahmouni@gmail.com' : 'someone@example.com',
        name: mode === 'owner' ? 'Owner' : 'Other',
        role: 'user',
        emailVerified: true,
        iat: 1,
        exp: 9_999_999_999,
      };
      next();
    },
  };
});

vi.mock('../server/services/aichat/aichatRuntime.ts', async () => {
  const actual = await vi.importActual<typeof import('../server/services/aichat/aichatRuntime.ts')>(
    '../server/services/aichat/aichatRuntime.ts'
  );
  const validReply = `<!doctype html><html><head><meta charset="utf-8"><title>w</title></head><body>
<canvas id="view"></canvas><script type="module">/* ${'x'.repeat(220)} */</script></body></html>`;
  return {
    ...actual,
    executeAiChat: vi.fn(async () => ({
      reply: validReply,
      providerUsed: 'mock-provider',
      modelUsed: 'mock-model',
      latencyMs: 10,
      tokenUsage: null,
      fallbackChain: [],
    })),
  };
});

const authRoutesMock = await import('../server/routes/authRoutes.ts');
const setAuthMode = (authRoutesMock as unknown as { __setAuthMode: (m: 'owner' | 'other' | 'anon') => void })
  .__setAuthMode;

const {
  generateWorld2CodeScene,
  listWorld2CodeCatalog,
  listWorld2CodeCodeFiles,
  readWorld2CodeCodeFile,
  readWorld2CodePrompts,
  resetWorld2CodeCachesForTests,
  resolveWorld2CodePlayerRoot,
} = await import('../server/services/world2codeStudio.ts');
const { registerWorld2CodeRoutes } = await import('../server/routes/world2codeRoutes.ts');
const { executeAiChat } = await import('../server/services/aichat/aichatRuntime.ts');

const VENDOR_APP_JS = 'public/vendor/world2code/app.js';

describe('World2Code section', () => {
  it('parses and builds the dedicated /world2code route', () => {
    expect(parseAppRoute('/world2code')).toEqual({
      kind: 'world',
      world: 'world2code',
      roomId: undefined,
    });
    expect(parseAppRoute('/world-2-code')).toEqual({
      kind: 'world',
      world: 'world2code',
      roomId: undefined,
    });
    expect(buildCanonicalRoute({ kind: 'world', world: 'world2code' })).toBe('/world2code');
  });

  it('lists the six upstream playable worlds and player entrypoints', () => {
    expect(WORLD2CODE_DEMOS.map((demo) => demo.id)).toEqual([
      'cafe',
      'rabbit-hole',
      'bicycle',
      'museum',
      'racing',
      'wukong',
    ]);
    const root = resolveWorld2CodePlayerRoot();
    expect(root).toBeTruthy();
    expect(fs.existsSync(path.join(root!, 'index.html'))).toBe(true);
    expect(fs.existsSync(path.join(root!, 'app.js'))).toBe(true);
    expect(fs.existsSync(path.join(root!, 'vendor', 'rapier.mjs'))).toBe(true);
    expect(fs.existsSync(path.join(root!, 'vendor', 'three.module.min.js'))).toBe(true);
    expect(fs.existsSync(path.join(root!, 'demos', 'cafe', 'world', 'table.mp4'))).toBe(true);
    expect(fs.existsSync(path.join(root!, 'demos', 'cafe', 'proxy.mp4'))).toBe(false);
    expect(world2CodePlayerUrl('racing')).toContain('demo=racing');
    const catalog = listWorld2CodeCatalog();
    expect(catalog.playerReady).toBe(true);
    expect(catalog.demos).toHaveLength(6);
    expect(catalog.upstream.agentStatus).toBe('coming_soon');
  });

  it('keeps demo chapters in sync with the vendored player parts table', () => {
    const source = fs.readFileSync(VENDOR_APP_JS, 'utf8');
    const partsMatch = source.match(/const parts=\{([\s\S]*?)\}\n/);
    expect(partsMatch).toBeTruthy();
    const partsBlock = partsMatch![1];
    // expected entries: 'rabbit-hole':[['forest','Forest',214,0],...], cafe:[['garden','Table',174,0],...]
    for (const demo of WORLD2CODE_DEMOS) {
      if (!demo.chapters.length) continue;
      const keyPattern = demo.id.includes('-') ? `'${demo.id}'` : demo.id;
      const idx = partsBlock.indexOf(`${keyPattern}:`);
      expect(idx, `missing ${demo.id} in app.js parts`).toBeGreaterThanOrEqual(0);
      const slice = partsBlock.slice(idx);
      const end = slice.indexOf(']]');
      const block = slice.slice(0, end + 2);
      const tuples = [...block.matchAll(/\['([^']+)'\s*,\s*'[^']*'\s*,\s*(\d+)\s*,\s*(\d+)\]/g)].map((m) => ({
        id: m[1],
        frames: Number(m[2]),
        start: Number(m[3]),
      }));
      expect(tuples.map((t) => t.id)).toEqual(demo.chapters.map((c) => c.id));
      expect(tuples.map((t) => t.frames)).toEqual(demo.chapters.map((c) => c.frames));
      expect(tuples.map((t) => t.start)).toEqual(demo.chapters.map((c) => c.start));
    }
  });

  it('provides touch metadata for every demo', () => {
    for (const demo of WORLD2CODE_DEMOS) {
      expect(demo.nameCa.length).toBeGreaterThan(0);
      expect(demo.controlsCa.length).toBeGreaterThan(0);
      expect(['walk', 'drive', 'duel']).toContain(demo.touchLayout);
      expect(Array.isArray(demo.touchKeys)).toBe(true);
    }
    const racing = WORLD2CODE_DEMOS.find((d) => d.id === 'racing')!;
    expect(racing.touchKeys.find((k) => k.code === 'Space')?.hold).toBe(true);
    const cafe = WORLD2CODE_DEMOS.find((d) => d.id === 'cafe')!;
    expect(cafe.defaultChapter).toBe('street');
    expect(cafe.chapters).toHaveLength(5);
  });

  it('exposes prompts and executable world code without path traversal', () => {
    const prompts = readWorld2CodePrompts('bicycle') as { jobs?: unknown[] };
    expect(Array.isArray(prompts.jobs)).toBe(true);
    const files = listWorld2CodeCodeFiles('museum');
    expect(files.some((file) => file.path.endsWith('.json') || file.path.endsWith('.js'))).toBe(true);
    // Listing must be metadata only (no file contents loaded)
    expect(files.every((file) => !('preview' in file))).toBe(true);
    for (const file of files) {
      expect(Object.keys(file).sort()).toEqual(['bytes', 'path', 'truncated']);
    }
    const spec = readWorld2CodeCodeFile('racing', 'world.spec.json');
    expect(spec.preview).toContain('controls');
    expect(() => readWorld2CodeCodeFile('racing', '../catalog.json')).toThrow();
    expect(() => readWorld2CodePrompts('not-a-world')).toThrow();

    // Missing files fail with a safe status and never leak an absolute path.
    let missing: (Error & { status?: number }) | null = null;
    try {
      readWorld2CodeCodeFile('racing', 'missing-file-that-is-not-indexed.js');
    } catch (error) {
      missing = error as Error & { status?: number };
    }
    expect(missing).toBeInstanceOf(Error);
    expect([404, 503]).toContain(missing?.status);
    expect(missing?.message || '').not.toContain(process.cwd());
    expect(missing?.message || '').not.toMatch(/(^|[\s('"])\/(?:root|home|tmp|var)\//);

    let unknownWorld: (Error & { status?: number }) | null = null;
    try {
      readWorld2CodeCodeFile('not-a-world', 'world.spec.json');
    } catch (error) {
      unknownWorld = error as Error & { status?: number };
    }
    expect(unknownWorld).toBeInstanceOf(Error);
    expect([404, 503]).toContain(unknownWorld?.status);
    expect(unknownWorld?.message || '').not.toContain(process.cwd());
    resetWorld2CodeCachesForTests();
  });

  it('extracts playable HTML from messy model replies', () => {
    const single = extractPlayableWorldHtml('```html\n<!doctype html><html><body><canvas></canvas></body></html>\n```');
    expect(single).toContain('<canvas>');

    const inline = extractPlayableWorldHtml('```html <!DOCTYPE html><html><body><canvas></canvas></body></html>');
    expect(inline).toMatch(/^<!DOCTYPE html>/i);

    // Prose before and after the document
    const withProse = extractPlayableWorldHtml(
      'Claro, aquí tienes el mundo:\n\n```html\n<!doctype html><html><body><canvas></canvas></body></html>\n```\n\nDisfrútalo.'
    );
    expect(withProse).toMatch(/^<!doctype html>/i);
    expect(withProse).toContain('</html>');
    expect(withProse).not.toContain('Disfrútalo');

    // First fence is JS, second is the HTML document: must pick the HTML
    const multiFence = extractPlayableWorldHtml(
      '```js\nconsole.log("hi");\n```\n\n```html\n<!doctype html><html><body><canvas></canvas></body></html>\n```'
    );
    expect(multiFence).toMatch(/^<!doctype html>/i);
    expect(multiFence).not.toContain('console.log');

    // Bare snippet with an extra <html> after a prelude
    const prelude = extractPlayableWorldHtml('Notas: usa WASD.\n<!doctype html><html><body><canvas></canvas></body></html>');
    expect(prelude).toMatch(/^<!doctype html>/i);

    const wrapped = extractPlayableWorldHtml('import * as THREE from "three";\nconst scene = new THREE.Scene();');
    expect(wrapped).toContain('<!doctype html>');
    expect(wrapped).toContain('addEventListener(\'message\'');
    expect(extractPlayableWorldHtml('solo texto')).toBeNull();
    expect(buildLocalFallbackWorldHtml('plaza nocturna capsula verde')).toContain('three');
  });

  it('validates document completeness and size limits', () => {
    expect(MAX_WORLD_HTML_CHARS).toBe(120_000);
    const good = `<!doctype html><html><body><canvas></canvas><script>${'a'.repeat(240)}</script></body></html>`;
    expect(isCompleteWorldHtml(good)).toBe(true);

    // A document longer than 200 chars but without </html> is rejected by the closing rule.
    const unclosed = `<!doctype html><html><body><canvas></canvas><script>${'a'.repeat(240)}</script></body>`;
    expect(unclosed.length).toBeGreaterThan(200);
    expect(isCompleteWorldHtml(unclosed)).toBe(false);

    // Complete document with neither canvas nor script is rejected.
    const noCode = `<!doctype html><html><body>${'texto '.repeat(60)}</body></html>`;
    expect(noCode.length).toBeGreaterThan(200);
    expect(isCompleteWorldHtml(noCode)).toBe(false);

    // Well-formed document above the 120 000 char cap is rejected.
    const tooLong = `<!doctype html><html><body><canvas></canvas><script>${'a'.repeat(MAX_WORLD_HTML_CHARS)}</script></body></html>`;
    expect(tooLong.length).toBeGreaterThan(MAX_WORLD_HTML_CHARS);
    expect(isCompleteWorldHtml(tooLong)).toBe(false);
  });

  it('strips an existing CSP and injects a single restrictive studio CSP idempotently', () => {
    const good = `<!doctype html><html><head><meta charset="utf-8"></head><body><canvas></canvas><script>${'a'.repeat(240)}</script></body></html>`;
    const withCsp = injectStudioPreviewCsp(good);
    expect(withCsp).toContain('http-equiv="Content-Security-Policy"');
    expect(withCsp).toContain("default-src 'none'");
    expect(withCsp).toContain('https://cdn.jsdelivr.net');
    expect(withCsp.match(/http-equiv=["']Content-Security-Policy["']/gi)).toHaveLength(1);
    // Real idempotency: calling it again returns the exact same string.
    expect(injectStudioPreviewCsp(withCsp)).toBe(withCsp);

    // Permissive CSPs from model-generated HTML must be replaced, never kept.
    const permissiveHtml = `<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src *"></head><body><canvas></canvas><script>${'a'.repeat(240)}</script></body></html>`;
    const sanitized = injectStudioPreviewCsp(permissiveHtml);
    expect(sanitized).toContain("default-src 'none'");
    expect(sanitized).not.toContain('default-src *');
    expect(sanitized.match(/http-equiv=["']Content-Security-Policy["']/gi)).toHaveLength(1);
    expect(sanitized.indexOf("default-src 'none'")).toBeGreaterThanOrEqual(0);
    expect(injectStudioPreviewCsp(sanitized)).toBe(sanitized);
  });

  it('maps touch postMessages to correct keyboard keys and places the bridge inside <body>', () => {
    // Execute the bridge script in a minimal fake window to verify code -> key mapping.
    const scriptBody = WORLD2CODE_PREVIEW_BRIDGE_SCRIPT.replace(/^<script[^>]*>/i, '').replace(/<\/script>\s*$/i, '');
    const listeners: Record<string, (event: any) => void> = {};
    const dispatched: Array<{ type: string; code?: string; key?: string }> = [];
    class FakeKeyboardEvent {
      type: string;
      code?: string;
      key?: string;
      repeat: boolean;
      constructor(type: string, init?: { code?: string; key?: string; repeat?: boolean }) {
        this.type = type;
        this.code = init?.code;
        this.key = init?.key;
        this.repeat = Boolean(init?.repeat);
      }
    }
    const fakeWindow: Record<string, any> = {
      addEventListener: (type: string, handler: (event: any) => void) => {
        listeners[type] = handler;
      },
      dispatchEvent: (event: { type: string; code?: string; key?: string }) => {
        dispatched.push({ type: event.type, code: event.code, key: event.key });
        return true;
      },
      KeyboardEvent: FakeKeyboardEvent,
    };
    new Function('window', 'KeyboardEvent', scriptBody)(fakeWindow, FakeKeyboardEvent);

    for (const [code, expectedKey] of [
      ['KeyA', 'a'],
      ['Space', ' '],
    ] as const) {
      listeners.message({ data: { w2cKey: { code, down: true, repeat: false } } });
      listeners.message({ data: { w2cKey: { code, down: false, repeat: false } } });
      const keyDown = dispatched.find((event) => event.type === 'keydown' && event.code === code);
      const keyUp = dispatched.find((event) => event.type === 'keyup' && event.code === code);
      expect(keyDown?.key, `keydown key for ${code}`).toBe(expectedKey);
      expect(keyUp?.key, `keyup key for ${code}`).toBe(expectedKey);
    }

    // buildStudioPreviewDocument keeps the bridge inside <body>.
    const good = `<!doctype html><html><head><meta charset="utf-8"></head><body><canvas></canvas><script>${'a'.repeat(240)}</script></body></html>`;
    const doc = buildStudioPreviewDocument(good);
    expect(doc).toContain('__w2cBridgeInstalled');
    expect(doc).toContain('Content-Security-Policy');
    const bodyOpen = doc.search(/<body[^>]*>/i);
    const bodyClose = doc.search(/<\/body>/i);
    const bridgePos = doc.indexOf('__w2cBridgeInstalled');
    expect(bodyOpen).toBeGreaterThanOrEqual(0);
    expect(bodyClose).toBeGreaterThan(bodyOpen);
    expect(bridgePos).toBeGreaterThan(bodyOpen);
    expect(bridgePos).toBeLessThan(bodyClose);
    expect(injectWorldTouchBridge(doc)).toBe(doc);

    // Bridge injection must not be fooled by "<body>" inside a JS string.
    const jsOnlyBody = `<!doctype html><html><head><meta charset="utf-8"></head><body class="real"><script>const s = ${JSON.stringify('<body class="fake">')}; ${'a'.repeat(240)}</script></body></html>`;
    const injected = injectWorldTouchBridge(jsOnlyBody);
    // The bridge goes right after the real <body>, not inside the JS string.
    expect(injected.indexOf('__w2cBridgeInstalled')).toBeLessThan(injected.indexOf('<script>const s'));
    expect(injected).toContain('const s = "<body class=\\"fake\\">"');

    // Attributes containing ">" must not corrupt the tag.
    const attrWithGt = `<!doctype html><html><head></head><body data-x="a>b"><canvas></canvas><script>${'a'.repeat(240)}</script></body></html>`;
    const attrInjected = injectWorldTouchBridge(attrWithGt);
    expect(attrInjected).toContain('<body data-x="a>b">');
    expect(attrInjected.indexOf('__w2cBridgeInstalled')).toBeGreaterThan(attrInjected.indexOf('<body data-x="a>b">') - 1);
  });

  it('allows WebAssembly in CSP for the Rapier player', () => {
    const csp = buildContentSecurityPolicy({ isProd: true, allowUnsafeEval: false });
    expect(csp).toContain("'wasm-unsafe-eval'");
    expect(csp.includes("'unsafe-eval'")).toBe(false);
  });

  it('generates a scene through the AI runtime mock and reports metadata', async () => {
    const result = await generateWorld2CodeScene({ prompt: 'Una plaza nocturna con colores' });
    expect(result.usedFallback).toBe(false);
    expect(result.provider).toBe('mock-provider');
    expect(result.html).toContain('<canvas');
    expect(result.warnings === undefined || Array.isArray(result.warnings)).toBe(true);
  });

  it('truncates very large existing HTML when editing instead of failing', async () => {
    const mockedChat = vi.mocked(executeAiChat);
    mockedChat.mockClear();
    const existingHtml = `<!doctype html><html><body><canvas id="view"></canvas><script>${'x'.repeat(40_000)}</script></body></html>`;
    expect(existingHtml.length).toBeGreaterThan(32_000);

    const result = await generateWorld2CodeScene({
      prompt: 'Haz la escena más brillante',
      existingHtml,
      mode: 'edit',
    });
    expect(result.usedFallback).toBe(false);
    expect(result.html).toContain('<canvas');

    const calls = mockedChat.mock.calls;
    expect(calls.length).toBeGreaterThan(0);
    const lastArgs = calls[calls.length - 1]?.[0];
    const sentContent = String(lastArgs?.messages?.[0]?.content ?? '');
    // The oversized HTML is truncated (with the documented marker) before hitting the AI.
    expect(sentContent.length).toBeLessThan(existingHtml.length);
    expect(sentContent).toContain('[HTML truncado');
  });

  it('aborts on the time budget and returns a fallback with warnings', async () => {
    const mockedChat = vi.mocked(executeAiChat);
    const originalImpl = mockedChat.getMockImplementation();
    mockedChat.mockImplementation(() => new Promise(() => {}));
    vi.useFakeTimers();
    try {
      const pending = generateWorld2CodeScene({ prompt: 'Un mundo que nunca responde' });
      await vi.advanceTimersByTimeAsync(85_000);
      const result = await pending;
      expect(result.usedFallback).toBe(true);
      expect(result.provider).toBe('local-fallback');
      expect(Array.isArray(result.warnings)).toBe(true);
      expect(result.warnings!.length).toBeGreaterThan(0);
      expect(result.html).toContain('<canvas');
    } finally {
      vi.useRealTimers();
      if (originalImpl) mockedChat.mockImplementation(originalImpl);
      else mockedChat.mockReset();
    }
  });

  it('gives World2Code generation the long AI request deadline', async () => {
    const { resolveApiRouteDeadlineMs } = await import('../server/middleware/errorHandler');
    expect(resolveApiRouteDeadlineMs('/api/world2code/generate')).toBe(90_000);
  });
});

describe('World2Code HTTP endpoints', () => {
  let server: ReturnType<typeof createServer> | null = null;

  afterEach(async () => {
    setAuthMode('owner');
    if (!server) return;
    await new Promise<void>((resolve) => server!.close(() => resolve()));
    server = null;
  });

  async function listen(): Promise<string> {
    const app = express();
    app.use(express.json({ limit: '384kb' }));
    registerWorld2CodeRoutes(app);
    app.use(expressErrorHandler);
    server = createServer(app);
    await new Promise<void>((resolve) => server!.listen(0, '127.0.0.1', () => resolve()));
    const address = server.address();
    if (!address || typeof address === 'string') throw new Error('no port');
    return `http://127.0.0.1:${address.port}`;
  }

  it('serves catalog, prompts and code, and rejects bad code paths', async () => {
    const base = await listen();
    const catalog = await fetch(`${base}/api/world2code/catalog`).then((res) => res.json());
    expect(catalog.ok).toBe(true);
    expect(catalog.demos).toHaveLength(6);

    const prompts = await fetch(`${base}/api/world2code/worlds/cafe/prompts`).then((res) => res.json());
    expect(prompts.ok).toBe(true);
    expect(prompts.prompts).toBeTruthy();

    const code = await fetch(`${base}/api/world2code/worlds/wukong/code`).then((res) => res.json());
    expect(code.ok).toBe(true);
    expect(code.files.some((file: { path: string }) => file.path === 'play.html')).toBe(true);

    const file = await fetch(`${base}/api/world2code/worlds/wukong/code-file?path=play.html`).then((res) => res.json());
    expect(file.ok).toBe(true);
    expect(String(file.file.preview).length).toBeGreaterThan(100);

    const bad = await fetch(`${base}/api/world2code/worlds/cafe/code-file?path=../index.html`);
    expect(bad.status).toBe(400);

    const unknownWorld = await fetch(`${base}/api/world2code/worlds/nope/prompts`);
    expect(unknownWorld.status).toBe(404);
  });

  it('protects /generate: auth required, owner only, and validated body', async () => {
    const base = await listen();

    setAuthMode('anon');
    const anon = await fetch(`${base}/api/world2code/generate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ prompt: 'Mundo de prueba' }),
    });
    expect(anon.status).toBe(401);

    setAuthMode('other');
    const other = await fetch(`${base}/api/world2code/generate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ prompt: 'Mundo de prueba' }),
    });
    expect(other.status).toBe(403);

    setAuthMode('owner');
    const shortPrompt = await fetch(`${base}/api/world2code/generate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ prompt: 'x' }),
    });
    expect(shortPrompt.status).toBe(400);

    const tooLong = await fetch(`${base}/api/world2code/generate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ prompt: 'a'.repeat(4001) }),
    });
    expect(tooLong.status).toBe(400);

    const editWithoutHtml = await fetch(`${base}/api/world2code/generate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ prompt: 'Cambia el color', mode: 'edit' }),
    });
    expect(editWithoutHtml.status).toBe(400);

    const oversizedExistingHtml = await fetch(`${base}/api/world2code/generate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        prompt: 'Cambia el color',
        mode: 'edit',
        existingHtml: `<!doctype html><html><body>${'a'.repeat(120_001)}</body></html>`,
      }),
    });
    expect(oversizedExistingHtml.status).toBe(400);
    const oversizedJson = await oversizedExistingHtml.json();
    expect(oversizedJson.ok).toBe(false);

    const invalidJson = await fetch(`${base}/api/world2code/generate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{"prompt": "mundo roto", ',
    });
    expect([400, 413]).toContain(invalidJson.status);
    expect(invalidJson.headers.get('content-type') || '').toContain('application/json');
    const invalidJsonText = await invalidJson.text();
    expect(invalidJsonText.trim().startsWith('{')).toBe(true);
    const invalidJsonBody = JSON.parse(invalidJsonText) as { ok?: boolean; error?: string };
    expect(invalidJsonBody.ok).toBe(false);
    expect(String(invalidJsonBody.error || '').length).toBeGreaterThan(0);
  });

  it('generates a world for the owner and reports provider metadata', async () => {
    const base = await listen();
    setAuthMode('owner');
    const res = await fetch(`${base}/api/world2code/generate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ prompt: 'Una plaza nocturna con un personaje cápsula' }),
    });
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.ok).toBe(true);
    expect(json.provider).toBe('mock-provider');
    expect(json.usedFallback).toBe(false);
    expect(String(json.html)).toContain('<canvas');
  });
});
