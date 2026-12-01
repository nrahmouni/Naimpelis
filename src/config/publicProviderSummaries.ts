export interface PublicProviderSummary {
  id: string;
  name: string;
  accentColor: string;
  accountCount: number;
}

export const DEFAULT_PROVIDER_SUMMARIES: PublicProviderSummary[] = [
  { id: 'shark-pro', name: 'Shark Pro', accentColor: '#F43F5E', accountCount: 4 },
  { id: 'vod-4k', name: 'VOD 4K', accentColor: '#8B5CF6', accountCount: 3 },
  { id: '24tv', name: '24TV', accentColor: '#38BDF8', accountCount: 1 },
  { id: '2m2h', name: '2M2H', accentColor: '#10B981', accountCount: 1 },
  { id: '2m2h-alt', name: '2M2H Alt', accentColor: '#06B6D4', accountCount: 1 },
  { id: 'dana-4k-pro', name: 'Dana 4K Pro', accentColor: '#F59E0B', accountCount: 2 },
  { id: 'active-cdns', name: 'Active CDNS', accentColor: '#6366F1', accountCount: 1 },
  { id: 'octopus-tv', name: 'Octopus TV', accentColor: '#EC4899', accountCount: 1 },
  { id: 'adtupac', name: 'Adtupac', accentColor: '#EAB308', accountCount: 1 },
  { id: 'ultra-vip', name: 'Ultra VIP', accentColor: '#A855F7', accountCount: 1 },
  { id: 'sult-vo', name: 'Sult-Vo', accentColor: '#14B8A6', accountCount: 3 },
];

export function getPublicProviderSummaryById(
  providerId: string
): PublicProviderSummary | undefined {
  const norm = String(providerId || '').trim().toLowerCase();
  if (!norm) return undefined;
  return DEFAULT_PROVIDER_SUMMARIES.find((p) => p.id === norm);
}
