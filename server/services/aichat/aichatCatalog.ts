import {
  AMD_TOKENLAB_DEFAULT_SCRIPT_MODEL,
  AMD_TOKENLAB_DEFAULT_VISION_MODEL,
  AMD_TOKENLAB_SCRIPT_MODELS,
} from '../../../shared/amdTokenLabModels.ts';
import {
  AICHAT_AUTO_CASCADE,
  AICHAT_AUTO_EXTRAS,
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
import { envFlag, envValue } from './aichatSecrets.ts';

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
export const NVIDIA_ULTRA_MODEL = 'nvidia/nemotron-3-ultra-550b-a55b';
export const GROQ_DEFAULT_MODEL = 'openai/gpt-oss-120b';
export const CLOUDFLARE_DEFAULT_MODEL = '@cf/meta/llama-3.3-70b-instruct-fp8-fast';
export const KAGGLE_MODELS = ['glm-5.3-flash', 'qwen3.8-27b'] as const;

const GROQ_FREE_MODELS = new Set([
  'openai/gpt-oss-120b',
  'openai/gpt-oss-20b',
  'llama-3.3-70b-versatile',
  'llama-3.1-8b-instant',
  'qwen/qwen3-32b',
  'qwen/qwen3.8-27b',
  'moonshotai/kimi-k2-instruct',
]);

const REQUESTY_FREE_MODELS = new Set([
  'google/gemma-4-31b-it',
  'gemma-4-31b-it',
  'nvidia/nemotron-3-ultra-550b-a55b',
  'nvidia/nemotron-3.5-lightning-30b-a3b',
  'nvidia/nemotron-3-nano-omni-30b-a3b-reasoning',
]);

const ZAI_FREE_MODELS = new Set(['glm-4.7-flash', 'glm-4.5-flash', 'glm-4.6v-flash']);
const OVH_FREE_MODELS = new Set(['gpt-oss-120b', 'gpt-oss-20b', 'Qwen3.8-27B', 'Qwen3.6-27B', 'qwen-3-8-27b', 'qwen-3-6-27b']);

export interface AiChatRuntimeTarget {
  providerId: Exclude<AiChatProviderId, 'auto'>;
  providerLabel: string;
  modelId: string;
  baseUrl: string;
  apiKey: string;
  anonymous?: boolean;
  vision: boolean;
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

export function isProviderConfigured(providerId: Exclude<AiChatProviderId, 'auto'>): boolean {
  switch (providerId) {
    case 'kaggle':
      return kaggleTpuConfigured();
    case 'nvidia':
      return Boolean(envValue('NVIDIA_NIM_API_KEY'));
    case 'groq':
      return Boolean(envValue('GROQ_API_KEY'));
    case 'cloudflare':
      return Boolean(envValue('CLOUDFLARE_ACCOUNT_ID') && envValue('CLOUDFLARE_API_TOKEN'));
    case 'amd':
      return Boolean(envValue('AMD_TOKENLAB_API_KEY') || envValue('CINESTUDIO_TOKENLAB_API_KEY'));
    case 'requesty':
      return Boolean(envValue('REQUESTY_API_KEY'));
    case 'openrouter':
      return Boolean(envValue('OPENROUTER_API_KEY'));
    case 'zai':
      return Boolean(envValue('ZAI_API_KEY'));
    case 'kilo':
      return Boolean(envValue('KILO_API_KEY')) || envFlag('KILO_FREE_ENABLED');
    case 'vaaya':
      return Boolean(envValue('VAAYA_API_KEY'));
    case 'ovhcloud':
      return envFlag('OVHCLOUD_ANON_ENABLED');
    default:
      return false;
  }
}

function nvidiaModels(): string[] {
  return unique([
    envValue('NVIDIA_NIM_MODEL') || NVIDIA_VISION_MODEL,
    NVIDIA_VISION_MODEL,
    NVIDIA_ULTRA_MODEL,
    ...splitList(envValue('NVIDIA_NIM_MODELS')),
  ]).filter((model) => !looksPaidModel(model));
}

function groqModels(): string[] {
  const configured = unique([
    envValue('GROQ_AI_MODEL') || GROQ_DEFAULT_MODEL,
    GROQ_DEFAULT_MODEL,
    ...splitList(envValue('GROQ_AI_MODELS')),
  ]);
  return configured.filter((model) => GROQ_FREE_MODELS.has(model) || model === envValue('GROQ_AI_MODEL'));
}

function kaggleModels(): string[] {
  return unique([
    kaggleTpuModel(),
    ...KAGGLE_MODELS,
    ...splitList(envValue('KAGGLE_TPU_MODELS')),
  ]);
}

function cloudflareModels(): string[] {
  return unique([
    envValue('CLOUDFLARE_AI_MODEL') || CLOUDFLARE_DEFAULT_MODEL,
    CLOUDFLARE_DEFAULT_MODEL,
    ...splitList(envValue('CLOUDFLARE_AI_MODELS')),
  ]).filter((model) => model.startsWith('@cf/'));
}

function amdModels(): string[] {
  return unique([
    envValue('AMD_TOKENLAB_TEXT_MODEL') || AMD_TOKENLAB_DEFAULT_SCRIPT_MODEL,
    ...AMD_TOKENLAB_SCRIPT_MODELS,
    envValue('AMD_TOKENLAB_VISION_MODEL') || AMD_TOKENLAB_DEFAULT_VISION_MODEL,
  ]);
}

function draftsForProvider(providerId: Exclude<AiChatProviderId, 'auto'>): ModelDraft[] {
  switch (providerId) {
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
        const vision = /vl|vision|omni/i.test(modelId) || modelId === NVIDIA_VISION_MODEL;
        const ultra = modelId.includes('550b') || modelId.includes('ultra');
        return {
          providerId,
          providerLabel: 'NVIDIA NIM',
          modelId,
          label: ultra ? 'Nemotron Ultra 550B' : vision ? 'Nemotron Super VL 120B' : modelId,
          capabilities: ultra
            ? (['text', 'reasoning', 'long-context'] as AiChatCapability[])
            : vision
              ? (['text', 'vision', 'reasoning', 'fast'] as AiChatCapability[])
              : (['text', 'fast'] as AiChatCapability[]),
          contextWindow: ultra ? 131072 : 128000,
          contextLabel: ultra ? '128k+' : '128k',
          priority: 20 + index,
          tags: ultra ? ['Ultra 550B', 'Reasoning'] : vision ? ['Vision', '120B'] : ['NIM'],
        };
      });
    case 'groq':
      return groqModels().map((modelId, index) => ({
        providerId,
        providerLabel: 'Groq',
        modelId,
        label: modelId,
        capabilities: ['text', 'fast', 'reasoning'],
        contextWindow: 131072,
        contextLabel: '128k',
        priority: 30 + index,
        tags: ['Ultra-Fast', 'Groq'],
      }));
    case 'cloudflare':
      return cloudflareModels().map((modelId, index) => ({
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
      if (!REQUESTY_FREE_MODELS.has(modelId)) return [];
      return [{
        providerId,
        providerLabel: 'Requesty',
        modelId,
        label: modelId,
        capabilities: ['text', 'fast'],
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
      ]).filter((model) => model.endsWith(':free'));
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
    case 'kilo':
      return [{
        providerId,
        providerLabel: 'Kilo Free',
        modelId: envValue('KILO_AI_MODEL') || 'kilo-auto/free',
        label: envValue('KILO_AI_MODEL') || 'kilo-auto/free',
        capabilities: ['text', 'fast'],
        contextWindow: 128000,
        contextLabel: '128k',
        priority: 90,
        tags: ['Free', 'No card'],
      }];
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
    case 'ovhcloud': {
      const modelId = envValue('OVHCLOUD_AI_MODEL') || 'Qwen3.8-27B';
      if (!OVH_FREE_MODELS.has(modelId)) return [];
      return [{
        providerId,
        providerLabel: 'OVHcloud Anonymous',
        modelId,
        label: modelId,
        capabilities: ['text', 'fast'],
        contextWindow: 128000,
        contextLabel: '128k',
        priority: 110,
        tags: ['Anonymous', 'Free'],
      }];
    }
    default:
      return [];
  }
}

export function listConfiguredProviderIds(): Array<Exclude<AiChatProviderId, 'auto'>> {
  return [...AICHAT_AUTO_CASCADE, ...AICHAT_AUTO_EXTRAS].filter((id) => isProviderConfigured(id));
}

export function resolveRuntimeTarget(
  providerId: Exclude<AiChatProviderId, 'auto'>,
  modelId?: string,
): AiChatRuntimeTarget | null {
  if (!isProviderConfigured(providerId)) return null;
  const drafts = draftsForProvider(providerId);
  const selected = drafts.find((draft) => draft.modelId === modelId) || drafts[0];
  if (!selected) return null;

  const vision = selected.capabilities.includes('vision');
  switch (providerId) {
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
      };
    case 'amd':
      return {
        providerId,
        providerLabel: selected.providerLabel,
        modelId: selected.modelId,
        baseUrl: AMD_BASE_URL,
        apiKey: envValue('AMD_TOKENLAB_API_KEY') || envValue('CINESTUDIO_TOKENLAB_API_KEY'),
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

export function listPublicModels(liveByProvider: Partial<Record<string, AiChatLiveStatus>> = {}): AiChatPublicModel[] {
  const models: AiChatPublicModel[] = [];
  for (const providerId of [...AICHAT_AUTO_CASCADE, ...AICHAT_AUTO_EXTRAS]) {
    const configured = isProviderConfigured(providerId);
    const live = configured ? liveByProvider[providerId] || 'unknown' : 'unconfigured';
    for (const draft of draftsForProvider(providerId)) {
      models.push({
        id: `${draft.providerId}:${draft.modelId}`,
        providerId: draft.providerId,
        providerLabel: draft.providerLabel,
        modelId: draft.modelId,
        label: draft.label,
        configured,
        live: configured ? live : 'unconfigured',
        capabilities: draft.capabilities,
        contextWindow: draft.contextWindow,
        contextLabel: draft.contextLabel,
        priority: draft.priority,
        vision: draft.capabilities.includes('vision'),
        tags: draft.tags,
      });
    }
  }
  return models;
}

export function defaultModelForProvider(providerId: Exclude<AiChatProviderId, 'auto'>): string | null {
  return draftsForProvider(providerId)[0]?.modelId || null;
}

export function autoCascadeTargets(options?: { vision?: boolean }): AiChatRuntimeTarget[] {
  const order = [...AICHAT_AUTO_CASCADE, ...AICHAT_AUTO_EXTRAS];
  const targets: AiChatRuntimeTarget[] = [];
  for (const providerId of order) {
    if (options?.vision) {
      const visionModel = draftsForProvider(providerId).find((draft) => draft.capabilities.includes('vision'));
      if (!visionModel) continue;
      const target = resolveRuntimeTarget(providerId, visionModel.modelId);
      if (target) targets.push(target);
      continue;
    }
    const target = resolveRuntimeTarget(providerId);
    if (target) targets.push(target);
  }
  return targets;
}

export function publicProviderHealthSkeleton(): AiChatProviderHealth[] {
  return [...AICHAT_AUTO_CASCADE, ...AICHAT_AUTO_EXTRAS].map((providerId) => {
    const configured = isProviderConfigured(providerId);
    const label = draftsForProvider(providerId)[0]?.providerLabel || providerId;
    return {
      providerId,
      label,
      configured,
      live: configured ? 'unknown' : 'unconfigured',
      latencyMs: null,
      detail: configured ? 'Pendiente de comprobar' : 'Sin configurar',
    };
  });
}

export function isKnownProviderId(value: unknown): value is AiChatProviderId {
  return (
    value === 'auto' ||
    value === 'kaggle' ||
    value === 'nvidia' ||
    value === 'groq' ||
    value === 'cloudflare' ||
    value === 'amd' ||
    value === 'requesty' ||
    value === 'openrouter' ||
    value === 'zai' ||
    value === 'kilo' ||
    value === 'vaaya' ||
    value === 'ovhcloud'
  );
}
