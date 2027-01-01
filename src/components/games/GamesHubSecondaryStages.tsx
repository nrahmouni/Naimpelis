import React from 'react';
import type {
  AppLanguage,
  BlackjackGameState,
  BoardClockMinutes,
  BoardCoord,
  BoardGameState,
  BoardGameType,
  ChessPromotionPiece,
  HeadSoccerInput,
  HeadSoccerOnlineState,
  HeadSoccerSimulation,
  HeadSoccerSkinId,
  Participant,
  PokerActionType,
  PokerGameState,
} from '../../types';
import {
  applyBoardMove,
  resetBoardGame,
  resignBoardGame,
  startBoardMatch,
} from '../../shared/boardGames';
import type { PartyColor, PartyGameState, PartyGameType } from '../../shared/partyGames';
import type { GameVoiceChatState } from '../../hooks/useGameVoiceChat';
import type { PartyOnlineAction } from '../PartyGamesStage';
import type { UnifiedGameId } from './GameLogos';
import { isPartyGame } from './useGamesHubController';
import { lazyWithRetry } from '../../utils/lazyWithRetry';

const RoomBoardGamePanel = lazyWithRetry(() =>
  import('../RoomBoardGamePanel').then((m) => ({ default: m.RoomBoardGamePanel }))
);
const PartyGamesStage = lazyWithRetry(() =>
  import('../PartyGamesStage').then((m) => ({ default: m.PartyGamesStage }))
);
const HeadSoccerStage = lazyWithRetry(() =>
  import('../HeadSoccerStage').then((m) => ({ default: m.HeadSoccerStage }))
);
const PokerHoldemStage = lazyWithRetry(() =>
  import('../PokerHoldemStage').then((m) => ({ default: m.PokerHoldemStage }))
);
const BlackjackStage = lazyWithRetry(() =>
  import('../BlackjackStage').then((m) => ({ default: m.BlackjackStage }))
);
const PenaltyShootoutStage = lazyWithRetry(() =>
  import('./PenaltyShootoutStage').then((m) => ({ default: m.PenaltyShootoutStage }))
);
const PingPongStage = lazyWithRetry(() =>
  import('./PingPongStage').then((m) => ({ default: m.PingPongStage }))
);
const SoccerPongStage = lazyWithRetry(() =>
  import('./SoccerPongStage').then((m) => ({ default: m.SoccerPongStage }))
);
const GyroArcadeStage = lazyWithRetry(() =>
  import('./GyroArcadeStage').then((m) => ({ default: m.GyroArcadeStage }))
);
const GyroMotionPackStage = lazyWithRetry(() =>
  import('./GyroMotionPackStage').then((m) => ({ default: m.GyroMotionPackStage }))
);
const ArcadePuzzleStage = lazyWithRetry(() =>
  import('./arcade/ArcadePuzzleStage').then((m) => ({ default: m.ArcadePuzzleStage }))
);
const ArcadeActionStage = lazyWithRetry(() =>
  import('./arcade/ArcadeActionStage').then((m) => ({ default: m.ArcadeActionStage }))
);
const ArcadeRetroStage = lazyWithRetry(() =>
  import('./arcade/ArcadeRetroStage').then((m) => ({ default: m.ArcadeRetroStage }))
);
const TvTriviaStage = lazyWithRetry(() =>
  import('./arcade/TvTriviaStage').then((m) => ({ default: m.TvTriviaStage }))
);
const Racing3DStage = lazyWithRetry(() =>
  import('./racing/Racing3DStage').then((m) => ({ default: m.Racing3DStage }))
);
const SmashSphereStage = lazyWithRetry(() =>
  import('./three/SmashSphereStage').then((m) => ({ default: m.SmashSphereStage }))
);
const MotionTvArenaStage = lazyWithRetry(() =>
  import('./motion/MotionTvArenaStage').then((m) => ({ default: m.MotionTvArenaStage }))
);
const AuraArStage = lazyWithRetry(() =>
  import('./AuraArStage').then((m) => ({ default: m.AuraArStage }))
);

