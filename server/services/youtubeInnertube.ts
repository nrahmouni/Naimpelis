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
  published?: string;
  avatar?: string;
  /** True cuando el renderer es un short (reel/shortsLockupViewModel) sin lengthText. */
  isShort?: boolean;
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
  title?: { runs?: Array<{ text?: string }> } | { text?: string };
  ownerText?: { runs?: Array<{ text?: string }> };
  longBylineText?: { runs?: Array<{ text?: string }> };
  lengthText?: { simpleText?: string };
  shortViewCountText?: { simpleText?: string };
  viewCountText?: { simpleText?: string };
  publishedTimeText?: { simpleText?: string };
  channelThumbnailSupportedRenderers?: {
    channelThumbnailWithLinkRenderer?: { thumbnail?: { thumbnails?: Array<{ url?: string }> } };
  };
}

/** Renderers de shorts: reelShelfRenderer / reelItemRenderer / shortsLockupViewModel. */
interface ShortsRendererJson {
  videoId?: string;
  inlinePlayerData?: { videoId?: string };
  title?: { runs?: Array<{ text?: string }> } | { text?: string };
  headline?: { text?: string };
  thumbnail?: { sources?: Array<{ url?: string }> } | Array<{ url?: string }>;
  avatar?: { thumbnail?: { sources?: Array<{ url?: string }> } };
  ownerText?: { runs?: Array<{ text?: string }> };
  channel?: string;
  published?: string;
  publishedTimeText?: { simpleText?: string };
  videoType?: string;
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

/** Extrae texto de un campo title que puede venir como string o { runs } / { text }. */
function titleText(title?: { runs?: Array<{ text?: string }> } | { text?: string }): string {
  if (!title) return '';
  if (typeof (title as { text?: string }).text === 'string') {
    return (title as { text: string }).text;
  }
  return joinRuns((title as { runs?: Array<{ text?: string }> }).runs);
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

/**
 * Recolecta renderers de shorts (reelShelfRenderer, reelItemRenderer,
 * shortsLockupViewModel y variantes con inlinePlayerData). Se usan para la
 * pestaña Shorts y para no perder resultados cuando el filtro exige duración.
 */
function collectShortsRenderers(
  node: unknown,
  acc: ShortsRendererJson[],
  depth = 0
): void {
  if (depth > 12 || acc.length >= 60) return;
  if (Array.isArray(node)) {
    for (const el of node) collectShortsRenderers(el, acc, depth + 1);
    return;
  }
  if (node && typeof node === 'object') {
    const obj = node as Record<string, unknown>;
    const isShortRenderer =
      obj.reelItemRenderer !== undefined ||
      obj.reelShelfRenderer !== undefined ||
      obj.shortsLockupViewModel !== undefined ||
      obj.shortLockupViewModel !== undefined ||
      (obj.inlinePlayerData && typeof obj.inlinePlayerData === 'object' &&
        (obj.inlinePlayerData as { videoId?: string }).videoId);
    if (isShortRenderer) {
      const inner = (obj.reelItemRenderer || obj.reelShelfRenderer ||
        obj.shortsLockupViewModel || obj.shortLockupViewModel ||
        obj) as ShortsRendererJson;
      const videoId =
        inner.videoId ||
        (inner.inlinePlayerData && inner.inlinePlayerData.videoId) ||
        undefined;
      if (videoId) {
        acc.push({ ...inner, videoId });
      }
    }
    for (const value of Object.values(obj)) collectShortsRenderers(value, acc, depth + 1);
  }
}

function toCatalogResult(vr: VideoRendererJson): InnertubeVideoResult {
  const title = titleText(vr.title) || 'YouTube Video';
  const avatar = vr.channelThumbnailSupportedRenderers?.channelThumbnailWithLinkRenderer
    ?.thumbnail?.thumbnails?.[0]?.url;
  return {
    videoId: String(vr.videoId),
    title,
    channel:
      joinRuns(vr.ownerText?.runs) ||
      joinRuns(vr.longBylineText?.runs).split(' ')[0] ||
      'YouTube',
    durationText: vr.lengthText?.simpleText || '',
    viewsText: vr.shortViewCountText?.simpleText || vr.viewCountText?.simpleText || '',
    published: vr.publishedTimeText?.simpleText || undefined,
    avatar: avatar && avatar.startsWith('https://yt3.') ? avatar : undefined,
  };
}

function shortThumbUrl(s: ShortsRendererJson): string | undefined {
  const thumb = Array.isArray(s.thumbnail) ? s.thumbnail[0] : s.thumbnail?.sources?.[0];
  const url = thumb?.url;
  return typeof url === 'string' && /^https:\/\//.test(url) ? url : undefined;
}

function toShortsResult(s: ShortsRendererJson): InnertubeVideoResult {
  const title =
    titleText(s.title) ||
    s.headline?.text ||
    'YouTube Short';
  const avatar = s.avatar?.thumbnail?.sources?.[0]?.url;
  return {
    videoId: String(s.videoId),
    title,
    channel: joinRuns(s.ownerText?.runs) || s.channel || 'YouTube',
    durationText: '',
    viewsText: '',
    published: s.publishedTimeText?.simpleText || s.published || undefined,
    avatar: avatar && avatar.startsWith('https://yt3.') ? avatar : undefined,
    isShort: true,
  };
}

export interface InnertubeSearchOptions {
  query: string;
  hl?: string;
  gl?: string;
  userAgent?: string;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
  /** Cuando es true, prioriza renderers de shorts (pestaña Shorts de la app). */
  preferShorts?: boolean;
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
  const shortsRenderers: ShortsRendererJson[] = [];
  collectShortsRenderers(data.contents, shortsRenderers);

  const seen = new Set<string>();
  const results: InnertubeVideoResult[] = [];
  const pushUnique = (r: InnertubeVideoResult) => {
    if (seen.has(r.videoId)) return;
    seen.add(r.videoId);
    results.push(r);
  };

  // En modo preferShorts los renderers de reels/shorts van primero porque son
  // los que de verdad contienen el contenido corto (sin lengthText).
  if (opts.preferShorts) {
    for (const s of shortsRenderers) {
      pushUnique(toShortsResult(s));
      if (results.length >= 24) return results;
    }
  }
  for (const vr of renderers) {
    pushUnique(toCatalogResult(vr));
    if (results.length >= 24) break;
  }
  // Relleno con shorts si aún no se llegó al máximo.
  if (results.length < 24) {
    for (const s of shortsRenderers) {
      pushUnique(toShortsResult(s));
      if (results.length >= 24) break;
    }
  }
  return results;
}