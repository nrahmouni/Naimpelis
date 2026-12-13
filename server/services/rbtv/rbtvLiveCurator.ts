/**
 * @module server/services/rbtv/rbtvLiveCurator
 * @description Filters RBTV+ sports multiplexes, live matches, and 24/7 channels strictly
 * to stable, directly playable native streams (zero external-window/WebView portals or broken hosts),
 * while pairing each curated RBTV+ channel strictly with verified same-channel mirrors.
 */
import { channelHealthMonitor } from '../channelHealthMonitor.ts';
import { getPermanent247SportsMatches } from '../../routes/sportsHelpers/sportsChannels247.ts';
import { getCachedFootballBoardSnapshot, getCachedSportsMatches } from '../../routes/sports.ts';
import type { TrackRecord } from '../../extractors/httpHelpers.ts';
import { TDT_NATIONAL_AND_PAY_CHANNELS } from '../../data/tdtNationalAndPayChannels.ts';
import { TDT_THEMATIC_AND_REGIONAL_CHANNELS } from '../../data/tdtThematicAndRegionalChannels.ts';
import { TDT_UK_SPORTS_CHANNELS } from '../../data/tdtUkSportsChannels.ts';
import { attachAuthorizedSportsSignals, type AuthorizedSportsSignal } from './authorizedSportsFeed.ts';

const DISALLOWED_HOST_OR_URL_RE =
  /(?:^|[./])(rbtv77\.com|wv11\.hkkmwtotalwypubook\.cfd|hkkmwtotalwypubook\.cfd|cdn\.stmify\.com|playouts\.now\.amagi\.tv|streamxhd\.click|r2\.amml\.in|nellaiiptv\.com)(?:[/:?]|$)/i;

export function isDisallowedRbtvTrack(track: Partial<TrackRecord> | null | undefined): boolean {
  if (!track) return true;
  const rt = String(track.resolverType || '').toLowerCase();
  if (rt === 'web_embed' || rt === 'cloud_browser' || rt === 'youtube') {
    return true;
  }
  const sourceUrl = String(track.sourceUrl || '').trim();
  if (!sourceUrl) return true;
  if (DISALLOWED_HOST_OR_URL_RE.test(sourceUrl)) {
    return true;
  }
  const health = channelHealthMonitor.getTrackHealth(sourceUrl);
  if (health?.status === 'down' && (health.failCount || 0) >= 1) {
    return true;
  }
  return false;
}

export function curateSportsTracks(tracks: TrackRecord[] | undefined): TrackRecord[] {
  if (!Array.isArray(tracks)) return [];
  const deduped: TrackRecord[] = [];
  const seenUrls = new Set<string>();
  for (const t of tracks) {
    if (isDisallowedRbtvTrack(t)) continue;
    const key = String(t.sourceUrl || '').trim();
    if (!key || seenUrls.has(key)) continue;
    seenUrls.add(key);
    deduped.push(t);
  }
  return channelHealthMonitor.prioritizeTracks(deduped);
}

interface CuratedChannelSeed {
  id: string;
  dial: number;
  name: string;
  shortMark: string;
  brandTone: string;
  network: string;
  quality: string;
  description: string;
  countryCode?: string;
  tdtMirrorId?: string;
  extraTracks: TrackRecord[];
}

