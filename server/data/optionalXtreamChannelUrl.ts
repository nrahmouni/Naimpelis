import type { InternationalTdtChannelDef } from './internationalChannelTypes.ts';

function readEnv(name: string): string {
  return String(process.env[name] || '').trim();
}

/**
 * Builds an optional server-configured Xtream live HLS URL from environment
 * variables without hardcoding provider credentials in source code.
 * Returns an empty string when credentials are not configured so callers can
 * cleanly omit unconfigured tracks.
 */
export function buildOptionalInternationalXtreamUrl(streamId: string): string {
  const baseUrl = readEnv('INTERNATIONAL_XTREAM_BASE_URL').replace(/\/+$/, '');
  const username = readEnv('INTERNATIONAL_XTREAM_USER');
  const password = readEnv('INTERNATIONAL_XTREAM_PASS');
  if (!baseUrl || !username || !password || !streamId) {
    return '';
  }
  return `${baseUrl}/live/${encodeURIComponent(username)}/${encodeURIComponent(password)}/${encodeURIComponent(streamId)}.m3u8`;
}

/**
 * Filters out unconfigured tracks (empty sourceUrl) and removes channel
 * definitions that have zero remaining playable tracks.
 */
export function filterConfiguredInternationalChannels(
  defs: InternationalTdtChannelDef[]
): InternationalTdtChannelDef[] {
  return defs
    .map((def) => ({
      ...def,
      channels: def.channels.filter((ch) => Boolean(ch.sourceUrl && ch.sourceUrl.trim())),
    }))
    .filter((def) => def.channels.length > 0);
}
