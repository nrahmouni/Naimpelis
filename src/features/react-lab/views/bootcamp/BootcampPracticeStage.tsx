import React, { memo, useEffect, useMemo, useState } from 'react';
import type {
  BootcampActivityRecord,
  BootcampSessionRecord,
} from '../../../../shared/reactLabMerge';
import { ArchitectureDiagramStudio } from '../../components/ArchitectureDiagramStudio';
import { FloatingYouTubeHelper } from '../../components/FloatingYouTubeHelper';
import { AcademyButton, AcademyCard } from '../../components/ui';
import { VsCodeIdeWorkspace } from '../../components/VsCodeIdeWorkspace';
import { ANGULAR_REACT_6_DAYS_CURRICULUM } from '../../data/angularBridgeCurriculum';
import type { BootcampActivitySpec } from '../../data/bootcampCurriculum';
import type { CompilerDiagnostic, ConsoleLogEntry, TestCaseResult } from '../../types';
import { AngularSafetyNetModal } from './AngularReactBridge';
import { BootcampMiniGame } from './BootcampMiniGame';
import { EvaluationResultBox, type BootcampStageId } from './bootcampShared';

interface BootcampPracticeStageProps {
  practiceActivities: BootcampActivitySpec[];
  sessionRecord: BootcampSessionRecord;
  activeActivity: BootcampActivitySpec;
  currentActivityState: BootcampActivityRecord | undefined;
  strictNoSpoilerActive: boolean;
  hintsShown: number;
  localError: string | null;
  codeFiles: Record<string, string>;
  activeCodeFile: string;
  runningSandbox: boolean;
  sandboxResult: {
    passed: boolean;
    tests: TestCaseResult[];
    logs: ConsoleLogEntry[];
    diagnostics: CompilerDiagnostic[];
    errorMessage?: string;
  } | null;
  miniGameCompleted: boolean;
  writtenAnswer: string;
  quizAnswers: Record<string, string>;
  sandboxHostRef: React.RefObject<HTMLDivElement | null>;
  onSelectActivity: (activityId: string) => void;
  onRevealNextHint: () => void;
  onSelectCodeFile: (filename: string) => void;
  onUpdateCodeFile: (filename: string, content: string) => void;
  onResetStarterCode: () => void;
  onLoadReferenceAndRun: (refFiles: Record<string, string>) => void;
  onRunCoding: () => void;
  onCompleteMiniGame: (passed: boolean) => void;
  onSetWrittenAnswer: (val: string) => void;
  onSubmitWritten: () => void;
  onSelectQuizOption: (questionId: string, optionId: string) => void;
  onSubmitQuiz: () => void;
  onSwitchStage: (stage: BootcampStageId) => void;
}

