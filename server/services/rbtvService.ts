import { LruTtlCache } from '../utils/lruCache.ts';
import { assertSafeProxyUrl } from '../utils/ssrfGuard.ts';
import { streamingFetch } from '../utils/tlsFetch.ts';
import { CHROME_UA } from '../extractors/httpHelpers.ts';
import { getCuratedRbtvOverviewData } from './rbtv/rbtvLiveCurator.ts';
import { getAuthorizedSportsSignals } from './rbtv/authorizedSportsFeed.ts';
import { parseRbtvInventory, type RbtvHostEntry } from './rbtv/rbtvParser.ts';
import { getCachedFootballBoardSnapshot, getFootballBoardMatches } from '../routes/sports.ts';

export type RbtvDohProviderId =
  | 'auto'
  | 'cloudflare'
  | 'google'
  | 'cloudflare-ip'
  | 'google-ip'
  | 'quad9'
  | 'quad9-ip'
  | 'adguard'
  | 'adguard-ip'
  | 'alidns'
  | 'alidns-ip'
  | 'dnspod-ip'
  | 'nextdns'
  | 'opendns';

interface DohEndpointSpec {
  id: Exclude<RbtvDohProviderId, 'auto'>;
  host: string;
  label: string;
  jsonUrl?: string;
  wireUrl: string;
  preferWire?: boolean;
}

export const RBTV_DOH_ENDPOINTS: readonly DohEndpointSpec[] = [
  {
    id: 'cloudflare',
    host: 'cloudflare-dns.com',
    label: 'cloudflare-dns.com/dns-query',
    jsonUrl: 'https://cloudflare-dns.com/dns-query',
    wireUrl: 'https://cloudflare-dns.com/dns-query',
  },
  {
    id: 'google',
    host: 'dns.google',
    label: 'dns.google/resolve',
    jsonUrl: 'https://dns.google/resolve',
    wireUrl: 'https://dns.google/dns-query',
  },
  {
    id: 'cloudflare-ip',
    host: '1.1.1.1',
    label: '1.1.1.1/dns-query',
    jsonUrl: 'https://1.1.1.1/dns-query',
    wireUrl: 'https://1.1.1.1/dns-query',
  },
  {
    id: 'google-ip',
    host: '8.8.8.8',
    label: '8.8.8.8/dns-query',
    jsonUrl: 'https://8.8.8.8/resolve',
    wireUrl: 'https://8.8.8.8/dns-query',
    preferWire: true,
  },
  {
    id: 'quad9-ip',
    host: '9.9.9.9',
    label: '9.9.9.9/dns-query',
    wireUrl: 'https://9.9.9.9/dns-query',
    preferWire: true,
  },
  {
    id: 'quad9',
    host: 'dns.quad9.net',
    label: 'dns.quad9.net/dns-query',
    wireUrl: 'https://dns.quad9.net/dns-query',
    preferWire: true,
  },
  {
    id: 'adguard',
    host: 'dns.adguard-dns.com',
    label: 'dns.adguard-dns.com/dns-query',
    wireUrl: 'https://dns.adguard-dns.com/dns-query',
    preferWire: true,
  },
  {
    id: 'adguard-ip',
    host: '94.140.14.14',
    label: '94.140.14.14/dns-query',
    wireUrl: 'https://94.140.14.14/dns-query',
    preferWire: true,
  },
  {
    id: 'alidns',
    host: 'dns.alidns.com',
    label: 'dns.alidns.com/resolve',
    jsonUrl: 'https://dns.alidns.com/resolve',
    wireUrl: 'https://dns.alidns.com/dns-query',
  },
  {
    id: 'alidns-ip',
    host: '223.5.5.5',
    label: '223.5.5.5/resolve',
    jsonUrl: 'https://223.5.5.5/resolve',
    wireUrl: 'https://223.5.5.5/dns-query',
  },
  {
    id: 'dnspod-ip',
    host: '119.29.29.29',
    label: '119.29.29.29/dns-query',
    wireUrl: 'https://119.29.29.29/dns-query',
    preferWire: true,
  },
  {
    id: 'nextdns',
    host: 'dns.nextdns.io',
    label: 'dns.nextdns.io/dns-query',
    wireUrl: 'https://dns.nextdns.io/dns-query',
    preferWire: true,
  },
  {
    id: 'opendns',
    host: 'doh.opendns.com',
    label: 'doh.opendns.com/dns-query',
    wireUrl: 'https://doh.opendns.com/dns-query',
    preferWire: true,
  },
];

