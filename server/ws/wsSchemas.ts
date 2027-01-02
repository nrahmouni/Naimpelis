import { z } from 'zod';

const safeIdSchema = z.string().trim().min(1).max(128);
const roomIdSchema = z
  .string()
  .trim()
  .min(1)
  .max(64)
  .regex(/^[a-zA-Z0-9_-]+$/);

export const wsParticipantSchema = z.object({
  id: safeIdSchema,
  name: z.string().trim().min(1).max(40),
  avatar: z.string().trim().min(1).max(16).optional().default('🍿'),
  color: z.string().trim().min(3).max(24).optional().default('#9147FF'),
  isHost: z.boolean().optional(),
  role: z.enum(['host', 'mod', 'viewer']).optional(),
  joinedAt: z.number().optional(),
});

// #32: los identificadores de sala generados por el servidor (códigos de
// emparejamiento TV, friend codes) son alfanuméricos. Un roomId corto con
// patrón numérico/alfanumérico suspects es muy probable un intento de
// barrido/fuerza bruta de códigos -> se rechaza antes de tocar el store.
const ROOM_ID_FORMAT_RE = /^[a-zA-Z0-9_-]+$/;
const SERVER_CODE_LIKE_RE = /^[a-zA-Z0-9_-]{1,8}$/;

/**
 * true si el roomId parece un código corto generado por el servidor
 * (p.ej. códigos TV de 4 dígitos). Esos IDs están reservado para el flujo
 * interno de pairing y NO se crean vía JOIN_ROOM.
 */
export function looksLikeServerRoomCode(roomId: string): boolean {
  return SERVER_CODE_LIKE_RE.test(roomId);
}

export function isValidRoomIdFormat(roomId: string): boolean {
  return ROOM_ID_FORMAT_RE.test(roomId);
}

export const wsJoinRoomSchema = z
  .object({
    roomId: roomIdSchema.refine(
      (id) => !looksLikeServerRoomCode(id),
      'roomId reservado'
    ),
    roomName: z.string().trim().max(64).optional(),
    user: wsParticipantSchema,
    pin: z
      .string()
      .trim()
      .max(12)
      .regex(/^\d*$/, 'pin no numérico')
      .optional(),
    tvAuthToken: z.string().max(256).optional(),
    firebaseIdToken: z.string().max(4096).optional(),
    restoredBlueprint: z
      .object({
        roomName: z.string().max(64).optional(),
        hostOnlyControl: z.boolean().optional(),
        pinCode: z.string().max(8).optional(),
        queueItems: z.array(z.any()).max(25).optional(),
      })
      .optional(),
  });

export const wsRegisterPresenceSchema = z.object({
  user: wsParticipantSchema,
  roomId: z.string().max(64).optional(),
  roomName: z.string().max(64).optional(),
  mediaTitle: z.string().max(200).optional(),
  firebaseIdToken: z.string().max(4096).optional(),
});

export const wsSendChatSchema = z.object({
  roomId: roomIdSchema,
  text: z.string().trim().min(1).max(600),
  user: wsParticipantSchema.optional(),
  replyTo: z
    .object({
      id: z.string().trim().min(1).max(120),
      senderName: z.string().trim().min(1).max(40),
      text: z.string().trim().min(1).max(200),
    })
    .optional(),
});

export const wsPinChatSchema = z.object({
  roomId: roomIdSchema,
  messageId: z.string().trim().min(1).max(120).optional(),
});

export const wsPollStartSchema = z.object({
  roomId: roomIdSchema,
  question: z.string().trim().min(1).max(140),
  options: z
    .array(
      z.object({
        title: z.string().trim().min(1).max(180),
        subtitle: z.string().max(180).optional(),
        kind: z.enum(['movie', 'tv', 'youtube', 'direct']).optional(),
        poster: z.string().max(600).optional(),
        tmdbId: z.number().optional(),
        youtubeId: z.string().max(64).optional(),
        url: z.string().max(1000).optional(),
        preferLang: z.enum(['ES', 'LAT', 'VOSE', 'EN']).optional(),
      })
    )
    .min(2)
    .max(6),
  durationSec: z.number().min(10).max(120).optional(),
});