export const BootcampPracticeStage: React.FC<BootcampPracticeStageProps> = memo(
  ({
    practiceActivities,
    sessionRecord,
    activeActivity,
    currentActivityState,
    strictNoSpoilerActive,
    hintsShown,
    localError,
    codeFiles,
    activeCodeFile,
    runningSandbox,
    sandboxResult,
    miniGameCompleted,
    writtenAnswer,
    quizAnswers,
    sandboxHostRef,
    onSelectActivity,
    onRevealNextHint,
    onSelectCodeFile,
    onUpdateCodeFile,
    onResetStarterCode,
    onLoadReferenceAndRun,
    onRunCoding,
    onCompleteMiniGame,
    onSetWrittenAnswer,
    onSubmitWritten,
    onSelectQuizOption,
    onSubmitQuiz,
    onSwitchStage,
  }) => {
    const [practiceToolTab, setPracticeToolTab] = useState<'ide' | 'minigame' | 'diagram'>('ide');
    const [mobileFocusPane, setMobileFocusPane] = useState<'prompt' | 'code' | 'results'>('code');
    const [showAngularSafetyNetModal, setShowAngularSafetyNetModal] = useState(false);

    const dayBridge = useMemo(
      () =>
        ANGULAR_REACT_6_DAYS_CURRICULUM.find((d) => d.day === activeActivity.day) ||
        ANGULAR_REACT_6_DAYS_CURRICULUM[0]!,
      [activeActivity.day]
    );

    const wordCount = writtenAnswer.trim() ? writtenAnswer.trim().split(/\s+/).length : 0;

    const testOutput = useMemo(() => {
      if (!sandboxResult) return null;
      const realTests = sandboxResult.tests.map((t) => ({
        name: t.name,
        passed: t.passed,
        message: t.error,
      }));
      if (realTests.length === 0 && sandboxResult.errorMessage) {
        return {
          passed: false,
          count: 1,
          passedCount: 0,
          failedCount: 1,
          tests: [
            {
              name: 'Ejecución & Compilación TypeScript / AST',
              passed: false,
              message: sandboxResult.errorMessage,
            },
          ],
        };
      }
      const passedCount = realTests.filter((t) => t.passed).length;
      return {
        passed: sandboxResult.passed && realTests.every((t) => t.passed),
        count: realTests.length,
        passedCount,
        failedCount: realTests.length - passedCount,
        tests: realTests,
      };
    }, [sandboxResult]);

    // When test results arrive on mobile, switch cleanly to the results summary if failing, or keep feedback clear
    useEffect(() => {
      if (sandboxResult) {
        setMobileFocusPane('results');
      }
    }, [sandboxResult]);

    const handleRunAndShowResults = () => {
      onRunCoding();
    };

    return (
      <div className="space-y-4">
        {/* Clean Toolbar: Tool Mode + Tier Selector + Helpers */}
        <AcademyCard className="p-3.5 sm:p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
              <button
                type="button"
                onClick={() => setPracticeToolTab('ide')}
                className={`px-3.5 py-1.5 rounded-lg border text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                  practiceToolTab === 'ide' ? 'rl-tab-btn-active' : 'rl-tab-btn'
                }`}
              >
                IDE Sandbox ({practiceActivities.length} niveles)
              </button>

              <button
                type="button"
                onClick={() => setPracticeToolTab('minigame')}
                className={`px-3.5 py-1.5 rounded-lg border text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                  practiceToolTab === 'minigame' ? 'rl-tab-btn-active' : 'rl-tab-btn'
                }`}
              >
                Mini-Juego {miniGameCompleted ? '✓' : ''}
              </button>

              <button
                type="button"
                onClick={() => setPracticeToolTab('diagram')}
                className={`px-3.5 py-1.5 rounded-lg border text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                  practiceToolTab === 'diagram' ? 'rl-tab-btn-active' : 'rl-tab-btn'
                }`}
              >
                Diagram Studio
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <AcademyButton
                variant="secondary"
                size="sm"
                onClick={() => setShowAngularSafetyNetModal(true)}
              >
                Traductor Angular ➔ React
              </AcademyButton>
              <FloatingYouTubeHelper
                day={activeActivity.day}
                topicKeyword={activeActivity.title
                  .replace(/^(Calentamiento|Producción|Optimización)\s*\(Nivel\s*\d+\)\s*·\s*/i, '')
                  .replace(/^Nivel\s*\d+\s*:\s*/i, '')}
              />
            </div>
          </div>

          {practiceToolTab === 'ide' && (
            <div className="rl-border-t pt-3 flex items-center gap-2 overflow-x-auto no-scrollbar">
              {practiceActivities.map((act, idx) => {
                const rec = sessionRecord.activities?.[act.id];
                const isActive = act.id === activeActivity.id;
                const tierLabel =
                  idx === 0 ? 'Nivel 1 · Calentamiento' : idx === 1 ? 'Nivel 2 · Producción' : 'Nivel 3 · Optimización';
                return (
                  <button
                    key={act.id}
                    type="button"
                    onClick={() => {
                      onSelectActivity(act.id);
                      setMobileFocusPane('prompt');
                    }}
                    className={`rounded-lg border px-3 py-1.5 text-left text-xs font-semibold whitespace-nowrap shrink-0 flex items-center gap-2 transition-colors ${
                      isActive ? 'rl-pill-btn-active' : 'rl-pill-btn'
                    }`}
                  >
                    <span>{tierLabel}</span>
                    {typeof rec?.score === 'number' && (
                      <span className="font-mono text-[11px] opacity-85 tabular-nums">
                        {rec.score}/100
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          )}
        </AcademyCard>

        {/* IDE Workspace & Tiered Exercise */}
        {practiceToolTab === 'ide' && (
          <div className="space-y-4">
            {/* Mobile Exclusive Sub-Tabs so code editor owns 100% viewport */}
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar lg:hidden">
              <button
                type="button"
                onClick={() => setMobileFocusPane('prompt')}
                className={`flex-1 rounded-lg border px-3 py-2 text-xs font-semibold whitespace-nowrap ${
                  mobileFocusPane === 'prompt' ? 'rl-tab-btn-active' : 'rl-pill-btn'
                }`}
              >
                Enunciado
              </button>
              <button
                type="button"
                onClick={() => setMobileFocusPane('code')}
                className={`flex-1 rounded-lg border px-3 py-2 text-xs font-semibold whitespace-nowrap ${
                  mobileFocusPane === 'code' ? 'rl-tab-btn-active' : 'rl-pill-btn'
                }`}
              >
                Código IDE
              </button>
              <button
                type="button"
                onClick={() => setMobileFocusPane('results')}
                className={`flex-1 rounded-lg border px-3 py-2 text-xs font-semibold whitespace-nowrap ${
                  mobileFocusPane === 'results' ? 'rl-tab-btn-active' : 'rl-pill-btn'
                }`}
              >
                Tests{' '}
                {testOutput ? `(${testOutput.passedCount}/${testOutput.count})` : ''}
              </button>
            </div>

            {/* Exercise Prompt Card (Always visible on lg+, toggled on mobile) */}
            <div className={mobileFocusPane === 'prompt' ? 'block' : 'hidden lg:block'}>
              <AcademyCard className="p-5 space-y-3">
                <div className="rl-border-b flex flex-wrap items-start justify-between gap-3 pb-3">
                  <div className="min-w-0">
                    <div className="text-xs font-mono rl-text-secondary">
                      {activeActivity.competencyTag} · {activeActivity.estimatedMinutes} min
                    </div>
                    <h2 className="text-base font-bold rl-text-primary mt-0.5">
                      {activeActivity.title}
                    </h2>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {!strictNoSpoilerActive && activeActivity.hints.length > 0 && (
                      <AcademyButton variant="secondary" size="sm" onClick={onRevealNextHint}>
                        Ver pista ({hintsShown}/{activeActivity.hints.length})
                      </AcademyButton>
                    )}
                    <AcademyButton
                      variant="primary"
                      size="sm"
                      className="lg:hidden"
                      onClick={() => setMobileFocusPane('code')}
                    >
                      Ir al editor →
                    </AcademyButton>
                  </div>
                </div>

                <p className="text-xs rl-text-primary leading-relaxed whitespace-pre-line">
                  {activeActivity.prompt}
                </p>

                {/* Acceptance Criteria Checklist */}
                {activeActivity.instructions && activeActivity.instructions.length > 0 && (
                  <div className="space-y-1.5 pt-2">
                    <span className="text-[11px] font-semibold text-slate-400 block uppercase tracking-wider">
                      Criterios de Aceptación:
                    </span>
                    <div className="space-y-1">
                      {activeActivity.instructions.map((inst, idx) => (
                        <div
                          key={idx}
                          className="flex items-start gap-2 text-xs text-slate-300 bg-black/20 p-2 rounded-lg border border-slate-800/60"
                        >
                          <span
                            className={`font-bold shrink-0 ${
                              testOutput?.passed ? 'text-emerald-400' : 'text-cyan-400'
                            }`}
                          >
                            {testOutput?.passed ? '✓' : '•'}
                          </span>
                          <span className="leading-snug">{inst}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Stepped Progressive Hints */}
                {!strictNoSpoilerActive && hintsShown > 0 && (
                  <div className="rl-tone-warning space-y-2 border rounded-xl p-3 text-xs">
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-[11px]">
                        Pistas reveladas ({hintsShown}/{activeActivity.hints.length}):
                      </span>
                      {hintsShown < activeActivity.hints.length && (
                        <button
                          type="button"
                          onClick={onRevealNextHint}
                          className="text-[10px] font-semibold underline text-amber-300 hover:text-white"
                        >
                          + Siguiente pista
                        </button>
                      )}
                    </div>
                    <div className="space-y-1.5">
                      {activeActivity.hints.slice(0, hintsShown).map((hint, idx) => (
                        <div
                          key={idx}
                          className="leading-relaxed p-2 rounded bg-black/25 border border-amber-500/20"
                        >
                          <span className="font-semibold text-amber-200 block text-[10px] mb-0.5">
                            Paso {idx + 1} de {activeActivity.hints.length}:
                          </span>
                          {hint}
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Success Milestone Celebration */}
                {testOutput?.passed && (
                  <div className="p-3 rounded-xl bg-emerald-950/50 border border-emerald-500/50 flex items-center justify-between gap-3 text-xs text-emerald-200">
                    <div className="flex items-center gap-2">
                      <span className="text-base">🎉</span>
                      <span className="font-semibold">
                        ¡Reto superado al 100%! Todas las aserciones han pasado en verde.
                      </span>
                    </div>
                    <span className="font-mono text-[10px] px-2 py-0.5 rounded bg-emerald-900/60 text-emerald-300 shrink-0">
                      Dominio Acreditado
                    </span>
                  </div>
                )}

                {localError && (
                  <div className="rl-tone-danger rounded-xl border px-3 py-2 text-xs">
                    {localError}
                  </div>
                )}
              </AcademyCard>
            </div>

            {/* Coding IDE Surface */}
            {activeActivity.kind === 'coding' && (
              <div className={mobileFocusPane === 'code' ? 'block' : 'hidden lg:block'}>
                <VsCodeIdeWorkspace
                  files={codeFiles}
                  activeFile={activeCodeFile}
                  onSelectFile={onSelectCodeFile}
                  onUpdateFile={onUpdateCodeFile}
                  onResetStarter={onResetStarterCode}
                  onLoadReference={
                    !strictNoSpoilerActive && activeActivity.referenceFiles
                      ? () => onLoadReferenceAndRun(activeActivity.referenceFiles!)
                      : undefined
                  }
                  onRunTests={handleRunAndShowResults}
                  runningTests={runningSandbox}
                  referenceFilesAvailable={Boolean(
                    !strictNoSpoilerActive && activeActivity.referenceFiles
                  )}
                  testOutput={testOutput}
                  logs={sandboxResult?.logs}
                  diagnostics={sandboxResult?.diagnostics}
                />
              </div>
            )}

            <div
              ref={sandboxHostRef}
              className="fixed -left-[9999px] -top-[9999px] w-1 h-1 opacity-0 pointer-events-none"
              aria-hidden="true"
            />

            {/* Written / Quiz Activity Fallbacks */}
            {(activeActivity.kind === 'written' ||
              activeActivity.kind === 'state-decision' ||
              activeActivity.kind === 'architecture') && (
              <div className={mobileFocusPane === 'code' ? 'block' : 'hidden lg:block'}>
                <AcademyCard className="p-5 space-y-3">
                  <textarea
                    value={writtenAnswer}
                    onChange={(e) => onSetWrittenAnswer(e.target.value)}
                    rows={8}
                    placeholder={
                      activeActivity.writtenPlaceholder ||
                      'Redacta tu justificación técnica, invariantes y trade-offs...'
                    }
                    className="rl-input w-full rounded-xl p-3 text-xs"
                  />
                  <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                    <div className="flex items-center gap-3">
                      <AcademyButton variant="primary" size="md" onClick={onSubmitWritten}>
                        Evaluar respuesta
                      </AcademyButton>
                      <span className="font-mono text-[11px] rl-text-secondary">
                        {wordCount} palabras
                      </span>
                    </div>
                  </div>
                </AcademyCard>
              </div>
            )}

            {activeActivity.kind === 'quiz' && activeActivity.quizQuestions && (
              <div className={mobileFocusPane === 'code' ? 'block' : 'hidden lg:block'}>
                <AcademyCard className="p-5 space-y-4">
                  {activeActivity.quizQuestions.map((q, qIdx) => (
                    <div key={q.id} className="rl-surface-elevated rounded-xl p-4 space-y-2.5">
                      <div className="text-xs font-semibold rl-text-primary">
                        {qIdx + 1}. {q.prompt}
                      </div>
                      <div className="space-y-1.5">
                        {q.options.map((opt) => {
                          const selected = quizAnswers[q.id] === opt.id;
                          return (
                            <button
                              key={opt.id}
                              type="button"
                              onClick={() => onSelectQuizOption(q.id, opt.id)}
                              className={`w-full rounded-lg border px-3 py-2 text-left text-xs transition-colors flex items-center gap-2 rl-text-primary ${
                                selected ? 'rl-interactive-tile-active' : 'rl-interactive-tile'
                              }`}
                            >
                              <span className="font-mono font-bold">{opt.id.toUpperCase()}.</span>
                              <span>{opt.label}</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                  <div className="flex justify-end pt-2">
                    <AcademyButton variant="primary" size="md" onClick={onSubmitQuiz}>
                      Evaluar práctica
                    </AcademyButton>
                  </div>
                </AcademyCard>
              </div>
            )}

            {/* Evaluation Results & Next Stage Action */}
            <div className={mobileFocusPane === 'results' ? 'block space-y-4' : 'hidden lg:block space-y-4'}>
              {mobileFocusPane === 'results' && !currentActivityState?.lastEvaluation && (
                <AcademyCard className="p-5 text-center space-y-3 lg:hidden">
                  <p className="text-xs rl-text-secondary">
                    Ejecuta los tests en el editor para ver el resultado detallado aquí.
                  </p>
                  <AcademyButton variant="primary" size="sm" onClick={() => setMobileFocusPane('code')}>
                    Volver al Código IDE
                  </AcademyButton>
                </AcademyCard>
              )}

              <EvaluationResultBox activityState={currentActivityState} />

              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <AcademyButton
                  variant="secondary"
                  size="sm"
                  className="lg:hidden"
                  onClick={() => setMobileFocusPane('code')}
                >
                  ← Editar código
                </AcademyButton>
                <AcademyButton variant="primary" size="md" onClick={() => onSwitchStage('exam')}>
                  Pasar a Etapa C · Examen de Certificación →
                </AcademyButton>
              </div>
            </div>
          </div>
        )}

        {practiceToolTab === 'minigame' && (
          <BootcampMiniGame
            game={dayBridge.miniGame}
            initialPassed={miniGameCompleted}
            onCompleted={onCompleteMiniGame}
          />
        )}

        {practiceToolTab === 'diagram' && <ArchitectureDiagramStudio />}

        <AngularSafetyNetModal
          open={showAngularSafetyNetModal}
          onClose={() => setShowAngularSafetyNetModal(false)}
          dayBridge={dayBridge}
          preferredKey={activeActivity.id}
        />
      </div>
    );
  }
);
BootcampPracticeStage.displayName = 'BootcampPracticeStage';
