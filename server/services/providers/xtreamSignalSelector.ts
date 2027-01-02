import type { XtreamAccountCredential } from '../../config/defaultProviders.ts';
import {
  getLearnedEntityPenalty,
  inferLiveContextBucket,
  isLearnedEntityInCooldown,
  recordSignalOutcome,
} from '../signalLearningEngine.ts';
import { matchMovistarDirectChannelId } from '../movistarDirectM3uService.ts';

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

export const TS_FIRST_PROVIDER_IDS = new Set<string>();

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
  const activeAccounts = accounts.filter((acc) => acc.active !== false);
  const effectiveAccounts = activeAccounts.length > 0 ? activeAccounts : [];
  if (effectiveAccounts.length === 0) return [];
  const contextBucket = inferLiveContextBucket(now);
  const entries: RankedAccountEntry[] = effectiveAccounts.map((account, index) => {
    const accountKey = buildAccountMetaKey(providerId, account);
    const meta = metaMap.get(accountKey);
    const learnedCooling = isLearnedEntityInCooldown('live', 'live_account', accountKey, contextBucket, now);
    const cooling = Boolean((meta?.cooldownUntil && meta.cooldownUntil > now) || learnedCooling);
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
    const aKey = buildAccountMetaKey(providerId, a.account);
    const bKey = buildAccountMetaKey(providerId, b.account);
    const aMeta = metaMap.get(aKey);
    const bMeta = metaMap.get(bKey);
    const aFails = aMeta?.failCount || 0;
    const bFails = bMeta?.failCount || 0;
    if (aFails !== bFails) return aFails - bFails;
    const aHasFree = a.freeSlots > 0 ? 1 : 0;
    const bHasFree = b.freeSlots > 0 ? 1 : 0;
    if (aHasFree !== bHasFree) return bHasFree - aHasFree;
    if (a.freeSlots !== b.freeSlots) return b.freeSlots - a.freeSlots;
    const aLearnedPen = getLearnedEntityPenalty('live', 'live_account', aKey, contextBucket, now);
    const bLearnedPen = getLearnedEntityPenalty('live', 'live_account', bKey, contextBucket, now);
    if (aLearnedPen !== bLearnedPen) return aLearnedPen - bLearnedPen;
    const aPreferred = a.index === preferredIdx ? 1 : 0;
    const bPreferred = b.index === preferredIdx ? 1 : 0;
    if (aPreferred !== bPreferred) return bPreferred - aPreferred;
    return (bMeta?.lastSuccessAt || 0) - (aMeta?.lastSuccessAt || 0) || a.index - b.index;
  });
}

export interface ProbedVodCodec {
  videoCodec: string;
  audioCodec: string;
  compatibleDirect: boolean;
  pixFmt?: string;
  profile?: string;
  formatName?: string;
}

export type VodPlaybackStrategy = 'direct_range' | 'ffmpeg_audio_aac' | 'ffmpeg_transcode_h264';

const DIRECT_COMPAT_CONTAINERS = new Set(['mp4', 'm4v', 'webm', 'mov']);
const DIRECT_COMPAT_VIDEO = new Set(['h264', 'avc1', 'vp8', 'vp9', 'av1', '']);
const DIRECT_COMPAT_AUDIO = new Set(['aac', 'mp3', 'mp4a', 'opus', 'vorbis', '']);
const INCOMPAT_PIX_FMT_RE = /(?:10le|10be|12le|12be|p010|p016|yuv422|yuv444|gbrp|rgb)/i;
const INCOMPAT_PROFILE_RE = /(?:high\s*10|main\s*10|high\s*4:?2:?2|high\s*4:?4:?4|rext)/i;

export function isBrowserCompatibleDirectContainer(formatName?: string): boolean {
  const fmt = String(formatName || '').trim().toLowerCase();
  return Boolean(fmt && /\b(?:mp4|mov|m4a)\b/.test(fmt) && !/\bmatroska\b/.test(fmt));
}