export const wsGameMoveSchema = z.object({
  roomId: roomIdSchema,
  from: z.object({
    r: z.number().int().min(0).max(15),
    c: z.number().int().min(0).max(15),
  }),
  to: z.object({
    r: z.number().int().min(0).max(15),
    c: z.number().int().min(0).max(15),
  }),
  promotionPiece: z.enum(['q', 'r', 'b', 'n']).optional(),
});

export const wsPartyGameStartSchema = z.object({
  roomId: roomIdSchema,
  gameType: z.enum(['parchis', 'uno']),
  humanCount: z.number().int().min(1).max(4).optional(),
});

export const wsPartyGameActionSchema = z.object({
  roomId: roomIdSchema,
  action: z.enum([
    'roll_dice',
    'move_piece',
    'play_card',
    'draw_card',
    'pass_turn',
    'call_uno',
    'catch_uno',
    'accept_wild4',
    'challenge_wild4',
    'join_seat',
    'start_match',
    'rematch',
  ]),
  pieceId: z.number().int().min(0).max(3).optional(),
  cardId: z.string().max(64).optional(),
  chosenColor: z.enum(['red', 'blue', 'yellow', 'green']).optional(),
  seatIndex: z.number().int().min(0).max(3).optional(),
});

export const wsTypingStateSchema = z.object({
  roomId: roomIdSchema,
  userId: safeIdSchema.optional(),
  userName: z.string().max(40).optional(),
  isTyping: z.boolean(),
});

export const wsQueueReorderSchema = z.object({
  roomId: roomIdSchema,
  itemId: z.string().trim().min(1).max(120),
  direction: z.enum(['up', 'down']).optional(),
  targetIndex: z.number().int().min(0).max(40).optional(),
});

export const wsVoiceRoomSchema = z.object({
  roomId: roomIdSchema,
});

export const wsVoiceStateSchema = z.object({
  roomId: roomIdSchema,
  isMuted: z.boolean(),
});

export const wsVoiceSignalSchema = z.object({
  roomId: roomIdSchema,
  targetUserId: safeIdSchema,
  signalType: z.enum(['offer', 'answer', 'ice']),
  sdp: z
    .object({
      type: z.string().min(1).max(32),
      sdp: z.string().max(24_000).optional(),
    })
    .optional(),
  candidate: z
    .object({
      candidate: z.string().max(4096),
      sdpMid: z.string().max(64).nullable().optional(),
      sdpMLineIndex: z.number().int().min(0).max(64).nullable().optional(),
      usernameFragment: z.string().max(256).nullable().optional(),
    })
    .optional(),
});

export const wsPinturilloRoomSchema = z.object({
  roomId: roomIdSchema,
});

export const wsPinturilloPickWordSchema = z.object({
  roomId: roomIdSchema,
  wordId: safeIdSchema,
});

export const wsPinturilloStrokeSchema = z.object({
  roomId: roomIdSchema,
  stroke: z.object({
    id: safeIdSchema,
    color: z.string().trim().min(3).max(24),
    size: z.number().min(2).max(28),
    isEraser: z.boolean().optional(),
    points: z
      .array(
        z.object({
          x: z.number().min(0).max(1),
          y: z.number().min(0).max(1),
        })
      )
      .min(1)
      .max(400),
  }),
});

export const wsPinturilloGuessSchema = z.object({
  roomId: roomIdSchema,
  text: z.string().trim().min(1).max(60),
});

export const wsPoolRoomSchema = z.object({
  roomId: roomIdSchema,
});

export const wsPoolStartSchema = z.object({
  roomId: roomIdSchema,
  difficulty: z.enum(['easy', 'medium', 'hard']).optional(),
});

export const wsPoolJoinSeatSchema = z.object({
  roomId: roomIdSchema,
  seatIndex: z.union([z.literal(0), z.literal(1), z.literal('spectate')]),
});

export const wsPoolCallPocketSchema = z.object({
  roomId: roomIdSchema,
  pocketId: z.enum(['TL', 'TM', 'TR', 'BL', 'BM', 'BR']),
});

export const wsPoolPlaceCueSchema = z.object({
  roomId: roomIdSchema,
  x: z.number().min(0).max(1000),
  y: z.number().min(0).max(500),
});

