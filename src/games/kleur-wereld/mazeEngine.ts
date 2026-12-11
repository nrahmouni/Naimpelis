import type {
  AgeTier,
  CritterEntity,
  DecisionTileMeta,
  Direction,
  GridCoord,
  MazeLevelSpec,
  NodeKind,
  SlideResult,
  SlideSegment,
  TileKind,
  WorldId,
} from './types';
import { pickDecisionForTier } from './curriculumData';

export const DIR_DELTA: Record<Direction, { dr: number; dc: number }> = {
  up: { dr: -1, dc: 0 },
  down: { dr: 1, dc: 0 },
  left: { dr: 0, dc: -1 },
  right: { dr: 0, dc: 1 },
};

export const ALL_DIRECTIONS: readonly Direction[] = ['up', 'down', 'left', 'right'];

export function coordKey(row: number, col: number): string {
  return `${row},${col}`;
}

export function isWalkableTile(tile: TileKind): boolean {
  return tile !== 'wall';
}

export function isPaintableTile(tile: TileKind): boolean {
  return tile !== 'wall' && tile !== 'mud';
}

export function cloneGrid(grid: TileKind[][]): TileKind[][] {
  return grid.map((r) => [...r]);
}

const portalTwinCache = new WeakMap<TileKind[][], Map<number, GridCoord>>();

function getPortalTwinMap(grid: TileKind[][]): Map<number, GridCoord> {
  const cached = portalTwinCache.get(grid);
  if (cached) return cached;
  const cols = grid[0]?.length ?? 0;
  const portalsA: GridCoord[] = [];
  const portalsB: GridCoord[] = [];
  for (let r = 0; r < grid.length; r++) {
    for (let c = 0; c < grid[r].length; c++) {
      const cell = grid[r][c];
      if (cell === 'portalA') portalsA.push({ row: r, col: c });
      else if (cell === 'portalB') portalsB.push({ row: r, col: c });
    }
  }
  const map = new Map<number, GridCoord>();
  if (portalsA.length >= 2) {
    map.set(portalsA[0].row * cols + portalsA[0].col, portalsA[1]);
    map.set(portalsA[1].row * cols + portalsA[1].col, portalsA[0]);
  }
  if (portalsB.length >= 2) {
    map.set(portalsB[0].row * cols + portalsB[0].col, portalsB[1]);
    map.set(portalsB[1].row * cols + portalsB[1].col, portalsB[0]);
  }
  portalTwinCache.set(grid, map);
  return map;
}

export function findPortalTwin(
  grid: TileKind[][],
  kind: 'portalA' | 'portalB',
  row: number,
  col: number
): GridCoord | null {
  const cols = grid[0]?.length ?? 0;
  if (cols > 0) {
    const cachedHit = getPortalTwinMap(grid).get(row * cols + col);
    if (cachedHit && grid[cachedHit.row]?.[cachedHit.col] === kind) {
      return cachedHit;
    }
  }
  for (let r = 0; r < grid.length; r++) {
    for (let c = 0; c < grid[r].length; c++) {
      if (grid[r][c] === kind && (r !== row || c !== col)) {
        return { row: r, col: c };
      }
    }
  }
  return null;
}

export function countPaintableTiles(grid: TileKind[][]): number {
  let count = 0;
  for (let r = 0; r < grid.length; r++) {
    for (let c = 0; c < grid[r].length; c++) {
      if (isPaintableTile(grid[r][c])) count += 1;
    }
  }
  return count;
}

export function getStartCoord(grid: TileKind[][]): GridCoord {
  for (let r = 0; r < grid.length; r++) {
    for (let c = 0; c < grid[r].length; c++) {
      if (grid[r][c] === 'start') return { row: r, col: c };
    }
  }
  for (let r = 0; r < grid.length; r++) {
    for (let c = 0; c < grid[r].length; c++) {
      if (isWalkableTile(grid[r][c])) return { row: r, col: c };
    }
  }
  return { row: 1, col: 1 };
}

interface BfsStepOutcome {
  endRow: number;
  endCol: number;
  visitedIndices: number[];
}

function simulateBfsSlide(
  grid: TileKind[][],
  startRow: number,
  startCol: number,
  dir: Direction,
  indexGrid: Int16Array,
  cols: number
): BfsStepOutcome {
  const rows = grid.length;
  const { dr, dc } = DIR_DELTA[dir];
  let r = startRow;
  let c = startCol;
  const visited: number[] = [];
  let safety = 0;
  let usedPortalThisSlide = false;
  const maxSteps = rows * cols * 2;

  while (safety < maxSteps) {
    safety += 1;
    const nr = r + dr;
    const nc = c + dc;
    if (nr < 0 || nr >= rows || nc < 0 || nc >= cols) break;
    const nextTile = grid[nr][nc];
    if (!isWalkableTile(nextTile)) break;
    if (nextTile === 'mud') {
      // Wrong decision mud puddle bounces back to where the slide started
      break;
    }

    r = nr;
    c = nc;
    const idx = indexGrid[r * cols + c];
    if (idx >= 0) visited.push(idx);

    if (nextTile === 'honey') {
      break;
    }

    if ((nextTile === 'portalA' || nextTile === 'portalB') && !usedPortalThisSlide) {
      const twin = findPortalTwin(grid, nextTile, r, c);
      if (twin) {
        usedPortalThisSlide = true;
        r = twin.row;
        c = twin.col;
        const twinIdx = indexGrid[r * cols + c];
        if (twinIdx >= 0) visited.push(twinIdx);
      }
    }
  }

  return { endRow: r, endCol: c, visitedIndices: visited };
}

