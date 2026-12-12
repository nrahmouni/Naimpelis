/**
 * Riffan Games — Deterministic Rigid-Body & Impulse Collision Core
 *
 * Engineered to deliver Rapier-class impulse collision transfer, angular kick,
 * barrier restitution, and contact points with zero WASM overhead on Samsung Tizen,
 * LG webOS, Android, and mobile WebViews — while exposing a clean adapter boundary
 * for optional desktop-only Rapier3D WASM worlds.
 */

export interface RigidBodyVehicle2D {
  x: number;
  z: number;
  vx: number;
  vz: number;
  heading: number;
  angularVel: number;
  mass: number;
  radius: number;
  restitution: number;
}

export interface CollisionContactEvent {
  collided: boolean;
  contactX: number;
  contactZ: number;
  normalX: number;
  normalZ: number;
  impulseMagnitude: number;
  impactSpeed: number;
  /** Normalized severity in [0..1] suitable for audio/VFX intensity */
  severity: number;
}

export interface BarrierImpactResult {
  collided: boolean;
  contactX: number;
  contactZ: number;
  impactSpeed: number;
  severity: number;
  correctedX: number;
  correctedZ: number;
  correctedVx: number;
  correctedVz: number;
  correctedHeading: number;
  angularKick: number;
}

export interface PhysicsBackendAdapter {
  readonly kind: 'deterministic_native' | 'rapier3d_wasm';
  step(dtSec: number): void;
  dispose(): void;
}

const MAX_TIMESTEP_SEC = 0.05;

export function createVehicleRigidBody(
  x: number,
  z: number,
  heading: number,
  speedMps: number,
  mass = 1150,
  radius = 1.48,
  restitution = 0.36
): RigidBodyVehicle2D {
  return {
    x,
    z,
    vx: Math.sin(heading) * speedMps,
    vz: Math.cos(heading) * speedMps,
    heading,
    angularVel: 0,
    mass: Math.max(200, mass),
    radius: Math.max(0.5, radius),
    restitution: Math.max(0.05, Math.min(0.92, restitution)),
  };
}

/**
 * Resolve elastic/inelastic vehicle-to-vehicle impulse collision with positional
 * Baumgarte separation, tangential friction, angular spin torque, and exact contact point.
 */
export function resolveVehicleImpulseCollision(
  a: RigidBodyVehicle2D,
  b: RigidBodyVehicle2D
): CollisionContactEvent {
  const dx = a.x - b.x;
  const dz = a.z - b.z;
  const minDist = a.radius + b.radius;
  const distSq = dx * dx + dz * dz;

  if (distSq <= 1e-6 || distSq >= minDist * minDist) {
    return {
      collided: false,
      contactX: 0,
      contactZ: 0,
      normalX: 0,
      normalZ: 0,
      impulseMagnitude: 0,
      impactSpeed: 0,
      severity: 0,
    };
  }

  const dist = Math.sqrt(distSq);
  const nx = dx / dist;
  const nz = dz / dist;
  const penetration = minDist - dist;

  const invMassA = 1 / Math.max(1, a.mass);
  const invMassB = 1 / Math.max(1, b.mass);
  const invMassSum = invMassA + invMassB;

  // Positional correction (prevents interpenetration jitter)
  const sepPercent = 0.82;
  const corrMag = (penetration * sepPercent) / invMassSum;
  a.x += nx * corrMag * invMassA;
  a.z += nz * corrMag * invMassA;
  b.x -= nx * corrMag * invMassB;
  b.z -= nz * corrMag * invMassB;

  // Relative velocity along contact normal
  const rvx = a.vx - b.vx;
  const rvz = a.vz - b.vz;
  const velAlongNormal = rvx * nx + rvz * nz;

  const contactX = b.x + nx * b.radius;
  const contactZ = b.z + nz * b.radius;

  let impulseMag = 0;
  if (velAlongNormal < 0) {
    const e = Math.min(a.restitution, b.restitution);
    impulseMag = (-(1 + e) * velAlongNormal) / invMassSum;
    const ix = impulseMag * nx;
    const iz = impulseMag * nz;
    a.vx += ix * invMassA;
    a.vz += iz * invMassA;
    b.vx -= ix * invMassB;
    b.vz -= iz * invMassB;

    // Tangential scraping friction + subtle yaw torque kick
    const tx = -nz;
    const tz = nx;
    const vt = rvx * tx + rvz * tz;
    const frictionImpulse = Math.max(
      -impulseMag * 0.28,
      Math.min(impulseMag * 0.28, -vt / invMassSum)
    );
    a.vx += tx * frictionImpulse * invMassA;
    a.vz += tz * frictionImpulse * invMassA;
    b.vx -= tx * frictionImpulse * invMassB;
    b.vz -= tz * frictionImpulse * invMassB;

    const torqueFactor = Math.min(1.35, Math.abs(vt) * 0.025 + Math.abs(velAlongNormal) * 0.015);
    const spinSign = vt >= 0 ? 1 : -1;
    a.angularVel += spinSign * torqueFactor * 0.45;
    b.angularVel -= spinSign * torqueFactor * 0.45;
  }

  const impactSpeed = Math.abs(velAlongNormal);
  const severity = Math.max(0.12, Math.min(1, impactSpeed / 36 + penetration * 0.18));

  return {
    collided: true,
    contactX,
    contactZ,
    normalX: nx,
    normalZ: nz,
    impulseMagnitude: impulseMag,
    impactSpeed,
    severity,
  };
}

