export type MotionGameId = 'fruit' | 'draw' | 'eat' | 'beat' | 'sandbox';

export type HandGesture = 'open_palm' | 'pinch' | 'fist' | 'point' | 'peace' | 'unknown';

export type BladeThemeId = 'cyan' | 'solar' | 'rainbow' | 'emerald';

export interface NormalizedPoint {
  x: number; // 0..1 left-to-right (already mirror-adjusted for display)
  y: number; // 0..1 top-to-bottom
}

export interface TrackedHand {
  id: string;
  handedness: 'Left' | 'Right';
  indexTip: NormalizedPoint;
  thumbTip: NormalizedPoint;
  palmCenter: NormalizedPoint;
  fingertips: NormalizedPoint[]; // thumb, index, middle, ring, pinky
  vx: number; // normalized units/sec
  vy: number;
  speed: number;
  gesture: HandGesture;
  pinchStrength: number; // 0..1
  confidence: number;
}

export interface TrackedFace {
  id: string;
  nose: NormalizedPoint;
  mouthCenter: NormalizedPoint;
  mouthWidth: number; // normalized width
  mouthOpenRatio: number; // 0..1
  isMouthOpen: boolean;
  foreheadTop: NormalizedPoint;
  leftEye: NormalizedPoint;
  rightEye: NormalizedPoint;
  headRollRad: number;
  faceWidth: number;
  isSmiling: boolean;
  winkLeft: boolean;
  winkRight: boolean;
}

export interface MotionTrackingFrame {
  ts: number;
  hands: TrackedHand[];
  faces: TrackedFace[];
  /** Fallback optical-flow motion hotspots when AI models are warming up or offline */
  motionBlobs: Array<{ x: number; y: number; intensity: number }>;
  engineMode: 'mediapipe_gpu' | 'mediapipe_cpu' | 'optical_fallback' | 'pointer_fallback';
}

export interface MotionGameMeta {
  id: MotionGameId;
  title: string;
  shortTitle: string;
  subtitle: string;
  howToPlay: string;
  accent: string;
  requiresFace?: boolean;
  isTimed: boolean;
  durationSec: number;
}

export const MOTION_GAMES_CATALOG: MotionGameMeta[] = [
  {
    id: 'fruit',
    title: 'Katana Fruta Neón',
    shortTitle: 'Katana Fruta',
    subtitle: 'Corta frutas al vuelo, encadena combos y esquiva bombas',
    howToPlay: 'Mueve rápido las manos para lanzar tajos de katana. Evita las bombas con mecha.',
    accent: '#22D3EE',
    isTimed: true,
    durationSec: 60,
  },
  {
    id: 'draw',
    title: 'Lienzo en el Aire',
    shortTitle: 'Dibujar Aire',
    subtitle: 'Pellizca el aire para pintar trazos de neón y jugar a Pictionary',
    howToPlay: 'Junta índice y pulgar para pintar. Abre la palma sobre los colores o usa Limpiar.',
    accent: '#A855F7',
    isTimed: false,
    durationSec: 0,
  },
  {
    id: 'eat',
    title: 'Lluvia Glotona AR',
    shortTitle: 'Comer Cara',
    subtitle: 'Mueve la cabeza y abre la boca para devorar comida al vuelo',
    howToPlay: 'Abre bien la boca para atrapar pizzas, sushi y estrellas. ¡Cierra ante bombas!',
    accent: '#F59E0B',
    requiresFace: true,
    isTimed: true,
    durationSec: 55,
  },
  {
    id: 'beat',
    title: 'Pulso Galáctico 2P',
    shortTitle: 'Pulso Ritmo',
    subtitle: 'Destroza orbes de ritmo y desvía meteoritos (1 o 2 jugadores)',
    howToPlay: 'Golpea los objetivos de energía cuando el anillo coincida. Hasta 4 manos a la vez.',
    accent: '#F43F5E',
    isTimed: true,
    durationSec: 60,
  },
  {
    id: 'sandbox',
    title: 'Espejo Mágico AR',
    shortTitle: 'Espejo AR',
    subtitle: 'Burbujas físicas, corona real, visor láser y chispas en tus dedos',
    howToPlay: 'Modo libre: explota burbujas, mueve los dedos con fuego y guarda fotos AR.',
    accent: '#10B981',
    isTimed: false,
    durationSec: 0,
  },
];

export const PICTIONARY_PROMPTS = [
  'Un cohete espacial',
  'Una porción de pizza',
  'Un gato con corona',
  'Un sol con gafas',
  'Un balón de fútbol',
  'Un coche deportivo',
  'Una guitarra eléctrica',
  'Un fantasma simpático',
  'Una casa en la playa',
  'Un helado gigante',
  'Un rayo de tormenta',
  'Un corazón con alas',
];

export interface MotionHudSnapshot {
  score: number;
  combo: number;
  maxCombo: number;
  lives: number;
  maxLives: number;
  timeLeftSec: number;
  phase: 'lobby' | 'playing' | 'paused' | 'gameover';
  gameId: MotionGameId;
  activeColor: string;
  brushSize: number;
  pictionaryPrompt: string;
  bannerText: string | null;
  peakPhotoDataUrl: string | null;
  stats: {
    hits: number;
    misses: number;
    caloriesEst: number;
  };
}

export const MOTION_RTC_CONFIG: RTCConfiguration = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
    { urls: 'stun:stun2.l.google.com:19302' },
  ],
  iceCandidatePoolSize: 4,
};
