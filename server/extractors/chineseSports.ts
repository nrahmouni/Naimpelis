import { CN_IPTV_UA, type TrackRecord, curlGetText } from './httpHelpers.ts';
import type { SpanishTdtChannel, TdtCategory } from '../../src/typesMediaAndSports.ts';
import {
  getAllWarmProviderCatalogs,
  inferProviderQualityMeta,
  inferProviderTrackLang,
  normalizeAsianChannelGroupingKey,
  waitForWarmCatalogs,
} from '../services/providers/xtreamMultiProviderService.ts';
import { getCachedFamelackWorldChannels } from '../services/famelackIptvService.ts';

export interface ChineseFootballChannelDef {
  id: string;
  dial: number;
  name: string;
  shortMark: string;
  brandTone: string;
  logoUrl?: string;
  network: string;
  category: 'china_football';
  quality: string;
  description: string;
  channels: TrackRecord[];
}

/**
 * Native Chinese (Mandarin 中文 & Cantonese 粤语) Football & Sports Channels.
 * Every upstream feed below is verified to serve live H.264/AAC MPEG-TS segments
 * when proxied via `/api/hls-proxy` & `/api/ts-proxy` with `okhttp/4.12.0` UA.
 */
export const CHINESE_FOOTBALL_CHANNELS: ChineseFootballChannelDef[] = [
  {
    id: 'cn-cctv5',
    dial: 150,
    name: 'CCTV-5 体育 (中文 HD)',
    shortMark: 'CCTV5',
    brandTone: '#DC2626',
    logoUrl: 'https://raw.githubusercontent.com/fanmingming/live/main/tv/CCTV5.png',
    network: '央视体育 · 中文',
    category: 'china_football',
    quality: '1080p 中文',
    description:
      'CCTV-5 体育频道 · Emisión nativa en chino: UEFA Champions League (欧冠), LaLiga (西甲), Premier League (英超) y Mundial',
    channels: [
      {
        id: 'cn-cctv5-1',
        label: 'CCTV-5 HD · Señal Principal (中文)',
        lang: 'ZH',
        quality: '720p/1080p',
        sourceUrl: 'http://38.75.136.137:98/gslb/dsdqbv/cctv5hd.m3u8?auth=test20251009',
        resolverType: 'tdt_hls',
      },
    ],
  },
  {
    id: 'cn-fengyun-football',
    dial: 151,
    name: 'CCTV 风云足球 HD (欧冠/西甲/英超)',
    shortMark: '风云足球',
    brandTone: '#16A34A',
    logoUrl: 'https://raw.githubusercontent.com/fanmingming/live/main/tv/CCTV5.png',
    network: '央视风云 · 中文',
    category: 'china_football',
    quality: '1080p 中文',
    description:
      'Canal temático 24/7 de fútbol europeo en chino: 欧冠 Champions League, 西甲 LaLiga, 英超 Premier League y clásicos',
    channels: [
      {
        id: 'cn-fyzq-1',
        label: '风云足球 1080p · Señal Principal (中文)',
        lang: 'ZH',
        quality: '1080p',
        sourceUrl: 'http://38.75.136.137:98/gslb/dsdqpub/fyzq.m3u8?auth=testpub',
        resolverType: 'tdt_hls',
      },
      {
        id: 'cn-fyzq-2',
        label: '风云足球 1080p · Respaldo Node 2 (中文)',
        lang: 'ZH',
        quality: '1080p',
        sourceUrl: 'http://63.141.230.178:82/gslb/zbdq5.m3u8?id=fyzq',
        resolverType: 'tdt_hls',
      },
    ],
  },
  {
    id: 'cn-guangdong-sports',
    dial: 152,
    name: '广东体育 HD (英超/西甲/欧冠 粤语/中文)',
    shortMark: '广东体育',
    brandTone: '#2563EB',
    logoUrl: 'https://raw.githubusercontent.com/fanmingming/live/main/tv/GDTV3.png',
    network: '广东广播 · 粤/中文',
    category: 'china_football',
    quality: '720p 粤/中文',
    description:
      'Guangdong Sports en directo: Premier League (英超), LaLiga (西甲) y Champions League (欧冠) con narración en cantonés/mandarín',
    channels: [
      {
        id: 'cn-gdty-1',
        label: '广东体育 HD · Señal Principal (粤语/中文)',
        lang: 'ZH',
        quality: '720p',
        sourceUrl: 'http://38.75.136.137:98/gslb/dsdqpub/gdty.m3u8?auth=testpub',
        resolverType: 'tdt_hls',
      },
    ],
  },
  {
    id: 'cn-btv6-sports',
    dial: 153,
    name: '北京体育休闲 BTV-6 HD (英超/欧冠/西甲)',
    shortMark: 'BTV体育',
    brandTone: '#9333EA',
    logoUrl: 'https://raw.githubusercontent.com/BurningC4/tvg-logo/master/btv1.png',
    network: '北京广播 · 中文',
    category: 'china_football',
    quality: '720p 中文',
    description:
      'Beijing Sports BTV-6 en directo en chino: Premier League (英超), Champions League (欧冠), LaLiga (西甲) y Superliga China',
    channels: [
      {
        id: 'cn-btv6-1',
        label: '北京体育 BTV-6 HD · Señal Principal (中文)',
        lang: 'ZH',
        quality: '720p',
        sourceUrl: 'http://38.75.136.137:98/gslb/dsdqpub/btv6.m3u8?auth=testpub',
        resolverType: 'tdt_hls',
      },
    ],
  },
  {
    id: 'cn-cctv5plus',
    dial: 154,
    name: 'CCTV-5+ 体育赛事 (中文 HD)',
    shortMark: 'CCTV5+',
    brandTone: '#B91C1C',
    logoUrl: 'https://raw.githubusercontent.com/fanmingming/live/main/tv/CCTV5%2B.png',
    network: '央视体育+ · 中文',
    category: 'china_football',
    quality: '720p 中文',
    description:
      'CCTV-5+ 体育赛事频道 · Segunda señal de la televisión estatal china para Champions League (欧冠), 西甲, 英超 y torneos internacionales',
    channels: [
      {
        id: 'cn-cctv5p-1',
        label: 'CCTV-5+ HD · Señal Principal (中文)',
        lang: 'ZH',
        quality: '720p',
        sourceUrl: 'http://38.75.136.137:98/gslb/dsdqbv/cctv5p.m3u8?auth=test20251009',
        resolverType: 'tdt_hls',
      },
    ],
  },
  {
    id: 'cn-tianjin-sports',
    dial: 155,
    name: '天津体育 HD (中超/欧冠/英超 中文)',
    shortMark: '天津体育',
    brandTone: '#0284C7',
    logoUrl: 'https://raw.githubusercontent.com/fanmingming/live/main/tv/tianjin.png',
    network: '天津广播 · 中文',
    category: 'china_football',
    quality: '720p 中文',
    description:
      'Tianjin TV-5 Sports en directo: Champions League (欧冠), Premier League (英超), LaLiga (西甲) y Superliga China (中超)',
    channels: [
      {
        id: 'cn-tjty-1',
        label: '天津体育 HD · Señal Principal (中文)',
        lang: 'ZH',
        quality: '720p',
        sourceUrl: 'http://38.75.136.137:98/gslb/dsdqpub/tjtv5.m3u8?auth=testpub',
        resolverType: 'tdt_hls',
      },
      {
        id: 'cn-tjty-2',
        label: '天津体育 HD · Respaldo Node 2 (中文)',
        lang: 'ZH',
        quality: '720p',
        sourceUrl: 'http://63.141.230.178:82/gslb/zbdq5.m3u8?id=tjtv5',
        resolverType: 'tdt_hls',
      },
    ],
  },
  {
    id: 'cn-cctv16',
    dial: 156,
    name: 'CCTV-16 奥林匹克 HD (中文)',
    shortMark: 'CCTV16',
    brandTone: '#E11D48',
    logoUrl: 'https://raw.githubusercontent.com/fanmingming/live/main/tv/CCTV16.png',
    network: '央视奥林匹克 · 中文',
    category: 'china_football',
    quality: '720p 中文',
    description:
      'CCTV-16 央视奥林匹克频道 · Competiciones olímpicas, torneos FIFA/UEFA y multideporte 24/7 en chino',
    channels: [
      {
        id: 'cn-cctv16-1',
        label: 'CCTV-16 HD · Señal Principal (中文)',
        lang: 'ZH',
        quality: '720p',
        sourceUrl: 'http://38.75.136.137:98/gslb/dsdqbv/cctv16hd.m3u8?auth=test20251009',
        resolverType: 'tdt_hls',
      },
    ],
  },
  {
    id: 'cn-cctv-golf',
    dial: 157,
    name: 'CCTV 高尔夫网球 HD (Golf & Tennis)',
    shortMark: '高尔夫网球',
    brandTone: '#059669',
    network: '央视体育 · 中文',
    category: 'china_football',
    quality: '1080p 中文',
    description: 'CCTV 高尔夫·网球 1080p · Golf, ATP/WTA Tenis y torneos internacionales en directo',
    channels: [
      {
        id: 'cn-gefwq-1',
        label: 'CCTV 高尔夫网球 1080p (中文)',
        lang: 'ZH',
        quality: '1080p',
        sourceUrl: 'http://38.75.136.137:98/gslb/dsdqpub/gefwq.m3u8?auth=testpub',
        resolverType: 'tdt_hls',
      },
    ],
  },
  {
    id: 'cn-cctv-billiards',
    dial: 158,
    name: 'CCTV 央视台球 HD (Snooker/Billiards)',
    shortMark: '央视台球',
    brandTone: '#0D9488',
    network: '央视台球 · 中文',
    category: 'china_football',
    quality: '1080p 中文',
    description: 'CCTV 央视台球 1080p · World Snooker Tour, 9-Ball y campeonatos en directo',
    channels: [
      {
        id: 'cn-ystq-1',
        label: 'CCTV 央视台球 1080p (中文)',
        lang: 'ZH',
        quality: '1080p',
        sourceUrl: 'http://38.75.136.137:98/gslb/dsdqpub/ystq.m3u8?auth=testpub',
        resolverType: 'tdt_hls',
      },
    ],
  },
];

