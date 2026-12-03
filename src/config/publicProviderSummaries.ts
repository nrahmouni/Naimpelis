export interface PublicProviderSummary {
  id: string;
  name: string;
  accentColor: string;
  accountCount: number;
}

export const DEFAULT_PROVIDER_SUMMARIES: PublicProviderSummary[] = [
  { id: 'shark-pro', name: 'Shark Pro', accentColor: '#F43F5E', accountCount: 3 },
  { id: 'vod-4k', name: 'VOD 4K', accentColor: '#8B5CF6', accountCount: 2 },
  { id: '24tv', name: '24TV', accentColor: '#38BDF8', accountCount: 1 },
  { id: 'octopus-tv', name: 'Octopus TV', accentColor: '#EC4899', accountCount: 1 },
  { id: 'ultra-vip', name: 'Ultra VIP', accentColor: '#A855F7', accountCount: 1 },
  { id: 'sult-vo', name: 'Sult-Vo', accentColor: '#14B8A6', accountCount: 1 },
];

export const ACTIVE_PROVIDER_SUMMARIES: PublicProviderSummary[] = DEFAULT_PROVIDER_SUMMARIES;

export function getPublicProviderSummaryById(
  providerId: string
): PublicProviderSummary | undefined {
  const norm = String(providerId || '').trim().toLowerCase();
  if (!norm) return undefined;
  return DEFAULT_PROVIDER_SUMMARIES.find((p) => p.id === norm);
}
