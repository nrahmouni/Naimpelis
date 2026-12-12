import { useMemo } from 'react';
import { socketService } from '../services/socket';
import type { GamesHubSectionProps } from '../components/games/gamesHubTypes';
import type { UnifiedGameId } from '../components/games/GameLogos';
import type { PartyColor, PartyGameType } from '../shared/partyGames';
import type { PartyOnlineAction } from '../components/PartyGamesStage';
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
  PinturilloStroke,
  PokerActionType,
  PoolDifficulty,
  PoolPocketId,
  PoolShotInput,
} from '../types';

export type RoomGameActionHandlers = Pick<
  GamesHubSectionProps,
  | 'onSwitchRoomGame'
  | 'onStartRoomBoardGame'
  | 'onJoinBoardSeat'
  | 'onStartBoardMatch'
  | 'onMoveBoardGame'
  | 'onResignBoardGame'
  | 'onResetBoardGame'
  | 'onCloseBoardGame'
  | 'onStartRoomPartyGame'
  | 'onRoomPartyAction'
  | 'onCloseRoomPartyGame'
  | 'onStartRoomPinturillo'
  | 'onStartPinturilloMatch'
  | 'onPinturilloPickWord'
  | 'onPinturilloStroke'
  | 'onPinturilloUndo'
  | 'onPinturilloClear'
  | 'onPinturilloGuess'
  | 'onPinturilloRematch'
  | 'onCloseRoomPinturillo'
  | 'onStartRoomPool'
  | 'onStartPoolMatch'
  | 'onPoolJoinSeat'
  | 'onPoolCallPocket'
  | 'onPoolPlaceCue'
  | 'onPoolTakeShot'
  | 'onPoolSyncChecksum'
  | 'onPoolForfeit'
  | 'onPoolRematch'
  | 'onCloseRoomPool'
  | 'onStartRoomChapas'
  | 'onChapasJoinSeat'
  | 'onChapasUpdateTeam'
  | 'onChapasToggleBots'
  | 'onChapasStartMatch'
  | 'onChapasShoot'
  | 'onChapasForfeit'
  | 'onChapasRematch'
  | 'onCloseRoomChapas'
  | 'onStartRoomHeadSoccer'
  | 'onHeadSoccerJoinSeat'
  | 'onHeadSoccerSelectSkin'
  | 'onHeadSoccerStartMatch'
  | 'onHeadSoccerInput'
  | 'onHeadSoccerSyncState'
  | 'onHeadSoccerRematch'
  | 'onCloseRoomHeadSoccer'
  | 'onStartRoomPoker'
  | 'onPokerJoinSeat'
  | 'onPokerToggleBots'
  | 'onPokerStartMatch'
  | 'onPokerAction'
  | 'onPokerRebuy'
  | 'onCloseRoomPoker'
  | 'onStartRoomBlackjack'
  | 'onBlackjackJoinSeat'
  | 'onBlackjackBet'
  | 'onBlackjackDeal'
  | 'onBlackjackAction'
  | 'onBlackjackNewRound'
  | 'onCloseRoomBlackjack'
>;

