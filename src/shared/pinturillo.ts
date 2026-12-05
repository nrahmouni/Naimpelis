export const PINTURILLO_SWATCHES = [
  '#000000',
  '#ffffff',
  '#ef4444',
  '#f97316',
  '#eab308',
  '#22c55e',
  '#3b82f6',
  '#a855f7',
  '#ec4899',
  '#78716c',
];

export interface PinturilloStroke {
  id: string;
  color: string;
  size: number;
  points: Array<{ x: number; y: number }>;
}

export interface PinturilloWord {
  id: string;
  es: string;
  en: string;
  ca?: string;
  category?: string;
}

export interface PinturilloPlayer {
  id: string;
  name: string;
  avatar: string;
  color: string;
  score: number;
  isBot: boolean;
  guessedThisRound: boolean;
}

export interface PinturilloGameState {
  id: string;
  gameType: 'pinturillo';
  status: 'choosing' | 'drawing' | 'round_end' | 'finished';
  round: number;
  maxRounds: number;
  drawerSeat: number;
  players: PinturilloPlayer[];
  secretWord: PinturilloWord | null;
  wordChoices: PinturilloWord[];
  maskedWord: string;
  hintIndices: number[];
  strokes: PinturilloStroke[];
  phaseDeadlineAt: number;
  roundDurationSec: number;
  winnerPlayerId: string | null;
  awaitingHostStart?: boolean;
  updatedAt?: number;
}

export const DEFAULT_PINTURILLO_WORDS: PinturilloWord[] = [
  { id: 'sol', es: 'sol', en: 'sun', ca: 'sol', category: 'naturaleza' },
  { id: 'casa', es: 'casa', en: 'house', ca: 'casa', category: 'objetos' },
  { id: 'gato', es: 'gato', en: 'cat', ca: 'gat', category: 'animales' },
  { id: 'perro', es: 'perro', en: 'dog', ca: 'gos', category: 'animales' },
  { id: 'arbol', es: 'árbol', en: 'tree', ca: 'arbre', category: 'naturaleza' },
  { id: 'coche', es: 'coche', en: 'car', ca: 'cotxe', category: 'vehiculos' },
  { id: 'avion', es: 'avión', en: 'airplane', ca: 'avió', category: 'vehiculos' },
  { id: 'pelota', es: 'pelota', en: 'ball', ca: 'pilota', category: 'deportes' },
  { id: 'guitarra', es: 'guitarra', en: 'guitar', ca: 'guitarra', category: 'musica' },
  { id: 'estrella', es: 'estrella', en: 'star', ca: 'estrella', category: 'espacio' },
  { id: 'luna', es: 'luna', en: 'moon', ca: 'lluna', category: 'espacio' },
  { id: 'reloj', es: 'reloj', en: 'clock', ca: 'rellotge', category: 'objetos' },
];

export function buildMaskedWord(word: string, revealed: number[]): string {
  const chars = Array.from(word);
  return chars
    .map((ch, idx) => {
      if (ch === ' ' || ch === '-') return ch;
      if (revealed.includes(idx)) return ch;
      return '_';
    })
    .join(' ');
}

export function createInitialPinturilloState(
  players: Array<{ id: string; name: string; avatar?: string; color?: string }>,
  words: PinturilloWord[] = DEFAULT_PINTURILLO_WORDS,
  opts?: { waitForHost?: boolean }
): PinturilloGameState {
  const pList: PinturilloPlayer[] = players.map((p) => ({
    id: p.id,
    name: p.name,
    avatar: p.avatar || '🎨',
    color: p.color || '#9146FF',
    score: 0,
    isBot: false,
    guessedThisRound: false,
  }));

  // Fill bots if less than 3 players (Pinturillo requires >= 3)
  const botPresets = [
    { name: 'Bot Dalí', avatar: '🎨', color: '#10B981' },
    { name: 'Bot Frida', avatar: '🌺', color: '#F59E0B' },
    { name: 'Bot Picasso', avatar: '🎭', color: '#3B82F6' },
  ];
  let bIdx = 0;
  while (pList.length < 3 && bIdx < botPresets.length) {
    const bp = botPresets[bIdx++];
    pList.push({
      id: `bot-pinto-${bIdx}`,
      name: bp.name,
      avatar: bp.avatar,
      color: bp.color,
      score: 0,
      isBot: true,
      guessedThisRound: false,
    });
  }

  const shuffledWords = [...words].sort(() => 0.5 - Math.random());
  const choices = shuffledWords.slice(0, 3);

  return {
    id: `pinto-${Date.now()}`,
    gameType: 'pinturillo',
    status: 'choosing',
    round: 1,
    maxRounds: 3,
    drawerSeat: 0,
    players: pList,
    secretWord: null,
    wordChoices: choices,
    maskedWord: choices[0] ? choices[0].es.replace(/[^\s]/g, '_ ') : '___',
    hintIndices: [],
    strokes: [],
    phaseDeadlineAt: Date.now() + 15000,
    roundDurationSec: 60,
    winnerPlayerId: null,
    awaitingHostStart: opts?.waitForHost,
  };
}

