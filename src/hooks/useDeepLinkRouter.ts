import { takeInitialPlayback } from '../shared/initialPlayback';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  buildCanonicalRoute,
  FOOTBALL_SCOPE_MAP,
  parseAppRoute,
  parseTimestampParam,
  resolveActiveTvPackSlug,
  slugify,
  SUPPORTED_URL_LOCALES,
  withUrlLocalePrefix,
  type AppRouteTarget,
  type UrlLocaleCode,
} from '../shared/dedicatedRoutes';
import { useAppStore, type SessionMode, type WorldId } from '../store/useAppStore';
import { useMusicStore } from '../store/useMusicStore';
import { decodeMusicTrackShare } from '../utils/musicDedupe';
import { normalizeDeepLinkGameType } from '../utils/appSessionHelpers';
import { getPremiumGameFromPath, setPremiumGameLink, usePremiumGameLink } from '../shared/premiumGameLinks';
import { showAppShareToast } from '../utils/shareDedicatedLink';
import { getLastBackPopHandledAt } from '../lib/backInterceptor';
import {
  parseRbtvTrackId,
  selectSharedMatchTrackIndex,
} from '../../shared/rbtvChannelPriority';
import type { RoomGameInviteType } from '../shared/protocol';
import type { CatalogMovie, SpanishTdtChannel, SportsMatch, TvSeriesDetails } from '../types';

interface UseDeepLinkRouterOptions {
  sessionMode: SessionMode;
  hasEnteredApp: boolean;
  isTvMode: boolean;
  isTvPairLobby: boolean;
  isAdsPageOpen: boolean;
  isAdminPage?: boolean;
  setIsAdminPage?: (open: boolean) => void;
  isSamsungPage?: boolean;
  setIsSamsungPage?: (open: boolean) => void;
  isWebOsPage?: boolean;
  setIsWebOsPage?: (open: boolean) => void;
  isNotFoundPage?: boolean;
  setIsNotFoundPage?: (open: boolean) => void;
  setNotFoundState?: (next: { pathname: string; reason: 'external_reserved' | 'unknown_route' }) => void;
  enterWorld: (world: WorldId) => void;
  setForcedOpenGame: React.Dispatch<
    React.SetStateAction<{ gameType: RoomGameInviteType; seq: number } | null>
  >;
  setIsInActiveGame: React.Dispatch<React.SetStateAction<boolean>>;
  handlePlayTdtChannel: (tdtCh: SpanishTdtChannel, signalIndex?: number) => Promise<void>;
  handlePlaySportsMatch: (
    match: SportsMatch,
    channelIndex: number,
    failedIndices?: Set<number>,
    activeExtraction?: { reqSeq: number; signal: AbortSignal },
    allowSameMatchMirrorFallback?: boolean,
    preferExplicitSignal?: boolean
  ) => Promise<void>;
  quickPool: {
    movies: CatalogMovie[];
    series: CatalogMovie[];
    tdt: SpanishTdtChannel[];
  };
}

