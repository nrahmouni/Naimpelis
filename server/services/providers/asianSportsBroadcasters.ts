/**
 * @module server/services/providers/asianSportsBroadcasters
 * @description Official Hong Kong & Taiwan football broadcaster registry (Now TV / Now Sports,
 * Now Player, beIN SPORTS Hong Kong, beIN SPORTS CONNECT HK, DAZN Taiwán, ELTA Sports 1-4,
 * ELTA TV, Hami Video, Chunghwa MOD) hydrated exclusively with real streams from connected servers,
 * plus unified CHINA SPORT aggregator combining Hong Kong, Taiwán, and China channels.
 */
import type { TrackRecord } from '../../extractors/httpHelpers.ts';
import type { SpanishTdtChannel, StreamTrack, TdtCategory } from '../../../src/typesMediaAndSports.ts';
import { getHydratedChinaLiveChannels } from '../../extractors/chineseSports.ts';
import {
  findWarmSportsChannelTracks,
  getAllWarmProviderCatalogs,
  inferProviderQualityMeta,
  inferProviderTrackLang,
  normalizeAsianChannelGroupingKey,
  waitForWarmCatalogs,
} from './xtreamMultiProviderService.ts';

export interface AsianBroadcasterDef {
  id: string;
  region: 'HK' | 'TW';
  lang: 'HK' | 'TW';
  displayName: string;
  shortMark: string;
  brandTone: string;
  rightsSummary: string;
  keywords: string[];
  matchRegex: RegExp;
  carriageFallbackIds?: string[];
}

export const EXCLUDED_NON_ASIAN_NOW_RE =
  /\b(?:uk|gb|ie)\s*[:|]\s*now\s*tv\b|\bsky\s*(?:cinema|sports)\b|\bnow\s*(?:cinema|entertainment|kids|atlantic|comedy|documentaries|greats|sci-fi|action|thriller|romance)\b/i;

