import type { Express, Request, Response } from 'express';

export interface CouchPlayGame {
  id: string;
  title: string;
  url: string;
  coverUrl: string;
  description: string;
  author: string;
  genre: string;
  collection: string;
  playableInBrowser: boolean;
}

const ITCH_UA = 'RiffanTV/5.3';
const CATALOG_TTL_MS = 30 * 60 * 1000;
const EMBED_TTL_MS = 60 * 60 * 1000;

let catalogCache: { games: CouchPlayGame[]; collections: string[]; fetchedAt: number } | null = null;
const embedCache = new Map<string, { embedUrl: string; width: number; height: number; fetchedAt: number }>();

const FALLBACK_COUCHPLAY_GAMES: CouchPlayGame[] = [
  {
    id: '527426',
    title: 'The Last Employee DX',
    url: 'https://benjelter.itch.io/the-last-employee',
    coverUrl: 'https://img.itch.zone/aW1nLzQyMjcyNjkuanBn/315x250%23c/xvRlVb.jpg',
    description: 'Aventura retro pixel-art jugable al instante en pantalla grande.',
    author: 'BenJelter',
    genre: 'Adventure',
    collection: 'Couchplay TV',
    playableInBrowser: true,
  },
  {
    id: '850892',
    title: 'Opossum Country',
    url: 'https://benjelter.itch.io/opossum-country',
    coverUrl: 'https://img.itch.zone/aW1nLzQ3OTQxNzYuZ2lm/315x250%23c/O%2BgcbM.gif',
    description: 'Aventura estilo Game Boy llena de misterio y secretos.',
    author: 'BenJelter',
    genre: 'Adventure',
    collection: 'Couchplay TV',
    playableInBrowser: true,
  },
  {
    id: '343243',
    title: 'Pieces of Cake',
    url: 'https://krajzeg.itch.io/pieces-of-cake',
    coverUrl: '',
    description: 'Puzles arcade rápidos con mando o teclado en el salón.',
    author: 'Jakub Wasilewski',
    genre: 'Puzzle',
    collection: 'Couchplay TV',
    playableInBrowser: true,
  },
  {
    id: '140967',
    title: 'Dank Tomb',
    url: 'https://krajzeg.itch.io/dank-tomb',
    coverUrl: '',
    description: 'Explora mazmorras retro con saltos y tesoros.',
    author: 'Jakub Wasilewski',
    genre: 'Adventure',
    collection: 'Couchplay TV',
    playableInBrowser: true,
  },
  {
    id: '858684',
    title: 'A Graveyard for Dreams',
    url: 'https://jani-nykanen.itch.io/a-graveyard-for-dreams',
    coverUrl: '',
    description: 'Plataformas pixel-art fluido ideal para Smart TV.',
    author: 'Jani Nykänen',
    genre: 'Platformer',
    collection: 'Couchplay TV',
    playableInBrowser: true,
  },
  {
    id: '751057',
    title: 'ISLANDER',
    url: 'https://carsonk.itch.io/islander',
    coverUrl: '',
    description: 'Supervivencia en isla desierta directo en tu televisor.',
    author: 'Carson K.',
    genre: 'Survival',
    collection: 'Couchplay TV',
    playableInBrowser: true,
  },
  {
    id: '57413',
    title: 'CRT Racer',
    url: 'https://kronbits.itch.io/crt-racer',
    coverUrl: '',
    description: 'Carreras arcade estilo retro CRT a toda velocidad.',
    author: 'Kronbits',
    genre: 'Sports',
    collection: 'Couchplay TV',
    playableInBrowser: true,
  },
  {
    id: '617505',
    title: 'Protektor',
    url: 'https://rujogames.itch.io/protektor',
    coverUrl: '',
    description: 'Shooter espacial intenso con oleadas y acción directa.',
    author: 'rujogames',
    genre: 'Shooter',
    collection: 'Couchplay TV',
    playableInBrowser: true,
  },
  {
    id: '337859',
    title: 'Fallen Girl',
    url: 'https://fullmontis.itch.io/fallen-girl',
    coverUrl: '',
    description: 'Plataformas de acción con estilo oscuro retro.',
    author: 'fullmontis',
    genre: 'Platformer',
    collection: 'Couchplay TV',
    playableInBrowser: true,
  },
  {
    id: '288703',
    title: 'Double Sided',
    url: 'https://escada-games.itch.io/double-sided',
    coverUrl: '',
    description: 'Plataformas de ingenio cambiando entre dos mundos.',
    author: 'Escada Games',
    genre: 'Platformer',
    collection: 'Couchplay TV',
    playableInBrowser: true,
  },
  {
    id: '75152',
    title: 'Combo Pool',
    url: 'https://nusan.itch.io/combo-pool',
    coverUrl: '',
    description: 'Billar arcade explosivo con combos infinitos.',
    author: 'NuSan',
    genre: 'Puzzle',
    collection: 'Couchplay TV',
    playableInBrowser: true,
  },
  {
    id: '1430919',
    title: 'Marcos Adventure',
    url: 'https://golfinho080.itch.io/marcosadventure',
    coverUrl: '',
    description: 'Aventura de plataformas clásica hecha en Construct.',
    author: 'Golfinho',
    genre: 'Platformer',
    collection: 'Construct 2',
    playableInBrowser: true,
  },
  {
    id: '2338643',
    title: 'The Kuki Boy 64',
    url: 'https://golfinho080.itch.io/the-kuki-boy-64',
    coverUrl: '',
    description: 'Plataformas retro colorido para jugar en el sofá.',
    author: 'Golfinho',
    genre: 'Platformer',
    collection: 'Construct 2',
    playableInBrowser: true,
  },
  {
    id: '2815661',
    title: 'MICE RUNNER',
    url: 'https://rafaerusama.itch.io/mice-runner',
    coverUrl: '',
    description: 'Acción rápida y reflejos sin parar.',
    author: 'Rafaeru_sam',
    genre: 'Action',
    collection: 'Construct 2',
    playableInBrowser: true,
  },
  {
    id: '1372747',
    title: 'Just Shapes...',
    url: 'https://werdi-09.itch.io/just-shapes',
    coverUrl: '',
    description: 'Acción musical rítmica esquivando formas de neón.',
    author: 'Idle',
    genre: 'Action',
    collection: 'Construct 2',
    playableInBrowser: true,
  },
  {
    id: '2841666',
    title: 'Domshot',
    url: 'https://manki2games.itch.io/doomshot',
    coverUrl: '',
    description: 'Shooter arcade frenético directo en navegador TV.',
    author: 'manki2 games',
    genre: 'Shooter',
    collection: 'Construct 2',
    playableInBrowser: true,
  },
  {
    id: '2837770',
    title: 'Mad Run',
    url: 'https://manki2games.itch.io/mad-run',
    coverUrl: '',
    description: 'Runner de acción y obstáculos sin descanso.',
    author: 'manki2 games',
    genre: 'Action',
    collection: 'Construct 2',
    playableInBrowser: true,
  },
  {
    id: '2746665',
    title: 'Dark Forest',
    url: 'https://staryshko.itch.io/dark-forest',
    coverUrl: '',
    description: 'Acción atmosférica en el bosque oscuro.',
    author: 'Staryshko',
    genre: 'Action',
    collection: 'Construct 2',
    playableInBrowser: true,
  },
  {
    id: '261785',
    title: 'Building Buildings',
    url: 'https://huvaakoodia.itch.io/building-buildings',
    coverUrl: '',
    description: 'Puzzle estratégico de construcción rápida.',
    author: 'HuvaaKoodia',
    genre: 'Puzzle',
    collection: 'Construct 2',
    playableInBrowser: true,
  },
];

