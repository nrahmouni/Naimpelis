export var POOL_TABLE_W = 1e3;
export var POOL_TABLE_H = 500;
export var POOL_BALL_R = 13;
export var POOL_HEAD_STRING_X = 250;
export var POOL_FOOT_SPOT_X = 750;
export var POOL_FOOT_SPOT_Y = 250;
export var POOL_FIXED_DT = 1 / 120;
export var POOL_MAX_FRAME_DT = 1 / 15;
export var POOL_BALL_RESTITUTION = 0.95;
export var POOL_CUSHION_RESTITUTION = 0.75;
export var POOL_ROLL_DECEL = 165;
export var POOL_LINEAR_DRAG = 0.38;
export var POOL_STOP_SPEED = 4.5;
export var POOL_MIN_SHOT_POWER = 0.06;
export var POOL_MIN_SHOT_SPEED = 150;
export var POOL_MAX_SHOT_SPEED = 1620;
export var POOL_TURN_TIMEOUT_MS = 45e3;
export var POOL_DISCONNECT_GRACE_MS = 25e3;
export var POOL_POCKETS = [
  { id: "TL", x: 2, y: 2, captureR: 25, label: "Sup. Izq." },
  { id: "TM", x: 500, y: -6, captureR: 23.5, label: "Centro Sup." },
  { id: "TR", x: 998, y: 2, captureR: 25, label: "Sup. Der." },
  { id: "BL", x: 2, y: 498, captureR: 25, label: "Inf. Izq." },
  { id: "BM", x: 500, y: 506, captureR: 23.5, label: "Centro Inf." },
  { id: "BR", x: 998, y: 498, captureR: 25, label: "Inf. Der." }
];
export var POOL_RAIL_SEGMENTS = [
  { axis: "h", coord: 0, normal: 1, min: 30, max: 474 },
  { axis: "h", coord: 0, normal: 1, min: 526, max: 970 },
  { axis: "h", coord: 500, normal: -1, min: 30, max: 474 },
  { axis: "h", coord: 500, normal: -1, min: 526, max: 970 },
  { axis: "v", coord: 0, normal: 1, min: 30, max: 470 },
  { axis: "v", coord: 1e3, normal: -1, min: 30, max: 470 }
];
export var POOL_JAW_KNUCKLES = [
  { x: 30, y: -1.5, r: 1.5 },
  { x: 474, y: -1.5, r: 1.5 },
  { x: 526, y: -1.5, r: 1.5 },
  { x: 970, y: -1.5, r: 1.5 },
  { x: 30, y: 501.5, r: 1.5 },
  { x: 474, y: 501.5, r: 1.5 },
  { x: 526, y: 501.5, r: 1.5 },
  { x: 970, y: 501.5, r: 1.5 },
  { x: -1.5, y: 30, r: 1.5 },
  { x: -1.5, y: 470, r: 1.5 },
  { x: 1001.5, y: 30, r: 1.5 },
  { x: 1001.5, y: 470, r: 1.5 }
];
export function createSeededRng(seed) {
  let state2 = seed >>> 0 || 2654435769;
  return () => {
    state2 = state2 + 1831565813 >>> 0;
    let t = Math.imul(state2 ^ state2 >>> 15, 1 | state2);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}
export function getBallGroup(ballId) {
  if (ballId >= 1 && ballId <= 7) return "solids";
  if (ballId >= 9 && ballId <= 15) return "stripes";
  return null;
}
export function countRemainingGroupBalls(balls, group) {
  let count = 0;
  for (const b of balls) {
    if (!b.pocketed && getBallGroup(b.id) === group) count += 1;
  }
  return count;
}
export function isOnEightBall(balls, group) {
  if (!group) return false;
  return countRemainingGroupBalls(balls, group) === 0;
}
export function computePoolChecksum(state2) {
  let hash = 2166136261 >>> 0;
  const mix = (n) => {
    hash ^= n >>> 0;
    hash = Math.imul(hash, 16777619) >>> 0;
  };
  mix(state2.turnSeat + 11);
  mix(state2.turnNumber + 37);
  mix(state2.phase.length);
  mix((state2.winnerSeat ?? 9) + 1);
  mix(state2.players[0]?.group === "solids" ? 1 : state2.players[0]?.group === "stripes" ? 2 : 0);
  mix(state2.players[1]?.group === "solids" ? 1 : state2.players[1]?.group === "stripes" ? 2 : 0);
  for (const b of state2.balls) {
    mix(b.id);
    mix(Math.round(b.x * 100));
    mix(Math.round(b.y * 100));
    mix(b.pocketed ? 1 : 0);
    mix(b.pocketId ? b.pocketId.charCodeAt(0) * 31 + b.pocketId.charCodeAt(1) : 0);
  }
  return hash >>> 0;
}
export function createStandardRackBalls(seed = 80801) {
  const rng = createSeededRng(seed);
  const balls = [
    {
      id: 0,
      x: POOL_HEAD_STRING_X,
      y: POOL_FOOT_SPOT_Y,
      vx: 0,
      vy: 0,
      pocketed: false,
      pocketId: null,
      rollPhase: 0,
      rollAngle: 0
    }
  ];
  const solids = [1, 2, 3, 4, 5, 6, 7];
  const stripes = [9, 10, 11, 12, 13, 14, 15];
  const shuffle = (arr) => {
    for (let i = arr.length - 1; i > 0; i -= 1) {
      const j = Math.floor(rng() * (i + 1));
      const tmp = arr[i];
      arr[i] = arr[j];
      arr[j] = tmp;
    }
  };
  shuffle(solids);
  shuffle(stripes);
  const cornerSolid = solids.pop();
  const cornerStripe = stripes.pop();
  const pool = [...solids, ...stripes];
  shuffle(pool);
  const slotIds = new Array(15);
  slotIds[4] = 8;
  slotIds[10] = cornerSolid;
  slotIds[14] = cornerStripe;
  let poolIdx = 0;
  for (let i = 0; i < 15; i += 1) {
    if (slotIds[i] === void 0) {
      slotIds[i] = pool[poolIdx++];
    }
  }
  const spacing = POOL_BALL_R * 2 + 0.35;
  const dx = spacing * Math.sqrt(3) * 0.5;
  const dy = spacing;
  let slot = 0;
  for (let row = 0; row < 5; row += 1) {
    const startY = POOL_FOOT_SPOT_Y - row * dy / 2;
    const x = POOL_FOOT_SPOT_X + row * dx;
    for (let col = 0; col <= row; col += 1) {
      const y = startY + col * dy;
      const jitterX = (rng() - 0.5) * 0.08;
      const jitterY = (rng() - 0.5) * 0.08;
      balls.push({
        id: slotIds[slot++],
        x: x + jitterX,
        y: y + jitterY,
        vx: 0,
        vy: 0,
        pocketed: false,
        pocketId: null,
        rollPhase: rng() * Math.PI * 2,
        rollAngle: 0
      });
    }
  }
  balls.sort((a, b) => a.id - b.id);
  return balls;
}
export function isValidCueBallPlacement(balls, x, y, behindHeadString = false) {
  if (!Number.isFinite(x) || !Number.isFinite(y)) return false;
  const minX = POOL_BALL_R + 2;
  const maxX = behindHeadString ? POOL_HEAD_STRING_X : POOL_TABLE_W - POOL_BALL_R - 2;
  const minY = POOL_BALL_R + 2;
  const maxY = POOL_TABLE_H - POOL_BALL_R - 2;
  if (x < minX || x > maxX || y < minY || y > maxY) return false;
  for (const p of POOL_POCKETS) {
    const dx = x - p.x;
    const dy = y - p.y;
    if (dx * dx + dy * dy <= (p.captureR + 3) * (p.captureR + 3)) {
      return false;
    }
  }
  const minSepSq = (POOL_BALL_R * 2 + 1.5) * (POOL_BALL_R * 2 + 1.5);
  for (const b of balls) {
    if (b.id === 0 || b.pocketed) continue;
    const dx = x - b.x;
    const dy = y - b.y;
    if (dx * dx + dy * dy < minSepSq) {
      return false;
    }
  }
  return true;
}
export function findNearestValidCueBallSpot(balls, targetX = POOL_HEAD_STRING_X, targetY = POOL_FOOT_SPOT_Y, behindHeadString = false) {
  const maxX = behindHeadString ? POOL_HEAD_STRING_X : POOL_TABLE_W - POOL_BALL_R - 3;
  const cx = Math.max(POOL_BALL_R + 3, Math.min(maxX, targetX));
  const cy = Math.max(POOL_BALL_R + 3, Math.min(POOL_TABLE_H - POOL_BALL_R - 3, targetY));
  if (isValidCueBallPlacement(balls, cx, cy, behindHeadString)) {
    return { x: cx, y: cy };
  }
  for (let radius = 10; radius <= 420; radius += 14) {
    for (let step = 0; step < 16; step += 1) {
      const a = step / 16 * Math.PI * 2;
      const tx = cx + Math.cos(a) * radius;
      const ty = cy + Math.sin(a) * radius;
      if (isValidCueBallPlacement(balls, tx, ty, behindHeadString)) {
        return { x: tx, y: ty };
      }
    }
  }
  return { x: POOL_HEAD_STRING_X, y: POOL_FOOT_SPOT_Y };
}
export function respotBallOnFootSpot(balls, ballId) {
  const next = balls.map((b) => ({ ...b }));
  const target = next.find((b) => b.id === ballId);
  if (!target) return next;
  let spotX = POOL_FOOT_SPOT_X;
  const spotY = POOL_FOOT_SPOT_Y;
  const minSepSq = (POOL_BALL_R * 2 + 1) * (POOL_BALL_R * 2 + 1);
  while (spotX <= POOL_TABLE_W - POOL_BALL_R - 4) {
    const blocked = next.some(
      (b) => b.id !== ballId && !b.pocketed && (b.x - spotX) * (b.x - spotX) + (b.y - spotY) * (b.y - spotY) < minSepSq
    );
    if (!blocked) break;
    spotX += POOL_BALL_R * 2 + 2;
  }
  target.x = spotX;
  target.y = spotY;
  target.vx = 0;
  target.vy = 0;
  target.pocketed = false;
  target.pocketId = null;
  target.offTable = false;
  return next;
}

