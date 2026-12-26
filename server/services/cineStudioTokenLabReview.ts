import { amdDecide, type AmdQuestion } from './amdTokenLab.ts';
import { parseExternalRecapScriptJson } from '../../shared/studioChatPrompt.ts';

const criteria = ['Bajo', 'Medio', 'Alto'];
const questions: Record<string, AmdQuestion> = {
  hook: { type: 'score', instructions: 'Evalúa la fuerza del gancho inicial de las partes y clips.', criteria },
  clarity: { type: 'score', instructions: 'Evalúa si las partes y clips se entienden por sí solos.', criteria },
  spoilers: { type: 'score', instructions: 'Evalúa el riesgo de que el borrador revele giros importantes. Si faltan datos sobre la obra, expresa incertidumbre.', criteria },
};

export function buildTokenLabReviewState(raw: string) {
  const script = parseExternalRecapScriptJson(raw);
  if (!script.parts.length && !script.viralClips?.length) throw new Error('El guion está vacío.');
  return {
    movie: script.movie.slice(0, 100),
    parts: script.parts.slice(0, 6).map(part => ({
      hook: part.hookTitle.slice(0, 100),
      narration: part.segments.map(segment => segment.text || segment.dialogue).filter(Boolean).join(' ').slice(0, 420),
      ending: part.cliffhanger.slice(0, 120),
    })),
    clips: script.viralClips?.slice(0, 5).map(clip => ({
      title: clip.title.slice(0, 100),
      hook: clip.hookTitle?.slice(0, 100),
      angle: clip.viralAngle?.slice(0, 120),
    })),
  };
}

export async function reviewTokenLabScript(state: ReturnType<typeof buildTokenLabReviewState>, signal: AbortSignal) {
  const answers = await amdDecide(state, questions, signal);
  return Object.keys(questions).map(id => {
    const answer = answers[id];
    const probabilities = criteria.map((_, index) => answer?.probabilities?.[String(index)]);
    if (!probabilities.every(value => typeof value === 'number' && value >= 0 && value <= 1)) {
      throw new Error('AMD devolvió una revisión incompleta.');
    }
    const index = probabilities.reduce<number>((best, value, i) => value! > probabilities[best]! ? i : best, 0);
    const confidence = answer?.confidence;
    return {
      id,
      level: criteria[index],
      confidence: typeof confidence === 'number' && confidence >= 0 && confidence <= 1 ? confidence : null,
    };
  });
}
