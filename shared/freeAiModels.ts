export const FREEAI_DEFAULT_BASE_URL = 'https://www.freeai.com/api/v1';

export const FREEAI_DEFAULT_CHAT_MODEL = 'auto/chat:free';
export const FREEAI_DEFAULT_CODING_MODEL = 'auto/coding:free';
export const FREEAI_DEFAULT_REASONING_MODEL = 'auto/reasoning:free';

export const FREEAI_MODEL_IDS = [
  FREEAI_DEFAULT_CHAT_MODEL,
  FREEAI_DEFAULT_CODING_MODEL,
  FREEAI_DEFAULT_REASONING_MODEL,
] as const;

export type FreeAiModelId = (typeof FREEAI_MODEL_IDS)[number];

const FREEAI_MODEL_SET = new Set<string>(FREEAI_MODEL_IDS);

export function isFreeAiModel(model: string): boolean {
  return FREEAI_MODEL_SET.has(model.trim());
}

export function isFreeAiFallbackUrl(baseUrl: string): boolean {
  try {
    return new URL(baseUrl).hostname === 'www.freeai.com';
  } catch {
    return false;
  }
}