export function isBrowserCompatibleVideoStream(
  videoCodec?: string,
  pixFmt?: string,
  profile?: string
): boolean {
  const vCodec = String(videoCodec || '').trim().toLowerCase();
  if (vCodec && !DIRECT_COMPAT_VIDEO.has(vCodec)) return false;
  const pf = String(pixFmt || '').trim();
  if (pf && INCOMPAT_PIX_FMT_RE.test(pf)) return false;
  const pr = String(profile || '').trim();
  if (pr && INCOMPAT_PROFILE_RE.test(pr)) return false;
  return true;
}

export function decideVodPlaybackStrategy(
  ext: string,
  probe: ProbedVodCodec | null
): VodPlaybackStrategy {
  const cleanExt = String(ext || 'mp4').trim().toLowerCase();
  if (cleanExt === 'mkv' || cleanExt === 'avi' || cleanExt === 'ts' || cleanExt === 'flv') {
    if (probe && !isBrowserCompatibleVideoStream(probe.videoCodec, probe.pixFmt, probe.profile)) {
      return 'ffmpeg_transcode_h264';
    }
    if (probe && isBrowserCompatibleDirectContainer(probe.formatName)) {
      const aCodec = String(probe.audioCodec || '').toLowerCase();
      if (!aCodec || DIRECT_COMPAT_AUDIO.has(aCodec)) {
        return 'direct_range';
      }
    }
    return 'ffmpeg_audio_aac';
  }
  if (!probe) {
    return DIRECT_COMPAT_CONTAINERS.has(cleanExt) ? 'direct_range' : 'ffmpeg_audio_aac';
  }
  const aCodec = String(probe.audioCodec || '').toLowerCase();
  if (!isBrowserCompatibleVideoStream(probe.videoCodec, probe.pixFmt, probe.profile)) {
    return 'ffmpeg_transcode_h264';
  }
  if (aCodec && !DIRECT_COMPAT_AUDIO.has(aCodec)) {
    return 'ffmpeg_audio_aac';
  }
  return DIRECT_COMPAT_CONTAINERS.has(cleanExt) ? 'direct_range' : 'ffmpeg_audio_aac';
}

export function isNonZeroByteRangeRequest(rangeHeader: string): boolean {
  const m = String(rangeHeader || '').trim().match(/^bytes=(\d+)-/i);
  if (!m) return false;
  const start = Number(m[1]);
  return Number.isFinite(start) && start > 0;
}

export function normalizeVodRangeHeaders(params: {
  upstreamStatus: number;
  requestRangeHeader: string;
  upstreamAcceptRanges: string | null;
  upstreamContentRange: string | null;
  upstreamContentLength: string | null;
}): { acceptRanges: string; contentRange: string | null } {
  const rawAr = String(params.upstreamAcceptRanges || '').trim();
  const acceptRanges = rawAr.toLowerCase() === 'none' ? 'none' : 'bytes';
  if (params.upstreamContentRange) {
    return { acceptRanges, contentRange: params.upstreamContentRange };
  }
  if (params.upstreamStatus !== 206) {
    return { acceptRanges, contentRange: null };
  }
  // Some Xtream panels (e.g. Shark Pro) return `206 Partial Content` with
  // `Accept-Ranges: 0-5384729343` and omit `Content-Range`, which breaks ffprobe & browsers.
  const arRangeMatch = rawAr.match(/^(\d+)-(\d+)$/);
  const totalFromAr = arRangeMatch ? Number(arRangeMatch[2]) + 1 : 0;
  const reqMatch = String(params.requestRangeHeader || '').trim().match(/^bytes=(\d+)-(\d*)/i);
  const start = reqMatch ? Number(reqMatch[1]) : 0;
  const cl = Number(params.upstreamContentLength || 0);
  const reqEnd = reqMatch && reqMatch[2] ? Number(reqMatch[2]) : NaN;
  const end = Number.isFinite(reqEnd)
    ? reqEnd
    : cl > 0
      ? start + cl - 1
      : totalFromAr > 0
        ? totalFromAr - 1
        : NaN;
  const total = totalFromAr > 0 ? totalFromAr : Number.isFinite(end) ? end + 1 : 0;
  if (Number.isFinite(start) && Number.isFinite(end) && end >= start && total > end) {
    return { acceptRanges, contentRange: `bytes ${start}-${end}/${total}` };
  }
  return { acceptRanges, contentRange: null };
}

