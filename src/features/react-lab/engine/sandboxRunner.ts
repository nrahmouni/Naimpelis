import type {
  AstAuditReport,
  CompilerDiagnostic,
  ConsoleLogEntry,
  ExecutionTelemetry,
  NetworkSimulationMode,
  TestCaseResult,
} from '../types';
import type { DomainWorkerResponse } from './domainWorker';
import type { WorkerAuditResponse, WorkerCompileResponse } from './labCompilerWorker';
import { buildSandboxSrcDoc } from './sandboxRuntimeSource';

export const SANDBOX_WATCHDOG_MS = 12000;
const WATCHDOG_HEARTBEAT_MAX_LAG_MS = 4000;
const COMPILE_WATCHDOG_MS = 6500;
const MAX_RUNS_PER_WORKER = 15;

let cachedVendorBundle: string | null = null;
let vendorPromise: Promise<string> | null = null;

export async function preloadVendorBundle(): Promise<string> {
  if (cachedVendorBundle) return cachedVendorBundle;
  if (vendorPromise) return vendorPromise;
  vendorPromise = fetch('/vendor/react-lab-vendor.mjs')
    .then(async (res) => {
      if (!res.ok) throw new Error('No se pudo cargar react-lab-vendor.mjs');
      const txt = await res.text();
      cachedVendorBundle = txt;
      return txt;
    })
    .catch((err) => {
      vendorPromise = null;
      throw err;
    });
  return vendorPromise;
}

export interface LabExecutionOutcome {
  ok: boolean;
  reason?:
    | 'watchdog_1500ms'
    | 'compile_error'
    | 'runtime_error'
    | 'test_failure'
    | 'ast_blocked'
    | 'vfs_limit';
  errorMessage?: string;
  audit: AstAuditReport;
  diagnostics: CompilerDiagnostic[];
  tests: TestCaseResult[];
  logs: ConsoleLogEntry[];
  telemetry: ExecutionTelemetry;
}

interface LabRpcPayload {
  __labRpc: true;
  runId: string;
  type: 'heartbeat' | 'done' | 'runtime_error';
  tests?: TestCaseResult[];
  logs?: ConsoleLogEntry[];
  renderCounts?: Record<string, number>;
  testMs?: number;
  errorMessage?: string;
}

export function isValidLabRpcMessage(raw: unknown, expectedRunId: string): raw is LabRpcPayload {
  if (!raw || typeof raw !== 'object') return false;
  const obj = raw as Record<string, unknown>;
  if (obj.__labRpc !== true) return false;
  if (obj.runId !== expectedRunId) return false;
  if (obj.type !== 'heartbeat' && obj.type !== 'done' && obj.type !== 'runtime_error') {
    return false;
  }
  if (obj.tests !== undefined && !Array.isArray(obj.tests)) return false;
  if (obj.logs !== undefined && !Array.isArray(obj.logs)) return false;
  return true;
}

export class LabExecutionController {
  private worker: Worker | null = null;
  private domainWorker: Worker | null = null;
  private workerRunCount = 0;
  private activeTimer: ReturnType<typeof setTimeout> | null = null;
  private activeMessageHandler: ((ev: MessageEvent) => void) | null = null;
  private activeAbortController: AbortController | null = null;
  private activeRunId: string | null = null;
  private lastHeartbeatAt = 0;

  public warmUp(): void {
    void preloadVendorBundle().catch(() => {});
    this.ensureWorker();
  }

  private ensureWorker(): Worker {
    if (this.worker && this.workerRunCount >= MAX_RUNS_PER_WORKER) {
      this.terminateCompilerWorker();
    }
    if (!this.worker) {
      this.worker = new Worker(new URL('./labCompilerWorker.ts', import.meta.url), {
        type: 'module',
      });
      this.workerRunCount = 0;
    }
    return this.worker;
  }

  private ensureDomainWorker(): Worker {
    if (!this.domainWorker) {
      this.domainWorker = new Worker(new URL('./domainWorker.ts', import.meta.url), {
        type: 'module',
      });
    }
    return this.domainWorker;
  }

  private terminateCompilerWorker(): void {
    if (this.worker) {
      try {
        this.worker.terminate();
      } catch {
        // ignore
      }
      this.worker = null;
      this.workerRunCount = 0;
    }
  }

  public terminateActiveWorker(): void {
    this.terminateCompilerWorker();
    if (this.domainWorker) {
      try {
        this.domainWorker.terminate();
      } catch {
        // ignore
      }
      this.domainWorker = null;
    }
  }

