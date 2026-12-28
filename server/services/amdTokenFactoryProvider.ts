import {
  AMD_TOKEN_FACTORY_DEFAULT_BASE_URL,
  AMD_TOKEN_FACTORY_DEFAULT_MODEL,
  AMD_TOKEN_FACTORY_MODEL_IDS,
  isAmdTokenFactoryModel,
} from '../../shared/amdTokenFactoryModels.ts';

function env(name: string): string {
  return process.env[name]?.trim() || '';
}

export function amdTokenFactoryApiKey(): string {
  return env('AMD_TOKEN_FACTORY_API_KEY');
}

export function amdTokenFactoryBaseUrl(): string {
  return (env('AMD_TOKEN_FACTORY_BASE_URL') || AMD_TOKEN_FACTORY_DEFAULT_BASE_URL).replace(/\/+$/, '');
}

export function amdTokenFactoryConfigured(): boolean {
  return Boolean(amdTokenFactoryApiKey());
}

export function amdTokenFactoryDefaultModel(): string {
  const requested = env('AMD_TOKEN_FACTORY_MODEL') || AMD_TOKEN_FACTORY_DEFAULT_MODEL;
  return isAmdTokenFactoryModel(requested) ? requested : AMD_TOKEN_FACTORY_DEFAULT_MODEL;
}

export function amdTokenFactoryModels(): string[] {
  const preferred = amdTokenFactoryDefaultModel();
  const list = [preferred, ...AMD_TOKEN_FACTORY_MODEL_IDS];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const model of list) {
    if (seen.has(model)) continue;
    seen.add(model);
    out.push(model);
  }
  return out;
}