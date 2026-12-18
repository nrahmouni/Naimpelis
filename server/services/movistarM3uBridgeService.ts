/**
 * @module server/services/movistarM3uBridgeService
 * @description Online / GitHub M3U bridge service for Movistar Plus+ & DAZN Spain playlists.
 * Normalizes GitHub/Gist URLs to raw endpoints, optionally bridges multicast `rtp://` / `udp://`
 * fiber streams through a configured `udpxy` / `msd_lite` / `rtp2httpd` HTTP relay, enforces SSRF
 * checks, persists bridge definitions atomically in ENV.dataDir, and feeds matched tracks into the
 * direct Movistar registry without touching existing Xtream providers.
 */

import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { ENV } from '../config/env.ts';
import { logger } from '../utils/logger.ts';
import { assertSafeProxyUrl } from '../utils/ssrfGuard.ts';
import { streamingFetch } from '../utils/tlsFetch.ts';
import { parseExtendedM3uPlaylist } from './iptvSourceDiscoveryService.ts';
import { matchMovistarDirectChannelId } from './movistarDirectM3uService.ts';

export type MulticastBridgeMode = 'udp' | 'rtp';

export interface MovistarM3uBridgeConfig {
  id: string;
  label: string;
  sourceUrl: string;
  rawUrl: string;
  udpxyBaseUrl?: string;
  multicastMode: MulticastBridgeMode;
  enabled: boolean;
  autoSync: boolean;
  createdAt: number;
  updatedAt: number;
  lastSyncAt?: number;
  lastError?: string;
  lastEntryCount?: number;
  lastMatchedEntries?: number;
  lastMatchedChannels?: string[];
  lastMulticastCount?: number;
}

export interface MovistarM3uBridgeSyncResult {
  bridge: MovistarM3uBridgeConfig;
  ok: boolean;
  rawText: string;
  rewrittenText: string;
  entryCount: number;
  matchedEntries: number;
  matchedChannels: string[];
  multicastCount: number;
  rewrittenMulticastCount: number;
  error?: string;
}

const BRIDGES_FILENAME = 'movistar-m3u-bridges.json';
const MAX_BRIDGE_BYTES = 16 * 1024 * 1024;
const DEFAULT_FETCH_TIMEOUT_MS = 10_000;

function getBridgesFilePath(): string {
  const dataRoot = path.resolve(ENV.dataDir);
  return path.resolve(dataRoot, BRIDGES_FILENAME);
}

/**
 * Converts standard GitHub / GitHub Gist web URLs into direct raw download URLs
 * so users can paste either a repo blob link or a raw URL into the bridge.
 */
export function normalizeOnlineM3uBridgeUrl(rawInput: string): string {
  const trimmed = String(rawInput || '').trim();
  if (!trimmed) {
    throw new Error('URL de playlist M3U vacía.');
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error('URL de playlist M3U no válida.');
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('Solo se permiten URLs http:// o https://.');
  }
  if (parsed.username || parsed.password) {
    throw new Error('No se permiten credenciales incrustadas en la URL.');
  }

  const host = parsed.hostname.toLowerCase();

  // https://github.com/<owner>/<repo>/blob/<ref>/<path> -> raw.githubusercontent.com
  // https://github.com/<owner>/<repo>/raw/<ref>/<path>  -> raw.githubusercontent.com
  if (host === 'github.com') {
    const parts = parsed.pathname.split('/').filter(Boolean);
    if (parts.length >= 5 && (parts[2] === 'blob' || parts[2] === 'raw')) {
      const owner = parts[0];
      const repo = parts[1];
      const refAndPath = parts.slice(3).join('/');
      return `https://raw.githubusercontent.com/${owner}/${repo}/${refAndPath}`;
    }
  }

  // https://gist.github.com/<user>/<id> -> https://gist.githubusercontent.com/<user>/<id>/raw
  if (host === 'gist.github.com') {
    const parts = parsed.pathname.split('/').filter(Boolean);
    if (parts.length >= 2) {
      const user = parts[0];
      const gistId = parts[1];
      const rest = parts.slice(2);
      if (rest.length === 0) {
        return `https://gist.githubusercontent.com/${user}/${gistId}/raw`;
      }
      if (rest[0] === 'raw') {
        return `https://gist.githubusercontent.com/${user}/${gistId}/${rest.join('/')}`;
      }
    }
  }

  return parsed.href;
}

