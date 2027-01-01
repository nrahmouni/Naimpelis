import {
  AMD_TOKENLAB_DEFAULT_SCRIPT_MODEL,
  AMD_TOKENLAB_DEFAULT_VISION_MODEL,
  AMD_TOKENLAB_SCRIPT_MODELS,
} from '../../../shared/amdTokenLabModels.ts';
import {
  AMD_TOKEN_FACTORY_MODEL_IDS,
  isAmdTokenFactoryModel,
} from '../../../shared/amdTokenFactoryModels.ts';
import {
  FREEAI_MODEL_IDS,
  isFreeAiModel,
} from '../../../shared/freeAiModels.ts';
import {
  AICHAT_AUTO_CASCADE,
  AICHAT_AUTO_EXTRAS,
  AICHAT_OPTIONAL_PROVIDER_ENV,
  type AiChatCapability,
  type AiChatLiveStatus,
  type AiChatProviderHealth,
  type AiChatProviderId,
  type AiChatPublicModel,
} from '../../../shared/aichat.ts';
import {
  kaggleTpuApiKey,
  kaggleTpuBaseUrl,
  kaggleTpuConfigured,
  kaggleTpuModel,
} from '../kaggleTpuProvider.ts';
import { amdTokenFactoryApiKey, amdTokenFactoryBaseUrl, amdTokenFactoryConfigured, amdTokenFactoryDefaultModel } from '../amdTokenFactoryProvider.ts';
import { freeAiApiKey, freeAiBaseUrl, freeAiConfigured, freeAiChatModel, freeAiCodingModel } from '../freeAiProvider.ts';
import { amdTokenLabApiKey, envFlagDefaultOn, envValue } from './aichatSecrets.ts';

export const NVIDIA_BASE_URL = 'https://integrate.api.nvidia.com/v1';
export const GROQ_BASE_URL = 'https://api.groq.com/openai/v1';
export const AMD_BASE_URL = 'https://api.tokenlab.amd.com/v1';
export const KILO_BASE_URL = 'https://ai-gateway.kilo.ai/api/v1';
export const OVH_BASE_URL = 'https://oai.endpoints.kepler.ai.cloud.ovh.net/v1';
export const REQUESTY_BASE_URL = 'https://router.requesty.ai/v1';
export const OPENROUTER_BASE_URL = 'https://openrouter.ai/api/v1';
export const ZAI_DEFAULT_BASE_URL = 'https://api.z.ai/api/paas/v4';
export const VAAYA_DEFAULT_BASE_URL = 'https://vaaya.ai/api/llm/v1';

export const NVIDIA_VISION_MODEL = 'nvidia/nemotron-3.5-super-vl-120b-a12b';
export const NVIDIA_LIGHTNING_MODEL = 'nvidia/nemotron-3.5-lightning-30b-a3b';
export const GROQ_DEFAULT_MODEL = 'openai/gpt-oss-120b';
export const GROQ_FAST_MODEL = 'openai/gpt-oss-20b';
export const GROQ_QWEN_MODEL = 'qwen/qwen3.8-27b';
export const CLOUDFLARE_DEFAULT_MODEL = '@cf/meta/llama-3.3-70b-instruct-fp8-fast';
export const CLOUDFLARE_IMAGE_MODEL = '@cf/black-forest-labs/flux-1-schnell';
export const CLOUDFLARE_IMAGE_MODELS = [
  '@cf/black-forest-labs/flux-1-schnell',
  '@cf/black-forest-labs/flux-2-klein-4b',
  '@cf/leonardo/lucid-origin',
] as const;
export const KILO_DEFAULT_MODEL = 'kilo-auto/free';
export const OVH_DEFAULT_MODEL = 'Qwen3.8-27B';
export const OVH_VISION_MODEL = 'qwen3-vl-30b-a3b';
export const KAGGLE_MODELS = ['glm-5.3-flash', 'qwen3.8-27b'] as const;

const GROQ_FREE_MODELS = new Set([
  GROQ_DEFAULT_MODEL,
  GROQ_FAST_MODEL,
  GROQ_QWEN_MODEL,
]);

const NVIDIA_FREE_MODELS = new Set([
  NVIDIA_VISION_MODEL,
  NVIDIA_LIGHTNING_MODEL,
]);

