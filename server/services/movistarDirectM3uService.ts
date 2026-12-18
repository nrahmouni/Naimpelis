/**
 * @module server/services/movistarDirectM3uService
 * @description Direct Movistar Plus+ & DAZN Spain M3U channel matching, alias registry,
 * and track normalization built on top of the existing IPTV discovery and HLS/DVB proxy pipeline.
 */

import type { TrackRecord } from '../extractors/httpHelpers.ts';
import type { DiscoveredIptvEntry } from './iptvSourceDiscoveryService.ts';

export const MOVISTAR_DIRECT_M3U_TRACK_ID_PREFIX = 'mplus-direct-m3u-';

/**
 * Canonical normalized aliases for Movistar Plus+ and DAZN Spain channels
 * used to match entries coming from direct M3U playlists, local data-dir M3U files,
 * and Xtream M3U Plus feeds.
 */
export const MOVISTAR_DIRECT_CHANNEL_ALIASES: Record<string, string[]> = {
  'mplus-canal': [
    'movistar plus',
    'movistar plus+',
    'movistar plus hd',
    'movistar plus fhd',
    'm+ plus',
    'm plus',
    'm+ #0',
    'm #0',
    'm+ 0',
    'movistar #0',
    'movistar 0',
    'cero',
    '#0 por m+',
    '#0 de movistar',
    'm+ 2 plus',
    'movistar plus 2',
  ],
  'mplus-vamos': [
    'movistar vamos',
    'm+ vamos',
    'm vamos',
    'vamos',
    '#vamos',
    'vamos por m+',
    'm+ #vamos',
    'vamos hd',
    'vamos fhd',
  ],
  'mplus-laliga': [
    'movistar laliga',
    'movistar laliga tv',
    'm+ laliga',
    'm+ la liga',
    'm laliga',
    'm. laliga',
    'm+ laliga tv',
    'm+ laliga 1',
    'laliga tv por m+',
    'laliga tv',
    'la liga tv',
    'laliga 1',
  ],
  'mplus-laliga2': [
    'movistar laliga 2',
    'movistar laliga tv 2',
    'm+ laliga 2',
    'm+ la liga 2',
    'm laliga 2',
    'm. laliga 2',
    'laliga tv 2',
    'laliga tv por m+ 2',
  ],
  'mplus-hypermotion': [
    'laliga tv hypermotion',
    'laliga hypermotion',
    'laliga hypermotion tv',
    'm+ hypermotion',
    'hypermotion',
    'hypermotion 1',
    'laliga smartbank',
    'laliga tv hypermotion 1',
  ],
  'mplus-champions': [
    'm+ liga de campeones',
    'movistar liga de campeones',
    'liga de campeones por m+',
    'm liga de campeones',
    'm. liga de campeones',
    'm+ lcampeons',
    'm+ lcampeons 1',
    'm liga de campeones 1',
    'movistar champions',
    'm+ champions',
  ],
  'mplus-champions2': [
    'm+ liga de campeones 2',
    'movistar liga de campeones 2',
    'liga de campeones 2 por m+',
    'm liga de campeones 2',
    'm. liga de campeones 2',
    'm+ lcampeons 2',
    'movistar champions 2',
    'm+ champions 2',
  ],
  'mplus-deportes': [
    'movistar deportes',
    'movistar deportes 1',
    'm+ deportes',
    'm+ deportes 1',
    'm+ deporte',
    'm+ deporte 1',
    'm deportes',
    'm deportes 1',
    'm. deportes 1',
    'deportes por m+',
  ],
  'mplus-deportes2': [
    'movistar deportes 2',
    'm+ deportes 2',
    'm+ deporte 2',
    'm deportes 2',
    'm. deportes 2',
    'deportes 2 por m+',
  ],
  'mplus-deportes3': [
    'movistar deportes 3',
    'm+ deportes 3',
    'm+ deporte 3',
    'm deportes 3',
    'm. deportes 3',
    'deportes 3 por m+',
  ],
  'mplus-ellas': [
    'm+ ellas vamos',
    'movistar ellas vamos',
    'ellas vamos',
    'ellas #v',
    'm. ellas #v',
    'm+ ellas',
    'ellas por m+',
  ],
  'mplus-golf': [
    'movistar golf',
    'm+ golf',
    'm golf',
    'm. golf',
    'golf por m+',
    'golf hd',
  ],
  'mplus-eurosport1': [
    'eurosport 1',
    'eurosport 1 espana',
    'eurosport 1 es',
    'm+ eurosport 1',
  ],
  'mplus-eurosport2': [
    'eurosport 2',
    'eurosport 2 espana',
    'eurosport 2 es',
    'm+ eurosport 2',
  ],
  'mplus-estrenos': [
    'movistar estrenos',
    'm+ estrenos',
    'm estrenos',
    'm. estrenos',
    'estrenos por m+',
    'm+ estrenos 2',
    'm. estrenos 2',
  ],
  'mplus-cine': [
    'movistar cine',
    'm+ cine',
    'm cine',
    'm. cine',
    'cine por m+',
  ],
  'mplus-series': [
    'movistar series',
    'm+ series',
    'm series',
    'm. series',
    'series por m+',
  ],
  'mplus-series2': [
    'movistar series 2',
    'm+ series 2',
    'm series 2',
    'm. series 2',
    'series 2 por m+',
  ],
  'mplus-accion': [
    'movistar accion',
    'm+ accion',
    'm accion',
    'm. accion',
    'accion por m+',
  ],
  'mplus-comedia': [
    'movistar comedia',
    'm+ comedia',
    'm comedia',
    'm. comedia',
    'comedia por m+',
  ],
  'mplus-drama': [
    'movistar drama',
    'm+ drama',
    'm drama',
    'm. drama',
    'drama por m+',
  ],
  'mplus-clasicos': [
    'movistar clasicos',
    'm+ clasicos',
    'm clasicos',
    'm. clasicos',
    'clasicos por m+',
  ],
  'mplus-cine-espanol': [
    'movistar cine espanol',
    'm+ cine espanol',
    'm cine espanol',
    'm. cine espanol',
    'm+ cine n',
    'cine n',
    'cine espanol por m+',
  ],
  'dazn-laliga': ['dazn laliga', 'dazn la liga', 'dazn laliga 1'],
  'dazn-1': ['dazn 1', 'dazn 1 espana', 'dazn 1 es'],
  'dazn-2': ['dazn 2', 'dazn 2 espana', 'dazn 2 es'],
  'dazn-3': ['dazn 3', 'dazn 3 espana', 'dazn 3 es'],
  'dazn-4': ['dazn 4', 'dazn 4 espana', 'dazn 4 es'],
  'dazn-f1': ['dazn f1', 'm. dazn f1', 'movistar f1', 'm+ f1'],
};

