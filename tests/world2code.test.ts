import fs from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import express from 'express';
import { createServer } from 'node:http';
import {
  WORLD2CODE_DEMOS,
  buildLocalFallbackWorldHtml,
  extractPlayableWorldHtml,
  world2CodePlayerUrl,
} from '../shared/world2code';
import { buildCanonicalRoute, parseAppRoute } from '../src/shared/dedicatedRoutes';
import { buildContentSecurityPolicy } from '../server/middleware/errorHandler';
import {
  listWorld2CodeCatalog,
  listWorld2CodeCodeFiles,
  readWorld2CodeCodeFile,
  readWorld2CodePrompts,
  resolveWorld2CodePlayerRoot,
} from '../server/services/world2codeStudio';
import { registerWorld2CodeRoutes } from '../server/routes/world2codeRoutes';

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

  it('exposes prompts and executable world code without path traversal', () => {
    const prompts = readWorld2CodePrompts('bicycle') as { jobs?: unknown[] };
    expect(Array.isArray(prompts.jobs)).toBe(true);
    const files = listWorld2CodeCodeFiles('museum');
    expect(files.some((file) => file.path.endsWith('.json') || file.path.endsWith('.js'))).toBe(true);
    const spec = readWorld2CodeCodeFile('racing', 'world.spec.json');
    expect(spec.preview).toContain('controls');
    expect(() => readWorld2CodeCodeFile('racing', '../catalog.json')).toThrow();
    expect(() => readWorld2CodePrompts('not-a-world')).toThrow();
  });

  it('extracts playable HTML from model replies', () => {
    const html = extractPlayableWorldHtml('```html\n<!doctype html><html><body><canvas></canvas></body></html>\n```');
    expect(html).toContain('<canvas>');
    expect(extractPlayableWorldHtml('```html <!DOCTYPE html><html><body><canvas></canvas></body></html>')).toMatch(/^<!DOCTYPE html>/i);
    const wrapped = extractPlayableWorldHtml('import * as THREE from "three";\nconst scene = new THREE.Scene();');
    expect(wrapped).toContain('<!doctype html>');
    expect(extractPlayableWorldHtml('solo texto')).toBeNull();
    expect(buildLocalFallbackWorldHtml('plaza nocturna capsula verde')).toContain('three');
  });

  it('allows WebAssembly in CSP for the Rapier player', () => {
    const csp = buildContentSecurityPolicy({ isProd: true, allowUnsafeEval: false });
    expect(csp).toContain("'wasm-unsafe-eval'");
    expect(csp.includes("'unsafe-eval'")).toBe(false);
  });

  it('gives World2Code generation the long AI request deadline', async () => {
    const { resolveApiRouteDeadlineMs } = await import('../server/middleware/errorHandler');
    expect(resolveApiRouteDeadlineMs('/api/world2code/generate')).toBe(90_000);
  });
});

describe('World2Code HTTP endpoints', () => {
  let server: ReturnType<typeof createServer> | null = null;

  afterEach(async () => {
    if (!server) return;
    await new Promise<void>((resolve) => server!.close(() => resolve()));
    server = null;
  });

  async function listen(): Promise<string> {
    const app = express();
    app.use(express.json({ limit: '1mb' }));
    registerWorld2CodeRoutes(app);
    server = createServer(app);
    await new Promise<void>((resolve) => server!.listen(0, '127.0.0.1', () => resolve()));
    const address = server.address();
    if (!address || typeof address === 'string') throw new Error('no port');
    return `http://127.0.0.1:${address.port}`;
  }

  it('serves catalog, prompts and code, and rejects empty studio prompts', async () => {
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

    const generate = await fetch(`${base}/api/world2code/generate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ prompt: 'x' }),
    });
    expect(generate.status).toBe(400);
  });
});
