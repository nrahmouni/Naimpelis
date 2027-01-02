/**
 * @module server/services/belix/belixXtreamClient
 * @description Server-side RAM-only Xtream Codes client & credential-masking HLS proxy for Belix TV.
 * Never persists credentials to disk, never logs them, and never exposes upstream auth URLs to clients.
 */
import { ENV } from '../../config/env.ts';
import {
  getActiveProviderAccounts,
  getBelixProviderConfig,
  maskProviderUsername,
} from '../../config/defaultProviders.ts';
import { LruTtlCache } from '../../utils/lruCache.ts';
import { assertSafeProxyUrl } from '../../utils/ssrfGuard.ts';
import { streamingFetch } from '../../utils/tlsFetch.ts';
import { CHROME_UA, curlGetText } from '../../extractors/httpHelpers.ts';
import { getActiveDvbSessionPath } from '../dvbLiveSessionStore.ts';
import {
  clearBelixOpaqueCaches,
  fetchBelixOpaqueSegment,
  resolveBelixManifestDetailedForSession,
  resolveBelixSubPlaylist,
} from './belixProxyHelpers.ts';
import { acquireHostTrafficSlot, isHostInteractiveActive } from '../hostTrafficController.ts';
import {
  isProviderCircuitOpen,
  recordProviderOutcome,
} from '../providerCircuitBreaker.ts';
import {
  liveBudgetsMs,
  liveServerHardDeadlineGraceMs,
  remainingManifestBudgetMs,
} from '../../../shared/liveManifestTiming.ts';

export interface BelixXtreamCategory {
  id: string;
  name: string;
  count: number;
  stableCount?: number;
}

export interface BelixLiveChannel {
  id: string;
  streamId: string;
  dial: number;
  name: string;
  shortMark: string;
  brandTone: string;
  network: string;
  category: 'belix_live';
  sourceHub: 'belix';
  belixCategoryId: string;
  belixCategoryName: string;
  quality: string;
  logoUrl?: string;
  countryCode?: string;
  description: string;
  epgChannelId?: string;
  probeOk: boolean;
  probeLatencyMs?: number;
  channels: Array<{
    id: string;
    label: string;
    lang: string;
    quality: string;
    sourceUrl: string;
    resolverType: 'direct_hls';
  }>;
}

export interface BelixConnectionStatus {
  connected: boolean;
  serverOrigin: string;
  maskedUsername: string;
  userStatus?: string;
  activeConnections?: string;
  maxConnections?: string;
  expDate?: string;
  serverTimezone?: string;
  totalRawStreams: number;
  stableCount: number;
  probing: boolean;
  lastSyncedAt?: number;
  categories: BelixXtreamCategory[];
  error?: string;
  warning?: string;
}

interface RawCandidate {
  streamId: string;
  name: string;
  categoryId: string;
  categoryName: string;
  logoUrl?: string;
  epgChannelId?: string;
}

interface BelixRamSession {
  origin: string;
  username: string;
  password: string;
  userStatus: string;
  activeConnections: string;
  maxConnections: string;
  expDate?: string;
  serverTimezone?: string;
  categories: BelixXtreamCategory[];
  rawCandidates: RawCandidate[];
  allChannels: BelixLiveChannel[];
  stableChannels: BelixLiveChannel[];
  probing: boolean;
  lastSyncedAt: number;
  lastError?: string;
  warning?: string;
}

const DEFAULT_BELIX_SESSION_KEY = 'default';
const MAX_BELIX_SESSIONS = 32;
const BELIX_SESSION_TTL_MS = 6 * 60 * 60 * 1000;

interface BelixSessionSlot {
  session: BelixRamSession | null;
  probeSeq: number;
  updatedAt: number;
}

const belixSessionSlots = new Map<string, BelixSessionSlot>();

function getOrCreateSlot(sessionKey = DEFAULT_BELIX_SESSION_KEY): BelixSessionSlot {
  const key = String(sessionKey || DEFAULT_BELIX_SESSION_KEY).trim() || DEFAULT_BELIX_SESSION_KEY;
  const now = Date.now();
  for (const [k, slot] of belixSessionSlots.entries()) {
    if (k !== DEFAULT_BELIX_SESSION_KEY && now - slot.updatedAt > BELIX_SESSION_TTL_MS) {
      belixSessionSlots.delete(k);
    }
  }
  let slot = belixSessionSlots.get(key);
  if (!slot) {
    if (belixSessionSlots.size >= MAX_BELIX_SESSIONS) {
      let oldestKey = '';
      let oldestTs = Infinity;
      for (const [k, v] of belixSessionSlots.entries()) {
        if (k !== DEFAULT_BELIX_SESSION_KEY && v.updatedAt < oldestTs) {
          oldestTs = v.updatedAt;
          oldestKey = k;
        }
      }
      if (oldestKey) belixSessionSlots.delete(oldestKey);
    }
    slot = { session: null, probeSeq: 0, updatedAt: now };
    belixSessionSlots.set(key, slot);
  }
  slot.updatedAt = now;
  return slot;
}

function getActiveSession(sessionKey = DEFAULT_BELIX_SESSION_KEY): BelixRamSession | null {
  const key = String(sessionKey || DEFAULT_BELIX_SESSION_KEY).trim() || DEFAULT_BELIX_SESSION_KEY;
  const slot = belixSessionSlots.get(key);
  if (slot?.session) return slot.session;
  if (key !== DEFAULT_BELIX_SESSION_KEY) {
    return belixSessionSlots.get(DEFAULT_BELIX_SESSION_KEY)?.session || null;
  }
  return null;
}

function maskUsername(username: string): string {
  const clean = String(username || '').trim();
  if (!clean) return '';
  if (clean.length <= 4) return '****';
  return `${clean.slice(0, 2)}***${clean.slice(-2)}`;
}

function makeShortMark(name: string): string {
  const ascii = String(name || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^A-Za-z0-9]/g, '')
    .toUpperCase();
  return ascii.slice(0, 4) || 'BLX';
}

function pickBrandTone(categoryName: string, streamName: string): string {
  const text = `${categoryName} ${streamName}`.toLowerCase();
  if (/sport|deport|fut|f1|moto|dazn|movistar|bein|espn|liga|champions/i.test(text)) return '#10B981';
  if (/cine|movie|pelic|series|hbo|netflix|canal/i.test(text)) return '#8B5CF6';
  if (/news|notic|24h|cnn|bbc|rtve/i.test(text)) return '#3B82F6';
  if (/kids|infantil|disney|nick|clan|boing/i.test(text)) return '#F59E0B';
  if (/doc|nat|discov|histo/i.test(text)) return '#0EA5E9';
  return '#06B6D4';
}

function inferStreamLang(categoryName: string, streamName: string): string {
  const text = `${categoryName} ${streamName}`.toLowerCase();
  if (/\b(es|esp|spain|espana|castellano|tdt)\b/i.test(text)) return 'ES';
  if (/\b(lat|latam|mx|ar|co|cl)\b/i.test(text)) return 'LAT';
  if (/\b(uk|us|usa|en|eng)\b/i.test(text)) return 'EN';
  if (/\b(fr|fra|france)\b/i.test(text)) return 'FR';
  if (/\b(ar|arab|bein|mbc|ssc)\b/i.test(text)) return 'AR';
  if (/\b(cat|tv3|324|esport3)\b/i.test(text)) return 'CAT';
  return 'ES';
}