const REQUESTY_FREE_MODELS = new Set([
  'google/gemma-4-31b-it',
  'gemma-4-31b-it',
  'nvidia/nemotron-3.5-lightning-30b-a3b',
  'nvidia/nemotron-3-nano-omni-30b-a3b-reasoning',
]);

const ZAI_FREE_MODELS = new Set(['glm-4.7-flash', 'glm-4.5-flash', 'glm-4.6v-flash']);
const OVH_FREE_MODELS = new Set([
  'gpt-oss-120b',
  'gpt-oss-20b',
  'Qwen3.8-27B',
  'Qwen3.6-27B',
  'qwen-3-8-27b',
  'qwen-3-6-27b',
  OVH_VISION_MODEL,
]);
const OVH_DEFAULT_MODELS = [OVH_DEFAULT_MODEL, OVH_VISION_MODEL] as const;

export interface AiChatRuntimeTarget {
  providerId: Exclude<AiChatProviderId, 'auto'>;
  providerLabel: string;
  modelId: string;
  baseUrl: string;
  apiKey: string;
  anonymous?: boolean;
  vision: boolean;
  imageGen?: boolean;
}

interface ModelDraft {
  providerId: Exclude<AiChatProviderId, 'auto'>;
  providerLabel: string;
  modelId: string;
  label: string;
  capabilities: AiChatCapability[];
  contextWindow: number | null;
  contextLabel: string;
  priority: number;
  tags: string[];
}

function unique(values: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const value of values) {
    const clean = value.trim();
    if (!clean || seen.has(clean)) continue;
    seen.add(clean);
    out.push(clean);
  }
  return out;
}

function splitList(raw: string): string[] {
  return raw
    .split(/[,\n]/)
    .map((item) => item.trim())
    .filter(Boolean);
}

function looksPaidModel(modelId: string): boolean {
  const id = modelId.toLowerCase();
  if (id.includes(':free') || id.endsWith('/free') || id.includes('gpt-oss')) return false;
  return /(^|\/)(gpt-4|gpt-5|o1-|o3-|claude-3|claude-4|gemini-1\.5-pro|gemini-2)/i.test(id);
}

function isDisabledBrokenModel(modelId: string): boolean {
  const id = modelId.toLowerCase();
  return id.includes('nemotron-3-ultra-550b') || id.includes('sambanova');
}

export function kaggleBaseUrl(): string {
  return kaggleTpuBaseUrl();
}

export function kaggleOrigin(): string {
  const base = kaggleBaseUrl();
  if (!base) return '';
  try {
    const url = new URL(base);
    return url.origin;
  } catch {
    return base.replace(/\/v1$/i, '');
  }
}

export function cloudflareBaseUrl(): string {
  const account = envValue('CLOUDFLARE_ACCOUNT_ID');
  if (!account) return '';
  return `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(account)}/ai/v1`;
}

export function cloudflareHealthUrl(): string {
  const account = envValue('CLOUDFLARE_ACCOUNT_ID');
  if (!account) return '';
  return `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(account)}/ai/models/search?name=llama-3.3-70b-instruct-fp8-fast`;
}

export function cloudflareImageRunUrl(modelId: string): string {
  const account = envValue('CLOUDFLARE_ACCOUNT_ID');
  if (!account) return '';
  const cleanModel = modelId.trim().replace(/^\/+/, '');
  if (!cleanModel.startsWith('@cf/')) return '';
  return `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(account)}/ai/run/${cleanModel}`;
}

// Private inference is opt-in. Never send automatic or fallback traffic here.
const catalogProviders = [...AICHAT_AUTO_CASCADE, ...AICHAT_AUTO_EXTRAS, 'riffan-qwen', 'ornith'] as const;

export function isOptionalProvider(providerId: Exclude<AiChatProviderId, 'auto'>): boolean {
  return providerId === 'ornith' || providerId === 'riffan-qwen' || AICHAT_AUTO_EXTRAS.includes(providerId);
}

