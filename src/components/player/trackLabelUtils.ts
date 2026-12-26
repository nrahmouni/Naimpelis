import { detectVodAudioLanguage } from '../../../shared/vodAudioLanguage';
import type { AppLanguage, StreamTrack } from '../../types';
import { unwrapEmbedUrl } from './embedWindowUtils';

const TECHNICAL_PROVIDER_PATTERNS: Array<[RegExp, string]> = [
  [/gnulahd|gnula/i, 'GnulaHD'],
  [/seriesmetro/i, 'SeriesMetro'],
  [/movidy/i, 'Movidy'],
  [/clipbox/i, 'ClipBox'],
  [/futbolvivo/i, 'FutbolVivo'],
  [/rbtv\+|\brbtv\b/i, 'RBTV'],
  [/octopus\s*tv/i, 'Octopus TV'],
  [/shark\s*pro/i, 'Shark Pro'],
  [/dana\s*4k/i, 'Dana 4K'],
  [/vod\s*4k/i, 'VOD 4K'],
  [/ultra\s*vip/i, 'Ultra VIP'],
  [/sult[\s-]*vo/i, 'Sult-Vo'],
  [/\b24tv\b/i, '24TV'],
  [/archive\.org|\barchive\b/i, 'Archive'],
  [/dailymotion/i, 'Dailymotion'],
  [/vidfast/i, 'VidFast'],
  [/vidrock/i, 'VidRock'],
  [/vidsrc|vidsrccc/i, 'VidSrc'],
  [/vidlink/i, 'VidLink'],
  [/embed69/i, 'Embed69'],
  [/byse|bysevepoin/i, 'Byse'],
  [/fastream/i, 'Fastream'],
  [/vidara/i, 'Vidara'],
  [/vidhide|dhtpre|peymin|smoothpre|earnvids/i, 'VidHide'],
  [/voe\.sx|voe/i, 'VOE'],
  [/streamwish|wish|hglink/i, 'StreamWish'],
  [/filelions/i, 'FileLions'],
  [/filemoon/i, 'FileMoon'],
  [/ok\.ru|okru/i, 'OK.ru'],
  [/dood|d000d/i, 'Dood'],
  [/mixdrop/i, 'MixDrop'],
  [/mega\.nz/i, 'Mega'],
  [/belix/i, 'Belix'],
  [/pig\.footunder|streamxhd|footunder|tilinhd|bingetrix/i, 'External'],
];

const PROVIDER_STRIP_REGEX =
  /\b(?:gnulahd|gnula|seriesmetro|movidy|clipbox|futbolvivo|rbtv\+?|octopus\s*tv|shark\s*pro|dana\s*4k(?:\s*pro)?|vod\s*4k|ultra\s*vip|sult[\s-]*vo|24tv|vidfast|vidrock|vidsrccc|vidsrc|vidlink|embed69|bysevepoin|byse|fastream|vidara|vidhide|dhtpre|peymin|smoothpre|earnvids|voe\.sx|voe|streamwish|hglink|filelions|filemoon|ok\.ru|okru|d000d|dood|mixdrop|belix|footunder|streamxhd|tilinhd|bingetrix)\b/gi;

/**
 * Technical source inspector — ONLY used inside PlaybackDiagnostics (T-06).
 */