function stripAccentsLower(val: string): string {
  return String(val || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

const FOREIGN_MOVISTAR_REJECT_RE =
  /\b(?:internacional|int\b|latam|argentina|chile|colombia|peru|mexico|ecuador|uruguay|romania|germany|deutsch|italy|italiano|france|uk|usa|canada|turk|arab|poland|greece)\b/i;

/**
 * Maps a raw Movistar Plus+ / DAZN Spain channel title (from M3U `#EXTINF` or Xtream)
 * to our canonical `mplus-*` / `dazn-*` channel ID.
 */
export function matchMovistarDirectChannelId(
  rawName: string,
  rawGroup = ''
): string | null {
  const cleanName = stripAccentsLower(rawName);
  const cleanGroup = stripAccentsLower(rawGroup);
  const name = ` ${cleanName} `;
  const hay = `${name} ${cleanGroup}`;

  if (!cleanName.trim()) return null;
  if (/\b1001\b/.test(hay)) return null;
  if (/\bbein\b/.test(name)) return null;
  if (FOREIGN_MOVISTAR_REJECT_RE.test(name)) return null;
  // Reject zero-padded PPV event slots like "DAZN 01" .. "DAZN 27"
  if (/\bdazn\s+0[1-9]\b|\bdazn\s+[1-9][0-9]\b/.test(name)) return null;

  // DAZN Spain
  if (/\bdazn\s*(?:la\s*liga|laliga)\s*2\b/.test(name)) return 'dazn-laliga2';
  if (/\bdazn\s*(?:la\s*liga|laliga)\b(?!\s*[2-9])/.test(name)) return 'dazn-laliga';
  if (/\bdazn\s*f1\b|\b(?:movistar|m\+|m\.)\s*f1\b/.test(name)) return 'dazn-f1';
  if (/\bdazn\s*1\b(?!\s*(?:de|uk|ca|it|tw|jp))/.test(name)) return 'dazn-1';
  if (/\bdazn\s*2\b(?!\s*(?:de|uk|ca|it|tw|jp))/.test(name)) return 'dazn-2';
  if (/\bdazn\s*3\b(?!\s*(?:de|uk|ca|it|tw|jp))/.test(name)) return 'dazn-3';
  if (/\bdazn\s*4\b(?!\s*(?:de|uk|ca|it|tw|jp))/.test(name)) return 'dazn-4';
  if (/\bdazn\s*combat\b/.test(name)) return 'dazn-combat';

  // Movistar LaLiga TV & multiplexes
  if (
    /\b(?:m\.?\s*|movistar\s*(?:\+\s*)?|m\+\s*)la\s*liga(?:\s*tv)?\s*2\b/.test(name) ||
    /\blaliga\s*tv\s*(?:por\s*m\+\s*)?2\b/.test(name)
  ) {
    return 'mplus-laliga2';
  }
  if (
    /\b(?:m\.?\s*|movistar\s*(?:\+\s*)?|m\+\s*)la\s*liga(?:\s*tv)?\s*3\b/.test(name) ||
    /\blaliga\s*tv\s*(?:por\s*m\+\s*)?3\b/.test(name)
  ) {
    return 'mplus-laliga3';
  }
  if (
    (/\b(?:m\.?\s*|movistar\s*(?:\+\s*)?|m\+\s*)la\s*liga(?:\s*tv)?(?:\s*1)?\b(?!\s*(?:[2-9]|1\d))/.test(
      name
    ) ||
      /(?:^|\W)la\s*liga\s*(?:1\b|tv\b|uhd\b|fhd\b|hd\b|\W*$)/.test(name)) &&
    !/\bdazn\b|\bhypermotion\b|\bsmart\s*bank\b|\bsmartbank\b|\bbar\b/.test(name)
  ) {
    return 'mplus-laliga';
  }

  // LaLiga Hypermotion
  if (/\b(?:m\.?\s*|la\s*liga\s*(?:tv\s*)?)?(?:hypermotion|smart\s*bank|smartbank)\s*2\b/.test(name)) {
    return 'mplus-hypermotion2';
  }
  if (
    /\b(?:m\.?\s*|la\s*liga\s*(?:tv\s*)?)?(?:hypermotion|smart\s*bank|smartbank)(?:\s*1)?\b(?!\s*[2-9])/.test(
      name
    )
  ) {
    return 'mplus-hypermotion';
  }

  // Movistar Liga de Campeones
  if (
    /\b(?:m\.?\s*|movistar\s*(?:\+\s*)?|m\+\s*)?(?:(?:liga\s*de\s*)?campeones|lcampeons)\s*2\b/.test(
      name
    )
  ) {
    return 'mplus-champions2';
  }
  if (
    /\b(?:m\.?\s*|movistar\s*(?:\+\s*)?|m\+\s*)?(?:(?:liga\s*de\s*)?campeones|lcampeons)\s*3\b/.test(
      name
    )
  ) {
    return 'mplus-champions3';
  }
  if (
    /\b(?:m\.?\s*|movistar\s*(?:\+\s*)?|m\+\s*)?(?:(?:liga\s*de\s*)?campeones|lcampeons)(?:\s*1)?\b(?!\s*(?:[2-9]|1\d))/.test(
      name
    )
  ) {
    return 'mplus-champions';
  }

  // Ellas Vamos (must come before generic Vamos)
  if (/\bellas\s*(?:#?v|vamos|por\s*m\+)\b|\b(?:m\+|m\.|movistar)\s*ellas\b/.test(name)) {
    return 'mplus-ellas';
  }

  // Movistar Vamos
  if (/(?:^|\W)(?:movistar\s*|m\+\s*|m\.\s*)?#?\s*vamos\s*2\b/.test(name)) return 'mplus-vamos2';
  if (/(?:^|\W)(?:movistar\s*|m\+\s*|m\.\s*)?#?\s*vamos\b(?!\s*[2-9])/.test(name)) {
    return 'mplus-vamos';
  }

  // Movistar Deportes 1..4 (supports both singular "Deporte" and plural "Deportes")
  if (/\b(?:movistar|m\+|m\.?)\s*deportes?\s*2\b/.test(name)) return 'mplus-deportes2';
  if (/\b(?:movistar|m\+|m\.?)\s*deportes?\s*3\b/.test(name)) return 'mplus-deportes3';
  if (/\b(?:movistar|m\+|m\.?)\s*deportes?\s*4\b/.test(name)) return 'mplus-deportes4';
  if (/\b(?:movistar|m\+|m\.?)\s*deportes?(?:\s*1)?\b(?!\s*[2-9])/.test(name)) {
    return 'mplus-deportes';
  }

  // Movistar Golf & Eurosport
  if (/\b(?:movistar|m\+|m\.?)\s*golf\b|\bgolf\s+por\s+m\+/.test(name)) return 'mplus-golf';
  if (/\beurosport\s*1\b/.test(name)) return 'mplus-eurosport1';
  if (/\beurosport\s*2\b/.test(name)) return 'mplus-eurosport2';

  // Movistar Cine & Series linear channels (strictly separated from #0 / Movistar Plus+)
  if (/\b(?:movistar|m\+|m\.?)\s*estrenos?\b|\bestrenos\s+por\s+m\+/.test(name)) {
    return 'mplus-estrenos';
  }
  if (
    /\b(?:movistar|m\+|m\.?)\s*cine\s*(?:espanol|espa[nñ]ol|n\b)|\bcine\s*espanol\s+por\s+m\+/.test(
      name
    )
  ) {
    return 'mplus-cine-espanol';
  }
  if (/\b(?:movistar|m\+|m\.?)\s*cine\b|\bcine\s+por\s+m\+/.test(name)) {
    return 'mplus-cine';
  }
  if (/\b(?:movistar|m\+|m\.?)\s*series\s*2\b|\bseries\s*2\s+por\s+m\+/.test(name)) {
    return 'mplus-series2';
  }
  if (/\b(?:movistar|m\+|m\.?)\s*series(?:\s*1)?\b(?!\s*[2-9])|\bseries\s+por\s+m\+/.test(name)) {
    return 'mplus-series';
  }
  if (/\b(?:movistar|m\+|m\.?)\s*accion\b|\baccion\s+por\s+m\+/.test(name)) {
    return 'mplus-accion';
  }
  if (/\b(?:movistar|m\+|m\.?)\s*comedia\b|\bcomedia\s+por\s+m\+/.test(name)) {
    return 'mplus-comedia';
  }
  if (/\b(?:movistar|m\+|m\.?)\s*drama\b|\bdrama\s+por\s+m\+/.test(name)) {
    return 'mplus-drama';
  }
  if (/\b(?:movistar|m\+|m\.?)\s*clasicos?\b|\bclasicos\s+por\s+m\+/.test(name)) {
    return 'mplus-clasicos';
  }

  // Movistar Plus+ flagship dial 7 (#0 / M+ Plus)
  if (
    /\bmovistar\s*plus\+?\b|\bm\+\s*(?:#?0|plus|2\s*plus)\b|\bm\.\s*(?:#?0|plus)\b|\b#0\s*(?:de\s*movistar|por\s*m\+)\b/.test(
      name
    )
  ) {
    return 'mplus-canal';
  }

  return null;
}

export function isDirectMovistarM3uTrack(track: {
  id?: string;
  label?: string;
  sourceUrl?: string;
}): boolean {
  const id = String(track.id || '').trim();
  if (id.startsWith(MOVISTAR_DIRECT_M3U_TRACK_ID_PREFIX)) return true;
  const lbl = String(track.label || '');
  return /^Señal Directa Movistar M3U\b/i.test(lbl);
}

export function inferDirectM3uQualityLabel(rawName: string, rawUrl: string): string {
  const hay = `${rawName} ${rawUrl}`.toLowerCase();
  if (/\b(?:hevc|h\.?265|x265)\b/.test(hay)) return '1080p HEVC';
  if (/\b(?:4k|uhd|2160p?)\b/.test(hay)) return '4K UHD';
  if (/\b(?:1080p?|fhd|full\s*hd)\b/.test(hay)) return '1080p FHD';
  if (/\b(?:720p?|hd)\b/.test(hay)) return '720p HD';
  if (/\b(?:576p?|480p?|sd)\b/.test(hay)) return '576p SD';
  return '1080p HD';
}

export function buildDirectMovistarM3uTrack(
  channelId: string,
  channelName: string,
  entry: Pick<DiscoveredIptvEntry, 'name' | 'url' | 'sourceId' | 'headers'>,
  index: number
): TrackRecord {
  const quality = inferDirectM3uQualityLabel(entry.name, entry.url);
  const sourceLabel = entry.sourceId
    .replace(/^local-m3u-/, '')
    .replace(/^env-movistar-/, 'M3U ')
    .replace(/[-_]+/g, ' ')
    .trim();
  const suffix = sourceLabel ? ` · ${sourceLabel}` : '';
  return {
    id: `${MOVISTAR_DIRECT_M3U_TRACK_ID_PREFIX}${channelId}-${index}`,
    label: `Señal Directa Movistar M3U ${index + 1} (${channelName}${suffix})`,
    lang: 'ES',
    quality,
    sourceUrl: entry.url,
    resolverType: 'tdt_hls',
    ...(entry.headers?.referer ? { referer: entry.headers.referer } : {}),
  };
}