export const wsPoolTakeShotSchema = z.object({
  roomId: roomIdSchema,
  shot: z.object({
    angle: z.number().min(-Math.PI * 4).max(Math.PI * 4),
    power: z.number().min(0).max(1),
    spinX: z.number().min(-1).max(1),
    spinY: z.number().min(-1).max(1),
    calledPocketId: z.enum(['TL', 'TM', 'TR', 'BL', 'BM', 'BR']).nullable().optional(),
    cueX: z.number().min(0).max(1000).optional(),
    cueY: z.number().min(0).max(500).optional(),
  }),
});

export const wsPoolSyncChecksumSchema = z.object({
  roomId: roomIdSchema,
  turnNumber: z.number().int().min(0).max(10_000),
  checksum: z.number().int().min(0),
});

export const wsGameInviteRespondSchema = z.object({
  roomId: roomIdSchema,
  gameType: z.enum([
    'pool',
    'chapas',
    'headsoccer',
    'penalty',
    'racing3d',
    'gyrohockey',
    'motiontv',
    'gyrospace',
    'gyrobowling',
    'gyrotennis',
    'gyrolab',
    'pingpong',
    'soccerpong',
    'bomberman',
    'pacman',
    'tetris',
    'hextris',
    'game2048',
    'flappy',
    'hexgl',
    'arkanoid',
    'invaders',
    'tvtrivia',
    'poker',
    'blackjack',
    'parchis',
    'uno',
    'pinturillo',
    'chess',
    'checkers',
    'connect4',
  ]),
  inviteId: z.string().max(128).optional(),
  response: z.enum(['accepted', 'declined']),
});

export const wsGameSwitchSchema = z.object({
  roomId: roomIdSchema,
  targetGame: z.enum([
    'pool',
    'chapas',
    'headsoccer',
    'penalty',
    'racing3d',
    'gyrohockey',
    'motiontv',
    'gyrospace',
    'gyrobowling',
    'gyrotennis',
    'gyrolab',
    'pingpong',
    'soccerpong',
    'bomberman',
    'pacman',
    'tetris',
    'hextris',
    'game2048',
    'flappy',
    'hexgl',
    'arkanoid',
    'invaders',
    'tvtrivia',
    'poker',
    'blackjack',
    'parchis',
    'uno',
    'pinturillo',
    'chess',
    'checkers',
    'connect4',
  ]),
});

export const wsChapasRoomSchema = z.object({
  roomId: roomIdSchema,
});

export const wsChapasJoinSeatSchema = z.object({
  roomId: roomIdSchema,
  seatIndex: z.union([z.literal(0), z.literal(1), z.literal(2), z.literal(3), z.literal('spectate')]),
});

export const wsChapasUpdateTeamSchema = z.object({
  roomId: roomIdSchema,
  team: z.enum(['A', 'B']),
  flag: z.enum(['ar', 'es', 'br', 'fr', 'ma', 'pt', 'it', 'de']),
});

export const wsChapasToggleBotsSchema = z.object({
  roomId: roomIdSchema,
  botsEnabled: z.boolean(),
});

const chapasShotDetailsSchema = z.object({
  capId: z.string().trim().min(2).max(12),
  angle: z.number().min(-Math.PI * 4).max(Math.PI * 4),
  power: z.number().min(0).max(1),
});

export const wsChapasShootSchema = z.union([
  z.object({
    roomId: roomIdSchema,
    shot: chapasShotDetailsSchema,
  }),
  z.object({
    roomId: roomIdSchema,
    capId: z.string().trim().min(2).max(12),
    angle: z.number().min(-Math.PI * 4).max(Math.PI * 4),
    power: z.number().min(0).max(1),
  }),
]);

export const wsHeadSoccerRoomSchema = z.object({
  roomId: roomIdSchema,
});

export const wsHeadSoccerJoinSeatSchema = z.object({
  roomId: roomIdSchema,
  seatIndex: z.union([z.literal(0), z.literal(1), z.literal('spectate')]),
});

export const wsHeadSoccerSelectSkinSchema = z.object({
  roomId: roomIdSchema,
  skinId: z.enum(['striker', 'maestro', 'furia', 'astro', 'titan', 'ninja']),
});

