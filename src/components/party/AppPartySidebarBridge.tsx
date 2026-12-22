import React from 'react';
import type { useAppController } from '../../hooks/useAppController';
import { lazyWithRetry } from '../../utils/lazyWithRetry';
import { ChannelRowSkeleton } from '../ui/Skeleton';
import { triggerHaptic } from '../../utils/haptics';
import { socketService } from '../../services/socket';

const PartySidebar = lazyWithRetry(() =>
  import('../PartySidebar').then((m) => ({ default: m.PartySidebar }))
);

export interface AppPartySidebarBridgeProps {
  controller: ReturnType<typeof useAppController>;
  onOpenStadiumMode?: () => void;
}

export const AppPartySidebarBridge: React.FC<AppPartySidebarBridgeProps> = ({
  controller: c,
  onOpenStadiumMode,
}) => {
  const {
    roomId,
    currentUser,
    roomState,
    lang,
    effectiveView,
    toggleViewMode,
    authUser,
    authLoading,
    socialActions,
    roomName,
    roomHasPin,
    currentHostPin,
    isCurrentRoomPermanent,
    handleClaimTvCode,
    tvClaimStatus,
    lifecycle,
    handleSendTvRemoteCommand,
    playback,
    typingUsers,
    setIsFloatingRoomOpen,
    enterWorld,
    savedFriends,
    onlineUsers,
    setFriendsModalOpen,
    inviteSentFeedback,
    voiceChat,
  } = c;

  return (
    <React.Suspense
      fallback={
        <div className="flex-1 p-4">
          <ChannelRowSkeleton rows={5} />
        </div>
      }
    >
      <PartySidebar
        roomId={roomId}
        currentUser={currentUser}
        hostId={roomState.hostId}
        participants={roomState.participants}
        messages={roomState.messages}
        lang={lang}
        effectiveView={effectiveView}
        onToggleViewMode={toggleViewMode}
        authUser={authUser}
        authLoading={authLoading}
        onSignIn={socialActions.handleGoogleSignIn}
        onSignOut={socialActions.handleGoogleSignOut}
        hostOnlyControl={roomState.hostOnlyControl}
        onToggleHostLock={(nextLocked) => {
          triggerHaptic('light');
          socketService.setHostLock(nextLocked);
        }}
        roomName={roomName}
        onRenameRoom={socialActions.handleRenameRoom}
        hasPin={roomHasPin}
        currentHostPin={currentHostPin}
        onSetRoomPin={socialActions.handleSetRoomPin}
        isCurrentRoomPermanent={isCurrentRoomPermanent}
        onTogglePermanentRoom={socialActions.handleTogglePermanentRoom}
        onClaimTvCode={handleClaimTvCode}
        tvClaimStatus={tvClaimStatus}
        isRoomPlaying={roomState.videoState.mode !== 'idle' && roomState.videoState.isPlaying}
        onRemoteTogglePlay={lifecycle.handleRemoteTogglePlay}
        onRemoteSeekDelta={lifecycle.handleRemoteSeekDelta}
        onSendTvRemoteCommand={handleSendTvRemoteCommand}
        onSwitchThisDeviceToTvLobby={lifecycle.handleSwitchThisDeviceToTvLobby}
        activePoll={roomState.activePoll}
        roomQueue={roomState.roomQueue}
        onPlayQueueItem={playback.handlePlayQueueItem}
        onRemoveFromQueue={(id) => socketService.removeFromQueue(id)}
        onPromoteQueueItem={(id) => socketService.promoteQueueItem(id)}
        onReorderQueueItem={(id, dir) => socketService.reorderQueueItem(id, dir)}
        onRestoreQueueItem={(item) => socketService.addToQueue(item)}
        onVoteQueueItem={(id) => socketService.voteQueueItem(id, currentUser.id)}
        onSetParticipantRole={(uid, role) => socketService.setParticipantRole(uid, role)}
        pinnedMessage={roomState.pinnedMessage}
        onPinMessage={(msgId) => socketService.pinChatMessage(msgId)}
        onUnpinMessage={() => socketService.unpinChatMessage()}
        typingUsers={typingUsers}
        onTypingChange={(isTyping) => socketService.sendTypingState(currentUser, isTyping)}
        activeMediaTitle={roomState.videoState.mode !== 'idle' ? roomState.videoState.title : ''}
        activeMediaPoster={
          roomState.videoState.mode !== 'idle'
            ? roomState.videoState.poster || roomState.videoState.backdrop || ''
            : ''
        }
        activeMediaIsLive={
          roomState.videoState.mode !== 'idle' && Boolean(roomState.videoState.isLive)
        }
        currentVideoTimeSec={
          roomState.videoState.mode !== 'idle' && !roomState.videoState.isLive
            ? playback.livePlaybackSec || roomState.videoState.currentTime || 0
            : 0
        }
        onSeekToTimestamp={
          roomState.videoState.mode !== 'idle' && !roomState.videoState.isLive
            ? (sec) => playback.handleSyncPlayerAction('seek', { currentTime: sec })
            : undefined
        }
        onPlayCustomUrl={playback.handlePlayCustomUrl}
        onOpenCloudBrowser={lifecycle.handleOpenCloudBrowser}
        onBrowseCatalog={() => {
          setIsFloatingRoomOpen(false);
          enterWorld('cine');
        }}
        onStartPollFromQueue={lifecycle.handleStartPollFromQueue}
        onVotePoll={(pollId, optionId) => socketService.votePoll(pollId, optionId)}
        onClosePoll={(pollId) => socketService.closePoll(pollId)}
        initialView="chat"
        openQueueTrigger={roomState.openQueueTrigger}
        savedFriends={savedFriends}
        onlineUsers={onlineUsers}
        onOpenFriendsModal={() => setFriendsModalOpen(true)}
        onAddFriend={socialActions.handleAddFriend}
        onSendDirectRoomInvite={socialActions.handleSendDirectRoomInvite}
        inviteSentFeedback={inviteSentFeedback}
        onSendMessage={(txt) => socketService.sendChatMessage(currentUser, txt)}
        onSendReaction={(em) => socketService.sendReaction(currentUser, em)}
        onTransferHost={(newId) => socketService.transferHost(newId)}
        onUpdateProfile={socialActions.handleUpdateProfile}
        onCreateNewRoom={lifecycle.handleCreateFreshRoom}
        onSwitchRoom={(targetCode) => lifecycle.handleSwitchActiveRoom(targetCode)}
        onLeaveRoom={lifecycle.handleLeaveRoom}
        voiceChat={voiceChat}
        stadiumEnabled={Boolean(roomState.stadiumState?.enabled)}
        onOpenStadiumMode={onOpenStadiumMode}
      />
    </React.Suspense>
  );
};
