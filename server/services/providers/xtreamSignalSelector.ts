import type { XtreamAccountCredential } from '../../../src/config/defaultProviders.ts';

export interface AccountRuntimeMeta {
  activeCons?: number;
  maxConnections?: number;
  cooldownUntil?: number;
  lastSuccessAt?: number;
  failCount?: number;
}

export interface RankedAccountEntry {
  account: XtreamAccountCredential;
  index: number;
  freeSlots: number;
  cooling: boolean;
}

export const TS_FIRST_PROVIDER_IDS = new Set<string>([
  'shark-pro',
  'octopus-tv',
  'vod-4k',
  '24tv',
  'adtupac',
  'ultra-vip',
]);

export function chooseLiveStreamProtocol(
  providerId: string,
  learnedProto?: 'm3u8' | 'ts'
): 'm3u8' | 'ts' {
  if (learnedProto === 'm3u8' || learnedProto === 'ts') return learnedProto;
  return TS_FIRST_PROVIDER_IDS.has(String(providerId || '').trim().toLowerCase()) ? 'ts' : 'm3u8';
}

export function buildAccountMetaKey(providerId: string, account: XtreamAccountCredential): string {
  return `${providerId}:${account.username}`;
}

export function rankProviderAccounts(
  providerId: string,
  accounts: XtreamAccountCredential[],
  metaMap: ReadonlyMap<string, AccountRuntimeMeta>,
  preferredIdx = 0,
  now = Date.now()
): RankedAccountEntry[] {
  if (!Array.isArray(accounts) || accounts.length === 0) return [];
  const entries: RankedAccountEntry[] = accounts.map((account, index) => {
    const meta = metaMap.get(buildAccountMetaKey(providerId, account));
    const cooling = Boolean(meta?.cooldownUntil && meta.cooldownUntil > now);
    const maxCons =
      typeof meta?.maxConnections === 'number' && meta.maxConnections > 0 ? meta.maxConnections : 1;
    const activeCons =
      typeof meta?.activeCons === 'number' && meta.activeCons >= 0 ? meta.activeCons : 0;
    const freeSlots = Math.max(0, maxCons - activeCons);
    return { account, index, freeSlots, cooling };
  });

  const nonCooling = entries.filter((e) => !e.cooling);
  const pool = nonCooling.length > 0 ? nonCooling : entries;

  return [...pool].sort((a, b) => {
    if (a.cooling !== b.cooling) return a.cooling ? 1 : -1;
    const aHasFree = a.freeSlots > 0 ? 1 : 0;
    const bHasFree = b.freeSlots > 0 ? 1 : 0;
    if (aHasFree !== bHasFree) return bHasFree - aHasFree;
    if (a.freeSlots !== b.freeSlots) return b.freeSlots - a.freeSlots;
    const aPreferred = a.index === preferredIdx ? 1 : 0;
    const bPreferred = b.index === preferredIdx ? 1 : 0;
    if (aPreferred !== bPreferred) return bPreferred - aPreferred;
    const aMeta = metaMap.get(buildAccountMetaKey(providerId, a.account));
    const bMeta = metaMap.get(buildAccountMetaKey(providerId, b.account));
    return (bMeta?.lastSuccessAt || 0) - (aMeta?.lastSuccessAt || 0) || a.index - b.index;
  });
}

export interface ProbedVodCodec {
  videoCodec: string;
  audioCodec: string;
  compatibleDirect: boolean;
}

export type VodPlaybackStrategy = 'direct_range' | 'ffmpeg_audio_aac' | 'ffmpeg_transcode_h264';

const DIRECT_COMPAT_CONTAINERS = new Set(['mp4', 'm4v', 'webm', 'mov']);
const DIRECT_COMPAT_VIDEO = new Set(['h264', 'avc1', 'vp8', 'vp9', 'av1', '']);
const DIRECT_COMPAT_AUDIO = new Set(['aac', 'mp3', 'mp4a', 'opus', 'vorbis', '']);

