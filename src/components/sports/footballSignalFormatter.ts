import type { AppLanguage, StreamTrack } from '../../types';
import { pickLang } from '../../utils/i18n';
import { getTrackLanguageBucket } from './FootballMatchboardHelpers';

export type SignalFilterTab = 'ALL' | 'ES' | 'EN' | 'HK_TW' | 'ZH';

export interface FormattedFootballSignal {
  title: string;
  meta: string;
  badgeText: string;
  langBucket: 'ES' | 'EN' | 'HK' | 'TW' | 'ZH';
  filterGroup: Exclude<SignalFilterTab, 'ALL'>;
}

const KNOWN_PROVIDER_SUFFIX_RE =
  /\s*·\s*(Shark Pro|VOD 4K|24TV|2M2H Alt|2M2H|Dana 4K Pro|Active CDNS|Octopus TV|Adtupac|Ultra VIP|Sult-Vo|4K U[A-Z]*)\s*$/i;

function extractProviderName(raw: string): string {
  const m = raw.match(KNOWN_PROVIDER_SUFFIX_RE);
  if (!m) return '';
  const name = m[1].trim();
  return /^4K U/i.test(name) ? 'Ultra VIP' : name;
}

export function formatFootballSignalInfo(
  ch: Pick<StreamTrack, 'label' | 'lang' | 'quality'>,
  lang: AppLanguage
): FormattedFootballSignal {
  const raw = String(ch.label || '').trim();
  const langBucket = getTrackLanguageBucket(ch);
  const filterGroup: Exclude<SignalFilterTab, 'ALL'> =
    langBucket === 'HK' || langBucket === 'TW' ? 'HK_TW' : langBucket;

  const provider = extractProviderName(raw);
  const qualityMatch = raw.match(/\b(4K|UHD|1080p|FHD|720p|HD)\b/i);
  const qualityRaw = String(ch.quality || (qualityMatch ? qualityMatch[1] : '') || '').trim();
  const normalizedQuality = /4k|uhd/i.test(qualityRaw)
    ? '4K'
    : /1080|fhd/i.test(qualityRaw)
    ? '1080p'
    : /720/i.test(qualityRaw)
    ? '720p'
    : /hd/i.test(qualityRaw)
    ? 'HD'
    : '';

  let cleaned = raw
    .replace(KNOWN_PROVIDER_SUFFIX_RE, '')
    .replace(/^\s*(?:\|[A-Z0-9\s/-]{1,12}\|\s*|\[[^\]]{1,16}\]\s*|(?:DZ|ES|ESP|US|UK|FR|DE|IT|PT|LAT)\s*[|:]\s*)/gi, '')
    .replace(/\b(disney\s*\+|star\s*\+|vix\s*\+|paramount\s*\+|peacock)\b/gi, 'Directo')
    .replace(/\s*\((?:Español|Spanish|ES|English|UK|UK\s*1080p|Oficial\s*España|Oficial(?:\s*·\s*Guía\s*TV)?)\)/gi, '')
    .replace(/\s*·\s*(?:Champions|Premier League|Nations League|Selecciones)/gi, '')
    .replace(/\s*Señal\s*(?=\d|$)/gi, 'Opción ')
    .replace(/\b(?:4K|UHD|1080p|FHD|720p)\b/gi, ' ')
    .replace(/\b(?:F|RAW|HEVC)\s*$/i, '')
    .replace(/\s+/g, ' ')
    .trim();

  if (!cleaned || /^(disney|star|vix|paramount)\+?$/i.test(cleaned)) {
    cleaned = pickLang(lang, {
      es: 'Directo HD',
      ca: 'Directe HD',
      en: 'Live HD',
      zh: '高清直播',
      rif: 'Srid HD',
    });
  }

  const displayLang =
    langBucket === 'HK'
      ? 'HK'
      : langBucket === 'TW'
      ? 'TW'
      : langBucket === 'ZH'
      ? 'ZH'
      : langBucket === 'EN'
      ? 'EN'
      : 'ES';

  const metaParts = [displayLang];
  if (normalizedQuality) metaParts.push(normalizedQuality);
  if (provider) metaParts.push(provider);

  const badgeParts = [displayLang];
  if (normalizedQuality) badgeParts.push(normalizedQuality);

  return {
    title: cleaned,
    meta: metaParts.join(' · '),
    badgeText: badgeParts.join(' · '),
    langBucket,
    filterGroup,
  };
}

export interface NumberedFootballSignalEntry<T extends StreamTrack = StreamTrack> {
  ch: T;
  idx: number;
  info: FormattedFootballSignal;
  displayTitle: string;
}

export function buildFormattedFootballSignals<T extends StreamTrack>(
  entries: Array<{ ch: T; idx: number }>,
  lang: AppLanguage
): Array<NumberedFootballSignalEntry<T>> {
  const prelim = entries.map(({ ch, idx }) => ({
    ch,
    idx,
    info: formatFootballSignalInfo(ch, lang),
  }));

  const titleTotals = new Map<string, number>();
  for (const item of prelim) {
    const key = `${item.info.title.toLowerCase()}::${item.info.meta.toLowerCase()}`;
    titleTotals.set(key, (titleTotals.get(key) || 0) + 1);
  }

  const seenCounts = new Map<string, number>();
  return prelim.map((item) => {
    const key = `${item.info.title.toLowerCase()}::${item.info.meta.toLowerCase()}`;
    const total = titleTotals.get(key) || 1;
    const count = (seenCounts.get(key) || 0) + 1;
    seenCounts.set(key, count);
    const displayTitle = total > 1 ? `${item.info.title} #${count}` : item.info.title;
    return {
      ...item,
      displayTitle,
    };
  });
}

export function getSignalLangTabs(
  items: Array<Pick<NumberedFootballSignalEntry, 'info'>>
): Array<Exclude<SignalFilterTab, 'ALL'>> {
  const order: Array<Exclude<SignalFilterTab, 'ALL'>> = ['ES', 'EN', 'HK_TW', 'ZH'];
  const present = new Set(items.map((item) => item.info.filterGroup));
  return order.filter((group) => present.has(group));
}
