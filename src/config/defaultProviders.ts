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

export interface PublicProviderSummary {
  id: string;
  name: string;
  accentColor: string;
  accountCount: number;
}

export const DEFAULT_PROVIDERS: DefaultProviderConfig[] = [
  {
    id: 'shark-pro',
    name: 'Shark Pro',
    baseUrl: 'http://1.sharkpro.ink:80',
    accentColor: '#F43F5E',
    accounts: [
      { username: '17518770', password: '98488775' },
      { username: '2C6B3523', password: '2377241482' },
      { username: '8996754342', password: '4228202130' },
      { username: '7561512170', password: '5952254616' },
    ],
  },
  {
    id: 'vod-4k',
    name: 'VOD 4K',
    baseUrl: 'http://vod4k.cc:80',
    accentColor: '#38BDF8',
    accounts: [
      { username: '3143047387607546', password: '7791912648' },
      { username: '4413658251491390', password: '4413658251491390' },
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
    accentColor: '#E5E7EB',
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
      { username: '2225190801115579', password: '2225190801115579' },
    ],
  },
];

export const DEFAULT_PROVIDER_SUMMARIES: PublicProviderSummary[] = DEFAULT_PROVIDERS.map((p) => ({
  id: p.id,
  name: p.name,
  accentColor: p.accentColor,
  accountCount: p.accounts.length,
}));

const CANONICAL_TO_LEGACY_PROVIDER_ID: Record<string, string> = {};

export function getPublicProviderSummaryById(
  providerId: string
): PublicProviderSummary | undefined {
  const norm = String(providerId || '').trim().toLowerCase();
  if (!norm) return undefined;
  return DEFAULT_PROVIDER_SUMMARIES.find((p) => p.id === norm);
}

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

/**
 * Builds an Xtream player_api.php request URL, always applying encodeURIComponent()
 * to usernames and passwords so whitespace and special characters (@, -) are preserved safely.
 */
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
