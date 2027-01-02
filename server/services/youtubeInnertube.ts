/**
 * @module youtubeInnertube
 * @description Cliente mínimo de la API InnerTube de YouTube
 * (`youtubei.googleapis.com/youtubei/v1/*`) sin necesidad de API key.
 * Es el mismo mecanismo que usan clientes oficiales (y apps como
 * NewPipe/InnerTube), por lo que es mucho más estable que hacer scraping
 * de `youtube.com/results` (que desde IPs de datacenter recibe consent
 * walls, captchas y estructuras `ytInitialData` cambiantes).
 *
 * Referencia de contexto y cuerpos de petición: patrón estándar InnerTube
 * (cliente `WEB` con `hl`/`gl`), inspirado en clientes open source
 * (p. ej. el paquete `innertube` del proyecto BloodyTube, MIT).
 */

export interface InnertubeVideoResult {
  videoId: string;
  title: string;
  channel: string;
  durationText: string;
  viewsText: string;
}

export const INNER_TUBE_CLIENT: InnertubeClientContext = {
  clientName: 'WEB',
  clientVersion: '2.20261201.01.00',
  hl: 'es',
  gl: 'ES',
};

export interface InnertubeClientContext {
  clientName: string;
  clientVersion: string;
  hl: string;
  gl: string;
}

const INNER_TUBE_SEARCH_URL =
  'https://www.youtube.com/youtubei/v1/search?prettyPrint=false';

const DEFAULT_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

interface VideoRendererJson {
  videoId?: string;
  title?: { runs?: Array<{ text?: string }> };
  ownerText?: { runs?: Array<{ text?: string }> };
  longBylineText?: { runs?: Array<{ text?: string }> };
  lengthText?: { simpleText?: string };
  shortViewCountText?: { simpleText?: string };
  viewCountText?: { simpleText?: string };
}

interface InnertubeSearchResponse {
  contents?: {
    // Estructura clásica de resultados web.
    twoColumnSearchResultsRenderer?: {
      primaryContents?: {
        sectionListRenderer?: { contents?: Array<InnertubeSectionJson> };
      };
    };
    // Estructura nueva con pestañas (tabbedSearchResultsRenderer).
    tabbedSearchResultsRenderer?: {
      tabs?: Array<{
        tabRenderer?: {
          content?: { sectionListRenderer?: { contents?: Array<InnertubeSectionJson> } };
        };
      }>;
    };
  };
}

interface InnertubeSectionJson {
  itemSectionRenderer?: { contents?: Array<Record<string, unknown>> };
}

function joinRuns(runs?: Array<{ text?: string }>): string {
  return Array.isArray(runs) ? runs.map((r) => r?.text || '').join('').trim() : '';
}

function collectVideoRenderers(
  node: unknown,
  acc: VideoRendererJson[],
  depth = 0
): void {
  if (depth > 12 || acc.length >= 60) return;
  if (Array.isArray(node)) {
    for (const el of node) collectVideoRenderers(el, acc, depth + 1);
    return;
  }
  if (node && typeof node === 'object') {
    const obj = node as Record<string, unknown>;
    const vr = obj.videoRenderer as VideoRendererJson | undefined;
    if (vr && typeof vr === 'object' && vr.videoId) acc.push(vr);
    for (const value of Object.values(obj)) collectVideoRenderers(value, acc, depth + 1);
  }
}

function toCatalogResult(vr: VideoRendererJson): InnertubeVideoResult {
  return {
    videoId: String(vr.videoId),
    title: joinRuns(vr.title?.runs) || 'YouTube Video',
    channel:
      joinRuns(vr.ownerText?.runs) ||
      joinRuns(vr.longBylineText?.runs).split(' ')[0] ||
      'YouTube',
    durationText: vr.lengthText?.simpleText || '',
    viewsText: vr.shortViewCountText?.simpleText || vr.viewCountText?.simpleText || '',
  };
}

export interface InnertubeSearchOptions {
  query: string;
  hl?: string;
  gl?: string;
  userAgent?: string;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
}

/**
 * Busca vídeos públicos vía InnerTube (`/youtubei/v1/search`).
 * Devuelve un array (posiblemente vacío) y lanza solo ante errores de red/HTTP
 * reales para que el llamador pueda aplicar su plan B (scraping HTML).
 */
export async function innertubeSearchVideos(
  opts: InnertubeSearchOptions
): Promise<InnertubeVideoResult[]> {
  const { query } = opts;
  if (!query.trim()) return [];
  const doFetch = opts.fetchImpl ?? fetch;
  const timeoutMs = opts.timeoutMs ?? 6000;

  const body = JSON.stringify({
    context: {
      client: {
        ...INNER_TUBE_CLIENT,
        hl: opts.hl || INNER_TUBE_CLIENT.hl,
        gl: opts.gl || INNER_TUBE_CLIENT.gl,
      },
    },
    query,
  });

  const res = await doFetch(INNER_TUBE_SEARCH_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      Origin: 'https://www.youtube.com',
      'User-Agent': opts.userAgent || DEFAULT_UA,
      'Accept-Language': 'es-ES,es;q=0.9,en;q=0.8',
    },
    body,
    signal: AbortSignal.timeout(timeoutMs),
  });

  if (!res.ok) {
    throw new Error(`innertube_search_http_${res.status}`);
  }

  const data = (await res.json()) as InnertubeSearchResponse;
  const renderers: VideoRendererJson[] = [];
  collectVideoRenderers(data.contents, renderers);

  const seen = new Set<string>();
  const results: InnertubeVideoResult[] = [];
  for (const vr of renderers) {
    const id = String(vr.videoId);
    if (seen.has(id)) continue;
    seen.add(id);
    results.push(toCatalogResult(vr));
    if (results.length >= 24) break;
  }
  return results;
}