export function useRoomGameActions(): RoomGameActionHandlers {
  return useMemo<RoomGameActionHandlers>(
    () => ({
      onSwitchRoomGame: (game: UnifiedGameId) => {
        socketService.sendGameAction('GAME_SWITCH', { gameType: game });
      },

      // Board games (Chess, Checkers, Connect4, etc.)
      onStartRoomBoardGame: (
        gameType: BoardGameType,
        soloLocal?: boolean,
        clockMinutes?: BoardClockMinutes
      ) => {
        socketService.sendGameAction('BOARD_GAME_START', {
          gameType,
          soloLocal: Boolean(soloLocal),
          clockMinutes,
        });
      },
      onJoinBoardSeat: (side: 'w' | 'b' | 'spectate') => {
        socketService.sendGameAction('BOARD_GAME_JOIN_SEAT', { side });
      },
      onStartBoardMatch: () => {
        socketService.sendGameAction('BOARD_GAME_START_MATCH');
      },
      onMoveBoardGame: (from: BoardCoord, to: BoardCoord, promotion?: ChessPromotionPiece) => {
        socketService.sendGameAction('BOARD_GAME_MOVE', { from, to, promotion });
      },
      onResignBoardGame: () => {
        socketService.sendGameAction('BOARD_GAME_RESIGN');
      },
      onResetBoardGame: (opts?: {
        gameType?: BoardGameType;
        swapColors?: boolean;
        clockMinutes?: BoardClockMinutes;
      }) => {
        socketService.sendGameAction('BOARD_GAME_RESET', opts || {});
      },
      onCloseBoardGame: () => {
        socketService.sendGameAction('BOARD_GAME_CLOSE');
      },

      // Party games (Parchís, UNO, Oca, etc.)
      onStartRoomPartyGame: (gameType: PartyGameType) => {
        socketService.sendGameAction('PARTY_GAME_START', { gameType });
      },
      onRoomPartyAction: (
        action: PartyOnlineAction,
        opts?: { pieceId?: number; cardId?: string; chosenColor?: PartyColor; seatIndex?: number }
      ) => {
        socketService.sendGameAction('PARTY_GAME_ACTION', { action, ...(opts || {}) });
      },
      onCloseRoomPartyGame: () => {
        socketService.sendGameAction('PARTY_GAME_CLOSE');
      },

      // Pinturillo
      onStartRoomPinturillo: () => {
        socketService.sendGameAction('PINTURILLO_START');
      },
      onStartPinturilloMatch: () => {
        socketService.sendGameAction('PINTURILLO_START_MATCH');
      },
      onPinturilloPickWord: (wordId: string) => {
        socketService.sendGameAction('PINTURILLO_PICK_WORD', { wordId });
      },
      onPinturilloStroke: (stroke: PinturilloStroke) => {
        socketService.sendGameAction('PINTURILLO_STROKE', { stroke });
      },
      onPinturilloUndo: () => {
        socketService.sendGameAction('PINTURILLO_UNDO');
      },
      onPinturilloClear: () => {
        socketService.sendGameAction('PINTURILLO_CLEAR');
      },
      onPinturilloGuess: (text: string) => {
        socketService.sendGameAction('PINTURILLO_GUESS', { text });
      },
      onPinturilloRematch: () => {
        socketService.sendGameAction('PINTURILLO_REMATCH');
      },
      onCloseRoomPinturillo: () => {
        socketService.sendGameAction('PINTURILLO_CLOSE');
      },

      // 8-Ball Pool
      onStartRoomPool: (difficulty?: PoolDifficulty) => {
        socketService.sendGameAction('POOL_START', { difficulty });
      },
      onStartPoolMatch: () => {
        socketService.sendGameAction('POOL_START_MATCH');
      },
      onPoolJoinSeat: (seatIndex: 0 | 1 | 'spectate') => {
        socketService.sendGameAction('POOL_JOIN_SEAT', { seatIndex });
      },
      onPoolCallPocket: (pocketId: PoolPocketId) => {
        socketService.sendGameAction('POOL_CALL_POCKET', { pocketId });
      },
      onPoolPlaceCue: (x: number, y: number) => {
        socketService.sendGameAction('POOL_PLACE_CUE', { x, y });
      },
      onPoolTakeShot: (shot: PoolShotInput) => {
        socketService.sendGameAction('POOL_TAKE_SHOT', { shot });
      },
      onPoolSyncChecksum: (turnNumber: number, checksum: number) => {
        socketService.sendGameAction('POOL_SYNC_CHECKSUM', { turnNumber, checksum });
      },
      onPoolForfeit: () => {
        socketService.sendGameAction('POOL_FORFEIT');
      },
      onPoolRematch: () => {
        socketService.sendGameAction('POOL_REMATCH');
      },
      onCloseRoomPool: () => {
        socketService.sendGameAction('POOL_CLOSE');
      },

      // Fútbol Chapas
      onStartRoomChapas: (opts?: { botsEnabled?: boolean }) => {
        socketService.sendGameAction('CHAPAS_START', opts || {});
      },
      onChapasJoinSeat: (seatIndex: 0 | 1 | 2 | 3 | 'spectate') => {
        socketService.sendGameAction('CHAPAS_JOIN_SEAT', { seatIndex });
      },
      onChapasUpdateTeam: (team: ChapasTeamId, flag: ChapasFlagId) => {
        socketService.sendGameAction('CHAPAS_UPDATE_TEAM', { team, flag });
      },
      onChapasToggleBots: (botsEnabled: boolean) => {
        socketService.sendGameAction('CHAPAS_TOGGLE_BOTS', { botsEnabled });
      },
      onChapasStartMatch: () => {
        socketService.sendGameAction('CHAPAS_START_MATCH');
      },
      onChapasShoot: (shot: ChapasShotInput) => {
        socketService.sendGameAction('CHAPAS_SHOOT', { shot });
      },
      onChapasForfeit: () => {
        socketService.sendGameAction('CHAPAS_FORFEIT');
      },
      onChapasRematch: () => {
        socketService.sendGameAction('CHAPAS_REMATCH');
      },
      onCloseRoomChapas: () => {
        socketService.sendGameAction('CHAPAS_CLOSE');
      },

      // Head Soccer
      onStartRoomHeadSoccer: () => {
        socketService.sendGameAction('HEADSOCCER_START');
      },
      onHeadSoccerJoinSeat: (seatIndex: 0 | 1 | 'spectate') => {
        socketService.sendGameAction('HEADSOCCER_JOIN_SEAT', { seatIndex });
      },
      onHeadSoccerSelectSkin: (skinId: HeadSoccerSkinId) => {
        socketService.sendGameAction('HEADSOCCER_SELECT_SKIN', { skinId });
      },
      onHeadSoccerStartMatch: () => {
        socketService.sendGameAction('HEADSOCCER_START_MATCH');
      },
      onHeadSoccerInput: (side: 0 | 1, input: HeadSoccerInput) => {
        socketService.sendGameAction('HEADSOCCER_INPUT', { side, input });
      },
      onHeadSoccerSyncState: (sim: HeadSoccerSimulation) => {
        socketService.sendGameAction('HEADSOCCER_SYNC_STATE', { sim });
      },
      onHeadSoccerRematch: () => {
        socketService.sendGameAction('HEADSOCCER_REMATCH');
      },
      onCloseRoomHeadSoccer: () => {
        socketService.sendGameAction('HEADSOCCER_CLOSE');
      },

      // Poker Hold'em
      onStartRoomPoker: (botsEnabled?: boolean) => {
        socketService.sendGameAction('POKER_START', { botsEnabled: Boolean(botsEnabled) });
      },
      onPokerJoinSeat: (seatIndex?: number | 'spectate') => {
        socketService.sendGameAction('POKER_JOIN_SEAT', { seatIndex });
      },
      onPokerToggleBots: (botsEnabled: boolean) => {
        socketService.sendGameAction('POKER_TOGGLE_BOTS', { botsEnabled });
      },
      onPokerStartMatch: () => {
        socketService.sendGameAction('POKER_START_MATCH');
      },
      onPokerAction: (action: PokerActionType, raiseTo?: number) => {
        socketService.sendGameAction('POKER_ACTION', { action, raiseTo });
      },
      onPokerRebuy: () => {
        socketService.sendGameAction('POKER_REBUY');
      },
      onCloseRoomPoker: () => {
        socketService.sendGameAction('POKER_CLOSE');
      },

      // Blackjack
      onStartRoomBlackjack: () => {
        socketService.sendGameAction('BLACKJACK_START');
      },
      onBlackjackJoinSeat: (seatIndex?: number | 'spectate') => {
        socketService.sendGameAction('BLACKJACK_JOIN_SEAT', { seatIndex });
      },
      onBlackjackBet: (
        op:
          | { kind: 'add'; amount: number }
          | { kind: 'clear' }
          | { kind: 'rebet' }
          | { kind: 'rebuy' }
      ) => {
        socketService.sendGameAction('BLACKJACK_BET', { op });
      },
      onBlackjackDeal: () => {
        socketService.sendGameAction('BLACKJACK_DEAL');
      },
      onBlackjackAction: (action: 'hit' | 'stand' | 'double' | 'split') => {
        socketService.sendGameAction('BLACKJACK_ACTION', { action });
      },
      onBlackjackNewRound: () => {
        socketService.sendGameAction('BLACKJACK_NEW_ROUND');
      },
      onCloseRoomBlackjack: () => {
        socketService.sendGameAction('BLACKJACK_CLOSE');
      },
    }),
    []
  );
}
