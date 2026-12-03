import type { ConsoleLogEntry, TestCaseResult } from '../types';

export interface DomainWorkerRequest {
  type: 'run_domain_tests';
  runId: string;
  emittedModules: Record<string, string>;
  testPath: string;
}

export interface DomainWorkerResponse {
  type: 'domain_result';
  runId: string;
  ok: boolean;
  tests: TestCaseResult[];
  logs: ConsoleLogEntry[];
  durationMs: number;
  errorMessage?: string;
}

function buildDomainRuntimeModuleSource(): string {
  return `
const __suites = [];
const __beforeEach = [];
const __afterEach = [];
let __currentSuite = 'Domain Suite';

export function describe(name, fn) {
  const prev = __currentSuite;
  __currentSuite = String(name || 'Domain Suite');
  try {
    fn();
  } finally {
    __currentSuite = prev;
  }
}

export function it(name, fn) {
  __suites.push({ suite: __currentSuite, name: String(name || 'test'), fn });
}

export const test = it;

export function beforeEach(fn) {
  if (typeof fn === 'function') __beforeEach.push(fn);
}

export function afterEach(fn) {
  if (typeof fn === 'function') __afterEach.push(fn);
}

export function fn(impl) {
  const calls = [];
  const results = [];
  const spy = function(...args) {
    calls.push(args);
    if (typeof impl === 'function') {
      try {
        const res = impl.apply(this, args);
        results.push({ type: 'return', value: res });
        return res;
      } catch (err) {
        results.push({ type: 'throw', value: err });
        throw err;
      }
    }
    results.push({ type: 'return', value: undefined });
    return undefined;
  };
  spy.mock = { calls, results };
  spy.mockClear = () => {
    calls.length = 0;
    results.length = 0;
  };
  return spy;
}

export function deepFreeze(obj, seen = new WeakSet()) {
  if (obj === null || (typeof obj !== 'object' && typeof obj !== 'function')) return obj;
  if (seen.has(obj)) return obj;
  seen.add(obj);
  for (const key of Reflect.ownKeys(obj)) {
    const val = obj[key];
    if (val !== null && (typeof val === 'object' || typeof val === 'function')) {
      deepFreeze(val, seen);
    }
  }
  return Object.freeze(obj);
}

function deepEqual(a, b, seen = new WeakMap()) {
  if (Object.is(a, b)) return true;
  if (a === null || b === null || typeof a !== 'object' || typeof b !== 'object') return false;
  if (a instanceof RegExp && b instanceof RegExp) return a.source === b.source && a.flags === b.flags;
  if (a instanceof Date && b instanceof Date) return a.getTime() === b.getTime();
  if (seen.get(a) === b) return true;
  seen.set(a, b);
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  const keysA = Object.keys(a);
  const keysB = Object.keys(b);
  if (keysA.length !== keysB.length) return false;
  for (const k of keysA) {
    if (!Object.prototype.hasOwnProperty.call(b, k)) return false;
    if (!deepEqual(a[k], b[k], seen)) return false;
  }
  return true;
}

function createExpectation(actual, negated = false) {
  const assert = (cond, msg) => {
    const ok = negated ? !cond : cond;
    if (!ok) throw new Error(negated ? 'Expected NOT: ' + msg : msg);
  };
  const fmt = (v) => { try { return JSON.stringify(v); } catch { return String(v); } };
  const api = {
    toBe(expected) { assert(Object.is(actual, expected), 'Expected ' + fmt(actual) + ' toBe ' + fmt(expected)); },
    toEqual(expected) { assert(deepEqual(actual, expected), 'Expected ' + fmt(actual) + ' toEqual ' + fmt(expected)); },
    toContain(expected) {
      const has = typeof actual === 'string'
        ? actual.includes(String(expected))
        : Array.isArray(actual) && actual.some((x) => deepEqual(x, expected));
      assert(has, 'Expected ' + fmt(actual) + ' toContain ' + fmt(expected));
    },
    toMatch(expected) {
      const ok = expected instanceof RegExp ? expected.test(String(actual)) : String(actual).includes(String(expected));
      assert(ok, 'Expected ' + fmt(actual) + ' toMatch ' + String(expected));
    },
    toHaveLength(expected) {
      const len = actual && typeof actual.length === 'number' ? actual.length : -1;
      assert(len === expected, 'Expected length ' + expected + ', received ' + len);
    },
    toThrow(expected) {
      if (typeof actual !== 'function') throw new Error('expect(fn).toThrow requires a function');
      let didThrow = false;
      let thrown = null;
      try { actual(); } catch (err) { didThrow = true; thrown = err; }
      if (!didThrow) { assert(false, 'Expected function to throw'); return; }
      if (expected !== undefined) {
        const msg = thrown instanceof Error ? thrown.message : String(thrown);
        const matched = expected instanceof RegExp ? expected.test(msg) : msg.includes(String(expected));
        assert(matched, 'Expected thrown "' + msg + '" to match ' + String(expected));
      } else {
        assert(true, 'Unexpected throw');
      }
    },
    toBeTruthy() { assert(Boolean(actual), 'Expected truthy'); },
    toBeFalsy() { assert(!Boolean(actual), 'Expected falsy'); },
    toBeNull() { assert(actual === null, 'Expected null'); },
    toBeUndefined() { assert(actual === undefined, 'Expected undefined'); },
    toBeDefined() { assert(actual !== undefined, 'Expected defined'); },
    toBeGreaterThan(n) { assert(typeof actual === 'number' && actual > n, 'Expected ' + actual + ' > ' + n); },
    toBeLessThan(n) { assert(typeof actual === 'number' && actual < n, 'Expected ' + actual + ' < ' + n); },
    toBeCloseTo(n, precision = 2) {
      const pow = Math.pow(10, precision);
      assert(typeof actual === 'number' && Math.abs(actual - n) < 0.5 / pow, 'Expected ' + actual + ' close to ' + n);
    },
    toHaveBeenCalled() {
      const calls = actual && actual.mock && Array.isArray(actual.mock.calls) ? actual.mock.calls.length : -1;
      assert(calls > 0, 'Expected spy to have been called');
    },
    toHaveBeenCalledTimes(n) {
      const calls = actual && actual.mock && Array.isArray(actual.mock.calls) ? actual.mock.calls.length : -1;
      assert(calls === n, 'Expected spy calls ' + n + ', received ' + calls);
    },
    toHaveBeenCalledWith(...args) {
      const calls = actual && actual.mock && Array.isArray(actual.mock.calls) ? actual.mock.calls : [];
      assert(calls.some((c) => deepEqual(c, args)), 'Expected spy to be called with ' + fmt(args));
    },
  };
  Object.defineProperty(api, 'not', { get: () => createExpectation(actual, !negated) });
  return api;
}

export function expect(actual) {
  return createExpectation(actual, false);
}

export async function __runDomainSuites() {
  const results = [];
  for (let i = 0; i < __suites.length; i += 1) {
    const t = __suites[i];
    const t0 = performance.now();
    try {
      for (const hook of __beforeEach) await Promise.resolve(hook());
      await Promise.race([
        Promise.resolve(t.fn()),
        new Promise((_, reject) => setTimeout(() => reject(new Error('Test timeout (>1200ms)')), 1200)),
      ]);
      results.push({
        id: 'dtc-' + i,
        suite: t.suite,
        name: t.name,
        passed: true,
        durationMs: Math.max(1, Math.round(performance.now() - t0)),
      });
    } catch (err) {
      results.push({
        id: 'dtc-' + i,
        suite: t.suite,
        name: t.name,
        passed: false,
        durationMs: Math.max(1, Math.round(performance.now() - t0)),
        error: err instanceof Error ? err.message : String(err),
      });
    } finally {
      for (const hook of __afterEach) {
        try { await Promise.resolve(hook()); } catch {}
      }
    }
  }
  return results;
}
`;
}

