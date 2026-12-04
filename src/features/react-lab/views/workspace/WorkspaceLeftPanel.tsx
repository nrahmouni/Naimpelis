import React, { memo, useMemo, useState } from 'react';
import type { ChallengeProgressRecord } from '../../../../shared/reactLabMerge';
import { DependencyGraphSvg } from '../../components/DependencyGraphSvg';
import { PanelErrorBoundary } from '../../components/PanelErrorBoundary';
import { AcademyButton, AcademyCard } from '../../components/ui';
import type { AstAuditReport, ChallengeScenario } from '../../types';
import type { LeftPanelTab } from './workspaceShared';

interface WorkspaceLeftPanelProps {
  activeChallenge: ChallengeScenario;
  activeFile: string;
  currentAudit: AstAuditReport;
  challengeProgress: ChallengeProgressRecord | undefined;
  leftTab: LeftPanelTab;
  onChangeLeftTab: (tab: LeftPanelTab) => void;
  onCollapse: () => void;
  onSelectFile: (file: string) => void;
  onCommitSnapshot: (message: string) => void;
  onRestoreSnapshot: (files: Record<string, string>) => void;
  shareCopied: boolean;
  projectHashCopied: boolean;
  onCopyShareLink: () => void;
  onCopyProjectHash: () => void;
  onExportZip: () => void;
}

export const WorkspaceLeftPanel: React.FC<WorkspaceLeftPanelProps> = memo(
  ({
    activeChallenge,
    activeFile,
    currentAudit,
    challengeProgress,
    leftTab,
    onChangeLeftTab,
    onCollapse,
    onSelectFile,
    onCommitSnapshot,
    onRestoreSnapshot,
    shareCopied,
    projectHashCopied,
    onCopyShareLink,
    onCopyProjectHash,
    onExportZip,
  }) => {
    const [showPivot, setShowPivot] = useState<boolean>(false);
    const [commitMessage, setCommitMessage] = useState<string>('');
    const [revealedHintsCount, setRevealedHintsCount] = useState<number>(1);
    const [selectedPromptFiles, setSelectedPromptFiles] = useState<Record<string, boolean>>(() => {
      const defaults: Record<string, boolean> = {};
      for (const f of activeChallenge.aiTokenBudget?.files || []) {
        defaults[f.file] = f.essential;
      }
      return defaults;
    });

    const commits = challengeProgress?.commits || [];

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

    const leftTabs = useMemo(
      () =>
        [
          { id: 'brief', label: 'Enunciado' },
          { id: 'feedback', label: 'Guía y Diff' },
          { id: 'ast-graph', label: 'Grafo AST' },
          { id: 'commits', label: `Commits (${commits.length})` },
        ] as const,
      [commits.length]
    );

    return (
      <PanelErrorBoundary panelName="Instrucciones y Documentación">
        <AcademyCard className="flex flex-col lg:h-[640px]">
          <div className="rl-border-b flex flex-wrap items-center justify-between gap-1 p-2">
            <div className="flex flex-wrap items-center gap-1" role="tablist" aria-label="Panel izquierdo del reto">
              {leftTabs.map((t) => {
                const active = leftTab === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => onChangeLeftTab(t.id)}
                    className={`rounded-md px-2.5 py-1.5 text-xs font-medium ${
                      active ? 'rl-tab-btn-active' : 'rl-tab-btn'
                    }`}
                  >
                    {t.label}
                  </button>
                );
              })}
            </div>
            <button
              type="button"
              onClick={onCollapse}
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
                    Criterios de aceptación
                  </h3>
                  <ul className="space-y-1.5 text-xs rl-text-secondary">
                    {activeChallenge.acceptanceCriteria.map((item, idx) => (
                      <li key={idx} className="flex items-start gap-2">
                        <span style={{ color: 'var(--rl-success-text)' }}>•</span>
                        <span>{item}</span>
                      </li>
                    ))}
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

                <div className="rl-border-t flex flex-wrap items-center justify-between gap-2 pt-3">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <AcademyButton variant="ghost" size="sm" onClick={onCopyShareLink}>
                      {shareCopied ? 'Copiado' : 'Enlace'}
                    </AcademyButton>
                    <AcademyButton variant="ghost" size="sm" onClick={onCopyProjectHash}>
                      {projectHashCopied ? 'Código copiado' : 'Compartir código'}
                    </AcademyButton>
                    <AcademyButton variant="secondary" size="sm" onClick={onExportZip}>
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
                    <div className="rl-surface-elevated rounded-xl p-3 text-xs rl-text-secondary">
                      Modo <strong className="rl-text-primary">A Mano</strong>: sin pistas automáticas. Prepara estas preguntas de defensa oral:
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
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-semibold rl-text-primary">
                          Pistas de Code Review
                        </span>
                        {activeChallenge.aiBugHints &&
                          revealedHintsCount < activeChallenge.aiBugHints.length && (
                            <button
                              type="button"
                              onClick={() => setRevealedHintsCount((c) => c + 1)}
                              className="text-xs underline"
                              style={{ color: 'var(--rl-warning-text)' }}
                            >
                              Revelar pista ({revealedHintsCount}/{activeChallenge.aiBugHints.length})
                            </button>
                          )}
                      </div>
                      <ul className="space-y-1.5 text-xs rl-text-secondary">
                        {(activeChallenge.aiBugHints || [])
                          .slice(0, revealedHintsCount)
                          .map((hint, idx) => (
                            <li key={idx} className="rl-card rounded-lg p-2">
                              {hint}
                            </li>
                          ))}
                      </ul>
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
                  activeFile={activeFile}
                  onSelectFile={onSelectFile}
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
    );
  }
);
WorkspaceLeftPanel.displayName = 'WorkspaceLeftPanel';