const CURATED_RBTV_CHANNEL_SEEDS: CuratedChannelSeed[] = [
  {
    id: 'rbtv-mplus-laliga',
    dial: 900,
    name: 'M+ LaLiga TV FHD',
    shortMark: 'M+LIGA',
    brandTone: '#0EA5E9',
    network: 'LaLiga EA Sports · Movistar+',
    quality: '1080p FHD',
    description: 'RBTV+ Estable · LaLiga EA Sports en directo con respaldo oficial',
    countryCode: 'ES',
    tdtMirrorId: 'mplus-laliga',
    extraTracks: [
      {
        id: 'rbtv-mlaliga-vod4k',
        label: 'M+ LaLiga FHD · VOD 4K',
        lang: 'ES',
        quality: '1080p',
        sourceUrl: '/api/providers/live/vod-4k/397519.m3u8',
        resolverType: 'tdt_hls',
      },
      {
        id: 'rbtv-mlaliga-24tv',
        label: 'M+ LaLiga FHD · 24TV',
        lang: 'ES',
        quality: '1080p',
        sourceUrl: '/api/providers/live/24tv/182848.m3u8',
        resolverType: 'tdt_hls',
      },
    ],
  },
  {
    id: 'rbtv-hypermotion',
    dial: 901,
    name: 'LaLiga TV Hypermotion FHD',
    shortMark: 'LIGA2',
    brandTone: '#0284C7',
    network: 'LaLiga Hypermotion · Movistar+',
    quality: '1080p FHD',
    description: 'RBTV+ Estable · Toda LaLiga Hypermotion y Copa en directo',
    countryCode: 'ES',
    tdtMirrorId: 'mplus-hypermotion',
    extraTracks: [
      {
        id: 'rbtv-hyper-shark',
        label: 'Hypermotion FHD · Shark Pro',
        lang: 'ES',
        quality: '1080p',
        sourceUrl: '/api/providers/live/shark-pro/729724.m3u8',
        resolverType: 'tdt_hls',
      },
      {
        id: 'rbtv-hyper-sxhd',
        label: 'Hypermotion HD · Directo',
        lang: 'ES',
        quality: '1080p',
        sourceUrl: 'https://streamxhd1.com/live1.php?stream=laligahypermotion',
        resolverType: 'sports_channel',
      },
      {
        id: 'rbtv-hyper-vod4k',
        label: 'Hypermotion FHD · VOD 4K',
        lang: 'ES',
        quality: '1080p',
        sourceUrl: '/api/providers/live/vod-4k/397468.m3u8',
        resolverType: 'tdt_hls',
      },
    ],
  },
  {
    id: 'rbtv-mplus-champions',
    dial: 902,
    name: 'M+ Liga de Campeones',
    shortMark: 'M+UCL',
    brandTone: '#16A34A',
    network: 'UEFA Champions · Europa League',
    quality: '1080p FHD',
    description: 'RBTV+ Estable · UEFA Champions League, Europa y Conference',
    countryCode: 'ES',
    tdtMirrorId: 'mplus-champions',
    extraTracks: [
      {
        id: 'rbtv-ucl-vod4k',
        label: 'M+ Liga de Campeones HD · VOD 4K',
        lang: 'ES',
        quality: '1080p',
        sourceUrl: '/api/providers/live/vod-4k/397489.m3u8',
        resolverType: 'tdt_hls',
      },
      {
        id: 'rbtv-ucl-24tv',
        label: 'M+ Liga de Campeones HD · 24TV',
        lang: 'ES',
        quality: '1080p',
        sourceUrl: '/api/providers/live/24tv/182817.m3u8',
        resolverType: 'tdt_hls',
      },
    ],
  },
  {
    id: 'rbtv-dazn-f1',
    dial: 903,
    name: 'DAZN F1 Motor',
    shortMark: 'DAZNF1',
    brandTone: '#F59E0B',
    network: 'Fórmula 1 · Motorsport',
    quality: '1080p FHD',
    description: 'RBTV+ Estable · Fórmula 1, clasificación, sprint y carreras',
    countryCode: 'ES',
    tdtMirrorId: 'dazn-f1',
    extraTracks: [
      {
        id: 'rbtv-daznf1-shark',
        label: 'DAZN F1 FHD · Shark Pro',
        lang: 'ES',
        quality: '1080p',
        sourceUrl: '/api/providers/live/shark-pro/742674.m3u8',
        resolverType: 'tdt_hls',
      },
      {
        id: 'rbtv-daznf1-sxhd',
        label: 'DAZN F1 HD · Directo',
        lang: 'ES',
        quality: '1080p',
        sourceUrl: 'https://streamxhd1.com/live1.php?stream=daznf1',
        resolverType: 'sports_channel',
      },
    ],
  },
  {
    id: 'rbtv-mplus-deportes',
    dial: 904,
    name: 'Movistar Deportes',
    shortMark: 'M+DEP',
    brandTone: '#0EA5E9',
    network: 'NBA · ACB · Tenis ATP/WTA',
    quality: '1080p FHD',
    description: 'RBTV+ Estable · Baloncesto, Euroliga, NBA, tenis y rugby',
    countryCode: 'ES',
    tdtMirrorId: 'mplus-deportes',
    extraTracks: [
      {
        id: 'rbtv-mdep-vod4k-1',
        label: 'Movistar Deportes 1 HD · VOD 4K',
        lang: 'ES',
        quality: '1080p',
        sourceUrl: '/api/providers/live/vod-4k/397493.m3u8',
        resolverType: 'tdt_hls',
      },
      {
        id: 'rbtv-mdep-vod4k-2',
        label: 'Movistar Deportes 2 HD · VOD 4K',
        lang: 'ES',
        quality: '1080p',
        sourceUrl: '/api/providers/live/vod-4k/397522.m3u8',
        resolverType: 'tdt_hls',
      },
    ],
  },
  {
    id: 'rbtv-teledeporte',
    dial: 905,
    name: 'Teledeporte RTVE',
    shortMark: 'TDP',
    brandTone: '#F97316',
    network: 'RTVE Deportes · Multideporte',
    quality: '1080p FHD',
    description: 'RBTV+ Estable · Tenis, ciclismo, fútbol y atletismo en abierto',
    countryCode: 'ES',
    tdtMirrorId: 'tdt-teledeporte',
    extraTracks: [
      {
        id: 'rbtv-tdp-vod4k-fhd',
        label: 'Teledeporte FHD · VOD 4K',
        lang: 'ES',
        quality: '1080p',
        sourceUrl: '/api/providers/live/vod-4k/397527.m3u8',
        resolverType: 'tdt_hls',
      },
      {
        id: 'rbtv-tdp-vod4k-hd',
        label: 'Teledeporte HD · VOD 4K',
        lang: 'ES',
        quality: '720p',
        sourceUrl: '/api/providers/live/vod-4k/397526.m3u8',
        resolverType: 'tdt_hls',
      },
    ],
  },
  {
    id: 'rbtv-dsports',
    dial: 906,
    name: 'DSports Directo',
    shortMark: 'DSPORT',
    brandTone: '#06B6D4',
    network: 'DSports · Fútbol Internacional',
    quality: '1080p HD',
    description: 'RBTV+ Estable · LaLiga, Libertadores y torneos internacionales',
    countryCode: 'AR',
    extraTracks: [
      {
        id: 'rbtv-dsports-1',
        label: 'DSports HD · Señal Principal',
        lang: 'ES',
        quality: '1080p',
        sourceUrl: 'https://streamxhd1.com/live1.php?stream=dsports',
        resolverType: 'sports_channel',
      },
      {
        id: 'rbtv-dsports-2',
        label: 'DSports 2 HD · Respaldo',
        lang: 'ES',
        quality: '1080p',
        sourceUrl: 'https://streamxhd1.com/live1.php?stream=dsports2',
        resolverType: 'sports_channel',
      },
    ],
  },
  {
    id: 'rbtv-espn',
    dial: 907,
    name: 'ESPN en Vivo',
    shortMark: 'ESPN',
    brandTone: '#EF4444',
    network: 'ESPN · Champions · Libertadores',
    quality: '1080p HD',
    description: 'RBTV+ Estable · Fútbol internacional, Premier, UEFA y NBA',
    countryCode: 'AR',
    extraTracks: [
      {
        id: 'rbtv-espn-1',
        label: 'ESPN HD · Señal Principal',
        lang: 'ES',
        quality: '1080p',
        sourceUrl: 'https://streamxhd1.com/live1.php?stream=espn',
        resolverType: 'sports_channel',
      },
      {
        id: 'rbtv-espn-2',
        label: 'ESPN 2 HD · Respaldo',
        lang: 'ES',
        quality: '1080p',
        sourceUrl: 'https://streamxhd1.com/live1.php?stream=espn2',
        resolverType: 'sports_channel',
      },
      {
        id: 'rbtv-espn-prem',
        label: 'ESPN Premium HD · Respaldo',
        lang: 'ES',
        quality: '1080p',
        sourceUrl: 'https://streamxhd1.com/live1.php?stream=espnpremium',
        resolverType: 'sports_channel',
      },
    ],
  },
  {
    id: 'rbtv-tnt-sports',
    dial: 908,
    name: 'TNT Sports',
    shortMark: 'TNT',
    brandTone: '#EF4444',
    network: 'TNT Sports · Fútbol en Directo',
    quality: '1080p HD',
    description: 'RBTV+ Estable · Fútbol sudamericano, copas y grandes ligas',
    countryCode: 'AR',
    extraTracks: [
      {
        id: 'rbtv-tnt-1',
        label: 'TNT Sports HD · Directo',
        lang: 'ES',
        quality: '1080p',
        sourceUrl: 'https://streamxhd1.com/live1.php?stream=tntsports',
        resolverType: 'sports_channel',
      },
    ],
  },
  {
    id: 'rbtv-bein-es',
    dial: 909,
    name: 'beIN SPORTS Ñ 1080p',
    shortMark: 'BEIN',
    brandTone: '#7C3AED',
    network: 'beIN SPORTS Español',
    quality: '1080p HD',
    description: 'RBTV+ Estable · Resúmenes, Ligue 1 y fútbol internacional en español',
    countryCode: 'ES',
    extraTracks: [
      {
        id: 'rbtv-bein-es-1',
        label: 'beIN SPORTS Ñ 1080p',
        lang: 'ES',
        quality: '1080p',
        sourceUrl: 'https://dc1644a9jazgj.cloudfront.net/beIN_Sports_Xtra_Espanol.m3u8',
        resolverType: 'tdt_hls',
      },
    ],
  },
  {
    id: 'rbtv-eurosport-1',
    dial: 910,
    name: 'Eurosport 1 Europe Live',
    shortMark: 'EUR1',
    brandTone: '#2563EB',
    network: 'Eurosport · Tenis · Ciclismo',
    quality: '720p HD',
    description: 'RBTV+ Estable · Grand Slam ATP/WTA, ciclismo y multideporte',
    countryCode: 'GB',
    extraTracks: [
      {
        id: 'rbtv-es1-redge',
        label: 'Eurosport 1 Europe Live',
        lang: 'EN',
        quality: '720p',
        sourceUrl: 'https://r.eu.cdn-redge.media/livehls/oeu/mt/live/eurosport_1/live.livx/playlist.m3u8',
        resolverType: 'tdt_hls',
      },
    ],
  },
  {
    id: 'rbtv-eurosport-2',
    dial: 911,
    name: 'Eurosport 2 HD',
    shortMark: 'EUR2',
    brandTone: '#E11D48',
    network: 'Eurosport · Motor · Ciclismo',
    quality: '1080p HD',
    description: 'RBTV+ Estable · Ciclismo mundial, motor, tenis y snooker',
    countryCode: 'ES',
    tdtMirrorId: 'mplus-eurosport2',
    extraTracks: [
      {
        id: 'rbtv-es2-vod4k',
        label: 'Eurosport 2 HD · VOD 4K',
        lang: 'ES',
        quality: '1080p',
        sourceUrl: '/api/providers/live/vod-4k/397522.m3u8',
        resolverType: 'tdt_hls',
      },
    ],
  },
  {
    id: 'rbtv-dazn-laliga',
    dial: 912,
    name: 'DAZN LaLiga',
    shortMark: 'DAZN',
    brandTone: '#F59E0B',
    network: 'DAZN España',
    quality: '1080p HD',
    description: 'RBTV+ Estable · Partidos de LaLiga EA Sports y previas en directo',
    countryCode: 'ES',
    extraTracks: [
      {
        id: 'rbtv-daznll-24tv',
        label: 'DAZN LaLiga HD · 24TV',
        lang: 'ES',
        quality: '1080p',
        sourceUrl: '/api/providers/live/24tv/182838.m3u8',
        resolverType: 'tdt_hls',
      },
      {
        id: 'rbtv-dazn1-vod4k',
        label: 'DAZN 1 España FHD · VOD 4K',
        lang: 'ES',
        quality: '1080p',
        sourceUrl: '/api/providers/live/vod-4k/397509.m3u8',
        resolverType: 'tdt_hls',
      },
    ],
  },
  {
    id: 'rbtv-redbull-motor',
    dial: 913,
    name: 'Red Bull TV Motor 1080p',
    shortMark: 'RBMN',
    brandTone: '#F59E0B',
    network: 'Motorsport · WRC · MTB',
    quality: '1080p HD',
    description: 'RBTV+ Estable · Automovilismo, rally WRC y competiciones extremas',
    countryCode: 'AT',
    extraTracks: [
      {
        id: 'rbtv-rbmn-1',
        label: 'Red Bull TV Motor 1080p',
        lang: 'EN',
        quality: '1080p',
        sourceUrl: 'https://rbmn-live.akamaized.net/hls/live/590964/BoRB-AT/master.m3u8',
        resolverType: 'tdt_hls',
      },
    ],
  },
  {
    id: 'rbtv-mutv',
    dial: 914,
    name: 'MUTV (Manchester Utd UK)',
    shortMark: 'MUTV',
    brandTone: '#DC2626',
    network: 'Premier League · Club TV (EN)',
    quality: '720p EN',
    description: 'RBTV+ Estable · Manchester United matchday y Academia en directo',
    countryCode: 'GB',
    tdtMirrorId: 'uk-mutv',
    extraTracks: [],
  },
  {
    id: 'rbtv-talksport',
    dial: 915,
    name: 'talkSPORT UK 1080p',
    shortMark: 'TALK',
    brandTone: '#F59E0B',
    network: 'Premier League · UK Studio',
    quality: '1080p EN',
    description: 'RBTV+ Estable · Actualidad y debates Premier League 24/7',
    countryCode: 'GB',
    tdtMirrorId: 'uk-talksport',
    extraTracks: [],
  },
  {
    id: 'rbtv-sport1-de',
    dial: 916,
    name: 'Sport1 Alemania HD',
    shortMark: 'SPT1',
    brandTone: '#10B981',
    network: 'Bundesliga · Motorsport (DE)',
    quality: '1080p DE',
    description: 'RBTV+ Estable · Fútbol alemán, dardos, motor y multideporte',
    countryCode: 'DE',
    extraTracks: [
      {
        id: 'rbtv-sport1-1',
        label: 'Sport1 Alemania HD',
        lang: 'DE',
        quality: '1080p',
        sourceUrl: 'https://r.eu.cdn-redge.media/livehls/oeu/mt/live/sport1/live.livx/playlist.m3u8',
        resolverType: 'tdt_hls',
      },
    ],
  },
  {
    id: 'rbtv-dd-sports',
    dial: 917,
    name: 'DD Sports India HD',
    shortMark: 'DDSP',
    brandTone: '#10B981',
    network: 'Cricket · Global Sports',
    quality: '1080p EN',
    description: 'RBTV+ Estable · Cricket internacional, bádminton y atletismo',
    countryCode: 'IN',
    extraTracks: [
      {
        id: 'rbtv-dd-1',
        label: 'DD Sports India HD',
        lang: 'EN',
        quality: '1080p',
        sourceUrl:
          'https://d3qs3d2rkhfqrt.cloudfront.net/out/v1/b17adfe543354fdd8d189b110617cddd/index.m3u8',
        resolverType: 'tdt_hls',
      },
    ],
  },
  {
    id: 'rbtv-bahrain1',
    dial: 918,
    name: 'Bahrain Sports 1 HD',
    shortMark: 'BHR1',
    brandTone: '#10B981',
    network: 'Fútbol Árabe · Asia',
    quality: '1080p AR',
    description: 'RBTV+ Estable · Ligas asiáticas y competiciones internacionales',
    countryCode: 'BH',
    extraTracks: [
      {
        id: 'rbtv-bhr-1',
        label: 'Bahrain Sports 1 HD',
        lang: 'AR',
        quality: '1080p',
        sourceUrl: 'https://www.elahmad.ru/tv/arabic-tv-online.php?id=bahrainsport',
        resolverType: 'elahmad_live',
      },
    ],
  },
  {
    id: 'rbtv-cctv5',
    dial: 919,
    name: 'CCTV-5 体育 HD (中文)',
    shortMark: 'CCTV5',
    brandTone: '#DC2626',
    network: 'Champions · LaLiga · Premier (中文)',
    quality: '1080p ZH',
    description: 'RBTV+ Estable · Retransmisiones deportivas internacionales en chino',
    countryCode: 'CN',
    extraTracks: [
      {
        id: 'rbtv-cctv5-1',
        label: 'CCTV-5 体育 HD (中文)',
        lang: 'ZH',
        quality: '1080p',
        sourceUrl: 'http://74.91.26.218:82/live/cctv1hd.m3u8',
        resolverType: 'tdt_hls',
      },
    ],
  },
];

