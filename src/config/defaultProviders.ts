import {
  DEFAULT_PROVIDER_SUMMARIES,
  getPublicProviderSummaryById,
  type PublicProviderSummary,
} from './publicProviderSummaries.ts';

export type { PublicProviderSummary };
export { DEFAULT_PROVIDER_SUMMARIES, getPublicProviderSummaryById };

export interface XtreamAccountCredential {
  username: string;
  password: string;
}

export interface DefaultProviderConfig {
  id: string;
  name: string;
  baseUrl: string;
  accounts: XtreamAccountCredential[];
  accentColor: string;
}

export interface DefaultProviderServerAccount {
  user: string;
  pass: string;
  label?: string;
}

export interface DefaultProviderEntry {
  id: string;
  name: string;
  serverUrl: string;
  accounts: DefaultProviderServerAccount[];
  defaultMediaFocus?: 'live' | 'vod' | 'series';
}

export interface XtreamProviderUiSpec {
  id: string;
  name: string;
  accentColor: string;
  defaultMediaFocus: 'live' | 'vod' | 'series';
  badge: string;
}

export const XTREAM_PROVIDER_UI_SPECS: XtreamProviderUiSpec[] = [
  { id: 'primary', name: 'Shark Pro', accentColor: '#F43F5E', defaultMediaFocus: 'live', badge: 'LIVE' },
  { id: 'vod4k', name: 'VOD 4K', accentColor: '#8B5CF6', defaultMediaFocus: 'vod', badge: '4K' },
  { id: '24tv', name: '24TV', accentColor: '#38BDF8', defaultMediaFocus: 'live', badge: 'HD' },
  { id: '2m2h', name: '2M2H', accentColor: '#0EA5E9', defaultMediaFocus: 'live', badge: 'HD' },
  { id: '2m2h-alt', name: '2M2H Alt', accentColor: '#0284C7', defaultMediaFocus: 'live', badge: 'HD' },
  { id: 'dana4k', name: 'Dana 4K Pro', accentColor: '#EC4899', defaultMediaFocus: 'live', badge: 'FHD' },
  { id: 'activecdns', name: 'Active CDNS', accentColor: '#22C55E', defaultMediaFocus: 'live', badge: 'CDN' },
  { id: 'octopus', name: 'Octopus TV', accentColor: '#F97316', defaultMediaFocus: 'live', badge: 'ES' },
  { id: 'adtupac', name: 'Adtupac', accentColor: '#10B981', defaultMediaFocus: 'live', badge: 'VIP' },
  { id: 'ultra-vip', name: 'Ultra VIP', accentColor: '#A855F7', defaultMediaFocus: 'live', badge: 'VIP' },
  { id: 'sult-vo', name: 'Sult-Vo', accentColor: '#14B8A6', defaultMediaFocus: 'live', badge: 'MULTI' },
];

export const DEFAULT_PROVIDERS: DefaultProviderConfig[] = [
  {
    id: 'shark-pro',
    name: 'Shark Pro',
    baseUrl: 'http://1.sharkpro.ink:80',
    accentColor: '#F43F5E',
    accounts: [
      { username: '17518770', password: '98488775' },
      { username: '2C6B3523', password: '2377241482' },
      { username: '7561512170', password: '5952254616' },
    ],
  },
  {
    id: 'vod-4k',
    name: 'VOD 4K',
    baseUrl: 'http://vod4k.cc:80',
    accentColor: '#8B5CF6',
    accounts: [
      { username: '3143047387607546', password: '7791912648' },
      { username: '3178886199166690', password: '8242297241' },
    ],
  },
  {
    id: '24tv',
    name: '24TV',
    baseUrl: 'http://a1.24tv.tn:2052',
    accentColor: '#38BDF8',
    accounts: [
      { username: '2456431909037474', password: '8742359848318788' },
    ],
  },
  {
    id: 'octopus-tv',
    name: 'Octopus TV',
    baseUrl: 'http://octopustv.xyz:80',
    accentColor: '#EC4899',
    accounts: [
      { username: 'C974BC33', password: 'CD7AC7C2' },
    ],
  },
  {
    id: 'ultra-vip',
    name: 'Ultra VIP',
    baseUrl: 'http://ultra-vip.net:8080',
    accentColor: '#A855F7',
    accounts: [
      { username: 'GzheRdD6J', password: 'c78sXxk15' },
    ],
  },
  {
    id: 'sult-vo',
    name: 'Sult-Vo',
    baseUrl: 'http://sult-vo.xyz:80',
    accentColor: '#14B8A6',
    accounts: [
      { username: '4426530274896970', password: '4426530274896970' },
    ],
  },
];

