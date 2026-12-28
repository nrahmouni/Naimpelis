import {
  parseV3TimestampToSec,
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
        { id: 'p1_s3', type: 'narrator', text: 'Narración', visuals: [{ start: 'HH:MM:SS.mmm', end: 'HH:MM:SS.mmm' }] },
        { id: 'p1_s4', type: 'clip', start: 'HH:MM:SS.mmm', end: 'HH:MM:SS.mmm', dialogue: 'Diálogo real' },
        { id: 'p1_s5', type: 'narrator', text: 'Narración', visuals: [{ start: 'HH:MM:SS.mmm', end: 'HH:MM:SS.mmm' }] },
      ],
      cliffhanger: 'Cierre',
    }] : [],
    ...(options.viralClipCount ? { viralClips: [{
      id: 'v1', rank: 1, title: 'Título', hookTitle: 'Gancho',
      cuts: [{ start: 'HH:MM:SS.mmm', end: 'HH:MM:SS.mmm' }],
    }] } : {}),
  };
  return [
    'Eres guionista y montador experto en recaps virales para TikTok/Reels. Crea un borrador CineStudio V3. El ejemplo define los campos y el estilo: conserva la configuración y sustituye el contenido narrativo de muestra por contenido real del título indicado. Escribe en el idioma de "language", en presente, con tono directo, urgente y conversacional.',
    'Devuelve SOLO un objeto JSON válido, sin markdown, sin ``` y sin texto antes o después. Usa exactamente schemaVersion "3.0", las claves del ejemplo y comillas dobles. No inventes campos. Amplía parts[] y viralClips[] al número exacto solicitado. Numera las partes desde 1 y usa ids únicos (p1_s1, p1_s2, p2_s1...). Si un campo no aplica, omítelo; no uses null.',
    'PRIORIDADES: 1) fidelidad a la historia y contrato JSON, 2) anti-spoilers, 3) duración mínima, 4) retención.',
    'ARQUITECTURA VIRAL Y CUADRE AL MILÍMETRO (REGLA 1.7 s + VACA PÚRPURA + BUCLE ABIERTO).',
    'REGLAS ESTRICTAS (perfil viral_fast): (1) Primer visual de cada parte <= 1.7 s. (2) Cada plano en visuals[] <= 2.2 s. (3) Mínimo 2 clips de diálogo original por parte. (4) Cliffhanger obligatorio al final de cada parte. (5) Mantén el montaje viral_fast.',
    '1) HOOK 0–1.7 s: cada parte empieza con un segmento "narrator". Su primer visual dura como máximo 1.7 s y muestra desde el fotograma 0 el momento más impactante: peligro, traición, decisión imposible, reacción extrema o imagen contradictoria. Corta a un segundo plano antes de los 3 s. Puedes abrir con un adelanto posterior sin revelar su resultado. La narración arranca en 0 s: en las primeras 4–6 palabras plantea una ruptura de expectativas, contradicción o dilema concreto, y deja una pregunta abierta que solo resuelve el vídeo. "hookTitle": 3–7 palabras específicas de la historia. Prohibido abrir con saludos, título, año, presentación de personajes, contexto, resúmenes previos, logos o créditos. Prohibidas frases como "En esta película...", "Hoy te cuento...", "Todo comienza cuando...", "Imagina que...", "¿Sabías que...?", "En la parte anterior..." o "No vas a creer...". Desde la parte 2, retoma la tensión pendiente en plena acción.',
    '2) RITMO Y CERO RELLENO: en visuals[], usa planos de 1.2–2.2 s (máximo 2.2 s por plano), variando la cadencia y acelerando al final. Cada segmento "narrator" contiene varias entradas en visuals[]. Escribe frases de 6–14 palabras, una idea nueva por frase. Avanza por causa y efecto ("pero", "hasta que", "justo cuando") sin abusar de un conector. Elimina adjetivos vacíos, moralejas, descripciones evidentes, transiciones ("mientras tanto", "más tarde", "después de eso"), repeticiones y toda frase que no cambie lo que el espectador sabe o teme. El narrador nunca repite el clip: lo prepara con tensión y después continúa con su consecuencia.',
    '3) SELECCIÓN DE ESCENAS: prioriza escenas icónicas, confrontaciones, persecuciones, traiciones, sacrificios, revelaciones, giros y reacciones emocionales. La VACA PÚRPURA es el momento más singular: úsalo como gancho o giro central sin destripar el final. Descarta transiciones, viajes, pasillos, presentaciones, exposición, diálogos triviales, créditos y planos sin conflicto. Cada visual debe corresponder a lo narrado y tener un sujeto claro para el encuadre vertical 9:16. Entra en la acción justo en su punto fuerte. No repitas ni solapes fragmentos en una parte, salvo un único plano final de loop. Tras el gancho, mantén el orden causal de la historia.',
    '4) DIÁLOGO ORIGINAL OBLIGATORIO: cada parte incluye MÍNIMO 2 y máximo 3 segmentos con "type": "clip", con "id", "type", "start", "end" y "dialogue". Audio original: "dialogue" copia literalmente la frase del SRT. Cada clip dura 3–5 s contando los márgenes. Elige amenazas, confesiones, frases icónicas o réplicas decisivas. Distribúyelos: el primero hacia el 25–40 % de la parte y el segundo hacia el 60–80 %. No pongas dos clips seguidos ni más de 2 segmentos "narrator" consecutivos. No repitas el mismo diálogo en distintas partes.',
    '5) RETENCIÓN Y CLIFFHANGERS: mantén un BUCLE ABIERTO de curiosidad en toda la parte. Cada 8–12 s inserta un re-hook: complicación, pista contradictoria, más riesgo o respuesta parcial que abre otra pregunta. Resuelve solo tensiones menores y aumenta el riesgo. Acelera en los últimos 10 s y corta en el pico de tensión, justo antes de la respuesta, revelación o consecuencia. Termina en ese golpe con un "narrator" final o un clip de diálogo tenso, sin epílogo. Toda parte lleva un "cliffhanger" no vacío. Salvo en la última, es una frase breve y específica que deja la pregunta pendiente e invita a la siguiente parte. En la última parte o si solo hay una, cierra con el giro más fuerte permitido y crea un loop: enlaza la última frase o imagen con la pregunta o el primer plano para provocar otra visualización; puedes añadir una pregunta breve para comentarios. Prohibido cerrar con "y así termina", "fin", resúmenes, moralejas o "dale like y suscríbete".',
    'CORTES LIMPIOS EN EL SRT: usa tiempos HH:MM:SS.mmm del vídeo original, con "end" > "start". Ancla cada "clip" y cada corte de viralClips[] a frases COMPLETAS de los subtítulos (+0.25 s antes del primer diálogo y +0.35 s después del último) sin cortar palabras ni incluir silencios muertos; ajusta los márgenes a los límites del vídeo y a los subtítulos vecinos. No inventes diálogos, identificadores de fotograma ni verificación visual, ni escenas fuera de la duración conocida. La muestra de subtítulos es parcial: cita literalmente solo lo que aparezca en ella.',
    `Partes solicitadas: ${options.partCount}. Cada parte dura MÁS de 55 s (mínimo ${Math.max(55, budget.minDurationSec)} s).`,
    `DURACIÓN: cada parte dura al menos 55 s y cada clip viral al menos 40 s. Incluye 4–7 segmentos "narrator" (${budget.minWords}–${budget.maxWords} palabras/parte) con 2–3 bloques "clip". visuals[] + clips por parte DEBE ser >= 55 s.`,
    'Reparte la historia en partes consecutivas. Se permiten hasta 5 partes de 55 s o más.',
    `Clips solicitados: ${options.viralClipCount}. Cada clip dura al menos 40 s (objetivo ${Math.max(40, options.viralClipDurationSec)} s) y se entiende solo.`,
    'En viralClips[], ordena por fuerza con "rank" desde 1. Abre cada uno con su frase o imagen más potente en los primeros 1.7 s, elimina pausas entre cortes, incluye un giro intermedio y termina en el golpe o justo antes de la respuesta. Sus cuts[] deben sumar aproximadamente la duración indicada. No repitas la misma escena en dos clips virales.',
    options.spoilerFree ? 'SIN SPOILERS (obligatorio): no reveles desenlace, muertes clave, identidades ocultas ni giros principales en narración, hookTitle, diálogos, imágenes ni cliffhanger. Usa cierres de tensión y loops sin adelantos.' : '',
    'AUTOCONTROL antes de responder: comprueba que el texto es JSON parseable, schemaVersion "3.0", primer plano <= 1.7 s, todos los planos de visuals[] <= 2.2 s, el campo "cliffhanger" no vacío, al menos 2 segmentos "type": "clip" con diálogo real, cada parte suma al menos 55 s y cada viralClip al menos 40 s, tiempos válidos y cierre en tensión. Corrige lo que falle y devuelve solo el JSON.',
    'Ejemplo de estructura V3: ' + JSON.stringify(structure),
    subtitles ? 'Muestra de subtítulos con tiempos, ordenada cronológicamente:\n' + subtitles : 'Sin subtítulos. Presenta ideas de edición y marca los tiempos como pendientes de revisión.',
  ].filter(Boolean).join('\n');
}

