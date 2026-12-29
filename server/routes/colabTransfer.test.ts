import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import express from 'express';

test('only a scoped, unused Colab code can deliver a valid subtitle track', async () => {
  process.env.JWT_SECRET = randomUUID();
  const { registerColabTransfer } = await import('./colabTransfer.ts');
  const { signLocalJwt } = await import('../services/localAuthService.ts');
  const { OWNER_EXCLUSIVE_EMAILS: owners } = await import('../../src/shared/adminAccess.ts');
  const app = express();
  app.use(express.json());
  registerColabTransfer(app);
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  try {
    const addr = server.address();
    assert.ok(addr && typeof addr !== 'string');
    const jwt = (email: string) => signLocalJwt({ uid: 'test', email, displayName: 'test', role: 'admin' });
    const call = (body: object, token = jwt(owners[0]), path = 'transfer') =>
      fetch('http://127.0.0.1:' + addr.port + '/api/cinestudio/colab/' + path, {
        method: 'POST',
        headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
    const request = { movie: '4:m', action: 'create' };
    assert.equal((await call(request, '')).status, 401);
    assert.equal((await call(request, jwt('test@example.com'))).status, 403);
    const { id, code } = await (await call(request)).json();
    const check = { ...request, id, action: 'check' };
    assert.equal((await call(check, jwt(owners[1]))).status, 404);
    assert.equal((await call({ ...check, movie: 'other' })).status, 404);
    assert.deepEqual(await (await call(check)).json(), { srt: null });
    const srt = '1\n00:02:15,000 --> 00:02:20,600\nHola mundo\n';
    assert.equal((await call({ srt: 'malformed' }, code, 'return')).status, 422);
    assert.equal((await call({ srt, cutsMs: [-1] }, code, 'return')).status, 422);
    const cutsMs = [135500, 137000];
    const send = () => call({ srt, cutsMs }, code, 'return');
    assert.deepEqual((await Promise.all([send(), send()])).map((r) => r.status).sort(), [204, 410]);
    assert.deepEqual(await (await call(check)).json(), { srt, cutsMs });
    assert.equal((await call({ ...check, action: 'cancel' })).status, 200);
    assert.equal((await call(check)).status, 404);
    const other = await (await call(request)).json();
    assert.equal((await call({ ...check, id: other.id, action: 'cancel' })).status, 200);
    assert.equal((await call({ srt }, other.code, 'return')).status, 410);
  } finally {
    server.close();
  }
});