const FOREIGN_CHANNEL_PREFIX_RE =
  /(?:^|[\s|\[])(?:latino|latin|mexico|colombia|argentina|argentine|chile|peru|venezuela|brasil|brazil|caribbean|suisse|swiss|sunrise|austria|bulgaria|czech|slovak|romania|poland|greece|russia|turkey|germany|deutsch|italiano|france|canada|united\s*states|montenegro|bosnia|ar|arg|at|au|be|bg|bih|br|ca|car|ch|cl|cn|co|cz|de|dk|dz|ec|eg|en|fi|fr|gb|gr|hk|hr|hu|id|ie|in|ir|it|lt|lv|ee|ma|me|mne|mx|my|nl|no|nz|pe|pk|pl|pt|ro|rs|ru|rus|sa|se|sg|sh|sk|sp|sw|swe|th|tr|tw|ua|uk|us|usa|uy|ve)\s*[|:\-\]]/i;

const FOREIGN_CATEGORY_RE =
  /\b(?:latino|latin|argentin|brazil|brasil|caribbean|suisse|swiss|sunrise|austria|bulgaria|czech|slovak|romania|poland|greece|russia|turkey|germany|deutsch|italiano|360net|canada|united\s*states|go3\s*sport|seria\s*a|serie\s*a|molotov)\b/i;

const FOREIGN_BROADCAST_BRAND_RE =
  /\b(?:internacional|int\b|latam|miami|nbc|cnn|rsi|kino\s*nova|nova\s*news|nova\s*sport|mega\s*pix|el\s*trece|antena\s*motor|antena\s*stars|antena\s*3\s*(?:cnn|ro\b|romania|romanian|news)|tele\s*5\s*\([di]\))\b|\.ro\b/i;

const SPANISH_ORIGIN_NAME_PREFIX_RE =
  /(?:^|\|\s*4k\s*\|\s*|\s)(?:es|esp|p-es|es-z|es\s+ti)\s*[|:\-]/i;

const SPANISH_ORIGIN_CATEGORY_RE =
  /\b(?:espana|españa|spain|tdt|castellano|tivify|zapi|movistar)\b|أسبانيا|espagne|^\s*(?:\|\s*)?es\s*[|:]/i;

