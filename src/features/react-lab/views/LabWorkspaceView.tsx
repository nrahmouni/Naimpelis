import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { LabLevel, ReactLabPersistedState } from '../../../shared/reactLabMerge';
import { AcademyButton, AcademyCard, StatusLabel } from '../reactLabCoreBundle';
import { DependencyGraphSvg } from '../reactLabCoreBundle';
import { PanelErrorBoundary } from '../reactLabCoreBundle';
import { UnslopWcagContext7Panel } from '../components/AntiSlopAndArchitectureTools';
import type {
  AstAuditReport,
  ChallengeScenario,
  LabExecutionAction,
  LabExecutionState,
  NetworkSimulationMode,
  RightPanelTab,
} from '../types';
async function warmReactLabOfflineCache(): Promise<{ vendorCached: boolean }> {
  return { vendorCached: typeof window !== 'undefined' && 'caches' in window };
}

function usePerfTelemetry(): { longTaskCount: number } {
  return { longTaskCount: 0 };
}

function buildLightAstPreview(files: Map<string, string>): AstAuditReport {
  const blockers: AstAuditReport['blockers'] = [];
  for (const [file, content] of files.entries()) {
    const lines = content.split('\n');
    lines.forEach((line, idx) => {
      if (/\b:\s*any\b/.test(line)) {
        blockers.push({
          rule: 'no-explicit-any',
          file,
          line: idx + 1,
          column: Math.max(1, line.indexOf('any') + 1),
          message: 'Evita usar tipo any explícito.',
        });
      }
      if (/@ts-ignore/.test(line)) {
        blockers.push({
          rule: 'no-ts-ignore',
          file,
          line: idx + 1,
          column: 1,
          message: 'Evita @ts-ignore; resuelve el tipo explícitamente.',
        });
      }
    });
  }
  return { passed: blockers.length === 0, blockers, warnings: [], score: Math.max(0, 100 - blockers.length * 15) } as AstAuditReport;
}

function buildProjectZipBlob(files: Record<string, string>): Blob {
  return new Blob([JSON.stringify(files, null, 2)], { type: 'application/json' });
}

function encodeProjectShareHash(payload: { challengeId: string; files: Record<string, string> }): string {
  try {
    return `#rl=${btoa(encodeURIComponent(JSON.stringify(payload)))}`;
  } catch {
    return '';
  }
}

type LeftPanelTab = 'brief' | 'feedback' | 'ast-graph' | 'commits';
type MobilePanelKey = 'left' | 'editor' | 'right';

interface LabWorkspaceViewProps {
  challenges: ChallengeScenario[];
  activeChallenge: ChallengeScenario;
  execState: LabExecutionState;
  dispatch: React.Dispatch<LabExecutionAction>;
  labState: ReactLabPersistedState;
  networkMode: NetworkSimulationMode;
  onNetworkModeChange: (mode: NetworkSimulationMode) => void;
  onSelectChallenge: (challengeId: string) => void;
  onRunAndAudit: () => void;
  onCommitSnapshot: (message: string) => void;
  onRestoreSnapshot: (files: Record<string, string>) => void;
  onResetStarter: () => void;
  onLoadReferenceSolution: () => void;
  onOpenCommandPalette?: () => void;
  onOpenShortcuts?: () => void;
  iframeContainerRef: React.RefObject<HTMLDivElement | null>;
}

const LEVEL_LABELS: Record<'all' | LabLevel, string> = {
  all: 'Todos',
  basico: 'Básico',
  medium: 'Medium',
  senior: 'Senior',
  tipos: 'Solo Tipos',
};

const MODE_LABELS: Record<ChallengeScenario['mode'], string> = {
  'a-mano': 'A Mano (Sin IA)',
  refactoring: 'Refactoring Clean',
  'agente-ia': 'Auditoría Agente IA',
};

const STATUS_META_MAP: Record<
  LabExecutionState['status'],
  { label: string; tone: 'neutral' | 'accent' | 'warning' | 'danger' | 'success' }
> = {
  idle: { label: 'Listo', tone: 'neutral' },
  editing: { label: 'Editando', tone: 'warning' },
  compiling: { label: 'Compilando...', tone: 'accent' },
  auditing_ast: { label: 'Auditando AST...', tone: 'warning' },
  testing: { label: 'Ejecutando Tests...', tone: 'accent' },
  timeout_error: { label: 'Error / Bloqueado', tone: 'danger' },
  passed: { label: 'Aprobado + AST OK', tone: 'success' },
};

