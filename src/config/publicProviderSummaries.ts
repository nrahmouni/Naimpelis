export interface PublicProviderSummary {
  id: string;
  name: string;
  accentColor: string;
  accountCount: number;
  kind?: 'belix' | 'xtream';
}

export const DEFAULT_PROVIDER_SUMMARIES: PublicProviderSummary[] = [
  { id: 'belix', name: 'Belix TV', accentColor: '#06B6D4', accountCount: 1, kind: 'belix' },
  { id: 'shark-pro', name: 'Shark Pro', accentColor: '#F43F5E', accountCount: 4, kind: 'xtream' },
  { id: 'vod-4k', name: 'VOD 4K', accentColor: '#8B5CF6', accountCount: 1, kind: 'xtream' },
  { id: '24tv', name: '24TV', accentColor: '#38BDF8', accountCount: 1, kind: 'xtream' },
  { id: '2m2h', name: '2M2H', accentColor: '#10B981', accountCount: 1, kind: 'xtream' },
  { id: 'dana-4k-pro', name: 'Dana 4K Pro', accentColor: '#F59E0B', accountCount: 2, kind: 'xtream' },
  { id: 'active-cdns', name: 'Active CDNS', accentColor: '#6366F1', accountCount: 1, kind: 'xtream' },
  { id: 'octopus-tv', name: 'Octopus TV', accentColor: '#EC4899', accountCount: 1, kind: 'xtream' },
];

export function getPublicProviderSummaryById(
  providerId: string
): PublicProviderSummary | undefined {
  const norm = String(providerId || '').trim().toLowerCase();
  if (!norm) return undefined;
  return DEFAULT_PROVIDER_SUMMARIES.find((p) => p.id === norm);
}
