import { test } from 'vitest';
import assert from 'node:assert/strict';
import { PHYSICS_PIECES } from '../data/solidoCatalog.ts';
import {
  applyImpulseBurst,
  createPhysicsBodies,
  stepPhysicsWorld,
} from './physicsTrayEngine.ts';

test('createPhysicsBodies creates all pieces inside container bounds', () => {
  const bounds = { width: 960, height: 420 };
  const bodies = createPhysicsBodies(PHYSICS_PIECES, bounds);
  assert.equal(bodies.length, PHYSICS_PIECES.length);
  for (const body of bodies) {
    assert.ok(body.x >= body.width / 2, `body ${body.id} x inside left bound`);
    assert.ok(body.x <= bounds.width - body.width / 2, `body ${body.id} x inside right bound`);
  }
});

test('stepPhysicsWorld settles bodies under gravity without NaN or escaping walls', () => {
  const bounds = { width: 900, height: 420 };
  const bodies = createPhysicsBodies(PHYSICS_PIECES, bounds);
  for (let i = 0; i < 180; i++) {
    stepPhysicsWorld(bodies, bounds, 1 / 60, {
      gravityY: 980,
      damping: 0.992,
      restitution: 0.42,
    });
  }
  for (const body of bodies) {
    assert.ok(Number.isFinite(body.x) && Number.isFinite(body.y), 'finite coordinates');
    assert.ok(body.y + body.height / 2 <= bounds.height - 9.5, 'contained above floor');
    assert.ok(body.y - body.height / 2 >= 9.5, 'contained below ceiling');
  }
});

test('applyImpulseBurst launches unpinned bodies upward while respecting pinned bodies', () => {
  const bounds = { width: 900, height: 420 };
  const bodies = createPhysicsBodies(PHYSICS_PIECES.slice(0, 3), bounds);
  bodies[0].pinned = true;
  bodies[0].vy = 0;
  bodies[1].vy = 0;
  applyImpulseBurst(bodies, 500);
  assert.equal(bodies[0].vy, 0);
  assert.ok(bodies[1].vy < -100, 'unpinned body receives upward impulse');
});
