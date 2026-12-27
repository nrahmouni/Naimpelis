import {
  buildCineStudioV3MinimalExample,
  computeCineStudioPartDurationBudget,
} from './cineStudioV3.ts';

type ExampleOptions = NonNullable<Parameters<typeof buildCineStudioV3MinimalExample>[0]>;

function sampleTimedSubtitles(srt: string): string {
  const cues = srt.trim().split(/\r?\n\s*\r?\n/).flatMap(block => {
    const lines = block.split(/\r?\n/);
    const timestamp = lines.findIndex(line => line.includes('-->'));
    if (timestamp < 0) return [];
    return [lines[timestamp].trim() + ' ' + lines.slice(timestamp + 1).join(' ').trim().slice(0, 95)];
  });
  const selected = new Set<number>();
  const span = Math.min(7, cues.length);
  for (let section = 0; section < 5; section++) {
    const start = Math.floor((cues.length - span) * section / 4);
    for (let offset = 0; offset < span; offset++) selected.add(start + offset);
  }
  return [...selected].sort((a, b) => a - b).map(index => cues[index]).join('\n').slice(0, 5200);
}

export function buildTokenLabStudioPrompt(
  options: ExampleOptions & { partCount: number; viralClipCount: number; viralClipDurationSec: number; spoilerFree: boolean },
  srt: string
): string {
  const subtitles = sampleTimedSubtitles(srt);
  const example = buildCineStudioV3MinimalExample(options);
  const targetPartSec = options.targetPartDurationSec ?? 55;
  const budget = computeCineStudioPartDurationBudget({
    targetDurationSec: targetPartSec,
    targetNarrationRatio: options.targetNarrationRatio ?? 0.78,
    exportProfile: options.exportProfile,
    language: options.dubbingVariant || options.lang,
  });
  const structure = {
    schemaVersion: example.schemaVersion,
    movie: example.movie,
    year: options.year,
    language: example.language,
    sourceReference: options.durationMs ? example.sourceReference : { mode: 'srt_only_limited' },
    style: example.style,
    voice: { voiceId: example.voice?.voiceId, speed: budget.recommendedVoiceSpeed },
    captions: { style: options.captionPreset },
    export: {
      exportProfile: options.exportProfile,
      qualityProfile: 'balanced',
      fps: 30,
      hideMovieTitleInSeo: options.hideMovieTitleInSeo,
    },
    parts: options.partCount ? [{
      part: 1,
      hookTitle: 'Gancho',
      targetDuration: targetPartSec,
      segments: [
        { id: 'p1_s1', type: 'narrator', text: 'Narración', visuals: [{ start: 'HH:MM:SS.mmm', end: 'HH:MM:SS.mmm' }] },
        { id: 'p1_s2', type: 'clip', start: 'HH:MM:SS.mmm', end: 'HH:MM:SS.mmm', dialogue: 'Diálogo real' },
      ],
      cliffhanger: 'Cierre',
    }] : [],
    ...(options.viralClipCount ? { viralClips: [{
      id: 'v1', rank: 1, title: 'Título', hookTitle: 'Gancho',
      cuts: [{ start: 'HH:MM:SS.mmm', end: 'HH:MM:SS.mmm' }],
    }] } : {}),
  };
  return [
    'Crea un borrador CineStudio V3 de alto impacto viral para TikTok/Reels. El ejemplo define los campos y el estilo. Sustituye todo su contenido de muestra por contenido real del título indicado.',
    'Devuelve solo JSON válido y compacto, en una línea. Utiliza únicamente los campos del ejemplo. No añadas metadatos de cámara, verificación, SEO ni explicaciones.',
    `REGLA OBLIGATORIA DE DURACIÓN MÍNIMA: cada parte debe durar MÍNIMO ${budget.minDurationSec} s (objetivo ideal ${budget.idealMinSec}–${budget.idealMaxSec} s, NUNCA menos de ${budget.minDurationSec} s). Incluye entre 4 y 7 segmentos de narración (total ${budget.minWords}–${budget.maxWords} palabras por parte) intercalados con 2–3 bloques "clip" con diálogo original (3–5 s cada uno). La suma de todos los planos visuals[] + clips de cada parte DEBE ser >= ${budget.minDurationSec} s.`,
    'ARQUITECTURA VIRAL Y CUADRE AL MILÍMETRO (REGLA 1.7 s + VACA PÚRPURA + BUCLE ABIERTO): selecciona los momentos más icónicos, tensos, sorprendentes o emotivos de la obra y localiza sus frases exactas en los subtítulos adjuntos. La gente hace scroll cada 1.7 s: abre cada parte en 0–1.7 s mostrando acción o un dilema contraintuitivo ("muestra, no expliques"; cero clichés "En esta película..." o "Todo comienza cuando..."), mantén un bucle abierto de curiosidad (retrasa la respuesta final para disparar el Watch Time), avanza en causa-efecto ("pero", "justo cuando") con micro-giros cada 10–15 s y cierra en un cliffhanger tenso. Nunca repitas en el narrador lo que dice el clip.',
    'CORTES LIMPIOS EN EL SRT: ancla cada "clip" y cada corte de viralClips[] a frases COMPLETAS de los subtítulos (+0.25 s antes del primer diálogo y +0.35 s después del último) para no cortar jamás palabras a medias ni incluir silencios muertos. No inventes diálogos, identificadores de fotograma ni verificación visual, ni agregues escenas fuera de la duración conocida.',
    'Partes solicitadas: ' + options.partCount + '. Duración MÍNIMA por parte: ' + budget.minDurationSec + ' s (' + budget.minWords + '–' + budget.maxWords + ' palabras/parte).',
    'Clips solicitados: ' + options.viralClipCount + '. Duración por clip: ' + options.viralClipDurationSec + ' s (cada clip viral debe tener conflicto -> escalada -> golpe final y entenderse solo).',
    options.spoilerFree ? 'Evita spoilers importantes.' : '',
    'Ejemplo de estructura V3: ' + JSON.stringify(structure),
    subtitles ? 'Muestra de subtítulos con tiempos, ordenada cronológicamente:\n' + subtitles : 'Sin subtítulos. Presenta ideas de edición y marca los tiempos como pendientes de revisión.',
  ].filter(Boolean).join('\n');
}
