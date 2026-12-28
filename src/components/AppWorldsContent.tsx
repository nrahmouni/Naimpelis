import React from 'react';
import type { RoomGameInviteType } from '../shared/protocol';
import { pickLang } from '../utils/i18n';
import { triggerHaptic } from '../utils/haptics';
import { socketService } from '../services/socket';
import { shareDedicatedLink } from '../utils/shareDedicatedLink';
import {
  FOOTBALL_SCOPE_MAP,
  resolveActiveTvPackSlug,
  slugify,
  type CanonicalLinkInput,
} from '../shared/dedicatedRoutes';
import { getDynamicProviderSummaryById } from '../hooks/useXtreamProvidersCatalog';
import { extractValidTmdbId } from '../shared/universalSearch';
import { useAppStore } from '../store/useAppStore';
import { isOwnerFullAccessEmail } from '../shared/adminAccess';
import { EntryHomeScreen } from './EntryHomeScreen';
import { WorldShell } from './worlds/WorldShell';
import type { useAppController } from '../hooks/useAppController';
import { lazyWithRetry } from '../utils/lazyWithRetry';
import { useBackInterceptor } from '../lib/backInterceptor';
import { openFichaForHistoryItem, openMovieFicha, openSeriesFicha } from '../utils/openFicha';

const MediaCatalogHub = lazyWithRetry(() =>
  import('./MediaCatalogHub').then((m) => ({ default: m.MediaCatalogHub }))
);

const GamesHubSection = lazyWithRetry(() =>
  import('./GamesHubSection').then((m) => ({ default: m.GamesHubSection }))
);
const BelixWorldView = lazyWithRetry(() =>
  import('./belix/BelixWorldView').then((m) => ({ default: m.BelixWorldView }))
);
const HkTwWorldView = lazyWithRetry(() =>
  import('./hktw/HkTwWorldView').then((m) => ({ default: m.HkTwWorldView }))
);
const ChinaWorldView = lazyWithRetry(() =>
  import('./china/ChinaWorldView').then((m) => ({ default: m.ChinaWorldView }))
);
const AtresplayerWorldView = lazyWithRetry(() =>
  import('./atresplayer/AtresplayerWorldView').then((m) => ({ default: m.AtresplayerWorldView }))
);
const DaznMovistarWorldView = lazyWithRetry(() =>
  import('./movistardazn/DaznMovistarWorldView').then((m) => ({
    default: m.DaznMovistarWorldView,
  }))
);
const TrailerFeed = lazyWithRetry(() => import('./reels/TrailerFeed').then(m=>({default:m.TrailerFeed})));
const RiffanMusicWorldView = lazyWithRetry(() =>
  import('./music/RiffanMusicWorldView').then((m) => ({
    default: m.RiffanMusicWorldView,
  }))
);
const ChampionsWorldView = lazyWithRetry(() =>
  import('./champions/ChampionsWorldView').then((m) => ({
    default: m.ChampionsWorldView,
  }))
);
const ServerPortalAppView = lazyWithRetry(() =>
  import('./providers/ServerPortalAppView').then((m) => ({
    default: m.ServerPortalAppView,
  }))
);
const MasHubWorldView = lazyWithRetry(() =>
  import('./mas/MasHubWorldView').then((m) => ({
    default: m.MasHubWorldView,
  }))
);
const DriveLibraryWorldView = lazyWithRetry(() =>
  import('./drive/DriveLibraryWorldView').then((m) => ({
    default: m.DriveLibraryWorldView,
  }))
);
const CineStudioProWorldView = lazyWithRetry(() =>
  import('./cinestudio/CineStudioProWorldView').then((m) => ({
    default: m.CineStudioProWorldView,
  }))
);
const ReelsStudioWorldView = lazyWithRetry(() =>
  import('./reelsstudio/ReelsStudioWorldView').then((m) => ({
    default: m.ReelsStudioWorldView,
  }))
);
const MoneyPrinterWorldView = lazyWithRetry(() =>
  import('./moneyprinter/MoneyPrinterWorldView').then((m) => ({
    default: m.MoneyPrinterWorldView,
  }))
);
const CineticWorldView = lazyWithRetry(() =>
  import('./cinetic/CineticWorldView').then((m) => ({
    default: m.CineticWorldView,
  }))
);
const AiChatWorldView = lazyWithRetry(() =>
  import('./aichat/AiChatWorldView').then((m) => ({
    default: m.AiChatWorldView,
  }))
);
const World2CodeWorldView = lazyWithRetry(() =>
  import('./world2code/World2CodeWorldView').then((m) => ({
    default: m.World2CodeWorldView,
  }))
);
const SpecialMatchRoomWorldView = lazyWithRetry(() =>
  import('./sports/SpecialMatchRoomWorldView').then((m) => ({
    default: m.SpecialMatchRoomWorldView,
  }))
);
const MyListWorldView = lazyWithRetry(() =>
  import('./watchlist/MyListWorldView').then((m) => ({
    default: m.MyListWorldView,
  }))
);
const WatchTogetherWorldView = lazyWithRetry(() =>
  import('./party/WatchTogetherWorldView').then((m) => ({
    default: m.WatchTogetherWorldView,
  }))
);

interface AppWorldsContentProps {
  controller: ReturnType<typeof useAppController>;
  renderPartySidebar: () => React.ReactNode;
}

