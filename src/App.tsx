import React, { useCallback, useState } from 'react';
import { MotionConfig } from 'motion/react';
import { socketService } from './services/socket';
import { useAppController } from './hooks/useAppController';
import { AppErrorBoundary } from './components/AppErrorBoundary';
import { AppStatusToasts } from './components/AppStatusToasts';
import { AppEarlyRouteBridge } from './components/AppEarlyRouteBridge';
import { AppWorldsContent } from './components/AppWorldsContent';
import { AppWorkspaceModalsBridge } from './components/AppWorkspaceModalsBridge';
import {
  ClipboxBottomNav,
  ClipboxDrawer,
  ClipboxTopBar,
  resolveActiveClipboxTab,
  type ClipboxTabKey,
} from './components/AppClipboxNav';
import { PlayerStageContainer } from './components/PlayerStageContainer';
import { PartySidebar } from './components/PartySidebar';
import { OfflineIndicator } from './components/PWAInstallPrompt';
import { PreviewAutoEscapeBanner } from './components/player/PreviewAutoEscapeBanner';
import type { RoomGameInvite } from './shared/protocol';
import { useSmartTvSpatialNav } from './hooks/useSmartTvSpatialNav';

export default function App() {
  const c = useAppController();
  const [drawerOpen, setDrawerOpen] = useState(false);
  useSmartTvSpatialNav({ isTvMode: c.isTvMode });

  const shouldRenderEarlyRoute = Boolean(
    c.isCastPage ||
      c.isControllerPage ||
      c.isSamsungPage ||
      c.isWebOsPage ||
      c.isAdminPage ||
      c.isStudioPage ||
      c.isReactLabPage ||
      c.showDesignSystem ||
      c.isAdsPageOpen ||
      c.isTvPairLobby ||
      (!c.inRoom && !c.hasEnteredApp) ||
      c.isTvMode
  );

  const activeClipboxTab = resolveActiveClipboxTab({
    activeWorld: c.activeWorld,
    cineTab: c.cineTab,
    showWatchlistOnly: c.showWatchlistOnly,
  });

  const handleSelectClipboxTab = useCallback(
    (tab: ClipboxTabKey) => {
      if (tab === 'inicio') {
        c.goHome();
      } else if (tab === 'tv') {
        c.enterWorld('tv');
      } else if (tab === 'peliculas') {
        c.setShowWatchlistOnly(false);
        c.setCineTab('movies');
        c.enterWorld('cine');
      } else if (tab === 'series') {
        c.setShowWatchlistOnly(false);
        c.setCineTab('series');
        c.enterWorld('cine');
      } else if (tab === 'futbol') {
        c.enterWorld('futbol');
      } else if (tab === 'music') {
        c.enterWorld('music');
      } else if (tab === 'servidores') {
        c.enterWorld('server');
      } else if (tab === 'mi_lista') {
        c.setShowWatchlistOnly(true);
        c.enterWorld('cine', { keepWatchlist: true });
      }
    },
    [c]
  );

  const handleOpenReactLab = useCallback(() => {
    c.setIsReactLabPage(true);
    if (typeof window !== 'undefined') {
      window.history.pushState({}, '', '/react');
    }
  }, [c]);

  const handleOpenCreatorStudio = useCallback(() => {
    c.setIsStudioPage(true);
    if (typeof window !== 'undefined') {
      window.history.pushState({}, '', '/studio');
    }
  }, [c]);

  const renderPartySidebar = useCallback(
    () => (
      <PartySidebar
        roomId={c.roomId}
        currentUser={c.currentUser}
        hostId={c.roomState.hostId}
        participants={c.roomState.participants}
        messages={c.roomState.messages}
        lang={c.lang}
        effectiveView={c.effectiveView}
        onToggleViewMode={c.toggleViewMode}
        authUser={c.authUser}
        authLoading={c.authLoading}
        onSignIn={c.socialActions.handleGoogleSignIn}
        onSignOut={c.socialActions.handleGoogleSignOut}
        hostOnlyControl={c.roomState.hostOnlyControl}
        onToggleHostLock={(nextLocked) => socketService.setHostLock(nextLocked)}
        roomName={c.roomName}
        onRenameRoom={c.socialActions.handleRenameRoom}
        hasPin={c.roomHasPin}
        currentHostPin={c.currentHostPin}
        onSetRoomPin={c.socialActions.handleSetRoomPin}
        isCurrentRoomPermanent={c.isCurrentRoomPermanent}
        onTogglePermanentRoom={c.socialActions.handleTogglePermanentRoom}
        onClaimTvCode={c.handleClaimTvCode}
        tvClaimStatus={c.tvClaimStatus}
        isRoomPlaying={c.effectiveVideoState.isPlaying}
        onRemoteTogglePlay={c.lifecycle.handleRemoteTogglePlay}
        onRemoteSeekDelta={c.lifecycle.handleRemoteSeekDelta}
        onSendTvRemoteCommand={c.handleSendTvRemoteCommand}
        onSwitchThisDeviceToTvLobby={c.lifecycle.handleSwitchThisDeviceToTvLobby}
        activePoll={c.roomState.activePoll}
        roomQueue={c.roomState.roomQueue}
        onPlayQueueItem={c.playback.handlePlayQueueItem}
        onRemoveFromQueue={(id) => socketService.removeFromQueue(id)}
        onPromoteQueueItem={(id) => socketService.promoteQueueItem(id)}
        onReorderQueueItem={(id, dir) => socketService.reorderQueueItem(id, dir)}
        onRestoreQueueItem={c.lifecycle.handleAddToQueue}
        onVoteQueueItem={(id) => socketService.voteQueueItem(id, c.currentUser.id)}
        onSetParticipantRole={(uid, role) => socketService.setParticipantRole(uid, role)}
        pinnedMessage={c.roomState.pinnedMessage}
        onPinMessage={(msgId) => socketService.pinChatMessage(msgId)}
        onUnpinMessage={() => socketService.unpinChatMessage()}
        typingUsers={c.typingUsers}
        onTypingChange={(isTyping) => socketService.sendTypingState(c.currentUser, isTyping)}
        activeMediaTitle={c.effectiveVideoState.title}
        activeMediaPoster={c.effectiveVideoState.poster}
        activeMediaIsLive={c.effectiveVideoState.isLive}
        currentVideoTimeSec={c.effectiveVideoState.currentTime}
        onSeekToTimestamp={(seconds) =>
          c.playback.handleSyncPlayerAction('seek', { currentTime: seconds })
        }
        onPlayCustomUrl={c.playback.handlePlayCustomUrl}
        onOpenCloudBrowser={c.lifecycle.handleOpenCloudBrowser}
        onStartPollFromQueue={c.lifecycle.handleStartPollFromQueue}
        onVotePoll={(pollId, optionId) => socketService.votePoll(pollId, optionId)}
        onClosePoll={(pollId) => socketService.closePoll(pollId)}
        openQueueTrigger={c.roomState.openQueueTrigger}
        isKeyboardOpen={c.isMobileKeyboardOpen}
        onOpenFloatingChatOnVideo={() => {
          c.setIsFloatingRoomOpen(false);
          c.roomState.setFloatingChatOpen(true);
        }}
        onBrowseCatalog={() => {
          c.setIsFloatingRoomOpen(false);
          c.enterWorld('entry');
        }}
        showMenusButton
        onShowMenus={() => setDrawerOpen(true)}
        savedFriends={c.savedFriends}
        onlineUsers={c.onlineUsers}
        onOpenFriendsModal={() => c.setFriendsModalOpen(true)}
        onAddFriend={c.socialActions.handleAddFriend}
        onSendDirectRoomInvite={c.socialActions.handleSendDirectRoomInvite}
        inviteSentFeedback={c.inviteSentFeedback}
        onSendMessage={(txt) => socketService.sendChatMessage(c.currentUser, txt)}
        onSendReaction={(emoji) => socketService.sendReaction(c.currentUser, emoji)}
        onTransferHost={(newHostId) => socketService.transferHost(newHostId)}
        onUpdateProfile={c.socialActions.handleUpdateProfile}
        onCreateNewRoom={c.lifecycle.handleCreateFreshRoom}
        onSwitchRoom={c.lifecycle.handleSwitchActiveRoom}
        onLeaveRoom={c.lifecycle.handleLeaveRoom}
        voiceChat={c.voiceChat}
        worldSalaMode={c.activeWorld === 'sala'}
      />
    ),
    [c]
  );

  const handleAcceptGameInvite = useCallback(
    (invite: RoomGameInvite) => {
      c.roomState.setIncomingGameInvite(null);
      c.roomState.setForcedOpenGame({ gameType: invite.gameType, seq: Date.now() });
      c.roomState.setIsInActiveGame(true);
      c.enterWorld('juegos', { withPortal: true });
    },
    [c]
  );

  const handleDismissGameInvite = useCallback(() => {
    c.roomState.setIncomingGameInvite(null);
  }, [c.roomState]);

  const handleDismissIncomingInvite = useCallback(() => {
    c.setIncomingInvite(null);
  }, [c]);

  const handleDismissFriendNotice = useCallback(() => {
    if (c.friendNoticeTimerRef.current) clearTimeout(c.friendNoticeTimerRef.current);
    c.setFriendAddedNotice(null);
  }, [c]);

  const resetKey = `${c.activeWorld}:${c.isReactLabPage}:${c.isStudioPage}:${c.isAdminPage}:${c.roomId}`;

  if (shouldRenderEarlyRoute) {
    return (
      <AppErrorBoundary resetKey={resetKey}>
        <AppStatusToasts
          lang={c.lang}
          deepLinkResolving={c.deepLinkResolving}
          exitToastVisible={c.exitToastVisible}
          shareToast={c.shareToast}
        />
        <AppEarlyRouteBridge controller={c} />
      </AppErrorBoundary>
    );
  }

  return (
    <AppErrorBoundary resetKey={resetKey}>
      <MotionConfig reducedMotion={c.reducedMotion ? 'always' : 'user'}>
        <div
          className={
            c.isFramedMobileOnPc
              ? 'min-h-[100dvh] w-full bg-[#040407] flex items-center justify-center p-4 overflow-hidden'
              : 'w-full h-[100dvh] bg-[var(--bg-obsidian)] text-[var(--text-primary)] overflow-hidden'
          }
        >
          <div
            style={
              !c.isDesktopLayout && c.visualViewportHeight > 0
                ? { height: `${c.visualViewportHeight}px` }
                : undefined
            }
            className={
              c.isFramedMobileOnPc
                ? 'relative w-[430px] max-w-full h-[min(90dvh,900px)] rounded-[28px] border border-white/[0.12] shadow-[0_28px_90px_rgba(0,0,0,0.9)] bg-[var(--bg-obsidian)] text-[var(--text-primary)] flex flex-col overflow-hidden'
                : 'relative w-full h-full flex flex-col overflow-hidden'
            }
          >
            <PreviewAutoEscapeBanner variant="floating" />
            <OfflineIndicator lang={c.lang} />
            <AppStatusToasts
              lang={c.lang}
              deepLinkResolving={c.deepLinkResolving}
              exitToastVisible={c.exitToastVisible}
              shareToast={c.shareToast}
            />

            {!c.isAutoImmersiveLandscape && !c.showCinemaOverlay && (
              <ClipboxTopBar
                lang={c.lang}
                activeWorld={c.activeWorld}
                activeTab={activeClipboxTab}
                profileName={c.profile.name}
                profileColor={c.profile.color}
                photoURL={c.authUser?.photoURL}
                unreadNotificationsCount={c.unreadNotificationsCount}
                sessionMode={c.sessionMode}
                participantsCount={c.roomState.participants.length}
                onSelectTab={handleSelectClipboxTab}
                onOpenSala={() => c.enterWorld('sala')}
                onOpenDrawer={() => setDrawerOpen(true)}
                onBackStep={c.goBackWorld}
                onLogoClick={c.goHome}
                onOpenSearch={() => c.setShowCommandSearch(true)}
                onOpenProfile={() => c.setAvatarMenuOpen(true)}
                onOpenReactLab={handleOpenReactLab}
              />
            )}

            <ClipboxDrawer
              open={drawerOpen}
              lang={c.lang}
              activeTab={activeClipboxTab}
              activeWorld={c.activeWorld}
              onClose={() => setDrawerOpen(false)}
              onSelectMainTab={handleSelectClipboxTab}
              onSelectWorld={(world) => c.enterWorld(world, { withPortal: true })}
              onChangeLang={c.setLang}
              onOpenSettings={() => c.setSettingsSheetOpen(true)}
              onOpenCreatorStudio={handleOpenCreatorStudio}
              onOpenReactLab={handleOpenReactLab}
            />

            <main
              ref={c.mainScrollRef}
              id="main-content"
              className={`flex-1 min-h-0 flex flex-col ${
                c.lockMainWorkspaceScroll
                  ? 'overflow-hidden'
                  : 'overflow-y-auto overflow-x-clip custom-scrollbar smooth-scroll-area'
              } ${
                !c.isDesktopLayout && !c.isAutoImmersiveLandscape && !c.showCinemaOverlay
                  ? 'pb-16'
                  : ''
              }`}
            >
              <PlayerStageContainer
                lang={c.lang}
                userName={c.currentUser.name}
                currentUserId={c.currentUser.id}
                roomId={c.roomId}
                roomDisplayName={c.roomName || 'RiffanTV'}
                sessionMode={c.sessionMode}
                onUpgradeSoloToParty={() =>
                  void c.lifecycle.upgradeSoloToPartyRoom({ keepDedicatedUrl: true })
                }
                effectiveVideoState={c.effectiveVideoState}
                isPlayerActive={c.isPlayerActive}
                isDockedMini={c.isDockedMini}
                isDesktopLayout={c.isDesktopLayout}
                isScrollCompressed={c.isScrollCompressed}
                showCinemaOverlay={c.showCinemaOverlay}
                isAutoImmersiveLandscape={c.isAutoImmersiveLandscape}
                isMobileKeyboardOpen={c.isMobileKeyboardOpen}
                activeWorld={c.activeWorld}
                miniCornerPositionClasses={c.miniDrag.miniCornerPositionClasses}
                miniDragOffset={c.miniDrag.miniDragOffset}
                handleMiniPointerDown={c.miniDrag.handleMiniPointerDown}
                handleMiniPointerMove={c.miniDrag.handleMiniPointerMove}
                handleMiniPointerUp={c.miniDrag.handleMiniPointerUp}
                isExtracting={c.roomState.isExtracting}
                extractionLabel={c.playback.extractionLabel}
                extractionError={c.playback.extractionError}
                languageNotice={c.playback.languageNotice}
                onDismissLanguageNotice={() => c.playback.setLanguageNotice(null)}
                cloudFrame={c.roomState.cloudFrame}
                cloudState={c.roomState.cloudState}
                floatingReactions={c.roomState.floatingReactions}
                isCinemaMode={c.isCinemaMode}
                onToggleCinemaMode={c.handleToggleCinemaMode}
                secondaryStream={c.roomState.secondaryStream}
                secondaryStreams={c.roomState.secondaryStreams}
                activeAudioSlot={c.roomState.activeAudioSlot}
                onSetMultiAudioSlot={c.playback.handleSetMultiAudioSlot}
                onSwapSecondaryStream={c.playback.handleSwapSecondaryStream}
                onToggleSecondaryLayout={c.playback.handleToggleSecondaryLayout}
                onRetrySecondarySlot={c.playback.handleRetrySecondarySlot}
                onCloseSecondaryStream={c.playback.handleCloseSecondaryStream}
                onCloseAllSecondaryStreams={c.playback.handleCloseAllSecondaryStreams}
                onAddSecondaryStream={c.playback.handlePlaySecondaryChannel}
                canControlRoom={c.canControlRoom}
                hasConnectedSmartTv={c.hasConnectedSmartTv}
                participants={c.roomState.participants}
                savedFriends={c.savedFriends}
                onlineUsers={c.onlineUsers}
                messages={c.roomState.messages}
                floatingChatOpen={c.roomState.floatingChatOpen}
                unreadChatCount={c.roomState.unreadChatCount}
                voiceChat={c.voiceChat}
                lockNoticeToast={c.roomState.lockNoticeToast}
                queueAddedNotice={c.roomState.queueAddedNotice}
                roomQueueLength={c.roomState.roomQueue.length}
                isPlayerClosedLocally={c.isPlayerClosedLocally}
                isPlayerMinimized={c.isPlayerMinimized}
                activeSportsMatch={c.activeSportsMatch}
                showLiveMatchDock={c.showLiveMatchDock}
                activeMatchDetails={c.activeMatchDetails}
                loadingActiveMatchDetails={c.loadingActiveMatchDetails}
                loadingItemId={c.playback.loadingItemId}
                activeMovieContext={c.roomState.activeMovieContext}
                isMoviePlaybackDockVisible={c.isMoviePlaybackDockVisible}
                isChannelGuideDockVisible={c.isChannelGuideDockVisible}
                tdtChannels={c.quickPool.tdt}
                onExpandCompressed={() => {
                  c.miniDrag.setIsAutoMiniByScroll(false);
                  c.setIsPlayerMinimized(false);
                }}
                onToggleMinimize={() => {
                  c.setCinemaModePersist(false);
                  if (c.isOnMobileSocialTab) {
                    c.setPinFullPlayerOnChat(false);
                  } else {
                    c.setIsPlayerMinimized((prev) => !prev);
                  }
                }}
                onClosePlayer={c.playback.handleClosePlayer}
                onCancelExtraction={c.playback.handleCancelMediaExtraction}
                onOpenSmartTvModal={() => c.setSmartTvModalOpen(true)}
                onSendTvRemoteCommand={c.handleSendTvRemoteCommand}
                onOpenFriendsModal={() => c.setFriendsModalOpen(true)}
                onSendDirectRoomInvite={c.socialActions.handleSendDirectRoomInvite}
                onSendMessage={(txt) => socketService.sendChatMessage(c.currentUser, txt)}
                onSendReaction={(em) => socketService.sendReaction(c.currentUser, em)}
                onOpenInCloudBrowser={c.lifecycle.handleOpenCloudBrowser}
                onToggleFloatingChat={() => c.roomState.setFloatingChatOpen((prev) => !prev)}
                onOpenCatalogSection={(sec) => {
                  if (sec === 'tdt') c.enterWorld('tv');
                  else if (sec === 'sports') c.enterWorld('futbol');
                  else if (sec === 'youtube') c.enterWorld('youtube');
                  else if (sec === 'games') c.enterWorld('juegos');
                  else c.roomState.setCatalogSection(sec);
                }}
                onSyncAction={c.playback.handleSyncPlayerAction}
                onSelectTrack={(idx, sec) => void c.playback.handleSelectTrack(idx, sec || 0)}
                onAutoSwitchBackupTrack={c.playback.handleAutoSwitchBackupTrack}
                onPromoteCloudStreamToNative={c.playback.handlePromoteCloudStreamToNative}
                onPrevEpisode={c.playback.handlePrevEpisode}
                onNextEpisode={c.playback.handleNextEpisode}
                onProgressUpdate={c.playback.handlePlayerProgressUpdate}
                onOpenRoomQueueView={c.lifecycle.handleOpenRoomQueueView}
                onRefreshMatchDetails={c.refreshActiveMatchDetails}
                onCloseMatchDock={() => c.setShowLiveMatchDock(false)}
                onShowMatchDock={() => c.setShowLiveMatchDock(true)}
                onSelectEpisode={(series, ep, pLang) =>
                  void c.playback.handlePlaySeriesEpisode(series, ep, pLang)
                }
                onSelectMovie={(movieItem, pLang) =>
                  void c.playback.handlePlayMovie(movieItem, pLang)
                }
                onSelectChannel={(ch) => void c.playback.handlePlayTdtChannel(ch, 0)}
                onReopenPlayer={() => c.setIsPlayerClosedLocally(false)}
                onStopRoomPlayback={c.playback.handleStopRoomPlaybackForEveryone}
                onClearExtractionError={() => c.playback.setExtractionError(null)}
              />

              {!c.hideBrowseBelowPlayer && (
                <AppWorldsContent controller={c} renderPartySidebar={renderPartySidebar} />
              )}
            </main>

            {!c.isAutoImmersiveLandscape && !c.showCinemaOverlay && (
              <ClipboxBottomNav
                lang={c.lang}
                activeTab={activeClipboxTab}
                onSelectTab={handleSelectClipboxTab}
              />
            )}

            <AppWorkspaceModalsBridge
              controller={c}
              renderPartySidebar={renderPartySidebar}
              onAcceptGameInvite={handleAcceptGameInvite}
              onDismissGameInvite={handleDismissGameInvite}
              onDismissIncomingInvite={handleDismissIncomingInvite}
              onDismissFriendNotice={handleDismissFriendNotice}
            />
          </div>
        </div>
      </MotionConfig>
    </AppErrorBoundary>
  );
}
