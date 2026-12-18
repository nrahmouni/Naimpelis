/**
 * @module server/services/iptvSourceDiscoveryService
 * @description Multi-source IPTV discovery & validation layer supporting curated public playlists
 * (iptv-org/iptv, LaQuay/TDTChannels, Free-TV/IPTV, jnk22/kodinerds-iptv, LITUATUI/M3UPT),
 * #EXTVLCOPT / #KODIPROP / pipe-header parsing, shrink-guard protection, confined EXTRA_IPTV_SOURCES_FILE,
 * optional GITHUB_TOKEN auth, and manifest + first-segment verification.
 */

import fs from 'node:fs/promises';
import path from 'node:path';
import { ENV } from '../config/env.ts';
import { logger } from '../utils/logger.ts';
import { streamingFetch } from '../utils/tlsFetch.ts';
import { assertSafeProxyUrl } from '../utils/ssrfGuard.ts';
import {
  parsePipeHeaderUrl,
  parseVlcKodiDirectives,
  resolveDomainHeaderProfile,
  type ParsedHeaderOverrides,
} from '../routes/proxies/domainHeaderProfiles.ts';

export interface DiscoveredIptvEntry {
  sourceId: string;
  name: string;
  url: string;
  logo?: string;
  group?: string;
  tvgId?: string;
  headers: ParsedHeaderOverrides;
  isDirectMovistar?: boolean;
  verifiedUp?: boolean;
  verifiedLatencyMs?: number;
}

export interface IptvSourceDefinition {
  id: string;
  label: string;
  url: string;
  format: 'm3u' | 'tdtchannels_json';
  countryFilter?: RegExp;
  enabledByDefault?: boolean;
  localPath?: string;
  isDirectMovistar?: boolean;
  udpxyBaseUrl?: string;
  multicastMode?: 'udp' | 'rtp';
}

export interface SourceHealthState {
  id: string;
  label: string;
  lastUpdatedAt: number;
  count: number;
  shrinkGuardTriggered: boolean;
  error?: string;
}

export const CURATED_IPTV_SOURCES: ReadonlyArray<IptvSourceDefinition> = [
  {
    id: 'tdtchannels',
    label: 'LaQuay/TDTChannels',
    url: 'https://www.tdtchannels.com/lists/tv.json',
    format: 'tdtchannels_json',
    enabledByDefault: true,
  },
  {
    id: 'iptv-org-es',
    label: 'iptv-org/iptv (ES)',
    url: 'https://iptv-org.github.io/iptv/countries/es.m3u',
    format: 'm3u',
    enabledByDefault: true,
  },
  {
    id: 'free-tv-es',
    label: 'Free-TV/IPTV (Spain)',
    url: 'https://raw.githubusercontent.com/Free-TV/IPTV/master/playlists/playlist_spain.m3u8',
    format: 'm3u',
    enabledByDefault: true,
  },
  {
    id: 'kodinerds-iptv',
    label: 'jnk22/kodinerds-iptv',
    url: 'https://raw.githubusercontent.com/jnk22/kodinerds-iptv/master/iptv/kodi/kodi_tv_main.m3u',
    format: 'm3u',
    countryFilter: /\b(?:spain|espana|españa|es:|tdt|sport|deporte|euronews|red bull)\b/i,
    enabledByDefault: true,
  },
  {
    id: 'lituatui-m3upt',
    label: 'LITUATUI/M3UPT',
    url: 'https://raw.githubusercontent.com/LITUATUI/M3UPT/main/M3U/M3UPT.m3u',
    format: 'm3u',
    countryFilter: /\b(?:portugal|pt|spain|es|rtp|sic|tvi|sport|euro)\b/i,
    enabledByDefault: true,
  },
];

export const CURATED_EPG_DISCOVERY_GUIDES: ReadonlyArray<{ id: string; label: string; url: string }> = [
  {
    id: 'iptv-org-epg-es',
    label: 'iptv-org/epg (Movistar/ES)',
    url: 'https://iptv-org.github.io/epg/guides/es/movistarplus.es.xml',
  },
];

const sourceCacheMap = new Map<string, DiscoveredIptvEntry[]>();
const sourceStatsMap = new Map<string, SourceHealthState>();

