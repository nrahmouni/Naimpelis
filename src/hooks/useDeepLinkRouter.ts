import { useCallback, useEffect, useRef, useState } from 'react';
import {
  buildCanonicalRoute,
  FOOTBALL_SCOPE_MAP,
  parseAppRoute,
  parseTimestampParam,
  resolveActiveTvPackSlug,
  slugify,
  type AppRouteTarget,
} from '../shared/dedicatedRoutes';
import { useAppStore, type SessionMode, type WorldId } from '../store/useAppStore';
import { normalizeDeepLinkGameType } from '../utils/appSessionHelpers';
import { showAppShareToast } from '../utils/shareDedicatedLink';
import { getLastBackPopHandledAt } from '../lib/backInterceptor';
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
  isStudioPage?: boolean;
  setIsStudioPage?: (open: boolean) => void;
  isReactLabPage?: boolean;
  setIsReactLabPage?: (open: boolean) => void;
  setReactChallengeId?: (id: string | undefined) => void;
  setReactSubRoute?: (subRoute: 'lab' | 'selfcheck') => void;
  isSamsungPage?: boolean;
  setIsSamsungPage?: (open: boolean) => void;
  isWebOsPage?: boolean;
  setIsWebOsPage?: (open: boolean) => void;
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
  isStudioPage = false,
  setIsStudioPage,
  isReactLabPage = false,
  setIsReactLabPage,
  setReactChallengeId,
  setReactSubRoute,
  isSamsungPage = false,
  setIsSamsungPage,
  isWebOsPage = false,
  setIsWebOsPage,
  enterWorld,
  setForcedOpenGame,
  setIsInActiveGame,
  handlePlayTdtChannel,
  handlePlaySportsMatch,
  quickPool,
}: UseDeepLinkRouterOptions) {
  const [deepLinkResolving, setDeepLinkResolving] = useState<boolean>(false);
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
  const isStudioPageRef = useRef(isStudioPage);
  isStudioPageRef.current = isStudioPage;
  const setIsStudioPageRef = useRef(setIsStudioPage);
  setIsStudioPageRef.current = setIsStudioPage;
  const isReactLabPageRef = useRef(isReactLabPage);
  isReactLabPageRef.current = isReactLabPage;
  const setIsReactLabPageRef = useRef(setIsReactLabPage);
  setIsReactLabPageRef.current = setIsReactLabPage;
  const setReactChallengeIdRef = useRef(setReactChallengeId);
  setReactChallengeIdRef.current = setReactChallengeId;
  const setReactSubRouteRef = useRef(setReactSubRoute);
  setReactSubRouteRef.current = setReactSubRoute;
  const isSamsungPageRef = useRef(isSamsungPage);
  isSamsungPageRef.current = isSamsungPage;
  const setIsSamsungPageRef = useRef(setIsSamsungPage);
  setIsSamsungPageRef.current = setIsSamsungPage;
  const isWebOsPageRef = useRef(isWebOsPage);
  isWebOsPageRef.current = isWebOsPage;
  const setIsWebOsPageRef = useRef(setIsWebOsPage);
  setIsWebOsPageRef.current = setIsWebOsPage;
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
      const tSec = parseTimestampParam(search);
      if (tSec) {
        useAppStore.getState().setPendingDeepLinkStartSec(tSec);
      }
      if (target.kind === 'system' && target.systemType === 'admin') {
        setIsAdminPageRef.current?.(true);
        setIsStudioPageRef.current?.(false);
        setIsSamsungPageRef.current?.(false);
        setIsWebOsPageRef.current?.(false);
        return;
      }
      if (target.kind === 'system' && target.systemType === 'studio') {
        setIsStudioPageRef.current?.(true);
        setIsAdminPageRef.current?.(false);
        setIsReactLabPageRef.current?.(false);
        setIsSamsungPageRef.current?.(false);
        setIsWebOsPageRef.current?.(false);
        return;
      }
      if (target.kind === 'system' && target.systemType === 'react') {
        setIsReactLabPageRef.current?.(true);
        setReactChallengeIdRef.current?.(target.challengeId);
        setReactSubRouteRef.current?.(target.reactSubRoute || 'lab');
        setIsAdminPageRef.current?.(false);
        setIsStudioPageRef.current?.(false);
        setIsSamsungPageRef.current?.(false);
        setIsWebOsPageRef.current?.(false);
        return;
      }
      if (target.kind === 'system' && target.systemType === 'samsung') {
        setIsSamsungPageRef.current?.(true);
        setIsAdminPageRef.current?.(false);
        setIsStudioPageRef.current?.(false);
        setIsReactLabPageRef.current?.(false);
        setIsWebOsPageRef.current?.(false);
        return;
      }
      if (target.kind === 'system' && target.systemType === 'webos') {
        setIsWebOsPageRef.current?.(true);
        setIsAdminPageRef.current?.(false);
        setIsStudioPageRef.current?.(false);
        setIsReactLabPageRef.current?.(false);
        setIsSamsungPageRef.current?.(false);
        return;
      }
      if (isAdminPageRef.current) {
        setIsAdminPageRef.current?.(false);
      }
      if (isStudioPageRef.current) {
        setIsStudioPageRef.current?.(false);
      }
      if (isReactLabPageRef.current) {
        setIsReactLabPageRef.current?.(false);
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

      if (target.kind === 'world') {
        if (target.cineTab) store.setCineTab(target.cineTab);
        if (typeof target.cineCastellano === 'boolean') store.setCineCastellano(target.cineCastellano);
        if (target.futbolTab) store.setFutbolTab(target.futbolTab);
        if (target.world === 'elecciones29n' && target.eleccionesTab) {
          store.setEleccionesTab(target.eleccionesTab);
        }
        if (target.world === 'server' && target.serverId) {
          store.setActiveServerId(target.serverId);
          store.setServerTab('overview');
        }
        enterWorldRef.current(target.world);
        if (target.world === 'music' && (target.musicTrackParam || target.musicQuery)) {
          void Promise.all([
            import('../store/useMusicStore'),
            import('../utils/musicDedupe'),
          ])
            .then(async ([{ useMusicStore }, { decodeMusicTrackShare }]) => {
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
            })
            .catch(() => undefined);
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
        store.setFutbolStatusTab(cfg.statusTab || 'all');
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

        const res = await fetch(
          `/api/resolve-link?path=${encodeURIComponent(`${pathname}${search}`)}`
        );
        const data = await res.json().catch(() => null);

        if (!res.ok || !data?.found) {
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
          enterWorldRef.current('futbol');
          const m = data.match as SportsMatch;
          store.setRequestedMatchSlug(target.kind === 'match' ? target.matchIdOrSlug : m.id);
          let chosenIdx = 0;
          let hasExplicitSignal = false;
          if (target.kind === 'match' && m.channels && m.channels.length > 0) {
            const reqSignal = target.signalParam?.trim();
            const reqChannel = target.channelParam?.trim().toLowerCase();
            const reqTrackIdx = target.trackIndex;
            let matched = -1;
            if (reqSignal) {
              matched = m.channels.findIndex(
                (ch) => ch.sourceUrl === reqSignal || ch.resolvedStreamUrl === reqSignal
              );
            }
            if (matched < 0 && reqChannel) {
              matched = m.channels.findIndex(
                (ch) =>
                  String(ch.id || '').trim().toLowerCase() === reqChannel ||
                  String(ch.label || '').trim().toLowerCase() === reqChannel ||
                  String(ch.sourceUrl || '').trim().toLowerCase() === reqChannel
              );
              if (matched < 0) {
                matched = m.channels.findIndex((ch) =>
                  String(ch.label || '').toLowerCase().includes(reqChannel)
                );
              }
            }
            if (
              matched < 0 &&
              typeof reqTrackIdx === 'number' &&
              reqTrackIdx >= 0 &&
              reqTrackIdx < m.channels.length
            ) {
              matched = reqTrackIdx;
            }
            if (matched >= 0) {
              chosenIdx = matched;
              hasExplicitSignal = true;
            }
          }
          if (m.channels && m.channels.length > 0 && (m.isLive || hasExplicitSignal)) {
            void handlePlaySportsMatchRef.current(
              m,
              chosenIdx,
              new Set(),
              undefined,
              true,
              hasExplicitSignal
            );
          }
        }
      } catch {
        // fail gracefully without breaking shell
      } finally {
        setDeepLinkResolving(false);
      }
    },
    [
      isTvMode,
      isTvPairLobby,
      isAdsPageOpen,
    ]
  );

  // Initial route resolution on mount
  useEffect(() => {
    if (typeof window === 'undefined') return;
    lastObservedHrefRef.current = `${window.location.pathname}${window.location.search}`;
    void resolveAndApplyRoute(window.location.pathname, window.location.search);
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
    if (sessionMode !== 'solo' || !hasEnteredApp) return;
    if (isTvMode || isTvPairLobby || isAdsPageOpen || isAdminPage || isStudioPage || isReactLabPage || isSamsungPage || isWebOsPage || deepLinkResolving) return;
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
        : '/directo';
    } else if (activeWorld === 'futbol') {
      if (futbolTab === 'channels') {
        nextRoute = '/futbol/canales';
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
          : '/futbol';
      }
    } else if (activeWorld === 'juegos') {
      nextRoute = '/juegos';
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
    } else if (activeWorld === 'music') {
      nextRoute = '/musica';
    } else if (activeWorld === 'mas') {
      nextRoute = '/mas';
    } else if (activeWorld === 'elecciones29n') {
      nextRoute = buildCanonicalRoute({
        kind: 'world',
        world: 'elecciones29n',
        eleccionesTab: useAppStore.getState().eleccionesTab,
      });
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

    const currentFull = `${window.location.pathname}${window.location.search}`;
    const hasMusicDeepQuery =
      activeWorld === 'music' &&
      (window.location.search.includes('install=music') ||
        window.location.search.includes('track=') ||
        window.location.search.includes('musicq=') ||
        window.location.search.includes('view=') ||
        window.location.search.includes('import=') ||
        window.location.search.includes('url='));
    if (currentFull !== nextRoute && !hasMusicDeepQuery) {
      lastObservedHrefRef.current = nextRoute;
      window.history.replaceState(window.history.state, '', nextRoute);
    }
  }, [
    sessionMode,
    hasEnteredApp,
    isTvMode,
    isTvPairLobby,
    isAdsPageOpen,
    isAdminPage,
    isStudioPage,
    isReactLabPage,
    isSamsungPage,
    isWebOsPage,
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
      appleTitle.setAttribute('content', isMusic ? 'Riffan Music' : 'RiffanTV');
    }

    const themeMeta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
    if (themeMeta) {
      themeMeta.setAttribute('content', isMusic ? '#05080D' : '#060608');
    }

    const WORLD_TITLES: Partial<Record<WorldId, string>> = {
      entry: 'RiffanTV',
      cine: 'RiffanTV · Cine y Series',
      tv: 'RiffanTV · TV en Directo',
      futbol: 'RiffanTV · Fútbol en Directo',
      champions: 'RiffanTV · Champions MultiView',
      juegos: 'Riffan Play · Juegos',
      sala: 'RiffanTV · Sala Watch Party',
      music: 'Riffan Music — Audio 8D, Letras y Radios',
      atresplayer: 'RiffanTV · Atresmedia',
      movistardazn: 'RiffanTV · DAZN & Movistar+',
      belix: 'RiffanTV · Belix TV',
      hktw: 'RiffanTV · Hong Kong & Taiwán',
      china: 'RiffanTV · China TV & Deportes',
      server: 'RiffanTV · Catálogo de Servidores',
      mas: 'RiffanTV · Más Mundos',
      drive: 'RiffanTV · Mi Drive y Resúmenes',
      elecciones29n: 'RiffanTV · Especial 29N',
      youtube: 'RiffanTV · YouTube',
    };

    document.title = WORLD_TITLES[activeWorld] || 'RiffanTV';
  }, [activeWorld, isTvMode, isTvPairLobby]);

  return {
    deepLinkResolving,
  };
}
