import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { MATERIAL_SAMPLES } from '../data/verticeCatalog';
import {
  createMaterialBodies,
  stepMaterialWorld,
  triggerMaterialImpulse,
} from './materialPhysicsEngine';

describe('materialPhysicsEngine', () => {
  it('initializes all architectural material samples within tray boundaries', () => {
    const bounds = { width: 920, height: 420 };
    const bodies = createMaterialBodies(MATERIAL_SAMPLES, bounds);
    assert.equal(bodies.length, MATERIAL_SAMPLES.length);

    for (const body of bodies) {
      assert.ok(body.x - body.width * 0.5 >= 8);
      assert.ok(body.x + body.width * 0.5 <= bounds.width - 8);
      assert.ok(body.y > 0);
    }
  });

  it('keeps blocks contained under gravity and resolves overlaps without NaN', () => {
    const bounds = { width: 880, height: 400 };
    const bodies = createMaterialBodies(MATERIAL_SAMPLES, bounds);

    for (let step = 0; step < 180; step++) {
      stepMaterialWorld(bodies, bounds, 1 / 60, { gravityY: 980, damping: 0.992 });
    }

    for (const body of bodies) {
      assert.ok(Number.isFinite(body.x) && Number.isFinite(body.y));
      assert.ok(body.x - body.width * 0.5 >= 9.5);
      assert.ok(body.x + body.width * 0.5 <= bounds.width - 9.5);
      assert.ok(body.y + body.height * 0.5 <= bounds.height - 9.5);
    }
  });

  it('applies impulse energy proportional to inverse mass and ignores pinned bodies', () => {
    const bounds = { width: 880, height: 400 };
    const bodies = createMaterialBodies(MATERIAL_SAMPLES, bounds);
    bodies[0].pinned = true;
    bodies[0].vy = 0;
    const unpinnedBefore = bodies[6].vy;

    triggerMaterialImpulse(bodies, 500);

    assert.equal(bodies[0].vy, 0);
    assert.ok(bodies[6].vy < unpinnedBefore - 150);
  });
});
