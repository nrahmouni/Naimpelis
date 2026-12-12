/**
 * Riffan Procedural VFX & Particle Explosion Engine
 *
 * Zero-dependency, zero-GC pooled emitter engine replacing unverified third-party
 * pixel VFX repos. Adapts particle capacity automatically to hardware tier
 * (`lite` Tizen/webOS -> `standard` mobile/Google TV -> `ultra` desktop GPU) and
 * drives both Three.js `InstancedMesh` color/transform buffers and 2D Canvas stages.
 */

export type VfxHardwareTier = 'lite' | 'standard' | 'ultra';

export type VfxParticleKind =
  | 'smoke'
  | 'spark'
  | 'nitro_flame'
  | 'explosion_ember'
  | 'shockwave_ring';

export interface ProceduralVfxSlot {
  active: boolean;
  kind: VfxParticleKind;
  life: number;
  maxLife: number;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  gravity: number;
  drag: number;
  baseScale: number;
  endScale: number;
  r: number;
  g: number;
  b: number;
  alpha: number;
}

export interface ProceduralVfxPool {
  readonly tier: VfxHardwareTier;
  readonly capacity: number;
  readonly slots: ProceduralVfxSlot[];
  cursor: number;
  activeCount: number;
}

export function resolveVfxCapacityForTier(tier: VfxHardwareTier): number {
  if (tier === 'lite') return 48;
  if (tier === 'standard') return 96;
  return 160;
}

export function createProceduralVfxPool(tier: VfxHardwareTier): ProceduralVfxPool {
  const capacity = resolveVfxCapacityForTier(tier);
  const slots: ProceduralVfxSlot[] = Array.from({ length: capacity }, () => ({
    active: false,
    kind: 'smoke',
    life: 0,
    maxLife: 0.4,
    x: 0,
    y: -100,
    z: 0,
    vx: 0,
    vy: 0,
    vz: 0,
    gravity: 0,
    drag: 0.96,
    baseScale: 0.5,
    endScale: 0.05,
    r: 0.85,
    g: 0.9,
    b: 0.96,
    alpha: 0.6,
  }));
  return {
    tier,
    capacity,
    slots,
    cursor: 0,
    activeCount: 0,
  };
}

function allocateSlot(pool: ProceduralVfxPool): ProceduralVfxSlot {
  const slot = pool.slots[pool.cursor];
  pool.cursor = (pool.cursor + 1) % pool.capacity;
  if (!slot.active) {
    slot.active = true;
    pool.activeCount += 1;
  }
  slot.life = 0;
  return slot;
}

export function emitDriftSmoke(
  pool: ProceduralVfxPool,
  x: number,
  y: number,
  z: number,
  rng: () => number = Math.random
): void {
  const slot = allocateSlot(pool);
  slot.kind = 'smoke';
  slot.maxLife = 0.42 + rng() * 0.22;
  slot.x = x;
  slot.y = y;
  slot.z = z;
  slot.vx = (rng() - 0.5) * 2.2;
  slot.vy = 1.1 + rng() * 1.3;
  slot.vz = (rng() - 0.5) * 2.2;
  slot.gravity = -0.5;
  slot.drag = 0.92;
  slot.baseScale = 0.65 + rng() * 0.5;
  slot.endScale = 2.1;
  slot.r = 0.82;
  slot.g = 0.86;
  slot.b = 0.92;
  slot.alpha = 0.48;
}

export function emitNitroPlasmaBurst(
  pool: ProceduralVfxPool,
  x: number,
  y: number,
  z: number,
  backDirX: number,
  backDirZ: number,
  rng: () => number = Math.random
): void {
  const count = pool.tier === 'lite' ? 1 : 2;
  for (let i = 0; i < count; i += 1) {
    const slot = allocateSlot(pool);
    slot.kind = 'nitro_flame';
    slot.maxLife = 0.16 + rng() * 0.12;
    slot.x = x + (rng() - 0.5) * 0.28;
    slot.y = y + (rng() - 0.5) * 0.15;
    slot.z = z + (rng() - 0.5) * 0.28;
    const speed = 8 + rng() * 7;
    slot.vx = backDirX * speed + (rng() - 0.5) * 1.8;
    slot.vy = 0.35 + rng() * 0.8;
    slot.vz = backDirZ * speed + (rng() - 0.5) * 1.8;
    slot.gravity = 0;
    slot.drag = 0.88;
    slot.baseScale = 0.58 + rng() * 0.32;
    slot.endScale = 0.08;
    slot.r = 0.22;
    slot.g = 0.78;
    slot.b = 1.0;
    slot.alpha = 0.95;
  }
}

