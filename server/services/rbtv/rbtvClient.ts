/**
 * @module server/services/rbtv/rbtvClient
 * @description Typed HTTP client for RBTV+ v1/host endpoints with timeout handling and fallback host rotation.
 */
import { CHROME_UA } from '../../extractors/httpHelpers.ts';

export const RBTV_CONFIG = {
  hosts: {
    dataApi: 'https://apis-data10.tcpwe138stya.ru',
    dataApiAlt: 'https://apis-data-defra10.tcpwe138stya.ru',
    dataApiLegacy: 'https://apis-data10.tcrbg61levl.cfd',
    liveApi: 'https://apis-live.ta2mnt200stayr2.cfd',
    liveApiAlt: 'https://apis-live-defra.ta2mnt200stayr2.cfd',
    logos: 'https://logos1.tcpwe138stya.ru',
    logosLegacy: 'https://logos1.tcrbg61levl.cfd',
    statics: 'https://statics2.tcpwe138stya.ru',
    portal: 'https://www.rbtvplus19.skin',
    webview: 'https://wv11.hkkmwtotalwypubook.cfd',
    params: 'https://may.2f17ubowlsjn46easier.cfd',
    announces: 'https://vip1.openaicommunities.shop/v1',
  },
  fallbackV1: [
    'https://vip1.openaicommunities.bond/v1',
    'https://vip1.openaicommunities.click/v1',
    'https://vip1.openalcommunities.sbs/v1',
  ] as const,
  headers: {
    Referer: 'https://www.rbtvplus19.skin/',
    Origin: 'https://www.rbtvplus19.skin',
    Accept: 'application/json',
    'User-Agent': CHROME_UA,
  },
  timeoutMs: 6000,
} as const;

export interface RbtvRequestOptions {
  method?: 'GET' | 'POST';
  headers?: Record<string, string>;
  body?: string;
  timeoutMs?: number;
}

export interface RbtvClusterNodeStatus {
  url: string;
  host: string;
  ok: boolean;
  status: number;
  latencyMs: number;
  error?: string;
}

async function fetchJson<T>(
  url: string,
  options: RbtvRequestOptions = {}
): Promise<T> {
  const controller = new AbortController();
  const timeout = setTimeout(
    () => controller.abort(),
    options.timeoutMs ?? RBTV_CONFIG.timeoutMs
  );

  try {
    const res = await fetch(url, {
      method: options.method ?? 'GET',
      headers: {
        ...RBTV_CONFIG.headers,
        'Accept-Language': 'es-ES,es;q=0.9,en;q=0.8',
        ...options.headers,
      },
      body: options.body,
      signal: controller.signal,
    });

    if (!res.ok) {
      throw new Error(`HTTP ${res.status} en ${url}`);
    }
    if (res.status === 204) {
      return {} as T;
    }

    const text = await res.text();
    const trimmed = text.trim();
    if (!trimmed || (!trimmed.startsWith('{') && !trimmed.startsWith('['))) {
      throw new Error(`Respuesta no JSON en ${url}`);
    }
    return JSON.parse(trimmed) as T;
  } finally {
    clearTimeout(timeout);
  }
}

export async function fetchWithV1Fallback<T>(
  relativePath: string,
  options?: RbtvRequestOptions
): Promise<T> {
  const cleanPath = relativePath.startsWith('/') ? relativePath : `/${relativePath}`;
  const candidates = [RBTV_CONFIG.hosts.announces, ...RBTV_CONFIG.fallbackV1];
  let lastError: unknown;

  for (const baseUrl of candidates) {
    try {
      return await fetchJson<T>(`${baseUrl}${cleanPath}`, options);
    } catch (err) {
      lastError = err;
    }
  }

  throw lastError instanceof Error
    ? lastError
    : new Error('Todos los nodos fallback v1 fallaron');
}

export async function probeRbtvV1Cluster(timeoutMs = 3200): Promise<RbtvClusterNodeStatus[]> {
  const candidates = [RBTV_CONFIG.hosts.announces, ...RBTV_CONFIG.fallbackV1];
  return Promise.all(
    candidates.map(async (url): Promise<RbtvClusterNodeStatus> => {
      const host = new URL(url).hostname;
      const t0 = Date.now();
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);
      try {
        const res = await fetch(url, {
          method: 'GET',
          headers: {
            ...RBTV_CONFIG.headers,
            'Accept-Language': 'es-ES,es;q=0.9,en;q=0.8',
          },
          signal: controller.signal,
        });
        return {
          url,
          host,
          ok: res.status >= 200 && res.status < 400,
          status: res.status,
          latencyMs: Date.now() - t0,
        };
      } catch (err) {
        return {
          url,
          host,
          ok: false,
          status: 0,
          latencyMs: Date.now() - t0,
          error: err instanceof Error ? err.message : 'Timeout o error de red',
        };
      } finally {
        clearTimeout(timer);
      }
    })
  );
}

export const rbtvClient = {
  getLogoUrl(assetPath: string): string {
    const clean = assetPath.startsWith('/') ? assetPath : `/${assetPath}`;
    return `${RBTV_CONFIG.hosts.logos}${clean}`;
  },

  getParams<T>(path = '/'): Promise<T> {
    const clean = path.startsWith('/') ? path : `/${path}`;
    return fetchJson<T>(`${RBTV_CONFIG.hosts.params}${clean}`);
  },

  getData<T>(relativePath: string, options?: RbtvRequestOptions): Promise<T> {
    const clean = relativePath.startsWith('/') ? relativePath : `/${relativePath}`;
    return fetchJson<T>(`${RBTV_CONFIG.hosts.dataApi}${clean}`, options);
  },

  getLive<T>(relativePath: string, options?: RbtvRequestOptions): Promise<T> {
    const clean = relativePath.startsWith('/') ? relativePath : `/${relativePath}`;
    return fetchJson<T>(`${RBTV_CONFIG.hosts.liveApi}${clean}`, options);
  },

  getV1Fallback: fetchWithV1Fallback,
  probeV1Cluster: probeRbtvV1Cluster,
};