export function isProviderConfigured(providerId: Exclude<AiChatProviderId, 'auto'>): boolean {
  switch (providerId) {
    case 'ornith':
      return envValue('RIFFAN_ORNITH_API_KEY').length >= 24;
    case 'riffan-qwen':
      return envValue('RIFFAN_QWEN_API_KEY').length >= 24;
    case 'kaggle':
      return kaggleTpuConfigured();
    case 'nvidia':
      return Boolean(envValue('NVIDIA_NIM_API_KEY'));
    case 'freeai':
      return freeAiConfigured();
    case 'groq':
      return Boolean(envValue('GROQ_API_KEY'));
    case 'cloudflare':
      return Boolean(envValue('CLOUDFLARE_ACCOUNT_ID') && envValue('CLOUDFLARE_API_TOKEN'));
    case 'amd':
      return Boolean(amdTokenLabApiKey());
    case 'amd-factory':
      return amdTokenFactoryConfigured();
    case 'requesty':
      return Boolean(envValue('REQUESTY_API_KEY'));
    case 'openrouter':
      return Boolean(envValue('OPENROUTER_API_KEY'));
    case 'zai':
      return Boolean(envValue('ZAI_API_KEY'));
    case 'kilo':
      return Boolean(envValue('KILO_API_KEY')) || envFlagDefaultOn('KILO_FREE_ENABLED');
    case 'vaaya':
      return Boolean(envValue('VAAYA_API_KEY'));
    case 'ovhcloud':
      return envFlagDefaultOn('OVHCLOUD_ANON_ENABLED');
    default:
      return false;
  }
}

function nvidiaModels(): string[] {
  return unique([
    envValue('NVIDIA_NIM_MODEL'),
    NVIDIA_LIGHTNING_MODEL,
    NVIDIA_VISION_MODEL,
    ...splitList(envValue('NVIDIA_NIM_MODELS')),
  ]).filter((model) => NVIDIA_FREE_MODELS.has(model) && !looksPaidModel(model) && !isDisabledBrokenModel(model));
}

function freeAiModels(): string[] {
  const configured = unique([
    freeAiChatModel(),
    freeAiCodingModel(),
    envValue('FREEAI_REASONING_MODEL') || 'auto/reasoning:free',
    ...splitList(envValue('FREEAI_MODELS')),
    ...FREEAI_MODEL_IDS,
  ]);
  return configured.filter((model) => isFreeAiModel(model));
}

function amdFactoryModels(): string[] {
  const preferred = amdTokenFactoryDefaultModel();
  return unique([
    preferred,
    ...AMD_TOKEN_FACTORY_MODEL_IDS,
    ...splitList(envValue('AMD_TOKEN_FACTORY_MODELS')),
  ]).filter((model) => isAmdTokenFactoryModel(model));
}

function groqModels(): string[] {
  const configured = unique([
    envValue('GROQ_AI_MODEL') || GROQ_DEFAULT_MODEL,
    GROQ_DEFAULT_MODEL,
    GROQ_FAST_MODEL,
    GROQ_QWEN_MODEL,
    ...splitList(envValue('GROQ_AI_MODELS')),
  ]);
  return configured.filter((model) => GROQ_FREE_MODELS.has(model) && !looksPaidModel(model));
}

function kaggleModels(): string[] {
  return unique([
    kaggleTpuModel(),
    ...KAGGLE_MODELS,
    ...splitList(envValue('KAGGLE_TPU_MODELS')),
  ]).filter((model) => (KAGGLE_MODELS as readonly string[]).includes(model) || model === kaggleTpuModel());
}

function cloudflareModels(): string[] {
  return unique([
    envValue('CLOUDFLARE_AI_MODEL') || CLOUDFLARE_DEFAULT_MODEL,
    CLOUDFLARE_DEFAULT_MODEL,
    ...splitList(envValue('CLOUDFLARE_AI_MODELS')),
  ]).filter((model) => model.startsWith('@cf/') && !looksPaidModel(model) && !isCloudflareImageModel(model));
}

function isCloudflareImageModel(modelId: string): boolean {
  return /flux|stable-diffusion|dreamshaper|lucid-origin/i.test(modelId);
}

function cloudflareImageModels(): string[] {
  const configured = envValue('CLOUDFLARE_IMAGE_MODEL');
  return unique([
    configured && configured.startsWith('@cf/') ? configured : CLOUDFLARE_IMAGE_MODEL,
    ...CLOUDFLARE_IMAGE_MODELS,
  ]).filter((model) => model.startsWith('@cf/') && !looksPaidModel(model) && !/sdxl-lightning|stable-diffusion-xl-lightning/i.test(model));
}

