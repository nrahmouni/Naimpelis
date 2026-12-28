import express from 'express';
import { createReadStream, existsSync } from 'node:fs';
import { join } from 'node:path';
import JSZip from 'jszip';
import { requireLocalAuth, type AuthenticatedRequest } from './authRoutes.ts';
import { isOwnerFullAccessEmail } from '../../src/shared/adminAccess.ts';
import { create, metrics, overrides, present, uuid, type Job } from '../services/cineStudioV4/job.ts';
import {
  archive,
  cancel,
  createJob,
  enqueue,
  folder,
  isV4Enabled,
  list,
  ownerKey,
  persist,
  read,
  shouldRunV4WorkerInProcess,
  startWorker,
} from '../services/cineStudioV4/queue.ts';

export function registerV4(app: express.Application) {
  const router = express.Router();
  router.use(requireLocalAuth, (req: AuthenticatedRequest, res, next) => {
    const email = req.authUser?.email?.trim().toLowerCase();
    res.setHeader('Cache-Control', 'private, no-store');
    const allowed = isV4Enabled() && Boolean(email) && isOwnerFullAccessEmail(email);
    if (req.path === '/config' && req.method === 'GET') {
      res.json({ enabled: allowed });
      return;
    }
    if (!allowed || !email) {
      res.status(403).json({ error: 'CineStudio V4 no disponible' });
      return;
    }
    res.locals.owner = ownerKey(email);
    next();
  });
  app.use('/api/cinestudio/v4', router);
  if (isV4Enabled() && shouldRunV4WorkerInProcess()) {
    startWorker();
  }
  router.get('/projects', (_req, res) => {
    res.json({
      projects: list()
        .filter((j) => j.owner === res.locals.owner)
        .slice(0, 30)
        .map(present),
    });
  });
  router.post('/projects', (req, res) => {
    const parsed = create.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Configuración no válida: ' + parsed.error.issues[0]?.path.join('.') });
      return;
    }
    const { id, ...input } = parsed.data;
    const existing = read(id);
    if (existing && existing.owner !== res.locals.owner) {
      res.status(409).json({ error: 'Identificador ocupado' });
      return;
    }
    res.status(existing ? 200 : 201).json(present(existing ?? createJob(input, res.locals.owner, id)));
  });
  router.use('/projects/:id', (req, res, next) => {
    const job = read(req.params.id);
    if (!job || job.owner !== res.locals.owner) {
      res.status(404).json({ error: 'Proyecto no encontrado' });
      return;
    }
    res.locals.job = job;
    next();
  });
  const project = '/projects/:id';
  const item = project + '/items/:itemId';
  router.get([project + '/status', project + '/results'], (_, res) => {
    res.json(present(res.locals.job));
  });
  router.get(project + '/script', (req, res) => {
    const job: Job = res.locals.job;
    const file = join(folder(job.id), 'script.md');
    if (!existsSync(file)) {
      res.sendStatus(404);
      return;
    }
    res.type('text/markdown; charset=utf-8');
    if (req.query.download === '1') {
      res.download(file, `CineStudio-${job.id}-script.md`);
      return;
    }
    res.sendFile(file);
  });
  router.get(project + '/script.json', (req, res) => {
    const job: Job = res.locals.job;
    const file = join(folder(job.id), 'script.json');
    if (!existsSync(file)) {
      res.sendStatus(404);
      return;
    }
    res.type('application/json; charset=utf-8');
    if (req.query.download === '1') {
      res.download(file, `CineStudio-${job.id}-script.json`);
      return;
    }
    res.sendFile(file);
  });
  router.get(project + '/matches', (req, res) => {
    const job: Job = res.locals.job;
    const file = join(folder(job.id), 'matches.json');
    if (!existsSync(file)) {
      res.sendStatus(404);
      return;
    }
    res.type('application/json; charset=utf-8');
    if (req.query.download === '1') {
      res.download(file, `CineStudio-${job.id}-matches.json`);
      return;
    }
    res.sendFile(file);
  });
  router.post([project + '/generate', project + '/cancel', item + '/regenerate', item + '/metrics'], (req, res) => {
    const job: Job = res.locals.job;
    const action = req.path.split('/').pop();
    if (action === 'cancel') cancel(job);
    else if (!['running', 'queued'].includes(job.status)) {
      const entry = job.items.find((i) => i.id === req.params.itemId);
      if (action === 'generate') {
        if (job.status !== 'completed') {
          job.only = undefined;
          job.override = undefined;
          enqueue(job);
        }
      } else if (!entry) {
        res.status(404).json({ error: 'Elemento desconocido' });
        return;
      } else if (action === 'metrics') {
        const result = metrics.safeParse(req.body);
        if (!entry.file || !result.success) {
          res.status(400).json({ error: 'Métricas no válidas' });
          return;
        }
        entry.metrics = result.data;
        persist(job);
        archive(job);
      } else {
        const result = overrides.safeParse(req.body ?? {});
        if (!result.success) {
          res.status(400).json({ error: 'Ajustes no válidos' });
          return;
        }
        job.only = entry.id;
        job.override = result.data;
        enqueue(job);
      }
    }
    res.json(present(job));
  });
  router.get(item + '/:asset', (req, res) => {
    const job: Job = res.locals.job;
    const entry = job.items.find((i) => i.id === req.params.itemId);
    if (!entry) {
      res.sendStatus(404);
      return;
    }
    if (req.params.asset === 'quality') {
      res.json({ report: entry.report, error: entry.error, score: entry.score });
      return;
    }
    const ext = req.params.asset === 'video' ? '.mp4' : req.params.asset === 'cover' ? '.png' : null;
    if (!ext || !entry.report?.ok || !uuid.safeParse(entry.file).success) {
      res.sendStatus(404);
      return;
    }
    const file = join(folder(job.id), entry.file + ext);
    if (req.query.download === '1') res.download(file, entry.id + ext);
    else res.sendFile(file);
  });
  router.get(project + '/zip', (_, res) => {
    const job: Job = res.locals.job;
    const zip = new JSZip();
    const files = job.items.filter((i) => i.report?.ok && uuid.safeParse(i.file).success);
    if (!files.length) {
      res.sendStatus(404);
      return;
    }
    const dir = folder(job.id);
    const streams = files.flatMap((i) =>
      ['.mp4', '.png'].map((ext) => {
        const stream = createReadStream(join(dir, i.file + ext));
        zip.file(i.id + ext, stream);
        return stream;
      }),
    );
    for (const auditFile of ['script.md', 'script.json', 'matches.json']) {
      const fullPath = join(dir, auditFile);
      if (existsSync(fullPath)) {
        const stream = createReadStream(fullPath);
        zip.file(auditFile, stream);
        streams.push(stream);
      }
    }
    zip.file('copy.txt', files.map((i) => i.title + '\n' + i.copy).join('\n\n'));
    res.attachment('CineStudio-' + job.id + '.zip');
    const download = zip.generateNodeStream({ streamFiles: true, compression: 'STORE' });
    res.on('close', () => {
      download.unpipe(res);
      streams.forEach((s) => s.destroy());
    });
    download.on('error', () => res.destroy()).pipe(res);
  });
}