  public cancel(): void {
    this.activeRunId = null;
    if (this.activeAbortController) {
      try {
        this.activeAbortController.abort('Cancelled');
      } catch {
        // ignore
      }
      this.activeAbortController = null;
    }
    if (this.activeTimer) {
      clearTimeout(this.activeTimer);
      this.activeTimer = null;
    }
    if (this.activeMessageHandler && typeof window !== 'undefined') {
      window.removeEventListener('message', this.activeMessageHandler);
      this.activeMessageHandler = null;
    }
  }

  public async auditOnly(
    files: Map<string, string> | Record<string, string>,
    runId = `audit-${Date.now()}`
  ): Promise<AstAuditReport> {
    const filesRecord = files instanceof Map ? Object.fromEntries(files.entries()) : files;
    const worker = this.ensureWorker();
    return new Promise<AstAuditReport>((resolve, reject) => {
      const timer = setTimeout(() => {
        worker.removeEventListener('message', onMsg);
        reject(new Error('Audit timeout'));
      }, SANDBOX_WATCHDOG_MS);

      const onMsg = (ev: MessageEvent<WorkerAuditResponse>) => {
        if (!ev.data || ev.data.type !== 'audited' || ev.data.runId !== runId) return;
        clearTimeout(timer);
        worker.removeEventListener('message', onMsg);
        resolve(ev.data.audit);
      };

      worker.addEventListener('message', onMsg);
      worker.postMessage({ type: 'audit_only', runId, files: filesRecord });
    });
  }

  public async executeDomainTests(params: {
    runId: string;
    emittedModules: Record<string, string>;
    testFile: string;
  }): Promise<DomainWorkerResponse> {
    const worker = this.ensureDomainWorker();
    const testPath = params.testFile.replace(/^\/+/, '');
    return new Promise<DomainWorkerResponse>((resolve) => {
      const timer = setTimeout(() => {
        if (this.domainWorker) {
          try {
            this.domainWorker.terminate();
          } catch {
            // ignore
          }
          this.domainWorker = null;
        }
        resolve({
          type: 'domain_result',
          runId: params.runId,
          ok: false,
          tests: [],
          logs: [],
          durationMs: SANDBOX_WATCHDOG_MS,
          errorMessage: 'Watchdog >1.500ms ejecutando dominio aislado en Web Worker.',
        });
      }, SANDBOX_WATCHDOG_MS);

      const onMsg = (ev: MessageEvent<DomainWorkerResponse>) => {
        if (!ev.data || ev.data.type !== 'domain_result' || ev.data.runId !== params.runId) return;
        clearTimeout(timer);
        worker.removeEventListener('message', onMsg);
        resolve(ev.data);
      };
      worker.addEventListener('message', onMsg);
      worker.postMessage({
        type: 'run_domain_tests',
        runId: params.runId,
        emittedModules: params.emittedModules,
        testPath,
      });
    });
  }