function decodeHtmlEntities(input: string): string {
  return String(input || '')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&#x2F;/gi, '/')
    .trim();
}

function stripTags(input: string): string {
  return decodeHtmlEntities(String(input || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim());
}

function isAllowedItchGameUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:') return false;
    if (parsed.username || parsed.password) return false;
    const host = parsed.hostname.toLowerCase();
    return /^[a-z0-9-]+\.itch\.io$/.test(host) && host !== 'itch.io';
  } catch {
    return false;
  }
}

function isAllowedEmbedZoneUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:') return false;
    if (parsed.username || parsed.password) return false;
    const host = parsed.hostname.toLowerCase();
    return (
      host.endsWith('.itch.zone') ||
      host === 'v6p9d9t4.ssl.hwcdn.net' ||
      host.endsWith('.hwcdn.net')
    );
  } catch {
    return false;
  }
}

function isAllowedItchCollectionUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:') return false;
    if (parsed.username || parsed.password) return false;
    return parsed.hostname.toLowerCase() === 'itch.io' && /^\/c\/\d+\//.test(parsed.pathname);
  } catch {
    return false;
  }
}

function parseItchGameCells(html: string, collectionLabel: string): CouchPlayGame[] {
  const results: CouchPlayGame[] = [];
  const starts: number[] = [];
  const startRegex = /<div\b[^>]*class="[^"]*\bgame_cell\b[^"]*"[^>]*data-game_id="(\d+)"/gi;
  let match: RegExpExecArray | null;
  while ((match = startRegex.exec(html)) !== null) {
    starts.push(match.index);
  }

  for (let i = 0; i < starts.length; i++) {
    const start = starts[i];
    const end = i + 1 < starts.length ? starts[i + 1] : Math.min(html.length, start + 3500);
    const block = html.slice(start, end);

    const idMatch = block.match(/data-game_id="(\d+)"/i);
    const id = idMatch ? idMatch[1] : '';
    const titleMatch = block.match(
      /<a[^>]*class="[^"]*\btitle\b[^"]*\bgame_link\b[^"]*"[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/i
    );
    if (!titleMatch) continue;

    const url = decodeHtmlEntities(titleMatch[1]);
    const title = stripTags(titleMatch[2]);
    if (!url || !title || !isAllowedItchGameUrl(url)) continue;

    const playableInBrowser =
      block.includes('web_flag') || /Play in browser/i.test(block);
    if (!playableInBrowser) continue;

    const imgMatch =
      block.match(/data-lazy_src="([^"]+)"/i) ||
      block.match(/<img[^>]+src="(https:\/\/img\.itch\.zone[^"]+)"/i);
    const coverUrl = imgMatch ? decodeHtmlEntities(imgMatch[1]) : '';

    const textMatch = block.match(/<div[^>]*class="[^"]*\bgame_text\b[^"]*"[^>]*>([\s\S]*?)<\/div>/i);
    const description = textMatch ? stripTags(textMatch[1]) : 'Juego web HTML5 en pantalla grande.';

    const authorMatch = block.match(/<div[^>]*class="[^"]*\bgame_author\b[^"]*"[^>]*>([\s\S]*?)<\/div>/i);
    const author = authorMatch ? stripTags(authorMatch[1]) : 'Couchplay TV';

    const genreMatch = block.match(/<div[^>]*class="[^"]*\bgame_genre\b[^"]*"[^>]*>([\s\S]*?)<\/div>/i);
    const genre = genreMatch ? stripTags(genreMatch[1]) : 'Arcade';

    results.push({
      id: id || `${url}`,
      title,
      url,
      coverUrl,
      description,
      author,
      genre,
      collection: collectionLabel,
      playableInBrowser: true,
    });
  }
  return results;
}