function isDisallowedStreamName(categoryName: string, streamName: string): boolean {
  const text = `${categoryName} ${streamName}`.toLowerCase();
  return /\b(xxx|adult|adults|porn|18\+|for\s*adults|erotic)\b/i.test(text);
}

function sanitizeHttpImageUrl(raw: unknown): string | undefined {
  const val = String(raw || '').trim();
  if (!val || !/^https?:\/\/[a-z0-9]/i.test(val)) return undefined;
  try {
    const u = new URL(val);
    if (u.username || u.password) return undefined;
    return u.toString();
  } catch {
    return undefined;
  }
}

function normalizeServerInput(rawServer: string): string {
  const trimmed = String(rawServer || '').trim().replace(/\/+$/, '');
  if (!trimmed) return '';
  return /^https?:\/\//i.test(trimmed) ? trimmed : `http://${trimmed}`;
}

/** Extracts a stable host key from a URL (credentials stripped) — local to the Belix client. */
function providerHostKey(rawUrl: string): string {
  try {
    const u = new URL(String(rawUrl || ''));
    return u.host.toLowerCase();
  } catch {
    return String(rawUrl || '').slice(0, 120).toLowerCase();
  }
}

async function fetchXtreamJsonWithFallback(
  url: string,
  timeoutMs: number
): Promise<{ ok: boolean; status: number; data: any }> {
  // Mejora 17 (oleada 2): per-host circuit breaker. A portal that failed
  // `failureThreshold` times consecutively is short-circuited for a cooldown
  // window so zaps/playbacks fail fast instead of burning full timeouts.
  // Auth/account-status calls (401/404) never trip the breaker.
  if (isProviderCircuitOpen(url)) {
    return { ok: false, status: 503, data: null };
  }

  const headerVariants: Array<Record<string, string>> = [
    { 'User-Agent': CHROME_UA, Accept: 'application/json, text/plain, */*' },
    { 'User-Agent': 'IPTVSmartersPlayer', Accept: 'application/json, */*' },
  ];

  let lastStatus = 0;
  let sawServerErrorOrNetwork = false;
  const t0 = Date.now();
  for (const headers of headerVariants) {
    try {
      const res = await streamingFetch(url, {
        method: 'GET',
        headers,
        timeoutMs,
      });
      lastStatus = res.status;
      if (res.ok) {
        const text = await res.text();
        try {
          const data = JSON.parse(text);
          recordProviderOutcome(`belix:${providerHostKey(url)}`, true, Date.now() - t0);
          return { ok: true, status: res.status, data };
        } catch {
          // non-JSON body; continue to fallback
        }
      }
      if (res.status === 401 || res.status === 404) {
        // don't spin unnecessarily on auth failure; still let curl try once below for Cloudflare 403/521
        return { ok: false, status: res.status, data: null };
      }
      if (res.status >= 500) sawServerErrorOrNetwork = true;
    } catch {
      sawServerErrorOrNetwork = true;
      // try next header / curl fallback
    }
  }

  try {
    const fb = await curlGetText(
      url,
      { 'User-Agent': 'IPTVSmartersPlayer', Accept: '*/*' },
      Math.max(5, Math.ceil(timeoutMs / 1000)),
      false,
      true
    );
    if (fb.text) {
      try {
        const data = JSON.parse(fb.text);
        recordProviderOutcome(`belix:${providerHostKey(url)}`, true, Date.now() - t0);
        return { ok: true, status: 200, data };
      } catch {
        // invalid JSON
      }
    }
  } catch {
    // ignore curl failure
  }

  if (sawServerErrorOrNetwork) {
    recordProviderOutcome(`belix:${providerHostKey(url)}`, false, Date.now() - t0, 'xtream_json_failed');
  }
  return { ok: false, status: lastStatus || 502, data: null };
}

function parseM3uPlusFallback(m3uText: string): RawCandidate[] {
  const lines = String(m3uText || '').split(/\r?\n/);
  const out: RawCandidate[] = [];
  const seen = new Set<string>();
  const catIdMap = new Map<string, string>();
  let nextCatNum = 1;

  let currentName = '';
  let currentGroup = 'General';
  let currentLogo: string | undefined;
  let currentEpg: string | undefined;

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;
    if (line.startsWith('#EXTINF:')) {
      const groupMatch = line.match(/group-title="([^"]*)"/i);
      const logoMatch = line.match(/tvg-logo="([^"]*)"/i);
      const epgMatch = line.match(/tvg-id="([^"]*)"/i);
      const commaIdx = line.lastIndexOf(',');
      currentName = commaIdx >= 0 ? line.slice(commaIdx + 1).trim() : '';
      currentGroup = (groupMatch?.[1] || 'General').trim() || 'General';
      currentLogo = sanitizeHttpImageUrl(logoMatch?.[1]);
      currentEpg = (epgMatch?.[1] || '').trim() || undefined;
      continue;
    }
    if (line.startsWith('#')) continue;
    // Skip VOD / series paths when falling back for Live TV
    if (/\/(movie|series)\//i.test(line)) continue;

    const idMatch = line.match(/\/([a-zA-Z0-9_-]{1,48})(?:\.(?:ts|m3u8))?(?:\?.*)?$/);
    const streamId = idMatch?.[1] || '';
    if (!streamId || seen.has(streamId)) continue;
    const name = currentName || `Canal ${streamId}`;
    if (isDisallowedStreamName(currentGroup, name)) continue;

    seen.add(streamId);
    let categoryId = catIdMap.get(currentGroup);
    if (!categoryId) {
      categoryId = `m3u-${nextCatNum++}`;
      catIdMap.set(currentGroup, categoryId);
    }
    out.push({
      streamId,
      name,
      categoryId,
      categoryName: currentGroup,
      logoUrl: currentLogo,
      epgChannelId: currentEpg,
    });
    currentName = '';
  }

  return out;
}

async function fetchM3uFallbackStreams(origin: string, username: string, password: string): Promise<RawCandidate[]> {
  const m3uUrl = `${origin}/get.php?username=${encodeURIComponent(
    username
  )}&password=${encodeURIComponent(password)}&type=m3u_plus&output=ts`;

  for (const ua of ['IPTVSmartersPlayer', CHROME_UA]) {
    try {
      const res = await streamingFetch(m3uUrl, {
        method: 'GET',
        headers: { 'User-Agent': ua, Accept: '*/*' },
        timeoutMs: 22000,
      });
      if (res.ok) {
        const text = await res.text();
        if (text.includes('#EXTM3U')) {
          const parsed = parseM3uPlusFallback(text);
          if (parsed.length > 0) return parsed;
        }
      }
    } catch {
      // try curl fallback
    }
  }

  try {
    const fb = await curlGetText(m3uUrl, { 'User-Agent': 'IPTVSmartersPlayer', Accept: '*/*' }, 22, false, true);
    if (fb.text && fb.text.includes('#EXTM3U')) {
      return parseM3uPlusFallback(fb.text);
    }
  } catch {
    // ignore
  }

  return [];
}