  public async execute(params: {
    runId: string;
    files: Map<string, string>;
    entryFile: string;
    testFile: string;
    hiddenTestCode?: string;
    networkMode: NetworkSimulationMode;
    iframeContainer: HTMLElement | null;
    onAstReady?: (audit: AstAuditReport, diagnostics: CompilerDiagnostic[]) => void;
    onIframeRecreated?: (iframe: HTMLIFrameElement) => void;
  }): Promise<LabExecutionOutcome> {
    this.cancel();
    const abortCtrl = new AbortController();
    this.activeAbortController = abortCtrl;
    this.activeRunId = params.runId;
    const tTotalStart = performance.now();

    const filesRecord: Record<string, string> = {};
    for (const [k, v] of params.files.entries()) {
      filesRecord[k] = v;
    }
    const hiddenFileName = params.hiddenTestCode && params.hiddenTestCode.trim()
      ? '__hidden_suite.test.ts'
      : undefined;
    if (hiddenFileName && params.hiddenTestCode) {
      filesRecord[hiddenFileName] = params.hiddenTestCode;
    }

    const vendorBundleCode = await preloadVendorBundle();
    if (abortCtrl.signal.aborted || this.activeRunId !== params.runId) {
      throw new Error('Cancelled');
    }

    // Step 1: Compile & AST audit in Web Worker with watchdog guard + 15-run auto-recycle + safe fallback
    const compiled = await new Promise<WorkerCompileResponse>((resolve, reject) => {
      let worker: Worker;
      try {
        worker = this.ensureWorker();
      } catch (initErr) {
        reject(initErr);
        return;
      }
      this.workerRunCount += 1;

      const onAbort = () => {
        clearTimeout(compileWatchdog);
        worker.removeEventListener('message', onMsg);
        worker.removeEventListener('error', onErr);
        reject(new Error('Cancelled'));
      };
      abortCtrl.signal.addEventListener('abort', onAbort, { once: true });

      const compileWatchdog = setTimeout(() => {
        abortCtrl.signal.removeEventListener('abort', onAbort);
        this.terminateCompilerWorker();
        reject(new Error('WATCHDOG_1500MS_COMPILE'));
      }, COMPILE_WATCHDOG_MS);

      const onMsg = (ev: MessageEvent<WorkerCompileResponse>) => {
        if (!ev.data || ev.data.type !== 'compiled' || ev.data.runId !== params.runId) return;
        clearTimeout(compileWatchdog);
        abortCtrl.signal.removeEventListener('abort', onAbort);
        worker.removeEventListener('message', onMsg);
        worker.removeEventListener('error', onErr);
        resolve(ev.data);
      };
      const onErr = (ev: ErrorEvent) => {
        clearTimeout(compileWatchdog);
        abortCtrl.signal.removeEventListener('abort', onAbort);
        worker.removeEventListener('message', onMsg);
        worker.removeEventListener('error', onErr);
        this.terminateCompilerWorker();
        reject(new Error(ev.message || 'WORKER_FALLBACK_NEEDED'));
      };

      worker.addEventListener('message', onMsg);
      worker.addEventListener('error', onErr);
      worker.postMessage({ type: 'compile', runId: params.runId, files: filesRecord });
    }).catch(async (err: unknown) => {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg === 'Cancelled') {
        throw err;
      }
      if (msg === 'WATCHDOG_1500MS_COMPILE') {
        return null;
      }
      // Graceful in-process fallback when Worker script/chunk fails in restricted mobile webviews
      const { compileVirtualProjectSync } = await import('./labCompilerWorker');
      return compileVirtualProjectSync(params.runId, filesRecord);
    });

    if (abortCtrl.signal.aborted || this.activeRunId !== params.runId) {
      throw new Error('Cancelled');
    }

    if (!compiled) {
      return {
        ok: false,
        reason: 'watchdog_1500ms',
        errorMessage: 'Compilación abortada tras superar 6.500 ms.',
        audit: {
          passed: false,
          blockers: [],
          warnings: [],
          graph: { nodes: [], edges: [], cycles: [] },
          metrics: { fileLineCounts: {}, maxViewComplexity: 1, durationMs: SANDBOX_WATCHDOG_MS },
        },
        diagnostics: [],
        tests: [],
        logs: [],
        telemetry: {
          compileMs: SANDBOX_WATCHDOG_MS,
          testMs: 0,
          totalMs: SANDBOX_WATCHDOG_MS,
          renderCounts: {},
          networkMode: params.networkMode,
        },
      };
    }

    params.onAstReady?.(compiled.audit, compiled.diagnostics);

    const compileErrors = compiled.diagnostics.filter((d) => d.category === 'error');
    if (compileErrors.length > 0) {
      return {
        ok: false,
        reason: 'compile_error',
        errorMessage: `${compileErrors.length} error(es) de compilación TypeScript en ${compileErrors[0].file}:${compileErrors[0].line}.`,
        audit: compiled.audit,
        diagnostics: compiled.diagnostics,
        tests: [],
        logs: [],
        telemetry: {
          compileMs: compiled.compileMs,
          testMs: 0,
          totalMs: Math.max(1, Math.round(performance.now() - tTotalStart)),
          renderCounts: {},
          networkMode: params.networkMode,
        },
      };
    }

    // Execute inside clean recreated <iframe sandbox="allow-scripts">
    const srcdoc = buildSandboxSrcDoc({
      runId: params.runId,
      vendorBundleCode,
      emittedModules: compiled.emittedModules,
      entryFile: params.entryFile,
      testFile: params.testFile,
      hiddenTestFile: hiddenFileName,
      networkMode: params.networkMode,
    });

    const recreateIframe = (): HTMLIFrameElement => {
      const container = params.iframeContainer;
      if (!container) {
        const orphan = document.createElement('iframe');
        orphan.setAttribute('sandbox', 'allow-scripts');
        return orphan;
      }
      container.innerHTML = '';
      const frame = document.createElement('iframe');
      frame.setAttribute('sandbox', 'allow-scripts');
      frame.setAttribute('title', 'React Lab Sandbox Preview');
      frame.className = 'w-full h-full border-0 bg-black';
      container.appendChild(frame);
      params.onIframeRecreated?.(frame);
      return frame;
    };

    const iframe = recreateIframe();
    const tSuiteWallStart = Date.now();
    this.lastHeartbeatAt = tSuiteWallStart;

