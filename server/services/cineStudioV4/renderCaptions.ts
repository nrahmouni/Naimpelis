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
      prev.text.length + cleanText.length < 24 &&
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

function layoutWords(words: string[]): { splitAt: number; maxLineLen: number } {
  const joined = words.join(' ');
  if (joined.length <= 22 || words.length <= 1) {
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
  return { splitAt: split, maxLineLen: Math.max(firstLen, secondLen) };
}

interface SubCue {
  tokens: string[];
  splitAt: number;
  maxLineLen: number;
  weight: number;
}

function divideToken(token: string, maxWidth: number): string[] {
  const count = Math.ceil(token.length / maxWidth);
  const target = Math.max(1, Math.ceil(token.length / count));
  const parts: string[] = [];
  let current = '';
  for (const ch of Array.from(token)) {
    if (current && current.length + ch.length > target) {
      parts.push(current);
      current = '';
    }
    current += ch;
  }
  if (current) parts.push(current);
  return parts;
}

function splitLongCaption(rawTokens: string[], maxWidth: number): SubCue[] {
  const result: SubCue[] = [];
  let pending: string[] = [];
  const fits = (words: string[]) =>
    words.join(' ').length <= maxWidth * 2 + 1 && layoutWords(words).maxLineLen <= maxWidth;

  const flush = () => {
    if (!pending.length) return;
    const chunks: string[][] = [];
    let current: string[] = [];
    let length = 0;
    for (const word of pending) {
      const nextLength = current.length ? length + 1 + word.length : word.length;
      if (current.length && (nextLength > maxWidth * 2 + 1 || !fits([...current, word]))) {
        chunks.push(current);
        current = [word];
        length = word.length;
      } else {
        current.push(word);
        length = nextLength;
      }
    }
    if (current.length) chunks.push(current);

    // Balance adjacent subtitles to avoid a very short final chunk.
    for (let i = chunks.length - 1; i > 0; i--) {
      while (chunks[i - 1].length > 1) {
        const prev = chunks[i - 1];
        const next = chunks[i];
        const candidatePrev = prev.slice(0, -1);
        const candidateNext = [prev[prev.length - 1], ...next];
        const before = Math.abs(prev.join(' ').length - next.join(' ').length);
        const after = Math.abs(candidatePrev.join(' ').length - candidateNext.join(' ').length);
        if (after >= before || !fits(candidatePrev) || !fits(candidateNext)) break;
        chunks[i - 1] = candidatePrev;
        chunks[i] = candidateNext;
      }
    }

    for (const tokens of chunks) {
      result.push({ tokens, ...layoutWords(tokens), weight: tokens.join(' ').length });
    }
    pending = [];
  };

  for (const raw of rawTokens) {
    for (const word of raw.split(/\s+/u).filter(Boolean)) {
      if (word.length <= maxWidth) {
        pending.push(word);
        continue;
      }
      flush();
      const parts = divideToken(word, maxWidth);
      for (let i = 0; i < parts.length; i += 2) {
        const tokens = parts.slice(i, i + 2);
        result.push({
          tokens,
          splitAt: tokens.length > 1 ? 1 : -1,
          maxLineLen: Math.max(...tokens.map((t) => t.length)),
          weight: tokens.join('').length,
        });
      }
    }
  }
  flush();
  return result;
}

const MAX_LINE_CHARS = 28;

/** Tamano de fuente legible en 1080x1920: nunca por debajo de 44 px. */
export function captionSize(maxLineLen: number): number {
  return Math.max(44, Math.min(68, Math.floor(1240 / Math.max(1, maxLineLen))));
}

function lines(raw: string, maxWidth: number) {
  const clean = sanitize(raw);
  if (clean.length <= 24) return clean;
  const words = clean.split(/\s+/gu);
  const { splitAt } = layoutWords(words);
  if (splitAt < 0) return clean;
  return words.slice(0, splitAt).join(' ') + '\\N' + words.slice(splitAt).join(' ');
}

function hookLines(title: string): string {
  const clean = sanitize(title);
  if (clean.length <= 24) return clean;
  const words = clean.split(/\s+/gu);
  if (layoutWords(words).maxLineLen <= 32) return lines(clean, 32);
  const chars = Array.from(clean);
  const mid = Math.ceil(chars.length / 2);
  return chars.slice(0, mid).join('').trim() + '\\N' + chars.slice(mid).join('').trim();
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
      const text = hookLines(title);
      const size = Math.max(44, Math.min(68, Math.floor(1240 / Math.max(1, ...text.split('\\N').map((s) => s.length)))));
      ass.push(`Dialogue: 0,0:00:00.00,${time(Math.min(3000, durationMs))},Hook,,0,0,0,,{\\fs${size}\\fad(100,150)\\fscx78\\fscy78\\t(0,220,\\fscx100\\fscy100)\\t(220,320,\\fscx110\\fscy110)\\t(320,420,\\fscx100\\fscy100)}${text}`);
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

    const burst = Boolean(burstWords && burstWords.length > 1);
    const originalTokens = burst ? burstWords!.map((w) => w.text) : sanitize(c.text).split(/\s+/u);
    if (layoutWords(originalTokens).maxLineLen > MAX_LINE_CHARS) {
      const chunks = splitLongCaption(originalTokens, MAX_LINE_CHARS);
      const totalWeight = chunks.reduce((sum, chunk) => sum + chunk.weight, 0);
      let consumed = 0;
      for (const chunk of chunks) {
        const chunkStart = Math.round(c.startMs + ((end - c.startMs) * consumed) / totalWeight);
        consumed += chunk.weight;
        const chunkEnd = Math.round(c.startMs + ((end - c.startMs) * consumed) / totalWeight);
        if (chunkEnd <= chunkStart) continue;
        const size = captionSize(chunk.maxLineLen);
        if (burst) {
          const wordWeight = chunk.tokens.reduce((sum, token) => sum + token.length, 0);
          let wordConsumed = 0;
          for (let wIdx = 0; wIdx < chunk.tokens.length; wIdx++) {
            const wStart = Math.round(chunkStart + ((chunkEnd - chunkStart) * wordConsumed) / wordWeight);
            wordConsumed += chunk.tokens[wIdx].length;
            const wEnd = Math.round(chunkStart + ((chunkEnd - chunkStart) * wordConsumed) / wordWeight);
            if (wEnd <= wStart) continue;
            const highlighted = formatHighlightedBurst(chunk.tokens, wIdx, chunk.splitAt);
            ass.push(`Dialogue: 0,${time(wStart)},${time(wEnd)},Speech,,0,0,0,,{\\fs${size}}${highlighted}`);
          }
        } else {
          const text =
            chunk.splitAt < 0
              ? chunk.tokens.join(' ')
              : chunk.tokens.slice(0, chunk.splitAt).join(' ') +
                '\\N' +
                chunk.tokens.slice(chunk.splitAt).join(' ');
          ass.push(`Dialogue: 0,${time(chunkStart)},${time(chunkEnd)},Speech,,0,0,0,,{\\fs${size}}${text}`);
        }
      }
      continue;
    }

    if (burstWords && burstWords.length > 1) {
      const tokens = burstWords.map((w) => w.text);
      const { splitAt, maxLineLen } = layoutWords(tokens);
      const size = captionSize(maxLineLen);
      for (let wIdx = 0; wIdx < burstWords.length; wIdx++) {
        const w = burstWords[wIdx];
        const wStart = Math.max(c.startMs, w.startMs);
        const nextWordStart = burstWords[wIdx + 1]?.startMs;
        const wEnd = Math.min(end, nextWordStart !== undefined ? Math.max(w.endMs, nextWordStart) : end);
        if (wEnd <= wStart) continue;
        const highlighted = formatHighlightedBurst(tokens, wIdx, splitAt);
        ass.push(`Dialogue: 0,${time(wStart)},${time(wEnd)},Speech,,0,0,0,,{\\fs${size}}${highlighted}`);
      }
      continue;
    }

    const text = lines(c.text, MAX_LINE_CHARS);
    const width = Math.max(...text.split('\\N').map((s) => s.length));
    const size = captionSize(width);
    ass.push(`Dialogue: 0,${time(c.startMs)},${time(end)},Speech,,0,0,0,,{\\fs${size}}${text}`);
  }
  return ass.join('\n') + '\n';
}
