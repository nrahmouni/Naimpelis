import { openMovieFicha } from './utils/openFicha';
import React, { useCallback, useEffect, useState } from 'react';
import { MotionConfig } from 'motion/react';
import { pickLang } from './utils/i18n';
import { socketService } from './services/socket';
import { triggerHaptic } from './utils/haptics';
import { showAppShareToast } from './utils/shareDedicatedLink';
import { OfflineIndicator } from './components/PWAInstallPrompt';
import { PreviewAutoEscapeBanner } from './components/player/PreviewAutoEscapeBanner';
import { AppWorkspaceModalsBridge } from './components/AppWorkspaceModalsBridge';
import { AppStatusToasts } from './components/AppStatusToasts';
import { AppEarlyRouteBridge } from './components/AppEarlyRouteBridge';
import { AppWorldsContent } from './components/AppWorldsContent';
import { DesktopNavigationRail } from './components/DesktopNavigationRail';
import { PlayerStageContainer } from './components/PlayerStageContainer';
import { useAppController } from './hooks/useAppController';
import { lazyWithRetry } from './utils/lazyWithRetry';
import { LocalAuthModal } from './components/LocalAuthModal';
import { useMusicStore } from './store/useMusicStore';
import { useAppStore } from './store/useAppStore';
import {
  ClipboxBottomNav,
  ClipboxDrawer,
  ClipboxTopBar,
  resolveActiveClipboxTab,
  type ClipboxTabKey,
} from './components/AppClipboxNav';
import { SectionErrorBoundary } from './components/ui/SectionErrorBoundary';
import { SkipToContentLink } from './components/ui/A11yUtilities';
import { AppFooter } from './components/ui/AppFooter';
import { shouldShowAppFooter } from './hooks/appControllerHelpers';
import { AppPartySidebarBridge } from './components/party/AppPartySidebarBridge';
import { useAppBootWarmup } from './hooks/useAppBootWarmup';
import { runViewTransition } from './utils/viewTransition';
import { LiquidGlassDefs } from './components/visual/LiquidGlassDefs';
import { LongPressActionMenu } from './components/ui/LongPressActionMenu';
import { initMaterialGlassPhysics } from './utils/materialGlassPhysics';
import { initMotionFlowEngine } from './utils/motionFlowEngine';

// Temporarily disabled until the next Riffi development milestone.
const RIFFI_ENABLED = false;
const RiffiCompanion = lazyWithRetry(() => import('./components/riffi/RiffiCompanion').then(m=>({default:m.RiffiCompanion})));
const RiffiPlayground = lazyWithRetry(() => import('./components/riffi/RiffiPlayground').then(m=>({default:m.RiffiPlayground})));
const GlobalMusicLayer = lazyWithRetry(() =>
  import('./components/music/GlobalMusicLayer').then((m) => ({ default: m.GlobalMusicLayer }))
);
const CookieConsentBanner = lazyWithRetry(() =>
  import('./components/ui/CookieConsentBanner').then((m) => ({ default: m.CookieConsentBanner }))
);
const BetaFeatureIntroModal = lazyWithRetry(() =>
  import('./components/ui/BetaFeatureIntroModal').then((m) => ({
    default: m.BetaFeatureIntroModal,
  }))
);
const StadiumModeOverlay = lazyWithRetry(() =>
  import('./components/stadium/StadiumModeOverlay').then((m) => ({
    default: m.StadiumModeOverlay,
  }))
);

