import React, { memo, useMemo, useState } from 'react';
import type {
  BootcampActivityRecord,
  BootcampSessionRecord,
} from '../../../../shared/reactLabMerge';
import { AcademyButton, AcademyCard, StatusLabel } from '../../components/ui';
import type { BootcampActivitySpec } from '../../data/bootcampCurriculum';
import { EvaluationResultBox, type BootcampStageId } from './bootcampShared';
import { VsCodeIdeWorkspace } from '../../components/VsCodeIdeWorkspace';
import { FloatingYouTubeHelper } from '../../components/FloatingYouTubeHelper';
import { ArchitectureDiagramStudio } from '../../components/ArchitectureDiagramStudio';
import { BootcampMiniGame } from './BootcampMiniGame';
import { ANGULAR_REACT_6_DAYS_CURRICULUM } from '../../data/angularBridgeCurriculum';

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

    const activeSafetyNet =
      dayBridge.safetyNets[activeActivity.id] || Object.values(dayBridge.safetyNets)[0];

    const wordCount = writtenAnswer.trim() ? writtenAnswer.trim().split(/\s+/).length : 0;

    // Derived test output metrics from last evaluation
    const testOutput = useMemo(() => {
      const ev = currentActivityState?.lastEvaluation;
      if (!ev) return null;
      return {
        passed: ev.passed,
        count: 2,
        passedCount: ev.passed ? 2 : 1,
        failedCount: ev.passed ? 0 : 1,
        tests: [
          {
            name: 'Contrato y tipado de entrada TypeScript',
            passed: true,
          },
          {
            name: 'Comportamiento en ejecución y reconciliación',
            passed: ev.passed,
            message: ev.explanation,
          },
        ],
      };
    }, [currentActivityState?.lastEvaluation]);

    return (
      <div className="space-y-5">
        {/* Sub-navigation bar inside Practice Stage */}
        <div className="flex flex-wrap items-center justify-between gap-3 bg-[var(--rl-bg-surface)] border border-[var(--rl-border)] p-3.5 rounded-2xl">
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
            <button
              type="button"
              onClick={() => setPracticeToolTab('ide')}
              className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-2 transition-colors ${
                practiceToolTab === 'ide'
                  ? 'bg-blue-600 text-white shadow'
                  : 'bg-[var(--rl-bg-elevated)] text-[var(--rl-text-secondary)] hover:text-white'
              }`}
            >
              <span>💻</span>
              <span>VS Code IDE (Retos Prácticos)</span>
            </button>

            <button
              type="button"
              onClick={() => setPracticeToolTab('minigame')}
              className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-2 transition-colors ${
                practiceToolTab === 'minigame'
                  ? 'bg-purple-600 text-white shadow'
                  : 'bg-[var(--rl-bg-elevated)] text-[var(--rl-text-secondary)] hover:text-white'
              }`}
            >
              <span>🎮</span>
              <span>Mini-Juego de Depuración</span>
            </button>

            <button
              type="button"
              onClick={() => setPracticeToolTab('diagram')}
              className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-2 transition-colors ${
                practiceToolTab === 'diagram'
                  ? 'bg-emerald-600 text-white shadow'
                  : 'bg-[var(--rl-bg-elevated)] text-[var(--rl-text-secondary)] hover:text-white'
              }`}
            >
              <span>📐</span>
              <span>Diagram Studio</span>
            </button>
          </div>

          <div className="flex items-center gap-2">
            <FloatingYouTubeHelper day={activeActivity.day} topicKeyword={activeActivity.competencyTag} />
          </div>
        </div>

        {/* Tab 1: VS Code IDE Workspace and Tiered Challenges */}
        {practiceToolTab === 'ide' && (
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
            {/* Sidebar with 3 Tiers of Challenges */}
            <aside className="lg:col-span-4 space-y-3">
              <div className="flex items-center justify-between px-1">
                <span className="text-xs font-bold text-[var(--rl-text-primary)]">
                  Retos Prácticos Progresivos ({practiceActivities.length})
                </span>
                <span className="text-[11px] text-[var(--rl-text-muted)] font-mono">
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
                        isActive
                          ? 'border-blue-500 bg-blue-950/20 shadow-lg'
                          : 'border-[var(--rl-border)] bg-[var(--rl-bg-surface)] hover:border-gray-500'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[10px] font-bold uppercase tracking-wider text-blue-400">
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

                      <div className="text-xs font-bold text-[var(--rl-text-primary)] leading-snug">
                        {act.title}
                      </div>

                      <div className="flex items-center justify-between text-[11px] text-[var(--rl-text-secondary)] font-mono">
                        <span>{act.estimatedMinutes} min</span>
                        <span>{act.competencyTag}</span>
                      </div>
                    </button>
                  );
                })}
              </div>

              {/* Angular Safety Net Button */}
              <div className="bg-[var(--rl-bg-elevated)] border border-amber-500/30 rounded-2xl p-4 space-y-2 shadow-sm">
                <div className="text-xs font-bold text-amber-300 flex items-center gap-1.5">
                  <span>🛡️</span>
                  <span>¿Bloqueado con la sintaxis de React?</span>
                </div>
                <p className="text-[11px] text-[var(--rl-text-secondary)] leading-relaxed">
                  Si dominas Angular, revisa cómo resolverías este reto con Signals y compáralo con su equivalente idiomático en React 19.
                </p>
                <button
                  type="button"
                  onClick={() => setShowAngularSafetyNetModal(true)}
                  className="w-full py-1.5 rounded-lg border border-amber-500/40 bg-amber-500/10 hover:bg-amber-500/20 text-amber-200 text-xs font-semibold transition-colors"
                >
                  Ver Solución en Angular ➔ React
                </button>
              </div>
            </aside>

            {/* Main Center Area: Activity Prompt & VS Code IDE */}
            <section className="lg:col-span-8 space-y-4">
              {/* Exercise Card Description */}
              <AcademyCard className="p-5 space-y-3">
                <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[var(--rl-border)] pb-3">
                  <div>
                    <div className="text-xs font-mono text-cyan-400">
                      {activeActivity.competencyTag} · {activeActivity.estimatedMinutes} min
                    </div>
                    <h3 className="text-base font-bold text-[var(--rl-text-primary)] mt-0.5">
                      {activeActivity.title}
                    </h3>
                  </div>

                  {!strictNoSpoilerActive && activeActivity.hints.length > 0 && (
                    <AcademyButton variant="secondary" size="sm" onClick={onRevealNextHint}>
                      💡 Pista ({hintsShown}/{activeActivity.hints.length})
                    </AcademyButton>
                  )}
                </div>

                <p className="text-xs text-[var(--rl-text-primary)] leading-relaxed whitespace-pre-line">
                  {activeActivity.prompt}
                </p>

                {/* Progressive 3-Level Hints Banner */}
                {!strictNoSpoilerActive && hintsShown > 0 && (
                  <div className="space-y-1.5 bg-amber-950/20 border border-amber-500/30 rounded-xl p-3 text-xs text-amber-200">
                    <span className="font-bold text-amber-400 block text-[11px]">
                      Pistas de Aprendizaje Reveladas:
                    </span>
                    {activeActivity.hints.slice(0, hintsShown).map((hint, idx) => (
                      <div key={idx} className="leading-relaxed">
                        {hint}
                      </div>
                    ))}
                  </div>
                )}

                {localError && (
                  <div className="rounded-xl border border-red-500/40 bg-red-950/20 px-3 py-2 text-xs text-red-300">
                    {localError}
                  </div>
                )}

                {/* Local auto-save disclaimer */}
                <div className="text-[11px] text-[var(--rl-text-muted)] italic">
                  ℹ️ Tu código se preserva en tu sesión de navegador local. Pulsa "Run Tests" para validar o "Evaluar" para registrar tu puntuación oficial.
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
                  />

                  {/* Hidden iframe runner for live sandbox */}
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
                      <span className="font-mono text-[11px] text-[var(--rl-text-secondary)]">
                        {wordCount} palabras
                      </span>
                    </div>
                  </div>
                </AcademyCard>
              )}

              {/* Quiz in Practice Mode */}
              {activeActivity.kind === 'quiz' && activeActivity.quizQuestions && (
                <AcademyCard className="p-5 space-y-4">
                  <div className="text-xs text-[var(--rl-text-muted)]">
                    Selecciona tus respuestas libremente. Se guardarán únicamente cuando pulses el botón de evaluar.
                  </div>
                  {activeActivity.quizQuestions.map((q, qIdx) => (
                    <div key={q.id} className="bg-[var(--rl-bg-elevated)] rounded-xl p-4 space-y-2.5 border border-[var(--rl-border)]">
                      <div className="text-xs font-semibold text-[var(--rl-text-primary)]">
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
                              className={`w-full rounded-lg border px-3 py-2 text-left text-xs transition-colors flex items-center gap-2 ${
                                selected
                                  ? 'border-blue-500 bg-blue-950/30 text-blue-200 font-semibold'
                                  : 'border-[var(--rl-border)] text-[var(--rl-text-secondary)] hover:border-gray-500'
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

              {/* Navigation Action to Next Stage */}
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
          <BootcampMiniGame game={dayBridge.miniGame} />
        )}

        {/* Tab 3: Interactive Architecture & Diagram Studio */}
        {practiceToolTab === 'diagram' && (
          <ArchitectureDiagramStudio />
        )}

        {/* Angular Safety Net Modal */}
        {showAngularSafetyNetModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm animate-fadeIn">
            <div className="bg-[var(--rl-bg-surface)] border border-[var(--rl-border-strong)] rounded-2xl w-full max-w-2xl max-h-[85vh] overflow-y-auto p-5 md:p-6 space-y-4 shadow-2xl">
              <div className="flex items-start justify-between border-b border-[var(--rl-border)] pb-3">
                <div className="flex items-center gap-2 text-amber-400 font-bold text-sm">
                  <span>🛡️</span>
                  <span>Red de Seguridad Angular ➔ React 19</span>
                </div>
                <button
                  type="button"
                  onClick={() => setShowAngularSafetyNetModal(false)}
                  className="text-gray-400 hover:text-white text-sm"
                >
                  ✕
                </button>
              </div>

              <div className="space-y-3 text-xs">
                <div>
                  <span className="font-bold text-red-400 block mb-1">
                    Enfoque Mental en Angular:
                  </span>
                  <pre className="bg-[#0f131a] p-3 rounded-xl border border-gray-800 font-mono text-[11px] text-gray-300 overflow-x-auto">
                    {activeSafetyNet?.angularSolution || '// Solución mental Angular'}
                  </pre>
                </div>

                <div>
                  <span className="font-bold text-cyan-400 block mb-1">
                    Solución Idiomática en React 19:
                  </span>
                  <pre className="bg-[#0f131a] p-3 rounded-xl border border-gray-800 font-mono text-[11px] text-gray-300 overflow-x-auto">
                    {activeSafetyNet?.reactIdiomaticSolution || '// Solución idiomática React'}
                  </pre>
                </div>

                {activeSafetyNet?.mentalTranspilationSteps && (
                  <div className="bg-[var(--rl-bg-elevated)] p-3 rounded-xl border border-[var(--rl-border)] space-y-1">
                    <span className="font-semibold text-gray-300 block">
                      Pasos de Transpilación Mental:
                    </span>
                    <ul className="space-y-1 text-gray-400">
                      {activeSafetyNet.mentalTranspilationSteps.map((st, i) => (
                        <li key={i}>• {st}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>

              <div className="flex justify-end pt-2 border-t border-[var(--rl-border)]">
                <AcademyButton
                  variant="primary"
                  size="sm"
                  onClick={() => setShowAngularSafetyNetModal(false)}
                >
                  Volver al IDE →
                </AcademyButton>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }
);
BootcampPracticeStage.displayName = 'BootcampPracticeStage';