const DOH_BY_ID = new Map<string, DohEndpointSpec>(
  RBTV_DOH_ENDPOINTS.map((spec) => [spec.id, spec])
);
const DOH_BY_HOST = new Map<string, DohEndpointSpec>(
  RBTV_DOH_ENDPOINTS.map((spec) => [spec.host.toLowerCase(), spec])
);
const AUTO_DOH_FAILOVER_ORDER: ReadonlyArray<Exclude<RbtvDohProviderId, 'auto'>> = [
  'cloudflare',
  'google',
  'cloudflare-ip',
  'quad9-ip',
  'adguard',
];

export interface RbtvProbeResult {
  host: string;
  url: string;
  ok: boolean;
  status: number;
  latencyMs: number;
  finalUrl: string;
  contentType: string;
  probeMode?: 'http' | 'http-get' | 'doh-json' | 'doh-wire' | 'doh-fallback';
  dohProvider?: string;
  dohResolvedIps?: string[];
  error?: string;
}

export interface RbtvDohAnswer {
  name: string;
  type: number;
  ttl: number;
  data: string;
}

export interface RbtvDohResolveResult {
  domain: string;
  provider: string;
  ok: boolean;
  status: number;
  latencyMs: number;
  answers: RbtvDohAnswer[];
  error?: string;
}

export interface RbtvDecodeResult {
  input: string;
  detectedType: string;
  matchedHost?: RbtvHostEntry;
  componentRef?: string;
  urlBreakdown?: {
    protocol: string;
    host: string;
    pathname: string;
    queryParams: Record<string, string>;
  };
  notes: string[];
  dohLookup?: RbtvDohResolveResult;
  livePayloadPreview?: unknown;
}

const probeCache = new LruTtlCache<string, RbtvProbeResult>(200, 2 * 60 * 1000);
const dohCache = new LruTtlCache<string, RbtvDohResolveResult>(160, 3 * 60 * 1000);

const RBTV_DEFAULT_HEADERS: Record<string, string> = {
  'User-Agent': CHROME_UA,
  Origin: 'https://www.rbtv77.com',
  Referer: 'https://www.rbtv77.com/',
  Accept: 'application/json,text/html,*/*;q=0.8',
  'Accept-Language': 'es-ES,es;q=0.9,en;q=0.8',
};

/**
 * Encodes an RFC 1035 / RFC 8484 DNS query packet (A record by default).
 */
export function buildDnsQueryPacket(domain: string, qtype = 1): Buffer {
  const labels = domain
    .trim()
    .replace(/\.+$/, '')
    .split('.')
    .filter((label) => label.length > 0 && label.length <= 63);

  const qnameBytes: number[] = [];
  for (const label of labels) {
    const encoded = Buffer.from(label, 'ascii');
    qnameBytes.push(encoded.length, ...encoded);
  }
  qnameBytes.push(0);

  const header = Buffer.from([
    0x1a, 0x2b, // Transaction ID
    0x01, 0x00, // Standard query with RD=1
    0x00, 0x01, // QDCOUNT = 1
    0x00, 0x00, // ANCOUNT = 0
    0x00, 0x00, // NSCOUNT = 0
    0x00, 0x00, // ARCOUNT = 0
  ]);
  const questionFooter = Buffer.from([
    (qtype >> 8) & 0xff,
    qtype & 0xff,
    0x00,
    0x01, // QCLASS = IN
  ]);

  return Buffer.concat([header, Buffer.from(qnameBytes), questionFooter]);
}