export const wsHeadSoccerInputSchema = z.object({
  roomId: roomIdSchema,
  side: z.union([z.literal(0), z.literal(1)]),
  input: z.object({
    left: z.boolean(),
    right: z.boolean(),
    jump: z.boolean(),
    kick: z.boolean(),
  }),
});

export const wsHeadSoccerSyncStateSchema = z.object({
  roomId: roomIdSchema,
  sim: z.object({
    tick: z.number(),
    phase: z.enum(['playing', 'goal', 'finished']),
    timeLeftSec: z.number(),
    isGoldenGoal: z.boolean(),
    goalPauseTimer: z.number(),
    goalBannerSide: z.union([z.literal(0), z.literal(1), z.null()]),
    winnerSide: z.union([z.literal(0), z.literal(1), z.null()]),
    scores: z.tuple([z.number(), z.number()]),
    players: z.array(z.any()).length(2),
    ball: z.any(),
  }),
});

export const wsPokerStartSchema = z.object({
  roomId: roomIdSchema,
  botsEnabled: z.boolean().optional(),
});

export const wsPokerJoinSeatSchema = z.object({
  roomId: roomIdSchema,
  seatIndex: z.union([z.number().int().min(0).max(5), z.literal('spectate')]).optional(),
});

export const wsPokerToggleBotsSchema = z.object({
  roomId: roomIdSchema,
  botsEnabled: z.boolean(),
});

export const wsPokerActionSchema = z.object({
  roomId: roomIdSchema,
  action: z.enum(['fold', 'check', 'call', 'raise', 'all_in']),
  raiseTo: z.number().min(0).max(1_000_000).optional(),
});

export const wsBlackjackJoinSeatSchema = z.object({
  roomId: roomIdSchema,
  seatIndex: z.union([z.number().int().min(0).max(3), z.literal('spectate')]).optional(),
});

export const wsBlackjackBetSchema = z.object({
  roomId: roomIdSchema,
  op: z.union([
    z.object({ kind: z.literal('add'), amount: z.number().int().min(1).max(100_000) }),
    z.object({ kind: z.literal('clear') }),
    z.object({ kind: z.literal('rebet') }),
    z.object({ kind: z.literal('rebuy') }),
  ]),
});

export const wsBlackjackActionSchema = z.object({
  roomId: roomIdSchema,
  action: z.enum(['hit', 'stand', 'double', 'split']),
});

export const wsCinema3dEnterMoveSchema = z.object({
  roomId: roomIdSchema,
  x: z.number().min(-8).max(8).optional(),
  y: z.number().min(0).max(6).optional(),
  z: z.number().min(-6).max(10).optional(),
  yaw: z.number().min(-Math.PI * 4).max(Math.PI * 4).optional(),
  seatId: z.string().trim().max(24).nullable().optional(),
  hasPopcorn: z.boolean().optional(),
});

export const wsCinema3dActionSchema = z.object({
  roomId: roomIdSchema,
  action: z.enum(['idle', 'eat_popcorn', 'throw_popcorn', 'wave', 'clap', 'cheer', 'say']),
  text: z.string().trim().max(90).optional(),
  hasPopcorn: z.boolean().optional(),
});

export const wsCinema3dInteractSchema = z.object({
  roomId: roomIdSchema,
  targetUserId: safeIdSchema,
  kind: z.enum(['pass_popcorn', 'highfive', 'wave_at']),
});

export const wsStadiumToggleSchema = z.object({
  roomId: roomIdSchema,
  enabled: z.boolean(),
  lighting: z.enum(['day', 'sunset', 'night']).optional(),
});

export const wsStadiumLightingSchema = z.object({
  roomId: roomIdSchema,
  lighting: z.enum(['day', 'sunset', 'night']),
});

export const wsStadiumPickSeatSchema = z.object({
  roomId: roomIdSchema,
  seatId: z.string().trim().min(2).max(24),
});

export const wsStadiumReactionSchema = z.object({
  roomId: roomIdSchema,
  kind: z.enum(['goal', 'applause', 'whistle']),
});

export const wsStadiumLookSchema = z.object({
  roomId: roomIdSchema,
  yaw: z.number().min(-Math.PI).max(Math.PI),
  pitch: z.number().min(-Math.PI * 0.5).max(Math.PI * 0.5),
});

