/**
 * @module shared/rbtvChannelPriority
 * @description Canonical channel prioritization, language inference, and track-ID
 * parsing for RBTV+ ("En directo") live match feeds.
 *
 * Priority order (lower tier wins; ties preserve upstream order):
 *   0 — Movistar2 (e.g. "Movistar2", "Movistar 2", "Movistar+ 2")
 *   1 — Other Movistar feeds (e.g. "Movistar", "Movistar1", "Movistar LaLiga", "M+ LaLiga")
 *   2 — Other Spanish (Spain) feeds (e.g. "DAZN ES", "DAZN LaLiga", "LaLiga TV", "Vamos", "ES", "ESP")
 *   3 — Spanish LATAM / US-Spanish feeds (e.g. "ESPN Deportes", "DSports", "TUDN", "Fox Deportes")
 *   4 — All other feeds
 */

export interface ParsedRbtvTrackId {
  matchId: number;
  streamId: number;
  variant: string;
}

const RBTV_TRACK_ID_RE = /^rbtv-live-(\d+)-(\d+)-(p|b\d+)$/i;

export function parseRbtvTrackId(raw?: string | null): ParsedRbtvTrackId | null {
  const m = RBTV_TRACK_ID_RE.exec(String(raw || '').trim());
  if (!m) return null;
  const matchId = Number.parseInt(m[1], 10);
  const streamId = Number.parseInt(m[2], 10);
  if (!Number.isSafeInteger(matchId) || matchId <= 0) return null;
  if (!Number.isSafeInteger(streamId) || streamId <= 0) return null;
  return { matchId, streamId, variant: m[3].toLowerCase() };
}

