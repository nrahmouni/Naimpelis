import { describe, it, expect } from 'vitest';
import {
  CONTROLLED_INTERVIEW_SCENARIOS,
  INTERVIEWER_PERSONAS,
  createInterviewSession,
  evaluateCandidateTurn,
  type InterviewerPersonaId,
} from '../src/features/react-lab/engine/interviewerEngine';

describe('Interviewer Mode Engine', () => {
  it('contiene las 4 personas requeridas con atributos definidos', () => {
    const requiredPersonas: InterviewerPersonaId[] = [
      'friendly-mid',
      'strict-senior',
      'staff-engineer',
      'architecture-reviewer',
    ];

    for (const pid of requiredPersonas) {
      const p = INTERVIEWER_PERSONAS[pid];
      expect(p).toBeDefined();
      expect(p.name).toBeTruthy();
      expect(p.role).toBeTruthy();
      expect(p.tone).toBeTruthy();
      expect(p.description).toBeTruthy();
      expect(p.strictness).toBeGreaterThanOrEqual(1);
    }
  });

  it('clasifica respuestas en los 4 veredictos requeridos', () => {
    const session = createInterviewSession('strict-senior', 'concurrency-race-search');

    // 1. Correct: contains required concepts (abortcontroller, cleanup, signal, debounce, loading, error, status)
    const resCorrect = evaluateCandidateTurn(
      session,
      'Utilizo AbortController con signal en el fetch y lo aborto en el cleanup del useEffect. Manejo debounce con timer y estados de loading, error y status.',
      'function useSearch() { const c = new AbortController(); return () => c.abort(); }'
    );
    expect(resCorrect.evaluation.verdict).toBe('correct');
    expect(resCorrect.evaluation.score).toBeGreaterThanOrEqual(70);

    // 2. Partial: missing cancellation / cleanup
    const resPartial = evaluateCandidateTurn(
      session,
      'Manejo el estado con loading y status para mostrar un spinner mientras llega la respuesta.'
    );
    expect(resPartial.evaluation.verdict).toBe('partial');
    expect(resPartial.evaluation.score).toBeLessThan(75);

    // 3. Overengineered: brings unnecessary massive frameworks
    const resOverengineered = evaluateCandidateTurn(
      session,
      'Monto un microfrontend con redux, rxjs, xstate y workers dedicados para procesar el abortcontroller y los eventos de loading con signal y cleanup.'
    );
    expect(resOverengineered.evaluation.verdict).toBe('overengineered');

    // 4. Incorrect: empty or irrelevant
    const resIncorrect = evaluateCandidateTurn(session, 'No sé cómo resolverlo');
    expect(resIncorrect.evaluation.verdict).toBe('incorrect');
    expect(resIncorrect.evaluation.score).toBeLessThanOrEqual(40);
  });

  it('progresa a través de los turnos multi-etapa sin revelar soluciones tempranas', () => {
    let session = createInterviewSession('friendly-mid', 'concurrency-race-search');
    expect(session.stage).toBe('initial-problem');

    // Turn 1 -> justification
    const turn1 = evaluateCandidateTurn(session, 'Uso abortcontroller y debounce con cleanup para loading y status');
    session = turn1.session;
    expect(session.stage).toBe('justification');
    expect(turn1.nextInterviewerMessage.text).toContain(session.scenario.decisionJustificationPrompt);

    // Turn 2 -> extra-constraint
    const turn2 = evaluateCandidateTurn(session, 'Porque abortar cancela la conexión HTTP a nivel de red');
    session = turn2.session;
    expect(session.stage).toBe('extra-constraint');

    // Turn 3 -> complexity-analysis
    const turn3 = evaluateCandidateTurn(session, 'Reinicio el estado a vacío y aborto peticiones en vuelo');
    session = turn3.session;
    expect(session.stage).toBe('complexity-analysis');

    // Turn 4 -> testing-challenge
    const turn4 = evaluateCandidateTurn(session, 'Complejidad O(1) en el cliente y 1 petición en vuelo a la vez');
    session = turn4.session;
    expect(session.stage).toBe('testing-challenge');

    // Turn 5 -> completed
    const turn5 = evaluateCandidateTurn(session, 'Test con fake timers simulando retardo de 500ms y verificación de orden');
    session = turn5.session;
    expect(session.stage).toBe('completed');
    expect(session.endTime).toBeDefined();
    expect(session.finalScore).toBeDefined();
  });
});
