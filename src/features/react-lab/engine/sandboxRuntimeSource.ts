import type { NetworkSimulationMode } from '../types';

function escapeForHtmlScript(raw: string): string {
  return raw.replace(/</g, '\\u003c').replace(/>/g, '\\u003e').replace(/&/g, '\\u0026');
}

export function buildLabTestRuntimeModule(): string {
  return `
import { React, ReactDOMClient } from '@lab/vendor';

const __suites = [];
const __beforeEachHooks = [];
const __afterEachHooks = [];
let __currentSuite = 'Suite Principal';
const __mountedRoots = [];
const MAX_COMPONENT_RENDERS = 250;
const PER_TEST_TIMEOUT_MS = 2500;

export function __trackComponentRender(type) {
  if (typeof type !== 'function') return;
  const name = type.displayName || type.name || 'Anonymous';
  const map = (globalThis.__LAB_RENDER_COUNTS = globalThis.__LAB_RENDER_COUNTS || {});
  const nextCount = (map[name] || 0) + 1;
  map[name] = nextCount;
  if (nextCount > MAX_COMPONENT_RENDERS) {
    throw new Error('RenderLoopError: ' + name + ' superó ' + MAX_COMPONENT_RENDERS + ' re-renders en una ejecución (posible useEffect sin dependencias).');
  }
}

export function __resetRenderCounts() {
  globalThis.__LAB_RENDER_COUNTS = {};
}

export function __getRenderCounts() {
  return { ...(globalThis.__LAB_RENDER_COUNTS || {}) };
}

export function describe(name, fn) {
  const prev = __currentSuite;
  __currentSuite = String(name || 'Suite');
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
  if (typeof fn === 'function') __beforeEachHooks.push(fn);
}

export function afterEach(fn) {
  if (typeof fn === 'function') __afterEachHooks.push(fn);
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
  if (obj === null || (typeof obj !== 'object' && typeof obj !== 'function')) {
    return obj;
  }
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
  if (a === null || b === null || typeof a !== 'object' || typeof b !== 'object') {
    return false;
  }
  if (a instanceof RegExp && b instanceof RegExp) {
    return a.source === b.source && a.flags === b.flags;
  }
  if (a instanceof Date && b instanceof Date) {
    return a.getTime() === b.getTime();
  }
  if (seen.get(a) === b) return true;
  seen.set(a, b);
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  if (a instanceof Map && b instanceof Map) {
    if (a.size !== b.size) return false;
    for (const [k, v] of a.entries()) {
      if (!b.has(k) || !deepEqual(v, b.get(k), seen)) return false;
    }
    return true;
  }
  if (a instanceof Set && b instanceof Set) {
    if (a.size !== b.size) return false;
    for (const v of a.values()) {
      if (!b.has(v)) return false;
    }
    return true;
  }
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
  const fmt = (v) => {
    try { return JSON.stringify(v); } catch { return String(v); }
  };
  const api = {
    toBe(expected) {
      assert(Object.is(actual, expected), 'Expected ' + fmt(actual) + ' toBe ' + fmt(expected));
    },
    toEqual(expected) {
      assert(deepEqual(actual, expected), 'Expected ' + fmt(actual) + ' toEqual ' + fmt(expected));
    },
    toContain(expected) {
      let has = false;
      if (typeof actual === 'string') has = actual.includes(String(expected));
      else if (Array.isArray(actual)) has = actual.some((x) => deepEqual(x, expected));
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
      if (typeof actual !== 'function') {
        throw new Error('expect(fn).toThrow requires a function');
      }
      let thrown = null;
      let didThrow = false;
      try {
        actual();
      } catch (err) {
        didThrow = true;
        thrown = err;
      }
      if (!didThrow) {
        assert(false, 'Expected function to throw');
        return;
      }
      if (expected !== undefined) {
        const msg = thrown instanceof Error ? thrown.message : String(thrown);
        const matched = expected instanceof RegExp ? expected.test(msg) : msg.includes(String(expected));
        assert(matched, 'Expected thrown error "' + msg + '" to match ' + String(expected));
      } else {
        assert(true, 'Unexpected throw');
      }
    },
    toBeTruthy() {
      assert(Boolean(actual), 'Expected truthy, got ' + fmt(actual));
    },
    toBeFalsy() {
      assert(!Boolean(actual), 'Expected falsy, got ' + fmt(actual));
    },
    toBeNull() {
      assert(actual === null, 'Expected null, got ' + fmt(actual));
    },
    toBeUndefined() {
      assert(actual === undefined, 'Expected undefined, got ' + fmt(actual));
    },
    toBeDefined() {
      assert(actual !== undefined, 'Expected value to be defined');
    },
    toBeGreaterThan(n) {
      assert(typeof actual === 'number' && actual > n, 'Expected ' + actual + ' > ' + n);
    },
    toBeLessThan(n) {
      assert(typeof actual === 'number' && actual < n, 'Expected ' + actual + ' < ' + n);
    },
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
      assert(calls === n, 'Expected spy to be called ' + n + ' times, got ' + calls);
    },
    toHaveBeenCalledWith(...args) {
      const calls = actual && actual.mock && Array.isArray(actual.mock.calls) ? actual.mock.calls : [];
      assert(calls.some((c) => deepEqual(c, args)), 'Expected spy to be called with ' + fmt(args));
    },
  };
  Object.defineProperty(api, 'not', {
    get() {
      return createExpectation(actual, !negated);
    },
  });
  return api;
}

export function expect(actual) {
  return createExpectation(actual, false);
}

function matchText(nodeText, matcher) {
  const clean = String(nodeText || '').replace(/\\s+/g, ' ').trim();
  if (matcher instanceof RegExp) return matcher.test(clean);
  return clean.toLowerCase().includes(String(matcher).toLowerCase());
}

function findMatchingElements(container, matcher) {
  const results = [];
  const all = container.querySelectorAll('*');
  for (const el of all) {
    if (el.tagName === 'SCRIPT' || el.tagName === 'STYLE') continue;
    const directText = Array.from(el.childNodes)
      .filter((n) => n.nodeType === 3)
      .map((n) => n.textContent || '')
      .join(' ')
      .trim();
    if (directText && matchText(directText, matcher)) {
      results.push(el);
    } else if (matchText(el.textContent || '', matcher)) {
      const childMatches = Array.from(el.children).some((c) => matchText(c.textContent || '', matcher));
      if (!childMatches) results.push(el);
    }
  }
  return results;
}

export function cleanup() {
  while (__mountedRoots.length > 0) {
    const item = __mountedRoots.pop();
    try { item.root.unmount(); } catch {}
    try { item.container.remove(); } catch {}
  }
}

export function render(element) {
  const hostRoot = document.getElementById('test-stage') || document.body;
  const container = document.createElement('div');
  hostRoot.appendChild(container);
  const root = ReactDOMClient.createRoot(container);
  root.render(element);
  __mountedRoots.push({ root, container });

  const queryByText = (matcher) => findMatchingElements(container, matcher)[0] || null;
  const getByText = (matcher) => {
    const found = queryByText(matcher);
    if (!found) throw new Error('Unable to find element with text: ' + String(matcher) + ' in: ' + container.innerHTML.slice(0, 300));
    return found;
  };
  const getAllByText = (matcher) => {
    const found = findMatchingElements(container, matcher);
    if (found.length === 0) throw new Error('Unable to find elements with text: ' + String(matcher));
    return found;
  };
  const getByRole = (role, opts) => {
    const roleMap = { button: 'button', textbox: 'input,textarea', heading: 'h1,h2,h3,h4,h5,h6', status: '[role="status"]', slider: 'input[type="range"],[role="slider"]', combobox: 'select,[role="combobox"]' };
    const selector = '[role="' + role + '"]' + (roleMap[role] ? ',' + roleMap[role] : '');
    const candidates = Array.from(container.querySelectorAll(selector));
    const filtered = opts && opts.name ? candidates.filter((el) => matchText(el.getAttribute('aria-label') || el.textContent || '', opts.name)) : candidates;
    if (!filtered[0]) throw new Error('Unable to find role "' + role + '"' + (opts?.name ? ' with name ' + String(opts.name) : ''));
    return filtered[0];
  };
  const getByLabelText = (matcher) => {
    const all = Array.from(container.querySelectorAll('input,select,textarea,button,[aria-label]'));
    for (const el of all) {
      const aria = el.getAttribute('aria-label') || '';
      if (aria && matchText(aria, matcher)) return el;
      const id = el.getAttribute('id');
      if (id) {
        const lbl = container.querySelector('label[for="' + id + '"]');
        if (lbl && matchText(lbl.textContent || '', matcher)) return el;
      }
    }
    throw new Error('Unable to find element by label: ' + String(matcher));
  };
  const getByPlaceholderText = (matcher) => {
    const all = Array.from(container.querySelectorAll('[placeholder]'));
    const found = all.find((el) => matchText(el.getAttribute('placeholder') || '', matcher));
    if (!found) throw new Error('Unable to find placeholder: ' + String(matcher));
    return found;
  };
  const getByTestId = (id) => {
    const found = container.querySelector('[data-testid="' + id + '"]');
    if (!found) throw new Error('Unable to find data-testid="' + id + '"');
    return found;
  };

  return {
    container,
    unmount: () => root.unmount(),
    rerender: (nextEl) => root.render(nextEl),
    getByText,
    queryByText,
    getAllByText,
    getByRole,
    getByLabelText,
    getByPlaceholderText,
    getByTestId,
  };
}

function setNativeInputValue(el, value) {
  const proto = el instanceof HTMLInputElement
    ? HTMLInputElement.prototype
    : el instanceof HTMLTextAreaElement
      ? HTMLTextAreaElement.prototype
      : el instanceof HTMLSelectElement
        ? HTMLSelectElement.prototype
        : null;
  const descriptor = proto ? Object.getOwnPropertyDescriptor(proto, 'value') : null;
  if (descriptor && descriptor.set) {
    descriptor.set.call(el, value);
  } else {
    el.value = value;
  }
}

export const fireEvent = {
  click(element) {
    element.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
  },
  change(element, init) {
    if (init && init.target) {
      if (init.target.value !== undefined) setNativeInputValue(element, init.target.value);
      if (init.target.checked !== undefined) element.checked = Boolean(init.target.checked);
    }
    element.dispatchEvent(new Event('input', { bubbles: true, cancelable: true }));
    element.dispatchEvent(new Event('change', { bubbles: true, cancelable: true }));
  },
  keyDown(element, init) {
    element.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init }));
  },
  submit(element) {
    element.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
  },
  scroll(element, init) {
    if (init && init.target) {
      if (init.target.scrollTop !== undefined) {
        try {
          if (getComputedStyle(element).overflowY === 'visible') {
            element.style.overflowY = 'auto';
          }
        } catch {}
        element.scrollTop = init.target.scrollTop;
        if (element.scrollTop !== init.target.scrollTop) {
          try {
            Object.defineProperty(element, 'scrollTop', {
              value: init.target.scrollTop,
              configurable: true,
              writable: true,
            });
          } catch {}
        }
      }
      if (init.target.scrollLeft !== undefined) {
        element.scrollLeft = init.target.scrollLeft;
      }
    }
    element.dispatchEvent(new Event('scroll', { bubbles: false, cancelable: false }));
  },
};

export async function waitFor(callback, opts = {}) {
  const timeout = typeof opts.timeout === 'number' ? opts.timeout : 1000;
  const start = performance.now();
  let lastError = null;
  while (performance.now() - start < timeout) {
    try {
      await callback();
      return;
    } catch (err) {
      lastError = err;
      await new Promise((r) => setTimeout(r, 20));
    }
  }
  throw lastError || new Error('waitFor timed out');
}

export async function __runAllRegisteredSuites() {
  const results = [];
  for (let i = 0; i < __suites.length; i += 1) {
    const t = __suites[i];
    const t0 = performance.now();
    try {
      cleanup();
      for (const hook of __beforeEachHooks) {
        await Promise.resolve(hook());
      }
      await Promise.race([
        Promise.resolve(t.fn()),
        new Promise((_, reject) => setTimeout(() => reject(new Error('Test timeout (>1200ms)')), PER_TEST_TIMEOUT_MS)),
      ]);
      await new Promise((r) => setTimeout(r, 12));
      results.push({
        id: 'tc-' + i,
        suite: t.suite,
        name: t.name,
        passed: true,
        durationMs: Math.max(1, Math.round(performance.now() - t0)),
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      const enriched = msg.includes('read only property') || msg.includes('Cannot assign to read only')
        ? msg + ' (Mutación detectada sobre objeto congelado con deepFreeze)'
        : msg;
      results.push({
        id: 'tc-' + i,
        suite: t.suite,
        name: t.name,
        passed: false,
        durationMs: Math.max(1, Math.round(performance.now() - t0)),
        error: enriched,
      });
    } finally {
      for (const hook of __afterEachHooks) {
        try { await Promise.resolve(hook()); } catch {}
      }
      cleanup();
    }
  }
  return results;
}
`;
}

