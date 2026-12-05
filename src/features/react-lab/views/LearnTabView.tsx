import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { ReactLabPersistedState } from '../../../shared/reactLabMerge';
import {
  CODE_SMELLS_20,
  DECISION_TREES,
  DEFAULT_GLOSSARY,
  FLASHCARDS_30,
  PLAYBOOKS,
} from '../reactLabCoreBundle';
import type { LabExecutionOutcome, LabExecutionController } from '../engine/sandboxRunner';
import { DiagnosticQuizPanel } from '../reactLabCoreBundle';
import type { CodeSmellItem, PlaybookItem } from '../types';
type Sm2Quality = 0 | 1 | 2 | 3 | 4 | 5;

function sanitizePlainText(input: string, maxLen = 400): string {
  return String(input || '').replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim().slice(0, maxLen);
}

function sanitizeCodeSnippet(input: string, maxLen = 8000): string {
  return String(input || '').slice(0, maxLen);
}

function reviewFlashcardSm2(
  prev: { intervalDays?: number; easeFactor?: number; repetitions?: number } | undefined,
  quality: Sm2Quality,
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

type LearnSubTab = 'diagnostic' | 'playbooks' | 'flashcards' | 'smells' | 'trees' | 'glossary' | 'warmup';

interface LearnTabViewProps {
  labState: ReactLabPersistedState;
  updateLabState: (
    updater: (prev: ReactLabPersistedState) => ReactLabPersistedState,
    opts?: { syncCloud?: boolean }
  ) => void;
  executionController: LabExecutionController;
  onOpenLabChallenge: (challengeId: string) => void;
}

export const LearnTabView: React.FC<LearnTabViewProps> = ({
  labState,
  updateLabState,
  executionController,
  onOpenLabChallenge,
}) => {
  const [subTab, setSubTab] = useState<LearnSubTab>('playbooks');

  // Playbook state
  const [activePlaybookId, setActivePlaybookId] = useState<string>(PLAYBOOKS[0].id);
  const activePlaybook: PlaybookItem =
    PLAYBOOKS.find((p) => p.id === activePlaybookId) || PLAYBOOKS[0];
  const [pbFiles, setPbFiles] = useState<Record<string, string>>(activePlaybook.breakAndFixStarter);
  const [pbActiveFile, setPbActiveFile] = useState<string>(
    Object.keys(activePlaybook.breakAndFixStarter)[0] || 'App.tsx'
  );
  const [pbRunning, setPbRunning] = useState<boolean>(false);
  const [pbOutcome, setPbOutcome] = useState<LabExecutionOutcome | null>(null);
  const pbSandboxRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setPbFiles(activePlaybook.breakAndFixStarter);
    setPbActiveFile(Object.keys(activePlaybook.breakAndFixStarter)[0] || 'App.tsx');
    setPbOutcome(null);
  }, [activePlaybook]);

  const runPlaybookFix = async () => {
    setPbRunning(true);
    try {
      const outcome = await executionController.execute({
        runId: `pb-${activePlaybook.id}-${Date.now()}`,
        files: new Map(Object.entries(pbFiles)),
        entryFile: 'App.tsx',
        testFile: activePlaybook.breakAndFixTestFile,
        networkMode: 'fast',
        iframeContainer: pbSandboxRef.current,
      });
      setPbOutcome(outcome);
      if (outcome.ok) {
        updateLabState((prev) => ({
          ...prev,
          playbookProgress: {
            ...prev.playbookProgress,
            [activePlaybook.id]: {
              playbookId: activePlaybook.id,
              completed: true,
              fixSolved: true,
              updatedAt: Date.now(),
            },
          },
        }));
      }
    } catch (err) {
      if (err instanceof Error && err.message === 'Cancelled') return;
    } finally {
      setPbRunning(false);
    }
  };

  // Flashcards SM-2 state
  const [fcFilter, setFcFilter] = useState<'due' | 'all'>('due');
  const [fcIndex, setFcIndex] = useState<number>(0);
  const [fcFlipped, setFcFlipped] = useState<boolean>(false);

  const nowTs = Date.now();
  const dueCards = useMemo(
    () =>
      FLASHCARDS_30.filter((card) => {
        const rec = labState.flashcards[card.id];
        return !rec || rec.dueAt <= nowTs;
      }),
    [labState.flashcards, nowTs]
  );

  const visibleCards = fcFilter === 'due' && dueCards.length > 0 ? dueCards : FLASHCARDS_30;
  const currentCard = visibleCards[fcIndex % visibleCards.length] || FLASHCARDS_30[0];
  const currentCardRec = labState.flashcards[currentCard.id];

  const handleRateCard = (quality: Sm2Quality) => {
    const updatedRec = reviewFlashcardSm2(currentCardRec, currentCard.id, quality);
    updateLabState((prev) => ({
      ...prev,
      flashcards: {
        ...prev.flashcards,
        [currentCard.id]: updatedRec,
      },
    }));
    setFcFlipped(false);
    setFcIndex((i) => (i + 1) % Math.max(1, visibleCards.length));
  };

  // Code Smells state + pagination
  const [smellQuery, setSmellQuery] = useState<string>('');
  const [smellCategory, setSmellCategory] = useState<'Todos' | CodeSmellItem['category']>('Todos');
  const [smellVisibleCount, setSmellVisibleCount] = useState<number>(10);
  const filteredSmells = useMemo(() => {
    const q = smellQuery.trim().toLowerCase();
    return CODE_SMELLS_20.filter((item) => {
      if (smellCategory !== 'Todos' && item.category !== smellCategory) return false;
      if (!q) return true;
      return (
        item.title.toLowerCase().includes(q) ||
        item.symptom.toLowerCase().includes(q) ||
        item.cleanFix.toLowerCase().includes(q)
      );
    });
  }, [smellCategory, smellQuery]);
  useEffect(() => {
    setSmellVisibleCount(10);
  }, [smellCategory, smellQuery]);

  // Decision trees state
  const [treeStepMap, setTreeStepMap] = useState<Record<string, { nodeId: string; rec: string | null }>>({
    'tree-state': { nodeId: DECISION_TREES[0].rootId, rec: null },
    'tree-async': { nodeId: DECISION_TREES[1].rootId, rec: null },
  });

  // Glossary & Notes state
  const [termInput, setTermInput] = useState('');
  const [defInput, setDefInput] = useState('');
  const [exInput, setExInput] = useState('');
  const [noteTitle, setNoteTitle] = useState('');
  const [noteBody, setNoteBody] = useState('');

  const allGlossaryTerms = useMemo(() => {
    const map = new Map(DEFAULT_GLOSSARY.map((g) => [g.id, g]));
    for (const [k, v] of Object.entries(labState.glossaryTerms || {})) {
      map.set(k, v);
    }
    return Array.from(map.values()).sort((a, b) => b.updatedAt - a.updatedAt);
  }, [labState.glossaryTerms]);

  // Daily Warmup (5 min)
  const todayKey = new Date().toISOString().slice(0, 10);
  const [warmupSecondsLeft, setWarmupSecondsLeft] = useState<number>(300);
  const [warmupRunning, setWarmupRunning] = useState<boolean>(false);
  const [warmupRevealed, setWarmupRevealed] = useState<Record<string, boolean>>({});
  const warmupCards = useMemo(() => {
    const seed = todayKey.split('-').reduce((a, b) => a + Number(b || 0), 0);
    return [0, 1, 2].map((offset) => FLASHCARDS_30[(seed + offset * 7) % FLASHCARDS_30.length]);
  }, [todayKey]);

  useEffect(() => {
    if (!warmupRunning) return undefined;
    const id = setInterval(() => {
      setWarmupSecondsLeft((prev) => {
        if (prev <= 1) {
          setWarmupRunning(false);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(id);
  }, [warmupRunning]);

  const formatClock = (secs: number): string => {
    const m = Math.floor(secs / 60);
    const s = secs % 60;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#1F1F1F] pb-4">
        <div className="flex flex-wrap items-center gap-1.5" role="tablist" aria-label="Módulos de aprendizaje">
          {(
            [
              { id: 'diagnostic', label: 'Diagnóstico (10)' },
              { id: 'playbooks', label: 'Playbooks (6)' },
              { id: 'flashcards', label: `Flashcards SM-2 (${dueCards.length} pendientes)` },
              { id: 'smells', label: '20 Code Smells' },
              { id: 'trees', label: 'Árboles de Decisión' },
              { id: 'glossary', label: 'Glosario & Notas' },
              { id: 'warmup', label: 'Daily Warmup (5m)' },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={subTab === item.id}
              onClick={() => setSubTab(item.id)}
              className={`whitespace-nowrap rounded-md px-3 py-2 text-xs font-medium transition-colors ${
                subTab === item.id
                  ? 'bg-[#F5F5F5] text-[#000000]'
                  : 'border border-[#1F1F1F] bg-[#0A0A0A] text-[#A3A3A3] hover:text-[#F5F5F5]'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
        <button
          type="button"
          onClick={() => onOpenLabChallenge('fractions-number-line')}
          className="whitespace-nowrap rounded-md border border-[#1F1F1F] bg-[#0A0A0A] px-3 py-2 text-xs font-medium text-[#F5F5F5] hover:border-[#404040]"
        >
          Ir al Laboratorio Práctico →
        </button>
      </div>

      {subTab === 'diagnostic' && (
        <DiagnosticQuizPanel
          onOpenLabChallenge={onOpenLabChallenge}
          onOpenPlaybook={(pbId) => {
            setActivePlaybookId(pbId);
            setSubTab('playbooks');
          }}
        />
      )}

      {subTab === 'playbooks' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <aside className="space-y-2 lg:col-span-4">
            <h2 className="text-sm font-semibold text-[#F5F5F5]">6 Playbooks de Arquitectura</h2>
            <p className="text-xs text-[#A3A3A3]">
              Compara anti-patrones reales contra Clean Architecture y resuelve cada laboratorio Rompe y Arregla.
            </p>
            <div className="space-y-2 pt-2">
              {PLAYBOOKS.map((pb, idx) => {
                const prog = labState.playbookProgress[pb.id];
                const isSelected = pb.id === activePlaybook.id;
                return (
                  <button
                    key={pb.id}
                    type="button"
                    onClick={() => setActivePlaybookId(pb.id)}
                    className={`w-full rounded-lg border p-3 text-left transition-colors ${
                      isSelected
                        ? 'border-[#F5F5F5] bg-[#111111]'
                        : 'border-[#1F1F1F] bg-[#0A0A0A] hover:border-[#333333]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-mono text-[#A3A3A3]">0{idx + 1}</span>
                      <span className={prog?.fixSolved ? 'text-[#10B981]' : 'text-[#A3A3A3]'}>
                        {prog?.fixSolved ? 'Resuelto' : `${pb.estimatedMin} min`}
                      </span>
                    </div>
                    <div className="mt-1 text-sm font-medium text-[#F5F5F5]">{pb.title}</div>
                  </button>
                );
              })}
            </div>
          </aside>

          <section className="space-y-5 lg:col-span-8">
            <div className="rounded-lg border border-[#1F1F1F] bg-[#0A0A0A] p-5">
              <div className="text-xs text-[#A3A3A3]">
                {activePlaybook.competency} · {activePlaybook.estimatedMin} min lectura activa
              </div>
              <h3 className="mt-1 text-lg font-semibold text-[#F5F5F5]">{activePlaybook.title}</h3>
              <p className="mt-1 text-sm text-[#A3A3A3]">{activePlaybook.subtitle}</p>
              <ul className="mt-4 space-y-1.5 text-xs text-[#E5E5E5]">
                {activePlaybook.principles.map((p, i) => (
                  <li key={i} className="flex items-start gap-2">
                    <span className="font-mono text-[#10B981]">•</span>
                    <span>{p}</span>
                  </li>
                ))}
              </ul>

              <div className="mt-5 grid grid-cols-1 gap-4 md:grid-cols-2">
                <div className="rounded-md border border-[#1F1F1F] bg-[#000000] p-3">
                  <div className="mb-2 text-xs font-medium text-[#EF4444]">
                    {activePlaybook.antiPatternTitle}
                  </div>
                  <pre className="overflow-x-auto font-mono text-[11px] leading-relaxed text-[#D4D4D4]">
                    {activePlaybook.antiPatternCode}
                  </pre>
                </div>
                <div className="rounded-md border border-[#1F1F1F] bg-[#000000] p-3">
                  <div className="mb-2 text-xs font-medium text-[#10B981]">
                    {activePlaybook.cleanPatternTitle}
                  </div>
                  <pre className="overflow-x-auto font-mono text-[11px] leading-relaxed text-[#D4D4D4]">
                    {activePlaybook.cleanPatternCode}
                  </pre>
                </div>
              </div>
            </div>

            <div className="rounded-lg border border-[#1F1F1F] bg-[#0A0A0A] p-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h4 className="text-sm font-semibold text-[#F5F5F5]">
                    {activePlaybook.breakAndFixTitle}
                  </h4>
                  <p className="mt-0.5 text-xs text-[#A3A3A3]">{activePlaybook.breakAndFixPrompt}</p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setPbFiles(activePlaybook.breakAndFixSolution)}
                    className="rounded-md border border-[#1F1F1F] bg-[#000000] px-3 py-1.5 text-xs text-[#A3A3A3] hover:text-[#F5F5F5]"
                  >
                    Ver solución
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setPbFiles(activePlaybook.breakAndFixStarter);
                      setPbOutcome(null);
                    }}
                    className="rounded-md border border-[#1F1F1F] bg-[#000000] px-3 py-1.5 text-xs text-[#A3A3A3] hover:text-[#F5F5F5]"
                  >
                    Reiniciar
                  </button>
                  <button
                    type="button"
                    disabled={pbRunning}
                    onClick={() => void runPlaybookFix()}
                    className="rounded-md bg-[#10B981] px-3 py-1.5 text-xs font-semibold text-[#000000] hover:opacity-90 disabled:opacity-50"
                  >
                    {pbRunning ? 'Validando...' : 'Ejecutar & Validar'}
                  </button>
                </div>
              </div>

              <div className="mt-4 flex flex-wrap gap-1.5 border-b border-[#1F1F1F] pb-2">
                {Object.keys(pbFiles).map((file) => (
                  <button
                    key={file}
                    type="button"
                    onClick={() => setPbActiveFile(file)}
                    className={`rounded px-2.5 py-1 font-mono text-xs ${
                      pbActiveFile === file
                        ? 'bg-[#1F1F1F] text-[#F5F5F5]'
                        : 'text-[#A3A3A3] hover:text-[#F5F5F5]'
                    }`}
                  >
                    {file}
                  </button>
                ))}
              </div>

              <textarea
                aria-label={`Editor de ${pbActiveFile}`}
                value={pbFiles[pbActiveFile] ?? ''}
                onChange={(e) =>
                  setPbFiles((prev) => ({
                    ...prev,
                    [pbActiveFile]: e.target.value,
                  }))
                }
                spellCheck={false}
                rows={10}
                className="mt-3 w-full rounded-md border border-[#1F1F1F] bg-[#000000] p-3 font-mono text-xs leading-relaxed text-[#F5F5F5] focus:outline-none focus:border-[#404040]"
              />

              <div ref={pbSandboxRef} className="hidden" aria-hidden="true" />

              {pbOutcome && (
                <div
                  className={`mt-3 rounded-md border p-3 text-xs ${
                    pbOutcome.ok
                      ? 'border-[#10B981]/50 bg-[#000000] text-[#10B981]'
                      : 'border-[#EF4444]/50 bg-[#000000] text-[#EF4444]'
                  }`}
                >
                  <div className="font-semibold">
                    {pbOutcome.ok
                      ? `Playbook aprobado (${pbOutcome.tests.length} tests · ${pbOutcome.telemetry.totalMs} ms · AST limpio)`
                      : pbOutcome.errorMessage}
                  </div>
                  {pbOutcome.audit.blockers.map((b, i) => (
                    <div key={i} className="mt-1 font-mono text-[11px] text-[#F59E0B]">
                      [AST {b.file}:{b.line}] {b.message}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </section>
        </div>
      )}

      {subTab === 'flashcards' && (
        <div className="mx-auto max-w-3xl space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-[#F5F5F5]">
                Banco de 30 Flashcards Situacionales (Algoritmo SM-2)
              </h2>
              <p className="text-xs text-[#A3A3A3]">
                {dueCards.length} pendientes de repaso · {Object.keys(labState.flashcards).length} tarjetas iniciadas
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setFcFilter('due');
                  setFcIndex(0);
                  setFcFlipped(false);
                }}
                className={`rounded-md px-3 py-1.5 text-xs ${
                  fcFilter === 'due'
                    ? 'bg-[#F5F5F5] text-[#000000]'
                    : 'border border-[#1F1F1F] bg-[#0A0A0A] text-[#A3A3A3]'
                }`}
              >
                Pendientes ({dueCards.length})
              </button>
              <button
                type="button"
                onClick={() => {
                  setFcFilter('all');
                  setFcIndex(0);
                  setFcFlipped(false);
                }}
                className={`rounded-md px-3 py-1.5 text-xs ${
                  fcFilter === 'all'
                    ? 'bg-[#F5F5F5] text-[#000000]'
                    : 'border border-[#1F1F1F] bg-[#0A0A0A] text-[#A3A3A3]'
                }`}
              >
                Todas (30)
              </button>
            </div>
          </div>

          <div className="rounded-lg border border-[#1F1F1F] bg-[#0A0A0A] p-6">
            <div className="flex items-center justify-between text-xs text-[#A3A3A3]">
              <span>
                {currentCard.category} · Tarjeta {(fcIndex % visibleCards.length) + 1}/{visibleCards.length}
              </span>
              <span className="font-mono tabular-nums">
                Intervalo: {currentCardRec?.intervalDays ?? 0}d · Ease {currentCardRec?.easeFactor ?? 2.5}
              </span>
            </div>
            <p className="mt-4 text-xs text-[#A3A3A3]">{currentCard.scenario}</p>
            <h3 className="mt-2 text-lg font-semibold text-[#F5F5F5]">{currentCard.question}</h3>

            {!fcFlipped ? (
              <div className="mt-6">
                <button
                  type="button"
                  onClick={() => setFcFlipped(true)}
                  className="rounded-md bg-[#F5F5F5] px-4 py-2 text-xs font-semibold text-[#000000] hover:opacity-90"
                >
                  Revelar respuesta arquitectónica
                </button>
              </div>
            ) : (
              <div className="mt-5 space-y-4 border-t border-[#1F1F1F] pt-4">
                <p className="text-sm leading-relaxed text-[#E5E5E5]">{currentCard.answer}</p>
                {currentCard.codeHint && (
                  <pre className="overflow-x-auto rounded-md border border-[#1F1F1F] bg-[#000000] p-3 font-mono text-xs text-[#10B981]">
                    {currentCard.codeHint}
                  </pre>
                )}
                <div className="flex flex-wrap items-center gap-2 pt-2">
                  {(
                    [
                      { q: 0 as Sm2Quality, label: '0 · Otra vez (1d)' },
                      { q: 2 as Sm2Quality, label: '2 · Difícil' },
                      { q: 4 as Sm2Quality, label: '4 · Bien' },
                      { q: 5 as Sm2Quality, label: '5 · Fácil' },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.q}
                      type="button"
                      onClick={() => handleRateCard(opt.q)}
                      className="rounded-md border border-[#1F1F1F] bg-[#000000] px-3 py-2 text-xs text-[#F5F5F5] hover:border-[#525252]"
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {subTab === 'smells' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-1.5">
              {(['Todos', 'React', 'TypeScript', 'Architecture', 'Async', 'Performance'] as const).map(
                (cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setSmellCategory(cat)}
                    className={`rounded-md px-3 py-1.5 text-xs ${
                      smellCategory === cat
                        ? 'bg-[#F5F5F5] text-[#000000]'
                        : 'border border-[#1F1F1F] bg-[#0A0A0A] text-[#A3A3A3]'
                    }`}
                  >
                    {cat}
                  </button>
                )
              )}
            </div>
            <input
              type="search"
              aria-label="Filtrar code smells"
              value={smellQuery}
              onChange={(e) => setSmellQuery(e.target.value)}
              placeholder="Buscar smell (ej. AbortController, any)..."
              className="w-full max-w-xs rounded-md border border-[#1F1F1F] bg-[#0A0A0A] px-3 py-1.5 text-xs text-[#F5F5F5]"
            />
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {filteredSmells.slice(0, smellVisibleCount).map((smell) => {
              const reviewed = Boolean(labState.codeSmellsReviewed[smell.id]);
              return (
                <article
                  key={smell.id}
                  className="flex flex-col justify-between rounded-lg border border-[#1F1F1F] bg-[#0A0A0A] p-4"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2 text-xs text-[#A3A3A3]">
                      <span>
                        {smell.category} · Severidad {smell.severity}
                        {smell.ruleDetectedByAst ? ` · AST (${smell.ruleDetectedByAst})` : ''}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          updateLabState((prev) => ({
                            ...prev,
                            codeSmellsReviewed: {
                              ...prev.codeSmellsReviewed,
                              [smell.id]: Date.now(),
                            },
                          }))
                        }
                        className={`font-mono text-[11px] ${
                          reviewed ? 'text-[#10B981]' : 'text-[#A3A3A3] hover:text-[#F5F5F5]'
                        }`}
                      >
                        {reviewed ? 'Revisado' : 'Marcar revisado'}
                      </button>
                    </div>
                    <h3 className="mt-1 text-sm font-semibold text-[#F5F5F5]">{smell.title}</h3>
                    <p className="mt-1 text-xs text-[#A3A3A3]">{smell.symptom}</p>
                  </div>
                  <div className="mt-3 space-y-2">
                    <pre className="overflow-x-auto rounded border border-[#1F1F1F] bg-[#000000] p-2 font-mono text-[11px] text-[#FCA5A5]">
                      {smell.badCode}
                    </pre>
                    <pre className="overflow-x-auto rounded border border-[#1F1F1F] bg-[#000000] p-2 font-mono text-[11px] text-[#6EE7B7]">
                      {smell.cleanFix}
                    </pre>
                  </div>
                </article>
              );
            })}
          </div>
          {filteredSmells.length > smellVisibleCount && (
            <div className="flex justify-center pt-2">
              <button
                type="button"
                onClick={() => setSmellVisibleCount((c) => c + 10)}
                className="rounded-md border border-[#1F1F1F] bg-[#0A0A0A] px-4 py-2 text-xs text-[#F5F5F5] hover:border-[#404040]"
              >
                Mostrar más ({filteredSmells.length - smellVisibleCount} restantes)
              </button>
            </div>
          )}
        </div>
      )}

      {subTab === 'trees' && (
        <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
          {DECISION_TREES.map((tree) => {
            const st = treeStepMap[tree.id] || { nodeId: tree.rootId, rec: null };
            const node = tree.nodes[st.nodeId];
            return (
              <section key={tree.id} className="rounded-lg border border-[#1F1F1F] bg-[#0A0A0A] p-5">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="text-base font-semibold text-[#F5F5F5]">{tree.title}</h3>
                    <p className="mt-1 text-xs text-[#A3A3A3]">{tree.subtitle}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      setTreeStepMap((prev) => ({
                        ...prev,
                        [tree.id]: { nodeId: tree.rootId, rec: null },
                      }))
                    }
                    className="rounded border border-[#1F1F1F] bg-[#000000] px-2.5 py-1 text-xs text-[#A3A3A3] hover:text-[#F5F5F5]"
                  >
                    Reiniciar
                  </button>
                </div>

                {st.rec ? (
                  <div className="mt-4 rounded-md border border-[#10B981]/50 bg-[#000000] p-4">
                    <div className="text-xs font-semibold text-[#10B981]">Decisión recomendada</div>
                    <p className="mt-2 text-sm text-[#F5F5F5]">{st.rec}</p>
                  </div>
                ) : node ? (
                  <div className="mt-4 space-y-3 rounded-md border border-[#1F1F1F] bg-[#000000] p-4">
                    <div className="text-sm font-medium text-[#F5F5F5]">{node.question}</div>
                    <div className="text-xs text-[#A3A3A3]">{node.context}</div>
                    <div className="flex flex-wrap gap-2 pt-2">
                      <button
                        type="button"
                        onClick={() =>
                          setTreeStepMap((prev) => ({
                            ...prev,
                            [tree.id]: node.yesNextId
                              ? { nodeId: node.yesNextId, rec: null }
                              : { nodeId: st.nodeId, rec: node.yesRecommendation || null },
                          }))
                        }
                        className="rounded-md bg-[#F5F5F5] px-3 py-1.5 text-xs font-medium text-[#000000]"
                      >
                        {node.yesLabel}
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setTreeStepMap((prev) => ({
                            ...prev,
                            [tree.id]: node.noNextId
                              ? { nodeId: node.noNextId, rec: null }
                              : { nodeId: st.nodeId, rec: node.noRecommendation || null },
                          }))
                        }
                        className="rounded-md border border-[#1F1F1F] bg-[#0A0A0A] px-3 py-1.5 text-xs text-[#F5F5F5] hover:border-[#404040]"
                      >
                        {node.noLabel}
                      </button>
                    </div>
                  </div>
                ) : null}
              </section>
            );
          })}
        </div>
      )}

      {subTab === 'glossary' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <section className="space-y-4 rounded-lg border border-[#1F1F1F] bg-[#0A0A0A] p-5">
            <h3 className="text-base font-semibold text-[#F5F5F5]">Glosario Técnico Vivo (Sincronizado)</h3>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const cleanTerm = sanitizePlainText(termInput, 120);
                const cleanDef = sanitizePlainText(defInput, 1000);
                const cleanEx = sanitizeCodeSnippet(exInput, 1000);
                if (!cleanTerm || !cleanDef) return;
                const id = `gl-${Date.now()}`;
                updateLabState((prev) => ({
                  ...prev,
                  glossaryTerms: {
                    ...prev.glossaryTerms,
                    [id]: {
                      id,
                      term: cleanTerm,
                      definition: cleanDef,
                      example: cleanEx,
                      updatedAt: Date.now(),
                    },
                  },
                }));
                setTermInput('');
                setDefInput('');
                setExInput('');
              }}
              className="space-y-2 rounded-md border border-[#1F1F1F] bg-[#000000] p-3"
            >
              <input
                aria-label="Término técnico"
                value={termInput}
                onChange={(e) => setTermInput(e.target.value)}
                placeholder="Nuevo término (ej. Branded Type)"
                className="w-full rounded border border-[#1F1F1F] bg-[#0A0A0A] px-2.5 py-1.5 text-xs text-[#F5F5F5]"
              />
              <input
                aria-label="Definición técnica"
                value={defInput}
                onChange={(e) => setDefInput(e.target.value)}
                placeholder="Definición concisa..."
                className="w-full rounded border border-[#1F1F1F] bg-[#0A0A0A] px-2.5 py-1.5 text-xs text-[#F5F5F5]"
              />
              <input
                aria-label="Ejemplo de código"
                value={exInput}
                onChange={(e) => setExInput(e.target.value)}
                placeholder="Snippet opcional..."
                className="w-full rounded border border-[#1F1F1F] bg-[#0A0A0A] px-2.5 py-1.5 font-mono text-xs text-[#F5F5F5]"
              />
              <button
                type="submit"
                className="rounded-md bg-[#F5F5F5] px-3 py-1.5 text-xs font-medium text-[#000000]"
              >
                Añadir al glosario
              </button>
            </form>
            <div className="space-y-2">
              {allGlossaryTerms.map((g) => {
                const isCustom = Boolean(labState.glossaryTerms?.[g.id]);
                return (
                  <div key={g.id} className="rounded-md border border-[#1F1F1F] bg-[#000000] p-3">
                    <div className="flex items-center justify-between gap-2">
                      <div className="text-sm font-medium text-[#F5F5F5]">
                        {sanitizePlainText(g.term, 120)}
                      </div>
                      {isCustom && (
                        <button
                          type="button"
                          onClick={() =>
                            updateLabState((prev) => {
                              const nextGlossary = { ...prev.glossaryTerms };
                              delete nextGlossary[g.id];
                              return {
                                ...prev,
                                glossaryTerms: nextGlossary,
                                tombstones: {
                                  ...(prev.tombstones || {}),
                                  [`glossary:${g.id}`]: Date.now(),
                                },
                              };
                            })
                          }
                          className="text-[11px] text-[#737373] hover:text-[#EF4444]"
                        >
                          Eliminar
                        </button>
                      )}
                    </div>
                    <p className="mt-1 text-xs text-[#A3A3A3]">
                      {sanitizePlainText(g.definition, 1000)}
                    </p>
                    {g.example && (
                      <pre className="mt-2 overflow-x-auto font-mono text-[11px] text-[#10B981]">
                        {sanitizeCodeSnippet(g.example, 1000)}
                      </pre>
                    )}
                  </div>
                );
              })}
            </div>
          </section>

          <section className="space-y-4 rounded-lg border border-[#1F1F1F] bg-[#0A0A0A] p-5">
            <h3 className="text-base font-semibold text-[#F5F5F5]">Notas Personales de Estudio</h3>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const cleanTitle = sanitizePlainText(noteTitle, 160);
                const cleanBody = sanitizePlainText(noteBody, 4000);
                if (!cleanTitle || !cleanBody) return;
                const id = `note-${Date.now()}`;
                updateLabState((prev) => ({
                  ...prev,
                  notes: {
                    ...prev.notes,
                    [id]: {
                      id,
                      title: cleanTitle,
                      content: cleanBody,
                      updatedAt: Date.now(),
                    },
                  },
                }));
                setNoteTitle('');
                setNoteBody('');
              }}
              className="space-y-2 rounded-md border border-[#1F1F1F] bg-[#000000] p-3"
            >
              <input
                aria-label="Título de la nota"
                value={noteTitle}
                onChange={(e) => setNoteTitle(e.target.value)}
                placeholder="Título (ej. Recordatorio entrevista 3h)"
                className="w-full rounded border border-[#1F1F1F] bg-[#0A0A0A] px-2.5 py-1.5 text-xs text-[#F5F5F5]"
              />
              <textarea
                aria-label="Contenido de la nota"
                value={noteBody}
                onChange={(e) => setNoteBody(e.target.value)}
                rows={3}
                placeholder="Reglas clave, trucos de AST o notas..."
                className="w-full rounded border border-[#1F1F1F] bg-[#0A0A0A] px-2.5 py-1.5 text-xs text-[#F5F5F5]"
              />
              <button
                type="submit"
                className="rounded-md bg-[#F5F5F5] px-3 py-1.5 text-xs font-medium text-[#000000]"
              >
                Guardar nota sincronizada
              </button>
            </form>
            <div className="space-y-2">
              {Object.values(labState.notes || {}).length === 0 ? (
                <div className="rounded-md border border-[#1F1F1F] bg-[#000000] p-4 text-xs text-[#A3A3A3]">
                  Aún no has guardado notas personales. Todo lo que anotes aquí se sincroniza con tu código portátil o cuenta Google.
                </div>
              ) : (
                Object.values(labState.notes)
                  .sort((a, b) => b.updatedAt - a.updatedAt)
                  .map((n) => (
                    <div key={n.id} className="rounded-md border border-[#1F1F1F] bg-[#000000] p-3">
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="font-medium text-[#F5F5F5]">
                          {sanitizePlainText(n.title, 160)}
                        </span>
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-[11px] text-[#737373]">
                            {new Date(n.updatedAt).toLocaleDateString()}
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              updateLabState((prev) => {
                                const nextNotes = { ...prev.notes };
                                delete nextNotes[n.id];
                                return {
                                  ...prev,
                                  notes: nextNotes,
                                  tombstones: {
                                    ...(prev.tombstones || {}),
                                    [`note:${n.id}`]: Date.now(),
                                  },
                                };
                              })
                            }
                            className="text-[11px] text-[#737373] hover:text-[#EF4444]"
                          >
                            Eliminar
                          </button>
                        </div>
                      </div>
                      <p className="mt-1 whitespace-pre-wrap text-xs text-[#A3A3A3]">
                        {sanitizePlainText(n.content, 4000)}
                      </p>
                    </div>
                  ))
              )}
            </div>
          </section>
        </div>
      )}

      {subTab === 'warmup' && (
        <div className="mx-auto max-w-3xl space-y-4 rounded-lg border border-[#1F1F1F] bg-[#0A0A0A] p-6">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h3 className="text-base font-semibold text-[#F5F5F5]">Daily Warmup de 5 Minutos ({todayKey})</h3>
              <p className="text-xs text-[#A3A3A3]">
                3 preguntas situacionales diarias antes de programar sin pistas.
              </p>
            </div>
            <div className="flex items-center gap-3">
              <span className="font-mono text-lg font-semibold tabular-nums text-[#F5F5F5]">
                {formatClock(warmupSecondsLeft)}
              </span>
              <button
                type="button"
                onClick={() => setWarmupRunning((r) => !r)}
                className="rounded-md bg-[#F5F5F5] px-3 py-1.5 text-xs font-medium text-[#000000]"
              >
                {warmupRunning ? 'Pausar' : 'Iniciar 5:00'}
              </button>
            </div>
          </div>

          <div className="space-y-3">
            {warmupCards.map((c, idx) => (
              <div key={c.id} className="rounded-md border border-[#1F1F1F] bg-[#000000] p-4">
                <div className="text-xs text-[#A3A3A3]">
                  0{idx + 1} · {c.category}
                </div>
                <p className="mt-1 text-sm font-medium text-[#F5F5F5]">{c.question}</p>
                {warmupRevealed[c.id] ? (
                  <p className="mt-2 text-xs text-[#10B981]">{c.answer}</p>
                ) : (
                  <button
                    type="button"
                    onClick={() => setWarmupRevealed((prev) => ({ ...prev, [c.id]: true }))}
                    className="mt-2 text-xs text-[#A3A3A3] underline hover:text-[#F5F5F5]"
                  >
                    Comprobar criterio
                  </button>
                )}
              </div>
            ))}
          </div>

          <div className="flex items-center justify-between border-t border-[#1F1F1F] pt-4">
            <span className="text-xs text-[#A3A3A3]">
              {labState.dailyWarmupsCompleted[todayKey]
                ? 'Warmup de hoy completado.'
                : 'Marca el bloque al terminar las 3 respuestas mentales.'}
            </span>
            <button
              type="button"
              onClick={() =>
                updateLabState((prev) => ({
                  ...prev,
                  dailyWarmupsCompleted: {
                    ...prev.dailyWarmupsCompleted,
                    [todayKey]: Date.now(),
                  },
                }))
              }
              className="rounded-md bg-[#10B981] px-4 py-2 text-xs font-semibold text-[#000000]"
            >
              Completar Warmup de hoy
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
