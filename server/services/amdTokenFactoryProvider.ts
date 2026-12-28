import {
  AMD_TOKEN_FACTORY_DEFAULT_BASE_URL,
  AMD_TOKEN_FACTORY_DEFAULT_MODEL,
  isAmdTokenFactoryModel,
} from '../../shared/amdTokenFactoryModels.ts';

function env(name: string): string {
  return process.env[name]?.trim() || '';
}

export function amdTokenFactoryApiKey(): string {
  return env('AMD_TOKEN_FACTORY_API_KEY');
}

export function amdTokenFactoryBaseUrl(): string {
  return AMD_TOKEN_FACTORY_DEFAULT_BASE_URL;
}

export function amdTokenFactoryConfigured(): boolean {
  // The account must have points redemption disabled in Radeon Cloud.
  return env('AMD_TOKEN_FACTORY_FREE_ONLY') === '1' && Boolean(amdTokenFactoryApiKey());
}

export function amdTokenFactoryDefaultModel(): string {
  const requested = env('AMD_TOKEN_FACTORY_MODEL') || AMD_TOKEN_FACTORY_DEFAULT_MODEL;
  return isAmdTokenFactoryModel(requested) ? requested : AMD_TOKEN_FACTORY_DEFAULT_MODEL;
}

export function amdTokenFactoryModels(): string[] {
  // Do not retry every model on a shared daily quota.
  return [amdTokenFactoryDefaultModel()];
}
