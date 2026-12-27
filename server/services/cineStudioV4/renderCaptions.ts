import type { Cue } from './types.ts';

export function groupWords(words: Cue[]): Cue[] {
  const groups: Cue[] = [];
  for (const word of words) {
    const prev = groups.at(-1);
    if (
      prev &&
      prev.text.length + word.text.length < 32 &&
      !/[.!?…]$/u.test(prev.text) &&
      word.startMs - prev.endMs < 350 &&
      word.endMs - prev.startMs < 2400
    ) {
      prev.text += ' ' + word.text;
      prev.endMs = word.endMs;
    } else {
      groups.push({ ...word });
    }
  }
  return groups;
}

function time(ms: number) {
  const t = Math.round(ms / 10);
  const two = (n: number) => String(Math.floor(n)).padStart(2, '0');
  return `${Math.floor(t / 360000)}:${two((t / 6000) % 60)}:${two((t / 100) % 60)}.${two(t % 100)}`;
}

function lines(raw: string, maxWidth: number) {
  const clean = raw
    .replace(/<[^>]*>/gu, '')
    .replace(/[{}\\\u0000-\u001f]/gu, ' ')
    .trim();
  if (clean.length <= 24) return clean;
  const words = clean.split(/\s+/gu);
  let split = 1;
  for (let i = 2; i < words.length; i++) {
    if (
      Math.abs(words.slice(0, i).join(' ').length - clean.length / 2) <
      Math.abs(words.slice(0, split).join(' ').length - clean.length / 2)
    )
      split = i;
  }
  if (Math.max(words.slice(0, split).join(' ').length, words.slice(split).join(' ').length) > maxWidth) {
    throw new Error('Subtítulo demasiado largo para dos líneas');
  }
  return words.slice(0, split).join(' ') + '\\N' + words.slice(split).join(' ');
}

export function captions(hook: string, cues: Cue[], durationMs: number) {
  const ass = [
    '[Script Info]',
    'ScriptType: v4.00+',
    'PlayResX: 1080',
    'PlayResY: 1920',
    'WrapStyle: 2',
    'ScaledBorderAndShadow: yes',
    '[V4+ Styles]',
    'Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding',
    'Style: Speech,DejaVu Sans,55,&H00FFFFFF,&H00FFFFFF,&H00100806,&H60000000,-1,0,0,0,100,100,0,0,1,4,2,8,90,150,1290,1',
    'Style: Hook,DejaVu Sans,60,&H005BD9FF,&H00FFFFFF,&H00100806,&H60000000,-1,0,0,0,100,100,0,0,1,4,2,2,90,150,1495,1',
    '[Events]',
    'Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text',
  ];
  if (hook) {
    const title = hook.length <= 53 ? hook : hook.slice(0, 51).replace(/\s+\S*$/, '') + '…';
    const text = lines(title, 32);
    const size = Math.min(60, Math.floor(1130 / Math.max(1, ...text.split('\\N').map((s) => s.length))));
    ass.push(`Dialogue: 0,0:00:00.00,${time(Math.min(3000, durationMs))},Hook,,0,0,0,,{\\fs${size}}${text}`);
  }
  for (const [i, c] of cues.entries()) {
    const end = Math.min(durationMs, c.endMs, cues[i + 1]?.startMs ?? durationMs);
    if (!(c.startMs >= 0 && end > c.startMs))
      throw new Error('Subtítulos solapados o fuera de la línea temporal');
    const text = lines(c.text, 42);
    // Keep authored line breaks, reducing size for longer dialogue cues.
    const width = Math.max(...text.split('\\N').map((s) => s.length));
    const size = Math.min(55, Math.floor(1140 / Math.max(1, width)));
    ass.push(`Dialogue: 0,${time(c.startMs)},${time(end)},Speech,,0,0,0,,{\\fs${size}}${text}`);
  }
  return ass.join('\n') + '\n';
}