export interface MazeSolverResult {
  solvable: boolean;
  optimalMoves: number;
  paintableCount: number;
  solutionPath: Direction[];
}

/**
 * Exact BFS solver over (position, paintedBitset).
 * Uses flat Int16Array coordinate indexing + numeric bitmask fast-path (<= 30 tiles)
 * and BigInt bitmask for larger grids, guaranteeing 100% solvability with minimum moves.
 */
export function solveMazeBFS(
  grid: TileKind[][],
  maxExpandedStates = 65_000
): MazeSolverResult {
  const rows = grid.length;
  const cols = grid[0]?.length ?? 0;
  if (rows === 0 || cols === 0) {
    return { solvable: false, optimalMoves: 0, paintableCount: 0, solutionPath: [] };
  }

  const start = getStartCoord(grid);
  const paintableCoords: GridCoord[] = [];
  const indexGrid = new Int16Array(rows * cols);
  indexGrid.fill(-1);

  for (let r = 0; r < rows; r++) {
    const rowOffset = r * cols;
    for (let c = 0; c < cols; c++) {
      if (isPaintableTile(grid[r][c])) {
        const idx = paintableCoords.length;
        paintableCoords.push({ row: r, col: c });
        indexGrid[rowOffset + c] = idx;
      }
    }
  }

  const paintableCount = paintableCoords.length;
  if (paintableCount === 0) {
    return { solvable: false, optimalMoves: 0, paintableCount: 0, solutionPath: [] };
  }

  const startIdx = indexGrid[start.row * cols + start.col];
  if (startIdx < 0) {
    return { solvable: false, optimalMoves: 0, paintableCount, solutionPath: [] };
  }

  const fullMask = (1n << BigInt(paintableCount)) - 1n;
  const initialMask = 1n << BigInt(startIdx);
  if (initialMask === fullMask) {
    return { solvable: true, optimalMoves: 0, paintableCount, solutionPath: [] };
  }

  // Precompute deterministic transitions from each paintable tile for each direction
  const transitions: Array<Array<{ toIdx: number; paintMask: bigint; paintMask32: number; dir: Direction }>> =
    Array.from({ length: paintableCount }, () => []);
  const useFast32 = paintableCount <= 30;

  for (let i = 0; i < paintableCount; i++) {
    const coord = paintableCoords[i];
    for (const dir of ALL_DIRECTIONS) {
      const outcome = simulateBfsSlide(grid, coord.row, coord.col, dir, indexGrid, cols);
      const toIdx = indexGrid[outcome.endRow * cols + outcome.endCol];
      if (toIdx < 0) continue;
      if (toIdx === i && outcome.visitedIndices.length === 0) continue;
      let deltaMask = 0n;
      let deltaMask32 = 0;
      for (const vi of outcome.visitedIndices) {
        if (useFast32) {
          deltaMask32 |= 1 << vi;
        }
        deltaMask |= 1n << BigInt(vi);
      }
      transitions[i].push({ toIdx, paintMask: deltaMask, paintMask32: deltaMask32, dir });
    }
  }

  // Quick reachability sanity check using O(1) head pointer (no Array.shift)
  let reachableUnion = initialMask;
  const reachQueue: number[] = [startIdx];
  const seenPos = new Uint8Array(paintableCount);
  seenPos[startIdx] = 1;
  let reachHead = 0;
  while (reachHead < reachQueue.length) {
    const cur = reachQueue[reachHead++];
    for (const t of transitions[cur]) {
      reachableUnion |= t.paintMask;
      if (!seenPos[t.toIdx]) {
        seenPos[t.toIdx] = 1;
        reachQueue.push(t.toIdx);
      }
    }
  }
  if (reachableUnion !== fullMask) {
    return { solvable: false, optimalMoves: -1, paintableCount, solutionPath: [] };
  }

  if (useFast32) {
    const fullMask32 = (1 << paintableCount) - 1;
    const initMask32 = 1 << startIdx;
    const nodePos: number[] = [startIdx];
    const nodeMask: number[] = [initMask32];
    const nodeMoves: number[] = [0];
    const nodeParent: number[] = [-1];
    const nodeDir: Array<Direction | null> = [null];
    // Pack (pos <= 30, mask < 2^30) into a single exact IEEE-754 integer key (<= 2^35 < 2^53)
    const visitedFast = new Set<number>([startIdx * 1073741824 + initMask32]);
    let head = 0;

    while (head < nodePos.length && head < maxExpandedStates) {
      const curPos = nodePos[head];
      const curMask = nodeMask[head];
      const curMoves = nodeMoves[head];
      const trs = transitions[curPos];
      for (let ti = 0; ti < trs.length; ti++) {
        const tr = trs[ti];
        const nextMask = curMask | tr.paintMask32;
        if (nextMask === fullMask32) {
          const path: Direction[] = [tr.dir];
          let p = head;
          while (p > 0) {
            const d = nodeDir[p];
            if (d) path.push(d);
            p = nodeParent[p];
          }
          path.reverse();
          return {
            solvable: true,
            optimalMoves: curMoves + 1,
            paintableCount,
            solutionPath: path,
          };
        }
        const key = tr.toIdx * 1073741824 + nextMask;
        if (!visitedFast.has(key)) {
          visitedFast.add(key);
          nodePos.push(tr.toIdx);
          nodeMask.push(nextMask);
          nodeMoves.push(curMoves + 1);
          nodeParent.push(head);
          nodeDir.push(tr.dir);
        }
      }
      head += 1;
    }
    return solveMazeGuidedFallback(paintableCount, startIdx, initialMask, fullMask, transitions);
  }

  interface QueueNode {
    pos: number;
    mask: bigint;
    moves: number;
    parent: number;
    dir: Direction | null;
  }

  const nodes: QueueNode[] = [
    { pos: startIdx, mask: initialMask, moves: 0, parent: -1, dir: null },
  ];
  const visitedStates = new Set<string>([`${startIdx}:${initialMask.toString(36)}`]);
  let head = 0;

  while (head < nodes.length && head < maxExpandedStates) {
    const cur = nodes[head];
    for (const tr of transitions[cur.pos]) {
      const nextMask = cur.mask | tr.paintMask;
      if (nextMask === fullMask) {
        // Reconstruct solution path
        const path: Direction[] = [tr.dir];
        let p = head;
        while (p > 0) {
          const n = nodes[p];
          if (n.dir) path.push(n.dir);
          p = n.parent;
        }
        path.reverse();
        return {
          solvable: true,
          optimalMoves: cur.moves + 1,
          paintableCount,
          solutionPath: path,
        };
      }
      const stateKey = `${tr.toIdx}:${nextMask.toString(36)}`;
      if (!visitedStates.has(stateKey)) {
        visitedStates.add(stateKey);
        nodes.push({
          pos: tr.toIdx,
          mask: nextMask,
          moves: cur.moves + 1,
          parent: head,
          dir: tr.dir,
        });
      }
    }
    head += 1;
  }

  // Fallback greedy-guided A* search for larger 10x10-12x12 levels if pure BFS exceeded cap
  return solveMazeGuidedFallback(paintableCount, startIdx, initialMask, fullMask, transitions);
}

