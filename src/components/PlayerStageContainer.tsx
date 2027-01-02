import React, { useState } from 'react';
import type { PointerEventHandler } from 'react';
import { Pause, Play, Columns2, ListVideo, Lock, PictureInPicture2, Plus, Tv, Volume2, X } from 'lucide-react';
import type {
  AppLanguage,
  CatalogMovie,
  ChatMessage,
  CloudBrowserState,
  FloatingReaction,
  LanguageNoticePopup,
  MultiScreenSourceInput,
  OnlineAppUser,
  Participant,
  SavedFriend,
  SecondaryStreamState,
  SpanishTdtChannel,
  TvEpisodeItem,
  TvSeriesDetails,
  TvRemoteCommandType,
  VideoState,
} from '../types';
import type {
  ProviderSeriesEpisodeItem,
  ProviderSeriesInfoResult,
} from '../types/providers';
import type { ActiveSportsMatchMeta } from '../hooks/useLiveSportsMatchDetails';
import type { GameVoiceChatState } from '../hooks/useGameVoiceChat';
import type { ActiveMovieContext } from './MoviePlaybackDock';
import type { FootballMatchDetails } from '../typesMediaAndSports';
import type { CatalogSection } from './MediaCatalogHub';
import type { WorldId } from '../store/useAppStore';
import { pickLang } from '../utils/i18n';
import { triggerHaptic } from '../utils/haptics';
import { shareDedicatedLink } from '../utils/shareDedicatedLink';
import { slugify, type CanonicalLinkInput } from '../shared/dedicatedRoutes';
import { parseRbtvTrackId } from '../../shared/rbtvChannelPriority';
import { CinemaPlaybackDocks } from './player/CinemaPlaybackDocks';
import { lazyWithRetry } from '../utils/lazyWithRetry';
import { useHalftimeChiringuitoBreak } from '../hooks/useHalftimeChiringuitoBreak';

const NativeCinemaPlayer = lazyWithRetry(() =>
  import('./NativeCinemaPlayer').then((m) => ({ default: m.NativeCinemaPlayer }))
);
const QuickAddMatchSheet = lazyWithRetry(() =>
  import('./sports/QuickAddMatchSheet').then((m) => ({ default: m.QuickAddMatchSheet }))
);

