import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { listPublicModels, resolveRuntimeTarget, autoCascadeTargets } from './aichatCatalog.ts';
import { publicErrorMessage } from './aichatSecrets.ts';

test('Private Qwen requires configuration and explicit selection, never sends secrets to the client', () => {
  const prior = process.env.RIFFAN_QWEN_API_KEY;
  const id = 'riffan-qwen';
  try {
    delete process.env.RIFFAN_QWEN_API_KEY;
    assert.equal(resolveRuntimeTarget(id), null);
    const key = randomUUID();
    process.env.RIFFAN_QWEN_API_KEY = key;
    assert.equal(resolveRuntimeTarget(id)?.modelId, 'qwen36-27b');
    assert.equal(resolveRuntimeTarget(id, 'other'), null);
    assert.ok(listPublicModels().some(m => m.providerId === id && m.configured));
    assert.ok(!JSON.stringify(listPublicModels()).includes(key));
    assert.ok(!publicErrorMessage(key).includes(key));
    assert.ok(!autoCascadeTargets().some(m => m.providerId === id));
  } finally {
    if (prior === undefined) delete process.env.RIFFAN_QWEN_API_KEY;
    else process.env.RIFFAN_QWEN_API_KEY = prior;
  }
});
