import React from 'react';
import { AppEarlyRouteView } from './AppEarlyRouteView';
import type { useAppController } from '../hooks/useAppController';

export const AppEarlyRouteBridge: React.FC<{
  controller: ReturnType<typeof useAppController>;
}> = ({ controller: c }) => {
  const {
    showDesignSystem,
    isAdsPageOpen,
    isAdminPage,
    isStudioPage,
    isReactLabPage,
    reactChallengeId,
    reactSubRoute,
    isSamsungPage,
    isWebOsPage,
    isControllerPage,
    controllerPairCode,
    isCastPage,
    castPairCode,
    isTvPairLobby,
    inRoom,
    hasEnteredApp,
    isTvMode,
    reducedMotion,
    lang,
    roomId,
    roomName,
    profile,
    recentRooms,
    effectiveView,
    isFramedMobileOnPc,
    authUser,
    authLoading,
    showIntro,
    introWithSound,
    incomingInvite,
    friendAddedNotice,
    savedFriends,
    pinPromptState,
    roomState,
    currentUser,
    playback,
    setShowDesignSystem,
    setIsAdsPageOpen,
    setIsAdminPage,
    setIsStudioPage,
    setIsReactLabPage,
    setIsSamsungPage,
    setIsWebOsPage,
    setIsControllerPage,
    setIsCastPage,
    setIsTvPairLobby,
    setIsTvMode,
    setTvAuthToken,
    setRoomId,
    setRoomName,
    setInRoom,
    setShowIntro,
    setIntroWithSound,
    setIncomingInvite,
    setFriendAddedNotice,
    friendNoticeTimerRef,
    toggleViewMode,
    socialActions,
    setLang,
    lifecycle,
  } = c;

  return (
    <AppEarlyRouteView
      showDesignSystem={showDesignSystem}
      isAdsPageOpen={isAdsPageOpen}
      isAdminPage={isAdminPage}
      isStudioPage={isStudioPage}
      isReactLabPage={isReactLabPage}
      reactChallengeId={reactChallengeId}
      reactSubRoute={reactSubRoute}
      isSamsungPage={isSamsungPage}
      isWebOsPage={isWebOsPage}
      isControllerPage={isControllerPage}
      controllerPairCode={controllerPairCode}
      isCastPage={isCastPage}
      castPairCode={castPairCode}
      isTvPairLobby={isTvPairLobby}
      inRoom={inRoom}
      hasEnteredApp={hasEnteredApp}
      isTvMode={isTvMode}
      reducedMotion={reducedMotion}
      lang={lang}
      roomId={roomId}
      roomName={roomName}
      profile={profile}
      recentRooms={recentRooms}
      effectiveView={effectiveView}
      isFramedMobileOnPc={isFramedMobileOnPc}
      authUser={authUser}
      authLoading={authLoading}
      showIntro={showIntro}
      introWithSound={introWithSound}
      incomingInvite={incomingInvite}
      friendAddedNotice={friendAddedNotice}
      savedFriends={savedFriends}
      pinPromptState={pinPromptState}
      videoState={roomState.videoState}
      currentUser={currentUser}
      isExtracting={roomState.isExtracting}
      extractionLabel={playback.extractionLabel}
      extractionError={playback.extractionError}
      languageNotice={playback.languageNotice}
      cloudFrame={roomState.cloudFrame}
      cloudState={roomState.cloudState}
      floatingReactions={roomState.floatingReactions}
      participantCount={roomState.participants.length}
      setShowDesignSystem={setShowDesignSystem}
      setIsAdsPageOpen={setIsAdsPageOpen}
      setIsAdminPage={setIsAdminPage}
      setIsStudioPage={setIsStudioPage}
      setIsReactLabPage={setIsReactLabPage}
      setIsSamsungPage={setIsSamsungPage}
      setIsWebOsPage={setIsWebOsPage}
      setIsControllerPage={setIsControllerPage}
      setIsCastPage={setIsCastPage}
      setIsTvPairLobby={setIsTvPairLobby}
      setIsTvMode={setIsTvMode}
      setTvAuthToken={setTvAuthToken}
      setRoomId={setRoomId}
      setRoomName={setRoomName}
      setInRoom={setInRoom}
      setShowIntro={setShowIntro}
      setIntroWithSound={setIntroWithSound}
      setIncomingInvite={setIncomingInvite}
      setFriendAddedNotice={setFriendAddedNotice}
      setLanguageNotice={playback.setLanguageNotice}
      clearManualLobbyStay={() => {
        roomState.manualLobbyStayRef.current = false;
      }}
      clearFriendNoticeTimer={() => {
        if (friendNoticeTimerRef.current) clearTimeout(friendNoticeTimerRef.current);
      }}
      toggleViewMode={toggleViewMode}
      onGoogleSignIn={socialActions.handleGoogleSignIn}
      onGoogleSignOut={socialActions.handleGoogleSignOut}
      onChangeLang={setLang}
      onEnterRoom={lifecycle.handleEnterRoom}
      onEnterSolo={lifecycle.handleEnterSolo}
      onAcceptIncomingRoomInvite={lifecycle.handleAcceptIncomingRoomInvite}
      onAddFriend={socialActions.handleAddFriend}
      onSubmitGuestPin={socialActions.handleSubmitGuestPin}
      onLeaveRoom={lifecycle.handleLeaveRoom}
      onCancelMediaExtraction={playback.handleCancelMediaExtraction}
      onSyncPlayerAction={playback.handleSyncPlayerAction}
      onSelectTrack={(idx, sec) => {
        void playback.handleSelectTrack(idx, sec || 0);
      }}
      onPromoteCloudStreamToNative={playback.handlePromoteCloudStreamToNative}
      onPrevEpisode={playback.handlePrevEpisode}
      onNextEpisode={playback.handleNextEpisode}
    />
  );
};
