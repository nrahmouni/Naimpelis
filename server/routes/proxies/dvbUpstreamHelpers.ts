import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { getPreferredUpstreamUa } from '../../extractors/httpHelpers.ts';
import { logger } from '../../utils/logger.ts';
import { LruTtlCache } from '../../utils/lruCache.ts';
import { streamingFetch } from '../../utils/tlsFetch.ts';
import { classifyStreamErrorReason, sanitizeUrlForDiagnosticLog } from './proxyUtils.ts';

export interface RollingDvbSeg {
  seq: number;
  extinf: string;
  absUrl: string;
  proxiedUrl: string;
  ts: number;
}

export const dvbRollingPlaylistMap = new LruTtlCache<string, RollingDvbSeg[]>(45, 90_000);

const dvbHostDownCache = new LruTtlCache<string, { until: number; reason: string }>(64, 45_000);
const dvbHostUpCache = new LruTtlCache<string, boolean>(64, 15_000);

export function isXtreamLiveStreamUrl(rawUrl: string): boolean {
  return /\/live\/[^/]+\/[^/]+\//i.test(String(rawUrl || ''));
}

export function normalizeDvbUpstream(rawUpstreamUrl: string): string {
  return String(rawUpstreamUrl || '')
    .trim()
    .replace(/[?&]profile=(hd|fast|iptv)\b/gi, '');
}

export function getDvbHostKey(rawUrl: string): string {
  try {
    return new URL(rawUrl).host.toLowerCase();
  } catch {
    return rawUrl.slice(0, 80);
  }
}

export function getDvbCooldownKey(rawUrl: string): string {
  try {
    const u = new URL(rawUrl);
    return `${u.host.toLowerCase()}${u.pathname}`;
  } catch {
    return rawUrl.slice(0, 120);
  }
}

export function getXtreamSlotKey(urlStr: string): string {
  const host = getDvbHostKey(urlStr);
  const m = urlStr.match(/\/live\/([^/]+)\//i);
  return m ? `${host}:${m[1].toLowerCase()}` : host;
}

export function buildDvbSessionKey(
  rawUpstreamUrl: string,
  profile: 'hd' | 'fast' | 'iptv' = 'hd'
): string {
  const cleanUpstream = normalizeDvbUpstream(rawUpstreamUrl);
  const hash = crypto
    .createHash('sha1')
    .update(`${cleanUpstream}|${profile}`)
    .digest('hex')
    .slice(0, 14);
  return `dvb_${hash}`;
}

export function isDvbUpstreamCoolingDown(rawUrl: string): boolean {
  const key = getDvbCooldownKey(rawUrl);
  const entry = dvbHostDownCache.get(key);
  if (!entry) return false;
  if (Date.now() < entry.until) return true;
  dvbHostDownCache.delete(key);
  return false;
}

export function markDvbUpstreamDown(rawUrl: string, reason: string, ttlMs = 30_000): void {
  const key = getDvbCooldownKey(rawUrl);
  const effectiveTtl = isXtreamLiveStreamUrl(rawUrl) ? Math.min(ttlMs, 12_000) : Math.min(ttlMs, 30_000);
  dvbHostDownCache.set(key, { until: Date.now() + effectiveTtl, reason });
  dvbHostUpCache.delete(key);
}

export async function probeDvbUpstreamReachable(
  cleanUpstream: string,
  referer: string,
  timeoutMs = 3400
): Promise<boolean> {
  const streamKey = getDvbCooldownKey(cleanUpstream);
  if (isDvbUpstreamCoolingDown(cleanUpstream)) return false;
  if (dvbHostUpCache.get(streamKey)) return true;

  const headers: Record<string, string> = {
    'User-Agent': getPreferredUpstreamUa(cleanUpstream),
    Accept: '*/*',
  };
  if (referer && /^https?:\/\//i.test(referer)) {
    headers['Referer'] = referer;
  }

  const startedAt = Date.now();
  try {
    const resp = await streamingFetch(cleanUpstream, {
      method: 'GET',
      headers,
      timeoutMs,
    });
    try {
      await resp.body?.cancel?.();
    } catch {
      // ignore
    }
    if (resp.ok || resp.status === 206) {
      dvbHostUpCache.set(streamKey, true);
      return true;
    }
    if (
      resp.status === 401 ||
      resp.status === 403 ||
      resp.status === 404 ||
      resp.status === 407 ||
      resp.status === 429 ||
      resp.status >= 500
    ) {
      const target = sanitizeUrlForDiagnosticLog(cleanUpstream);
      const reason = classifyStreamErrorReason(null, resp.status);
      logger.warn(
        {
          host: target.host,
          path: target.path,
          httpStatus: resp.status,
          reason,
          elapsedMs: Date.now() - startedAt,
        },
        'dvb_upstream_probe_failed'
      );
      markDvbUpstreamDown(cleanUpstream, `HTTP ${resp.status}`, 20_000);
      return false;
    }
    return true;
  } catch (err) {
    const target = sanitizeUrlForDiagnosticLog(cleanUpstream);
    const reason = classifyStreamErrorReason(err);
    const msg = err instanceof Error ? err.message : String(err);
    logger.warn(
      {
        host: target.host,
        path: target.path,
        reason,
        elapsedMs: Date.now() - startedAt,
      },
      'dvb_upstream_probe_failed'
    );
    markDvbUpstreamDown(cleanUpstream, msg, reason === 'timeout' ? 18_000 : 25_000);
    return false;
  }
}

export function rewriteLiveDvbPlaylistFromDisk(
  sessionKey: string,
  sessionDir: string,
  publicOrigin = ''
): string | null {
  const playlistPath = path.join(sessionDir, 'index.m3u8');
  if (!fs.existsSync(playlistPath)) return null;
  try {
    const raw = fs.readFileSync(playlistPath, 'utf8');
    if (!raw.includes('#EXTM3U')) return null;
    const prefix = publicOrigin ? publicOrigin.replace(/\/+$/, '') : '';
    return (
      raw
        .split(/\r?\n/)
        .map((line) => {
          const trimmed = line.trim();
          if (!trimmed) return '';
          if (/^seg_\d+\.ts$/i.test(trimmed)) {
            return `${prefix}/api/dvb-live/${sessionKey}/${trimmed}`;
          }
          return trimmed;
        })
        .filter((line) => line.length > 0)
        .join('\n') + '\n'
    );
  } catch {
    return null;
  }
}