interface GamesHubSecondaryStagesProps {
  selectedGame: UnifiedGameId;
  hubMode: 'offline' | 'online';
  lang: AppLanguage;
  roomId?: string;
  currentUser: Participant;
  participants: Participant[];
  isHost: boolean;
  muted: boolean;
  toggleMute: () => void;
  voiceChat?: GameVoiceChatState;
  roomHeadSoccerGame: HeadSoccerOnlineState | null;
  headSoccerSyncSnapshot: { seq: number; sim: HeadSoccerSimulation } | null;
  headSoccerPeerInput: { side: 0 | 1; input: HeadSoccerInput; seq: number } | null;
  roomPokerGame: PokerGameState | null;
  roomBlackjackGame: BlackjackGameState | null;
  roomPartyGame: PartyGameState | null;
  activeBoardState: BoardGameState | null;
  localBoardGame: BoardGameState | null;
  setLocalBoardGame: React.Dispatch<React.SetStateAction<BoardGameState | null>>;
  localMoveErr: string | null;
  setLocalMoveErr: React.Dispatch<React.SetStateAction<string | null>>;
  gameMoveError: string | null;
  makeOfflineBoardState: (gt: BoardGameType, humanColor?: 'w' | 'b') => BoardGameState;
  handleJoinOfflineBoardSeat: (side: 'w' | 'b' | 'spectate') => void;
  handleBackToGames: () => void;
  onStartRoomHeadSoccer?: () => void;
  onHeadSoccerJoinSeat?: (seatIndex: 0 | 1 | 'spectate') => void;
  onHeadSoccerSelectSkin?: (skinId: HeadSoccerSkinId) => void;
  onHeadSoccerStartMatch?: () => void;
  onHeadSoccerInput?: (side: 0 | 1, input: HeadSoccerInput) => void;
  onHeadSoccerSyncState?: (sim: HeadSoccerSimulation) => void;
  onHeadSoccerRematch?: () => void;
  onStartRoomPoker?: (botsEnabled?: boolean) => void;
  onPokerJoinSeat?: (seatIndex?: number | 'spectate') => void;
  onPokerToggleBots?: (botsEnabled: boolean) => void;
  onPokerStartMatch?: () => void;
  onPokerAction?: (action: PokerActionType, raiseTo?: number) => void;
  onPokerRebuy?: () => void;
  onStartRoomBlackjack?: () => void;
  onBlackjackJoinSeat?: (seatIndex?: number | 'spectate') => void;
  onBlackjackBet?: (
    op: { kind: 'add'; amount: number } | { kind: 'clear' } | { kind: 'rebet' } | { kind: 'rebuy' }
  ) => void;
  onBlackjackDeal?: () => void;
  onBlackjackAction?: (action: 'hit' | 'stand' | 'double' | 'split') => void;
  onBlackjackNewRound?: () => void;
  onStartRoomPartyGame?: (gt: PartyGameType) => void;
  onRoomPartyAction?: (
    action: PartyOnlineAction,
    opts?: { pieceId?: number; cardId?: string; chosenColor?: PartyColor; seatIndex?: number }
  ) => void;
  onStartRoomBoardGame?: (
    gt: BoardGameType,
    soloLocal?: boolean,
    clockMinutes?: BoardClockMinutes
  ) => void;
  onJoinBoardSeat?: (side: 'w' | 'b' | 'spectate') => void;
  onStartBoardMatch?: () => void;
  onMoveBoardGame?: (from: BoardCoord, to: BoardCoord, promo?: ChessPromotionPiece) => void;
  onResignBoardGame?: () => void;
  onResetBoardGame?: (opts?: {
    gameType?: BoardGameType;
    swapColors?: boolean;
    clockMinutes?: BoardClockMinutes;
  }) => void;
}