export const VERIFIED_CHINA_GENERAL_CHANNELS: Array<{
  id: string;
  dial: number;
  name: string;
  shortMark: string;
  brandTone: string;
  network: string;
  category: TdtCategory;
  quality: string;
  description: string;
  url: string;
}> = [
  {
    id: 'cn-ver-cctv1',
    dial: 161,
    name: 'CCTV-1 综合 HD (China)',
    shortMark: 'CCTV1',
    brandTone: '#DC2626',
    network: '央视综合 · 中文',
    category: 'entretenimiento',
    quality: '720p',
    description: 'CCTV-1 General · Cadena principal nacional de China en directo',
    url: 'http://74.91.26.218:82/live/cctv1hd.m3u8',
  },
  {
    id: 'cn-ver-cctv3',
    dial: 162,
    name: 'CCTV-3 综艺 HD (Entretenimiento)',
    shortMark: 'CCTV3',
    brandTone: '#E11D48',
    network: '央视综艺 · 中文',
    category: 'entretenimiento',
    quality: '720p',
    description: 'CCTV-3 Variedades, galas y música en directo en chino',
    url: 'http://74.91.26.218:82/live/cctv3hd.m3u8',
  },
  {
    id: 'cn-ver-cctv6',
    dial: 163,
    name: 'CCTV-6 电影 HD (Cine China)',
    shortMark: 'CCTV6',
    brandTone: '#7C3AED',
    network: '央视电影 · 中文',
    category: 'cine_series',
    quality: '1080p',
    description: 'CCTV-6 Cine · Películas y estrenos 24/7 en 1080p',
    url: 'http://69.30.245.50/live/cctv6.m3u8',
  },
  {
    id: 'cn-ver-cctv8',
    dial: 164,
    name: 'CCTV-8 电视剧 HD (Series)',
    shortMark: 'CCTV8',
    brandTone: '#9333EA',
    network: '央视电视剧 · 中文',
    category: 'cine_series',
    quality: '720p',
    description: 'CCTV-8 Series y dramas chinos 24/7 en directo',
    url: 'http://74.91.26.218:82/live/cctv8hd.m3u8',
  },
  {
    id: 'cn-ver-cctv10',
    dial: 165,
    name: 'CCTV-10 科教 HD (Ciencia)',
    shortMark: 'CCTV10',
    brandTone: '#0284C7',
    network: '央视科教 · 中文',
    category: 'documentales',
    quality: '720p',
    description: 'CCTV-10 Ciencia, educación y documentales en directo',
    url: 'http://74.91.26.218:82/live/cctv10hd.m3u8',
  },
  {
    id: 'cn-ver-cctv13',
    dial: 166,
    name: 'CCTV-13 新闻 HD (Noticias)',
    shortMark: 'CCTV13',
    brandTone: '#B91C1C',
    network: '央视新闻 · 中文',
    category: 'entretenimiento',
    quality: '720p',
    description: 'CCTV-13 Noticias 24 horas en directo en mandarín',
    url: 'http://74.91.26.218:82/live/cctv13hd.m3u8',
  },
  {
    id: 'cn-ver-cctv14',
    dial: 167,
    name: 'CCTV-14 少儿 HD (Infantil)',
    shortMark: 'CCTV14',
    brandTone: '#F59E0B',
    network: '央视少儿 · 中文',
    category: 'infantil_autonomicas',
    quality: '1080p',
    description: 'CCTV-14 Infantil y animación 1080p en chino',
    url: 'http://74.91.26.218:82/live/cctv14hd.m3u8',
  },
  {
    id: 'cn-ver-cgtn-es',
    dial: 168,
    name: 'CGTN Español HD',
    shortMark: 'CGTNES',
    brandTone: '#DC2626',
    network: 'CGTN · Español',
    category: 'documentales',
    quality: '1080p',
    description: 'CGTN Español · Noticias, cultura y documentales de China en español',
    url: 'https://amg01314-cgtn-amg01314c3-rakuten-uk-1318.playouts.now.amagi.tv/cgtn-es-rakuten/playlist.m3u8',
  },
  {
    id: 'cn-ver-cgtn-doc',
    dial: 169,
    name: 'CGTN Documentary HD',
    shortMark: 'CGTNDOC',
    brandTone: '#0284C7',
    network: 'CGTN · Documentales',
    category: 'documentales',
    quality: '1080p',
    description: 'CGTN Documentary · Documentales de naturaleza, historia y cultura china',
    url: 'https://amg00405-rakutentv-cgtndocumentary-rakuten-0ql8j.amagi.tv/master.m3u8',
  },
];

