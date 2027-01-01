import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useBackInterceptor } from '../lib/backInterceptor';
import { setPremiumGameLink, usePremiumGameLink } from '../shared/premiumGameLinks';
import {
  AlertCircle,
  ArrowLeft,
  Bot,
  Check,
  ChevronDown,
  Loader2,
  Mic,
  MicOff,
  PhoneCall,
  PhoneOff,
  Share2,
  Shuffle,
  Users,
} from 'lucide-react';
import { lazyWithRetry } from '../utils/lazyWithRetry';

const PinturilloStage = lazyWithRetry(() =>
  import('./PinturilloStage').then((m) => ({ default: m.PinturilloStage }))
);
const Pool8BallStage = lazyWithRetry(() =>
  import('./Pool8BallStage').then((m) => ({ default: m.Pool8BallStage }))
);
const FutbolChapasStage = lazyWithRetry(() =>
  import('./FutbolChapasStage').then((m) => ({ default: m.FutbolChapasStage }))
);
import {
  GameFloatingReactionToast,
  GameMuteButton,
  GameReactionButton,
  useGameFloatingReaction,
  useGameSoundMute,
} from './games/GameEffects';
import { VoiceWaveBars } from './games/GameVoiceBar';
import { GamesHubLobby } from './games/GamesHubLobby';
import { RiffanOriginalsCollection } from './games/RiffanOriginalsCollection';
import { GamesHubSecondaryStages } from './games/GamesHubSecondaryStages';
import type { GamesHubSectionProps } from './games/gamesHubTypes';
import {
  GameSwitcherModal,
  GAME_SIGNATURES,
  getGamesHubTitleMap,
  getGameSwitcherOptions,
} from './games/GameSwitcherModal';
import {
  useGamesHubController,
  isBoardGameId,
  isPartyGame,
} from './games/useGamesHubController';
import { pickLang } from '../utils/i18n';
import { triggerHaptic } from '../utils/haptics';