export function matchPrioritySpanishChannelKey(
  rawName: string,
  rawCategory = ''
): string | null {
  const rawNameStr = String(rawName || '');
  const rawCatStr = String(rawCategory || '');
  const name = ` ${rawNameStr.toLowerCase()} `;
  const cat = ` ${rawCatStr.toLowerCase()} `;
  const hay = `${name} ${cat}`;

  // 1. Reject explicit foreign channel brands/prefixes/categories immediately
  if (/\b1001\b/i.test(name) || /\b1001\b/i.test(rawNameStr) || /\b1001\b/i.test(rawCatStr)) {
    return null;
  }
  if (FOREIGN_BROADCAST_BRAND_RE.test(hay)) {
    return null;
  }
  if (FOREIGN_CHANNEL_PREFIX_RE.test(rawNameStr) && !SPANISH_ORIGIN_NAME_PREFIX_RE.test(rawNameStr)) {
    return null;
  }
  if (
    FOREIGN_CATEGORY_RE.test(rawCatStr) &&
    !SPANISH_ORIGIN_NAME_PREFIX_RE.test(rawNameStr) &&
    !SPANISH_ORIGIN_CATEGORY_RE.test(rawCatStr)
  ) {
    return null;
  }

  // 2. Require positive Spanish origin marker (category OR ES/ESP/P-ES/ES-Z item prefix OR native Spanish broadcaster name)
  const hasSpanishOrigin =
    SPANISH_ORIGIN_NAME_PREFIX_RE.test(rawNameStr) ||
    SPANISH_ORIGIN_CATEGORY_RE.test(rawCatStr) ||
    /\b(?:castellano|españa|espana|spain|rtve|atresmedia|mediaset|telecinco|atreseries|factoria\s*de\s*ficcion|canal\s*sur|telemadrid|atresplayer)\b/i.test(
      hay
    );
  if (!hasSpanishOrigin) {
    return null;
  }

  // Reject zero-padded temporary PPV event placeholders (e.g. "ES| DAZN 01" .. "ES| DAZN 25")
  if (/\bdazn\s+0[1-9]\b|\bdazn\s+[1-9][0-9]\b/i.test(name)) {
    return null;
  }

  // Atresmedia & Spanish TDT Generalistas
  if (
    /\bantena\s*3\b(?!.*(?:internacional|int\b|motor|cnn|romania|romanian|\bro\b|stars|news))|\ba3\b(?!\s*series)/.test(
      name
    )
  ) {
    return 'tdt-antena3';
  }
  if (/\bla\s*sexta\b|\blasexta\b/.test(name)) return 'tdt-lasexta';
  if (/(?:^|\W)(?:la\s*1|la1|tve\s*1|tve1)(?:\W|$)/.test(name)) return 'tdt-la1';
  if (/(?:^|\W)(?:la\s*2|la2|tve\s*2|tve2)(?:\W|$)/.test(name)) return 'tdt-la2';
  if (/\bcuatro\b/.test(name)) return 'tdt-cuatro';
  if (/\btelecinco\b|\bt5\b|\btele\s*5\b/.test(name)) return 'tdt-telecinco';

  // Temáticas TDT
  if (/\bneox\b/.test(name)) return 'tdt-neox';
  if (/\bnova\b/.test(name)) return 'tdt-nova';
  if (/\bmega\b/.test(name)) return 'tdt-mega';
  if (/\batreseries\b|\ba3series\b|\batres\s*series\b/.test(name)) return 'tdt-atreseries';
  if (/\bfdf\b|\bfactoria\s*de\s*ficcion\b/.test(name)) return 'tdt-fdf';
  if (/\benergy\b/.test(name)) return 'tdt-energy';
  if (/\bdivinity\b/.test(name)) return 'tdt-divinity';
  if (/\bboing\b/.test(name)) return 'tdt-boing';
  if (/\bbe\s*mad\b|\bbemad\b/.test(name)) return 'tdt-bemad';
  if (/\btrece(?:\s*tv)?\b|\b13\s*tv\b|\b13tv\b/.test(name)) return 'tdt-trece';
  if (/\bdmax\b|\bdiscovery\s*max\b/.test(name)) return 'tdt-dmax';
  if (/\bdkiss\b/.test(name)) return 'tdt-dkiss';
  if (/\bgol\s*(?:play|tv)?\b|\bgolplay\b/.test(name)) return 'tdt-gol';
  if (/\bparamount\b/.test(name)) return 'tdt-paramount';
  if (/\bten\b/.test(name)) return 'tdt-ten';
  if (/\breal\s*madrid\s*tv\b|\brmtv\b/.test(name)) return 'tdt-rmtv';
  if (/\bteledeporte\b|\btdeporte\b|\btdp\b/.test(name)) return 'tdt-teledeporte';
  if (/\b24\s*horas\b|\b24h\b|\bcanal\s*24h\b/.test(name)) return 'tdt-24h';
  if (/\bclan\b/.test(name)) return 'tdt-clan';
  if (/\bbom\s*cine\b|\bbomcine\b/.test(name)) return 'tdt-bomcine';

  // Autonómicas
  if (/\bcanal\s*sur\b|\bcanalsur\b/.test(name)) return 'tdt-canalsur';
  if (/\btv3\b|\b3cat\b|\btv3\s*cat\b/.test(name)) return 'tdt-3cat';
  if (/\betb\s*1\b|\betb1\b/.test(name)) return 'tdt-etb1';
  if (/\betb\s*2\b|\betb2\b/.test(name)) return 'tdt-etb2';
  if (/\btv\s*canaria\b|\btelevision\s*canaria\b/.test(name)) return 'tdt-tvcanaria';
  if (/\btvg\b|\btelevision\s*de\s*galicia\b|\btv\s*galicia\b/.test(name)) return 'tdt-tvg';

  // Never map beIN Sports feeds into linear Movistar+ / DAZN 24/7 channels
  // (beIN Sports stays fully available in its own channels and as verified live match alternatives)
  if (!/\bbein\b/i.test(name)) {
    const movistarOrDazn = matchMovistarDirectChannelId(rawNameStr, rawCatStr);
    if (movistarOrDazn) return movistarOrDazn;
  }

  return null;
}