export function getChineseFootballMultiplexCard() {
  return {
    id: 'mux-china-football',
    title: '中国体育直播 · 欧冠 · 西甲 · 英超 (CCTV-5 / 风云足球 / 广东体育 / BTV体育)',
    competition: 'Champions · LaLiga · Premier League (中文)',
    sport: 'soccer' as const,
    time: '直播 · 中文',
    isLive: true,
    is247Channel: true,
    channels: [
      {
        id: 'ch-cn-cctv5',
        label: 'CCTV-5 体育 HD (中文)',
        lang: 'ZH',
        quality: '1080p',
        sourceUrl: 'http://38.75.136.137:98/gslb/dsdqbv/cctv5hd.m3u8?auth=test20251009',
        resolverType: 'tdt_hls' as const,
      },
      {
        id: 'ch-cn-fyzq',
        label: 'CCTV 风云足球 1080p (欧冠/西甲/英超)',
        lang: 'ZH',
        quality: '1080p',
        sourceUrl: 'http://38.75.136.137:98/gslb/dsdqpub/fyzq.m3u8?auth=testpub',
        resolverType: 'tdt_hls' as const,
      },
      {
        id: 'ch-cn-gdty',
        label: '广东体育 HD (英超/西甲 粤/中文)',
        lang: 'ZH',
        quality: '720p',
        sourceUrl: 'http://38.75.136.137:98/gslb/dsdqpub/gdty.m3u8?auth=testpub',
        resolverType: 'tdt_hls' as const,
      },
      {
        id: 'ch-cn-btv6',
        label: '北京体育 BTV-6 HD (英超/欧冠 中文)',
        lang: 'ZH',
        quality: '720p',
        sourceUrl: 'http://38.75.136.137:98/gslb/dsdqpub/btv6.m3u8?auth=testpub',
        resolverType: 'tdt_hls' as const,
      },
      {
        id: 'ch-cn-cctv5p',
        label: 'CCTV-5+ 体育赛事 (中文)',
        lang: 'ZH',
        quality: '720p',
        sourceUrl: 'http://38.75.136.137:98/gslb/dsdqbv/cctv5p.m3u8?auth=test20251009',
        resolverType: 'tdt_hls' as const,
      },
      {
        id: 'ch-cn-tjty',
        label: '天津体育 HD (中文)',
        lang: 'ZH',
        quality: '720p',
        sourceUrl: 'http://38.75.136.137:98/gslb/dsdqpub/tjtv5.m3u8?auth=testpub',
        resolverType: 'tdt_hls' as const,
      },
    ],
  };
}

