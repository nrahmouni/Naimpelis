/**
 * Mejora 98 (oleada 10) — E2E boot test.
 *
 * Arranca el servidor construido (`dist-server/server.mjs`) en un puerto libre,
 * espera a `/api/health`, verifica endpoints clave (health, robots, sitemap,
 * SPA index) y termina el proceso limpiamente. Si `dist-server/server.mjs` no
 * existe, el test se salta (el build se genera en CI/deploy).
 *
 * Ejecutar: `npx vitest run tests/boot/serverBoot.test.ts`
 * (vive en `tests/boot/` porque `tests/e2e/**` está excluido del include de
 * vitest — esa carpeta es de Playwright).
 */
import { describe, it, expect, afterAll } from 'vitest';
import { spawn, type ChildProcess } from 'node:child_process';
import { existsSync } from 'node:fs';
import path from 'node:path';
import net from 'node:net';

const SERVER_ENTRY = path.resolve(process.cwd(), 'dist-server/server.mjs');
const SKIP = !existsSync(SERVER_ENTRY);

let serverProc: ChildProcess | null = null;
let baseUrl = '';

async function findFreePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.unref();
    srv.on('error', reject);
    srv.listen(0, '127.0.0.1', () => {
      const address = srv.address();
      const port = typeof address === 'object' && address ? address.port : 0;
      srv.close(() => resolve(port));
    });
  });
}

async function waitForHealth(timeoutMs: number): Promise<boolean> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(`${baseUrl}/api/health`, { signal: AbortSignal.timeout(3000) });
      if (res.ok) return true;
    } catch {
      // aún arrancando
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  return false;
}

describe('E2E boot (mejora 98)', () => {
  afterAll(() => {
    if (serverProc && !serverProc.killed) {
      serverProc.kill('SIGTERM');
      serverProc = null;
    }
  });

  it(
    'arranca el server, responde /api/health y sirve robots/sitemap/SPA',
    async () => {
      if (SKIP) {
        console.info('[boot] dist-server/server.mjs no existe — skip (se genera en build)');
        expect(true).toBe(true);
        return;
      }
      const port = await findFreePort();
      baseUrl = `http://127.0.0.1:${port}`;
      serverProc = spawn(process.execPath, [SERVER_ENTRY, '--port', String(port)], {
        cwd: process.cwd(),
        env: {
          ...process.env,
          PORT: String(port),
          NODE_ENV: 'test',
          RIFFAN_DISABLE_WARMUP: '1',
        },
        stdio: ['ignore', 'pipe', 'pipe'],
      });
      const bootOk = await waitForHealth(45_000);
      expect(bootOk, 'el server no respondió /api/health en 45s').toBe(true);

      // Health
      const health = (await (await fetch(`${baseUrl}/api/health`)).json()) as {
        ok?: boolean;
        status?: string;
      };
      expect(health.ok === true || health.status === 'ok').toBe(true);

      // Robots + sitemap (mejora 84). Las rutas se sirven antes del catch-all SPA.
      const robotsRes = await fetch(`${baseUrl}/robots.txt`);
      expect(robotsRes.status).toBe(200);
      expect(await robotsRes.text()).toContain('Sitemap:');
      const sitemapRes = await fetch(`${baseUrl}/sitemap.xml`);
      expect(sitemapRes.status).toBe(200);
      expect(await sitemapRes.text()).toContain('<urlset');

      // SPA index
      const indexRes = await fetch(`${baseUrl}/`);
      expect(indexRes.status).toBe(200);
      expect(await indexRes.text()).toContain('<div id="root">');

      // API 404 JSON (no HTML)
      const api404 = await fetch(`${baseUrl}/api/does-not-exist`);
      expect(api404.status).toBe(404);
      expect(api404.headers.get('content-type')).toContain('application/json');
    },
    90_000
  );
});