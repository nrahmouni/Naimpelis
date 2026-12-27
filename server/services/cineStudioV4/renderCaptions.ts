import type { Cue } from './types.ts';

function sanitize(raw: string): string {
  return raw
    .replace(/<[^>]*>/gu, '')
    .replace(/[{}\\\u0000-\u001f]/gu, ' ')
    .replace(/\s+/gu, ' ')
    .trim();
}

export function groupWords(words: Cue[]): Cue[] {
  const groups: Cue[] = [];
  for (const word of words) {
    const cleanText = sanitize(word.text);
    if (!cleanText || word.endMs <= word.startMs) continue;
    const item: Cue = { startMs: word.startMs, endMs: word.endMs, text: cleanText };
    const prev = groups.at(-1);
    const prevWords = prev?.words ?? [];
    if (
      prev &&
      prevWords.length < 4 &&
      prev.text.length + cleanText.length < 30 &&
      !/[.!?…;:]$/u.test(prev.text) &&
      item.startMs - prev.endMs < 350 &&
      item.endMs - prev.startMs < 2200
    ) {
      prev.text += ' ' + cleanText;
      prev.endMs = item.endMs;
      prevWords.push(item);
      prev.words = prevWords;
    } else {
      groups.push({ ...item, words: [item] });
    }
  }
  return groups;
}

function time(ms: number) {
  const t = Math.round(ms / 10);
  const two = (n: number) => String(Math.floor(n)).padStart(2, '0');
  return `${Math.floor(t / 360000)}:${two((t / 6000) % 60)}:${two((t / 100) % 60)}.${two(t % 100)}`;
}

function splitWordList(words: string[], maxWidth: number): { splitAt: number; maxLineLen: number } {
  const joined = words.join(' ');
  if (joined.length <= 22 || words.length <= 1) {
    if (joined.length > maxWidth) {
      throw new Error('Subtítulo demasiado largo para dos líneas');
    }
    return { splitAt: -1, maxLineLen: joined.length };
  }
  let split = 1;
  for (let i = 2; i < words.length; i++) {
    if (
      Math.abs(words.slice(0, i).join(' ').length - joined.length / 2) <
      Math.abs(words.slice(0, split).join(' ').length - joined.length / 2)
    ) {
      split = i;
    }
  }
  const firstLen = words.slice(0, split).join(' ').length;
  const secondLen = words.slice(split).join(' ').length;
  const maxLineLen = Math.max(firstLen, secondLen);
  if (maxLineLen > maxWidth) {
    throw new Error('Subtítulo demasiado largo para dos líneas');
  }
  return { splitAt: split, maxLineLen };
}

function lines(raw: string, maxWidth: number) {
  const clean = sanitize(raw);
  if (clean.length <= 24) return clean;
  const words = clean.split(/\s+/gu);
  const { splitAt } = splitWordList(words, maxWidth);
  if (splitAt < 0) return clean;
  return words.slice(0, splitAt).join(' ') + '\\N' + words.slice(splitAt).join(' ');
}

function formatHighlightedBurst(words: string[], activeIndex: number, splitAt: number): string {
  const styled = words.map((w, idx) =>
    idx === activeIndex ? `{\\c&H0048C8FF&\\b1}${w}{\\c&H00FFFFFF&\\b1}` : w,
  );
  if (splitAt < 0) return styled.join(' ');
  return styled.slice(0, splitAt).join(' ') + '\\N' + styled.slice(splitAt).join(' ');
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
    'Style: Speech,DejaVu Sans,58,&H00FFFFFF,&H0048C8FF,&H00100806,&H60000000,-1,0,0,0,100,100,0,0,1,6,3,8,120,170,1210,1',
    'Style: Hook,DejaVu Sans,60,&H005BD9FF,&H00FFFFFF,&H00100806,&H60000000,-1,0,0,0,100,100,0,0,1,4,2,2,90,150,1495,1',
    '[Events]',
    'Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text',
  ];
  if (hook) {
    const cleanHook = sanitize(hook);
    if (cleanHook) {
      const title =
        cleanHook.length <= 53 ? cleanHook : cleanHook.slice(0, 51).replace(/\s+\S*$/, '') + '…';
      const text = lines(title, 32);
      const size = Math.min(60, Math.floor(1130 / Math.max(1, ...text.split('\\N').map((s) => s.length))));
      ass.push(`Dialogue: 0,0:00:00.00,${time(Math.min(3000, durationMs))},Hook,,0,0,0,,{\\fs${size}}${text}`);
    }
  }
  for (const [i, c] of cues.entries()) {
    const end = Math.min(durationMs, c.endMs, cues[i + 1]?.startMs ?? durationMs);
    if (!(c.startMs >= 0 && end > c.startMs)) {
      throw new Error('Subtítulos solapados o fuera de la línea temporal');
    }

    const burstWords = c.words
      ?.map((w) => ({ ...w, text: sanitize(w.text) }))
      .filter((w) => w.text.length > 0 && w.endMs > w.startMs);

    if (burstWords && burstWords.length > 1) {
      const tokens = burstWords.map((w) => w.text);
      const { splitAt, maxLineLen } = splitWordList(tokens, 42);
      const size = Math.min(55, Math.floor(1140 / Math.max(1, maxLineLen)));
      for (let wIdx = 0; wIdx < burstWords.length; wIdx++) {
        const w = burstWords[wIdx];
        const wStart = wIdx === 0 ? Math.max(c.startMs, w.startMs) : Math.max(c.startMs, w.startMs);
        const nextWordStart = burstWords[wIdx + 1]?.startMs;
        const wEnd = Math.min(end, nextWordStart !== undefined ? Math.max(w.endMs, nextWordStart) : end);
        if (wEnd <= wStart) continue;
        const highlighted = formatHighlightedBurst(tokens, wIdx, splitAt);
        ass.push(`Dialogue: 0,${time(wStart)},${time(wEnd)},Speech,,0,0,0,,{\\fs${size}}${highlighted}`);
      }
      continue;
    }

    const text = lines(c.text, 42);
    const width = Math.max(...text.split('\\N').map((s) => s.length));
    const size = Math.min(55, Math.floor(1140 / Math.max(1, width)));
    ass.push(`Dialogue: 0,${time(c.startMs)},${time(end)},Speech,,0,0,0,,{\\fs${size}}${text}`);
  }
  return ass.join('\n') + '\n';
}
