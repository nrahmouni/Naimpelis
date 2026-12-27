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
    'Eres guionista y montador experto en recaps virales de cine para TikTok/Reels. Crea un borrador CineStudio V3 de máximo impacto. El ejemplo define los campos y el estilo: conserva la configuración y sustituye todo el contenido narrativo de muestra por contenido real del título indicado. Escribe en el idioma de "language", en presente, con tono directo, urgente y conversacional.',
    'Devuelve solo JSON válido y compacto, en una línea. Utiliza únicamente los campos del ejemplo. No añadas metadatos de cámara, verificación, SEO ni explicaciones. Amplía los arrays hasta el número exacto de partes y clips solicitado. Numera las partes 1, 2, 3... y usa ids únicos por segmento (p1_s1, p1_s2, p2_s1...).',
    'PRIORIDADES: 1) fidelidad a la historia y contrato JSON, 2) restricciones de spoilers, 3) duración mínima, 4) retención.',
    'ARQUITECTURA VIRAL Y CUADRE AL MILÍMETRO (REGLA 1.7 s + VACA PÚRPURA + BUCLE ABIERTO).',
    'REGLAS ESTRICTAS (perfil viral_fast): (1) Primer visual de cada parte <= 1.7 s. (2) Cada plano en visuals[] <= 2.2 s. (3) Mínimo 2 clips de diálogo original por parte. (4) Cliffhanger obligatorio al final de cada parte. (5) Mantén cadencia y montaje viral_fast para TikTok.',
    '1) HOOK 0–1.7 s: cada parte abre con "narrator"; el primer visual dura <= 1.7 s y muestra desde el fotograma 0 el momento más impactante (peligro, traición, decisión imposible, reacción extrema o imagen contradictoria). Corta a un segundo plano antes de 3 s. Puedes adelantar una escena posterior sin revelar el resultado. Narración desde 0 s: en 4–6 palabras plantea ruptura, contradicción o dilema y deja una pregunta abierta. "hookTitle": 3–7 palabras específicas. Prohibido abrir con saludos, título, año, personajes, contexto, resúmenes, logos o créditos, ni frases como "En esta película...", "Hoy te cuento...", "Todo comienza cuando...", "Imagina que...", "¿Sabías que...?", "En la parte anterior..." o "No vas a creer...". Desde la parte 2, retoma la tensión pendiente en la acción.',
    '2) RITMO Y CERO RELLENO: en visuals[], planos de 1.5–3 s (máx. 3.5 s), cadencia variable y más rápida al final. Cada "narrator" lleva varias entradas en visuals[]. Frases de 6–14 palabras, una idea nueva. Avanza por causa y efecto ("pero", "hasta que", "justo cuando"). Elimina adjetivos vacíos, moralejas, lo evidente, transiciones ("mientras tanto", "más tarde", "después de eso") y repeticiones. No repitas en el narrador lo que dice el clip: prepara la tensión y sigue con la consecuencia.',
    '3) SELECCIÓN DE ESCENAS: elige picos (iconos, confrontaciones, persecuciones, traiciones, sacrificios, revelaciones, giros, reacciones). La VACA PÚRPURA es el momento más singular: úsala como gancho o giro central sin destripar el final. Descarta transiciones, viajes, pasillos, presentaciones, exposición, diálogos triviales, créditos y planos sin conflicto. Cada visual debe coincidir con lo narrado y tener sujeto claro para 9:16. Entra en el punto fuerte. No repitas ni solapes fragmentos en una parte, salvo un plano final de loop. Tras el gancho, orden causal.',
    '4) DIÁLOGO ORIGINAL OBLIGATORIO: cada parte incluye MÍNIMO 2 y máximo 3 segmentos "type": "clip" con "id", "type", "start", "end" y "dialogue" (copia literal del SRT). Cada clip dura 3–5 s con márgenes. Elige amenazas, confesiones, frases icónicas o réplicas que cambien la situación. El primero hacia el 25–40 % de la parte y el segundo hacia el 60–80 %. No pongas dos clips seguidos ni más de 3 "narrator" consecutivos. No repitas el mismo diálogo entre partes.',
    '5) RETENCIÓN Y CLIFFHANGERS: mantén un BUCLE ABIERTO toda la parte. Cada 8–12 s inserta un re-hook (complicación, pista contradictoria, más riesgo o respuesta parcial). Resuelve solo tensiones menores. Acelera en los últimos 10 s y corta en el pico, antes de la respuesta o revelación. El último segmento lleva ese golpe, sin epílogo. Si no es la última parte, "cliffhanger" es una frase breve y específica que deja la pregunta pendiente. En la última parte o si solo hay una, cierra con el giro más fuerte permitido y un loop: la última frase o imagen enlaza con la pregunta o el primer plano; puedes cerrar con una pregunta breve. Prohibido terminar con "y así termina", "fin", resúmenes, moralejas o "dale like y suscríbete".',
    'CORTES LIMPIOS EN EL SRT: usa tiempos HH:MM:SS.mmm del vídeo original, con "end" posterior a "start". Ancla cada "clip" y cada corte de viralClips[] a frases COMPLETAS de los subtítulos (+0.25 s antes del primer diálogo y +0.35 s después del último) para no cortar jamás palabras a medias ni incluir silencios muertos; ajusta los márgenes al inicio y final del vídeo y a los subtítulos vecinos. No inventes diálogos, identificadores de fotograma ni verificación visual, ni agregues escenas fuera de la duración conocida. La muestra de subtítulos es parcial: no presentes como cita literal nada que no aparezca en ella.',
    `Partes solicitadas: ${options.partCount}. Duración MÍNIMA por parte: ${budget.minDurationSec} s (${budget.minWords}–${budget.maxWords} palabras/parte).`,
    `REGLA OBLIGATORIA DE DURACIÓN MÍNIMA: cada parte debe durar MÍNIMO ${budget.minDurationSec} s (objetivo ideal ${budget.idealMinSec}–${budget.idealMaxSec} s, NUNCA menos de ${budget.minDurationSec} s). Incluye entre 4 y 7 segmentos "narrator" (total ${budget.minWords}–${budget.maxWords} palabras de narración por parte, sin contar los diálogos) intercalados con 2–3 bloques "clip" con diálogo original (3–5 s cada uno). En cada segmento "narrator", la suma de visuals[] debe cubrir su narración a unos 3.35 palabras/s. La suma de todos los planos visuals[] + clips de cada parte DEBE ser >= ${budget.minDurationSec} s. Si falta duración, añade otro giro o consecuencia real de la historia, nunca relleno.`,
    'Reparte la historia en partes consecutivas sin repetir acontecimientos; cada parte tiene su propio gancho, escalada y cierre.',
    `Clips solicitados: ${options.viralClipCount}. Duración por clip: ${options.viralClipDurationSec} s (cada clip viral debe tener conflicto -> escalada -> golpe final y entenderse solo).`,
    'En viralClips[], ordena por fuerza con "rank" desde 1. Abre cada uno con su frase o imagen más potente en los primeros 1.7 s, elimina pausas entre cortes, incluye un giro intermedio y termina en el golpe o justo antes de la respuesta. La suma de sus cuts[] debe aproximarse a la duración indicada. No repitas la misma escena en dos clips virales.',
    options.spoilerFree ? 'SIN SPOILERS (obligatorio): no reveles el desenlace, muertes clave, identidades ocultas ni giros principales en la narración, hookTitle, diálogos, imágenes ni cliffhanger. Usa cierres de tensión y loops que no adelanten nada.' : '',
    'AUTOCONTROL antes de responder: comprueba en cada parte el primer plano <= 1.7 s, al menos 2 segmentos "type": "clip" con diálogo real, el número de palabras, la duración total, los tiempos válidos y un cierre en tensión o loop. Corrige lo que falle y devuelve únicamente el JSON.',
    'Ejemplo de estructura V3: ' + JSON.stringify(structure),
    subtitles ? 'Muestra de subtítulos con tiempos, ordenada cronológicamente:\n' + subtitles : 'Sin subtítulos. Presenta ideas de edición y marca los tiempos como pendientes de revisión.',
  ].filter(Boolean).join('\n');
}