interface PlayerStageContainerProps {
  lang: AppLanguage;
  userName: string;
  currentUserId: string;
  roomId: string;
  roomDisplayName: string;
  sessionMode?: 'solo' | 'party';
  onUpgradeSoloToParty?: () => void;
  effectiveVideoState: VideoState;
  isPlayerActive: boolean;
  isDockedMini: boolean;
  isDesktopLayout: boolean;
  isScrollCompressed: boolean;
  showCinemaOverlay: boolean;
  isAutoImmersiveLandscape: boolean;
  isMobileKeyboardOpen: boolean;
  activeWorld: WorldId;
  miniCornerPositionClasses: string;
  miniDragOffset: { x: number; y: number } | null;
  handleMiniPointerDown: PointerEventHandler<HTMLDivElement>;
  handleMiniPointerMove: PointerEventHandler<HTMLDivElement>;
  handleMiniPointerUp: PointerEventHandler<HTMLDivElement>;
  isExtracting: boolean;
  extractionLabel: string;
  extractionError: string | null;
  languageNotice: LanguageNoticePopup | null;
  onDismissLanguageNotice: () => void;
  cloudFrame: string | null;
  cloudState: CloudBrowserState | null;
  floatingReactions: FloatingReaction[];
  isCinemaMode: boolean;
  onToggleCinemaMode: () => void;
  secondaryStream: SecondaryStreamState | null;
  secondaryStreams?: SecondaryStreamState[];
  activeAudioSlot?: number;
  onSetMultiAudioSlot?: (slot: number) => void;
  onSwapSecondaryStream: (slotIdx?: number) => void;
  onToggleSecondaryLayout: () => void;
  onRetrySecondarySlot?: (slotIdx: number) => void;
  onCloseSecondaryStream: (slotIdx?: number) => void;
  onCloseAllSecondaryStreams?: () => void;
  onAddSecondaryStream?: (source: MultiScreenSourceInput) => void;
  canControlRoom: boolean;
  hasConnectedSmartTv: boolean;
  participants: Participant[];
  savedFriends: SavedFriend[];
  onlineUsers: OnlineAppUser[];
  messages: ChatMessage[];
  floatingChatOpen: boolean;
  unreadChatCount: number;
  voiceChat: GameVoiceChatState;
  lockNoticeToast: string | null;
  queueAddedNotice: string | null;
  roomQueueLength: number;
  isPlayerClosedLocally: boolean;
  isPlayerMinimized: boolean;
  activeSportsMatch: ActiveSportsMatchMeta | null;
  showLiveMatchDock: boolean;
  activeMatchDetails: FootballMatchDetails | null;
  loadingActiveMatchDetails: boolean;
  loadingItemId: string | null;
  activeMovieContext: ActiveMovieContext | null;
  isMoviePlaybackDockVisible: boolean;
  isChannelGuideDockVisible: boolean;
  tdtChannels: SpanishTdtChannel[];
  onExpandCompressed: () => void;
  onToggleMinimize: () => void;
  onClosePlayer: () => void;
  onCancelExtraction: () => void;
  onOpenSmartTvModal: () => void;
  onSendTvRemoteCommand: (cmd: TvRemoteCommandType) => void;
  onOpenFriendsModal: () => void;
  onSendDirectRoomInvite: (f: { friendId: string; name: string; friendCode?: string }) => void;
  onSendMessage: (txt: string) => void;
  onSendReaction: (em: string) => void;
  onOpenInCloudBrowser: (targetUrl: string) => void;
  onToggleFloatingChat: () => void;
  onOpenCatalogSection: (sec: CatalogSection) => void;
  onSyncAction: (action: 'play' | 'pause' | 'seek' | 'change_url', patch: Partial<VideoState>) => void;
  onSelectTrack: (idx: number, seekSec?: number) => void;
  onAutoSwitchBackupTrack?: (reason?: string, atSec?: number) => void | boolean | Promise<boolean>;
  onPromoteCloudStreamToNative: (rawUrl: string) => void;
  onPrevEpisode: () => void;
  onNextEpisode: () => void;
  onProgressUpdate: (sec: number, dur: number) => void;
  onOpenRoomQueueView: () => void;
  onRefreshMatchDetails: () => void;
  onCloseMatchDock: () => void;
  onShowMatchDock: () => void;
  onSelectEpisode: (series: TvSeriesDetails, episode: TvEpisodeItem, pLang?: string) => void;
  onSelectProviderEpisode?: (
    episode: ProviderSeriesEpisodeItem,
    info: ProviderSeriesInfoResult
  ) => void;
  onSelectMovie: (movieItem: CatalogMovie, pLang?: string) => void;
  onSelectChannel: (ch: SpanishTdtChannel, progHint?: string) => void;
  onReopenPlayer: () => void;
  onStopRoomPlayback: () => void;
  onClearExtractionError: () => void;
}

