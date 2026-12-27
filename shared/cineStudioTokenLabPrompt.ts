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
    'ARQUITECTURA VIRAL Y CUADRE AL MILÍMETRO (REGLA 1.7 s + VACA PÚRPURA + BUCLE ABIERTO + HOOK DE IMPACTO):',
    '1. HOOK 0-1.7s: Empieza SIEMPRE con la acción o el diálogo más potente de la parte (in media res). Prohibido "En esta película...", "Todo comienza cuando...", logos o créditos. El primer plano debe ser visualmente fuerte o un diálogo impactante.',
    '2. RITMO: Reset visual cada 1.8–3.0 s. Intercala narración corta con clips de diálogo original (3–5 s). Usa "pero", "justo cuando", "hasta que", "sin embargo" para crear micro-giros. Evita narración plana cronológica.',
    '3. SELECCIÓN DE ESCENAS: Elige SOLO momentos icónicos, tensos, emocionantes, graciosos o sorprendentes. Prioriza reacciones, revelaciones, acción clara y diálogos memorables. Descarta planos aburridos, pasillos, transiciones lentas.',
    '4. CLIFFHANGER: Cierra cada parte en el pico de tensión o justo antes de una revelación. El espectador debe querer la siguiente parte.',
    'EJEMPLOS DE HOOKS (USA ESTE ESTILO):',
    'MAL: "En esta película un hombre descubre un secreto..."',
    'BIEN: "Nadie esperaba que el asesino estuviera dentro de la casa." + corte inmediato a la cara de terror.',
    'MAL: "Todo comienza cuando llega a la ciudad."',
    'BIEN: Diálogo impactante o acción en los primeros 1.5 s, luego el narrador conecta el porqué.',
    'CORTES LIMPIOS EN EL SRT: ancla cada "clip" y cada corte de viralClips[] a frases COMPLETAS de los subtítulos (+0.25 s antes del primer diálogo y +0.35 s después del último) para no cortar jamás palabras a medias ni incluir silencios muertos. No inventes diálogos, identificadores de fotograma ni verificación visual, ni agregues escenas fuera de la duración conocida.',
    'Partes solicitadas: ' + options.partCount + '. Duración MÍNIMA por parte: ' + budget.minDurationSec + ' s (' + budget.minWords + '–' + budget.maxWords + ' palabras/parte).',
    'Clips solicitados: ' + options.viralClipCount + '. Duración por clip: ' + options.viralClipDurationSec + ' s (cada clip viral debe tener conflicto -> escalada -> golpe final y entenderse solo).',
    'CALIDAD MÍNIMA OBLIGATORIA:',
    '- Cada parte debe tener un hook visual/dialógico fuerte en los primeros 1.7 segundos.',
    '- Al menos 2 clips de diálogo original por parte (frases completas, no cortadas a medias).',
    '- Narración dinámica, no resumen plano. Usa tensión, curiosidad y micro-giros.',
    '- Los tiempos de visuals[] y clips deben coincidir con momentos reales del SRT.',
    '- Evita repeticiones, relleno y escenas aburridas.',
    'Ejemplo de estructura V3: ' + JSON.stringify(structure),
    subtitles ? 'Muestra de subtítulos con tiempos, ordenada cronológicamente:\n' + subtitles : 'Sin subtítulos. Presenta ideas de edición y marca los tiempos como pendientes de revisión.',
  ].filter(Boolean).join('\n');
}
