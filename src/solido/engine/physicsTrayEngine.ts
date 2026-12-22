import type { PhysicsPieceSpec } from '../data/solidoCatalog';

export interface PhysicsBody {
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
  pinned: boolean;
}

export interface PhysicsWorldBounds {
  width: number;
  height: number;
}

export interface PhysicsStepOptions {
  gravityY: number;
  damping: number;
  restitution: number;
}

export function createPhysicsBodies(
  specs: readonly PhysicsPieceSpec[],
  bounds: PhysicsWorldBounds
): PhysicsBody[] {
  const usableW = Math.max(bounds.width - 120, 260);
  const cols = Math.max(2, Math.min(4, Math.floor(usableW / 200)));
  const colStep = usableW / cols;

  return specs.map((spec, index) => {
    const col = index % cols;
    const row = Math.floor(index / cols);
    const jitterX = ((index * 37) % 28) - 14;
    const x = Math.min(
      bounds.width - spec.width / 2 - 12,
      Math.max(spec.width / 2 + 12, 70 + col * colStep + colStep * 0.45 + jitterX)
    );
    const y = 44 + row * 72 + (index % 3) * 14;

    return {
      id: spec.id,
      x,
      y,
      vx: ((index % 5) - 2) * 32,
      vy: 15 + (index % 3) * 12,
      angle: ((index % 7) - 3) * 0.045,
      angularVelocity: ((index % 5) - 2) * 0.12,
      width: spec.width,
      height: spec.height,
      mass: spec.mass,
      pinned: false,
    };
  });
}

export function applyImpulseBurst(bodies: PhysicsBody[], strength = 520): void {
  bodies.forEach((b, i) => {
    if (b.pinned) return;
    const dirX = Math.cos(i * 1.7 + 0.4);
    b.vx += dirX * strength * 0.65;
    b.vy -= strength * (0.65 + (i % 3) * 0.22);
    b.angularVelocity += ((i % 2 === 0 ? 1 : -1) * 2.4) / Math.max(b.mass, 0.8);
  });
}

export function stepPhysicsWorld(
  bodies: PhysicsBody[],
  bounds: PhysicsWorldBounds,
  dtSeconds: number,
  options: PhysicsStepOptions
): void {
  const dt = Math.min(Math.max(dtSeconds, 0.001), 0.032);
  const { gravityY, damping, restitution } = options;

  // 1. Integrate forces & velocity
  for (const body of bodies) {
    if (body.pinned) continue;
    body.vy += gravityY * dt;
    body.vx *= damping;
    body.vy *= damping;
    body.angularVelocity *= 0.965;

    body.x += body.vx * dt;
    body.y += body.vy * dt;
    body.angle += body.angularVelocity * dt;
    body.angle = Math.max(-0.55, Math.min(0.55, body.angle));
  }

  // 2. Pairwise AABB impulse collision resolution (2 solver passes for stability)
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

          if (overlapX < overlapY) {
            const nx = dx >= 0 ? 1 : -1;
            const sep = overlapX / invMassSum;
            a.x -= nx * sep * invMassA;
            b.x += nx * sep * invMassB;

            const rvx = b.vx - a.vx;
            const velAlongNormal = rvx * nx;
            if (velAlongNormal < 0) {
              const impulse = (-(1 + restitution) * velAlongNormal) / invMassSum;
              a.vx -= impulse * nx * invMassA;
              b.vx += impulse * nx * invMassB;
              a.angularVelocity -= nx * 0.0012 * Math.abs(impulse);
              b.angularVelocity += nx * 0.0012 * Math.abs(impulse);
            }
          } else {
            const ny = dy >= 0 ? 1 : -1;
            const sep = overlapY / invMassSum;
            a.y -= ny * sep * invMassA;
            b.y += ny * sep * invMassB;

            const rvy = b.vy - a.vy;
            const velAlongNormal = rvy * ny;
            if (velAlongNormal < 0) {
              const impulse = (-(1 + restitution) * velAlongNormal) / invMassSum;
              a.vy -= impulse * ny * invMassA;
              b.vy += impulse * ny * invMassB;
              const torque = (dx / Math.max(a.width, 1)) * 0.14;
              a.angularVelocity -= torque;
              b.angularVelocity += torque;
            }
          }
        }
      }
    }

    // 3. Containment walls with restitution and floor friction
    const pad = 10;
    for (const body of bodies) {
      const halfW = body.width * 0.5;
      const halfH = body.height * 0.5;

      if (body.x - halfW < pad) {
        body.x = pad + halfW;
        if (body.vx < 0) body.vx = -body.vx * restitution;
      } else if (body.x + halfW > bounds.width - pad) {
        body.x = bounds.width - pad - halfW;
        if (body.vx > 0) body.vx = -body.vx * restitution;
      }

      if (body.y - halfH < pad) {
        body.y = pad + halfH;
        if (body.vy < 0) body.vy = -body.vy * restitution;
      } else if (body.y + halfH > bounds.height - pad) {
        body.y = bounds.height - pad - halfH;
        if (body.vy > 0) {
          body.vy = Math.abs(body.vy) < 42 ? 0 : -body.vy * restitution;
          body.vx *= 0.88;
          body.angularVelocity *= 0.82;
        }
      }
    }
  }
}
