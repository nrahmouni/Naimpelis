import type { AppLanguage, StreamTrack } from '../../types';
import { unwrapEmbedUrl } from './embedWindowUtils';

const KNOWN_HOST_LABELS: Array<[RegExp, string]> = [
  [/gnulahd|gnula/i, 'GnulaHD'],
  [/seriesmetro/i, 'SeriesMetro'],
  [/movidy/i, 'Movidy'],
  [/clipbox/i, 'ClipBox'],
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
];

export function extractDistinguishingTrackName(
  track: { label?: string; sourceUrl?: string; resolvedStreamUrl?: string; resolverType?: string },
  idx: number,
  lang: AppLanguage
): string {
  if (track.resolverType === 'youtube') {
    const cleaned = (track.label || '').replace(/\s*\([^)]*\)/g, '').trim();
    if (cleaned) return cleaned;
  }

  const rawLabel = (track.label || '').trim();
  const parts = rawLabel
    .split('·')
    .map((p) => p.trim())
    .filter(Boolean);

  const genericFirst =
    /^(?:servidor\s*(?:web|seleccionado)?|embed|web|stream|mirror|enlace|opci[oó]n|castellano(?:\s+hd)?|espa[ñn]ol(?:\s+latino)?(?:\s+hd)?|latino(?:\s+hd)?|subtitulado(?:\s+vose)?|english(?:\s+hd)?|vose|es|lat|en|directo)$/i;
  let candidate = '';
  if (parts.length >= 2) {
    const meaningfulParts = parts.filter((p) => !genericFirst.test(p));
    candidate = meaningfulParts[0] || parts[parts.length - 1];
  } else if (parts.length === 1 && !genericFirst.test(parts[0])) {
    candidate = parts[0];
  }

  const unwrapped = unwrapEmbedUrl(track.sourceUrl || track.resolvedStreamUrl || '');
  for (const [rx, pretty] of KNOWN_HOST_LABELS) {
    if (rx.test(candidate) || rx.test(rawLabel) || rx.test(unwrapped)) {
      candidate = pretty;
      break;
    }
  }

  if (!candidate || /^servidor\s*web$/i.test(candidate)) {
    try {
      const host = new URL(unwrapped).hostname.replace(/^www\./, '').split('.')[0];
      if (host && host.length >= 2 && host !== 'localhost') {
        candidate = host.charAt(0).toUpperCase() + host.slice(1, 12);
      }
    } catch {
      // ignore invalid url
    }
  }

  if (!candidate) {
    const prefix =
      lang === 'zh'
        ? '线路'
        : lang === 'ca'
        ? 'Servidor'
        : lang === 'en'
        ? 'Server'
        : 'Servidor';
    candidate = `${prefix} ${idx + 1}`;
  }

  return candidate.length > 18 ? `${candidate.slice(0, 17)}…` : candidate;
}

export function formatUniqueTrackChipLabels(
  tracks: Array<{ label?: string; sourceUrl?: string; resolvedStreamUrl?: string; resolverType?: string }>,
  lang: AppLanguage
): string[] {
  const raw = tracks.map((tr, idx) => extractDistinguishingTrackName(tr, idx, lang));
  const totals = new Map<string, number>();
  for (const name of raw) {
    totals.set(name, (totals.get(name) || 0) + 1);
  }
  const seen = new Map<string, number>();
  return raw.map((name) => {
    const count = totals.get(name) || 1;
    if (count <= 1) return name;
    const nextIdx = (seen.get(name) || 0) + 1;
    seen.set(name, nextIdx);
    return `${name} ${nextIdx}`;
  });
}

export type CanonicalTrackLang = 'ES' | 'LAT' | 'VOSE' | 'EN' | 'CAT' | 'HK' | 'TW' | 'ZH' | 'OTHER';

export function resolveTrackLang(
  tr?: StreamTrack | null,
  contextMeta?: { subtitle?: string; title?: string; fallbackLang?: string }
): CanonicalTrackLang {
  const raw = String(tr?.lang || contextMeta?.fallbackLang || '').toUpperCase();
  if (!tr && !raw && !contextMeta?.subtitle && !contextMeta?.title) return 'ES';
  const trackLabelOnly = String(tr?.label || '');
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