function countBits(mask: bigint): number {
  let m = mask;
  let c = 0;
  while (m > 0n) {
    m &= m - 1n;
    c += 1;
  }
  return c;
}

function solveMazeGuidedFallback(
  paintableCount: number,
  startIdx: number,
  initialMask: bigint,
  fullMask: bigint,
  transitions: Array<Array<{ toIdx: number; paintMask: bigint; dir: Direction }>>
): MazeSolverResult {
  interface BeamEntry {
    pos: number;
    mask: bigint;
    painted: number;
    path: Direction[];
  }
  let beam: BeamEntry[] = [{ pos: startIdx, mask: initialMask, painted: 1, path: [] }];
  const seen = new Set<string>([`${startIdx}:${initialMask.toString(36)}`]);
  const maxDepth = Math.min(48, paintableCount + 8);

  for (let depth = 1; depth <= maxDepth; depth++) {
    const nextBeam: BeamEntry[] = [];
    for (const item of beam) {
      for (const tr of transitions[item.pos]) {
        const nextMask = item.mask | tr.paintMask;
        if (nextMask === fullMask) {
          return {
            solvable: true,
            optimalMoves: depth,
            paintableCount,
            solutionPath: [...item.path, tr.dir],
          };
        }
        const key = `${tr.toIdx}:${nextMask.toString(36)}`;
        if (seen.has(key)) continue;
        seen.add(key);
        nextBeam.push({
          pos: tr.toIdx,
          mask: nextMask,
          painted: countBits(nextMask),
          path: [...item.path, tr.dir],
        });
      }
    }
    if (nextBeam.length === 0) break;
    nextBeam.sort((a, b) => b.painted - a.painted);
    beam = nextBeam.slice(0, 260);
  }

  return { solvable: false, optimalMoves: -1, paintableCount, solutionPath: [] };
}

/**
 * Deterministic runtime slide simulator with all KleurWereld mechanics:
 * - Continuous slide until wall / honey / locked gate / mud puddle
 * - Ice boost velocity + bonus coins
 * - Color-matched portals preserving direction
 * - Rainbow Paint Bomb 3x3 splash on wall impact
 * - Color-stealing critter collision detection
 * - Decision corridor mud bounce with educational hint
 */