export const wsGyroJoinSchema = z.object({
  roomId: roomIdSchema,
  deviceName: z.string().trim().max(40).optional(),
  role: z.enum(['controller', 'display']),
  preferredSlot: z.union([z.literal(1), z.literal(2)]).optional(),
  gameId: z.string().trim().max(32).optional(),
});

export const wsGyroInputSchema = z.object({
  roomId: roomIdSchema,
  playerSlot: z.union([z.literal(1), z.literal(2)]).optional(),
  steer: z.number().min(-1).max(1),
  throttle: z.number().min(0).max(1),
  brake: z.number().min(0).max(1),
  pitch: z.number().min(-1).max(1).optional(),
  swing: z.number().min(0).max(3).optional(),
  roll: z.number().min(-1).max(1).optional(),
  gameMode: z.string().trim().max(32).optional(),
  nitro: z.boolean().optional(),
  handbrake: z.boolean().optional(),
  cameraCycle: z.boolean().optional(),
  horn: z.boolean().optional(),
  carSelect: z.string().trim().max(32).optional(),
  trackSelect: z.string().trim().max(32).optional(),
  autoGasToggle: z.boolean().optional(),
  seq: z.number().int().min(0).max(1_000_000_000),
  ts: z.number().min(0),
});

export const wsRacingTelemetrySchema = z.object({
  roomId: roomIdSchema,
  speedKmh: z.number().min(0).max(600),
  rpmPct: z.number().min(0).max(100),
  gear: z.number().int().min(0).max(8),
  lap: z.number().int().min(1).max(99),
  totalLaps: z.number().int().min(1).max(99),
  position: z.number().int().min(1).max(16),
  totalCars: z.number().int().min(1).max(16),
  nitroPct: z.number().min(0).max(100),
  collisionImpact: z.number().min(0).max(1).optional(),
  offroad: z.boolean().optional(),
  raceState: z.enum(['countdown', 'racing', 'finished']),
  lapTimeMs: z.number().min(0).max(3_600_000).optional(),
  bestLapMs: z.number().min(0).max(3_600_000).optional(),
  targetSlot: z.union([z.literal(1), z.literal(2)]).optional(),
  hapticPulseMs: z.number().int().min(0).max(500).optional(),
  scoreP1: z.number().int().min(0).max(999).optional(),
  scoreP2: z.number().int().min(0).max(999).optional(),
  eventTag: z.string().trim().max(32).optional(),
  carId: z.string().trim().max(32).optional(),
  trackId: z.string().trim().max(32).optional(),
  autoGas: z.boolean().optional(),
});

export const wsCastCodeSchema = z
  .string()
  .trim()
  .regex(/^\d{4}$/);

export const wsCastRegisterSchema = z.object({
  code: wsCastCodeSchema,
  deviceName: z.string().trim().min(1).max(60).optional().default('RiffanTV Smart TV'),
  platform: z.string().trim().max(32).optional().default('tv'),
  enabled: z.boolean().optional().default(true),
  supportsWebRtc: z.boolean().optional().default(true),
});

export const wsCastToggleSchema = z.object({
  code: wsCastCodeSchema,
  enabled: z.boolean(),
});

export const wsCastSenderJoinSchema = z.object({
  code: wsCastCodeSchema,
  senderId: safeIdSchema,
  senderName: z.string().trim().min(1).max(50).optional().default('Navegador'),
  browserInfo: z.string().trim().max(80).optional(),
});

export const wsCastSenderLeaveSchema = z.object({
  code: wsCastCodeSchema,
  senderId: safeIdSchema.optional(),
});

export const wsCastSignalSchema = z.object({
  code: wsCastCodeSchema,
  senderId: safeIdSchema,
  signalType: z.enum(['offer', 'answer', 'ice']),
  sdp: z
    .object({
      type: z.string().min(1).max(32),
      sdp: z.string().max(48_000).optional(),
    })
    .optional(),
  candidate: z
    .object({
      candidate: z.string().max(4096),
      sdpMid: z.string().max(64).nullable().optional(),
      sdpMLineIndex: z.number().int().min(0).max(64).nullable().optional(),
      usernameFragment: z.string().max(256).nullable().optional(),
    })
    .optional(),
});

