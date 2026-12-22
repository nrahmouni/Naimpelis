/**
 * @module server/services/rbtv/rbtvLiveFeedService
 * @description IPv4 HTTPS client for RBTV+ / FCTV33 live multi-sport catalog,
 * live match counts, match stream channels, and signed HLS stream resolution.
 */
import https from 'https';
import { LruTtlCache } from '../../utils/lruCache.ts';
import { enrichRbtvMatchCrests } from './rbtvTeamCrestResolver.ts';
import {
  prioritizeRbtvChannels,
  selectRbtvChannelsToResolve,
} from '../../../shared/rbtvChannelPriority.ts';
import {
  RBTV_ALLOWED_SPORT_IDS,
  RBTV_LANGUAGE_CODES,
  RBTV_SPORT_DEFINITIONS,
  parseBodySignatures,
  parseLiveMatchesResponse,
  parseMatchCounts,
  parseMatchDetailStreams,
  parseStreamDetailPayload,
  unwrapProtoEnvelope,
  type RbtvDecodedStreamPayload,
  type RbtvLiveMatchItem,
  type RbtvSportDefinition,
  type RbtvStreamChannelMeta,
} from './rbtvProtoDecoder.ts';

const RBTV_CHROME_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

const ALLOWED_API_ORIGINS = [
  'https://apis-data10.tcpwe138stya.ru',
  'https://apis-data-defra10.tcpwe138stya.ru',
] as const;

const RBTV_PORTAL_ORIGINS = [
  'https://www.rbtvplus19.skin',
  'https://www.fctv33go.help',
] as const;

const RBTV_PLAYER_REFERER = 'https://zac21.superabbit77hd.xyz/';
const MAX_PROTO_BODY_BYTES = 8 * 1024 * 1024;
const REQUEST_TIMEOUT_MS = 6500;

export interface RbtvSportCountEntry extends RbtvSportDefinition {
  count: number;
}

export interface RbtvLiveCatalogResult {
  sportType: number;
  lang: string;
  fetchedAt: number;
  sourceHost: string;
  counts: RbtvSportCountEntry[];
  totalLiveAcrossSports: number;
  matches: RbtvLiveMatchItem[];
}

export interface RbtvResolvedChannel {
  streamId: number;
  siteType: number;
  label: string;
  status: number;
  signedPrimaryUrl: string;
  signedBackupUrls: string[];
  referer: string;
}

export interface RbtvMatchStreamsResult {
  matchId: number;
  sportType: number;
  channels: RbtvResolvedChannel[];
  embedFallbacks: string[];
}

const ipv4Agent = new https.Agent({
  keepAlive: true,
  maxSockets: 24,
  family: 4,
});

const bsHomeCache = new LruTtlCache<string, Record<number, string>>(64, 45_000);
const countsCache = new LruTtlCache<string, Record<number, number>>(8, 25_000);
const liveMatchesCache = new LruTtlCache<string, RbtvLiveCatalogResult>(48, 25_000);

interface RawHttpResponse {
  status: number;
  headers: Record<string, string>;
  body: Buffer;
  originUsed: string;
}

function httpsGetBufferIpv4(
  origin: string,
  pathWithQuery: string,
  timeoutMs = REQUEST_TIMEOUT_MS
): Promise<RawHttpResponse> {
  return new Promise((resolve, reject) => {
    const targetUrl = new URL(pathWithQuery, origin);
    const req = https.request(
      {
        protocol: targetUrl.protocol,
        hostname: targetUrl.hostname,
        port: targetUrl.port || 443,
        path: `${targetUrl.pathname}${targetUrl.search}`,
        method: 'GET',
        family: 4,
        agent: ipv4Agent,
        timeout: timeoutMs,
        headers: {
          'User-Agent': RBTV_CHROME_UA,
          Referer: `${RBTV_PORTAL_ORIGINS[0]}/`,
          Origin: RBTV_PORTAL_ORIGINS[0],
          Accept: '*/*',
          'Accept-Language': 'es-ES,es;q=0.9,en;q=0.8',
        },
      },
      (res) => {
        const chunks: Buffer[] = [];
        let total = 0;

        res.on('data', (chunk: Buffer) => {
          total += chunk.length;
          if (total > MAX_PROTO_BODY_BYTES) {
            req.destroy(new Error('RBTV response exceeded max size'));
            return;
          }
          chunks.push(chunk);
        });

        res.on('end', () => {
          const flatHeaders: Record<string, string> = {};
          for (const [k, v] of Object.entries(res.headers)) {
            if (typeof v === 'string') flatHeaders[k.toLowerCase()] = v;
            else if (Array.isArray(v) && v.length > 0) flatHeaders[k.toLowerCase()] = v[0];
          }
          resolve({
            status: res.statusCode ?? 0,
            headers: flatHeaders,
            body: Buffer.concat(chunks),
            originUsed: origin,
          });
        });
      }
    );

    req.on('timeout', () => {
      req.destroy(new Error('RBTV upstream request timed out'));
    });
    req.on('error', reject);
    req.end();
  });
}

