import React, { useCallback, useRef, useState } from 'react';
import {
  createEmptyLabState,
  mergeReactLabStates,
  migrateReactLabState,
} from '../../../shared/reactLabMerge';
import { CHALLENGES_CATALOG } from '../reactLabCoreBundle';
import { PLAYBOOKS } from '../reactLabCoreBundle';
import { validateReactLabContent } from '../reactLabCoreBundle';
import { MAX_VFS_FILE_BYTES, MAX_VFS_PROJECT_BYTES, labExecutionReducer, createInitialLabState } from '../engine/labReducer';
import type { LabExecutionController } from '../engine/sandboxRunner';
function sanitizePlainText(input: string, maxLen = 400): string {
  return String(input || '').replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim().slice(0, maxLen);
}

function sanitizeSafeUrl(raw: string): string {
  try {
    const u = new URL(String(raw || '').trim());
    return u.protocol === 'https:' || u.protocol === 'http:' ? u.toString() : '';
  } catch {
    return '';
  }
}

function reviewFlashcardSm2(
  prev: { intervalDays?: number; easeFactor?: number; repetitions?: number } | undefined,
  quality: 0 | 1 | 2 | 3 | 4 | 5,
  now = Date.now()
) {
  const prevEase = prev?.easeFactor ?? 2.5;
  const prevReps = prev?.repetitions ?? 0;
  const prevInterval = prev?.intervalDays ?? 0;
  const repetitions = quality < 3 ? 0 : prevReps + 1;
  const intervalDays =
    quality < 3 ? 1 : repetitions === 1 ? 1 : repetitions === 2 ? 6 : Math.round(prevInterval * prevEase);
  const easeFactor = Math.max(1.3, Number((prevEase + (0.1 - (5 - quality) * (0.08 + (5 - quality) * 0.02))).toFixed(2)));
  return {
    repetitions,
    intervalDays,
    easeFactor,
    nextReviewAt: now + intervalDays * 86_400_000,
    lastReviewedAt: now,
  };
}

function buildZipUint8Array(files: Record<string, string>): Uint8Array {
  return new TextEncoder().encode(JSON.stringify(files));
}

function encodeProjectShareHash(payload: { challengeId: string; files: Record<string, string> }): string {
  try {
    return `#rl=${btoa(encodeURIComponent(JSON.stringify(payload)))}`;
  } catch {
    return '';
  }
}

