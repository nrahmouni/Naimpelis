import { test } from 'vitest';
import assert from 'node:assert/strict';
import {
  computeErrorCode,
  isChunkOrModuleLoadError,
  isLazyModuleLoadError,
  sanitizeErrorDiagnostics,
} from './errorSanitizer';

test('isChunkOrModuleLoadError recognizes browser dynamic import & HTML fallback errors', () => {
  assert.equal(
    isChunkOrModuleLoadError(
      new TypeError(
        'Failed to fetch dynamically imported module: https://ais-dev-xyz.run.app/src/components/LiveMatchCenter.tsx'
      )
    ),
    true
  );
  assert.equal(
    isChunkOrModuleLoadError('Importing a module script failed.'),
    true
  );
  assert.equal(
    isChunkOrModuleLoadError(
      'Failed to load module script: Expected a JavaScript-or-Wasm module script but the server responded with a MIME type of "text/html".'
    ),
    true
  );
  assert.equal(isChunkOrModuleLoadError('Normal network timeout'), false);
});

test('sanitizeErrorDiagnostics strips internal origins and source file paths for published builds', () => {
  const raw =
    'Failed to fetch dynamically imported module: https://ais-dev-wmmrm6i5pkl7tjhwj2asie-945913032820.europe-west2.run.app/src/components/LiveMatchCenter.tsx';
  const res = sanitizeErrorDiagnostics(raw);
  assert.equal(res.moduleHint, 'LiveMatchCenter');
  assert.ok(!res.safeDetail.includes('ais-dev-'));
  assert.ok(!res.safeDetail.includes('run.app'));
  assert.ok(!res.safeDetail.includes('/src/components/'));
  assert.equal(res.safeDetail, 'Módulo pendiente de actualización: LiveMatchCenter');

  const prodChunk = sanitizeErrorDiagnostics(
    'Failed to fetch dynamically imported module: https://tvriffan.ai.studio/assets/FootballWorldView-ab12cd34.js'
  );
  assert.equal(prodChunk.moduleHint, 'FootballWorldView');
  assert.ok(!prodChunk.safeDetail.includes('https://'));

  const runtimeErr = sanitizeErrorDiagnostics(
    'Error reading https://internal.local/api/secret from /src/components/App.tsx:12:4'
  );
  assert.ok(!runtimeErr.safeDetail.includes('https://internal.local'));
  assert.ok(!runtimeErr.safeDetail.includes('/src/components/App.tsx'));
});

test('computeErrorCode produces deterministic RTV-XXXXXX references', () => {
  const c1 = computeErrorCode('test error');
  const c2 = computeErrorCode('test error');
  assert.match(c1, /^RTV-[0-9A-F]{6}$/);
  assert.equal(c1, c2);
});

test('lazy module recovery recognizes truncated scripts without treating truncated API JSON as a chunk error', () => {
  assert.equal(isLazyModuleLoadError(new SyntaxError('Unexpected end of input')), true);
  assert.equal(isLazyModuleLoadError(new SyntaxError('Unexpected EOF')), true);
  assert.equal(isLazyModuleLoadError(new SyntaxError('Unexpected end of JSON input')), false);
  assert.equal(isChunkOrModuleLoadError(new SyntaxError('Unexpected end of input')), false);
  assert.equal(isLazyModuleLoadError(new Error('Normal network timeout')), false);
});