export function encodeDnsPacketBase64Url(packet: Buffer): string {
  return packet
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');
}

function skipDnsName(buf: Buffer, startOffset: number): number {
  let offset = startOffset;
  let guard = 0;
  while (offset < buf.length && guard < 128) {
    guard += 1;
    const len = buf[offset];
    if (len === 0) {
      return offset + 1;
    }
    if ((len & 0xc0) === 0xc0) {
      return offset + 2;
    }
    offset += 1 + len;
  }
  return buf.length;
}

/**
 * Parses IPv4 (A) and IPv6 (AAAA) answer records from an RFC 8484 DNS wire response.
 */
export function parseDnsWireResponse(
  buf: Buffer,
  fallbackDomain: string
): { rcode: number; answers: RbtvDohAnswer[] } {
  if (buf.length < 12) {
    return { rcode: -1, answers: [] };
  }
  const flags = buf.readUInt16BE(2);
  const rcode = flags & 0x000f;
  const qdCount = buf.readUInt16BE(4);
  const anCount = buf.readUInt16BE(6);

  let offset = 12;
  for (let i = 0; i < qdCount && offset < buf.length; i += 1) {
    offset = skipDnsName(buf, offset);
    offset += 4; // QTYPE + QCLASS
  }

  const answers: RbtvDohAnswer[] = [];
  for (let i = 0; i < anCount && offset + 10 <= buf.length; i += 1) {
    offset = skipDnsName(buf, offset);
    if (offset + 10 > buf.length) break;

    const rtype = buf.readUInt16BE(offset);
    const ttl = buf.readUInt32BE(offset + 4);
    const rdLength = buf.readUInt16BE(offset + 8);
    offset += 10;
    if (offset + rdLength > buf.length) break;

    if (rtype === 1 && rdLength === 4) {
      const ip = `${buf[offset]}.${buf[offset + 1]}.${buf[offset + 2]}.${buf[offset + 3]}`;
      answers.push({ name: fallbackDomain, type: 1, ttl, data: ip });
    } else if (rtype === 28 && rdLength === 16) {
      const segments: string[] = [];
      for (let g = 0; g < 16; g += 2) {
        segments.push(buf.readUInt16BE(offset + g).toString(16));
      }
      answers.push({ name: fallbackDomain, type: 28, ttl, data: segments.join(':') });
    }
    offset += rdLength;
  }

  return { rcode, answers };
}

export function normalizeDohProviderId(rawProvider?: string): RbtvDohProviderId {
  const clean = String(rawProvider || '').trim().toLowerCase();
  if (!clean || clean === 'auto') return 'auto';
  if (DOH_BY_ID.has(clean)) {
    return clean as Exclude<RbtvDohProviderId, 'auto'>;
  }
  const byHost = DOH_BY_HOST.get(clean);
  if (byHost) return byHost.id;
  return 'cloudflare';
}

function getAllowedRbtvHosts(): Set<string> {
  const inv = parseRbtvInventory();
  const allowed = new Set<string>();
  for (const h of inv.hosts) {
    if (h.probeAllowed) {
      allowed.add(h.host.toLowerCase());
      for (const u of h.urls) {
        try {
          allowed.add(new URL(u).hostname.toLowerCase());
        } catch {
          // ignore malformed template urls
        }
      }
    }
  }
  return allowed;
}

