import {
  DEFAULT_PROVIDER_SUMMARIES,
  getPublicProviderSummaryById,
  type PublicProviderSummary,
} from '../../src/config/publicProviderSummaries.ts';
import { registerExtraSecretTokens } from '../services/observabilityService.ts';

export type { PublicProviderSummary };
export { DEFAULT_PROVIDER_SUMMARIES, getPublicProviderSummaryById };

export type ProviderKind = 'belix' | 'xtream';

export interface XtreamAccountCredential {
  username: string;
  password: string;
  active?: boolean;
}

export interface DefaultProviderConfig {
  id: string;
  kind?: ProviderKind;
  name: string;
  baseUrl: string;
  accounts: XtreamAccountCredential[];
  accentColor: string;
  enabled?: boolean;
  seedVersion?: number;
  manualOverride?: boolean;
}

export const CURRENT_XTREAM_SEED_VERSION = 3;

export const BELIX_SEED_PROVIDER: DefaultProviderConfig = {
  id: 'belix',
  kind: 'belix',
  name: 'Belix TV',
  baseUrl: 'http://1.sharkpro.ink:80',
  accentColor: '#06B6D4',
  enabled: true,
  seedVersion: CURRENT_XTREAM_SEED_VERSION,
  manualOverride: false,
  accounts: [
    { username: '8996754342', password: '4228202130', active: true },
  ],
};

export const XTREAM_SEED_PROVIDERS: DefaultProviderConfig[] = [
  {
    id: 'shark-pro',
    kind: 'xtream',
    name: 'Shark Pro',
    baseUrl: 'http://1.sharkpro.ink:80',
    accentColor: '#F43F5E',
    enabled: true,
    seedVersion: CURRENT_XTREAM_SEED_VERSION,
    manualOverride: false,
    accounts: [
      { username: '17518770', password: '98488775', active: true },
      { username: '2C6B3523', password: '2377241482', active: true },
      { username: '8996754342', password: '4228202130', active: true },
      { username: '7561512170', password: '5952254616', active: true },
    ],
  },
  {
    id: 'vod-4k',
    kind: 'xtream',
    name: 'VOD 4K',
    baseUrl: 'http://vod4k.cc:80',
    accentColor: '#8B5CF6',
    enabled: true,
    seedVersion: CURRENT_XTREAM_SEED_VERSION,
    manualOverride: false,
    accounts: [
      { username: '3143047387607546', password: '7791912648', active: true },
    ],
  },
  {
    id: '24tv',
    kind: 'xtream',
    name: '24TV',
    baseUrl: 'http://a1.24tv.tn:2052',
    accentColor: '#38BDF8',
    enabled: true,
    seedVersion: CURRENT_XTREAM_SEED_VERSION,
    manualOverride: false,
    accounts: [
      { username: '2456431909037474', password: '8742359848318788', active: true },
    ],
  },
  {
    id: '2m2h',
    kind: 'xtream',
    name: '2M2H',
    baseUrl: 'http://2kzbmq.2m2h.im:80',
    accentColor: '#10B981',
    enabled: true,
    seedVersion: CURRENT_XTREAM_SEED_VERSION,
    manualOverride: false,
    accounts: [
      { username: 'rA591kp61 W', password: 'R50oaYrEk C', active: true },
    ],
  },
  {
    id: 'dana-4k-pro',
    kind: 'xtream',
    name: 'Dana 4K Pro',
    baseUrl: 'http://dana4kpro.com:8080',
    accentColor: '#F59E0B',
    enabled: true,
    seedVersion: CURRENT_XTREAM_SEED_VERSION,
    manualOverride: false,
    accounts: [
      { username: 'heshamxyo ussefx1', password: 'da945184f', active: true },
      { username: 'imane2026', password: '3b06216cc', active: true },
    ],
  },
  {
    id: 'active-cdns',
    kind: 'xtream',
    name: 'Active CDNS',
    baseUrl: 'http://active.cdns.today:80',
    accentColor: '#6366F1',
    enabled: false,
    seedVersion: CURRENT_XTREAM_SEED_VERSION,
    manualOverride: false,
    accounts: [
      { username: 'abdoali2024', password: 'abdoali2024', active: true },
    ],
  },
  {
    id: 'octopus-tv',
    kind: 'xtream',
    name: 'Octopus TV',
    baseUrl: 'http://octopustv.xyz:80',
    accentColor: '#EC4899',
    enabled: true,
    seedVersion: CURRENT_XTREAM_SEED_VERSION,
    manualOverride: false,
    accounts: [
      { username: 'C974BC33', password: 'CD7AC7C2', active: true },
    ],
  },
];

export const ALL_SEED_PROVIDERS: DefaultProviderConfig[] = [
  BELIX_SEED_PROVIDER,
  ...XTREAM_SEED_PROVIDERS,
];

function cloneProvider(p: DefaultProviderConfig): DefaultProviderConfig {
  return {
    ...p,
    kind: p.kind === 'belix' ? 'belix' : 'xtream',
    enabled: p.enabled !== false,
    accounts: (p.accounts || []).map((acc) => ({
      username: String(acc.username || ''),
      password: String(acc.password || ''),
      active: acc.active !== false,
    })),
  };
}

function registerProviderSecrets(list: ReadonlyArray<DefaultProviderConfig>): void {
  const tokens: string[] = [];
  for (const p of list) {
    if (p.baseUrl) {
      tokens.push(p.baseUrl);
      try {
        const host = new URL(p.baseUrl).hostname;
        if (host) tokens.push(host);
      } catch {
        // ignore invalid url
      }
    }
    for (const acc of p.accounts || []) {
      if (acc.username) tokens.push(acc.username, encodeURIComponent(acc.username));
      if (acc.password) tokens.push(acc.password, encodeURIComponent(acc.password));
    }
  }
  registerExtraSecretTokens(tokens);
}