export const wsCastMediaEventSchema = z.object({
  code: wsCastCodeSchema,
  senderId: safeIdSchema.optional(),
  action: z.enum([
    'mirror_start',
    'mirror_stop',
    'show_photo',
    'play_media',
    'play_url',
    'control',
    'ping',
  ]),
  kind: z.enum(['screen', 'camera', 'canvas', 'photo', 'video', 'audio', 'url']).optional(),
  mediaUrl: z.string().max(1500).optional(),
  title: z.string().max(180).optional(),
  subtitle: z.string().max(180).optional(),
  mimeType: z.string().max(100).optional(),
  senderName: z.string().max(50).optional(),
  index: z.number().int().min(0).max(500).optional(),
  total: z.number().int().min(0).max(500).optional(),
  rotation: z.number().int().min(0).max(360).optional(),
  hasAudio: z.boolean().optional(),
  cmd: z
    .enum([
      'play',
      'pause',
      'toggle_play',
      'play_pause',
      'seek',
      'seek_delta',
      'replay_25s',
      'channel_switch',
      'volume',
      'mute',
      'unmute',
      'subtitle_toggle',
      'audio_preset',
      'rotate',
      'stop',
    ])
    .optional(),
  value: z.number().min(-3600).max(86400).optional(),
  channelId: z.string().trim().max(120).optional(),
  preset: z.enum(['flat', 'cinema', 'stadium', 'vocal', 'spatial3d']).optional(),
});

export const wsSecondScreenCommandSchema = z.object({
  code: wsCastCodeSchema,
  command: z.enum([
    'channel_switch',
    'play_pause',
    'seek',
    'replay_25s',
    'volume',
    'subtitle_toggle',
    'audio_preset',
  ]),
  channelId: z.string().trim().max(120).optional(),
  channelName: z.string().trim().max(180).optional(),
  sourceUrl: z.string().trim().max(1500).optional(),
  seekSec: z.number().min(-3600).max(86400).optional(),
  volume: z.number().min(0).max(1).optional(),
  subtitleEnabled: z.boolean().optional(),
  subtitleTrackId: z.string().trim().max(80).optional(),
  audioPreset: z.enum(['flat', 'cinema', 'stadium', 'vocal', 'spatial3d']).optional(),
});

export const wsCastFrameChunkSchema = z.object({
  code: wsCastCodeSchema,
  senderId: safeIdSchema,
  frameData: z.string().min(32).max(220_000),
  width: z.number().int().min(64).max(1920).optional(),
  height: z.number().int().min(64).max(1080).optional(),
  seq: z.number().int().min(0).max(10_000_000).optional(),
});

export const wsCastPlaybackStatusSchema = z.object({
  code: wsCastCodeSchema,
  senderId: safeIdSchema.optional(),
  activeKind: z.enum(['idle', 'screen', 'camera', 'canvas', 'photo', 'video', 'audio', 'url']),
  state: z.enum(['idle', 'connecting', 'playing', 'paused', 'ended', 'error']),
  title: z.string().max(180).optional(),
  currentTime: z.number().min(0).max(86400).optional(),
  duration: z.number().min(0).max(86400).optional(),
  paused: z.boolean().optional(),
  muted: z.boolean().optional(),
  volume: z.number().min(0).max(1).optional(),
  rotation: z.number().int().min(0).max(360).optional(),
  error: z.string().max(200).optional(),
});

export const wsMotionCodeSchema = z
  .string()
  .trim()
  .regex(/^\d{4}$/);

export const wsMotionTvRegisterSchema = z.object({
  code: wsMotionCodeSchema,
  deviceName: z.string().trim().min(1).max(60).optional().default('Pantalla TV'),
});

export const wsMotionCamJoinSchema = z.object({
  code: wsMotionCodeSchema,
  senderId: safeIdSchema,
  deviceName: z.string().trim().max(60).optional().default('Cámara Móvil'),
});

export const wsMotionCamLeaveSchema = z.object({
  code: wsMotionCodeSchema,
  senderId: safeIdSchema.optional(),
});

