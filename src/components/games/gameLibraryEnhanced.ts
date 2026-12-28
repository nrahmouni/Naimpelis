/** Device-local game discovery preferences extended with progression, stats and achievements. */
export interface GameStats {
  /** Total games opened across all titles */
  opens: number;
  /** Total play sessions started */
  sessions: number;
  /** Total seconds played (approx) */
  secondsPlayed: number;
  /** Best score per game id */
  bestScores: Record<string, number>;
  /** Games won per id */
  wins: Record<string, number>;
  /** Games lost per id */
  losses: Record<string, number>;
  /** Draws per id (board games) */
  draws: Record<string, number>;
  /** First open timestamp per id */
  firstOpened: Record<string, number>;
  /** Last open timestamp per id */
  lastOpened: Record<string, number>;
  /** Play count per id */
  playCount: Record<string, number>;
  /** Win streak per id */
  currentStreak: Record<string, number>;
  /** Best streak per id */
  bestStreak: Record<string, number>;
  /** Achievements unlocked per id: { [achievementId]: unlockedAt } */
  achievements: Record<string, number>;
}

export interface GameXp {
  /** Total accumulated XP across all games */
  total: number;
  /** XP in current level */
  current: number;
  /** XP needed for next level */
  next: number;
}

export interface GameLevel {
  /** Current level number (1-based) */
  number: number;
  /** Title for this level */
  title: string;
  /** Color accent for this level tier */
  color: string;
}

export interface GameProgression {
  /** Daily challenge progress: { [gameId]: { completed: boolean, score: number } } */
  dailyChallenges: Record<string, { completed: boolean; score: number; date: string }>;
  /** Weekly challenge progress */
  weeklyChallenges: Record<string, { completed: boolean; score: number; week: string }>;
  /** Last daily reset date */
  lastDailyReset: string;
  /** Last weekly reset week */
  lastWeeklyReset: string;
}

export interface EnhancedGameLibrary {
  favorites: string[];
  recent: string[];
  stats: GameStats;
  xp: GameXp;
  progression: GameProgression;
}

const STORAGE_KEY = 'riffan:game-library:v2';
const MAX_RECENT = 12;
const MAX_FAVORITES = 100;

// Level thresholds: XP needed to reach each level (cumulative)
const LEVEL_THRESHOLDS: number[] = [0, 100, 300, 600, 1000, 1500, 2100, 2800, 3600, 4500, 5500];

const LEVEL_TITLES: Record<number, { title: string; color: string }> = {
  1: { title: 'Novato', color: '#94A3B8' },
  2: { title: 'Aficionado', color: '#38BDF8' },
  3: { title: 'Jugador', color: '#22D3EE' },
  4: { title: 'Experto', color: '#84CC16' },
  5: { title: 'Maestro', color: '#FACC15' },
  6: { title: 'Leyenda', color: '#F43F5E' },
  7: { title: 'Campeón', color: '#A855F7' },
  8: { title: 'Épico', color: '#EC4899' },
  9: { title: 'Mítico', color: '#FB7185' },
  10: { title: 'Inmortal', color: '#9146FF' },
};

