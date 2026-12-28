import { expect, it } from 'vitest';
import {
  extractOpenAiChoiceText,
  extractOpenAiDeltaText,
  extractOpenAiMessageText,
} from '../shared/openAiChatText';

it('prefers content over reasoning in non-streaming messages', () => {
  const text = extractOpenAiMessageText({
    content: 'final answer',
    reasoning: 'hidden chain',
  });
  expect(text).toBe('final answer');
});

it('falls back to reasoning when content is empty', () => {
  const text = extractOpenAiMessageText({
    content: '',
    reasoning_content: '{"genres":["Thriller"]}',
  });
  expect(text).toBe('{"genres":["Thriller"]}');
});

it('reads reasoning deltas in SSE chunks', () => {
  const delta = extractOpenAiDeltaText({ reasoning: 'think', content: '' });
  expect(delta).toBe('think');
  const mixed = extractOpenAiDeltaText({ reasoning: 'think', content: 'say' });
  expect(mixed).toBe('say');
});

it('extracts choice-level reasoning when message content is short', () => {
  const text = extractOpenAiChoiceText({
    message: { content: '' },
    reasoning_content: 'backup text',
    finish_reason: 'stop',
  });
  expect(text).toBe('backup text');
});