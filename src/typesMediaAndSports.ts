export type TdtCategory =
  | 'movistar'
  | 'dazn'
  | 'uk_sports'
  | 'china_football'
  | 'beinsports'
  | 'bein_arabic'
  | 'marruecos'
  | 'documentales'
  | 'usa_tv'
  | 'europa_tv'
  | 'noticias_intl'
  | 'espn'
  | 'dsports'
  | 'tnt_space'
  | 'generalistas'
  | 'cine_series'
  | 'entretenimiento'
  | 'noticias_deportes'
  | 'infantil_autonomicas'
  | 'world_cricket'
  | 'elahmad_mena'
  | 'adrar_europa'
  | 'famelack_movies'
  | 'kids_world'
  | 'rbtv_sports'
  | 'Generalistas'
  | 'Deportes'
  | 'Noticias'
  | 'Entretenimiento'
  | 'Cine y Series'
  | 'Infantil'
  | 'Autonómicos'
  | 'Música'
  | 'Documentales'
  | 'Internacional'
  | 'Premium'
  | 'Fútbol'
  | 'Motor'
  | 'Otros'
  | (string & {});

export type StreamResolverType =
  | 'movidy_embed'
  | 'vidhide_hls'
  | 'vest_hls'
  | 'embed_sniff'
  | 'bingetrix_en'
  | 'sports_channel'
  | 'tdt_hls'
  | 'elahmad_live'
  | 'mediaset_live'
  | 'direct_hls'
  | 'direct_mp4'
  | 'youtube'
  | 'web_embed'
  | 'cloud_browser'
  | (string & {});

export interface StreamTrackHealth {
  status: 'up' | 'healthy' | 'degraded' | 'down' | 'unknown';
  latencyMs?: number;
  lastCheckedAt?: number;
  failCount?: number;
  reason?: string;
}

export interface StreamTrack {
  id: string;
  label: string;
  lang: string;
  sourceUrl: string;
  url?: string;
  referer?: string;
  resolverType?: StreamResolverType;
  resolvedStreamUrl?: string;
  type?: 'hls' | 'direct' | 'embed' | 'youtube' | 'cloud';
  quality?: string;
  resolution?: string;
  qualityScore?: number;
  bitrateKbps?: number;
  isHd?: boolean;
  isFhd?: boolean;
  is4k?: boolean;
  isHevc?: boolean;
  providerId?: string;
  providerName?: string;
  streamId?: string;
  source?: string;
  headers?: Record<string, string>;
  health?: StreamTrackHealth;
  healthStatus?: 'up' | 'healthy' | 'degraded' | 'down' | 'unknown';
  latencyMs?: number;
  subtitles?: Array<{ lang: string; label: string; url: string }>;
  audioTracks?: string[];
  fallbackPriority?: number;
  requiresProxy?: boolean;
  isDvb?: boolean;
}

export interface ChannelHealthSummary {
  status?: 'up' | 'healthy' | 'degraded' | 'down' | 'unknown';
  bestStatus?: 'up' | 'healthy' | 'degraded' | 'down' | 'unknown';
  workingTracks?: number;
  totalTracks?: number;
  upCount?: number;
  totalCount?: number;
  bestLatencyMs?: number;
  lastCheckedAt?: number;
}

export interface SpanishTdtChannel {
  id: string;
  dial?: number;
  name: string;
  shortName?: string;
  shortMark?: string;
  brandTone?: string;
  network?: string;
  logo?: string;
  logoUrl?: string;
  category: TdtCategory;
  quality?: string;
  description?: string;
  countryCode?: string;
  region?: string;
  lang?: string;
  country?: string;
  sourceHub?: 'tdt' | 'famelack' | 'elahmad' | 'freetv' | 'iptvorg' | 'sportzfy' | (string & {});
  url?: string;
  streamUrl?: string;
  channels: StreamTrack[];
  tracks?: StreamTrack[];
  epgId?: string;
  channelNumber?: number;
  isLive?: boolean;
  isSports?: boolean;
  isPremium?: boolean;
  isCustom?: boolean;
  isAdult?: boolean;
  isHd?: boolean;
  qualityBadge?: string;
  currentProgram?: string;
  nextProgram?: string;
  providerId?: string;
  providerName?: string;
  accentColor?: string;
  healthStatus?: 'up' | 'healthy' | 'degraded' | 'down' | 'unknown';
  healthSummary?: ChannelHealthSummary;
  tags?: string[];
  aliases?: string[];
}
