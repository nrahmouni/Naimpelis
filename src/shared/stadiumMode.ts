export type StadiumLightingMode = 'day' | 'sunset' | 'night';
export type StadiumQualityTier = 'auto' | 'low' | 'medium' | 'high' | 'ultra';
export type StadiumReactionType = 'goal' | 'applause' | 'whistle';

export interface Vec3Tuple {
  x: number;
  y: number;
  z: number;
}

export type StadiumSeatSectionId =
  | 'vip_center'
  | 'south_lower'
  | 'south_upper'
  | 'east_corner'
  | 'west_corner';

export interface StadiumSeatDef {
  id: string;
  section: StadiumSeatSectionId;
  sectionLabel: string;
  row: number;
  col: number;
  label: string;
  position: Vec3Tuple;
  eyePosition: Vec3Tuple;
  facingYaw: number;
  lookAtScreen: Vec3Tuple;
  isVip: boolean;
}

export interface StadiumSeatAssignment {
  userId: string;
  seatId: string;
  assignedAt: number;
}

export interface StadiumReactionRecord {
  id: string;
  userId: string;
  userName: string;
  seatId: string | null;
  kind: StadiumReactionType;
  serverTime: number;
}

export interface StadiumRoomState {
  enabled: boolean;
  lighting: StadiumLightingMode;
  seats: Record<string, string>; // userId -> seatId
  updatedAt: number;
  updatedBy: string;
  lastReaction?: StadiumReactionRecord | null;
  crowdSurgeUntil?: number;
  waveStartedAt?: number;
}

export interface StadiumHeadLookPayload {
  userId: string;
  yaw: number;
  pitch: number;
  ts: number;
}

/**
 * Shared architectural constants (meters).
 * Pitch runs along X (-52.5..52.5) and Z (-34..34) for true FIFA 105x68m proportions.
 * The giant curved stadium screen sits above the North stand (negative Z).
 * Selectable spectator seats sit on the South stand & adjacent corners facing North (+pitch +jumbotron).
 */
export const STADIUM_DIMENSIONS = {
  pitchLength: 105,
  pitchWidth: 68,
  halfPitchLength: 52.5,
  halfPitchWidth: 34,
  apronMarginX: 8.5,
  apronMarginZ: 8.5,
  screenCenter: { x: 0, y: 20.0, z: -43.8 } as Vec3Tuple,
  screenWidth: 40,
  screenHeight: 22.5, // exact 16:9 ratio
  pitchCenterLookAt: { x: 0, y: 2.2, z: -6 } as Vec3Tuple,
  bowlInnerHalfX: 61,
  bowlInnerHalfZ: 42.5,
  lowerRows: 12,
  lowerRowRise: 0.56,
  lowerRowDepth: 0.92,
  lowerBaseY: 1.35,
  upperRows: 10,
  upperRowRise: 0.72,
  upperRowDepth: 0.94,
  upperBaseY: 11.2,
  upperOffsetZ: 12.2, // strictly behind lower bowl (12 * 0.92 = 11.04) + VIP concourse lip
  roofHeightY: 27.5,
} as const;

export const STADIUM_LIGHTING_MODES: readonly StadiumLightingMode[] = [
  'day',
  'sunset',
  'night',
] as const;

export const STADIUM_REACTION_TYPES: readonly StadiumReactionType[] = [
  'goal',
  'applause',
  'whistle',
] as const;

export const STADIUM_QUALITY_TIERS: readonly StadiumQualityTier[] = [
  'auto',
  'low',
  'medium',
  'high',
  'ultra',
] as const;

