import { expect, it } from 'vitest';
import { mergeColabSrt } from './colabBatch';

const a = '1\n00:00:00,000 --> 00:00:02,300\nHola, ¿qué tal?';
const b = '1\n00:02:15,000 --> 00:02:20,600\nWelcome to the cinema.';
it('sorts independent clips, keeps gaps and renumbers cues', () => {
  expect(mergeColabSrt([b, a])).toBe(a + '\n\n2' + b.slice(1));
});
it('rejects overlaps, missing speech and reversed cues', () => {
  for (const invalid of [a, '', '1\n00:02:20,000 --> 00:02:10,000\nInvalid'])
    expect(() => mergeColabSrt([a, invalid])).toThrow();
});