async function fetchRbtvProto(pathWithQuery: string): Promise<RawHttpResponse> {
  let lastErr: unknown;
  for (const origin of ALLOWED_API_ORIGINS) {
    try {
      const resp = await httpsGetBufferIpv4(origin, pathWithQuery);
      if (resp.status >= 200 && resp.status < 300 && resp.body.length > 0) {
        const headAscii = resp.body.subarray(0, 16).toString('utf8').toLowerCase();
        if (!headAscii.startsWith('<!doctype') && !headAscii.startsWith('<html')) {
          return resp;
        }
      }
      lastErr = new Error(`HTTP ${resp.status} from ${origin}`);
    } catch (err) {
      lastErr = err;
    }
  }
  throw lastErr instanceof Error ? lastErr : new Error('All RBTV API mirrors failed');
}

export function normalizeRbtvSportType(raw: unknown): number {
  const num = Number.parseInt(String(raw ?? '0'), 10);
  if (Number.isFinite(num) && RBTV_ALLOWED_SPORT_IDS.has(num)) {
    return num;
  }
  return 0;
}

export function normalizeRbtvLang(raw: unknown): { langKey: string; langCode: number } {
  const clean = String(raw ?? 'es').trim().toLowerCase().slice(0, 3);
  if (clean in RBTV_LANGUAGE_CODES) {
    return { langKey: clean, langCode: RBTV_LANGUAGE_CODES[clean] };
  }
  return { langKey: 'es', langCode: 4 };
}

async function fetchHomeSignatures(sportType: number, langCode: number): Promise<Record<number, string>> {
  const cacheKey = `${sportType}:${langCode}`;
  const cached = bsHomeCache.get(cacheKey);
  if (cached) return cached;

  const resp = await fetchRbtvProto(`/api/common/bs/home?sportType=${sportType}&language=${langCode}`);
  const env = unwrapProtoEnvelope(resp.body);
  if (!env.payload) {
    throw new Error(`Invalid bs/home envelope (code=${env.code})`);
  }
  const sigs = parseBodySignatures(env.payload);
  bsHomeCache.set(cacheKey, sigs);
  return sigs;
}

async function fetchMatchSignature(
  matchId: number,
  sportType: number,
  langCode: number
): Promise<string> {
  const resp = await fetchRbtvProto(
    `/api/common/bs/match?matchId=${matchId}&sportType=${sportType}&language=${langCode}`
  );
  const env = unwrapProtoEnvelope(resp.body);
  if (!env.payload) {
    throw new Error(`Invalid bs/match envelope (code=${env.code})`);
  }
  const sigs = parseBodySignatures(env.payload);
  const detailSig = sigs[102];
  if (!detailSig) {
    throw new Error('Missing /api/match/detail body signature');
  }
  return detailSig;
}

export async function fetchRbtvSportCounts(): Promise<Record<number, number>> {
  const cached = countsCache.get('counts');
  if (cached) return cached;

  const resp = await fetchRbtvProto('/api/match/count');
  const env = unwrapProtoEnvelope(resp.body);
  if (!env.payload) {
    throw new Error(`Invalid /api/match/count envelope (code=${env.code})`);
  }
  const parsed = parseMatchCounts(env.payload);
  countsCache.set('counts', parsed);
  return parsed;
}