export const PROVIDER_RELIABILITY_SCORE: Record<string, number> = {
  belix: 202,
  'vod-4k': 200,
  '24tv': 198,
  'shark-pro': 195,
  'octopus-tv': 185,
  'dana-4k-pro': 170,
  '2m2h': 165,
  'active-cdns': 160,
};

export function getProviderReliabilityScore(providerId: string): number {
  const norm = String(providerId || '').trim().toLowerCase();
  const base = PROVIDER_RELIABILITY_SCORE[norm] ?? 90;
  if (!norm) return base;
  const penalty = getLearnedEntityPenalty('live', 'live_provider', norm, inferLiveContextBucket());
  const adjustment = Math.min(120, Math.round(penalty * 0.2));
  return Math.max(10, base - adjustment);
}

export function recordXtreamSignalOutcome(opts: {
  providerId: string;
  username?: string;
  ok: boolean;
  latencyMs?: number;
  httpStatus?: number;
  failureReason?: string;
  source?: 'runtime' | 'audit';
}): void {
  const prov = String(opts.providerId || '').trim().toLowerCase();
  if (!prov) return;
  const reason = String(opts.failureReason || '').toLowerCase();
  const isViewerBusy = reason.includes('viewer_active');
  const contextBucket = inferLiveContextBucket();
  const errorClass = opts.ok
    ? 'none'
    : isViewerBusy
      ? 'viewer_active_slot_busy'
      : undefined;

  recordSignalOutcome({
    domain: 'live',
    entityType: 'live_provider',
    entityKey: prov,
    ok: opts.ok,
    latencyMs: opts.latencyMs,
    httpStatus: opts.httpStatus,
    errorMessage: opts.failureReason,
    errorClass,
    contextBucket,
    source: opts.source || 'runtime',
  });

  if (opts.username && !isViewerBusy) {
    recordSignalOutcome({
      domain: 'live',
      entityType: 'live_account',
      entityKey: `${prov}:${opts.username}`,
      ok: opts.ok,
      latencyMs: opts.latencyMs,
      httpStatus: opts.httpStatus,
      errorMessage: opts.failureReason,
      contextBucket,
      source: opts.source || 'runtime',
    });
  }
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

  // Quality + codec stability weight: clean progressive H.264 1080p/720p beats fragile live 4K/UHD/HDR/HEVC/RAW in browser players
  const isHevcOrUhdOrHdr = /\b(?:hevc|h\.?265|x265|raw|4k|uhd|hdr)\b/i.test(hay);
  const q = String(opts.qualityLabel || '').toUpperCase();
  if (isHevcOrUhdOrHdr) {
    score -= 180;
  } else if (q.includes('1080') || q.includes('FHD')) {
    score += 340;
  } else if (q.includes('720') || q.includes('HD')) {
    score += 280;
  } else if (q.includes('4K') || q.includes('UHD')) {
    score -= 120;
  } else {
    score += 175;
  }

  if ((opts.freeSlots ?? 1) > 0) score += 120;
  else score -= 160;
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
  const hasExplicitSpanish =
    /\b(?:esp|españa|espana|espanol|español|castellano|spain|spanish|cine\s*es|series\s*es|dual\s*es)\b|(?:^|[\s|\[])(?:es|esp)(?:[\s|:\-\]])/i.test(
      hay
    );
  let langCode: 'ES' | 'LAT' | 'VOSE' | 'EN' | 'CAT' | 'HK_TW' | 'MULTI' = 'MULTI';
  let langBadge = 'VO / Multi';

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
  } else if (
    (/\b(?:ar|arab|arabic|arabe|árabe|sub\s*ar|ar\s*sub|shahid|mbc|osn|mena)\b|(?:^|[\s|\[])ar(?:[\s|:\-\]])/i.test(
      hay
    ) ||
      /[\u0600-\u06ff]/.test(hay)) &&
    !hasExplicitSpanish
  ) {
    langCode = 'MULTI';
    langBadge = 'VO / Sub AR';
  } else if (
    /\b(?:eng|english|uk|usa|vo\s*\||\|vo\b)\b/i.test(hay) &&
    !hasExplicitSpanish
  ) {
    langCode = 'EN';
    langBadge = 'English';
  } else if (/\bdual\b/i.test(hay) && hasExplicitSpanish) {
    langCode = 'ES';
    langBadge = 'Dual ES';
  } else if (hasExplicitSpanish) {
    langCode = 'ES';
    langBadge = 'Castellano';
  }

  let qualityLabel: '4K UHD' | '1080p' | '720p' | 'HD' | 'SD' = 'HD';
  if (/\b(?:4k|uhd|2160p?|ultra\s*hd)\b/i.test(hay)) qualityLabel = '4K UHD';
  else if (/\b(?:1080p?|fhd|full\s*hd|bluray|bdrip|remux)\b/i.test(hay)) qualityLabel = '1080p';
  else if (/\b(?:720p?|hd\+)\b/i.test(hay)) qualityLabel = '720p';
  else if (/\b(?:sd|480p?|360p?|cam|ts)\b/i.test(hay)) qualityLabel = 'SD';

  return { langCode, langBadge, qualityLabel };
}

