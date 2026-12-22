import type { MaterialSampleSpec } from '../data/verticeCatalog';

export interface MaterialBody {
  id: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  angle: number;
  angularVelocity: number;
  width: number;
  height: number;
  mass: number;
  restitution: number;
  pinned: boolean;
}

export interface TrayBounds {
  width: number;
  height: number;
}

export interface MaterialStepConfig {
  gravityY: number;
  damping: number;
}

export function createMaterialBodies(
  samples: readonly MaterialSampleSpec[],
  bounds: TrayBounds
): MaterialBody[] {
  const usableW = Math.max(bounds.width - 96, 260);
  const cols = Math.max(2, Math.min(4, Math.floor(usableW / 195)));
  const colStep = usableW / cols;

  return samples.map((sample, index) => {
    const col = index % cols;
    const row = Math.floor(index / cols);
    const jitterX = ((index * 41) % 24) - 12;
    const x = Math.min(
      bounds.width - sample.width * 0.5 - 14,
      Math.max(sample.width * 0.5 + 14, 58 + col * colStep + colStep * 0.45 + jitterX)
    );
    const y = 48 + row * 74 + (index % 3) * 12;

    return {
      id: sample.id,
      x,
      y,
      vx: ((index % 5) - 2) * 26,
      vy: 14 + (index % 3) * 10,
      angle: ((index % 7) - 3) * 0.038,
      angularVelocity: ((index % 5) - 2) * 0.09,
      width: sample.width,
      height: sample.height,
      mass: sample.mass,
      restitution: sample.restitution,
      pinned: false,
    };
  });
}

export function triggerMaterialImpulse(bodies: MaterialBody[], impulseStrength = 500): void {
  bodies.forEach((body, idx) => {
    if (body.pinned) return;
    const spreadX = Math.cos(idx * 1.618 + 0.35);
    const invMassFactor = Math.min(1.4, 2.2 / Math.max(body.mass, 0.8));
    body.vx += spreadX * impulseStrength * 0.55 * invMassFactor;
    body.vy -= impulseStrength * (0.55 + (idx % 3) * 0.18) * invMassFactor;
    body.angularVelocity += (idx % 2 === 0 ? 1 : -1) * 1.9 * invMassFactor;
  });
}

export function stepMaterialWorld(
  bodies: MaterialBody[],
  bounds: TrayBounds,
  dtSeconds: number,
  config: MaterialStepConfig
): void {
  const dt = Math.min(Math.max(dtSeconds, 0.001), 0.032);
  const { gravityY, damping } = config;

  // 1. Velocity & position integration
  for (const body of bodies) {
    if (body.pinned) continue;
    body.vy += gravityY * dt;
    body.vx *= damping;
    body.vy *= damping;
    body.angularVelocity *= 0.96;

    body.x += body.vx * dt;
    body.y += body.vy * dt;
    body.angle += body.angularVelocity * dt;
    body.angle = Math.max(-0.48, Math.min(0.48, body.angle));
  }

  // 2. Pairwise AABB impulse collision resolution
  for (let pass = 0; pass < 2; pass++) {
    for (let i = 0; i < bodies.length; i++) {
      const a = bodies[i];
      for (let j = i + 1; j < bodies.length; j++) {
        const b = bodies[j];
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const overlapX = (a.width + b.width) * 0.5 + 4 - Math.abs(dx);
        const overlapY = (a.height + b.height) * 0.5 + 4 - Math.abs(dy);

        if (overlapX > 0 && overlapY > 0) {
          const invMassA = a.pinned ? 0 : 1 / a.mass;
          const invMassB = b.pinned ? 0 : 1 / b.mass;
          const invMassSum = invMassA + invMassB;
          if (invMassSum === 0) continue;

          const pairRestitution = (a.restitution + b.restitution) * 0.5;

          if (overlapX < overlapY) {
            const nx = dx >= 0 ? 1 : -1;
            const sep = overlapX / invMassSum;
            a.x -= nx * sep * invMassA;
            b.x += nx * sep * invMassB;

            const velAlongNormal = (b.vx - a.vx) * nx;
            if (velAlongNormal < 0) {
              const impulse = (-(1 + pairRestitution) * velAlongNormal) / invMassSum;
              a.vx -= impulse * nx * invMassA;
              b.vx += impulse * nx * invMassB;
              a.angularVelocity -= nx * 0.001 * Math.abs(impulse);
              b.angularVelocity += nx * 0.001 * Math.abs(impulse);
            }
          } else {
            const ny = dy >= 0 ? 1 : -1;
            const sep = overlapY / invMassSum;
            a.y -= ny * sep * invMassA;
            b.y += ny * sep * invMassB;

            const velAlongNormal = (b.vy - a.vy) * ny;
            if (velAlongNormal < 0) {
              const impulse = (-(1 + pairRestitution) * velAlongNormal) / invMassSum;
              a.vy -= impulse * ny * invMassA;
              b.vy += impulse * ny * invMassB;
              const torque = (dx / Math.max(a.width, 1)) * 0.12;
              a.angularVelocity -= torque;
              b.angularVelocity += torque;
            }
          }
        }
      }
    }

    // 3. Wall containment with material-dependent bounce & floor friction
    const pad = 10;
    for (const body of bodies) {
      const halfW = body.width * 0.5;
      const halfH = body.height * 0.5;

      if (body.x - halfW < pad) {
        body.x = pad + halfW;
        if (body.vx < 0) body.vx = -body.vx * body.restitution;
      } else if (body.x + halfW > bounds.width - pad) {
        body.x = bounds.width - pad - halfW;
        if (body.vx > 0) body.vx = -body.vx * body.restitution;
      }

      if (body.y - halfH < pad) {
        body.y = pad + halfH;
        if (body.vy < 0) body.vy = -body.vy * body.restitution;
      } else if (body.y + halfH > bounds.height - pad) {
        body.y = bounds.height - pad - halfH;
        if (body.vy > 0) {
          body.vy = Math.abs(body.vy) < 40 ? 0 : -body.vy * body.restitution;
          body.vx *= 0.87;
          body.angularVelocity *= 0.8;
        }
      }
    }
  }
}
