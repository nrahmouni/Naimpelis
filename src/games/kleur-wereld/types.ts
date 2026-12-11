export type AgeTier = 'explorer' | 'adventurer' | 'master';

export type WorldId =
  | 'waffle-castle'
  | 'chocolate-jungle'
  | 'underwater-reef'
  | 'outer-space';

export type SubjectId = 'flemish' | 'math' | 'spanish';

export type NodeKind = 'maze' | 'bridge' | 'math-boost' | 'crazy' | 'boss';

export type Direction = 'up' | 'down' | 'left' | 'right';

export type TileKind =
  | 'wall'
  | 'floor'
  | 'start'
  | 'honey'
  | 'ice'
  | 'portalA'
  | 'portalB'
  | 'gate'
  | 'decision'
  | 'bridge'
  | 'crazy'
  | 'paintCan'
  | 'mud';

export type AvatarId = 'hamster' | 'waffle' | 'dino' | 'spacecat';

export type TrailId = 'rainbow' | 'flowers' | 'lava' | 'paws' | 'starlight';

export type GameMode = 'tv' | 'mobile' | 'desktop';

export type ActiveView =
  | 'circuit'
  | 'play'
  | 'album'
  | 'builder'
  | 'profiles'
  | 'shop';

export type VocabularySvgKey =
  | 'apple'
  | 'waffle'
  | 'cat'
  | 'dog'
  | 'sun'
  | 'house'
  | 'fish'
  | 'star'
  | 'rocket'
  | 'flower'
  | 'butterfly'
  | 'frog'
  | 'lion'
  | 'elephant'
  | 'chocolate'
  | 'fries'
  | 'crown'
  | 'moon'
  | 'rainbow'
  | 'whale'
  | 'octopus'
  | 'turtle'
  | 'heart'
  | 'cloud'
  | 'tree'
  | 'train'
  | 'bike'
  | 'book'
  | 'pencil'
  | 'cake'
  | 'strawberry'
  | 'guitar';

export interface GridCoord {
  row: number;
  col: number;
}

export interface CurriculumQuestion {
  id: string;
  tier: AgeTier;
  subject: SubjectId;
  promptVlaams: string;
  promptSpanish: string;
  promptEnglish: string;
  options: [string, string, string] | [string, string, string, string];
  correctIndex: number;
  hintVlaams: string;
  hintSpanish: string;
  speakText?: string;
  speakLang?: 'nl-BE' | 'es-ES';
  svgKey?: VocabularySvgKey;
  aiSvgMarkup?: string;
}

export interface DecisionCorridorQuestion {
  id: string;
  tier: AgeTier;
  subject: SubjectId;
  prompt: string;
  leftLabel: string;
  rightLabel: string;
  correctSide: 'left' | 'right';
  hint: string;
  speakText?: string;
  speakLang?: 'nl-BE' | 'es-ES';
}

export interface CrazyChallenge {
  id: string;
  tier: AgeTier;
  titleVlaams: string;
  titleSpanish: string;
  instructionVlaams: string;
  instructionSpanish: string;
  durationSec: number;
  svgKey: VocabularySvgKey;
  coinsReward: number;
}

export interface StickerEntry {
  id: string;
  worldId: WorldId;
  vlaams: string;
  spanish: string;
  english: string;
  vlaamsPhrase: string;
  spanishPhrase: string;
  svgKey: VocabularySvgKey;
}

export interface WorldMeta {
  id: WorldId;
  order: number;
  nameVlaams: string;
  nameSpanish: string;
  nameEnglish: string;
  subtitle: string;
  primaryColor: string;
  secondaryColor: string;
  paintPalette: readonly [string, string, string, string];
  wallColor: string;
  wallStroke: string;
  floorUnpainted: string;
  bossId: 'waffle-dragon' | 'jungle-chameleon' | 'coral-golem' | 'space-octopus';
  bossNameVlaams: string;
  bossNameSpanish: string;
}

export interface WorldNodeSpec {
  id: string;
  worldId: WorldId;
  indexInWorld: number; // 0..4 (4 is boss)
  globalIndex: number; // 0..19
  kind: NodeKind;
  titleVlaams: string;
  titleSpanish: string;
  subjectFocus: SubjectId | 'mixed';
  mapX: number; // 0..1000 SVG coordinate
  mapY: number; // 0..420 SVG coordinate
  stickerRewardId: string;
}

export interface DecisionTileMeta {
  row: number;
  col: number;
  side: 'left' | 'right';
  label: string;
  isCorrect: boolean;
  questionId: string;
}

export interface MazeLevelSpec {
  id: string;
  worldId: WorldId;
  tier: AgeTier;
  nodeKind: NodeKind;
  rows: number;
  cols: number;
  grid: TileKind[][];
  start: GridCoord;
  optimalMoves: number;
  starThresholds: {
    three: number;
    two: number;
  };
  gateCoords: GridCoord[];
  decisionPrompt?: DecisionCorridorQuestion;
  decisionTiles?: DecisionTileMeta[];
  critterSpawns: GridCoord[];
  paintCanCoords: GridCoord[];
  isCustom?: boolean;
  customName?: string;
}

export interface CritterEntity {
  id: string;
  row: number;
  col: number;
  dir: Direction;
  captured: boolean;
  color: string;
}

export interface SlideSegment {
  from: GridCoord;
  to: GridCoord;
  boosted: boolean;
  teleportedFrom?: GridCoord;
  teleportedTo?: GridCoord;
}

export interface SlideResult {
  moved: boolean;
  segments: SlideSegment[];
  newlyPainted: GridCoord[];
  endPos: GridCoord;
  hitWall: boolean;
  hitHoney: boolean;
  hitIce: boolean;
  usedPortal: boolean;
  triggeredGate?: GridCoord;
  triggeredBridge?: GridCoord;
  triggeredCrazy?: GridCoord;
  triggeredPaintCan?: GridCoord;
  triggeredMud?: { coord: GridCoord; hint: string };
  bumpedCritterId?: string;
  rainbowSplashTiles: GridCoord[];
  coinsEarned: number;
  completedLevel: boolean;
}

export interface KidProfile {
  id: string;
  name: string;
  ageTier: AgeTier;
  avatarId: AvatarId;
  trailId: TrailId;
  coins: number;
  totalStars: number;
  completedNodes: Record<string, number>; // nodeId -> stars (1..3)
  unlockedStickers: string[];
  unlockedAvatars: AvatarId[];
  unlockedTrails: TrailId[];
  questionsAnswered: number;
  correctStreakBest: number;
}

export interface CustomMazeSpec {
  id: string;
  name: string;
  worldId: WorldId;
  rows: number;
  cols: number;
  grid: TileKind[][];
  optimalMoves: number;
  createdBy: string;
  createdAt: number;
}

export interface SiblingSession {
  enabled: boolean;
  profileIds: string[];
  activeTurnIndex: number;
}

export interface KleurWereldSaveState {
  version: number;
  profiles: KidProfile[];
  activeProfileId: string;
  siblingSession: SiblingSession;
  customMazes: CustomMazeSpec[];
  showOnScreenDpad: boolean;
  gyroEnabled: boolean;
  autoTts: boolean;
}

export interface AiCacheEntry {
  key: string;
  kind: 'question' | 'svg' | 'crazy_challenge';
  payload: unknown;
  updatedAt: number;
}

export interface KleurWereldGameProps {
  mode: GameMode;
  lang?: 'es' | 'ca' | 'en';
  mutedOverride?: boolean;
  onToggleMute?: () => void;
  defaultPlayerName?: string;
  onExit: () => void;
}
