export interface PublicProviderSummary { id: string; name: string; accentColor: string; }
export const DEFAULT_PROVIDER_SUMMARIES: PublicProviderSummary[] = [];
export const ACTIVE_PROVIDER_SUMMARIES: PublicProviderSummary[] = [];
export function getPublicProviderSummaryById(id: string): PublicProviderSummary | undefined { return DEFAULT_PROVIDER_SUMMARIES.find(p => p.id === id); }