async function probeXtreamLiveM3u8(
  session: BelixRamSession,
  streamId: string,
  timeoutMs = 2400
): Promise<{ ok: boolean; latencyMs: number }> {
  const t0 = Date.now();
  const baseStream = `${session.origin}/live/${encodeURIComponent(session.username)}/${encodeURIComponent(
    session.password
  )}/${encodeURIComponent(streamId)}`;
  const targetUrl = `${baseStream}.m3u8`;
  const headers: Record<string, string> = {
    'User-Agent': 'IPTVSmartersPlayer',
    Accept: '*/*',
    Referer: `${session.origin}/`,
  };

  const release = await acquireHostTrafficSlot(targetUrl, {
    priority: 'background',
    jitterMs: 50,
  }).catch(() => null);

  try {
    try {
      const res = await streamingFetch(targetUrl, {
        method: 'GET',
        headers,
        timeoutMs: Math.min(timeoutMs, 1800),
      });
      if (res.ok) {
        const ct = String(res.headers.get('content-type') || '').toLowerCase();
        if (!ct.includes('text/html')) {
          const txt = await res.text();
          if (txt.includes('#EXTM3U') && !/nosignal|<!doctype|<html/i.test(txt)) {
            return { ok: true, latencyMs: Date.now() - t0 };
          }
        }
      }
    } catch {
      // fallback to .ts probe below
    }

    // Fallback probe: check MPEG-TS .ts stream sync byte (0x47) with short Range/abort read
    try {
      const tsRes = await streamingFetch(`${baseStream}.ts`, {
        method: 'GET',
        headers: { ...headers, Range: 'bytes=0-3759' },
        timeoutMs,
      });
      if (tsRes.ok || tsRes.status === 206) {
        const reader = tsRes.body?.getReader?.();
        if (reader) {
          try {
            const { value } = await reader.read();
            await reader.cancel().catch(() => {});
            if (value && value.length >= 188 && value[0] === 0x47) {
              return { ok: true, latencyMs: Date.now() - t0 };
            }
          } catch {
            await reader.cancel().catch(() => {});
          }
        }
        if (String(tsRes.headers.get('content-type') || '').toLowerCase().includes('mp2t')) {
          return { ok: true, latencyMs: Date.now() - t0 };
        }
      }
    } catch {
      // try lightweight curl fallback once
    }

    try {
      const fb = await curlGetText(targetUrl, headers, 3, false, true);
      const ok = Boolean(
        fb.text && fb.text.includes('#EXTM3U') && !/nosignal|<!doctype|<html/i.test(fb.text)
      );
      return { ok, latencyMs: Date.now() - t0 };
    } catch {
      return { ok: false, latencyMs: Date.now() - t0 };
    }
  } finally {
    release?.();
  }
}

function toBelixChannel(
  item: RawCandidate,
  idx: number,
  probeOk: boolean,
  latencyMs?: number
): BelixLiveChannel {
  const lang = inferStreamLang(item.categoryName, item.name);
  return {
    id: `belix-${item.streamId}`,
    streamId: item.streamId,
    dial: 800 + idx,
    name: item.name,
    shortMark: makeShortMark(item.name),
    brandTone: pickBrandTone(item.categoryName, item.name),
    network: item.categoryName || 'Belix TV',
    category: 'belix_live',
    sourceHub: 'belix',
    belixCategoryId: item.categoryId,
    belixCategoryName: item.categoryName,
    quality: probeOk ? 'HD Live' : 'Xtream Live',
    logoUrl: item.logoUrl,
    description: `Belix TV · ${item.categoryName || 'Directo Xtream'}`,
    epgChannelId: item.epgChannelId,
    probeOk,
    probeLatencyMs: latencyMs,
    channels: [
      {
        id: `belix-trk-${item.streamId}`,
        label: `${item.name} · Belix HD`,
        lang,
        quality: 'HD',
        sourceUrl: `/api/belix/stream/${encodeURIComponent(item.streamId)}.m3u8`,
        resolverType: 'direct_hls',
      },
    ],
  };
}

function rebuildCategoryCounts(session: BelixRamSession): void {
  const totalCounts = new Map<string, number>();
  const stableCounts = new Map<string, number>();
  const catNames = new Map<string, string>();

  for (const ch of session.allChannels) {
    totalCounts.set(ch.belixCategoryId, (totalCounts.get(ch.belixCategoryId) || 0) + 1);
    if (!catNames.has(ch.belixCategoryId) && ch.belixCategoryName) {
      catNames.set(ch.belixCategoryId, ch.belixCategoryName);
    }
    if (ch.probeOk) {
      stableCounts.set(ch.belixCategoryId, (stableCounts.get(ch.belixCategoryId) || 0) + 1);
    }
  }

  const existingIds = new Set(session.categories.map((c) => c.id));
  for (const [id, name] of catNames.entries()) {
    if (!existingIds.has(id)) {
      existingIds.add(id);
      session.categories.push({ id, name, count: 0, stableCount: 0 });
    }
  }

  session.categories = session.categories
    .map((cat) => ({
      ...cat,
      count: totalCounts.get(cat.id) || 0,
      stableCount: stableCounts.get(cat.id) || 0,
    }))
    .filter((cat) => cat.count > 0);
}

async function probeCandidatesIntoSession(
  slot: BelixSessionSlot,
  session: BelixRamSession,
  candidates: RawCandidate[],
  seq: number,
  concurrency = 4
): Promise<void> {
  const channelById = new Map(session.allChannels.map((ch) => [ch.streamId, ch]));
  const stableIds = new Set(session.stableChannels.map((c) => c.streamId));
  let cursor = 0;

  const workers = Array.from({ length: Math.min(concurrency, candidates.length) }, async () => {
    while (cursor < candidates.length) {
      if (slot.session !== session || slot.probeSeq !== seq) return;
      if (isHostInteractiveActive(session.origin)) {
        await new Promise((r) => setTimeout(r, 400));
        if (slot.session !== session || slot.probeSeq !== seq) return;
      }
      const item = candidates[cursor++];
      if (!item || stableIds.has(item.streamId)) continue;
      const res = await probeXtreamLiveM3u8(session, item.streamId, 2400);
      if (slot.session !== session || slot.probeSeq !== seq) return;
      if (res.ok) {
        stableIds.add(item.streamId);
        const existing = channelById.get(item.streamId);
        if (existing) {
          existing.probeOk = true;
          existing.probeLatencyMs = res.latencyMs;
          existing.quality = 'HD Live';
          session.stableChannels.push(existing);
        } else {
          const ch = toBelixChannel(item, session.stableChannels.length, true, res.latencyMs);
          channelById.set(item.streamId, ch);
          session.allChannels.push(ch);
          session.stableChannels.push(ch);
        }
      }
    }
  });

  await Promise.all(workers);
  if (slot.session === session && slot.probeSeq === seq) {
    rebuildCategoryCounts(session);
  }
}