function amdModels(): string[] {
  return unique([
    envValue('AMD_TOKENLAB_TEXT_MODEL') || AMD_TOKENLAB_DEFAULT_SCRIPT_MODEL,
    ...AMD_TOKENLAB_SCRIPT_MODELS,
    envValue('AMD_TOKENLAB_VISION_MODEL') || AMD_TOKENLAB_DEFAULT_VISION_MODEL,
  ]).filter((model) => !looksPaidModel(model));
}

function ovhModels(): string[] {
  const preferred = envValue('OVHCLOUD_AI_MODEL');
  return unique([
    preferred && OVH_FREE_MODELS.has(preferred) ? preferred : OVH_DEFAULT_MODEL,
    ...OVH_DEFAULT_MODELS,
  ]).filter((model) => OVH_FREE_MODELS.has(model));
}

function draftsForProvider(providerId: Exclude<AiChatProviderId, 'auto'>): ModelDraft[] {
  switch (providerId) {
    case 'ornith':
      return [{ providerId, providerLabel: 'Ornith privado', modelId: 'Ornith-1.5-9B',
        label: 'Ornith 1.5 9B · Q4_K_M', capabilities: ['text'],
        contextWindow: 16384, contextLabel: '16k', priority: 100, tags: ['GGUF', 'Privado'] }];
    case 'riffan-qwen':
      return [{ providerId, providerLabel: 'Riffan VPS', modelId: 'qwen36-27b',
        label: 'Qwen3.6 27B Abliterated · Q4_K_XL', capabilities: ['text'],
        contextWindow: 8192, contextLabel: '8k', priority: 99, tags: ['GGUF', 'VPS'] }];
    case 'kaggle':
      return kaggleModels().map((modelId, index) => ({
        providerId,
        providerLabel: 'Kaggle TPU Bridge',
        modelId,
        label: modelId === 'glm-5.3-flash' ? 'GLM 5.3 Flash · 320B MoE' : modelId === 'qwen3.8-27b' ? 'Qwen 3.8 27B · BF16' : modelId,
        capabilities: ['text', 'long-context', 'fast', 'reasoning'],
        contextWindow: 262144,
        contextLabel: '262k',
        priority: 10 + index,
        tags: ['262k', 'TPU', modelId.includes('glm') ? '320B MoE' : 'BF16'],
      }));
    case 'nvidia':
      return nvidiaModels().map((modelId, index) => {
        const vision = modelId === NVIDIA_VISION_MODEL || /vl|vision|omni/i.test(modelId);
        const lightning = modelId === NVIDIA_LIGHTNING_MODEL || modelId.includes('lightning');
        return {
          providerId,
          providerLabel: 'NVIDIA NIM',
          modelId,
          label: vision ? 'Nemotron Super VL 120B' : lightning ? 'Nemotron Lightning 30B' : modelId,
          capabilities: vision
            ? (['text', 'vision', 'reasoning', 'fast'] as AiChatCapability[])
            : (['text', 'fast', 'reasoning'] as AiChatCapability[]),
          contextWindow: 128000,
          contextLabel: '128k',
          priority: 20 + index,
          tags: vision ? ['Vision', '120B'] : lightning ? ['Lightning', '30B MoE'] : ['NIM'],
        };
      });
    case 'freeai':
      return freeAiModels().map((modelId, index) => ({
        providerId,
        providerLabel: 'FreeAI.com',
        modelId,
        label: modelId === 'auto/chat:free' ? 'FreeAI Chat' : modelId === 'auto/coding:free' ? 'FreeAI Coding' : 'FreeAI Reasoning',
        capabilities: modelId === 'auto/reasoning:free' ? ['text', 'reasoning'] : ['text', 'fast'],
        contextWindow: 128000,
        contextLabel: '128k',
        priority: 18 + index,
        tags: ['Free'],
      }));
    case 'groq':
      return groqModels().map((modelId, index) => {
        const supportsWeb = modelId === GROQ_DEFAULT_MODEL || modelId === GROQ_FAST_MODEL;
        return {
          providerId,
          providerLabel: 'Groq',
          modelId,
          label: modelId === GROQ_DEFAULT_MODEL
            ? 'GPT-OSS 120B'
            : modelId === GROQ_FAST_MODEL
              ? 'GPT-OSS 20B'
              : modelId === GROQ_QWEN_MODEL
                ? 'Qwen 3.8 27B'
                : modelId,
          capabilities: supportsWeb
            ? (['text', 'fast', 'reasoning', 'web-search'] as AiChatCapability[])
            : (['text', 'fast', 'reasoning'] as AiChatCapability[]),
          contextWindow: 131072,
          contextLabel: '128k',
          priority: 30 + index,
          tags: supportsWeb ? ['Ultra-Fast', 'Web', 'Groq'] : ['Ultra-Fast', 'Groq'],
        };
      });
    case 'cloudflare': {
      const textDrafts: ModelDraft[] = cloudflareModels().map((modelId, index) => ({
        providerId,
        providerLabel: 'Cloudflare Workers AI',
        modelId,
        label: modelId.replace('@cf/', ''),
        capabilities: ['text', 'fast'],
        contextWindow: 24000,
        contextLabel: '24k',
        priority: 40 + index,
        tags: ['Workers AI', 'Free daily'],
      }));
      const imageDrafts: ModelDraft[] = cloudflareImageModels().map((modelId, index) => ({
        providerId,
        providerLabel: 'Cloudflare Workers AI',
        modelId,
        label: modelId === '@cf/black-forest-labs/flux-1-schnell'
          ? 'FLUX.1 Schnell'
          : modelId === '@cf/black-forest-labs/flux-2-klein-4b'
            ? 'FLUX.2 Klein 4B'
            : modelId === '@cf/leonardo/lucid-origin'
              ? 'Leonardo Lucid Origin'
              : modelId.replace('@cf/', ''),
        capabilities: ['image-gen', 'fast'],
        contextWindow: null,
        contextLabel: 'Imagen',
        priority: 45 + index,
        tags: ['Image Gen', 'Free daily'],
      }));
      return [...textDrafts, ...imageDrafts];
    }
    case 'amd-factory':
      if (!amdTokenFactoryConfigured()) return [];
      return amdFactoryModels().map((modelId, index) => ({
        providerId,
        providerLabel: 'AMD Token Factory',
        modelId,
        label: modelId,
        capabilities: ['text'],
        contextWindow: null,
        contextLabel: '—',
        priority: 52 + index,
        tags: ['AMD', 'Optional'],
      }));
    case 'amd':
      return amdModels().map((modelId, index) => ({
        providerId,
        providerLabel: 'AMD Token Lab',
        modelId,
        label: modelId,
        capabilities: /qwen3\.8/i.test(modelId)
          ? (['text', 'vision', 'fast'] as AiChatCapability[])
          : (['text', 'fast'] as AiChatCapability[]),
        contextWindow: 128000,
        contextLabel: '128k',
        priority: 50 + index,
        tags: /qwen3\.8/i.test(modelId) ? ['Vision', 'AMD'] : ['AMD Free'],
      }));
    case 'requesty': {
      const modelId = envValue('REQUESTY_AI_MODEL') || 'google/gemma-4-31b-it';
      if (!REQUESTY_FREE_MODELS.has(modelId) || isDisabledBrokenModel(modelId)) return [];
      return [{
        providerId,
        providerLabel: 'Requesty',
        modelId,
        label: modelId,
        capabilities: /omni|vl|vision/i.test(modelId) ? ['text', 'vision', 'fast'] : ['text', 'fast'],
        contextWindow: 128000,
        contextLabel: '128k',
        priority: 60,
        tags: ['Free'],
      }];
    }
    case 'openrouter': {
      const models = unique([
        envValue('OPENROUTER_AI_MODEL') || 'z-ai/glm-5.3:free',
        'google/gemma-4-31b-it:free',
      ]).filter((model) => model.endsWith(':free') && !looksPaidModel(model));
      return models.map((modelId, index) => ({
        providerId,
        providerLabel: 'OpenRouter Free',
        modelId,
        label: modelId,
        capabilities: ['text', 'reasoning'],
        contextWindow: 128000,
        contextLabel: '128k',
        priority: 70 + index,
        tags: [':free'],
      }));
    }
    case 'zai': {
      const modelId = envValue('ZAI_AI_MODEL') || 'glm-4.7-flash';
      if (!ZAI_FREE_MODELS.has(modelId)) return [];
      return [{
        providerId,
        providerLabel: 'Z.ai',
        modelId,
        label: modelId,
        capabilities: modelId.includes('v-flash') ? ['text', 'vision', 'fast'] : ['text', 'fast'],
        contextWindow: 128000,
        contextLabel: '128k',
        priority: 80,
        tags: ['Flash', 'Free'],
      }];
    }
    case 'kilo': {
      const modelId = envValue('KILO_AI_MODEL') || KILO_DEFAULT_MODEL;
      if (modelId !== KILO_DEFAULT_MODEL && !modelId.endsWith(':free') && !modelId.endsWith('/free')) return [];
      return [{
        providerId,
        providerLabel: 'Kilo Free',
        modelId,
        label: modelId,
        capabilities: ['text', 'fast'],
        contextWindow: 128000,
        contextLabel: '128k',
        priority: 90,
        tags: ['Free', 'No card'],
      }];
    }
    case 'vaaya': {
      const modelId = envValue('VAAYA_MODEL') || 'vaaya/free';
      if (modelId !== 'vaaya/free' && !modelId.endsWith(':free')) return [];
      return [{
        providerId,
        providerLabel: 'Vaaya',
        modelId,
        label: modelId,
        capabilities: ['text', 'fast'],
        contextWindow: 32000,
        contextLabel: '32k',
        priority: 100,
        tags: ['Free'],
      }];
    }
    case 'ovhcloud':
      return ovhModels().map((modelId, index) => {
        const vision = modelId === OVH_VISION_MODEL || /vl|vision/i.test(modelId);
        return {
          providerId,
          providerLabel: 'OVHcloud Anonymous',
          modelId,
          label: vision ? 'Qwen3 VL 30B' : modelId,
          capabilities: vision ? (['text', 'vision', 'fast'] as AiChatCapability[]) : (['text', 'fast'] as AiChatCapability[]),
          contextWindow: 128000,
          contextLabel: '128k',
          priority: 110 + index,
          tags: vision ? ['Vision', 'Anonymous', 'Free'] : ['Anonymous', 'Free'],
        };
      });
    default:
      return [];
  }
}

