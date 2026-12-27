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
    '1) HOOK 0–1.7 s: cada parte empieza con un segmento "narrator". Su primer visual dura como máximo 1.7 s y muestra desde el fotograma 0 el momento más impactante disponible: peligro inminente, traición, decisión imposible, reacción extrema o imagen contradictoria. Corta a un segundo plano antes de los 3 s. Puedes abrir con un adelanto de una escena posterior sin revelar su resultado. La narración arranca en 0 s: en las primeras 4–6 palabras plantea una ruptura de expectativas, contradicción o dilema concreto, y deja una pregunta abierta que solo se resuelve viendo el vídeo. "hookTitle": 3–7 palabras específicas de esta historia. Prohibido abrir con saludos, título, año, presentación de personajes, contexto, resúmenes previos, logos o créditos. Prohibidas frases como "En esta película...", "Hoy te cuento...", "Todo comienza cuando...", "Imagina que...", "¿Sabías que...?", "En la parte anterior..." o "No vas a creer...". Desde la parte 2, retoma la tensión pendiente directamente en la acción.',
    '2) RITMO Y CERO RELLENO: en visuals[], usa planos de 1.5–3 s (máximo 3.5 s), variando la cadencia y acelerando hacia el final. Cada segmento "narrator" contiene varias entradas en visuals[]. Escribe frases cortas, de 6–14 palabras, una idea nueva por frase. Avanza por causa y efecto ("pero", "hasta que", "justo cuando") sin abusar del mismo conector. Elimina adjetivos vacíos, moralejas, descripciones de lo evidente, transiciones ("mientras tanto", "más tarde", "después de eso"), repeticiones y cualquier frase que no cambie lo que el espectador sabe o teme. Nunca repitas en el narrador lo que dice el clip: prepara el clip con una tensión y, después, continúa con su consecuencia.',
    '3) SELECCIÓN DE ESCENAS: elige primero los picos: escenas icónicas, confrontaciones, persecuciones, traiciones, sacrificios, revelaciones, giros y reacciones emocionales. La VACA PÚRPURA es el momento más singular de la obra: úsalo como gancho o como giro central sin destripar el final. Descarta transiciones, viajes, pasillos, presentaciones, exposición, diálogos triviales, créditos y planos sin conflicto. Cada visual debe corresponder a lo que se narra en ese momento y tener un sujeto claro para el encuadre vertical 9:16. Entra en la acción justo en su punto fuerte. No repitas ni solapes fragmentos dentro de una parte, salvo un único plano final de loop. Tras el gancho, mantén el orden causal de la historia.',
    '4) DIÁLOGO ORIGINAL OBLIGATORIO: cada parte incluye MÍNIMO 2 y máximo 3 segmentos con "type": "clip", cada uno con los campos "id", "type", "start", "end" y "dialogue". Son audio original: "dialogue" copia literalmente la frase del SRT. Cada clip dura 3–5 s contando los márgenes. Elige amenazas, confesiones, frases icónicas o réplicas que cambien la situación. Distribúyelos: el primero aproximadamente entre el 25 % y el 40 % de la parte y el segundo entre el 60 % y el 80 %. No pongas dos clips seguidos ni más de 3 segmentos "narrator" consecutivos. No repitas el mismo diálogo en distintas partes.',
    '5) RETENCIÓN Y CLIFFHANGERS: mantén un BUCLE ABIERTO de curiosidad durante toda la parte. Cada 8–12 s inserta un re-hook: una complicación, una pista contradictoria, una subida de riesgo o una respuesta parcial que abre otra pregunta. Resuelve solo tensiones menores y aumenta el riesgo en cada bloque. Acelera en los últimos 10 s y corta en el pico de tensión, justo antes de la respuesta, la revelación o la consecuencia. El último segmento debe llevar ese golpe: termina con un "narrator" final o con uno de los clips de diálogo más tensos, sin epílogo. En las partes que no sean la última, "cliffhanger" es una frase breve y específica que deja la pregunta pendiente e invita de forma natural a la siguiente parte. En la última parte o si solo hay una, cierra con el giro más fuerte permitido y crea un loop: la última frase o imagen debe enlazar con la pregunta o el primer plano del vídeo para provocar otra visualización; puedes cerrar con una pregunta breve para comentarios. Prohibido terminar con "y así termina", "fin", resúmenes, moralejas o "dale like y suscríbete".',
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
