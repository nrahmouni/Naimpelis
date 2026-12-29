import { convertSubtitleToSrt } from '../../../shared/studioChatPrompt';

export function mergeColabSrt(parts: string[]): string {
  const segments = parts.map((part) => {
    const cues = convertSubtitleToSrt(part)
      .trim()
      .split(/\n{2,}/)
      .map((block) => {
        const [, timing, ...lines] = block.split('\n');
        const match = /^(\d{2}:[0-5]\d:[0-5]\d,\d{3}) --> (\d{2}:[0-5]\d:[0-5]\d,\d{3})$/.exec(timing);
        if (!match || match[1] >= match[2] || !lines.join('').trim()) throw new Error('invalid');
        return { start: match[1], end: match[2], body: [timing, ...lines].join('\n') };
      });
    return cues;
  });
  segments.sort((a, b) => a[0].start.localeCompare(b[0].start));
  let last = '';
  return segments
    .flat()
    .map(({ start, end, body }, i) => {
      if (start < last) throw new Error('overlap');
      last = end;
      return [String(i + 1), body].join('\n');
    })
    .join('\n\n');
}