/**
 * Returns ordered native Chinese (`ZH`) football broadcast tracks for major football
 * competitions (UEFA Champions League, LaLiga, Premier League, Europa, FIFA/UEFA).
 */
export function getChineseFootballMatchTracks(
  leagueSlug: string,
  matchId: string,
  leagueName = ''
): TrackRecord[] {
  const slug = String(leagueSlug || '').toLowerCase();
  const lname = String(leagueName || '').toLowerCase();
  const isPremier =
    slug === 'eng.1' || slug === 'fotmob.47' || /\bpremier\s*league\b/.test(lname);
  const isLaLiga =
    slug === 'esp.1' ||
    slug === 'fotmob.87' ||
    (slug.includes('laliga') && !slug.includes('hypermotion') && !slug.includes('smartbank')) ||
    (/\bla\s*liga\b|\blaliga\b/.test(lname) && !/hypermotion|smartbank|femenin/i.test(lname));
  const isMajorEuropeanOrIntl =
    isPremier ||
    isLaLiga ||
    slug === 'uefa.champions' ||
    slug === 'fotmob.42' ||
    slug === 'uefa.europa' ||
    slug === 'fotmob.73' ||
    slug === 'uefa.europa.conf' ||
    slug === 'ita.1' ||
    slug === 'fotmob.55' ||
    slug === 'ger.1' ||
    slug === 'fotmob.54' ||
    slug === 'fra.1' ||
    slug === 'fotmob.53' ||
    slug.startsWith('uefa.') ||
    slug.startsWith('fifa.') ||
    /\b(?:champions\s*league|europa\s*league|serie\s*a|bundesliga|ligue\s*1|nations\s*league|world\s*cup)\b/.test(
      lname
    );

  if (!isMajorEuropeanOrIntl) return [];

  if (isPremier) {
    // Premier League (英超): 广东体育 (粤/中文) + CCTV 风云足球 + 北京体育 BTV-6 + CCTV-5
    return [
      {
        id: `${matchId}-zh-gdty`,
        label: '粤/中文 · 广东体育 HD (英超)',
        lang: 'ZH',
        quality: '720p',
        sourceUrl: 'http://38.75.136.137:98/gslb/dsdqpub/gdty.m3u8?auth=testpub',
        resolverType: 'tdt_hls',
      },
      {
        id: `${matchId}-zh-fyzq`,
        label: '中文直播 · 风云足球 1080p (英超)',
        lang: 'ZH',
        quality: '1080p',
        sourceUrl: 'http://38.75.136.137:98/gslb/dsdqpub/fyzq.m3u8?auth=testpub',
        resolverType: 'tdt_hls',
      },
      {
        id: `${matchId}-zh-btv6`,
        label: '中文直播 · 北京体育 BTV-6 HD',
        lang: 'ZH',
        quality: '720p',
        sourceUrl: 'http://38.75.136.137:98/gslb/dsdqpub/btv6.m3u8?auth=testpub',
        resolverType: 'tdt_hls',
      },
    ];
  }

  if (isLaLiga) {
    // LaLiga (西甲): CCTV-5 + 广东体育 + 风云足球
    return [
      {
        id: `${matchId}-zh-cctv5`,
        label: '中文直播 · CCTV-5 体育 HD (西甲)',
        lang: 'ZH',
        quality: '1080p',
        sourceUrl: 'http://38.75.136.137:98/gslb/dsdqbv/cctv5hd.m3u8?auth=test20251009',
        resolverType: 'tdt_hls',
      },
      {
        id: `${matchId}-zh-gdty`,
        label: '粤/中文 · 广东体育 HD (西甲)',
        lang: 'ZH',
        quality: '720p',
        sourceUrl: 'http://38.75.136.137:98/gslb/dsdqpub/gdty.m3u8?auth=testpub',
        resolverType: 'tdt_hls',
      },
      {
        id: `${matchId}-zh-fyzq`,
        label: '中文直播 · 风云足球 1080p',
        lang: 'ZH',
        quality: '1080p',
        sourceUrl: 'http://38.75.136.137:98/gslb/dsdqpub/fyzq.m3u8?auth=testpub',
        resolverType: 'tdt_hls',
      },
    ];
  }

  // UEFA Champions League (欧冠) & International
  return [
    {
      id: `${matchId}-zh-cctv5`,
      label: '中文直播 · CCTV-5 体育 HD (欧冠)',
      lang: 'ZH',
      quality: '1080p',
      sourceUrl: 'http://38.75.136.137:98/gslb/dsdqbv/cctv5hd.m3u8?auth=test20251009',
      resolverType: 'tdt_hls',
    },
    {
      id: `${matchId}-zh-cctv5p`,
      label: '中文直播 · CCTV-5+ 体育赛事',
      lang: 'ZH',
      quality: '720p',
      sourceUrl: 'http://38.75.136.137:98/gslb/dsdqbv/cctv5p.m3u8?auth=test20251009',
      resolverType: 'tdt_hls',
    },
    {
      id: `${matchId}-zh-fyzq`,
      label: '中文直播 · 风云足球 1080p (欧冠)',
      lang: 'ZH',
      quality: '1080p',
      sourceUrl: 'http://38.75.136.137:98/gslb/dsdqpub/fyzq.m3u8?auth=testpub',
      resolverType: 'tdt_hls',
    },
  ];
}

