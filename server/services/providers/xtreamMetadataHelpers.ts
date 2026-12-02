import type { TdtCategory } from '../../../src/typesMediaAndSports.ts';

export const EXCLUDED_NON_ASIAN_NOW_RE =
  /\b(?:uk|gb|ie)\s*[:|]\s*now\s*tv\b|\bsky\s*(?:cinema|sports)\b|\bnow\s*(?:cinema|entertainment|kids|atlantic|comedy|documentaries|greats|sci-fi|action|thriller|romance)\b/i;

export function normalizeProviderSearchText(raw: string): string {
  return String(raw || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/^\[[^\]]+\]\s*/g, '')
    .replace(/\b(?:es|lat|castellano|espanol|sub|vose|4k|uhd|hd|fhd|sd|1080p|720p)\b/g, ' ')
    .replace(/\((?:19|20)\d{2}\)/g, ' ')
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function normalizeAsianChannelGroupingKey(raw: string): string {
  return String(raw || '')
    .toLowerCase()
    .normalize('NFKC')
    .replace(/^\s*(?:\[[^\]]{1,20}\]|\|[^|]{1,18}\|)\s*/g, '')
    .replace(/^\s*(?:(?:hk|tw|cn|chn|hkg|twn|sg|my|us|uk|gb|ie|ca|es|fr|de|it|pt|ar|ru|gr|tr|nl|be|ro|bg|th|af|eg|in|pk|mx|co|cl|bd|bh|ch|cz|se|no|dk|fi|au|nz|me|as|eu)\s*[|:\-–]+\s*)+/i, '')
    .replace(/\b(?:hk|tw|cn|chn|twn|hkg|4k|uhd|fhd|hd|sd|1080p|720p|raw|hevc|h\.?265)\b/gi, ' ')
    .replace(/[^a-z0-9\u4e00-\u9fff]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function normalizeSportsKeywordMatchText(raw: string): string {
  return String(raw || '')
    .toLowerCase()
    .normalize('NFKC')
    .replace(/^\s*(?:\[[^\]]{1,20}\]|\|[^|]{1,18}\|)\s*/g, '')
    .replace(/\b(?:4k|uhd|fhd|hd|sd|1080p|720p|raw|hevc|h\.?265)\b/gi, ' ')
    .replace(/[^a-z0-9\u4e00-\u9fff]+/g, ' ')
    .replace(/\b0+([1-9])\b/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();
}

const TRAILING_TAG_WORDS_RE =
  /\s*(?:\b(?:4k|uhd|2160p?|1080p?|720p?|480p?|fhd|hd|sd|hevc|h\.?265|x265|x264|bluray|bdrip|brrip|webrip|web-dl|webdl|remux|hdr10?\+?|dolby\s*vision|dv|dual|multi|castellano|espanol|esp|spain|latino|lat|vose|subtitulada|sub|subs|subesp|raw|cam|ts|hdcam|extended|extendida|unrated)\b)+\s*$/gi;

function normalizeStrictFragment(raw: string): string {
  return String(raw || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/['’`´]/g, '')
    .replace(/[&+]/g, ' y ')
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function extractStrictNormalizedVariants(raw: string): {
  variants: string[];
  year: string;
} {
  let working = String(raw || '').trim();
  if (!working) return { variants: [], year: '' };

  for (let i = 0; i < 4; i++) {
    const before = working;
    working = working
      .replace(/^\s*(?:\[[^\]]{1,24}\]|\((?:4k|uhd|fhd|hd|sd|es|esp|lat|vo|vose|sub|dual|cast|spain|latino|cine|estrenos?)[^)]*\))\s*/i, '')
      .replace(/^\s*(?:[A-Z]{2,6}(?:\s+[A-Z0-9]{1,6})?\s*[|:\-–—]+\s*)+(?=\S)/, '')
      .replace(/^\s*\|\s*[a-z0-9\s]{1,18}\|\s*/i, '')
      .trim();
    if (working === before) break;
  }

  let extractedYear = '';
  const parenYearMatches = Array.from(working.matchAll(/\(((?:19|20)\d{2})\)/g));
  if (parenYearMatches.length > 0) {
    extractedYear = parenYearMatches[parenYearMatches.length - 1][1];
    working = working.replace(/\((?:19|20)\d{2}\)/g, ' ').trim();
  } else {
    const trailingYear = working.match(/[\s\-–—]+((?:19|20)\d{2})\s*$/);
    if (trailingYear && working.slice(0, trailingYear.index).trim().length >= 2) {
      extractedYear = trailingYear[1];
      working = working.slice(0, trailingYear.index).trim();
    }
  }

  for (let i = 0; i < 4; i++) {
    const before = working;
    working = working
      .replace(
        /\s*(?:\[(?:4k|uhd|fhd|hd|sd|es|esp|lat|vo|vose|sub|subs|dual|hevc|hdr|1080p|720p|2160p|castellano|latino|bluray)[^\]]*\]|\((?:4k|uhd|fhd|hd|sd|es|esp|lat|vo|vose|sub|subs|dual|hevc|hdr|1080p|720p|2160p|castellano|latino|bluray)[^)]*\))\s*$/i,
        ''
      )
      .replace(TRAILING_TAG_WORDS_RE, '')
      .trim();
    if (working === before) break;
  }

  const rawForms = new Set<string>([working]);
  if (working.includes(' / ') || working.includes(' | ')) {
    for (const part of working.split(/\s+[\/|]\s+/)) {
      const p = part.trim();
      if (p.length >= 2) rawForms.add(p);
    }
  }

  const variants = new Set<string>();
  for (const form of rawForms) {
    const norm = normalizeStrictFragment(form);
    if (norm.length >= 1) variants.add(norm);
    const stripped = normalizeStrictFragment(form.replace(TRAILING_TAG_WORDS_RE, '').trim());
    if (stripped.length >= 1) variants.add(stripped);
  }

  return {
    variants: Array.from(variants),
    year: extractedYear,
  };
}