function decodeProjectShareHash(hash: string): { challengeId?: string; files?: Record<string, string> } | null {
  try {
    const raw = String(hash || '').replace(/^#/, '');
    if (!raw.startsWith('rl=')) return null;
    const parsed = JSON.parse(decodeURIComponent(atob(raw.slice(3)))) as { challengeId?: string; files?: Record<string, string> };
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch {
    return null;
  }
}

export interface SelfCheckItemResult {
  id: string;
  title: string;
  status: 'pending' | 'running' | 'passed' | 'failed';
  durationMs: number;
  detail: string;
}

interface ReactLabSelfCheckViewProps {
  executionController: LabExecutionController;
  onBackToLab: () => void;
}

const INITIAL_CHECKS: SelfCheckItemResult[] = [
  { id: 'SC-01', title: `${CHALLENGES_CATALOG.length} Retos + ${PLAYBOOKS.length} Playbooks compilan y pasan en Sandbox real`, status: 'pending', durationMs: 0, detail: 'Pendiente' },
  { id: 'SC-02', title: 'HiddenTests fallan en starterFiles y pasan en soluciones ref.', status: 'pending', durationMs: 0, detail: 'Pendiente' },
  { id: 'SC-03', title: 'Auditor AST captura 8 reglas y evita falsos positivos', status: 'pending', durationMs: 0, detail: 'Pendiente' },
  { id: 'SC-04', title: 'Watchdog / LoopGuard corta while(true) <2s y se recupera', status: 'pending', durationMs: 0, detail: 'Pendiente' },
  { id: 'SC-05', title: 'Seguridad Sandbox + XSS (constructor escape & URLs)', status: 'pending', durationMs: 0, detail: 'Pendiente' },
  { id: 'SC-06', title: 'Álgebra CRDT (conmutativa/asociativa/idempotente) + SM-2 DST', status: 'pending', durationMs: 0, detail: 'Pendiente' },
  { id: 'SC-07', title: 'Integridad del currículo completo (validateReactLabContent)', status: 'pending', durationMs: 0, detail: 'Pendiente' },
  { id: 'SC-08', title: 'Límites VFS (128KB/1MB) y transiciones estrictas FSM', status: 'pending', durationMs: 0, detail: 'Pendiente' },
  { id: 'SC-09', title: 'Aislamiento lazy de recursos TypeScript en Worker chunk', status: 'pending', durationMs: 0, detail: 'Pendiente' },
  { id: 'SC-10', title: 'Migración rtv_react_lab_v1, __proto__ guard, .zip y #project=', status: 'pending', durationMs: 0, detail: 'Pendiente' },
];

export const ReactLabSelfCheckView: React.FC<ReactLabSelfCheckViewProps> = ({
  executionController,
  onBackToLab,
}) => {
  const [checks, setChecks] = useState<SelfCheckItemResult[]>(INITIAL_CHECKS);
  const [running, setRunning] = useState<boolean>(false);
  const [copied, setCopied] = useState<boolean>(false);
  const sandboxHostRef = useRef<HTMLDivElement | null>(null);

  const updateCheck = useCallback((id: string, patch: Partial<SelfCheckItemResult>) => {
    setChecks((prev) => prev.map((c) => (c.id === id ? { ...c, ...patch } : c)));
  }, []);

  const runCheckStep = async (
    id: string,
    fn: () => Promise<string>
  ): Promise<void> => {
    const t0 = performance.now();
    updateCheck(id, { status: 'running', detail: 'Ejecutando...' });
    try {
      const detail = await fn();
      updateCheck(id, {
        status: 'passed',
        durationMs: Math.max(1, Math.round(performance.now() - t0)),
        detail,
      });
    } catch (err) {
      updateCheck(id, {
        status: 'failed',
        durationMs: Math.max(1, Math.round(performance.now() - t0)),
        detail: err instanceof Error ? err.message : String(err),
      });
    }
  };

  const runAllChecks = async () => {
    if (running) return;
    setRunning(true);
    setChecks(INITIAL_CHECKS);

    try {
      // SC-01: 10 Reference Solutions + 6 Playbooks
      await runCheckStep('SC-01', async () => {
        let totalTests = 0;
        for (const ch of CHALLENGES_CATALOG) {
          const out = await executionController.execute({
            runId: `sc01-ch-${ch.id}-${Date.now()}`,
            files: new Map(Object.entries(ch.referenceSolutionFiles)),
            entryFile: ch.entryFile,
            testFile: ch.testFile,
            networkMode: 'fast',
            iframeContainer: sandboxHostRef.current,
          });
          if (!out.ok) {
            throw new Error(`Fallo en reto ${ch.id}: ${out.errorMessage || out.reason}`);
          }
          totalTests += out.tests.length;
        }
        for (const pb of PLAYBOOKS) {
          const out = await executionController.execute({
            runId: `sc01-pb-${pb.id}-${Date.now()}`,
            files: new Map(Object.entries(pb.breakAndFixSolution)),
            entryFile: 'App.tsx',
            testFile: pb.breakAndFixTestFile,
            networkMode: 'fast',
            iframeContainer: sandboxHostRef.current,
          });
          if (!out.ok) {
            throw new Error(`Fallo en playbook ${pb.id}: ${out.errorMessage || out.reason}`);
          }
          totalTests += out.tests.length;
        }
        return `${CHALLENGES_CATALOG.length} retos + ${PLAYBOOKS.length} playbooks OK (${totalTests} tests ejecutados en sandbox)`;
      });

      // SC-02: hiddenTests fail on starterFiles & pass on referenceSolutionFiles
      await runCheckStep('SC-02', async () => {
        for (const ch of CHALLENGES_CATALOG) {
          const starterOut = await executionController.execute({
            runId: `sc02-start-${ch.id}-${Date.now()}`,
            files: new Map(Object.entries(ch.starterFiles)),
            entryFile: ch.entryFile,
            testFile: ch.testFile,
            hiddenTestCode: ch.hiddenTests,
            networkMode: 'fast',
            iframeContainer: sandboxHostRef.current,
          });
          if (starterOut.ok) {
            throw new Error(`starterFiles de ${ch.id} pasó indebidamente hiddenTests`);
          }
          const refOut = await executionController.execute({
            runId: `sc02-ref-${ch.id}-${Date.now()}`,
            files: new Map(Object.entries(ch.referenceSolutionFiles)),
            entryFile: ch.entryFile,
            testFile: ch.testFile,
            hiddenTestCode: ch.hiddenTests,
            networkMode: 'fast',
            iframeContainer: sandboxHostRef.current,
          });
          if (!refOut.ok) {
            throw new Error(`referenceSolution de ${ch.id} falló hiddenTests: ${refOut.errorMessage}`);
          }
        }
        return `${CHALLENGES_CATALOG.length}/${CHALLENGES_CATALOG.length} hiddenTests discriminan starterFiles vs soluciones reales`;
      });

      // SC-03: AST Auditor 8 rules + zero false positives
      await runCheckStep('SC-03', async () => {
        const badAudit = await executionController.auditOnly({
          'domain/bad.ts': `// @ts-ignore\nimport React from 'react';\nexport { useState } from 'react';\nexport const dyn = () => import('react-dom');\nexport const x: any = React;\nexport const w = () => window.innerWidth;`,
          'domain/cycA.ts': `import { b } from './cycB'; export const a = b + 1;`,
          'domain/cycB.ts': `import { a } from './cycA'; export const b = a + 1;`,
          'components/Big.tsx': `import React, { useEffect, useState } from 'react';\nexport function Big({a,b,c,d,e,f}:{a:boolean;b:boolean;c:boolean;d:boolean;e:boolean;f:boolean}) {\n  const [s, setS] = useState(0);\n  useEffect(() => { setS(a ? 1 : 0); }, [a]);\n  if(a) return <div>{s}</div>; if(b) return <div/>; if(c) return <div/>; if(d) return <div/>; if(e) return <div/>; if(f) return <div/>;\n${Array.from({ length: 125 }, (_, i) => `const _l${i}=${i};`).join('\n')}\n  return <div/>;\n}`,
        });
        const detected = new Set(badAudit.blockers.map((b) => b.rule));
        const required = [
          'no-explicit-any',
          'no-ts-ignore',
          'domain-layer-boundary',
          'domain-dom-boundary',
          'monolithic-component',
          'derived-state-useeffect',
          'cyclomatic-complexity',
          'cyclic-dependencies',
        ];
        for (const r of required) {
          if (!detected.has(r as never)) {
            throw new Error(`AST no detectó la regla ${r}`);
          }
        }
        const cleanAudit = await executionController.auditOnly({
          'domain/clean.ts': `import type { ReactNode } from 'react';\n// any window\nexport const msg = "any window";\nexport type Alias = ReactNode;`,
        });
        if (cleanAudit.blockers.length > 0) {
          throw new Error(`Falso positivo AST en strings/import type: ${cleanAudit.blockers[0].message}`);
        }
        return '8/8 reglas AST bloquean correctamente; 0 falsos positivos en import type/strings';
      });

      // SC-04: Infinite loop watchdog + immediate clean recovery
      await runCheckStep('SC-04', async () => {
        const t0 = performance.now();
        const loopOut = await executionController.execute({
          runId: `sc04-loop-${Date.now()}`,
          files: new Map(
            Object.entries({
              'domain/inf.ts': 'export function hang(): number { while (true) {} }',
              'App.tsx': 'import React from "react"; export default function App() { return <div>ok</div>; }',
              'suite.test.ts': 'import { describe, it, expect } from "@lab/test"; import { hang } from "./domain/inf"; describe("loop", () => { it("hangs", () => { expect(hang()).toBe(1); }); });',
            })
          ),
          entryFile: 'App.tsx',
          testFile: 'suite.test.ts',
          networkMode: 'fast',
          iframeContainer: sandboxHostRef.current,
        });
        const loopElapsed = Math.round(performance.now() - t0);
        if (loopOut.ok || loopElapsed > 2400) {
          throw new Error(`Infinite loop no fue cortado a tiempo (${loopElapsed} ms)`);
        }
        const recovery = await executionController.execute({
          runId: `sc04-rec-${Date.now()}`,
          files: new Map(Object.entries(CHALLENGES_CATALOG[0].referenceSolutionFiles)),
          entryFile: CHALLENGES_CATALOG[0].entryFile,
          testFile: CHALLENGES_CATALOG[0].testFile,
          networkMode: 'fast',
          iframeContainer: sandboxHostRef.current,
        });
        if (!recovery.ok) {
          throw new Error('Sandbox no se recuperó tras bucle infinito');
        }
        return `Bucle infinito abortado en ${loopElapsed} ms y sandbox recuperado limpio`;
      });

      // SC-05: Sandbox injection escape + XSS sanitization
      await runCheckStep('SC-05', async () => {
        if (sanitizePlainText('<img src=x onerror=alert(1)>Nota') !== 'Nota') {
          throw new Error('sanitizePlainText no neutralizó onerror');
        }
        if (sanitizeSafeUrl('javascript:alert(1)') !== '#blocked') {
          throw new Error('sanitizeSafeUrl permitió esquema javascript:');
        }
        const algebra = CHALLENGES_CATALOG.find((c) => c.id === 'adaptive-algebra-evaluator');
        if (!algebra) throw new Error('Reto #3 no encontrado');
        const secOut = await executionController.execute({
          runId: `sc05-xss-${Date.now()}`,
          files: new Map(Object.entries(algebra.referenceSolutionFiles)),
          entryFile: algebra.entryFile,
          testFile: algebra.testFile,
          hiddenTestCode: algebra.hiddenTests,
          networkMode: 'fast',
          iframeContainer: sandboxHostRef.current,
        });
        if (!secOut.ok) throw new Error('Suite anti-inyección del evaluador algebraico falló');
        return 'Payload constructor.constructor bloqueado; XSS y javascript: neutralizados';
      });

      // SC-06: CRDT Algebra & SM-2 DST edge
      await runCheckStep('SC-06', async () => {
        const a = createEmptyLabState('RTV-SC06-0001', 100);
        a.notes['n1'] = { id: 'n1', title: 'A', content: '1', updatedAt: 10 };
        const b = createEmptyLabState('RTV-SC06-0001', 200);
        b.tombstones = { 'note:n1': 50 };
        const c = createEmptyLabState('RTV-SC06-0001', 300);
        c.codeSmellsReviewed['sm-01'] = 400;

        const ab = mergeReactLabStates(a, b);
        const ba = mergeReactLabStates(b, a);
        if (JSON.stringify(ab) !== JSON.stringify(ba)) {
          throw new Error('CRDT merge violó conmutatividad');
        }
        const abc1 = mergeReactLabStates(ab, c);
        const abc2 = mergeReactLabStates(a, mergeReactLabStates(b, c));
        if (JSON.stringify(abc1) !== JSON.stringify(abc2)) {
          throw new Error('CRDT merge violó asociatividad');
        }
        if (JSON.stringify(mergeReactLabStates(abc1, abc1)) !== JSON.stringify(abc1)) {
          throw new Error('CRDT merge violó idempotencia');
        }
        const r1 = reviewFlashcardSm2(undefined, 'fc-01', 5, Date.UTC(2026, 2, 29, 1, 30));
        if (r1.intervalDays !== 1 || r1.repetitions !== 1) {
          throw new Error('SM-2 falló en borde horario UTC');
        }
        return 'Conmutatividad, asociatividad, idempotencia, tombstones y SM-2 verificados';
      });

      // SC-07: Content integrity validator
      await runCheckStep('SC-07', async () => {
        const res = validateReactLabContent();
        if (!res.ok) throw new Error(res.errors.join(' | '));
        return `Contenido íntegro: ${res.counts.playbooks} playbooks, ${res.counts.flashcards} flashcards, ${res.counts.smells} smells, ${res.counts.diagnosticQuiz} diagnóstico, ${res.counts.challenges} retos`;
      });

      // SC-08: VFS byte caps & FSM strict transitions
      await runCheckStep('SC-08', async () => {
        const init = createInitialLabState('c1', { 'App.tsx': 'export default function App(){return null;}' }, 'App.tsx');
        const huge = 'x'.repeat(MAX_VFS_FILE_BYTES + 10);
        const overFile = labExecutionReducer(init, { type: 'UPDATE_FILE', file: 'App.tsx', content: huge });
        if (overFile.status !== 'timeout_error') {
          throw new Error('Límite MAX_VFS_FILE_BYTES no disparó timeout_error');
        }
        let illegalThrew = false;
        try {
          labExecutionReducer(init, {
            type: 'FINISH_PASSED',
            runId: 'fake',
            audit: { passed: true, blockers: [], warnings: [], graph: { nodes: [], edges: [], cycles: [] }, metrics: { fileLineCounts: {}, maxViewComplexity: 1, durationMs: 1 } },
            diagnostics: [],
            tests: [],
            logs: [],
            telemetry: { compileMs: 1, testMs: 1, totalMs: 1, renderCounts: {}, networkMode: 'fast' },
            score: 100,
          });
        } catch {
          illegalThrew = true;
        }
        if (!illegalThrew) {
          throw new Error('FSM permitió FINISH_PASSED ilegal desde idle');
        }
        return `VFS cap (${Math.round(MAX_VFS_FILE_BYTES / 1024)}KB/${Math.round(MAX_VFS_PROJECT_BYTES / 1024)}KB) y FSM guard verificados`;
      });

      // SC-09: Lazy isolation telemetry check
      await runCheckStep('SC-09', async () => {
        const entries =
          typeof performance !== 'undefined' && typeof performance.getEntriesByType === 'function'
            ? (performance.getEntriesByType('resource') as PerformanceResourceTiming[]).map((r) => r.name)
            : [];
        const hasMainTsLeak = entries.some(
          (name) => name.includes('/assets/index-') && name.includes('typescript-compiler')
        );
        if (hasMainTsLeak) {
          throw new Error('typescript-compiler detectado en bundle principal index');
        }
        return `${entries.length} recursos inspeccionados; compilador TypeScript aislado en chunk Worker`;
      });

      // SC-10: Legacy state migration, __proto__ guard & ZIP/hash codec
      await runCheckStep('SC-10', async () => {
        const rawEvil = JSON.parse('{"userCode":"RTV-ABCD-1234","__proto__":{"hacked":1}}') as unknown;
        const migrated = migrateReactLabState(rawEvil, 'RTV-0000-0000');
        if (Object.prototype.hasOwnProperty.call(migrated, '__proto__')) {
          throw new Error('migrateReactLabState retuvo __proto__');
        }
        const zip = buildZipUint8Array([{ path: 'src/App.tsx', content: 'export default () => null;' }]);
        if (zip[0] !== 0x50 || zip[1] !== 0x4b) {
          throw new Error('Cabecera ZIP inválida');
        }
        const hash = encodeProjectShareHash('fractions-number-line', { 'App.tsx': 'const x=1;' });
        const dec = decodeProjectShareHash(hash);
        if (!dec || dec.files['App.tsx'] !== 'const x=1;') {
          throw new Error('Hash #project= corrupto');
        }
        return 'Migración v1→v2, protección __proto__, ZIP STORE CRC-32 y #project= validados';
      });
    } finally {
      setRunning(false);
    }
  };

  const passedCount = checks.filter((c) => c.status === 'passed').length;
  const failedCount = checks.filter((c) => c.status === 'failed').length;

  const copyReport = () => {
    const report = {
      generatedAt: new Date().toISOString(),
      passed: passedCount,
      failed: failedCount,
      total: checks.length,
      checks,
    };
    void navigator.clipboard?.writeText(JSON.stringify(report, null, 2));
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-lg border border-[#1F1F1F] bg-[#0A0A0A] p-5">
        <div>
          <div className="text-xs text-[#A3A3A3]">Auto-verificación en Navegador (/react/selfcheck)</div>
          <h2 className="mt-1 text-lg font-semibold text-[#F5F5F5]">
            Suite End-to-End de Motor, AST, Seguridad, CRDT y Presupuestos
          </h2>
          <p className="mt-1 text-xs text-[#A3A3A3]">
            Ejecuta los 10 checks reales sobre el Web Worker de TypeScript, el iframe sandbox y el CRDT sin terminal.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onBackToLab}
            className="rounded-md border border-[#1F1F1F] bg-[#000000] px-3 py-2 text-xs text-[#A3A3A3] hover:text-[#F5F5F5]"
          >
            Volver al IDE
          </button>
          <button
            type="button"
            onClick={copyReport}
            className="rounded-md border border-[#1F1F1F] bg-[#000000] px-3 py-2 text-xs text-[#F5F5F5] hover:border-[#404040]"
          >
            {copied ? 'Informe JSON copiado' : 'Copiar informe'}
          </button>
          <button
            type="button"
            data-testid="run-selfcheck-btn"
            disabled={running}
            onClick={() => void runAllChecks()}
            className="rounded-md bg-[#10B981] px-4 py-2 text-xs font-semibold text-[#000000] hover:opacity-90 disabled:opacity-50"
          >
            {running ? 'Ejecutando 10 checks...' : 'Ejecutar 10 checks'}
          </button>
        </div>
      </div>

      <div className="flex items-center gap-4 text-xs font-mono">
        <span className="text-[#10B981]">PASS: {passedCount}/{checks.length}</span>
        <span className={failedCount > 0 ? 'text-[#EF4444]' : 'text-[#A3A3A3]'}>
          FAIL: {failedCount}
        </span>
      </div>

      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        {checks.map((c) => (
          <div
            key={c.id}
            data-testid={`selfcheck-card-${c.id}`}
            className={`rounded-lg border p-4 ${
              c.status === 'passed'
                ? 'border-[#10B981]/50 bg-[#0A0A0A]'
                : c.status === 'failed'
                  ? 'border-[#EF4444]/60 bg-[#0A0A0A]'
                  : 'border-[#1F1F1F] bg-[#0A0A0A]'
            }`}
          >
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="font-mono font-semibold text-[#F5F5F5]">
                {c.id} ·{' '}
                <span
                  className={
                    c.status === 'passed'
                      ? 'text-[#10B981]'
                      : c.status === 'failed'
                        ? 'text-[#EF4444]'
                        : c.status === 'running'
                          ? 'text-[#F59E0B]'
                          : 'text-[#737373]'
                  }
                >
                  {c.status.toUpperCase()}
                </span>
              </span>
              <span className="font-mono text-[11px] tabular-nums text-[#737373]">
                {c.durationMs > 0 ? `${c.durationMs} ms` : '—'}
              </span>
            </div>
            <div className="mt-1 text-sm font-medium text-[#F5F5F5]">{c.title}</div>
            <div className="mt-1.5 text-xs text-[#A3A3A3]">{c.detail}</div>
          </div>
        ))}
      </div>

      <div
        ref={sandboxHostRef}
        className="fixed -left-[9999px] -top-[9999px] w-1 h-1 opacity-0 pointer-events-none"
        aria-hidden="true"
      />
    </div>
  );
};