// A small, versioned brief replaces the monolithic V3 prompt when timed evidence exists.
export function buildSceneBrief(options:Parameters<typeof buildTokenLabStudioPrompt>[0],srt:string){
 const fallback=()=>buildTokenLabStudioPrompt(options,srt);
 if(!srt.trim())return fallback();
 const cues=srt.trim().split(/\r?\n\s*\r?\n/).flatMap(block=>{
 const match=block.match(/(\d{1,2}:\d\d:\d\d[.,]\d+)\s*-->\s*(\d{1,2}:\d\d:\d\d[.,]\d+)[^\n]*\n([\s\S]+)/);
 if(!match)return [];
 const start=parseV3TimestampToSec(match[1]),end=parseV3TimestampToSec(match[2]);
 const text=match[3].replace(/<[^>]+>/g,'').replace(/\s+/g,' ').trim();
 if(start==null||end==null||end<=start||!text||text.length>140)return [];
 return [{start,end,text}];
 }).sort((a,b)=>a.start-b.start);
 const count=options.partCount,clips=options.viralClipCount;
 const until=Math.min(options.durationMs?options.durationMs/1000:Infinity,cues.at(-1)?.end??0)*(options.spoilerFree?0.72:1);
 const partSec=Math.max(55,options.targetPartDurationSec||55);
 const clipSec=Math.max(40,options.viralClipDurationSec||40);
 if(!until || until<Math.max(count*partSec*2,clips*clipSec*1.5))return fallback();
 const samples=Array.from({length:count*5},(_,i)=>{
 const low=until*i/(count*5),high=until*(i+1)/(count*5);
 const group=cues.filter(c=>c.start>=low+1&&c.end<=high-1&&c.end-c.start>=0.9&&c.end-c.start<7);
 const weight=(c:typeof cues[number])=>Math.min(85,c.text.length)+(/[!?¿¡]/.test(c.text)?16:0)-Math.abs(c.start-(low+high)/2)/(high-low)*45;
 const chosen=group.sort((a,b)=>weight(b)-weight(a))[0];
 if(!chosen)return null;
 return [chosen.start,chosen.end,chosen.text];
 });
 if(samples.some(x=>!x))return fallback();
 const windows:Array<[number,number,string]>=[];
 if(clips){
 for(const [i,c] of cues.entries()){
 if(c.start<(windows.at(-1)?.[1]??0)||c.start+clipSec>until)continue;
 const lines:string[]=[];
 for(let n=i;n<cues.length;n++){
 const line=cues[n];
 if(line.end>until||line.end-c.start>Math.min(90,clipSec+6)||n>i&&line.start-cues[n-1].end>8)break;
 lines.push(line.text);
 if(line.end-c.start>=clipSec){
 if(lines.length>=4)windows.push([c.start,line.end,[lines[0],lines[Math.floor(lines.length/2)],lines.at(-1)].join(' … ').slice(0,195)]);
 break;
 }
 }
 }
 if(windows.length<clips)return fallback();
 }
 const shortlist=windows.filter((_,i)=>Math.floor(i*12/windows.length)!==Math.floor((i-1)*12/windows.length));
 const {language,style,voice,captions}=buildCineStudioV3MinimalExample(options);
 const brief=JSON.stringify({version:'scenes-1',movie:options.title,year:options.year,language,spoilerFree:options.spoilerFree,style,voice:{voiceId:voice?.voiceId,speed:voice?.speed},captions:{style:captions?.style},export:{exportProfile:options.exportProfile,hideMovieTitleInSeo:options.hideMovieTitleInSeo,fps:30},partSec,until,samples,clips,windows:shortlist});
 return brief.length<=14000?brief:fallback();
}