export const PlayerStageContainer: React.FC<PlayerStageContainerProps> = ({
  lang,
  userName,
  currentUserId,
  roomId,
  roomDisplayName,
  sessionMode = 'party',
  onUpgradeSoloToParty,
  effectiveVideoState,
  isPlayerActive,
  isDockedMini,
  isDesktopLayout,
  isScrollCompressed,
  showCinemaOverlay,
  isAutoImmersiveLandscape,
  isMobileKeyboardOpen,
  activeWorld,
  miniCornerPositionClasses,
  miniDragOffset,
  handleMiniPointerDown,
  handleMiniPointerMove,
  handleMiniPointerUp,
  isExtracting,
  extractionLabel,
  extractionError,
  languageNotice,
  onDismissLanguageNotice,
  cloudFrame,
  cloudState,
  floatingReactions,
  isCinemaMode,
  onToggleCinemaMode,
  secondaryStream,
  secondaryStreams = [],
  activeAudioSlot = 0,
  onSetMultiAudioSlot,
  onSwapSecondaryStream,
  onToggleSecondaryLayout,
  onRetrySecondarySlot,
  onCloseSecondaryStream,
  onCloseAllSecondaryStreams,
  onAddSecondaryStream,
  canControlRoom,
  hasConnectedSmartTv,
  participants,
  savedFriends,
  onlineUsers,
  messages,
  floatingChatOpen,
  unreadChatCount,
  voiceChat,
  lockNoticeToast,
  queueAddedNotice,
  roomQueueLength,
  isPlayerClosedLocally,
  isPlayerMinimized,
  activeSportsMatch,
  showLiveMatchDock,
  activeMatchDetails,
  loadingActiveMatchDetails,
  loadingItemId,
  activeMovieContext,
  isMoviePlaybackDockVisible,
  isChannelGuideDockVisible,
  tdtChannels,
  onExpandCompressed,
  onToggleMinimize,
  onClosePlayer,
  onCancelExtraction,
  onOpenSmartTvModal,
  onSendTvRemoteCommand,
  onOpenFriendsModal,
  onSendDirectRoomInvite,
  onSendMessage,
  onSendReaction,
  onOpenInCloudBrowser,
  onToggleFloatingChat,
  onOpenCatalogSection,
  onSyncAction,
  onSelectTrack,
  onAutoSwitchBackupTrack,
  onPromoteCloudStreamToNative,
  onPrevEpisode,
  onNextEpisode,
  onProgressUpdate,
  onOpenRoomQueueView,
  onRefreshMatchDetails,
  onCloseMatchDock,
  onShowMatchDock,
  onSelectEpisode,
  onSelectProviderEpisode,
  onSelectMovie,
  onSelectChannel,
  onReopenPlayer,
  onStopRoomPlayback,
  onClearExtractionError,
}) => {
  const [quickAddMatchOpen, setQuickAddMatchOpen] = useState(false);

  const halftimeBreak = useHalftimeChiringuitoBreak({
    videoState: effectiveVideoState,
    activeSportsMatch,
    activeMatchDetails,
    userName,
    onSyncAction,
  });

  const handleShareCurrentMedia = () => {
    const activeTracks = effectiveVideoState.tracks || [];
    const safeTrackIdx =
      typeof effectiveVideoState.activeTrackIndex === 'number' &&
      effectiveVideoState.activeTrackIndex >= 0 &&
      effectiveVideoState.activeTrackIndex < activeTracks.length
        ? effectiveVideoState.activeTrackIndex
        : activeTracks.findIndex(
            (tr) =>
              Boolean(effectiveVideoState.rawSourceUrl) &&
              tr.sourceUrl === effectiveVideoState.rawSourceUrl
          );
    const activeTrack = safeTrackIdx >= 0 ? activeTracks[safeTrackIdx] : undefined;
    const parsedRbtvTrack = parseRbtvTrackId(activeTrack?.id);

    let target: CanonicalLinkInput = { kind: 'home' };
    if (effectiveVideoState.seriesMeta) {
      target = {
        kind: 'series',
        tmdbId: effectiveVideoState.seriesMeta.tmdbId,
        title: effectiveVideoState.seriesMeta.seriesTitle || effectiveVideoState.title,
        season: effectiveVideoState.seriesMeta.season,
        episode: effectiveVideoState.seriesMeta.episode,
      };
    } else if (activeMovieContext?.tmdbId || activeMovieContext?.title) {
      target = {
        kind: 'movie',
        tmdbId: activeMovieContext.tmdbId,
        title: activeMovieContext.title || effectiveVideoState.title,
      };
    } else if (activeSportsMatch) {
      target = {
        kind: 'match',
        eventId: activeSportsMatch.eventId || activeSportsMatch.fotmobMatchId,
        homeTeam: activeSportsMatch.homeTeam,
        awayTeam: activeSportsMatch.awayTeam,
      };
    } else if (parsedRbtvTrack) {
      const cleanSlug = slugify(effectiveVideoState.title || '');
      target = {
        kind: 'match',
        id: `rbtv-match-${parsedRbtvTrack.matchId}`,
        slug: cleanSlug || `rbtv-match-${parsedRbtvTrack.matchId}`,
      };
    } else if (effectiveVideoState.isLive) {
      const matchedTdt = tdtChannels.find(
        (ch) =>
          (effectiveVideoState.rawSourceUrl &&
            ch.channels.some((tr) => tr.sourceUrl === effectiveVideoState.rawSourceUrl)) ||
          (effectiveVideoState.title &&
            (ch.name || '').toLowerCase() === String(effectiveVideoState.title || '').toLowerCase())
      );
      if (matchedTdt) {
        target = { kind: 'channel', id: matchedTdt.id, name: matchedTdt.name };
      } else if (effectiveVideoState.title) {
        target = { kind: 'channel', id: effectiveVideoState.title, name: effectiveVideoState.title };
      }
    } else if (effectiveVideoState.title) {
      target = { kind: 'movie', title: effectiveVideoState.title };
    }

    const isLiveShare = target.kind === 'match' || target.kind === 'channel';
    // Native RBTV tracks carry expiring signed HLS tokens in sourceUrl; share the stable
    // track ID (`rbtv-live-<matchId>-<streamId>-<variant>`) so recipients resolve fresh URLs.
    const shareSignalUrl = parsedRbtvTrack
      ? undefined
      : activeTrack?.sourceUrl || effectiveVideoState.rawSourceUrl || undefined;
    const shareChannelLabel = activeTrack?.label || undefined;
    const shareChannelId = activeTrack?.id || shareChannelLabel;
    const shareTrackIdx = safeTrackIdx >= 0 ? safeTrackIdx : undefined;

    void shareDedicatedLink({
      target,
      roomId: sessionMode !== 'solo' && roomId ? roomId : undefined,
      title:
        activeSportsMatch && shareChannelLabel
          ? `${activeSportsMatch.homeTeam} vs ${activeSportsMatch.awayTeam} · ${shareChannelLabel}`
          : effectiveVideoState.title || 'RiffanTV',
      channelId: isLiveShare ? shareChannelId : undefined,
      channel: isLiveShare ? shareChannelLabel : undefined,
      signal: isLiveShare ? shareSignalUrl : undefined,
      trackIndex: isLiveShare ? shareTrackIdx : undefined,
      toastLabel:
        isLiveShare && shareChannelLabel
          ? `Enlace copiado con señal: ${shareChannelLabel}`
          : undefined,
    });
  };

  const tubeMini = isPlayerActive && isDockedMini && activeWorld === 'music' && effectiveVideoState.mode === 'youtube';
  return (
    <>
      <div
        onPointerDown={isDockedMini && !tubeMini ? handleMiniPointerDown : undefined}
        onPointerMove={isDockedMini && !tubeMini ? handleMiniPointerMove : undefined}
        onPointerUp={isDockedMini && !tubeMini ? handleMiniPointerUp : undefined}
        onPointerCancel={isDockedMini && !tubeMini ? handleMiniPointerUp : undefined}
        style={
          isDockedMini && !tubeMini && miniDragOffset
            ? {
                transform: `translate3d(${miniDragOffset.x}px, ${miniDragOffset.y}px, 0)`,
                transition: 'none',
              }
            : undefined
        }
        className={
          tubeMini ? 'bt-mini' : isDockedMini
            ? `fixed ${miniCornerPositionClasses} ${
                isDesktopLayout ? 'w-80' : 'w-56'
              } z-[55] touch-none select-none cursor-grab active:cursor-grabbing transition-all duration-300 ease-out`
            : `rtv-player-section shrink-0 w-full min-w-0 ${
                isPlayerActive
                  ? isDesktopLayout
                    ? 'block w-full max-w-none px-2 pt-2 sm:px-4 sm:pt-2 bg-[var(--bg-obsidian)]'
                    : isAutoImmersiveLandscape
                    ? 'block h-full flex-1 bg-black'
                    : 'block border-b border-white/[0.08]'
                  : 'hidden'
              }`
        }
      >
        {tubeMini && <div className="bt-mini-info">
          <button onClick={onToggleMinimize}>{effectiveVideoState.title}<small>{effectiveVideoState.subtitle}</small></button>
          <button aria-label={effectiveVideoState.isPlaying?'Pause':'Play'} onClick={()=>onSyncAction(effectiveVideoState.isPlaying?'pause':'play',{isPlaying:!effectiveVideoState.isPlaying,currentTime:effectiveVideoState.currentTime})}>
            {effectiveVideoState.isPlaying?<Pause size={20}/>:<Play size={20}/>}
          </button>
          <button aria-label="Cerrar" onClick={onClosePlayer}><X size={20}/></button>
        </div>}
        <div
          key="stable-player"
          className={
            isDockedMini || showCinemaOverlay || isScrollCompressed
              ? 'relative'
              : isDesktopLayout
              ? 'relative rounded-xl shadow-[0_32px_90px_rgba(0,0,0,0.9)]'
              : 'relative'
          }
        >
          {isPlayerActive &&
            !isDockedMini &&
            !isScrollCompressed &&
            (effectiveVideoState.backdrop || effectiveVideoState.poster) && (
              <img
                src={effectiveVideoState.backdrop || effectiveVideoState.poster}
                alt=""
                aria-hidden="true"
                referrerPolicy="no-referrer"
                className="hidden sm:block absolute -inset-6 w-[calc(100%+3rem)] h-[calc(100%+3rem)] object-cover blur-3xl opacity-30 scale-105 pointer-events-none select-none -z-10"
              />
            )}
          <React.Suspense fallback={null}>
            <NativeCinemaPlayer
              videoState={effectiveVideoState}
              lang={lang}
              userName={userName}
              isExtracting={isExtracting}
              extractionLabel={extractionLabel}
              extractionError={extractionError}
              languageNotice={languageNotice}
              onDismissLanguageNotice={onDismissLanguageNotice}
              cloudFrame={cloudFrame}
              cloudState={cloudState}
              floatingReactions={floatingReactions}
              onSyncAction={onSyncAction}
              onSelectTrack={onSelectTrack}
              onAutoSwitchBackupTrack={onAutoSwitchBackupTrack}
              onPromoteCloudStreamToNative={onPromoteCloudStreamToNative}
              onPrevEpisode={onPrevEpisode}
              onNextEpisode={onNextEpisode}
              onProgressUpdate={onProgressUpdate}
              isCinemaMode={isCinemaMode}
              onToggleCinemaMode={onToggleCinemaMode}
              secondaryStream={secondaryStream}
              secondaryStreams={secondaryStreams}
              activeAudioSlot={activeAudioSlot}
              onSetMultiAudioSlot={onSetMultiAudioSlot}
              onSwapSecondaryStream={onSwapSecondaryStream}
              onToggleSecondaryLayout={onToggleSecondaryLayout}
              onRetrySecondarySlot={onRetrySecondarySlot}
              onCloseSecondaryStream={onCloseSecondaryStream}
              onCloseAllSecondaryStreams={onCloseAllSecondaryStreams}
              canControlRoom={canControlRoom}
              isMinimized={isDockedMini}
              isCompressed={isScrollCompressed}
              onExpandCompressed={onExpandCompressed}
              onToggleMinimize={onToggleMinimize}
              onClosePlayer={onClosePlayer}
              onCancelExtraction={onCancelExtraction}
              onOpenSmartTvModal={onOpenSmartTvModal}
              hasConnectedSmartTv={hasConnectedSmartTv}
              onSendTvRemoteCommand={onSendTvRemoteCommand}
              roomCode={roomId}
              roomDisplayName={roomDisplayName}
              participantCount={participants.length}
              participants={participants}
              savedFriends={savedFriends}
              onlineUsers={onlineUsers}
              onOpenFriendsModal={onOpenFriendsModal}
              onSendDirectRoomInvite={onSendDirectRoomInvite}
              messages={messages}
              currentUserId={currentUserId}
              onSendMessage={onSendMessage}
              onSendReaction={onSendReaction}
              onOpenInCloudBrowser={onOpenInCloudBrowser}
              floatingChatOpen={floatingChatOpen}
              unreadChatCount={unreadChatCount}
              onToggleFloatingChat={onToggleFloatingChat}
              voiceChat={voiceChat}
              compactVideoForMobileKeyboard={
                !isDesktopLayout && isMobileKeyboardOpen && activeWorld === 'sala'
              }
              onOpenCatalogSection={onOpenCatalogSection}
              sessionMode={sessionMode}
              onUpgradeSoloToParty={onUpgradeSoloToParty}
              onShareCurrentMedia={handleShareCurrentMedia}
              matchContext={
                activeSportsMatch
                  ? {
                      homeTeam: activeMatchDetails?.homeTeam || activeSportsMatch.homeTeam,
                      awayTeam: activeMatchDetails?.awayTeam || activeSportsMatch.awayTeam,
                      homeShort: activeSportsMatch.homeShort,
                      awayShort: activeSportsMatch.awayShort,
                      homeLogo: activeMatchDetails?.homeLogo || activeSportsMatch.homeLogo,
                      awayLogo: activeMatchDetails?.awayLogo || activeSportsMatch.awayLogo,
                      homeScore: activeMatchDetails?.homeScore ?? activeSportsMatch.homeScore,
                      awayScore: activeMatchDetails?.awayScore ?? activeSportsMatch.awayScore,
                      statusLabel: activeMatchDetails?.statusLabel ?? activeSportsMatch.statusLabel,
                      competition: activeMatchDetails?.tournamentName || activeSportsMatch.competition,
                      details: activeMatchDetails,
                    }
                  : null
              }
              halftimeBreak={halftimeBreak}
            />
          </React.Suspense>

          {(() => {
            const activeExtra =
              secondaryStreams.length > 0
                ? secondaryStreams
                : secondaryStream
                ? [secondaryStream]
                : [];
            const isNativeSingleSports =
              activeExtra.length === 0 &&
              Boolean(activeSportsMatch) &&
              (effectiveVideoState.mode === 'hls' || effectiveVideoState.mode === 'direct') &&
              Boolean(onAddSecondaryStream);

            if (
              !isPlayerActive ||
              isDockedMini ||
              isExtracting ||
              (activeExtra.length === 0 && !isNativeSingleSports)
            ) {
              return null;
            }
            const totalCount = 1 + activeExtra.length;

            if (activeExtra.length === 0) {
              return (
                <div className="px-2.5 sm:px-4 py-1.5 bg-[#05060A] border-t border-white/[0.06] flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <Tv className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
                    <span className="text-[11px] sm:text-xs font-medium text-zinc-400 truncate">
                      {pickLang(lang, {
                        es: 'Multi-Partido · 1/4 pantallas',
                        ca: 'Multi-Partit · 1/4 pantalles',
                        en: 'Multi-Match · 1/4 screens',
                      })}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      triggerHaptic('light');
                      setQuickAddMatchOpen(true);
                    }}
                    className="min-h-11 px-3 rounded-xl bg-white/[0.07] hover:bg-white/[0.13] border border-white/[0.12] text-xs font-bold text-zinc-100 inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer active:scale-95 transition-all shrink-0"
                  >
                    <Plus className="w-3.5 h-3.5 text-[#A78BFA]" />
                    <span>
                      {pickLang(lang, {
                        es: 'Añadir partido',
                        ca: 'Afegir partit',
                        en: 'Add match',
                      })}
                    </span>
                  </button>
                </div>
              );
            }

            return (
              <div className="px-3 sm:px-4 py-2 bg-[var(--bg-surface)] border-t border-white/[0.08] flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                  <button
                    type="button"
                    onClick={() => {
                      triggerHaptic('light');
                      onSetMultiAudioSlot?.(0);
                    }}
                    className={`min-h-11 px-2.5 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition-all max-w-[180px] ${
                      activeAudioSlot === 0
                        ? 'bg-emerald-500/20 border border-emerald-400/60 text-emerald-300'
                        : 'bg-white/[0.05] border border-white/[0.08] text-zinc-300 hover:bg-white/[0.1]'
                    }`}
                  >
                    {activeAudioSlot === 0 && <Volume2 className="w-3 h-3 shrink-0" />}
                    <span className="truncate">P1 · {effectiveVideoState.title}</span>
                  </button>

                  {activeExtra.map((st, sIdx) => {
                    const slotNum = sIdx + 1;
                    const audioHere = activeAudioSlot === slotNum;
                    return (
                      <div
                        key={st.id || `${st.rawSourceUrl}-${sIdx}`}
                        className={`inline-flex items-center rounded-lg border overflow-hidden max-w-[200px] ${
                          audioHere
                            ? 'bg-emerald-500/20 border-emerald-400/60 text-emerald-200'
                            : 'bg-white/[0.05] border-white/[0.08] text-zinc-200'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => {
                            triggerHaptic('light');
                            onSetMultiAudioSlot?.(slotNum);
                          }}
                          className="min-h-11 px-2.5 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer hover:bg-white/[0.06] min-w-0"
                        >
                          {audioHere && <Volume2 className="w-3 h-3 shrink-0" />}
                          <span className="truncate">
                            P{slotNum + 1} · {st.title}
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            triggerHaptic('light');
                            onCloseSecondaryStream(sIdx);
                          }}
                          aria-label={pickLang(lang, {
                            es: `Cerrar Pantalla ${slotNum + 1}`,
                            ca: `Tancar Pantalla ${slotNum + 1}`,
                            en: `Close Screen ${slotNum + 1}`,
                          })}
                          className="min-h-11 px-1.5 text-zinc-400 hover:text-white hover:bg-rose-600/80 cursor-pointer transition-colors shrink-0"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </div>
                    );
                  })}
                </div>

                <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                  {totalCount < 4 && onAddSecondaryStream && (
                    <button
                      type="button"
                      onClick={() => {
                        triggerHaptic('light');
                        setQuickAddMatchOpen(true);
                      }}
                      className="min-h-11 px-3.5 rounded-full rtv-cta-primary text-xs font-bold inline-flex items-center gap-1 whitespace-nowrap cursor-pointer active:scale-95 transition-all"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>
                        {pickLang(lang, {
                          es: `Añadir partido (${totalCount}/4)`,
                          ca: `Afegir partit (${totalCount}/4)`,
                          en: `Add match (${totalCount}/4)`,
                        })}
                      </span>
                    </button>
                  )}
                  {totalCount === 2 && (
                    <button
                      type="button"
                      onClick={() => {
                        triggerHaptic('light');
                        onToggleSecondaryLayout();
                      }}
                      className="min-h-11 px-3.5 rounded-full bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.08] text-xs font-bold text-zinc-200 inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer active:scale-95 transition-all"
                    >
                      {activeExtra[0]?.layout === 'split' ? (
                        <PictureInPicture2 className="w-3.5 h-3.5" />
                      ) : (
                        <Columns2 className="w-3.5 h-3.5" />
                      )}
                      <span>
                        {activeExtra[0]?.layout === 'split'
                          ? pickLang(lang, { es: 'Esquina PiP', ca: 'Cantonada PiP', en: 'Corner PiP' })
                          : pickLang(lang, { es: 'Dividir 3/4', ca: 'Dividir 3/4', en: 'Split 3/4' })}
                      </span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      triggerHaptic('light');
                      if (onCloseAllSecondaryStreams) onCloseAllSecondaryStreams();
                      else onCloseSecondaryStream();
                    }}
                    className="min-h-11 px-3.5 rounded-full bg-white/[0.07] hover:bg-white/[0.14] border border-white/[0.12] text-xs font-bold text-zinc-200 whitespace-nowrap cursor-pointer active:scale-95 transition-all"
                  >
                    {pickLang(lang, {
                      es: `Cerrar Multi (${totalCount})`,
                      ca: `Tancar Multi (${totalCount})`,
                      en: `Close Multi (${totalCount})`,
                    })}
                  </button>
                </div>
              </div>
            );
          })()}
        </div>
      </div>

      {quickAddMatchOpen && onAddSecondaryStream && (
        <React.Suspense fallback={null}>
          <QuickAddMatchSheet
            isOpen={quickAddMatchOpen}
            onClose={() => setQuickAddMatchOpen(false)}
            lang={lang}
            currentPrimaryTitle={effectiveVideoState.title}
            currentPrimaryMatchId={activeSportsMatch?.eventId || activeSportsMatch?.fotmobMatchId || ''}
            secondaryStreams={secondaryStreams}
            activeAudioSlot={activeAudioSlot}
            onAddMatch={onAddSecondaryStream}
            onFocusSlot={(slot) => onSetMultiAudioSlot?.(slot)}
          />
        </React.Suspense>
      )}

      {lockNoticeToast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed top-17 left-1/2 -translate-x-1/2 z-[60] px-4 py-2.5 rounded-lg bg-[var(--bg-surface)]/95 border border-white/[0.08] text-zinc-100 text-xs font-semibold shadow-2xl flex items-center gap-2 pointer-events-none animate-fade-in"
        >
          <Lock className="w-3.5 h-3.5 text-[var(--brand-glow)] shrink-0" />
          <span>{lockNoticeToast}</span>
        </div>
      )}

      {queueAddedNotice && (
        <div className="fixed bottom-24 sm:bottom-6 left-1/2 -translate-x-1/2 z-[60] w-[calc(100%-1.5rem)] max-w-md px-4 py-2.5 rounded-lg bg-[var(--bg-surface)]/95 border border-white/[0.08] text-white text-xs shadow-[0_20px_50px_rgba(0,0,0,0.85)] flex items-center justify-between gap-3 animate-fade-in">
          <div className="flex items-center gap-2 min-w-0">
            <ListVideo className="w-4 h-4 text-[var(--brand-glow)] shrink-0" />
            <span className="font-medium break-words leading-snug">
              {pickLang(lang, {
                es: 'En la cola:',
                ca: 'A la cua:',
                en: 'Queued:',
              })}{' '}
              <strong className="text-white">{queueAddedNotice}</strong>
            </span>
          </div>
          <button
            type="button"
            onClick={onOpenRoomQueueView}
            className="min-h-10 px-4 rounded-full rtv-cta-primary text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer active:scale-95 transition-all"
          >
            {pickLang(lang, {
              es: `Ver Cola (${roomQueueLength})`,
              ca: `Veure Cua (${roomQueueLength})`,
              en: `View Queue (${roomQueueLength})`,
            })}
          </button>
        </div>
      )}

      <CinemaPlaybackDocks
        videoState={effectiveVideoState}
        lang={lang}
        isPlayerClosedLocally={isPlayerClosedLocally}
        isPlayerMinimized={isPlayerMinimized}
        isAutoImmersiveLandscape={isAutoImmersiveLandscape}
        isPlayerActive={isPlayerActive}
        isExtracting={isExtracting}
        extractionError={extractionError}
        activeSportsMatch={activeSportsMatch}
        showLiveMatchDock={showLiveMatchDock}
        activeMatchDetails={activeMatchDetails}
        loadingActiveMatchDetails={loadingActiveMatchDetails}
        loadingItemId={loadingItemId}
        activeMovieContext={activeMovieContext}
        isMoviePlaybackDockVisible={isMoviePlaybackDockVisible}
        isChannelGuideDockVisible={isChannelGuideDockVisible}
        tdtChannels={tdtChannels}
        onSelectTrack={(idx, seekSec) => {
          void onSelectTrack(idx, seekSec || 0);
        }}
        onRefreshMatchDetails={onRefreshMatchDetails}
        onCloseMatchDock={onCloseMatchDock}
        onShowMatchDock={onShowMatchDock}
        onSelectEpisode={onSelectEpisode}
        onSelectProviderEpisode={onSelectProviderEpisode}
        onSelectMovie={onSelectMovie}
        onSelectChannel={onSelectChannel}
        onReopenPlayer={onReopenPlayer}
        onStopRoomPlayback={onStopRoomPlayback}
        onClearExtractionError={onClearExtractionError}
      />
    </>
  );
};