export async function connectBelixSession(params: {
  serverUrl: string;
  username: string;
  password: string;
  sessionKey?: string;
}): Promise<BelixConnectionStatus> {
  const sessionKey = params.sessionKey || DEFAULT_BELIX_SESSION_KEY;
  const slot = getOrCreateSlot(sessionKey);
  const normalizedServer = normalizeServerInput(params.serverUrl);
  const username = String(params.username || '').trim();
  const password = String(params.password || '').trim();

  if (!normalizedServer || !username || !password) {
    return {
      connected: false,
      serverOrigin: '',
      maskedUsername: maskUsername(username),
      totalRawStreams: 0,
      stableCount: 0,
      probing: false,
      categories: [],
      error: 'Servidor Xtream, usuario y contraseña requeridos.',
    };
  }

  let parsedServer: URL;
  try {
    parsedServer = await assertSafeProxyUrl(normalizedServer);
  } catch (err) {
    return {
      connected: false,
      serverOrigin: '',
      maskedUsername: maskUsername(username),
      totalRawStreams: 0,
      stableCount: 0,
      probing: false,
      categories: [],
      error: err instanceof Error ? err.message : 'Servidor no permitido.',
    };
  }

  const origin = parsedServer.origin;
  const authUrl = `${origin}/player_api.php?username=${encodeURIComponent(
    username
  )}&password=${encodeURIComponent(password)}`;

  try {
    const authFetch = await fetchXtreamJsonWithFallback(authUrl, 9000);
    if (!authFetch.ok || !authFetch.data) {
      return {
        connected: false,
        serverOrigin: 'Portal Belix (Cifrado)',
        maskedUsername: maskUsername(username),
        totalRawStreams: 0,
        stableCount: 0,
        probing: false,
        categories: [],
        error: `El portal respondió HTTP ${authFetch.status}.`,
      };
    }

    const authJson = authFetch.data as any;
    const userInfo = authJson?.user_info;
    const serverInfo = authJson?.server_info;
    if (!userInfo || Number(userInfo.auth) === 0) {
      return {
        connected: false,
        serverOrigin: 'Portal Belix (Cifrado)',
        maskedUsername: maskUsername(username),
        userStatus: String(userInfo?.status || 'Auth failed'),
        totalRawStreams: 0,
        stableCount: 0,
        probing: false,
        categories: [],
        error: 'Credenciales rechazadas por el servidor Xtream.',
      };
    }

    const statusLower = String(userInfo.status || 'Active').toLowerCase();
    if (statusLower === 'expired' || statusLower === 'disabled' || statusLower === 'banned') {
      return {
        connected: false,
        serverOrigin: 'Portal Belix (Cifrado)',
        maskedUsername: maskUsername(username),
        userStatus: String(userInfo.status),
        totalRawStreams: 0,
        stableCount: 0,
        probing: false,
        categories: [],
        error: `Cuenta Xtream en estado "${String(userInfo.status)}".`,
      };
    }

    const [catFetch, liveFetch] = await Promise.all([
      fetchXtreamJsonWithFallback(`${authUrl}&action=get_live_categories`, 15000),
      fetchXtreamJsonWithFallback(`${authUrl}&action=get_live_streams`, 45000),
    ]);

    const rawCats = catFetch.ok && Array.isArray(catFetch.data) ? catFetch.data : [];
    const rawStreams = liveFetch.ok && Array.isArray(liveFetch.data) ? liveFetch.data : [];

    const catMap = new Map<string, string>();
    const categories: BelixXtreamCategory[] = [];
    for (const c of rawCats) {
      const id = String(c?.category_id || '').trim();
      const name = String(c?.category_name || '').trim();
      if (!id || !name || isDisallowedStreamName(name, '')) continue;
      catMap.set(id, name);
      categories.push({ id, name, count: 0, stableCount: 0 });
    }

    let rawCandidates: RawCandidate[] = [];
    const seenIds = new Set<string>();
    for (const s of rawStreams) {
      const streamId = String(s?.stream_id || '').trim();
      const name = String(s?.name || '').trim();
      if (!streamId || !/^[a-zA-Z0-9_-]{1,48}$/.test(streamId) || seenIds.has(streamId)) continue;
      const categoryId = String(s?.category_id || '0').trim() || '0';
      const categoryName =
        catMap.get(categoryId) || String(s?.category_name || '').trim() || 'General';
      if (!name || isDisallowedStreamName(categoryName, name)) continue;
      seenIds.add(streamId);
      rawCandidates.push({
        streamId,
        name,
        categoryId,
        categoryName,
        logoUrl: sanitizeHttpImageUrl(s?.stream_icon),
        epgChannelId: String(s?.epg_channel_id || '').trim() || undefined,
      });
    }

    // Fallback to M3U Plus (/get.php) if get_live_streams failed or returned empty
    let lastError: string | undefined;
    if (rawCandidates.length === 0) {
      const m3uFallback = await fetchM3uFallbackStreams(origin, username, password);
      if (m3uFallback.length > 0) {
        rawCandidates = m3uFallback;
      } else {
        lastError =
          'El servidor autenticó la cuenta, pero no devolvió canales en get_live_streams ni en get.php (posible límite de conexiones activas o bloqueo del panel).';
      }
    }

    const activeConNum = Number(userInfo.active_cons ?? 0);
    const maxConNum = Number(userInfo.max_connections ?? 1);
    const slotsFull =
      Number.isFinite(activeConNum) &&
      Number.isFinite(maxConNum) &&
      maxConNum > 0 &&
      activeConNum >= maxConNum;

    const warning = slotsFull
      ? `Cuenta al límite de conexiones (${activeConNum}/${maxConNum}). Algunas señales pueden fallar si hay otros dispositivos conectados.`
      : undefined;

    const scoreCandidate = (c: RawCandidate): number => {
      const text = `${c.categoryName} ${c.name}`.toLowerCase();
      if (/\b(es|esp|spain|espa[ñn]a|tdt|movistar|dazn|laliga|la liga|atres|la 1|telecinco|cuatro|lasexta)\b/i.test(text)) {
        return 0;
      }
      if (/\b(deport|sport|f[uú]tbol|futbol|champions|bein|espn|f1|moto)\b/i.test(text)) {
        return 1;
      }
      if (/\b(cine|pel[ií]cul|series|estreno|hbo|netflix)\b/i.test(text)) {
        return 2;
      }
      return 3;
    };
    rawCandidates.sort((a, b) => scoreCandidate(a) - scoreCandidate(b));

    const allChannels = rawCandidates.map((item, idx) => toBelixChannel(item, idx, false));

    const seq = ++slot.probeSeq;
    const nextSession: BelixRamSession = {
      origin,
      username,
      password,
      userStatus: String(userInfo.status || 'Active'),
      activeConnections: String(userInfo.active_cons ?? '0'),
      maxConnections: String(userInfo.max_connections ?? '1'),
      expDate: userInfo.exp_date ? String(userInfo.exp_date) : undefined,
      serverTimezone: serverInfo?.timezone ? String(serverInfo.timezone) : undefined,
      categories,
      rawCandidates,
      allChannels,
      stableChannels: [],
      probing: rawCandidates.length > 0 && !slotsFull,
      lastSyncedAt: Date.now(),
      lastError,
      warning,
    };
    rebuildCategoryCounts(nextSession);
    slot.session = nextSession;
    slot.updatedAt = Date.now();

    if (rawCandidates.length > 0) {
      const initialSliceCount = slotsFull ? Math.min(4, rawCandidates.length) : Math.min(24, rawCandidates.length);
      const probeConcurrency = 2;
      const initialBatch = rawCandidates.slice(0, initialSliceCount);

      nextSession.probing = true;
      const runInitial = probeCandidatesIntoSession(
        slot,
        nextSession,
        initialBatch,
        seq,
        probeConcurrency
      );
      if (rawCandidates.length <= 8) {
        await runInitial.catch(() => undefined);
        if (slot.session === nextSession && slot.probeSeq === seq) {
          nextSession.probing = false;
        }
      } else {
        void runInitial
          .catch(() => undefined)
          .finally(() => {
            if (slot.session === nextSession && slot.probeSeq === seq) {
              nextSession.probing = false;
            }
          });
      }
    }

    return getBelixStatus(sessionKey);
  } catch (err) {
    return {
      connected: false,
      serverOrigin: 'Portal Belix (Cifrado)',
      maskedUsername: maskUsername(username),
      totalRawStreams: 0,
      stableCount: 0,
      probing: false,
      categories: [],
      error: err instanceof Error ? err.message : 'Error conectando al servidor Belix TV.',
    };
  }
}