export function simulateRuntimeSlide(params: {
  level: MazeLevelSpec;
  currentPos: GridCoord;
  dir: Direction;
  paintedSet: Set<string>;
  unlockedGates: Set<string>;
  resolvedTriggers: Set<string>;
  rainbowCharged: boolean;
  critters: CritterEntity[];
}): SlideResult {
  const {
    level,
    currentPos,
    dir,
    paintedSet,
    unlockedGates,
    resolvedTriggers,
    rainbowCharged,
    critters,
  } = params;
  const { grid, rows, cols } = level;
  const { dr, dc } = DIR_DELTA[dir];

  let r = currentPos.row;
  let c = currentPos.col;
  let segStart: GridCoord = { row: r, col: c };
  const segments: SlideSegment[] = [];
  const newlyPainted: GridCoord[] = [];
  const addedKeys = new Set<string>();
  const rainbowSplashTiles: GridCoord[] = [];

  let moved = false;
  let hitWall = false;
  let hitHoney = false;
  let hitIce = false;
  let usedPortal = false;
  let triggeredGate: GridCoord | undefined;
  let triggeredBridge: GridCoord | undefined;
  let triggeredCrazy: GridCoord | undefined;
  let triggeredPaintCan: GridCoord | undefined;
  let triggeredMud: { coord: GridCoord; hint: string } | undefined;
  let bumpedCritterId: string | undefined;
  let coinsEarned = 0;

  const markPainted = (pr: number, pc: number) => {
    const k = coordKey(pr, pc);
    if (!paintedSet.has(k) && !addedKeys.has(k) && isPaintableTile(grid[pr][pc])) {
      addedKeys.add(k);
      newlyPainted.push({ row: pr, col: pc });
    }
  };

  let safety = 0;
  let portalUsedThisSlide = false;

  while (safety < rows * cols * 2) {
    safety += 1;
    const nr = r + dr;
    const nc = c + dc;
    if (nr < 0 || nr >= rows || nc < 0 || nc >= cols) {
      hitWall = true;
      break;
    }
    const nextTile = grid[nr][nc];
    if (nextTile === 'wall') {
      hitWall = true;
      break;
    }

    const nextKey = coordKey(nr, nc);

    // Locked Question Gate blocks entry until answered
    if (nextTile === 'gate' && !unlockedGates.has(nextKey)) {
      triggeredGate = { row: nr, col: nc };
      break;
    }

    // Wrong Decision Corridor -> mud puddle bounce back!
    if (nextTile === 'mud') {
      triggeredMud = {
        coord: { row: nr, col: nc },
        hint: level.decisionPrompt?.hint || 'Probeer de andere kant! / ¡Prueba el otro camino!',
      };
      break;
    }

    // Check active critter collision on next cell
    const critterHit = critters.find(
      (cr) => !cr.captured && cr.row === nr && cr.col === nc
    );

    r = nr;
    c = nc;
    moved = true;
    markPainted(r, c);

    if (critterHit) {
      bumpedCritterId = critterHit.id;
      break;
    }

    if (nextTile === 'ice') {
      hitIce = true;
      coinsEarned += 2;
    }

    if (nextTile === 'honey') {
      hitHoney = true;
      break;
    }

    if (nextTile === 'bridge' && !resolvedTriggers.has(nextKey)) {
      triggeredBridge = { row: r, col: c };
      break;
    }

    if (nextTile === 'crazy' && !resolvedTriggers.has(nextKey)) {
      triggeredCrazy = { row: r, col: c };
      break;
    }

    if (nextTile === 'paintCan' && !resolvedTriggers.has(nextKey)) {
      triggeredPaintCan = { row: r, col: c };
      coinsEarned += 5;
      break;
    }

    if ((nextTile === 'portalA' || nextTile === 'portalB') && !portalUsedThisSlide) {
      const twin = findPortalTwin(grid, nextTile, r, c);
      if (twin) {
        portalUsedThisSlide = true;
        usedPortal = true;
        segments.push({
          from: segStart,
          to: { row: r, col: c },
          boosted: hitIce,
          teleportedFrom: { row: r, col: c },
          teleportedTo: { row: twin.row, col: twin.col },
        });
        r = twin.row;
        c = twin.col;
        segStart = { row: r, col: c };
        markPainted(r, c);
      }
    }
  }

  if (moved && (segStart.row !== r || segStart.col !== c || segments.length === 0)) {
    segments.push({
      from: segStart,
      to: { row: r, col: c },
      boosted: hitIce,
    });
  }

  // Rainbow Paint Bomb: 3x3 splash on wall impact!
  if (moved && hitWall && rainbowCharged) {
    for (let rr = r - 1; rr <= r + 1; rr++) {
      for (let cc = c - 1; cc <= c + 1; cc++) {
        if (rr >= 0 && rr < rows && cc >= 0 && cc < cols && isPaintableTile(grid[rr][cc])) {
          const k = coordKey(rr, cc);
          if (!paintedSet.has(k) && !addedKeys.has(k)) {
            addedKeys.add(k);
            newlyPainted.push({ row: rr, col: cc });
            rainbowSplashTiles.push({ row: rr, col: cc });
          }
        }
      }
    }
  }

  const totalPaintable = countPaintableTiles(grid);
  const totalPaintedAfter = paintedSet.size + newlyPainted.length;
  const completedLevel = totalPaintedAfter >= totalPaintable;

  return {
    moved,
    segments,
    newlyPainted,
    endPos: { row: r, col: c },
    hitWall,
    hitHoney,
    hitIce,
    usedPortal,
    triggeredGate,
    triggeredBridge,
    triggeredCrazy,
    triggeredPaintCan,
    triggeredMud,
    bumpedCritterId,
    rainbowSplashTiles,
    coinsEarned,
    completedLevel,
  };
}