const _seatListCache: StadiumSeatDef[] = [];
const _seatByIdCache = new Map<string, StadiumSeatDef>();

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function buildSeatDefs(): StadiumSeatDef[] {
  if (_seatListCache.length > 0) return _seatListCache;

  const d = STADIUM_DIMENSIONS;
  const screenTarget = d.screenCenter;

  const pushSeat = (
    section: StadiumSeatSectionId,
    sectionLabel: string,
    prefix: string,
    row: number,
    col: number,
    x: number,
    y: number,
    z: number,
    isVip: boolean
  ) => {
    const id = `${prefix}-r${row}-c${col}`;
    const dx = screenTarget.x - x;
    const dz = screenTarget.z - z;
    // Standard Three.js -Z forward yaw toward the screen/pitch
    const facingYaw = round2(Math.atan2(-dx, -dz));
    const seat: StadiumSeatDef = {
      id,
      section,
      sectionLabel,
      row,
      col,
      label: `${sectionLabel} · F${row} · B${col}`,
      position: { x: round2(x), y: round2(y), z: round2(z) },
      eyePosition: { x: round2(x), y: round2(y + 1.18), z: round2(z - 0.1) },
      facingYaw,
      lookAtScreen: {
        x: screenTarget.x,
        y: screenTarget.y,
        z: screenTarget.z,
      },
      isVip,
    };
    _seatListCache.push(seat);
    _seatByIdCache.set(seat.id, seat);
  };

  // VIP Center Box (Lower bowl elevated central rows facing pitch + giant screen)
  for (let row = 1; row <= 2; row += 1) {
    const riserIdx = row + 5; // rows 6 & 7
    const y = d.lowerBaseY + riserIdx * d.lowerRowRise + 0.28;
    const z = d.bowlInnerHalfZ + riserIdx * d.lowerRowDepth;
    for (let col = 1; col <= 8; col += 1) {
      const x = (col - 4.5) * 1.15;
      pushSeat('vip_center', 'VIP', 'vip', row, col, x, y, z, true);
    }
  }

  // South Lower Bowl (Close pitchside perspective)
  for (let row = 1; row <= 3; row += 1) {
    const riserIdx = row + 1; // rows 2, 3, 4
    const y = d.lowerBaseY + riserIdx * d.lowerRowRise + 0.28;
    const z = d.bowlInnerHalfZ + riserIdx * d.lowerRowDepth;
    for (let col = 1; col <= 12; col += 1) {
      const x = (col - 6.5) * 1.25;
      pushSeat('south_lower', 'Sur Baja', 'sl', row, col, x, y, z, false);
    }
  }

  // South Upper Bowl (Broadcast panoramic view directly centered on giant screen)
  for (let row = 1; row <= 3; row += 1) {
    const riserIdx = row + 1; // rows 2, 3, 4
    const y = d.upperBaseY + riserIdx * d.upperRowRise + 0.36;
    const z = d.bowlInnerHalfZ + d.upperOffsetZ + riserIdx * d.upperRowDepth;
    for (let col = 1; col <= 10; col += 1) {
      const x = (col - 5.5) * 1.45;
      pushSeat('south_upper', 'Sur Alta', 'su', row, col, x, y, z, false);
    }
  }

  // West Corner (Seated squarely on the South-West lower bowl flank)
  for (let row = 1; row <= 2; row += 1) {
    const riserIdx = row + 4; // rows 5 & 6
    const y = d.lowerBaseY + riserIdx * d.lowerRowRise + 0.28;
    const z = d.bowlInnerHalfZ + riserIdx * d.lowerRowDepth;
    for (let col = 1; col <= 5; col += 1) {
      const x = -23 - (col - 1) * 1.35;
      pushSeat('west_corner', 'Córner O', 'wc', row, col, x, y, z, false);
    }
  }

  // East Corner (Seated squarely on the South-East lower bowl flank)
  for (let row = 1; row <= 2; row += 1) {
    const riserIdx = row + 4; // rows 5 & 6
    const y = d.lowerBaseY + riserIdx * d.lowerRowRise + 0.28;
    const z = d.bowlInnerHalfZ + riserIdx * d.lowerRowDepth;
    for (let col = 1; col <= 5; col += 1) {
      const x = 23 + (col - 1) * 1.35;
      pushSeat('east_corner', 'Córner E', 'ec', row, col, x, y, z, false);
    }
  }

  return _seatListCache;
}

export function getStadiumSeats(): readonly StadiumSeatDef[] {
  return buildSeatDefs();
}

export function getStadiumSeatById(seatId: string | null | undefined): StadiumSeatDef | null {
  if (!seatId) return null;
  buildSeatDefs();
  return _seatByIdCache.get(seatId) ?? null;
}

/**
 * Picks the best free seat adjacent to already-occupied VIP center seats so friends
 * entering together naturally sit side by side.
 */
export function pickNextFreeStadiumSeatId(
  currentSeats: Record<string, string>,
  preferredSeatId?: string | null
): string | null {
  const all = buildSeatDefs();
  const occupied = new Set(Object.values(currentSeats));

  if (preferredSeatId && _seatByIdCache.has(preferredSeatId) && !occupied.has(preferredSeatId)) {
    return preferredSeatId;
  }

  // Prefer central VIP row 1 seats first (col 4, 5, 3, 6, 2, 7, 1, 8)
  const priorityOrder = [
    'vip-r1-c4',
    'vip-r1-c5',
    'vip-r1-c3',
    'vip-r1-c6',
    'vip-r1-c2',
    'vip-r1-c7',
    'vip-r1-c1',
    'vip-r1-c8',
    'vip-r2-c4',
    'vip-r2-c5',
    'vip-r2-c3',
    'vip-r2-c6',
  ];
  for (const candidateId of priorityOrder) {
    if (!occupied.has(candidateId) && _seatByIdCache.has(candidateId)) {
      return candidateId;
    }
  }

  for (const seat of all) {
    if (!occupied.has(seat.id)) return seat.id;
  }
  return all[0]?.id ?? null;
}

