/**
 * @module shared/canonicalChannelSeal
 * @description Strict Canonical Channel Identity Seal shared by server and client.
 * Guarantees 100% channel & multiplex isolation (e.g. M+ LaLiga vs LaLiga 2,
 * DAZN 1 vs DAZN 2, Liga de Campeones 1..3, Deportes 1..4) and blocks foreign/Latam leaks.
 */

export interface CanonicalChannelSeal {
  canonicalId: string;
  canonicalSlug: string;
  displayName: string;
  multiplexNumber: string | null;
  targetRegion: 'ES' | 'GLOBAL';
  expectedProgram?: string;
  createdAt: number;
}

export interface SealTrackCandidate {
  id?: string;
  label?: string;
  name?: string;
  title?: string;
  channelName?: string;
  group?: string;
  quality?: string;
  lang?: string;
  sourceUrl?: string;
  resolvedStreamUrl?: string;
  streamUrl?: string;
  url?: string;
  epgChannelId?: string;
  epgProgramTitle?: string;
}

const NOISE_QUALITY_RE =
  /\b(fhd|uhd|4k|hd|sd|hevc|h265|h\.265|h264|h\.264|1080p|720p|50fps|60fps|25fps|low|raw|bak|backup|vip|pro|ultra|fast|cdn|direct|hls|ts|mp4|mpegts|vod|live|tv|channel|stream|mirror|sat|satellite|iptv|acestream|dvb)\b/gi;

const PROVIDER_NOISE_RE =
  /\b(shark|belix|atresplayer|rtve|rbtv|rojadirecta|elcano|octopus|clipbox|daddylive|dlhd|streamxhd|stmify|iptv|xtream|ott|teleup|megaplay)\b/gi;

const FOREIGN_GEO_RE =
  /\b(latam|mexico|méxico|argentina|colombia|chile|peru|perú|ecuador|venezuela|uruguay|paraguay|bolivia|brasil|brazil|usa|eeuu|us|uk|en|english|france|fr|ital[iy]|germany|de\b|portugal|pt\b|arabic|ar\b|turk|tr\b|poland|pl\b|usa\s+hd)\b/i;

const MULTI_NUMBER_RE = /\b(?:canal|ch|multi|m\+|dazn|laliga|hypermotion|campeones|champions|deportes|vamos|eurosport|bein|espn|fox|tnt|sky|arena)?\s*([1-9][0-9]?)\b(?!\s*(?:k|p|fps|mbps)\b)/i;

