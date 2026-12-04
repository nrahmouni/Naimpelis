import vm from 'vm';
import * as esbuild from 'esbuild';
import { describe, expect, it, vi } from 'vitest';
import { ANGULAR_REACT_6_DAYS_CURRICULUM } from '../data/angularBridgeCurriculum';
import { compileVirtualProjectSync } from './labCompilerWorker';
import { LabExecutionController } from './sandboxRunner';
import { buildLabTestRuntimeModule, buildSandboxSrcDoc } from './sandboxRuntimeSource';

describe('React Lab Sandbox Runtime & Watchdog Regression Suite', () => {
  it('generates valid JavaScript inside buildSandboxSrcDoc and test runtime without TypeScript syntax', async () => {
    const html = buildSandboxSrcDoc({
      runId: 'run-syntax-check',
      vendorBundleCode:
        'export const React = { createElement: () => null }; export const ReactDOMClient = { createRoot: () => ({ render: () => {}, unmount: () => {} }) }; export const JsxRuntime = { Fragment: "frag", jsx: () => null, jsxs: () => null };',
      emittedModules: {
        'App.tsx': 'export function TaskList() { return null; }',
        'suite.test.ts': 'export {};',
      },
      entryFile: 'App.tsx',
      testFile: 'suite.test.ts',
      networkMode: 'fast',
    });

    const scriptMatch = html.match(/<script>([\s\S]*?)<\/script>/);
    expect(scriptMatch).toBeTruthy();
    const inlineScript = scriptMatch![1];

    // Must parse strictly as standard ES JavaScript in VM (catches stray TS casts like `as any`)
    expect(() => new vm.Script(inlineScript, { filename: 'sandbox-inline.js' })).not.toThrow();

    // Must also parse generated ESM test runtime and inner module runner cleanly
    const testRuntimeCode = buildLabTestRuntimeModule();
    await expect(
      esbuild.transform(testRuntimeCode, { loader: 'js', format: 'esm' })
    ).resolves.toBeDefined();
  });

  it('compiles all 18 6-day Angular-to-React bootcamp exercises and builds valid sandbox srcdoc', () => {
    for (const day of ANGULAR_REACT_6_DAYS_CURRICULUM) {
      for (const tc of day.tieredChallenges) {
        const compiled = compileVirtualProjectSync(`day-${day.day}-t${tc.tier}`, {
          'App.tsx': tc.solutionCode,
          'suite.test.ts': tc.testCode,
        });
        const errors = compiled.diagnostics.filter((d) => d.category === 'error');
        expect(errors, `Day ${day.day} Tier ${tc.tier} TS diagnostics`).toEqual([]);
        expect(compiled.audit.blockers, `Day ${day.day} Tier ${tc.tier} AST blockers`).toEqual([]);

        const srcdoc = buildSandboxSrcDoc({
          runId: `day-${day.day}-t${tc.tier}`,
          vendorBundleCode: 'export const React = {}; export const ReactDOMClient = {}; export const JsxRuntime = {};',
          emittedModules: compiled.emittedModules,
          entryFile: 'App.tsx',
          testFile: 'suite.test.ts',
          networkMode: 'fast',
        });
        const scriptMatch = srcdoc.match(/<script>([\s\S]*?)<\/script>/);
        expect(() => new vm.Script(scriptMatch![1])).not.toThrow();
      }
    }
  });

  it('does not trip the 12000ms watchdog prematurely when test execution completes cleanly', async () => {
    vi.useFakeTimers();
    const originalFetch = globalThis.fetch;
    const originalWindow = globalThis.window;
    const originalDocument = globalThis.document;
    const listeners = new Set<(ev: MessageEvent) => void>();
    const fakeIframeWindow = {} as Window;
    const fakeIframe = {
      contentWindow: fakeIframeWindow,
      className: '',
      _srcdoc: '',
      setAttribute: vi.fn(),
      set srcdoc(val: string) {
        this._srcdoc = val;
        // Simulate normal async completion at 1800ms (after first watchdog check at 1500ms)
        setTimeout(() => {
          for (const listener of listeners) {
            listener({
              source: fakeIframeWindow,
              data: {
                __labRpc: true,
                runId: 'watchdog-clock-check',
                type: 'done',
                tests: [{ id: 'tc-0', suite: 's', name: 'works', passed: true, durationMs: 25 }],
                logs: [],
                renderCounts: {},
                testMs: 25,
              },
            } as unknown as MessageEvent);
          }
        }, 1800);
      },
    };

    try {
      globalThis.fetch = vi.fn(async () => ({
        ok: true,
        text: async () => 'export const React = {}; export const ReactDOMClient = {}; export const JsxRuntime = {};',
      })) as unknown as typeof fetch;

      globalThis.document = {
        createElement: () => fakeIframe,
      } as unknown as Document;

      globalThis.window = {
        addEventListener: (ev: string, fn: (e: MessageEvent) => void) => {
          if (ev === 'message') listeners.add(fn);
        },
        removeEventListener: (ev: string, fn: (e: MessageEvent) => void) => {
          if (ev === 'message') listeners.delete(fn);
        },
      } as unknown as Window & typeof globalThis;

      const controller = new LabExecutionController();
      const firstSolution = ANGULAR_REACT_6_DAYS_CURRICULUM[0].tieredChallenges[0];
      const execPromise = controller.execute({
        runId: 'watchdog-clock-check',
        files: new Map([
          ['App.tsx', firstSolution.solutionCode],
          ['suite.test.ts', firstSolution.testCode],
        ]),
        entryFile: 'App.tsx',
        testFile: 'suite.test.ts',
        networkMode: 'fast',
        iframeContainer: { innerHTML: '', appendChild: vi.fn() } as unknown as HTMLElement,
      });

      await vi.advanceTimersByTimeAsync(2000);
      const outcome = await execPromise;
      expect(outcome.ok).toBe(true);
      expect(outcome.reason).toBeUndefined();
      expect(outcome.tests).toHaveLength(1);
    } finally {
      vi.useRealTimers();
      globalThis.fetch = originalFetch;
      globalThis.window = originalWindow;
      globalThis.document = originalDocument;
    }
  });
});