async function querySingleDohSpec(
  spec: DohEndpointSpec,
  domain: string,
  timeoutMs = 3400
): Promise<{ result: RbtvDohResolveResult; mode: 'doh-json' | 'doh-wire' }> {
  const t0 = Date.now();

  const tryJson = async (): Promise<RbtvDohResolveResult | null> => {
    if (!spec.jsonUrl) return null;
    const dohUrl = `${spec.jsonUrl}?name=${encodeURIComponent(domain)}&type=A`;
    await assertSafeProxyUrl(dohUrl);
    const res = await streamingFetch(dohUrl, {
      method: 'GET',
      headers: {
        Accept: 'application/dns-json',
        'User-Agent': CHROME_UA,
      },
      timeoutMs,
    });
    if (!res.ok) {
      return {
        domain,
        provider: spec.label,
        ok: false,
        status: res.status,
        latencyMs: Date.now() - t0,
        answers: [],
        error: `HTTP ${res.status}`,
      };
    }
    const json = (await res.json().catch(() => null)) as {
      Status?: number;
      Answer?: Array<{ name?: string; type?: number; TTL?: number; data?: string }>;
    } | null;
    const answers: RbtvDohAnswer[] = Array.isArray(json?.Answer)
      ? json.Answer.map((a) => ({
          name: String(a.name || domain),
          type: Number(a.type || 1),
          ttl: Number(a.TTL || 0),
          data: String(a.data || ''),
        })).filter((a) => Boolean(a.data))
      : [];
    return {
      domain,
      provider: spec.label,
      ok: json?.Status === 0 && answers.length > 0,
      status: res.status,
      latencyMs: Date.now() - t0,
      answers,
      error:
        json?.Status !== undefined && json.Status !== 0
          ? `Código DNS DoH ${json.Status}`
          : undefined,
    };
  };

  const tryWire = async (): Promise<RbtvDohResolveResult> => {
    const packet = buildDnsQueryPacket(domain, 1);
    const encoded = encodeDnsPacketBase64Url(packet);
    const dohUrl = `${spec.wireUrl}?dns=${encoded}`;
    await assertSafeProxyUrl(dohUrl);
    const res = await streamingFetch(dohUrl, {
      method: 'GET',
      headers: {
        Accept: 'application/dns-message',
        'User-Agent': CHROME_UA,
      },
      timeoutMs,
    });
    if (!res.ok) {
      return {
        domain,
        provider: spec.label,
        ok: false,
        status: res.status,
        latencyMs: Date.now() - t0,
        answers: [],
        error: `HTTP ${res.status}`,
      };
    }
    const arrBuf = await res.arrayBuffer();
    const { rcode, answers } = parseDnsWireResponse(Buffer.from(arrBuf), domain);
    return {
      domain,
      provider: spec.label,
      ok: rcode === 0 && answers.length > 0,
      status: res.status,
      latencyMs: Date.now() - t0,
      answers,
      error: rcode !== 0 ? `Código DNS Wire ${rcode}` : undefined,
    };
  };

  try {
    if (spec.preferWire || !spec.jsonUrl) {
      const wireRes = await tryWire();
      if (wireRes.ok || !spec.jsonUrl) {
        return { result: wireRes, mode: 'doh-wire' };
      }
      const jsonRes = await tryJson();
      if (jsonRes && jsonRes.ok) {
        return { result: jsonRes, mode: 'doh-json' };
      }
      return { result: wireRes, mode: 'doh-wire' };
    }

    const jsonRes = await tryJson();
    if (jsonRes && jsonRes.ok) {
      return { result: jsonRes, mode: 'doh-json' };
    }
    const wireRes = await tryWire();
    if (wireRes.ok) {
      return { result: wireRes, mode: 'doh-wire' };
    }
    return { result: jsonRes ?? wireRes, mode: jsonRes ? 'doh-json' : 'doh-wire' };
  } catch (err) {
    return {
      mode: spec.preferWire ? 'doh-wire' : 'doh-json',
      result: {
        domain,
        provider: spec.label,
        ok: false,
        status: 0,
        latencyMs: Date.now() - t0,
        answers: [],
        error: err instanceof Error ? err.message : 'Error DoH',
      },
    };
  }
}