export function buildSandboxSrcDoc(params: {
  runId: string;
  vendorBundleCode: string;
  emittedModules: Record<string, string>;
  entryFile: string;
  testFile?: string;
  hiddenTestFile?: string;
  networkMode: NetworkSimulationMode;
}): string {
  const payload = {
    runId: params.runId,
    vendorBundleCode: params.vendorBundleCode,
    testRuntimeCode: buildLabTestRuntimeModule(),
    emittedModules: params.emittedModules,
    entryPath: params.entryFile.replace(/^\/+/, ''),
    testPath: params.testFile ? params.testFile.replace(/^\/+/, '') : null,
    hiddenTestPath: params.hiddenTestFile ? params.hiddenTestFile.replace(/^\/+/, '') : null,
    networkMode: params.networkMode,
  };

  const safeJson = escapeForHtmlScript(JSON.stringify(payload));

  return `<!doctype html>
<html lang="es">
<head>
<meta charset="UTF-8" />
<style>
  *, *::before, *::after { box-sizing: border-box; }
  html, body { margin: 0; padding: 0; background: #000000; color: #F5F5F5; font-family: 'Plus Jakarta Sans', system-ui, -apple-system, sans-serif; font-size: 13px; line-height: 1.45; }
  #app-root { padding: 14px; min-height: 100vh; }
  #test-stage { position: fixed; left: -9999px; top: -9999px; width: 640px; opacity: 0; pointer-events: none; }
  button { font: inherit; cursor: pointer; background: #141414; color: #F5F5F5; border: 1px solid #2A2A2A; border-radius: 6px; padding: 6px 12px; }
  button:hover { border-color: #525252; background: #1E1E1E; }
  button:disabled { opacity: 0.45; cursor: not-allowed; }
  input, select, textarea { font: inherit; background: #0A0A0A; color: #F5F5F5; border: 1px solid #2A2A2A; border-radius: 6px; padding: 6px 10px; }
  table { width: 100%; border-collapse: collapse; }
  th, td { border-bottom: 1px solid #1F1F1F; padding: 6px 8px; text-align: left; }
</style>
</head>
<body>
<div id="app-root"></div>
<div id="test-stage" aria-hidden="true"></div>
<script>
(function() {
  const CFG = ${safeJson};
  const RUN_ID = CFG.runId;
  const LOGS = [];
  const MAX_LOGS = 500;
  const createdBlobUrls = [];
  const tStart = performance.now();
  let completed = false;
  let loopTicks = 0;

  globalThis.__LAB_LOOP_TICK = function() {
    loopTicks += 1;
    if (loopTicks > 120000) {
      throw new Error('LoopGuardExceeded: >120.000 iteraciones síncronas bloqueadas para evitar cuelgue.');
    }
  };

  try {
    if (typeof window.crypto === 'undefined') {
      try {
        Object.defineProperty(window, 'crypto', { value: {}, configurable: true, writable: true });
      } catch {}
    }
    if (window.crypto && typeof window.crypto.randomUUID !== 'function') {
      var __fallbackRandomUuid = function() {
        if (window.crypto && typeof window.crypto.getRandomValues === 'function') {
          return ('10000000-1000-4000-8000-100000000000').replace(/[018]/g, function(c) {
            return (Number(c) ^ (window.crypto.getRandomValues(new Uint8Array(1))[0] & (15 >> (Number(c) / 4)))).toString(16);
          });
        }
        return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function(c) {
          var r = (Math.random() * 16) | 0;
          var v = c === 'x' ? r : ((r & 0x3) | 0x8);
          return v.toString(16);
        });
      };
      try {
        window.crypto.randomUUID = __fallbackRandomUuid;
      } catch {
        try {
          Object.defineProperty(window.crypto, 'randomUUID', {
            value: __fallbackRandomUuid,
            configurable: true,
            writable: true,
          });
        } catch {}
      }
    }
    if (typeof globalThis !== 'undefined' && globalThis.crypto !== window.crypto) {
      try { globalThis.crypto = window.crypto; } catch {}
    }
  } catch {}

  try {
    void window.localStorage;
  } catch {
    const __memStore = Object.create(null);
    const __memStorage = {
      getItem: function(k) {
        return Object.prototype.hasOwnProperty.call(__memStore, String(k)) ? __memStore[String(k)] : null;
      },
      setItem: function(k, v) {
        __memStore[String(k)] = String(v);
      },
      removeItem: function(k) {
        delete __memStore[String(k)];
      },
      clear: function() {
        for (const k in __memStore) delete __memStore[k];
      },
      key: function(i) {
        const keys = Object.keys(__memStore);
        return i >= 0 && i < keys.length ? keys[i] : null;
      },
      get length() {
        return Object.keys(__memStore).length;
      },
    };
    try {
      Object.defineProperty(window, 'localStorage', { value: __memStorage, configurable: true });
    } catch {}
  }

  function postRpc(type, extra) {
    try {
      window.parent.postMessage({ __labRpc: true, runId: RUN_ID, type: type, ...extra }, '*');
    } catch {}
  }

  function revokeAllBlobUrls() {
    while (createdBlobUrls.length > 0) {
      const u = createdBlobUrls.pop();
      try { URL.revokeObjectURL(u); } catch {}
    }
  }
  window.__LAB_REVOKE_BLOBS = revokeAllBlobUrls;

  const heartbeatId = setInterval(() => {
    if (completed) {
      clearInterval(heartbeatId);
      return;
    }
    postRpc('heartbeat', { ts: Date.now() });
  }, 250);
  window.__LAB_MARK_DONE = function() {
    completed = true;
    clearInterval(heartbeatId);
  };

  function pushLog(level, args) {
    const text = Array.from(args).map((a) => {
      if (a instanceof Error) return a.message;
      if (typeof a === 'object' && a !== null) {
        try { return JSON.stringify(a); } catch { return String(a); }
      }
      return String(a);
    }).join(' ');
    if (LOGS.length >= MAX_LOGS) LOGS.shift();
    LOGS.push({
      id: 'log-' + LOGS.length + '-' + Date.now(),
      level: level,
      text: text.slice(0, 1200),
      timestamp: Date.now(),
    });
  }

  const origConsole = { log: console.log, warn: console.warn, error: console.error, info: console.info };
  console.log = function() { pushLog('log', arguments); origConsole.log.apply(console, arguments); };
  console.warn = function() { pushLog('warn', arguments); origConsole.warn.apply(console, arguments); };
  console.error = function() { pushLog('error', arguments); origConsole.error.apply(console, arguments); };
  console.info = function() { pushLog('info', arguments); origConsole.info.apply(console, arguments); };

  window.addEventListener('error', function(ev) {
    pushLog('error', [ev.message || 'Uncaught Runtime Error']);
    if (!completed) {
      completed = true;
      clearInterval(heartbeatId);
      revokeAllBlobUrls();
      postRpc('runtime_error', { errorMessage: ev.message || 'Uncaught Error', logs: LOGS, durationMs: Math.round(performance.now() - tStart) });
    }
  });
  window.addEventListener('unhandledrejection', function(ev) {
    const msg = ev.reason instanceof Error ? ev.reason.message : String(ev.reason || 'Unhandled rejection');
    pushLog('error', [msg]);
  });

  // Simulated deterministic classroom/activity API + Network Latency/Offline/500 simulator
  const MOCK_ACTIVITIES = {
    fracciones: { id: 'fracciones', title: 'Recta de Fracciones Equivalentes', difficulty: 2, items: ['1/2 = 2/4', '2/3 = 4/6', '3/4 = 6/8'] },
    algebra: { id: 'algebra', title: 'Expresiones Algebraicas Nivel 2', difficulty: 3, items: ['2*x + 3', '4*(x - 1)', 'x^2 + 2*x'] },
    geometria: { id: 'geometria', title: 'Simetría y Polígonos en Cuadrícula', difficulty: 4, items: ['Cuadrado 4x4', 'Triángulo rectángulo', 'Hexágono regular'] },
  };
  const origFetch = window.fetch ? window.fetch.bind(window) : null;
  window.fetch = function(input, init) {
    const url = typeof input === 'string' ? input : (input && input.url) || '';
    const mode = CFG.networkMode || 'fast';
    const signal = init && init.signal;

    if (!url.startsWith('/') && !url.startsWith('blob:') && !url.startsWith('data:')) {
      return Promise.reject(new TypeError('Blocked external network call inside sandbox: ' + url));
    }

    if (mode === 'offline') {
      return Promise.reject(new TypeError('Failed to fetch (Simulated Offline Mode)'));
    }

    const delayMs = mode === 'slow3g' ? (url.includes('fracciones') ? 220 : url.includes('algebra') ? 90 : 180) : 10;

    return new Promise((resolve, reject) => {
      if (signal && signal.aborted) {
        const abortErr = new Error('The operation was aborted.');
        abortErr.name = 'AbortError';
        reject(abortErr);
        return;
      }
      const timer = setTimeout(() => {
        if (signal && signal.aborted) {
          const abortErr = new Error('The operation was aborted.');
          abortErr.name = 'AbortError';
          reject(abortErr);
          return;
        }
        if (mode === 'error500') {
          resolve(new Response(JSON.stringify({ ok: false, error: 'Simulated HTTP 500 Server Error' }), { status: 500, headers: { 'Content-Type': 'application/json' } }));
          return;
        }
        if (url.startsWith('/api/lab/activities')) {
          const q = url.split('topic=')[1] || 'fracciones';
          const topicKey = decodeURIComponent(q.split('&')[0]);
          const data = MOCK_ACTIVITIES[topicKey] || { id: topicKey, title: 'Actividad ' + topicKey, difficulty: 1, items: [topicKey + ' #1'] };
          resolve(new Response(JSON.stringify(data), { status: 200, headers: { 'Content-Type': 'application/json' } }));
          return;
        }
        if (url.startsWith('/api/lab/classroom-answers')) {
          resolve(new Response(JSON.stringify({ ok: true, accepted: true }), { status: 200, headers: { 'Content-Type': 'application/json' } }));
          return;
        }
        if (origFetch) {
          origFetch(input, init).then(resolve, reject);
        } else {
          resolve(new Response('{}', { status: 200 }));
        }
      }, delayMs);

      if (signal && typeof signal.addEventListener === 'function') {
        signal.addEventListener('abort', () => {
          clearTimeout(timer);
          const abortErr = new Error('The operation was aborted.');
          abortErr.name = 'AbortError';
          reject(abortErr);
        }, { once: true });
      }
    });
  };

  function makeModuleUrl(code) {
    try {
      const url = URL.createObjectURL(new Blob([code], { type: 'text/javascript' }));
      createdBlobUrls.push(url);
      return url;
    } catch {
      return 'data:text/javascript;charset=utf-8,' + encodeURIComponent(code);
    }
  }

  const vendorUrl = makeModuleUrl(CFG.vendorBundleCode);
  const imports = {
    '@lab/vendor': vendorUrl,
  };

  const reactShim = "import { React } from '@lab/vendor'; export default React; export const { useState, useEffect, useReducer, useRef, useMemo, useCallback, useContext, createContext, memo, Fragment, createElement, Children, cloneElement, isValidElement, StrictMode, startTransition, useId, useSyncExternalStore } = React;";
  const reactDomClientShim = "import { ReactDOMClient } from '@lab/vendor'; export default ReactDOMClient; export const { createRoot, hydrateRoot } = ReactDOMClient;";
  imports['react'] = makeModuleUrl(reactShim);
  imports['react-dom/client'] = makeModuleUrl(reactDomClientShim);

  const testRuntimeUrl = makeModuleUrl(CFG.testRuntimeCode);
  imports['@lab/test'] = testRuntimeUrl;

  const jsxRuntimeShim = "import { JsxRuntime } from '@lab/vendor'; import { __trackComponentRender } from '@lab/test'; export const Fragment = JsxRuntime.Fragment; export function jsx(type, props, key) { __trackComponentRender(type); return JsxRuntime.jsx(type, props, key); } export function jsxs(type, props, key) { __trackComponentRender(type); return JsxRuntime.jsxs(type, props, key); } export default { Fragment, jsx, jsxs };";
  imports['react/jsx-runtime'] = makeModuleUrl(jsxRuntimeShim);

  for (const [modKey, modCode] of Object.entries(CFG.emittedModules)) {
    imports[modKey] = makeModuleUrl(modCode);
  }

  const importMapScript = document.createElement('script');
  importMapScript.type = 'importmap';
  importMapScript.textContent = JSON.stringify({ imports: imports });
  document.head.appendChild(importMapScript);

  const runnerScript = document.createElement('script');
  runnerScript.type = 'module';
  runnerScript.textContent = \`
    import React from 'react';
    import { createRoot } from 'react-dom/client';
    import { __runAllRegisteredSuites, __resetRenderCounts, __getRenderCounts } from '@lab/test';

    const tStart = performance.now();
    let appMod = null;
    try {
      __resetRenderCounts();
      appMod = await import(\${JSON.stringify(CFG.entryPath)});
      const AppComp = appMod.default || appMod.App;
      const rootEl = document.getElementById('app-root');
      if (AppComp && rootEl) {
        const root = createRoot(rootEl);
        root.render(React.createElement(AppComp));
        await new Promise((r) => setTimeout(r, 35));
      }
      const appRenderCounts = __getRenderCounts();

      let tests = [];
      if (\${JSON.stringify(Boolean(CFG.testPath))}) {
        __resetRenderCounts();
        await import(\${JSON.stringify(CFG.testPath)});
        if (\${JSON.stringify(Boolean(CFG.hiddenTestPath))}) {
          await import(\${JSON.stringify(CFG.hiddenTestPath)});
        }
        tests = await __runAllRegisteredSuites();
      }
      const testRenderCounts = __getRenderCounts();
      const mergedRenders = { ...appRenderCounts };
      for (const [k, v] of Object.entries(testRenderCounts)) {
        mergedRenders[k] = (mergedRenders[k] || 0) + v;
      }

      if (typeof window.__LAB_MARK_DONE === 'function') window.__LAB_MARK_DONE();
      if (typeof window.__LAB_REVOKE_BLOBS === 'function') window.__LAB_REVOKE_BLOBS();
      window.parent.postMessage({
        __labRpc: true,
        runId: \${JSON.stringify(RUN_ID)},
        type: 'done',
        tests,
        logs: typeof window.__LAB_GET_LOGS === 'function' ? window.__LAB_GET_LOGS() : [],
        renderCounts: mergedRenders,
        testMs: Math.max(1, Math.round(performance.now() - tStart)),
      }, '*');
    } catch (err) {
      if (typeof window.__LAB_MARK_DONE === 'function') window.__LAB_MARK_DONE();
      if (typeof window.__LAB_REVOKE_BLOBS === 'function') window.__LAB_REVOKE_BLOBS();
      window.parent.postMessage({
        __labRpc: true,
        runId: \${JSON.stringify(RUN_ID)},
        type: 'runtime_error',
        errorMessage: err instanceof Error ? (err.stack || err.message) : String(err),
        logs: typeof window.__LAB_GET_LOGS === 'function' ? window.__LAB_GET_LOGS() : [],
        durationMs: Math.max(1, Math.round(performance.now() - tStart)),
      }, '*');
    }
  \`;
  runnerScript.onerror = function() {
    if (!completed) {
      completed = true;
      clearInterval(heartbeatId);
      revokeAllBlobUrls();
      postRpc('runtime_error', {
        errorMessage: 'Error cargando módulos del sandbox (importmap / ESM).',
        logs: LOGS,
        durationMs: Math.round(performance.now() - tStart),
      });
    }
  };
  document.body.appendChild(runnerScript);

  window.__LAB_GET_LOGS = () => LOGS;
  window.addEventListener('unload', revokeAllBlobUrls);
})();
</script>
</body>
</html>`;
}