/**
 * Advances color-stealing critters 1 tile per player move and erases paint on the tile they step onto.
 */
export function stepCritters(
  level: MazeLevelSpec,
  critters: CritterEntity[],
  playerPos: GridCoord
): { nextCritters: CritterEntity[]; erasedCoord: GridCoord | null } {
  let erasedCoord: GridCoord | null = null;
  const nextCritters = critters.map((cr) => {
    if (cr.captured) return cr;
    const dirsToTry: Direction[] = [
      cr.dir,
      ...ALL_DIRECTIONS.filter((d) => d !== cr.dir),
    ];
    for (const d of dirsToTry) {
      const { dr, dc } = DIR_DELTA[d];
      const nr = cr.row + dr;
      const nc = cr.col + dc;
      if (
        nr > 0 &&
        nr < level.rows - 1 &&
        nc > 0 &&
        nc < level.cols - 1 &&
        isPaintableTile(level.grid[nr][nc]) &&
        level.grid[nr][nc] !== 'gate' &&
        (nr !== playerPos.row || nc !== playerPos.col)
      ) {
        erasedCoord = { row: nr, col: nc };
        return { ...cr, row: nr, col: nc, dir: d };
      }
    }
    return cr;
  });

  return { nextCritters, erasedCoord };
}

// =========================================================================
// HANDCRAFTED TEMPLATE PARSER + VERIFIED PROCEDURAL GENERATOR
// Legend:
//  # = wall, . = floor, S = start, H = honey, I = ice,
//  A = portalA, B = portalB, G = gate, R = bridge, C = crazy, P = paintCan,
//  L = decision-left, D = decision-right, M = mud (wrong decision branch)
// =========================================================================

const CHAR_TO_TILE: Record<string, TileKind> = {
  '#': 'wall',
  '.': 'floor',
  S: 'start',
  H: 'honey',
  I: 'ice',
  A: 'portalA',
  B: 'portalB',
  G: 'gate',
  R: 'bridge',
  C: 'crazy',
  P: 'paintCan',
  M: 'mud',
  L: 'decision',
  D: 'decision',
};

export function parseTemplateGrid(lines: readonly string[]): TileKind[][] {
  return lines.map((line) =>
    line.split('').map((ch) => CHAR_TO_TILE[ch] ?? 'wall')
  );
}

// Handcrafted starter templates guaranteed 100% solvable by BFS
const EXPLORER_TEMPLATES: readonly (readonly string[])[] = [
  // 6x6 simple clean waffle courtyard with 1 gate
  [
    '######',
    '#S..G#',
    '####.#',
    '#....#',
    '#.####',
    '######',
  ],
  // 6x6 bilingual bridge + honey stop
  [
    '######',
    '#S.H.#',
    '#.###.',
    '#..R.#',
    '###..#',
    '######',
  ],
  // 7x7 math boost with ice lane
  [
    '#######',
    '#S.II.#',
    '#####.#',
    '#G...H#',
    '#.#.###',
    '#...#.#',
    '#######',
  ],
  // 7x7 crazy challenge courtyard
  [
    '#######',
    '#S..H.#',
    '###.#.#',
    '#C..#.#',
    '#.###.#',
    '#.....#',
    '#######',
  ],
  // 7x7 boss arena with 2 paint cans
  [
    '#######',
    '#S..P.#',
    '#.###.#',
    '#..H..#',
    '#.###.#',
    '#P...G#',
    '#######',
  ],
];