export async function resolveDomainViaDoh(
  rawDomain: string,
  provider: RbtvDohProviderId = 'auto'
): Promise<RbtvDohResolveResult> {
  const domain = rawDomain
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, '')
    .split('/')[0]
    .split(':')[0];

  const inv = parseRbtvInventory();
  const allowedDomains = new Set<string>(
    inv.hosts.filter((h) => h.probeAllowed).map((h) => h.host.toLowerCase())
  );

  const normalizedProvider = normalizeDohProviderId(provider);

  if (!domain || !allowedDomains.has(domain)) {
    return {
      domain,
      provider: normalizedProvider,
      ok: false,
      status: 403,
      latencyMs: 0,
      answers: [],
      error: 'Solo se permite consultar DNS DoH para dominios autorizados del inventario RBTV+',
    };
  }

  const cacheKey = `${normalizedProvider}:${domain}`;
  const cached = dohCache.get(cacheKey);
  if (cached) return cached;

  if (normalizedProvider === 'auto') {
    let lastFailed: RbtvDohResolveResult | null = null;
    for (const candidateId of AUTO_DOH_FAILOVER_ORDER) {
      const spec = DOH_BY_ID.get(candidateId);
      if (!spec) continue;
      const { result } = await querySingleDohSpec(spec, domain, 2800);
      if (result.ok) {
        dohCache.set(cacheKey, result);
        return result;
      }
      lastFailed = result;
    }
    const fallbackResult: RbtvDohResolveResult = lastFailed ?? {
      domain,
      provider: 'auto',
      ok: false,
      status: 0,
      latencyMs: 0,
      answers: [],
      error: 'Todos los resolvers DoH fallaron',
    };
    return fallbackResult;
  }

  const spec = DOH_BY_ID.get(normalizedProvider) ?? RBTV_DOH_ENDPOINTS[0];
  const { result } = await querySingleDohSpec(spec, domain, 3600);
  if (result.ok) {
    dohCache.set(cacheKey, result);
  }
  return result;
}

