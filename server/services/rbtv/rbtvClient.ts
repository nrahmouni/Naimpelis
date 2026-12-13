/**
 * @module server/services/rbtv/rbtvClient
 * @description Typed HTTP client for RBTV+ v1/host endpoints with timeout handling and fallback host rotation.
 */
import { CHROME_UA } from '../../extractors/httpHelpers.ts';

export const RBTV_CONFIG = {
  hosts: {
    dataApi: 'https://apis-data10.tcrbg61levl.cfd',
    liveApi: 'https://apis-live.ta2mnt200stayr2.cfd',
    logos: 'https://logos1.tcrbg61levl.cfd',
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
    Referer: 'https://www.rbtv77.com/',
    Origin: 'https://www.rbtv77.com',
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
        ...options.headers,
      },
      body: options.body,
      signal: controller.signal,
    });

    if (!res.ok) {
      throw new Error(`HTTP ${res.status} en ${url}`);
    }
    if (res.status === 204) {
      throw new Error(`HTTP 204 sin contenido en ${url}`);
    }

    const text = await res.text();
    if (!text.trim() || (!text.trim().startsWith('{') && !text.trim().startsWith('['))) {
      throw new Error(`Respuesta no JSON en ${url}`);
    }
    return JSON.parse(text) as T;
  } finally {
    clearTimeout(timeout);
  }
}

export async function fetchWithV1Fallback<T>(
  relativePath: string,
  options?: RbtvRequestOptions
): Promise<T> {
  const cleanPath = relativePath.startsWith('/') ? relativePath : `/${relativePath}`;
  let lastError: unknown;

  for (const baseUrl of RBTV_CONFIG.fallbackV1) {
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
};
