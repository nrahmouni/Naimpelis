import React from 'react';
import type { useAppController } from '../hooks/useAppController';
import { lazyWithRetry } from '../utils/lazyWithRetry';
import { RiffanLoaderR } from './ui/RiffanIcons';

const AppEarlyRouteView = lazyWithRetry(() =>
  import('./AppEarlyRouteView').then((m) => ({ default: m.AppEarlyRouteView }))
);

export const AppEarlyRouteBridge: React.FC<{
  controller: ReturnType<typeof useAppController>;
}> = ({ controller: c }) => {
  const {
    showDesignSystem,
    isAdsPageOpen,
    isAdminPage,
    isSamsungPage,
    isWebOsPage,
    isControllerPage,
    controllerPairCode,
    isCastPage,
    castPairCode,
    isMotionCamPage,
    motionCamPairCode,
    isNotFoundPage,
    notFoundState,
    handleGoHomeFromNotFound,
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
    setIsSamsungPage,
    setIsWebOsPage,
    setIsControllerPage,
    setIsCastPage,
    setIsMotionCamPage,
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
    <React.Suspense
      fallback={
        <div className="min-h-[100dvh] w-full bg-[#000000] text-[#F4F5F8] flex items-center justify-center">
          <RiffanLoaderR size={44} />
        </div>
      }
    >
      <AppEarlyRouteView
      showDesignSystem={showDesignSystem}
      isAdsPageOpen={isAdsPageOpen}
      isAdminPage={isAdminPage}
      isSamsungPage={isSamsungPage}
      isWebOsPage={isWebOsPage}
      isControllerPage={isControllerPage}
      controllerPairCode={controllerPairCode}
      isCastPage={isCastPage}
      castPairCode={castPairCode}
      isMotionCamPage={isMotionCamPage}
      motionCamPairCode={motionCamPairCode}
      isNotFoundPage={isNotFoundPage}
      notFoundState={notFoundState}
      onGoHomeFromNotFound={handleGoHomeFromNotFound}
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
      setIsSamsungPage={setIsSamsungPage}
      setIsWebOsPage={setIsWebOsPage}
      setIsControllerPage={setIsControllerPage}
      setIsCastPage={setIsCastPage}
      setIsMotionCamPage={setIsMotionCamPage}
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
    </React.Suspense>
  );
};