export const HONG_KONG_AND_TAIWAN_BROADCASTER_DEFS: AsianBroadcasterDef[] = [
  // Hong Kong
  {
    id: 'hk-now-sports',
    region: 'HK',
    lang: 'HK',
    displayName: 'Now TV (Now Sports)',
    shortMark: 'NOWSP',
    brandTone: '#EA580C',
    rightsSummary: 'Derechos completos de LaLiga e incluye señal beIN Sports para Champions League · Hong Kong',
    keywords: [
      'now sports',
      'now sports 1',
      'now sports 2',
      'now sports 3',
      'now sports 4',
      'now sports 5',
      'now sports 6',
      'now sports premier',
      'now tv hk',
      'now 620',
      'now 621',
      'now 630',
      'now 631',
      'now 632',
      'now 633',
      'now 634',
      'now 635',
    ],
    matchRegex:
      /\bnow\s*(?:sports?|premier|epl|football|tv\s*\(?\s*now\s*sports|tv\s*hk|62\d|63[0-79])\b|\bhk\b.*\bnow\s*(?:tv|sports?|62\d|63\d)\b/i,
  },
  {
    id: 'hk-now-player',
    region: 'HK',
    lang: 'HK',
    displayName: 'Now Player',
    shortMark: 'NOWPL',
    brandTone: '#F97316',
    rightsSummary: 'Plataforma streaming oficial (web y app) de Now TV para directo y diferido · Hong Kong',
    keywords: ['now player', 'now player hk', 'now sports', 'now tv hk'],
    matchRegex: /\bnow\s*player\b/i,
    carriageFallbackIds: ['hk-now-sports'],
  },
  {
    id: 'hk-bein-connect',
    region: 'HK',
    lang: 'HK',
    displayName: 'beIN SPORTS CONNECT Hong Kong',
    shortMark: 'BEINC',
    brandTone: '#6D28D9',
    rightsSummary: 'Plataforma streaming online UEFA Champions League en directo · Hong Kong',
    keywords: ['bein sports connect hk', 'bein connect hk', 'bein sports connect hong kong', 'bein hk'],
    matchRegex: /\bbein\s*sports?\s*connect\b.*\b(?:hk|hong\s*kong)\b/i,
    carriageFallbackIds: ['hk-bein-sports'],
  },
  {
    id: 'hk-bein-sports',
    region: 'HK',
    lang: 'HK',
    displayName: 'beIN SPORTS Hong Kong',
    shortMark: 'BEIN',
    brandTone: '#7C3AED',
    rightsSummary: 'Cadena deportiva propietaria de los derechos de la UEFA Champions League · Hong Kong',
    keywords: ['bein sports hk', 'bein sports hong kong', 'bein hk', 'bein sports 1 hk', 'bein sports 2 hk', 'now 638'],
    matchRegex: /\bbein\s*sports?\b(?!\s*connect).*\b(?:hk|hong\s*kong|now)\b|\bnow\s*638\b/i,
  },

  // Taiwán
  {
    id: 'tw-dazn',
    region: 'TW',
    lang: 'TW',
    displayName: 'DAZN Taiwán',
    shortMark: 'DAZN',
    brandTone: '#F59E0B',
    rightsSummary: 'Todos los partidos de LaLiga en directo y bajo demanda · Taiwán',
    keywords: ['dazn taiwan', 'dazn tw', 'dazn 1 tw', 'dazn 2 tw'],
    matchRegex: /\bdazn\b.*\b(?:tw|taiwan|taiw[aá]n)\b/i,
  },
  {
    id: 'tw-elta-1',
    region: 'TW',
    lang: 'TW',
    displayName: 'ELTA Sports 1',
    shortMark: 'ELTA1',
    brandTone: '#0284C7',
    rightsSummary: 'LaLiga y UEFA Champions League · Taiwán',
    keywords: ['elta sports 1', 'elta sport 1', 'elta 1', '愛爾達體育1', '爱尔达体育1'],
    matchRegex: /\belta(?:\s*sports?)?\s*1\b|愛爾達體育\s*1|爱尔达体育\s*1/i,
  },
  {
    id: 'tw-elta-2',
    region: 'TW',
    lang: 'TW',
    displayName: 'ELTA Sports 2',
    shortMark: 'ELTA2',
    brandTone: '#0284C7',
    rightsSummary: 'LaLiga y UEFA Champions League · Taiwán',
    keywords: ['elta sports 2', 'elta sport 2', 'elta 2', '愛爾達體育2', '爱尔达体育2'],
    matchRegex: /\belta(?:\s*sports?)?\s*2\b|愛爾達體育\s*2|爱尔达体育\s*2/i,
  },
  {
    id: 'tw-elta-3',
    region: 'TW',
    lang: 'TW',
    displayName: 'ELTA Sports 3',
    shortMark: 'ELTA3',
    brandTone: '#0284C7',
    rightsSummary: 'LaLiga y UEFA Champions League · Taiwán',
    keywords: ['elta sports 3', 'elta sport 3', 'elta 3', '愛爾達體育3', '爱尔达体育3'],
    matchRegex: /\belta(?:\s*sports?)?\s*3\b|愛爾達體育\s*3|爱尔达体育\s*3/i,
  },
  {
    id: 'tw-elta-4',
    region: 'TW',
    lang: 'TW',
    displayName: 'ELTA Sports 4',
    shortMark: 'ELTA4',
    brandTone: '#0284C7',
    rightsSummary: 'LaLiga y UEFA Champions League · Taiwán',
    keywords: ['elta sports 4', 'elta sport 4', 'elta 4', '愛爾達體育4', '爱尔达体育4'],
    matchRegex: /\belta(?:\s*sports?)?\s*4\b|愛爾達體育\s*4|爱尔达体育\s*4/i,
  },
  {
    id: 'tw-elta-tv',
    region: 'TW',
    lang: 'TW',
    displayName: 'ELTA TV',
    shortMark: 'ELTATV',
    brandTone: '#0369A1',
    rightsSummary: 'Plataforma streaming oficial (web y app) de ELTA Sports · Taiwán',
    keywords: ['elta tv', 'elta sports', '愛爾達'],
    matchRegex: /\belta\s*tv\b|\belta\s*sports?\b|愛爾達/i,
    carriageFallbackIds: ['tw-elta-1', 'tw-elta-2', 'tw-elta-3', 'tw-elta-4'],
  },
  {
    id: 'tw-hami-video',
    region: 'TW',
    lang: 'TW',
    displayName: 'Hami Video',
    shortMark: 'HAMI',
    brandTone: '#0EA5E9',
    rightsSummary: 'Chunghwa Telecom streaming retransmitiendo ELTA Sports (LaLiga y Champions)',
    keywords: ['hami video', 'hamivideo', 'hami', 'elta sports'],
    matchRegex: /\bhami\s*video\b/i,
    carriageFallbackIds: ['tw-elta-1', 'tw-elta-2', 'tw-elta-3', 'tw-elta-4'],
  },
  {
    id: 'tw-chunghwa-mod',
    region: 'TW',
    lang: 'TW',
    displayName: 'MOD (Multimedia on Demand)',
    shortMark: 'MOD',
    brandTone: '#06B6D4',
    rightsSummary: 'IPTV Chunghwa Telecom con canales ELTA Sports (LaLiga y Champions)',
    keywords: ['chunghwa mod', 'mod taiwan', 'multimedia on demand', 'elta sports'],
    matchRegex: /\bmod\b.*\b(?:tw|taiwan|chunghwa|elta)\b|\bmultimedia\s*on\s*demand\b/i,
    carriageFallbackIds: ['tw-elta-1', 'tw-elta-2', 'tw-elta-3', 'tw-elta-4'],
  },
];

export function matchAsianBroadcasterDef(name: string): AsianBroadcasterDef | null {
  const clean = String(name || '').trim();
  if (!clean) return null;
  if (EXCLUDED_NON_ASIAN_NOW_RE.test(clean)) return null;
  for (const def of HONG_KONG_AND_TAIWAN_BROADCASTER_DEFS) {
    if (def.matchRegex.test(clean)) return def;
  }
  const byId = (id: string) =>
    HONG_KONG_AND_TAIWAN_BROADCASTER_DEFS.find((d) => d.id === id) || null;
  const low = clean.toLowerCase();
  if (/\bnow\s*player\b/.test(low)) return byId('hk-now-player');
  if (/\bnow\b/.test(low)) return byId('hk-now-sports');
  if (/\bbein\b/.test(low)) return byId('hk-bein-sports');
  if (/\bdazn\b/.test(low)) return byId('tw-dazn');
  if (/\belta\b|愛爾達|爱尔达/.test(low)) return byId('tw-elta-1');
  if (/\bhami\b/.test(low)) return byId('tw-hami-video');
  if (/\bmod\b/.test(low)) return byId('tw-chunghwa-mod');
  return null;
}

export function findWarmAsianBroadcasterTracks(
  broadcasterName: string,
  matchId: string,
  regionHint?: 'HK' | 'TW'
): TrackRecord[] {
  if (EXCLUDED_NON_ASIAN_NOW_RE.test(broadcasterName)) return [];
  const matchedDef = matchAsianBroadcasterDef(broadcasterName);
  const keywords = matchedDef
    ? matchedDef.keywords
    : [broadcasterName.trim()].filter((k) => k.length >= 2);
  const region = matchedDef?.region || regionHint || 'HK';
  const rawTracks = findWarmSportsChannelTracks(keywords, [region, 'HK', 'TW'], 6);

  return rawTracks.map((tr, idx) => ({
    ...tr,
    id: `${matchId}-${region.toLowerCase()}-${matchedDef?.id || 'asian'}-${idx}`,
    lang: region,
    label: matchedDef
      ? `${matchedDef.displayName} · ${tr.quality || 'HD'}`
      : `${broadcasterName} · ${tr.quality || 'HD'}`,
  }));
}

function escapeRegExp(raw: string): string {
  return raw.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

const HK_TW_KEYWORD_REGEXES = new Map<string, RegExp[]>(
  HONG_KONG_AND_TAIWAN_BROADCASTER_DEFS.map((def) => [
    def.id,
    def.keywords
      .map((kw) => kw.trim().toLowerCase())
      .filter((kw) => kw.length >= 3)
      .map((kw) =>
        /[\u4e00-\u9fff]/.test(kw)
          ? new RegExp(escapeRegExp(kw), 'i')
          : new RegExp(`(?:^|\\b)${escapeRegExp(kw).replace(/\\s+/g, '\\s+')}(?:\\b|$)`, 'i')
      ),
  ])
);

const HK_TW_BROADCASTER_ITEM_RE =
  /\b(?:now\s*(?:sports?|player|premier|62\d|63\d)|bein.*(?:hk|hong\s*kong)|elta(?:\s*sports|\s*tv)?|hami\s*video|dazn.*(?:tw|taiwan)|chunghwa|mod.*(?:tw|taiwan)|eleven\s*sports.*tw|videoland|tvb|viutv|viu\s*tv|rthk|hoy\s*tv|tvbs|ttv|ctv|cts|ftv|ebc|cti|set\s*tv|pts|hong\s*kong|taiwan|taiwán)\b|(?:^|[\s|\[:(])(?:hk|tw|hkg|twn)\s*(?:[|:\-\])]|$)|香港|翡翠|明珠|無線|無綫|有線|港台|粵語|廣東話|台灣|臺灣|愛爾達|緯來|博斯|台視|中視|華視|民視|三立|東森|中天|公視|年代|繁體/i;

const HK_TW_SPORTS_RE =
  /\b(?:sport|sports|now\s*(?:sports?|player|premier|62\d|63\d)|elta|hami\s*video|dazn|bein|eleven|fox\s*sports|espn|nba|golf|tennis|racing|horseracing|mod.*sports)\b|體育|体育|運動|运动|緯來體育|緯來育樂|博斯|愛爾達|高爾夫|賽馬/i;

const DIVIDER_BANNER_RE = /[▼●★◆■►]{2}|---.*---|\*{3,}|={3,}/;
const PPV_EVENT_OR_FOREIGN_CHANNEL_RE =
  /\bsky\s*cinema\b|\bsky\s*sports\b|\b(?:gb|uk|ie)\s*[:|]\s*now\s*tv\b|\btv4\s*play\b|\bprime\s*us\b|\bdazn\s*(?:ca|us|be)\b|\bp\+\s*aus\b|\btod\s*ev\b|\(\d{4}-\d{2}-\d{2}\s+\d{2}:\d{2}:\d{2}\)|\b(?:vs\.?|@)\b.*\b(?:am|pm|202\d)\b|\buk:\s*now\s*tv\b/i;
const NON_HK_TW_PREFIX_RE =
  /^\s*(?:\[[A-Z]{2,3}\]|\|?(?:CA|PL|FR|DE|IT|ES|UK|GB|IE|US|USA|PT|BR|AR|RU|RUS|GR|TR|NL|BE|RO|BG|TH|AF|EG|IN|PK|MX|CO|CL|CH|BH|BD|CZ|CAR|SW|DK|NO|SE|FI|AU|NZ|ZA|AE|SA|QA|KW|UA|HU|SK|RS|HR|AL|MK|BA|SI|BEIN\s*(?:AR|FR|TR|US|ES|EN))\|?[\s:|\-])|\b(?:CANADA|GREECE|RUSSIA|POLAND|THAILAND|ARABIC|TURKISH|NETHERLAND|FRANCE|SPAIN|ESPANA|GERMANY|ITALY|PORTUGAL|DSTV|BRASIL|SWITZERLAND|CARIBBEAN|BANGLADESH|CZECH)\b/i;
const EXPLICIT_HK_TW_NAME_RE =
  /(?:^|[\s|\[:(])(?:hk|tw|hkg|twn)\s*[|:\-\])]/i;
const EXPLICIT_HK_TW_BRAND_RE =
  /\b(?:hong\s*kong|taiwan|taiwán|now\s*sports?|now\s*player|elta\s*sports?|hami\s*video|viutv|rthk|hoy\s*tv)\b|香港|台灣|臺灣|愛爾達|翡翠|明珠|緯來|博斯/i;

const ADULT_EXCLUDE_RE = /\b(?:adult|xxx|18\+|porn|erotic|sexy)\b/i;

let hydratedHkTwCache: { sig: string; ts: number; channels: SpanishTdtChannel[] } | null = null;
let allHkTwCatalogCache: { sig: string; ts: number; channels: SpanishTdtChannel[] } | null = null;

export function getHydratedHkTwLiveChannels(): SpanishTdtChannel[] {
  const catalogs = getAllWarmProviderCatalogs();
  if (catalogs.length === 0) return [];

  const catalogSig = catalogs
    .map((c) => `${c.providerId}:${c.syncedAt || 0}:${c.liveStreams.length}`)
    .join('|');
  if (hydratedHkTwCache && hydratedHkTwCache.sig === catalogSig && Date.now() - hydratedHkTwCache.ts < 3 * 60 * 1000) {
    return hydratedHkTwCache.channels;
  }

  const buckets = new Map<
    string,
    {
      def: AsianBroadcasterDef;
      tracks: Array<{ score: number; track: TrackRecord; logo?: string; providerName: string }>;
    }
  >();

  for (const cat of catalogs) {
    for (const item of cat.liveStreams) {
      if (DIVIDER_BANNER_RE.test(item.name)) continue;
      const hay = `${item.categoryName} ${item.name}`;
      if (ADULT_EXCLUDE_RE.test(hay) || PPV_EVENT_OR_FOREIGN_CHANNEL_RE.test(hay) || EXCLUDED_NON_ASIAN_NOW_RE.test(hay)) continue;
      if (
        (NON_HK_TW_PREFIX_RE.test(item.name) || NON_HK_TW_PREFIX_RE.test(item.categoryName)) &&
        !EXPLICIT_HK_TW_NAME_RE.test(item.name) &&
        !EXPLICIT_HK_TW_BRAND_RE.test(item.name)
      ) {
        continue;
      }
      const lang = (item.langTag as string) || inferProviderTrackLang(item.categoryName, item.name);
      let matchedDef = HONG_KONG_AND_TAIWAN_BROADCASTER_DEFS.find((def) => def.matchRegex.test(hay));
      if (!matchedDef && (lang === 'HK' || lang === 'TW' || /\b(?:now|elta|hami|chunghwa|bein|dazn|hk|tw|taiwan|hong)\b/i.test(hay))) {
        const cleanHay = hay.replace(/[|[\]():\-_]+/g, ' ').replace(/\s+/g, ' ').toLowerCase();
        matchedDef = HONG_KONG_AND_TAIWAN_BROADCASTER_DEFS.find((def) => {
          const regexes = HK_TW_KEYWORD_REGEXES.get(def.id) || [];
          return regexes.some((rx) => rx.test(cleanHay));
        });
      }
      // Only group into flagship sports broadcasters when the stream actually matches that broadcaster;
      // unmatched general HK/TW TV channels (TVB, RTHK, TVBS, etc.) belong as individual channels below.
      if (!matchedDef) continue;
      const resolvedDef = matchedDef;

      const quality = inferProviderQualityMeta(item.name, item.categoryName);
      const bucket = buckets.get(resolvedDef.id) || { def: resolvedDef, tracks: [] };
      bucket.tracks.push({
        score: quality.score,
        logo: item.logo || undefined,
        providerName: item.providerName,
        track: {
          id: `hktw-${item.id}`,
          label: `${item.name.replace(/^\[[^\]]+\]\s*/g, '').trim()} · ${item.providerName}`,
          lang: resolvedDef.lang,
          quality: quality.qualityLabel,
          sourceUrl: item.playbackUrl,
          resolvedStreamUrl: item.playbackUrl,
          resolverType: 'tdt_hls',
        },
      });
      buckets.set(resolvedDef.id, bucket);
    }
  }

  const out: SpanishTdtChannel[] = [];
  let dialCursor = 880;
  for (const { def, tracks } of buckets.values()) {
    if (tracks.length === 0) continue;
    tracks.sort((a, b) => b.score - a.score);
    const deduped: TrackRecord[] = [];
    const seenUrl = new Set<string>();
    for (const t of tracks) {
      if (seenUrl.has(t.track.sourceUrl)) continue;
      seenUrl.add(t.track.sourceUrl);
      deduped.push(t.track);
      if (deduped.length >= 16) break;
    }
    const lead = tracks[0];
    out.push({
      id: `live-${def.id}`,
      dial: dialCursor++,
      name: def.displayName,
      shortMark: def.shortMark,
      brandTone: def.brandTone,
      logoUrl: lead.logo,
      network: `${def.region === 'HK' ? 'Hong Kong' : 'Taiwán'} · ${lead.track.quality || 'HD'}`,
      category: 'hk_tw_sports',
      quality: lead.track.quality || 'HD',
      description: def.rightsSummary,
      countryCode: def.region,
      sourceHub: 'xtream',
      channels: deduped,
    });
  }

  hydratedHkTwCache = {
    sig: catalogSig,
    ts: Date.now(),
    channels: out,
  };
  return out;
}

export async function getAllServerHkTwLiveChannels(opts?: {
  query?: string;
  ensureWarm?: boolean;
}): Promise<SpanishTdtChannel[]> {
  const catalogs = opts?.ensureWarm
    ? await waitForWarmCatalogs(2800)
    : getAllWarmProviderCatalogs();
  if (catalogs.length === 0) return [];

  const catalogSig = catalogs
    .map((c) => `${c.providerId}:${c.syncedAt || 0}:${c.liveStreams.length}`)
    .join('|');

  let fullList: SpanishTdtChannel[];
  if (
    allHkTwCatalogCache &&
    allHkTwCatalogCache.sig === catalogSig &&
    Date.now() - allHkTwCatalogCache.ts < 3 * 60 * 1000
  ) {
    fullList = allHkTwCatalogCache.channels;
  } else {
    const flagshipChannels = getHydratedHkTwLiveChannels();
    const flagshipNames = new Set(
      flagshipChannels.map((c) => normalizeAsianChannelGroupingKey(c.name))
    );

    interface ChannelBucket {
      key: string;
      region: 'HK' | 'TW';
      isSports: boolean;
      bestScore: number;
      bestName: string;
      bestCategoryName: string;
      bestLogo?: string;
      bestProviderName: string;
      bestQualityLabel: string;
      tracks: Array<{ score: number; track: TrackRecord }>;
    }

    const grouped = new Map<string, ChannelBucket>();

    for (const cat of catalogs) {
      for (const item of cat.liveStreams) {
        if (DIVIDER_BANNER_RE.test(item.name)) continue;
        const hay = `${item.categoryName} ${item.name}`;
        if (ADULT_EXCLUDE_RE.test(hay) || PPV_EVENT_OR_FOREIGN_CHANNEL_RE.test(hay) || EXCLUDED_NON_ASIAN_NOW_RE.test(hay)) continue;
        if (
          (NON_HK_TW_PREFIX_RE.test(item.name) || NON_HK_TW_PREFIX_RE.test(item.categoryName)) &&
          !EXPLICIT_HK_TW_NAME_RE.test(item.name) &&
          !EXPLICIT_HK_TW_BRAND_RE.test(item.name)
        ) {
          continue;
        }

        const inferredLang =
          (item.langTag as string) || inferProviderTrackLang(item.categoryName, item.name);
        const matchesHkTw =
          inferredLang === 'HK' ||
          inferredLang === 'TW' ||
          HK_TW_BROADCASTER_ITEM_RE.test(hay);
        if (!matchesHkTw) continue;

        const nameHay = ` ${item.name} `;
        const twPattern =
          /\b(?:taiwan|taiwán|twn|elta|hami|chunghwa|mod|videoland|tvbs|ttv|ctv|cts|ftv|ebc|cti|set\s*tv|pts|eleven\s*sports\s*tw|dazn\s*tw)\b|(?:^|[\s|\[:(])tw\s*(?:[|:\-\])]|$)|台灣|臺灣|愛爾達|緯來|博斯|台視|中視|華視|民視|三立|東森|中天|公視|繁體/i;
        const hkPattern =
          /\b(?:hong\s*kong|hkg|now\s*(?:sports?|player|premier|tv|62\d|63\d)|bein.*(?:hk|now)|tvb|jade|pearl|viutv|viu\s*tv|rthk|hoy\s*tv)\b|(?:^|[\s|\[:(])hk\s*(?:[|:\-\])]|$)|香港|翡翠|明珠|無線|無綫|港台|粵語/i;

        let region: 'HK' | 'TW';
        if (hkPattern.test(nameHay) && !twPattern.test(nameHay)) {
          region = 'HK';
        } else if (twPattern.test(nameHay) && !hkPattern.test(nameHay)) {
          region = 'TW';
        } else {
          region = inferredLang === 'TW' || twPattern.test(hay) ? 'TW' : 'HK';
        }
        const normName = normalizeAsianChannelGroupingKey(item.name);
        if (!normName || normName.length < 2) continue;

        const quality = inferProviderQualityMeta(item.name, item.categoryName);
        const isSports = HK_TW_SPORTS_RE.test(hay);
        const cleanDisplayName =
          item.name
            .replace(/^\s*(?:\[[^\]]{1,20}\]|\|[^|]{1,18}\|)\s*/g, '')
            .replace(/^\s*(?:(?:HK|TW|CN|CHN|HKG|TWN|SG|MY|ME|AS|EU|US|UK|GB|IE|ES)\s*[|:\-–]+\s*)+/i, '')
            .replace(/^\s*astro\s+/i, '')
            .trim() || item.name;
        const score = (isSports ? 1200 : 400) + quality.score;
        const bucketKey = `${region}:${normName}`;

        const track: TrackRecord = {
          id: `hktw-srv-${item.id}`,
          label: `${cleanDisplayName} · ${item.providerName} · ${quality.qualityLabel}`,
          lang: region,
          quality: quality.qualityLabel,
          sourceUrl: item.playbackUrl,
          resolvedStreamUrl: item.playbackUrl,
          resolverType: 'tdt_hls',
        };

        const existing = grouped.get(bucketKey);
        if (!existing) {
          grouped.set(bucketKey, {
            key: bucketKey,
            region,
            isSports,
            bestScore: score,
            bestName: cleanDisplayName,
            bestCategoryName: item.categoryName,
            bestLogo: item.logo || undefined,
            bestProviderName: item.providerName,
            bestQualityLabel: quality.qualityLabel,
            tracks: [{ score, track }],
          });
        } else {
          existing.isSports = existing.isSports || isSports;
          existing.tracks.push({ score, track });
          if (score > existing.bestScore) {
            existing.bestScore = score;
            existing.bestName = cleanDisplayName;
            existing.bestCategoryName = item.categoryName;
            if (item.logo) existing.bestLogo = item.logo;
            existing.bestProviderName = item.providerName;
            existing.bestQualityLabel = quality.qualityLabel;
          }
        }
      }
    }

    const individualChannels: SpanishTdtChannel[] = [];
    let dialCursor = 900;
    const sortedBuckets = Array.from(grouped.values()).sort(
      (a, b) =>
        Number(b.isSports) - Number(a.isSports) ||
        b.bestScore - a.bestScore ||
        b.tracks.length - a.tracks.length
    );

    for (const bucket of sortedBuckets) {
      const cleanNorm = normalizeAsianChannelGroupingKey(bucket.bestName);
      if (flagshipNames.has(cleanNorm)) continue;

      bucket.tracks.sort((a, b) => b.score - a.score);
      const dedupedTracks: TrackRecord[] = [];
      const seenUrls = new Set<string>();
      for (const entry of bucket.tracks) {
        if (seenUrls.has(entry.track.sourceUrl)) continue;
        seenUrls.add(entry.track.sourceUrl);
        dedupedTracks.push(entry.track);
        if (dedupedTracks.length >= 16) break;
      }

      const hay = `${bucket.bestCategoryName} ${bucket.bestName}`.toLowerCase();
      let category: TdtCategory = bucket.isSports ? 'hk_tw_sports' : 'entretenimiento';
      if (!bucket.isSports) {
        if (/\b(?:cine|movie|cinema|series)\b|電影|劇集|戲劇/.test(hay)) category = 'cine_series';
        else if (/\b(?:docu|discovery|natgeo|history)\b|紀錄|地理|探索/.test(hay)) category = 'documentales';
        else if (/\b(?:kids|cartoon|disney|anime)\b|兒童|少兒|動漫/.test(hay)) category = 'infantil_autonomicas';
      }

      const cleanMark = bucket.bestName
        .replace(/[^A-Za-z0-9\u4e00-\u9fff]/g, '')
        .slice(0, 4)
        .toUpperCase();

      individualChannels.push({
        id: `hktw-${bucket.region.toLowerCase()}-${bucket.key.replace(/[^a-z0-9\u4e00-\u9fff]+/g, '-').slice(0, 42)}-${dialCursor}`,
        dial: dialCursor++,
        name: bucket.bestName,
        shortMark: cleanMark || bucket.region,
        brandTone: bucket.isSports
          ? bucket.region === 'HK'
            ? '#E11D48'
            : '#0284C7'
          : '#0EA5E9',
        logoUrl: bucket.bestLogo,
        network: `${bucket.region === 'HK' ? 'Hong Kong' : 'Taiwán'} · ${bucket.bestProviderName}`,
        category,
        quality: bucket.bestQualityLabel,
        description: `${bucket.region === 'HK' ? 'Hong Kong' : 'Taiwán'} · ${bucket.bestCategoryName || 'Directo'} · ${dedupedTracks.length} fuente${dedupedTracks.length > 1 ? 's' : ''}`,
        countryCode: bucket.region,
        sourceHub: 'xtream',
        channels: dedupedTracks,
      });
    }

    fullList = [...flagshipChannels, ...individualChannels];
    allHkTwCatalogCache = {
      sig: catalogSig,
      ts: Date.now(),
      channels: fullList,
    };
  }

  const q = normalizeAsianChannelGroupingKey(opts?.query || '');
  if (!q) return fullList;
  return fullList.filter((ch) => {
    const hay = `${ch.name} ${ch.network || ''} ${ch.description || ''} ${ch.shortMark || ''}`.toLowerCase();
    return hay.includes(q) || normalizeAsianChannelGroupingKey(hay).includes(q);
  });
}

export interface UnifiedChinaSportResult {
  channels: SpanishTdtChannel[];
  hk: SpanishTdtChannel[];
  tw: SpanishTdtChannel[];
  cn: SpanishTdtChannel[];
  counts: {
    all: number;
    hk: number;
    tw: number;
    cn: number;
  };
}

export async function getUnifiedChinaSportChannels(opts?: {
  query?: string;
  region?: 'ALL' | 'HK' | 'TW' | 'CN';
  ensureWarm?: boolean;
}): Promise<UnifiedChinaSportResult> {
  const ensureWarm = opts?.ensureWarm !== false;
  const [allHkTw, allChina] = await Promise.all([
    getAllServerHkTwLiveChannels({ ensureWarm }).catch(() => [] as SpanishTdtChannel[]),
    getHydratedChinaLiveChannels({ ensureWarm }).catch(() => [] as SpanishTdtChannel[]),
  ]);

  const byId = new Map<string, SpanishTdtChannel>();
  for (const ch of allHkTw) {
    byId.set(ch.id, ch);
  }

  // Ensure every requested HK & Taiwan flagship broadcaster card exists in CHINA SPORT,
  // sharing legitimate carriage feeds (e.g. Hami Video / MOD -> ELTA Sports, Now Player -> Now Sports)
  // when direct standalone server entries aren't separately named yet.
  const flagshipChannels: SpanishTdtChannel[] = [];
  let flagshipDial = 870;
  for (const def of HONG_KONG_AND_TAIWAN_BROADCASTER_DEFS) {
    const liveId = `live-${def.id}`;
    const direct = byId.get(liveId);
    if (direct && direct.channels.length > 0) {
      flagshipChannels.push(direct);
      continue;
    }

    const carriageTracks: StreamTrack[] = [];
    if (Array.isArray(def.carriageFallbackIds)) {
      for (const fallbackDefId of def.carriageFallbackIds) {
        const fbCh = byId.get(`live-${fallbackDefId}`);
        if (fbCh?.channels?.length) {
          for (const tr of fbCh.channels) {
            carriageTracks.push({
              ...tr,
              id: `${def.id}-${tr.id}`,
              label: `${def.displayName} · ${tr.label}`,
            });
          }
        }
      }
    }

    const dedupedTracks: StreamTrack[] = [];
    const seenUrls = new Set<string>();
    for (const tr of carriageTracks) {
      if (!tr.sourceUrl || seenUrls.has(tr.sourceUrl)) continue;
      seenUrls.add(tr.sourceUrl);
      dedupedTracks.push(tr);
      if (dedupedTracks.length >= 12) break;
    }

    flagshipChannels.push({
      id: liveId,
      dial: direct?.dial || flagshipDial++,
      name: def.displayName,
      shortMark: def.shortMark,
      brandTone: def.brandTone,
      logoUrl: direct?.logoUrl,
      network: `${def.region === 'HK' ? 'Hong Kong' : 'Taiwán'} · ${
        dedupedTracks.length > 0 ? dedupedTracks[0].quality || 'HD' : 'Oficial'
      }`,
      category: 'hk_tw_sports',
      quality: dedupedTracks[0]?.quality || 'HD',
      description: def.rightsSummary,
      countryCode: def.region,
      sourceHub: 'xtream',
      channels: dedupedTracks,
    });
  }

  const flagshipIds = new Set(flagshipChannels.map((c) => c.id));
  const extraHkTwSports = allHkTw.filter(
    (ch) => !flagshipIds.has(ch.id) && (ch.category === 'hk_tw_sports' || HK_TW_SPORTS_RE.test(`${ch.name} ${ch.description || ''}`))
  );

  const hkChannels = [
    ...flagshipChannels.filter((c) => c.countryCode === 'HK'),
    ...extraHkTwSports.filter((c) => c.countryCode === 'HK'),
  ];
  const twChannels = [
    ...flagshipChannels.filter((c) => c.countryCode === 'TW'),
    ...extraHkTwSports.filter((c) => c.countryCode === 'TW'),
  ];
  const cnSportsAndMain = allChina.filter(
    (ch) =>
      ch.category === 'china_football' ||
      /\bcctv[-\s]*5|\bcctv[-\s]*16|风云足球|广东体育|btv|天津体育|五星体育|劲爆体育|sport|体育|足球/i.test(
        `${ch.name} ${ch.network || ''} ${ch.description || ''}`
      )
  );
  const cnFallback = cnSportsAndMain.length > 0 ? cnSportsAndMain : allChina.slice(0, 48);

  const filterByQuery = (list: SpanishTdtChannel[]) => {
    const q = normalizeAsianChannelGroupingKey(opts?.query || '');
    if (!q) return list;
    return list.filter((ch) => {
      const hay = `${ch.name} ${ch.network || ''} ${ch.description || ''} ${ch.shortMark || ''}`.toLowerCase();
      return hay.includes(q) || normalizeAsianChannelGroupingKey(hay).includes(q);
    });
  };

  const hk = filterByQuery(hkChannels);
  const tw = filterByQuery(twChannels);
  const cn = filterByQuery(cnFallback);

  const reg = (opts?.region || 'ALL').toUpperCase();
  const combined =
    reg === 'HK'
      ? hk
      : reg === 'TW'
      ? tw
      : reg === 'CN'
      ? cn
      : [...hk, ...tw, ...cn];

  return {
    channels: combined,
    hk,
    tw,
    cn,
    counts: {
      all: hk.length + tw.length + cn.length,
      hk: hk.length,
      tw: tw.length,
      cn: cn.length,
    },
  };
}
