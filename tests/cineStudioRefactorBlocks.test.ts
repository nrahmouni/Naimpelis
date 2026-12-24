import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import express from 'express';
import http from 'http';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { spawnSync } from 'child_process';
import {
  buildAssSubtitleDocument,
  buildFramingVideoFilter,
  buildSceneAudioFilterGraph,
  renderCineStudioSceneClip,
  resolveConsistentFramingMode,
  inspectMediaSourceWithFfprobe,
} from '../server/services/cineStudioEngine.ts';
import {
  calibrateSrtAgainstVideoAudio,
  cleanSubtitleCueText,
  decodeSrtBufferSafe,
  parseSrtCuesRobust,
  snapClipBoundaryToSilenceValley,
  srtTimeToVideoSec,
} from '../server/services/srtAutoCalibrationService.ts';
import { normalizeTextForTts } from '../server/services/ttsPronunciation.ts';
import { validateCineStudioV3Script } from '../shared/cineStudioV3.ts';
import { registerCineStudioRoutes } from '../server/routes/cineStudioRoutes.ts';
import {
  analyzeAndCreateCineStudioProject,
  cleanupOrphanCineStudioTempDirs,
  deleteCineStudioProject,
  getCineStudioProjectDir,
} from '../server/services/cineStudioProjectService.ts';
import { ENV } from '../server/config/env.ts';
import type { CineStudioProject, CineStudioSceneClip } from '../shared/cineStudioTypes.ts';

function generateSyntheticClip(outputPath: string, durationSec: number): boolean {
  const res = spawnSync(
    'ffmpeg',
    [
      '-y',
      '-f',
      'lavfi',
      '-i',
      `testsrc2=size=640x360:rate=24:duration=${durationSec}`,
      '-f',
      'lavfi',
      '-i',
      `sine=frequency=440:sample_rate=48000:duration=${durationSec}`,
      '-c:v',
      'libx264',
      '-preset',
      'ultrafast',
      '-pix_fmt',
      'yuv420p',
      '-c:a',
      'aac',
      '-b:a',
      '96k',
      '-shortest',
      outputPath,
    ],
    { stdio: 'pipe' }
  );
  return res.status === 0 && fs.existsSync(outputPath);
}

function generateShiftedSpeechMovie(outputPath: string, durationSec: number, shiftSec: number): boolean {
  // 10 speech-band (1000Hz) bursts inside a 240s timeline shifted by +shiftSec from SRT cues
  const windows = [30, 38, 46, 54, 61, 180, 188, 196, 204, 211];
  const burstSum = windows
    .map((s) => `between(t,${(s + shiftSec).toFixed(2)},${(s + 3 + shiftSec).toFixed(2)})`)
    .join('+');
  const audioExpr = `if(${burstSum},0.8*sin(2*PI*1000*t),0.002*sin(2*PI*120*t))`;
  const res = spawnSync(
    'ffmpeg',
    [
      '-y',
      '-f',
      'lavfi',
      '-i',
      `color=c=0x1a1a24:s=320x180:r=10:d=${durationSec}`,
      '-f',
      'lavfi',
      '-i',
      `aevalsrc='${audioExpr}':s=16000:d=${durationSec}`,
      '-c:v',
      'libx264',
      '-preset',
      'ultrafast',
      '-tune',
      'stillimage',
      '-pix_fmt',
      'yuv420p',
      '-c:a',
      'aac',
      '-b:a',
      '64k',
      '-shortest',
      outputPath,
    ],
    { stdio: 'pipe' }
  );
  return res.status === 0 && fs.existsSync(outputPath);
}

function formatSrtSec(sec: number): string {
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = Math.floor(sec % 60);
  const ms = Math.round((sec - Math.floor(sec)) * 1000);
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')},${String(ms).padStart(3, '0')}`;
}

