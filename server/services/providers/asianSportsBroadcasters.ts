/**
 * @module server/services/providers/asianSportsBroadcasters
 * @description Official Hong Kong & Taiwan football broadcaster registry (Now TV/Now Sports,
 * Now Player, beIN SPORTS Hong Kong, beIN SPORTS CONNECT HK, DAZN Taiwán, ELTA Sports 1-4,
 * ELTA TV, Hami Video, Chunghwa MOD) hydrated exclusively with real streams from connected servers.
 */
import type { TrackRecord } from '../../extractors/httpHelpers.ts';
import type { SpanishTdtChannel } from '../../../src/typesMediaAndSports.ts';
import {
  findWarmSportsChannelTracks,
  getAllWarmProviderCatalogs,
  inferProviderQualityMeta,
  inferProviderTrackLang,
  normalizeProviderSearchText,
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
}

export const HONG_KONG_AND_TAIWAN_BROADCASTER_DEFS: AsianBroadcasterDef[] = [
  // Hong Kong
  {
    id: 'hk-now-player',
    region: 'HK',
    lang: 'HK',
    displayName: 'Now Player',
    shortMark: 'NOWP',
    brandTone: '#BE123C',
    rightsSummary: 'Plataforma streaming oficial (web y app) de Now TV · Directo y diferido',
    keywords: ['now player', 'nowtv player', 'now sports'],
    matchRegex: /\bnow\s*(?:tv\s*)?player\b/i,
  },
  {
    id: 'hk-now-sports',
    region: 'HK',
    lang: 'HK',
    displayName: 'Now TV (Now Sports)',
    shortMark: 'NOW',
    brandTone: '#E11D48',
    rightsSummary: 'LaLiga completa y Champions League vía beIN Sports · Hong Kong',
    keywords: ['now sports', 'now tv', 'now630', 'now 630', 'now 631', 'now 632', 'now 633', 'now 643'],
    matchRegex: /\bnow\s*(?:tv|sports|63\d|64\d)\b/i,
  },
  {
    id: 'hk-bein-connect',
    region: 'HK',
    lang: 'HK',
    displayName: 'beIN SPORTS CONNECT Hong Kong',
    shortMark: 'BEINC',
    brandTone: '#6D28D9',
    rightsSummary: 'Streaming online UEFA Champions League en directo · Hong Kong',
    keywords: ['bein sports connect hk', 'bein connect hk', 'bein sports connect hong kong', 'bein hk'],
    matchRegex: /\bbein\s*sports?\s*connect\b.*\b(?:hk|hong\s*kong)\b/i,
  },
  {
    id: 'hk-bein-sports',
    region: 'HK',
    lang: 'HK',
    displayName: 'beIN SPORTS Hong Kong',
    shortMark: 'BEIN',
    brandTone: '#7C3AED',
    rightsSummary: 'Derechos UEFA Champions League en Hong Kong',
    keywords: ['bein sports hk', 'bein sports hong kong', 'bein hk', 'bein sports 1 hk', 'bein sports 2 hk', 'now 638'],
    matchRegex: /\bbein\s*sports\b(?!\s*connect).*\b(?:hk|hong\s*kong|now)\b|\bnow\s*638\b/i,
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
  },
];

export function matchAsianBroadcasterDef(name: string): AsianBroadcasterDef | null {
  const clean = String(name || '').trim();
  if (!clean) return null;
  for (const def of HONG_KONG_AND_TAIWAN_BROADCASTER_DEFS) {
    if (def.matchRegex.test(clean)) return def;
  }
  const byId = (id: string) =>
    HONG_KONG_AND_TAIWAN_BROADCASTER_DEFS.find((d) => d.id === id) || null;
  const low = clean.toLowerCase();
  if (/\bnow\b/.test(low) && /\bsports|tv|player\b/.test(low)) return byId('hk-now-sports');
  if (/\bbein\b/.test(low)) return byId('hk-bein-sports');
  if (/\belta\b/.test(low)) return byId('tw-elta-1');
  if (/\bhami\b/.test(low)) return byId('tw-hami-video');
  if (/\bmod\b/.test(low)) return byId('tw-chunghwa-mod');
  return null;
}

export function findWarmAsianBroadcasterTracks(
  broadcasterName: string,
  matchId: string,
  regionHint?: 'HK' | 'TW'
): TrackRecord[] {
  const matchedDef = matchAsianBroadcasterDef(broadcasterName);
  const keywords = matchedDef
    ? matchedDef.keywords
    : [broadcasterName.trim()].filter((k) => k.length >= 2);
  const region = matchedDef?.region || regionHint || 'HK';
  const rawTracks = findWarmSportsChannelTracks(keywords, [region, 'HK', 'TW'], 4);

  return rawTracks.map((tr, idx) => ({
    ...tr,
    id: `${matchId}-${region.toLowerCase()}-${matchedDef?.id || 'asian'}-${idx}`,
    lang: region,
    label: matchedDef
      ? `${matchedDef.displayName} · ${tr.quality || 'HD'}`
      : `${broadcasterName} · ${tr.quality || 'HD'}`,
  }));
}

const NORMALIZED_HK_TW_KEYWORDS = new Map<string, string[]>(
  HONG_KONG_AND_TAIWAN_BROADCASTER_DEFS.map((def) => [
    def.id,
    def.keywords.map((kw) => normalizeProviderSearchText(kw)).filter(Boolean),
  ])
);

let hydratedHkTwCache: { sig: string; ts: number; channels: SpanishTdtChannel[] } | null = null;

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
      const hay = `${item.categoryName} ${item.name}`;
      const lang = (item.langTag as string) || inferProviderTrackLang(item.categoryName, item.name);
      let matchedDef = HONG_KONG_AND_TAIWAN_BROADCASTER_DEFS.find((def) => def.matchRegex.test(hay));
      if (!matchedDef && (lang === 'HK' || lang === 'TW' || /now|elta|hami|chunghwa|bein|dazn|hk|tw|taiwan|hong/i.test(hay))) {
        const normHay = normalizeProviderSearchText(hay);
        matchedDef = HONG_KONG_AND_TAIWAN_BROADCASTER_DEFS.find((def) => {
          const kws = NORMALIZED_HK_TW_KEYWORDS.get(def.id) || [];
          return kws.some((kw) => normHay.includes(kw));
        });
      }
      if (!matchedDef && lang !== 'HK' && lang !== 'TW') continue;

      const resolvedDef: AsianBroadcasterDef =
        matchedDef ||
        (HONG_KONG_AND_TAIWAN_BROADCASTER_DEFS.find((d) =>
          d.id === (lang === 'TW' ? 'tw-dazn' : 'hk-now-sports')
        ) || HONG_KONG_AND_TAIWAN_BROADCASTER_DEFS[0]);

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
      if (deduped.length >= 12) break;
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
