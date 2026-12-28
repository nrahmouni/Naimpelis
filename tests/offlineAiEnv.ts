import { vi } from 'vitest';

// Keep offline tests offline even when the development environment has production keys.
export function stubOfflineAiEnv() {
  for (const name of [
    'FREEAI_API_KEY',
    'AMD_TOKEN_FACTORY_API_KEY',
    'AMD_TOKENLAB_API_KEY',
    'CINESTUDIO_TOKENLAB_API_KEY',
    'KAGGLE_TPU_BASE_URL',
    'NVIDIA_NIM_API_KEY',
    'GROQ_API_KEY',
    'SAMBANOVA_API_KEY',
    'CLOUDFLARE_ACCOUNT_ID',
    'CLOUDFLARE_API_TOKEN',
    'KILO_API_KEY',
    'KILO_FREE_ENABLED',
    'OVHCLOUD_ANON_ENABLED',
    'REQUESTY_API_KEY',
    'OPENROUTER_API_KEY',
    'ZAI_API_KEY',
    'VAAYA_API_KEY',
    'CINESTUDIO_FALLBACK_AI_BASE_URL',
    'SPEECHIFY_API_KEY',
    'FREESOUND_API_KEY',
  ])
    vi.stubEnv(name, '');
}
