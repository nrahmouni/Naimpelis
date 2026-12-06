import { useMemo } from 'react';
import { socketService } from '../services/socket';
import type {
  BoardClockMinutes,
  BoardCoord,
  BoardGameType,
  ChapasFlagId,
  ChapasShotInput,
  ChapasTeamId,
  ChessPromotionPiece,
  HeadSoccerInput,
  HeadSoccerSimulation,
  HeadSoccerSkinId,
  PartyColor,
  PartyGameType,
  PinturilloStroke,
  PokerActionType,
  PoolDifficulty,
  PoolPocketId,
  PoolShotInput,
  RoomGameInviteType,
} from '../shared/protocol';

export function useRoomGameActions() {
  return useMemo(
    () => ({
      onStartBoardGame: (
        gameType: BoardGameType,
        soloLocal = false,
        clockMinutes: BoardClockMinutes = 0
      ) => socketService.startBoardGame(gameType, soloLocal, clockMinutes),
      onJoinBoardSeat: (side: 'w' | 'b' | 'spectate') => socketService.joinGameSeat(side),
      onStartBoardMatch: () => socketService.startBoardMatch(),
      onMoveBoardPiece: (
        from: BoardCoord,
        to: BoardCoord,
        promotionPiece?: ChessPromotionPiece
      ) => socketService.sendGameMove(from, to, promotionPiece),
      onResignBoardGame: () => socketService.resignBoardGame(),
      onResetBoardGame: (opts?: {
        gameType?: BoardGameType;
        swapColors?: boolean;
        clockMinutes?: BoardClockMinutes;
      }) => socketService.resetBoardGame(opts),
      onCloseBoardGame: () => socketService.closeBoardGame(),

      onStartPartyGame: (gameType: PartyGameType) => socketService.startPartyGame(gameType),
      onPartyGameAction: (
        action:
          | 'roll_dice'
          | 'move_piece'
          | 'play_card'
          | 'draw_card'
          | 'pass_turn'
          | 'call_uno'
          | 'catch_uno'
          | 'accept_wild4'
          | 'challenge_wild4'
          | 'join_seat'
          | 'start_match'
          | 'rematch',
        opts?: { pieceId?: number; cardId?: string; chosenColor?: PartyColor; seatIndex?: number }
      ) => socketService.sendPartyGameAction(action, opts),
      onClosePartyGame: () => socketService.closePartyGame(),

      onStartPinturillo: () => socketService.startPinturillo(),
      onStartPinturilloMatch: () => socketService.startPinturilloMatch(),
      onPickPinturilloWord: (wordId: string) => socketService.pickPinturilloWord(wordId),
      onSendPinturilloStroke: (stroke: PinturilloStroke) =>
        socketService.sendPinturilloStroke(stroke),
      onUndoPinturilloStroke: () => socketService.undoPinturilloStroke(),
      onClearPinturilloCanvas: () => socketService.clearPinturilloCanvas(),
      onSendPinturilloGuess: (text: string) => socketService.sendPinturilloGuess(text),
      onRematchPinturillo: () => socketService.rematchPinturillo(),
      onClosePinturillo: () => socketService.closePinturillo(),

      onStartPool: (difficulty?: PoolDifficulty) => socketService.startPoolGame(difficulty),
      onStartPoolMatch: () => socketService.startPoolMatch(),
      onJoinPoolSeat: (seatIndex: 0 | 1 | 'spectate') => socketService.joinPoolSeat(seatIndex),
      onCallPoolPocket: (pocketId: PoolPocketId) => socketService.callPoolPocket(pocketId),
      onPlacePoolCueBall: (x: number, y: number) => socketService.placePoolCueBall(x, y),
      onTakePoolShot: (shot: PoolShotInput) => socketService.takePoolShot(shot),
      onSyncPoolChecksum: (turnNumber: number, checksum: number) =>
        socketService.syncPoolChecksum(turnNumber, checksum),
      onForfeitPool: () => socketService.forfeitPoolGame(),
      onRematchPool: () => socketService.rematchPoolGame(),
      onClosePool: () => socketService.closePoolGame(),

      onStartChapas: (opts?: { botsEnabled?: boolean }) => socketService.startChapasGame(opts),
      onJoinChapasSeat: (seatIndex: 0 | 1 | 2 | 3 | 'spectate') =>
        socketService.joinChapasSeat(seatIndex),
      onUpdateChapasTeam: (team: ChapasTeamId, flag: ChapasFlagId) =>
        socketService.updateChapasTeam(team, flag),
      onToggleChapasBots: (botsEnabled: boolean) => socketService.toggleChapasBots(botsEnabled),
      onStartChapasMatch: () => socketService.startChapasMatch(),
      onShootChapasCap: (shot: ChapasShotInput) => socketService.shootChapasCap(shot),
      onForfeitChapas: () => socketService.forfeitChapasGame(),
      onRematchChapas: () => socketService.rematchChapasGame(),
      onCloseChapas: () => socketService.closeChapasGame(),

      onStartHeadSoccer: () => socketService.startHeadSoccerGame(),
      onJoinHeadSoccerSeat: (seatIndex: 0 | 1 | 'spectate') =>
        socketService.joinHeadSoccerSeat(seatIndex),
      onSelectHeadSoccerSkin: (skinId: HeadSoccerSkinId) =>
        socketService.selectHeadSoccerSkin(skinId),
      onStartHeadSoccerMatch: () => socketService.startHeadSoccerMatch(),
      onSendHeadSoccerInput: (side: 0 | 1, input: HeadSoccerInput) =>
        socketService.sendHeadSoccerInput(side, input),
      onSendHeadSoccerSync: (sim: HeadSoccerSimulation) =>
        socketService.sendHeadSoccerSyncState(sim),
      onRematchHeadSoccer: () => socketService.rematchHeadSoccerGame(),
      onCloseHeadSoccer: () => socketService.closeHeadSoccerGame(),

      onStartPoker: (botsEnabled = true) => socketService.startPokerGame(botsEnabled),
      onJoinPokerSeat: (seatIndex?: number | 'spectate') => socketService.joinPokerSeat(seatIndex),
      onTogglePokerBots: (botsEnabled: boolean) => socketService.togglePokerBots(botsEnabled),
      onStartPokerMatch: () => socketService.startPokerMatch(),
      onPokerAction: (action: PokerActionType, raiseTo?: number) =>
        socketService.sendPokerAction(action, raiseTo),
      onRebuyPoker: () => socketService.rebuyPokerChips(),
      onClosePoker: () => socketService.closePokerGame(),

      onStartBlackjack: () => socketService.startBlackjackGame(),
      onJoinBlackjackSeat: (seatIndex?: number | 'spectate') =>
        socketService.joinBlackjackSeat(seatIndex),
      onBlackjackBet: (
        op: { kind: 'add'; amount: number } | { kind: 'clear' } | { kind: 'rebet' } | { kind: 'rebuy' }
      ) => socketService.placeBlackjackBet(op),
      onDealBlackjack: () => socketService.dealBlackjack(),
      onBlackjackAction: (action: 'hit' | 'stand' | 'double' | 'split') =>
        socketService.sendBlackjackAction(action),
      onNewBlackjackRound: () => socketService.newBlackjackRound(),
      onCloseBlackjack: () => socketService.closeBlackjackGame(),

      onSwitchRoomGame: (targetGame: RoomGameInviteType) =>
        socketService.switchRoomGame(targetGame),
      onRespondGameInvite: (
        gameType: RoomGameInviteType,
        response: 'accepted' | 'declined',
        inviteId?: string
      ) => socketService.respondToGameInvite(gameType, response, inviteId),
    }),
    []
  );
}

export type RoomGameActions = ReturnType<typeof useRoomGameActions>;
