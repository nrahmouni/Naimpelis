export const FREEAI_DEFAULT_BASE_URL = 'https://www.freeai.com/api/v1';

export const FREEAI_DEFAULT_CHAT_MODEL = 'auto/chat:free';
export const FREEAI_DEFAULT_CODING_MODEL = 'auto/coding:free';
export const FREEAI_DEFAULT_REASONING_MODEL = 'auto/reasoning:free';

export const FREEAI_MODEL_IDS = [
  FREEAI_DEFAULT_CHAT_MODEL,
  FREEAI_DEFAULT_CODING_MODEL,
  FREEAI_DEFAULT_REASONING_MODEL,
  'cheaperinference/nemotron-3.5-lightning-free',
  'cheaperinference/beam-contributor',
  'cheaperinference/flint-v1.1',
  'cheaperinference/glyph-cluster',
] as const;

export type FreeAiModelId = (typeof FREEAI_MODEL_IDS)[number];

const FREEAI_MODEL_SET = new Set<string>(FREEAI_MODEL_IDS);

export function isFreeAiModel(model: string): boolean {
  return FREEAI_MODEL_SET.has(model.trim());
}

export function isFreeAiFallbackUrl(baseUrl: string): boolean {
  try {
    const host = new URL(baseUrl).hostname.toLowerCase();
    return host === 'www.freeai.com' || host === 'freeai.com' || host.endsWith('.freeai.com');
  } catch {
    return /freeai\.com/i.test(baseUrl);
  }
}