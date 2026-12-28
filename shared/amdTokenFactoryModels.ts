export const AMD_TOKEN_FACTORY_DEFAULT_BASE_URL = 'https://developer.amd.com.cn/radeon/api/v1';

export const AMD_TOKEN_FACTORY_MODEL_IDS = [
  'DeepSeek-V4-Flash',
  'Qwen4-35B-A3B',
  'GLM-5.3-Flash',
  'MiMo-V2.6-Flash',
] as const;

export type AmdTokenFactoryModelId = (typeof AMD_TOKEN_FACTORY_MODEL_IDS)[number];

export const AMD_TOKEN_FACTORY_DEFAULT_MODEL: AmdTokenFactoryModelId = 'DeepSeek-V4-Flash';

const FACTORY_MODEL_SET = new Set<string>(AMD_TOKEN_FACTORY_MODEL_IDS);

export function isAmdTokenFactoryModel(model: string): boolean {
  return FACTORY_MODEL_SET.has(model.trim());
}

export function isAmdTokenFactoryFallbackUrl(baseUrl: string): boolean {
  try {
    const host = new URL(baseUrl).hostname.toLowerCase();
    return host.includes('amd.com.cn') || host.includes('developer.amd');
  } catch {
    return /amd\.com\.cn/i.test(baseUrl);
  }
}