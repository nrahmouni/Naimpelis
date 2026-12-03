import { CHALLENGES_CATALOG } from './challengesPart2';
import {
  CODE_SMELLS_20,
  DECISION_TREES,
  DEFAULT_GLOSSARY,
  DIAGNOSTIC_QUIZ_10,
  FLASHCARDS_30,
  PLAYBOOKS,
} from './learnContent';

export interface ContentValidationResult {
  ok: boolean;
  errors: string[];
  counts: {
    playbooks: number;
    flashcards: number;
    smells: number;
    decisionTrees: number;
    glossary: number;
    diagnosticQuiz: number;
    challenges: number;
  };
}

function checkUniqueIds(items: ReadonlyArray<{ id: string }>, label: string, errors: string[]): void {
  const seen = new Set<string>();
  for (const item of items) {
    if (!item.id || !item.id.trim()) {
      errors.push(`${label}: elemento con id vacío`);
      continue;
    }
    if (seen.has(item.id)) {
      errors.push(`${label}: id duplicado "${item.id}"`);
    }
    seen.add(item.id);
  }
}

export function validateReactLabContent(): ContentValidationResult {
  const errors: string[] = [];

  if (PLAYBOOKS.length !== 6) errors.push(`PLAYBOOKS debe tener 6 elementos, tiene ${PLAYBOOKS.length}`);
  if (FLASHCARDS_30.length !== 30) errors.push(`FLASHCARDS_30 debe tener 30 elementos, tiene ${FLASHCARDS_30.length}`);
  if (CODE_SMELLS_20.length !== 20) errors.push(`CODE_SMELLS_20 debe tener 20 elementos, tiene ${CODE_SMELLS_20.length}`);
  if (DECISION_TREES.length < 2) errors.push(`DECISION_TREES debe tener >=2 árboles, tiene ${DECISION_TREES.length}`);
  if (DIAGNOSTIC_QUIZ_10.length !== 10) errors.push(`DIAGNOSTIC_QUIZ_10 debe tener 10 preguntas, tiene ${DIAGNOSTIC_QUIZ_10.length}`);
  if (CHALLENGES_CATALOG.length !== 30) errors.push(`CHALLENGES_CATALOG debe tener 30 retos, tiene ${CHALLENGES_CATALOG.length}`);
  CHALLENGES_CATALOG.forEach((ch, idx) => {
    if (ch.number !== idx + 1) {
      errors.push(`Reto ${ch.id}: number=${ch.number} esperado=${idx + 1}`);
    }
  });

  checkUniqueIds(PLAYBOOKS, 'PLAYBOOKS', errors);
  checkUniqueIds(FLASHCARDS_30, 'FLASHCARDS_30', errors);
  checkUniqueIds(CODE_SMELLS_20, 'CODE_SMELLS_20', errors);
  checkUniqueIds(DECISION_TREES, 'DECISION_TREES', errors);
  checkUniqueIds(DEFAULT_GLOSSARY, 'DEFAULT_GLOSSARY', errors);
  checkUniqueIds(DIAGNOSTIC_QUIZ_10, 'DIAGNOSTIC_QUIZ_10', errors);
  checkUniqueIds(CHALLENGES_CATALOG, 'CHALLENGES_CATALOG', errors);

  for (const pb of PLAYBOOKS) {
    if (Object.keys(pb.breakAndFixStarter).length === 0) {
      errors.push(`Playbook ${pb.id} no tiene breakAndFixStarter`);
    }
    if (Object.keys(pb.breakAndFixSolution).length === 0) {
      errors.push(`Playbook ${pb.id} no tiene breakAndFixSolution`);
    }
    if (JSON.stringify(pb.breakAndFixStarter) === JSON.stringify(pb.breakAndFixSolution)) {
      errors.push(`Playbook ${pb.id}: starter y solution son idénticos`);
    }
  }

  for (const q of DIAGNOSTIC_QUIZ_10) {
    if (q.correctIndex < 0 || q.correctIndex >= q.options.length) {
      errors.push(`DiagnosticQuiz ${q.id}: correctIndex fuera de rango`);
    }
  }

  for (const c of CHALLENGES_CATALOG) {
    if (!c.starterFiles[c.entryFile]) errors.push(`Reto ${c.id}: falta entryFile ${c.entryFile} en starterFiles`);
    if (!c.starterFiles[c.testFile]) errors.push(`Reto ${c.id}: falta testFile ${c.testFile} en starterFiles`);
    if (!c.referenceSolutionFiles[c.entryFile]) errors.push(`Reto ${c.id}: falta entryFile ${c.entryFile} en referenceSolutionFiles`);
    if (!c.referenceSolutionFiles[c.testFile]) errors.push(`Reto ${c.id}: falta testFile ${c.testFile} en referenceSolutionFiles`);
    if (JSON.stringify(c.starterFiles) === JSON.stringify(c.referenceSolutionFiles)) {
      errors.push(`Reto ${c.id}: starterFiles es idéntico a referenceSolutionFiles`);
    }
    if (!c.hiddenTests || !c.hiddenTests.trim()) {
      errors.push(`Reto ${c.id}: hiddenTests vacío`);
    }
    if (!c.oralQuestions || c.oralQuestions.length !== 2) {
      errors.push(`Reto ${c.id}: debe incluir exactamente 2 preguntas orales`);
    }
    const weightSum = (c.rubric || []).reduce((acc, r) => acc + r.weight, 0);
    if (weightSum !== 100) {
      errors.push(`Reto ${c.id}: suma de rúbrica es ${weightSum} (debe ser 100)`);
    }
  }

  return {
    ok: errors.length === 0,
    errors,
    counts: {
      playbooks: PLAYBOOKS.length,
      flashcards: FLASHCARDS_30.length,
      smells: CODE_SMELLS_20.length,
      decisionTrees: DECISION_TREES.length,
      glossary: DEFAULT_GLOSSARY.length,
      diagnosticQuiz: DIAGNOSTIC_QUIZ_10.length,
      challenges: CHALLENGES_CATALOG.length,
    },
  };
}
