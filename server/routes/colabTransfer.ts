import { createHash, randomBytes } from 'node:crypto';
import type { Application } from 'express';
import { isOwnerFullAccessEmail } from '../../src/shared/adminAccess.ts';
import { requireLocalAuth, type AuthenticatedRequest } from './authRoutes.ts';
import { redisGetJson, exchangeExpiringJson } from '../db/redisClient.ts';
import { asyncHandler, createSlidingWindowRateLimiter } from '../middleware/errorHandler.ts';

type Transfer = { owner: string; movie: string; cutsMs?: number[]; srt?: string };
const hash = (value: string) => createHash('sha256').update(value).digest('hex');
const key = (id: string) => 'colab:subtitles:' + id;
const time = (s: string) =>
  Number(s.slice(0, 2)) * 3600000 +
  Number(s.slice(3, 5)) * 60000 +
  Number(s.slice(6, 8)) * 1000 +
  Number(s.slice(9));
function validSrt(s: unknown): s is string {
  if (typeof s !== 'string' || Buffer.byteLength(s) > 512 * 1024) return false;
  const cues = s.trim().split('\n\n');
  let end = -1;
  return (
    cues.length <= 5000 &&
    cues.every((cue, i) => {
      const [n, t, line, ...rest] = cue.split('\n');
      if (
        n !== String(i + 1) ||
        rest.length ||
        !line?.trim() ||
        line.length > 2048 ||
        /[\x00-\x1f]/.test(line)
      )
        return false;
      const m = /^(\d\d:[0-5]\d:[0-5]\d,\d{3}) --> (\d\d:[0-5]\d:[0-5]\d,\d{3})$/.exec(t);
      if (!m || time(m[1]) < end || time(m[2]) <= time(m[1])) return false;
      end = time(m[2]);
      return true;
    })
  );
}
export function registerColabTransfer(app: Application) {
  const path = '/api/cinestudio/colab';
  const limit = createSlidingWindowRateLimiter({
    keyPrefix: 'colab-return',
    maxRequests: 30,
    windowMs: 60000,
  });
  app.post(
    path + '/return',
    limit,
    asyncHandler(async (req, res) => {
      res.setHeader('Cache-Control', 'no-store');
      const token = /^Bearer ([a-f0-9]{32})$/.exec(req.get('Authorization') || '')?.[1];
      if (!token) {
        res.sendStatus(401);
        return;
      }
      const k = key(hash(token));
      const job = await redisGetJson<Transfer>(k);
      if (!job || job.srt) {
        res.sendStatus(410);
        return;
      }
      const srt = req.body?.srt;
      const cutsMs = req.body?.cutsMs;
      if (
        cutsMs !== undefined &&
        (!Array.isArray(cutsMs) ||
          cutsMs.length > 2048 ||
          cutsMs.some((ms) => !Number.isInteger(ms) || ms < 0 || ms > 90000000))
      ) {
        res.sendStatus(422);
        return;
      }
      if (!validSrt(srt)) {
        res.sendStatus(422);
        return;
      }
      res.sendStatus((await exchangeExpiringJson(k, job, { ...job, srt, cutsMs }, 600)) ? 204 : 410);
    }),
  );
  app.post(
    path + '/transfer',
    requireLocalAuth,
    limit,
    asyncHandler(async (req: AuthenticatedRequest, res) => {
      res.setHeader('Cache-Control', 'private, no-store');
      const email = req.authUser?.email?.trim().toLowerCase();
      if (!email || !isOwnerFullAccessEmail(email)) {
        res.sendStatus(403);
        return;
      }
      const owner = hash(email);
      const { action, id, movie } = req.body ?? {};
      if (typeof movie !== 'string' || !movie || movie.length > 256) {
        res.sendStatus(400);
        return;
      }
      if (action === 'create') {
        const code = randomBytes(16).toString('hex');
        const transfer = hash(code);
        if (!(await exchangeExpiringJson(key(transfer), null, { owner, movie }, 300))) {
          res.sendStatus(503);
          return;
        }
        res.json({ id: transfer, code });
        return;
      }
      if (typeof id !== 'string' || !/^[a-f0-9]{64}$/.test(id) || !['check', 'cancel'].includes(action)) {
        res.sendStatus(400);
        return;
      }
      const k = key(id);
      const job = await redisGetJson<Transfer>(k);
      if (!job || job.owner !== owner || job.movie !== movie) {
        res.sendStatus(404);
        return;
      }
      if (action === 'cancel') {
        if (!(await exchangeExpiringJson(k, job, null, 1))) {
          res.sendStatus(409);
          return;
        }
        res.json({ cancelled: true });
        return;
      }
      res.json({ srt: job.srt ?? null, cutsMs: job.cutsMs });
    }),
  );
}