export function doesStrictTitleMatch(
  itemTitle: string,
  itemYearField: string,
  targetNormalizedHints: Set<string>,
  targetYear: string
): { matched: boolean; score: number } {
  const parsed = extractStrictNormalizedVariants(itemTitle);
  if (parsed.variants.length === 0) return { matched: false, score: 0 };

  const itemYear = String(itemYearField || parsed.year || '').trim();
  if (/^(?:19|20)\d{2}$/.test(targetYear) && /^(?:19|20)\d{2}$/.test(itemYear)) {
    if (Math.abs(Number(targetYear) - Number(itemYear)) > 1) {
      return { matched: false, score: 0 };
    }
  }

  const exactHit = parsed.variants.some((v) => targetNormalizedHints.has(v));
  if (!exactHit) return { matched: false, score: 0 };

  let score = 900;
  if (targetYear && itemYear && targetYear === itemYear) score += 160;
  else if (targetYear && itemYear && Math.abs(Number(targetYear) - Number(itemYear)) === 1) score += 80;
  return { matched: true, score };
}

export type ProviderTrackLang =
  | 'ES'
  | 'LAT'
  | 'VOSE'
  | 'EN'
  | 'CAT'
  | 'FR'
  | 'PT'
  | 'AR'
  | 'IT'
  | 'DE'
  | 'HK'
  | 'TW'
  | 'ZH'
  | 'OTHER';

export interface ProviderQualityMeta {
  qualityLabel: '4K UHD' | '1080p FHD' | '720p HD' | 'HD' | 'SD';
  score: number;
  tier: '4k' | 'fhd' | 'hd' | 'sd';
}

