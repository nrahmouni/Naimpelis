import express from 'express';
import fs from 'fs';
import {
  armGoalVaultForMatch,
  captureManualGoalNow,
  deleteGoalVaultClip,
  disarmGoalVaultForMatch,
  getGoalVaultClipFilePath,
  getGoalVaultLibrary,
  getGoalVaultMatchStatus,
  getGoalVaultPosterFilePath,
  isValidGoalVaultClipId,
  listGoalVaultClips,
} from '../services/matchGoalVaultService.ts';
import { buildCanonicalWatchMatchKey } from '../services/liveGoalStreamService.ts';

function enrichClipRecord(c: Awaited<ReturnType<typeof listGoalVaultClips>>[number]) {
  return {
    ...c,
    videoUrl: `/api/goal-vault/clips/${encodeURIComponent(c.id)}/video.mp4`,
    posterUrl: c.posterFileName
      ? `/api/goal-vault/clips/${encodeURIComponent(c.id)}/poster.jpg`
      : null,
  };
}

export function registerGoalVaultRoutes(app: express.Application): void {
  // Arm or heartbeat background ring-buffer capture for any selected live match
  app.post('/api/goal-vault/arm', express.json({ limit: '16kb' }), async (req, res) => {
    try {
      const body = req.body || {};
      const status = await armGoalVaultForMatch({
        matchKey: typeof body.matchKey === 'string' ? body.matchKey : undefined,
        eventId: typeof body.eventId === 'string' ? body.eventId : undefined,
        fotmobMatchId: typeof body.fotmobMatchId === 'string' ? body.fotmobMatchId : undefined,
        leagueSlug: typeof body.leagueSlug === 'string' ? body.leagueSlug : undefined,
        dateKey: typeof body.dateKey === 'string' ? body.dateKey : undefined,
        homeTeam: String(body.homeTeam || ''),
        awayTeam: String(body.awayTeam || ''),
        streamUrl: String(body.streamUrl || ''),
        referer: typeof body.referer === 'string' ? body.referer : undefined,
      });
      res.setHeader('Cache-Control', 'no-store');
      res.json({ ok: true, status });
    } catch (err) {
      res.status(400).json({
        ok: false,
        error: (err as Error)?.message || 'No se pudo activar la captura de goles',
      });
    }
  });

  app.post('/api/goal-vault/disarm', express.json({ limit: '8kb' }), (req, res) => {
    const matchKey = String(req.body?.matchKey || '').trim();
    if (!matchKey) {
      res.status(400).json({ ok: false, error: 'matchKey requerido' });
      return;
    }
    const stopped = disarmGoalVaultForMatch(matchKey);
    res.setHeader('Cache-Control', 'no-store');
    res.json({ ok: true, stopped });
  });

  app.post('/api/goal-vault/capture-now', express.json({ limit: '16kb' }), async (req, res) => {
    try {
      const body = req.body || {};
      const matchKey = String(body.matchKey || '').trim();
      if (!matchKey) {
        res.status(400).json({ ok: false, error: 'matchKey requerido' });
        return;
      }
      const clip = await captureManualGoalNow(matchKey, {
        label: typeof body.label === 'string' ? body.label : undefined,
        homeScore: typeof body.homeScore === 'number' ? body.homeScore : undefined,
        awayScore: typeof body.awayScore === 'number' ? body.awayScore : undefined,
        minuteLabel: typeof body.minuteLabel === 'string' ? body.minuteLabel : undefined,
      });
      if (!clip) {
        res.status(409).json({
          ok: false,
          error: 'Todavía se está llenando el búfer de vídeo (espera ~10 segundos).',
        });
        return;
      }
      res.setHeader('Cache-Control', 'no-store');
      res.json({ ok: true, clip: enrichClipRecord(clip) });
    } catch (err) {
      res.status(400).json({
        ok: false,
        error: (err as Error)?.message || 'No se pudo capturar el clip',
      });
    }
  });

  app.get('/api/goal-vault/match', async (req, res) => {
    const rawKey = String(req.query.matchKey || '').trim();
    const homeTeam = String(req.query.homeTeam || '').trim();
    const awayTeam = String(req.query.awayTeam || '').trim();
    const eventId = String(req.query.eventId || '').trim();
    const fotmobMatchId = String(req.query.fotmobMatchId || '').trim();

    const matchKey =
      rawKey ||
      buildCanonicalWatchMatchKey({
        fotmobMatchId: fotmobMatchId || undefined,
        eventId: eventId || undefined,
        homeTeam: homeTeam || undefined,
        awayTeam: awayTeam || undefined,
      });

    const status = getGoalVaultMatchStatus(matchKey, {
      homeTeam: homeTeam || undefined,
      awayTeam: awayTeam || undefined,
    });
    const clips = await listGoalVaultClips({
      matchKey,
      homeTeam: homeTeam || undefined,
      awayTeam: awayTeam || undefined,
    });

    res.setHeader('Cache-Control', 'no-store');
    res.json({
      ok: true,
      matchKey,
      status,
      clips: clips.map(enrichClipRecord),
    });
  });

  app.get('/api/goal-vault/library', async (req, res) => {
    const rawClub = String(req.query.club || 'all').trim().toLowerCase();
    const club: 'all' | 'barca' | 'madrid' =
      rawClub === 'barca' || rawClub === 'madrid' ? rawClub : 'all';
    const lib = await getGoalVaultLibrary({ club });
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      ok: true,
      retentionHours: lib.retentionHours,
      autoTeams: lib.autoTeams,
      activeWatchers: lib.activeWatchers,
      totalClips: lib.totalClips,
      matches: lib.matches.map((m) => ({
        ...m,
        clips: m.clips.map(enrichClipRecord),
      })),
    });
  });

  // HTTP Range streaming for instant seek in inline replay player
  app.get('/api/goal-vault/clips/:clipId/video.mp4', async (req, res) => {
    const clipId = String(req.params.clipId || '');
    if (!isValidGoalVaultClipId(clipId)) {
      res.status(400).json({ ok: false, error: 'clipId inválido' });
      return;
    }
    const filePath = await getGoalVaultClipFilePath(clipId);
    if (!filePath) {
      res.status(404).json({ ok: false, error: 'Clip no encontrado' });
      return;
    }

    const stat = fs.statSync(filePath);
    const fileSize = stat.size;
    const range = req.headers.range;
    res.setHeader('Accept-Ranges', 'bytes');
    res.setHeader('Cache-Control', 'public, max-age=3600');
    res.setHeader('Content-Type', 'video/mp4');

    if (range) {
      const match = /^bytes=(\d+)-(\d*)$/.exec(range);
      if (!match) {
        res.status(416).setHeader('Content-Range', `bytes */${fileSize}`).end();
        return;
      }
      const start = Number.parseInt(match[1], 10);
      const end = match[2] ? Math.min(fileSize - 1, Number.parseInt(match[2], 10)) : fileSize - 1;
      if (start >= fileSize || start > end) {
        res.status(416).setHeader('Content-Range', `bytes */${fileSize}`).end();
        return;
      }
      res.status(206);
      res.setHeader('Content-Range', `bytes ${start}-${end}/${fileSize}`);
      res.setHeader('Content-Length', String(end - start + 1));
      fs.createReadStream(filePath, { start, end }).pipe(res);
      return;
    }

    res.setHeader('Content-Length', String(fileSize));
    fs.createReadStream(filePath).pipe(res);
  });

  app.get('/api/goal-vault/clips/:clipId/poster.jpg', async (req, res) => {
    const clipId = String(req.params.clipId || '');
    if (!isValidGoalVaultClipId(clipId)) {
      res.status(400).end();
      return;
    }
    const filePath = await getGoalVaultPosterFilePath(clipId);
    if (!filePath) {
      res.status(404).end();
      return;
    }
    res.setHeader('Cache-Control', 'public, max-age=3600');
    res.setHeader('Content-Type', 'image/jpeg');
    fs.createReadStream(filePath).pipe(res);
  });

  app.delete('/api/goal-vault/clips/:clipId', async (req, res) => {
    const clipId = String(req.params.clipId || '');
    if (!isValidGoalVaultClipId(clipId)) {
      res.status(400).json({ ok: false, error: 'clipId inválido' });
      return;
    }
    const deleted = await deleteGoalVaultClip(clipId);
    res.json({ ok: deleted });
  });
}
