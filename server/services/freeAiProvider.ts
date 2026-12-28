import {
  FREEAI_DEFAULT_BASE_URL,
  FREEAI_DEFAULT_CHAT_MODEL,
  FREEAI_DEFAULT_CODING_MODEL,
  isFreeAiModel,
} from '../../shared/freeAiModels.ts';

function env(name: string): string {
  return process.env[name]?.trim() || '';
}

export function freeAiApiKey(): string {
  return env('FREEAI_API_KEY');
}

export function freeAiBaseUrl(): string {
  return (env('FREEAI_BASE_URL') || FREEAI_DEFAULT_BASE_URL).replace(/\/+$/, '');
}

export function freeAiConfigured(): boolean {
  return Boolean(freeAiApiKey());
}

export function freeAiChatModel(): string {
  const requested = env('FREEAI_CHAT_MODEL') || env('FREEAI_AI_MODEL') || FREEAI_DEFAULT_CHAT_MODEL;
  return isFreeAiModel(requested) ? requested : FREEAI_DEFAULT_CHAT_MODEL;
}

export function freeAiCodingModel(): string {
  const requested = env('FREEAI_CODING_MODEL') || FREEAI_DEFAULT_CODING_MODEL;
  return isFreeAiModel(requested) ? requested : FREEAI_DEFAULT_CODING_MODEL;
}

export function freeAiCascadeModels(): string[] {
  const chat = freeAiChatModel();
  const coding = freeAiCodingModel();
  return chat === coding ? [chat] : [chat, coding];
}