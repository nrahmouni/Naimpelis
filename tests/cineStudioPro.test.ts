import crypto from 'crypto';
import { execFile } from 'child_process';
import fs from 'fs';
import http from 'http';
import os from 'os';
import path from 'path';
import express from 'express';
import JSZip from 'jszip';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { CineStudioProject } from '../shared/cineStudioTypes';
import { FFPROBE_BIN } from '../server/services/clipFfmpegRenderer';
import {
  analyzeMovieWithGeminiVisionAndScript,
  buildAssSubtitleDocument,
  buildSrtDocument,
  chunkWordsForDynamicCaptions,
  concatNormalizedClipsWithMusicAndChapters,
  detectSceneBoundariesAndSampleFrames,
  generateAdaptiveMusicBed,
  generateThumbnailFromMp4,
  inspectMediaSourceWithFfprobe,
  parseSrtOrVttText,
  renderCineStudioSceneClip,
  renderIntroCardMp4,
  sanitizeFetchedMediaSegment,
  verifyRenderedMp4Integrity,
} from '../server/services/cineStudioEngine';
import {
  getSanitizedGeminiApiKey,
  isGeminiAuthOrKeyError,
  isGeminiKeyCircuitOpen,
  markGeminiKeyUnavailableIfAuthError,
  resetGeminiKeyCircuitForTests,
} from '../server/services/geminiKeyState';
import {
  analyzeAndCreateCineStudioProject,
  deleteCineStudioProject,
  generateScenePreviewClip,
  getCineStudioProjectDir,
  isAllowedCineStudioFileKey,
  isValidCineStudioProjectId,
  patchCineStudioProject,
  resolveSafeProjectFilePath,
  resolveWorkingSourceCandidate,
  runCineStudioCopilot,
} from '../server/services/cineStudioProjectService';
import { registerCineStudioRoutes } from '../server/routes/cineStudioRoutes';

const FFMPEG_BIN = FFPROBE_BIN.replace(/ffprobe$/, 'ffmpeg');

function execPromise(bin: string, args: string[], timeoutMs = 45_000): Promise<{ stdout: string; stderr: string }> {
  return new Promise((resolve, reject) => {
    execFile(bin, args, { timeout: timeoutMs }, (err, stdout, stderr) => {
      if (err) {
        reject(new Error(`${bin} failed: ${err.message}\n${String(stderr || '')}`));
        return;
      }
      resolve({ stdout: String(stdout || ''), stderr: String(stderr || '') });
    });
  });
}

