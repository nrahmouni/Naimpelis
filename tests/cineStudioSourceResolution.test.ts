import { execFileSync } from 'child_process';
import fs from 'fs';
import http from 'http';
import os from 'os';
import path from 'path';
import express from 'express';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ENV } from '../server/config/env.ts';
import { registerCineStudioRoutes } from '../server/routes/cineStudioRoutes.ts';
import {
  analyzeAndCreateCineStudioProject,
  deleteCineStudioProject,
  getCineStudioProject,
} from '../server/services/cineStudioProjectService.ts';
import { FFMPEG_BIN } from '../server/routes/proxies/proxyUtils.ts';
import { isStrictTitleYearMatch } from '../shared/cineStudioSourceResolver.ts';

describe('CineStudio Pro source resolution & server/language switching', () => {
  let server: http.Server;
  let baseUrl = '';
  let prevPort: number;
  let fixtureDir = '';
  let sampleMp4Es = '';
  let sampleMp4Lat = '';
  let sampleMp4En = '';
  const createdProjectIds: string[] = [];
  const recordedExtractQueries: Array<Record<string, string>> = [];

  beforeAll(async () => {
    prevPort = ENV.port;
    fixtureDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cinestudio-source-e2e-'));
    sampleMp4Es = path.join(fixtureDir, 'movie_es.mp4');
    sampleMp4Lat = path.join(fixtureDir, 'movie_lat.mp4');
    sampleMp4En = path.join(fixtureDir, 'movie_en.mp4');

    // Generate lightweight synthetic MP4 clips (> 125s? No, short 15s + fast header; wait:
    // probeRecapStreamCandidateHealth accepts HTTP byte-range >= 512 bytes even for short clips AND ffprobe reads exact 15s duration!)
    execFileSync(
      FFMPEG_BIN,
      [
        '-y',
        '-f',
        'lavfi',
        '-i',
        'testsrc2=size=640x360:rate=24:duration=15',
        '-f',
        'lavfi',
        '-i',
        'sine=frequency=440:duration=15',
        '-c:v',
        'libx264',
        '-preset',
        'ultrafast',
        '-pix_fmt',
        'yuv420p',
        '-c:a',
        'aac',
        '-movflags',
        '+faststart',
        sampleMp4Es,
      ],
      { stdio: 'pipe' }
    );
    fs.copyFileSync(sampleMp4Es, sampleMp4Lat);
    fs.copyFileSync(sampleMp4Es, sampleMp4En);

    const app = express();
    app.use(express.json({ limit: '5mb' }));

    // Serve synthetic streams mimicking Cinema's local provider proxy endpoints
    app.get('/api/providers/vod/:id', (req, res) => {
      const id = String(req.params.id || '');
      const filePath =
        id === 'odyssey-lat.mp4'
          ? sampleMp4Lat
          : id === 'odyssey-en.mp4'
            ? sampleMp4En
            : id === 'odyssey-es.mp4'
              ? sampleMp4Es
              : '';
      if (!filePath || !fs.existsSync(filePath)) {
        res.status(404).json({ error: 'Stream not found' });
        return;
      }
      res.sendFile(filePath);
    });

    // Mock Cinema's exact /api/extract/stream contract
    app.get('/api/extract/stream', (req, res) => {
      const q: Record<string, string> = {};
      for (const [k, v] of Object.entries(req.query)) {
        q[k] = String(v || '');
      }
      recordedExtractQueries.push(q);

      const title = (q.title || '').toLowerCase();
      const year = q.year || '';
      const preferLang = (q.preferLang || 'ES').toUpperCase();

      // Case 1: Unreleased La Odisea (2026) when tmdbId=1368337
      if (title.includes('odisea') && year === '2026' && q.tmdbId === '1368337') {
        res.status(404).json({
          success: false,
          unreleased: true,
          airDate: '17/07/2026',
          error: 'Esta película aún no se ha estrenado (estreno previsto: 17/07/2026).',
        });
        return;
      }

      // Case 2: Movie where ES has no streams, but LAT & EN have healthy streams
      if (title.includes('fallback-movie')) {
        if (preferLang === 'ES') {
          res.status(404).json({
            success: false,
            error: 'Sin enlaces en ES para esta película.',
          });
          return;
        }
        if (preferLang === 'LAT') {
          res.json({
            success: true,
            streamUrl: '/api/providers/vod/odyssey-lat.mp4',
            resolvedLang: 'LAT',
            providerId: 'shark-pro',
            providerName: 'Shark Pro',
            tracks: [
              {
                id: 'tr_lat_1',
                label: 'Shark Pro · LAT · 1080p',
                lang: 'LAT',
                quality: '1080p',
                providerId: 'shark-pro',
                providerName: 'Shark Pro',
                resolvedStreamUrl: '/api/providers/vod/odyssey-lat.mp4',
              },
              {
                id: 'tr_en_1',
                label: 'Belix · EN · 1080p',
                lang: 'EN',
                quality: '1080p',
                providerId: 'belix',
                providerName: 'Belix',
                resolvedStreamUrl: '/api/providers/vod/odyssey-en.mp4',
              },
            ],
          });
          return;
        }
        res.json({
          success: true,
          streamUrl: '/api/providers/vod/odyssey-en.mp4',
          resolvedLang: 'EN',
          providerId: 'belix',
          providerName: 'Belix',
          tracks: [
            {
              id: 'tr_en_1',
              label: 'Belix · EN · 1080p',
              lang: 'EN',
              quality: '1080p',
              providerId: 'belix',
              providerName: 'Belix',
              resolvedStreamUrl: '/api/providers/vod/odyssey-en.mp4',
            },
          ],
        });
        return;
      }

      // Case 3: Switchable multi-language movie
      if (title.includes('switchable-film')) {
        if (preferLang === 'VOSE') {
          res.status(404).json({
            success: false,
            error: 'No hay servidores VOSE disponibles actualmente.',
          });
          return;
        }
        const streamUrl =
          preferLang === 'LAT'
            ? '/api/providers/vod/odyssey-lat.mp4'
            : preferLang === 'EN'
              ? '/api/providers/vod/odyssey-en.mp4'
              : '/api/providers/vod/odyssey-es.mp4';
        res.json({
          success: true,
          streamUrl,
          resolvedLang: preferLang,
          providerId: preferLang === 'LAT' ? 'shark-pro' : 'belix',
          providerName: preferLang === 'LAT' ? 'Shark Pro' : 'Belix',
          tracks: [
            {
              id: `tr_${preferLang.toLowerCase()}`,
              label: `${preferLang === 'LAT' ? 'Shark Pro' : 'Belix'} · ${preferLang} · HD`,
              lang: preferLang,
              quality: 'HD',
              providerId: preferLang === 'LAT' ? 'shark-pro' : 'belix',
              providerName: preferLang === 'LAT' ? 'Shark Pro' : 'Belix',
              resolvedStreamUrl: streamUrl,
            },
          ],
        });
        return;
      }

      res.status(404).json({ success: false, error: 'Título no encontrado' });
    });

    registerCineStudioRoutes(app);

    server = await new Promise<http.Server>((resolve) => {
      const s = app.listen(0, '127.0.0.1', () => resolve(s));
    });
    const addr = server.address();
    if (!addr || typeof addr === 'string') throw new Error('Failed to bind test server');
    ENV.port = addr.port;
    baseUrl = `http://127.0.0.1:${addr.port}`;
  }, 30_000);

  afterAll(async () => {
    ENV.port = prevPort;
    for (const id of createdProjectIds) {
      await deleteCineStudioProject(id).catch(() => {});
    }
    await new Promise<void>((resolve) => server.close(() => resolve()));
    fs.rmSync(fixtureDir, { recursive: true, force: true });
  });

  it('surfaces exact unreleased failure reason for La Odisea (2026) and transmits full Cinema parameters', async () => {
    recordedExtractQueries.length = 0;
    const res = await fetch(`${baseUrl}/api/cinestudio/lightweight-probe`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: 'La Odisea',
        origTitle: 'The Odyssey',
        year: '2026',
        catalogId: 'es-all-movie-1368337',
        preferLang: 'ES',
        movidyUrl: 'https://movidy.example/la-odisea-2026',
      }),
    });
    expect(res.status).toBe(200);
    const json = (await res.json()) as {
      ok: boolean;
      metadata: {
        probedFromVideo: boolean;
        unreleased?: boolean;
        releaseDate?: string;
        failureCode?: string;
        probeNotice?: string;
      };
    };

    expect(json.ok).toBe(true);
    expect(json.metadata.probedFromVideo).toBe(false);
    expect(json.metadata.unreleased).toBe(true);
    expect(json.metadata.releaseDate).toBe('17/07/2026');
    expect(json.metadata.failureCode).toBe('unreleased');
    expect(json.metadata.probeNotice).toContain('17/07/2026');

    // Verify Cinema's exact parameters were transmitted
    expect(recordedExtractQueries.length).toBeGreaterThan(0);
    const firstQuery = recordedExtractQueries[0];
    expect(firstQuery.tmdbId).toBe('1368337');
    expect(firstQuery.origTitle).toBe('The Odyssey');
    expect(firstQuery.year).toBe('2026');
    expect(firstQuery.url).toBe('https://movidy.example/la-odisea-2026');
    expect(firstQuery.movidyUrl).toBe('https://movidy.example/la-odisea-2026');

    // Verify identity guard rejects 1997/2016 lookalikes
    expect(
      isStrictTitleYearMatch({
        candidateTitle: 'La Odisea',
        candidateOriginalTitle: 'The Odyssey',
        candidateReleaseDate: '1997-05-18',
        expectedTitle: 'La Odisea',
        expectedOrigTitle: 'The Odyssey',
        expectedYear: '2026',
      })
    ).toBe(false);
  });

  it('automatically falls back across compatible languages for the same title and probes real duration', async () => {
    const res = await fetch(`${baseUrl}/api/cinestudio/lightweight-probe`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: 'Fallback-Movie Demo',
        origTitle: 'Fallback-Movie Demo',
        year: '2025',
        tmdbId: 888801,
        preferLang: 'ES',
      }),
    });
    expect(res.status).toBe(200);
    const json = (await res.json()) as {
      ok: boolean;
      metadata: {
        probedFromVideo: boolean;
        durationMs?: number;
        fps?: number;
        activeSource?: { label: string; lang: string; providerName?: string; streamUrl: string };
        availableSources?: Array<{ label: string; lang: string }>;
        triedLanguages?: string[];
      };
    };

    expect(json.ok).toBe(true);
    expect(json.metadata.probedFromVideo).toBe(true);
    expect(json.metadata.durationMs).toBeGreaterThan(10_000);
    expect(json.metadata.fps).toBe(24);
    expect(json.metadata.activeSource?.lang).toBe('LAT');
    expect(json.metadata.activeSource?.providerName).toBe('Shark Pro');
    expect(json.metadata.triedLanguages).toEqual(expect.arrayContaining(['ES', 'LAT']));
    expect((json.metadata.availableSources || []).length).toBeGreaterThanOrEqual(2);
  });

  it('switches server & language on an existing project WITHOUT losing JSON or generated TTS narrations', async () => {
    const externalScript = JSON.stringify({
      version: '3.0',
      movie: { title: 'Switchable-Film Test', year: 2025, language: 'ES' },
      parts: [
        {
          partNumber: 1,
          hookTitle: 'Parte 1',
          segments: [
            {
              id: 'p1_s1',
              type: 'narrator',
              start: '00:00:01',
              end: '00:00:05',
              text: 'Esta locución no debe borrarse nunca al cambiar servidor.',
            },
            {
              id: 'p1_s2',
              type: 'clip',
              start: '00:00:06',
              end: '00:00:10',
              dialogue: 'Diálogo original.',
            },
          ],
        },
      ],
    });

    const project = await analyzeAndCreateCineStudioProject(
      {
        title: 'Switchable-Film Test',
        origTitle: 'Switchable-Film Test',
        year: '2025',
        tmdbId: 888802,
        preferLang: 'ES',
        partCount: 1,
        externalScriptJson: externalScript,
        narrationEnabled: true,
        viralAudioMode: 'interleaved_hybrid',
      },
      { internalLocalFilePath: sampleMp4Es }
    );
    createdProjectIds.push(project.id);

    // Simulate pre-generated TTS audio on scene 0 (just like a project with 42 narrations ready)
    const liveProj = await getCineStudioProject(project.id);
    expect(liveProj).toBeTruthy();
    if (!liveProj) return;
    liveProj.scenes[0].narrationAudioFile = '/tmp/tts_p1_s1_preserved.mp3';
    liveProj.scenes[0].narrationAudioUrl = `/api/cinestudio/projects/${project.id}/files/tts_p1_s1_preserved.mp3`;
    liveProj.scenes[0].narrationDurationSec = 3.4;
    liveProj.scenes[0].wordTimestamps = [{ text: 'Esta', startSec: 0, endSec: 0.4 }];
    const jsonBefore = liveProj.originalScriptJson;

    // 1. Switch to LAT via POST /api/cinestudio/projects/:id/source
    const switchRes = await fetch(
      `${baseUrl}/api/cinestudio/projects/${encodeURIComponent(project.id)}/source`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ preferLang: 'LAT' }),
      }
    );
    expect(switchRes.status).toBe(200);
    const switchJson = (await switchRes.json()) as {
      ok: boolean;
      project: {
        preferLang: string;
        activeSourceLang?: string;
        activeSourceProvider?: string;
        originalScriptJson?: string;
        scenes: Array<{
          id: string;
          narrationAudioFile?: string;
          narrationAudioUrl?: string;
          narrationDurationSec?: number;
          wordTimestamps: Array<{ text: string }>;
        }>;
      };
    };

    expect(switchJson.ok).toBe(true);
    expect(switchJson.project.preferLang).toBe('LAT');
    expect(switchJson.project.originalScriptJson).toBe(jsonBefore);
    expect(switchJson.project.scenes[0].narrationAudioFile).toBe('/tmp/tts_p1_s1_preserved.mp3');
    expect(switchJson.project.scenes[0].narrationAudioUrl).toContain('tts_p1_s1_preserved.mp3');
    expect(switchJson.project.scenes[0].narrationDurationSec).toBe(3.4);
    expect(switchJson.project.scenes[0].wordTimestamps).toHaveLength(1);

    // 2. Try switching to an unavailable language with singleLanguageOnly=true -> explicit 422, zero data loss
    const failRes = await fetch(
      `${baseUrl}/api/cinestudio/projects/${encodeURIComponent(project.id)}/source`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ preferLang: 'VOSE', singleLanguageOnly: true }),
      }
    );
    expect(failRes.status).toBe(422);
    const failJson = (await failRes.json()) as { ok: boolean; error: string };
    expect(failJson.ok).toBe(false);
    expect(failJson.error).toMatch(/VOSE/i);

    // Confirm JSON & TTS remained intact after failed switch
    const afterFail = await getCineStudioProject(project.id);
    expect(afterFail?.originalScriptJson).toBe(jsonBefore);
    expect(afterFail?.scenes[0].narrationAudioFile).toBe('/tmp/tts_p1_s1_preserved.mp3');
    expect(afterFail?.preferLang).toBe('LAT');
  }, 25_000);
});