export function App() {
  const c = useAppController();
  const {
    lang, setLang, profile, savedFriends, onlineUsers, setFriendsModalOpen,
    setIncomingInvite, setFriendAddedNotice,
    inviteSentFeedback, friendNoticeTimerRef,
    effectiveView, isDesktopLayout, isFramedMobileOnPc, toggleViewMode,
    authUser, authLoading,
    isTvMode, isTvPairLobby, isAdsPageOpen,
    isAdminPage, isSamsungPage, isWebOsPage,
    isControllerPage, isCastPage, isMotionCamPage, isNotFoundPage,
    tvClaimStatus, setSmartTvModalOpen,
    quickPool, liveScores, reducedMotion, activeWorld,
    cineTab, setCineTab,
    showWatchlistOnly, setShowWatchlistOnly,
    isFloatingRoomOpen, setIsFloatingRoomOpen, showDesignSystem,
    setShowCommandSearch, typingUsers, unreadNotificationsCount,
    roomId, roomName, inRoom,
    setAvatarMenuOpen, setSettingsSheetOpen,
    isPlayerMinimized, setIsPlayerMinimized,
    setPinFullPlayerOnChat, isPlayerClosedLocally, setIsPlayerClosedLocally,
    isCinemaMode, setCinemaModePersist,
    catalogScrollRef, mainScrollRef,
    roomState, visualViewportHeight, isMobileKeyboardOpen,
    activeSportsMatch, activeMatchDetails, loadingActiveMatchDetails,
    showLiveMatchDock, setShowLiveMatchDock, refreshActiveMatchDetails,
    currentUser, canChangeMedia, canControlRoom, voiceChat,
    enterWorld, showHostLockNotice, isCurrentRoomPermanent, currentHostPin, roomHasPin,
    socialActions, isOnMobileSocialTab, effectiveVideoState,
    isPlayerActive, isDockedMini, miniDrag,
    handleToggleCinemaMode, playback, handleClaimTvCode, handleSendTvRemoteCommand,
    lifecycle, isScrollCompressed, showCinemaOverlay, hasConnectedSmartTv,
    isMobileChatWithKeyboard, isAutoImmersiveLandscape, hideBrowseBelowPlayer,
    isMoviePlaybackDockVisible, isChannelGuideDockVisible, lockMainWorkspaceScroll,
    sessionMode, hasEnteredApp, shareToast, deepLinkResolving,
    exitToastVisible, restorePlaybackOrigin,
  } = c;

  const [clipboxDrawerOpen, setClipboxDrawerOpen] = useState(false);
  const [headerScrolled, setHeaderScrolled] = useState(false);
  const [riffiOpen,setRiffiOpen] = useState(false);
  const [stadiumDismissedLocally, setStadiumDismissedLocally] = useState(false);
  const isPlayerFullscreenStage = useAppStore((s) => s.isPlayerFullscreenStage);
  const mobileSearchActive = useAppStore((s) => s.mobileSearchActive);
  const hasActiveMusicBar = useMusicStore((s) => Boolean(s.currentTrack || s.activeRadio));
  const showAppFooter = shouldShowAppFooter({
    activeWorld,
    isInActiveGame: roomState.isInActiveGame,
    isPlayerFullscreenStage,
    isPlayerActive,
    isDockedMini,
  });
  const canPlayRiffi = RIFFI_ENABLED && !isTvMode && !isPlayerActive && !isPlayerFullscreenStage && !roomState.isInActiveGame && !isAutoImmersiveLandscape;
  useEffect(()=>{if(!canPlayRiffi)setRiffiOpen(false);},[canPlayRiffi]);
  const openRiffi = useCallback(()=>setRiffiOpen(true),[]);
  const closeRiffi = useCallback(()=>setRiffiOpen(false),[]);

  const activeStadiumState = roomState.stadiumState;
  const isStadiumHost = currentUser.isHost || currentUser.id === roomState.hostId;
  useEffect(() => {
    if (!activeStadiumState?.enabled) {
      setStadiumDismissedLocally(false);
    }
  }, [activeStadiumState?.enabled]);

  const handleOpenStadiumMode = useCallback(() => {
    if (sessionMode === 'solo' || !inRoom) {
      showAppShareToast(
        pickLang(lang, {
          es: 'Crea o únete a una sala para activar el Modo Estadio 3D.',
          ca: 'Crea o uneix-te a una sala per activar el Mode Estadi 3D.',
          en: 'Create or join a room to enable 3D Stadium Mode.',
        })
      );
      return;
    }
    setStadiumDismissedLocally(false);
    if (!activeStadiumState?.enabled) {
      socketService.toggleStadiumMode(true, activeStadiumState?.lighting ?? 'night');
    }
  }, [sessionMode, inRoom, lang, activeStadiumState?.enabled, activeStadiumState?.lighting]);

  useAppBootWarmup(lang);

  useEffect(() => {
    const cleanupGlass = initMaterialGlassPhysics();
    const cleanupMotion = initMotionFlowEngine();
    return () => {
      cleanupGlass();
      cleanupMotion();
    };
  }, []);

  // Expose video playback state to CSS (tokens.css, cinema2026.css, materialGlassV3.css
  // and useWebGLGpuLifecycle all read it) instead of leaving the class unused.
  useEffect(() => {
    if (typeof document === 'undefined') return;
    const active = Boolean(isPlayerActive && !isDockedMini && !isPlayerClosedLocally);
    document.body.classList.toggle('rtv-video-playing', active);
    document.body.setAttribute('data-video-active', active ? 'true' : 'false');
    return () => {
      document.body.classList.remove('rtv-video-playing');
      document.body.removeAttribute('data-video-active');
    };
  }, [isPlayerActive, isDockedMini, isPlayerClosedLocally]);

  useEffect(() => {
    const onGlobalShortcut = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName?.toLowerCase();
      const isEditable =
        tag === 'input' ||
        tag === 'textarea' ||
        tag === 'select' ||
        Boolean(target?.isContentEditable);
      if (isEditable) return;

      if (e.key === '/' && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault();
        setShowCommandSearch(true);
      } else if ((e.key === 'k' || e.key === 'K') && (e.ctrlKey || e.metaKey)) {
        e.preventDefault();
        setShowCommandSearch(true);
      }
    };
    window.addEventListener('keydown', onGlobalShortcut);
    return () => window.removeEventListener('keydown', onGlobalShortcut);
  }, [setShowCommandSearch]);

  const activeClipboxTab = resolveActiveClipboxTab({
    activeWorld,
    cineTab,
    showWatchlistOnly,
  });

  const handleSelectClipboxTab = useCallback(
    (tab: ClipboxTabKey) => {
      runViewTransition(() => {
        if (tab === 'inicio') {
          setShowWatchlistOnly(false);
          enterWorld('entry');
        } else if (tab === 'tv') {
          setShowWatchlistOnly(false);
          enterWorld('tv');
        } else if (tab === 'peliculas') {
          setShowWatchlistOnly(false);
          useAppStore.getState().setCineProvider('all');
          setCineTab('movies');
          enterWorld('cine');
        } else if (tab === 'series') {
          setShowWatchlistOnly(false);
          useAppStore.getState().setCineProvider('all');
          setCineTab('series');
          enterWorld('cine');
        } else if (tab === 'futbol') {
          setShowWatchlistOnly(false);
          enterWorld('futbol');
        } else if (tab === 'trailers') {
          setShowWatchlistOnly(false);
          enterWorld('trailers');
        } else if (tab === 'music') {
          setShowWatchlistOnly(false);
          enterWorld('music');
        } else if (tab === 'juegos') {
          setShowWatchlistOnly(false);
          enterWorld('juegos');
        } else if (tab === 'cinestudio') {
          setShowWatchlistOnly(false);
          enterWorld('cinestudio');
        } else if (tab === 'reelsstudio' || tab === 'moneyprinter' || tab === 'cinetic' || tab === 'aichat' || tab === 'world2code') {
          setShowWatchlistOnly(false);
          enterWorld(tab);
        } else if (tab === 'servidores') {
          setShowWatchlistOnly(false);
          useAppStore.getState().setActiveServerId('all');
          useAppStore.getState().setServerTab('overview');
          enterWorld('server');
        } else if (tab === 'mi_lista') {
          setShowWatchlistOnly(false);
          enterWorld('mi_lista');
        } else if (tab === 'sala') {
          setShowWatchlistOnly(false);
          enterWorld('sala');
        }
      }, reducedMotion);
    },
    [enterWorld, setCineTab, setShowWatchlistOnly, reducedMotion]
  );

  const handleDismissLanguageNotice = useCallback(() => {
    playback.setLanguageNotice(null);
  }, [playback.setLanguageNotice]);

  const handleClearExtractionError = useCallback(() => {
    playback.setExtractionError(null);
  }, [playback.setExtractionError]);

  const handleAcceptGameInvite = useCallback(
    (invite: NonNullable<typeof roomState.incomingGameInvite>) => {
      socketService.respondToGameInvite(invite.gameType, 'accepted', invite.id);
      roomState.setIncomingGameInvite(null);
      setCinemaModePersist(false);
      roomState.setFloatingChatOpen(false);
      if (roomState.videoStateRef.current.mode !== 'idle') setIsPlayerMinimized(true);
      enterWorld('juegos');
      roomState.setForcedOpenGame({ gameType: invite.gameType, seq: Date.now() });
      roomState.setIsInActiveGame(true);
    },
    [
      roomState.setIncomingGameInvite,
      setCinemaModePersist,
      roomState.setFloatingChatOpen,
      roomState.videoStateRef,
      setIsPlayerMinimized,
      enterWorld,
      roomState.setForcedOpenGame,
      roomState.setIsInActiveGame,
    ]
  );

  const handleDismissGameInvite = useCallback(() => {
    const current = roomState.incomingGameInvite;
    if (current) {
      socketService.respondToGameInvite(current.gameType, 'declined', current.id);
    }
    roomState.setIncomingGameInvite(null);
  }, [roomState.incomingGameInvite, roomState.setIncomingGameInvite]);

  const handleDismissIncomingInvite = useCallback(() => {
    setIncomingInvite(null);
  }, [setIncomingInvite]);

  const handleDismissFriendNotice = useCallback(() => {
    if (friendNoticeTimerRef.current) clearTimeout(friendNoticeTimerRef.current);
    setFriendAddedNotice(null);
  }, [friendNoticeTimerRef, setFriendAddedNotice]);

  const isEarlyRoute =
    isNotFoundPage || isMotionCamPage || isCastPage || isControllerPage || isSamsungPage || isWebOsPage || isAdminPage || showDesignSystem || isAdsPageOpen || isTvPairLobby || (!inRoom && !hasEnteredApp) || isTvMode;

  const isStadiumOverlayOpen = Boolean(
    !isEarlyRoute &&
      !isTvMode &&
      inRoom &&
      activeStadiumState?.enabled &&
      !stadiumDismissedLocally
  );

  const handleOpenSala = useCallback(() => {
    setShowWatchlistOnly(false);
    enterWorld('sala');
  }, [setShowWatchlistOnly, enterWorld]);

  const handleOpenDrawer = useCallback(() => {
    setClipboxDrawerOpen(true);
  }, []);

  const handleCloseDrawer = useCallback(() => {
    setClipboxDrawerOpen(false);
  }, []);

  const handleOpenSearch = useCallback(() => {
    setShowCommandSearch(true);
  }, [setShowCommandSearch]);

  const handleOpenProfile = useCallback(() => {
    setAvatarMenuOpen(true);
  }, [setAvatarMenuOpen]);

  const handleOpenSettings = useCallback(() => {
    setSettingsSheetOpen(true);
  }, [setSettingsSheetOpen]);

  const handleLogoClick = useCallback(() => {
    if (activeWorld === 'entry') {
      catalogScrollRef.current?.scrollTo({ top: 0, behavior: reducedMotion ? 'auto' : 'smooth' });
      mainScrollRef.current?.scrollTo({ top: 0, behavior: reducedMotion ? 'auto' : 'smooth' });
    } else {
      setShowWatchlistOnly(false);
      enterWorld('entry');
    }
  }, [activeWorld, catalogScrollRef, mainScrollRef, setShowWatchlistOnly, enterWorld, reducedMotion]);

  const handleSelectDrawerWorld = useCallback(
    (w: Parameters<typeof enterWorld>[0]) => {
      setShowWatchlistOnly(false);
      enterWorld(w);
    },
    [setShowWatchlistOnly, enterWorld]
  );

  const handleOpenMusicWorldFromBar = useCallback(() => {
    if (!inRoom && !hasEnteredApp) {
      lifecycle.handleEnterSolo(profile);
    }
    enterWorld('music');
  }, [inRoom, hasEnteredApp, lifecycle, profile, enterWorld]);

  const renderEarlyRoute = () => <AppEarlyRouteBridge controller={c} />;

  const renderPartySidebar = useCallback(
    () => <AppPartySidebarBridge controller={c} onOpenStadiumMode={handleOpenStadiumMode} />,
    [c, handleOpenStadiumMode]
  );

  return (
    <MotionConfig reducedMotion={reducedMotion ? 'always' : 'user'}>
      <LiquidGlassDefs />
      <LongPressActionMenu />
      {isEarlyRoute ? (
        renderEarlyRoute()
      ) : (
      <div
        style={
          !isDesktopLayout && visualViewportHeight && !isPlayerFullscreenStage
            ? { height: `${visualViewportHeight}px` }
            : undefined
        }
        data-cinema-immersive={showCinemaOverlay ? 'true' : undefined}
        data-reels-immersive={activeWorld === 'trailers' && !isPlayerActive && !hasActiveMusicBar ? 'true' : undefined}
        data-desktop-rail={isDesktopLayout && !isFramedMobileOnPc && !isTvMode && !isPlayerFullscreenStage && !isAutoImmersiveLandscape && !roomState.isInActiveGame ? 'true' : undefined}
        className={`rtv-app-shell h-[100dvh] w-full max-w-[100vw] bg-[var(--bg-obsidian)] text-[var(--text-primary)] ${
          isPlayerFullscreenStage ? 'overflow-visible' : 'overflow-hidden'
        }`}
      >
        <div
          className={`rtv-app-main h-full w-full flex flex-col ${
            isPlayerFullscreenStage ? 'overflow-visible' : 'overflow-hidden pt-safe'
          } ${
            isFramedMobileOnPc && !isPlayerFullscreenStage
              ? 'max-w-[27rem] mx-auto bg-[var(--bg-obsidian)] border-x border-white/[0.08] shadow-[0_0_120px_rgba(0,0,0,0.96)]'
              : 'bg-[var(--bg-obsidian)]'
          }`}
        >
          <SkipToContentLink lang={lang} />
          <PreviewAutoEscapeBanner variant="bar" />
          <OfflineIndicator lang={lang} />

          {showCinemaOverlay && (
            <div
              aria-hidden="true"
              className="fixed inset-0 bg-black/80 z-40 pointer-events-none transition-opacity duration-300"
            />
          )}

          {!isMobileChatWithKeyboard && !isAutoImmersiveLandscape && !isPlayerFullscreenStage && (
            <SectionErrorBoundary compact sectionName="Navegación" lang={lang} resetKey={activeWorld}>
              <ClipboxTopBar
                lang={lang}
                activeWorld={activeWorld}
                activeTab={activeClipboxTab}
                profileName={profile.name}
                profileColor={profile.color}
                photoURL={authUser?.photoURL}
                unreadNotificationsCount={unreadNotificationsCount}
                sessionMode={sessionMode}
                participantsCount={roomState.participants.length}
                onSelectTab={handleSelectClipboxTab}
                onOpenSala={handleOpenSala}
                onOpenDrawer={handleOpenDrawer}
                drawerOpen={clipboxDrawerOpen}
                onBackStep={c.triggerBackStep}
                onLogoClick={handleLogoClick}
                onOpenSearch={handleOpenSearch}
                onOpenProfile={handleOpenProfile}
                hiddenOnMobile={mobileSearchActive}
                isScrolled={headerScrolled}
                onOpenRiffi={canPlayRiffi?openRiffi:undefined}
              />
            </SectionErrorBoundary>
          )}

          <div
            className={`rtv-workspace-layout flex-1 min-h-0 min-w-0 flex flex-col ${
              isPlayerFullscreenStage ? 'overflow-visible' : 'overflow-hidden'
            }`}
          >
            {isDesktopLayout && !isFramedMobileOnPc && !isTvMode && !isPlayerFullscreenStage && !isAutoImmersiveLandscape && !roomState.isInActiveGame && (
              <DesktopNavigationRail
                lang={lang}
                activeTab={activeClipboxTab}
                onSelectTab={handleSelectClipboxTab}
                onSearch={handleOpenSearch}
                onParty={handleOpenSala}
                onOpenSettings={handleOpenSettings}
                onOpenProfile={handleOpenProfile}
              />
            )}
            <div
              ref={mainScrollRef}
              data-workspace-scroll=""
              onScroll={(e) => {
                miniDrag.handleCatalogOrWorkspaceScroll(e);
                const top = e.currentTarget.scrollTop;
                const nextScrolled = top > 16;
                setHeaderScrolled((prev) => (prev === nextScrolled ? prev : nextScrolled));
                if (typeof document !== 'undefined') {
                  const fade = Math.max(0, Math.min(1, 1 - top / 360));
                  document.documentElement.style.setProperty('--ambient-scroll-opacity', fade.toFixed(3));
                }
              }}
              className={
                isPlayerFullscreenStage
                  ? 'flex-1 min-h-0 min-w-0 flex flex-col overflow-visible'
                  : activeWorld === 'trailers' && !isPlayerActive && !hasActiveMusicBar
                  ? 'flex-1 min-h-0 min-w-0 flex flex-col overflow-hidden rtv-reels-scroll-root'
                  : lockMainWorkspaceScroll
                  ? 'flex-1 min-h-0 min-w-0 flex flex-col overflow-hidden'
                  : 'flex-1 min-h-0 min-w-0 flex flex-col overflow-y-auto overflow-x-clip touch-pan-y smooth-scroll-area'
              }
            >
              <SectionErrorBoundary
                sectionName="Reproductor"
                lang={lang}
                resetKey={effectiveVideoState.rawSourceUrl || effectiveVideoState.mode}
              >
              <PlayerStageContainer
                lang={lang}
                userName={currentUser.name}
                currentUserId={currentUser.id}
                roomId={roomId}
                roomDisplayName={roomName || `Sala ${roomId.toUpperCase()}`}
                sessionMode={sessionMode}
                onUpgradeSoloToParty={() =>
                  void lifecycle.upgradeSoloToPartyRoom({ keepDedicatedUrl: true })
                }
                effectiveVideoState={effectiveVideoState}
                isPlayerActive={isPlayerActive}
                isDockedMini={isDockedMini}
                isDesktopLayout={isDesktopLayout}
                isScrollCompressed={isScrollCompressed}
                showCinemaOverlay={showCinemaOverlay}
                isAutoImmersiveLandscape={isAutoImmersiveLandscape}
                isMobileKeyboardOpen={isMobileKeyboardOpen}
                activeWorld={activeWorld}
                miniCornerPositionClasses={miniDrag.miniCornerPositionClasses}
                miniDragOffset={miniDrag.miniDragOffset}
                handleMiniPointerDown={miniDrag.handleMiniPointerDown}
                handleMiniPointerMove={miniDrag.handleMiniPointerMove}
                handleMiniPointerUp={miniDrag.handleMiniPointerUp}
                isExtracting={roomState.isExtracting}
                extractionLabel={playback.extractionLabel}
                extractionError={playback.extractionError}
                languageNotice={playback.languageNotice}
                onDismissLanguageNotice={handleDismissLanguageNotice}
                cloudFrame={roomState.cloudFrame}
                cloudState={roomState.cloudState}
                floatingReactions={roomState.floatingReactions}
                isCinemaMode={isCinemaMode}
                onToggleCinemaMode={handleToggleCinemaMode}
                secondaryStream={roomState.secondaryStream}
                secondaryStreams={roomState.secondaryStreams}
                activeAudioSlot={roomState.activeAudioSlot}
                onSetMultiAudioSlot={playback.handleSetMultiAudioSlot}
                onSwapSecondaryStream={playback.handleSwapSecondaryStream}
                onToggleSecondaryLayout={playback.handleToggleSecondaryLayout}
                onRetrySecondarySlot={playback.handleRetrySecondarySlot}
                onCloseSecondaryStream={playback.handleCloseSecondaryStream}
                onCloseAllSecondaryStreams={playback.handleCloseAllSecondaryStreams}
                onAddSecondaryStream={playback.handlePlaySecondaryChannel}
                canControlRoom={canControlRoom}
                hasConnectedSmartTv={hasConnectedSmartTv}
                participants={roomState.participants}
                savedFriends={savedFriends}
                onlineUsers={onlineUsers}
                messages={roomState.messages}
                floatingChatOpen={isFloatingRoomOpen}
                unreadChatCount={roomState.unreadChatCount}
                voiceChat={voiceChat}
                lockNoticeToast={roomState.lockNoticeToast}
                queueAddedNotice={roomState.queueAddedNotice}
                roomQueueLength={roomState.roomQueue.length}
                isPlayerClosedLocally={isPlayerClosedLocally}
                isPlayerMinimized={isPlayerMinimized}
                activeSportsMatch={activeSportsMatch}
                showLiveMatchDock={showLiveMatchDock}
                activeMatchDetails={activeMatchDetails}
                loadingActiveMatchDetails={loadingActiveMatchDetails}
                loadingItemId={playback.loadingItemId}
                activeMovieContext={roomState.activeMovieContext}
                isMoviePlaybackDockVisible={isMoviePlaybackDockVisible}
                isChannelGuideDockVisible={isChannelGuideDockVisible}
                tdtChannels={quickPool.tdt}
                onExpandCompressed={() => {
                  miniDrag.setIsAutoMiniByScroll(false);
                  mainScrollRef.current?.scrollTo({ top: 0, behavior: reducedMotion ? 'auto' : 'smooth' });
                  catalogScrollRef.current?.scrollTo({ top: 0, behavior: reducedMotion ? 'auto' : 'smooth' });
                }}
                onToggleMinimize={() => {
                  if (isDockedMini) {
                    setIsPlayerMinimized(false);
                    miniDrag.setIsAutoMiniByScroll(false);
                    if (isOnMobileSocialTab) setPinFullPlayerOnChat(true);
                    else {
                      mainScrollRef.current?.scrollTo({ top: 0, behavior: reducedMotion ? 'auto' : 'smooth' });
                      catalogScrollRef.current?.scrollTo({ top: 0, behavior: reducedMotion ? 'auto' : 'smooth' });
                    }
                  } else {
                    setCinemaModePersist(false);
                    if (isOnMobileSocialTab) setPinFullPlayerOnChat(false);
                    else setIsPlayerMinimized(true);
                    restorePlaybackOrigin({ reason: 'minimize' });
                  }
                }}
                onClosePlayer={playback.handleClosePlayer}
                onCancelExtraction={playback.handleCancelMediaExtraction}
                onOpenSmartTvModal={() => setSmartTvModalOpen(true)}
                onSendTvRemoteCommand={handleSendTvRemoteCommand}
                onOpenFriendsModal={() => setFriendsModalOpen(true)}
                onSendDirectRoomInvite={socialActions.handleSendDirectRoomInvite}
                onSendMessage={(txt) => socketService.sendChatMessage(currentUser, txt)}
                onSendReaction={(em) => socketService.sendReaction(currentUser, em)}
                onOpenInCloudBrowser={(targetUrl) => {
                  if (sessionMode === 'solo') {
                    showAppShareToast(
                      pickLang(lang, {
                        es: 'Activa «Ver con amigos» para usar Cloud HD',
                        ca: 'Activa «Veure amb amics» per usar Cloud HD',
                        en: 'Switch to "Watch with friends" to use Cloud HD',
                      })
                    );
                    return;
                  }
                  if (!canChangeMedia) {
                    showHostLockNotice(
                      roomState.participants.find((p) => p.id === roomState.hostId)?.name
                    );
                    return;
                  }
                  socketService.startCloudBrowser(targetUrl, profile.name);
                }}
                onToggleFloatingChat={() => {
                  const next = !isFloatingRoomOpen;
                  setIsFloatingRoomOpen(next);
                  if (next) roomState.setUnreadChatCount(0);
                }}
                onOpenCatalogSection={(sec) => {
                  roomState.setCatalogSection(sec);
                  if (sec === 'tdt') enterWorld('tv');
                  else if (sec === 'sports') enterWorld('futbol');
                  else if (sec === 'youtube') enterWorld('youtube');
                  else if (sec === 'games') enterWorld('juegos');
                  else enterWorld('cine');
                }}
                onSyncAction={playback.handleSyncPlayerAction}
                onSelectTrack={(idx, seekSec) => {
                  void playback.handleSelectTrack(idx, seekSec || 0);
                }}
                onAutoSwitchBackupTrack={(reason, atSec) =>
                  playback.handleAutoSwitchBackupTrack(reason, atSec)
                }
                onPromoteCloudStreamToNative={playback.handlePromoteCloudStreamToNative}
                onPrevEpisode={playback.handlePrevEpisode}
                onNextEpisode={playback.handleNextEpisode}
                onProgressUpdate={playback.handlePlayerProgressUpdate}
                onOpenRoomQueueView={lifecycle.handleOpenRoomQueueView}
                onRefreshMatchDetails={refreshActiveMatchDetails}
                onCloseMatchDock={() => setShowLiveMatchDock(false)}
                onShowMatchDock={() => setShowLiveMatchDock(true)}
                onSelectEpisode={(series, episode, pLang) => {
                  void playback.handlePlaySeriesEpisode(series, episode, pLang || 'ES');
                }}
                onSelectProviderEpisode={(ep, info) => {
                  const seasonEpisodes = info.episodesBySeason[String(ep.season)] || [];
                  const currentMeta = effectiveVideoState.seriesMeta;
                  void playback.handlePlayCustomUrl(ep.playbackUrl, {
                    title: info.title || info.name || currentMeta?.seriesTitle || 'Serie',
                    subtitle: `T${ep.season}·E${ep.episodeNum} · ${ep.title}`,
                    poster: ep.poster || info.poster || currentMeta?.poster || undefined,
                    mediaType: 'tv',
                    tmdbId: currentMeta?.tmdbId || undefined,
                    season: ep.season,
                    episode: ep.episodeNum,
                    episodeTitle: ep.title,
                    year: currentMeta?.providerYear,
                    preferLang: 'ES',
                    sourceLabel: info.providerName || currentMeta?.providerName,
                    providerId: info.providerId,
                    providerSeriesId: info.seriesId,
                    totalSeasons: info.seasons.length || undefined,
                    totalEpisodesInSeason: seasonEpisodes.length || undefined,
                  });
                }}
                onSelectMovie={(movieItem, pLang) => {
                  const normalizedLang: 'ES' | 'LAT' | 'VOSE' | 'EN' =
                    pLang === 'LAT' || pLang === 'VOSE' || pLang === 'EN' ? pLang : 'ES';
                  void playback.handlePlayMovie(movieItem, normalizedLang);
                }}
                onSelectChannel={(ch, progHint) => {
                  void playback.handlePlayTdtChannel(ch, 0, progHint);
                }}
                onReopenPlayer={() => {
                  setIsPlayerClosedLocally(false);
                  setIsPlayerMinimized(false);
                }}
                onStopRoomPlayback={playback.handleStopRoomPlaybackForEveryone}
                onClearExtractionError={handleClearExtractionError}
              />
              </SectionErrorBoundary>

              {hideBrowseBelowPlayer ? null : (
                <div
                  className={
                    [
                      'flex flex-col flex-1 min-h-full min-w-0',
                      activeWorld === 'trailers' && !isPlayerActive && !hasActiveMusicBar
                        ? 'rtv-trailer-workspace rtv-reels-workspace'
                        : '',
                      hasActiveMusicBar && activeWorld !== 'music' ? 'pb-32 md:pb-24' : '',
                      !isMobileChatWithKeyboard &&
                        !isAutoImmersiveLandscape &&
                        !isPlayerFullscreenStage &&
                        !roomState.isInActiveGame &&
                        !(isPlayerActive && !isDockedMini) &&
                        !showAppFooter
                          ? 'rtv-nav-content-padding md:pb-6'
                          : '',
                    ]
                      .filter(Boolean)
                      .join(' ')
                  }
                >
                  <SectionErrorBoundary sectionName="Catálogo" lang={lang} resetKey={activeWorld}>
                    <div className="flex-1 min-w-0">
                      <AppWorldsContent controller={c} renderPartySidebar={renderPartySidebar} />
                    </div>
                  </SectionErrorBoundary>
                  {showAppFooter ? <AppFooter lang={lang} /> : null}
                </div>
              )}
            </div>
          </div>

          <AppWorkspaceModalsBridge
            controller={c}
            renderPartySidebar={renderPartySidebar}
            onAcceptGameInvite={handleAcceptGameInvite}
            onDismissGameInvite={handleDismissGameInvite}
            onDismissIncomingInvite={handleDismissIncomingInvite}
            onDismissFriendNotice={handleDismissFriendNotice}
          />

          <ClipboxDrawer
            open={clipboxDrawerOpen}
            lang={lang}
            activeTab={activeClipboxTab}
            activeWorld={activeWorld}
            futbolTab={c.futbolTab}
            onClose={handleCloseDrawer}
            onSelectMainTab={handleSelectClipboxTab}
            onSelectWorld={handleSelectDrawerWorld}
            onChangeLang={setLang}
            onOpenSettings={handleOpenSettings}
          />

          {!isMobileChatWithKeyboard &&
            !isMobileKeyboardOpen &&
            !mobileSearchActive &&
            !isAutoImmersiveLandscape &&
            !isPlayerFullscreenStage &&
            !roomState.isInActiveGame &&
            !(isPlayerActive && !isDockedMini) && (
              <ClipboxBottomNav
                lang={lang}
                activeTab={activeClipboxTab}
                onSelectTab={handleSelectClipboxTab}
                onOpenSettings={handleOpenSettings}
                onOpenRiffi={canPlayRiffi?openRiffi:undefined}
              />
            )}

          {canPlayRiffi && !riffiOpen && !mobileSearchActive && !clipboxDrawerOpen && (
            <SectionErrorBoundary sectionName="Riffi" lang={lang} fallback={null}>
              <React.Suspense fallback={null}>
                <RiffiCompanion lang={lang} movies={quickPool.movies} matches={liveScores} world={activeWorld}
                  onGame={openRiffi} onSports={()=>enterWorld('futbol')}
                  signedIn={Boolean(authUser)} onSignOut={socialActions.handleGoogleSignOut} keyboardOpen={isMobileKeyboardOpen}
                  onMovie={movie=>{openMovieFicha(movie);}}/>
              </React.Suspense>
            </SectionErrorBoundary>
          )}
          {riffiOpen && canPlayRiffi && (
            <SectionErrorBoundary sectionName="Riffi" lang={lang}>
              <React.Suspense fallback={<div className="fixed inset-0 z-[180] bg-black/80 flex flex-col items-center justify-center gap-4 text-white"><span role="status">Riffi…</span><button type="button" className="px-5 py-3 rounded-xl bg-white/10" onClick={closeRiffi}>{pickLang(lang,{es:'Cerrar',ca:'Tancar',en:'Close'})}</button></div>}>
                <RiffiPlayground lang={lang} onClose={closeRiffi}/>
              </React.Suspense>
            </SectionErrorBoundary>
          )}
          {isStadiumOverlayOpen && activeStadiumState && (
            <SectionErrorBoundary sectionName="Estadio 3D" lang={lang}>
              <React.Suspense
                fallback={
                  <div className="fixed inset-0 z-[140] bg-[#05080f] flex items-center justify-center text-white text-sm">
                    <span role="status">
                      {pickLang(lang, {
                        es: 'Cargando Estadio 3D…',
                        ca: 'Carregant Estadi 3D…',
                        en: 'Loading 3D Stadium…',
                      })}
                    </span>
                  </div>
                }
              >
                <StadiumModeOverlay
                  roomName={roomName || `Sala ${roomId.toUpperCase()}`}
                  currentUser={currentUser}
                  isHost={isStadiumHost}
                  participants={roomState.participants}
                  messages={roomState.messages}
                  videoState={effectiveVideoState}
                  stadiumState={activeStadiumState}
                  lastReaction={roomState.lastStadiumReaction}
                  stadiumNotice={roomState.stadiumNotice}
                  peerHeadLooksRef={roomState.peerHeadLooksRef}
                  voiceChat={voiceChat}
                  onSendMessage={(txt) => socketService.sendChatMessage(currentUser, txt)}
                  onExitLocal={() => setStadiumDismissedLocally(true)}
                />
              </React.Suspense>
            </SectionErrorBoundary>
          )}
          <AppStatusToasts
            lang={lang}
            deepLinkResolving={deepLinkResolving}
            exitToastVisible={exitToastVisible}
            shareToast={shareToast}
          />
          <React.Suspense fallback={null}>
            {!isTvMode && !isPlayerFullscreenStage && <CookieConsentBanner lang={lang} />}
            <BetaFeatureIntroModal lang={lang} />
          </React.Suspense>
        </div>
      </div>
      )}
      {!isTvMode && (activeWorld === 'music' || hasActiveMusicBar) && (
        <React.Suspense fallback={null}>
          <GlobalMusicLayer
            isFullscreenVideoActive={
              !isEarlyRoute && isPlayerActive && !isDockedMini && !isPlayerClosedLocally
            }
            onOpenMusicWorld={handleOpenMusicWorldFromBar}
          />
        </React.Suspense>
      )}
      <LocalAuthModal />
    </MotionConfig>
  );
}

export default App;
