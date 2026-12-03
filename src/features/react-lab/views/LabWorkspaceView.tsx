import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { LabLevel, ReactLabPersistedState } from '../../../shared/reactLabMerge';
import { buildLightAstPreview } from '../utils/syntaxLite';
import type {
  AstAuditReport,
  ChallengeScenario,
  LabExecutionAction,
  LabExecutionState,
  NetworkSimulationMode,
  RightPanelTab,
} from '../types';
import { DependencyGraphSvg } from '../components/DependencyGraphSvg';
import { PanelErrorBoundary } from '../components/PanelErrorBoundary';
import { usePerfTelemetry } from '../utils/perfTelemetry';
import { warmReactLabOfflineCache } from '../utils/offlineCache';
import { buildProjectZipBlob, encodeProjectShareHash } from '../utils/zipExporter';

type LeftPanelTab = 'brief' | 'ast-graph' | 'mode-helper' | 'commits';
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
  all: 'Todos (30)',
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

const STATUS_BADGE_MAP: Record<LabExecutionState['status'], { label: string; colorClass: string }> = {
  idle: { label: 'Listo', colorClass: 'text-[#A3A3A3]' },
  editing: { label: 'Editando (sin guardar)', colorClass: 'text-[#F59E0B]' },
  compiling: { label: 'Compilando TS...', colorClass: 'text-[#F5F5F5]' },
  auditing_ast: { label: 'Auditando AST...', colorClass: 'text-[#F59E0B]' },
  testing: { label: 'Ejecutando Tests...', colorClass: 'text-[#F5F5F5]' },
  timeout_error: { label: 'Error / Bloqueado', colorClass: 'text-[#EF4444]' },
  passed: { label: 'Aprobado + AST OK', colorClass: 'text-[#10B981]' },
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
  const [levelFilter, setLevelFilter] = useState<'all' | LabLevel>('all');
  const [trackFilter, setTrackFilter] = useState<'all' | 'core' | 'advanced'>('all');
  const [leftTab, setLeftTab] = useState<LeftPanelTab>('brief');
  const [rightTab, setRightTab] = useState<RightPanelTab>('preview');
  const [mobilePanel, setMobilePanel] = useState<MobilePanelKey>('editor');
  const [readingRemaining, setReadingRemaining] = useState<number>(activeChallenge.readingSeconds);
  const [showPivot, setShowPivot] = useState<boolean>(false);
  const [commitMessage, setCommitMessage] = useState<string>('');
  const [shareCopied, setShareCopied] = useState<boolean>(false);
  const [projectHashCopied, setProjectHashCopied] = useState<boolean>(false);
  const [revealedHintsCount, setRevealedHintsCount] = useState<number>(1);
  const [selectedPromptFiles, setSelectedPromptFiles] = useState<Record<string, boolean>>({});
  const [offlineReady, setOfflineReady] = useState<boolean>(false);
  const perfSnapshot = usePerfTelemetry();

  // Per-file Undo/Redo stacks
  const undoStacksRef = useRef<Map<string, string[]>>(new Map());
  const redoStacksRef = useRef<Map<string, string[]>>(new Map());
  const [, setHistoryTick] = useState<number>(0);

  useEffect(() => {
    void warmReactLabOfflineCache().then((res) => setOfflineReady(res.vendorCached));
  }, []);

  useEffect(() => {
    setReadingRemaining(activeChallenge.mode === 'a-mano' ? activeChallenge.readingSeconds : 0);
    setShowPivot(false);
    setRevealedHintsCount(1);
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
        if (trackFilter === 'core' && c.number > 15) return false;
        if (trackFilter === 'advanced' && c.number <= 15) return false;
        return true;
      }),
    [challenges, levelFilter, trackFilter]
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
  const statusInfo = STATUS_BADGE_MAP[execState.status];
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
      {/* Level Filter + Challenge Selector Strip */}
      <div className="rounded-lg border border-[#1F1F1F] bg-[#0A0A0A] p-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5">
            {(['all', 'basico', 'medium', 'senior', 'tipos'] as const).map((lvl) => (
              <button
                key={lvl}
                type="button"
                onClick={() => setLevelFilter(lvl)}
                className={`whitespace-nowrap rounded px-2.5 py-1 text-xs font-medium ${
                  levelFilter === lvl
                    ? 'bg-[#F5F5F5] text-[#000000]'
                    : 'border border-[#1F1F1F] bg-[#000000] text-[#A3A3A3] hover:text-[#F5F5F5]'
                }`}
              >
                {lvl === 'all' ? `Todos (${challenges.length})` : LEVEL_LABELS[lvl]}
              </button>
            ))}
            <span className="mx-1 text-[#2A2A2A]">|</span>
            {(
              [
                { id: 'all', label: '1–30' },
                { id: 'core', label: '1–15 Core + ZIP' },
                { id: 'advanced', label: '16–30 Avanzados' },
              ] as const
            ).map((tr) => (
              <button
                key={tr.id}
                type="button"
                onClick={() => setTrackFilter(tr.id)}
                className={`whitespace-nowrap rounded px-2 py-1 text-[11px] font-mono ${
                  trackFilter === tr.id
                    ? 'border border-[#10B981]/60 bg-[#10B981]/10 text-[#10B981]'
                    : 'border border-[#1F1F1F] bg-[#000000] text-[#A3A3A3] hover:text-[#F5F5F5]'
                }`}
              >
                {tr.label}
              </button>
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs text-[#A3A3A3]">
            <span>
              Modo actual: <span className="font-medium text-[#F5F5F5]">{MODE_LABELS[activeChallenge.mode]}</span>
            </span>
            {onOpenCommandPalette && (
              <button
                type="button"
                onClick={onOpenCommandPalette}
                className="rounded border border-[#1F1F1F] bg-[#000000] px-2 py-1 font-mono text-[11px] text-[#D4D4D4] hover:border-[#404040]"
              >
                Comandos (⌘K)
              </button>
            )}
            {onOpenShortcuts && (
              <button
                type="button"
                aria-label="Mostrar atajos de teclado"
                onClick={onOpenShortcuts}
                className="rounded border border-[#1F1F1F] bg-[#000000] px-2 py-1 font-mono text-[11px] text-[#D4D4D4] hover:border-[#404040]"
              >
                ?
              </button>
            )}
          </div>
        </div>

        <div className="mt-3 flex gap-2 overflow-x-auto pb-1 custom-scrollbar">
          {filteredChallenges.map((c) => {
            const solved = Boolean(labState.challengeProgress[c.id]?.passed);
            const active = c.id === activeChallenge.id;
            return (
              <button
                key={c.id}
                type="button"
                onClick={() => onSelectChallenge(c.id)}
                className={`shrink-0 rounded-md border px-3 py-2 text-left transition-colors ${
                  active
                    ? 'border-[#F5F5F5] bg-[#141414]'
                    : 'border-[#1F1F1F] bg-[#000000] hover:border-[#333333]'
                }`}
              >
                <div className="flex items-center justify-between gap-3 font-mono text-[11px]">
                  <span className="text-[#A3A3A3]">#{String(c.number).padStart(2, '0')} · {c.level}</span>
                  <span className={solved ? 'text-[#10B981]' : 'text-[#737373]'}>
                    {solved ? 'APROBADO' : `${c.estimatedMinutes}m`}
                  </span>
                </div>
                <div className="mt-0.5 max-w-[210px] truncate text-xs font-medium text-[#F5F5F5]">
                  {c.title}
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {activeChallenge.mode === 'a-mano' && readingRemaining > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#F59E0B]/40 bg-[#0A0A0A] px-4 py-2.5 text-xs">
          <span className="text-[#F5F5F5]">
            Modo A Mano (Sin pistas IA): tómate{' '}
            <span className="font-mono font-semibold tabular-nums text-[#F59E0B]">
              {readingRemaining}s
            </span>{' '}
            para leer contratos y flujo de archivos antes de editar.
          </span>
          <button
            type="button"
            onClick={() => setReadingRemaining(0)}
            className="rounded border border-[#1F1F1F] bg-[#000000] px-2.5 py-1 text-xs text-[#A3A3A3] hover:text-[#F5F5F5]"
          >
            Saltar lectura
          </button>
        </div>
      )}

      {/* Mobile Responsive Panel Bar (< lg) */}
      <div className="grid grid-cols-3 gap-1.5 rounded-lg border border-[#1F1F1F] bg-[#0A0A0A] p-1.5 lg:hidden">
        {(
          [
            { id: 'left', label: 'Enunciado & AST' },
            { id: 'editor', label: 'Editor' },
            { id: 'right', label: 'Salida & Tests' },
          ] as const
        ).map((m) => (
          <button
            key={m.id}
            type="button"
            onClick={() => setMobilePanel(m.id)}
            className={`rounded py-1.5 text-xs font-medium ${
              mobilePanel === m.id
                ? 'bg-[#F5F5F5] text-[#000000]'
                : 'text-[#A3A3A3] hover:text-[#F5F5F5]'
            }`}
          >
            {m.label}
          </button>
        ))}
      </div>

      {/* 3-Panel Responsive OLED IDE */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        {/* LEFT PANEL: Theory / Brief + AST Graph + Diff/AI Helper + Commits */}
        <div className={`lg:col-span-4 ${mobilePanel === 'left' ? 'block' : 'hidden lg:block'}`}>
        <PanelErrorBoundary panelName="Enunciado y Grafo">
        <section className="flex flex-col rounded-lg border border-[#1F1F1F] bg-[#0A0A0A] lg:min-h-[640px]">
          <div className="flex flex-wrap items-center gap-1 border-b border-[#1F1F1F] p-2">
            {(
              [
                { id: 'brief', label: 'Enunciado' },
                { id: 'ast-graph', label: 'Grafo AST' },
                {
                  id: 'mode-helper',
                  label:
                    activeChallenge.mode === 'refactoring'
                      ? 'Diff Senior'
                      : activeChallenge.mode === 'agente-ia'
                        ? 'Audit IA & Tokens'
                        : 'Criterios Orales',
                },
                { id: 'commits', label: `Commits (${commits.length})` },
              ] as const
            ).map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setLeftTab(t.id)}
                className={`rounded px-2.5 py-1.5 text-xs font-medium ${
                  leftTab === t.id
                    ? 'bg-[#1F1F1F] text-[#F5F5F5]'
                    : 'text-[#A3A3A3] hover:text-[#F5F5F5]'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          <div className="flex-1 overflow-y-auto p-4 space-y-4 custom-scrollbar">
            {leftTab === 'brief' && (
              <>
                <div>
                  <div className="text-xs text-[#A3A3A3]">
                    Escenario #{activeChallenge.number} · {activeChallenge.estimatedMinutes} min ·{' '}
                    {activeChallenge.competencies.join(' / ')}
                  </div>
                  <h2 className="mt-1 text-base font-semibold text-[#F5F5F5]">
                    {activeChallenge.title}
                  </h2>
                  <p className="mt-2 text-xs leading-relaxed text-[#D4D4D4]">
                    {activeChallenge.brief}
                  </p>
                </div>

                <div>
                  <h3 className="text-xs font-semibold text-[#F5F5F5]">Criterios de Aceptación</h3>
                  <ul className="mt-2 space-y-1.5 text-xs text-[#A3A3A3]">
                    {activeChallenge.acceptanceCriteria.map((item, idx) => (
                      <li key={idx} className="flex items-start gap-2">
                        <span className="font-mono text-[#10B981]">•</span>
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="rounded-md border border-[#1F1F1F] bg-[#000000] p-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-medium text-[#F5F5F5]">
                      Cambio de Requisito (Minuto 35)
                    </span>
                    <button
                      type="button"
                      onClick={() => setShowPivot((v) => !v)}
                      className="text-xs text-[#A3A3A3] underline hover:text-[#F5F5F5]"
                    >
                      {showPivot ? 'Ocultar' : 'Simular pivote'}
                    </button>
                  </div>
                  {showPivot && (
                    <p className="mt-2 text-xs text-[#F59E0B]">{activeChallenge.pivotRequirement}</p>
                  )}
                </div>

                {activeChallenge.rubric && activeChallenge.rubric.length > 0 && (
                  <div className="rounded-md border border-[#1F1F1F] bg-[#000000] p-3">
                    <div className="text-xs font-semibold text-[#F5F5F5]">Rúbrica (100 pts)</div>
                    <div className="mt-2 space-y-1 text-[11px]">
                      {activeChallenge.rubric.map((r) => (
                        <div key={r.id} className="flex items-center justify-between gap-2 text-[#A3A3A3]">
                          <span>{r.label}</span>
                          <span className="font-mono text-[#F5F5F5]">{r.weight}%</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#1F1F1F] pt-3">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={handleCopyShareLink}
                      className="rounded border border-[#1F1F1F] bg-[#000000] px-2.5 py-1.5 text-xs text-[#A3A3A3] hover:text-[#F5F5F5]"
                    >
                      {shareCopied ? 'Enlace copiado' : 'Enlace'}
                    </button>
                    <button
                      type="button"
                      onClick={handleCopyProjectHash}
                      className="rounded border border-[#1F1F1F] bg-[#000000] px-2.5 py-1.5 text-xs text-[#A3A3A3] hover:text-[#F5F5F5]"
                    >
                      {projectHashCopied ? '#project copiado' : 'Compartir código'}
                    </button>
                    <button
                      type="button"
                      onClick={handleExportZip}
                      className="rounded border border-[#1F1F1F] bg-[#000000] px-2.5 py-1.5 text-xs text-[#F5F5F5] hover:border-[#404040]"
                    >
                      Exportar .zip
                    </button>
                  </div>
                  {challengeProgress?.bestTimeMs && (
                    <span className="font-mono text-xs tabular-nums text-[#10B981]">
                      Mejor: {challengeProgress.bestTimeMs} ms
                    </span>
                  )}
                </div>
              </>
            )}

            {leftTab === 'ast-graph' && (
              <div className="space-y-4">
                <DependencyGraphSvg
                  graph={currentAudit.graph}
                  activeFile={execState.activeFile}
                  onSelectFile={(f) => dispatch({ type: 'SELECT_FILE', file: f })}
                />
                <div className="rounded-md border border-[#1F1F1F] bg-[#000000] p-3 text-xs space-y-1.5">
                  <div className="font-semibold text-[#F5F5F5]">Líneas por archivo</div>
                  {Object.entries(currentAudit.metrics.fileLineCounts).map(([f, lines]) => (
                    <div key={f} className="flex items-center justify-between font-mono text-[11px]">
                      <span className="text-[#A3A3A3]">{f}</span>
                      <span
                        className={`tabular-nums ${
                          f.endsWith('.tsx') && lines > 130 ? 'text-[#EF4444]' : 'text-[#F5F5F5]'
                        }`}
                      >
                        {lines} líneas
                      </span>
                    </div>
                  ))}
                  <div className="border-t border-[#1F1F1F] pt-2 flex items-center justify-between font-mono text-[11px]">
                    <span className="text-[#A3A3A3]">Complejidad ciclomática máx. en vista</span>
                    <span
                      className={`tabular-nums ${
                        currentAudit.metrics.maxViewComplexity > 6
                          ? 'text-[#EF4444]'
                          : 'text-[#10B981]'
                      }`}
                    >
                      {currentAudit.metrics.maxViewComplexity} / 6
                    </span>
                  </div>
                </div>
              </div>
            )}

            {leftTab === 'mode-helper' && (
              <div className="space-y-4">
                {activeChallenge.mode === 'a-mano' && (
                  <div className="space-y-3">
                    <div className="rounded-md border border-[#1F1F1F] bg-[#000000] p-3 text-xs text-[#A3A3A3]">
                      En modo <strong className="text-[#F5F5F5]">A Mano</strong> las pistas están deshabilitadas. Prepara estas 2 preguntas de defensa oral para justificar tu código:
                    </div>
                    {activeChallenge.oralQuestions.map((q) => (
                      <div key={q.id} className="rounded-md border border-[#1F1F1F] bg-[#000000] p-3">
                        <div className="text-xs font-medium text-[#F5F5F5]">{q.question}</div>
                        <ul className="mt-2 space-y-1 text-[11px] text-[#A3A3A3]">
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
                    <div className="text-xs font-semibold text-[#F5F5F5]">
                      Comparador Diff Comentado (Senior)
                    </div>
                    {activeChallenge.seniorDiffs.map((diff) => (
                      <div key={diff.id} className="rounded-md border border-[#1F1F1F] bg-[#000000] p-3 space-y-2">
                        <div className="font-mono text-[11px] text-[#A3A3A3]">{diff.file}</div>
                        <div className="text-xs font-medium text-[#F5F5F5]">{diff.title}</div>
                        <pre className="overflow-x-auto rounded border border-[#1F1F1F] bg-[#0A0A0A] p-2 font-mono text-[11px] text-[#FCA5A5]">
                          - {diff.beforeSnippet}
                        </pre>
                        <pre className="overflow-x-auto rounded border border-[#1F1F1F] bg-[#0A0A0A] p-2 font-mono text-[11px] text-[#6EE7B7]">
                          + {diff.afterSnippet}
                        </pre>
                        <p className="text-[11px] text-[#A3A3A3]">{diff.rationale}</p>
                      </div>
                    ))}
                  </div>
                )}

                {activeChallenge.mode === 'agente-ia' && (
                  <div className="space-y-4">
                    <div className="rounded-md border border-[#1F1F1F] bg-[#000000] p-3 space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-semibold text-[#F5F5F5]">
                          Pistas de Code Review (Bugs del PR)
                        </span>
                        {activeChallenge.aiBugHints &&
                          revealedHintsCount < activeChallenge.aiBugHints.length && (
                            <button
                              type="button"
                              onClick={() => setRevealedHintsCount((c) => c + 1)}
                              className="text-xs text-[#F59E0B] underline"
                            >
                              Revelar siguiente ({revealedHintsCount}/{activeChallenge.aiBugHints.length})
                            </button>
                          )}
                      </div>
                      <ul className="space-y-1.5 text-xs text-[#D4D4D4]">
                        {(activeChallenge.aiBugHints || [])
                          .slice(0, revealedHintsCount)
                          .map((hint, idx) => (
                            <li key={idx} className="rounded border border-[#1F1F1F] bg-[#0A0A0A] p-2">
                              {hint}
                            </li>
                          ))}
                      </ul>
                    </div>

                    {activeChallenge.aiTokenBudget && tokenStats && (
                      <div className="rounded-md border border-[#1F1F1F] bg-[#000000] p-3 space-y-2">
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-semibold text-[#F5F5F5]">
                            Simulador de Contexto IA (Tokens)
                          </span>
                          <span
                            className={`font-mono tabular-nums ${
                              tokenStats.overBudget ? 'text-[#EF4444]' : 'text-[#10B981]'
                            }`}
                          >
                            {tokenStats.total} / {tokenStats.max} tok
                          </span>
                        </div>
                        <p className="text-[11px] text-[#A3A3A3]">
                          Selecciona archivos esenciales sin pasarte del presupuesto para reparar los bugs.
                        </p>
                        <div className="space-y-1.5">
                          {activeChallenge.aiTokenBudget.files.map((item) => (
                            <label
                              key={item.file}
                              className="flex cursor-pointer items-start justify-between gap-2 rounded border border-[#1F1F1F] bg-[#0A0A0A] p-2 text-xs"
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
                                <span className="font-mono text-[#F5F5F5]">{item.file}</span>
                              </span>
                              <span className="font-mono text-[11px] tabular-nums text-[#A3A3A3]">
                                {item.tokens} tok
                              </span>
                            </label>
                          ))}
                        </div>
                        <div className="text-[11px] text-[#A3A3A3]">
                          Señal crítica: {tokenStats.essentialsPicked}/{tokenStats.totalEssentials} archivos esenciales incluidos.
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            {leftTab === 'commits' && (
              <div className="space-y-3">
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    const msg = commitMessage.trim() || `Snapshot manual (${new Date().toLocaleTimeString()})`;
                    onCommitSnapshot(msg);
                    setCommitMessage('');
                  }}
                  className="flex gap-2"
                >
                  <input
                    aria-label="Mensaje de commit"
                    value={commitMessage}
                    onChange={(e) => setCommitMessage(e.target.value)}
                    placeholder="Mensaje de snapshot (Ctrl+S)..."
                    className="flex-1 rounded border border-[#1F1F1F] bg-[#000000] px-2.5 py-1.5 text-xs text-[#F5F5F5]"
                  />
                  <button
                    type="submit"
                    className="rounded bg-[#F5F5F5] px-3 py-1.5 text-xs font-medium text-[#000000]"
                  >
                    Commit
                  </button>
                </form>

                {commits.length === 0 ? (
                  <div className="rounded-md border border-[#1F1F1F] bg-[#000000] p-3 text-xs text-[#A3A3A3]">
                    Sin snapshots todavía. Pulsa Ctrl+S o el botón Commit para guardar hitos recuperables.
                  </div>
                ) : (
                  <div className="space-y-2">
                    {commits.map((cm) => (
                      <div
                        key={cm.id}
                        className="flex items-center justify-between gap-2 rounded-md border border-[#1F1F1F] bg-[#000000] p-2.5 text-xs"
                      >
                        <div className="min-w-0">
                          <div className="truncate font-medium text-[#F5F5F5]">{cm.message}</div>
                          <div className="font-mono text-[11px] text-[#737373]">
                            {new Date(cm.createdAt).toLocaleTimeString()} ·{' '}
                            {cm.passed ? 'Aprobado' : 'Borrador'}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => onRestoreSnapshot(cm.files)}
                          className="shrink-0 rounded border border-[#1F1F1F] bg-[#0A0A0A] px-2.5 py-1 text-[11px] text-[#F5F5F5] hover:border-[#404040]"
                        >
                          Restaurar
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        </section>
        </PanelErrorBoundary>
        </div>

        {/* CENTER PANEL: Multi-File Editor + Toolbar */}
        <div className={`lg:col-span-4 ${mobilePanel === 'editor' ? 'block' : 'hidden lg:block'}`}>
        <PanelErrorBoundary panelName="Editor Multi-Archivo">
        <section className="flex flex-col rounded-lg border border-[#1F1F1F] bg-[#0A0A0A] lg:min-h-[640px]">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#1F1F1F] p-2">
            <div className="flex flex-wrap gap-1">
              {fileList.map((filePath) => {
                const isSelected = filePath === execState.activeFile;
                const hasAstIssue = currentAudit.blockers.some((b) => b.file === filePath);
                return (
                  <button
                    key={filePath}
                    type="button"
                    onClick={() => dispatch({ type: 'SELECT_FILE', file: filePath })}
                    className={`rounded px-2.5 py-1 font-mono text-[11px] transition-colors ${
                      isSelected
                        ? 'bg-[#F5F5F5] font-semibold text-[#000000]'
                        : hasAstIssue
                          ? 'border border-[#EF4444]/60 bg-[#000000] text-[#FCA5A5]'
                          : 'border border-[#1F1F1F] bg-[#000000] text-[#A3A3A3] hover:text-[#F5F5F5]'
                    }`}
                  >
                    {filePath}
                  </button>
                );
              })}
            </div>
            <div className="flex items-center gap-1">
              <button
                type="button"
                aria-label="Deshacer (Ctrl+Z)"
                disabled={!canUndo}
                onClick={handleUndo}
                className="rounded border border-[#1F1F1F] bg-[#000000] px-2 py-1 font-mono text-[11px] text-[#A3A3A3] hover:text-[#F5F5F5] disabled:opacity-40"
              >
                ↶
              </button>
              <button
                type="button"
                aria-label="Rehacer (Ctrl+Shift+Z)"
                disabled={!canRedo}
                onClick={handleRedo}
                className="rounded border border-[#1F1F1F] bg-[#000000] px-2 py-1 font-mono text-[11px] text-[#A3A3A3] hover:text-[#F5F5F5] disabled:opacity-40"
              >
                ↷
              </button>
            </div>
          </div>

          <div className="flex flex-1 overflow-hidden bg-[#000000]">
            <div
              aria-hidden="true"
              className="select-none border-r border-[#1F1F1F] bg-[#050505] px-2.5 py-3 text-right font-mono text-[11px] leading-[1.6] text-[#525252] tabular-nums"
            >
              {Array.from({ length: Math.min(Math.max(lineCount, 20), 400) }).map((_, i) => (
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
              className="min-h-[430px] w-full flex-1 resize-none bg-[#000000] p-3 font-mono text-xs leading-[1.6] text-[#F5F5F5] focus:outline-none"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#1F1F1F] p-2.5">
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={onResetStarter}
                className="rounded border border-[#1F1F1F] bg-[#000000] px-2.5 py-1.5 text-xs text-[#A3A3A3] hover:text-[#F5F5F5]"
              >
                Reiniciar
              </button>
              <button
                type="button"
                onClick={onLoadReferenceSolution}
                className="rounded border border-amber-800/40 bg-amber-950/30 px-3 py-1.5 text-xs font-medium text-amber-300 hover:bg-amber-900/40 transition-colors"
                title="Carga la solución de referencia probada y ejecuta los tests inmediatamente"
              >
                💡 Cargar Solución Probada
              </button>
              <button
                type="button"
                onClick={() => onCommitSnapshot(`Snapshot ${execState.activeFile}`)}
                className="rounded border border-[#1F1F1F] bg-[#000000] px-2.5 py-1.5 text-xs text-[#F5F5F5] hover:border-[#404040]"
              >
                Guardar (Ctrl+S)
              </button>
            </div>

            <button
              type="button"
              data-testid="run-audit-btn"
              disabled={isBusy}
              onClick={onRunAndAudit}
              className="rounded-md bg-[#10B981] px-4 py-1.5 text-xs font-semibold text-[#000000] hover:opacity-90 disabled:opacity-50"
            >
              {isBusy ? 'Ejecutando...' : 'Ejecutar & Auditar (Ctrl+Enter)'}
            </button>
          </div>
        </section>
        </PanelErrorBoundary>
        </div>

        {/* RIGHT PANEL: Sandboxed Preview + Tests + Console + AST + Network Simulator */}
        <div className={`lg:col-span-4 ${mobilePanel === 'right' ? 'block' : 'hidden lg:block'}`}>
        <PanelErrorBoundary panelName="Sandbox y Consola">
        <section className="flex flex-col rounded-lg border border-[#1F1F1F] bg-[#0A0A0A] lg:min-h-[640px]">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#1F1F1F] p-2">
            <div className="flex items-center gap-1">
              {(
                [
                  { id: 'preview', label: 'Preview' },
                  {
                    id: 'tests',
                    label: `Tests (${testResults.filter((t) => t.passed).length}/${testResults.length})`,
                  },
                  { id: 'console', label: `Consola (${logs.length})` },
                  {
                    id: 'ast',
                    label: `AST (${currentAudit.blockers.length})`,
                  },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setRightTab(tab.id)}
                  className={`rounded px-2.5 py-1.5 text-xs font-medium ${
                    rightTab === tab.id
                      ? 'bg-[#1F1F1F] text-[#F5F5F5]'
                      : 'text-[#A3A3A3] hover:text-[#F5F5F5]'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <label className="flex items-center gap-1.5 text-[11px] text-[#A3A3A3]">
              <span>Red:</span>
              <select
                aria-label="Simulador de red"
                value={networkMode}
                onChange={(e) => onNetworkModeChange(e.target.value as NetworkSimulationMode)}
                className="rounded border border-[#1F1F1F] bg-[#000000] px-2 py-1 text-[11px] text-[#F5F5F5]"
              >
                <option value="fast">Fast (10ms)</option>
                <option value="slow3g">3G Lento</option>
                <option value="offline">Offline</option>
                <option value="error500">HTTP 500</option>
              </select>
            </label>
          </div>

          {/* Telemetry FSM & Perf Status Strip */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#1F1F1F] bg-[#050505] px-3 py-2 text-xs">
            <span data-testid="lab-fsm-status" className={`font-medium ${statusInfo.colorClass}`}>
              {statusInfo.label}
            </span>
            <span className="font-mono text-[11px] tabular-nums text-[#A3A3A3]">
              {telemetry
                ? `Comp: ${telemetry.compileMs}ms · Test: ${telemetry.testMs}ms · LongTasks: ${perfSnapshot.longTaskCount}`
                : `LongTasks: ${perfSnapshot.longTaskCount}${perfSnapshot.heapUsedMb !== null ? ` · Heap ${perfSnapshot.heapUsedMb}MB` : ''}${offlineReady ? ' · Offline OK' : ''}`}
            </span>
          </div>

          {execState.status === 'timeout_error' && (
            <div
              role="alert"
              data-testid="lab-error-banner"
              className="border-b border-[#EF4444]/40 bg-[#1A0808] px-3 py-2 text-xs text-[#FCA5A5]"
            >
              {execState.errorMessage}
            </div>
          )}

          {execState.status === 'passed' && (
            <div
              data-testid="lab-passed-banner"
              className="border-b border-[#10B981]/40 bg-[#061811] px-3 py-2 text-xs text-[#6EE7B7]"
            >
              Todos los tests ({execState.tests.length}) y auditoría AST aprobados ({execState.score}/100 pts).
            </div>
          )}

          <div className="relative flex-1 overflow-y-auto bg-[#000000] p-3 custom-scrollbar">
            {/* Keep iframe container mounted consistently so sandbox state persists across tab switches */}
            <div
              ref={iframeContainerRef}
              className={
                rightTab === 'preview'
                  ? 'h-[440px] w-full overflow-hidden rounded border border-[#1F1F1F] bg-[#000000]'
                  : 'hidden'
              }
            />

            {rightTab === 'preview' && execState.status === 'idle' && (
              <div className="mt-3 text-xs text-[#A3A3A3]">
                Pulsa <strong className="text-[#F5F5F5]">Ejecutar & Auditar (Ctrl+Enter)</strong> para compilar en Web Worker y montar la vista aislada.
              </div>
            )}

            {rightTab === 'tests' && (
              <div className="space-y-3">
                {/* Prominent Action Bar in Tests Panel */}
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#1F1F1F] bg-[#0A0A0A] p-3">
                  <div>
                    <div className="text-xs font-semibold text-[#F5F5F5]">
                      Pruebas ({activeChallenge.testFile})
                    </div>
                    <div className="text-[11px] text-[#A3A3A3]">
                      Ejecución real con auditoría de tipos y arquitectura.
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={onLoadReferenceSolution}
                      className="rounded border border-amber-800/40 bg-amber-950/40 px-3 py-1.5 text-xs font-medium text-amber-300 hover:bg-amber-900/40 transition-colors"
                      title="Carga la solución probada y ejecuta los tests automáticamente"
                    >
                      💡 Cargar Solución Probada
                    </button>
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={onRunAndAudit}
                      className="rounded bg-[#F5F5F5] px-3.5 py-1.5 text-xs font-semibold text-[#000000] hover:bg-white disabled:opacity-50 transition-colors"
                    >
                      {isBusy ? 'Ejecutando...' : '▶ Ejecutar Tests'}
                    </button>
                  </div>
                </div>

                {/* Sencilla Explicación de la Solución (cuando pasa o se carga solución) */}
                {execState.status === 'passed' && (
                  <div className="rounded-lg border border-[#10B981]/40 bg-[#061811] p-3.5 text-xs space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-[#6EE7B7]">
                        ✓ Explicación Sencilla de la Solución
                      </span>
                      <span className="font-mono text-[10px] text-[#10B981]">100% FUNCIONANDO</span>
                    </div>
                    <p className="text-[#D4D4D4] leading-relaxed">
                      {activeChallenge.summary || activeChallenge.brief}
                    </p>
                    <div className="pt-1">
                      <span className="font-medium text-[#A3A3A3] text-[11px]">Criterios Clave Cumplidos:</span>
                      <ul className="mt-1 space-y-1 text-[11px] text-[#D4D4D4]">
                        {activeChallenge.acceptanceCriteria.map((crit, idx) => (
                          <li key={idx} className="flex items-center gap-1.5">
                            <span className="text-[#10B981]">✓</span>
                            <span>{crit}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  </div>
                )}

                {execState.status !== 'passed' && testResults.some((t) => !t.passed) && (
                  <div className="rounded-lg border border-[#1F1F1F] bg-[#0A0A0A] p-3 text-xs flex flex-wrap items-center justify-between gap-3">
                    <span className="text-[#A3A3A3]">
                      ¿Te has atascado en este reto? Puedes cargar la solución probada para estudiarla y ver los tests pasando.
                    </span>
                    <button
                      type="button"
                      onClick={onLoadReferenceSolution}
                      className="whitespace-nowrap font-medium text-amber-400 hover:text-amber-300 underline"
                    >
                      Cargar solución funcionando →
                    </button>
                  </div>
                )}

                {testResults.length === 0 ? (
                  <div className="text-xs text-[#A3A3A3]">
                    Pulsa <strong className="text-[#F5F5F5]">▶ Ejecutar Tests</strong> o <strong className="text-amber-300">💡 Cargar Solución Probada</strong> para ver resultados.
                  </div>
                ) : (
                  testResults.map((tc) => (
                    <div
                      key={tc.id}
                      className={`rounded border p-2.5 text-xs ${
                        tc.passed
                          ? 'border-[#10B981]/40 bg-[#0A0A0A]'
                          : 'border-[#EF4444]/50 bg-[#0A0A0A]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className={tc.passed ? 'text-[#10B981]' : 'text-[#EF4444]'}>
                          {tc.passed ? 'PASS' : 'FAIL'} · {tc.name}
                        </span>
                        <span className="font-mono text-[11px] tabular-nums text-[#737373]">
                          {tc.durationMs}ms
                        </span>
                      </div>
                      {tc.error && (
                        <pre className="mt-1.5 overflow-x-auto font-mono text-[11px] text-[#FCA5A5]">
                          {tc.error}
                        </pre>
                      )}
                    </div>
                  ))
                )}
              </div>
            )}

            {rightTab === 'console' && (
              <div className="space-y-3">
                {telemetry && Object.keys(telemetry.renderCounts).length > 0 && (
                  <div className="rounded border border-[#1F1F1F] bg-[#0A0A0A] p-2.5">
                    <div className="mb-1.5 text-xs font-semibold text-[#F5F5F5]">
                      Conteo de Re-renders por Componente
                    </div>
                    <div className="space-y-1 font-mono text-[11px]">
                      {Object.entries(telemetry.renderCounts).map(([comp, count]) => (
                        <div key={comp} className="flex justify-between">
                          <span className="text-[#A3A3A3]">{comp}</span>
                          <span className="tabular-nums text-[#F5F5F5]">{count} render(s)</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {logs.length === 0 ? (
                  <div className="text-xs text-[#A3A3A3]">Sin salidas de consola en esta ejecución.</div>
                ) : (
                  <div className="space-y-1 font-mono text-[11px]">
                    {logs.map((entry) => (
                      <div
                        key={entry.id}
                        className={`rounded border border-[#1F1F1F] bg-[#0A0A0A] px-2.5 py-1.5 ${
                          entry.level === 'error'
                            ? 'text-[#FCA5A5]'
                            : entry.level === 'warn'
                              ? 'text-[#FCD34D]'
                              : 'text-[#E5E5E5]'
                        }`}
                      >
                        [{entry.level}] {entry.text}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {rightTab === 'ast' && (
              <div className="space-y-3">
                {diagnostics.length > 0 && (
                  <div className="space-y-1.5">
                    <div className="text-xs font-semibold text-[#EF4444]">
                      Diagnósticos del Compilador TypeScript
                    </div>
                    {diagnostics.map((d, i) => (
                      <button
                        key={i}
                        type="button"
                        onClick={() => dispatch({ type: 'SELECT_FILE', file: d.file })}
                        className="w-full rounded border border-[#EF4444]/40 bg-[#0A0A0A] p-2 text-left font-mono text-[11px] text-[#FCA5A5] hover:border-[#EF4444]"
                      >
                        TS{d.code} · {d.file}:{d.line}:{d.column} — {d.message}
                      </button>
                    ))}
                  </div>
                )}

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-[#F5F5F5]">Auditoría AST Real</span>
                    <span className={currentAudit.passed ? 'text-[#10B981]' : 'text-[#EF4444]'}>
                      {currentAudit.passed
                        ? 'Arquitectura Limpia'
                        : `${currentAudit.blockers.length} bloqueo(s)`}
                    </span>
                  </div>
                  {currentAudit.blockers.length === 0 ? (
                    <div className="rounded border border-[#10B981]/40 bg-[#0A0A0A] p-3 text-xs text-[#6EE7B7]">
                      Cero `any`, cero `@ts-ignore`, fronteras de `domain/` limpias, vistas &le; 130 líneas y grafo sin ciclos.
                    </div>
                  ) : (
                    currentAudit.blockers.map((finding, idx) => (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => dispatch({ type: 'SELECT_FILE', file: finding.file })}
                        className="w-full rounded border border-[#F59E0B]/50 bg-[#0A0A0A] p-2.5 text-left hover:border-[#F59E0B]"
                      >
                        <div className="font-mono text-[11px] text-[#F59E0B]">
                          [{finding.rule}] {finding.file}:{finding.line}:{finding.column}
                        </div>
                        <div className="mt-1 text-xs text-[#F5F5F5]">{finding.message}</div>
                      </button>
                    ))
                  )}
                </div>
              </div>
            )}
          </div>
        </section>
        </PanelErrorBoundary>
        </div>
      </div>
    </div>
  );
};