export function selectPinturilloWord(
  state: PinturilloGameState,
  userId: string,
  wordId: string
): { ok: boolean; state: PinturilloGameState; error?: string } {
  const drawer = state.players[state.drawerSeat];
  if (drawer && drawer.id !== userId) {
    return { ok: false, state, error: 'No es tu turno de dibujar' };
  }
  const chosen = state.wordChoices.find((w) => w.id === wordId) || state.wordChoices[0];
  if (!chosen) {
    return { ok: false, state, error: 'Palabra no válida' };
  }

  return {
    ok: true,
    state: {
      ...state,
      status: 'drawing',
      secretWord: chosen,
      maskedWord: buildMaskedWord(chosen.es, []),
      hintIndices: [],
      strokes: [],
      phaseDeadlineAt: Date.now() + state.roundDurationSec * 1000,
      updatedAt: Date.now(),
    },
  };
}

export function redactPinturilloForUser(
  state: PinturilloGameState,
  userId: string
): PinturilloGameState {
  const drawer = state.players[state.drawerSeat];
  if (drawer && drawer.id === userId) {
    return state;
  }
  return {
    ...state,
    secretWord: null,
    wordChoices: [],
  };
}

export function addPinturilloStroke(
  state: PinturilloGameState,
  userId: string,
  stroke: PinturilloStroke
): { ok: boolean; state: PinturilloGameState; error?: string } {
  const drawer = state.players[state.drawerSeat];
  if (drawer && drawer.id !== userId) {
    return { ok: false, state, error: 'Solo el dibujante puede trazar' };
  }
  return {
    ok: true,
    state: {
      ...state,
      strokes: [...state.strokes, stroke],
      updatedAt: Date.now(),
    },
  };
}

export function undoPinturilloStroke(
  state: PinturilloGameState,
  userId: string
): { ok: boolean; state: PinturilloGameState; error?: string } {
  const drawer = state.players[state.drawerSeat];
  if (drawer && drawer.id !== userId) {
    return { ok: false, state, error: 'Solo el dibujante puede deshacer' };
  }
  return {
    ok: true,
    state: {
      ...state,
      strokes: state.strokes.slice(0, -1),
      updatedAt: Date.now(),
    },
  };
}

export function clearPinturilloCanvas(
  state: PinturilloGameState,
  userId: string
): { ok: boolean; state: PinturilloGameState; error?: string } {
  const drawer = state.players[state.drawerSeat];
  if (drawer && drawer.id !== userId) {
    return { ok: false, state, error: 'Solo el dibujante puede borrar el lienzo' };
  }
  return {
    ok: true,
    state: {
      ...state,
      strokes: [],
      updatedAt: Date.now(),
    },
  };
}