export const wsMotionSignalSchema = z.object({
  code: wsMotionCodeSchema,
  senderId: safeIdSchema,
  signalType: z.enum(['offer', 'answer', 'ice', 'fallback']),
  sdp: z
    .object({
      type: z.string().min(1).max(32),
      sdp: z.string().max(48_000).optional(),
    })
    .optional(),
  candidate: z
    .object({
      candidate: z.string().max(4000),
      sdpMid: z.string().max(128).nullable().optional(),
      sdpMLineIndex: z.number().int().min(0).max(32).nullable().optional(),
      usernameFragment: z.string().max(256).nullable().optional(),
    })
    .optional(),
});

export const wsMotionVideoFrameSchema = z.object({
  code: wsMotionCodeSchema,
  senderId: safeIdSchema,
  frameData: z.string().min(32).max(220_000),
  width: z.number().int().min(64).max(1920).optional(),
  height: z.number().int().min(64).max(1080).optional(),
  seq: z.number().int().min(0).max(10_000_000).optional(),
});

export const wsMotionTrackFrameSchema = z.object({
  code: wsMotionCodeSchema,
  senderId: safeIdSchema,
  frame: z.record(z.string(), z.any()),
});

export const wsMotionTvCommandSchema = z.object({
  code: wsMotionCodeSchema,
  senderId: safeIdSchema.optional(),
  cmd: z.enum([
    'switch_camera',
    'set_quality',
    'set_mirror',
    'select_game',
    'start_game',
    'pause_game',
    'restart_game',
    'clear_canvas',
    'capture_photo',
    'request_offer',
  ]),
  value: z.union([z.string().max(120), z.number(), z.boolean()]).optional(),
});

export const wsEnvelopeSchema = z.object({
  type: z.string().trim().min(1).max(48),
  payload: z.record(z.string(), z.any()).optional().default({}),
});

interface RateBucket {
  tokens: number;
  lastRefillMs: number;
}

const WS_EVENT_LIMITS: Record<string, { max: number; windowMs: number }> = {
  JOIN_ROOM: { max: 10, windowMs: 10_000 },
  SEND_CHAT: { max: 8, windowMs: 5_000 },
  SEND_REACTION: { max: 14, windowMs: 5_000 },
  POLL_START: { max: 3, windowMs: 25_000 },
  GAME_MOVE: { max: 30, windowMs: 5_000 },
  PARTY_GAME_ACTION: { max: 30, windowMs: 5_000 },
  GAME_INVITE_RESPOND: { max: 20, windowMs: 5_000 },
  GAME_SWITCH: { max: 15, windowMs: 5_000 },
  TYPING_STATE: { max: 20, windowMs: 5_000 },
  VOICE_JOIN: { max: 12, windowMs: 10_000 },
  VOICE_LEAVE: { max: 12, windowMs: 10_000 },
  VOICE_STATE_UPDATE: { max: 30, windowMs: 10_000 },
  VOICE_SIGNAL: { max: 120, windowMs: 10_000 },
  PINTURILLO_STROKE: { max: 90, windowMs: 5_000 },
  PINTURILLO_GUESS: { max: 15, windowMs: 5_000 },
  POOL_TAKE_SHOT: { max: 10, windowMs: 5_000 },
  POOL_PLACE_CUE: { max: 30, windowMs: 5_000 },
  POOL_CALL_POCKET: { max: 20, windowMs: 5_000 },
  POOL_SYNC_CHECKSUM: { max: 20, windowMs: 5_000 },
  CHAPAS_SHOOT: { max: 15, windowMs: 5_000 },
  HEADSOCCER_INPUT: { max: 180, windowMs: 5_000 },
  HEADSOCCER_SYNC_STATE: { max: 180, windowMs: 5_000 },
  POKER_ACTION: { max: 25, windowMs: 5_000 },
  BLACKJACK_BET: { max: 40, windowMs: 5_000 },
  BLACKJACK_ACTION: { max: 25, windowMs: 5_000 },
  CINEMA3D_ENTER: { max: 15, windowMs: 10_000 },
  CINEMA3D_MOVE: { max: 160, windowMs: 10_000 },
  CINEMA3D_ACTION: { max: 35, windowMs: 5_000 },
  CINEMA3D_INTERACT: { max: 25, windowMs: 5_000 },
  CINEMA3D_LEAVE: { max: 15, windowMs: 10_000 },
  STADIUM_TOGGLE: { max: 12, windowMs: 10_000 },
  STADIUM_SET_LIGHTING: { max: 20, windowMs: 10_000 },
  STADIUM_PICK_SEAT: { max: 30, windowMs: 10_000 },
  STADIUM_REACTION: { max: 18, windowMs: 5_000 },
  STADIUM_LOOK_UPDATE: { max: 120, windowMs: 10_000 },
  GYRO_CONTROLLER_JOIN: { max: 20, windowMs: 10_000 },
  GYRO_INPUT_UPDATE: { max: 450, windowMs: 5_000 },
  RACING_TV_TELEMETRY: { max: 200, windowMs: 5_000 },
  CAST_REGISTER_RECEIVER: { max: 25, windowMs: 10_000 },
  CAST_RECEIVER_TOGGLE: { max: 20, windowMs: 10_000 },
  CAST_SENDER_JOIN: { max: 20, windowMs: 10_000 },
  CAST_SENDER_LEAVE: { max: 20, windowMs: 10_000 },
  CAST_SIGNAL: { max: 240, windowMs: 10_000 },
  CAST_MEDIA_EVENT: { max: 120, windowMs: 10_000 },
  SECOND_SCREEN_COMMAND: { max: 90, windowMs: 10_000 },
  CAST_FRAME_CHUNK: { max: 180, windowMs: 5_000 },
  CAST_PLAYBACK_STATUS: { max: 60, windowMs: 5_000 },
  MOTION_TV_REGISTER: { max: 25, windowMs: 10_000 },
  MOTION_CAM_JOIN: { max: 25, windowMs: 10_000 },
  MOTION_CAM_LEAVE: { max: 25, windowMs: 10_000 },
  MOTION_SIGNAL: { max: 300, windowMs: 10_000 },
  MOTION_VIDEO_FRAME: { max: 220, windowMs: 5_000 },
  MOTION_TRACK_FRAME: { max: 450, windowMs: 5_000 },
  MOTION_TV_COMMAND: { max: 80, windowMs: 10_000 },
  __GLOBAL__: { max: 1400, windowMs: 10_000 },
};