export const GamesHubSecondaryStages: React.FC<GamesHubSecondaryStagesProps> = ({
  selectedGame,
  hubMode,
  lang,
  roomId = '',
  currentUser,
  participants,
  isHost,
  muted,
  toggleMute,
  voiceChat,
  roomHeadSoccerGame,
  headSoccerSyncSnapshot,
  headSoccerPeerInput,
  roomPokerGame,
  roomBlackjackGame,
  roomPartyGame,
  activeBoardState,
  localBoardGame,
  setLocalBoardGame,
  localMoveErr,
  setLocalMoveErr,
  gameMoveError,
  makeOfflineBoardState,
  handleJoinOfflineBoardSeat,
  handleBackToGames,
  onStartRoomHeadSoccer,
  onHeadSoccerJoinSeat,
  onHeadSoccerSelectSkin,
  onHeadSoccerStartMatch,
  onHeadSoccerInput,
  onHeadSoccerSyncState,
  onHeadSoccerRematch,
  onStartRoomPoker,
  onPokerJoinSeat,
  onPokerToggleBots,
  onPokerStartMatch,
  onPokerAction,
  onPokerRebuy,
  onStartRoomBlackjack,
  onBlackjackJoinSeat,
  onBlackjackBet,
  onBlackjackDeal,
  onBlackjackAction,
  onBlackjackNewRound,
  onStartRoomPartyGame,
  onRoomPartyAction,
  onStartRoomBoardGame,
  onJoinBoardSeat,
  onStartBoardMatch,
  onMoveBoardGame,
  onResignBoardGame,
  onResetBoardGame,
}) => {
  if (selectedGame === 'auraar') {
    return (
      <React.Suspense
        fallback={
          <div className="w-full h-[560px] rounded-2xl bg-[#040712] border border-cyan-400/20 flex items-center justify-center text-xs font-bold text-cyan-200">
            Iniciando AURA AR 3.0 PRO...
          </div>
        }
      >
        <AuraArStage lang={lang} onBack={handleBackToGames} />
      </React.Suspense>
    );
  }

  if (selectedGame === 'motiontv') {
    return (
      <React.Suspense
        fallback={
          <div className="w-full h-[540px] rounded-xl bg-[#050812] border border-white/10 flex items-center justify-center text-xs font-bold text-cyan-200">
            Iniciando Riffan Motion Arena AR...
          </div>
        }
      >
        <MotionTvArenaStage
          lang={lang}
          userName={currentUser.name}
          onClose={handleBackToGames}
        />
      </React.Suspense>
    );
  }

  if (selectedGame === 'penalty') {
    return (
      <PenaltyShootoutStage
        lang={lang}
        roomId={roomId}
        userName={currentUser.name}
        onClose={handleBackToGames}
      />
    );
  }

  if (selectedGame === 'pingpong') {
    return (
      <PingPongStage
        lang={lang}
        roomId={roomId}
        userName={currentUser.name}
        onClose={handleBackToGames}
      />
    );
  }

  if (selectedGame === 'soccerpong') {
    return (
      <SoccerPongStage
        lang={lang}
        roomId={roomId}
        userName={currentUser.name}
        onClose={handleBackToGames}
      />
    );
  }

  if (selectedGame === 'gyrohockey' || selectedGame === 'gyrospace') {
    return (
      <GyroArcadeStage
        gameId={selectedGame}
        lang={lang}
        roomId={roomId}
        userName={currentUser.name}
        onClose={handleBackToGames}
      />
    );
  }

  if (selectedGame === 'gyrobowling' || selectedGame === 'gyrotennis' || selectedGame === 'gyrolab') {
    return (
      <GyroMotionPackStage
        gameId={selectedGame}
        lang={lang}
        roomId={roomId}
        userName={currentUser.name}
        onClose={handleBackToGames}
      />
    );
  }

  if (selectedGame === 'tetris' || selectedGame === 'hextris' || selectedGame === 'game2048') {
    return <ArcadePuzzleStage gameId={selectedGame} lang={lang} mutedOverride={muted} />;
  }

  if (selectedGame === 'pacman' || selectedGame === 'bomberman' || selectedGame === 'flappy') {
    return (
      <ArcadeActionStage
        gameId={selectedGame}
        lang={lang}
        roomId={roomId}
        userName={currentUser.name}
        mutedOverride={muted}
      />
    );
  }

  if (selectedGame === 'arkanoid' || selectedGame === 'invaders' || selectedGame === 'hexgl') {
    return (
      <ArcadeRetroStage
        gameId={selectedGame}
        lang={lang}
        roomId={roomId}
        userName={currentUser.name}
        mutedOverride={muted}
      />
    );
  }

  if (selectedGame === 'tvtrivia') {
    return <TvTriviaStage lang={lang} mutedOverride={muted} />;
  }

  if (selectedGame === 'racing3d') {
    return (
      <React.Suspense
        fallback={
          <div className="w-full h-[520px] rounded-xl bg-[#070a14] border border-white/10 flex items-center justify-center text-xs font-bold text-zinc-300">
            Cargando motor 3D WebGL...
          </div>
        }
      >
        <Racing3DStage
          lang={lang}
          roomId={roomId}
          userName={currentUser.name}
          onClose={handleBackToGames}
        />
      </React.Suspense>
    );
  }

  if (selectedGame === 'sms3d') {
    return (
      <React.Suspense
        fallback={
          <div className="w-full h-[520px] rounded-xl bg-[#05050a] border border-white/10 flex items-center justify-center text-xs font-bold text-zinc-300">
            Cargando SmashSphere 3D WebGL...
          </div>
        }
      >
        <SmashSphereStage
          lang={lang}
          onGameOver={(finalScore) => {
            // No-op hook: puede conectarse a un sistema de puntuaciones global más adelante
          }}
        />
      </React.Suspense>
    );
  }

  if (selectedGame === 'headsoccer') {
    return (
      <HeadSoccerStage
        key={`headsoccer-${hubMode}`}
        lang={lang}
        currentUser={currentUser}
        participants={participants}
        headSoccerState={hubMode === 'offline' ? null : roomHeadSoccerGame}
        latestSyncSnapshot={headSoccerSyncSnapshot}
        remotePeerInput={headSoccerPeerInput}
        isOffline={hubMode === 'offline'}
        isHost={isHost}
        voiceChat={voiceChat}
        mutedOverride={muted}
        onStartOnline={() => onStartRoomHeadSoccer?.()}
        onJoinSeatOnline={onHeadSoccerJoinSeat}
        onSelectSkinOnline={onHeadSoccerSelectSkin}
        onStartMatchOnline={onHeadSoccerStartMatch}
        onSendInputOnline={onHeadSoccerInput}
        onSendSyncStateOnline={onHeadSoccerSyncState}
        onRematchOnline={onHeadSoccerRematch}
      />
    );
  }

  if (selectedGame === 'poker') {
    return (
      <PokerHoldemStage
        key={`poker-${hubMode}`}
        lang={lang}
        currentUser={currentUser}
        participants={participants}
        pokerState={hubMode === 'offline' ? null : roomPokerGame}
        isOffline={hubMode === 'offline'}
        isHost={isHost}
        voiceChat={voiceChat}
        mutedOverride={muted}
        onStartOnline={onStartRoomPoker}
        onJoinSeatOnline={onPokerJoinSeat}
        onToggleBotsOnline={onPokerToggleBots}
        onStartMatchOnline={onPokerStartMatch}
        onActionOnline={onPokerAction}
        onRebuyOnline={onPokerRebuy}
      />
    );
  }

  if (selectedGame === 'blackjack') {
    return (
      <BlackjackStage
        key={`blackjack-${hubMode}`}
        lang={lang}
        currentUser={currentUser}
        participants={participants}
        blackjackState={hubMode === 'offline' ? null : roomBlackjackGame}
        isOffline={hubMode === 'offline'}
        isHost={isHost}
        voiceChat={voiceChat}
        mutedOverride={muted}
        onStartOnline={() => onStartRoomBlackjack?.()}
        onJoinSeatOnline={onBlackjackJoinSeat}
        onBetOnline={onBlackjackBet}
        onDealOnline={onBlackjackDeal}
        onActionOnline={onBlackjackAction}
        onNewRoundOnline={onBlackjackNewRound}
      />
    );
  }

  if (isPartyGame(selectedGame)) {
    return (
      <PartyGamesStage
        key={`${selectedGame}-${hubMode}`}
        lang={lang}
        currentUser={currentUser}
        participants={participants}
        partyGameState={hubMode === 'offline' ? null : roomPartyGame}
        isOffline={hubMode === 'offline'}
        isHost={isHost}
        fullScreenMode={true}
        voiceChat={voiceChat}
        initialOfflineGameType={hubMode === 'offline' ? selectedGame : null}
        hideHeaderChrome={true}
        hideVoiceBar={true}
        mutedOverride={muted}
        onToggleMuteOverride={toggleMute}
        onStartOnline={onStartRoomPartyGame}
        onOnlineAction={onRoomPartyAction}
        onCloseOnline={handleBackToGames}
      />
    );
  }

  if (hubMode === 'offline') {
    return (
      <RoomBoardGamePanel
        key={`${selectedGame}-offline`}
        gameState={localBoardGame}
        currentUser={currentUser}
        lang={lang}
        moveError={localMoveErr}
        isOnlineRoom={false}
        isHost={true}
        fullScreenMode={true}
        hideGameSwitcher={true}
        hideVoiceBar={true}
        mutedOverride={muted}
        onToggleMuteOverride={toggleMute}
        onStartGame={(gt) => setLocalBoardGame(makeOfflineBoardState(gt, 'w'))}
        onJoinSeat={handleJoinOfflineBoardSeat}
        onStartMatch={() => setLocalBoardGame((curr) => (curr ? startBoardMatch(curr) : curr))}
        onMove={(from, to, promo) => {
          if (!localBoardGame || localBoardGame.status !== 'playing') return;
          const activeSeat = localBoardGame.players[localBoardGame.turn];
          if (activeSeat?.userId !== currentUser.id) return;
          const res = applyBoardMove(localBoardGame, currentUser.id, from, to, promo || 'Q');
          if (!res.ok) {
            setLocalMoveErr(res.error);
            return;
          }
          setLocalMoveErr(null);
          setLocalBoardGame(res.state);
        }}
        onResign={() => {
          if (!localBoardGame) return;
          const resigned = resignBoardGame(localBoardGame, currentUser.id);
          if (resigned) setLocalBoardGame(resigned);
        }}
        onReset={(opts) => {
          if (!localBoardGame) return;
          setLocalMoveErr(null);
          setLocalBoardGame(resetBoardGame(localBoardGame, opts));
        }}
        onCloseGame={handleBackToGames}
      />
    );
  }

  return (
    <RoomBoardGamePanel
      key={`${selectedGame}-online`}
      gameState={activeBoardState}
      currentUser={currentUser}
      lang={lang}
      moveError={gameMoveError}
      voiceChat={voiceChat}
      isOnlineRoom={true}
      isHost={isHost}
      fullScreenMode={true}
      hideGameSwitcher={true}
      hideVoiceBar={true}
      mutedOverride={muted}
      onToggleMuteOverride={toggleMute}
      onStartGame={(gt, solo, clockMin) => onStartRoomBoardGame?.(gt, solo, clockMin)}
      onJoinSeat={(side) => onJoinBoardSeat?.(side)}
      onStartMatch={onStartBoardMatch}
      onMove={(from, to, promo) => onMoveBoardGame?.(from, to, promo)}
      onResign={() => onResignBoardGame?.()}
      onReset={(opts) => onResetBoardGame?.(opts)}
      onCloseGame={handleBackToGames}
    />
  );
};