export function disconnectBelixSession(sessionKey = DEFAULT_BELIX_SESSION_KEY): void {
  const key = String(sessionKey || DEFAULT_BELIX_SESSION_KEY).trim() || DEFAULT_BELIX_SESSION_KEY;
  const slot = belixSessionSlots.get(key);
  if (slot) {
    slot.probeSeq += 1;
    slot.session = null;
    if (key !== DEFAULT_BELIX_SESSION_KEY) {
      belixSessionSlots.delete(key);
    }
  }
  if (key === DEFAULT_BELIX_SESSION_KEY) {
    clearBelixOpaqueCaches();
  }
}

export async function refreshBelixChannels(
  sessionKey = DEFAULT_BELIX_SESSION_KEY
): Promise<BelixConnectionStatus> {
  const sess = getActiveSession(sessionKey);
  if (!sess) return getBelixStatus(sessionKey);
  return connectBelixSession({
    serverUrl: sess.origin,
    username: sess.username,
    password: sess.password,
    sessionKey,
  });
}

export function getBelixStatus(sessionKey = DEFAULT_BELIX_SESSION_KEY): BelixConnectionStatus {
  const sess = getActiveSession(sessionKey);
  if (!sess) {
    return {
      connected: false,
      serverOrigin: '',
      maskedUsername: '',
      totalRawStreams: 0,
      stableCount: 0,
      probing: false,
      categories: [],
    };
  }
  return {
    connected: true,
    serverOrigin: 'Portal Belix (Cifrado)',
    maskedUsername: maskProviderUsername(sess.username),
    userStatus: sess.userStatus,
    activeConnections: sess.activeConnections,
    maxConnections: sess.maxConnections,
    expDate: sess.expDate,
    serverTimezone: sess.serverTimezone,
    totalRawStreams: sess.rawCandidates.length,
    stableCount: sess.stableChannels.length,
    probing: sess.probing,
    lastSyncedAt: sess.lastSyncedAt,
    categories: sess.categories,
    error: sess.lastError,
    warning: sess.warning,
  };
}

export function getBelixLiveChannels(opts?: {
  categoryId?: string;
  query?: string;
  includeAll?: boolean;
  sessionKey?: string;
}): BelixLiveChannel[] {
  const sess = getActiveSession(opts?.sessionKey);
  if (!sess) return [];
  let list = opts?.includeAll
    ? [...sess.allChannels].sort((a, b) => Number(b.probeOk) - Number(a.probeOk))
    : [...sess.stableChannels];
  const catFilter = String(opts?.categoryId || '').trim();
  const q = String(opts?.query || '').trim().toLowerCase();
  if (catFilter && catFilter !== 'all') {
    list = list.filter((ch) => ch.belixCategoryId === catFilter);
  }
  if (q) {
    list = list.filter(
      (ch) =>
        ch.name.toLowerCase().includes(q) ||
        ch.belixCategoryName.toLowerCase().includes(q)
    );
  }
  return list;
}

export function isAnyBelixConnected(sessionKey = DEFAULT_BELIX_SESSION_KEY): boolean {
  if (getActiveSession(sessionKey)) return true;
  if (belixBackupPortals.length > 0) return true;
  if (getFallbackBelixSessionCreds()) return true;
  for (const slot of belixSessionSlots.values()) {
    if (slot.session) return true;
  }
  return false;
}

export function getBestAvailableBelixStatus(sessionKey = DEFAULT_BELIX_SESSION_KEY): BelixConnectionStatus {
  const direct = getBelixStatus(sessionKey);
  if (direct.connected) return direct;
  for (const [k, slot] of belixSessionSlots.entries()) {
    if (slot.session) return getBelixStatus(k);
  }
  return direct;
}

export interface BelixBackupPortalSummary {
  id: string;
  serverOrigin: string;
  maskedUsername: string;
  addedAt: number;
  cachedStreamsCount: number;
}

interface BelixBackupPortalEntry {
  id: string;
  origin: string;
  username: string;
  password: string;
  addedAt: number;
  nameToStreamId: Map<string, string>;
  streamsFetchedAt: number;
}

const belixBackupPortals: BelixBackupPortalEntry[] = [];