    return new Promise<LabExecutionOutcome>((resolve, reject) => {
      let settled = false;
      const finish = (outcome: LabExecutionOutcome) => {
        if (settled) return;
        settled = true;
        this.cancel();
        resolve(outcome);
      };

      const onAbort = () => {
        if (settled) return;
        settled = true;
        recreateIframe();
        reject(new Error('Cancelled'));
      };
      abortCtrl.signal.addEventListener('abort', onAbort, { once: true });

      const onMessage = (ev: MessageEvent) => {
        if (ev.source !== iframe.contentWindow) return;
        if (!isValidLabRpcMessage(ev.data, params.runId)) return;

        if (ev.data.type === 'heartbeat') {
          this.lastHeartbeatAt = Date.now();
          return;
        }

        const totalMs = Math.max(1, Math.round(performance.now() - tTotalStart));
        const telemetry: ExecutionTelemetry = {
          compileMs: compiled.compileMs,
          testMs: ev.data.testMs || 0,
          totalMs,
          renderCounts: ev.data.renderCounts || {},
          networkMode: params.networkMode,
        };

        if (ev.data.type === 'runtime_error') {
          finish({
            ok: false,
            reason: 'runtime_error',
            errorMessage: ev.data.errorMessage || 'Error de ejecución en el sandbox.',
            audit: compiled.audit,
            diagnostics: compiled.diagnostics,
            tests: ev.data.tests || [],
            logs: ev.data.logs || [],
            telemetry,
          });
          return;
        }

        const tests = ev.data.tests || [];
        const failedTests = tests.filter((t) => !t.passed);

        if (failedTests.length > 0) {
          finish({
            ok: false,
            reason: 'test_failure',
            errorMessage: `${failedTests.length} de ${tests.length} tests fallaron (${failedTests[0].name}).`,
            audit: compiled.audit,
            diagnostics: compiled.diagnostics,
            tests,
            logs: ev.data.logs || [],
            telemetry,
          });
          return;
        }

        if (!compiled.audit.passed) {
          finish({
            ok: false,
            reason: 'ast_blocked',
            errorMessage: `Tests OK, pero el Auditor AST detectó ${compiled.audit.blockers.length} violación(es) de arquitectura.`,
            audit: compiled.audit,
            diagnostics: compiled.diagnostics,
            tests,
            logs: ev.data.logs || [],
            telemetry,
          });
          return;
        }

        finish({
          ok: true,
          audit: compiled.audit,
          diagnostics: compiled.diagnostics,
          tests,
          logs: ev.data.logs || [],
          telemetry,
        });
      };

      this.activeMessageHandler = onMessage;
      window.addEventListener('message', onMessage);

      // Adaptive Heartbeat Watchdog: allows healthy multi-test suites to run smoothly up to 12s,
      // but detects and terminates true thread freezes (>4s without heartbeat) or hard limit expiration
      const checkWatchdog = () => {
        if (settled) return;
        const now = Date.now();
        const totalElapsed = now - tSuiteWallStart;
        const heartbeatLag = now - this.lastHeartbeatAt;
        const isStalled = this.lastHeartbeatAt > 0 && heartbeatLag > WATCHDOG_HEARTBEAT_MAX_LAG_MS;
        const isTotalExpired = totalElapsed >= SANDBOX_WATCHDOG_MS;

        if (isStalled || isTotalExpired) {
          this.terminateActiveWorker();
          recreateIframe();
          const reasonMsg = isStalled
            ? `Sandbox bloqueado: sin latido durante ${heartbeatLag} ms (bucle sincrónico o cuelgue de hilo).`
            : `Tiempo límite de suite excedido (>12.000 ms).`;
          finish({
            ok: false,
            reason: 'watchdog_1500ms',
            errorMessage: reasonMsg,
            audit: compiled.audit,
            diagnostics: compiled.diagnostics,
            tests: [],
            logs: [
              {
                id: `watchdog-${Date.now()}`,
                level: 'error',
                text: `TIMEOUT_WATCHDOG: ${reasonMsg}`,
                timestamp: Date.now(),
              },
            ],
            telemetry: {
              compileMs: compiled.compileMs,
              testMs: Math.round(totalElapsed),
              totalMs: Math.round(totalElapsed),
              renderCounts: {},
              networkMode: params.networkMode,
            },
          });
          return;
        }

        this.activeTimer = setTimeout(checkWatchdog, 500);
      };

      this.activeTimer = setTimeout(checkWatchdog, 1500);

      iframe.srcdoc = srcdoc;
    });
  }
}
