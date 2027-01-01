export type AiChatCapability = 'text' | 'vision' | 'image-gen' | 'long-context' | 'fast' | 'reasoning' | 'web-search';

export interface AiChatAttachment {
  name: string;
  content: string;
  sizeBytes?: number;
  sourceArchive?: string;
  truncated?: boolean;
}

export interface AiChatWebSource {
  title: string;
  url: string;
  snippet?: string;
}

export type AiChatLiveStatus =
  | 'idle'
  | 'queued'
  | 'starting'
  | 'online'
  | 'degraded'
  | 'offline'
  | 'error'
  | 'unconfigured'
  | 'unknown'
  | 'stopped';

export type AiChatProviderId =
  | 'auto'
  | 'ornith'
  | 'riffan-qwen'
  | 'kaggle'
  | 'nvidia'
  | 'freeai'
  | 'groq'
  | 'cloudflare'
  | 'amd'
  | 'amd-factory'
  | 'requesty'
  | 'openrouter'
  | 'zai'
  | 'kilo'
  | 'vaaya'
  | 'ovhcloud';

export interface AiChatPublicModel {
  id: string;
  providerId: Exclude<AiChatProviderId, 'auto'>;
  providerLabel: string;
  modelId: string;
  label: string;
  configured: boolean;
  live: AiChatLiveStatus;
  capabilities: AiChatCapability[];
  contextWindow: number | null;
  contextLabel: string;
  priority: number;
  vision: boolean;
  imageGen?: boolean;
  tags: string[];
  liveDetail?: string;
}

export interface AiChatProviderHealth {
  providerId: Exclude<AiChatProviderId, 'auto'>;
  label: string;
  configured: boolean;
  live: AiChatLiveStatus;
  latencyMs: number | null;
  detail: string;
  optional?: boolean;
  envHint?: string;
  state?: string | null;
  upstreamReady?: boolean | null;
  model?: string | null;
}

export interface AiChatTokenUsage {
  promptTokens?: number;
  completionTokens?: number;
  totalTokens?: number;
}

export interface AiChatFallbackStep {
  providerId: string;
  modelId: string;
  ok: boolean;
  status?: number;
  reason?: string;
  latencyMs?: number;
}

export interface AiChatCatalogHit {
  id: string;
  tmdbId: number | null;
  mediaType: 'movie' | 'series';
  title: string;
  year: number | null;
  overview: string;
  rating: number | null;
}

export const AICHAT_AUTO_CASCADE: Array<Exclude<AiChatProviderId, 'auto'>> = [
  'kaggle',
  'nvidia',
  'freeai',
  'groq',
  'cloudflare',
  'amd',
  'amd-factory',
  'kilo',
  'ovhcloud',
];

export const AICHAT_AUTO_EXTRAS: Array<Exclude<AiChatProviderId, 'auto'>> = [
  'requesty',
  'openrouter',
  'zai',
  'vaaya',
];

export const AICHAT_OPTIONAL_PROVIDER_ENV: Partial<Record<Exclude<AiChatProviderId, 'auto'>, string>> = {
  ornith: 'RIFFAN_ORNITH_API_KEY',
  'riffan-qwen': 'RIFFAN_QWEN_API_KEY',
  requesty: 'REQUESTY_API_KEY',
  openrouter: 'OPENROUTER_API_KEY',
  zai: 'ZAI_API_KEY',
  vaaya: 'VAAYA_API_KEY',
  kilo: 'KILO_API_KEY o KILO_FREE_ENABLED',
  ovhcloud: 'OVHCLOUD_ANON_ENABLED',
};

export const AICHAT_PRESET_IDS = [
  'general',
  'cinema',
  'viral',
  'code',
  'vision',
  'custom',
] as const;

export type AiChatPresetId = (typeof AICHAT_PRESET_IDS)[number];