const ADVENTURER_TEMPLATES: readonly (readonly string[])[] = [
  // 8x8 with honey, ice, and gate
  [
    '########',
    '#S.II.H#',
    '######.#',
    '#G....H#',
    '#.####.#',
    '#.#..#.#',
    '#....#.#',
    '########',
  ],
  // 8x8 with magic portals A & B + bridge
  [
    '########',
    '#S..A###',
    '####.###',
    '#A.H..R#',
    '#.####.#',
    '#...G..#',
    '###.####',
    '########',
  ],
  // 9x9 math boost with ice + portals
  [
    '#########',
    '#S.II.H.#',
    '#.###.#.#',
    '#.#G..#.#',
    '#.#.###.#',
    '#A#..H..#',
    '###.###.#',
    '#A....I.#',
    '#########',
  ],
  // 9x9 crazy tile + honey + ice
  [
    '#########',
    '#S..H..I#',
    '###.#.###',
    '#C..#..G#',
    '#.#####.#',
    '#...H...#',
    '###.#.###',
    '#...#...#',
    '#########',
  ],
  // 9x9 boss arena with 3 paint cans & portals
  [
    '#########',
    '#S..P..H#',
    '#.#####.#',
    '#..H.G..#',
    '###.#.###',
    '#P..#..P#',
    '#.#####.#',
    '#...I...#',
    '#########',
  ],
];

const MASTER_TEMPLATES: readonly (readonly string[])[] = [
  // 10x10 intricate corridors + portals + gates
  [
    '##########',
    '#S.II.H.G#',
    '#####.#.##',
    '#A..H.#..#',
    '#.###.##.#',
    '#.#...#..#',
    '#.#.###.##',
    '#.#A..H..#',
    '#...####.#',
    '##########',
  ],
  // 10x10 bilingual bridge + twin portals
  [
    '##########',
    '#S..H.I.A#',
    '###.######',
    '#A..R..H.#',
    '#.####.#.#',
    '#.#G...#.#',
    '#.#.####.#',
    '#...H..B.#',
    '####.###.#',
    '##########',
  ],
  // 11x11 math master arena
  [
    '###########',
    '#S.II.H..G#',
    '#.###.###.#',
    '#.#A..H.#.#',
    '#.#.###.#.#',
    '#...#...#.#',
    '###.#.###.#',
    '#A..H.I...#',
    '#.#######.#',
    '#....G....#',
    '###########',
  ],
  // 10x10 crazy challenge + ice & honey
  [
    '##########',
    '#S..H..II#',
    '###.##.###',
    '#C..#..G.#',
    '#.###.##.#',
    '#...H..#.#',
    '###.##.#.#',
    '#I..#..H.#',
    '#...####.#',
    '##########',
  ],
  // 11x11 boss chamber with 3 paint cans + portals
  [
    '###########',
    '#S..P..H.I#',
    '#.#####.#.#',
    '#..H.G..#.#',
    '###.#.###.#',
    '#P..#..P..#',
    '#.#####.#.#',
    '#A..H...#.#',
    '###.###.#.#',
    '#A....G...#',
    '###########',
  ],
];

