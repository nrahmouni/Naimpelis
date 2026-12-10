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
  return /\.m3u8(\?|$|#)|\/hls\/|\/manifest|\.ts(\?|$)/i.test(rawUrl);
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

/**
 * Safely resolves EXTRA_IPTV_SOURCES_FILE strictly confined inside ENV.dataDir.
 */
export async function loadExtraIptvSourcesFromDataDir(): Promise<IptvSourceDefinition[]> {
  const rawRelPath = String(process.env.EXTRA_IPTV_SOURCES_FILE || '').trim();
  if (!rawRelPath) return [];

  const dataRoot = path.resolve(ENV.dataDir);
  const resolved = path.resolve(dataRoot, rawRelPath);
  if (resolved !== dataRoot && !resolved.startsWith(dataRoot + path.sep)) {
    logger.warn({ rawRelPath }, 'iptv_extra_sources_path_escape_blocked');
    return [];
  }

  try {
    const raw = await fs.readFile(resolved, 'utf8');
    const trimmed = raw.trim();
    if (!trimmed) return [];

    if (trimmed.startsWith('[')) {
      const parsed = JSON.parse(trimmed) as Array<{ id?: string; label?: string; url?: string }>;
      const out: IptvSourceDefinition[] = [];
      for (const [idx, item] of (Array.isArray(parsed) ? parsed : []).entries()) {
        const u = String(item?.url || '').trim();
        if (!/^https?:\/\//i.test(u)) continue;
        await assertSafeProxyUrl(u).catch(() => null);
        out.push({
          id: String(item?.id || `extra-src-${idx + 1}`),
          label: String(item?.label || `Fuente Extra ${idx + 1}`),
          url: u,
          format: 'm3u',
        });
      }
      return out;
    }

    const lines = trimmed
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter((l) => l && !l.startsWith('#') && /^https?:\/\//i.test(l));
    return lines.map((u, idx) => ({
      id: `extra-src-${idx + 1}`,
      label: `Fuente Extra ${idx + 1}`,
      url: u,
      format: 'm3u' as const,
    }));
  } catch {
    return [];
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
      const txt = await fetchSourceText(src.url, 8_500);
      const parsed = parseExtendedM3uPlaylist(txt, src.id, src.countryFilter);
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