function normalizeGuess(text: string): string {
  return text
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

export function submitPinturilloGuess(
  state: PinturilloGameState,
  userId: string,
  text: string
): { ok: boolean; outcome: 'correct' | 'close' | 'wrong'; state: PinturilloGameState } {
  if (state.status !== 'drawing' || !state.secretWord) {
    return { ok: false, outcome: 'wrong', state };
  }
  const guess = normalizeGuess(text);
  const esWord = normalizeGuess(state.secretWord.es);
  const enWord = normalizeGuess(state.secretWord.en);
  const caWord = state.secretWord.ca ? normalizeGuess(state.secretWord.ca) : '';

  const isExact = guess === esWord || guess === enWord || (caWord && guess === caWord);
  if (isExact) {
    const nextPlayers = state.players.map((p, idx) => {
      if (p.id === userId && !p.guessedThisRound) {
        return { ...p, score: p.score + 120, guessedThisRound: true };
      }
      if (idx === state.drawerSeat) {
        return { ...p, score: p.score + 40 };
      }
      return p;
    });
    return {
      ok: true,
      outcome: 'correct',
      state: {
        ...state,
        players: nextPlayers,
        updatedAt: Date.now(),
      },
    };
  }

  // Check close guess (e.g. 1 char difference)
  const isClose =
    (esWord.length >= 3 && (guess.startsWith(esWord.slice(0, -1)) || esWord.startsWith(guess))) ||
    (enWord.length >= 3 && (guess.startsWith(enWord.slice(0, -1)) || enWord.startsWith(guess)));

  return {
    ok: true,
    outcome: isClose ? 'close' : 'wrong',
    state,
  };
}

export function revealPinturilloHintIfDue(
  state: PinturilloGameState,
  now: number = Date.now()
): PinturilloGameState {
  if (state.status !== 'drawing' || !state.secretWord) return state;
  const wordChars = Array.from(state.secretWord.es);
  if (state.hintIndices.length >= Math.floor(wordChars.length / 2)) {
    return state;
  }
  const unrevealed = wordChars
    .map((_, i) => i)
    .filter((i) => !state.hintIndices.includes(i) && wordChars[i] !== ' ');
  if (unrevealed.length === 0) return state;

  const nextIdx = unrevealed[Math.floor(Math.random() * unrevealed.length)];
  const nextHints = [...state.hintIndices, nextIdx];
  return {
    ...state,
    hintIndices: nextHints,
    maskedWord: buildMaskedWord(state.secretWord.es, nextHints),
    updatedAt: now,
  };
}

export function advancePinturilloRound(state: PinturilloGameState): PinturilloGameState {
  const nextRound = state.round + 1;
  const nextDrawer = (state.drawerSeat + 1) % state.players.length;
  const choices = [...DEFAULT_PINTURILLO_WORDS].sort(() => 0.5 - Math.random()).slice(0, 3);
  const nextPlayers = state.players.map((p) => ({ ...p, guessedThisRound: false }));

  return {
    ...state,
    round: nextRound,
    drawerSeat: nextDrawer,
    status: 'choosing',
    secretWord: null,
    wordChoices: choices,
    maskedWord: choices[0] ? choices[0].es.replace(/[^\s]/g, '_ ') : '___',
    hintIndices: [],
    strokes: [],
    players: nextPlayers,
    phaseDeadlineAt: Date.now() + 15000,
    updatedAt: Date.now(),
  };
}

export function endPinturilloRound(state: PinturilloGameState): PinturilloGameState {
  return {
    ...state,
    status: 'round_end',
    updatedAt: Date.now(),
  };
}

export function startPinturilloMatch(state: PinturilloGameState): PinturilloGameState {
  return {
    ...state,
    status: 'choosing',
    awaitingHostStart: false,
    updatedAt: Date.now(),
  };
}

export function joinPinturilloPlayer(
  state: PinturilloGameState,
  player: { id: string; name: string; avatar?: string; color?: string }
): PinturilloGameState {
  if (state.players.some((p) => p.id === player.id)) return state;
  const newPlayer: PinturilloPlayer = {
    id: player.id,
    name: player.name,
    avatar: player.avatar || '🎨',
    color: player.color || '#9146FF',
    score: 0,
    isBot: false,
    guessedThisRound: false,
  };
  return {
    ...state,
    players: [...state.players, newPlayer],
    updatedAt: Date.now(),
  };
}

export function pickBotPinturilloGuess(
  state: PinturilloGameState,
  botUserId: string
): string | null {
  if (!state.secretWord || Math.random() < 0.4) return null;
  return state.secretWord.es;
}

export function buildBotSketchStrokes(wordId: string): PinturilloStroke[] {
  return [
    {
      id: `bot-st-1-${wordId}`,
      color: '#3B82F6',
      size: 6,
      points: [
        { x: 0.3, y: 0.3 },
        { x: 0.7, y: 0.3 },
        { x: 0.5, y: 0.7 },
        { x: 0.3, y: 0.3 },
      ],
    },
  ];
}
