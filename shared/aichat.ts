export type AiChatCapability = 'text' | 'vision' | 'long-context' | 'fast' | 'reasoning';

export type AiChatLiveStatus = 'online' | 'offline' | 'unknown' | 'unconfigured' | 'stopped';

export type AiChatProviderId =
  | 'auto'
  | 'kaggle'
  | 'nvidia'
  | 'groq'
  | 'cloudflare'
  | 'amd'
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
  tags: string[];
}

export interface AiChatProviderHealth {
  providerId: Exclude<AiChatProviderId, 'auto'>;
  label: string;
  configured: boolean;
  live: AiChatLiveStatus;
  latencyMs: number | null;
  detail: string;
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
  'groq',
  'cloudflare',
  'amd',
];

export const AICHAT_AUTO_EXTRAS: Array<Exclude<AiChatProviderId, 'auto'>> = [
  'requesty',
  'openrouter',
  'zai',
  'kilo',
  'vaaya',
  'ovhcloud',
];

export const AICHAT_PRESET_IDS = [
  'general',
  'cinema',
  'viral',
  'code',
  'vision',
  'custom',
] as const;

export type AiChatPresetId = (typeof AICHAT_PRESET_IDS)[number];
