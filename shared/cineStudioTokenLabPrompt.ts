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
  return [
    'Crea un borrador CineStudio V3. El ejemplo define los campos y el estilo. Sustituye todo su contenido de muestra por contenido del título indicado.',
    'Devuelve solo JSON compacto y válido. Usa frases cortas. Omite campos opcionales sin datos y no dupliques información.',
    'Cada parte necesita un gancho inmediato, una progresión clara y un cierre. Los clips deben entenderse por separado. No inventes diálogos, identificadores de fotograma ni verificación visual.',
    'Ancla los recortes a los tiempos disponibles en los subtítulos. Si falta evidencia, marca el recorte para revisión. Completa el guion sin agregar escenas fuera de la duración conocida.',
    'Partes solicitadas: ' + options.partCount + '. Duración por parte: ' + options.targetPartDurationSec + ' s.',
    'Clips solicitados: ' + options.viralClipCount + '. Duración por clip: ' + options.viralClipDurationSec + ' s.',
    options.spoilerFree ? 'Evita spoilers importantes.' : '',
    'Ejemplo de estructura V3: ' + JSON.stringify(buildCineStudioV3MinimalExample(options)),
    subtitles ? 'Muestra de subtítulos con tiempos, ordenada cronológicamente:\n' + subtitles : 'Sin subtítulos. Presenta ideas de edición y marca los tiempos como pendientes de revisión.',
  ].filter(Boolean).join('\n');
}