function normalizeChannelLookupName(val: string): string {
  return String(val || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\b(f?hd|uhd|4k|1080p|720p|es|esp|vip|backup|raw|hevc)\b/gi, ' ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

export async function addBelixBackupPortal(params: {
  serverUrl: string;
  username: string;
  password: string;
}): Promise<{ ok: boolean; backup?: BelixBackupPortalSummary; error?: string }> {
  const normalizedServer = normalizeServerInput(params.serverUrl);
  const username = String(params.username || '').trim();
  const password = String(params.password || '').trim();
  if (!normalizedServer || !username || !password) {
    return { ok: false, error: 'Servidor Xtream, usuario y contraseña requeridos.' };
  }
  let parsedServer: URL;
  try {
    parsedServer = await assertSafeProxyUrl(normalizedServer);
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Servidor no permitido.' };
  }
  const origin = parsedServer.origin;
  const dup = belixBackupPortals.find(
    (b) => b.origin === origin && b.username === username
  );
  if (dup) {
    dup.password = password;
    return {
      ok: true,
      backup: {
        id: dup.id,
        serverOrigin: 'Portal Respaldo (Cifrado)',
        maskedUsername: maskUsername(dup.username),
        addedAt: dup.addedAt,
        cachedStreamsCount: dup.nameToStreamId.size,
      },
    };
  }
  if (belixBackupPortals.length >= 4) {
    belixBackupPortals.shift();
  }
  const entry: BelixBackupPortalEntry = {
    id: `bk-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    origin,
    username,
    password,
    addedAt: Date.now(),
    nameToStreamId: new Map(),
    streamsFetchedAt: 0,
  };
  belixBackupPortals.push(entry);
  return {
    ok: true,
    backup: {
      id: entry.id,
      serverOrigin: 'Portal Respaldo (Cifrado)',
      maskedUsername: maskUsername(entry.username),
      addedAt: entry.addedAt,
      cachedStreamsCount: 0,
    },
  };
}

export function getBelixBackupPortals(): BelixBackupPortalSummary[] {
  return belixBackupPortals.map((b) => ({
    id: b.id,
    serverOrigin: 'Portal Respaldo (Cifrado)',
    maskedUsername: maskUsername(b.username),
    addedAt: b.addedAt,
    cachedStreamsCount: b.nameToStreamId.size,
  }));
}

export function removeBelixBackupPortal(id: string): boolean {
  const idx = belixBackupPortals.findIndex((b) => b.id === id);
  if (idx === -1) return false;
  belixBackupPortals.splice(idx, 1);
  return true;
}

export function clearBelixBackupPortals(): void {
  belixBackupPortals.length = 0;
}

async function resolveBackupStreamIdByName(
  backup: BelixBackupPortalEntry,
  channelNameHint: string,
  timeoutMs = 2_400
): Promise<string | null> {
  const cleanHint = normalizeChannelLookupName(channelNameHint);
  if (!cleanHint) return null;

  if (Date.now() - backup.streamsFetchedAt > 30 * 60 * 1000 || backup.nameToStreamId.size === 0) {
    backup.streamsFetchedAt = Date.now();
    const apiUrl = `${backup.origin}/player_api.php?username=${encodeURIComponent(
      backup.username
    )}&password=${encodeURIComponent(backup.password)}&action=get_live_streams`;
    const res = await fetchXtreamJsonWithFallback(apiUrl, Math.max(800, timeoutMs)).catch(() => ({
      ok: false,
      status: 0,
      data: null,
    }));
    if (res.ok && Array.isArray(res.data)) {
      backup.nameToStreamId.clear();
      for (const s of res.data) {
        const sid = String(s?.stream_id || '').trim();
        const norm = normalizeChannelLookupName(String(s?.name || ''));
        if (sid && norm && !backup.nameToStreamId.has(norm)) {
          backup.nameToStreamId.set(norm, sid);
        }
      }
    }
  }

  const exact = backup.nameToStreamId.get(cleanHint);
  if (exact) return exact;
  for (const [normName, sid] of backup.nameToStreamId.entries()) {
    if (normName.includes(cleanHint) || cleanHint.includes(normName)) {
      return sid;
    }
  }
  return null;
}

export async function initBelixFromEnv(): Promise<void> {
  const backupRaw = String(process.env.BELIX_XTREAM_BACKUPS || '').trim();
  if (backupRaw) {
    for (const chunk of backupRaw.split(';')) {
      const [srv, usr, pwd] = chunk.split('|').map((v) => v.trim());
      if (srv && usr && pwd) {
        await addBelixBackupPortal({ serverUrl: srv, username: usr, password: pwd }).catch(
          () => undefined
        );
      }
    }
  }

  const envSrv = String(ENV.belixXtreamServer || '').trim();
  const envUsr = String(ENV.belixXtreamUser || '').trim();
  const envPwd = String(ENV.belixXtreamPass || '').trim();
  if (envSrv && envUsr && envPwd) {
    const res = await connectBelixSession({
      serverUrl: envSrv,
      username: envUsr,
      password: envPwd,
      sessionKey: DEFAULT_BELIX_SESSION_KEY,
    }).catch(() => null);
    if (res?.connected) return;
  }

  const belixProvider = getBelixProviderConfig();
  if (!belixProvider || belixProvider.enabled === false) return;
  const activeAccounts = getActiveProviderAccounts(belixProvider);
  for (const account of activeAccounts) {
    const status = await connectBelixSession({
      serverUrl: belixProvider.baseUrl,
      username: account.username,
      password: account.password,
      sessionKey: DEFAULT_BELIX_SESSION_KEY,
    }).catch(() => null);
    if (status?.connected) {
      return;
    }
  }
}

export function getFallbackBelixSessionCreds() {
  const envSrv = normalizeServerInput(ENV.belixXtreamServer || '');
  const envUsr = String(ENV.belixXtreamUser || '').trim();
  const envPwd = String(ENV.belixXtreamPass || '').trim();
  if (envSrv && envUsr && envPwd) {
    try {
      const parsed = new URL(envSrv);
      return { origin: parsed.origin, username: envUsr, password: envPwd };
    } catch {
      // fall through to PG-backed Belix registry
    }
  }

  const belixProvider = getBelixProviderConfig();
  if (!belixProvider || belixProvider.enabled === false) return null;
  const firstActive = getActiveProviderAccounts(belixProvider)[0];
  if (!firstActive) return null;
  try {
    const parsed = new URL(normalizeServerInput(belixProvider.baseUrl));
    return { origin: parsed.origin, username: firstActive.username, password: firstActive.password };
  } catch {
    return null;
  }
}

const BELIX_SIBLING_STREAM_CANDIDATES: Record<string, string[]> = {
  // Antena 3: 743056 (HD AAC) leads, fail over to 743023 (FHD), 743001, 742969, and 531071
  '743056': ['743023', '743001', '742969', '531071'],
  '743023': ['743056', '743001', '742969', '531071'],
  '743001': ['743056', '743023', '742969', '531071'],
  '742969': ['743056', '743023', '531071'],
  '531071': ['743056', '743023'],
  // laSexta: 743002 (FHD AAC), 743035 (FHD), 742989 (SD H.264+AAC)
  '743002': ['743035', '742989'],
  '743035': ['743002', '742989'],
  '742989': ['743002', '743035'],
  // Neox: 743053 (HD), 742985 (SD H.264+AAC), 743020 (FHD)
  '743020': ['742985', '743053'],
  '743053': ['742985', '743020'],
  '742985': ['743053', '743020'],
  // Nova: 742954 (HD H.264+AAC), 742879 (SD H.264+AAC), 742920 (FHD)
  '742920': ['742954', '742879'],
  '742954': ['742879', '742920'],
  '742879': ['742954', '742920'],
  // Mega
  '743032': ['742987'],
  '742987': ['743032'],
  // Atreseries
  '743033': ['742972'],
  '742972': ['743033'],
  // La 1 / La 2 / Cuatro / Telecinco
  '743037': ['742805', '742806', '742991'],
  '743036': ['742990'],
  '743022': ['743055', '742970'],
  '743021': ['743054', '742971'],
  '743054': ['742971', '743021'],
};

const inflightBelixManifestResolves = new Map<string, Promise<string | null>>();
const belixResolvedAliasCache = new LruTtlCache<string, string>(200, 20_000);

export async function resolveBelixManifest(
  streamId: string,
  originPrefix = '',
  sessionKey = DEFAULT_BELIX_SESSION_KEY,
  channelNameHint = '',
  options?: { allowDvbTranscode?: boolean; maxBudgetMs?: number; isBackgroundProbe?: boolean }
): Promise<string | null> {
  const allowDvb = options?.allowDvbTranscode !== false;
  const cleanId = String(streamId || '').replace(/\.m3u8$/i, '').trim();
  const dedupeKey = `${sessionKey}|${originPrefix}|${cleanId}|${allowDvb ? 'dvb' : 'nodvb'}`;
  const existingInflight = inflightBelixManifestResolves.get(dedupeKey);
  if (existingInflight) {
    return existingInflight;
  }

  const totalBudgetMs = Math.max(
    2_000,
    Math.min(
      9_500,
      options?.maxBudgetMs ?? (allowDvb ? liveBudgetsMs.automatic : liveBudgetsMs.probe)
    )
  );
  let hardDeadlineTimer: ReturnType<typeof setTimeout> | null = null;
  const innerTask = resolveBelixManifestInternal(
    cleanId,
    originPrefix,
    sessionKey,
    channelNameHint,
    { ...options, maxBudgetMs: totalBudgetMs }
  );
  const task = Promise.race<string | null>([
    innerTask,
    new Promise<null>((resolve) => {
      hardDeadlineTimer = setTimeout(
        () => resolve(null),
        totalBudgetMs + liveServerHardDeadlineGraceMs
      );
    }),
  ]).finally(() => {
    if (hardDeadlineTimer) {
      clearTimeout(hardDeadlineTimer);
      hardDeadlineTimer = null;
    }
    if (inflightBelixManifestResolves.get(dedupeKey) === task) {
      inflightBelixManifestResolves.delete(dedupeKey);
    }
  });
  inflightBelixManifestResolves.set(dedupeKey, task);
  return task;
}

const belixLiveLookupCooldown = new LruTtlCache<string, number>(64, 15_000);

async function reResolveBelixStreamIdByName(
  creds: { origin: string; username: string; password: string },
  channelNameHint: string,
  excludeStreamId: string,
  timeoutMs = 2_200
): Promise<string | null> {
  const cleanHint = normalizeChannelLookupName(channelNameHint);
  if (!cleanHint) return null;
  const lookupKey = `${creds.origin}|${creds.username}`;
  if (belixLiveLookupCooldown.get(lookupKey)) return null;
  belixLiveLookupCooldown.set(lookupKey, Date.now());

  const apiUrl = `${creds.origin}/player_api.php?username=${encodeURIComponent(
    creds.username
  )}&password=${encodeURIComponent(creds.password)}&action=get_live_streams`;
  const res = await fetchXtreamJsonWithFallback(apiUrl, Math.max(800, timeoutMs)).catch(() => ({
    ok: false,
    status: 0,
    data: null,
  }));
  if (!res.ok || !Array.isArray(res.data)) return null;

  let partialMatchId: string | null = null;
  for (const row of res.data) {
    const sid = String((row as Record<string, unknown>)?.stream_id || '').trim();
    const norm = normalizeChannelLookupName(String((row as Record<string, unknown>)?.name || ''));
    if (!sid || sid === excludeStreamId || !norm) continue;
    if (norm === cleanHint) return sid;
    if (!partialMatchId && (norm.includes(cleanHint) || cleanHint.includes(norm))) {
      partialMatchId = sid;
    }
  }
  return partialMatchId;
}

async function resolveBelixManifestInternal(
  streamId: string,
  originPrefix: string,
  sessionKey: string,
  channelNameHint: string,
  options?: { allowDvbTranscode?: boolean; maxBudgetMs?: number; isBackgroundProbe?: boolean }
): Promise<string | null> {
  const startedAt = Date.now();
  const totalBudgetMs = Math.max(
    2_000,
    Math.min(
      9_500,
      options?.maxBudgetMs ??
        (options?.allowDvbTranscode === false ? liveBudgetsMs.probe : liveBudgetsMs.automatic)
    )
  );
  const resolveDeadline = startedAt + totalBudgetMs;

  let primaryCreds = getActiveSession(sessionKey) || null;
  if (!primaryCreds) {
    for (const slot of belixSessionSlots.values()) {
      if (slot.session) {
        primaryCreds = slot.session;
        break;
      }
    }
  }
  primaryCreds = primaryCreds || (getFallbackBelixSessionCreds() as BelixRamSession | null);

  const knownChannelName =
    channelNameHint ||
    primaryCreds?.allChannels?.find((c) => c.streamId === streamId)?.name ||
    (streamId === '743023' || streamId === '743056' || streamId === '742969' || streamId === '531071'
      ? 'antena 3'
      : streamId === '743021' || streamId === '743054' || streamId === '742971'
      ? 'telecinco'
      : streamId === '743022' || streamId === '743055' || streamId === '742970'
      ? 'cuatro'
      : streamId === '743002' || streamId === '743035' || streamId === '742989'
      ? 'lasexta'
      : streamId === '743020' || streamId === '743053' || streamId === '742985'
      ? 'neox'
      : streamId === '742920' || streamId === '742954' || streamId === '742879'
      ? 'nova'
      : streamId === '743032' || streamId === '742987'
      ? 'mega'
      : streamId === '743033' || streamId === '742972'
      ? 'atreseries'
      : streamId === '742765'
      ? 'liga de campeones'
      : streamId === '729724'
      ? 'dazn laliga'
      : streamId === '743037'
      ? 'la 1'
      : streamId === '743036'
      ? 'la 2'
      : '');

  if (primaryCreds) {
    const cleanId = String(streamId || '').replace(/\.m3u8$/i, '').trim();
    const baseIds = [
      cleanId,
      ...(BELIX_SIBLING_STREAM_CANDIDATES[cleanId] || []),
    ].filter((id, idx, arr) => Boolean(id) && arr.indexOf(id) === idx);

    const aliasKey = `${sessionKey}|${primaryCreds.origin}|${cleanId}`;
    const preferredAlias = belixResolvedAliasCache.get(aliasKey);
    const u = encodeURIComponent(primaryCreds.username);
    const p = encodeURIComponent(primaryCreds.password);
    const warmId = baseIds.find((id) =>
      Boolean(getActiveDvbSessionPath(`${primaryCreds!.origin}/live/${u}/${p}/${encodeURIComponent(id)}.ts`, 'hd'))
    );

    const candidateIds = [
      cleanId,
      ...(preferredAlias && baseIds.includes(preferredAlias) ? [preferredAlias] : []),
      ...(warmId ? [warmId] : []),
      ...baseIds,
    ].filter((id, idx, arr) => Boolean(id) && arr.indexOf(id) === idx);

    let sawFailure = false;
    for (let i = 0; i < candidateIds.length; i++) {
      if (i > 0 && remainingManifestBudgetMs(resolveDeadline, Date.now(), 1_400) <= 0) break;
      if (i > 0 && process.env.NODE_ENV !== 'test' && !process.env.VITEST) {
        await new Promise((r) => setTimeout(r, 120));
      }
      const candidateId = candidateIds[i];
      const reserveForSibling = i === 0 && candidateIds.length > 1;
      const attemptCap =
        i === 0
          ? reserveForSibling
            ? Math.min(3_600, Math.floor(totalBudgetMs * 0.6))
            : Math.min(5_200, totalBudgetMs)
          : 2_800;
      const perAttemptBudget = remainingManifestBudgetMs(resolveDeadline, Date.now(), 1_200, attemptCap);
      if (perAttemptBudget <= 0) break;
      const primaryRes = await resolveBelixManifestDetailedForSession(
        primaryCreds,
        candidateId,
        originPrefix,
        {
          allowDvbTranscode: options?.allowDvbTranscode,
          maxBudgetMs: perAttemptBudget,
          isBackgroundProbe: options?.isBackgroundProbe,
        }
      ).catch(() => ({ manifest: null, status: 0 }));
      if (primaryRes.manifest) {
        if (candidateId !== cleanId) {
          belixResolvedAliasCache.set(aliasKey, candidateId);
        }
        return primaryRes.manifest;
      }
      sawFailure = true;
      if (candidateId === preferredAlias) {
        belixResolvedAliasCache.delete(aliasKey);
      }
    }

    // Re-resolve updated stream_id by channel name from live panel when upstream rejects or shifts IDs
    const lookupBudgetMs = remainingManifestBudgetMs(resolveDeadline - 1_400, Date.now(), 900, 2_200);
    if (sawFailure && knownChannelName && lookupBudgetMs > 0) {
      belixResolvedAliasCache.delete(aliasKey);
      const freshId = await reResolveBelixStreamIdByName(
        primaryCreds,
        knownChannelName,
        cleanId,
        lookupBudgetMs
      ).catch(() => null);
      const retryBudgetMs = remainingManifestBudgetMs(resolveDeadline, Date.now(), 1_200, 3_500);
      if (freshId && !candidateIds.includes(freshId) && retryBudgetMs > 0) {
        const retried = await resolveBelixManifestDetailedForSession(
          primaryCreds,
          freshId,
          originPrefix,
          {
            allowDvbTranscode: options?.allowDvbTranscode,
            maxBudgetMs: retryBudgetMs,
            isBackgroundProbe: options?.isBackgroundProbe,
          }
        ).catch(() => ({ manifest: null, status: 0 }));
        if (retried.manifest) {
          belixResolvedAliasCache.set(aliasKey, freshId);
          return retried.manifest;
        }
      }
    }
  }

  // Multi-Xtream automatic failover rotation across RAM backup portals & secondary active PG accounts
  const belixCfg = getBelixProviderConfig();
  if (belixCfg && belixCfg.enabled !== false) {
    const activeAccounts = getActiveProviderAccounts(belixCfg);
    for (const acc of activeAccounts) {
      if (
        primaryCreds &&
        acc.username === primaryCreds.username &&
        belixCfg.baseUrl.replace(/\/+$/, '') === primaryCreds.origin
      ) {
        continue;
      }
      const altBudgetMs = remainingManifestBudgetMs(resolveDeadline, Date.now(), 1_200, 3_500);
      if (altBudgetMs <= 0) break;
      const altOrigin = belixCfg.baseUrl.replace(/\/+$/, '');
      const altRes = await resolveBelixManifestDetailedForSession(
        { origin: altOrigin, username: acc.username, password: acc.password },
        streamId,
        originPrefix,
        {
          allowDvbTranscode: options?.allowDvbTranscode,
          maxBudgetMs: altBudgetMs,
          isBackgroundProbe: options?.isBackgroundProbe,
        }
      ).catch(() => ({ manifest: null, status: 0 }));
      if (altRes.manifest) return altRes.manifest;
    }
  }

  for (const backup of belixBackupPortals) {
    if (remainingManifestBudgetMs(resolveDeadline, Date.now(), 1_400) <= 0) break;
    let targetStreamId = streamId;
    if (knownChannelName) {
      const nameLookupBudgetMs = remainingManifestBudgetMs(resolveDeadline - 1_200, Date.now(), 800, 2_000);
      if (nameLookupBudgetMs > 0) {
        const matchedId = await resolveBackupStreamIdByName(
          backup,
          knownChannelName,
          nameLookupBudgetMs
        ).catch(() => null);
        if (matchedId) targetStreamId = matchedId;
      }
    }
    const backupBudgetMs = remainingManifestBudgetMs(resolveDeadline, Date.now(), 1_200, 3_500);
    if (backupBudgetMs <= 0) break;
    const backupRes = await resolveBelixManifestDetailedForSession(
      { origin: backup.origin, username: backup.username, password: backup.password },
      targetStreamId,
      originPrefix,
      {
        allowDvbTranscode: options?.allowDvbTranscode,
        maxBudgetMs: backupBudgetMs,
        isBackgroundProbe: options?.isBackgroundProbe,
      }
    ).catch(() => ({ manifest: null, status: 0 }));
    if (backupRes.manifest) return backupRes.manifest;
  }

  const isTestEnv = process.env.NODE_ENV === 'test' || Boolean(process.env.VITEST);
  if (options?.allowDvbTranscode !== false && !isTestEnv && remainingManifestBudgetMs(resolveDeadline, Date.now(), 1_500) > 0) {
    const cleanId = String(streamId || '').replace(/\.m3u8$/i, '').trim();
    const BELIX_CROSS_PROVIDER_FALLBACK: Record<string, Array<{ providerId: string; streamId: string }>> = {
      '531071': [{ providerId: 'shark-pro', streamId: '743023' }, { providerId: 'vod-4k', streamId: '397599' }],
      '743023': [{ providerId: 'shark-pro', streamId: '743023' }, { providerId: 'shark-pro', streamId: '743056' }],
      '743056': [{ providerId: 'shark-pro', streamId: '743056' }, { providerId: 'shark-pro', streamId: '743023' }],
      '742765': [{ providerId: 'vod-4k', streamId: '397489' }, { providerId: 'shark-pro', streamId: '742765' }],
      '729724': [{ providerId: 'vod-4k', streamId: '397519' }, { providerId: 'shark-pro', streamId: '729724' }],
      '743037': [{ providerId: 'vod-4k', streamId: '397609' }, { providerId: 'shark-pro', streamId: '743037' }],
      '743036': [{ providerId: 'vod-4k', streamId: '397608' }, { providerId: 'shark-pro', streamId: '743036' }],
      '743022': [{ providerId: 'vod-4k', streamId: '397603' }, { providerId: 'shark-pro', streamId: '743022' }],
      '743021': [{ providerId: 'vod-4k', streamId: '397601' }, { providerId: 'shark-pro', streamId: '743021' }],
      '743019': [{ providerId: 'vod-4k', streamId: '397594' }, { providerId: 'shark-pro', streamId: '743019' }],
      '743002': [{ providerId: 'vod-4k', streamId: '397599' }, { providerId: 'shark-pro', streamId: '743002' }],
    };
    const crossTargets = BELIX_CROSS_PROVIDER_FALLBACK[cleanId] || [];
    if (crossTargets.length > 0) {
      const { resolveProviderLiveManifest } = await import('../providers/xtreamMultiProviderService.ts');
      for (const target of crossTargets) {
        const fallbackBudgetMs = remainingManifestBudgetMs(resolveDeadline, Date.now(), 1_500, 4_500);
        if (fallbackBudgetMs <= 0) break;
        const fallbackManifest = await resolveProviderLiveManifest(
          target.providerId,
          target.streamId,
          originPrefix,
          {
            allowDvbTranscode: true,
            skipReplacements: true,
            maxBudgetMs: fallbackBudgetMs,
          }
        ).catch(() => null);
        if (fallbackManifest) return fallbackManifest;
      }
    }
  }

  return null;
}

export async function probeBelixTrackHealth(
  streamId: string,
  sessionKey = DEFAULT_BELIX_SESSION_KEY
): Promise<{ ok: boolean; latencyMs: number; reason?: string }> {
  const startedAt = Date.now();
  try {
    const manifest = await Promise.race([
      resolveBelixManifest(streamId, '', sessionKey, '', { allowDvbTranscode: false }),
      new Promise<null>((resolve) => setTimeout(() => resolve(null), 2_800)),
    ]);
    const ok = Boolean(manifest && manifest.includes('#EXTM3U'));
    return {
      ok,
      latencyMs: Date.now() - startedAt,
      reason: ok ? undefined : 'Señal Belix sin manifiesto activo',
    };
  } catch {
    return {
      ok: false,
      latencyMs: Date.now() - startedAt,
      reason: 'Error comprobando señal Belix',
    };
  }
}

export { resolveBelixSubPlaylist, fetchBelixOpaqueSegment };