export function getDefaultProvidersForServer(): DefaultProviderEntry[] {
  const shark = DEFAULT_PROVIDERS.find((p) => p.id === 'shark-pro');
  const vod4k = DEFAULT_PROVIDERS.find((p) => p.id === 'vod-4k');
  const tv24 = DEFAULT_PROVIDERS.find((p) => p.id === '24tv');
  const octo = DEFAULT_PROVIDERS.find((p) => p.id === 'octopus-tv');

  return [
    {
      id: 'primary',
      name: 'Shark Pro',
      serverUrl: shark?.baseUrl || 'http://1.sharkpro.ink:80',
      accounts: (shark?.accounts || []).map((a, idx) => ({
        user: a.username,
        pass: a.password,
        label: `Shark Pro #${idx + 1}`,
      })),
      defaultMediaFocus: 'live',
    },
    {
      id: 'vod4k',
      name: 'VOD 4K',
      serverUrl: vod4k?.baseUrl || 'http://vod4k.cc:80',
      accounts: (vod4k?.accounts || []).map((a, idx) => ({
        user: a.username,
        pass: a.password,
        label: `VOD 4K #${idx + 1}`,
      })),
      defaultMediaFocus: 'vod',
    },
    {
      id: '24tv',
      name: '24TV',
      serverUrl: tv24?.baseUrl || 'http://a1.24tv.tn:2052',
      accounts: (tv24?.accounts || []).map((a) => ({
        user: a.username,
        pass: a.password,
        label: '24TV',
      })),
      defaultMediaFocus: 'live',
    },
    {
      id: '2m2h',
      name: '2M2H',
      serverUrl: 'http://2kzbmq.2m2h.im:80',
      accounts: [],
      defaultMediaFocus: 'live',
    },
    {
      id: 'dana4k',
      name: 'Dana 4K Pro',
      serverUrl: 'http://dana4kpro.com:8080',
      accounts: [],
      defaultMediaFocus: 'live',
    },
    {
      id: 'activecdns',
      name: 'Active CDNS',
      serverUrl: 'http://active.cdns.today:80',
      accounts: [],
      defaultMediaFocus: 'live',
    },
    {
      id: 'octopus',
      name: 'Octopus TV',
      serverUrl: octo?.baseUrl || 'http://octopustv.xyz:80',
      accounts: (octo?.accounts || []).map((a) => ({
        user: a.username,
        pass: a.password,
        label: 'Octopus TV',
      })),
      defaultMediaFocus: 'live',
    },
  ];
}

const CANONICAL_TO_LEGACY_PROVIDER_ID: Record<string, string> = {};

export function getDefaultProviderById(providerId: string): DefaultProviderConfig | undefined {
  const norm = String(providerId || '').trim().toLowerCase();
  if (!norm) return undefined;
  const direct = DEFAULT_PROVIDERS.find((p) => p.id === norm);
  if (direct) return direct;
  const legacyEntry = Object.entries(CANONICAL_TO_LEGACY_PROVIDER_ID).find(
    ([canonical, legacy]) => legacy === norm || canonical === norm
  );
  if (legacyEntry) {
    return DEFAULT_PROVIDERS.find((p) => p.id === legacyEntry[0]);
  }
  return undefined;
}

export function buildXtreamPlayerApiUrl(
  baseUrl: string,
  account: XtreamAccountCredential,
  action?: string,
  extraParams?: Record<string, string | number>
): string {
  const cleanOrigin = String(baseUrl || '').trim().replace(/\/+$/, '');
  const encodedUser = encodeURIComponent(account.username);
  const encodedPass = encodeURIComponent(account.password);
  const parts = [`username=${encodedUser}`, `password=${encodedPass}`];
  if (action) {
    parts.push(`action=${encodeURIComponent(action)}`);
  }
  if (extraParams) {
    for (const [k, v] of Object.entries(extraParams)) {
      parts.push(`${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`);
    }
  }
  return `${cleanOrigin}/player_api.php?${parts.join('&')}`;
}
