/**
 * Route preload helpers for desktop navigation hover/focus.
 *
 * Each route maps to the exact module specifier that AppWorldsContent.tsx
 * lazy-loads (same string => Vite resolves to the same chunk). The loaders
 * below are per-module dynamic imports, so Vite emits one chunk per world
 * and the warning "INEFFECTIVE_DYNAMIC_IMPORT" never fires because we never
 * glob-import unrelated components.
 */

export type PreloadRouteKey =
  | 'inicio'
  | 'peliculas'
  | 'series'
  | 'tv'
  | 'futbol'
  | 'music'
  | 'trailers'
  | 'world2code'
  | 'juegos'
  | 'moneyprinter'
  | 'cinetic'
  | 'aichat'
  | 'mi_lista'
  | 'sala';

// Per-module dynamic import functions — one per world, mirroring the
// lazyWithRetry specifiers in AppWorldsContent.tsx.
const routeLoaders: Record<PreloadRouteKey, (() => Promise<unknown>)[]> = {
  inicio: [() => import('../components/MediaCatalogHub')],
  peliculas: [() => import('../components/catalog/CineWorldView')],
  series: [() => import('../components/catalog/CineWorldView')],
  tv: [() => import('../components/belix/BelixWorldView')],
  futbol: [
    () => import('../components/catalog/FootballWorldView'),
    () => import('../components/champions/ChampionsWorldView'),
  ],
  music: [() => import('../components/music/RiffanMusicWorldView')],
  trailers: [() => import('../components/reels/TrailerFeed')],
  world2code: [() => import('../components/world2code/World2CodeWorldView')],
  juegos: [() => import('../components/GamesHubSection')],
  moneyprinter: [() => import('../components/moneyprinter/MoneyPrinterWorldView')],
  cinetic: [() => import('../components/cinetic/CineticWorldView')],
  aichat: [() => import('../components/aichat/AiChatWorldView')],
  mi_lista: [() => import('../components/watchlist/MyListWorldView')],
  sala: [() => import('../components/party/WatchTogetherWorldView')],
};

const inflight = new Set<PreloadRouteKey>();
const done = new Set<PreloadRouteKey>();

function scheduleIdle(fn: () => void): void {
  if (typeof window === 'undefined') {
    fn();
    return;
  }
  const w = window as Window & {
    requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
  };
  if (typeof w.requestIdleCallback === 'function') {
    w.requestIdleCallback(fn, { timeout: 2000 });
  } else {
    setTimeout(fn, 1);
  }
}

export function preloadRoute(route: PreloadRouteKey): void {
  if (done.has(route) || inflight.has(route)) return;
  const loaders = routeLoaders[route];
  if (!loaders || loaders.length === 0) return;
  inflight.add(route);
  scheduleIdle(() => {
    void Promise.all(loaders.map((loader) => loader()))
      .then(() => {
        done.add(route);
        inflight.delete(route);
      })
      .catch(() => {
        inflight.delete(route);
      });
  });
}

export function isRoutePreloaded(route: PreloadRouteKey): boolean {
  return done.has(route);
}