export function listConfiguredProviderIds(): Array<Exclude<AiChatProviderId, 'auto'>> {
  return catalogProviders.filter((id) => isProviderConfigured(id));
}

export function resolveRuntimeTarget(
  providerId: Exclude<AiChatProviderId, 'auto'>,
  modelId?: string,
): AiChatRuntimeTarget | null {
  if (!isProviderConfigured(providerId)) return null;
  const drafts = draftsForProvider(providerId);
  if (!drafts.length) return null;
  const selected = modelId
    ? drafts.find((draft) => draft.modelId === modelId) || null
    : drafts[0];
  if (!selected) return null;

  const vision = selected.capabilities.includes('vision');
  const imageGen = selected.capabilities.includes('image-gen');
  switch (providerId) {
    case 'ornith':
      return { providerId, providerLabel: selected.providerLabel, modelId: selected.modelId,
        baseUrl: envValue('RIFFAN_ORNITH_LOCAL') === '1' ? 'http://127.0.0.1:18761/v1' : 'http://riffan-ornith:8080/v1', apiKey: envValue('RIFFAN_ORNITH_API_KEY'),
        anonymous: false, vision: false };
    case 'riffan-qwen':
      return { providerId, providerLabel: selected.providerLabel, modelId: selected.modelId,
        baseUrl: 'http://riffan-qwen:8080/v1', apiKey: envValue('RIFFAN_QWEN_API_KEY'),
        anonymous: false, vision: false };
    case 'kaggle':
      return {
        providerId,
        providerLabel: selected.providerLabel,
        modelId: selected.modelId,
        baseUrl: kaggleBaseUrl(),
        apiKey: kaggleTpuApiKey(),
        anonymous: !kaggleTpuApiKey(),
        vision,
      };
    case 'nvidia':
      return {
        providerId,
        providerLabel: selected.providerLabel,
        modelId: selected.modelId,
        baseUrl: NVIDIA_BASE_URL,
        apiKey: envValue('NVIDIA_NIM_API_KEY'),
        vision,
      };
    case 'freeai':
      return {
        providerId,
        providerLabel: selected.providerLabel,
        modelId: selected.modelId,
        baseUrl: freeAiBaseUrl(),
        apiKey: freeAiApiKey(),
        vision,
      };
    case 'groq':
      return {
        providerId,
        providerLabel: selected.providerLabel,
        modelId: selected.modelId,
        baseUrl: GROQ_BASE_URL,
        apiKey: envValue('GROQ_API_KEY'),
        vision,
      };
    case 'cloudflare':
      return {
        providerId,
        providerLabel: selected.providerLabel,
        modelId: selected.modelId,
        baseUrl: cloudflareBaseUrl(),
        apiKey: envValue('CLOUDFLARE_API_TOKEN'),
        vision,
        imageGen,
      };
    case 'amd':
      return {
        providerId,
        providerLabel: selected.providerLabel,
        modelId: selected.modelId,
        baseUrl: AMD_BASE_URL,
        apiKey: amdTokenLabApiKey(),
        vision,
      };
    case 'amd-factory':
      return {
        providerId,
        providerLabel: selected.providerLabel,
        modelId: selected.modelId,
        baseUrl: amdTokenFactoryBaseUrl(),
        apiKey: amdTokenFactoryApiKey(),
        vision,
      };
    case 'requesty':
      return {
        providerId,
        providerLabel: selected.providerLabel,
        modelId: selected.modelId,
        baseUrl: REQUESTY_BASE_URL,
        apiKey: envValue('REQUESTY_API_KEY'),
        vision,
      };
    case 'openrouter':
      return {
        providerId,
        providerLabel: selected.providerLabel,
        modelId: selected.modelId,
        baseUrl: OPENROUTER_BASE_URL,
        apiKey: envValue('OPENROUTER_API_KEY'),
        vision,
      };
    case 'zai':
      return {
        providerId,
        providerLabel: selected.providerLabel,
        modelId: selected.modelId,
        baseUrl: (envValue('ZAI_AI_BASE_URL') || ZAI_DEFAULT_BASE_URL).replace(/\/+$/, ''),
        apiKey: envValue('ZAI_API_KEY'),
        vision,
      };
    case 'kilo':
      return {
        providerId,
        providerLabel: selected.providerLabel,
        modelId: selected.modelId,
        baseUrl: KILO_BASE_URL,
        apiKey: envValue('KILO_API_KEY'),
        anonymous: !envValue('KILO_API_KEY'),
        vision,
      };
    case 'vaaya':
      return {
        providerId,
        providerLabel: selected.providerLabel,
        modelId: selected.modelId,
        baseUrl: (envValue('VAAYA_BASE_URL') || VAAYA_DEFAULT_BASE_URL).replace(/\/+$/, ''),
        apiKey: envValue('VAAYA_API_KEY'),
        vision,
      };
    case 'ovhcloud':
      return {
        providerId,
        providerLabel: selected.providerLabel,
        modelId: selected.modelId,
        baseUrl: OVH_BASE_URL,
        apiKey: '',
        anonymous: true,
        vision,
      };
    default:
      return null;
  }
}

