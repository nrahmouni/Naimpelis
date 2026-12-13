/**
 * Permanent editorial exclusion for retired/unreliable Octopus TV sports feeds.
 * Covers DAZN LaLiga FHD · Octopus TV and all Octopus TV sports/football channels
 * across static catalogs, Xtream warm caches, match boards, and client switchers.
 */

const OCTOPUS_SPORTS_STREAM_IDS = new Set([
  '729724',
  '729721',
  '742666',
  '742667',
  '742674',
  '742686',
  '742687',
  '742723',
  '742765',
  '742785',
  '742786',
  '742787',
  '742788',
  '742789',
  '742797',
  '743038',
]);

const SPORTS_CHANNEL_ID_RE =
  /^(?:dazn|mplus-(?:laliga|hypermotion|champions|deportes|vamos|golf|eurosport)|bein|espn|dsports|tnt-sports|mux-|ch-(?:f1|ucl|mdep|laliga|mlaliga|nba))/i;

const SPORTS_CONTEXT_RE =
  /\b(?:dazn|la\s*liga|laliga|hypermotion|campeones|champions|deportes?|vamos|eurosport|bein|espn|dsports|tnt\s*sports|golf|f1|f[oó]rmula\s*1|motogp|motor|f[uú]tbol|futbol|premier|bundesliga|serie\s*a|nba|boxeo|ufc|tenis|sport|copa\s*del\s*rey)\b/i;

function isOctopusProviderTrack(track: { id?: string; label?: string; sourceUrl?: string }): boolean {
  const id = String(track.id || '').toLowerCase();
  const label = String(track.label || '');
  const src = String(track.sourceUrl || '');
  return (
    /\/api\/providers\/(?:live|stream)\/octopus-tv\//i.test(src) ||
    /octopus\s*tv/i.test(label) ||
    /(?:^|-)octopus(?:-|$|\d)/.test(id)
  );
}

export function isRetiredOctopusSportsSignal(
  track: { id?: string; label?: string; sourceUrl?: string },
  channelId?: string
): boolean {
  if (!isOctopusProviderTrack(track)) return false;

  const id = String(track.id || '').toLowerCase();
  const label = String(track.label || '');
  const src = String(track.sourceUrl || '');
  const chId = String(channelId || '').trim();

  if (/(?:^|-)(?:m?laliga|dazn[a-z0-9]*|mhyper|mucl|mdep\d?|mgolf|mvamos|euro\d?|espn\d?|dsp[a-z0-9]*|bein\d?|tntsp)-?.*octopus/i.test(id)) {
    return true;
  }

  const streamIdMatch = src.match(/\/api\/providers\/(?:live|stream)\/octopus-tv\/(\d+)/i);
  if (streamIdMatch && OCTOPUS_SPORTS_STREAM_IDS.has(streamIdMatch[1])) {
    return true;
  }

  if (chId && SPORTS_CHANNEL_ID_RE.test(chId)) {
    return true;
  }

  if (SPORTS_CONTEXT_RE.test(label) || SPORTS_CONTEXT_RE.test(id)) {
    return true;
  }

  return false;
}

/** Backwards-compatible export used across server/client filters and tests. */
export function isRetiredMovistarLaLigaOctopusSignal(
  track: { id?: string; label?: string; sourceUrl?: string },
  channelId?: string
): boolean {
  return isRetiredOctopusSportsSignal(track, channelId);
}