function normalizeIds(value: unknown, limit: number): string[] {
  return Array.isArray(value)
    ? [...new Set(value.filter((id): id is string => typeof id === 'string' && /^[a-z0-9_-]{1,64}$/.test(id)))].slice(0, limit)
    : [];
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

export function parseEnhancedGameLibrary(raw: string | null): EnhancedGameLibrary {
  try {
    const parsed = raw ? JSON.parse(raw) : null;
    if (!parsed || typeof parsed !== 'object') return createDefaultLibrary();
    return {
      favorites: normalizeIds(parsed?.favorites, MAX_FAVORITES),
      recent: normalizeIds(parsed?.recent, MAX_RECENT),
      stats: {
        opens: typeof parsed.stats?.opens === 'number' ? parsed.stats.opens : 0,
        sessions: typeof parsed.stats?.sessions === 'number' ? parsed.stats.sessions : 0,
        secondsPlayed: typeof parsed.stats?.secondsPlayed === 'number' ? parsed.stats.secondsPlayed : 0,
        bestScores: typeof parsed.stats?.bestScores === 'object' ? parsed.stats.bestScores : {},
        wins: typeof parsed.stats?.wins === 'object' ? parsed.stats.wins : {},
        losses: typeof parsed.stats?.losses === 'object' ? parsed.stats.losses : {},
        draws: typeof parsed.stats?.draws === 'object' ? parsed.stats.draws : {},
        firstOpened: typeof parsed.stats?.firstOpened === 'object' ? parsed.stats.firstOpened : {},
        lastOpened: typeof parsed.stats?.lastOpened === 'object' ? parsed.stats.lastOpened : {},
        playCount: typeof parsed.stats?.playCount === 'object' ? parsed.stats.playCount : {},
        currentStreak: typeof parsed.stats?.currentStreak === 'object' ? parsed.stats.currentStreak : {},
        bestStreak: typeof parsed.stats?.bestStreak === 'object' ? parsed.stats.bestStreak : {},
        achievements: typeof parsed.stats?.achievements === 'object' ? parsed.stats.achievements : {},
      },
      xp: {
        total: typeof parsed.xp?.total === 'number' ? parsed.xp.total : 0,
        current: typeof parsed.xp?.current === 'number' ? parsed.xp.current : 0,
        next: typeof parsed.xp?.next === 'number' ? parsed.xp.next : 100,
      },
      progression: {
        dailyChallenges: typeof parsed.progression?.dailyChallenges === 'object' ? parsed.progression.dailyChallenges : {},
        weeklyChallenges: typeof parsed.progression?.weeklyChallenges === 'object' ? parsed.progression.weeklyChallenges : {},
        lastDailyReset: typeof parsed.progression?.lastDailyReset === 'string' ? parsed.progression.lastDailyReset : '',
        lastWeeklyReset: typeof parsed.progression?.lastWeeklyReset === 'string' ? parsed.progression.lastWeeklyReset : '',
      },
    };
  } catch {
    return createDefaultLibrary();
  }
}

function createDefaultLibrary(): EnhancedGameLibrary {
  return {
    favorites: [],
    recent: [],
    stats: {
      opens: 0,
      sessions: 0,
      secondsPlayed: 0,
      bestScores: {},
      wins: {},
      losses: {},
      draws: {},
      firstOpened: {},
      lastOpened: {},
      playCount: {},
      currentStreak: {},
      bestStreak: {},
      achievements: {},
    },
    xp: { total: 0, current: 0, next: 100 },
    progression: {
      dailyChallenges: {},
      weeklyChallenges: {},
      lastDailyReset: '',
      lastWeeklyReset: '',
    },
  };
}

export function loadEnhancedGameLibrary(): EnhancedGameLibrary {
  try { return parseEnhancedGameLibrary(localStorage.getItem(STORAGE_KEY)); }
  catch { return createDefaultLibrary(); }
}

export function saveEnhancedGameLibrary(library: EnhancedGameLibrary): void {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(library)); }
  catch { /* Storage can be disabled or full. */ }
}

export function recordGameOpenEnhanced(library: EnhancedGameLibrary, id: string): EnhancedGameLibrary {
  const now = Date.now();
  const stats = { ...library.stats };
  stats.opens += 1;
  stats.sessions += 1;
  stats.playCount[id] = (stats.playCount[id] || 0) + 1;
  stats.lastOpened[id] = now;
  if (!stats.firstOpened[id]) stats.firstOpened[id] = now;

  // Award XP for opening a game
  const xp = addXp(library.xp, 5);

  return {
    ...library,
    recent: normalizeIds([id, ...library.recent], MAX_RECENT),
    stats,
    xp,
  };
}

export function toggleGameFavoriteEnhanced(library: EnhancedGameLibrary, id: string): EnhancedGameLibrary {
  return {
    ...library,
    favorites: library.favorites.includes(id)
      ? library.favorites.filter((favorite) => favorite !== id)
      : normalizeIds([id, ...library.favorites], MAX_FAVORITES),
  };
}