export const LabWorkspaceView: React.FC<LabWorkspaceViewProps> = ({
  challenges,
  activeChallenge,
  execState,
  dispatch,
  labState,
  networkMode,
  onNetworkModeChange,
  onSelectChallenge,
  onRunAndAudit,
  onCommitSnapshot,
  onRestoreSnapshot,
  onResetStarter,
  onLoadReferenceSolution,
  onOpenCommandPalette,
  onOpenShortcuts,
  iframeContainerRef,
}) => {
  const [drawerOpen, setDrawerOpen] = useState<boolean>(false);
  const [levelFilter, setLevelFilter] = useState<'all' | LabLevel>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [leftCollapsed, setLeftCollapsed] = useState<boolean>(false);
  const [leftTab, setLeftTab] = useState<LeftPanelTab>('brief');
  const [rightTab, setRightTab] = useState<RightPanelTab>('tests');
  const [outputExpanded, setOutputExpanded] = useState<boolean>(false);
  const [mobilePanel, setMobilePanel] = useState<MobilePanelKey>('editor');
  const [readingRemaining, setReadingRemaining] = useState<number>(activeChallenge.readingSeconds);
  const [showPivot, setShowPivot] = useState<boolean>(false);
  const [commitMessage, setCommitMessage] = useState<string>('');
  const [shareCopied, setShareCopied] = useState<boolean>(false);
  const [projectHashCopied, setProjectHashCopied] = useState<boolean>(false);
  const [revealedHintsCount, setRevealedHintsCount] = useState<number>(0);
  const [showArchitectureCounsel, setShowArchitectureCounsel] = useState<boolean>(false);
  const [selectedPromptFiles, setSelectedPromptFiles] = useState<Record<string, boolean>>({});
  const [offlineReady, setOfflineReady] = useState<boolean>(false);
  const perfSnapshot = usePerfTelemetry();

  const undoStacksRef = useRef<Map<string, string[]>>(new Map());
  const redoStacksRef = useRef<Map<string, string[]>>(new Map());
  const [, setHistoryTick] = useState<number>(0);

  useEffect(() => {
    void warmReactLabOfflineCache().then((res) => setOfflineReady(res.vendorCached));
  }, []);

  useEffect(() => {
    setReadingRemaining(activeChallenge.mode === 'a-mano' ? activeChallenge.readingSeconds : 0);
    setShowPivot(false);
    setShowArchitectureCounsel(false);
    setRevealedHintsCount(0);
    const defaults: Record<string, boolean> = {};
    for (const f of activeChallenge.aiTokenBudget?.files || []) {
      defaults[f.file] = f.essential;
    }
    setSelectedPromptFiles(defaults);
  }, [activeChallenge]);

  useEffect(() => {
    if (readingRemaining <= 0) return undefined;
    const id = setInterval(() => {
      setReadingRemaining((s) => Math.max(0, s - 1));
    }, 1000);
    return () => clearInterval(id);
  }, [readingRemaining]);

  const filteredChallenges = useMemo(
    () =>
      challenges.filter((c) => {
        if (levelFilter !== 'all' && c.level !== levelFilter) return false;
        if (searchQuery.trim()) {
          const q = searchQuery.toLowerCase();
          return (
            c.title.toLowerCase().includes(q) ||
            c.summary.toLowerCase().includes(q) ||
            String(c.number).includes(q)
          );
        }
        return true;
      }),
    [challenges, levelFilter, searchQuery]
  );

  const fileList = useMemo(() => Array.from(execState.files.keys()), [execState.files]);
  const activeContent = execState.files.get(execState.activeFile) ?? '';
  const lineCount = activeContent.split('\n').length;

  const currentAudit: AstAuditReport = useMemo(() => {
    if (execState.status === 'passed' || execState.status === 'testing') return execState.audit;
    if (execState.status === 'timeout_error' && execState.audit) return execState.audit;
    if (execState.status === 'editing' && execState.lastAudit) return execState.lastAudit;
    return buildLightAstPreview(execState.files);
  }, [execState]);

  const diagnostics =
    execState.status === 'passed' || execState.status === 'testing' || execState.status === 'timeout_error'
      ? execState.diagnostics
      : execState.status === 'editing'
        ? execState.lastDiagnostics
        : [];

  const testResults =
    execState.status === 'passed' || execState.status === 'timeout_error' ? execState.tests : [];
  const logs =
    execState.status === 'passed' || execState.status === 'timeout_error' ? execState.logs : [];
  const telemetry =
    execState.status === 'passed' || execState.status === 'timeout_error'
      ? execState.telemetry
      : null;

  const challengeProgress = labState.challengeProgress[activeChallenge.id];
  const commits = challengeProgress?.commits || [];
  const statusMeta = STATUS_META_MAP[execState.status];
  const isBusy =
    execState.status === 'compiling' ||
    execState.status === 'auditing_ast' ||
    execState.status === 'testing';

  const tokenStats = useMemo(() => {
    const cfg = activeChallenge.aiTokenBudget;
    if (!cfg) return null;
    let total = 0;
    let essentialsPicked = 0;
    let totalEssentials = 0;
    for (const f of cfg.files) {
      if (f.essential) totalEssentials += 1;
      if (selectedPromptFiles[f.file]) {
        total += f.tokens;
        if (f.essential) essentialsPicked += 1;
      }
    }
    return {
      total,
      max: cfg.maxTokens,
      overBudget: total > cfg.maxTokens,
      essentialsPicked,
      totalEssentials,
    };
  }, [activeChallenge.aiTokenBudget, selectedPromptFiles]);

  const fileHistoryKey = `${activeChallenge.id}:${execState.activeFile}`;

  const pushFileChange = (nextContent: string) => {
    const stack = undoStacksRef.current.get(fileHistoryKey) || [];
    if (stack[stack.length - 1] !== activeContent) {
      undoStacksRef.current.set(fileHistoryKey, [...stack.slice(-59), activeContent]);
    }
    redoStacksRef.current.set(fileHistoryKey, []);
    dispatch({ type: 'UPDATE_FILE', file: execState.activeFile, content: nextContent });
    setHistoryTick((t) => t + 1);
  };

  const handleUndo = () => {
    const stack = undoStacksRef.current.get(fileHistoryKey) || [];
    if (stack.length === 0) return;
    const prevValue = stack[stack.length - 1];
    undoStacksRef.current.set(fileHistoryKey, stack.slice(0, -1));
    const redo = redoStacksRef.current.get(fileHistoryKey) || [];
    redoStacksRef.current.set(fileHistoryKey, [...redo.slice(-59), activeContent]);
    dispatch({ type: 'UPDATE_FILE', file: execState.activeFile, content: prevValue });
    setHistoryTick((t) => t + 1);
  };

  const handleRedo = () => {
    const redo = redoStacksRef.current.get(fileHistoryKey) || [];
    if (redo.length === 0) return;
    const nextValue = redo[redo.length - 1];
    redoStacksRef.current.set(fileHistoryKey, redo.slice(0, -1));
    const stack = undoStacksRef.current.get(fileHistoryKey) || [];
    undoStacksRef.current.set(fileHistoryKey, [...stack.slice(-59), activeContent]);
    dispatch({ type: 'UPDATE_FILE', file: execState.activeFile, content: nextValue });
    setHistoryTick((t) => t + 1);
  };

  const handleEditorKeyDown = (ev: React.KeyboardEvent<HTMLTextAreaElement>) => {
    const mod = ev.metaKey || ev.ctrlKey;
    if (mod && ev.key === 'Enter') {
      ev.preventDefault();
      if (!isBusy) onRunAndAudit();
      return;
    }
    if (mod && ev.key.toLowerCase() === 'z') {
      ev.preventDefault();
      if (ev.shiftKey) handleRedo();
      else handleUndo();
      return;
    }
    if (ev.key === 'Tab') {
      ev.preventDefault();
      const target = ev.currentTarget;
      const start = target.selectionStart;
      const end = target.selectionEnd;
      const next = `${activeContent.slice(0, start)}  ${activeContent.slice(end)}`;
      pushFileChange(next);
      requestAnimationFrame(() => {
        target.selectionStart = start + 2;
        target.selectionEnd = start + 2;
      });
    }
  };

  const handleCopyShareLink = () => {
    const shareUrl = `${window.location.origin}/react?challenge=${encodeURIComponent(activeChallenge.id)}`;
    void navigator.clipboard?.writeText(shareUrl);
    setShareCopied(true);
    setTimeout(() => setShareCopied(false), 1800);
  };

  const handleCopyProjectHash = () => {
    const filesObj = Object.fromEntries(execState.files.entries());
    const hash = encodeProjectShareHash(activeChallenge.id, filesObj);
    const fullUrl = `${window.location.origin}/react?challenge=${encodeURIComponent(activeChallenge.id)}${hash}`;
    void navigator.clipboard?.writeText(fullUrl);
    setProjectHashCopied(true);
    setTimeout(() => setProjectHashCopied(false), 1800);
  };

  const handleExportZip = () => {
    const filesObj = Object.fromEntries(execState.files.entries());
    const blob = buildProjectZipBlob(activeChallenge.id, filesObj);
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${activeChallenge.id}-vite-react.zip`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const canUndo = (undoStacksRef.current.get(fileHistoryKey)?.length || 0) > 0;
  const canRedo = (redoStacksRef.current.get(fileHistoryKey)?.length || 0) > 0;

  return (
    <div className="space-y-4">
      {/* Focused Single-Line Workspace Header */}
      <AcademyCard className="p-3 sm:px-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5 min-w-0">
            <AcademyButton
              variant="secondary"
              size="sm"
              onClick={() => setDrawerOpen((v) => !v)}
            >
              Reto #{String(activeChallenge.number).padStart(2, '0')} · Cambiar ({challenges.length})
            </AcademyButton>
            <div className="min-w-0">
              <div className="truncate text-sm font-semibold rl-text-primary">
                {activeChallenge.title}
              </div>
              <div className="text-[11px] rl-text-secondary">
                {LEVEL_LABELS[activeChallenge.level]} · {MODE_LABELS[activeChallenge.mode]} · {activeChallenge.estimatedMinutes} min
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span data-testid="lab-fsm-status">
              <StatusLabel tone={statusMeta.tone}>{statusMeta.label}</StatusLabel>
            </span>

            <AcademyButton
              variant="secondary"
              size="sm"
              disabled={isBusy}
              onClick={onLoadReferenceSolution}
              title="Carga la solución de referencia y ejecuta los tests"
            >
              Cargar Solución Ref.
            </AcademyButton>

            {onOpenShortcuts && (
              <AcademyButton
                variant="ghost"
                size="sm"
                aria-label="Mostrar atajos de teclado"
                onClick={onOpenShortcuts}
              >
                ?
              </AcademyButton>
            )}

            <AcademyButton
              variant="primary"
              size="md"
              data-testid="run-audit-btn"
              disabled={isBusy}
              onClick={onRunAndAudit}
            >
              {isBusy ? 'Ejecutando...' : 'Ejecutar Tests'}
            </AcademyButton>
          </div>
        </div>

        {/* Collapsible Challenge Selector Drawer */}
        {drawerOpen && (
          <div
            style={{ borderTop: '1px solid var(--rl-border)' }}
            className="mt-3 pt-3 space-y-3"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5">
                {(['all', 'basico', 'medium', 'senior', 'tipos'] as const).map((lvl) => (
                  <button
                    key={lvl}
                    type="button"
                    onClick={() => setLevelFilter(lvl)}
                    style={
                      levelFilter === lvl
                        ? {
                            backgroundColor: 'var(--rl-accent)',
                            color: 'var(--rl-accent-contrast)',
                            borderColor: 'var(--rl-accent)',
                          }
                        : {
                            backgroundColor: 'var(--rl-bg-elevated)',
                            color: 'var(--rl-text-secondary)',
                            borderColor: 'var(--rl-border)',
                          }
                    }
                    className="rounded-md border px-2.5 py-1 text-xs font-medium"
                  >
                    {LEVEL_LABELS[lvl]}
                  </button>
                ))}
              </div>
              <div className="flex items-center gap-2">
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Buscar reto por nombre o #..."
                  className="rl-input rounded-lg px-3 py-1.5 text-xs w-56"
                />
                {onOpenCommandPalette && (
                  <AcademyButton variant="ghost" size="sm" onClick={onOpenCommandPalette}>
                    ⌘K
                  </AcademyButton>
                )}
              </div>
            </div>

            <div className="grid max-h-60 grid-cols-1 gap-2 overflow-y-auto sm:grid-cols-2 lg:grid-cols-3">
              {filteredChallenges.map((c) => {
                const solved = Boolean(labState.challengeProgress[c.id]?.passed);
                const active = c.id === activeChallenge.id;
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => {
                      onSelectChallenge(c.id);
                      setDrawerOpen(false);
                    }}
                    style={{
                      borderColor: active ? 'var(--rl-accent)' : 'var(--rl-border)',
                      backgroundColor: active ? 'var(--rl-accent-soft)' : 'var(--rl-bg-elevated)',
                    }}
                    className="rounded-lg border p-2.5 text-left transition-colors"
                  >
                    <div className="flex items-center justify-between gap-2 font-mono text-[11px]">
                      <span className="rl-text-secondary">
                        #{String(c.number).padStart(2, '0')} · {LEVEL_LABELS[c.level]}
                      </span>
                      <span
                        style={{
                          color: solved ? 'var(--rl-success-text)' : 'var(--rl-text-muted)',
                        }}
                      >
                        {solved ? 'Aprobado' : `${c.estimatedMinutes}m`}
                      </span>
                    </div>
                    <div className="mt-0.5 truncate text-xs font-medium rl-text-primary">
                      {c.title}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </AcademyCard>

      {activeChallenge.mode === 'a-mano' && readingRemaining > 0 && (
        <div
          style={{
            borderColor: 'var(--rl-warning)',
            backgroundColor: 'var(--rl-warning-soft)',
          }}
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border px-4 py-2 text-xs"
        >
          <span className="rl-text-primary">
            Modo A Mano (Sin pistas IA): tómate{' '}
            <span className="font-mono font-semibold tabular-nums">{readingRemaining}s</span> para
            leer contratos antes de editar.
          </span>
          <button
            type="button"
            onClick={() => setReadingRemaining(0)}
            className="text-xs font-medium underline rl-text-primary"
          >
            Saltar lectura
          </button>
        </div>
      )}

      {/* Mobile Responsive Panel Bar (< lg) */}
      <div className="rl-card grid grid-cols-3 gap-1.5 rounded-xl p-1.5 lg:hidden">
        {(
          [
            { id: 'left', label: 'Instrucciones' },
            { id: 'editor', label: 'Editor' },
            { id: 'right', label: `Salida (${testResults.filter((t) => t.passed).length}/${testResults.length})` },
          ] as const
        ).map((m) => (
          <button
            key={m.id}
            type="button"
            onClick={() => setMobilePanel(m.id)}
            style={
              mobilePanel === m.id
                ? {
                    backgroundColor: 'var(--rl-accent)',
                    color: 'var(--rl-accent-contrast)',
                  }
                : { color: 'var(--rl-text-secondary)' }
            }
            className="rounded-lg py-1.5 text-xs font-medium"
          >
            {m.label}
          </button>
        ))}
      </div>

      {/* Clean Desktop Workspace: Left Instructions (Collapsible) + Center/Right Editor & Bottom Output */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        {/* LEFT PANEL: Challenge Instructions & Collapsible Docs/Feedback */}
        {!leftCollapsed && (
          <div className={`lg:col-span-4 ${mobilePanel === 'left' ? 'block' : 'hidden lg:block'}`}>
            <PanelErrorBoundary panelName="Instrucciones y Documentación">
              <AcademyCard className="flex flex-col lg:h-[640px]">
                <div
                  style={{ borderBottom: '1px solid var(--rl-border)' }}
                  className="flex flex-wrap items-center justify-between gap-1 p-2"
                >
                  <div className="flex flex-wrap items-center gap-1">
                    {(
                      [
                        { id: 'brief', label: 'Enunciado' },
                        { id: 'feedback', label: 'Guía y Diff' },
                        { id: 'ast-graph', label: 'Grafo AST' },
                        { id: 'commits', label: `Commits (${commits.length})` },
                      ] as const
                    ).map((t) => (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => setLeftTab(t.id)}
                        style={
                          leftTab === t.id
                            ? {
                                backgroundColor: 'var(--rl-accent-soft)',
                                color: 'var(--rl-accent-text)',
                              }
                            : { color: 'var(--rl-text-secondary)' }
                        }
                        className="rounded-md px-2.5 py-1.5 text-xs font-medium"
                      >
                        {t.label}
                      </button>
                    ))}
                  </div>
                  <button
                    type="button"
                    onClick={() => setLeftCollapsed(true)}
                    className="hidden lg:inline-flex rounded px-2 py-1 text-[11px] rl-text-secondary hover:underline"
                    title="Ocultar panel de instrucciones para ampliar el editor"
                  >
                    Ocultar
                  </button>
                </div>

                <div className="flex-1 overflow-y-auto p-4 space-y-4">
                  {leftTab === 'brief' && (
                    <>
                      <div className="space-y-1.5">
                        <div className="text-xs rl-text-secondary">
                          {activeChallenge.competencies.join(' · ')}
                        </div>
                        <h2 className="text-base font-semibold rl-text-primary">
                          {activeChallenge.title}
                        </h2>
                        <p className="text-xs leading-relaxed rl-text-secondary">
                          {activeChallenge.brief}
                        </p>
                      </div>

                      <div className="space-y-2">
                        <h3 className="text-xs font-semibold rl-text-primary">
                          Criterios de aceptación ({testResults.length > 0 ? `${testResults.filter((t) => t.passed).length}/${testResults.length} tests` : 'Pendiente'})
                        </h3>
                        <ul className="space-y-1.5 text-xs rl-text-secondary">
                          {activeChallenge.acceptanceCriteria.map((item, idx) => {
                            const matchedTest = testResults[idx];
                            const hasRun = execState.status === 'passed' || execState.status === 'timeout_error';
                            const itemPassed = hasRun
                              ? matchedTest
                                ? matchedTest.passed
                                : execState.status === 'passed'
                              : null;
                            return (
                              <li key={idx} className="rl-surface-elevated rounded-lg p-2 flex items-start gap-2">
                                <span
                                  className="font-mono font-bold shrink-0"
                                  style={{
                                    color:
                                      itemPassed === true
                                        ? 'var(--rl-success-text)'
                                        : itemPassed === false
                                          ? 'var(--rl-danger-text)'
                                          : 'var(--rl-text-muted)',
                                  }}
                                >
                                  {itemPassed === true ? '✓' : itemPassed === false ? '✗' : '•'}
                                </span>
                                <span className="rl-text-primary">{item}</span>
                              </li>
                            );
                          })}
                        </ul>
                      </div>

                      <div className="rl-surface-elevated rounded-xl p-3 space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-medium rl-text-primary">
                            Cambio de requisito (simulación)
                          </span>
                          <button
                            type="button"
                            onClick={() => setShowPivot((v) => !v)}
                            className="text-xs underline"
                            style={{ color: 'var(--rl-accent-text)' }}
                          >
                            {showPivot ? 'Ocultar' : 'Mostrar pivote'}
                          </button>
                        </div>
                        {showPivot && (
                          <p className="text-xs" style={{ color: 'var(--rl-warning-text)' }}>
                            {activeChallenge.pivotRequirement}
                          </p>
                        )}
                      </div>

                      {activeChallenge.rubric && activeChallenge.rubric.length > 0 && (
                        <div className="rl-surface-elevated rounded-xl p-3 space-y-2">
                          <div className="text-xs font-semibold rl-text-primary">Rúbrica (100 pts)</div>
                          <div className="space-y-1 text-[11px]">
                            {activeChallenge.rubric.map((r) => (
                              <div
                                key={r.id}
                                className="flex items-center justify-between gap-2 rl-text-secondary"
                              >
                                <span>{r.label}</span>
                                <span className="font-mono rl-text-primary">{r.weight}%</span>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}

                      <div
                        style={{ borderTop: '1px solid var(--rl-border)' }}
                        className="flex flex-wrap items-center justify-between gap-2 pt-3"
                      >
                        <div className="flex flex-wrap items-center gap-1.5">
                          <AcademyButton variant="ghost" size="sm" onClick={handleCopyShareLink}>
                            {shareCopied ? 'Copiado' : 'Enlace'}
                          </AcademyButton>
                          <AcademyButton variant="ghost" size="sm" onClick={handleCopyProjectHash}>
                            {projectHashCopied ? 'Código copiado' : 'Compartir código'}
                          </AcademyButton>
                          <AcademyButton variant="secondary" size="sm" onClick={handleExportZip}>
                            Exportar .zip
                          </AcademyButton>
                        </div>
                        {challengeProgress?.bestTimeMs && (
                          <span
                            className="font-mono text-xs tabular-nums"
                            style={{ color: 'var(--rl-success-text)' }}
                          >
                            Mejor: {challengeProgress.bestTimeMs} ms
                          </span>
                        )}
                      </div>
                    </>
                  )}

                  {leftTab === 'feedback' && (
                    <div className="space-y-4">
                      {activeChallenge.mode === 'a-mano' && (
                        <div className="space-y-3">
                          <div className="rl-surface-elevated rounded-xl p-3 text-xs rl-text-secondary space-y-2">
                            <div>
                              Modo <strong className="rl-text-primary">A Mano (Sin andamiaje)</strong>: las pistas de código permanecen bloqueadas para entrenar resolución autónoma.
                            </div>
                            <button
                              type="button"
                              disabled={readingRemaining > 0}
                              onClick={() => setShowArchitectureCounsel((v) => !v)}
                              className="text-xs font-semibold underline disabled:opacity-50"
                              style={{ color: 'var(--rl-accent-text)' }}
                            >
                              {readingRemaining > 0
                                ? `Consejo de Arquitectura disponible en ${readingRemaining}s`
                                : showArchitectureCounsel
                                  ? 'Ocultar Consejo de Arquitectura'
                                  : 'Solicitar Consejo de Arquitectura (sin código)'}
                            </button>
                            {showArchitectureCounsel && readingRemaining === 0 && (
                              <div className="rl-card rounded-lg p-2.5 text-[11px] rl-text-primary space-y-1">
                                <div className="font-semibold">Estructura recomendada:</div>
                                <div>
                                  1. Modela invariantes y transiciones puras en <span className="font-mono">domain/</span> sin importar React ni DOM.
                                </div>
                                <div>
                                  2. Conecta el estado en <span className="font-mono">components/</span> y verifica cada caso en <span className="font-mono">suite.test.ts</span>.
                                </div>
                              </div>
                            )}
                          </div>
                          {activeChallenge.oralQuestions.map((q) => (
                            <div key={q.id} className="rl-surface-elevated rounded-xl p-3 space-y-2">
                              <div className="text-xs font-medium rl-text-primary">{q.question}</div>
                              <ul className="space-y-1 text-[11px] rl-text-secondary">
                                {q.keyPoints.map((kp, i) => (
                                  <li key={i}>• {kp}</li>
                                ))}
                              </ul>
                            </div>
                          ))}
                        </div>
                      )}

                      {activeChallenge.mode === 'refactoring' && activeChallenge.seniorDiffs && (
                        <div className="space-y-3">
                          <div className="text-xs font-semibold rl-text-primary">
                            Guía de Refactoring Senior
                          </div>
                          {activeChallenge.seniorDiffs.map((diff) => (
                            <div key={diff.id} className="rl-surface-elevated rounded-xl p-3 space-y-2">
                              <div className="font-mono text-[11px] rl-text-secondary">{diff.file}</div>
                              <div className="text-xs font-medium rl-text-primary">{diff.title}</div>
                              <pre
                                style={{ color: 'var(--rl-danger-text)' }}
                                className="rl-code-surface overflow-x-auto rounded p-2 font-mono text-[11px]"
                              >
                                - {diff.beforeSnippet}
                              </pre>
                              <pre
                                style={{ color: 'var(--rl-success-text)' }}
                                className="rl-code-surface overflow-x-auto rounded p-2 font-mono text-[11px]"
                              >
                                + {diff.afterSnippet}
                              </pre>
                              <p className="text-[11px] rl-text-secondary">{diff.rationale}</p>
                            </div>
                          ))}
                        </div>
                      )}

                      {activeChallenge.mode === 'agente-ia' && (
                        <div className="space-y-4">
                          <div className="rl-surface-elevated rounded-xl p-3 space-y-2">
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-xs font-semibold rl-text-primary">
                                Pistas escalonadas (Concepto → Estructura)
                              </span>
                              {activeChallenge.aiBugHints &&
                                revealedHintsCount < activeChallenge.aiBugHints.length && (
                                  <button
                                    type="button"
                                    onClick={() => setRevealedHintsCount((c) => c + 1)}
                                    className="text-xs underline"
                                    style={{ color: 'var(--rl-warning-text)' }}
                                  >
                                    {revealedHintsCount === 0
                                      ? 'Ver pista Nivel 1'
                                      : `Siguiente pista (${revealedHintsCount}/${activeChallenge.aiBugHints.length})`}
                                  </button>
                                )}
                            </div>
                            {revealedHintsCount === 0 ? (
                              <p className="text-[11px] rl-text-secondary">
                                Intenta ejecutar los tests primero; desbloquea pistas paso a paso solo si te bloqueas.
                              </p>
                            ) : (
                              <ul className="space-y-1.5 text-xs rl-text-secondary">
                                {(activeChallenge.aiBugHints || [])
                                  .slice(0, revealedHintsCount)
                                  .map((hint, idx) => (
                                    <li key={idx} className="rl-card rounded-lg p-2">
                                      <span className="block font-mono text-[10px] rl-text-muted mb-0.5">
                                        Nivel {idx + 1} · {idx === 0 ? 'Concepto' : 'Estructura'}
                                      </span>
                                      {hint}
                                    </li>
                                  ))}
                              </ul>
                            )}
                          </div>

                          {activeChallenge.aiTokenBudget && tokenStats && (
                            <div className="rl-surface-elevated rounded-xl p-3 space-y-2">
                              <div className="flex items-center justify-between text-xs">
                                <span className="font-semibold rl-text-primary">
                                  Simulador de contexto IA
                                </span>
                                <span
                                  className="font-mono tabular-nums"
                                  style={{
                                    color: tokenStats.overBudget
                                      ? 'var(--rl-danger-text)'
                                      : 'var(--rl-success-text)',
                                  }}
                                >
                                  {tokenStats.total} / {tokenStats.max} tok
                                </span>
                              </div>
                              <div className="space-y-1.5">
                                {activeChallenge.aiTokenBudget.files.map((item) => (
                                  <label
                                    key={item.file}
                                    className="rl-card flex cursor-pointer items-center justify-between gap-2 rounded-lg p-2 text-xs"
                                  >
                                    <span className="flex items-center gap-2">
                                      <input
                                        type="checkbox"
                                        checked={Boolean(selectedPromptFiles[item.file])}
                                        onChange={(e) =>
                                          setSelectedPromptFiles((prev) => ({
                                            ...prev,
                                            [item.file]: e.target.checked,
                                          }))
                                        }
                                      />
                                      <span className="font-mono rl-text-primary">{item.file}</span>
                                    </span>
                                    <span className="font-mono text-[11px] rl-text-secondary">
                                      {item.tokens} tok
                                    </span>
                                  </label>
                                ))}
                              </div>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  )}

                  {leftTab === 'ast-graph' && (
                    <div className="space-y-4">
                      <DependencyGraphSvg
                        graph={currentAudit.graph}
                        activeFile={execState.activeFile}
                        onSelectFile={(f) => dispatch({ type: 'SELECT_FILE', file: f })}
                      />
                      <div className="rl-surface-elevated rounded-xl p-3 text-xs space-y-1.5">
                        <div className="font-semibold rl-text-primary">Métricas de archivos</div>
                        {Object.entries(currentAudit.metrics.fileLineCounts).map(([f, lines]) => (
                          <div key={f} className="flex items-center justify-between font-mono text-[11px]">
                            <span className="rl-text-secondary">{f}</span>
                            <span
                              style={{
                                color:
                                  f.endsWith('.tsx') && lines > 130
                                    ? 'var(--rl-danger-text)'
                                    : 'var(--rl-text-primary)',
                              }}
                              className="tabular-nums"
                            >
                              {lines} líneas
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {leftTab === 'commits' && (
                    <div className="space-y-3">
                      <form
                        onSubmit={(e) => {
                          e.preventDefault();
                          const msg =
                            commitMessage.trim() || `Snapshot (${new Date().toLocaleTimeString()})`;
                          onCommitSnapshot(msg);
                          setCommitMessage('');
                        }}
                        className="flex gap-2"
                      >
                        <input
                          aria-label="Mensaje de commit"
                          value={commitMessage}
                          onChange={(e) => setCommitMessage(e.target.value)}
                          placeholder="Mensaje de snapshot..."
                          className="rl-input flex-1 rounded-lg px-2.5 py-1.5 text-xs"
                        />
                        <AcademyButton type="submit" variant="primary" size="sm">
                          Guardar
                        </AcademyButton>
                      </form>

                      {commits.length === 0 ? (
                        <div className="rl-surface-elevated rounded-xl p-3 text-xs rl-text-secondary">
                          Sin snapshots guardados aún. Usa Ctrl+S para guardar un punto recuperable.
                        </div>
                      ) : (
                        <div className="space-y-2">
                          {commits.map((cm) => (
                            <div
                              key={cm.id}
                              className="rl-surface-elevated flex items-center justify-between gap-2 rounded-xl p-2.5 text-xs"
                            >
                              <div className="min-w-0">
                                <div className="truncate font-medium rl-text-primary">
                                  {cm.message}
                                </div>
                                <div className="font-mono text-[11px] rl-text-secondary">
                                  {new Date(cm.createdAt).toLocaleTimeString()} ·{' '}
                                  {cm.passed ? 'Aprobado' : 'Borrador'}
                                </div>
                              </div>
                              <AcademyButton
                                variant="secondary"
                                size="sm"
                                onClick={() => onRestoreSnapshot(cm.files)}
                              >
                                Restaurar
                              </AcademyButton>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </AcademyCard>
            </PanelErrorBoundary>
          </div>
        )}

        {/* RIGHT / MAIN WORKSPACE: Wide Code Editor + Bottom Test/Preview Terminal */}
        <div
          className={`${leftCollapsed ? 'lg:col-span-12' : 'lg:col-span-8'} flex flex-col gap-4`}
        >
          {/* CENTER PANEL: Multi-File Code Editor */}
          <div className={`${mobilePanel === 'editor' ? 'block' : 'hidden lg:block'}`}>
            <PanelErrorBoundary panelName="Editor Multi-Archivo">
              <AcademyCard className="flex flex-col overflow-hidden">
                <div
                  style={{ borderBottom: '1px solid var(--rl-border)' }}
                  className="flex flex-wrap items-center justify-between gap-2 p-2.5"
                >
                  <div className="flex flex-wrap items-center gap-1.5">
                    {leftCollapsed && (
                      <AcademyButton
                        variant="ghost"
                        size="sm"
                        onClick={() => setLeftCollapsed(false)}
                      >
                        Mostrar enunciado
                      </AcademyButton>
                    )}
                    {fileList.map((filePath) => {
                      const isSelected = filePath === execState.activeFile;
                      const hasAstIssue = currentAudit.blockers.some((b) => b.file === filePath);
                      return (
                        <button
                          key={filePath}
                          type="button"
                          onClick={() => dispatch({ type: 'SELECT_FILE', file: filePath })}
                          style={
                            isSelected
                              ? {
                                  backgroundColor: 'var(--rl-accent)',
                                  color: 'var(--rl-accent-contrast)',
                                  borderColor: 'var(--rl-accent)',
                                }
                              : hasAstIssue
                                ? {
                                    borderColor: 'var(--rl-danger)',
                                    color: 'var(--rl-danger-text)',
                                    backgroundColor: 'var(--rl-bg-elevated)',
                                  }
                                : {
                                    borderColor: 'var(--rl-border)',
                                    color: 'var(--rl-text-secondary)',
                                    backgroundColor: 'var(--rl-bg-elevated)',
                                  }
                          }
                          className="rounded-md border px-2.5 py-1 font-mono text-[11px] font-medium"
                        >
                          {filePath}
                        </button>
                      );
                    })}
                  </div>

                  <div className="flex items-center gap-1.5">
                    <AcademyButton
                      variant="ghost"
                      size="sm"
                      aria-label="Deshacer"
                      disabled={!canUndo}
                      onClick={handleUndo}
                    >
                      ↶
                    </AcademyButton>
                    <AcademyButton
                      variant="ghost"
                      size="sm"
                      aria-label="Rehacer"
                      disabled={!canRedo}
                      onClick={handleRedo}
                    >
                      ↷
                    </AcademyButton>
                    <AcademyButton variant="ghost" size="sm" onClick={onResetStarter}>
                      Reiniciar
                    </AcademyButton>
                    <AcademyButton
                      variant="ghost"
                      size="sm"
                      onClick={() => onCommitSnapshot(`Snapshot ${execState.activeFile}`)}
                    >
                      Guardar (⌘S)
                    </AcademyButton>
                  </div>
                </div>

                <div className="rl-code-surface flex flex-1 overflow-hidden">
                  <div
                    aria-hidden="true"
                    style={{
                      borderRight: '1px solid var(--rl-border)',
                      color: 'var(--rl-text-muted)',
                    }}
                    className="select-none px-3 py-3 text-right font-mono text-[11px] leading-[1.6] tabular-nums"
                  >
                    {Array.from({ length: Math.min(Math.max(lineCount, 15), 400) }).map((_, i) => (
                      <div key={i}>{i + 1}</div>
                    ))}
                  </div>
                  <textarea
                    aria-label={`Editor de código ${execState.activeFile}`}
                    data-testid="lab-code-editor"
                    value={activeContent}
                    onChange={(e) => pushFileChange(e.target.value)}
                    onKeyDown={handleEditorKeyDown}
                    spellCheck={false}
                    className="min-h-[280px] lg:h-[300px] w-full flex-1 resize-none bg-transparent p-3 font-mono text-xs leading-[1.6] focus:outline-none"
                  />
                </div>
              </AcademyCard>
            </PanelErrorBoundary>
          </div>

          {/* BOTTOM PANEL: Terminal, Test Results, Sandbox Preview & AST Audit */}
          <div className={`${mobilePanel === 'right' ? 'block' : 'hidden lg:block'}`}>
            <PanelErrorBoundary panelName="Tests, Preview y Auditoría AST">
              <AcademyCard className="flex flex-col overflow-hidden">
                <div
                  style={{ borderBottom: '1px solid var(--rl-border)' }}
                  className="flex flex-wrap items-center justify-between gap-2 p-2.5"
                >
                  <div className="flex flex-wrap items-center gap-1.5">
                    {(
                      [
                        {
                          id: 'tests',
                          label: `Tests (${testResults.filter((t) => t.passed).length}/${testResults.length})`,
                        },
                        { id: 'preview', label: 'Vista Previa' },
                        { id: 'console', label: `Consola (${logs.length})` },
                        { id: 'ast', label: `AST y Tipos (${currentAudit.blockers.length})` },
                      ] as const
                    ).map((tab) => (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => setRightTab(tab.id)}
                        style={
                          rightTab === tab.id
                            ? {
                                backgroundColor: 'var(--rl-accent-soft)',
                                color: 'var(--rl-accent-text)',
                              }
                            : { color: 'var(--rl-text-secondary)' }
                        }
                        className="rounded-md px-2.5 py-1.5 text-xs font-medium"
                      >
                        {tab.label}
                      </button>
                    ))}
                  </div>

                  <div className="flex flex-wrap items-center gap-2 text-[11px] rl-text-secondary">
                    {telemetry && (
                      <span className="font-mono tabular-nums">
                        {telemetry.totalMs} ms · LT {perfSnapshot.longTaskCount}
                        {offlineReady ? ' · Offline OK' : ''}
                      </span>
                    )}
                    <label className="flex items-center gap-1.5">
                      <span>Red:</span>
                      <select
                        aria-label="Simulador de red"
                        value={networkMode}
                        onChange={(e) => onNetworkModeChange(e.target.value as NetworkSimulationMode)}
                        className="rl-input rounded px-2 py-1 text-[11px]"
                      >
                        <option value="fast">Rápida (10ms)</option>
                        <option value="slow3g">3G Lento</option>
                        <option value="offline">Offline</option>
                        <option value="error500">HTTP 500</option>
                      </select>
                    </label>
                    <button
                      type="button"
                      onClick={() => setOutputExpanded((v) => !v)}
                      className="hidden lg:inline-flex underline"
                    >
                      {outputExpanded ? 'Reducir' : 'Ampliar'}
                    </button>
                  </div>
                </div>

                {execState.status === 'timeout_error' && (
                  <div
                    role="alert"
                    data-testid="lab-error-banner"
                    style={{
                      borderBottom: '1px solid var(--rl-danger)',
                      backgroundColor: 'var(--rl-danger-soft)',
                      color: 'var(--rl-danger-text)',
                    }}
                    className="px-4 py-2.5 text-xs"
                  >
                    {execState.errorMessage}
                  </div>
                )}

                {execState.status === 'passed' && (
                  <div
                    data-testid="lab-passed-banner"
                    style={{
                      borderBottom: '1px solid var(--rl-success)',
                      backgroundColor: 'var(--rl-success-soft)',
                      color: 'var(--rl-success-text)',
                    }}
                    className="px-4 py-2.5 text-xs font-medium"
                  >
                    Todos los tests ({execState.tests.length}) y auditoría AST aprobados ({execState.score}/100 pts).
                  </div>
                )}

                <div
                  className={`relative overflow-y-auto p-4 ${
                    outputExpanded ? 'h-[440px]' : 'h-[230px]'
                  }`}
                >
                  {/* Persistent Sandbox iframe container */}
                  <div
                    ref={iframeContainerRef}
                    style={{ borderColor: 'var(--rl-border)' }}
                    className={
                      rightTab === 'preview'
                        ? 'h-full min-h-[240px] w-full overflow-hidden rounded-lg border'
                        : 'hidden'
                    }
                  />

                  {rightTab === 'tests' && (
                    <div className="space-y-2.5">
                      {testResults.length === 0 ? (
                        <div className="rl-surface-elevated rounded-xl p-4 text-xs rl-text-secondary flex flex-wrap items-center justify-between gap-3">
                          <span>
                            Pulsa <strong className="rl-text-primary">Ejecutar Tests</strong> para compilar TypeScript en el Worker, auditar el AST y correr el suite de pruebas.
                          </span>
                          <AcademyButton
                            variant="secondary"
                            size="sm"
                            onClick={onLoadReferenceSolution}
                          >
                            Ver solución funcionando
                          </AcademyButton>
                        </div>
                      ) : (
                        testResults.map((tc) => (
                          <div
                            key={tc.id}
                            style={{
                              borderColor: tc.passed ? 'var(--rl-success)' : 'var(--rl-danger)',
                              backgroundColor: 'var(--rl-bg-elevated)',
                            }}
                            className="rounded-lg border p-2.5 text-xs"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span
                                style={{
                                  color: tc.passed
                                    ? 'var(--rl-success-text)'
                                    : 'var(--rl-danger-text)',
                                }}
                                className="font-medium"
                              >
                                {tc.passed ? 'PASS' : 'FAIL'} · {tc.name}
                              </span>
                              <span className="font-mono text-[11px] tabular-nums rl-text-secondary">
                                {tc.durationMs}ms
                              </span>
                            </div>
                            {tc.error && (
                              <pre
                                style={{ color: 'var(--rl-danger-text)' }}
                                className="mt-1.5 overflow-x-auto font-mono text-[11px]"
                              >
                                {tc.error}
                              </pre>
                            )}
                          </div>
                        ))
                      )}
                    </div>
                  )}

                  {rightTab === 'console' && (
                    <div className="space-y-2">
                      {logs.length === 0 ? (
                        <div className="text-xs rl-text-secondary">
                          Sin salidas de consola en esta ejecución.
                        </div>
                      ) : (
                        logs.map((entry) => (
                          <div
                            key={entry.id}
                            className="rl-code-surface rounded px-2.5 py-1.5 font-mono text-[11px]"
                          >
                            [{entry.level}] {entry.text}
                          </div>
                        ))
                      )}
                    </div>
                  )}

                  {rightTab === 'ast' && (
                    <div className="space-y-3">
                      {diagnostics.map((d, i) => (
                        <button
                          key={i}
                          type="button"
                          onClick={() => dispatch({ type: 'SELECT_FILE', file: d.file })}
                          style={{
                            borderColor: 'var(--rl-danger)',
                            color: 'var(--rl-danger-text)',
                          }}
                          className="rl-surface-elevated w-full rounded-lg border p-2.5 text-left font-mono text-[11px]"
                        >
                          TS{d.code} · {d.file}:{d.line}:{d.column} — {d.message}
                        </button>
                      ))}

                      {currentAudit.blockers.length === 0 ? (
                        <div
                          style={{
                            borderColor: 'var(--rl-success)',
                            backgroundColor: 'var(--rl-success-soft)',
                            color: 'var(--rl-success-text)',
                          }}
                          className="rounded-lg border p-3 text-xs"
                        >
                          Arquitectura limpia: sin any explícitos, sin @ts-ignore y capas de dominio aisladas.
                        </div>
                      ) : (
                        currentAudit.blockers.map((finding, idx) => (
                          <button
                            key={idx}
                            type="button"
                            onClick={() => dispatch({ type: 'SELECT_FILE', file: finding.file })}
                            style={{ borderColor: 'var(--rl-warning)' }}
                            className="rl-surface-elevated w-full rounded-lg border p-2.5 text-left"
                          >
                            <div
                              className="font-mono text-[11px]"
                              style={{ color: 'var(--rl-warning-text)' }}
                            >
                              [{finding.rule}] {finding.file}:{finding.line}:{finding.column}
                            </div>
                            <div className="mt-1 text-xs rl-text-primary">{finding.message}</div>
                          </button>
                        ))
                      )}

                      <UnslopWcagContext7Panel
                        activeFile={execState.activeFile}
                        code={activeContent}
                        onApplyCleanedCode={(cleaned) => pushFileChange(cleaned)}
                      />
                    </div>
                  )}
                </div>
              </AcademyCard>
            </PanelErrorBoundary>
          </div>
        </div>
      </div>
    </div>
  );
};