/**
 * Normalizes and validates an optional `udpxy` / `msd_lite` / `rtp2httpd` base URL.
 * Rejects private/loopback targets unless ALLOW_LOCAL_UDPXY=1 is explicitly enabled
 * for self-hosted LAN routers behind Movistar FTTH.
 */
export async function validateUdpxyBaseUrl(rawUdpxy?: string): Promise<string | undefined> {
  const trimmed = String(rawUdpxy || '').trim().replace(/\/+$/, '');
  if (!trimmed) return undefined;

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error('URL base de udpxy no válida.');
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('udpxyBaseUrl debe empezar por http:// o https://.');
  }
  if (parsed.username || parsed.password) {
    throw new Error('udpxyBaseUrl no puede incluir credenciales.');
  }

  const allowLocalUdpxy = process.env.ALLOW_LOCAL_UDPXY === '1';
  if (!allowLocalUdpxy) {
    await assertSafeProxyUrl(parsed.href);
  }

  return `${parsed.origin}${parsed.pathname}`.replace(/\/+$/, '');
}

const MULTICAST_LINE_RE = /^(rtp|udp):\/\/@?(\d{1,3}(?:\.\d{1,3}){3}):(\d{1,5})(?:[/?#].*)?$/i;

/**
 * Counts and optionally rewrites multicast `rtp://@239.0.x.x:8208` / `udp://@239.0.x.x:8200`
 * entries from Movistar+ FTTH GitHub playlists into HTTP unicast URLs served by `udpxy`.
 */
export function rewriteMulticastM3uForUdpxy(
  m3uText: string,
  udpxyBaseUrl?: string,
  mode: MulticastBridgeMode = 'udp'
): {
  text: string;
  multicastCount: number;
  rewrittenCount: number;
} {
  const cleanBase = String(udpxyBaseUrl || '').trim().replace(/\/+$/, '');
  const targetMode: MulticastBridgeMode = mode === 'rtp' ? 'rtp' : 'udp';
  const lines = String(m3uText || '').split(/\r?\n/);

  let multicastCount = 0;
  let rewrittenCount = 0;

  const nextLines = lines.map((rawLine) => {
    const trimmed = rawLine.trim();
    if (!trimmed || trimmed.startsWith('#')) return rawLine;

    const pipeIdx = trimmed.indexOf('|');
    const urlPart = (pipeIdx >= 0 ? trimmed.slice(0, pipeIdx) : trimmed).trim();
    const pipeSuffix = pipeIdx >= 0 ? trimmed.slice(pipeIdx) : '';
    const match = urlPart.match(MULTICAST_LINE_RE);
    if (!match) return rawLine;

    multicastCount += 1;
    if (!cleanBase) return rawLine;

    const host = match[2];
    const port = Number(match[3]);
    if (!Number.isFinite(port) || port < 1 || port > 65535) return rawLine;

    rewrittenCount += 1;
    return `${cleanBase}/${targetMode}/${host}:${port}${pipeSuffix}`;
  });

  return {
    text: nextLines.join('\n'),
    multicastCount,
    rewrittenCount,
  };
}

function deriveDefaultLabel(rawUrl: string): string {
  try {
    const u = new URL(rawUrl);
    const tail = u.pathname.split('/').filter(Boolean).slice(-2).join('/');
    return tail ? `Bridge ${tail}` : `Bridge ${u.hostname}`;
  } catch {
    return 'Bridge Movistar M3U';
  }
}

function buildBridgeId(rawUrl: string): string {
  const digest = crypto.createHash('sha256').update(rawUrl).digest('hex').slice(0, 12);
  return `m3u-bridge-${digest}`;
}

export async function readMovistarM3uBridgeConfigs(): Promise<MovistarM3uBridgeConfig[]> {
  const filePath = getBridgesFilePath();
  try {
    const raw = await fs.readFile(filePath, 'utf8');
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((item): item is MovistarM3uBridgeConfig => {
      if (!item || typeof item !== 'object') return false;
      const rec = item as Partial<MovistarM3uBridgeConfig>;
      return typeof rec.id === 'string' && typeof rec.rawUrl === 'string' && Boolean(rec.rawUrl);
    });
  } catch {
    return [];
  }
}

async function writeMovistarM3uBridgeConfigs(configs: MovistarM3uBridgeConfig[]): Promise<void> {
  const filePath = getBridgesFilePath();
  await fs.mkdir(path.dirname(filePath), { recursive: true });
  const tmpPath = `${filePath}.${process.pid}.${Date.now()}.tmp`;
  await fs.writeFile(tmpPath, `${JSON.stringify(configs, null, 2)}\n`, 'utf8');
  await fs.rename(tmpPath, filePath);
}

export async function fetchOnlineM3uText(rawUrl: string, timeoutMs = DEFAULT_FETCH_TIMEOUT_MS): Promise<string> {
  await assertSafeProxyUrl(rawUrl);
  const headers: Record<string, string> = {
    'User-Agent': 'RiffanTV-M3U-Bridge/1.0',
    Accept: 'text/plain, application/vnd.apple.mpegurl, audio/x-mpegurl, */*',
  };
  try {
    const u = new URL(rawUrl);
    if (
      ENV.githubToken &&
      (u.hostname === 'api.github.com' ||
        u.hostname === 'raw.githubusercontent.com' ||
        u.hostname === 'gist.githubusercontent.com')
    ) {
      headers['Authorization'] = `Bearer ${ENV.githubToken}`;
    }
  } catch {
    // URL already validated above
  }

  const res = await streamingFetch(rawUrl, {
    method: 'GET',
    headers,
    timeoutMs,
  });
  if (!res.ok) {
    throw new Error(`HTTP ${res.status}`);
  }
  const text = await res.text();
  if (Buffer.byteLength(text, 'utf8') > MAX_BRIDGE_BYTES) {
    throw new Error('La playlist M3U supera el límite máximo permitido (16 MB).');
  }
  if (!text.includes('#EXTM3U') && !text.includes('#EXTINF:')) {
    throw new Error('El contenido descargado no parece una playlist M3U válida.');
  }
  return text;
}

export function summarizeBridgedM3u(
  m3uText: string,
  sourceId: string,
  udpxyBaseUrl?: string,
  multicastMode: MulticastBridgeMode = 'udp'
): {
  rewrittenText: string;
  entryCount: number;
  matchedEntries: number;
  matchedChannels: string[];
  multicastCount: number;
  rewrittenMulticastCount: number;
} {
  const effectiveUdpxy = udpxyBaseUrl || process.env.MOVISTAR_UDPXY_BASE_URL || undefined;
  const rewritten = rewriteMulticastM3uForUdpxy(m3uText, effectiveUdpxy, multicastMode);
  const parsed = parseExtendedM3uPlaylist(rewritten.text, sourceId);
  const matchedChannelSet = new Set<string>();
  let matchedEntries = 0;

  for (const entry of parsed) {
    const chId = matchMovistarDirectChannelId(entry.name, entry.group || '');
    if (chId) {
      matchedEntries += 1;
      matchedChannelSet.add(chId);
    }
  }

  return {
    rewrittenText: rewritten.text,
    entryCount: parsed.length,
    matchedEntries,
    matchedChannels: Array.from(matchedChannelSet).sort(),
    multicastCount: rewritten.multicastCount,
    rewrittenMulticastCount: rewritten.rewrittenCount,
  };
}

export async function addOrUpdateMovistarM3uBridge(input: {
  url: string;
  label?: string;
  udpxyBaseUrl?: string;
  multicastMode?: MulticastBridgeMode;
  autoSync?: boolean;
}): Promise<MovistarM3uBridgeSyncResult> {
  const rawUrl = normalizeOnlineM3uBridgeUrl(input.url);
  await assertSafeProxyUrl(rawUrl);
  const udpxyBaseUrl = await validateUdpxyBaseUrl(input.udpxyBaseUrl);
  const multicastMode: MulticastBridgeMode = input.multicastMode === 'rtp' ? 'rtp' : 'udp';
  const id = buildBridgeId(rawUrl);
  const now = Date.now();

  const rawText = await fetchOnlineM3uText(rawUrl);
  const summary = summarizeBridgedM3u(rawText, id, udpxyBaseUrl, multicastMode);

  const configs = await readMovistarM3uBridgeConfigs();
  const existingIdx = configs.findIndex((c) => c.id === id);
  const prev = existingIdx >= 0 ? configs[existingIdx] : undefined;

  const nextConfig: MovistarM3uBridgeConfig = {
    id,
    label: String(input.label || '').trim() || prev?.label || deriveDefaultLabel(rawUrl),
    sourceUrl: String(input.url).trim(),
    rawUrl,
    ...(udpxyBaseUrl ? { udpxyBaseUrl } : {}),
    multicastMode,
    enabled: true,
    autoSync: input.autoSync !== false,
    createdAt: prev?.createdAt ?? now,
    updatedAt: now,
    lastSyncAt: now,
    lastEntryCount: summary.entryCount,
    lastMatchedEntries: summary.matchedEntries,
    lastMatchedChannels: summary.matchedChannels,
    lastMulticastCount: summary.multicastCount,
  };

  if (existingIdx >= 0) {
    configs[existingIdx] = nextConfig;
  } else {
    configs.push(nextConfig);
  }
  await writeMovistarM3uBridgeConfigs(configs);

  return {
    bridge: nextConfig,
    ok: true,
    rawText,
    rewrittenText: summary.rewrittenText,
    entryCount: summary.entryCount,
    matchedEntries: summary.matchedEntries,
    matchedChannels: summary.matchedChannels,
    multicastCount: summary.multicastCount,
    rewrittenMulticastCount: summary.rewrittenMulticastCount,
  };
}

export async function removeMovistarM3uBridge(id: string): Promise<boolean> {
  const cleanId = String(id || '').trim();
  if (!cleanId) return false;
  const configs = await readMovistarM3uBridgeConfigs();
  const next = configs.filter((c) => c.id !== cleanId);
  if (next.length === configs.length) return false;
  await writeMovistarM3uBridgeConfigs(next);
  return true;
}

export async function syncAllMovistarM3uBridges(): Promise<{
  results: MovistarM3uBridgeSyncResult[];
  bridges: MovistarM3uBridgeConfig[];
}> {
  const configs = await readMovistarM3uBridgeConfigs();
  const results: MovistarM3uBridgeSyncResult[] = [];
  let changed = false;

  for (const cfg of configs) {
    if (!cfg.enabled) continue;
    const now = Date.now();
    try {
      const rawText = await fetchOnlineM3uText(cfg.rawUrl);
      const summary = summarizeBridgedM3u(rawText, cfg.id, cfg.udpxyBaseUrl, cfg.multicastMode);
      cfg.lastSyncAt = now;
      cfg.updatedAt = now;
      cfg.lastError = undefined;
      cfg.lastEntryCount = summary.entryCount;
      cfg.lastMatchedEntries = summary.matchedEntries;
      cfg.lastMatchedChannels = summary.matchedChannels;
      cfg.lastMulticastCount = summary.multicastCount;
      changed = true;
      results.push({
        bridge: { ...cfg },
        ok: true,
        rawText,
        rewrittenText: summary.rewrittenText,
        entryCount: summary.entryCount,
        matchedEntries: summary.matchedEntries,
        matchedChannels: summary.matchedChannels,
        multicastCount: summary.multicastCount,
        rewrittenMulticastCount: summary.rewrittenMulticastCount,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'sync_failed';
      cfg.lastSyncAt = now;
      cfg.updatedAt = now;
      cfg.lastError = message;
      changed = true;
      logger.warn({ id: cfg.id, err: message }, 'movistar_m3u_bridge_sync_failed');
      results.push({
        bridge: { ...cfg },
        ok: false,
        rawText: '',
        rewrittenText: '',
        entryCount: 0,
        matchedEntries: 0,
        matchedChannels: [],
        multicastCount: 0,
        rewrittenMulticastCount: 0,
        error: message,
      });
    }
  }

  if (changed) {
    await writeMovistarM3uBridgeConfigs(configs);
  }
  return { results, bridges: configs };
}