export async function probeRbtvUrl(targetInput: {
  host?: string;
  url?: string;
}): Promise<RbtvProbeResult> {
  const inv = parseRbtvInventory();
  const allowedHosts = getAllowedRbtvHosts();

  let targetUrl = String(targetInput.url || '').trim();
  const requestedHost = String(targetInput.host || '').trim().toLowerCase();

  let matchedEntry: RbtvHostEntry | undefined;
  if (!targetUrl && requestedHost) {
    matchedEntry = inv.hosts.find((h) => h.host.toLowerCase() === requestedHost);
    if (!matchedEntry) {
      return {
        host: requestedHost,
        url: '',
        ok: false,
        status: 400,
        latencyMs: 0,
        finalUrl: '',
        contentType: '',
        error: 'Host no pertenece al inventario RBTV+',
      };
    }
    if (!matchedEntry.probeAllowed) {
      return {
        host: matchedEntry.host,
        url: matchedEntry.urls[0] || '',
        ok: false,
        status: 403,
        latencyMs: 0,
        finalUrl: '',
        contentType: '',
        error: 'Referencia interna, plantilla o SDK excluida de comprobación remota',
      };
    }
    targetUrl =
      matchedEntry.urls.find((u) => /^https?:\/\/[a-z0-9]/i.test(u)) ||
      `https://${matchedEntry.host}`;
  }

  if (!targetUrl) {
    return {
      host: requestedHost,
      url: '',
      ok: false,
      status: 400,
      latencyMs: 0,
      finalUrl: '',
      contentType: '',
      error: 'URL o host requerido',
    };
  }

  let parsed: URL;
  try {
    parsed = await assertSafeProxyUrl(targetUrl);
  } catch (err) {
    return {
      host: requestedHost || targetUrl,
      url: targetUrl,
      ok: false,
      status: 403,
      latencyMs: 0,
      finalUrl: '',
      contentType: '',
      error: err instanceof Error ? err.message : 'Destino bloqueado por seguridad',
    };
  }

  const hostLower = parsed.hostname.toLowerCase();
  if (!allowedHosts.has(hostLower) && !allowedHosts.has(`www.${hostLower}`)) {
    return {
      host: hostLower,
      url: targetUrl,
      ok: false,
      status: 403,
      latencyMs: 0,
      finalUrl: '',
      contentType: '',
      error: 'Solo se permite comprobar hosts presentes en RBTV+',
    };
  }

  const cacheKey = `probe-v2:${hostLower}:${targetUrl}`;
  const cached = probeCache.get(cacheKey);
  if (cached) return cached;

  // 1) DoH resolvers: execute a real RFC 8484 / dns-json DoH query instead of bare HEAD /dns-query (which yields 400/404/415).
  const dohSpec = DOH_BY_HOST.get(hostLower);
  if (dohSpec || matchedEntry?.category === 'doh') {
    const activeSpec: DohEndpointSpec = dohSpec ?? {
      id: 'cloudflare',
      host: hostLower,
      label: `${hostLower}${parsed.pathname || '/dns-query'}`,
      wireUrl: targetUrl,
      preferWire: true,
    };
    const { result: dohRes, mode } = await querySingleDohSpec(activeSpec, 'www.rbtv77.com', 3600);
    const ips = dohRes.answers.map((a) => a.data).filter(Boolean);
    const probeResult: RbtvProbeResult = {
      host: hostLower,
      url: targetUrl,
      ok: dohRes.ok,
      status: dohRes.status,
      latencyMs: dohRes.latencyMs,
      finalUrl: activeSpec.preferWire ? activeSpec.wireUrl : (activeSpec.jsonUrl || activeSpec.wireUrl),
      contentType: mode === 'doh-wire' ? 'application/dns-message' : 'application/dns-json',
      probeMode: mode,
      dohProvider: activeSpec.label,
      dohResolvedIps: ips,
      error: dohRes.error,
    };
    probeCache.set(cacheKey, probeResult);
    return probeResult;
  }

  // 2) Core & Allowed HTTP Hosts: try HEAD, fallback to GET on 403/404/405/415/501, and enrich with DoH verification.
  const t0 = Date.now();
  try {
    let probeMode: RbtvProbeResult['probeMode'] = 'http';
    let res = await streamingFetch(targetUrl, {
      method: 'HEAD',
      headers: RBTV_DEFAULT_HEADERS,
      timeoutMs: 4200,
    });
    if ([403, 404, 405, 415, 501].includes(res.status)) {
      probeMode = 'http-get';
      res = await streamingFetch(targetUrl, {
        method: 'GET',
        headers: RBTV_DEFAULT_HEADERS,
        timeoutMs: 4200,
      });
    }

    const directOk = res.status >= 200 && res.status < 400;
    let dohResolvedIps: string[] | undefined;
    let dohProvider: string | undefined;

    if (!directOk && !/^\d+\.\d+\.\d+\.\d+$/.test(hostLower)) {
      const dohCheck = await resolveDomainViaDoh(hostLower, 'auto').catch(() => null);
      if (dohCheck?.ok && dohCheck.answers.length > 0) {
        dohResolvedIps = dohCheck.answers.map((a) => a.data).filter(Boolean);
        dohProvider = dohCheck.provider;
      }
    }

    const result: RbtvProbeResult = {
      host: hostLower,
      url: targetUrl,
      ok: directOk,
      status: res.status,
      latencyMs: Date.now() - t0,
      finalUrl: res.url || targetUrl,
      contentType: String(res.headers.get('content-type') || '').split(';')[0],
      probeMode,
      dohProvider,
      dohResolvedIps,
    };
    probeCache.set(cacheKey, result);
    return result;
  } catch (err) {
    let dohResolvedIps: string[] | undefined;
    let dohProvider: string | undefined;
    if (!/^\d+\.\d+\.\d+\.\d+$/.test(hostLower)) {
      const dohCheck = await resolveDomainViaDoh(hostLower, 'auto').catch(() => null);
      if (dohCheck?.ok && dohCheck.answers.length > 0) {
        dohResolvedIps = dohCheck.answers.map((a) => a.data).filter(Boolean);
        dohProvider = dohCheck.provider;
      }
    }
    const result: RbtvProbeResult = {
      host: hostLower,
      url: targetUrl,
      ok: false,
      status: 0,
      latencyMs: Date.now() - t0,
      finalUrl: targetUrl,
      contentType: '',
      probeMode: dohResolvedIps?.length ? 'doh-fallback' : 'http',
      dohProvider,
      dohResolvedIps,
      error: err instanceof Error ? err.message : 'Timeout o error de red',
    };
    probeCache.set(cacheKey, result);
    return result;
  }
}