export function listPublicModels(
  liveByProvider: Partial<Record<string, AiChatLiveStatus>> = {},
  liveByModel: Partial<Record<string, { live: AiChatLiveStatus; detail?: string }>> = {},
): AiChatPublicModel[] {
  const models: AiChatPublicModel[] = [];
  for (const providerId of catalogProviders) {
    const configured = isProviderConfigured(providerId);
    const live = configured ? liveByProvider[providerId] || 'unknown' : 'unconfigured';
    for (const draft of draftsForProvider(providerId)) {
      const modelKey = `${draft.providerId}:${draft.modelId}`;
      const overlay = liveByModel[modelKey];
      models.push({
        id: modelKey,
        providerId: draft.providerId,
        providerLabel: draft.providerLabel,
        modelId: draft.modelId,
        label: draft.label,
        configured,
        live: configured ? overlay?.live || live : 'unconfigured',
        capabilities: draft.capabilities,
        contextWindow: draft.contextWindow,
        contextLabel: draft.contextLabel,
        priority: draft.priority,
        vision: draft.capabilities.includes('vision'),
        imageGen: draft.capabilities.includes('image-gen'),
        tags: draft.tags,
        liveDetail: overlay?.detail,
      });
    }
  }
  return models;
}

export function defaultModelForProvider(providerId: Exclude<AiChatProviderId, 'auto'>): string | null {
  return draftsForProvider(providerId).find((draft) => !draft.capabilities.includes('image-gen'))?.modelId
    || draftsForProvider(providerId)[0]?.modelId
    || null;
}