function rewriteBareSpecifiers(
  code: string,
  urlMap: Map<string, string>
): string {
  return code.replace(
    /((?:import|export)\s+(?:[^'"]*?\s+from\s+)?|import\s*\(\s*)(['"])([^'"]+)\2/g,
    (_full, prefix: string, quote: string, spec: string) => {
      const mapped = urlMap.get(spec);
      if (mapped) return `${prefix}${quote}${mapped}${quote}`;
      return `${prefix}${quote}${spec}${quote}`;
    }
  );
}

async function executeDomainModules(
  req: DomainWorkerRequest
): Promise<DomainWorkerResponse> {
  const t0 = performance.now();
  const logs: ConsoleLogEntry[] = [];
  const createdUrls: string[] = [];

  let loopCount = 0;
  const g = globalThis as Record<string, unknown>;
  g.__LAB_LOOP_TICK = () => {
    loopCount += 1;
    if (loopCount > 120000) {
      throw new Error('LoopGuardExceeded: >120.000 iteraciones en dominio');
    }
  };

  try {
    const urlMap = new Map<string, string>();
    const makeUrl = (src: string): string => {
      const url = URL.createObjectURL(new Blob([src], { type: 'text/javascript' }));
      createdUrls.push(url);
      return url;
    };

    urlMap.set('@lab/test', makeUrl(buildDomainRuntimeModuleSource()));

    // First register placeholder URLs? Resolve topologically or iteratively in two passes
    const entries = Object.entries(req.emittedModules);
    // Iteratively rewrite bottom-up so leaf modules resolve cleanly
    for (let pass = 0; pass < 3; pass += 1) {
      for (const [modKey, rawCode] of entries) {
        if (pass === 2 || !rawCode.includes('/@vfs/')) {
          if (!urlMap.has(modKey)) {
            const rewritten = rewriteBareSpecifiers(rawCode, urlMap);
            urlMap.set(modKey, makeUrl(rewritten));
          }
        }
      }
    }

    const testUrl = urlMap.get(req.testPath);
    if (!testUrl) {
      throw new Error(`No se encontró el módulo de test de dominio: ${req.testPath}`);
    }

    const testRuntimeMod = (await import(/* @vite-ignore */ urlMap.get('@lab/test')!)) as {
      __runDomainSuites: () => Promise<TestCaseResult[]>;
    };
    await import(/* @vite-ignore */ testUrl);
    const tests = await testRuntimeMod.__runDomainSuites();

    return {
      type: 'domain_result',
      runId: req.runId,
      ok: tests.every((t) => t.passed),
      tests,
      logs,
      durationMs: Math.max(1, Math.round(performance.now() - t0)),
    };
  } catch (err) {
    return {
      type: 'domain_result',
      runId: req.runId,
      ok: false,
      tests: [],
      logs,
      durationMs: Math.max(1, Math.round(performance.now() - t0)),
      errorMessage: err instanceof Error ? err.message : String(err),
    };
  } finally {
    delete g.__LAB_LOOP_TICK;
    for (const u of createdUrls) {
      try {
        URL.revokeObjectURL(u);
      } catch {
        // ignore
      }
    }
  }
}

if (
  typeof self !== 'undefined' &&
  typeof (self as unknown as { document?: unknown }).document === 'undefined' &&
  typeof self.addEventListener === 'function'
) {
  self.addEventListener('message', (ev: MessageEvent<DomainWorkerRequest>) => {
    const payload = ev.data;
    if (!payload || payload.type !== 'run_domain_tests') return;
    void executeDomainModules(payload).then((res) => {
      self.postMessage(res);
    });
  });
}