export async function decodeRbtvInput(
  rawInput: string,
  opts: { fetchLiveSample?: boolean; runDoh?: boolean } = {}
): Promise<RbtvDecodeResult> {
  const input = rawInput.trim();
  const inv = parseRbtvInventory();
  const notes: string[] = [];

  let urlBreakdown: RbtvDecodeResult['urlBreakdown'];
  let matchedHost: RbtvHostEntry | undefined;

  if (/^https?:\/\//i.test(input) && !input.includes('%s')) {
    try {
      const u = new URL(input);
      const qp: Record<string, string> = {};
      u.searchParams.forEach((v, k) => {
        qp[k] = v;
      });
      urlBreakdown = {
        protocol: u.protocol,
        host: u.hostname,
        pathname: u.pathname,
        queryParams: qp,
      };
      matchedHost = inv.hosts.find(
        (h) =>
          h.host.toLowerCase() === u.hostname.toLowerCase() ||
          `www.${h.host.toLowerCase()}` === u.hostname.toLowerCase()
      );
    } catch {
      // ignore invalid URL syntax
    }
  } else {
    const hostToken = input.replace(/^https?:\/\//, '').split('/')[0].toLowerCase();
    matchedHost = inv.hosts.find((h) => h.host.toLowerCase() === hostToken);
  }

  let componentRef: string | undefined;
  if (/apis-data10|apis-live|logos1|hkkmwtotalwypubook/i.test(input)) {
    componentRef = 'com.rblive.launcher.App (Bootstrap de APIs y WebView)';
  } else if (/openaicommunities|openalcommunities|2f17ubowlsjn46easier/i.test(input)) {
    componentRef = 'com.rblive.common.manager.ParamsManager / PPManager$currAnnounces$2';
  } else if (/rbtv77/i.test(input)) {
    componentRef = 'com.rblive.common.http.interceptor.NetworkInterceptor';
  } else if (/dns-query|\/resolve|1\.1\.1\.1|8\.8\.8\.8|9\.9\.9\.9|adguard|alidns|quad9|nextdns|opendns/i.test(input)) {
    componentRef = 'com.rblive.common.http.dns.CachingFallbackDns / FallbackDns (DoH)';
  } else if (/p2pengine|absproxy|%s:%d/i.test(input)) {
    componentRef = 'com.p2pengine.sdk.AbsProxy (Proxy local HLS/DASH P2P)';
  } else if (/nordvpn/i.test(input)) {
    componentRef = 'com.rblive.common.constants.Constants (Affiliate VPN Offer)';
  } else if (/dashif|aomedia|exoplayer|microsoft\.com\/DRM|w3\.org\/ns\/ttml/i.test(input)) {
    componentRef = 'com.google.android.exoplayer2 (DASH / DRM / ID3 / Subtítulos TTML)';
  }

  if (matchedHost) {
    notes.push(`Clasificación en RBTV+: ${matchedHost.categoryLabel} — ${matchedHost.role}.`);
    if (matchedHost.decodedNote) notes.push(matchedHost.decodedNote);
    const allRefs = Array.from(new Set(matchedHost.urlItems.flatMap((i) => i.references))).slice(0, 6);
    if (allRefs.length > 0) {
      notes.push(`Referencias de código: ${allRefs.join(', ')}`);
    }
  }

  let dohLookup: RbtvDohResolveResult | undefined;
  if (opts.runDoh && matchedHost?.probeAllowed && !matchedHost.host.match(/^\d+\./)) {
    dohLookup = await resolveDomainViaDoh(matchedHost.host, 'auto');
  }

  let livePayloadPreview: unknown;
  if (opts.fetchLiveSample && matchedHost?.probeAllowed) {
    const targetUrl =
      /^https?:\/\//i.test(input)
        ? input
        : matchedHost.urls.find((u) => /^https?:\/\//i.test(u)) || `https://${matchedHost.host}`;
    try {
      const parsedSafe = await assertSafeProxyUrl(targetUrl);
      if (parsedSafe.hostname.toLowerCase().includes(matchedHost.host.toLowerCase())) {
        const res = await streamingFetch(targetUrl, {
          headers: RBTV_DEFAULT_HEADERS,
          timeoutMs: 3800,
        });
        const text = await res.text();
        try {
          livePayloadPreview = JSON.parse(text);
        } catch {
          livePayloadPreview = {
            httpStatus: res.status,
            contentType: res.headers.get('content-type'),
            snippet: text.slice(0, 500),
          };
        }
      }
    } catch {
      // fail gracefully
    }
  }

  return {
    input,
    detectedType: matchedHost?.isCoreAppDomain
      ? 'RBTV+ Core Endpoint / App Domain'
      : matchedHost?.category === 'doh'
      ? 'Resolver DNS-over-HTTPS (DoH)'
      : componentRef
      ? 'Componente Arquitectónico RBTV+'
      : urlBreakdown
      ? 'URL Estructurada'
      : 'Patrón / Host Técnico',
    matchedHost,
    componentRef,
    urlBreakdown,
    notes,
    dohLookup,
    livePayloadPreview,
  };
}

export async function getRbtvLiveOverview() {
  const inv = parseRbtvInventory();
  const coreHosts = inv.hosts.filter((h) => h.isCoreAppDomain);
  const existingSnapshot = getCachedFootballBoardSnapshot();
  const needsBoardHydration = !existingSnapshot?.matches?.length;

  let boardTimer: ReturnType<typeof setTimeout> | null = null;
  const boardPromise = needsBoardHydration
    ? Promise.race([
        getFootballBoardMatches({ lang: 'ES' }).catch(() => null),
        new Promise<null>((resolve) => {
          boardTimer = setTimeout(() => resolve(null), 4500);
          boardTimer.unref?.();
        }),
      ]).finally(() => {
        if (boardTimer) clearTimeout(boardTimer);
      })
    : Promise.resolve(null);

  // Probe the core RBTV+ domains safely in parallel (cached 2 min)
  const [coreStatuses, authorizedSignals, hydratedBoard] = await Promise.all([
    Promise.all(coreHosts.map((h) => probeRbtvUrl({ host: h.host }))),
    getAuthorizedSportsSignals(),
    boardPromise,
  ]);

  const boardMatchesOverride =
    hydratedBoard?.matches && hydratedBoard.matches.length > 0
      ? hydratedBoard.matches
      : existingSnapshot?.matches;

  const curated = getCuratedRbtvOverviewData(authorizedSignals, boardMatchesOverride);

  return {
    coreStatuses,
    authorizedSignalCount: authorizedSignals.length,
    authorizedFeedConfigured: Boolean(
      process.env.RBTV_AUTHORIZED_FEED_URL?.trim() &&
        process.env.RBTV_AUTHORIZED_STREAM_HOSTS?.trim()
    ),
    liveMatches: curated.liveMatches,
    sports247Channels: curated.sports247Channels,
    curatedChannels: curated.curatedChannels,
  };
}