export function useDeepLinkRouter({
  sessionMode,
  hasEnteredApp,
  isTvMode,
  isTvPairLobby,
  isAdsPageOpen,
  isAdminPage = false,
  setIsAdminPage,
  isSamsungPage = false,
  setIsSamsungPage,
  isWebOsPage = false,
  setIsWebOsPage,
  isNotFoundPage = false,
  setIsNotFoundPage,
  setNotFoundState,
  enterWorld,
  setForcedOpenGame,
  setIsInActiveGame,
  handlePlayTdtChannel,
  handlePlaySportsMatch,
  quickPool,
}: UseDeepLinkRouterOptions) {
  const [deepLinkResolving, setDeepLinkResolving] = useState<boolean>(false);
  const [initialRouteSettled, setInitialRouteSettled] = useState<boolean>(false);
  const lastResolvedRouteKeyRef = useRef<string>('');
  const lastObservedHrefRef = useRef<string>(
    typeof window !== 'undefined' ? `${window.location.pathname}${window.location.search}` : ''
  );
  const quickPoolRef = useRef(quickPool);
  quickPoolRef.current = quickPool;
  const enterWorldRef = useRef(enterWorld);
  enterWorldRef.current = enterWorld;
  const isAdminPageRef = useRef(isAdminPage);
  isAdminPageRef.current = isAdminPage;
  const setIsAdminPageRef = useRef(setIsAdminPage);
  setIsAdminPageRef.current = setIsAdminPage;
  const isSamsungPageRef = useRef(isSamsungPage);
  isSamsungPageRef.current = isSamsungPage;
  const setIsSamsungPageRef = useRef(setIsSamsungPage);
  setIsSamsungPageRef.current = setIsSamsungPage;
  const isWebOsPageRef = useRef(isWebOsPage);
  isWebOsPageRef.current = isWebOsPage;
  const setIsWebOsPageRef = useRef(setIsWebOsPage);
  setIsWebOsPageRef.current = setIsWebOsPage;
  const isNotFoundPageRef = useRef(isNotFoundPage);
  isNotFoundPageRef.current = isNotFoundPage;
  const setIsNotFoundPageRef = useRef(setIsNotFoundPage);
  setIsNotFoundPageRef.current = setIsNotFoundPage;
  const setNotFoundStateRef = useRef(setNotFoundState);
  setNotFoundStateRef.current = setNotFoundState;
  const setForcedOpenGameRef = useRef(setForcedOpenGame);
  setForcedOpenGameRef.current = setForcedOpenGame;
  const setIsInActiveGameRef = useRef(setIsInActiveGame);
  setIsInActiveGameRef.current = setIsInActiveGame;
  const handlePlayTdtChannelRef = useRef(handlePlayTdtChannel);
  handlePlayTdtChannelRef.current = handlePlayTdtChannel;
  const handlePlaySportsMatchRef = useRef(handlePlaySportsMatch);
  handlePlaySportsMatchRef.current = handlePlaySportsMatch;

  const activeWorld = useAppStore((s) => s.activeWorld);
  const cineTab = useAppStore((s) => s.cineTab);
  const cineCastellano = useAppStore((s) => s.cineCastellano);
  const futbolTab = useAppStore((s) => s.futbolTab);
  const tvRegion = useAppStore((s) => s.tvRegion);
  const tdtCategory = useAppStore((s) => s.tdtCategory);
  const adrarCountryFilter = useAppStore((s) => s.adrarCountryFilter);
  const futbolLeagueFilter = useAppStore((s) => s.futbolLeagueFilter);
  const futbolSearchQuery = useAppStore((s) => s.futbolSearchQuery);
  const futbolDayOffset = useAppStore((s) => s.futbolDayOffset);
  const futbolStatusTab = useAppStore((s) => s.futbolStatusTab);
  const requestedMovieModal = useAppStore((s) => s.requestedMovieModal);
  const requestedSeriesModal = useAppStore((s) => s.requestedSeriesModal);
  const requestedMatchSlug = useAppStore((s) => s.requestedMatchSlug);
  const requestedSharedGoalId = useAppStore((s) => s.requestedSharedGoalId);
  const activeServerId = useAppStore((s) => s.activeServerId);

  const resolveAndApplyRoute = useCallback(
    async (pathname: string, search: string) => {
      if (isTvMode || isTvPairLobby || isAdsPageOpen) return;
      const routeKey = `${pathname}${search}`;
      if (lastResolvedRouteKeyRef.current === routeKey) return;
      lastResolvedRouteKeyRef.current = routeKey;

      const target: AppRouteTarget = parseAppRoute(pathname, search);
      if (target.kind === 'notFound') {
        setIsAdminPageRef.current?.(false);
        setIsSamsungPageRef.current?.(false);
        setIsWebOsPageRef.current?.(false);
        setNotFoundStateRef.current?.({ pathname: target.pathname, reason: target.reason });
        setIsNotFoundPageRef.current?.(true);
        return;
      }
      if (isNotFoundPageRef.current) {
        setIsNotFoundPageRef.current?.(false);
      }
      const tSec = parseTimestampParam(search);
      if (tSec) {
        useAppStore.getState().setPendingDeepLinkStartSec(tSec);
      }
      if (target.kind === 'system' && target.systemType === 'admin') {
        setIsAdminPageRef.current?.(true);
        setIsSamsungPageRef.current?.(false);
        setIsWebOsPageRef.current?.(false);
        return;
      }
      if (target.kind === 'system' && target.systemType === 'samsung') {
        setIsSamsungPageRef.current?.(true);
        setIsAdminPageRef.current?.(false);
        setIsWebOsPageRef.current?.(false);
        return;
      }
      if (target.kind === 'system' && target.systemType === 'webos') {
        setIsWebOsPageRef.current?.(true);
        setIsAdminPageRef.current?.(false);
        setIsSamsungPageRef.current?.(false);
        return;
      }
      if (target.kind === 'system' && target.systemType === 'tv') {
        if (
          typeof window !== 'undefined' &&
          /^\/(?:tv|tvlg|lgtv|receptor-tv)(?:\/|$)/i.test(pathname)
        ) {
          window.location.assign(`${pathname}${search}`);
        }
        return;
      }
      if (isAdminPageRef.current) {
        setIsAdminPageRef.current?.(false);
      }
      if (isSamsungPageRef.current) {
        setIsSamsungPageRef.current?.(false);
      }
      if (isWebOsPageRef.current) {
        setIsWebOsPageRef.current?.(false);
      }
      if (target.kind === 'home' || target.kind === 'system' || target.kind === 'room') {
        return;
      }

      const store = useAppStore.getState();
      const premiumGame = getPremiumGameFromPath(pathname);
      if (premiumGame || usePremiumGameLink.getState().gameId) {
        setPremiumGameLink(premiumGame);
      }
      if (premiumGame) {
        enterWorldRef.current('juegos');
        return;
      }

      if (target.kind === 'world') {
        if (target.cineTab) store.setCineTab(target.cineTab);
        if (typeof target.cineCastellano === 'boolean') store.setCineCastellano(target.cineCastellano);
        if (target.futbolTab) store.setFutbolTab(target.futbolTab);
        if (target.world === 'server' && target.serverId) {
          store.setActiveServerId(target.serverId);
          store.setServerTab('overview');
        }
        enterWorldRef.current(target.world);
        // Support legacy /deportes/rbtv?event=<matchId> links by resolving and playing the RBTV event.
        if (target.world === 'futbol' && target.futbolTab === 'rbtv') {
          const eventParam = new URLSearchParams(search).get('event')?.trim() || '';
          if (/^\d{1,10}$/.test(eventParam)) {
            setDeepLinkResolving(true);
            try {
              const res = await fetch(
                `/api/resolve-link?path=${encodeURIComponent(`/partido/rbtv-match-${eventParam}`)}`,
                { priority: 'high' }
              );
              const data = await res.json().catch(() => null);
              if (
                lastResolvedRouteKeyRef.current === routeKey &&
                res.ok &&
                data?.found &&
                data.kind === 'match' &&
                data.match?.channels?.length
              ) {
                const m = data.match as SportsMatch;
                store.setRequestedMatchSlug(m.id);
                void handlePlaySportsMatchRef.current(m, 0, new Set(), undefined, true, true);
              }
            } catch {
              // fail gracefully inside En directo tab
            } finally {
              if (lastResolvedRouteKeyRef.current === routeKey) setDeepLinkResolving(false);
            }
          }
        }
        if (target.world === 'music' && (target.musicTrackParam || target.musicQuery)) {
          void (async () => {
            const musicState = useMusicStore.getState();
            if (target.musicTrackParam) {
              const decoded = decodeMusicTrackShare(target.musicTrackParam);
              if (decoded) {
                musicState.playTrack(decoded);
                musicState.setShowNowPlayingModal(true);
                return;
              }
              const res = await fetch(
                `/api/music/search?q=${encodeURIComponent(target.musicTrackParam)}`
              )
                .then((r) => (r.ok ? r.json() : null))
                .catch(() => null);
              const firstTrack = Array.isArray(res?.tracks) ? res.tracks[0] : null;
              if (firstTrack) {
                musicState.playTrack(firstTrack, res.tracks);
                musicState.setShowNowPlayingModal(true);
              }
              return;
            }
            if (target.musicQuery) {
              musicState.clearMusicDetailStack();
              musicState.setMusicNavTab('search');
              musicState.setMusicSearchQuery(target.musicQuery);
              const res = await fetch(
                `/api/music/search?q=${encodeURIComponent(target.musicQuery)}`
              )
                .then((r) => (r.ok ? r.json() : null))
                .catch(() => null);
              if (res && Array.isArray(res.tracks)) {
                musicState.setMusicSearchResults({
                  tracks: res.tracks || [],
                  albums: res.albums || [],
                  artists: res.artists || [],
                  playlists: res.playlists || [],
                  radios: res.radios || [],
                });
              }
            }
          })().catch(() => undefined);
        }
        return;
      }

      if (target.kind === 'pack') {
        store.setTvRegion(target.pack.tvRegion);
        store.setTdtCategory(target.pack.tdtCategory);
        store.setAdrarCountryFilter(target.pack.adrarCountryFilter || 'all');
        if (target.pack.footballLiveBrand) {
          store.setFootballLiveBrand(target.pack.footballLiveBrand);
        }
        enterWorldRef.current('tv');
        return;
      }

      if (target.kind === 'footballScope') {
        const cfg = target.config;
        store.setFutbolTab(cfg.futbolTab || 'matches');
        store.setFutbolDayOffset(cfg.dayOffset ?? 0);
        const nextStatusTab =
          cfg.statusTab === 'live' || cfg.statusTab === 'upcoming' ? cfg.statusTab : 'all';
        store.setFutbolStatusTab(nextStatusTab);
        store.setFutbolLeagueFilter(cfg.leagueFilter || 'all');
        store.setFutbolSearchQuery(cfg.searchQuery || '');
        if (cfg.brandFilter) store.setFootballLiveBrand(cfg.brandFilter);
        enterWorldRef.current('futbol');
        return;
      }

      if (target.kind === 'game') {
        const normalized = normalizeDeepLinkGameType(target.gameId);
        enterWorldRef.current('juegos');
        if (normalized) {
          setForcedOpenGameRef.current({ gameType: normalized, seq: Date.now() });
          setIsInActiveGameRef.current(true);
        }
        return;
      }

      if (target.kind === 'goalClip') {
        store.setFutbolTab('matches');
        enterWorldRef.current('futbol');
        store.setRequestedSharedGoalId(target.clipId);
        return;
      }

      // Dynamic entities: movie, series, channel, match
      setDeepLinkResolving(true);
      try {
        // Fast local match check for movie / series / channel before network
        if (target.kind === 'movie' && target.tmdbId) {
          const localMovie = quickPoolRef.current.movies.find(
            (m) => m.tmdbId && m.tmdbId === target.tmdbId
          );
          if (localMovie) {
            store.setCineTab('movies');
            enterWorldRef.current('cine');
            store.setRequestedMovieModal(localMovie);
            setDeepLinkResolving(false);
            return;
          }
        }

        if (target.kind === 'channel') {
          const targetSlug = target.channelSlug;
          const targetAliasId = target.channelIdAlias;
          const localTdt = quickPoolRef.current.tdt.find(
            (ch) =>
              (targetAliasId && ch.id.toLowerCase() === targetAliasId) ||
              slugify(ch.name) === targetSlug ||
              slugify(ch.id) === targetSlug
          );
          if (localTdt) {
            enterWorldRef.current('tv');
            setDeepLinkResolving(false);
            let chSignalIdx = 0;
            if (target.signalParam && localTdt.channels?.length) {
              const reqSig = target.signalParam.trim();
              const foundByUrl = localTdt.channels.findIndex(
                (tr) => tr.sourceUrl === reqSig || String(tr.label || '').toLowerCase() === reqSig.toLowerCase()
              );
              if (foundByUrl >= 0) chSignalIdx = foundByUrl;
            } else if (typeof target.trackIndex === 'number' && localTdt.channels?.[target.trackIndex]) {
              chSignalIdx = target.trackIndex;
            }
            void handlePlayTdtChannelRef.current(localTdt, chSignalIdx);
            return;
          }
        }

        const initial = takeInitialPlayback(routeKey, target.kind);
        const res = initial ? null : await fetch(
          `/api/resolve-link?path=${encodeURIComponent(routeKey)}`, { priority: 'high' }
        );
        const data = initial ?? await res?.json().catch(() => null);
        if (lastResolvedRouteKeyRef.current !== routeKey) return;

        if ((res && !res.ok) || !data?.found) {
          if (target.kind === 'movie') {
            store.setCineTab('movies');
            enterWorldRef.current('cine');
          } else if (target.kind === 'series') {
            store.setCineTab('series');
            enterWorldRef.current('cine');
          } else if (target.kind === 'channel') {
            enterWorldRef.current('tv');
          } else if (target.kind === 'match') {
            enterWorldRef.current('futbol');
          }
          showAppShareToast('No encontramos ese enlace exacto; te mostramos el catálogo relacionado.');
          return;
        }

        if (data.kind === 'movie' && data.movie) {
          store.setCineTab('movies');
          enterWorldRef.current('cine');
          store.setRequestedMovieModal(data.movie as CatalogMovie);
          return;
        }

        if (data.kind === 'series' && data.series) {
          store.setCineTab('series');
          enterWorldRef.current('cine');
          store.setRequestedSeriesModal({
            series: data.series as TvSeriesDetails,
            season: data.requestedSeason,
            episode: data.requestedEpisode,
          });
          return;
        }

        if (data.kind === 'channel' && data.channel) {
          enterWorldRef.current('tv');
          const tdtCh = data.channel as SpanishTdtChannel;
          let chSignalIdx = 0;
          if (target.kind === 'channel') {
            if (target.signalParam && tdtCh.channels?.length) {
              const reqSig = target.signalParam.trim();
              const foundByUrl = tdtCh.channels.findIndex(
                (tr) => tr.sourceUrl === reqSig || String(tr.label || '').toLowerCase() === reqSig.toLowerCase()
              );
              if (foundByUrl >= 0) chSignalIdx = foundByUrl;
            } else if (typeof target.trackIndex === 'number' && tdtCh.channels?.[target.trackIndex]) {
              chSignalIdx = target.trackIndex;
            }
          }
          await handlePlayTdtChannelRef.current(tdtCh, chSignalIdx);
          return;
        }

        if (data.kind === 'match' && data.match) {
          const m = data.match as SportsMatch;
          const isRbtvMatch =
            /^rbtv-match-\d+$/i.test(String(m.id || '')) ||
            (target.kind === 'match' && Boolean(parseRbtvTrackId(target.channelParam)));
          if (isRbtvMatch) {
            store.setFutbolTab('rbtv');
          }
          enterWorldRef.current('futbol');
          store.setRequestedMatchSlug(target.kind === 'match' ? target.matchIdOrSlug : m.id);
          const selection =
            target.kind === 'match' && m.channels && m.channels.length > 0
              ? selectSharedMatchTrackIndex(m.channels, {
                  channelParam: target.channelParam,
                  signalParam: target.signalParam,
                  trackIndex: target.trackIndex,
                })
              : { index: 0, explicit: false };
          const chosenIdx = selection.index;
          const hasExplicitSignal = selection.explicit;
          if (m.channels && m.channels.length > 0 && (m.isLive || hasExplicitSignal || isRbtvMatch)) {
            void handlePlaySportsMatchRef.current(
              m,
              chosenIdx,
              new Set(),
              undefined,
              true,
              hasExplicitSignal || isRbtvMatch
            );
          }
        }
      } catch {
        // fail gracefully without breaking shell
      } finally {
        if (lastResolvedRouteKeyRef.current === routeKey) setDeepLinkResolving(false);
      }
    },
    [
      isTvMode,
      isTvPairLobby,
      isAdsPageOpen,
    ]
  );

  // Leaving the games world dismisses a game opened through a direct link.
  useEffect(() => {
    return useAppStore.subscribe((state, previous) => {
      if (previous.activeWorld === 'juegos' && state.activeWorld !== 'juegos' && usePremiumGameLink.getState().gameId) {
        setPremiumGameLink(null);
      }
    });
  }, []);

  // Initial route resolution on mount
  useEffect(() => {
    if (typeof window === 'undefined') return;
    let active = true;
    let settleTimer: number | null = null;
    lastObservedHrefRef.current = `${window.location.pathname}${window.location.search}`;
    void resolveAndApplyRoute(window.location.pathname, window.location.search).finally(() => {
      if (!active) return;
      settleTimer = window.setTimeout(() => {
        if (active) setInitialRouteSettled(true);
      }, 60);
    });
    return () => {
      active = false;
      if (settleTimer !== null) window.clearTimeout(settleTimer);
    };
  }, [resolveAndApplyRoute]);

  // Re-resolve on browser back/forward navigation only when URL actually changed
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onPopState = () => {
      if (Date.now() - getLastBackPopHandledAt() < 120) return;
      const nextHref = `${window.location.pathname}${window.location.search}`;
      if (nextHref === lastObservedHrefRef.current) return;
      lastObservedHrefRef.current = nextHref;
      lastResolvedRouteKeyRef.current = '';
      void resolveAndApplyRoute(window.location.pathname, window.location.search);
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, [resolveAndApplyRoute]);

  // Bidirectional URL synchronization while navigating in Solo mode
  useEffect(() => {
    if (typeof window === 'undefined') return;
    if (!initialRouteSettled) return;
    if (sessionMode !== 'solo' || !hasEnteredApp) return;
    if (isNotFoundPage || isTvMode || isTvPairLobby || isAdsPageOpen || isAdminPage || isSamsungPage || isWebOsPage || deepLinkResolving) return;
    if (requestedMovieModal || requestedSeriesModal || requestedMatchSlug || requestedSharedGoalId) return;

    let nextRoute = '/';
    if (activeWorld === 'cine') {
      nextRoute = buildCanonicalRoute({
        kind: 'world',
        world: 'cine',
        cineTab,
        cineCategory: !cineCastellano && cineTab === 'movies' ? 'vose' : undefined,
      });
    } else if (activeWorld === 'tv') {
      const packSlug = resolveActiveTvPackSlug({
        tvRegion,
        tdtCategory,
        adrarCountryFilter,
      });
      nextRoute = packSlug
        ? buildCanonicalRoute({ kind: 'pack', packSlug })
        : '/television';
    } else if (activeWorld === 'futbol') {
      if (futbolTab === 'rbtv') {
        nextRoute = '/deportes/rbtv';
      } else if (futbolTab === 'globe') {
        nextRoute = '/deportes/globo';
      } else if (futbolTab === 'channels') {
        nextRoute = '/deportes/canales';
      } else if (futbolTab === 'standings') {
        nextRoute = '/deportes/clasificaciones';
      } else if (futbolTab === 'news') {
        nextRoute = '/deportes/noticias';
      } else {
        let matchedScope: string | undefined;
        if (futbolDayOffset === 1) matchedScope = 'manana';
        else if (futbolDayOffset === -1) matchedScope = 'ayer';
        else if (futbolStatusTab === 'live') matchedScope = 'en-vivo';
        else if (futbolLeagueFilter && futbolLeagueFilter !== 'all') {
          const found = Object.values(FOOTBALL_SCOPE_MAP).find(
            (cfg) => cfg.leagueFilter === futbolLeagueFilter
          );
          if (found) matchedScope = found.scope;
        } else if (futbolSearchQuery.trim()) {
          const cleanQ = slugify(futbolSearchQuery);
          if (FOOTBALL_SCOPE_MAP[cleanQ]) matchedScope = FOOTBALL_SCOPE_MAP[cleanQ].scope;
        }
        nextRoute = matchedScope
          ? buildCanonicalRoute({ kind: 'footballScope', scope: matchedScope })
          : '/deportes/partidos';
      }
    } else if (activeWorld === 'mi_lista') {
      nextRoute = '/mi-lista';
    } else if (activeWorld === 'sala') {
      nextRoute = '/ver-en-compania';
    } else if (activeWorld === 'juegos') {
      const linkedGame = usePremiumGameLink.getState().gameId;
      nextRoute = linkedGame ? '/juegos/' + linkedGame : '/juegos';
    } else if (activeWorld === 'youtube') {
      nextRoute = '/youtube';
    } else if (activeWorld === 'belix') {
      nextRoute = '/belix';
    } else if (activeWorld === 'hktw') {
      nextRoute = '/hk-taiwan';
    } else if (activeWorld === 'china') {
      nextRoute = '/china';
    } else if (activeWorld === 'atresplayer') {
      nextRoute = '/atresplayer';
    } else if (activeWorld === 'movistardazn') {
      nextRoute = '/movistar-dazn';
    } else if (activeWorld === 'champions') {
      nextRoute = '/champions';
    } else if (activeWorld === 'trailers') {
      nextRoute = '/trailers';
    } else if (activeWorld === 'music') {
      nextRoute = '/musica';
    } else if (activeWorld === 'mas') {
      nextRoute = '/mas';
    } else if (activeWorld === 'cinestudio') {
      nextRoute = '/cinestudio';
    } else if (activeWorld === 'reelsstudio') {
      nextRoute = '/reelsstudio';
    } else if (activeWorld === 'moneyprinter') {
      nextRoute = '/moneyprinter';
    } else if (activeWorld === 'cinetic') {
      nextRoute = '/cinetic';
    } else if (activeWorld === 'aichat') {
      nextRoute = '/aichat';
    } else if (activeWorld === 'world2code') {
      nextRoute = '/world2code';
    } else if (activeWorld === 'drive') {
      nextRoute = '/drive';
    } else if (activeWorld === 'especial') {
      nextRoute = '/especial-partido';
    } else if (activeWorld === 'server') {
      nextRoute = buildCanonicalRoute({
        kind: 'world',
        world: 'server',
        serverId: activeServerId,
      });
    } else {
      // On entry home, preserve active deep-linked channel/series path only if navigating back explicitly from home?
      // When user explicitly returns to Entry Home in Solo mode, update URL cleanly to '/'
      nextRoute = '/';
    }

    const activeDocLang =
      typeof document !== 'undefined' ? String(document.documentElement.lang || '').toLowerCase() : '';
    const activeUrlLocale: UrlLocaleCode | undefined = (SUPPORTED_URL_LOCALES as readonly string[]).includes(activeDocLang)
      ? (activeDocLang as UrlLocaleCode)
      : undefined;
    const localizedNextRoute = withUrlLocalePrefix(nextRoute, activeUrlLocale);
    const currentFull = `${window.location.pathname}${window.location.search}`;
    const hasMusicDeepQuery =
      activeWorld === 'music' &&
      (window.location.search.includes('install=music') ||
        window.location.search.includes('track=') ||
        window.location.search.includes('musicq=') ||
        window.location.search.includes('view=') ||
        window.location.search.includes('import=') ||
        window.location.search.includes('url='));
    if (activeWorld === 'futbol' && futbolTab === 'rbtv' && new URLSearchParams(window.location.search).has('event')) return;
    if (currentFull !== localizedNextRoute && !hasMusicDeepQuery) {
      lastObservedHrefRef.current = localizedNextRoute;
      window.history.replaceState(window.history.state, '', localizedNextRoute);
    }
  }, [
    sessionMode,
    hasEnteredApp,
    isNotFoundPage,
    isTvMode,
    isTvPairLobby,
    isAdsPageOpen,
    isAdminPage,
    isSamsungPage,
    isWebOsPage,
    initialRouteSettled,
    deepLinkResolving,
    requestedMovieModal,
    requestedSeriesModal,
    requestedMatchSlug,
    requestedSharedGoalId,
    activeWorld,
    cineTab,
    cineCastellano,
    tvRegion,
    tdtCategory,
    adrarCountryFilter,
    futbolTab,
    futbolLeagueFilter,
    futbolSearchQuery,
    futbolDayOffset,
    futbolStatusTab,
    activeServerId,
  ]);

  // Keep PWA manifest, iOS Safari apple-touch-icon, and browser theme synced with Riffan Music vs RiffanTV
  useEffect(() => {
    if (typeof document === 'undefined' || isTvMode || isTvPairLobby) return;
    if (isNotFoundPage) {
      document.title = '404 · RiffanTV';
      return;
    }
    const isMusic = activeWorld === 'music';

    const manifestLink = document.querySelector<HTMLLinkElement>('link[rel="manifest"]');
    if (manifestLink) {
      manifestLink.setAttribute(
        'href',
        isMusic ? '/music-manifest.webmanifest' : '/manifest.webmanifest'
      );
    }

    const appleTouchIcon = document.querySelector<HTMLLinkElement>('link[rel="apple-touch-icon"]');
    if (appleTouchIcon) {
      appleTouchIcon.setAttribute(
        'href',
        isMusic ? '/music-apple-touch-icon.png' : '/apple-touch-icon.png'
      );
    }

    const svgIcon = document.querySelector<HTMLLinkElement>('link[rel="icon"][type="image/svg+xml"]');
    if (svgIcon) {
      svgIcon.setAttribute('href', isMusic ? '/music-icon.svg' : '/icon.svg');
    }

    const appleTitle = document.querySelector<HTMLMetaElement>(
      'meta[name="apple-mobile-web-app-title"]'
    );
    if (appleTitle) {
      appleTitle.setAttribute('content', 'RiffanTV');
    }

    const themeMeta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
    if (themeMeta) {
      themeMeta.setAttribute('content', '#060608');
    }

    const docLang = typeof document !== 'undefined' ? document.documentElement.lang : 'es';
    const isEnDoc = docLang === 'en';
    const WORLD_TITLES: Partial<Record<WorldId, string>> = {
      entry: 'RiffanTV',
      cine: 'RiffanTV · Cine y Series',
      tv: 'RiffanTV · TV en directo',
      futbol: 'RiffanTV · Deportes',
      mi_lista: 'RiffanTV · Mi lista',
      champions: 'RiffanTV · Champions MultiView',
      juegos: 'RiffanTV · Juegos',
      sala: 'RiffanTV · Ver en compañía',
      music: 'RiffanTV · Música y radios',
      trailers: 'RiffanTV · Tráilers',
      atresplayer: 'RiffanTV · Atresmedia',
      movistardazn: 'RiffanTV · Deportes Premium',
      belix: 'RiffanTV · Canales internacionales',
      hktw: 'RiffanTV · Hong Kong & Taiwán',
      china: 'RiffanTV · China TV & Deportes',
      server: 'RiffanTV · Catálogo',
      mas: 'RiffanTV · Más secciones',
      drive: isEnDoc ? 'RiffanTV · My Drive & Recaps' : 'RiffanTV · Mi Drive y Resúmenes',
      cinestudio: isEnDoc ? 'RiffanTV · CineStudio Pro' : 'RiffanTV · Estudio',
      reelsstudio: 'RiffanTV · ReelsStudio',
      moneyprinter: 'RiffanTV · MoneyPrinter Turbo',
      cinetic: 'RiffanTV · Cinetic Studio',
      aichat: 'RiffanTV · AICHAT',
      world2code: 'RiffanTV · World2Code',
      especial: 'RiffanTV · Especial Champions League',
      youtube: 'RiffanTV · YouTube',
    };

    document.title = WORLD_TITLES[activeWorld] || 'RiffanTV';
  }, [activeWorld, isNotFoundPage, isTvMode, isTvPairLobby]);

  return {
    deepLinkResolving,
  };
}