export function createInitialStadiumState(
  participantIds: string[],
  updatedBy: string,
  lighting: StadiumLightingMode = 'night',
  enabled = true
): StadiumRoomState {
  const seats: Record<string, string> = {};
  for (const uid of participantIds) {
    if (!uid) continue;
    const assigned = pickNextFreeStadiumSeatId(seats);
    if (assigned) seats[uid] = assigned;
  }
  return {
    enabled,
    lighting: sanitizeStadiumLighting(lighting),
    seats,
    updatedAt: Date.now(),
    updatedBy: updatedBy.slice(0, 48),
    lastReaction: null,
    crowdSurgeUntil: 0,
    waveStartedAt: 0,
  };
}

export function sanitizeStadiumLighting(val: unknown): StadiumLightingMode {
  if (val === 'day' || val === 'sunset' || val === 'night') return val;
  return 'night';
}

export function sanitizeStadiumReaction(val: unknown): StadiumReactionType | null {
  if (val === 'goal' || val === 'applause' || val === 'whistle') return val;
  return null;
}

export function sanitizeStadiumRoomState(raw: unknown): StadiumRoomState | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Partial<StadiumRoomState>;
  const rawSeats = obj.seats && typeof obj.seats === 'object' ? obj.seats : {};
  const seats: Record<string, string> = {};
  buildSeatDefs();
  const used = new Set<string>();
  for (const [uid, seatId] of Object.entries(rawSeats)) {
    if (typeof uid !== 'string' || !uid || typeof seatId !== 'string') continue;
    if (_seatByIdCache.has(seatId) && !used.has(seatId)) {
      seats[uid] = seatId;
      used.add(seatId);
    }
  }
  return {
    enabled: Boolean(obj.enabled),
    lighting: sanitizeStadiumLighting(obj.lighting),
    seats,
    updatedAt: typeof obj.updatedAt === 'number' && Number.isFinite(obj.updatedAt) ? obj.updatedAt : Date.now(),
    updatedBy: typeof obj.updatedBy === 'string' ? obj.updatedBy.slice(0, 48) : '',
    lastReaction:
      obj.lastReaction && typeof obj.lastReaction === 'object'
        ? {
            id: String(obj.lastReaction.id || '').slice(0, 48),
            userId: String(obj.lastReaction.userId || '').slice(0, 64),
            userName: String(obj.lastReaction.userName || '').slice(0, 48),
            seatId: typeof obj.lastReaction.seatId === 'string' ? obj.lastReaction.seatId : null,
            kind: sanitizeStadiumReaction(obj.lastReaction.kind) ?? 'applause',
            serverTime:
              typeof obj.lastReaction.serverTime === 'number' && Number.isFinite(obj.lastReaction.serverTime)
                ? obj.lastReaction.serverTime
                : Date.now(),
          }
        : null,
    crowdSurgeUntil:
      typeof obj.crowdSurgeUntil === 'number' && Number.isFinite(obj.crowdSurgeUntil)
        ? obj.crowdSurgeUntil
        : 0,
    waveStartedAt:
      typeof obj.waveStartedAt === 'number' && Number.isFinite(obj.waveStartedAt)
        ? obj.waveStartedAt
        : 0,
  };
}

export function clampHeadLook(yaw: number, pitch: number): { yaw: number; pitch: number } {
  const safeYaw = Number.isFinite(yaw) ? Math.max(-2.1, Math.min(2.1, yaw)) : 0;
  const safePitch = Number.isFinite(pitch) ? Math.max(-0.95, Math.min(1.05, pitch)) : 0;
  return { yaw: round2(safeYaw), pitch: round2(safePitch) };
}

/**
 * Computes WebRTC proximity voice gain (0..1) from 3D seat distance.
 * Friends seated next to each other (1-3m) hear full volume; distant corners attenuate gently.
 */
export function computeSeatProximityGain(seatAId?: string | null, seatBId?: string | null): number {
  const a = getStadiumSeatById(seatAId);
  const b = getStadiumSeatById(seatBId);
  if (!a || !b) return 1;
  const dx = a.position.x - b.position.x;
  const dy = a.position.y - b.position.y;
  const dz = a.position.z - b.position.z;
  const dist = Math.sqrt(dx * dx + dy * dy + dz * dz);
  if (dist <= 4.5) return 1;
  if (dist >= 48) return 0.22;
  const t = (dist - 4.5) / (48 - 4.5);
  return round2(Math.max(0.22, 1 - t * 0.78));
}