function normalizeChannelLabel(rawLabel?: string | null): string {
  return String(rawLabel || '')
    .replace(/^\s*rbtv\+?\s*[·:\-|]\s*/i, '')
    .replace(/\s*\(\s*mirror\s*\d+\s*\)\s*$/i, '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

const MOVISTAR_2_RE = /\bmovistar(?:\s*plus|\+)?\s*2\b/i;
const MOVISTAR_ANY_RE =
  /\bmovistar\d*\b|\bm\+\s*(?:laliga|liga|deportes|vamos|futbol|champions|plus|\d+)\b|\bm\.\s*(?:laliga|liga|deportes|vamos|champions)\b/i;

const EXPLICIT_NON_SPANISH_RE =
  /\b(?:en|eng|english|uk|gb|us|usa|aus|fr|fre|french|de|ger|german|it|ita|italian|pt|por|portuguese|br|bra|brazil|arabic|arab|nl|dutch|pl|polish|tr|turkish|ru|russian|zh|cn|hk|tw)\b/i;

const EXPLICIT_SPAIN_SPANISH_RE =
  /\b(?:es|esp|spa|espanol|castellano|spanish|spain|espana)\b|\((?:es|esp|spa)\)|\[(?:es|esp|spa)\]/i;

const SPAIN_BROADCASTER_RE =
  /\b(?:vamos|gol\s*play|gol\s*tv|gol\s*stadium|teledeporte|tdp|rtve|la\s*1|la\s*2|tve|cuatro|telecinco|antena\s*3|esport\s*3|tv3|real\s*madrid\s*tv|barca\s*one)\b|#vamos/i;

const DAZN_SPANISH_RE =
  /\bdazn\b.*\b(?:es|esp|laliga|espana|spanish|espanol)\b|\b(?:es|esp|laliga)\b.*\bdazn\b/i;

const LALIGA_RE = /\blaliga\b/i;

const ARABIC_RE = /\b(?:bein\s*sports?\s*(?:ar|arabic|mena|max\s*ar)|ssc\b|al\s*kass|abu\s*dhabi\s*sports?)\b/i;

const LATAM_SPANISH_RE =
  /\b(?:espn\s*deportes|fox\s*deportes|telemundo(?:\s*deportes)?|tudn|univision|unimas|dsports|directv|tyc\s*sports?|win\s*sports?|goltv|claro\s*sports?|caliente\s*tv|tv\s*azteca|azteca\s*(?:7|deportes)|caracol|rcn|telefe|tv\s*publica|vix\+?)\b/i;

const LATAM_NETWORK_REGIONAL_RE =
  /\b(?:espn|fox\s*sports?|tnt\s*sports?|disney\+?|star\+?)\b.*\b(?:mx|mex|ar|arg|co|col|cl|chi|pe|per|ec|ecu|uy|uru|lat|latam|sur|norte|deportes|es|esp|spanish|espanol)\b/i;

const LATAM_LANG_TAG_RE = /\b(?:lat|latam|mx|mex|arg|col|esp\s*lat)\b|\((?:lat|mx|arg)\)|\[(?:lat|mx|arg)\]/i;

const ENGLISH_CHANNEL_RE =
  /\b(?:en|eng|english|us|usa|uk|gb|aus|fubo|sky\s*sports?|tnt\s*sports?\s*uk|bt\s*sport|peacock|nbc|cbs|paramount|espn\+|espn\s*us|optus|supersport|tsn|sportsnet|premier\s*sports?|itv|bbc|stan\s*sport)\b/i;

/**
 * Returns a priority tier (0 = highest, 4 = default) for an RBTV channel label.
 */
export function getRbtvChannelPriorityTier(rawLabel?: string | null): number {
  const clean = normalizeChannelLabel(rawLabel);
  if (!clean) return 4;

  // Tier 0: Movistar2 (explicit top preference)
  if (MOVISTAR_2_RE.test(clean)) return 0;

  // Tier 1: Any other Movistar / M+ channel
  if (MOVISTAR_ANY_RE.test(clean)) return 1;

  // Guard Arabic channels (e.g. beIN AR) from matching Argentina "AR"
  if (ARABIC_RE.test(clean)) return 4;

  // Tier 2: Spain / explicit Spanish channels
  if (DAZN_SPANISH_RE.test(clean) || SPAIN_BROADCASTER_RE.test(clean)) return 2;
  if (EXPLICIT_SPAIN_SPANISH_RE.test(clean)) return 2;
  if (LALIGA_RE.test(clean) && !EXPLICIT_NON_SPANISH_RE.test(clean)) return 2;

  // Tier 3: Spanish LATAM / US-Spanish channels
  if (
    LATAM_SPANISH_RE.test(clean) ||
    LATAM_NETWORK_REGIONAL_RE.test(clean) ||
    (LATAM_LANG_TAG_RE.test(clean) && !EXPLICIT_NON_SPANISH_RE.test(clean))
  ) {
    return 3;
  }

  return 4;
}

/**
 * Infers a StreamTrack language code from an RBTV channel label so Spanish feeds
 * display as ES/LAT (and English feeds as EN) instead of generic OTRO/UND.
 */
export function detectRbtvChannelLang(rawLabel?: string | null): 'ES' | 'LAT' | 'EN' | 'UND' {
  const tier = getRbtvChannelPriorityTier(rawLabel);
  if (tier <= 2) return 'ES';
  if (tier === 3) return 'LAT';

  const clean = normalizeChannelLabel(rawLabel);
  if (clean && ENGLISH_CHANNEL_RE.test(clean)) return 'EN';
  return 'UND';
}

/**
 * Stably sorts RBTV channels by Spanish/Movistar preference (Movistar2 > Movistar > Spanish > rest),
 * preserving upstream order within the same priority tier.
 */
export function prioritizeRbtvChannels<T extends { label: string }>(
  channels: readonly T[]
): T[] {
  return channels
    .map((item, idx) => ({ item, idx, tier: getRbtvChannelPriorityTier(item.label) }))
    .sort((a, b) => a.tier - b.tier || a.idx - b.idx)
    .map((entry) => entry.item);
}

/**
 * Selects up to `limit` prioritized channel metadata entries for server-side resolution,
 * guaranteeing that an explicitly requested `requiredStreamId` (e.g. from a shared link)
 * is always included even if it fell outside the top `limit` entries.
 */
export function selectRbtvChannelsToResolve<T extends { streamId: number; label: string }>(
  metas: readonly T[],
  limit = 6,
  requiredStreamId?: number
): T[] {
  const prioritized = prioritizeRbtvChannels(metas);
  const selected = prioritized.slice(0, limit);
  if (
    typeof requiredStreamId === 'number' &&
    requiredStreamId > 0 &&
    !selected.some((m) => m.streamId === requiredStreamId)
  ) {
    const required = prioritized.find((m) => m.streamId === requiredStreamId);
    if (required) {
      selected.push(required);
    }
  }
  return selected;
}

/**
 * Resolves the target track index for a shared match deep link.
 * For RBTV tracks (`rbtv-live-<matchId>-<streamId>-<variant>`), matches the stable track ID
 * (and then same streamId primary/mirror) BEFORE comparing `signalParam`, because old shared
 * links contain expired signed HLS tokens in `signalParam` while the resolver returns fresh URLs.
 */
export function selectSharedMatchTrackIndex(
  channels: ReadonlyArray<{
    id?: string;
    label?: string;
    sourceUrl?: string;
    resolvedStreamUrl?: string;
  }>,
  opts: { channelParam?: string; signalParam?: string; trackIndex?: number }
): { index: number; explicit: boolean } {
  if (!channels || channels.length === 0) {
    return { index: 0, explicit: false };
  }

  const reqSignal = opts.signalParam?.trim() || '';
  const reqChannel = opts.channelParam?.trim() || '';
  const reqChannelLow = reqChannel.toLowerCase();
  const reqTrackIdx = opts.trackIndex;
  const parsedRbtv = parseRbtvTrackId(reqChannel);

  if (parsedRbtv) {
    let matched = channels.findIndex(
      (ch) => String(ch.id || '').trim().toLowerCase() === reqChannelLow
    );
    if (matched < 0) {
      const primaryId = `rbtv-live-${parsedRbtv.matchId}-${parsedRbtv.streamId}-p`;
      matched = channels.findIndex(
        (ch) => String(ch.id || '').trim().toLowerCase() === primaryId
      );
    }
    if (matched < 0) {
      const streamPrefix = `rbtv-live-${parsedRbtv.matchId}-${parsedRbtv.streamId}-`;
      matched = channels.findIndex((ch) =>
        String(ch.id || '').trim().toLowerCase().startsWith(streamPrefix)
      );
    }
    if (matched < 0 && reqSignal) {
      matched = channels.findIndex(
        (ch) => ch.sourceUrl === reqSignal || ch.resolvedStreamUrl === reqSignal
      );
    }
    if (
      matched < 0 &&
      typeof reqTrackIdx === 'number' &&
      reqTrackIdx >= 0 &&
      reqTrackIdx < channels.length
    ) {
      matched = reqTrackIdx;
    }
    return { index: matched >= 0 ? matched : 0, explicit: true };
  }

  let matched = -1;
  if (reqSignal) {
    matched = channels.findIndex(
      (ch) => ch.sourceUrl === reqSignal || ch.resolvedStreamUrl === reqSignal
    );
  }
  if (matched < 0 && reqChannelLow) {
    matched = channels.findIndex(
      (ch) =>
        String(ch.id || '').trim().toLowerCase() === reqChannelLow ||
        String(ch.label || '').trim().toLowerCase() === reqChannelLow ||
        String(ch.sourceUrl || '').trim().toLowerCase() === reqChannelLow
    );
    if (matched < 0) {
      matched = channels.findIndex((ch) =>
        String(ch.label || '').toLowerCase().includes(reqChannelLow)
      );
    }
  }
  if (
    matched < 0 &&
    typeof reqTrackIdx === 'number' &&
    reqTrackIdx >= 0 &&
    reqTrackIdx < channels.length
  ) {
    matched = reqTrackIdx;
  }
  if (matched >= 0) {
    return { index: matched, explicit: true };
  }
  return { index: 0, explicit: false };
}