describe('Riffan CineStudio Pro NLE · Full Use Cases & E2E Suite', () => {
  let tmpRoot = '';
  let movieFixturePath = '';
  let silentFixturePath = '';
  let narAudioFixturePath = '';
  let server: http.Server | null = null;
  let baseUrl = '';
  const createdProjectIds: string[] = [];

  beforeAll(async () => {
    tmpRoot = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'cinestudio-e2e-'));
    movieFixturePath = path.join(tmpRoot, 'movie_fixture.mp4');
    silentFixturePath = path.join(tmpRoot, 'silent_fixture.mp4');
    narAudioFixturePath = path.join(tmpRoot, 'nar_voice.wav');

    // 1. Multi-scene synthetic movie (28s, 640x360, H.264 + AAC stereo with dynamic audio bursts)
    await execPromise(FFMPEG_BIN, [
      '-y',
      '-f',
      'lavfi',
      '-i',
      'testsrc2=size=640x360:rate=25:duration=14',
      '-f',
      'lavfi',
      '-i',
      'smptebars=size=640x360:rate=25:duration=14',
      '-f',
      'lavfi',
      '-i',
      'aevalsrc=0.45*sin(2*PI*330*t)*(0.5+0.5*sin(2*PI*0.7*t)):s=44100:d=28',
      '-filter_complex',
      '[0:v][1:v]concat=n=2:v=1:a=0[vout];[2:a]aformat=channel_layouts=stereo[aout]',
      '-map',
      '[vout]',
      '-map',
      '[aout]',
      '-c:v',
      'libx264',
      '-preset',
      'ultrafast',
      '-crf',
      '26',
      '-pix_fmt',
      'yuv420p',
      '-c:a',
      'aac',
      '-b:a',
      '96k',
      '-movflags',
      '+faststart',
      movieFixturePath,
    ]);

    // 2. Silent no-audio source (10s) to verify anullsrc safety
    await execPromise(FFMPEG_BIN, [
      '-y',
      '-f',
      'lavfi',
      '-i',
      'testsrc2=size=640x360:rate=25:duration=10',
      '-c:v',
      'libx264',
      '-preset',
      'ultrafast',
      '-pix_fmt',
      'yuv420p',
      silentFixturePath,
    ]);

    // 3. Synthetic voiceover audio fixture (3.5s WAV) for sidechain ducking render verification
    await execPromise(FFMPEG_BIN, [
      '-y',
      '-f',
      'lavfi',
      '-i',
      'aevalsrc=0.5*sin(2*PI*240*t):s=44100:d=3.5',
      '-ac',
      '1',
      narAudioFixturePath,
    ]);

    // 4. Ephemeral Express server mounting real CineStudio routes
    const app = express();
    app.use(express.json({ limit: '2mb' }));
    registerCineStudioRoutes(app);

    await new Promise<void>((resolve) => {
      server = app.listen(0, '127.0.0.1', () => {
        const addr = server?.address();
        if (addr && typeof addr === 'object') {
          baseUrl = `http://127.0.0.1:${addr.port}`;
        }
        resolve();
      });
    });
  }, 60_000);

  afterAll(async () => {
    if (server) {
      await new Promise<void>((resolve) => server?.close(() => resolve()));
    }
    for (const id of createdProjectIds) {
      await deleteCineStudioProject(id).catch(() => {});
    }
    if (tmpRoot) {
      await fs.promises.rm(tmpRoot, { recursive: true, force: true }).catch(() => {});
    }
  });

  it('inspects media streams via FFprobe and parses SRT & WEBVTT subtitle cues cleanly', async () => {
    const info = await inspectMediaSourceWithFfprobe(movieFixturePath, [], true);
    expect(info).not.toBeNull();
    expect(info!.width).toBe(640);
    expect(info!.height).toBe(360);
    expect(info!.videoCodec).toBe('h264');
    expect(info!.durationSec).toBeGreaterThan(25);
    expect(info!.audioStreams.length).toBeGreaterThanOrEqual(1);

    const srtCues = parseSrtOrVttText(`
1
00:00:01,200 --> 00:00:04,500
<i>No habrá piedad</i> en el desierto.

2
00:01:02,000 --> 00:01:05,800
{\\an8}El plan comienza ahora.
`);
    expect(srtCues).toHaveLength(2);
    expect(srtCues[0].startSec).toBeCloseTo(1.2, 2);
    expect(srtCues[0].text).toBe('No habrá piedad en el desierto.');
    expect(srtCues[1].startSec).toBeCloseTo(62, 1);
    expect(srtCues[1].text).toBe('El plan comienza ahora.');

    const vttCues = parseSrtOrVttText(`WEBVTT

00:05.000 --> 00:08.500 align:middle
Línea uno de prueba.
`);
    expect(vttCues).toHaveLength(1);
    expect(vttCues[0].startSec).toBe(5);
    expect(vttCues[0].endSec).toBe(8.5);
  });

  it('builds word-level ASS subtitles across all presets and valid SRT documents', () => {
    const cues = chunkWordsForDynamicCaptions(
      [
        { text: 'Todo', startSec: 0.1, endSec: 0.4 },
        { text: 'cambia', startSec: 0.45, endSec: 0.9 },
        { text: 'en', startSec: 0.95, endSec: 1.1 },
        { text: 'un', startSec: 1.15, endSec: 1.3 },
        { text: 'segundo', startSec: 1.35, endSec: 1.9 },
      ],
      1.0,
      4
    );
    expect(cues).toHaveLength(2);
    expect(cues[0].text).toBe('Todo cambia en un');
    expect(cues[0].startSec).toBeCloseTo(1.1, 2);

    const assKaraoke = buildAssSubtitleDocument({
      cues,
      preset: 'viral_karaoke',
      width: 720,
      height: 1280,
    });
    expect(assKaraoke).toContain('[V4+ Styles]');
    expect(assKaraoke).toContain('{\\kf');
    expect(assKaraoke).toContain('PlayResX: 720');

    for (const preset of ['neon_pop', 'cinema_minimal', 'bold_yellow'] as const) {
      const doc = buildAssSubtitleDocument({ cues, preset, width: 1280, height: 720 });
      expect(doc).toContain('Dialogue: 0,');
    }
    expect(buildAssSubtitleDocument({ cues, preset: 'none', width: 1280, height: 720 })).toBe('');

    const srt = buildSrtDocument(cues);
    expect(srt).toContain('1\n00:00:01,100 --> 00:00:02,300\nTodo cambia en un');
  });

  it('samples scenes with FFmpeg scene-cut + audio peaks and renders 16:9, 9:16 smart_pan/blur, 1:1, silent audio, music bed & chapters', async () => {
    const renderWork = path.join(tmpRoot, 'engine_render');
    await fs.promises.mkdir(renderWork, { recursive: true });

    const sampled = await detectSceneBoundariesAndSampleFrames({
      cand: {
        streamUrl: movieFixturePath,
        headersArgs: [],
        resolvedLang: 'ES',
      },
      hlsTimeline: null,
      sourceDurationSec: 28,
      spoilerFree: true,
      partCount: 2,
      workDir: renderWork,
      maxSamples: 4,
    });
    expect(sampled.candidates.length).toBeGreaterThanOrEqual(2);
    expect(sampled.candidates.every((c) => c.startSec <= Math.round(28 * 0.68) + 12)).toBe(true);
    expect(sampled.candidates.some((c) => Boolean(c.thumbnailDataUrl?.startsWith('data:image/jpeg;base64,')))).toBe(true);

    const baseProject: CineStudioProject = {
      id: 'csp_test_unit',
      title: 'Dune Test',
      preferLang: 'ES',
      partCount: 2,
      targetDurationMin: 2,
      aspectRatio: '16:9',
      resolution: '576p',
      narrativeStyle: 'epic',
      spoilerFree: true,
      colorGrade: 'teal_orange',
      subtitlePreset: 'viral_karaoke',
      reframeMode: 'smart_pan',
      introCardEnabled: true,
      watermarkEnabled: true,
      watermarkText: 'RIFFAN TEST',
      musicMood: 'epic_orchestral',
      musicVolume: 0.24,
      duckingEnabled: true,
      narrationEnabled: true,
      voiceProvider: 'auto',
      voiceId: 'es-ES-AlvaroNeural',
      voiceRate: 1.0,
      exportDualVertical: true,
      status: 'ready',
      progressPct: 100,
      statusMessage: 'Ready',
      candidatePool: [],
      scenes: [],
      outputs: { parts: [] },
      createdAt: Date.now(),
      updatedAt: Date.now(),
    };

    const sceneA = {
      id: 'sc_a',
      partIndex: 0,
      actTitle: 'Planteamiento',
      sourceStartSec: 1,
      sourceDurationSec: 4,
      trimInSec: 0,
      trimOutSec: 0,
      speed: 1,
      transition: 'crossfade' as const,
      narrationText: 'Un inicio intenso en Arrakis.',
      subtitleText: 'Un inicio intenso en Arrakis.',
      narrationAudioFile: narAudioFixturePath,
      narrationDurationSec: 3.5,
      wordTimestamps: [
        { text: 'Un', startSec: 0.1, endSec: 0.5 },
        { text: 'inicio', startSec: 0.6, endSec: 1.3 },
        { text: 'intenso.', startSec: 1.4, endSec: 2.5 },
      ],
      keepOriginalDialogue: false,
      originalVolume: 0.3,
      focalPanRatio: 0.42,
      audioPeakScore: 0.8,
      sceneSummary: 'Apertura',
    };

    // Render Intro Card
    const introPath = path.join(renderWork, 'intro.mp4');
    const okIntro = await renderIntroCardMp4({
      title: 'Dune Test',
      year: '2024',
      targetDurationMin: 2,
      aspectRatio: '16:9',
      resolution: '576p',
      outputPath: introPath,
    });
    expect(okIntro).toBe(true);

    // Render 16:9 scene with narration + sidechain ducking + ASS karaoke + teal_orange LUT
    const clip169Path = path.join(renderWork, 'clip_169.mp4');
    const r169 = await renderCineStudioSceneClip({
      sourceUrl: movieFixturePath,
      headersArgs: [],
      hlsTimeline: null,
      scene: sceneA,
      project: baseProject,
      workDir: renderWork,
      outputPath: clip169Path,
    });
    expect(r169.ok).toBe(true);
    expect(r169.spec?.width).toBe(1024);
    expect(r169.spec?.height).toBe(576);
    expect(r169.spec?.hasAudio).toBe(true);

    // Render 9:16 smart_pan
    const clip916Smart = path.join(renderWork, 'clip_916_smart.mp4');
    const r916 = await renderCineStudioSceneClip({
      sourceUrl: movieFixturePath,
      headersArgs: [],
      hlsTimeline: null,
      scene: sceneA,
      project: { ...baseProject, aspectRatio: '9:16', colorGrade: 'dark_thriller', subtitlePreset: 'neon_pop' },
      workDir: renderWork,
      outputPath: clip916Smart,
    });
    expect(r916.ok).toBe(true);
    expect(r916.spec?.width).toBe(576);
    expect(r916.spec?.height).toBe(1024);

    // Render 9:16 letterbox_blur
    const clip916Blur = path.join(renderWork, 'clip_916_blur.mp4');
    const rBlur = await renderCineStudioSceneClip({
      sourceUrl: movieFixturePath,
      headersArgs: [],
      hlsTimeline: null,
      scene: { ...sceneA, keepOriginalDialogue: true },
      project: { ...baseProject, aspectRatio: '9:16', reframeMode: 'letterbox_blur', colorGrade: 'vibrant_hdr' },
      workDir: renderWork,
      outputPath: clip916Blur,
    });
    expect(rBlur.ok).toBe(true);
    expect(rBlur.spec?.width).toBe(576);
    expect(rBlur.spec?.height).toBe(1024);

    // Render 1:1 square
    const clip11 = path.join(renderWork, 'clip_11.mp4');
    const r11 = await renderCineStudioSceneClip({
      sourceUrl: movieFixturePath,
      headersArgs: [],
      hlsTimeline: null,
      scene: { ...sceneA, keepOriginalDialogue: true },
      project: { ...baseProject, aspectRatio: '1:1', colorGrade: 'retro_vhs', subtitlePreset: 'cinema_minimal' },
      workDir: renderWork,
      outputPath: clip11,
    });
    expect(r11.ok).toBe(true);
    expect(r11.spec?.width).toBe(576);
    expect(r11.spec?.height).toBe(576);

    // Render silent no-audio fixture -> anullsrc fallback guarantees valid audio stream
    const clipSilent = path.join(renderWork, 'clip_silent.mp4');
    const rSilent = await renderCineStudioSceneClip({
      sourceUrl: silentFixturePath,
      headersArgs: [],
      hlsTimeline: null,
      scene: { ...sceneA, narrationAudioFile: undefined, narrationDurationSec: undefined, keepOriginalDialogue: true },
      project: { ...baseProject, narrationEnabled: false },
      workDir: renderWork,
      outputPath: clipSilent,
    });
    expect(rSilent.ok).toBe(true);
    expect(rSilent.spec?.hasAudio).toBe(true);

    // Adaptive music bed + Concat + Chapters + Integrity gate + Thumbnail
    const musicPath = path.join(renderWork, 'music.m4a');
    expect(await generateAdaptiveMusicBed({ mood: 'epic_orchestral', durationSec: 8, outputPath: musicPath })).toBe(true);

    const masterOut = path.join(renderWork, 'final_master.mp4');
    await concatNormalizedClipsWithMusicAndChapters({
      clipPaths: [introPath, clip169Path],
      outputPath: masterOut,
      workDir: renderWork,
      musicBedPath: musicPath,
      musicVolume: 0.22,
      chapters: [
        { title: 'Inicio', startSec: 0, endSec: 2.4 },
        { title: 'Acto 1', startSec: 2.4, endSec: 6.4 },
      ],
    });

    const masterCheck = await verifyRenderedMp4Integrity(masterOut, 4);
    expect(masterCheck.ok).toBe(true);
    expect(masterCheck.hasFastStart).toBe(true);
    expect(masterCheck.spec?.codec).toBe('h264');
    expect(masterCheck.spec?.hasAudio).toBe(true);

    const { stdout: chapJson } = await execPromise(FFPROBE_BIN, [
      '-v',
      'error',
      '-show_chapters',
      '-of',
      'json',
      masterOut,
    ]);
    const parsedChaps = JSON.parse(chapJson) as { chapters?: Array<{ tags?: { title?: string } }> };
    expect(parsedChaps.chapters?.length).toBeGreaterThanOrEqual(2);

    const thumbOut = path.join(renderWork, 'thumb.jpg');
    expect(await generateThumbnailFromMp4({ mp4Path: masterOut, outputJpgPath: thumbOut, titleText: 'Dune Test' })).toBe(
      true
    );
  }, 120_000);

  it('enforces path-traversal confinement, project ID validation, and PATCH narrationAudioFile sanitization', async () => {
    expect(isValidCineStudioProjectId('csp_valid_1234')).toBe(true);
    expect(isValidCineStudioProjectId('../evil')).toBe(false);
    expect(isValidCineStudioProjectId('ab')).toBe(false);
    expect(isValidCineStudioProjectId('csp/sub')).toBe(false);

    expect(isAllowedCineStudioFileKey('master.mp4')).toBe(true);
    expect(isAllowedCineStudioFileKey('vertical_9_16.mp4')).toBe(true);
    expect(isAllowedCineStudioFileKey('part-1.mp4')).toBe(true);
    expect(isAllowedCineStudioFileKey('subtitles.srt')).toBe(true);
    expect(isAllowedCineStudioFileKey('project.json')).toBe(false);
    expect(isAllowedCineStudioFileKey('../etc/passwd')).toBe(false);
    expect(isAllowedCineStudioFileKey('part-9.mp4')).toBe(false);

    expect(resolveSafeProjectFilePath('../etc', 'master.mp4')).toBeNull();
    expect(resolveSafeProjectFilePath('csp_valid_1234', '../project.json')).toBeNull();

    const proj = await analyzeAndCreateCineStudioProject(
      {
        title: 'Security Check Movie',
        preferLang: 'ES',
        partCount: 2,
        targetDurationMin: 2,
        aspectRatio: '16:9',
        spoilerFree: true,
        narrationEnabled: false,
      },
      { internalLocalFilePath: movieFixturePath }
    );
    createdProjectIds.push(proj.id);

    // Client tries to inject arbitrary narrationAudioFile path via PATCH -> must be stripped!
    const patched = await patchCineStudioProject(proj.id, {
      scenes: proj.scenes.map((sc) => ({
        ...sc,
        narrationAudioFile: '/etc/passwd',
        narrationAudioUrl: '/evil',
        speed: 99,
      })),
    });
    expect(patched).not.toBeNull();
    expect(patched!.scenes[0].narrationAudioFile).toBeUndefined();
    expect(patched!.scenes[0].narrationAudioUrl).toBeUndefined();
    expect(patched!.scenes[0].speed).toBeLessThanOrEqual(2);
  }, 45_000);

  it('runs AI Copilot deterministic/semantic edits across vertical TikTok, thriller anti-spoiler, no-narrator, and 1080p modes', async () => {
    const proj = await analyzeAndCreateCineStudioProject(
      {
        title: 'Copilot Test Film',
        preferLang: 'ES',
        partCount: 3,
        targetDurationMin: 3,
        aspectRatio: '16:9',
        spoilerFree: false,
        narrationEnabled: false,
      },
      { internalLocalFilePath: movieFixturePath }
    );
    createdProjectIds.push(proj.id);

    const r1 = await runCineStudioCopilot(proj.id, 'Hazlo vertical 9:16 de 90s para TikTok');
    expect(r1?.project.aspectRatio).toBe('9:16');
    expect(r1?.project.reframeMode).toBe('smart_pan');
    expect(r1?.project.subtitlePreset).toBe('viral_karaoke');

    const r2 = await runCineStudioCopilot(proj.id, 'Modo thriller oscuro sin spoilers');
    expect(r2?.project.colorGrade).toBe('dark_thriller');
    expect(r2?.project.musicMood).toBe('dark_tension');
    expect(r2?.project.spoilerFree).toBe(true);
    const maxAllowed = Math.round((r2!.project.analysis?.sourceDurationSec || 28) * 0.68);
    expect(r2!.project.scenes.every((s) => s.sourceStartSec <= maxAllowed)).toBe(true);

    const r3 = await runCineStudioCopilot(proj.id, 'Sin narrador solo escenas originales');
    expect(r3?.project.narrationEnabled).toBe(false);
    expect(r3?.project.narrativeStyle).toBe('no_narrator');
    expect(r3?.project.scenes.every((s) => s.keepOriginalDialogue)).toBe(true);

    const r4 = await runCineStudioCopilot(proj.id, 'Modo épico en 1080p horizontal');
    expect(r4?.project.aspectRatio).toBe('16:9');
    expect(r4?.project.resolution).toBe('1080p');
  }, 45_000);

  it('executes full HTTP E2E lifecycle: analyze -> SSE stream -> patch -> render -> Range 206 -> ?download=1 SHA-256 -> dual 9:16 -> parts -> ZIP -> delete', async () => {
    // Validation errors on analyze
    const badRes = await fetch(`${baseUrl}/api/cinestudio/projects/analyze`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title: '' }),
    });
    expect(badRes.status).toBe(400);

    // Non-blocking 202 analyze over HTTP (never hits Cloud Run proxy timeout)
    const httpAnalyzeRes = await fetch(`${baseUrl}/api/cinestudio/projects/analyze`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: 'HTTP Async Movie',
        partCount: 2,
        targetDurationMin: 1,
        narrationEnabled: true,
      }),
    });
    expect(httpAnalyzeRes.status).toBe(202);
    const httpAnalyzeJson = (await httpAnalyzeRes.json()) as { project: CineStudioProject };
    createdProjectIds.push(httpAnalyzeJson.project.id);
    expect(httpAnalyzeJson.project.status).toBe('analyzing');

    // Poll until async analysis completes with scenes + word timestamps
    let analyzedReady: CineStudioProject | null = null;
    const analyzeDeadline = Date.now() + 25_000;
    while (Date.now() < analyzeDeadline) {
      const poll = await fetch(`${baseUrl}/api/cinestudio/projects/${httpAnalyzeJson.project.id}`);
      const pj = (await poll.json()) as { project: CineStudioProject };
      if (pj.project.status === 'ready') {
        analyzedReady = pj.project;
        break;
      }
      if (pj.project.status === 'failed') {
        throw new Error(`Async analyze failed: ${pj.project.error}`);
      }
      await new Promise((r) => setTimeout(r, 250));
    }
    expect(analyzedReady).not.toBeNull();
    expect(analyzedReady!.scenes.length).toBeGreaterThanOrEqual(2);

    // Create local-fixture project so full FFmpeg E2E HTTP render & downloads run deterministically
    const proj = await analyzeAndCreateCineStudioProject(
      {
        title: 'Gladiator E2E',
        year: '2000',
        preferLang: 'ES',
        partCount: 2,
        targetDurationMin: 1,
        aspectRatio: '16:9',
        resolution: '576p',
        spoilerFree: true,
        narrationEnabled: false,
        colorGrade: 'teal_orange',
        subtitlePreset: 'viral_karaoke',
        musicMood: 'epic_orchestral',
      },
      { internalLocalFilePath: movieFixturePath }
    );
    createdProjectIds.push(proj.id);

    // Check list & get routes
    const listRes = await fetch(`${baseUrl}/api/cinestudio/projects`);
    expect(listRes.status).toBe(200);
    const listJson = (await listRes.json()) as { projects: CineStudioProject[] };
    expect(listJson.projects.some((p) => p.id === proj.id)).toBe(true);

    const getRes = await fetch(`${baseUrl}/api/cinestudio/projects/${proj.id}`);
    expect(getRes.status).toBe(200);

    const badIdRes = await fetch(`${baseUrl}/api/cinestudio/projects/ab`);
    expect(badIdRes.status).toBe(400);

    // Trim scenes short for fast full render (dual 16:9 + 9:16 + 2 parts + intro + music)
    const dir = getCineStudioProjectDir(proj.id);
    const scenePatchRes = await fetch(`${baseUrl}/api/cinestudio/projects/${proj.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        exportDualVertical: true,
        introCardEnabled: false,
        partCount: 2,
        scenes: proj.scenes.slice(0, 2).map((sc, idx) => ({
          ...sc,
          partIndex: idx,
          actTitle: idx === 0 ? 'Inicio' : 'Conflicto',
          sourceStartSec: idx === 0 ? 1 : 10,
          sourceDurationSec: 4,
          trimInSec: 0,
          trimOutSec: 0,
          keepOriginalDialogue: true,
        })),
      }),
    });
    expect(scenePatchRes.status).toBe(200);

    // Subscribe briefly to SSE stream endpoint and verify initial event payload
    const sseAbort = new AbortController();
    const sseRes = await fetch(`${baseUrl}/api/cinestudio/projects/${proj.id}/stream`, {
      signal: sseAbort.signal,
    });
    expect(sseRes.status).toBe(200);
    expect(sseRes.headers.get('content-type')).toContain('text/event-stream');
    const reader = sseRes.body?.getReader();
    const firstChunk = reader ? await reader.read() : null;
    const sseText = firstChunk?.value ? Buffer.from(firstChunk.value).toString('utf8') : '';
    expect(sseText).toContain('event: project');
    sseAbort.abort();

    // Start async render pipeline via HTTP
    const renderRes = await fetch(`${baseUrl}/api/cinestudio/projects/${proj.id}/render`, {
      method: 'POST',
    });
    expect(renderRes.status).toBe(202);

    // Poll until completed
    let completedProject: CineStudioProject | null = null;
    const deadline = Date.now() + 75_000;
    while (Date.now() < deadline) {
      const poll = await fetch(`${baseUrl}/api/cinestudio/projects/${proj.id}`);
      const pollJson = (await poll.json()) as { project: CineStudioProject };
      if (pollJson.project.status === 'completed') {
        completedProject = pollJson.project;
        break;
      }
      if (pollJson.project.status === 'failed') {
        throw new Error(`Render failed unexpectedly: ${pollJson.project.error}`);
      }
      await new Promise((r) => setTimeout(r, 400));
    }

    expect(completedProject).not.toBeNull();
    expect(completedProject!.outputs.masterUrl).toBe(`/api/cinestudio/projects/${proj.id}/files/master.mp4`);
    expect(completedProject!.outputs.verticalMasterUrl).toBe(
      `/api/cinestudio/projects/${proj.id}/files/vertical_9_16.mp4`
    );
    expect(completedProject!.outputs.parts).toHaveLength(2);
    expect(completedProject!.outputs.masterSha256).toMatch(/^[a-f0-9]{64}$/);

    // Verify Master MP4 full download & SHA-256 integrity
    const dlMasterRes = await fetch(`${baseUrl}${completedProject!.outputs.masterUrl}?download=1`);
    expect(dlMasterRes.status).toBe(200);
    expect(dlMasterRes.headers.get('content-type')).toBe('video/mp4');
    expect(dlMasterRes.headers.get('accept-ranges')).toBe('bytes');
    expect(dlMasterRes.headers.get('content-disposition')).toContain('attachment; filename="');
    const masterBuf = Buffer.from(await dlMasterRes.arrayBuffer());
    const computedHash = crypto.createHash('sha256').update(masterBuf).digest('hex');
    expect(computedHash).toBe(completedProject!.outputs.masterSha256);

    // Verify HEAD request
    const headRes = await fetch(`${baseUrl}${completedProject!.outputs.masterUrl}`, { method: 'HEAD' });
    expect(headRes.status).toBe(200);
    expect(Number(headRes.headers.get('content-length'))).toBe(masterBuf.length);

    // Verify HTTP 206 Partial Content Range streaming & 416 Out-Of-Bounds handling
    const rangeRes = await fetch(`${baseUrl}${completedProject!.outputs.masterUrl}`, {
      headers: { Range: 'bytes=0-4095' },
    });
    expect(rangeRes.status).toBe(206);
    expect(rangeRes.headers.get('content-range')).toBe(`bytes 0-4095/${masterBuf.length}`);
    const rangeChunk = Buffer.from(await rangeRes.arrayBuffer());
    expect(rangeChunk).toHaveLength(4096);
    expect(rangeChunk.equals(masterBuf.subarray(0, 4096))).toBe(true);

    const badRangeRes = await fetch(`${baseUrl}${completedProject!.outputs.masterUrl}`, {
      headers: { Range: 'bytes=999999999-' },
    });
    expect(badRangeRes.status).toBe(416);

    // Verify 9:16 vertical MP4 & individual Part 1 / Part 2 MP4s
    const vertRes = await fetch(`${baseUrl}${completedProject!.outputs.verticalMasterUrl}?download=1`);
    expect(vertRes.status).toBe(200);
    expect((await vertRes.arrayBuffer()).byteLength).toBeGreaterThan(8000);

    for (const part of completedProject!.outputs.parts) {
      const pRes = await fetch(`${baseUrl}${part.videoUrl}?download=1`);
      expect(pRes.status).toBe(200);
      expect(pRes.headers.get('content-disposition')).toContain(`attachment; filename="${part.fileName}"`);
      expect((await pRes.arrayBuffer()).byteLength).toBeGreaterThan(4000);
    }

    // Verify SRT, ASS, and Thumbnail JPG downloads
    const srtRes = await fetch(`${baseUrl}${completedProject!.outputs.srtUrl}?download=1`);
    expect(srtRes.status).toBe(200);
    expect(await srtRes.text()).toContain('-->');

    const assRes = await fetch(`${baseUrl}${completedProject!.outputs.assUrl}`);
    expect(assRes.status).toBe(200);
    expect(await assRes.text()).toContain('[Events]');

    const thumbRes = await fetch(`${baseUrl}${completedProject!.outputs.thumbnailUrl}?download=1`);
    expect(thumbRes.status).toBe(200);
    expect(thumbRes.headers.get('content-type')).toBe('image/jpeg');
    const thumbBytes = Buffer.from(await thumbRes.arrayBuffer());
    expect(thumbBytes[0]).toBe(0xff);
    expect(thumbBytes[1]).toBe(0xd8);

    // Reject path-traversal attempts on file endpoint
    const traversalRes = await fetch(`${baseUrl}/api/cinestudio/projects/${proj.id}/files/project.json`);
    expect(traversalRes.status).toBe(400);

    // Verify ZIP pack bundle contains master, vertical, parts, subtitles, thumbnail & script copy
    const zipRes = await fetch(`${baseUrl}${completedProject!.outputs.zipUrl}`);
    expect(zipRes.status).toBe(200);
    expect(zipRes.headers.get('content-type')).toBe('application/zip');
    expect(zipRes.headers.get('content-disposition')).toContain('RiffanCineStudio_');
    const zipBuf = Buffer.from(await zipRes.arrayBuffer());
    const zip = await JSZip.loadAsync(zipBuf);
    const zipNames = Object.keys(zip.files);
    expect(zipNames.some((n) => n.endsWith('.mp4'))).toBe(true);
    expect(zipNames.some((n) => n.endsWith('subtitles.srt'))).toBe(true);
    expect(zipNames.some((n) => n.endsWith('subtitles.ass'))).toBe(true);
    expect(zipNames.some((n) => n.endsWith('thumbnail.jpg'))).toBe(true);
    expect(zipNames.some((n) => n.endsWith('guion_y_copy.txt'))).toBe(true);

    // Verify cancel & delete cleanup
    const delRes = await fetch(`${baseUrl}/api/cinestudio/projects/${proj.id}`, {
      method: 'DELETE',
    });
    expect(delRes.status).toBe(200);
    expect(fs.existsSync(dir)).toBe(false);
  }, 90_000);

  it('circuit-breaks invalid Gemini API keys cleanly and enriches fallback script with spoiler-safe TMDB overview', async () => {
    const prevKey = process.env.GEMINI_API_KEY;
    try {
      resetGeminiKeyCircuitForTests();
      process.env.GEMINI_API_KEY = '  "test-invalid-key-1234"  ';
      expect(getSanitizedGeminiApiKey()).toBe('test-invalid-key-1234');
      expect(isGeminiKeyCircuitOpen()).toBe(false);

      const apiKeyInvalidErr = new Error('{"error":{"code":400,"message":"API key not valid. Please pass a valid API key.","details":[{"reason":"API_KEY_INVALID"}]}}');
      expect(isGeminiAuthOrKeyError(apiKeyInvalidErr)).toBe(true);
      expect(markGeminiKeyUnavailableIfAuthError(apiKeyInvalidErr, 'unit_test')).toBe(true);
      expect(isGeminiKeyCircuitOpen()).toBe(true);

      // Rotating key resets circuit automatically
      process.env.GEMINI_API_KEY = 'rotated-key-5678';
      expect(isGeminiKeyCircuitOpen()).toBe(false);
      markGeminiKeyUnavailableIfAuthError(apiKeyInvalidErr, 'unit_test_2');
      expect(isGeminiKeyCircuitOpen()).toBe(true);

      const plan = await analyzeMovieWithGeminiVisionAndScript({
        title: 'In Time',
        year: '2011',
        tmdbOverview:
          'En un futuro cercano el envejecimiento se detiene a los 25 años y el tiempo es la moneda de cambio. Will Salas recibe una fortuna inesperada tras salvar a un desconocido. Al final logra derrumbar todo el sistema financiero bancario.',
        tmdbTagline: 'Vive para siempre o muere en el intento.',
        genres: ['Ciencia ficción', 'Thriller'],
        partCount: 2,
        targetDurationMin: 2,
        narrativeStyle: 'epic',
        spoilerFree: true,
        preferLang: 'ES',
        candidates: [
          {
            id: 'cand_1',
            startSec: 120,
            durationSec: 14,
            partHint: 0,
            audioPeakScore: 0.5,
            motionScore: 0.4,
            focalPanRatio: 0.5,
            sceneTag: 'story_beat',
          },
          {
            id: 'cand_2',
            startSec: 900,
            durationSec: 14,
            partHint: 1,
            audioPeakScore: 0.85,
            motionScore: 0.7,
            focalPanRatio: 0.5,
            sceneTag: 'climax_action',
          },
        ],
        dialogueCues: [],
      });

      expect(plan.usedVision).toBe(false);
      expect(plan.acts).toHaveLength(2);
      expect(plan.acts[0].narrationText).toContain('Vive para siempre');
      expect(plan.acts.map((a) => a.narrationText).join(' ')).not.toContain('derrumbar todo el sistema');
      expect(plan.socialCopy.hashtags).toContain('#Cienciaficción');
    } finally {
      resetGeminiKeyCircuitForTests();
      if (prevKey === undefined) delete process.env.GEMINI_API_KEY;
      else process.env.GEMINI_API_KEY = prevKey;
    }
  });

  it('prevents invalid_streams: rejects audio-only MP4s, sanitizes disguised TS/HTML payloads, recovers from seek overshoot & corrupt TTS', async () => {
    const workDir = path.join(tmpRoot, 'invalid_streams_regression');
    await fs.promises.mkdir(workDir, { recursive: true });

    // 1. Audio-only MP4 must fail verifyRenderedMp4Integrity with 'missing_video_stream'
    const audioOnlyMp4 = path.join(workDir, 'audio_only.mp4');
    await execPromise(FFMPEG_BIN, [
      '-y',
      '-i',
      narAudioFixturePath,
      '-c:a',
      'aac',
      '-t',
      '3',
      audioOnlyMp4,
    ]);
    const audioOnlyCheck = await verifyRenderedMp4Integrity(audioOnlyMp4, 1.5);
    expect(audioOnlyCheck.ok).toBe(false);
    expect(audioOnlyCheck.reason).toBe('missing_video_stream');

    // 2. sanitizeFetchedMediaSegment rejects HTML payloads and strips disguised PNG prefix on MPEG-TS
    const htmlErrBuf = Buffer.from(
      '<!DOCTYPE html><html><head><title>403 Forbidden</title></head><body>' + 'x'.repeat(600) + '</body></html>',
      'utf8'
    );
    expect(sanitizeFetchedMediaSegment(htmlErrBuf, false)).toBeNull();

    // Build a real MPEG-TS segment and prepend a PNG signature prefix (mimicking disguised HLS hosts)
    const realTsPath = path.join(workDir, 'real_seg.ts');
    await execPromise(FFMPEG_BIN, [
      '-y',
      '-i',
      movieFixturePath,
      '-ss',
      '0',
      '-t',
      '5',
      '-c:v',
      'copy',
      '-c:a',
      'copy',
      '-f',
      'mpegts',
      realTsPath,
    ]);
    const realTsBuf = await fs.promises.readFile(realTsPath);
    const pngPrefix = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52]);
    const disguisedTsBuf = Buffer.concat([pngPrefix, realTsBuf]);
    const strippedTs = sanitizeFetchedMediaSegment(disguisedTsBuf, false);
    expect(strippedTs).not.toBeNull();
    expect(strippedTs![0]).toBe(0x47);
    expect(strippedTs!.length).toBe(realTsBuf.length);

    // 3. Inject corrupt HTML TTS file + seek overshoot past movie duration (28s fixture, seek at 95s) -> must self-heal and render valid MP4
    const corruptTtsPath = path.join(workDir, 'corrupt_tts.mp3');
    await fs.promises.writeFile(corruptTtsPath, '<html><body>502 Bad Gateway</body></html>', 'utf8');

    const baseProject: CineStudioProject = {
      id: 'proj_regression_test',
      title: 'Regression Test',
      year: '2025',
      preferLang: 'ES',
      partCount: 1,
      targetDurationMin: 1,
      aspectRatio: '16:9',
      reframeMode: 'letterbox_blur',
      resolution: '720p',
      narrativeStyle: 'epic',
      voiceId: 'es-ES-AlvaroNeural',
      voiceProvider: 'auto',
      voiceRate: '+0%',
      spoilerFree: true,
      subtitlePreset: 'shorts_bold',
      narrationEnabled: true,
      musicMood: 'none',
      musicVolume: 0,
      duckingEnabled: true,
      watermarkEnabled: false,
      watermarkText: '',
      colorGrade: 'none',
      introCardEnabled: false,
      exportDualVertical: false,
      status: 'rendering',
      progressPct: 0,
      statusMessage: '',
      scenes: [],
      candidates: [],
      sourceDurationSec: 28,
      outputs: { parts: [] },
      socialCopy: {
        titles: [],
        description: '',
        hashtags: [],
        hookLine: '',
        ctaLine: '',
      },
      createdAt: Date.now(),
      updatedAt: Date.now(),
    };

    const overshootOutPath = path.join(workDir, 'overshoot_recovered.mp4');
    const overshootRes = await renderCineStudioSceneClip({
      sourceUrl: movieFixturePath,
      headersArgs: [],
      hlsTimeline: null,
      scene: {
        id: 'scene_overshoot',
        partIndex: 0,
        actTitle: 'Inicio y Detonante',
        sourceStartSec: 95,
        sourceDurationSec: 5,
        trimInSec: 0,
        trimOutSec: 0,
        speed: 1,
        focalPanRatio: 0.5,
        originalVolume: 0.7,
        keepOriginalDialogue: false,
        narrationText: 'Prueba de recuperacion automatica.',
        narrationAudioFile: corruptTtsPath,
        narrationDurationSec: 4,
        subtitleText: 'Prueba de recuperacion automatica.',
      },
      project: baseProject,
      workDir,
      outputPath: overshootOutPath,
    });
    expect(overshootRes.ok).toBe(true);
    expect(overshootRes.spec?.width).toBe(1280);
    expect(overshootRes.spec?.height).toBe(720);
    expect(overshootRes.spec?.hasAudio).toBe(true);
    expect(overshootRes.durationSec).toBeGreaterThanOrEqual(2);

    // 4. Disguised-PNG HLS segment timeline (with non-zero PTS via hlsTimeline) renders valid MP4
    let hlsSrv: http.Server | null = null;
    try {
      hlsSrv = http.createServer((req, res) => {
        if (req.url === '/seg0.ts') {
          res.writeHead(200, { 'Content-Type': 'image/png' });
          res.end(disguisedTsBuf);
          return;
        }
        res.writeHead(404);
        res.end();
      });
      await new Promise<void>((resolve) => hlsSrv!.listen(0, '127.0.0.1', () => resolve()));
      const hlsPort = (hlsSrv.address() as { port: number }).port;
      const hlsBase = `http://127.0.0.1:${hlsPort}`;
      const hlsOutPath = path.join(workDir, 'hls_disguised_ok.mp4');
      const hlsRes = await renderCineStudioSceneClip({
        sourceUrl: `${hlsBase}/playlist.m3u8`,
        headersArgs: [],
        hlsTimeline: {
          playlistUrl: `${hlsBase}/playlist.m3u8`,
          totalDurationSec: 5,
          headers: {},
          segments: [{ url: `${hlsBase}/seg0.ts`, startSec: 0, durationSec: 5 }],
        },
        scene: {
          id: 'scene_hls_png',
          partIndex: 0,
          actTitle: 'Inicio y Detonante',
          sourceStartSec: 12,
          sourceDurationSec: 4,
          trimInSec: 0,
          trimOutSec: 0,
          speed: 1,
          focalPanRatio: 0.5,
          originalVolume: 0.8,
          keepOriginalDialogue: true,
          narrationText: '',
          subtitleText: 'Escena HLS',
        },
        project: { ...baseProject, narrationEnabled: false },
        workDir,
        outputPath: hlsOutPath,
      });
      expect(hlsRes.ok).toBe(true);
      expect(hlsRes.spec?.width).toBe(1280);
      expect(hlsRes.spec?.hasAudio).toBe(true);
    } finally {
      if (hlsSrv) {
        hlsSrv.closeAllConnections?.();
        await new Promise<void>((resolve) => hlsSrv!.close(() => resolve()));
      }
    }

    // 5. resolveWorkingSourceCandidate skips URLs in excludeUrls during mirror failover
    const directUrl = 'https://example.invalid/broken-mirror.m3u8';
    const excludedRes = await resolveWorkingSourceCandidate({
      project: {
        id: 'proj_exclude_test',
        title: 'NonExistentMovie_NoMirror_XYZ',
        year: '2099',
        preferLang: 'ES',
        directUrl,
      },
      forceAllMirrors: true,
      excludeUrls: new Set([directUrl]),
    });
    expect(excludedRes.candidate?.streamUrl).not.toBe(directUrl);
  }, 60_000);

  it('enforces >=54s per TikTok part, renders interleaved movie+guided voice with adelay/sidechain, and invalidates TTS on voice or text edit', async () => {
    // Analyze a viral factory project with interleaved_hybrid mode
    const proj = await analyzeAndCreateCineStudioProject(
      {
        title: 'Intouchables Viral Test',
        year: '2011',
        preferLang: 'ES',
        partCount: 4,
        targetDurationMin: 6,
        aspectRatio: '9:16',
        resolution: '576p',
        viralFactoryMode: true,
        viralAudioMode: 'interleaved_hybrid',
        interleaveLeadInSec: 2.2,
        narrationEnabled: true,
        spoilerFree: true,
        runtimeMin: 112,
      },
      { internalLocalFilePath: movieFixturePath }
    );
    createdProjectIds.push(proj.id);

    // 3 scenes per part -> 12 scenes total; each part must have >= 54s planned
    expect(proj.scenes.length).toBe(12);
    expect(proj.viralAudioMode).toBe('interleaved_hybrid');
    const hasOriginalOnlyScene = proj.scenes.some((s) => s.keepOriginalDialogue);
    const hasInterleavedScene = proj.scenes.some(
      (s) => !s.keepOriginalDialogue && (s.narrationDelaySec ?? 0) >= 2.0
    );
    expect(hasOriginalOnlyScene).toBe(true);
    expect(hasInterleavedScene).toBe(true);

    // Every viral part should target ~54-80s (never tiny 15s clips)
    const targetPart0Sec = proj.scenes
      .filter((s) => s.partIndex === 0)
      .reduce((acc, s) => acc + s.sourceDurationSec, 0);
    expect(targetPart0Sec).toBeGreaterThanOrEqual(54);

    // Create a local WAV voice clip and verify FFmpeg interleaved adelay + sidechaincompress renders cleanly
    const workDir = path.join(os.tmpdir(), `cinestudio_interleaved_${Date.now()}`);
    fs.mkdirSync(workDir, { recursive: true });
    const wavPath = path.join(workDir, 'guided_voice.wav');
    await execPromise(FFMPEG_BIN, [
      '-y',
      '-f',
      'lavfi',
      '-i',
      'sine=frequency=520:duration=2.0',
      '-ar',
      '44100',
      '-ac',
      '2',
      wavPath,
    ]);

    const interleavedOut = path.join(workDir, 'interleaved_scene.mp4');
    const interleavedScene = {
      ...proj.scenes.find((s) => !s.keepOriginalDialogue)!,
      sourceStartSec: 2,
      sourceDurationSec: 7,
      narrationAudioFile: wavPath,
      narrationDurationSec: 2.0,
      narrationDelaySec: 2.2,
      originalVolume: 0.96,
    };
    const renderRes = await renderCineStudioSceneClip({
      sourceUrl: movieFixturePath,
      headersArgs: [],
      hlsTimeline: null,
      scene: interleavedScene,
      project: proj,
      workDir,
      outputPath: interleavedOut,
    });
    expect(renderRes.ok).toBe(true);
    expect(renderRes.spec?.width).toBe(576);
    expect(renderRes.spec?.height).toBe(1024);
    expect(renderRes.spec?.hasAudio).toBe(true);
    expect(renderRes.durationSec).toBeGreaterThanOrEqual(6.5);

    // Changing voiceId or narrationText via PATCH must invalidate stale narrationAudioFile
    const dir = getCineStudioProjectDir(proj.id);
    const dummyAudio = path.join(dir, 'tts_dummy_old.wav');
    await fs.promises.copyFile(wavPath, dummyAudio);
    const narratedScene = proj.scenes.find((s) => !s.keepOriginalDialogue)!;
    narratedScene.narrationAudioFile = dummyAudio;
    narratedScene.narrationAudioUrl = `/api/cinestudio/projects/${proj.id}/files/tts_dummy_old.wav`;

    const updatedVoice = await patchCineStudioProject(proj.id, {
      voiceId: 'es-MX-JorgeNeural',
      narrationEnabled: false,
    });
    const afterVoiceScene = updatedVoice!.scenes.find((s) => s.id === narratedScene.id)!;
    expect(afterVoiceScene.narrationAudioFile).toBeUndefined();
  }, 60_000);

  it('invalidates scene preview cache on subtitle edit and resyncs partSocialCopy when partCount changes', async () => {
    const proj = await analyzeAndCreateCineStudioProject(
      {
        title: 'Preview Cache Sync Test',
        preferLang: 'ES',
        partCount: 5,
        targetDurationMin: 5,
        aspectRatio: '9:16',
        resolution: '576p',
        viralFactoryMode: true,
        viralAudioMode: 'original_only',
        narrationEnabled: false,
        spoilerFree: true,
        runtimeMin: 95,
      },
      { internalLocalFilePath: movieFixturePath }
    );
    createdProjectIds.push(proj.id);

    expect(proj.outputs.partSocialCopy?.length).toBe(5);
    const firstScene = proj.scenes[0];
    const previewBefore = await generateScenePreviewClip(proj.id, firstScene.id);
    expect(previewBefore?.filePath).toBeTruthy();

    // Edit subtitleText and verify preview generates a fresh hash (never serves stale cached MP4)
    const editedScenes = proj.scenes.map((sc, idx) =>
      idx === 0 ? { ...sc, subtitleText: 'Nuevo texto de prueba actualizado' } : sc
    );
    await patchCineStudioProject(proj.id, { scenes: editedScenes });
    const previewAfter = await generateScenePreviewClip(proj.id, firstScene.id);
    expect(previewAfter?.filePath).toBeTruthy();
    expect(previewAfter!.fileName).not.toBe(previewBefore!.fileName);

    // Changing partCount from 5 -> 3 must resync partSocialCopy and clamp all scenes to 0..2
    const resized = await patchCineStudioProject(proj.id, { partCount: 3 });
    expect(resized!.partCount).toBe(3);
    expect(resized!.outputs.partSocialCopy?.length).toBe(3);
    expect(resized!.outputs.partSocialCopy![0].tiktokHook).toContain('PARTE 1/3');
    expect(resized!.outputs.partSocialCopy![2].tiktokHook).toContain('PARTE FINAL 3/3');
    expect(resized!.scenes.every((s) => s.partIndex >= 0 && s.partIndex <= 2)).toBe(true);
  }, 60_000);
});