export function findImageGenTargets(): AiChatRuntimeTarget[] {
  const targets: AiChatRuntimeTarget[] = [];
  for (const providerId of catalogProviders) {
    const drafts = draftsForProvider(providerId).filter((draft) => draft.capabilities.includes('image-gen'));
    for (const draft of drafts) {
      const target = resolveRuntimeTarget(providerId, draft.modelId);
      if (target) targets.push(target);
    }
  }
  return targets;
}

export function findVisionTarget(providerId?: Exclude<AiChatProviderId, 'auto'>): AiChatRuntimeTarget | null {
  const order = providerId ? [providerId] : [...AICHAT_AUTO_CASCADE, ...AICHAT_AUTO_EXTRAS];
  for (const id of order) {
    const visionModel = draftsForProvider(id).find((draft) => draft.capabilities.includes('vision'));
    if (!visionModel) continue;
    const target = resolveRuntimeTarget(id, visionModel.modelId);
    if (target) return target;
  }
  return null;
}

export function autoCascadeTargets(options?: { vision?: boolean }): AiChatRuntimeTarget[] {
  const order = [...AICHAT_AUTO_CASCADE, ...AICHAT_AUTO_EXTRAS];
  const targets: AiChatRuntimeTarget[] = [];
  for (const providerId of order) {
    if (options?.vision) {
      const visionModels = draftsForProvider(providerId).filter((draft) => draft.capabilities.includes('vision'));
      for (const visionModel of visionModels) {
        const target = resolveRuntimeTarget(providerId, visionModel.modelId);
        if (target) targets.push(target);
      }
      continue;
    }
    const target = resolveRuntimeTarget(providerId);
    if (target) targets.push(target);
  }
  if (options?.vision) {
    const ovhVision = resolveRuntimeTarget('ovhcloud', OVH_VISION_MODEL);
    if (ovhVision && !targets.some((item) => item.providerId === 'ovhcloud' && item.modelId === OVH_VISION_MODEL)) {
      targets.push(ovhVision);
    }
  }
  return targets;
}

