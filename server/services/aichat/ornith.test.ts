import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { listPublicModels, resolveRuntimeTarget, autoCascadeTargets } from './aichatCatalog.ts';
import { publicErrorMessage } from './aichatSecrets.ts';

test('Private Ornith requires configuration and explicit selection, never sends secrets to the client', () => {
  const prior = process.env.RIFFAN_ORNITH_API_KEY;
  const id = 'ornith';
  try {
    delete process.env.RIFFAN_ORNITH_API_KEY;
    assert.equal(resolveRuntimeTarget(id), null);
    const key = randomUUID();
    process.env.RIFFAN_ORNITH_API_KEY = key;
    assert.equal(resolveRuntimeTarget(id)?.modelId, 'Ornith-1.5-9B');
    assert.equal(resolveRuntimeTarget(id, 'other'), null);
    assert.ok(listPublicModels().some(m => m.providerId === id && m.configured));
    assert.ok(!JSON.stringify(listPublicModels()).includes(key));
    assert.ok(!publicErrorMessage(key).includes(key));
    assert.ok(!autoCascadeTargets().some(m => m.providerId === id));
  } finally {
    if (prior === undefined) delete process.env.RIFFAN_ORNITH_API_KEY;
    else process.env.RIFFAN_ORNITH_API_KEY = prior;
  }
});