export const AppWorldsContent: React.FC<AppWorldsContentProps> = ({
  controller: c,
  renderPartySidebar,
}) => {
  const {
    lang,
    setLang,
    profile,
    watchHistory,
    watchlist,
    favoriteChannels,
    quickPool,
    activeWorld,
    lastUsedWorld,
    cineTab,
    setCineTab,
    cineCastellano,
    setCineCastellano,
    futbolTab,
    setFutbolTab,
    setShowDesignSystem,
    setProfileHubOpen,
    profileHubOpen,
    setProfileHubTab,
    setShowCommandSearch,
    showCommandSearch,
    setShowSurpriseModal,
    showSurpriseModal,
    setAiSearchLaunch,
    setShowWatchlistOnly,
    showWatchlistOnly,
    setShowVoiceAssistant,
    showVoiceAssistant,
    roomId,
    worldSearchQuery,
    setWorldSearchQuery,
    catalogScrollRef,
    roomState,
    isHostUser,
    currentUser,
    voiceChat,
    liveMatchesCount,
    homeFootballMatches,
    portalLandingActive,
    preloadWorld,
    enterWorld,
    goBackWorld,
    goHome,
    socialActions,
    roomGameActions,
    playback,
    lifecycle,
    hasConnectedSmartTv,
    isPlayerActive,
    isDockedMini,
    sessionMode,
  } = c;

  const requestedMovieModal = useAppStore((s) => s.requestedMovieModal);
  const requestedSeriesModal = useAppStore((s) => s.requestedSeriesModal);
  const futbolFavOnly = useAppStore((s) => s.futbolFavOnly);
  const setFutbolFavOnly = useAppStore((s) => s.setFutbolFavOnly);
  const activeServerId = useAppStore((s) => s.activeServerId);
  const setActiveServerId = useAppStore((s) => s.setActiveServerId);
  const setServerTab = useAppStore((s) => s.setServerTab);
  const suppressHomeSearchOverlay = Boolean(
    requestedMovieModal ||
      requestedSeriesModal ||
      (isPlayerActive && !isDockedMini) ||
      showSurpriseModal ||
      showCommandSearch ||
      showVoiceAssistant ||
      profileHubOpen
  );

  useBackInterceptor(
    activeWorld === 'cine' && showWatchlistOnly,
    'cine-watchlist-only',
    () => setShowWatchlistOnly(false),
    { priority: 5 }
  );

  useBackInterceptor(
    activeWorld === 'futbol' && futbolFavOnly,
    'futbol-fav-only',
    () => setFutbolFavOnly(false),
    { priority: 5 }
  );

  const handleSelectedGameChange = React.useCallback(
    (game: Parameters<typeof roomState.activeHubGameRef.current extends infer T ? (g: T) => void : never>[0]) => {
      roomState.activeHubGameRef.current = game;
      roomState.setIsInActiveGame(game !== null);
    },
    [roomState.activeHubGameRef, roomState.setIsInActiveGame]
  );

  const shareRoomId = sessionMode !== 'solo' && roomId ? roomId : undefined;

  const favoriteChannelIdSet = React.useMemo(
    () => new Set(favoriteChannels.map((c) => c.favId)),
    [favoriteChannels]
  );
  const isChannelFavorited = React.useCallback(
    (favId: string) => favoriteChannelIdSet.has(favId),
    [favoriteChannelIdSet]
  );

  const activeMultiUrls = React.useMemo(() => {
    const urls: string[] = [];
    if (roomState.videoState.mode !== 'idle' && roomState.videoState.rawSourceUrl) {
      urls.push(roomState.videoState.rawSourceUrl);
    }
    for (const s of roomState.secondaryStreams || []) {
      if (s.rawSourceUrl) urls.push(s.rawSourceUrl);
    }
    return urls;
  }, [roomState.videoState.mode, roomState.videoState.rawSourceUrl, roomState.secondaryStreams]);

  const activeMultiCount =
    roomState.videoState.mode !== 'idle' ? 1 + (roomState.secondaryStreams?.length || 0) : 0;

  const handleShareActiveWorld = React.useCallback(() => {
    const store = useAppStore.getState();
    let target: CanonicalLinkInput = { kind: 'home' };
    let title = 'RiffanTV';

    if (activeWorld === 'cine') {
      target = {
        kind: 'world',
        world: 'cine',
        cineTab,
        cineCategory: !cineCastellano && cineTab === 'movies' ? 'vose' : undefined,
      };
      title = cineTab === 'series' ? 'RiffanTV · Series' : 'RiffanTV · Cine';
    } else if (activeWorld === 'tv') {
      const packSlug = resolveActiveTvPackSlug({
        tvRegion: store.tvRegion,
        tdtCategory: store.tdtCategory,
        adrarCountryFilter: store.adrarCountryFilter,
      });
      target = packSlug ? { kind: 'pack', packSlug } : { kind: 'world', world: 'tv' };
      title = packSlug ? `RiffanTV · ${packSlug.toUpperCase()}` : 'RiffanTV · TV en Directo';
    } else if (activeWorld === 'futbol') {
      if (futbolTab === 'rbtv') {
        target = { kind: 'world', world: 'futbol', futbolTab: 'rbtv' };
      } else if (futbolTab === 'globe') {
        target = { kind: 'world', world: 'futbol', futbolTab: 'globe' };
      } else if (futbolTab === 'channels') {
        target = { kind: 'world', world: 'futbol', futbolTab: 'channels' };
      } else {
        let matchedScope: string | undefined;
        if (store.futbolDayOffset === 1) matchedScope = 'manana';
        else if (store.futbolDayOffset === -1) matchedScope = 'ayer';
        else if (store.futbolStatusTab === 'live') matchedScope = 'en-vivo';
        else if (store.futbolLeagueFilter && store.futbolLeagueFilter !== 'all') {
          const found = Object.values(FOOTBALL_SCOPE_MAP).find(
            (cfg) => cfg.leagueFilter === store.futbolLeagueFilter
          );
          if (found) matchedScope = found.scope;
        } else if (store.futbolSearchQuery.trim()) {
          const cleanQ = slugify(store.futbolSearchQuery);
          if (FOOTBALL_SCOPE_MAP[cleanQ]) matchedScope = FOOTBALL_SCOPE_MAP[cleanQ].scope;
        }
        target = matchedScope
          ? { kind: 'footballScope', scope: matchedScope }
          : { kind: 'world', world: 'futbol', futbolTab: 'matches' };
      }
      title =
        futbolTab === 'rbtv'
          ? 'RiffanTV · Deportes en directo'
          : futbolTab === 'globe'
          ? 'RiffanTV · Globo 3D de Fútbol'
          : 'RiffanTV · Deportes';
    } else if (activeWorld === 'juegos') {
      target = roomState.activeHubGameRef.current
        ? { kind: 'game', gameId: roomState.activeHubGameRef.current }
        : { kind: 'world', world: 'juegos' };
      title = 'RiffanTV · Juegos';
    } else if (activeWorld === 'mi_lista') {
      target = { kind: 'world', world: 'mi_lista' };
      title = 'RiffanTV · Mi lista';
    } else if (activeWorld === 'sala') {
      target = { kind: 'world', world: 'sala' };
      title = 'RiffanTV · Ver en compañía';
    } else if (activeWorld === 'youtube') {
      target = { kind: 'world', world: 'youtube' };
      title = 'RiffanTV · YouTube';
    } else if (activeWorld === 'belix') {
      target = { kind: 'world', world: 'belix' };
      title = 'RiffanTV · Canales internacionales';
    } else if (activeWorld === 'hktw') {
      target = { kind: 'world', world: 'hktw' };
      title = 'RiffanTV · Hong Kong & Taiwán';
    } else if (activeWorld === 'china') {
      target = { kind: 'world', world: 'china' };
      title = 'RiffanTV · China TV & Deportes';
    } else if (activeWorld === 'atresplayer') {
      target = { kind: 'world', world: 'atresplayer' };
      title = 'RiffanTV · Atresmedia en Directo y Programas';
    } else if (activeWorld === 'movistardazn') {
      target = { kind: 'world', world: 'movistardazn' };
      title = 'RiffanTV · Deportes Premium';
    } else if (activeWorld === 'trailers') {
      target = { kind: 'world', world: 'trailers' };
    } else if (activeWorld === 'music') {
      target = { kind: 'world', world: 'music' };
      title = 'RiffanTV · Música y radios';
    } else if (activeWorld === 'champions') {
      target = { kind: 'world', world: 'champions' };
      title = 'RiffanTV · Champions League & Multi-Partido';
    } else if (activeWorld === 'server') {
      const serverName =
        activeServerId === 'all'
          ? 'Catálogo Total'
          : getDynamicProviderSummaryById(activeServerId)?.name || activeServerId;
      target = { kind: 'world', world: 'server', serverId: activeServerId };
      title = `RiffanTV · ${serverName}`;
    } else if (activeWorld === 'especial') {
      target = { kind: 'world', world: 'especial' };
      title = 'Especial Champions League · Directo y Señales — RiffanTV';
    } else if (activeWorld === 'mas') {
      target = { kind: 'world', world: 'mas' };
      title = 'RiffanTV · Más secciones';
    } else if (activeWorld === 'drive') {
      target = { kind: 'world', world: 'drive' };
      title = 'RiffanTV · Mi Drive y Resúmenes';
    } else if (activeWorld === 'cinestudio') {
      target = { kind: 'world', world: 'cinestudio' };
      title = 'RiffanTV · Estudio';
    } else if (activeWorld === 'reelsstudio') {
      target = { kind: 'world', world: 'reelsstudio' };
      title = 'RiffanTV · ReelsStudio';
    } else if (activeWorld === 'moneyprinter') {
      target = { kind: 'world', world: 'moneyprinter' };
      title = 'RiffanTV · MoneyPrinter Turbo';
    } else if (activeWorld === 'cinetic') {
      target = { kind: 'world', world: 'cinetic' };
      title = 'RiffanTV · Cinetic Studio';
    } else if (activeWorld === 'aichat') {
      target = { kind: 'world', world: 'aichat' };
      title = 'RiffanTV · AICHAT';
    } else if (activeWorld === 'world2code') {
      target = { kind: 'world', world: 'world2code' };
      title = 'RiffanTV · World2Code';
    }

    void shareDedicatedLink({ target, roomId: shareRoomId, title });
  }, [activeWorld, cineTab, cineCastellano, futbolTab, activeServerId, shareRoomId, roomState.activeHubGameRef]);

  const isOwnerUser = isOwnerFullAccessEmail(c.authUser?.email);
  const isOwnerOnlyWorld =
    activeWorld === 'juegos' ||
    activeWorld === 'cinestudio' ||
    activeWorld === 'reelsstudio' ||
    activeWorld === 'moneyprinter' ||
    activeWorld === 'cinetic' ||
    activeWorld === 'aichat' ||
    activeWorld === 'drive' ||
    activeWorld === 'server' ||
    activeWorld === 'mas';

  React.useEffect(() => {
    if (c.authLoading) return;
    if (!isOwnerUser && isOwnerOnlyWorld) enterWorld('entry');
  }, [c.authLoading, isOwnerUser, isOwnerOnlyWorld, enterWorld]);

  if (c.authLoading && isOwnerOnlyWorld) {
    return null;
  }

  if (activeWorld === 'entry' || (!isOwnerUser && isOwnerOnlyWorld)) {
    return (
      <main id="main-world-content" tabIndex={-1} ref={catalogScrollRef} className="w-full min-w-0 shrink-0 focus:outline-none">
        <EntryHomeScreen
          lang={lang}
          sessionMode={sessionMode}
          savedCount={watchlist.length}
          onPlayMovie={(movie) => { openMovieFicha(movie); }}
          isBookmarked={movie=>watchlist.some(item=>String(item.tmdbId||item.id)===String(movie.tmdbId||movie.id)&&(item.mediaType==='tv')===(movie.mediaType==='tv'))}
          onToggleBookmark={movie=>socialActions.handleToggleCatalogFavorite(movie)}
          isAuthenticated={Boolean(c.authUser && !c.authUser.isAnonymous)}
          displayName={profile.name}
          isGuestName={!profile.isCustomized}
          onUpdateDisplayName={(newName) =>
            socialActions.handleUpdateProfile(newName, profile.avatar, profile.color)
          }
          watchHistory={watchHistory}
          onResumeHistoryItem={(item) => {
            openFichaForHistoryItem(item);
          }}
          onOpenContinueWatchingAll={() => {
            setProfileHubTab('history');
            setProfileHubOpen(true);
          }}
          onOpenSurpriseMe={() => {
            setAiSearchLaunch((prev) => ({
              query: '',
              mediaType: 'all',
              mode: 'surprise',
              seq: (prev?.seq || 0) + 1,
            }));
            setShowSurpriseModal(true);
          }}
          onSelectWorld={(world, originRect) =>
            enterWorld(world, {
              withPortal:
                world === 'cine' ||
                world === 'futbol' ||
                world === 'tv' ||
                world === 'juegos' ||
                world === 'sala' ||
                world === 'belix' ||
                world === 'hktw' ||
                world === 'china' ||
                world === 'atresplayer' ||
                world === 'movistardazn' ||
                world === 'music' ||
                world === 'champions' ||
                world === 'server' ||
                world === 'especial',
              originRect,
            })
          }
          onOpenServerPortal={(serverId, originRect) => {
            if (serverId === 'china_sport') {
              setActiveServerId('all');
              setServerTab('china_sport');
            } else {
              setActiveServerId(serverId);
              setServerTab('overview');
            }
            enterWorld('server', { withPortal: true, originRect });
          }}
          onPreloadWorld={preloadWorld}
          lastUsedWorld={lastUsedWorld}
          liveMatchesCount={liveMatchesCount}
          roomParticipantsCount={roomState.participants.length}
          movies={quickPool.movies}
          series={quickPool.series}
          tdtChannels={quickPool.tdt}
          liveMatches={homeFootballMatches}
          suppressSearchOverlay={suppressHomeSearchOverlay}
          onOpenMovieDetails={(movieItem) => {
            const store = useAppStore.getState();
            store.setRequestedSeriesModal(null);
            store.setRequestedMovieModal(movieItem);
          }}
          onOpenSeriesPage={(seriesItem) => {
            const store = useAppStore.getState();
            const resolvedTmdbId = extractValidTmdbId(seriesItem);
            if (resolvedTmdbId > 0) {
              store.setRequestedMovieModal(null);
              store.setRequestedSeriesModal({
                series: { ...seriesItem, tmdbId: resolvedTmdbId, mediaType: 'tv' },
                season: seriesItem.seasonNumber || 1,
              });
              return;
            }
            if (seriesItem.xtreamProviderId && seriesItem.xtreamSeriesId) {
              store.setRequestedMovieModal(null);
              store.setRequestedSeriesModal(null);
              store.setRequestedProviderSeriesModal({
                id: seriesItem.id,
                seriesId: seriesItem.xtreamSeriesId,
                providerId: seriesItem.xtreamProviderId,
                name: seriesItem.title,
                providerName: seriesItem.platform || 'Servidor VIP',
                categoryId: '',
                categoryName: seriesItem.genres?.[0] || 'Series',
                poster: seriesItem.poster,
                rating: seriesItem.rating,
                year: seriesItem.year,
                plot: seriesItem.overview,
                ...(seriesItem.tmdbId ? { tmdbId: String(seriesItem.tmdbId) } : {}),
              });
              return;
            }
            store.setRequestedSeriesModal(null);
            store.setRequestedMovieModal(seriesItem);
          }}
          onOpenDesignSystem={() => setShowDesignSystem(true)}
          onChangeLang={setLang}
          onPlayChannel={(ch) => {
            void playback.handlePlayTdtChannel(ch, 0);
          }}
          onPlayCustomUrl={playback.handlePlayCustomUrl}
          onPlayMatch={(matchItem, channelIndex = 0) => {
            void playback.handlePlaySportsMatch(matchItem, channelIndex);
          }}
          loadingItemId={playback.loadingItemId}
          onSelectGame={(gid) => {
            const mappedGame = (gid === 'billar' ? 'pool' : gid) as RoomGameInviteType;
            roomState.setForcedOpenGame({ gameType: mappedGame, seq: Date.now() });
            roomState.setIsInActiveGame(true);
            enterWorld('juegos', { withPortal: true });
          }}
          onOpenVoiceAssistant={() => setShowVoiceAssistant(true)}
        />
      </main>
    );
  }

  if (activeWorld === 'mi_lista') {
    return (
      <WorldShell
        world="mi_lista"
        title={pickLang(lang, {
          es: 'Mi lista',
          ca: 'La meva llista',
          en: 'My list',
        })}
        lang={lang}
        sessionMode={sessionMode}
        onUpgradeSoloToParty={() =>
          void lifecycle.upgradeSoloToPartyRoom({ keepDedicatedUrl: true })
        }
        onShareWorld={handleShareActiveWorld}
        onBack={goBackWorld}
        onGoHome={goHome}
        onOpenVoiceAssistant={() => setShowVoiceAssistant(true)}
        className={portalLandingActive ? 'rtv-world-touchdown' : ''}
      >
        <MyListWorldView
          lang={lang}
          watchlist={watchlist}
          favoriteChannels={favoriteChannels}
          watchHistory={watchHistory}
          suggestedMovies={quickPool.movies}
          tdtChannels={quickPool.tdt}
          onOpenMovieDetails={(movieItem) => {
            const store = useAppStore.getState();
            store.setRequestedSeriesModal(null);
            store.setRequestedMovieModal(movieItem);
          }}
          onOpenSeriesDetails={(seriesItem) => {
            const store = useAppStore.getState();
            const resolvedTmdbId = Number(
              seriesItem.tmdbId || String(seriesItem.id || '').replace(/[^\d]/g, '') || 0
            );
            if (resolvedTmdbId > 0) {
              store.setRequestedMovieModal(null);
              store.setRequestedSeriesModal({
                series: { ...seriesItem, tmdbId: resolvedTmdbId, mediaType: 'tv' },
                season: seriesItem.seasonNumber || 1,
              });
              return;
            }
            store.setRequestedSeriesModal(null);
            store.setRequestedMovieModal(seriesItem);
          }}
          onRemoveWatchlistItem={(item) => {
            socialActions.handleToggleCatalogFavorite(item);
          }}
          onPlayChannel={(ch) => {
            void playback.handlePlayTdtChannel(ch, 0);
          }}
          onToggleFavoriteChannel={(ch) => {
            socialActions.handleToggleChannelFavorite({
              favId: ch.favId,
              title: ch.title,
              channelLabel: ch.channelLabel,
              channelUrl: ch.channelUrl,
              competition: ch.competition,
              sport: ch.sport,
              poster: ch.poster,
            });
          }}
          onResumeHistoryItem={(item) => {
            openFichaForHistoryItem(item);
          }}
          onExploreCine={() => {
            setShowWatchlistOnly(false);
            setCineTab('movies');
            enterWorld('cine');
          }}
          onExploreTv={() => {
            setShowWatchlistOnly(false);
            enterWorld('tv');
          }}
        />
      </WorldShell>
    );
  }

  if (activeWorld === 'sala') {
    return (
      <WorldShell
        world="sala"
        title={pickLang(lang, {
          es: 'Ver en compañía',
          ca: 'Veure en companyia',
          en: 'Watch together',
        })}
        lang={lang}
        sessionMode={sessionMode}
        onShareWorld={handleShareActiveWorld}
        onBack={goBackWorld}
        onGoHome={goHome}
        onOpenVoiceAssistant={() => setShowVoiceAssistant(true)}
        fullHeight={sessionMode === 'party'}
        className={portalLandingActive ? 'rtv-world-touchdown' : ''}
      >
        <WatchTogetherWorldView
          lang={lang}
          sessionMode={sessionMode}
          roomId={roomId}
          participantsCount={roomState.participants.length}
          onCreateRoom={() => {
            void lifecycle.upgradeSoloToPartyRoom({ keepDedicatedUrl: false });
          }}
          onJoinRoomCode={(code) => {
            lifecycle.handleSwitchActiveRoom(code);
          }}
          renderActivePartySidebar={renderPartySidebar}
        />
      </WorldShell>
    );
  }

  if (activeWorld === 'juegos') {
    return (
      <WorldShell
        world="juegos"
        title={pickLang(lang, { es: 'Juegos', ca: 'Jocs', en: 'Games' })}
        lang={lang}
        sessionMode={sessionMode}
        onUpgradeSoloToParty={() =>
          void lifecycle.upgradeSoloToPartyRoom({ keepDedicatedUrl: true })
        }
        onShareWorld={handleShareActiveWorld}
        onBack={() => {
          if (roomState.isInActiveGame) {
            roomState.setIsInActiveGame(false);
            roomState.setForcedOpenGame(null);
          }
          goBackWorld();
        }}
        onGoHome={() => {
          if (roomState.isInActiveGame) {
            roomState.setIsInActiveGame(false);
            roomState.setForcedOpenGame(null);
          }
          goHome();
        }}
        onOpenVoiceAssistant={() => setShowVoiceAssistant(true)}
        fullHeight={roomState.isInActiveGame}
        className={portalLandingActive ? 'rtv-world-touchdown' : ''}
      >
        <div
          className={
            roomState.isInActiveGame
              ? 'flex-1 min-h-0 flex flex-col overflow-hidden'
              : 'w-full flex flex-col'
          }
        >
          <GamesHubSection
            lang={lang}
            roomId={roomId}
            currentUser={currentUser}
            participants={roomState.participants}
            roomBoardGame={roomState.roomGameState}
            roomPartyGame={roomState.partyGameState}
            roomPinturilloGame={roomState.pinturilloState}
            roomPoolGame={roomState.poolGameState}
            roomChapasGame={roomState.chapasGameState}
            roomHeadSoccerGame={roomState.headSoccerGameState}
            headSoccerSyncSnapshot={roomState.headSoccerSyncSnapshot}
            headSoccerPeerInput={roomState.headSoccerPeerInput}
            roomPokerGame={roomState.pokerGameState}
            roomBlackjackGame={roomState.blackjackGameState}
            matchResponses={roomState.matchResponses}
            gameMoveError={roomState.gameMoveError}
            isHost={isHostUser}
            voiceChat={voiceChat}
            requestedGameOpen={roomState.forcedOpenGame}
            onSelectedGameChange={handleSelectedGameChange}
            {...roomGameActions}
          />
        </div>
      </WorldShell>
    );
  }

  if (activeWorld === 'belix') {
    return (
      <WorldShell
        world="belix"
        title="Belix TV"
        lang={lang}
        sessionMode={sessionMode}
        onUpgradeSoloToParty={() =>
          void lifecycle.upgradeSoloToPartyRoom({ keepDedicatedUrl: true })
        }
        onShareWorld={handleShareActiveWorld}
        onBack={goBackWorld}
        onGoHome={goHome}
        onOpenVoiceAssistant={() => setShowVoiceAssistant(true)}
        searchValue={worldSearchQuery}
        onSearchChange={setWorldSearchQuery}
        searchPlaceholder={pickLang(lang, {
          es: 'Buscar canal, partido o ruta Xtream en Belix TV...',
          ca: 'Cercar canal, partit o ruta Xtream a Belix TV...',
          en: 'Search channel, match or Xtream route in Belix TV...',
        })}
        className={portalLandingActive ? 'rtv-world-touchdown' : ''}
      >
        <BelixWorldView
          lang={lang}
          externalSearchQuery={worldSearchQuery}
          onPlaySportsMatch={(match, idx) => {
            void playback.handlePlaySportsMatch(match, idx);
          }}
          onPlayTdtChannel={(ch, idx) => {
            void playback.handlePlayTdtChannel(ch, idx);
          }}
          onPlayCustomUrl={playback.handlePlayCustomUrl}
        />
      </WorldShell>
    );
  }

  if (activeWorld === 'hktw') {
    return (
      <WorldShell
        world="hktw"
        title="Hong Kong · Taiwán"
        lang={lang}
        sessionMode={sessionMode}
        onUpgradeSoloToParty={() =>
          void lifecycle.upgradeSoloToPartyRoom({ keepDedicatedUrl: true })
        }
        onShareWorld={handleShareActiveWorld}
        onBack={goBackWorld}
        onGoHome={goHome}
        onOpenVoiceAssistant={() => setShowVoiceAssistant(true)}
        searchValue={worldSearchQuery}
        onSearchChange={setWorldSearchQuery}
        searchPlaceholder={pickLang(lang, {
          es: 'Buscar ELTA, beIN HK, TVB o Taiwán...',
          ca: 'Cercar ELTA, beIN HK, TVB o Taiwan...',
          en: 'Search ELTA, beIN HK, TVB or Taiwan...',
        })}
        className={portalLandingActive ? 'rtv-world-touchdown' : ''}
      >
        <HkTwWorldView
          lang={lang}
          externalSearchQuery={worldSearchQuery}
          activeVideoRawUrl={roomState.videoState.rawSourceUrl}
          isChannelFavorited={isChannelFavorited}
          onToggleChannelFavorite={socialActions.handleToggleChannelFavorite}
          onPlayTdtChannel={(ch, idx, liveHint) => {
            void playback.handlePlayTdtChannel(ch, idx, liveHint);
          }}
        />
      </WorldShell>
    );
  }

  if (activeWorld === 'china') {
    return (
      <WorldShell
        world="china"
        title={pickLang(lang, {
          es: 'China TV & Deportes',
          ca: 'Xina TV & Esports',
          en: 'China TV & Sports',
          zh: '中国频道 · CCTV & 体育',
        })}
        lang={lang}
        sessionMode={sessionMode}
        onUpgradeSoloToParty={() =>
          void lifecycle.upgradeSoloToPartyRoom({ keepDedicatedUrl: true })
        }
        onShareWorld={handleShareActiveWorld}
        onBack={goBackWorld}
        onGoHome={goHome}
        onOpenVoiceAssistant={() => setShowVoiceAssistant(true)}
        searchValue={worldSearchQuery}
        onSearchChange={setWorldSearchQuery}
        searchPlaceholder={pickLang(lang, {
          es: 'Buscar CCTV-5, Guangdong Sports, Migu, 卫视...',
          ca: 'Cercar CCTV-5, Guangdong Sports, Migu, 卫视...',
          en: 'Search CCTV-5, Guangdong Sports, Migu, 卫视...',
          zh: '搜索 CCTV-5、广东体育、咪咕或各大卫视...',
        })}
        className={portalLandingActive ? 'rtv-world-touchdown' : ''}
      >
        <ChinaWorldView
          lang={lang}
          externalSearchQuery={worldSearchQuery}
          activeVideoRawUrl={roomState.videoState.rawSourceUrl}
          isChannelFavorited={isChannelFavorited}
          onToggleChannelFavorite={socialActions.handleToggleChannelFavorite}
          onPlayTdtChannel={(ch, idx, liveHint) => {
            void playback.handlePlayTdtChannel(ch, idx, liveHint);
          }}
        />
      </WorldShell>
    );
  }

  if (activeWorld === 'atresplayer') {
    return (
      <WorldShell
        world="atresplayer"
        title="Atresmedia"
        lang={lang}
        sessionMode={sessionMode}
        onUpgradeSoloToParty={() =>
          void lifecycle.upgradeSoloToPartyRoom({ keepDedicatedUrl: true })
        }
        onShareWorld={handleShareActiveWorld}
        onBack={goBackWorld}
        onGoHome={goHome}
        onOpenVoiceAssistant={() => setShowVoiceAssistant(true)}
        searchValue={worldSearchQuery}
        onSearchChange={setWorldSearchQuery}
        searchPlaceholder={pickLang(lang, {
          es: 'Buscar Pasapalabra, El Hormiguero, series o directos...',
          ca: 'Cercar Pasapalabra, El Hormiguero, sèries o directes...',
          en: 'Search Pasapalabra, El Hormiguero, series or live TV...',
        })}
        className={portalLandingActive ? 'rtv-world-touchdown' : ''}
      >
        <AtresplayerWorldView
          lang={lang}
          externalSearchQuery={worldSearchQuery}
          onPlayTdtChannel={(ch, idx, liveHint) => {
            void playback.handlePlayTdtChannel(ch, idx, liveHint);
          }}
          onPlayYouTubeVideo={playback.handlePlayYouTubeVideo}
          onPlayCustomUrl={playback.handlePlayCustomUrl}
          onOpenSeriesPage={(seriesItem) => {
            const store = useAppStore.getState();
            const resolvedTmdbId = Number(
              seriesItem.tmdbId || String(seriesItem.id || '').replace(/[^\d]/g, '') || 0
            );
            if (resolvedTmdbId > 0) {
              store.setRequestedMovieModal(null);
              store.setRequestedSeriesModal({
                series: { ...seriesItem, tmdbId: resolvedTmdbId, mediaType: 'tv' },
                season: seriesItem.seasonNumber || 1,
              });
              return;
            }
            store.setRequestedSeriesModal(null);
            store.setRequestedMovieModal(seriesItem);
          }}
        />
      </WorldShell>
    );
  }

  if (activeWorld === 'movistardazn') {
    return (
      <WorldShell
        world="movistardazn"
        title="DAZN & Movistar+"
        lang={lang}
        sessionMode={sessionMode}
        onUpgradeSoloToParty={() =>
          void lifecycle.upgradeSoloToPartyRoom({ keepDedicatedUrl: true })
        }
        onShareWorld={handleShareActiveWorld}
        onBack={goBackWorld}
        onGoHome={goHome}
        onOpenVoiceAssistant={() => setShowVoiceAssistant(true)}
        searchValue={worldSearchQuery}
        onSearchChange={setWorldSearchQuery}
        searchPlaceholder={pickLang(lang, {
          es: 'Buscar DAZN F1, Champions, El Día Después, Antidisturbios o canal...',
          ca: 'Cercar DAZN F1, Champions, El Día Después, Antidisturbios o canal...',
          en: 'Search DAZN F1, Champions, MotoGP, M+ series or live channel...',
        })}
        className={portalLandingActive ? 'rtv-world-touchdown' : ''}
      >
        <DaznMovistarWorldView
          lang={lang}
          externalSearchQuery={worldSearchQuery}
          onPlayTdtChannel={(ch, idx, liveHint) => {
            void playback.handlePlayTdtChannel(ch, idx, liveHint);
          }}
          onPlaySportsMatch={(match, idx) => {
            void playback.handlePlaySportsMatch(match, idx);
          }}
          onPlayYouTubeVideo={playback.handlePlayYouTubeVideo}
          onPlayCustomUrl={playback.handlePlayCustomUrl}
          onOpenSeriesPage={(seriesItem) => {
            const store = useAppStore.getState();
            const resolvedTmdbId = Number(
              seriesItem.tmdbId || String(seriesItem.id || '').replace(/[^\d]/g, '') || 0
            );
            if (resolvedTmdbId > 0) {
              store.setRequestedMovieModal(null);
              store.setRequestedSeriesModal({
                series: { ...seriesItem, tmdbId: resolvedTmdbId, mediaType: 'tv' },
                season: seriesItem.seasonNumber || 1,
              });
              return;
            }
            store.setRequestedSeriesModal(null);
            store.setRequestedMovieModal(seriesItem);
          }}
        />
      </WorldShell>
    );
  }

  if (activeWorld === 'trailers') {
    return <React.Suspense fallback={<div role="status" className="p-8 text-center">…</div>}>
      <TrailerFeed lang={lang} movies={quickPool.movies} series={quickPool.series} watchlist={watchlist}
        suspended={suppressHomeSearchOverlay || isPlayerActive}
        onPlay={item => { if (item.mediaType === 'tv') openSeriesFicha(item); else openMovieFicha(item); }}
        onDetails={item => { if (item.mediaType === 'tv') openSeriesFicha(item); else openMovieFicha(item); }}
        onSave={movie => socialActions.handleToggleCatalogFavorite(movie)} />
    </React.Suspense>;
  }

  if (activeWorld === 'music') {
    return (
      <WorldShell
        world="music"
        title={pickLang(lang, { es: 'Música', ca: 'Música', en: 'Music' })}
        lang={lang}
        sessionMode={sessionMode}
        onUpgradeSoloToParty={() =>
          void lifecycle.upgradeSoloToPartyRoom({ keepDedicatedUrl: true })
        }
        onShareWorld={handleShareActiveWorld}
        onBack={goBackWorld}
        onGoHome={goHome}
        onOpenVoiceAssistant={() => setShowVoiceAssistant(true)}
        className={portalLandingActive ? 'rtv-world-touchdown' : ''}
      >
        <RiffanMusicWorldView
          lang={lang}
          externalSearchQuery={worldSearchQuery}
        />
      </WorldShell>
    );
  }

  if (activeWorld === 'champions') {
    return (
      <WorldShell
        world="champions"
        title="Champions League"
        lang={lang}
        sessionMode={sessionMode}
        onUpgradeSoloToParty={() =>
          void lifecycle.upgradeSoloToPartyRoom({ keepDedicatedUrl: true })
        }
        onShareWorld={handleShareActiveWorld}
        onBack={goBackWorld}
        onGoHome={goHome}
        onOpenVoiceAssistant={() => setShowVoiceAssistant(true)}
        searchValue={worldSearchQuery}
        onSearchChange={setWorldSearchQuery}
        searchPlaceholder={pickLang(lang, {
          es: 'Buscar equipo, partido o canal Champions...',
          ca: 'Cercar equip, partit o canal Champions...',
          en: 'Search Champions team, match or channel...',
        })}
        className={portalLandingActive ? 'rtv-world-touchdown' : ''}
      >
        <ChampionsWorldView
          lang={lang}
          shareRoomId={shareRoomId}
          externalSearchQuery={worldSearchQuery}
          activeVideoRawUrl={roomState.videoState.rawSourceUrl}
          activeMultiUrls={activeMultiUrls}
          activeMultiCount={activeMultiCount}
          loadingItemId={playback.loadingItemId}
          isChannelFavorited={isChannelFavorited}
          onToggleChannelFavorite={socialActions.handleToggleChannelFavorite}
          onPlaySportsMatch={(match, idx) => {
            void playback.handlePlaySportsMatch(match, idx);
          }}
          onPlaySecondaryChannel={(src) => {
            void playback.handlePlaySecondaryChannel(src);
          }}
          onLaunchMultiMatchPreset={(sources) => {
            void playback.handleLaunchMultiMatchPreset(sources);
          }}
          onCloseAllMultiScreens={playback.handleCloseAllSecondaryStreams}
        />
      </WorldShell>
    );
  }

  if (activeWorld === 'especial') {
    return (
      <WorldShell
        world="especial"
        title={pickLang(lang, {
          es: 'Especial Champions League',
          ca: 'Especial Champions League',
          en: 'Champions League Special',
        })}
        lang={lang}
        sessionMode={sessionMode}
        onUpgradeSoloToParty={() =>
          void lifecycle.upgradeSoloToPartyRoom({ keepDedicatedUrl: true })
        }
        onShareWorld={handleShareActiveWorld}
        onBack={goBackWorld}
        onGoHome={goHome}
        onOpenVoiceAssistant={() => setShowVoiceAssistant(true)}
        className={portalLandingActive ? 'rtv-world-touchdown' : ''}
      >
        <SpecialMatchRoomWorldView
          lang={lang}
          liveMatches={homeFootballMatches}
          activeVideoRawUrl={roomState.videoState.rawSourceUrl}
          loadingItemId={playback.loadingItemId}
          onPlaySportsMatch={(match, idx = 0) => {
            void playback.handlePlaySportsMatch(match, idx);
          }}
          onOpenChampionsHub={() => enterWorld('champions', { withPortal: true })}
          onOpenFootballHub={() => enterWorld('futbol', { withPortal: true })}
        />
      </WorldShell>
    );
  }

  if (activeWorld === 'mas') {
    return (
      <WorldShell
        world="mas"
        title={pickLang(lang, {
          es: 'Más Mundos y Servidores',
          ca: 'Més Mons i Servidors',
          en: 'More Worlds & Servers',
        })}
        lang={lang}
        sessionMode={sessionMode}
        onUpgradeSoloToParty={() =>
          void lifecycle.upgradeSoloToPartyRoom({ keepDedicatedUrl: true })
        }
        onShareWorld={handleShareActiveWorld}
        onBack={goBackWorld}
        onGoHome={goHome}
        onOpenVoiceAssistant={() => setShowVoiceAssistant(true)}
        className={portalLandingActive ? 'rtv-world-touchdown' : ''}
      >
        <MasHubWorldView
          lang={lang}
          sessionMode={sessionMode}
          roomParticipantsCount={roomState.participants.length}
          hasConnectedSmartTv={hasConnectedSmartTv}
          onPreloadWorld={preloadWorld}
          onSelectWorld={(world, originRect) =>
            enterWorld(world, {
              withPortal: world !== 'youtube',
              originRect,
            })
          }
          onOpenServerPortal={(serverId, originRect) => {
            if (serverId === 'china_sport') {
              setActiveServerId('all');
              setServerTab('china_sport');
            } else {
              setActiveServerId(serverId);
              setServerTab('overview');
            }
            enterWorld('server', { withPortal: true, originRect });
          }}
          onOpenSmartTvModal={() => c.setSmartTvModalOpen(true)}
          onOpenInstallModal={() => {
            if (typeof window !== 'undefined') {
              window.dispatchEvent(new CustomEvent('riffan:open-install'));
            }
          }}
          onOpenSettingsModal={() => c.setSettingsSheetOpen(true)}
          onOpenVoiceAssistant={() => setShowVoiceAssistant(true)}
          onOpenControllerPage={() => c.setIsControllerPage(true)}
        />
      </WorldShell>
    );
  }

  if (activeWorld === 'drive') {
    return (
      <WorldShell
        world="drive"
        title="Mi Drive · Resúmenes"
        lang={lang}
        sessionMode={sessionMode}
        onUpgradeSoloToParty={() =>
          void lifecycle.upgradeSoloToPartyRoom({ keepDedicatedUrl: true })
        }
        onShareWorld={handleShareActiveWorld}
        onBack={goBackWorld}
        onGoHome={goHome}
        onOpenVoiceAssistant={() => setShowVoiceAssistant(true)}
        searchValue={worldSearchQuery}
        onSearchChange={setWorldSearchQuery}
        searchPlaceholder={pickLang(lang, {
          es: 'Buscar goles o resúmenes en Mi Drive...',
          ca: 'Cercar gols o resums al meu Drive...',
          en: 'Search goals or recaps in My Drive...',
        })}
        className={portalLandingActive ? 'rtv-world-touchdown' : ''}
      >
        <DriveLibraryWorldView
          lang={lang}
          externalSearchQuery={worldSearchQuery}
          roomId={roomId}
          hasConnectedSmartTv={hasConnectedSmartTv}
          onPlayVideo={(url, meta) => playback.handlePlayCustomUrl(url, meta)}
        />
      </WorldShell>
    );
  }

  if (activeWorld === 'cinestudio') {
    return (
      <WorldShell
        world="cinestudio"
        title="CineStudio Pro"
        hideHeader
        lang={lang}
        sessionMode={sessionMode}
        onUpgradeSoloToParty={() =>
          void lifecycle.upgradeSoloToPartyRoom({ keepDedicatedUrl: true })
        }
        onShareWorld={handleShareActiveWorld}
        onBack={goBackWorld}
        onGoHome={goHome}
        onOpenVoiceAssistant={() => setShowVoiceAssistant(true)}
        className={portalLandingActive ? 'rtv-world-touchdown' : ''}
      >
        <CineStudioProWorldView
          lang={lang}
          roomId={roomId}
          hasConnectedSmartTv={hasConnectedSmartTv}
          onPlayVideo={(url, meta) => playback.handlePlayCustomUrl(url, meta)}
        />
      </WorldShell>
    );
  }

  if (activeWorld === 'reelsstudio') {
    return (
      <WorldShell
        world="reelsstudio"
        title="ReelsStudio"
        hideHeader
        lang={lang}
        sessionMode={sessionMode}
        onUpgradeSoloToParty={() =>
          void lifecycle.upgradeSoloToPartyRoom({ keepDedicatedUrl: true })
        }
        onShareWorld={handleShareActiveWorld}
        onBack={goBackWorld}
        onGoHome={goHome}
        onOpenVoiceAssistant={() => setShowVoiceAssistant(true)}
        className={portalLandingActive ? 'rtv-world-touchdown' : ''}
      >
        <ReelsStudioWorldView lang={lang} />
      </WorldShell>
    );
  }

  if (activeWorld === 'moneyprinter') {
    return (
      <WorldShell
        world="moneyprinter"
        title="MoneyPrinter Turbo"
        hideHeader
        lang={lang}
        sessionMode={sessionMode}
        onUpgradeSoloToParty={() =>
          void lifecycle.upgradeSoloToPartyRoom({ keepDedicatedUrl: true })
        }
        onShareWorld={handleShareActiveWorld}
        onBack={goBackWorld}
        onGoHome={goHome}
        onOpenVoiceAssistant={() => setShowVoiceAssistant(true)}
        className={portalLandingActive ? 'rtv-world-touchdown' : ''}
      >
        <MoneyPrinterWorldView lang={lang} />
      </WorldShell>
    );
  }

  if (activeWorld === 'cinetic') {
    return (
      <WorldShell
        world="cinetic"
        title="Cinetic Studio"
        hideHeader
        lang={lang}
        sessionMode={sessionMode}
        onUpgradeSoloToParty={() =>
          void lifecycle.upgradeSoloToPartyRoom({ keepDedicatedUrl: true })
        }
        onShareWorld={handleShareActiveWorld}
        onBack={goBackWorld}
        onGoHome={goHome}
        onOpenVoiceAssistant={() => setShowVoiceAssistant(true)}
        className={portalLandingActive ? 'rtv-world-touchdown' : ''}
      >
        <CineticWorldView lang={lang} />
      </WorldShell>
    );
  }

  if (activeWorld === 'aichat') {
    return (
      <WorldShell
        world="aichat"
        title="AICHAT"
        hideHeader
        fullHeight
        lang={lang}
        sessionMode={sessionMode}
        onUpgradeSoloToParty={() =>
          void lifecycle.upgradeSoloToPartyRoom({ keepDedicatedUrl: true })
        }
        onShareWorld={handleShareActiveWorld}
        onBack={goBackWorld}
        onGoHome={goHome}
        onOpenVoiceAssistant={() => setShowVoiceAssistant(true)}
        className={portalLandingActive ? 'rtv-world-touchdown' : ''}
      >
        <AiChatWorldView lang={lang} />
      </WorldShell>
    );
  }

  if (activeWorld === 'world2code') {
    return (
      <WorldShell
        world="world2code"
        title="World2Code"
        hideHeader
        lang={lang}
        sessionMode={sessionMode}
        onUpgradeSoloToParty={() =>
          void lifecycle.upgradeSoloToPartyRoom({ keepDedicatedUrl: true })
        }
        onShareWorld={handleShareActiveWorld}
        onBack={goBackWorld}
        onGoHome={goHome}
        onOpenVoiceAssistant={() => setShowVoiceAssistant(true)}
        className={portalLandingActive ? 'rtv-world-touchdown' : ''}
      >
        <World2CodeWorldView lang={lang} />
      </WorldShell>
    );
  }

  if (activeWorld === 'server') {
    const serverName =
      activeServerId === 'all'
        ? 'Catálogo Total'
        : getDynamicProviderSummaryById(activeServerId)?.name || 'Servidor';

    return (
      <WorldShell
        world="server"
        title={serverName}
        lang={lang}
        sessionMode={sessionMode}
        onUpgradeSoloToParty={() =>
          void lifecycle.upgradeSoloToPartyRoom({ keepDedicatedUrl: true })
        }
        onShareWorld={handleShareActiveWorld}
        onBack={goBackWorld}
        onGoHome={goHome}
        onOpenVoiceAssistant={() => setShowVoiceAssistant(true)}
        searchValue={worldSearchQuery}
        onSearchChange={setWorldSearchQuery}
        searchPlaceholder={pickLang(lang, {
          es: `Buscar en ${serverName}...`,
          ca: `Cercar a ${serverName}...`,
          en: `Search in ${serverName}...`,
        })}
        className={portalLandingActive ? 'rtv-world-touchdown' : ''}
      >
        <ServerPortalAppView
          lang={lang}
          serverId={activeServerId}
          onSelectServer={(nextId) => {
            setActiveServerId(nextId);
            setServerTab('overview');
          }}
          externalSearchQuery={worldSearchQuery}
          onPlayChannel={(ch) => {
            void playback.handlePlayTdtChannel(ch, 0);
          }}
          onPlayCustomUrl={playback.handlePlayCustomUrl}
        />
      </WorldShell>
    );
  }

  const catalogWorld: 'cine' | 'futbol' | 'tv' | 'youtube' =
    activeWorld === 'clipbox'
      ? 'cine'
      : activeWorld === 'rbtv'
      ? 'futbol'
      : activeWorld;

  return (
    <WorldShell
      world={catalogWorld}
      className={portalLandingActive ? 'rtv-world-touchdown' : ''}
      sessionMode={sessionMode}
      onUpgradeSoloToParty={() =>
        void lifecycle.upgradeSoloToPartyRoom({ keepDedicatedUrl: true })
      }
      onShareWorld={handleShareActiveWorld}
      title={
        catalogWorld === 'cine'
          ? pickLang(lang, { es: 'Cine', ca: 'Cinema', en: 'Cinema' })
          : catalogWorld === 'futbol'
          ? pickLang(lang, { es: 'Deportes', ca: 'Esports', en: 'Sports' })
          : catalogWorld === 'tv'
          ? pickLang(lang, {
              es: 'TV en Directo',
              ca: 'TV en Directe',
              en: 'Live TV',
            })
          : 'YouTube'
      }
      lang={lang}
      onBack={goBackWorld}
      onGoHome={goHome}
      onOpenVoiceAssistant={() => setShowVoiceAssistant(true)}
      quickActions={undefined}
      searchValue={worldSearchQuery}
      onSearchChange={setWorldSearchQuery}
      searchPlaceholder={
        catalogWorld === 'cine'
          ? pickLang(lang, {
              es: 'Buscar película, serie o enlace...',
              ca: 'Cercar pel·lícula, sèrie o enllaç...',
              en: 'Search movie, series or URL...',
            })
          : catalogWorld === 'futbol'
          ? pickLang(lang, {
              es: 'Buscar partido, equipo o canal...',
              ca: 'Cercar partit, equip o canal...',
              en: 'Search match, team or channel...',
            })
          : catalogWorld === 'tv'
          ? pickLang(lang, {
              es: 'Buscar canal o programa...',
              ca: 'Cercar canal o programa...',
              en: 'Search channel or show...',
            })
          : pickLang(lang, {
              es: 'Buscar en YouTube...',
              ca: 'Cercar a YouTube...',
              en: 'Search YouTube...',
            })
      }
    >
      <MediaCatalogHub
        worldMode={catalogWorld}
        sessionMode={sessionMode}
        roomId={roomId}
        externalSearchQuery={worldSearchQuery}
        onExternalSearchChange={setWorldSearchQuery}
        cineTab={cineTab}
        onCineTabChange={setCineTab}
        cineCastellano={cineCastellano}
        onCineCastellanoChange={setCineCastellano}
        futbolTab={activeWorld === 'rbtv' ? 'rbtv' : futbolTab}
        onFutbolTabChange={(nextTab) => {
          setFutbolTab(nextTab);
          if (activeWorld === 'rbtv' && nextTab !== 'rbtv') {
            enterWorld('futbol');
          }
        }}
        activeSection={roomState.catalogSection}
        onChangeSection={(sec) => {
          if (sec === 'tdt') enterWorld('tv');
          else if (sec === 'sports') enterWorld('futbol');
          else if (sec === 'youtube') enterWorld('youtube');
          else if (sec === 'games') enterWorld('juegos');
          else if (sec === 'direct') enterWorld('sala');
          else roomState.setCatalogSection(sec);
        }}
        lang={lang}
        userName={currentUser.name}
        activeVideoRawUrl={roomState.videoState.rawSourceUrl}
        activeMultiUrls={activeMultiUrls}
        activeMediaTitle={
          roomState.videoState.mode !== 'idle' ? roomState.videoState.title : ''
        }
        loadingItemId={playback.loadingItemId}
        roomQueue={roomState.roomQueue}
        watchHistory={watchHistory}
        watchlist={watchlist}
        favoriteChannels={favoriteChannels}
        onToggleCatalogFavorite={socialActions.handleToggleCatalogFavorite}
        onToggleChannelFavorite={socialActions.handleToggleChannelFavorite}
        onPlayFavoriteChannel={playback.handlePlayFavoriteChannel}
        onPlayMovie={playback.handlePlayMovie}
        onPlaySeriesEpisode={playback.handlePlaySeriesEpisode}
        onPlayCatalaEpisode={playback.handlePlayCatalaEpisode}
        onReplayHistoryItem={(item) => { openFichaForHistoryItem(item); }}
        onRemoveHistoryItem={socialActions.handleRemoveHistoryItem}
        onClearHistory={socialActions.handleClearAllHistory}
        onPlaySportsMatch={playback.handlePlaySportsMatch}
        onPlayTdtChannel={playback.handlePlayTdtChannel}
        onPlayYouTubeVideo={playback.handlePlayYouTubeVideo}
        onPlayCustomUrl={playback.handlePlayCustomUrl}
        onOpenCloudBrowser={lifecycle.handleOpenCloudBrowser}
        onAddToQueue={lifecycle.handleAddToQueue}
        onRemoveFromQueue={(id) => socketService.removeFromQueue(id)}
        onPlayQueueItem={playback.handlePlayQueueItem}
        onStartPollFromQueue={lifecycle.handleStartPollFromQueue}
        onPlaySecondaryChannel={playback.handlePlaySecondaryChannel}
        hasConnectedSmartTv={hasConnectedSmartTv}
        onCreateNewRoom={lifecycle.handleCreateFreshRoom}
        showWatchlistOnly={showWatchlistOnly}
        onWatchlistOnlyChange={setShowWatchlistOnly}
        currentUser={currentUser}
        participants={roomState.participants}
        onSearchWithAi={(query, mediaType = 'all') => {
          setShowCommandSearch(false);
          setAiSearchLaunch((prev) => ({
            query,
            mediaType,
            mode: 'request',
            seq: (prev?.seq || 0) + 1,
          }));
          setShowSurpriseModal(true);
        }}
        onOpenSurpriseMe={() => {
          setAiSearchLaunch((prev) => ({
            query: '',
            mediaType: 'all',
            mode: 'surprise',
            seq: (prev?.seq || 0) + 1,
          }));
          setShowSurpriseModal(true);
        }}
      />
    </WorldShell>
  );
};