export function publicProviderHealthSkeleton(): AiChatProviderHealth[] {
  return catalogProviders.map((providerId) => {
    const configured = isProviderConfigured(providerId);
    const label = draftsForProvider(providerId)[0]?.providerLabel || providerId;
    const optional = isOptionalProvider(providerId);
    return {
      providerId,
      label,
      configured,
      live: configured ? 'unknown' : 'unconfigured',
      latencyMs: null,
      detail: configured ? 'Pendiente de comprobar' : 'Sin configurar',
      optional,
      envHint: AICHAT_OPTIONAL_PROVIDER_ENV[providerId],
    };
  });
}

export function isKnownProviderId(value: unknown): value is AiChatProviderId {
  return (
    value === 'auto' ||
    value === 'ornith' ||
    value === 'riffan-qwen' ||
    value === 'kaggle' ||
    value === 'nvidia' ||
    value === 'freeai' ||
    value === 'groq' ||
    value === 'cloudflare' ||
    value === 'amd' ||
    value === 'amd-factory' ||
    value === 'requesty' ||
    value === 'openrouter' ||
    value === 'zai' ||
    value === 'kilo' ||
    value === 'vaaya' ||
    value === 'ovhcloud'
  );
}

export function listCatalogDraftsForAudit(): Array<{ providerId: string; modelId: string; vision: boolean }> {
  const rows: Array<{ providerId: string; modelId: string; vision: boolean }> = [];
  for (const providerId of catalogProviders) {
    for (const draft of draftsForProvider(providerId)) {
      rows.push({
        providerId,
        modelId: draft.modelId,
        vision: draft.capabilities.includes('vision'),
      });
    }
  }
  return rows;
}