function isPlayableCandidateUrl(rawUrl: string): boolean {
  if (!/^https?:\/\//i.test(rawUrl)) return false;
  if (/\[(IP|UA|DEVICE_ID|MAC)\]/i.test(rawUrl)) return false;
  if (
    /ztnr\.rtve\.es|interactvty\.pro|c21livecloud\.com|voxel-tv|90\.170\.214\.40|185\.47\.212\.25|45\.134\.141\.161|45\.184\.109\.10|177\.10\.184\.193|38\.75\.136\.137|63\.141\.230\.178|212\.5\.144\.156|stream\.ads\.ottera\.tv|bein-xtra-bein\.amagi\.tv|a3live-lh\.akamaihd\.net|livehlsdai-i\.akamaihd\.net|mdslivehls-i\.akamaihd\.net/i.test(
      rawUrl
    )
  ) {
    return false;
  }
  if (/\.mpd(\?|$|#)/i.test(rawUrl)) return false;
  if (/youtube\.com|youtu\.be|twitch\.tv|dailymotion\.com|vimeo\.com/i.test(rawUrl)) return false;
  return /\.m3u8(\?|$|#)|\/hls\/|\/manifest|\.ts(\?|$)|\/(?:udp|rtp)\/\d{1,3}(?:\.\d{1,3}){3}:\d{1,5}(?:[/?#]|$)/i.test(
    rawUrl
  );
}

/**
 * Parses an M3U playlist with full support for #EXTINF, #EXTVLCOPT, #KODIPROP, and pipe headers (`|Referer=...`).
 */
export function parseExtendedM3uPlaylist(
  text: string,
  sourceId: string,
  countryFilter?: RegExp
): DiscoveredIptvEntry[] {
  const entries: DiscoveredIptvEntry[] = [];
  const lines = String(text || '').split(/\r?\n/);

  let currentMeta: { name: string; logo?: string; group?: string; tvgId?: string } | null = null;
  let directiveBuffer: string[] = [];

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;

    if (line.startsWith('#EXTINF:')) {
      const logoMatch = line.match(/tvg-logo="([^"]*)"/i);
      const groupMatch = line.match(/group-title="([^"]*)"/i);
      const idMatch = line.match(/tvg-id="([^"]*)"/i);
      const commaIdx = line.lastIndexOf(',');
      const rawName = commaIdx >= 0 ? line.slice(commaIdx + 1).trim() : '';
      currentMeta = {
        name: rawName.replace(/\s*\(\d+p\)|\s*\[[^\]]+\]/gi, '').trim(),
        logo: logoMatch?.[1]?.trim() || undefined,
        group: groupMatch?.[1]?.trim() || undefined,
        tvgId: idMatch?.[1]?.trim() || undefined,
      };
      directiveBuffer = [];
      continue;
    }

    if (line.startsWith('#EXTVLCOPT:') || line.startsWith('#KODIPROP:')) {
      directiveBuffer.push(line);
      continue;
    }

    if (line.startsWith('#')) continue;

    if (!currentMeta || !currentMeta.name) {
      directiveBuffer = [];
      continue;
    }

    const pipeParsed = parsePipeHeaderUrl(line);
    const cleanUrl = pipeParsed.url;
    if (!isPlayableCandidateUrl(cleanUrl)) {
      currentMeta = null;
      directiveBuffer = [];
      continue;
    }

    if (countryFilter && !countryFilter.test(`${currentMeta.name} ${currentMeta.group || ''}`)) {
      currentMeta = null;
      directiveBuffer = [];
      continue;
    }

    const blockDirectives = parseVlcKodiDirectives(directiveBuffer);
    const mergedHeaders: ParsedHeaderOverrides = {
      userAgent: pipeParsed.headers.userAgent || blockDirectives.userAgent,
      referer: pipeParsed.headers.referer || blockDirectives.referer,
      origin: pipeParsed.headers.origin || blockDirectives.origin,
      cookie: pipeParsed.headers.cookie || blockDirectives.cookie,
      extraHeaders: {
        ...(blockDirectives.extraHeaders || {}),
        ...(pipeParsed.headers.extraHeaders || {}),
      },
    };

    entries.push({
      sourceId,
      name: currentMeta.name,
      url: cleanUrl,
      logo: currentMeta.logo,
      group: currentMeta.group,
      tvgId: currentMeta.tvgId,
      headers: mergedHeaders,
    });

    currentMeta = null;
    directiveBuffer = [];
  }

  return entries;
}

/**
 * IPTV4FREE shrink-guard: rejects sudden source shrink (< 40% of prior healthy entries)
 * and keeps the prior verified source list intact.
 */