export const LegacyGamesHubSection: React.FC<GamesHubSectionProps> = ({
  lang,
  roomId = '',
  currentUser,
  participants,
  roomBoardGame,
  roomPartyGame,
  roomPinturilloGame = null,
  roomPoolGame = null,
  roomChapasGame = null,
  roomHeadSoccerGame = null,
  headSoccerSyncSnapshot = null,
  headSoccerPeerInput = null,
  roomPokerGame = null,
  roomBlackjackGame = null,
  matchResponses = null,
  gameMoveError = null,
  isHost = false,
  voiceChat,
  requestedGameOpen = null,
  onSelectedGameChange,
  onSwitchRoomGame,
  onStartRoomBoardGame,
  onJoinBoardSeat,
  onStartBoardMatch,
  onMoveBoardGame,
  onResignBoardGame,
  onResetBoardGame,
  onCloseBoardGame,
  onStartRoomPartyGame,
  onRoomPartyAction,
  onCloseRoomPartyGame,
  onStartRoomPinturillo,
  onStartPinturilloMatch,
  onPinturilloPickWord,
  onPinturilloStroke,
  onPinturilloUndo,
  onPinturilloClear,
  onPinturilloGuess,
  onPinturilloRematch,
  onCloseRoomPinturillo,
  onStartRoomPool,
  onStartPoolMatch,
  onPoolJoinSeat,
  onPoolCallPocket,
  onPoolPlaceCue,
  onPoolTakeShot,
  onPoolSyncChecksum,
  onPoolForfeit,
  onPoolRematch,
  onCloseRoomPool,
  onStartRoomChapas,
  onChapasJoinSeat,
  onChapasUpdateTeam,
  onChapasToggleBots,
  onChapasStartMatch,
  onChapasShoot,
  onChapasForfeit,
  onChapasRematch,
  onCloseRoomChapas,
  onStartRoomHeadSoccer,
  onHeadSoccerJoinSeat,
  onHeadSoccerSelectSkin,
  onHeadSoccerStartMatch,
  onHeadSoccerInput,
  onHeadSoccerSyncState,
  onHeadSoccerRematch,
  onCloseRoomHeadSoccer,
  onStartRoomPoker,
  onPokerJoinSeat,
  onPokerToggleBots,
  onPokerStartMatch,
  onPokerAction,
  onPokerRebuy,
  onCloseRoomPoker,
  onStartRoomBlackjack,
  onBlackjackJoinSeat,
  onBlackjackBet,
  onBlackjackDeal,
  onBlackjackAction,
  onBlackjackNewRound,
  onCloseRoomBlackjack,
}) => {
  const [hubMode, setHubMode] = useState<'offline' | 'online'>('online');
  const [muted, toggleMute] = useGameSoundMute();
  const { floatingReaction, sendReaction } = useGameFloatingReaction(hubMode === 'offline');

  const {
    selectedGame,
    showGameSwitcher,
    setShowGameSwitcher,
    localBoardGame,
    setLocalBoardGame,
    localMoveErr,
    setLocalMoveErr,
    inviteCopied,
    handleInviteGame,
    makeOfflineBoardState,
    handleBackToGames,
    switchModeForActiveGame,
    handleJoinOfflineBoardSeat,
    getActiveSeatedPlayers,
    handleSwitchGameInPlace,
    isLiveGame,
    openGameCard,
  } = useGamesHubController({
    lang,
    roomId,
    currentUser,
    hubMode,
    setHubMode,
    isHost,
    requestedGameOpen,
    roomBoardGame,
    roomPartyGame,
    roomPinturilloGame,
    roomPoolGame,
    roomChapasGame,
    roomHeadSoccerGame,
    roomPokerGame,
    roomBlackjackGame,
    onSelectedGameChange,
    onSwitchRoomGame,
    onStartRoomBoardGame,
    onCloseBoardGame,
    onStartRoomPartyGame,
    onCloseRoomPartyGame,
    onStartRoomPinturillo,
    onCloseRoomPinturillo,
    onStartRoomPool,
    onCloseRoomPool,
    onStartRoomChapas,
    onCloseRoomChapas,
    onStartRoomHeadSoccer,
    onCloseRoomHeadSoccer,
    onStartRoomPoker,
    onCloseRoomPoker,
    onStartRoomBlackjack,
    onCloseRoomBlackjack,
  });

  if (selectedGame) {
    const isParty = isPartyGame(selectedGame);
    const isPinturillo = selectedGame === 'pinturillo';
    const isPool = selectedGame === 'pool';
    const isChapas = selectedGame === 'chapas';
    const isHeadSoccer = selectedGame === 'headsoccer';
    const isPenalty = selectedGame === 'penalty';
    const isRacing3d = selectedGame === 'racing3d';
    const isPoker = selectedGame === 'poker';
    const isBlackjack = selectedGame === 'blackjack';
    const isBoardLike =
      !isParty &&
      !isPinturillo &&
      !isPool &&
      !isChapas &&
      !isHeadSoccer &&
      !isPenalty &&
      !isRacing3d &&
      !isPoker &&
      !isBlackjack &&
      selectedGame !== 'pingpong' &&
      selectedGame !== 'soccerpong' &&
      selectedGame !== 'motiontv' &&
      selectedGame !== 'auraar' &&
      selectedGame !== 'gyrohockey' &&
      selectedGame !== 'gyrospace' &&
      selectedGame !== 'gyrobowling' &&
      selectedGame !== 'gyrotennis' &&
      selectedGame !== 'gyrolab' &&
      selectedGame !== 'bomberman' &&
      selectedGame !== 'pacman' &&
      selectedGame !== 'tetris' &&
      selectedGame !== 'hextris' &&
      selectedGame !== 'game2048' &&
      selectedGame !== 'flappy' &&
      selectedGame !== 'hexgl' &&
      selectedGame !== 'arkanoid' &&
      selectedGame !== 'invaders' &&
      selectedGame !== 'tvtrivia';
    const activeBoardState = isBoardLike
      ? hubMode === 'offline'
        ? localBoardGame
        : roomBoardGame?.gameType === selectedGame
        ? roomBoardGame
        : null
      : null;

    const titleMap = getGamesHubTitleMap(lang);
    const switcherOptions = getGameSwitcherOptions(titleMap);

    const poolMySeat =
      hubMode === 'online' && roomPoolGame
        ? roomPoolGame.players[0]?.userId === currentUser.id
          ? roomPoolGame.players[0]
          : roomPoolGame.players[1]?.userId === currentUser.id
          ? roomPoolGame.players[1]
          : null
        : null;
    const poolGroupShort =
      poolMySeat?.group === 'solids'
        ? pickLang(lang, { es: 'Lisas', ca: 'Llises', en: 'Solids' })
        : poolMySeat?.group === 'stripes'
        ? pickLang(lang, { es: 'Rayadas', ca: 'Ratllades', en: 'Stripes' })
        : pickLang(lang, { es: 'Abierta', ca: 'Oberta', en: 'Open' });

    const renderVoiceCompact = (ultraCompact = false) => {
      if (!voiceChat) return null;
      const isLocalSpeaking =
        voiceChat.isJoined &&
        !voiceChat.isMuted &&
        (voiceChat.localAudioLevel > 0.06 || voiceChat.speakingUserIds.length > 0);
      const voicePeerCount = voiceChat.voicePeers.length;

      return (
        <div className="flex items-center gap-1 shrink-0">
          {voiceChat.isJoined ? (
            <>
              <button
                type="button"
                aria-pressed={voiceChat.isMuted}
                onClick={() => {
                  triggerHaptic('light');
                  voiceChat.toggleMute();
                }}
                className={`${
                  ultraCompact ? 'h-7 px-2 text-[10px]' : 'h-7 px-2.5 text-[11px]'
                } rounded-lg font-bold flex items-center gap-1.5 whitespace-nowrap border cursor-pointer transition-all shrink-0 ${
                  voiceChat.isMuted
                    ? 'bg-rose-500/20 hover:bg-rose-500/30 border-rose-400/55 text-rose-200'
                    : isLocalSpeaking
                    ? 'bg-emerald-500/30 hover:bg-emerald-500/40 border-emerald-300 text-emerald-100 ring-2 ring-emerald-400/75 shadow-[0_0_14px_rgba(16,185,129,0.5)]'
                    : 'bg-emerald-500/20 hover:bg-emerald-500/30 border-emerald-400/50 text-emerald-200'
                }`}
              >
                {voiceChat.isMuted ? (
                  <>
                    <MicOff className="w-3.5 h-3.5 shrink-0" />
                    <span>
                      {ultraCompact
                        ? 'Mute'
                        : pickLang(lang, { es: 'Silenciado', ca: 'Silenciat', en: 'Muted' })}
                    </span>
                  </>
                ) : (
                  <>
                    <Mic className="w-3.5 h-3.5 shrink-0" />
                    <VoiceWaveBars active={isLocalSpeaking} level={voiceChat.localAudioLevel} size="sm" />
                    <span className={ultraCompact ? 'hidden sm:inline' : 'inline'}>
                      {voiceChat.localAudioLevel > 0.08
                        ? pickLang(lang, { es: 'Hablando', ca: 'Parlant', en: 'Speaking' })
                        : pickLang(lang, { es: 'Voz', ca: 'Veu', en: 'Voice' })}
                    </span>
                    {voicePeerCount > 1 && (
                      <span className="px-1 rounded bg-black/30 text-[9px] font-mono tabular-nums text-emerald-100">
                        {voicePeerCount}
                      </span>
                    )}
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={() => {
                  triggerHaptic('medium');
                  voiceChat.leaveVoice();
                }}
                aria-label={pickLang(lang, {
                  es: 'Colgar voz',
                  ca: 'Penjar veu',
                  en: 'Leave voice',
                })}
                title={pickLang(lang, {
                  es: 'Colgar voz',
                  ca: 'Penjar veu',
                  en: 'Leave voice',
                })}
                className="w-7 h-7 rounded-lg bg-white/[0.07] hover:bg-rose-500/25 border border-white/[0.12] flex items-center justify-center text-zinc-200 hover:text-rose-200 cursor-pointer shrink-0 transition-colors"
              >
                <PhoneOff className="w-3.5 h-3.5" />
              </button>
            </>
          ) : (
            <button
              type="button"
              disabled={voiceChat.status === 'requesting'}
              onClick={() => {
                triggerHaptic('medium');
                void voiceChat.joinVoice();
              }}
              className={`${
                ultraCompact ? 'h-7 px-2.5 text-[10px]' : 'h-7 px-3 text-[11px]'
              } rounded-full rtv-cta-primary disabled:opacity-65 font-bold flex items-center gap-1 whitespace-nowrap cursor-pointer active:scale-95 transition-all shrink-0`}
            >
              {voiceChat.status === 'requesting' ? (
                <Loader2 className="w-3 h-3 animate-spin shrink-0" />
              ) : (
                <PhoneCall className="w-3 h-3 shrink-0" />
              )}
              <span>
                {voiceChat.status === 'requesting'
                  ? '...'
                  : ultraCompact
                  ? 'Voz'
                  : pickLang(lang, { es: 'Abrir voz', ca: 'Obrir veu', en: 'Voice' })}
              </span>
            </button>
          )}
        </div>
      );
    };

    const activeSeatedPlayers = showGameSwitcher ? getActiveSeatedPlayers(activeBoardState) : [];

    return (
      <div
        data-game-fullscreen="true"
        role="dialog" aria-modal="true" aria-label={titleMap[selectedGame]} data-tv-modal="true" className="rtv-game-stage fixed inset-0 z-[185] h-[100dvh] w-full max-w-[100vw] bg-[#070B14] nc-tabletop-slate overflow-hidden flex flex-col pt-safe pb-safe"
      >
        <div className={`flex-1 min-h-0 flex flex-col overflow-hidden p-1.5 sm:p-3 w-full mx-auto gap-1.5 ${isRacing3d ? 'max-w-[1600px]' : 'max-w-5xl'}`}>
          <div
            className="rtv-game-toolbar flex items-center justify-between gap-2 px-2 py-2 rounded-xl border border-white/[0.12] shrink-0 min-w-0"
            style={{
              borderTop: `2px solid ${GAME_SIGNATURES[selectedGame].color}`,
            }}
          >
            <button
              type="button"
              onClick={handleBackToGames}
              data-tv-close="true"
              aria-label={pickLang(lang, { es: 'Volver a Juegos', ca: 'Tornar a Jocs', en: 'Back to Games' })}
              className="min-h-11 px-3 rounded-xl bg-white/[0.08] hover:bg-white/[0.16] border border-white/[0.12] text-xs font-bold text-white flex items-center gap-1.5 whitespace-nowrap cursor-pointer active:scale-95 transition-all shrink-0 shadow-sm"
            >
              <ArrowLeft className="w-3.5 h-3.5 shrink-0" />
              <span className="hidden sm:inline">
                {pickLang(lang, { es: 'Juegos', ca: 'Jocs', en: 'Games' })}
              </span>
            </button>

            <div className="rtv-game-title flex items-center gap-2 min-w-0 flex-1 px-0.5">
              <button
                type="button"
                onClick={() => {
                  triggerHaptic('light');
                  setShowGameSwitcher((v) => !v);
                }}
                aria-expanded={showGameSwitcher}
                aria-label={pickLang(lang, {
                  es: 'Cambiar de juego sin salir',
                  ca: 'Canviar de joc sense sortir',
                  en: 'Switch game without leaving',
                })}
                className="flex items-center gap-1.5 min-w-0 max-w-full min-h-11 px-2 py-1 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.12] cursor-pointer active:scale-[0.98] transition-all"
              >
                <span
                  className="w-2.5 h-2.5 rounded-full shrink-0"
                  style={{
                    backgroundColor: GAME_SIGNATURES[selectedGame].color,
                    boxShadow: `0 0 10px ${GAME_SIGNATURES[selectedGame].color}`,
                  }}
                />
                <span className="text-sm sm:text-base font-semibold text-white truncate tracking-tight">
                  {titleMap[selectedGame]}
                </span>
                <span className="hidden md:inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-md bg-white/[0.08] text-[10px] font-bold text-zinc-300 shrink-0">
                  <Shuffle className="w-2.5 h-2.5" />
                  {pickLang(lang, { es: 'Cambiar', ca: 'Canviar', en: 'Switch' })}
                </span>
                <ChevronDown
                  className={`w-3.5 h-3.5 text-zinc-300 shrink-0 transition-transform duration-200 ${
                    showGameSwitcher ? 'rotate-180 text-[#D8B4FE]' : ''
                  }`}
                />
              </button>
              {isPool && hubMode === 'online' && roomPoolGame && (
                <span className="text-[10px] font-bold text-emerald-300 truncate hidden sm:inline">
                  · {poolGroupShort}
                </span>
              )}
            </div>

            <div className="rtv-game-tools flex items-center gap-1.5 shrink-0">
              <div className="flex items-center p-0.5 rounded-full bg-zinc-950/80 border border-white/[0.1] shadow-inner">
                <button
                  type="button"
                  aria-pressed={hubMode === 'online'}
                  aria-label={pickLang(lang, { es: 'Jugar online', ca: 'Jugar en línia', en: 'Play online' })}
                  onClick={() => switchModeForActiveGame('online')}
                  className={`min-h-11 px-3 rounded-full text-xs font-extrabold flex items-center gap-1 whitespace-nowrap cursor-pointer transition-all duration-200 ${
                    hubMode === 'online'
                      ? 'rtv-cta-primary shadow-sm'
                      : 'text-zinc-400 hover:text-white'
                  }`}
                >
                  <Users className="w-3 h-3 shrink-0" />
                  <span className="hidden sm:inline">
                    {isPool ? '1v1' : 'Online'}
                  </span>
                </button>
                <button
                  type="button"
                  aria-pressed={hubMode === 'offline'}
                  aria-label={pickLang(lang, { es: 'Jugar sin conexión o con IA', ca: 'Jugar sense connexió o amb IA', en: 'Play offline or against AI' })}
                  onClick={() => switchModeForActiveGame('offline')}
                  className={`min-h-11 px-3 rounded-full text-xs font-extrabold flex items-center gap-1 whitespace-nowrap cursor-pointer transition-all duration-200 ${
                    hubMode === 'offline'
                      ? 'rtv-cta-primary shadow-sm'
                      : 'text-zinc-400 hover:text-white'
                  }`}
                >
                  <Bot className="w-3 h-3 shrink-0" />
                  <span className="hidden sm:inline">IA</span>
                </button>
              </div>
              {!isChapas && (
                <GameReactionButton
                  lang={lang}
                  compact
                  onSelectEmoji={(emoji) => sendReaction(currentUser, emoji)}
                />
              )}
              <GameMuteButton muted={muted} onToggle={toggleMute} lang={lang} />
              <button
                type="button"
                onClick={() => void handleInviteGame(selectedGame)}
                aria-label={pickLang(lang, { es: 'Compartir juego', ca: 'Compartir joc', en: 'Share game' })}
                className={`min-h-11 px-3 rounded-full border text-[11px] font-bold flex items-center gap-1 whitespace-nowrap cursor-pointer active:scale-95 transition-all shrink-0 ${
                  inviteCopied
                    ? 'bg-emerald-500/25 border-emerald-400/50 text-emerald-100'
                    : 'bg-white/[0.08] hover:bg-white/[0.16] border-white/[0.12] text-white'
                }`}
              >
                {inviteCopied ? (
                  <>
                    <Check className="w-3.5 h-3.5 shrink-0" />
                    <span>{pickLang(lang, { es: 'Copiado', ca: 'Copiat', en: 'Copied' })}</span>
                  </>
                ) : (
                  <>
                    <Share2 className="w-3.5 h-3.5 shrink-0" />
                    <span className="hidden xs:inline sm:inline">
                      {roomId
                        ? pickLang(lang, { es: 'Invitar', ca: 'Convidar', en: 'Invite' })
                        : pickLang(lang, { es: 'Compartir', ca: 'Compartir', en: 'Share' })}
                    </span>
                  </>
                )}
              </button>
              {renderVoiceCompact(true)}
            </div>
          </div>

          {!isChapas && (
            <GameFloatingReactionToast reaction={floatingReaction} className="top-14 right-3" />
          )}

          {voiceChat?.errorMessage && (
            <div
              role="alert"
              className="rounded-xl border border-amber-400/45 bg-amber-500/12 px-2.5 py-1.5 flex items-center justify-between gap-2 text-[11px] text-amber-100 shrink-0"
            >
              <div className="flex items-center gap-1.5 min-w-0">
                <AlertCircle className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                <span className="leading-snug truncate sm:whitespace-normal">{voiceChat.errorMessage}</span>
              </div>
              <button
                type="button"
                onClick={() => {
                  triggerHaptic('medium');
                  void voiceChat.joinVoice();
                }}
                className="min-h-11 px-3 py-1 rounded-lg bg-amber-400/25 hover:bg-amber-400/35 border border-amber-300/45 text-[10px] font-bold text-amber-50 whitespace-nowrap shrink-0 cursor-pointer"
              >
                {pickLang(lang, { es: 'Reintentar', ca: 'Reintentar', en: 'Retry' })}
              </button>
            </div>
          )}

          {hubMode === 'online' &&
            matchResponses &&
            matchResponses.gameType === selectedGame &&
            matchResponses.responses.length > 0 &&
            ((selectedGame === 'chapas' && roomChapasGame?.status === 'waiting') ||
              (selectedGame === 'headsoccer' && roomHeadSoccerGame?.status === 'waiting') ||
              (selectedGame === 'poker' && roomPokerGame?.status === 'waiting') ||
              (selectedGame === 'blackjack' && roomBlackjackGame?.phase === 'betting') ||
              (selectedGame === 'pool' && roomPoolGame?.status === 'waiting') ||
              (selectedGame === 'pinturillo' && roomPinturilloGame?.status === 'waiting') ||
              (isParty && roomPartyGame?.gameType === selectedGame && roomPartyGame.status === 'waiting') ||
              (isBoardGameId(selectedGame) && roomBoardGame?.gameType === selectedGame && roomBoardGame.status === 'waiting')) && (
              <div className="rounded-xl border border-purple-400/35 bg-purple-500/12 px-2.5 py-1.5 flex items-center justify-between gap-2 text-[11px] shrink-0 overflow-x-auto no-scrollbar">
                <span className="font-bold text-purple-200 whitespace-nowrap shrink-0">
                  {pickLang(lang, { es: 'Invitaciones:', ca: 'Invitacions:', en: 'Invites:' })}
                </span>
                <div className="flex items-center gap-1.5 min-w-0">
                  {matchResponses.responses.map((r) => (
                    <span
                      key={r.userId}
                      className={`px-2 py-0.5 rounded-lg border text-[10px] font-bold whitespace-nowrap ${
                        r.status === 'accepted'
                          ? 'bg-emerald-500/20 border-emerald-400/50 text-emerald-200'
                          : r.status === 'declined'
                          ? 'bg-rose-500/20 border-rose-400/40 text-rose-200'
                          : 'bg-amber-500/15 border-amber-400/40 text-amber-200'
                      }`}
                    >
                      {r.userName}:{' '}
                      {r.status === 'accepted'
                        ? pickLang(lang, { es: 'Aceptó', ca: 'Acceptat', en: 'Joined' })
                        : r.status === 'declined'
                        ? pickLang(lang, { es: 'No ahora', ca: 'Ara no', en: 'Declined' })
                        : pickLang(lang, { es: 'Esperando…', ca: 'Esperant…', en: 'Waiting…' })}
                    </span>
                  ))}
                </div>
              </div>
            )}

          <div className={`rtv-game-playfield flex-1 min-h-0 flex flex-col ${isRacing3d ? 'overflow-hidden' : 'overflow-y-auto touch-pan-y custom-scrollbar'}`}>
            <React.Suspense
              fallback={
                <div className="w-full min-h-[140px] flex-1 rounded-xl bg-[#070B14] border border-white/10 flex items-center justify-center gap-2 text-xs font-bold text-zinc-300">
                  <Loader2 className="w-4 h-4 animate-spin text-[var(--brand-primary)]" />
                  <span role="status">{pickLang(lang, { es: "Cargando juego…", ca: "Carregant joc…", en: "Loading game…" })}</span>
                </div>
              }
            >
              {isChapas ? (
                <FutbolChapasStage
                  key={`chapas-${hubMode}`}
                  lang={lang}
                  currentUser={currentUser}
                  participants={participants}
                  chapasState={hubMode === 'offline' ? null : roomChapasGame}
                  isOffline={hubMode === 'offline'}
                  isHost={isHost}
                  voiceChat={voiceChat}
                  mutedOverride={muted}
                  onStartOnline={() => onStartRoomChapas?.()}
                  onJoinSeatOnline={onChapasJoinSeat}
                  onUpdateTeamOnline={onChapasUpdateTeam}
                  onToggleBotsOnline={onChapasToggleBots}
                  onStartMatchOnline={onChapasStartMatch}
                  onShootOnline={onChapasShoot}
                  onForfeitOnline={onChapasForfeit}
                  onRematchOnline={onChapasRematch}
                />
              ) : isPool ? (
                <Pool8BallStage
                  key={`pool-${hubMode}`}
                  lang={lang}
                  currentUser={currentUser}
                  participants={participants}
                  poolState={hubMode === 'offline' ? null : roomPoolGame}
                  isOffline={hubMode === 'offline'}
                  isHost={isHost}
                  voiceChat={voiceChat}
                  mutedOverride={muted}
                  onStartOnline={onStartRoomPool}
                  onStartMatchOnline={onStartPoolMatch}
                  onJoinSeatOnline={onPoolJoinSeat}
                  onPlaceCueOnline={onPoolPlaceCue}
                  onCallPocketOnline={onPoolCallPocket}
                  onTakeShotOnline={onPoolTakeShot}
                  onForfeitOnline={onPoolForfeit}
                  onRematchOnline={onPoolRematch}
                  onSyncChecksumOnline={onPoolSyncChecksum}
                />
              ) : isPinturillo ? (
                <PinturilloStage
                  key={`pinturillo-${hubMode}`}
                  lang={lang}
                  currentUser={currentUser}
                  participants={participants}
                  pinturilloState={hubMode === 'offline' ? null : roomPinturilloGame}
                  isOffline={hubMode === 'offline'}
                  isHost={isHost}
                  voiceChat={voiceChat}
                  mutedOverride={muted}
                  onStartOnline={onStartRoomPinturillo}
                  onStartMatchOnline={onStartPinturilloMatch}
                  onPickWordOnline={onPinturilloPickWord}
                  onSendStrokeOnline={onPinturilloStroke}
                  onUndoOnline={onPinturilloUndo}
                  onClearOnline={onPinturilloClear}
                  onSendGuessOnline={onPinturilloGuess}
                  onRematchOnline={onPinturilloRematch}
                />
              ) : (
                <GamesHubSecondaryStages
                  selectedGame={selectedGame}
                  hubMode={hubMode}
                  lang={lang}
                  roomId={roomId}
                  currentUser={currentUser}
                  participants={participants}
                  isHost={isHost}
                  muted={muted}
                  toggleMute={toggleMute}
                  voiceChat={voiceChat}
                  roomHeadSoccerGame={roomHeadSoccerGame}
                  headSoccerSyncSnapshot={headSoccerSyncSnapshot}
                  headSoccerPeerInput={headSoccerPeerInput}
                  roomPokerGame={roomPokerGame}
                  roomBlackjackGame={roomBlackjackGame}
                  roomPartyGame={roomPartyGame}
                  activeBoardState={activeBoardState}
                  localBoardGame={localBoardGame}
                  setLocalBoardGame={setLocalBoardGame}
                  localMoveErr={localMoveErr}
                  setLocalMoveErr={setLocalMoveErr}
                  gameMoveError={gameMoveError}
                  makeOfflineBoardState={makeOfflineBoardState}
                  handleJoinOfflineBoardSeat={handleJoinOfflineBoardSeat}
                  handleBackToGames={handleBackToGames}
                  onStartRoomHeadSoccer={onStartRoomHeadSoccer}
                  onHeadSoccerJoinSeat={onHeadSoccerJoinSeat}
                  onHeadSoccerSelectSkin={onHeadSoccerSelectSkin}
                  onHeadSoccerStartMatch={onHeadSoccerStartMatch}
                  onHeadSoccerInput={onHeadSoccerInput}
                  onHeadSoccerSyncState={onHeadSoccerSyncState}
                  onHeadSoccerRematch={onHeadSoccerRematch}
                  onStartRoomPoker={onStartRoomPoker}
                  onPokerJoinSeat={onPokerJoinSeat}
                  onPokerToggleBots={onPokerToggleBots}
                  onPokerStartMatch={onPokerStartMatch}
                  onPokerAction={onPokerAction}
                  onPokerRebuy={onPokerRebuy}
                  onStartRoomBlackjack={onStartRoomBlackjack}
                  onBlackjackJoinSeat={onBlackjackJoinSeat}
                  onBlackjackBet={onBlackjackBet}
                  onBlackjackDeal={onBlackjackDeal}
                  onBlackjackAction={onBlackjackAction}
                  onBlackjackNewRound={onBlackjackNewRound}
                  onStartRoomPartyGame={onStartRoomPartyGame}
                  onRoomPartyAction={onRoomPartyAction}
                  onStartRoomBoardGame={onStartRoomBoardGame}
                  onJoinBoardSeat={onJoinBoardSeat}
                  onStartBoardMatch={onStartBoardMatch}
                  onMoveBoardGame={onMoveBoardGame}
                  onResignBoardGame={onResignBoardGame}
                  onResetBoardGame={onResetBoardGame}
                />
              )}
            </React.Suspense>
          </div>
        </div>

        {showGameSwitcher && (
          <GameSwitcherModal
            lang={lang}
            selectedGame={selectedGame}
            activeSeatedPlayers={activeSeatedPlayers}
            switcherOptions={switcherOptions}
            onClose={() => setShowGameSwitcher(false)}
            onSelectGame={handleSwitchGameInPlace}
          />
        )}
      </div>
    );
  }

  return (
    <div className="space-y-6"><RiffanOriginalsCollection />
    <GamesHubLobby
      lang={lang}
      roomId={roomId}
      participants={participants}
      hubMode={hubMode}
      onChangeHubMode={setHubMode}
      isLiveGame={isLiveGame}
      onOpenGame={openGameCard}
      onInviteGame={handleInviteGame}
      inviteCopied={inviteCopied}
    /></div>
  );
};

/** Premium games destination. Old room implementations remain for compatibility. */
const PREMIUM_GAMES = [
  { id: 'aura-ar', name: 'AURA AR 3.0 PRO', art: 'aura-ar', genre: 'Realidad Aumentada IA', desc: '7 modos · Manos IA · Neon Targets 60s · Mandala 12x' },
  { id: 'snakeclassic', name: 'Snake Party', art: 'snakeclassic', genre: 'Arcade clásico 2D', desc: 'Países · Selfie QR · Fútbol turbo' },
  { id: 'soccerfive', name: 'Soccer 5-a-side', art: 'soccerfive', genre: 'Fútbol 5 contra 5', desc: 'Partidos rápidos · Torneos · Entrenamiento' },
  { id: 'padishooter', name: 'PaDi Shooter 89', art: 'padishooter', genre: 'Penaltis retro 2D', desc: '5 lanzamientos · Portero · 1 o 2 jugadores' },
  { id: 'pitchduel', name: 'Pitch Duel', art: 'pitchduel', genre: 'Fútbol arcade 2D', desc: 'Duelos 1 contra 1 · Superpoderes · Penaltis' },
  { id: 'starfall', name: 'Starfall Squadron', art: 'starfall', genre: 'Acción espacial 2D', desc: '8 sectores · Jefes · Escudos y disparos' },
  { id: 'prismbreak', name: 'Prism Break', art: 'prismbreak', genre: 'Arcade 2D', desc: '12 fases · Bloques resistentes · Combos' },
  { id: 'moonrunner', name: 'Moon Runner', art: 'moonrunner', genre: 'Plataformas 2D', desc: '10 etapas · Saltos · Cristales y enemigos' },
  { id: 'vaultshift', name: 'Vault Shift', art: 'vaultshift', genre: 'Puzles 2D', desc: '15 cámaras · Empuja cajas · Deshacer' },
  { id: 'iceclash', name: 'Ice Clash', art: 'iceclash', genre: 'Deporte 2D', desc: '3 dificultades progresivas · Hockey contra IA' },
  { id: 'riffan-racing', name: 'Velocity Rush', art: 'racing', genre: 'Carreras 3D', desc: '9 circuitos · 20 coches · Garaje y rivales IA' },
  { id: 'orbit', name: 'ORBIT', art: 'orbit', genre: 'Aventura · Puzles 3D', desc: '24 niveles · 4 mundos · Gravedad y exploración' },
  { id: 'orbit2', name: 'ORBIT 2', art: 'orbit2', genre: 'Aventura · Puzles 3D', desc: '40 niveles · 4 mundos · Física Easy y Extreme' },
  { id: 'dragon', name: 'Dragon’s Reach', art: 'dragon', genre: 'Plataformas 3D', desc: 'Islas flotantes · Dragones · Exploración y combate' },
  { id: 'serpentine', name: 'Serpentine', art: 'serpentine', genre: 'Arcade 3D', desc: '3 dificultades · Reflejos · Récords personales' },
  { id: 'floodlight', name: 'Floodlight Derby', art: 'floodlight', genre: 'Fútbol 3D', desc: '16 clubes · Partidos completos · Copa eliminatoria' },
  { id: 'glasswake', name: 'Glasswake', art: 'glasswake', genre: 'Acción 3D', desc: 'Oleadas de enemigos · Mejoras · Récords' },
] as const;
export const GamesHubSection: React.FC<GamesHubSectionProps> = ({ lang }) => {
  const linkedGame = usePremiumGameLink((s) => s.gameId);
  const linkedSeq = usePremiumGameLink((s) => s.seq);
  const [playing, setPlaying] = useState<(typeof PREMIUM_GAMES)[number] | null>(
    () => PREMIUM_GAMES.find((game) => game.id === linkedGame) ?? null
  );
  const previousLinkedSeq = useRef(linkedSeq);
  useEffect(() => {
    if (previousLinkedSeq.current === linkedSeq) return;
    previousLinkedSeq.current = linkedSeq;
    setPlaying(PREMIUM_GAMES.find((game) => game.id === linkedGame) ?? null);
  }, [linkedGame, linkedSeq]);
  const closeGame = () => {
    setPlaying(null);
    if (usePremiumGameLink.getState().gameId) {
      setPremiumGameLink(null);
      const url = new URL(window.location.href);
      url.pathname = url.pathname.replace(/\/juegos\/[^/]+\/?$/i, '/juegos');
      window.history.replaceState(window.history.state, '', url.pathname + url.search + url.hash);
    }
  };
  const closeGameRef = useRef(closeGame);
  closeGameRef.current = closeGame;
  const frame = useRef<HTMLIFrameElement>(null);
  const gameDialog = useRef<HTMLDialogElement>(null);
  const returnFocus = useRef<HTMLElement | null>(null);
  useBackInterceptor(Boolean(playing), 'riffan-premium-game', closeGame, { priority: 200, lockScroll: true });
  useEffect(() => {
    if (!playing) return;
    const dialog = gameDialog.current;
    if (!dialog) return;
    // The top layer escapes transformed/isolated app shells and fixed mobile navigation.
    try { if (typeof dialog.showModal === 'function') dialog.showModal(); else dialog.setAttribute('open', ''); }
    catch { dialog.setAttribute('open', ''); }
    return () => {
      if (dialog.open && typeof dialog.close === 'function') dialog.close();
      else dialog.removeAttribute('open');
      const target = returnFocus.current;
      requestAnimationFrame(() => { if (target?.isConnected) target.focus({ preventScroll: true }); });
    };
  }, [playing]);
  useEffect(() => {
    const listener = (event: MessageEvent) => {
      if (
        event.origin === window.location.origin &&
        event.source === frame.current?.contentWindow &&
        (event.data?.type === 'riffan-racing-exit' || event.data?.type === 'aura-ar-exit')
      ) closeGameRef.current();
    };
    window.addEventListener('message', listener);
    return () => window.removeEventListener('message', listener);
  }, []);
  const copy = (es: string, ca: string, en: string) => pickLang(lang, { es, ca, en });
  const base = window.location.protocol === 'file:' ? './games/' : '/games/';
  const gameOverlay = playing ? createPortal(
    <dialog ref={gameDialog} aria-modal="true" aria-label={playing.name}
      data-testid="premium-game-overlay"
      onCancel={(event) => { event.preventDefault(); closeGame(); }}
      className="riffan-premium-game-overlay"
      style={{ position: 'fixed', inset: 0, margin: 0, padding: 0, border: 0, width: '100%', height: '100%', maxWidth: 'none', maxHeight: 'none', zIndex: 2147483647, background: '#101318', color: '#fff', overflow: 'hidden', boxSizing: 'border-box' }}>
      <div style={{ display: 'flex', flexDirection: 'column', width: '100%', height: '100%', minHeight: 0, overflow: 'hidden', paddingTop: 'env(safe-area-inset-top, 0px)', paddingBottom: 'env(safe-area-inset-bottom, 0px)', paddingLeft: 'env(safe-area-inset-left, 0px)', paddingRight: 'env(safe-area-inset-right, 0px)', boxSizing: 'border-box' }}>
        <div className="flex items-center shrink-0 gap-3 bg-[#101318] px-3" style={{ minHeight: 44 }}>
          <button type="button" data-testid="premium-game-close" onClick={closeGame} className="min-h-11 px-2 text-white font-semibold shrink-0">← {copy('Salir','Sortir','Exit')}</button>
          <span className="truncate text-sm text-white/70">{playing.name}</span>
        </div>
        <iframe ref={frame} src={base + playing.id + '/index.html?embedded=1&v=mobile2'} title={playing.name} allow="camera; microphone; autoplay; fullscreen; gamepad" allowFullScreen style={{ display: 'block', flex: '1 1 0%', minHeight: 0, width: '100%', border: 0 }} />
      </div>
    </dialog>, document.body
  ) : null;
  return <><section className="mx-auto max-w-6xl text-white" aria-hidden={playing ? true : undefined}>
    <h2 className="text-2xl sm:text-4xl font-black tracking-tight">Riffan Games</h2>
    <p className="mt-2 mb-6 text-zinc-400">{copy('Elige tu próxima aventura.','Tria la teva pròxima aventura.','Choose your next adventure.')}</p>
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {PREMIUM_GAMES.map(game => <button key={game.id} type="button" onClick={(event)=>{returnFocus.current=event.currentTarget;setPlaying(game);}} className="rtv-motion-game-card group min-w-0 overflow-hidden rounded-2xl bg-[#111116] text-left border border-white/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-white">
        <div className="rtv-motion-game-art relative aspect-video overflow-hidden bg-[#08080d]">
          <img src={base+'shared/'+game.art+(game.id==='floodlight'||game.id==='glasswake'||game.id==='orbit2'||game.id==='dragon'?'.jpg':'.svg')} alt={game.name} loading="lazy" decoding="async" className="rtv-motion-game-image w-full h-full object-cover" onError={(e)=>{ e.currentTarget.src = 'data:image/svg+xml,<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect width="100" height="100" fill="%2318181B"/><text x="50" y="50" text-anchor="middle" dominant-baseline="middle" fill="%23fff" font-size="12">' + encodeURIComponent(game.name) + '</text></svg>'; }}/>
          <span aria-hidden="true" className="rtv-motion-glow"/>
          <span aria-hidden="true" className="rtv-motion-game-play"><svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor"><path d="M8 5v14l11-7z"/></svg></span>
        </div>
        <div className="p-4"><p className="text-xs font-bold tracking-widest text-violet-300">{game.genre}</p><h3 className="mt-2 text-xl sm:text-2xl font-bold tracking-tight">{game.name}</h3><p className="mt-2 text-sm text-zinc-300">{game.desc}</p><span className="mt-4 inline-block text-sm font-bold">{copy('Jugar','Jugar','Play')} →</span></div>
      </button>)}
    </div>
  </section>{gameOverlay}</>;
};