/**
 * Resolve guardrail barrier impact with tangential velocity preservation,
 * outward restitution bounce, and smooth yaw realignment.
 */
export function resolveBarrierImpact(params: {
  x: number;
  z: number;
  heading: number;
  speedMps: number;
  closestTrackX: number;
  closestTrackZ: number;
  trackNormalX: number;
  trackNormalZ: number;
  trackTangentX: number;
  trackTangentZ: number;
  distFromCenter: number;
  barrierHalfWidth: number;
  restitution?: number;
}): BarrierImpactResult {
  const absLat = Math.abs(params.distFromCenter);
  if (absLat <= params.barrierHalfWidth) {
    return {
      collided: false,
      contactX: params.x,
      contactZ: params.z,
      impactSpeed: 0,
      severity: 0,
      correctedX: params.x,
      correctedZ: params.z,
      correctedVx: Math.sin(params.heading) * params.speedMps,
      correctedVz: Math.cos(params.heading) * params.speedMps,
      correctedHeading: params.heading,
      angularKick: 0,
    };
  }

  const sideSign = Math.sign(params.distFromCenter) || 1;
  const inwardNx = -params.trackNormalX * sideSign;
  const inwardNz = -params.trackNormalZ * sideSign;

  const correctedX =
    params.closestTrackX + params.trackNormalX * sideSign * params.barrierHalfWidth;
  const correctedZ =
    params.closestTrackZ + params.trackNormalZ * sideSign * params.barrierHalfWidth;

  const vx = Math.sin(params.heading) * params.speedMps;
  const vz = Math.cos(params.heading) * params.speedMps;

  // Component moving into the wall (negative along inward normal)
  const vn = vx * inwardNx + vz * inwardNz;
  const impactSpeed = Math.max(0, -vn);
  const e = params.restitution ?? 0.24;

  let correctedVx = vx;
  let correctedVz = vz;
  if (vn < 0) {
    correctedVx -= (1 + e) * vn * inwardNx;
    correctedVz -= (1 + e) * vn * inwardNz;
  }

  // Apply realistic wall scraping drag along tangent
  correctedVx *= 0.84;
  correctedVz *= 0.84;

  const trackYaw = Math.atan2(params.trackTangentX, params.trackTangentZ);
  const yawDiff = Math.atan2(
    Math.sin(trackYaw - params.heading),
    Math.cos(trackYaw - params.heading)
  );
  const correctedHeading = params.heading + yawDiff * 0.34;
  const severity = Math.max(0, Math.min(1, impactSpeed / 26 + Math.abs(params.speedMps) / 140));
  const angularKick = -sideSign * Math.min(0.65, severity * 0.55);

  return {
    collided: true,
    contactX: correctedX - inwardNx * 0.65,
    contactZ: correctedZ - inwardNz * 0.65,
    impactSpeed,
    severity,
    correctedX,
    correctedZ,
    correctedVx,
    correctedVz,
    correctedHeading,
    angularKick,
  };
}

/**
 * Fixed-timestep physics accumulator ensuring deterministic motion across
 * 30Hz TV WebViews, 60Hz mobile screens, and 120Hz/144Hz desktop monitors.
 */
export function stepFixedAccumulator(
  accumulatorSec: number,
  frameDtSec: number,
  fixedStepSec: number,
  onStep: (dt: number) => void
): number {
  const clampedDt = Math.min(MAX_TIMESTEP_SEC, Math.max(0, frameDtSec));
  let acc = accumulatorSec + clampedDt;
  let substeps = 0;
  while (acc >= fixedStepSec && substeps < 4) {
    onStep(fixedStepSec);
    acc -= fixedStepSec;
    substeps += 1;
  }
  return acc;
}