let mirrorLookupCache: Map<string, TrackRecord[]> | null = null;
function getMirrorLookup(): Map<string, TrackRecord[]> {
  if (mirrorLookupCache) return mirrorLookupCache;
  const map = new Map<string, TrackRecord[]>();
  for (const ch of [
    ...TDT_NATIONAL_AND_PAY_CHANNELS,
    ...TDT_THEMATIC_AND_REGIONAL_CHANNELS,
    ...TDT_UK_SPORTS_CHANNELS,
  ]) {
    map.set(ch.id, ch.channels as TrackRecord[]);
  }
  mirrorLookupCache = map;
  return map;
}

export function getCuratedRbtvChannels() {
  const mirrorsById = getMirrorLookup();
  const curated: Array<{
    id: string;
    dial: number;
    name: string;
    shortMark: string;
    brandTone: string;
    network: string;
    category: 'rbtv_sports';
    sourceHub: 'rbtv';
    quality: string;
    logoUrl?: string;
    countryCode?: string;
    description: string;
    channels: TrackRecord[];
  }> = [];

  for (const seed of CURATED_RBTV_CHANNEL_SEEDS) {
    const tdtMirrors = seed.tdtMirrorId ? mirrorsById.get(seed.tdtMirrorId) || [] : [];
    const combinedTracks = curateSportsTracks([...seed.extraTracks, ...tdtMirrors]);
    if (combinedTracks.length === 0) continue;
    curated.push({
      id: seed.id,
      dial: seed.dial,
      name: seed.name,
      shortMark: seed.shortMark,
      brandTone: seed.brandTone,
      network: seed.network,
      category: 'rbtv_sports',
      sourceHub: 'rbtv',
      quality: seed.quality,
      countryCode: seed.countryCode,
      description: seed.description,
      channels: combinedTracks,
    });
  }

  return channelHealthMonitor.prioritizeChannels(curated);
}