export function recordGameResultEnhanced(
  library: EnhancedGameLibrary,
  id: string,
  result: 'win' | 'loss' | 'draw',
  score?: number,
): EnhancedGameLibrary {
  const stats = { ...library.stats };
  const now = Date.now();

  if (result === 'win') {
    stats.wins[id] = (stats.wins[id] || 0) + 1;
    stats.currentStreak[id] = (stats.currentStreak[id] || 0) + 1;
    stats.bestStreak[id] = Math.max(stats.bestStreak[id] || 0, stats.currentStreak[id]);
  } else if (result === 'loss') {
    stats.losses[id] = (stats.losses[id] || 0) + 1;
    stats.currentStreak[id] = 0;
  } else {
    stats.draws[id] = (stats.draws[id] || 0) + 1;
  }

  if (typeof score === 'number') {
    const prevBest = stats.bestScores[id] || 0;
    if (score > prevBest) stats.bestScores[id] = score;
  }

  // Award XP: win=20, draw=10, loss=5, plus score bonus
  let xpGain = result === 'win' ? 20 : result === 'draw' ? 10 : 5;
  if (typeof score === 'number') xpGain += Math.floor(score / 100);
  const xp = addXp(library.xp, xpGain);

  // Check achievements
  const achievements = { ...stats.achievements };
  const totalWins = Object.values(stats.wins).reduce((a, b) => a + b, 0);
  const totalGames = Object.values(stats.playCount).reduce((a, b) => a + b, 0);

  if (totalGames >= 1 && !achievements['first_steps']) achievements['first_steps'] = now;
  if (totalWins >= 5 && !achievements['five_wins']) achievements['five_wins'] = now;
  if (totalGames >= 25 && !achievements['twenty_five_games']) achievements['twenty_five_games'] = now;
  if (totalWins >= 25 && !achievements['twenty_five_wins']) achievements['twenty_five_wins'] = now;
  if (stats.bestStreak[id] && stats.bestStreak[id] >= 5 && !achievements['streak_five']) achievements['streak_five'] = now;
  if (totalGames >= 100 && !achievements['centurion']) achievements['centurion'] = now;

  stats.achievements = achievements;

  return {
    ...library,
    stats,
    xp,
  };
}

export function addXp(xp: GameXp, gain: number): GameXp {
  let total = xp.total + gain;
  let current = xp.current + gain;
  let next = xp.next;

  // Calculate current level from total XP
  let level = 1;
  for (let i = LEVEL_THRESHOLDS.length - 1; i >= 1; i--) {
    if (total >= LEVEL_THRESHOLDS[i]) {
      level = i + 1;
      break;
    }
  }

  // Level up as many times as needed
  while (current >= next) {
    current = current - next;
    level += 1;
    const currentThreshold = LEVEL_THRESHOLDS[clamp(level - 1, 0, LEVEL_THRESHOLDS.length - 1)] || 0;
    const nextThreshold = LEVEL_THRESHOLDS[clamp(level, 0, LEVEL_THRESHOLDS.length - 1)] || currentThreshold + 1000;
    next = nextThreshold - currentThreshold;
  }

  return { total, current: clamp(current, 0, next), next };
}

export function getLevelFromXp(xpTotal: number): GameLevel {
  let level = 1;
  for (let i = LEVEL_THRESHOLDS.length - 1; i >= 1; i--) {
    if (xpTotal >= LEVEL_THRESHOLDS[i]) {
      level = i + 1;
      break;
    }
  }
  const info = LEVEL_TITLES[level] || LEVEL_TITLES[1];
  const currentThreshold = LEVEL_THRESHOLDS[clamp(level - 1, 0, LEVEL_THRESHOLDS.length - 1)] || 0;
  const nextThreshold = LEVEL_THRESHOLDS[clamp(level, 0, LEVEL_THRESHOLDS.length - 1)] || currentThreshold + 1000;
  const progress = xpTotal - currentThreshold;
  const needed = nextThreshold - currentThreshold;
  const percent = needed > 0 ? Math.floor((progress / needed) * 100) : 100;
  return {
    number: level,
    title: info.title,
    color: info.color,
  };
}

export function getAchievementProgress(library: EnhancedGameLibrary) {
  const { stats } = library;
  const totalGames = Object.values(stats.playCount).reduce((a, b) => a + b, 0);
  const totalWins = Object.values(stats.wins).reduce((a, b) => a + b, 0);
  const achievements = Object.entries(stats.achievements).length;
  return { totalGames, totalWins, achievements, totalXp: library.xp.total };
}