export function decideVodPlaybackStrategy(
  ext: string,
  probe: ProbedVodCodec | null
): VodPlaybackStrategy {
  const cleanExt = String(ext || 'mp4').trim().toLowerCase();
  if (cleanExt === 'mkv' || cleanExt === 'avi' || cleanExt === 'ts' || cleanExt === 'flv') {
    const vCodec = String(probe?.videoCodec || '').toLowerCase();
    if (vCodec && !DIRECT_COMPAT_VIDEO.has(vCodec)) {
      return 'ffmpeg_transcode_h264';
    }
    return 'ffmpeg_audio_aac';
  }
  if (!probe) {
    return DIRECT_COMPAT_CONTAINERS.has(cleanExt) ? 'direct_range' : 'ffmpeg_audio_aac';
  }
  const vCodec = String(probe.videoCodec || '').toLowerCase();
  const aCodec = String(probe.audioCodec || '').toLowerCase();
  if (vCodec && !DIRECT_COMPAT_VIDEO.has(vCodec)) {
    return 'ffmpeg_transcode_h264';
  }
  if (aCodec && !DIRECT_COMPAT_AUDIO.has(aCodec)) {
    return 'ffmpeg_audio_aac';
  }
  return DIRECT_COMPAT_CONTAINERS.has(cleanExt) ? 'direct_range' : 'ffmpeg_audio_aac';
}