async function fetchTextWithTimeout(targetUrl: string, timeoutMs = 8000): Promise<string> {
  const resp = await fetch(targetUrl, {
    headers: {
      'User-Agent': ITCH_UA,
      Accept: 'text/html,application/xhtml+xml',
    },
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!resp.ok) {
    throw new Error(`HTTP ${resp.status} for ${targetUrl}`);
  }
  return resp.text();
}

async function loadCouchPlayCatalog(forceRefresh = false): Promise<{
  games: CouchPlayGame[];
  collections: string[];
  source: 'live' | 'cache' | 'fallback';
}> {
  const now = Date.now();
  if (!forceRefresh && catalogCache && now - catalogCache.fetchedAt < CATALOG_TTL_MS && catalogCache.games.length > 0) {
    return { games: catalogCache.games, collections: catalogCache.collections, source: 'cache' };
  }

  try {
    const rootHtml = await fetchTextWithTimeout('https://couchplaytv.itch.io/', 8500);
    const byUrl = new Map<string, CouchPlayGame>();
    const collectionsSet = new Set<string>(['Couchplay TV']);

    for (const g of parseItchGameCells(rootHtml, 'Couchplay TV')) {
      byUrl.set(g.url, g);
    }

    const colLinks: Array<{ url: string; name: string }> = [];
    const colRegex = /<a[^>]+href="(https:\/\/itch\.io\/c\/\d+\/[^"]+)"[^>]*>([\s\S]*?)<\/a>/gi;
    let cm: RegExpExecArray | null;
    while ((cm = colRegex.exec(rootHtml)) !== null) {
      const colUrl = decodeHtmlEntities(cm[1]);
      const colName = stripTags(cm[2]);
      if (colUrl && colName && isAllowedItchCollectionUrl(colUrl) && !colLinks.some((c) => c.url === colUrl)) {
        colLinks.push({ url: colUrl, name: colName });
      }
    }

    await Promise.all(
      colLinks.slice(0, 6).map(async (col) => {
        try {
          collectionsSet.add(col.name);
          const colHtml = await fetchTextWithTimeout(col.url, 7000);
          for (const g of parseItchGameCells(colHtml, col.name)) {
            if (!byUrl.has(g.url)) {
              byUrl.set(g.url, g);
            }
          }
        } catch {
          // Skip transient collection fetch errors gracefully
        }
      })
    );

    const games = Array.from(byUrl.values());
    if (games.length > 0) {
      const collections = Array.from(collectionsSet);
      catalogCache = { games, collections, fetchedAt: Date.now() };
      return { games, collections, source: 'live' };
    }
  } catch {
    // Fall through to stale cache or curated fallback list
  }

  if (catalogCache && catalogCache.games.length > 0) {
    return { games: catalogCache.games, collections: catalogCache.collections, source: 'cache' };
  }

  return {
    games: FALLBACK_COUCHPLAY_GAMES,
    collections: ['Couchplay TV', 'Construct 2'],
    source: 'fallback',
  };
}