export function applyShrinkGuardToSourceCache(
  sourceId: string,
  nextEntries: DiscoveredIptvEntry[]
): { entries: DiscoveredIptvEntry[]; shrinkGuardTriggered: boolean } {
  const prevEntries = sourceCacheMap.get(sourceId) || [];
  if (
    prevEntries.length >= 10 &&
    (nextEntries.length === 0 || nextEntries.length < Math.floor(prevEntries.length * 0.4))
  ) {
    return { entries: prevEntries, shrinkGuardTriggered: true };
  }
  sourceCacheMap.set(sourceId, nextEntries);
  return { entries: nextEntries, shrinkGuardTriggered: false };
}

const AUTO_DISCOVERED_MOVISTAR_M3U_FILES = [
  'movistar.m3u',
  'movistar.m3u8',
  'movistar-direct.m3u',
  'iptv-movistar.m3u',
  'direct-movistar.m3u',
] as const;

/**
 * Safely resolves EXTRA_IPTV_SOURCES_FILE, auto-discovered Movistar M3U files strictly confined
 * inside ENV.dataDir, and optional MOVISTAR_M3U_URL / EXTRA_IPTV_M3U_URLS env sources.
 */
export async function loadExtraIptvSourcesFromDataDir(): Promise<IptvSourceDefinition[]> {
  const out: IptvSourceDefinition[] = [];
  const seenUrls = new Set<string>();
  const seenLocalPaths = new Set<string>();
  const dataRoot = path.resolve(ENV.dataDir);

  const pushRemoteSource = async (
    id: string,
    label: string,
    rawUrl: string,
    isDirectMovistar: boolean
  ): Promise<void> => {
    const clean = String(rawUrl || '').trim();
    if (!/^https?:\/\//i.test(clean) || seenUrls.has(clean)) return;
    try {
      await assertSafeProxyUrl(clean);
    } catch {
      logger.warn({ id }, 'iptv_extra_source_url_blocked_by_ssrf');
      return;
    }
    seenUrls.add(clean);
    out.push({
      id,
      label,
      url: clean,
      format: 'm3u',
      isDirectMovistar,
    });
  };

  // 1. Explicit direct Movistar M3U env URLs (SSRF-guarded)
  const movistarEnvUrls = [
    String(process.env.MOVISTAR_M3U_URL || '').trim(),
    ...String(process.env.EXTRA_IPTV_M3U_URLS || '')
      .split(/[\r\n,]+/)
      .map((u) => u.trim()),
  ].filter(Boolean);
  for (const [idx, envUrl] of movistarEnvUrls.entries()) {
    await pushRemoteSource(
      idx === 0 && process.env.MOVISTAR_M3U_URL ? 'env-movistar-direct' : `env-movistar-${idx + 1}`,
      idx === 0 && process.env.MOVISTAR_M3U_URL ? 'Movistar Directo M3U' : `M3U Extra ${idx + 1}`,
      envUrl,
      true
    );
  }

  // 2. Auto-discover local Movistar M3U playlists placed directly inside ENV.dataDir
  for (const relName of AUTO_DISCOVERED_MOVISTAR_M3U_FILES) {
    const candidate = path.resolve(dataRoot, relName);
    if (candidate !== dataRoot && !candidate.startsWith(dataRoot + path.sep)) continue;
    try {
      const stat = await fs.stat(candidate);
      if (stat.isFile() && stat.size > 0 && stat.size <= 16 * 1024 * 1024) {
        seenLocalPaths.add(candidate);
        const slug = relName.replace(/[^a-z0-9]+/gi, '-').toLowerCase();
        out.push({
          id: `local-m3u-${slug}`,
          label: `M3U Local (${relName})`,
          url: `file://${relName}`,
          localPath: candidate,
          format: 'm3u',
          isDirectMovistar: true,
        });
      }
    } catch {
      // file does not exist
    }
  }

  // 3. Persisted online / GitHub M3U bridges configured via admin bridge API
  const bridgesPath = path.resolve(dataRoot, 'movistar-m3u-bridges.json');
  if (bridgesPath.startsWith(dataRoot + path.sep)) {
    try {
      const rawBridges = await fs.readFile(bridgesPath, 'utf8');
      const parsedBridges = JSON.parse(rawBridges) as Array<{
        id?: string;
        label?: string;
        rawUrl?: string;
        url?: string;
        udpxyBaseUrl?: string;
        multicastMode?: string;
        enabled?: boolean;
      }>;
      for (const [idx, br] of (Array.isArray(parsedBridges) ? parsedBridges : []).entries()) {
        if (br?.enabled === false) continue;
        const bridgeUrl = String(br?.rawUrl || br?.url || '').trim();
        if (!/^https?:\/\//i.test(bridgeUrl) || seenUrls.has(bridgeUrl)) continue;
        try {
          await assertSafeProxyUrl(bridgeUrl);
        } catch {
          logger.warn({ id: br?.id || `bridge-${idx}` }, 'iptv_bridge_source_url_blocked_by_ssrf');
          continue;
        }
        seenUrls.add(bridgeUrl);
        out.push({
          id: String(br?.id || `m3u-bridge-${idx + 1}`),
          label: String(br?.label || `Bridge M3U ${idx + 1}`),
          url: bridgeUrl,
          format: 'm3u',
          isDirectMovistar: true,
          ...(br?.udpxyBaseUrl ? { udpxyBaseUrl: String(br.udpxyBaseUrl).trim() } : {}),
          ...(br?.multicastMode === 'rtp' ? { multicastMode: 'rtp' as const } : { multicastMode: 'udp' as const }),
        });
      }
    } catch {
      // no persisted bridges file yet
    }
  }

  // 4. Confined EXTRA_IPTV_SOURCES_FILE inside ENV.dataDir (supports raw #EXTM3U, JSON array, or URL list)
  const rawRelPath = String(process.env.EXTRA_IPTV_SOURCES_FILE || '').trim();
  if (!rawRelPath) return out;

  const resolved = path.resolve(dataRoot, rawRelPath);
  if (resolved !== dataRoot && !resolved.startsWith(dataRoot + path.sep)) {
    logger.warn({ rawRelPath }, 'iptv_extra_sources_path_escape_blocked');
    return out;
  }

  if (seenLocalPaths.has(resolved)) {
    return out;
  }

  try {
    const raw = await fs.readFile(resolved, 'utf8');
    const trimmed = raw.trim();
    if (!trimmed) return out;

    // Direct local M3U playlist file (e.g. EXTRA_IPTV_SOURCES_FILE=movistar.m3u)
    if (trimmed.startsWith('#EXTM3U') || trimmed.includes('#EXTINF:')) {
      const fileSlug = path.basename(resolved).replace(/[^a-z0-9]+/gi, '-').toLowerCase();
      out.push({
        id: `local-m3u-${fileSlug || 'extra'}`,
        label: `M3U Local (${path.basename(resolved)})`,
        url: `file://${path.basename(resolved)}`,
        localPath: resolved,
        format: 'm3u',
        isDirectMovistar: true,
      });
      return out;
    }

    if (trimmed.startsWith('[')) {
      const parsed = JSON.parse(trimmed) as Array<{
        id?: string;
        label?: string;
        url?: string;
        isDirectMovistar?: boolean;
      }>;
      for (const [idx, item] of (Array.isArray(parsed) ? parsed : []).entries()) {
        const u = String(item?.url || '').trim();
        await pushRemoteSource(
          String(item?.id || `extra-src-${idx + 1}`),
          String(item?.label || `Fuente Extra ${idx + 1}`),
          u,
          Boolean(
            item?.isDirectMovistar ?? /movistar|mplus|laliga|dazn|direct/i.test(`${item?.id || ''} ${item?.label || ''}`)
          )
        );
      }
      return out;
    }

    const lines = trimmed
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter((l) => l && !l.startsWith('#') && /^https?:\/\//i.test(l));
    for (const [idx, u] of lines.entries()) {
      await pushRemoteSource(
        `extra-src-${idx + 1}`,
        `Fuente Extra ${idx + 1}`,
        u,
        true
      );
    }
    return out;
  } catch {
    return out;
  }
}

async function fetchSourceText(url: string, timeoutMs = 8_500): Promise<string> {
  await assertSafeProxyUrl(url);
  const headers: Record<string, string> = {
    'User-Agent': 'RiffanTV-IPTV-Discovery/2.0',
    Accept: 'text/plain, application/json, application/vnd.apple.mpegurl, */*',
  };
  try {
    const u = new URL(url);
    if (
      ENV.githubToken &&
      (u.hostname === 'api.github.com' || u.hostname === 'raw.githubusercontent.com')
    ) {
      headers['Authorization'] = `Bearer ${ENV.githubToken}`;
    }
  } catch {
    // ignore malformed URL check
  }

  const res = await streamingFetch(url, {
    method: 'GET',
    headers,
    timeoutMs,
  });
  if (!res.ok) {
    throw new Error(`HTTP ${res.status}`);
  }
  return res.text();
}

/**
 * Verifies BOTH playlist manifest (#EXTM3U) AND first media segment (>=188 bytes, non-HTML)
 * before marking a discovered candidate as 'up'.
 */
export async function verifyDiscoveredStreamPlayable(
  entry: DiscoveredIptvEntry,
  timeoutMs = 3_500
): Promise<{ ok: boolean; latencyMs: number; reason?: string }> {
  const startedAt = Date.now();
  try {
    await assertSafeProxyUrl(entry.url);
    const explicitHeaders: Record<string, string | undefined> = {
      'User-Agent': entry.headers.userAgent,
      Referer: entry.headers.referer,
      Origin: entry.headers.origin,
      Cookie: entry.headers.cookie,
      ...(entry.headers.extraHeaders || {}),
    };
    const profile = resolveDomainHeaderProfile(entry.url, explicitHeaders);

    if (
      /\.ts(\?|$)|\/(?:udp|rtp)\/\d{1,3}(?:\.\d{1,3}){3}:\d{1,5}(?:[/?#]|$)/i.test(entry.url)
    ) {
      const tsRes = await streamingFetch(entry.url, {
        method: 'GET',
        headers: { ...profile.headers, Range: 'bytes=0-4095' },
        timeoutMs,
      });
      if (!tsRes.ok && tsRes.status !== 206 && tsRes.status !== 416) {
        return {
          ok: false,
          latencyMs: Date.now() - startedAt,
          reason: `ts_http_${tsRes.status}`,
        };
      }
      const tsBuf = Buffer.from(await tsRes.arrayBuffer());
      const tsHead = tsBuf.subarray(0, Math.min(64, tsBuf.length)).toString('utf8').trimStart();
      if (tsBuf.length < 188 || /^(<!doctype|<html\b|\{)/i.test(tsHead)) {
        return { ok: false, latencyMs: Date.now() - startedAt, reason: 'invalid_ts_payload' };
      }
      return { ok: true, latencyMs: Math.max(1, Date.now() - startedAt) };
    }

    const manifestRes = await streamingFetch(entry.url, {
      method: 'GET',
      headers: profile.headers,
      timeoutMs,
    });
    if (!manifestRes.ok) {
      return {
        ok: false,
        latencyMs: Date.now() - startedAt,
        reason: `manifest_http_${manifestRes.status}`,
      };
    }

    let mediaText = await manifestRes.text();
    let mediaBase = manifestRes.url || entry.url;
    if (!mediaText.includes('#EXTM3U') || /nosignal|<!doctype|<html/i.test(mediaText)) {
      return { ok: false, latencyMs: Date.now() - startedAt, reason: 'invalid_manifest' };
    }

    if (mediaText.includes('#EXT-X-STREAM-INF')) {
      const varLine = mediaText
        .split(/\r?\n/)
        .map((l) => l.trim())
        .find((l) => l && !l.startsWith('#'));
      if (!varLine) {
        return { ok: false, latencyMs: Date.now() - startedAt, reason: 'empty_master_playlist' };
      }
      const varUrl = new URL(varLine, mediaBase).href;
      await assertSafeProxyUrl(varUrl);
      const varRes = await streamingFetch(varUrl, {
        method: 'GET',
        headers: profile.headers,
        timeoutMs: Math.max(1_500, timeoutMs - (Date.now() - startedAt)),
      });
      if (!varRes.ok) {
        return {
          ok: false,
          latencyMs: Date.now() - startedAt,
          reason: `variant_http_${varRes.status}`,
        };
      }
      mediaText = await varRes.text();
      mediaBase = varRes.url || varUrl;
      if (!mediaText.includes('#EXTM3U')) {
        return { ok: false, latencyMs: Date.now() - startedAt, reason: 'invalid_variant_manifest' };
      }
    }

    const firstSegLine = mediaText
      .split(/\r?\n/)
      .map((l) => l.trim())
      .find((l) => l && !l.startsWith('#'));
    if (!firstSegLine) {
      return { ok: false, latencyMs: Date.now() - startedAt, reason: 'no_segments_in_playlist' };
    }

    const firstSegUrl = new URL(firstSegLine, mediaBase).href;
    await assertSafeProxyUrl(firstSegUrl);
    const segRes = await streamingFetch(firstSegUrl, {
      method: 'GET',
      headers: { ...profile.headers, Range: 'bytes=0-4095' },
      timeoutMs: Math.max(1_500, timeoutMs),
    });
    if (!segRes.ok && segRes.status !== 206 && segRes.status !== 416) {
      return {
        ok: false,
        latencyMs: Date.now() - startedAt,
        reason: `segment_http_${segRes.status}`,
      };
    }

    const segBuf = Buffer.from(await segRes.arrayBuffer());
    const segHead = segBuf.subarray(0, Math.min(64, segBuf.length)).toString('utf8').trimStart();
    if (segBuf.length < 188 || /^(<!doctype|<html\b|\{)/i.test(segHead)) {
      return { ok: false, latencyMs: Date.now() - startedAt, reason: 'invalid_segment_payload' };
    }

    return { ok: true, latencyMs: Math.max(1, Date.now() - startedAt) };
  } catch (err) {
    return {
      ok: false,
      latencyMs: Date.now() - startedAt,
      reason: err instanceof Error ? err.message : 'verify_failed',
    };
  }
}

export async function discoverIptvSources(options?: {
  sources?: ReadonlyArray<IptvSourceDefinition>;
  verifyTopCount?: number;
}): Promise<{
  entries: DiscoveredIptvEntry[];
  sources: SourceHealthState[];
}> {
  const extraSources = await loadExtraIptvSourcesFromDataDir();
  const baseSources = options?.sources || [...CURATED_IPTV_SOURCES, ...extraSources];
  const allEntries: DiscoveredIptvEntry[] = [];
  const nextStats: SourceHealthState[] = [];

  for (const src of baseSources) {
    if (src.format === 'tdtchannels_json') {
      continue;
    }
    try {
      const rawTxt = src.localPath
        ? await fs.readFile(src.localPath, 'utf8')
        : await fetchSourceText(src.url, 8_500);
      const effectiveUdpxy = String(
        src.udpxyBaseUrl || process.env.MOVISTAR_UDPXY_BASE_URL || ''
      )
        .trim()
        .replace(/\/+$/, '');
      const txt = effectiveUdpxy
        ? rawTxt.replace(
            /^(rtp|udp):\/\/@?(\d{1,3}(?:\.\d{1,3}){3}):(\d{1,5})(?:[/?#].*)?(\|.*)?$/gim,
            `${effectiveUdpxy}/${src.multicastMode === 'rtp' ? 'rtp' : 'udp'}/$2:$3$4`
          )
        : rawTxt;
      const parsed = parseExtendedM3uPlaylist(txt, src.id, src.countryFilter).map((entry) =>
        src.isDirectMovistar ? { ...entry, isDirectMovistar: true } : entry
      );
      const guarded = applyShrinkGuardToSourceCache(src.id, parsed);
      const stat: SourceHealthState = {
        id: src.id,
        label: src.label,
        lastUpdatedAt: Date.now(),
        count: guarded.entries.length,
        shrinkGuardTriggered: guarded.shrinkGuardTriggered,
      };
      sourceStatsMap.set(src.id, stat);
      nextStats.push(stat);
      allEntries.push(...guarded.entries);
    } catch (err) {
      const fallbackEntries = sourceCacheMap.get(src.id) || [];
      const stat: SourceHealthState = {
        id: src.id,
        label: src.label,
        lastUpdatedAt: Date.now(),
        count: fallbackEntries.length,
        shrinkGuardTriggered: fallbackEntries.length > 0,
        error: err instanceof Error ? err.message : 'fetch_failed',
      };
      sourceStatsMap.set(src.id, stat);
      nextStats.push(stat);
      allEntries.push(...fallbackEntries);
    }
  }

  const verifyLimit = Math.max(0, Math.min(12, options?.verifyTopCount ?? 4));
  for (let i = 0; i < Math.min(verifyLimit, allEntries.length); i++) {
    const check = await verifyDiscoveredStreamPlayable(allEntries[i], 3_000).catch(() => ({
      ok: false,
      latencyMs: 0,
    }));
    allEntries[i].verifiedUp = check.ok;
    allEntries[i].verifiedLatencyMs = check.latencyMs;
  }

  return { entries: allEntries, sources: nextStats };
}

export function getDiscoveryMetaSnapshot(): SourceHealthState[] {
  return Array.from(sourceStatsMap.values());
}
