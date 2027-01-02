import React from 'react';
import { FloatingRoomBubble } from './FloatingRoomBubble';
import { AppGlobalModalsLayer } from './AppGlobalModalsLayer';
import { SectionErrorBoundary } from './ui/SectionErrorBoundary';
import { PinnedLiveMatchPill } from './liveMatch/PinnedLiveMatchPill';
import type { useAppController } from '../hooks/useAppController';
import type { RoomGameInviteType } from '../shared/protocol';
import { openMovieFicha, openSeriesFicha } from '../utils/openFicha';

export interface AppWorkspaceModalsBridgeProps {
  controller: ReturnType<typeof useAppController>;
  renderPartySidebar: () => React.ReactNode;
  onAcceptGameInvite: (
    invite: NonNullable<ReturnType<typeof useAppController>['roomState']['incomingGameInvite']>
  ) => void;
  onDismissGameInvite: () => void;
  onDismissIncomingInvite: () => void;
  onDismissFriendNotice: () => void;
}

export const AppWorkspaceModalsBridge: React.FC<AppWorkspaceModalsBridgeProps> = ({
  controller: c,
  renderPartySidebar,
  onAcceptGameInvite,
  onDismissGameInvite,
  onDismissIncomingInvite,
  onDismissFriendNotice,
}) => {
  const {
    lang, setLang, inRoom, sessionMode, lifecycle, roomId, roomName, profile,
    currentUser, roomState, authUser, authLoading, socialActions, effectiveView,
    toggleViewMode, activeSportsMatch, watchHistory, watchlist, favoriteChannels,
    recentRooms, savedRooms, isCurrentRoomPermanent, savedFriends, onlineUsers,
    incomingInvite, friendAddedNotice, inviteSentFeedback, friendsModalOpen,
    setFriendsModalOpen, showIntro, introWithSound, setShowIntro, pinPromptState,
    smartTvModalOpen, setSmartTvModalOpen, hasConnectedSmartTv, tvClaimStatus,
    profileHubOpen, setProfileHubOpen, profileHubTab, setProfileHubTab,
    avatarMenuOpen, setAvatarMenuOpen, settingsSheetOpen, setSettingsSheetOpen,
    unreadNotificationsCount, showGuestPopup, showNotificationCenter,
    setShowNotificationCenter, showCommandSearch, setShowCommandSearch,
    showSurpriseModal, setShowSurpriseModal, aiSearchLaunch, setAiSearchLaunch,
    showVoiceAssistant, setShowVoiceAssistant, showLegalModal, setShowLegalModal,
    setShowDesignSystem, setIsAdminPage, quickPool, quickPoolLoading,
    cineCastellano, swUpdate, applySwUpdateNow, deferredAppUpdateVersion,
    nativeApkUpdate, setNativeApkUpdate, activePortalTransition, portalOriginRect,
    handleClaimTvCode, handleSendTvRemoteCommand, playback, worldSearchQuery,
    enterWorld, activeWorld, isTvMode, showDesignSystem, isAdminPage, voiceChat,
    isFloatingRoomOpen, setIsFloatingRoomOpen, isPlayerActive, isDockedMini,
    isPlayerClosedLocally,
  } = c;

  return (
    <>
      <PinnedLiveMatchPill />
      <FloatingRoomBubble
        lang={lang}
        visible={
          inRoom &&
          sessionMode !== 'solo' &&
          activeWorld !== 'sala' &&
          !isTvMode &&
          !showCommandSearch &&
          !showSurpriseModal &&
          !showVoiceAssistant &&
          !showLegalModal &&
          !showNotificationCenter &&
          !showDesignSystem &&
          !isAdminPage &&
          !profileHubOpen &&
          !settingsSheetOpen &&
          !smartTvModalOpen &&
          !aiSearchLaunch
        }
        participantsCount={roomState.participants.length}
        voiceActive={voiceChat.isJoined}
        unreadCount={roomState.unreadChatCount}
        isSheetOpen={isFloatingRoomOpen}
        dockedBelowPlayer={isPlayerActive && !isDockedMini && !isPlayerClosedLocally}
        onOpenSheet={() => {
          setIsFloatingRoomOpen(true);
          roomState.setUnreadChatCount(0);
        }}
        onCloseSheet={() => setIsFloatingRoomOpen(false)}
        onOpenFullSala={() => enterWorld('sala')}
      >
        {renderPartySidebar()}
      </FloatingRoomBubble>

      <SectionErrorBoundary
        compact
        sectionName="Modales"
        lang={lang}
        resetKey={`${Boolean(friendsModalOpen)}:${Boolean(profileHubOpen)}:${Boolean(settingsSheetOpen)}:${Boolean(smartTvModalOpen)}:${Boolean(showCommandSearch)}:${Boolean(showNotificationCenter)}`}
        fallback={null}
      >
        <AppGlobalModalsLayer
          lang={lang}
          onChangeLang={setLang}
          inRoom={inRoom}
          sessionMode={sessionMode}
          onUpgradeSoloToParty={() =>
            void lifecycle.upgradeSoloToPartyRoom({ keepDedicatedUrl: true })
          }
          roomId={roomId}
          roomName={roomName}
          profile={profile}
          currentUser={currentUser}
          participants={roomState.participants}
          authUser={authUser}
          authLoading={authLoading}
          onSignIn={socialActions.handleGoogleSignIn}
          onSignOut={socialActions.handleGoogleSignOut}
          effectiveView={effectiveView}
          onToggleViewMode={toggleViewMode}
          videoState={roomState.videoState}
          activeSportsMatch={activeSportsMatch}
          activeMovieContext={roomState.activeMovieContext}
          watchHistory={watchHistory}
          watchlist={watchlist}
          favoriteChannels={favoriteChannels}
          recentRooms={recentRooms}
          savedRooms={savedRooms}
          isCurrentRoomPermanent={isCurrentRoomPermanent}
          savedFriends={savedFriends}
          onlineUsers={onlineUsers}
          incomingInvite={incomingInvite}
          friendAddedNotice={friendAddedNotice}
          inviteSentFeedback={inviteSentFeedback}
          friendsModalOpen={friendsModalOpen}
          setFriendsModalOpen={setFriendsModalOpen}
          showIntro={showIntro}
          introWithSound={introWithSound}
          setShowIntro={setShowIntro}
          pinPromptState={pinPromptState}
          smartTvModalOpen={smartTvModalOpen}
          setSmartTvModalOpen={setSmartTvModalOpen}
          hasConnectedSmartTv={hasConnectedSmartTv}
          tvClaimStatus={tvClaimStatus}
          profileHubOpen={profileHubOpen}
          setProfileHubOpen={setProfileHubOpen}
          profileHubTab={profileHubTab}
          setProfileHubTab={setProfileHubTab}
          avatarMenuOpen={avatarMenuOpen}
          setAvatarMenuOpen={setAvatarMenuOpen}
          settingsSheetOpen={settingsSheetOpen}
          setSettingsSheetOpen={setSettingsSheetOpen}
          unreadNotificationsCount={unreadNotificationsCount}
          showGuestPopup={showGuestPopup}
          showNotificationCenter={showNotificationCenter}
          setShowNotificationCenter={setShowNotificationCenter}
          showCommandSearch={showCommandSearch}
          setShowCommandSearch={setShowCommandSearch}
          showSurpriseModal={showSurpriseModal}
          setShowSurpriseModal={setShowSurpriseModal}
          aiSearchLaunch={aiSearchLaunch}
          setAiSearchLaunch={setAiSearchLaunch}
          showVoiceAssistant={showVoiceAssistant}
          setShowVoiceAssistant={setShowVoiceAssistant}
          showLegalModal={showLegalModal}
          setShowLegalModal={setShowLegalModal}
          setShowDesignSystem={setShowDesignSystem}
          onOpenAdminConsole={() => {
            setIsAdminPage(true);
            if (typeof window !== 'undefined') window.history.pushState({}, '', '/admin');
          }}
          quickPool={quickPool}
          quickPoolLoading={quickPoolLoading}
          loadQuickPool={socialActions.loadQuickPool}
          cineCastellano={cineCastellano}
          swUpdate={Boolean(swUpdate)}
          applySwUpdateNow={applySwUpdateNow}
          deferredAppUpdateVersion={deferredAppUpdateVersion}
          nativeApkUpdate={nativeApkUpdate}
          setNativeApkUpdate={setNativeApkUpdate}
          activePortalTransition={activePortalTransition}
          portalOriginRect={portalOriginRect}
          incomingGameInvite={roomState.incomingGameInvite}
          onAcceptGameInvite={onAcceptGameInvite}
          onDismissGameInvite={onDismissGameInvite}
          onAcceptIncomingInvite={lifecycle.handleAcceptIncomingRoomInvite}
          onDismissIncomingInvite={onDismissIncomingInvite}
          onAddFriend={socialActions.handleAddFriend}
          onRemoveFriend={socialActions.handleRemoveFriend}
          onDismissFriendNotice={onDismissFriendNotice}
          onSendDirectRoomInvite={socialActions.handleSendDirectRoomInvite}
          onSubmitGuestPin={socialActions.handleSubmitGuestPin}
          onLeaveRoom={lifecycle.handleLeaveRoom}
          onClaimTvCode={handleClaimTvCode}
          onRemoteTogglePlay={lifecycle.handleRemoteTogglePlay}
          onRemoteSeekDelta={lifecycle.handleRemoteSeekDelta}
          onSendTvRemoteCommand={handleSendTvRemoteCommand}
          onSwitchThisDeviceToTvLobby={lifecycle.handleSwitchThisDeviceToTvLobby}
          onUpdateProfile={socialActions.handleUpdateProfile}
          onDismissGuestPopup={socialActions.handleDismissGuestPopup}
          onReplayHistoryItem={playback.handleReplayHistoryItem}
          onRemoveHistoryItem={socialActions.handleRemoveHistoryItem}
          onClearHistory={socialActions.handleClearAllHistory}
          onPlayFromProfileCatalog={async (item) => {
            if (item.mediaType === 'tv') {
              openSeriesFicha(item);
            } else {
              openMovieFicha(item);
            }
          }}
          onToggleCatalogFavorite={socialActions.handleToggleCatalogFavorite}
          onPlayFavoriteChannel={playback.handlePlayFavoriteChannel}
          onToggleChannelFavorite={socialActions.handleToggleChannelFavorite}
          onCreateNewRoom={lifecycle.handleCreateFreshRoom}
          onSwitchRoom={lifecycle.handleSwitchActiveRoom}
          onTogglePermanentRoom={socialActions.handleTogglePermanentRoom}
          onDeleteSavedRoom={socialActions.handleDeleteSavedRoom}
          onPlayMovie={playback.handlePlayMovie}
          onPlaySeriesEpisode={playback.handlePlaySeriesEpisode}
          loadingItemId={playback.loadingItemId}
          worldSearchQuery={worldSearchQuery}
          onAddToQueue={lifecycle.handleAddToQueue}
          onPlayChannel={(ch) => {
            void playback.handlePlayTdtChannel(ch, 0);
          }}
          onPlayCustomUrl={playback.handlePlayCustomUrl}
          onPlayMatch={(m) => {
            void playback.handlePlaySportsMatch(m, 0);
          }}
          onSelectGame={(gameId) => {
            // MEJORA 62: búsqueda global -> mundo-juegos (mismo mapping que AppWorldsContent).
            const mappedGame = (gameId === 'billar' ? 'pool' : gameId) as RoomGameInviteType;
            roomState.setForcedOpenGame({ gameType: mappedGame, seq: Date.now() });
            roomState.setIsInActiveGame(true);
            enterWorld('juegos', { withPortal: true });
          }}
          onSyncPlayerAction={playback.handleSyncPlayerAction}
          onNextEpisode={playback.handleNextEpisode}
          setCatalogSection={roomState.setCatalogSection}
          enterWorld={enterWorld}
        />
      </SectionErrorBoundary>
    </>
  );
};