export function inferProviderTrackLang(categoryName: string, itemName: string): ProviderTrackLang {
  const itemHay = ` ${itemName} `.toLowerCase();
  const hay = ` ${categoryName} ${itemName} `.toLowerCase();
  const nonAsianBroadcastLeakRe =
    /\bsky\s*cinema\b|\bsky\s*sports\b|\b(?:gb|uk|ie)\s*[:|]\s*now\s*tv\b|\bcn\s*(?:english|arabic|french|turk|kids|hd|fhd)\b|cartoon\s*network|\bk\s*::?\s*cn\b|\btv4\s*play\b|\bprime\s*us\b|\bdazn\s*(?:ca|us|be)\b|\bp\+\s*aus\b|\btod\s*ev\b|\(\d{4}-\d{2}-\d{2}\s+\d{2}:\d{2}:\d{2}\)/i;
  const hkRe =
    /\b(?:bein\s*sports\s*(?:hk|hong\s*kong)|bein.*hong\s*kong|hong\s*kong|hkg|tvb|jade|pearl|viutv|viu\s*tv|rthk|hoy\s*tv|phoenix\s*hk)\b/i;
  const hkPrefixRe = /(?:^|[\s|\[:(])hk\s*(?:[|:\-\])]|$)/i;
  const hkCjkRe = /粵語|廣東話|香港|翡翠台?|明珠台?|無線|無綫|有線|鳳凰香港|港台/;
  const twRe =
    /\b(?:dazn\s*(?:tw|taiwan|taiwán)|elta(?:\s*sports|\s*tv)?|hami\s*video|chunghwa|mod.*(?:taiwan|tw)|eleven\s*sports\s*tw|videoland|tvbs|ttv|ctv|cts|ftv|ebc|cti|set\s*tv|pts|taiwan|taiwán|twn)\b/i;
  const twPrefixRe = /(?:^|[\s|\[:(])tw\s*(?:[|:\-\])]|$)/i;
  const twCjkRe = /愛爾達|愛爾達體育|繁體|台灣|臺灣|緯來|博斯|台視|中視|華視|民視|三立|東森|中天|公視|年代|壹電視|非凡/;
  const zhRe =
    /\b(?:cctv|cgtn|gdty|fyzq|migu|btv\s*\d+|beijing\s*tv|btv\s*sports?|tjtv|mandarin|china|chinese|chn|hunan|zhejiang|jiangsu|dragon\s*tv|phoenix\s*(?:tv|chinese)|shanghai|guangdong|beijing|shenzhen|anhui|sichuan|shandong|great\s*wall)\b/i;
  const zhPrefixRe = /(?:^|[\s|\[:(])(?:cn|chn)\s*[|:\-\])]/i;
  const zhCjkRe = /中文|汉语|漢語|國語|国语|央视|央視|卫视|衛視|风云足球|广东体育|五星体育|北京体育|天津体育|上海体育|东方|湖南|浙江|江苏|广东|咪咕|中国/;

  const explicitAsianItem =
    /(?:^|[\s|\[:(])(?:hk|tw|hkg|twn|cn|chn)\s*[|:\-\])]/i.test(itemHay) ||
    /\b(?:hong\s*kong|taiwan|taiwán|elta\s*sports?|hami\s*video|migu|cctv|cgtn|tvb|viutv|rthk|hoy\s*tv)\b|[\u4e00-\u9fff]/.test(
      itemHay
    );
  const explicitNonAsianPrefix =
    nonAsianBroadcastLeakRe.test(hay) ||
    /^\s*(?:\[[a-z]{2,3}\]|\|?(?:ca|pl|fr|de|it|es|uk|gb|ie|us|usa|pt|br|ar|ru|rus|gr|tr|nl|be|ro|bg|th|af|eg|in|pk|mx|co|cl|ch|bh|bd|cz|car|sw|dk|no|se|fi|au|nz|za|ae|sa|qa|kw|ua|hu|sk|rs|hr|al|mk|ba|si)\|?[\s:|\-]|rus:)/i.test(
      itemName
    ) ||
    /\b(?:canada|greece|russia2?|poland|thailand|turkish|netherland|dstv|bangladesh|switzerland|caribbean|czech|uk:\s*now\s*tv|gb\|\s*now\s*tv)\b/i.test(
      categoryName
    );

  const isHkItem = hkRe.test(itemHay) || hkPrefixRe.test(itemHay) || hkCjkRe.test(itemHay);
  const isTwItem = twRe.test(itemHay) || twPrefixRe.test(itemHay) || twCjkRe.test(itemHay);
  const isZhItem = zhRe.test(itemHay) || zhPrefixRe.test(itemHay) || zhCjkRe.test(itemHay);

  if (!nonAsianBroadcastLeakRe.test(hay) && (!explicitNonAsianPrefix || explicitAsianItem)) {
    if (isHkItem && !isTwItem) return 'HK';
    if (isTwItem && !isHkItem) return 'TW';
    if (isZhItem && !isHkItem && !isTwItem) return 'ZH';

    if (!explicitNonAsianPrefix) {
      if (hkRe.test(hay) || hkPrefixRe.test(hay) || hkCjkRe.test(hay)) {
        return 'HK';
      }
      if (twRe.test(hay) || twPrefixRe.test(hay) || twCjkRe.test(hay)) {
        return 'TW';
      }
      if (zhRe.test(hay) || zhPrefixRe.test(hay) || zhCjkRe.test(hay)) {
        return 'ZH';
      }
    }
  }
  if (/\b(?:vose|subtitul|sub\s*esp|dual\s*sub)\b/i.test(hay)) return 'VOSE';
  if (/\b(?:cat|catala|català|tv3|324|esport3|sx3|super3)\b/i.test(hay)) return 'CAT';
  if (/\b(?:lat|latino|latin|mex|mexico|méxico|arg|argentina|col|colombia|chile|peru|perú)\b|(?:\|?\s*la\s*\|)/i.test(hay)) return 'LAT';
  if (/\b(?:esp|españa|espana|castellano|spain)\b|(?:^|[\s|\[])es(?:[\s|:\-\]])/i.test(hay)) return 'ES';
  if (/\b(?:eng|english|uk|usa|us|united\s*states|united\s*kingdom|bbc|itv|sky\s*sports|tnt\s*sports)\b|(?:^|[\s|\[])(?:en|uk|us)(?:[\s|:\-\]])/i.test(hay)) return 'EN';
  if (/\b(?:fr|france|french|français|francais|canal\+|tf1|bein\s*sports\s*fr|rmc)\b|(?:^|[\s|\[])fr(?:[\s|:\-\]])/i.test(hay)) return 'FR';
  if (/\b(?:pt|portugal|portugues|português|brasil|brazil|sport\s*tv|eleven\s*pt)\b|(?:^|[\s|\[])(?:pt|br)(?:[\s|:\-\]])/i.test(hay)) return 'PT';
  if (/\b(?:ar|arab|arabic|arabe|árabe|mena|maroc|maghreb|mbc|shahid|ssc)\b|(?:^|[\s|\[])ar(?:[\s|:\-\]])/i.test(hay)) return 'AR';
  if (/\b(?:it|italy|italia|italian|rai|mediaset|sky\s*sport\s*it)\b|(?:^|[\s|\[])it(?:[\s|:\-\]])/i.test(hay)) return 'IT';
  if (/\b(?:de|germany|deutsch|deutschland|dach|zdf|ard)\b|(?:^|[\s|\[])de(?:[\s|:\-\]])/i.test(hay)) return 'DE';
  if (
    /^\s*(?:\[[a-z]{2,3}\]|\|?(?:se|sw|swe|dk|no|fi|nl|be|pl|ru|rus|gr|tr|ro|bg|hu|cz|sk|hr|rs|al|ua|th|in|pk|af|ir)\|?[\s:|\-])/i.test(
      itemName
    ) ||
    /\b(?:nordic|scandi|scandinavia|swedish|svenska|sverige|norway|norsk|danish|dansk|finnish|suomi|dutch|nederland|holland|polish|polska|poland|turkish|turkiye|türkiye|greek|greece|russian|russia|romanian|romania|hungarian|czech|balkan|ex-yu|ukraine|hindi|indian|punjabi)\b/i.test(
      hay
    )
  ) {
    return 'OTHER';
  }
  return 'ES';
}