export interface KanqiuMatchSummary {
  time: string;
  competition: string;
  matchTitle: string;
  isLive: boolean;
}

let cachedKanqiu: { items: KanqiuMatchSummary[]; ts: number } | null = null;

export async function fetch88KanqiuSchedule(): Promise<KanqiuMatchSummary[]> {
  if (cachedKanqiu && Date.now() - cachedKanqiu.ts < 5 * 60 * 1000) {
    return cachedKanqiu.items;
  }
  try {
    const res = await curlGetText(
      'https://www.88kanqiu.one/',
      { 'User-Agent': CN_IPTV_UA },
      4,
      true
    );
    const html = res.text || '';
    const rows = html.match(/<li[^>]*class="[^"]*list-group-item[^"]*"[\s\S]*?<\/li>/gi) || [];
    const items: KanqiuMatchSummary[] = [];
    for (const r of rows) {
      const text = r.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
      const m = text.match(/^(\d{2}:\d{2})\s+(\S+)\s+(.+?)(?:\s+(直播中|未开始))?$/);
      if (!m) continue;
      if (!/(英超|西甲|欧冠|欧联|欧协|意甲|德甲|法甲|中超|欧国联|世预赛|足球|女足)/.test(m[2])) {
        continue;
      }
      items.push({
        time: m[1],
        competition: m[2],
        matchTitle: m[3].trim(),
        isLive: m[4] === '直播中',
      });
    }
    cachedKanqiu = { items, ts: Date.now() };
    return items;
  } catch {
    return cachedKanqiu?.items || [];
  }
}

const CHINA_CHANNEL_RE =
  /\b(?:cctv|cgtn|gdty|fyzq|migu|btv\s*\d+|beijing\s*tv|btv\s*sports?|tjtv|china|chinese|chn|hunan|zhejiang|jiangsu|dragon\s*tv|phoenix\s*(?:tv|chinese)|shanghai|guangdong|beijing|shenzhen|anhui|sichuan|shandong|great\s*wall)\b|(?:^|[\s|\[:(])cn\s*[|:\-\])]|中文|汉语|国语|央视|央視|卫视|卫視|风云足球|广东体育|五星体育|北京体育|天津体育|上海体育|东方卫视|湖南卫视|浙江卫视|江苏卫视|广东|咪咕|中国/i;

const CHINA_SPORTS_RE =
  /\b(?:cctv\s*5|cctv5|cctv\s*16|cctv16|gdty|fyzq|migu|btv\s*6|tjtv5|sport|sports|football|soccer|tennis|golf|nba|cba)\b|体育|足球|风云|五星体育|咪咕|奥林匹克/i;