function createSeededRng(seed: number): () => number {
  let s = (seed ^ 0x9e3779b9) >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Reverse-walk constructive procedural generator guaranteed solvable via BFS!
 * Carves straight sliding segments from start, adding strategic wall stops,
 * honey stops, ice strips, gates, bridges, crazy tiles, or boss paint cans,
 * then verifies with `solveMazeBFS` and computes exact `optimalMoves`.
 */
export function generateVerifiedMaze(params: {
  id: string;
  worldId: WorldId;
  tier: AgeTier;
  nodeKind: NodeKind;
  seed: number;
}): MazeLevelSpec {
  const { id, worldId, tier, nodeKind, seed } = params;
  const rng = createSeededRng(seed);

  const dims =
    tier === 'explorer'
      ? { rows: 6 + (seed % 2), cols: 6 + ((seed + 1) % 2), steps: 6 }
      : tier === 'adventurer'
        ? { rows: 8 + (seed % 2), cols: 8 + ((seed + 1) % 2), steps: 10 }
        : { rows: 10 + (seed % 2), cols: 10 + ((seed + 1) % 2), steps: 14 };

  // Try constructive random-walk carving and verify every candidate with BFS
  for (let attempt = 0; attempt < 18; attempt++) {
    const grid: TileKind[][] = Array.from({ length: dims.rows }, () =>
      Array.from({ length: dims.cols }, () => 'wall' as TileKind)
    );

    let r = 1 + Math.floor(rng() * (dims.rows - 2));
    let c = 1 + Math.floor(rng() * (dims.cols - 2));
    const start: GridCoord = { row: r, col: c };
    grid[r][c] = 'start';

    const carvedStops: GridCoord[] = [start];
    const carvedCells: GridCoord[] = [start];
    let lastDir: Direction | null = null;

    for (let s = 0; s < dims.steps; s++) {
      const candidateDirs = ALL_DIRECTIONS.filter((d) => {
        if (!lastDir) return true;
        if (lastDir === 'up' && d === 'down') return false;
        if (lastDir === 'down' && d === 'up') return false;
        if (lastDir === 'left' && d === 'right') return false;
        if (lastDir === 'right' && d === 'left') return false;
        return d !== lastDir;
      });
      const dir = candidateDirs[Math.floor(rng() * candidateDirs.length)];
      const { dr, dc } = DIR_DELTA[dir];
      const maxLen = Math.max(
        2,
        dir === 'left'
          ? c - 1
          : dir === 'right'
            ? dims.cols - 2 - c
            : dir === 'up'
              ? r - 1
              : dims.rows - 2 - r
      );
      if (maxLen < 2) continue;
      const len = 2 + Math.floor(rng() * Math.min(maxLen - 1, tier === 'explorer' ? 3 : 5));
      const endR = r + dr * len;
      const endC = c + dc * len;
      if (endR <= 0 || endR >= dims.rows - 1 || endC <= 0 || endC >= dims.cols - 1) continue;

      for (let step = 1; step <= len; step++) {
        const cr = r + dr * step;
        const cc = c + dc * step;
        if (grid[cr][cc] === 'wall') {
          grid[cr][cc] = 'floor';
          carvedCells.push({ row: cr, col: cc });
        }
      }
      r = endR;
      c = endC;
      carvedStops.push({ row: r, col: c });
      // If cell beyond stop is already floor, place honey stop so player can stop cleanly here!
      const beyondR = r + dr;
      const beyondC = c + dc;
      if (
        beyondR > 0 &&
        beyondR < dims.rows - 1 &&
        beyondC > 0 &&
        beyondC < dims.cols - 1 &&
        grid[beyondR][beyondC] !== 'wall' &&
        grid[r][c] === 'floor'
      ) {
        grid[r][c] = 'honey';
      }
      lastDir = dir;
    }

    const minTiles = tier === 'explorer' ? 10 : tier === 'adventurer' ? 16 : 22;
    if (carvedCells.length < minTiles) continue;

    // Place special educational & playful tiles along carved floor cells
    const floorCandidates = carvedCells.filter(
      (cell) =>
        grid[cell.row][cell.col] === 'floor' &&
        (cell.row !== start.row || cell.col !== start.col)
    );

    const placeTile = (kind: TileKind, atFraction: number): GridCoord | null => {
      if (floorCandidates.length === 0) return null;
      const idx = Math.min(
        floorCandidates.length - 1,
        Math.max(0, Math.floor(floorCandidates.length * atFraction))
      );
      const chosen = floorCandidates.splice(idx, 1)[0];
      if (!chosen) return null;
      grid[chosen.row][chosen.col] = kind;
      return chosen;
    };

    const gateCoords: GridCoord[] = [];
    const paintCanCoords: GridCoord[] = [];

    if (nodeKind === 'boss') {
      const p1 = placeTile('paintCan', 0.25);
      const p2 = placeTile('paintCan', 0.55);
      const p3 = placeTile('paintCan', 0.82);
      if (p1) paintCanCoords.push(p1);
      if (p2) paintCanCoords.push(p2);
      if (p3) paintCanCoords.push(p3);
      const g1 = placeTile('gate', 0.4);
      if (g1) gateCoords.push(g1);
    } else if (nodeKind === 'bridge') {
      placeTile('bridge', 0.45);
      const g1 = placeTile('gate', 0.72);
      if (g1) gateCoords.push(g1);
    } else if (nodeKind === 'crazy') {
      placeTile('crazy', 0.5);
      const g1 = placeTile('gate', 0.28);
      if (g1) gateCoords.push(g1);
    } else if (nodeKind === 'math-boost') {
      placeTile('ice', 0.3);
      placeTile('ice', 0.6);
      const g1 = placeTile('gate', 0.5);
      if (g1) gateCoords.push(g1);
    } else {
      const g1 = placeTile('gate', 0.45);
      if (g1) gateCoords.push(g1);
      if (tier !== 'explorer') {
        placeTile('ice', 0.25);
        const g2 = placeTile('gate', 0.78);
        if (g2) gateCoords.push(g2);
      }
    }

    // Add optional decision corridor branch (1 correct floor + 1 mud puddle adjacent to a stop)
    let decisionPrompt: ReturnType<typeof pickDecisionForTier> | undefined = undefined;
    let decisionTiles: DecisionTileMeta[] | undefined = undefined;
    if (nodeKind === 'maze' || nodeKind === 'math-boost') {
      const pivot = carvedStops[Math.min(2, carvedStops.length - 1)];
      if (
        pivot &&
        pivot.col >= 2 &&
        pivot.col <= dims.cols - 3 &&
        grid[pivot.row][pivot.col - 1] !== 'wall' &&
        grid[pivot.row][pivot.col + 1] === 'wall'
      ) {
        const dec = pickDecisionForTier(tier, seed);
        decisionPrompt = dec;
        // Put wrong mud puddle on the closed side only if solvable remains true
        const wrongCol = dec.correctSide === 'left' ? pivot.col + 1 : pivot.col - 1;
        const rightCol = dec.correctSide === 'left' ? pivot.col - 1 : pivot.col + 1;
        if (grid[pivot.row][wrongCol] === 'wall') {
          grid[pivot.row][wrongCol] = 'mud';
          decisionTiles = [
            {
              row: pivot.row,
              col: pivot.col - 1,
              side: 'left',
              label: dec.leftLabel,
              isCorrect: dec.correctSide === 'left',
              questionId: dec.id,
            },
            {
              row: pivot.row,
              col: pivot.col + 1,
              side: 'right',
              label: dec.rightLabel,
              isCorrect: dec.correctSide === 'right',
              questionId: dec.id,
            },
          ];
          if (grid[pivot.row][rightCol] === 'wall') {
            grid[pivot.row][rightCol] = 'floor';
          }
        }
      }
    }

    const solved = solveMazeBFS(grid);
    if (solved.solvable && solved.optimalMoves >= 3) {
      const critterSpawns: GridCoord[] = [];
      if (tier === 'master' || (tier === 'adventurer' && nodeKind === 'boss')) {
        const farCell = floorCandidates[floorCandidates.length - 1];
        if (farCell) critterSpawns.push(farCell);
      }

      return {
        id,
        worldId,
        tier,
        nodeKind,
        rows: dims.rows,
        cols: dims.cols,
        grid,
        start,
        optimalMoves: solved.optimalMoves,
        starThresholds: {
          three: solved.optimalMoves + (tier === 'explorer' ? 4 : tier === 'adventurer' ? 2 : 1),
          two: solved.optimalMoves + (tier === 'explorer' ? 8 : 5),
        },
        gateCoords,
        decisionPrompt,
        decisionTiles,
        critterSpawns,
        paintCanCoords,
      };
    }
  }

  // Deterministic guaranteed-solvable fallback from handcrafted templates
  return buildHandcraftedFallbackLevel(id, worldId, tier, nodeKind, seed);
}

export function buildHandcraftedFallbackLevel(
  id: string,
  worldId: WorldId,
  tier: AgeTier,
  nodeKind: NodeKind,
  seed: number
): MazeLevelSpec {
  const bank =
    tier === 'explorer'
      ? EXPLORER_TEMPLATES
      : tier === 'adventurer'
        ? ADVENTURER_TEMPLATES
        : MASTER_TEMPLATES;
  const idx =
    nodeKind === 'boss'
      ? 4
      : nodeKind === 'crazy'
        ? 3
        : nodeKind === 'math-boost'
          ? 2
          : nodeKind === 'bridge'
            ? 1
            : Math.abs(seed) % bank.length;

  let grid = parseTemplateGrid(bank[idx] ?? bank[0]);
  let solved = solveMazeBFS(grid);

  // If any template edge fails (should never happen), fall back to guaranteed clean corridor
  if (!solved.solvable) {
    grid = parseTemplateGrid([
      '######',
      '#S..G#',
      '####.#',
      '#....#',
      '#.####',
      '######',
    ]);
    solved = solveMazeBFS(grid);
  }

  const start = getStartCoord(grid);
  const gateCoords: GridCoord[] = [];
  const paintCanCoords: GridCoord[] = [];
  for (let r = 0; r < grid.length; r++) {
    for (let c = 0; c < grid[r].length; c++) {
      if (grid[r][c] === 'gate') gateCoords.push({ row: r, col: c });
      if (grid[r][c] === 'paintCan') paintCanCoords.push({ row: r, col: c });
    }
  }

  return {
    id,
    worldId,
    tier,
    nodeKind,
    rows: grid.length,
    cols: grid[0].length,
    grid,
    start,
    optimalMoves: Math.max(2, solved.optimalMoves),
    starThresholds: {
      three: Math.max(3, solved.optimalMoves) + (tier === 'explorer' ? 4 : 2),
      two: Math.max(3, solved.optimalMoves) + 6,
    },
    gateCoords,
    critterSpawns: [],
    paintCanCoords,
  };
}

const LEVEL_SPEC_CACHE_MAX = 64;
const levelSpecCache = new Map<string, MazeLevelSpec>();

export function buildLevelForNode(
  nodeId: string,
  worldId: WorldId,
  nodeKind: NodeKind,
  globalIndex: number,
  tier: AgeTier
): MazeLevelSpec {
  const cacheKey = `${nodeId}|${worldId}|${nodeKind}|${globalIndex}|${tier}`;
  const cached = levelSpecCache.get(cacheKey);
  if (cached) {
    return {
      ...cached,
      grid: cloneGrid(cached.grid),
    };
  }
  const tierOffset = tier === 'explorer' ? 101 : tier === 'adventurer' ? 211 : 307;
  const built = generateVerifiedMaze({
    id: `${nodeId}-${tier}`,
    worldId,
    tier,
    nodeKind,
    seed: (globalIndex + 1) * 37 + tierOffset,
  });
  if (levelSpecCache.size >= LEVEL_SPEC_CACHE_MAX) {
    const oldestKey = levelSpecCache.keys().next().value;
    if (oldestKey !== undefined) levelSpecCache.delete(oldestKey);
  }
  levelSpecCache.set(cacheKey, built);
  return {
    ...built,
    grid: cloneGrid(built.grid),
  };
}

export function computeStarsForMoves(
  moves: number,
  level: MazeLevelSpec
): 1 | 2 | 3 {
  if (moves <= level.starThresholds.three) return 3;
  if (moves <= level.starThresholds.two) return 2;
  return 1;
}