export async function fetchRbtvLiveCatalog(
  rawSportType: unknown = 0,
  rawLang: unknown = 'es',
  forceRefresh = false
): Promise<RbtvLiveCatalogResult> {
  const sportType = normalizeRbtvSportType(rawSportType);
  const { langKey, langCode } = normalizeRbtvLang(rawLang);
  const cacheKey = `${sportType}:${langKey}`;

  if (!forceRefresh) {
    const cached = liveMatchesCache.get(cacheKey);
    if (cached) return cached;
  }

  const [sigs, countMap] = await Promise.all([
    fetchHomeSignatures(sportType, langCode),
    fetchRbtvSportCounts().catch(() => ({} as Record<number, number>)),
  ]);

  const liveSig = sigs[100];
  if (!liveSig) {
    throw new Error('Missing /api/match/live signature from RBTV+');
  }

  const liveResp = await fetchRbtvProto(
    `/sfver${encodeURIComponent(liveSig)}/api/match/live?sportType=${sportType}&language=${langCode}&stream=true`
  );
  const env = unwrapProtoEnvelope(liveResp.body);
  if (!env.payload) {
    throw new Error(`Invalid /api/match/live payload (code=${env.code})`);
  }

  const nowMs = Date.now();
  const { matches: rawMatches } = parseLiveMatchesResponse(env.payload, nowMs);
  const matches = await enrichRbtvMatchCrests(rawMatches);

  // Sort: live with stream first, then live, then upcoming by kickoff, then finished
  const phaseOrder: Record<RbtvLiveMatchItem['phase'], number> = {
    live: 0,
    upcoming: 1,
    finished: 2,
  };
  matches.sort((a, b) => {
    const po = phaseOrder[a.phase] - phaseOrder[b.phase];
    if (po !== 0) return po;
    if (a.phase === 'live') {
      if (a.hasStream !== b.hasStream) return a.hasStream ? -1 : 1;
    }
    return a.kickoffMs - b.kickoffMs;
  });

  const counts: RbtvSportCountEntry[] = RBTV_SPORT_DEFINITIONS.map((def) => ({
    ...def,
    count: countMap[def.id] ?? (def.id === sportType ? matches.length : 0),
  }));

  const result: RbtvLiveCatalogResult = {
    sportType,
    lang: langKey,
    fetchedAt: nowMs,
    sourceHost: new URL(liveResp.originUsed).hostname,
    counts,
    totalLiveAcrossSports: countMap[0] ?? matches.filter((m) => m.phase === 'live').length,
    matches,
  };

  liveMatchesCache.set(cacheKey, result);
  return result;
}

export async function resolveSingleRbtvStream(params: {
  matchId: number;
  sportType: number;
  streamId: number;
  siteType: number;
}): Promise<RbtvDecodedStreamPayload | null> {
  const { matchId, sportType, streamId, siteType } = params;
  const resp = await fetchRbtvProto(
    `/api/stream/detail?matchId=${matchId}&sportType=${sportType}&streamId=${streamId}&siteType=${siteType}&continent=EU&country=ES&digit=snd`
  );
  const rbSession = resp.headers['rb-session'] || '';
  const env = unwrapProtoEnvelope(resp.body);
  if (env.code !== 0 || !env.payload) {
    return null;
  }
  return parseStreamDetailPayload(env.payload, rbSession);
}

export async function fetchRbtvMatchStreams(params: {
  matchId: number;
  sportType: number;
  lang?: string;
  relativePath?: string;
  requiredStreamId?: number;
}): Promise<RbtvMatchStreamsResult> {
  const { matchId, sportType, relativePath, requiredStreamId } = params;
  const { langCode } = normalizeRbtvLang(params.lang);

  const detailSig = await fetchMatchSignature(matchId, sportType, langCode);
  const detailResp = await fetchRbtvProto(
    `/sfver${encodeURIComponent(detailSig)}/api/match/detail?matchId=${matchId}&sportType=${sportType}&language=${langCode}&stream=true`
  );
  const env = unwrapProtoEnvelope(detailResp.body);
  const streamMetas: RbtvStreamChannelMeta[] = env.payload
    ? parseMatchDetailStreams(env.payload)
    : [];

  // Prioritize Movistar2 / Movistar / Spanish feeds BEFORE slicing so they are never truncated,
  // while guaranteeing an explicitly shared streamId is also included.
  const selectedMetas = selectRbtvChannelsToResolve(streamMetas, 6, requiredStreamId);

  // Resolve prioritized stream channels in parallel so user gets instant playable options
  const resolvedSettled = await Promise.all(
    selectedMetas.map(async (meta): Promise<RbtvResolvedChannel | null> => {
      try {
        const decoded = await resolveSingleRbtvStream({
          matchId,
          sportType: meta.sportType || sportType,
          streamId: meta.streamId,
          siteType: meta.siteType,
        });
        if (!decoded?.signedPrimaryUrl) return null;
        return {
          streamId: meta.streamId,
          siteType: meta.siteType,
          label: meta.label,
          status: meta.status,
          signedPrimaryUrl: decoded.signedPrimaryUrl,
          signedBackupUrls: decoded.signedBackupUrls,
          referer: RBTV_PLAYER_REFERER,
        };
      } catch {
        return null;
      }
    })
  );

  const channels = prioritizeRbtvChannels(
    resolvedSettled.filter((c): c is RbtvResolvedChannel => c !== null)
  );

  const cleanRel =
    relativePath && /^\/[a-z0-9/_-]+\.html$/i.test(relativePath.trim())
      ? relativePath.trim()
      : '';
  const embedFallbacks = cleanRel
    ? RBTV_PORTAL_ORIGINS.map((origin) => `${origin}/es${cleanRel}`)
    : [];

  return {
    matchId,
    sportType,
    channels,
    embedFallbacks,
  };
}
