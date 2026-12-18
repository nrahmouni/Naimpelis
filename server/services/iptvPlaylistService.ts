import { curlGetText, type TrackRecord } from '../extractors/httpHelpers.ts';
import { logger } from '../utils/logger.ts';
import { isAnyBelixConnected } from './belix/belixXtreamClient.ts';
import {
  discoverIptvSources,
  getDiscoveryMetaSnapshot,
  parseExtendedM3uPlaylist,
  type DiscoveredIptvEntry,
} from './iptvSourceDiscoveryService.ts';
import {
  MOVISTAR_DIRECT_CHANNEL_ALIASES,
  buildDirectMovistarM3uTrack,
  matchMovistarDirectChannelId,
} from './movistarDirectM3uService.ts';

async function fetchSyncTextSafe(url: string, timeoutMs = 7000): Promise<string> {
  try {
    const resp = await fetch(url, {
      headers: { 'User-Agent': 'RiffanTV-IPTV/2.0' },
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (resp.ok) {
      const txt = await resp.text();
      if (txt) return txt;
    }
  } catch {
    // fallback to IPv4 curl on Happy Eyeballs IPv6 timeout
  }
  const fb = await curlGetText(
    url,
    { 'User-Agent': 'RiffanTV-IPTV/2.0' },
    Math.max(4, Math.ceil(timeoutMs / 1000)),
    true,
    true
  ).catch(() => ({ text: '' }));
  return fb.text || '';
}

export interface LiveIptvChannelEntry {
  id: string;
  dial?: number;
  name: string;
  shortMark?: string;
  brandTone?: string;
  network?: string;
  category: string;
  quality?: string;
  description?: string;
  logoUrl?: string;
  channels: TrackRecord[];
  updatedAt?: number;
  isLiveSynced?: boolean;
}

interface TdtChannelsJsonRoot {
  countries?: Array<{
    name?: string;
    ambits?: Array<{
      name?: string;
      channels?: Array<{
        name?: string;
        web?: string;
        logo?: string;
        epg_id?: string;
        options?: Array<{
          format?: string;
          url?: string;
          geo2?: string | null;
          res?: string | null;
          lang?: string | null;
        }>;
      }>;
    }>;
  }>;
}

const SYNC_INTERVAL_MS = 30 * 60 * 1000;

let lastSyncAt = 0;
let syncPromise: Promise<void> | null = null;
let syncedUrlMap = new Map<string, { urls: string[]; logo?: string; web?: string }>();
let syncedDirectMovistarMap = new Map<string, DiscoveredIptvEntry[]>();
let discoveredExtraChannels: LiveIptvChannelEntry[] = [];
const directMovistarChangeListeners = new Set<() => void>();

export function onDirectMovistarChanged(listener: () => void): () => void {
  directMovistarChangeListeners.add(listener);
  return () => {
    directMovistarChangeListeners.delete(listener);
  };
}

function notifyDirectMovistarChanged(): void {
  for (const listener of directMovistarChangeListeners) {
    try {
      listener();
    } catch {
      // keep subscriber notification resilient
    }
  }
}

function normName(val: string): string {
  return String(val || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function isPlayableHlsUrl(url: string, allowMpegTs = false): boolean {
  if (!/^https?:\/\//i.test(url)) return false;
  if (/\[(IP|UA|DEVICE_ID|MAC)\]/i.test(url)) return false;
  if (
    /ztnr\.rtve\.es|interactvty\.pro|c21livecloud\.com|voxel-tv|90\.170\.214\.40|185\.47\.212\.25|45\.134\.141\.161|45\.184\.109\.10|177\.10\.184\.193|38\.75\.136\.137|63\.141\.230\.178|212\.5\.144\.156|stream\.ads\.ottera\.tv|bein-xtra-bein\.amagi\.tv|a3live-lh\.akamaihd\.net|livehlsdai-i\.akamaihd\.net|mdslivehls-i\.akamaihd\.net/i.test(
      url
    )
  ) {
    return false;
  }
  if (/\.mpd(\?|$|#)/i.test(url)) return false;
  if (/youtube\.com|youtu\.be|twitch\.tv|dailymotion\.com|vimeo\.com/i.test(url)) return false;
  if (
    allowMpegTs &&
    /\.ts(\?|$|#)|\/(?:udp|rtp)\/\d{1,3}(?:\.\d{1,3}){3}:\d{1,5}(?:[/?#]|$)/i.test(url)
  ) {
    return true;
  }
  return /\.m3u8(\?|$|#)|\/hls\/|\/manifest/i.test(url);
}

const KNOWN_TDT_ALIASES: Record<string, string[]> = {
  'tdt-la1': ['la 1', 'tve la 1', 'la 1 uhd'],
  'tdt-la2': ['la 2', 'tve la 2'],
  'tdt-24h': ['24h', 'canal 24 horas', '24 horas'],
  'tdt-teledeporte': ['teledeporte', 'tdp'],
  'tdt-clan': ['clan', 'clan tv'],
  'tdt-antena3': ['antena 3', 'antena 3 hd', 'antena3'],
  'tdt-cuatro': ['cuatro'],
  'tdt-telecinco': ['telecinco'],
  'tdt-lasexta': ['lasexta', 'la sexta'],
  'tdt-neox': ['neox'],
  'tdt-nova': ['nova'],
  'tdt-mega': ['mega'],
  'tdt-atreseries': ['atreseries'],
  'tdt-fdf': ['fdf', 'factoria de ficcion'],
  'tdt-energy': ['energy'],
  'tdt-divinity': ['divinity'],
  'tdt-bemad': ['be mad', 'bemad'],
  'tdt-boing': ['boing'],
  'tdt-paramount': ['paramount network', 'paramount', 'squirrel', 'squirrel tv'],
  'tdt-squirrel': ['squirrel', 'squirrel 2', 'squirrel2', 'squirrel tv'],
  'tdt-veo7': ['veo 7', 'veo7'],
  'tdt-bomcine': ['bom cine', 'bom'],
  'tdt-dmax': ['dmax'],
  'tdt-dkiss': ['dkiss'],
  'tdt-ten': ['ten'],
  'tdt-trece': ['trece', '13tv'],
  'tdt-gol': ['gol play', 'gol'],
  'tdt-rmtv': ['real madrid tv', 'rmtv'],
  'tdt-3cat': ['tv3', '3cat', 'tv3cat'],
  'cat-tv3-live': ['tv3', '3cat', 'tv3cat'],
  'cat-324-live': ['324', '3 24', '324cat'],
  'cat-esport3-live': ['esport3', 'esport 3'],
  'cat-sx3-live': ['sx3', 'super3'],
  'tdt-324': ['324', '3 24'],
  'tdt-esport3': ['esport3', 'esport 3'],
  'tdt-sx3': ['sx3', 'super3'],
  'tdt-etb1': ['etb 1', 'etb1'],
  'tdt-etb2': ['etb 2', 'etb2'],
  'tdt-canalsur': ['canal sur', 'canal sur andalucia'],
  'tdt-tvcanaria': ['tv canaria', 'television canaria'],
  'tdt-telemadrid': ['telemadrid'],
  'tdt-tvg': ['tvg', 'tv galicia'],
  'tdt-apunt': ['a punt', 'apunt'],
  ...MOVISTAR_DIRECT_CHANNEL_ALIASES,
};

function registerDirectMovistarEntryIntoMap(
  targetMap: Map<string, DiscoveredIptvEntry[]>,
  entry: DiscoveredIptvEntry
): boolean {
  if (!isPlayableHlsUrl(entry.url, true)) return false;
  const channelId = matchMovistarDirectChannelId(entry.name, entry.group || '');
  if (!channelId) return false;
  const list = targetMap.get(channelId) || [];
  if (list.some((existing) => existing.url === entry.url)) return false;
  const isHevc = /\b(?:hevc|h\.?265|x265|4k|uhd)\b/i.test(`${entry.name} ${entry.url}`);
  const isM3u8 = /\.m3u8(\?|$|#)/i.test(entry.url);
  if (!isHevc && isM3u8) {
    list.unshift(entry);
  } else if (!isHevc) {
    const firstHevcIdx = list.findIndex((e) => /\b(?:hevc|h\.?265|x265|4k|uhd)\b/i.test(`${e.name} ${e.url}`));
    if (firstHevcIdx === -1) list.push(entry);
    else list.splice(firstHevcIdx, 0, entry);
  } else {
    list.push(entry);
  }
  targetMap.set(channelId, list);
  return true;
}

/**
 * Parses and registers a direct Movistar/DAZN M3U playlist in-memory so matching
 * `mplus-*` and `dazn-*` channels immediately prioritize its direct signals.
 */
export function ingestDirectMovistarM3uText(
  m3uText: string,
  sourceId = 'direct-movistar-m3u'
): { matchedChannels: number; matchedEntries: number } {
  const entries = parseExtendedM3uPlaylist(m3uText, sourceId);
  const nextDirect = new Map<string, DiscoveredIptvEntry[]>(syncedDirectMovistarMap);
  let matchedEntries = 0;
  for (const item of entries) {
    if (registerDirectMovistarEntryIntoMap(nextDirect, { ...item, isDirectMovistar: true })) {
      matchedEntries += 1;
    }
  }
  syncedDirectMovistarMap = nextDirect;
  if (matchedEntries > 0) {
    notifyDirectMovistarChanged();
  }
  return {
    matchedChannels: syncedDirectMovistarMap.size,
    matchedEntries,
  };
}

export function getSyncedDirectMovistarChannelIds(): string[] {
  return Array.from(syncedDirectMovistarMap.keys()).sort();
}

export function clearSyncedDirectMovistarForTest(): void {
  syncedDirectMovistarMap = new Map<string, DiscoveredIptvEntry[]>();
}

const CURATED_IPTV_ORG_ADDONS: LiveIptvChannelEntry[] = [
  {
    id: 'tdt-trace-sport-stars',
    dial: 88,
    name: 'Deporte Extremo & Red Bull TV',
    shortMark: 'RBTV',
    brandTone: '#E11D48',
    network: 'Red Bull Media',
    category: 'noticias_deportes',
    quality: '1080p HD',
    description: 'Motor, surf, freestyle, esports y eventos deportivos en directo',
    channels: [
      {
        id: 'redbull-tv-global',
        label: 'Señal Oficial Red Bull TV FHD',
        lang: 'EN',
        quality: '1080p',
        sourceUrl: 'https://rbmn-live.akamaized.net/hls/live/590964/BoRB-AT/master.m3u8',
        resolverType: 'tdt_hls',
      },
    ],
  },
];

export async function refreshLiveIptvRegistry(force = false): Promise<{
  syncedCount: number;
  extraCount: number;
  lastSyncAt: number;
}> {
  if (!force && lastSyncAt > 0 && Date.now() - lastSyncAt < SYNC_INTERVAL_MS) {
    return {
      syncedCount: syncedUrlMap.size,
      extraCount: discoveredExtraChannels.length,
      lastSyncAt,
    };
  }
  if (syncPromise) {
    await syncPromise;
    return {
      syncedCount: syncedUrlMap.size,
      extraCount: discoveredExtraChannels.length,
      lastSyncAt,
    };
  }

  syncPromise = (async () => {
    const nextMap = new Map<string, { urls: string[]; logo?: string; web?: string }>();
    const extras: LiveIptvChannelEntry[] = [];
    const seenExtraNames = new Set<string>();

    const registerUrl = (rawName: string, url: string, logo?: string, web?: string) => {
      const key = normName(rawName);
      if (!key || !isPlayableHlsUrl(url)) return;
      const existing = nextMap.get(key) || { urls: [], logo, web };
      if (!existing.urls.includes(url)) {
        if (/_dvr\.m3u8(\?|$)/i.test(url)) {
          existing.urls.push(url);
        } else {
          // Place standard live non-DVR manifests ahead of _dvr.m3u8 fallbacks
          const firstDvrIdx = existing.urls.findIndex((u) => /_dvr\.m3u8(\?|$)/i.test(u));
          if (firstDvrIdx === -1) existing.urls.push(url);
          else existing.urls.splice(firstDvrIdx, 0, url);
        }
      }
      if (!existing.logo && logo) existing.logo = logo;
      if (!existing.web && web) existing.web = web;
      nextMap.set(key, existing);
    };

    try {
      const tdtText = await fetchSyncTextSafe('https://www.tdtchannels.com/lists/tv.json', 8000);
      if (tdtText) {
        const json = JSON.parse(tdtText) as TdtChannelsJsonRoot;
        const spain = (json.countries || []).find((c) => /spain|espa/i.test(c.name || '')) || json.countries?.[0];
        let extraDial = 90;
        for (const ambit of spain?.ambits || []) {
          const ambitName = String(ambit?.name || '');
          for (const ch of ambit.channels || []) {
            const chName = String(ch?.name || '').trim();
            if (!chName) continue;
            const m3u8Opts = (ch.options || [])
              .filter((o) => {
                if (!o?.url || !isPlayableHlsUrl(o.url) || o.geo2 === 'blocked') return false;
                const resNum = Number(String(o.res || '').replace(/[^\d]/g, '') || 0);
                if (resNum > 0 && resNum < 540) return false;
                return true;
              })
              .sort((a, b) => {
                const aDvr = /_dvr\.m3u8(\?|$)/i.test(String(a?.url || '')) ? 1 : 0;
                const bDvr = /_dvr\.m3u8(\?|$)/i.test(String(b?.url || '')) ? 1 : 0;
                if (aDvr !== bDvr) return aDvr - bDvr;
                const ra = Number(String(a?.res || '').replace(/[^\d]/g, '') || 0);
                const rb = Number(String(b?.res || '').replace(/[^\d]/g, '') || 0);
                return rb - ra;
              });
            if (m3u8Opts.length === 0) continue;
            for (const opt of m3u8Opts) {
              registerUrl(chName, String(opt.url), ch.logo, ch.web);
            }

            // Add selected popular regional / theme Spanish channels not in static defaults
            const nKey = normName(chName);
            const isMatchedAlias = Object.values(KNOWN_TDT_ALIASES).some((list) =>
              list.some((a) => nKey === a || nKey.includes(a))
            );
            const hasOnlyGeoOrDeadExtra = m3u8Opts.every((o) =>
              /rtvelivestream\.rtve\.es\/(?:rtvesec|eventual)\/|energeek/i.test(String(o.url || ''))
            );
            if (!isMatchedAlias && !hasOnlyGeoOrDeadExtra && !seenExtraNames.has(nKey) && extras.length < 28) {
              if (/deporte|cine|noticia|infantil|tv|3cat|telemadrid|galicia|arag|extremadura|asturias|navarra|murcia|castilla/i.test(chName + ' ' + ambitName)) {
                seenExtraNames.add(nKey);
                const slug = nKey.replace(/\s+/g, '-').slice(0, 26);
                extras.push({
                  id: `tdt-live-${slug}`,
                  dial: extraDial++,
                  name: chName,
                  shortMark: chName.replace(/[^A-Za-z0-9]/g, '').slice(0, 4).toUpperCase() || 'TV',
                  brandTone: '#9146FF',
                  network: ambitName || 'TDT España',
                  category: /deporte|sport/i.test(chName + ambitName)
                    ? 'noticias_deportes'
                    : /cine|movie/i.test(chName + ambitName)
                    ? 'cine_series'
                    : 'infantil_autonomicas',
                  quality: 'HD Live',
                  description: `Señal TDT oficial sincronizada · ${ambitName || 'Directo'}`,
                  logoUrl: ch.logo || undefined,
                  isLiveSynced: true,
                  updatedAt: Date.now(),
                  channels: m3u8Opts.slice(0, 2).map((opt, idx) => ({
                    id: `tdt-live-${slug}-${idx}`,
                    label: `Señal TDTChannels ${idx + 1} (${chName})`,
                    lang: 'ES',
                    quality: opt.res ? `${opt.res}p` : '1080p',
                    sourceUrl: String(opt.url),
                    resolverType: 'tdt_hls' as const,
                    referer: ch.web || undefined,
                  })),
                });
              }
            }
          }
        }
      }
    } catch (err) {
      logger.debug({ err }, 'iptv_tdtchannels_sync_skip');
    }

    const nextDirectMovistar = new Map<string, DiscoveredIptvEntry[]>();
    try {
      const discovery = await discoverIptvSources({ verifyTopCount: 4 });
      for (const item of discovery.entries) {
        registerUrl(item.name, item.url, item.logo, item.headers.referer);
        const matchedChannelId = matchMovistarDirectChannelId(item.name, item.group || '');
        if (matchedChannelId && (item.isDirectMovistar || /^(?:mplus|dazn)-/.test(matchedChannelId))) {
          registerDirectMovistarEntryIntoMap(nextDirectMovistar, item);
        }
      }
    } catch (err) {
      logger.debug({ err }, 'iptv_multi_source_discovery_skip');
    }

    if (nextMap.size > 0) {
      syncedUrlMap = nextMap;
    }
    if (nextDirectMovistar.size > 0) {
      syncedDirectMovistarMap = nextDirectMovistar;
      notifyDirectMovistarChanged();
    }
    if (extras.length > 0) {
      discoveredExtraChannels = extras;
    }
    lastSyncAt = Date.now();
  })().finally(() => {
    syncPromise = null;
  });

  await syncPromise;
  return {
    syncedCount: syncedUrlMap.size,
    extraCount: discoveredExtraChannels.length,
    lastSyncAt,
  };
}

function getEnvCustomTdtTracks(channelId: string): TrackRecord[] {
  const custom: TrackRecord[] = [];
  if (channelId === 'tdt-antena3') {
    const a3Backup = String(
      process.env.ANTENA3_BACKUP_M3U8 || process.env.TDT_ANTENA3_BACKUP_URL || ''
    ).trim();
    if (/^https?:\/\//i.test(a3Backup)) {
      custom.push({
        id: 'tdt-antena3-env-backup',
        label: 'Señal Privada HD (España / VPS)',
        lang: 'ES',
        quality: '1080p',
        sourceUrl: a3Backup,
        resolverType: 'tdt_hls',
      });
    }
  }
  for (const rawJson of [
    String(process.env.MOVISTAR_CUSTOM_STREAMS_JSON || '').trim(),
    String(process.env.TDT_CUSTOM_STREAMS_JSON || '').trim(),
  ]) {
    if (!rawJson) continue;
    try {
      const parsed = JSON.parse(rawJson) as Record<string, string | string[]>;
      const val = parsed?.[channelId];
      const list = Array.isArray(val) ? val : typeof val === 'string' ? [val] : [];
      list.forEach((u, idx) => {
        const clean = String(u || '').trim();
        if (/^https?:\/\//i.test(clean) && !custom.some((existing) => existing.sourceUrl === clean)) {
          custom.push({
            id: `${channelId}-env-custom-${custom.length + idx}`,
            label: `Cabecera Privada ${custom.length + 1} (HD)`,
            lang: 'ES',
            quality: '1080p',
            sourceUrl: clean,
            resolverType: 'tdt_hls',
          });
        }
      });
    } catch {
      // ignore malformed custom streams JSON
    }
  }
  return custom;
}

export function applySyncedStreamsToChannels<T extends LiveIptvChannelEntry>(
  baseChannels: T[],
  belixConnectedOverride?: boolean,
  options?: { includeAddons?: boolean }
): T[] {
  const belixConnected =
    typeof belixConnectedOverride === 'boolean'
      ? belixConnectedOverride
      : isAnyBelixConnected();
  const includeAddons = options?.includeAddons !== false;
  const enriched: T[] = baseChannels.map((ch) => {
    const aliasKeys = [normName(ch.name), ...(KNOWN_TDT_ALIASES[ch.id] || [])];
    let match: { urls: string[]; logo?: string; web?: string } | undefined;
    for (const k of aliasKeys) {
      if (k && syncedUrlMap.has(k)) {
        match = syncedUrlMap.get(k);
        break;
      }
    }

    const existingTracks = Array.isArray(ch.channels) ? ch.channels : [];
    const envCustomTracks = getEnvCustomTdtTracks(ch.id);
    const activeExisting = belixConnected
      ? existingTracks
      : existingTracks.filter((tr) => !String(tr.sourceUrl || '').startsWith('/api/belix/stream/'));
    const belixTracks = belixConnected
      ? []
      : existingTracks.filter((tr) => String(tr.sourceUrl || '').startsWith('/api/belix/stream/'));

    const directMovistarEntries = syncedDirectMovistarMap.get(ch.id) || [];
    const directMovistarTracks: TrackRecord[] = [];
    const seenTrackUrls = new Set<string>([
      ...envCustomTracks.map((tr) => tr.sourceUrl),
      ...activeExisting.map((tr) => tr.sourceUrl),
    ]);
    for (const entry of directMovistarEntries.slice(0, 4)) {
      if (seenTrackUrls.has(entry.url)) continue;
      seenTrackUrls.add(entry.url);
      directMovistarTracks.push(
        buildDirectMovistarM3uTrack(ch.id, ch.name, entry, directMovistarTracks.length)
      );
    }

    const syncedTracks: TrackRecord[] = [];
    if (match?.urls.length) {
      match.urls.slice(0, 2).forEach((u, idx) => {
        if (!seenTrackUrls.has(u)) {
          seenTrackUrls.add(u);
          syncedTracks.push({
            id: `${ch.id}-sync-${idx}`,
            label: `Señal Actualizada M3U ${idx + 1} (${ch.name})`,
            lang: 'ES',
            quality: /azotosolutions\.com/i.test(u) ? '576p' : '1080p',
            sourceUrl: u,
            resolverType: 'tdt_hls',
            referer: match?.web,
          });
        }
      });
    }

    const combinedTracks =
      envCustomTracks.length > 0 ||
      directMovistarTracks.length > 0 ||
      activeExisting.length > 0 ||
      syncedTracks.length > 0
        ? [...envCustomTracks, ...directMovistarTracks, ...activeExisting, ...syncedTracks]
        : belixTracks;
    const directLogo = directMovistarEntries.find((e) => e.logo)?.logo;
    return {
      ...ch,
      logoUrl: ch.logoUrl || directLogo || match?.logo,
      channels: combinedTracks.length > 0 ? combinedTracks : existingTracks,
    };
  });

  if (includeAddons) {
    const seenIds = new Set(enriched.map((c) => c.id));
    const seenNames = new Set(enriched.map((c) => normName(c.name)));

    for (const addon of [...CURATED_IPTV_ORG_ADDONS, ...discoveredExtraChannels]) {
      if (seenIds.has(addon.id) || seenNames.has(normName(addon.name))) continue;
      seenIds.add(addon.id);
      seenNames.add(normName(addon.name));
      enriched.push(addon as T);
    }
  }

  return enriched;
}

export function getIptvSyncMeta() {
  return {
    lastSyncAt,
    syncedStreamAliases: syncedUrlMap.size,
    directMovistarM3uChannels: syncedDirectMovistarMap.size,
    extraSyncedChannels: discoveredExtraChannels.length + CURATED_IPTV_ORG_ADDONS.length,
    discoverySources: getDiscoveryMetaSnapshot(),
  };
}