export class WsRateLimiter {
  private readonly buckets = new WeakMap<object, Map<string, RateBucket>>();

  allow(clientKey: object, eventType: string): boolean {
    let clientMap = this.buckets.get(clientKey);
    if (!clientMap) {
      clientMap = new Map();
      this.buckets.set(clientKey, clientMap);
    }

    const now = Date.now();
    // Token bucket por clave: capacidad = max, refill continuo a
    // max/windowMs tokens por ms. A diferencia del contador anterior con
    // reset fijo, no existe frontera de ventana: tras agotar el bucket solo
    // se recupera a razón de un token cada windowMs/max ms, de modo que no
    // pueden permitirse ~2x limite en dos ventanas pegadas (burst en la
    // frontera) y el refill proporcional cubre pausas largas sin castigar.
    const checkBucket = (key: string, max: number, windowMs: number): boolean => {
      if (max <= 0 || windowMs <= 0) {
        return false;
      }
      const tokensPerMs = max / windowMs;
      const existing = clientMap!.get(key);
      let bucket: RateBucket;
      if (!existing) {
        bucket = { tokens: max - 1, lastRefillMs: now };
        clientMap!.set(key, bucket);
        return true;
      }
      const elapsedMs = now - existing.lastRefillMs;
      if (elapsedMs > 0) {
        bucket = {
          tokens: Math.min(max, existing.tokens + elapsedMs * tokensPerMs),
          lastRefillMs: now,
        };
        clientMap!.set(key, bucket);
      } else {
        bucket = existing;
      }
      if (bucket.tokens < 1) {
        return false;
      }
      bucket.tokens -= 1;
      return true;
    };

    const globalLimit = WS_EVENT_LIMITS.__GLOBAL__;
    if (!checkBucket('__GLOBAL__', globalLimit.max, globalLimit.windowMs)) {
      return false;
    }

    const specific = WS_EVENT_LIMITS[eventType];
    if (specific && !checkBucket(eventType, specific.max, specific.windowMs)) {
      return false;
    }

    return true;
  }
}
