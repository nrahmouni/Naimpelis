import express from 'express';
import fs from 'fs';
import path from 'path';

export interface ArcadeRepoCategory {
  id: string;
  label: string;
  emoji: string;
  color: string;
}

export interface ArcadeRepoGame {
  id: string;
  slug: string;
  name: string;
  category: string;
  repo: string;
  tech: string;
  tags: string[];
  description: string;
  playUrl: string;
  tvCompatible: boolean;
  controlsHint: string;
}

export interface OpenSourceGameDirectoryEntry {
  slug: string;
  name: string;
  genre: string;
  url: string;
  repo: string;
}

interface RawSausiRegistry {
  categories?: ArcadeRepoCategory[];
  games?: Array<{
    slug: string;
    name: string;
    category: string;
    path: string;
    tech?: string;
    tags?: string[];
    description?: string;
  }>;
}

const FEATURED_GITHUB_GAMES: ArcadeRepoGame[] = [
  {
    id: 'repo-gabrielecirulli-2048',
    slug: '2048-classic',
    name: '2048 Clásico (gabrielecirulli/2048)',
    category: 'classics',
    repo: 'gabrielecirulli/2048',
    tech: 'HTML5 / Vanilla JS',
    tags: ['puzzle', 'numbers', 'd-pad'],
    description: 'El 2048 original de gabrielecirulli. Control directo con las flechas del mando TV o teclado.',
    playUrl: '/arcade-repos/2048/index.html',
    tvCompatible: true,
    controlsHint: 'Flechas = Mover fichas · OK = Reiniciar',
  },
  {
    id: 'repo-daleharvey-pacman',
    slug: 'pacman-html5',
    name: 'Pac-Man HTML5 (daleharvey/pacman)',
    category: 'classics',
    repo: 'daleharvey/pacman',
    tech: 'HTML5 Canvas',
    tags: ['arcade', 'retro', 'canvas'],
    description: 'Pac-Man clásico en Canvas por daleharvey con sonido y laberinto completo.',
    playUrl: '/arcade-repos/pacman/index.html',
    tvCompatible: true,
    controlsHint: 'OK / N = Nueva partida · Flechas = Mover',
  },
  {
    id: 'repo-ellisonleao-clumsy-bird',
    slug: 'clumsy-bird',
    name: 'Clumsy Bird / Flappy (ellisonleao/clumsy-bird)',
    category: 'classics',
    repo: 'ellisonleao/clumsy-bird',
    tech: 'MelonJS',
    tags: ['arcade', 'flappy', 'one-button'],
    description: 'Clon completo de Flappy Bird en MelonJS. Juega con 1 botón (OK / Espacio / Toque).',
    playUrl: '/arcade-repos/clumsy-bird/index.html',
    tvCompatible: true,
    controlsHint: 'OK / Espacio / Clic = Saltar',
  },
];

let cachedCatalog: {
  categories: ArcadeRepoCategory[];
  games: ArcadeRepoGame[];
  directory: OpenSourceGameDirectoryEntry[];
  repos: string[];
} | null = null;

function loadArcadeReposCatalog(rootDir: string) {
  if (cachedCatalog) return cachedCatalog;
  const baseDir = path.resolve(rootDir, 'data', 'arcade-repos');
  const sausiRegistryPath = path.join(baseDir, 'sausi-games', 'registry.json');
  const osDirPath = path.join(baseDir, 'opensource-web-directory.json');

  const categories: ArcadeRepoCategory[] = [
    { id: 'classics', label: 'Clásicos GitHub', emoji: '⭐', color: '#3b82f6' },
  ];
  const games: ArcadeRepoGame[] = [...FEATURED_GITHUB_GAMES];

  if (fs.existsSync(sausiRegistryPath)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(sausiRegistryPath, 'utf8')) as RawSausiRegistry;
      if (Array.isArray(parsed.categories)) {
        for (const cat of parsed.categories) {
          if (cat && cat.id && !categories.some((c) => c.id === cat.id)) {
            categories.push(cat);
          }
        }
      }
      if (Array.isArray(parsed.games)) {
        for (const g of parsed.games) {
          if (!g?.slug || !g?.path) continue;
          const relPath = g.path.replace(/^games\//i, '').replace(/^\/+/, '');
          games.push({
            id: `sausi-${g.category}-${g.slug}`,
            slug: g.slug,
            name: g.name,
            category: g.category || 'arcade',
            repo: 'sausi-7/games',
            tech: g.tech || 'html5',
            tags: Array.isArray(g.tags) ? g.tags : [],
            description: g.description || '',
            playUrl: `/arcade-repos/sausi-games/${relPath}`,
            tvCompatible: true,
            controlsHint: 'Flechas = Mover · OK / Espacio = Acción',
          });
        }
      }
    } catch {
      // Ignore malformed registry
    }
  }

  let directory: OpenSourceGameDirectoryEntry[] = [];
  if (fs.existsSync(osDirPath)) {
    try {
      const parsedDir = JSON.parse(fs.readFileSync(osDirPath, 'utf8'));
      if (Array.isArray(parsedDir)) {
        directory = parsedDir;
      }
    } catch {
      directory = [];
    }
  }

  cachedCatalog = {
    categories,
    games,
    directory,
    repos: [
      'sausi-7/games',
      'gabrielecirulli/2048',
      'ellisonleao/clumsy-bird',
      'daleharvey/pacman',
      'Trilarion/opensourcegames',
    ],
  };
  return cachedCatalog;
}

const remoteHtmlCache = new Map<string, { html: string; timestamp: number }>();
const SAUSI_CDN_BASE = 'https://sausi-7.github.io/games/games';