export function matchPrioritySpanishChannelKey(
  rawName: string,
  rawCategory = ''
): string | null {
  const name = ` ${String(rawName || '').toLowerCase()} `;
  const cat = ` ${String(rawCategory || '').toLowerCase()} `;
  const hay = `${name} ${cat}`;

  // Reject non-Spanish leaks when matching priority ES/sports channels
  if (
    /\b(?:latino|latin|mexico|colombia|argentina|chile|peru|ar|cl|mx|co|us|uk|de|fr|it|pt|pl|ru|tr|gr|nl|ro|hk|tw|brasil|brazil)\s*[|:\-]/i.test(
      rawName
    ) &&
    !/\b(?:es|esp|spain|espana|españa|castellano)\b/i.test(hay)
  ) {
    return null;
  }

  // Atresmedia & Spanish TDT Generalistas
  if (/\bantena\s*3\b(?!.*(?:internacional|int\b))/.test(name)) return 'tdt-antena3';
  if (/\bla\s*sexta\b|\blasexta\b/.test(name)) return 'tdt-lasexta';
  if (/(?:^|\W)(?:la\s*1|tve\s*1|tve1)(?:\W|$)/.test(name)) return 'tdt-la1';
  if (/(?:^|\W)(?:la\s*2|tve\s*2|tve2)(?:\W|$)/.test(name)) return 'tdt-la2';
  if (/\bcuatro\b/.test(name) && /\b(?:es|esp|tdt|spain|españa|espana|hd|fhd)\b/.test(hay)) {
    return 'tdt-cuatro';
  }
  if (/\btelecinco\b|\btele\s*5\b/.test(name)) return 'tdt-telecinco';

  // DAZN España
  if (/\bdazn\s*la\s*liga\b/.test(name)) return 'dazn-laliga';
  if (/\bdazn\s*f1\b/.test(name)) return 'dazn-f1';
  if (/\bdazn\s*1\b(?!\s*de|\s*uk|\s*ca|\s*it|\s*tw)/.test(name)) return 'dazn-1';
  if (/\bdazn\s*2\b(?!\s*de|\s*uk|\s*ca|\s*it|\s*tw)/.test(name)) return 'dazn-2';
  if (/\bdazn\s*3\b(?!\s*de|\s*uk|\s*ca|\s*it|\s*tw)/.test(name)) return 'dazn-3';
  if (/\bdazn\s*4\b(?!\s*de|\s*uk|\s*ca|\s*it|\s*tw)/.test(name)) return 'dazn-4';

  // Movistar+
  if (/\bm\.\s*la\s*liga\b|\bmovistar\s*(?:\+\s*)?la\s*liga\b|\bm\+\s*la\s*liga\b/.test(name)) {
    return 'mplus-laliga';
  }
  if (
    /\bm\.\s*(?:liga\s*de\s*)?campeones\b|\bmovistar\s*(?:\+\s*)?(?:liga\s*de\s*)?campeones\b|\bm\+\s*(?:liga\s*de\s*)?campeones\b/.test(
      name
    )
  ) {
    return 'mplus-champions';
  }
  if (/\bm\.\s*hypermotion\b|\bla\s*liga\s*(?:tv\s*)?hypermotion\b/.test(name)) {
    return 'mplus-hypermotion';
  }
  if (/\b(?:movistar|m\+|m\.)\s*vamos\b|\b#vamos\b/.test(name)) return 'mplus-vamos';
  if (/\b(?:movistar|m\+|m\.)\s*deportes\s*2\b/.test(name)) return 'mplus-deportes2';
  if (/\b(?:movistar|m\+|m\.)\s*deportes\b(?!\s*[2-9])/.test(name)) return 'mplus-deportes';
  if (/\bmovistar\s*plus\+?\b|\bm\+\s*estrenos?\b|\bm\.\s*plus\b/.test(name)) {
    return 'mplus-canal';
  }

  return null;
}

export const PROVIDER_RELIABILITY_SCORE: Record<string, number> = {
  'octopus-tv': 200,
  'shark-pro': 190,
  '24tv': 175,
  'vod-4k': 170,
  adtupac: 150,
  'dana-4k-pro': 125,
  'sult-vo': 115,
  '2m2h': 110,
  '2m2h-alt': 105,
  'active-cdns': 100,
  'ultra-vip': 60,
};

export function getProviderReliabilityScore(providerId: string): number {
  const norm = String(providerId || '').trim().toLowerCase();
  return PROVIDER_RELIABILITY_SCORE[norm] ?? 90;
}

export function scorePriorityLiveTrack(opts: {
  name: string;
  categoryName: string;
  langTag?: string;
  qualityLabel?: string;
  providerScore?: number;
  freeSlots?: number;
  latencyMs?: number;
}): number {
  const hay = `${opts.name} ${opts.categoryName}`.toLowerCase();
  let score = 0;

  // Language weight: Spanish first
  const lang = String(opts.langTag || '').toUpperCase();
  if (lang === 'ES') score += 500;
  else if (lang === 'CAT' || lang === 'VOSE') score += 260;

  // Transport/codec stability weight: fast H.264 / FHD beats raw/hevc/4k on compatibility & startup
  const isHevcOrRaw = /\b(?:hevc|h\.?265|x265|raw)\b/i.test(hay);
  const q = String(opts.qualityLabel || '').toUpperCase();
  if (q.includes('1080') || q.includes('FHD')) score += isHevcOrRaw ? 140 : 290;
  else if (q.includes('720') || q.includes('HD')) score += isHevcOrRaw ? 120 : 250;
  else if (q.includes('4K') || q.includes('UHD')) score += isHevcOrRaw ? 110 : 210;
  else score += 160;

  if ((opts.freeSlots ?? 1) > 0) score += 120;
  score += Math.max(0, Math.min(200, opts.providerScore ?? 100));

  if (typeof opts.latencyMs === 'number' && opts.latencyMs > 0) {
    score -= Math.min(240, Math.floor(opts.latencyMs / 25));
  }
  return score;
}

export function parseVodLanguageAndQuality(
  name: string,
  categoryName = ''
): {
  langCode: 'ES' | 'LAT' | 'VOSE' | 'EN' | 'CAT' | 'HK_TW' | 'MULTI';
  langBadge: string;
  qualityLabel: '4K UHD' | '1080p' | '720p' | 'HD' | 'SD';
} {
  const hay = ` ${name} ${categoryName} `.toLowerCase();
  let langCode: 'ES' | 'LAT' | 'VOSE' | 'EN' | 'CAT' | 'HK_TW' | 'MULTI' = 'ES';
  let langBadge = 'Castellano';

  if (/\b(?:vose|subtitul|sub\s*esp|dual\s*sub)\b/i.test(hay)) {
    langCode = 'VOSE';
    langBadge = 'VOSE';
  } else if (/\b(?:cat|catala|català|tv3)\b/i.test(hay)) {
    langCode = 'CAT';
    langBadge = 'Català';
  } else if (/\b(?:lat|latino|latin|mexico|mex|colombia|argentina)\b/i.test(hay)) {
    langCode = 'LAT';
    langBadge = 'Latino';
  } else if (/\b(?:hk|hong\s*kong|tw|taiwan|taiwán|canton|mandarin)\b/i.test(hay)) {
    langCode = 'HK_TW';
    langBadge = 'HK/TW';
  } else if (/\b(?:eng|english|uk|usa|vo\s*\||\|vo\b)\b/i.test(hay) && !/\b(?:es|esp|castellano|spain)\b/i.test(hay)) {
    langCode = 'EN';
    langBadge = 'English';
  } else if (/\bdual\b/i.test(hay)) {
    langCode = 'ES';
    langBadge = 'Dual ES';
  }

  let qualityLabel: '4K UHD' | '1080p' | '720p' | 'HD' | 'SD' = 'HD';
  if (/\b(?:4k|uhd|2160p?|ultra\s*hd)\b/i.test(hay)) qualityLabel = '4K UHD';
  else if (/\b(?:1080p?|fhd|full\s*hd|bluray|bdrip|remux)\b/i.test(hay)) qualityLabel = '1080p';
  else if (/\b(?:720p?|hd\+)\b/i.test(hay)) qualityLabel = '720p';
  else if (/\b(?:sd|480p?|360p?|cam|ts)\b/i.test(hay)) qualityLabel = 'SD';

  return { langCode, langBadge, qualityLabel };
}