export function inferProviderQualityMeta(itemName: string, categoryName = ''): ProviderQualityMeta {
  const hay = `${itemName} ${categoryName}`.toLowerCase();
  if (/\b(?:4k|uhd|2160p?|ultra\s*hd)\b/i.test(hay)) {
    return { qualityLabel: '4K UHD', score: 400, tier: '4k' };
  }
  if (/\b(?:fhd|1080p?|full\s*hd|raw|hevc|h\.?265|bluray|remux)\b/i.test(hay)) {
    return { qualityLabel: '1080p FHD', score: 300, tier: 'fhd' };
  }
  if (/\b(?:hd|720p?)\b/i.test(hay)) {
    return { qualityLabel: '720p HD', score: 200, tier: 'hd' };
  }
  if (/\b(?:sd|480p?|360p?|lq)\b/i.test(hay)) {
    return { qualityLabel: 'SD', score: 100, tier: 'sd' };
  }
  return { qualityLabel: 'HD', score: 160, tier: 'hd' };
}

export function inferProviderChannelCountryAndCategory(
  name: string,
  categoryName: string,
  lang: ProviderTrackLang
): { countryCode: string; category: TdtCategory } {
  const hay = `${categoryName} ${name}`.toLowerCase();
  const isAsianSportsKeyword =
    /\b(?:sport|deporte|now\s*sports|now\s*tv|now\s*player|now\s*63\d|now\s*64\d|elta|hami\s*video|dazn\s*(?:tw|taiwan)|bein|eleven\s*sports|fox\s*sports|espn|nba|golf|tennis|horseracing)\b/i.test(
      hay
    ) || /體育|体育|運動|运动|緯來體育|緯來育樂|博斯|愛爾達|高爾夫|賽馬/.test(hay);
  const isHkTwSport =
    ((lang === 'HK' || lang === 'TW') && isAsianSportsKeyword) ||
    /\b(?:now\s*sports|now\s*player|elta(?:\s*sports|\s*tv)?|hami\s*video|dazn\s*(?:tw|taiwan)|bein.*(?:hk|hong\s*kong))\b/i.test(
      hay
    );
  const isChinaSport =
    lang === 'ZH' &&
    (/\b(?:cctv\s*5|cctv5|cctv\s*16|cctv16|gdty|fyzq|migu|btv\s*6|tjtv5|sport|football|soccer)\b/i.test(
      hay
    ) ||
      /体育|足球|风云|五星体育|咪咕|奥林匹克/.test(hay));
  const isSports =
    /\b(?:sport|deporte|deportes|futbol|fútbol|laliga|la\s*liga|dazn|movistar\s*liga|champions|uefa|bein|espn|fox\s*sports|sky\s*sports|tnt\s*sports|f1|formula|motogp|eurosport|nba|ufc|boxeo|tenis|golf)\b/i.test(
      hay
    );
  const isCinema = /\b(?:cine|pelicula|película|movie|cinema|series|estreno|hollywood|hbo|tnt|axn|warner|syfy|fox)\b/i.test(hay) || /電影|电影|劇集|剧集|戲劇|戏剧/.test(hay);
  const isDocs = /\b(?:docu|documental|discovery|national\s*geographic|natgeo|historia|caza|pesca|viajar)\b/i.test(hay) || /紀錄|纪录|探索|地理|歷史|历史/.test(hay);
  const isKids = /\b(?:kids|infantil|disney|nick|cartoon|boing|clan|super3|sx3|baby)\b/i.test(hay) || /少兒|少儿|卡通|兒童|儿童|動漫|动漫/.test(hay);

  let category: TdtCategory = 'entretenimiento';
  if (isHkTwSport) category = 'hk_tw_sports';
  else if (isChinaSport) category = 'china_football';
  else if (/\b(?:movistar|m\+\s*liga|m\.\s*laliga|vamos)\b/i.test(hay)) category = 'movistar';
  else if (/\bdazn\b/i.test(hay)) category = 'dazn';
  else if (/\bbein\b/i.test(hay) && lang === 'AR') category = 'bein_arabic';
  else if (/\bbein\b/i.test(hay)) category = 'beinsports';
  else if (/\bespn\b/i.test(hay)) category = 'espn';
  else if (isSports) category = 'noticias_deportes';
  else if (isCinema) category = 'cine_series';
  else if (isDocs) category = 'documentales';
  else if (isKids) category = 'infantil_autonomicas';

  const countryCodeMap: Record<ProviderTrackLang, string> = {
    ES: 'ES',
    CAT: 'ES',
    VOSE: 'ES',
    LAT: 'LAT',
    EN: /\b(?:usa|us|espn|fox|cnn)\b/i.test(hay) ? 'US' : 'GB',
    FR: 'FR',
    PT: 'PT',
    AR: 'MA',
    IT: 'IT',
    DE: 'DE',
    HK: 'HK',
    TW: 'TW',
    ZH: 'CN',
    OTHER: 'INT',
  };

  return {
    countryCode: countryCodeMap[lang] || 'ES',
    category,
  };
}