export function normalizeProviderOrigin(url: string | undefined): string {
  return String(url || '')
    .trim()
    .replace(/\/+$/, '')
    .toLowerCase();
}

export function shouldSkipOriginAfterTimeouts(
  originTimeouts: ReadonlyMap<string, number>,
  cleanOrigin: string,
  isSiblingMirror: boolean
): boolean {
  const count = originTimeouts.get(normalizeProviderOrigin(cleanOrigin)) || 0;
  return isSiblingMirror ? count >= 1 : count >= 2;
}

export function computeLiveCandidateBudget(opts: {
  startedAt: number;
  resolveDeadline: number;
  now: number;
  candidatesLeft: number;
  attemptIdx: number;
  isTestEnv: boolean;
  allowDvbTranscode: boolean;
  reserveForCrossProviderFallback: boolean;
}): { exhausted: boolean; primaryDeadline: number; m3u8Timeout: number } {
  const totalBudgetMs = Math.max(1_000, opts.resolveDeadline - opts.startedAt);
  const reserveMs = !opts.reserveForCrossProviderFallback
    ? 0
    : totalBudgetMs >= 10_000
      ? 4_500
      : totalBudgetMs >= 5_000
        ? Math.min(2_300, Math.floor(totalBudgetMs * 0.35))
        : 0;
  const primaryDeadline = opts.resolveDeadline - reserveMs;
  const remainingForPrimary = primaryDeadline - opts.now;
  if (remainingForPrimary <= 350) {
    return { exhausted: true, primaryDeadline, m3u8Timeout: 0 };
  }
  const safeRemaining = Math.max(700, remainingForPrimary);
  const candidatesLeft = Math.max(1, opts.candidatesLeft);
  const fairSliceMs =
    candidatesLeft > 1
      ? opts.attemptIdx === 0 && candidatesLeft === 2
        ? Math.max(1_800, Math.floor(safeRemaining * 0.9))
        : Math.max(1_250, Math.floor(safeRemaining / candidatesLeft) + 200)
      : safeRemaining;
  const baseTimeout = opts.isTestEnv
    ? 1_800
    : !opts.allowDvbTranscode
      ? 3_400
      : candidatesLeft === 1
        ? 6_000
        : reserveMs >= 4_500
          ? opts.attemptIdx === 0
            ? 3_400
            : 2_500
          : reserveMs > 0
            ? opts.attemptIdx === 0
              ? 3_900
              : 2_200
            : opts.attemptIdx === 0
              ? 4_800
              : 3_400;
  const m3u8Timeout = Math.max(850, Math.min(baseTimeout, fairSliceMs, safeRemaining));
  return { exhausted: false, primaryDeadline, m3u8Timeout };
}

export function isIndependentFallbackProvider(
  otherProviderId: string,
  otherBaseUrl: string | undefined,
  excludedProviderIds: ReadonlySet<string>,
  excludedOrigins: ReadonlySet<string>
): boolean {
  const normId = String(otherProviderId || '').trim().toLowerCase();
  if (!normId || excludedProviderIds.has(normId)) return false;
  const normOrigin = normalizeProviderOrigin(otherBaseUrl);
  if (normOrigin && excludedOrigins.has(normOrigin)) return false;
  return true;
}