export function emitCollisionSparkExplosion(
  pool: ProceduralVfxPool,
  x: number,
  y: number,
  z: number,
  intensity = 0.8,
  rng: () => number = Math.random
): void {
  const clamped = Math.max(0.2, Math.min(1, intensity));
  const baseSparks = pool.tier === 'lite' ? 6 : pool.tier === 'standard' ? 12 : 18;
  const sparkCount = Math.max(4, Math.round(baseSparks * clamped));

  for (let i = 0; i < sparkCount; i += 1) {
    const slot = allocateSlot(pool);
    const angle = (Math.PI * 2 * i) / sparkCount + (rng() - 0.5) * 0.45;
    const speed = (6 + rng() * 14) * clamped;
    const isHotCore = i % 3 === 0;
    slot.kind = isHotCore ? 'explosion_ember' : 'spark';
    slot.maxLife = 0.22 + rng() * 0.3;
    slot.x = x;
    slot.y = y + 0.12;
    slot.z = z;
    slot.vx = Math.cos(angle) * speed;
    slot.vy = (2.8 + rng() * 6.5) * clamped;
    slot.vz = Math.sin(angle) * speed;
    slot.gravity = -19.5;
    slot.drag = 0.95;
    slot.baseScale = isHotCore ? 0.55 + clamped * 0.45 : 0.32 + rng() * 0.24;
    slot.endScale = 0.04;
    slot.r = 1.0;
    slot.g = isHotCore ? 0.86 : 0.54 + rng() * 0.32;
    slot.b = isHotCore ? 0.35 : 0.08;
    slot.alpha = 1.0;
  }

  // Shockwave core flash
  const ring = allocateSlot(pool);
  ring.kind = 'shockwave_ring';
  ring.maxLife = 0.24;
  ring.x = x;
  ring.y = y + 0.2;
  ring.z = z;
  ring.vx = 0;
  ring.vy = 0.4;
  ring.vz = 0;
  ring.gravity = 0;
  ring.drag = 1;
  ring.baseScale = 0.65;
  ring.endScale = 2.6 * clamped;
  ring.r = 1.0;
  ring.g = 0.72;
  ring.b = 0.28;
  ring.alpha = 0.85;
}

export interface VfxStepSummary {
  dirty: boolean;
  activeCount: number;
}

export function stepProceduralVfxPool(
  pool: ProceduralVfxPool,
  dtSec: number,
  onSlotUpdated?: (index: number, slot: ProceduralVfxSlot, currentScale: number) => void
): VfxStepSummary {
  const dt = Math.min(0.05, Math.max(0, dtSec));
  let dirty = false;
  let activeCount = 0;

  for (let i = 0; i < pool.capacity; i += 1) {
    const slot = pool.slots[i];
    if (!slot.active) continue;
    dirty = true;
    slot.life += dt;
    if (slot.life >= slot.maxLife) {
      slot.active = false;
      slot.y = -100;
      onSlotUpdated?.(i, slot, 0.001);
      continue;
    }

    activeCount += 1;
    const progress = slot.life / slot.maxLife;
    const dragFactor = Math.pow(slot.drag, dt * 60);
    slot.vx *= dragFactor;
    slot.vz *= dragFactor;
    slot.vy += slot.gravity * dt;

    slot.x += slot.vx * dt;
    slot.y += slot.vy * dt;
    slot.z += slot.vz * dt;

    if (slot.y < 0.08 && slot.kind !== 'smoke') {
      slot.y = 0.08;
      slot.vy = Math.abs(slot.vy) * 0.42;
      slot.vx *= 0.78;
      slot.vz *= 0.78;
    }

    // Cool sparks/embers smoothly over lifetime
    if (slot.kind === 'spark' || slot.kind === 'explosion_ember') {
      slot.g = Math.max(0.18, slot.g - dt * 1.45);
      slot.b = Math.max(0.04, slot.b - dt * 0.9);
    }

    const currentScale = Math.max(
      0.01,
      slot.baseScale + (slot.endScale - slot.baseScale) * progress
    );
    onSlotUpdated?.(i, slot, currentScale);
  }

  pool.activeCount = activeCount;
  return { dirty, activeCount };
}

/**
 * Render active VFX slots directly into a 2D Canvas arcade stage (zero allocations).
 */
export function renderVfxPoolToCanvas2d(
  ctx: CanvasRenderingContext2D,
  pool: ProceduralVfxPool
): void {
  if (pool.activeCount === 0) return;
  ctx.save();
  for (let i = 0; i < pool.capacity; i += 1) {
    const slot = pool.slots[i];
    if (!slot.active) continue;
    const progress = Math.min(1, slot.life / Math.max(0.01, slot.maxLife));
    const alpha = Math.max(0, slot.alpha * (1 - progress));
    const radius = Math.max(
      1.5,
      (slot.baseScale + (slot.endScale - slot.baseScale) * progress) * 8
    );
    const r = Math.round(slot.r * 255);
    const g = Math.round(slot.g * 255);
    const b = Math.round(slot.b * 255);

    if (slot.kind === 'shockwave_ring') {
      ctx.strokeStyle = `rgba(${r},${g},${b},${alpha.toFixed(3)})`;
      ctx.lineWidth = Math.max(1.5, 4 * (1 - progress));
      ctx.beginPath();
      ctx.arc(slot.x, slot.y, radius * 2.2, 0, Math.PI * 2);
      ctx.stroke();
    } else {
      ctx.fillStyle = `rgba(${r},${g},${b},${alpha.toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(slot.x, slot.y, radius, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();
}