function extractEmbedFromGameHtml(html: string): { embedUrl: string; width: number; height: number } | null {
  const widthMatch = html.match(/data-width="(\d+)"/i) || html.match(/"width"\s*:\s*(\d+)/i);
  const heightMatch = html.match(/data-height="(\d+)"/i) || html.match(/"height"\s*:\s*(\d+)/i);
  const width = widthMatch ? Math.max(320, parseInt(widthMatch[1], 10) || 1280) : 1280;
  const height = heightMatch ? Math.max(200, parseInt(heightMatch[1], 10) || 720) : 720;

  const directDrop = html.match(/<iframe[^>]+id="game_drop"[^>]+src="([^"]+)"/i)
    || html.match(/<iframe[^>]+src="(https:\/\/[^"]*(?:itch\.zone|hwcdn\.net)\/html\/[^"]+)"/i);
  if (directDrop) {
    const candidate = decodeHtmlEntities(directDrop[1]);
    if (isAllowedEmbedZoneUrl(candidate)) {
      return { embedUrl: candidate, width, height };
    }
  }

  const placeholderMatch = html.match(/data-iframe="([^"]+)"/i);
  if (placeholderMatch) {
    const inner = decodeHtmlEntities(placeholderMatch[1]);
    const innerSrc = inner.match(/src=["']([^"']+)["']/i);
    if (innerSrc) {
      const candidate = decodeHtmlEntities(innerSrc[1]);
      if (isAllowedEmbedZoneUrl(candidate)) {
        return { embedUrl: candidate, width, height };
      }
    }
  }

  const rawZoneMatch = html.match(
    /https:\/\/(?:html-classic\.itch\.zone|v6p9d9t4\.ssl\.hwcdn\.net|[a-z0-9-]+\.itch\.zone)\/html\/\d+\/[^"'\s&<)]+/i
  );
  if (rawZoneMatch) {
    const candidate = decodeHtmlEntities(rawZoneMatch[0]);
    if (isAllowedEmbedZoneUrl(candidate)) {
      return { embedUrl: candidate, width, height };
    }
  }

  return null;
}

export function registerCouchPlayRoutes(app: Express): void {
  app.get('/api/games/couchplay', async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-cache');
    const force = req.query.refresh === '1';
    const data = await loadCouchPlayCatalog(force);
    return res.json({
      ok: true,
      total: data.games.length,
      source: data.source,
      collections: data.collections,
      games: data.games,
    });
  });

  app.get('/api/games/couchplay/embed', async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const rawUrl = String(req.query.url || '').trim();
    if (!isAllowedItchGameUrl(rawUrl)) {
      return res.status(400).json({ ok: false, error: 'URL de juego itch.io inválida.' });
    }

    const now = Date.now();
    const cached = embedCache.get(rawUrl);
    if (cached && now - cached.fetchedAt < EMBED_TTL_MS) {
      return res.json({ ok: true, embedUrl: cached.embedUrl, width: cached.width, height: cached.height });
    }

    try {
      const html = await fetchTextWithTimeout(rawUrl, 9000);
      const parsed = extractEmbedFromGameHtml(html);
      if (!parsed) {
        return res.status(404).json({ ok: false, error: 'Este título no expone versión HTML5 embebible.' });
      }
      embedCache.set(rawUrl, { ...parsed, fetchedAt: now });
      return res.json({ ok: true, ...parsed });
    } catch {
      return res.status(502).json({ ok: false, error: 'No se pudo cargar el juego desde itch.io.' });
    }
  });
}