/** Private runtime configuration. Invalid explicit configuration must not
 * silently fall back to another account. Never log the supplied JSON. */
export function getConfiguredSeedProviders(): DefaultProviderConfig[] {
  const rawEnv = String(process.env.XTREAM_PROVIDERS_JSON || '').trim();
  if (!rawEnv) {
    if (process.env.XTREAM_PRIVATE_CONFIG_REQUIRED === '1') throw new Error('Private provider configuration required');
    return ALL_SEED_PROVIDERS.map(cloneProvider);
  }
  try {
    const parsed: unknown = JSON.parse(rawEnv);
    if (!Array.isArray(parsed) || parsed.length === 0 || parsed.length > 64) throw new Error();
    const seen = new Set<string>();
    const valid: DefaultProviderConfig[] = [];
    for (const p of parsed) {
      if (!p || typeof p !== 'object' || typeof p.id !== 'string' ||
          !/^[a-z0-9-]{1,48}$/.test(p.id) || seen.has(p.id) ||
          typeof p.baseUrl !== 'string' || !Array.isArray(p.accounts) ||
          p.accounts.length === 0 || p.accounts.length > 32) throw new Error();
      const url = new URL(p.baseUrl);
      if (!['http:','https:'].includes(url.protocol) || url.username || url.password ||
          url.search || url.hash || url.pathname !== '/') throw new Error();
      if (p.accounts.some((a: unknown) => !a || typeof a !== 'object' ||
          typeof (a as XtreamAccountCredential).username !== 'string' ||
          !(a as XtreamAccountCredential).username.length ||
          typeof (a as XtreamAccountCredential).password !== 'string' ||
          !(a as XtreamAccountCredential).password.length)) throw new Error();
      seen.add(p.id);
      const meta = getPublicProviderSummaryById(p.id);
      valid.push(cloneProvider({
        id: p.id, name: meta?.name || String(p.name || p.id),
        kind: p.kind === 'belix' || meta?.kind === 'belix' ? 'belix' : 'xtream',
        baseUrl: url.origin, accentColor: meta?.accentColor || '#7C3AED',
        enabled: p.enabled !== false, accounts: p.accounts,
        seedVersion: CURRENT_XTREAM_SEED_VERSION, manualOverride: false,
      }));
    }
    return valid;
  } catch {
    throw new Error('Invalid private provider configuration');
  }
}

let runtimeProvidersRegistry: DefaultProviderConfig[] = getConfiguredSeedProviders();
registerProviderSecrets(runtimeProvidersRegistry);

/**
 * Legacy-compatible array kept synchronized in-place with active Xtream + Belix providers.
 */
export const DEFAULT_PROVIDERS: DefaultProviderConfig[] = runtimeProvidersRegistry
  .filter((p) => p.enabled !== false && (p.kind || 'xtream') !== 'belix')
  .map(cloneProvider);

export function setProvidersRegistry(nextList: ReadonlyArray<DefaultProviderConfig>): void {
  if (!Array.isArray(nextList) || nextList.length === 0) return;
  runtimeProvidersRegistry = nextList.map(cloneProvider);
  registerProviderSecrets(runtimeProvidersRegistry);
  const activeXtream = runtimeProvidersRegistry
    .filter((p) => p.enabled !== false && (p.kind || 'xtream') !== 'belix')
    .map(cloneProvider);
  DEFAULT_PROVIDERS.splice(0, DEFAULT_PROVIDERS.length, ...activeXtream);
}

export function getAllProviders(opts?: {
  includeDisabled?: boolean;
  kind?: ProviderKind;
}): DefaultProviderConfig[] {
  return runtimeProvidersRegistry
    .filter((p) => {
      if (!opts?.includeDisabled && p.enabled === false) return false;
      if (opts?.kind && (p.kind || 'xtream') !== opts.kind) return false;
      return true;
    })
    .map(cloneProvider);
}

export function getAllActiveProviders(opts?: {
  includeBelix?: boolean;
}): DefaultProviderConfig[] {
  return runtimeProvidersRegistry
    .filter((p) => {
      if (p.enabled === false) return false;
      if (!opts?.includeBelix && (p.kind || 'xtream') === 'belix') return false;
      return getActiveProviderAccounts(p).length > 0;
    })
    .map(cloneProvider);
}

export function getBelixProviderConfig(): DefaultProviderConfig | undefined {
  const found = runtimeProvidersRegistry.find((p) => p.id === 'belix' || p.kind === 'belix');
  if (!found || found.enabled === false) return undefined;
  return cloneProvider(found);
}

export function getActiveProviderAccounts(provider: DefaultProviderConfig): XtreamAccountCredential[] {
  return (provider.accounts || []).filter(
    (acc) => acc.active !== false && String(acc.username || '').length > 0 && String(acc.password || '').length > 0
  );
}

export function maskProviderUsername(username: string): string {
  const clean = String(username || '');
  if (!clean) return '';
  if (clean.length <= 4) return '****';
  return `${clean.slice(0, 2)}***${clean.slice(-2)}`;
}

export function getDefaultProviderById(providerId: string): DefaultProviderConfig | undefined {
  const norm = String(providerId || '').trim().toLowerCase();
  if (!norm) return undefined;
  const direct = runtimeProvidersRegistry.find((p) => p.id === norm);
  return direct ? cloneProvider(direct) : undefined;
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