export function getCuratedRbtvOverviewData(
  authorizedSignals: readonly AuthorizedSportsSignal[] = [],
  boardMatchesOverride?: any[]
) {
  const board = getCachedFootballBoardSnapshot();
  const cachedSports = getCachedSportsMatches();
  const permanent247 = getPermanent247SportsMatches();

  const boardMatches =
    Array.isArray(boardMatchesOverride) && boardMatchesOverride.length > 0
      ? boardMatchesOverride
      : board?.matches || [];

  const rawMatches = [...boardMatches, ...cachedSports];
  const dedupedMatches: typeof rawMatches = [];
  const seenMatchIds = new Set<string>();

  const statusRank = (m: any): number => {
    const state = m?.statusState || m?.matchMeta?.statusState;
    if (state === 'live' || (!state && m?.isLive === true)) return 0;
    if (state === 'upcoming') return 1;
    return 2;
  };

  const sortedCandidates = [...rawMatches].sort((a, b) => statusRank(a) - statusRank(b));

  for (const m of sortedCandidates) {
    if (!m?.id || seenMatchIds.has(m.id) || m.is247Channel) continue;
    const rank = statusRank(m);
    if (rank > 1) continue;
    const curatedTracks = curateSportsTracks(attachAuthorizedSportsSignals(m, authorizedSignals));
    if (curatedTracks.length === 0) continue;
    seenMatchIds.add(m.id);
    dedupedMatches.push({
      ...m,
      title: m.title || [m.homeTeam, m.awayTeam].filter(Boolean).join(' – '),
      competition: m.competition || m.leagueName || '',
      time: m.time || m.kickoffTime || '',
      sport: m.sport || 'soccer',
      isLive: rank === 0,
      matchMeta:
        m.matchMeta ||
        (m.homeTeam && m.awayTeam
          ? {
              eventId: m.eventId,
              fotmobMatchId: m.fotmobMatchId,
              leagueSlug: m.leagueSlug,
              leagueName: m.leagueName,
              homeTeam: m.homeTeam,
              awayTeam: m.awayTeam,
              homeLogo: m.homeLogo,
              awayLogo: m.awayLogo,
              homeScore: m.homeScore,
              awayScore: m.awayScore,
              statusState: m.statusState,
              kickoffMs: m.kickoffMs,
              kickoffIso: m.kickoffIso,
              kickoffTime: m.kickoffTime,
            }
          : undefined),
      channels: curatedTracks,
    });
    if (dedupedMatches.length >= 36) break;
  }

  const sports247Channels = permanent247
    .map((mux) => ({
      ...mux,
      channels: curateSportsTracks(mux.channels as TrackRecord[]),
    }))
    .filter((mux) => mux.channels.length > 0);

  const curatedChannels = getCuratedRbtvChannels();

  return {
    liveMatches: dedupedMatches,
    sports247Channels,
    curatedChannels,
  };
}
