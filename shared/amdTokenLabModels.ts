export const AMD_TOKENLAB_SCRIPT_MODELS = [
  'Gemma-4-31B-IT',
  'Qwen4-35B-A3B',
  'Qwen3.8-27B',
  'DeepSeek-V4-Flash',
  'GLM-5.3-Flash',
  'DeepSeek-V4.1-Flash',
] as const;

export type AmdTokenLabScriptModel = (typeof AMD_TOKENLAB_SCRIPT_MODELS)[number];

export const AMD_TOKENLAB_DEFAULT_SCRIPT_MODEL: AmdTokenLabScriptModel = 'Gemma-4-31B-IT';
export const AMD_TOKENLAB_SCRIPT_FALLBACK_MODEL: AmdTokenLabScriptModel = 'Qwen4-35B-A3B';
export const AMD_TOKENLAB_DEFAULT_VISION_MODEL = 'Qwen3.8-27B';
export const AMD_TOKENLAB_DEFAULT_DECISION_MODEL = 'Clef';
export const AMD_TOKENLAB_MAX_REQUESTS_PER_MINUTE = 30;

const SCRIPT_MODEL_SET = new Set<string>(AMD_TOKENLAB_SCRIPT_MODELS);

export function isAmdTokenLabScriptModel(value: unknown): value is AmdTokenLabScriptModel {
  return typeof value === 'string' && SCRIPT_MODEL_SET.has(value);
}

export function resolveAmdTokenLabScriptModel(value: unknown): AmdTokenLabScriptModel {
  return isAmdTokenLabScriptModel(value) ? value : AMD_TOKENLAB_DEFAULT_SCRIPT_MODEL;
}

export function amdTokenLabScriptFallbackModel(model: string): AmdTokenLabScriptModel {
  return model === AMD_TOKENLAB_DEFAULT_SCRIPT_MODEL
    ? AMD_TOKENLAB_SCRIPT_FALLBACK_MODEL
    : AMD_TOKENLAB_DEFAULT_SCRIPT_MODEL;
}