const ADULT_EXCLUDE_RE = /\b(?:adult|xxx|18\+|porn|erotic|sexy)\b/i;
const DIVIDER_BANNER_RE = /[▼●★◆■►]{2}|---.*---|\*{3,}|={3,}/;
const PPV_EVENT_OR_FOREIGN_CN_RE =
  /\bsky\s*sports\b|\b(?:gb|uk|ie)\s*[:|]\s*now\s*tv\b|\bcn\s*(?:english|arabic|french|turk|kids|hd|fhd)\b|cartoon\s*network|\bk\s*::?\s*cn\b|\bdazn\s*(?:ca|us|be)\b|\bp\+\s*aus\b|\btod\s*ev\b|\bprime\s*us\b|\btv4\s*play\b|\(\d{4}-\d{2}-\d{2}\s+\d{2}:\d{2}:\d{2}\)/i;
const NON_CHINA_PREFIX_RE =
  /^\s*(?:\[[A-Z]{2,3}\]|\|?(?:PL|FR|DE|IT|ES|UK|GB|IE|US|PT|BR|AR|RU|RUS|GR|TR|NL|BE|RO|BG|TH|AF|EG|IN|PK|MX|CO|CL|BD|BH|CH|CAR|CZ|SW|DK|NO|SE|FI|SG|AU|NZ|ZA|AE|SA|QA|KW|UA|HU|SK|RS|HR|AL|MK|BA|SI)\|?[\s:|\-]|Rus:)|\b(?:GREECE|RUSSIA2?|POLAND|THAILAND|ARABIC|TURKISH|NETHERLAND|FRANCE|SPAIN|ESPANA|GERMANY|ITALY|PORTUGAL|DSTV|BRASIL|BANGLADESH|SWITZERLAND|CARIBBEAN|CZECH)\b/i;
const EXPLICIT_CN_NAME_RE =
  /(?:^|[\s|\[:(])(?:cn|chn)\s*[|:\-\])]|中文|汉语|国语|央视|央視|卫视|卫視|风云足球|广东体育|五星体育|北京体育|天津体育|上海体育|中国/i;

let hydratedChinaCache: { sig: string; ts: number; channels: SpanishTdtChannel[] } | null = null;

