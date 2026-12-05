/**
 * @module server/data/catalogDataBundle
 * @description Consolidated TDT, Català, DAZN/Movistar, Anime, and 4K VOD constants.
 */
export interface SpanishTdtChannelDef {
  id: string;
  name: string;
  category: string;
  logo?: string;
  streamUrl?: string;
  backupUrls?: string[];
  epgId?: string;
  region?: string;
  isSports?: boolean;
  isHd?: boolean;
  [key: string]: unknown;
}

export interface CatalaAnimeEntryDef {
  id: string;
  tmdbId?: number;
  title: string;
  mediaType?: 'movie' | 'tv';
  year?: number;
  poster?: string;
  [key: string]: unknown;
}

export const TDT_NATIONAL_AND_PAY_CHANNELS: SpanishTdtChannelDef[] = [
  { id: 'la1', name: 'La 1 HD', category: 'Generalistas', epgId: 'la1.es', region: 'ES', isHd: true },
  { id: 'la2', name: 'La 2 HD', category: 'Generalistas', epgId: 'la2.es', region: 'ES', isHd: true },
  { id: 'antena3', name: 'Antena 3 HD', category: 'Generalistas', epgId: 'antena3.es', region: 'ES', isHd: true },
  { id: 'cuatro', name: 'Cuatro HD', category: 'Generalistas', epgId: 'cuatro.es', region: 'ES', isHd: true },
  { id: 'telecinco', name: 'Telecinco HD', category: 'Generalistas', epgId: 'telecinco.es', region: 'ES', isHd: true },
  { id: 'lasexta', name: 'laSexta HD', category: 'Generalistas', epgId: 'lasexta.es', region: 'ES', isHd: true },
  { id: '24h', name: 'Canal 24 Horas', category: 'Noticias', epgId: '24h.es', region: 'ES', isHd: true },
  { id: 'tdp', name: 'Teledeporte HD', category: 'Deportes', epgId: 'tdp.es', region: 'ES', isSports: true, isHd: true },
];

export const TDT_DAZN_AND_MOVISTAR_SPORTS_CHANNELS: SpanishTdtChannelDef[] = [
  { id: 'm-laliga', name: 'M+ LaLiga TV', category: 'Deportes', epgId: 'mlaliga.es', isSports: true, isHd: true },
  { id: 'm-campeones', name: 'M+ Liga de Campeones', category: 'Deportes', epgId: 'mcampeones.es', isSports: true, isHd: true },
  { id: 'dazn-laliga', name: 'DAZN LaLiga', category: 'Deportes', epgId: 'daznlaliga.es', isSports: true, isHd: true },
  { id: 'dazn-f1', name: 'DAZN F1', category: 'Motor', epgId: 'daznf1.es', isSports: true, isHd: true },
  { id: 'dazn-1', name: 'DAZN 1', category: 'Deportes', epgId: 'dazn1.es', isSports: true, isHd: true },
  { id: 'dazn-2', name: 'DAZN 2', category: 'Deportes', epgId: 'dazn2.es', isSports: true, isHd: true },
  { id: 'eurosport-1', name: 'Eurosport 1', category: 'Deportes', epgId: 'eurosport1.es', isSports: true, isHd: true },
];

export const CATALA_LIVE_CHANNELS: SpanishTdtChannelDef[] = [
  { id: 'tv3', name: 'TV3 HD', category: 'Català', epgId: 'tv3.cat', region: 'CAT', isHd: true },
  { id: '324', name: '324', category: 'Català', epgId: '324.cat', region: 'CAT', isHd: true },
  { id: 'esport3', name: 'Esport3', category: 'Català', epgId: 'esport3.cat', region: 'CAT', isSports: true, isHd: true },
  { id: 'sx3', name: 'SX3 / 33', category: 'Català', epgId: 'sx3.cat', region: 'CAT', isHd: true },
];

export const SPANISH_TDT_CHANNELS: SpanishTdtChannelDef[] = [
  ...TDT_NATIONAL_AND_PAY_CHANNELS,
  ...TDT_DAZN_AND_MOVISTAR_SPORTS_CHANNELS,
  ...CATALA_LIVE_CHANNELS,
];

export const CURATED_4K_MOVIE_IDS: number[] = [
  693134, 872585, 157336, 27205, 155, 438631, 603, 76600, 361743, 569094,
];
export const CURATED_4K_MOVIE_SET = new Set<number>(CURATED_4K_MOVIE_IDS);

export const CURATED_4K_SERIES_IDS: number[] = [
  1396, 1399, 94997, 100088, 66732, 82856, 76479, 95396, 119051,
];
export const CURATED_4K_SERIES_SET = new Set<number>(CURATED_4K_SERIES_IDS);

export const CURATED_SPANISH_KIDS_MOVIE_IDS: number[] = [
  508947, 508442, 354912, 150540, 1022789, 502356, 129, 862,
];

export const ANIMEBOX_CURATED_MOVIE_IDS: number[] = [129, 372058, 378064, 508883, 635302];
export const ANIME_MOVIE_GENRE_EXTRAS: number[] = [16, 14, 12];
export const ANIME_PROVIDER_IDS: number[] = [283, 8, 119, 149];
export const CATALA_ANIME_REGISTRY: CatalaAnimeEntryDef[] = [];

export const MOVIE_GENRE_MAP: Record<string, number> = {
  accion: 28,
  aventura: 12,
  animacion: 16,
  comedia: 35,
  crimen: 80,
  documental: 99,
  drama: 18,
  familia: 10751,
  fantasia: 14,
  historia: 36,
  terror: 27,
  musica: 10402,
  misterio: 9648,
  romance: 10749,
  scifi: 878,
  thriller: 53,
  guerra: 10752,
  western: 37,
};

export const MOVIDY_GENRE_SLUGS: Record<string, string> = {
  '28': 'accion',
  '12': 'aventura',
  '16': 'animacion',
  '35': 'comedia',
  '80': 'crimen',
  '99': 'documental',
  '18': 'drama',
  '10751': 'familia',
  '14': 'fantasia',
  '27': 'terror',
  '878': 'ciencia-ficcion',
  '53': 'suspense',
};

export const STREAMING_PROVIDER_MAP: Record<string, { id: number; name: string }> = {
  netflix: { id: 8, name: 'Netflix' },
  prime: { id: 119, name: 'Prime Video' },
  disney: { id: 337, name: 'Disney+' },
  max: { id: 1899, name: 'Max' },
  movistar: { id: 149, name: 'Movistar Plus+' },
  apple: { id: 350, name: 'Apple TV+' },
  filmin: { id: 63, name: 'Filmin' },
  skyshowtime: { id: 1773, name: 'SkyShowtime' },
  crunchyroll: { id: 283, name: 'Crunchyroll' },
};

export function resolveEffectiveProviderAndQuery(input?: {
  provider?: string;
  query?: string;
  genre?: string;
}): { providerId?: number; providerKey?: string; query: string; genreId?: number } {
  const providerKey = String(input?.provider || '').trim().toLowerCase();
  const mapped = STREAMING_PROVIDER_MAP[providerKey];
  const genreKey = String(input?.genre || '').trim().toLowerCase();
  return {
    providerId: mapped?.id,
    providerKey: mapped ? providerKey : undefined,
    query: String(input?.query || '').trim(),
    genreId: MOVIE_GENRE_MAP[genreKey] || (Number(genreKey) > 0 ? Number(genreKey) : undefined),
  };
}
