// Reuse only public resolver data already available during HTML rendering.
// Keep the request query (possibly containing a signed signal) out of the key.
export function encodeInitialPlayback(path: string, result: {
  kind: string; found: boolean; requestedSeason?: number; requestedEpisode?: number;
  movie?: unknown; series?: unknown; channel?: unknown; match?: any;
}) {
  const { kind, found, requestedSeason, requestedEpisode } = result;
  if (!found || (kind !== 'movie' && kind !== 'series' && kind !== 'channel' && kind !== 'match')) return;
  if (!result[kind]) return;
  if (kind === 'match' && (!result.match.isLive || !result.match.channels?.length)) return;
  const json = JSON.stringify({
    path: path.split('?')[0], kind, found, [kind]: result[kind], requestedSeason, requestedEpisode,
  }).replace(/[<>&]/g, c => '\\u00' + c.charCodeAt(0).toString(16));
  if (json.length <= 48 * 1024) return json;
}

export function parseInitialPlayback(json: string, navigation: string, route: string, kind: string, age: number) {
  try {
    const url = new URL(navigation);
    if (url.pathname + url.search !== route || age > 30_000) return null;
    const result = JSON.parse(json);
    return result?.found && result.path === url.pathname && result.kind === kind && result[kind] ? result : null;
  } catch {
    return null;
  }
}

export function takeInitialPlayback(route: string, kind: string) {
  const node = document.head.querySelector('script#riffan-initial-playback[type="application/json"]');
  if (!node) return null;
  node.remove();
  const navigation = performance.getEntriesByType?.('navigation')[0];
  return navigation ? parseInitialPlayback(node.textContent || '', navigation.name, route, kind, performance.now()) : null;
}
