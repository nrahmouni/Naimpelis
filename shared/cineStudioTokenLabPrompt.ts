import { buildCineStudioV3MinimalExample } from './cineStudioV3.ts';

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
  const structure = {
    schemaVersion: example.schemaVersion,
    movie: example.movie,
    year: options.year,
    language: example.language,
    sourceReference: options.durationMs ? example.sourceReference : { mode: 'srt_only_limited' },
    style: example.style,
    voice: { voiceId: example.voice?.voiceId },
    captions: { style: options.captionPreset },
    export: { exportProfile: options.exportProfile, hideMovieTitleInSeo: options.hideMovieTitleInSeo },
    parts: options.partCount ? [{
      part: 1, hookTitle: 'Gancho', targetDuration: options.targetPartDurationSec,
      segments: [{ id: 'p1_s1', type: 'narrator', text: 'Narración', visuals: [{ start: 'HH:MM:SS.mmm', end: 'HH:MM:SS.mmm' }] }],
      cliffhanger: 'Cierre',
    }] : [],
    ...(options.viralClipCount ? { viralClips: [{
      id: 'v1', rank: 1, title: 'Título', hookTitle: 'Gancho',
      cuts: [{ start: 'HH:MM:SS.mmm', end: 'HH:MM:SS.mmm' }],
    }] } : {}),
  };
  return [
    'Crea un borrador CineStudio V3. El ejemplo define los campos y el estilo. Sustituye todo su contenido de muestra por contenido del título indicado.',
    'Devuelve solo JSON válido y compacto, en una línea. Utiliza únicamente los campos del ejemplo. No añadas metadatos de cámara, verificación, SEO, subtítulos ni explicaciones. Usa como máximo dos segmentos de narración por parte y dos ventanas por cada clip. Escribe la narración completa, con una extensión proporcional a la duración solicitada.',
    'Cada parte necesita un gancho inmediato, una progresión clara y un cierre. Los clips deben entenderse por separado. No inventes diálogos, identificadores de fotograma ni verificación visual.',
    'Ancla los recortes a los tiempos disponibles en los subtítulos. Si falta evidencia, marca el recorte para revisión. Completa el guion sin agregar escenas fuera de la duración conocida.',
    'Partes solicitadas: ' + options.partCount + '. Duración por parte: ' + options.targetPartDurationSec + ' s.',
    'Clips solicitados: ' + options.viralClipCount + '. Duración por clip: ' + options.viralClipDurationSec + ' s.',
    options.spoilerFree ? 'Evita spoilers importantes.' : '',
    'Ejemplo de estructura V3: ' + JSON.stringify(structure),
    subtitles ? 'Muestra de subtítulos con tiempos, ordenada cronológicamente:\n' + subtitles : 'Sin subtítulos. Presenta ideas de edición y marca los tiempos como pendientes de revisión.',
  ].filter(Boolean).join('\n');
}
