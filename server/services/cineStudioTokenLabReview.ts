import { parseExternalRecapScriptJson } from '../../shared/studioChatPrompt.ts';

const criteria = ['Bajo', 'Medio', 'Alto'];
const questions = {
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
  const key = process.env.CINESTUDIO_TOKENLAB_API_KEY?.trim();
  if (!key) throw new Error('AMD Token Lab todavía no está configurado.');
  const response = await fetch('https://api.tokenlab.amd.com/v1/systemone', {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' },
    signal,
    body: JSON.stringify({ model: 'Clef', state, questions }),
  });
  if (!response.ok) {
    await response.body?.cancel().catch(() => {});
    if (response.status === 429) throw new Error('AMD alcanzó su cuota de revisión. Inténtalo más tarde.');
    if (response.status === 401 || response.status === 403) throw new Error('AMD rechazó la clave de revisión.');
    throw new Error('AMD no está disponible para revisar el guion ahora.');
  }
  const result = await response.json() as { answers?: Record<string, { confidence?: number; probabilities?: Record<string, number> }> };
  return Object.keys(questions).map(id => {
    const answer = result.answers?.[id];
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
