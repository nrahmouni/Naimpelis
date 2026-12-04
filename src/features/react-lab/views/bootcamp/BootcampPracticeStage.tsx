import React, { memo, useMemo, useState } from 'react';
import type {
  BootcampActivityRecord,
  BootcampSessionRecord,
} from '../../../../shared/reactLabMerge';
import { ArchitectureDiagramStudio } from '../../components/ArchitectureDiagramStudio';
import { FloatingYouTubeHelper } from '../../components/FloatingYouTubeHelper';
import { AcademyButton, AcademyCard, StatusLabel } from '../../components/ui';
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
    const [showAngularSafetyNetModal, setShowAngularSafetyNetModal] = useState(false);

    const dayBridge = useMemo(
      () =>
        ANGULAR_REACT_6_DAYS_CURRICULUM.find((d) => d.day === activeActivity.day) ||
        ANGULAR_REACT_6_DAYS_CURRICULUM[0]!,
      [activeActivity.day]
    );

    const wordCount = writtenAnswer.trim() ? writtenAnswer.trim().split(/\s+/).length : 0;

    // Real Vitest sandbox test output — zero fabricated placeholders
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

    return (
      <div className="space-y-5">
        {/* Sub-navigation bar inside Practice Stage */}
        <div className="rl-card flex flex-wrap items-center justify-between gap-3 p-3.5 rounded-2xl">
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
            <button
              type="button"
              onClick={() => setPracticeToolTab('ide')}
              className={`px-3.5 py-1.5 rounded-xl border text-xs font-semibold flex items-center gap-2 transition-colors whitespace-nowrap ${
                practiceToolTab === 'ide' ? 'rl-pill-btn-active' : 'rl-pill-btn'
              }`}
            >
              <span>💻</span>
              <span>Bloque 3 · VS Code IDE ({practiceActivities.length} niveles)</span>
            </button>

            <button
              type="button"
              onClick={() => setPracticeToolTab('minigame')}
              className={`px-3.5 py-1.5 rounded-xl border text-xs font-semibold flex items-center gap-2 transition-colors whitespace-nowrap ${
                practiceToolTab === 'minigame' ? 'rl-pill-btn-active' : 'rl-pill-btn'
              }`}
            >
              <span>🎮</span>
              <span>
                Bloque 4 · Mini-Juego {miniGameCompleted ? '✓' : ''}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setPracticeToolTab('diagram')}
              className={`px-3.5 py-1.5 rounded-xl border text-xs font-semibold flex items-center gap-2 transition-colors whitespace-nowrap ${
                practiceToolTab === 'diagram' ? 'rl-pill-btn-active' : 'rl-pill-btn'
              }`}
            >
              <span>📐</span>
              <span>Diagram Studio</span>
            </button>
          </div>

          <div className="flex items-center gap-2">
            <FloatingYouTubeHelper
              day={activeActivity.day}
              topicKeyword={activeActivity.title
                .replace(/^(Calentamiento|Producción|Optimización)\s*\(Nivel\s*\d+\)\s*·\s*/i, '')
                .replace(/^Nivel\s*\d+\s*:\s*/i, '')}
            />
          </div>
        </div>

        {/* Tab 1: VS Code IDE Workspace and Tiered Challenges */}
        {practiceToolTab === 'ide' && (
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
            {/* Sidebar with 3 Tiers of Challenges */}
            <aside className="lg:col-span-4 space-y-3">
              <div className="flex items-center justify-between px-1">
                <span className="text-xs font-bold rl-text-primary">
                  Retos Prácticos Progresivos ({practiceActivities.length})
                </span>
                <span className="text-[11px] rl-text-muted font-mono">
                  Día {activeActivity.day}
                </span>
              </div>

              <div className="space-y-2">
                {practiceActivities.map((act, idx) => {
                  const rec = sessionRecord.activities?.[act.id];
                  const isActive = act.id === activeActivity.id;
                  const tierNum = idx + 1;
                  const tierLabel =
                    tierNum === 1
                      ? 'Nivel 1: Calentamiento'
                      : tierNum === 2
                        ? 'Nivel 2: Producción'
                        : 'Nivel 3: Optimización';

                  return (
                    <button
                      key={act.id}
                      type="button"
                      onClick={() => onSelectActivity(act.id)}
                      className={`w-full rounded-2xl border p-3.5 text-left transition-all space-y-2 ${
                        isActive ? 'rl-interactive-tile-active' : 'rl-interactive-tile'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className="text-[10px] font-bold uppercase tracking-wider"
                          style={{ color: 'var(--rl-accent-text)' }}
                        >
                          {tierLabel}
                        </span>
                        <StatusLabel
                          tone={
                            rec?.status === 'passed'
                              ? 'success'
                              : rec?.status === 'needs_review'
                                ? 'warning'
                                : 'neutral'
                          }
                        >
                          {rec?.score !== null && rec?.score !== undefined
                            ? `${rec.score}/100`
                            : 'Pendiente'}
                        </StatusLabel>
                      </div>

                      <div className="text-xs font-bold rl-text-primary leading-snug">
                        {act.title}
                      </div>

                      <div className="flex items-center justify-between text-[11px] rl-text-secondary font-mono">
                        <span>{act.estimatedMinutes} min</span>
                        <span>{act.competencyTag}</span>
                      </div>
                    </button>
                  );
                })}
              </div>

              {/* Angular Safety Net Button */}
              <div className="rl-surface-elevated border rounded-2xl p-4 space-y-2">
                <div className="text-xs font-bold flex items-center gap-1.5" style={{ color: 'var(--rl-warning-text)' }}>
                  <span>🛡️</span>
                  <span>¿Te has atascado en React?</span>
                </div>
                <p className="text-[11px] rl-text-secondary leading-relaxed">
                  Plantea tu solución en Angular (Signals/TypeScript) y analiza la traducción paso a paso a React 19.
                </p>
                <AcademyButton
                  variant="secondary"
                  size="sm"
                  className="w-full"
                  onClick={() => setShowAngularSafetyNetModal(true)}
                >
                  Plantea tu solución en Angular ➔ React
                </AcademyButton>
              </div>
            </aside>

            {/* Main Center Area: Activity Prompt & VS Code IDE */}
            <section className="lg:col-span-8 space-y-4">
              {/* Exercise Card Description */}
              <AcademyCard className="p-5 space-y-3">
                <div className="rl-border-b flex flex-wrap items-start justify-between gap-3 pb-3">
                  <div>
                    <div className="text-xs font-mono" style={{ color: 'var(--rl-accent-text)' }}>
                      {activeActivity.competencyTag} · {activeActivity.estimatedMinutes} min
                    </div>
                    <h3 className="text-base font-bold rl-text-primary mt-0.5">
                      {activeActivity.title}
                    </h3>
                  </div>

                  {!strictNoSpoilerActive && activeActivity.hints.length > 0 && (
                    <AcademyButton variant="secondary" size="sm" onClick={onRevealNextHint}>
                      💡 Pista ({hintsShown}/{activeActivity.hints.length})
                    </AcademyButton>
                  )}
                </div>

                <p className="text-xs rl-text-primary leading-relaxed whitespace-pre-line">
                  {activeActivity.prompt}
                </p>

                {/* Progressive 3-Level Hints Banner */}
                {!strictNoSpoilerActive && hintsShown > 0 && (
                  <div className="rl-tone-warning space-y-1.5 border rounded-xl p-3 text-xs">
                    <span className="font-bold block text-[11px]">
                      Pistas Progresivas Reveladas ({hintsShown}/3):
                    </span>
                    {activeActivity.hints.slice(0, hintsShown).map((hint, idx) => (
                      <div key={idx} className="leading-relaxed">
                        {hint}
                      </div>
                    ))}
                  </div>
                )}

                {localError && (
                  <div className="rl-tone-danger rounded-xl border px-3 py-2 text-xs">
                    {localError}
                  </div>
                )}

                <div className="text-[11px] rl-text-muted italic">
                  ℹ️ Pulsa "Run Tests" (Ctrl+Enter) para ejecutar la suite Vitest real en el sandbox y registrar tu nota oficial.
                </div>
              </AcademyCard>

              {/* Coding IDE Surface (VS Code Mode) */}
              {activeActivity.kind === 'coding' && (
                <div className="space-y-4">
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
                    onRunTests={onRunCoding}
                    runningTests={runningSandbox}
                    referenceFilesAvailable={Boolean(
                      !strictNoSpoilerActive && activeActivity.referenceFiles
                    )}
                    testOutput={testOutput}
                    logs={sandboxResult?.logs}
                    diagnostics={sandboxResult?.diagnostics}
                  />

                  <div ref={sandboxHostRef} className="hidden" aria-hidden="true" />
                </div>
              )}

              {/* Written or Architecture Question Mode */}
              {(activeActivity.kind === 'written' ||
                activeActivity.kind === 'state-decision' ||
                activeActivity.kind === 'architecture') && (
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
              )}

              {/* Quiz in Practice Mode */}
              {activeActivity.kind === 'quiz' && activeActivity.quizQuestions && (
                <AcademyCard className="p-5 space-y-4">
                  <div className="text-xs rl-text-muted">
                    Selecciona tus respuestas libremente. Se guardarán únicamente cuando pulses el botón de evaluar.
                  </div>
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
              )}

              <EvaluationResultBox activityState={currentActivityState} />

              <div className="flex justify-end pt-2">
                <AcademyButton variant="secondary" size="md" onClick={() => onSwitchStage('exam')}>
                  Pasar a Etapa C · Examen de Certificación →
                </AcademyButton>
              </div>
            </section>
          </div>
        )}

        {/* Tab 2: Cognitive Mini-Game */}
        {practiceToolTab === 'minigame' && (
          <BootcampMiniGame
            game={dayBridge.miniGame}
            initialPassed={miniGameCompleted}
            onCompleted={onCompleteMiniGame}
          />
        )}

        {/* Tab 3: Interactive Architecture & Diagram Studio */}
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