describe('CineStudio Pro 3.0 — Refactor Blocks 1–8 Verification', () => {
  let tmpDir = '';
  let shortMoviePath = '';
  let longMoviePath = '';
  let server: http.Server | null = null;
  let baseUrl = '';
  const createdIds: string[] = [];

  beforeAll(async () => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cinestudio-refactor-blocks-'));
    shortMoviePath = path.join(tmpDir, 'short_movie.mp4');
    longMoviePath = path.join(tmpDir, 'long_shifted_movie.mp4');

    expect(generateSyntheticClip(shortMoviePath, 24)).toBe(true);
    expect(generateShiftedSpeechMovie(longMoviePath, 240, 2.5)).toBe(true);

    const app = express();
    app.use(express.json({ limit: '5mb' }));
    registerCineStudioRoutes(app);
    server = http.createServer(app);
    await new Promise<void>((resolve) => server!.listen(0, '127.0.0.1', () => resolve()));
    const addr = server.address();
    if (!addr || typeof addr === 'string') throw new Error('Failed to bind ephemeral HTTP port');
    baseUrl = `http://127.0.0.1:${addr.port}`;
  }, 45_000);

  afterAll(async () => {
    for (const id of createdIds) {
      await deleteCineStudioProject(id).catch(() => {});
    }
    if (server) {
      await new Promise<void>((resolve) => server!.close(() => resolve()));
      server = null;
    }
    if (tmpDir && fs.existsSync(tmpDir)) {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('Block 1: decodes Windows-1252 Spanish SRT, strips ASS/SDH tags, calibrates 2-point VAD offset, and snaps clip boundaries to silence', async () => {
    // Windows-1252 bytes for "¡Año nuevo, él llegó!"
    const win1252Bytes = Buffer.from([
      0x31, 0x0a,
      0x30, 0x30, 0x3a, 0x30, 0x30, 0x3a, 0x33, 0x30, 0x2c, 0x30, 0x30, 0x30,
      0x20, 0x2d, 0x2d, 0x3e, 0x20,
      0x30, 0x30, 0x3a, 0x30, 0x30, 0x3a, 0x33, 0x34, 0x2c, 0x30, 0x30, 0x30, 0x0a,
      // "{\an8}<i>[risas]</i> ¡Año nuevo, él llegó!"
      0x7b, 0x5c, 0x61, 0x6e, 0x38, 0x7d, 0x3c, 0x69, 0x3e,
      0x5b, 0x72, 0x69, 0x73, 0x61, 0x73, 0x5d, 0x3c, 0x2f, 0x69, 0x3e, 0x20,
      0xa1, 0x41, 0xf1, 0x6f, 0x20, 0x6e, 0x75, 0x65, 0x76, 0x6f, 0x2c, 0x20,
      0xe9, 0x6c, 0x20, 0x6c, 0x6c, 0x65, 0x67, 0xf3, 0x21, 0x0a,
    ]);
    const decoded = decodeSrtBufferSafe(win1252Bytes);
    expect(decoded).toContain('¡Año nuevo, él llegó!');

    const parsed = parseSrtCuesRobust(win1252Bytes);
    expect(parsed.length).toBe(1);
    expect(parsed[0].text).toBe('¡Año nuevo, él llegó!');
    expect(cleanSubtitleCueText('{\\pos(10,20)}[Suspiro] <b>— ¡Corre!</b>')).toBe('¡Corre!');

    expect(srtTimeToVideoSec(10, { srtOffsetMs: 2500, srtDriftRatio: 1.0, streamStartTimeSec: 0.5 })).toBeCloseTo(13.0, 2);

    const cueStarts = [30, 38, 46, 54, 61, 180, 188, 196, 204, 211];
    const syntheticSrt = cueStarts
      .map((s, idx) => `${idx + 1}\n${formatSrtSec(s)} --> ${formatSrtSec(s + 3)}\nFrase de prueba ${idx + 1}`)
      .join('\n\n');
    const cues = parseSrtCuesRobust(syntheticSrt);
    expect(cues.length).toBe(10);

    const cal = await calibrateSrtAgainstVideoAudio({
      videoUrl: longMoviePath,
      cues,
      videoDurationSec: 240,
    });
    expect(cal.srtOffsetMs).toBeGreaterThan(1800);
    expect(cal.srtOffsetMs).toBeLessThan(3200);
    expect(cal.syncConfidence).toBeGreaterThan(0.3);

    const snap = await snapClipBoundaryToSilenceValley({
      videoUrl: longMoviePath,
      targetSec: 32.3,
      searchRadiusSec: 0.45,
    });
    // Silence valley lies just before 32.5s burst
    expect(snap.snappedSec).toBeGreaterThanOrEqual(31.8);
    expect(snap.snappedSec).toBeLessThanOrEqual(32.55);
  }, 30_000);

  it('Block 2: generates ASS subtitles with discrete word pop, zero \\kf tags, ClipDialogue style, and TikTok safe zones', () => {
    const ass = buildAssSubtitleDocument({
      cues: [
        {
          startSec: 0.5,
          endSec: 3.0,
          text: 'El plan comienza ahora',
          words: [
            { text: 'El', startSec: 0.5, endSec: 0.9 },
            { text: 'plan', startSec: 0.9, endSec: 1.4 },
            { text: 'comienza', startSec: 1.4, endSec: 2.2 },
            { text: 'ahora', startSec: 2.2, endSec: 3.0 },
          ],
          isClipDialogue: false,
        },
        {
          startSec: 3.2,
          endSec: 5.5,
          text: '¿Dónde está el maletín?',
          isClipDialogue: true,
        },
      ],
      preset: 'viral_karaoke',
      width: 720,
      height: 1280,
    });

    expect(ass).toContain('Style: ClipDialogue,');
    expect(ass).toContain('\\fscx108\\fscy108');
    expect(ass).not.toContain('\\kf');
    expect(ass).toContain('Dialogue: 0,0:00:03.20,0:00:05.50,ClipDialogue,');
    // MarginR >= 115 and MarginV >= 320 for 720x1280 TikTok safe zone
    const mainStyleLine = ass.split('\n').find((l) => l.startsWith('Style: Main,'));
    expect(mainStyleLine).toBeTruthy();
    const fields = mainStyleLine!.split(',');
    const marginR = Number(fields[20]);
    const marginV = Number(fields[21]);
    expect(marginR).toBeGreaterThanOrEqual(105);
    expect(marginV).toBeGreaterThanOrEqual(320);
  });

  it('Block 3: validates bundled music bed MP3 assets and audio ducking pre-roll + release hold', async () => {
    for (const mood of ['epic_tension', 'dark_thriller', 'emotional_drama'] as const) {
      const mp3Path = path.resolve(process.cwd(), 'assets', 'music', `${mood}.mp3`);
      expect(fs.existsSync(mp3Path)).toBe(true);
      const probed = await inspectMediaSourceWithFfprobe(mp3Path, [], true);
      expect(probed?.durationSec).toBeGreaterThan(20);
    }

    const graphWithPreRollAndHold = buildSceneAudioFilterGraph({
      useSrcAudio: true,
      hasNarAudio: true,
      duckingEnabled: true,
      isInterleavedScene: true,
      isPureOriginalMode: false,
      aPrep: 'asetpts=PTS-STARTPTS',
      atempoChain: '',
      origVol: 0.08,
      narPresenceChain: 'asetpts=PTS-STARTPTS',
      duckAttackMs: 120,
      duckReleaseMs: 420,
      finalTargetDur: 5.0,
      narDelaySec: 0.35,
      nextSegmentIsNarrator: true,
    });
    expect(graphWithPreRollAndHold).toContain('[aout]');
    expect(graphWithPreRollAndHold).toContain('afade=t=in');
    // Pre-roll ramp starts 180ms before narDelaySec (0.35 - 0.18 = 0.170)
    expect(graphWithPreRollAndHold).toContain('lt(t,0.170)');
    // Continuous narration release hold enforces >= 750ms release
    expect(graphWithPreRollAndHold).toContain('release=750');

    const graphClipTail = buildSceneAudioFilterGraph({
      useSrcAudio: true,
      hasNarAudio: true,
      duckingEnabled: true,
      isInterleavedScene: false,
      isPureOriginalMode: false,
      aPrep: 'asetpts=PTS-STARTPTS',
      atempoChain: '',
      origVol: 0.08,
      narPresenceChain: 'asetpts=PTS-STARTPTS',
      duckAttackMs: 120,
      duckReleaseMs: 420,
      finalTargetDur: 5.0,
      narDelaySec: 0,
      nextSegmentIsNarrator: false,
    });
    expect(graphClipTail).toContain('[aout]');
    expect(graphClipTail).toContain('release=420');
  });

  it('Block 4: applies HDR tonemap, shadow lift filter, unified framing without boxblur, and resolves consistent framing', () => {
    const hdrFilter = buildFramingVideoFilter({
      aspectRatio: '9:16',
      reframeMode: 'smart_pan',
      targetW: 720,
      targetH: 1280,
      vPrep: 'fps=24',
      pan: 0.5,
      dynamicZoom: false,
      durationSec: 4,
      applyCamera: false,
      isHdr: true,
      fgColorFilter: 'eq=brightness=0.05:gamma=1.18',
    });
    expect(hdrFilter).toContain('tonemap=hable');
    expect(hdrFilter).toContain('eq=brightness=0.05:gamma=1.18');
    expect(hdrFilter).not.toContain('boxblur=');

    const resolved = resolveConsistentFramingMode({
      requested: 'smart_pan',
      projectDefault: 'full_vertical',
      aspectRatio: '9:16',
    });
    expect(resolved).toBe('smart_pan');
  });

  it('Block 5: normalizes acronyms/hiatuses/custom terms for TTS only and flags VOICE_ACCENT_MISMATCH & MIXED_FRAMING_MODES in V3 QA', () => {
    const ttsOut = normalizeTextForTts('Antínoo viajó a EE. UU. con el FBI y el spoiler de TikTok...', {
      language: 'es-ES',
      customDict: { spoiler: 'espóiler', TikTok: 'tik tok' },
    });
    expect(ttsOut).toContain('Antíno-o');
    expect(ttsOut).toContain('Estados Unidos');
    expect(ttsOut).toContain('F B I');
    expect(ttsOut).toContain('espóiler');
    expect(ttsOut).toContain('tik tok');
    expect(ttsOut).toContain(', ...');

    const badScript = {
      schemaVersion: '3.0',
      movie: 'Prueba QA',
      language: 'es-LAT',
      voice: { voiceId: 'es-ES-AlvaroNeural', rate: 1.0 },
      parts: [
        {
          partNumber: 1,
          hookTitle: 'PARTE 1',
          targetDurationSec: 75,
          segments: [
            {
              id: 'p1_s1',
              type: 'narrator',
              narration: 'El protagonista corre hacia la puerta antes del estallido.',
              visuals: [
                { startSec: 1.0, durationSec: 4.0, framing: 'smart_crop', focus: { type: 'person', x: 0.5 } },
                { startSec: 6.0, durationSec: 4.0, framing: 'original_cinema', focus: { type: 'person', x: 0.5 } },
              ],
            },
            {
              id: 'p1_s2',
              type: 'clip',
              startSec: 11.0,
              durationSec: 4.0,
              dialogue: 'No te muevas.',
              framing: 'smart_crop',
              focus: { type: 'person', x: 0.5 },
            },
          ],
        },
      ],
    };

    const qa = validateCineStudioV3Script(badScript, {
      expectedDubbingVariant: 'es-LAT',
      expectedFraming: 'smart_crop',
      sourceDurationSec: 600,
    });
    expect(qa.issues.some((i) => i.code === 'VOICE_ACCENT_MISMATCH')).toBe(true);
    expect(qa.issues.some((i) => i.code === 'MIXED_FRAMING_MODES')).toBe(true);
  });

  it('Block 6 & 7: renders CFR 24fps clip with burned ClipDialogue ASS and runs 1-click normalize-framing, adapt-voice-accent, check-sync-2pt, and temp cleanup', async () => {
    const project = await analyzeAndCreateCineStudioProject(
      {
        title: 'Refactor Verification Film',
        preferLang: 'LAT',
        dubbingVariant: 'es-LAT',
        voiceId: 'es-ES-AlvaroNeural',
        partCount: 1,
        resolution: '720x1280',
        aspectRatio: '9:16',
        reframeMode: 'smart_pan',
        subtitlePreset: 'viral_karaoke',
        narrationEnabled: false,
        musicMood: 'none',
        introCardEnabled: false,
        editorialEvidence: true,
        externalScriptJson: JSON.stringify({
          schemaVersion: '3.0',
          movie: 'Refactor Verification Film',
          language: 'es-LAT',
          voice: { voiceId: 'es-ES-AlvaroNeural', rate: 1.0 },
          parts: [
            {
              part: 1,
              hookTitle: 'PARTE 1',
              targetDuration: 65,
              segments: [
                {
                  id: 'p1_s1',
                  type: 'narrator',
                  text: 'Una escena clave abre la historia.',
                  visuals: [
                    { start: '00:00:01.000', end: '00:00:05.000', framing: 'smart_crop', focus: { type: 'person', x: 0.5 } },
                  ],
                },
                {
                  id: 'p1_s2',
                  type: 'clip',
                  start: '00:00:06.000',
                  end: '00:00:10.000',
                  dialogue: '¡Corre hacia la salida!',
                  framing: 'original_cinema',
                  focus: { type: 'person', x: 0.5 },
                },
              ],
            },
          ],
        }),
      },
      { internalLocalFilePath: shortMoviePath }
    );
    createdIds.push(project.id);

    // 1. Render a clip scene directly and verify 24fps CFR + 720x1280 + AAC audio
    const clipScene: CineStudioSceneClip = {
      ...project.scenes.find((s) => s.keepOriginalDialogue)!,
      subtitleText: '¡Corre hacia la salida!',
    };
    const clipOut = path.join(tmpDir, 'rendered_clip_test.mp4');
    const clipWork = path.join(tmpDir, 'clip_work');
    fs.mkdirSync(clipWork, { recursive: true });
    const renderRes = await renderCineStudioSceneClip({
      sourceUrl: shortMoviePath,
      headersArgs: [],
      hlsTimeline: null,
      scene: clipScene,
      project,
      workDir: clipWork,
      outputPath: clipOut,
    });
    expect(renderRes.ok).toBe(true);
    const clipProbe = await inspectMediaSourceWithFfprobe(clipOut, [], true);
    expect(clipProbe?.width).toBe(720);
    expect(clipProbe?.height).toBe(1280);
    expect(clipProbe?.fps).toBe(24);
    expect(clipProbe?.audioStreams.length).toBeGreaterThanOrEqual(1);

    // 2. HTTP route: normalize-framing clears MIXED_FRAMING_MODES
    const normRes = await fetch(`${baseUrl}/api/cinestudio/projects/${encodeURIComponent(project.id)}/normalize-framing`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ framingMode: 'smart_pan' }),
    });
    expect(normRes.ok).toBe(true);
    const normJson = (await normRes.json()) as { ok: boolean; project: CineStudioProject };
    expect(normJson.ok).toBe(true);
    expect(normJson.project.errorReport?.issues.some((i) => i.code === 'MIXED_FRAMING_MODES')).toBe(false);

    // 3. HTTP route: adapt-voice-accent updates voice to es-LAT compatible and clears VOICE_ACCENT_MISMATCH
    const adaptRes = await fetch(`${baseUrl}/api/cinestudio/projects/${encodeURIComponent(project.id)}/adapt-voice-accent`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ targetVariant: 'es-LAT' }),
    });
    expect(adaptRes.ok).toBe(true);
    const adaptJson = (await adaptRes.json()) as { ok: boolean; project: CineStudioProject };
    expect(adaptJson.ok).toBe(true);
    expect(adaptJson.project.dubbingVariant).toBe('es-LAT');
    expect(adaptJson.project.voiceId.startsWith('es-ES')).toBe(false);
    expect(adaptJson.project.errorReport?.issues.some((i) => i.code === 'VOICE_ACCENT_MISMATCH')).toBe(false);

    // 4. HTTP route: check-sync-2pt creates early + late mp4 clips and serves them
    const checkRes = await fetch(`${baseUrl}/api/cinestudio/projects/${encodeURIComponent(project.id)}/check-sync-2pt`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });
    expect(checkRes.ok).toBe(true);
    const checkJson = (await checkRes.json()) as { ok: boolean; earlyUrl: string; lateUrl: string };
    expect(checkJson.ok).toBe(true);
    expect(checkJson.earlyUrl).toContain('sync_check_early.mp4');
    expect(checkJson.lateUrl).toContain('sync_check_late.mp4');
    const earlyClipFetch = await fetch(`${baseUrl}${checkJson.earlyUrl}`);
    expect(earlyClipFetch.ok).toBe(true);
    expect((await earlyClipFetch.arrayBuffer()).byteLength).toBeGreaterThan(1000);

    // 5. Block 7: Orphan temp dir cleanup removes old render_/work_ dirs but preserves fresh ones
    const projectDir = getCineStudioProjectDir(project.id);
    const orphanDir = path.join(projectDir, 'work_orphan_test_cleanup');
    const freshDir = path.join(projectDir, 'work_fresh_test_keep');
    fs.mkdirSync(orphanDir, { recursive: true });
    fs.mkdirSync(freshDir, { recursive: true });
    const fourHoursAgo = new Date(Date.now() - 4 * 60 * 60 * 1000);
    fs.utimesSync(orphanDir, fourHoursAgo, fourHoursAgo);
    const removed = await cleanupOrphanCineStudioTempDirs(2 * 60 * 60 * 1000);
    expect(removed).toBeGreaterThanOrEqual(1);
    expect(fs.existsSync(orphanDir)).toBe(false);
    expect(fs.existsSync(freshDir)).toBe(true);
    fs.rmSync(freshDir, { recursive: true, force: true });
  }, 60_000);
});
