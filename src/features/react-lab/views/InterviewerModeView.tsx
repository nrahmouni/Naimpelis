import React, { useState } from 'react';
import {
  CONTROLLED_INTERVIEW_SCENARIOS,
  INTERVIEWER_PERSONAS,
  createInterviewSession,
  evaluateCandidateTurn,
  type EvaluationVerdict,
  type InterviewSession,
  type InterviewerPersonaId,
} from '../engine/interviewerEngine';

const VERDICT_BADGES: Record<EvaluationVerdict, { label: string; bg: string; text: string }> = {
  correct: {
    label: 'Respuesta Correcta',
    bg: 'bg-emerald-950/70 border-emerald-700/50',
    text: 'text-emerald-300',
  },
  partial: {
    label: 'Parcialmente Correcta',
    bg: 'bg-amber-950/70 border-amber-700/50',
    text: 'text-amber-300',
  },
  incorrect: {
    label: 'Respuesta Incorrecta',
    bg: 'bg-red-950/70 border-red-700/50',
    text: 'text-red-300',
  },
  overengineered: {
    label: 'Técnicamente Válida pero Innecesariamente Compleja',
    bg: 'bg-purple-950/70 border-purple-700/50',
    text: 'text-purple-300',
  },
};

export const InterviewerModeView: React.FC = () => {
  const [selectedPersonaId, setSelectedPersonaId] = useState<InterviewerPersonaId>('friendly-mid');
  const [selectedScenarioId, setSelectedScenarioId] = useState<string>(
    CONTROLLED_INTERVIEW_SCENARIOS[0]!.id
  );
  const [session, setSession] = useState<InterviewSession>(() =>
    createInterviewSession('friendly-mid', CONTROLLED_INTERVIEW_SCENARIOS[0]!.id)
  );

  const [candidateText, setCandidateText] = useState<string>('');
  const [candidateCode, setCandidateCode] = useState<string>('');
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [showCodeInput, setShowCodeInput] = useState<boolean>(false);

  const handleStartNewSession = (personaId: InterviewerPersonaId, scenarioId: string) => {
    setSelectedPersonaId(personaId);
    setSelectedScenarioId(scenarioId);
    setSession(createInterviewSession(personaId, scenarioId));
    setCandidateText('');
    setCandidateCode('');
  };

  const handleSendResponse = (e: React.FormEvent) => {
    e.preventDefault();
    if (!candidateText.trim() && !candidateCode.trim()) return;
    setIsSubmitting(true);

    try {
      const { session: nextSession } = evaluateCandidateTurn(session, candidateText, candidateCode);
      setSession(nextSession);
      setCandidateText('');
      setCandidateCode('');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header Info */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-zinc-800 bg-zinc-950/80 p-5">
        <div>
          <div className="flex items-center gap-2">
            <span className="flex h-2.5 w-2.5 rounded-full bg-blue-500 animate-pulse" />
            <h1 className="text-lg font-semibold tracking-tight text-zinc-100">
              Interviewer Mode — Entrevistador Técnico
            </h1>
          </div>
          <p className="mt-1 text-xs text-zinc-400">
            Simula una entrevista técnica en vivo con 4 roles de evaluador, feedback en tiempo real sin spoilers y profundización en decisiones.
          </p>
        </div>

        <div className="flex items-center gap-3">
          <span className="rounded-md border border-zinc-800 bg-zinc-900 px-3 py-1.5 font-mono text-xs text-zinc-300">
            Fase actual: {session.stage}
          </span>
          {session.finalScore !== undefined && (
            <span className="rounded-md border border-emerald-800/40 bg-emerald-950/50 px-3 py-1.5 font-mono text-xs font-semibold text-emerald-400">
              Puntuación: {session.finalScore}/100
            </span>
          )}
        </div>
      </div>

      {/* Persona and Scenario Selector Bar */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {/* Persona Selector */}
        <div className="rounded-xl border border-zinc-800 bg-zinc-950 p-4">
          <label className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
            Selecciona el Entrevistador:
          </label>
          <div className="mt-2 grid grid-cols-2 gap-2">
            {(Object.keys(INTERVIEWER_PERSONAS) as InterviewerPersonaId[]).map((pid) => {
              const p = INTERVIEWER_PERSONAS[pid];
              const active = selectedPersonaId === pid;
              return (
                <button
                  key={pid}
                  type="button"
                  onClick={() => handleStartNewSession(pid, selectedScenarioId)}
                  className={`rounded-lg border p-2.5 text-left transition-all ${
                    active
                      ? 'border-zinc-300 bg-zinc-900 shadow-sm'
                      : 'border-zinc-850 bg-zinc-950/60 hover:border-zinc-750'
                  }`}
                >
                  <div className="flex items-center gap-2">
                    <span className={`h-2.5 w-2.5 rounded-full ${p.avatarColor}`} />
                    <span className="text-xs font-semibold text-zinc-200">{p.name}</span>
                  </div>
                  <div className="text-[11px] text-zinc-400">{p.role}</div>
                  <div className="mt-1 text-[10px] text-zinc-500 line-clamp-1">{p.tone}</div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Scenario Selector */}
        <div className="rounded-xl border border-zinc-800 bg-zinc-950 p-4">
          <label className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
            Escenario Técnico:
          </label>
          <div className="mt-2 space-y-2">
            {CONTROLLED_INTERVIEW_SCENARIOS.map((sc) => {
              const active = selectedScenarioId === sc.id;
              return (
                <button
                  key={sc.id}
                  type="button"
                  onClick={() => handleStartNewSession(selectedPersonaId, sc.id)}
                  className={`w-full rounded-lg border p-2.5 text-left transition-all ${
                    active
                      ? 'border-zinc-300 bg-zinc-900'
                      : 'border-zinc-850 bg-zinc-950/60 hover:border-zinc-750'
                  }`}
                >
                  <div className="text-xs font-semibold text-zinc-200">{sc.title}</div>
                  <div className="text-[11px] text-zinc-400">{sc.topic}</div>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Dialogue Transcript Panel */}
      <div className="rounded-xl border border-zinc-800 bg-zinc-950 overflow-hidden">
        <div className="border-b border-zinc-800 bg-zinc-900/60 px-5 py-3 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span className={`h-2 w-2 rounded-full ${session.persona.avatarColor}`} />
            <span className="text-xs font-semibold text-zinc-200">{session.persona.name}</span>
            <span className="text-[11px] text-zinc-400">({session.persona.role})</span>
          </div>
          <button
            type="button"
            onClick={() => handleStartNewSession(selectedPersonaId, selectedScenarioId)}
            className="text-xs text-zinc-400 hover:text-zinc-200 underline"
          >
            Reiniciar conversación
          </button>
        </div>

        {/* Messages */}
        <div className="p-5 space-y-5 max-h-[600px] overflow-y-auto">
          {session.transcript.map((msg) => {
            const isInterviewer = msg.sender === 'interviewer';
            return (
              <div
                key={msg.id}
                className={`flex flex-col ${isInterviewer ? 'items-start' : 'items-end'}`}
              >
                <div
                  className={`max-w-[85%] rounded-2xl p-4 text-xs leading-relaxed ${
                    isInterviewer
                      ? 'bg-zinc-900 text-zinc-200 border border-zinc-800'
                      : 'bg-zinc-100 text-zinc-950 font-medium'
                  }`}
                >
                  <div className="mb-1 flex items-center justify-between gap-3 text-[10px] opacity-60">
                    <span>{isInterviewer ? session.persona.name : 'Tú (Candidato)'}</span>
                    <span>{new Date(msg.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
                  </div>

                  <p className="whitespace-pre-wrap">{msg.text}</p>

                  {/* Optional code snippet */}
                  {msg.codeSnippet && (
                    <pre className="mt-3 overflow-x-auto rounded-lg bg-zinc-950 p-3 font-mono text-[11px] text-zinc-300 border border-zinc-800">
                      <code>{msg.codeSnippet}</code>
                    </pre>
                  )}

                  {/* Evaluation badge if this message was graded */}
                  {msg.evaluation && (
                    <div
                      className={`mt-3 rounded-lg border p-3 ${
                        VERDICT_BADGES[msg.evaluation.verdict].bg
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span
                          className={`font-semibold text-[11px] ${
                            VERDICT_BADGES[msg.evaluation.verdict].text
                          }`}
                        >
                          {VERDICT_BADGES[msg.evaluation.verdict].label}
                        </span>
                        <span className="font-mono text-[11px] text-zinc-300">
                          {msg.evaluation.score}/100 pts
                        </span>
                      </div>
                      <p className="mt-1 text-[11px] text-zinc-300">
                        {msg.evaluation.feedback}
                      </p>
                      {msg.evaluation.missingPoints.length > 0 && (
                        <div className="mt-2 text-[10px] text-zinc-400">
                          <span className="font-semibold text-zinc-300">Puntos a mejorar: </span>
                          {msg.evaluation.missingPoints.join(', ')}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        {/* Input area */}
        {session.stage !== 'completed' ? (
          <form onSubmit={handleSendResponse} className="border-t border-zinc-800 bg-zinc-900/60 p-4 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-zinc-300">
                Tu respuesta técnica ({session.persona.name} está esperando):
              </span>
              <button
                type="button"
                onClick={() => setShowCodeInput((s) => !s)}
                className="text-xs text-zinc-400 hover:text-zinc-200 underline"
              >
                {showCodeInput ? 'Ocultar bloque de código' : '+ Añadir código'}
              </button>
            </div>

            <textarea
              value={candidateText}
              onChange={(e) => setCandidateText(e.target.value)}
              placeholder="Explica tu razonamiento, estructuras de datos, manejo de errores o trade-offs..."
              rows={3}
              className="w-full rounded-lg border border-zinc-800 bg-zinc-950 p-3 text-xs text-zinc-200 placeholder-zinc-500 focus:border-zinc-500 focus:outline-none"
            />

            {showCodeInput && (
              <textarea
                value={candidateCode}
                onChange={(e) => setCandidateCode(e.target.value)}
                placeholder="// Escribe aquí tu código TypeScript / React..."
                rows={4}
                className="w-full rounded-lg border border-zinc-800 bg-zinc-950 p-3 font-mono text-xs text-zinc-200 placeholder-zinc-600 focus:border-zinc-500 focus:outline-none"
              />
            )}

            <div className="flex items-center justify-between">
              <span className="text-[11px] text-zinc-500">
                Responde con claridad. La evaluación analiza invariantes, complejidad y buenas prácticas.
              </span>
              <button
                type="submit"
                disabled={isSubmitting || (!candidateText.trim() && !candidateCode.trim())}
                className="rounded-lg bg-zinc-100 px-5 py-2 text-xs font-semibold text-zinc-950 hover:bg-white disabled:opacity-50 transition-colors"
              >
                {isSubmitting ? 'Evaluando...' : 'Enviar Respuesta'}
              </button>
            </div>
          </form>
        ) : (
          <div className="border-t border-zinc-800 bg-zinc-900/80 p-5 text-center space-y-3">
            <h3 className="text-sm font-semibold text-zinc-100">
              Entrevista Finalizada — Acta de Evaluación
            </h3>
            <p className="text-xs text-zinc-400 max-w-xl mx-auto">
              Has completado todos los turnos con {session.persona.name}. Puntuación final obtenida: <strong className="text-emerald-400">{session.finalScore}/100</strong>.
            </p>
            <div className="mt-3 rounded-lg border border-zinc-800 bg-zinc-950 p-4 max-w-2xl mx-auto text-left text-xs text-zinc-300">
              <span className="font-semibold text-zinc-200">Resumen y Solución de Referencia:</span>
              <p className="mt-1 leading-relaxed text-zinc-400">
                {session.scenario.referenceSummaryDebrief}
              </p>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