export interface HedgedRaceOptions {
  hedgeDelayMs: number;
  maxConcurrent?: number;
  totalTimeoutMs: number;
}

export interface HedgedRaceResult<T> {
  winner: T | null;
  winnerIndex: number;
  launchedCount: number;
}

/**
 * Tail-at-scale hedged race: launches candidate 0 alone so healthy accounts consume
 * zero extra connections. If candidate 0 fails fast or stays silent past `hedgeDelayMs`,
 * launches the next candidate in parallel while keeping earlier ones in flight.
 * First non-null result wins immediately and aborts every other in-flight controller.
 */
export async function raceHedgedCandidates<T>(
  count: number,
  runner: (index: number, signal: AbortSignal) => Promise<T | null>,
  opts: HedgedRaceOptions
): Promise<HedgedRaceResult<T>> {
  if (count <= 0) {
    return { winner: null, winnerIndex: -1, launchedCount: 0 };
  }
  const hedgeDelayMs = Math.max(50, opts.hedgeDelayMs);
  const maxConcurrent = Math.max(1, Math.min(count, opts.maxConcurrent ?? count));
  const totalTimeoutMs = Math.max(200, opts.totalTimeoutMs);

  return new Promise<HedgedRaceResult<T>>((resolve) => {
    const controllers: AbortController[] = [];
    let settled = false;
    let nextIdx = 0;
    let activeCount = 0;
    let completedCount = 0;
    let launchedCount = 0;
    let hedgeTimer: ReturnType<typeof setTimeout> | null = null;
    let deadlineTimer: ReturnType<typeof setTimeout> | null = null;

    const cleanup = () => {
      if (hedgeTimer) {
        clearTimeout(hedgeTimer);
        hedgeTimer = null;
      }
      if (deadlineTimer) {
        clearTimeout(deadlineTimer);
        deadlineTimer = null;
      }
      for (const ctrl of controllers) {
        if (!ctrl.signal.aborted) {
          ctrl.abort();
        }
      }
    };

    const finish = (winner: T | null, winnerIndex: number) => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve({ winner, winnerIndex, launchedCount });
    };

    const scheduleNextHedge = () => {
      if (settled || nextIdx >= count || activeCount >= maxConcurrent) return;
      if (hedgeTimer) clearTimeout(hedgeTimer);
      hedgeTimer = setTimeout(() => {
        hedgeTimer = null;
        launchNext();
      }, hedgeDelayMs);
      hedgeTimer.unref?.();
    };

    const launchNext = () => {
      if (settled || nextIdx >= count || activeCount >= maxConcurrent) return;
      const idx = nextIdx;
      nextIdx += 1;
      activeCount += 1;
      launchedCount += 1;
      const ctrl = new AbortController();
      controllers.push(ctrl);

      Promise.resolve()
        .then(() => runner(idx, ctrl.signal))
        .then((res) => {
          activeCount -= 1;
          completedCount += 1;
          if (settled) return;
          if (res !== null) {
            finish(res, idx);
            return;
          }
          if (nextIdx < count) {
            // Fast failure: immediately launch the next candidate instead of waiting for hedge timer
            if (hedgeTimer) {
              clearTimeout(hedgeTimer);
              hedgeTimer = null;
            }
            launchNext();
          } else if (completedCount >= launchedCount && activeCount === 0) {
            finish(null, -1);
          }
        })
        .catch(() => {
          activeCount -= 1;
          completedCount += 1;
          if (settled) return;
          if (nextIdx < count) {
            if (hedgeTimer) {
              clearTimeout(hedgeTimer);
              hedgeTimer = null;
            }
            launchNext();
          } else if (completedCount >= launchedCount && activeCount === 0) {
            finish(null, -1);
          }
        });

      if (nextIdx < count && activeCount < maxConcurrent) {
        scheduleNextHedge();
      }
    };

    deadlineTimer = setTimeout(() => {
      deadlineTimer = null;
      finish(null, -1);
    }, totalTimeoutMs);
    deadlineTimer.unref?.();

    launchNext();
  });
}