export async function getHydratedChinaLiveChannels(opts?: {
  query?: string;
  ensureWarm?: boolean;
}): Promise<SpanishTdtChannel[]> {
  const catalogs = opts?.ensureWarm
    ? await waitForWarmCatalogs(2800)
    : getAllWarmProviderCatalogs();
  const famelackCn = getCachedFamelackWorldChannels().filter(
    (ch) => (ch.countryCode || '').toUpperCase() === 'CN'
  );

  const catalogSig = `${catalogs
    .map((c) => `${c.providerId}:${c.syncedAt || 0}:${c.liveStreams.length}`)
    .join('|')}::famelack:${famelackCn.length}`;

  let fullList: SpanishTdtChannel[];
  if (
    hydratedChinaCache &&
    hydratedChinaCache.sig === catalogSig &&
    Date.now() - hydratedChinaCache.ts < 3 * 60 * 1000
  ) {
    fullList = hydratedChinaCache.channels;
  } else {
    interface ChinaBucket {
      key: string;
      isSports: boolean;
      isCctv: boolean;
      bestScore: number;
      bestName: string;
      bestShortMark: string;
      bestBrandTone: string;
      bestNetwork: string;
      bestCategoryName: string;
      bestDescription: string;
      bestLogo?: string;
      bestQualityLabel: string;
      curatedId?: string;
      curatedDial?: number;
      tracks: Array<{ score: number; track: TrackRecord }>;
    }

    const buckets = new Map<string, ChinaBucket>();

    const canonicalizeChinaName = (raw: string): string => {
      const cleaned = String(raw || '')
        .normalize('NFKC')
        .replace(/[\u200B-\u200D\uFEFF]/g, '')
        .replace(/^\s*(?:\[[^\]]{1,20}\]|\|[^|]{1,18}\|)\s*/g, '')
        .replace(/^\s*(?:(?:CN|CHN|HK|TW|SG|MY|ME|AS|EU|US|UK|GB|IE|ES)\s*[|:\-–]+\s*)+/i, '')
        .replace(/^\s*astro\s+/i, '')
        .trim();
      const low = cleaned.toLowerCase();
      if (/cctv[\s\-]*5\+|cctv5p/.test(low)) return 'cctv 5 plus';
      if (/cctv[\s\-]*5(?!\d|\+)/.test(low)) return 'cctv 5';
      if (/cctv[\s\-]*16/.test(low)) return 'cctv 16';
      if (/cctv[\s\-]*4k/.test(low)) return 'cctv 4k';
      if (/cctv[\s\-]*4(?!\d|k)/.test(low)) return 'cctv 4';
      if (/cctv[\s\-]*(?:9|news)/.test(low)) return 'cctv news cgtn';
      if (/cgtn\s*doc/.test(low)) return 'cgtn documentary';
      if (/cgtn\s*fran/.test(low)) return 'cgtn francais';
      if (/\bcgtn\b/.test(low)) return 'cgtn';
      if (/phoenix\s*chinese|凤凰卫视中文/.test(low)) return 'phoenix chinese channel';
      if (/风云足球|fyzq/.test(low)) return '风云足球';
      if (/广东体育|gdty/.test(low)) return '广东体育';
      if (/北京体育|btv[\s\-]*6/.test(low)) return '北京体育 btv 6';
      if (/天津体育|tjtv[\s\-]*5/.test(low)) return '天津体育';
      return normalizeAsianChannelGroupingKey(cleaned);
    };

    // 1. Seed curated verified Mainland Chinese Sports channels first
    for (const curated of CHINESE_FOOTBALL_CHANNELS) {
      const key = canonicalizeChinaName(curated.name);
      buckets.set(key, {
        key,
        isSports: true,
        isCctv: /cctv/i.test(curated.name),
        bestScore: 2000,
        bestName: curated.name,
        bestShortMark: curated.shortMark,
        bestBrandTone: curated.brandTone,
        bestNetwork: curated.network,
        bestCategoryName: '体育 · Deportes China',
        bestDescription: curated.description,
        bestLogo: curated.logoUrl,
        bestQualityLabel: curated.quality,
        curatedId: curated.id,
        curatedDial: curated.dial,
        tracks: curated.channels.map((tr, idx) => ({
          score: 1800 - idx * 20,
          track: { ...tr },
        })),
      });
    }

    // 2. Hydrate from all 11 warm Xtream servers
    for (const cat of catalogs) {
      for (const item of cat.liveStreams) {
        if (DIVIDER_BANNER_RE.test(item.name)) continue;
        const hay = `${item.categoryName} ${item.name}`;
        if (ADULT_EXCLUDE_RE.test(hay) || PPV_EVENT_OR_FOREIGN_CN_RE.test(hay)) continue;
        if (
          (NON_CHINA_PREFIX_RE.test(item.name) || NON_CHINA_PREFIX_RE.test(item.categoryName)) &&
          !EXPLICIT_CN_NAME_RE.test(item.name)
        ) {
          continue;
        }

        const lang = (item.langTag as string) || inferProviderTrackLang(item.categoryName, item.name);
        if (lang === 'HK' || lang === 'TW') continue;
        if (lang !== 'ZH' && !CHINA_CHANNEL_RE.test(hay)) continue;

        const key = canonicalizeChinaName(item.name);
        if (!key || key.length < 2) continue;

        const quality = inferProviderQualityMeta(item.name, item.categoryName);
        const isSports = CHINA_SPORTS_RE.test(hay);
        const isCctv = /\bcctv|cgtn\b|央视|央視/i.test(hay);
        const cleanDisplayName =
          item.name
            .replace(/^\s*(?:\[[^\]]{1,20}\]|\|[^|]{1,18}\|)\s*/g, '')
            .replace(/^\s*(?:(?:CN|CHN|HK|TW|SG|MY|ME|AS|EU|US|UK|GB|IE|ES)\s*[|:\-–]+\s*)+/i, '')
            .replace(/^\s*astro\s+/i, '')
            .trim() || item.name;
        const score = (isSports ? 1200 : isCctv ? 800 : 400) + quality.score;

        const track: TrackRecord = {
          id: `cn-srv-${item.id}`,
          label: `${cleanDisplayName} · ${item.providerName} · ${quality.qualityLabel}`,
          lang: 'ZH',
          quality: quality.qualityLabel,
          sourceUrl: item.playbackUrl,
          resolvedStreamUrl: item.playbackUrl,
          resolverType: 'tdt_hls',
        };

        const existing = buckets.get(key);
        if (!existing) {
          const cleanMark = cleanDisplayName
            .replace(/[^A-Za-z0-9\u4e00-\u9fff]/g, '')
            .slice(0, 4)
            .toUpperCase();
          buckets.set(key, {
            key,
            isSports,
            isCctv,
            bestScore: score,
            bestName: cleanDisplayName,
            bestShortMark: cleanMark || 'CN',
            bestBrandTone: isSports ? '#DC2626' : isCctv ? '#B91C1C' : '#EA580C',
            bestNetwork: `China · ${item.providerName}`,
            bestCategoryName: item.categoryName || 'China TV',
            bestDescription: `China · ${item.categoryName || 'Emisión en chino'}`,
            bestLogo: item.logo || undefined,
            bestQualityLabel: quality.qualityLabel,
            tracks: [{ score, track }],
          });
        } else {
          existing.isSports = existing.isSports || isSports;
          existing.isCctv = existing.isCctv || isCctv;
          existing.tracks.push({ score, track });
          if (!existing.curatedId && score > existing.bestScore) {
            existing.bestScore = score;
            existing.bestName = cleanDisplayName;
            existing.bestNetwork = `China · ${item.providerName}`;
            existing.bestCategoryName = item.categoryName || existing.bestCategoryName;
            if (item.logo) existing.bestLogo = item.logo;
            existing.bestQualityLabel = quality.qualityLabel;
          } else if (!existing.bestLogo && item.logo) {
            existing.bestLogo = item.logo;
          }
        }
      }
    }

    // 3. Merge verified working Mainland China general/documentary/cinema feeds
    for (const vCh of VERIFIED_CHINA_GENERAL_CHANNELS) {
      const key = canonicalizeChinaName(vCh.name);
      if (!key) continue;
      const track: TrackRecord = {
        id: `${vCh.id}-tr`,
        label: `${vCh.name} · ${vCh.quality}`,
        lang: 'ZH',
        quality: vCh.quality,
        sourceUrl: vCh.url,
        resolverType: 'tdt_hls',
      };
      const existing = buckets.get(key);
      if (!existing) {
        buckets.set(key, {
          key,
          isSports: false,
          isCctv: /cctv|cgtn/i.test(vCh.name),
          bestScore: 950,
          bestName: vCh.name,
          bestShortMark: vCh.shortMark,
          bestBrandTone: vCh.brandTone,
          bestNetwork: vCh.network,
          bestCategoryName: vCh.category,
          bestDescription: vCh.description,
          bestQualityLabel: vCh.quality,
          curatedId: vCh.id,
          curatedDial: vCh.dial,
          tracks: [{ score: 950, track }],
        });
      } else {
        existing.tracks.unshift({ score: 950, track });
      }
    }

    // 4. Merge existing Famelack/iptv-org China public TV channels
    for (const fCh of famelackCn) {
      const hay = `${fCh.network || ''} ${fCh.name}`;
      if (ADULT_EXCLUDE_RE.test(hay)) continue;
      const key = canonicalizeChinaName(fCh.name);
      if (!key || key.length < 2) continue;
      const isSports = CHINA_SPORTS_RE.test(hay);
      const isCctv = /\bcctv|cgtn\b/i.test(hay);
      const incomingTracks = (fCh.channels || []).map((tr, i) => ({
        score: 360 - i * 10,
        track: { ...tr, lang: 'ZH' },
      }));
      if (incomingTracks.length === 0) continue;

      const existing = buckets.get(key);
      if (!existing) {
        buckets.set(key, {
          key,
          isSports,
          isCctv,
          bestScore: isSports ? 900 : isCctv ? 650 : 350,
          bestName: fCh.name,
          bestShortMark: fCh.shortMark || 'CN',
          bestBrandTone: fCh.brandTone || '#DC2626',
          bestNetwork: fCh.network || 'China TV',
          bestCategoryName: 'China Pública',
          bestDescription: fCh.description || `${fCh.name} · TV Pública China`,
          bestLogo: fCh.logoUrl,
          bestQualityLabel: fCh.quality || 'HD',
          tracks: incomingTracks,
        });
      } else {
        existing.tracks.push(...incomingTracks);
        if (!existing.bestLogo && fCh.logoUrl) existing.bestLogo = fCh.logoUrl;
      }
    }

    const sortedBuckets = Array.from(buckets.values()).sort(
      (a, b) =>
        Number(Boolean(b.curatedId)) - Number(Boolean(a.curatedId)) ||
        Number(b.isSports) - Number(a.isSports) ||
        Number(b.isCctv) - Number(a.isCctv) ||
        b.bestScore - a.bestScore ||
        b.tracks.length - a.tracks.length
    );

    let dialCursor = 160;
    fullList = sortedBuckets.map((bucket) => {
      bucket.tracks.sort((a, b) => b.score - a.score);
      const deduped: TrackRecord[] = [];
      const seenUrls = new Set<string>();
      for (const entry of bucket.tracks) {
        if (!entry.track.sourceUrl || seenUrls.has(entry.track.sourceUrl)) continue;
        seenUrls.add(entry.track.sourceUrl);
        deduped.push(entry.track);
        if (deduped.length >= 16) break;
      }

      const hay = `${bucket.bestCategoryName} ${bucket.bestName}`.toLowerCase();
      let category: TdtCategory = bucket.isSports ? 'china_football' : 'entretenimiento';
      if (!bucket.isSports) {
        if (/\b(?:cine|movie|cinema|series)\b|电影|剧场|剧集|戏曲/.test(hay)) category = 'cine_series';
        else if (/\b(?:docu|documentary|science|history)\b|纪录|科教|探索|地理/.test(hay)) category = 'documentales';
        else if (/\b(?:kids|cartoon|anime)\b|少儿|卡通|动画/.test(hay)) category = 'infantil_autonomicas';
      }

      const idSlug = bucket.key.replace(/[^a-z0-9\u4e00-\u9fff]+/g, '-').slice(0, 40);
      return {
        id: bucket.curatedId || `china-${idSlug || 'ch'}-${dialCursor}`,
        dial: bucket.curatedDial ?? dialCursor++,
        name: bucket.bestName,
        shortMark: bucket.bestShortMark,
        brandTone: bucket.bestBrandTone,
        logoUrl: bucket.bestLogo,
        network: bucket.bestNetwork,
        category,
        quality: bucket.bestQualityLabel,
        description: bucket.curatedId
          ? bucket.bestDescription
          : `${bucket.bestDescription} · ${deduped.length} fuente${deduped.length > 1 ? 's' : ''}`,
        countryCode: 'CN',
        sourceHub: bucket.curatedId ? ('china' as const) : ('xtream' as const),
        channels: deduped,
      };
    });

    hydratedChinaCache = {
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