function injectTvRemoteBridge(html: string, remoteBaseUrl?: string): string {
  let patched = html;
  if (remoteBaseUrl && !/<base\s/i.test(patched)) {
    const baseTag = `<base href="${remoteBaseUrl}">\n`;
    if (/<head[^>]*>/i.test(patched)) {
      patched = patched.replace(/<head[^>]*>/i, `$&${baseTag}`);
    } else {
      patched = `${baseTag}${patched}`;
    }
  }
  const bridgeTag = '<script src="/tv/tv-repo-remote-bridge.js?v=20261205a"></script>';
  if (!patched.includes('tv-repo-remote-bridge.js')) {
    if (/<\/body>/i.test(patched)) {
      patched = patched.replace(/<\/body>/i, `${bridgeTag}\n</body>`);
    } else {
      patched = `${patched}\n${bridgeTag}`;
    }
  }
  return patched;
}

export function registerArcadeReposRoutes(app: express.Express, rootDir: string): void {
  const reposRoot = path.resolve(rootDir, 'data', 'arcade-repos');

  app.get('/api/games/repos-catalog', (req, res) => {
    const catalog = loadArcadeReposCatalog(rootDir);
    const category = String(req.query.category || '').trim().toLowerCase();
    const q = String(req.query.q || '').trim().toLowerCase();

    let games = catalog.games;
    if (category && category !== 'all') {
      games = games.filter((g) => g.category.toLowerCase() === category);
    }
    if (q) {
      games = games.filter(
        (g) =>
          g.name.toLowerCase().includes(q) ||
          g.description.toLowerCase().includes(q) ||
          g.repo.toLowerCase().includes(q) ||
          g.tags.some((t) => t.toLowerCase().includes(q))
      );
    }

    res.setHeader('Cache-Control', 'public, max-age=120');
    res.json({
      success: true,
      totalGames: catalog.games.length,
      totalDirectory: catalog.directory.length,
      repos: catalog.repos,
      categories: catalog.categories,
      games,
      directory: q
        ? catalog.directory.filter(
            (d) =>
              d.name.toLowerCase().includes(q) || d.genre.toLowerCase().includes(q)
          )
        : catalog.directory,
    });
  });

  app.use('/arcade-repos', async (req, res, next) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      next();
      return;
    }
    const cleanRel = decodeURIComponent(req.path || '/').replace(/^\/+/, '');

    // Handle sausi-games via external GitHub Pages CDN
    if (cleanRel.startsWith('sausi-games/')) {
      const gameSubPath = cleanRel.replace(/^sausi-games\//, '');
      const isHtmlRequest =
        !gameSubPath ||
        gameSubPath.endsWith('/') ||
        /\.html?$/i.test(gameSubPath) ||
        !path.extname(gameSubPath);

      if (isHtmlRequest) {
        let normSub = gameSubPath;
        if (!normSub || normSub.endsWith('/')) {
          normSub = `${normSub}index.html`;
        } else if (!/\.html?$/i.test(normSub)) {
          normSub = `${normSub}/index.html`;
        }

        const cached = remoteHtmlCache.get(normSub);
        if (cached && Date.now() - cached.timestamp < 3600_000) {
          res.setHeader('Content-Type', 'text/html; charset=utf-8');
          res.setHeader('Cache-Control', 'public, max-age=300');
          res.send(cached.html);
          return;
        }

        try {
          const upstreamUrl = `${SAUSI_CDN_BASE}/${normSub}`;
          const upstreamResp = await fetch(upstreamUrl, {
            headers: { 'User-Agent': 'Mozilla/5.0 RiffanTV/2.0' },
            signal: AbortSignal.timeout(6000),
          });
          if (upstreamResp.ok) {
            const rawHtml = await upstreamResp.text();
            const folderUrl = `${SAUSI_CDN_BASE}/${path.dirname(normSub)}/`;
            const patched = injectTvRemoteBridge(rawHtml, folderUrl);
            remoteHtmlCache.set(normSub, { html: patched, timestamp: Date.now() });
            res.setHeader('Content-Type', 'text/html; charset=utf-8');
            res.setHeader('Cache-Control', 'public, max-age=300');
            res.send(patched);
            return;
          }
        } catch {
          // Fall through if CDN unreachable
        }
      } else {
        // Assets redirect directly to fast GitHub Pages CDN with CORS enabled
        res.redirect(302, `${SAUSI_CDN_BASE}/${gameSubPath}`);
        return;
      }
    }

    const candidatePath = path.resolve(reposRoot, cleanRel);
    if (!candidatePath.startsWith(reposRoot)) {
      res.status(403).end();
      return;
    }

    let htmlPath = '';
    if (cleanRel === '' || cleanRel.endsWith('/')) {
      const idx = path.join(candidatePath, 'index.html');
      if (fs.existsSync(idx) && fs.statSync(idx).isFile()) htmlPath = idx;
    } else if (/\.html?$/i.test(cleanRel) && fs.existsSync(candidatePath) && fs.statSync(candidatePath).isFile()) {
      htmlPath = candidatePath;
    } else if (fs.existsSync(candidatePath) && fs.statSync(candidatePath).isDirectory()) {
      const idx = path.join(candidatePath, 'index.html');
      if (fs.existsSync(idx) && fs.statSync(idx).isFile()) htmlPath = idx;
    }

    if (!htmlPath) {
      next();
      return;
    }

    try {
      const rawHtml = fs.readFileSync(htmlPath, 'utf8');
      const patched = injectTvRemoteBridge(rawHtml);
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      res.setHeader('Cache-Control', 'no-cache');
      res.send(patched);
    } catch {
      next();
    }
  });

  app.use(
    '/arcade-repos',
    express.static(reposRoot, {
      maxAge: '1d',
      index: false,
      fallthrough: true,
    })
  );
}