export function extractTechnicalSourceInfo(track?: {
  label?: string;
  sourceUrl?: string;
  resolvedStreamUrl?: string;
  resolverType?: string;
} | null): { provider: string; host: string; rawLabel: string } {
  if (!track) return { provider: '—', host: '—', rawLabel: '—' };
  const rawLabel = String(track.label || '').trim() || '—';
  const rawCandidate = String(track.resolvedStreamUrl || track.sourceUrl || '').trim();
  const unwrapped = unwrapEmbedUrl(track.sourceUrl || track.resolvedStreamUrl || '');
  let provider = 'Directa';
  for (const [rx, pretty] of TECHNICAL_PROVIDER_PATTERNS) {
    if (rx.test(rawLabel) || rx.test(unwrapped) || rx.test(rawCandidate)) {
      provider = pretty;
      break;
    }
  }

  let host = '—';
  const inspectUrl = unwrapped || rawCandidate;
  const provMatch = inspectUrl.match(/^\/api\/providers\/(vod|series-stream|live)\/([^/]+)\//i);
  if (provMatch) {
    const provSlug = decodeURIComponent(provMatch[2]).trim();
    if (provider === 'Directa' && provSlug) {
      provider = provSlug.replace(/[-_]+/g, ' ').toUpperCase();
    }
    host = `${provSlug}.provider`;
    return { provider, host, rawLabel };
  }

  try {
    if (inspectUrl) {
      const baseOrigin =
        typeof window !== 'undefined' && window.location?.origin
          ? window.location.origin
          : 'https://riffantv.local';
      const parsed = new URL(inspectUrl, baseOrigin);
      if (/^\/api\/(?:hls-proxy|ts-proxy)/i.test(parsed.pathname)) {
        const inner = String(parsed.searchParams.get('url') || '').trim();
        if (inner && /^https?:\/\//i.test(inner)) {
          host = new URL(inner).hostname.replace(/^www\./, '');
        } else {
          host = parsed.hostname.replace(/^www\./, '');
        }
      } else {
        host = parsed.hostname.replace(/^www\./, '');
      }
    }
  } catch {
    host = '—';
  }
  return { provider, host, rawLabel };
}

/**
 * Strips any internal scraper/provider names from user-facing source strings (T-06).
 */
export function sanitizeUserFacingSourceLabel(
  raw: string | undefined,
  fallback: string
): string {
  const cleaned = String(raw || '')
    .replace(/\s*\(\s*via[^)]*\)/gi, '')
    .replace(PROVIDER_STRIP_REGEX, '')
    .replace(/\b(?:MKV|AVI|HLS|MP4|Remux|Embed\s*Web|HD)\b/gi, '')
    .replace(/\(\s*[·|,:\-\s]*\)/g, '')
    .replace(/\[\s*[·|,:\-\s]*\]/g, '')
    .replace(/\s*[·|]\s*(?=[·|,\)]|$)/g, '')
    .replace(/^[·\-\s|:]+|[·\-\s|:]+$/g, '')
    .replace(/\s*[·|]\s*[·|]\s*/g, ' · ')
    .replace(/:\s*[·|]\s*/g, ': ')
    .replace(/\s{2,}/g, ' ')
    .trim();
  return cleaned || fallback;
}

/**
 * Returns a clean, distinguishing source/server label for VOD tracks
 * preserving recognized integrations (Movidy, GnulaHD, SeriesMetro, BingeTrix, providers)
 * and server host names while falling back to a neutral `Fuente N` label.
 */
