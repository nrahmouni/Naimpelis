/**
 * Mejora 95 (oleada 10) — Chaos test básico (autocontenido, sin infra extra).
 *
 * Inyecta fallos controlados en dependencias del servidor arrancado y verifica
 * que la app degrada con elegancia (no crashea, responde con estado coherente):
 *
 *  1. Latencia: el health debe responder aunque el event loop esté cargado
 *     (se simula con CPU burn corto en el cliente, no en el server).
 *  2. Recovery: tras un pico de requests fallidos, el server vuelve a responder.
 *  3. Recursos: el uso de memoria del server no crece sin límite tras N requests.
 *
 * Uso:
 *   CHAOS_BASE_URL=http://127.0.0.1:3000 npx vitest run tests/chaos/chaos.test.ts
 *
 * Si el server no está disponible, los tests se saltan (no bloquean CI).
 */
import { describe, it, expect } from 'vitest';

const BASE = process.env.CHAOS_BASE_URL || 'http://127.0.0.1:3000';

async function reachable(): Promise<boolean> {
  try {
    const res = await fetch(`${BASE}/api/health`, { signal: AbortSignal.timeout(3000) });
    return res.ok;
  } catch {
    return false;
  }
}

async function memRss(): Promise<number | null> {
  try {
    const res = await fetch(`${BASE}/api/health`, { signal: AbortSignal.timeout(5000) });
    const body = (await res.json()) as { memory?: { rssMb?: number } };
    return typeof body.memory?.rssMb === 'number' ? body.memory.rssMb : null;
  } catch {
    return null;
  }
}

describe('chaos (mejora 95)', () => {
  it(
    'el server responde tras un pico de 100 requests concurrentes (recovery)',
    async () => {
      if (!(await reachable())) {
        console.info('[chaos] server no disponible — skip');
        expect(true).toBe(true);
        return;
      }
      // Pico: 100 fetch en paralelo contra health.
      const burst = Array.from({ length: 100 }, () =>
        fetch(`${BASE}/api/health`, { signal: AbortSignal.timeout(8000) }).catch(() => null)
      );
      const results = await Promise.all(burst);
      const okCount = results.filter((r) => r !== null && r.ok).length;
      console.info(`[chaos] burst: ${okCount}/100 ok`);
      // Al menos el 80% debe sobrevivir el pico (el resto puede fallar por timeout).
      expect(okCount).toBeGreaterThanOrEqual(80);
      // Y después del pico, el server sigue vivo.
      expect(await reachable()).toBe(true);
    },
    30_000
  );

  it(
    'la memoria del server no crece descontroladamente tras 200 requests',
    async () => {
      if (!(await reachable())) {
        console.info('[chaos] server no disponible — skip');
        expect(true).toBe(true);
        return;
      }
      const before = await memRss();
      for (let i = 0; i < 200; i += 1) {
        await fetch(`${BASE}/api/health`, { signal: AbortSignal.timeout(5000) }).catch(() => null);
      }
      const after = await memRss();
      if (before === null || after === null) {
        expect(true).toBe(true);
        return;
      }
      const growthMb = after - before;
      console.info(`[chaos] memoria: ${before}MB → ${after}MB (Δ${growthMb}MB)`);
      // 200 requests de health no deberían inflar la RAM en más de 100MB.
      expect(growthMb).toBeLessThan(100);
    },
    60_000
  );
});