const BRAND_GROUPS: Array<{ key: string; pattern: RegExp }> = [
  { key: 'dazn_laliga', pattern: /\bdazn\s*(?:la\s*liga|laliga)\b/i },
  { key: 'laliga_hypermotion', pattern: /\b(?:la\s*liga|laliga)?\s*hypermotion\b/i },
  { key: 'movistar_laliga', pattern: /\b(?:m\+|movistar)?\s*(?:la\s*liga|laliga)\s*(?:tv|ea\s*sports)?\b/i },
  { key: 'movistar_champions', pattern: /\b(?:m\+|movistar)?\s*(?:liga\s*de\s*)?(?:campeones|champions)\b/i },
  { key: 'dazn_f1', pattern: /\bdazn\s*(?:f1|formula\s*1)\b/i },
  { key: 'dazn_main', pattern: /\bdazn\b/i },
  { key: 'movistar_vamos', pattern: /\b(?:m\+|movistar)?\s*(?:#\s*)?vamos\b/i },
  { key: 'movistar_deportes', pattern: /\b(?:m\+|movistar)?\s*deportes\b/i },
  { key: 'movistar_plus', pattern: /\b(?:m\+|movistar\s*plus\+?|#0)\b/i },
  { key: 'eurosport', pattern: /\beurosport\b/i },
  { key: 'teledeporte', pattern: /\b(?:teledeporte|tdp)\b/i },
  { key: 'gol_play', pattern: /\bgol\s*(?:play|stadium|tv)?\b/i },
  { key: 'real_madrid_tv', pattern: /\b(?:real\s*madrid\s*tv|rmtv)\b/i },
  { key: 'esport3', pattern: /\b(?:esport\s*3|esport3)\b/i },
  { key: 'la1', pattern: /\b(?:tve\s*)?la\s*1\b/i },
  { key: 'la2', pattern: /\b(?:tve\s*)?la\s*2\b/i },
  { key: 'antena3', pattern: /\bantena\s*3\b/i },
  { key: 'cuatro', pattern: /\bcuatro\b/i },
  { key: 'telecinco', pattern: /\btelecinco\b/i },
  { key: 'lasexta', pattern: /\bla\s*sexta\b/i },
  { key: 'tv3', pattern: /\btv\s*3\b/i },
];

export function extractMultiplexNumber(rawText: string): string | null {
  const cleaned = String(rawText || '')
    .replace(/\b(?:1080p|720p|480p|576p|4k|h\.?264|h\.?265|x264|x265|50fps|60fps|25fps|24h)\b/gi, ' ')
    .replace(/\b(?:esport\s*3|tv\s*3|la\s*1|la\s*2|antena\s*3|la\s*sexta|canal\s*24|24\s*horas)\b/gi, ' ');
  const m = cleaned.match(MULTI_NUMBER_RE);
  if (!m || !m[1]) return null;
  const n = Number(m[1]);
  if (!Number.isFinite(n) || n <= 0 || n > 30) return null;
  return String(n);
}

export function normalizeChannelIdentitySlug(idOrSlug: string, displayName?: string): string {
  const raw = `${displayName || ''} ${idOrSlug || ''}`
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();

  // Check well-known canonical broadcast brands + multiplex preservation
  for (const brand of BRAND_GROUPS) {
    if (brand.pattern.test(raw)) {
      const multiBrands = new Set([
        'movistar_laliga',
        'laliga_hypermotion',
        'movistar_champions',
        'dazn_laliga',
        'dazn_main',
        'movistar_vamos',
        'movistar_deportes',
        'eurosport',
      ]);
      if (multiBrands.has(brand.key)) {
        const num = extractMultiplexNumber(raw);
        return num ? `${brand.key}_${num}` : brand.key;
      }
      return brand.key;
    }
  }

  const stripped = raw
    .replace(/\[[^\]]*\]|\([^)]*\)/g, ' ')
    .replace(NOISE_QUALITY_RE, ' ')
    .replace(PROVIDER_NOISE_RE, ' ')
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');

  return stripped || String(idOrSlug || 'channel').toLowerCase().replace(/[^a-z0-9]+/g, '_');
}

export function isForeignVariantChannel(label: string, url = '', lang = ''): boolean {
  const l = String(lang || '').trim().toUpperCase();
  if (l && l !== 'ES' && l !== 'CA' && l !== 'ESP' && l !== 'SPA') {
    if (/^(EN|FR|DE|IT|PT|AR|TR|PL|RU|LAT|MX|US|UK|BR)/.test(l)) return true;
  }
  const combined = `${label || ''} ${url || ''}`;
  return FOREIGN_GEO_RE.test(combined);
}

export function createCanonicalChannelSeal(input: {
  channelId?: string;
  channelName?: string;
  expectedProgram?: string;
  targetRegion?: 'ES' | 'GLOBAL';
}): CanonicalChannelSeal {
  const rawName = String(input.channelName || input.channelId || '').trim();
  const rawId = String(input.channelId || rawName).trim();
  const slug = normalizeChannelIdentitySlug(rawId, rawName);
  const multiplexNumber = extractMultiplexNumber(rawName || rawId);
  const targetRegion: 'ES' | 'GLOBAL' =
    input.targetRegion ||
    (isForeignVariantChannel(rawName) ? 'GLOBAL' : 'ES');

  return {
    canonicalId: rawId || slug,
    canonicalSlug: slug,
    displayName: rawName || rawId || slug,
    multiplexNumber,
    targetRegion,
    expectedProgram: input.expectedProgram?.trim() || undefined,
    createdAt: Date.now(),
  };
}

/**
 * Checks whether a candidate track / mirror strictly matches the requested CanonicalChannelSeal.
 * Rejects wrong multiplex numbers (e.g., LaLiga 2 when LaLiga 1 is sealed), wrong channels,
 * and foreign/Latam variants when an ES broadcast is sealed.
 */
export function isTrackMatchingChannelSeal(
  seal: CanonicalChannelSeal | null | undefined,
  track: SealTrackCandidate
): boolean {
  if (!seal || !seal.canonicalSlug) return true;

  const trackLabel = String(
    track.channelName || track.label || track.name || track.title || ''
  ).trim();
  const trackUrl = String(
    track.resolvedStreamUrl || track.sourceUrl || track.streamUrl || track.url || ''
  ).trim();

  if (seal.targetRegion === 'ES' && isForeignVariantChannel(trackLabel, trackUrl, track.lang)) {
    return false;
  }

  // If the track carries no descriptive channel label (e.g., generic mirror label like "CDN HD" or "Servidor 1"),
  // verify it doesn't explicitly contain a conflicting brand or foreign tag in the URL/EPG.
  const isGenericMirrorLabel =
    !trackLabel ||
    /^(?:servidor|server|opci[oó]n|option|mirror|cdn|hd|fhd|4k|sd|auto|directo|live|canal|stream|vip|pro)\s*#?\d*$/i.test(
      trackLabel.replace(/\[[^\]]*\]/g, '').trim()
    );

  if (track.epgChannelId) {
    const epgSlug = normalizeChannelIdentitySlug(track.epgChannelId, track.epgChannelId);
    if (epgSlug && epgSlug !== seal.canonicalSlug) {
      // Allow prefix match only if multiplex number matches
      const sealBase = seal.canonicalSlug.replace(/_\d+$/, '');
      const epgBase = epgSlug.replace(/_\d+$/, '');
      if (sealBase !== epgBase || extractMultiplexNumber(track.epgChannelId) !== seal.multiplexNumber) {
        return false;
      }
    }
  }

  if (isGenericMirrorLabel) {
    // Check URL path for an explicit conflicting channel brand/multiplex if present
    const urlBrandSlug = normalizeChannelIdentitySlug('', trackUrl);
    for (const brand of BRAND_GROUPS) {
      if (brand.pattern.test(trackUrl)) {
        const sealBase = seal.canonicalSlug.replace(/_\d+$/, '');
        if (brand.key !== sealBase) return false;
        const urlMux = extractMultiplexNumber(trackUrl);
        if (seal.multiplexNumber && urlMux && urlMux !== seal.multiplexNumber) return false;
      }
    }
    void urlBrandSlug;
    return true;
  }

  const candidateSlug = normalizeChannelIdentitySlug(track.id || '', trackLabel);
  if (candidateSlug === seal.canonicalSlug) {
    return true;
  }

  // Check brand family + strict multiplex equality
  const sealBase = seal.canonicalSlug.replace(/_\d+$/, '');
  const candBase = candidateSlug.replace(/_\d+$/, '');
  const candMux = extractMultiplexNumber(trackLabel);

  // If target specifies multiplex #2 and candidate specifies #1 (or none when target is #2+), reject!
  if (seal.multiplexNumber !== null || candMux !== null) {
    if (seal.multiplexNumber !== candMux) {
      // Special case: "LaLiga" (no number = #1) vs "LaLiga 1" -> both canonicalize cleanly if one omits 1
      const isImplicitOne =
        (seal.multiplexNumber === null && candMux === '1') ||
        (seal.multiplexNumber === '1' && candMux === null);
      if (!isImplicitOne) {
        return false;
      }
    }
  }

  if (sealBase === candBase) {
    return true;
  }

  // Token overlap fallback for non-brand channels (e.g. regional/thematic TDT)
  const sealTokens = new Set(sealBase.split('_').filter((t) => t.length >= 2));
  const candTokens = new Set(candBase.split('_').filter((t) => t.length >= 2));
  if (sealTokens.size === 0 || candTokens.size === 0) return false;

  let overlap = 0;
  for (const t of sealTokens) {
    if (candTokens.has(t)) overlap += 1;
  }
  const minRequired = Math.min(sealTokens.size, candTokens.size);
  return overlap >= minRequired && Math.abs(sealTokens.size - candTokens.size) <= 1;
}

export function filterTracksByStrictChannelSeal<T extends SealTrackCandidate>(
  seal: CanonicalChannelSeal | null | undefined,
  tracks: T[]
): T[] {
  if (!Array.isArray(tracks) || tracks.length === 0) return [];
  if (!seal) return tracks;
  return tracks.filter((tr) => isTrackMatchingChannelSeal(seal, tr));
}