export function extractDistinguishingTrackName(
  track: { id?: string; label?: string; sourceUrl?: string; resolvedStreamUrl?: string; resolverType?: string },
  idx: number,
  lang: AppLanguage
): string {
  if (track.resolverType === 'youtube') {
    const cleaned = sanitizeUserFacingSourceLabel(track.label, '');
    if (cleaned) return cleaned.length > 20 ? `${cleaned.slice(0, 19)}…` : cleaned;
  }

  const rawLabel = String(track.label || '').trim();
  const urlAndLabelStr = `${rawLabel} ${String(track.sourceUrl || '')} ${String(
    track.resolvedStreamUrl || ''
  )}`;
  const idFallbackStr = String(track.id || '');
  const inspectStr = `${idFallbackStr} ${urlAndLabelStr}`;

  let integration = '';
  const providerMatch = `${String(track.sourceUrl || '')} ${String(track.resolvedStreamUrl || '')}`.match(
    /\/api\/providers\/(?:vod|series-stream|live)\/([^/]+)\//i
  );
  if (/\bmovidy\b/i.test(inspectStr)) integration = 'Movidy';
  else if (/\bgnula(?:hd)?\b/i.test(inspectStr)) integration = 'GnulaHD';
  else if (/\bseriesmetro\b/i.test(inspectStr)) integration = 'SeriesMetro';
  else if (
    track.resolverType === 'bingetrix_en' ||
    /\b(?:bingetrix|vidbuzz|vidrock|screenfetch)\b/i.test(inspectStr)
  ) {
    integration = 'BingeTrix';
  } else if (/\bclipbox\b/i.test(inspectStr)) integration = 'ClipBox';
  else if (/\bembed69\b/i.test(inspectStr)) integration = 'Embed69';
  else if (/\barchive(?:\.org)?\b/i.test(inspectStr)) integration = 'Archive';
  else if (providerMatch?.[1]) {
    const slug = decodeURIComponent(providerMatch[1]).replace(/[-_]+/g, ' ').trim();
    if (slug) {
      integration = slug.replace(/\b\w/g, (ch) => ch.toUpperCase());
    }
  }

  const resolveHostTag = (text: string): string => {
    if (/streamwish|hglink|hlswish|wishembed/i.test(text)) return 'StreamWish';
    if (/vidara/i.test(text)) return 'Vidara';
    if (/byse|bysevepoin/i.test(text)) return 'Byse';
    if (/fastream/i.test(text)) return 'Fastream';
    if (/filelions/i.test(text)) return 'FileLions';
    if (/filemoon/i.test(text)) return 'FileMoon';
    if (/voe\.sx|\bvoe\b/i.test(text)) return 'VOE';
    if (/vidhide|dhtpre|peymin|smoothpre|earnvids/i.test(text)) return 'VidHide';
    if (/vidsrc\.buzz|vidbuzz/i.test(text)) return 'VidBuzz';
    if (/vidrock/i.test(text)) return 'VidRock';
    if (/ok\.ru|okru/i.test(text)) return 'OK.ru';
    if (/dood|d000d/i.test(text)) return 'Dood';
    if (/mixdrop/i.test(text)) return 'MixDrop';
    if (/\.mkv(?:$|[?&#])|\bmkv\b/i.test(text)) return 'MKV';
    if (/\.avi(?:$|[?&#])|\bavi\b/i.test(text)) return 'AVI';
    return '';
  };

  // Lazy Gnula tracks encode the extractor family in track.id (e.g. gnula-vidhide-...)
  // even when sourceUrl points to vidara.to or bysevepoin.com; inspect label/URLs first.
  const hostTag = resolveHostTag(urlAndLabelStr) || resolveHostTag(idFallbackStr);

  if (integration && hostTag) return `${integration} · ${hostTag}`;
  if (integration) return `${integration} · #${idx + 1}`;
  if (hostTag) return `${hostTag} · #${idx + 1}`;

  const prefix =
    lang === 'zh'
      ? '线路'
      : lang === 'ca'
      ? 'Font'
      : lang === 'en'
      ? 'Source'
      : 'Fuente';
  return `${prefix} ${idx + 1}`;
}

/** Appends a compact sequence suffix (#1, #2, ...) whenever multiple entries share the same label. */
export function disambiguateTrackLabels(labels: readonly string[]): string[] {
  const totals = new Map<string, number>();
  for (const label of labels) {
    totals.set(label, (totals.get(label) || 0) + 1);
  }
  const seen = new Map<string, number>();
  return labels.map((label) => {
    if ((totals.get(label) || 0) <= 1) return label;
    const next = (seen.get(label) || 0) + 1;
    seen.set(label, next);
    return `${label} ${next}`;
  });
}

/** Shortens "GnulaHD · Vidara" to "Vidara" on compact mobile pills while keeping standalone names intact. */
export function compactTrackPillLabel(displayTitle: string): string {
  const parts = String(displayTitle || '')
    .split('·')
    .map((part) => part.trim())
    .filter(Boolean);
  if (parts.length >= 2) {
    const tail = parts[parts.length - 1];
    if (!/^#\d+$/.test(tail)) return tail;
    return parts[0];
  }
  return parts[0] || '';
}

export function formatUniqueTrackChipLabels(
  tracks: Array<{ id?: string; label?: string; sourceUrl?: string; resolvedStreamUrl?: string; resolverType?: string }>,
  lang: AppLanguage
): string[] {
  return disambiguateTrackLabels(tracks.map((tr, idx) => extractDistinguishingTrackName(tr, idx, lang)));
}

export type CanonicalTrackLang = 'ES' | 'LAT' | 'VOSE' | 'EN' | 'CAT' | 'HK' | 'TW' | 'ZH' | 'OTHER';

export function resolveTrackLang(
  tr?: StreamTrack | null,
  contextMeta?: { subtitle?: string; title?: string; fallbackLang?: string }
): CanonicalTrackLang {
  const raw = String(tr?.lang || contextMeta?.fallbackLang || '').toUpperCase();
  if (!tr && !raw && !contextMeta?.subtitle && !contextMeta?.title) return 'ES';
  const trackLabelOnly = String(tr?.label || '');
  const vodAudio = detectVodAudioLanguage(tr?.lang, trackLabelOnly);
  if (vodAudio === 'LAT' || vodAudio === 'VOSE') return vodAudio;
  const label = `${trackLabelOnly} ${contextMeta?.subtitle || ''} ${contextMeta?.title || ''}`.toLowerCase();

  if (
    raw === 'HK' ||
    /\b(?:bein\s*sports\s*(?:hk|hong\s*kong)|bein\s*sports\s*connect\s*(?:hk|hong\s*kong)|hong\s*kong)\b/i.test(
      label
    ) ||
    /粵語|廣東話/.test(label)
  ) {
    return 'HK';
  }
  if (
    raw === 'TW' ||
    /\b(?:dazn\s*(?:tw|taiwan|taiw[aá]n)|elta(?:\s*sports|\s*tv)?|hami\s*video|chunghwa|mod\s*(?:\(|taiwan)?)\b/i.test(
      label
    ) ||
    /愛爾達|繁體/.test(label)
  ) {
    return 'TW';
  }
  if (
    raw === 'ZH' ||
    raw === 'CN' ||
    /\b(?:cctv|guangdong|fengyun|btv|mandarin)\b/i.test(label) ||
    /中文|央视|广东|风云/.test(label)
  ) {
    return 'ZH';
  }
  if (raw === 'CAT' || raw === 'CA' || raw.includes('CATAL') || raw.includes('VALENCI')) {
    return 'CAT';
  }
  if (
    label.includes('català') ||
    label.includes('catala') ||
    label.includes('[cat]') ||
    label.includes('(cat)') ||
    label.includes('3cat') ||
    label.includes('sx3') ||
    label.includes('3xl') ||
    label.includes('k3')
  ) {
    return 'CAT';
  }
  if (raw === 'LAT' || raw.includes('LATIN') || label.includes('latino') || label.includes('latina')) {
    return 'LAT';
  }
  if (raw === 'VOSE' || raw.includes('SUB') || label.includes('vose') || label.includes('subtitul')) {
    return 'VOSE';
  }
  if (
    raw === 'OTHER' ||
    raw === 'OT' ||
    raw === 'UND' ||
    /^\s*(?:NO|NOR|SWE|SV|DK|DA|FI|FIN|NL|NLD|PL|POL|RU|RUS|TR|TUR|HU|HUN|RO|RON|CS|CES|EL|GRE|HI|HIN|FR|FRE|DE|GER|IT|ITA|PT|POR|AR|ARA|MULTI-SUB)\s*[|:\-]/i.test(
      trackLabelOnly
    ) ||
    /\((?:NO|NOR|SWE|NL|PL|RU|TR|HU|RO|CS|EL|HI|FR|DE|IT|PT|HIN)\)|\[(?:NO|NOR|SWE|NL|PL|RU|TR|HU|RO|CS|EL|HI|FR|DE|IT|PT|HIN)\]|\b(?:NORWEGIAN|SWEDISH|DANISH|FINNISH|DUTCH|POLISH|RUSSIAN|TURKISH|HINDI|FRENCH|GERMAN|ITALIAN|PORTUGUESE|ARABIC)\b/i.test(
      trackLabelOnly
    )
  ) {
    return 'OTHER';
  }
  if (
    raw === 'EN' ||
    raw.includes('ENG') ||
    label.includes('english') ||
    label.includes('inglés') ||
    label.includes('ingles')
  ) {
    return 'EN';
  }
  return 'ES';
}

function scoreQualityText(text: string): number | null {
  const normalized = String(text || '').toLowerCase().trim();
  if (!normalized) return null;
  if (/\b(?:4k|uhd|2160p?|ultra\s*hd)\b/.test(normalized)) return 400;
  if (/\b(?:1080p?|fhd|full\s*hd|hevc|bluray|remux)\b/.test(normalized)) return 300;
  if (/\b(?:720p?|hd\+)\b/.test(normalized)) return 200;
  if (/\bhd\b/.test(normalized)) return 160;
  if (/\b(?:sd|480p?|360p?|lq)\b/.test(normalized)) return 100;
  return null;
}

export function parseTrackQualityScore(quality?: string, label?: string): number {
  const fromQuality = scoreQualityText(quality || '');
  const strippedLabel = String(label || '')
    .toLowerCase()
    .replace(/\b(?:vod\s*4k|dana\s*4k(?:\s*pro)?|shark\s*pro|octopus\s*tv|ultra\s*vip|24tv|sult[\s-]*vo)\b/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const fromLabel = scoreQualityText(strippedLabel);
  if (fromQuality !== null) {
    // Only upgrade generic "HD" quality if clean label carries explicit 1080p/720p/4K (not provider branding)
    if (fromQuality === 160 && fromLabel !== null && fromLabel !== 160) {
      return fromLabel;
    }
    return fromQuality;
  }
  return fromLabel ?? 160;
}

export function formatSportsAudioTrackName(name: string, lang = '', idx = 0): string {
  const clean = String(name || '').toLowerCase().trim();
  const rawLang = String(lang || '').toUpperCase();
  if (/cadena\s*ser|\bser\b/i.test(clean)) return 'Cadena SER';
  if (/cadena\s*cope|\bcope\b/i.test(clean)) return 'Cadena COPE';
  if (/onda\s*cero|ondacero/i.test(clean)) return 'Onda Cero';
  if (/radio\s*marca|\bmarca\b/i.test(clean)) return 'Radio Marca';
  if (/rac\s*1|catalunya\s*r/i.test(clean)) return 'RAC1 / Cat Ràdio';
  if (/ambiente|ambient|estadio|crowd|efx|stadium/i.test(clean)) return 'Sonido Ambiente';
  if (/espanol|español|castellano|spanish/i.test(clean)) {
    return idx === 0 ? 'TV Principal (Castellano)' : 'Comentarios Español';
  }
  if (idx === 0) return 'TV Principal';
  if (idx === 1) return 'Radio 1 / Comentarios';
  if (idx === 2) return 'Sonido Ambiente / Pista 3';
  return name || (rawLang ? `${rawLang} ${idx + 1}` : `Audio ${idx + 1}`);
}

