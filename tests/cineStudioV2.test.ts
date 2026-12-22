import fs from 'fs';
import path from 'path';
import { describe, expect, it } from 'vitest';
import {
  parseExternalRecapScriptJson,
  parseTimestampToSeconds,
} from '../shared/studioChatPrompt';
import {
  CINESTUDIO_V2_JSON_SCHEMA,
  buildCineStudioV2ExampleJson,
  buildScriptValidationReport,
  formatSecondsToMsTimestamp,
  optimizeRepeatedCameraModes,
} from '../shared/cineStudioV2';
import { buildCaptionGroups } from '../shared/studioCaptionMotion';
import { emotionToProsody } from '../server/services/neuralEdgeTts';
import {
  buildAssSubtitleDocument,
  buildCameraMotionFilter,
  buildFramingVideoFilter,
  buildVideoColorGradeFilter,
  chunkWordsForDynamicCaptions,
  estimateWordTimestampsProportional,
  moveFileCrossDeviceSafe,
  runTechnicalPartQc,
} from '../server/services/cineStudioEngine';
import type { CineStudioSceneClip } from '../shared/cineStudioTypes';

describe('CineStudio Pro 2.0 compatibility, schema, subtitles, prosody and QC', () => {
  it('parses unmodified V1 In_Time_2011_CineStudio_Pro.json with full backward compatibility', () => {
    const samplePath = path.resolve(
      '.aistudio/artifacts/brain/24ab289a-e2c3-4995-8b44-8882dda5944e/.system_generated/logs/media/step_764_media_0.json'
    );
    const raw = fs.existsSync(samplePath)
      ? fs.readFileSync(samplePath, 'utf8')
      : JSON.stringify({
          movie: 'In Time',
          year: '2011',
          style: {
            aspectLayout: '9:16_centered_black_bars',
            captionStyle: 'single_word_flash',
          },
          parts: [
            {
              part: 1,
              hookTitle: 'En este mundo el tiempo es dinero',
              cliffhanger: 'Pero todo cambia en un segundo',
              segments: [
                {
                  type: 'narrator',
                  start: '00:01:05',
                  end: '00:01:10',
                  text: 'A los veinticinco años dejas de envejecer.',
                  camera: 'slow_zoom',
                },
                {
                  type: 'clip',
                  start: '00:01:12',
                  end: '00:01:17',
                  dialogue: 'No tenemos tiempo.',
                  reason: 'Frase clave',
                },
              ],
            },
          ],
        });

    const parsed = parseExternalRecapScriptJson(raw);
    expect(parsed.schemaVersion).toBe('1.0');
    expect(parsed.movie).toBe('In Time');
    expect(parsed.parts.length).toBeGreaterThanOrEqual(1);
    expect(parsed.flatSegments.length).toBeGreaterThanOrEqual(2);
    expect(parsed.optimizedScriptV2).toBeDefined();
    expect(parsed.optimizedScriptV2.schemaVersion).toBe('2.0');

    if (fs.existsSync(samplePath)) {
      expect(parsed.parts).toHaveLength(3);
      expect(parsed.flatSegments).toHaveLength(38);
    }
  });

  it('parses full V2 JSON with millisecond timestamps, multi-visuals, emotion, emphasisWords and cliffhanger object', () => {
    const example = buildCineStudioV2ExampleJson({
      title: 'In Time',
      year: '2011',
      lang: 'ES',
    });
    const parsed = parseExternalRecapScriptJson(JSON.stringify(example));
    expect(parsed.schemaVersion).toBe('2.0');
    expect(parsed.aspectLayout).toBe('cinematic_hybrid');
    expect(parsed.captionStyle).toBe('viral_karaoke');
    expect(parsed.parts).toHaveLength(1);
    expect(parsed.parts[0].cliffhangerMode).toBe('metadata');

    const firstNarr = parsed.flatSegments[0];
    expect(firstNarr.type).toBe('narrator');
    expect(firstNarr.emotion).toBe('intrigue');
    expect(firstNarr.emphasisWords).toEqual(['café', 'vida']);
    expect(firstNarr.visuals).toBeDefined();
    expect(firstNarr.visuals?.length).toBe(2);
    expect(firstNarr.visuals?.[0].camera).toBe('static');
    expect(firstNarr.visuals?.[1].camera).toBe('pan_center');

    // Millisecond precision parsing
    expect(parseTimestampToSeconds('00:01:12.350')).toBeCloseTo(72.35, 3);
    expect(formatSecondsToMsTimestamp(72.35)).toBe('00:01:12.350');
  });

  it('varies consecutive identical camera modes automatically when anti-monotony is enabled', () => {
    const input = [
      { type: 'narrator' as const, camera: 'slow_zoom_in' as const },
      { type: 'narrator' as const, camera: 'slow_zoom_in' as const },
      { type: 'narrator' as const, camera: 'slow_zoom_in' as const },
      { type: 'narrator' as const, camera: 'slow_zoom_in' as const },
      { type: 'clip' as const, camera: 'slow_zoom_in' as const },
    ];
    const varied = optimizeRepeatedCameraModes(input);
    expect(varied[0].camera).toBe('slow_zoom_in');
    expect(varied[1].camera).not.toBe(varied[0].camera);
    expect(varied[2].camera).not.toBe(varied[1].camera);
    expect(varied[4].camera).toBe('static');
  });

  it('builds structured bidirectional JSON Error Report detecting overlaps, out-of-range timestamps, and narration overflow', () => {
    const scenes: CineStudioSceneClip[] = [
      {
        id: 'sc_1',
        partIndex: 0,
        actTitle: 'Hook',
        sourceStartSec: 10,
        sourceDurationSec: 4,
        trimInSec: 0,
        trimOutSec: 0,
        speed: 1,
        transition: 'cut',
        narrationText: 'Esta es una narración deliberadamente demasiado larga para cuatro segundos de clip.',
        subtitleText: 'Esta es una narración deliberadamente demasiado larga para cuatro segundos de clip.',
        wordTimestamps: [],
        narrationDurationSec: 6.4,
        keepOriginalDialogue: false,
        originalVolume: 0.16,
        focalPanRatio: 0.5,
        audioPeakScore: 0.6,
        cameraCue: 'slow_zoom_in',
      },
      {
        id: 'sc_2',
        partIndex: 0,
        actTitle: 'Overlap',
        sourceStartSec: 12,
        sourceDurationSec: 5,
        trimInSec: 0,
        trimOutSec: 0,
        speed: 1,
        transition: 'cut',
        narrationText: '',
        subtitleText: 'Diálogo real',
        wordTimestamps: [],
        keepOriginalDialogue: true,
        originalVolume: 1,
        focalPanRatio: 0.5,
        audioPeakScore: 0.8,
        cameraCue: 'static',
      },
      {
        id: 'sc_3',
        partIndex: 0,
        actTitle: 'Out of range',
        sourceStartSec: 6200,
        sourceDurationSec: 5,
        trimInSec: 0,
        trimOutSec: 0,
        speed: 1,
        transition: 'cut',
        narrationText: 'Fuera de la película.',
        subtitleText: 'Fuera de la película.',
        wordTimestamps: [],
        keepOriginalDialogue: false,
        originalVolume: 0.16,
        focalPanRatio: 0.5,
        audioPeakScore: 0.5,
        cameraCue: 'pan_left',
      },
    ];

    const report = buildScriptValidationReport({
      movie: 'In Time',
      schemaVersion: '2.0',
      sourceDurationSec: 6000,
      scenes,
      unknownFields: ['parts[0].legacyExtra'],
    });

    expect(report.reportVersion).toBe('1.0');
    expect(report.status).toBe('needs_correction');
    expect(report.summary.errorsCount).toBeGreaterThanOrEqual(1);
    expect(report.summary.warningsCount).toBeGreaterThanOrEqual(2);
    const codes = report.issues.map((i) => i.code);
    expect(codes).toContain('TIMESTAMP_OUT_OF_RANGE');
    expect(codes).toContain('NARRATION_TOO_LONG');
    expect(codes).toContain('SEGMENT_OVERLAP');
    expect(codes).toContain('UNKNOWN_FIELD');
    expect(CINESTUDIO_V2_JSON_SCHEMA.title).toContain('CineStudio Pro 2.0');
  });

  it('generates clean Noto Sans ASS subtitles with emphasisWords yellow pop and tight single_word_flash timing', () => {
    const words = estimateWordTimestampsProportional('El reloj decide tu vida', 2.0);
    expect(words).toHaveLength(5);

    const flashChunks = chunkWordsForDynamicCaptions(words, 0, 1);
    expect(flashChunks).toHaveLength(5);
    // Must not artificially stretch every word to 0.45s
    expect(flashChunks[0].endSec - flashChunks[0].startSec).toBeLessThan(0.45);

    const karaokeChunks = chunkWordsForDynamicCaptions(words, 0, 3);
    expect(karaokeChunks).toHaveLength(2);

    const uiGroups = buildCaptionGroups(words, 'single_word_flash');
    expect(uiGroups).toHaveLength(5);

    const ass = buildAssSubtitleDocument({
      cues: karaokeChunks,
      width: 1080,
      height: 1920,
      preset: 'viral_karaoke',
      emphasisWords: ['reloj', 'vida'],
    });
    expect(ass).toContain('Style: Main,Noto Sans,');
    expect(ass).toContain(',-1,0,0,0,');
    expect(ass).toContain('\\fscx108\\fscy108}reloj');
    expect(ass).toContain('\\fscx108\\fscy108}vida');

    const boldAss = buildAssSubtitleDocument({
      cues: karaokeChunks,
      width: 1080,
      height: 1920,
      preset: 'cinematic_bold',
      emphasisWords: ['reloj', 'vida'],
    });
    expect(boldAss).toContain('Style: Main,Noto Sans,');
    expect(boldAss).toContain('&H0000EAFF&');
  });

  it('modulates neural Edge TTS prosody cleanly by emotion', () => {
    const neutral = emotionToProsody('neutral', 1.06);
    const urgency = emotionToProsody('urgency', 1.06);
    const sadness = emotionToProsody('sadness', 1.06);

    expect(neutral.rateStr).toMatch(/^[+-]\d+%$/);
    expect(urgency.pitchStr).toContain('+');
    expect(sadness.pitchStr).toContain('-');
  });

  it('builds valid FFmpeg framing and camera motion filtergraphs for all V2 modes', () => {
    const hybrid = buildFramingVideoFilter({
      aspectRatio: '9:16',
      reframeMode: 'cinematic_hybrid',
      targetW: 1080,
      targetH: 1920,
      vPrep: 'setpts=PTS-STARTPTS',
      pan: 0.5,
      dynamicZoom: false,
      camera: 'slow_zoom_in',
      durationSec: 5,
      applyCamera: true,
    });
    expect(hybrid).toContain('boxblur=6:1');
    expect(hybrid).toContain('scale=96:170');
    expect(hybrid).toContain('overlay=');
    expect(hybrid).toContain('crop=');
    expect(
      buildCameraMotionFilter({
        camera: 'slow_zoom_in',
        targetW: 1080,
        targetH: 1920,
        durationSec: 5,
        fastMode: false,
      })
    ).toContain('zoompan=');

    const blackBars = buildFramingVideoFilter({
      aspectRatio: '9:16',
      reframeMode: 'letterbox_black',
      targetW: 1080,
      targetH: 1920,
      vPrep: 'setpts=PTS-STARTPTS',
      pan: 0.5,
      dynamicZoom: false,
      camera: 'static',
      durationSec: 4,
      applyCamera: false,
    });
    expect(blackBars).toContain('pad=1080:1920');

    const panFilter = buildCameraMotionFilter({
      camera: 'pan_right',
      targetW: 1080,
      targetH: 1920,
      durationSec: 5,
    });
    expect(panFilter).toContain('crop=1080:1920');
    expect(
      buildCameraMotionFilter({
        camera: 'static',
        targetW: 1080,
        targetH: 1920,
        durationSec: 5,
      })
    ).toBe('');
  });

  it('renders a real 1080x1920 cinematic_hybrid clip with zoom, ASS subtitles, -14 LUFS loudnorm, and passes technical QC', async () => {
    const os = await import('os');
    const { execFileSync } = await import('child_process');
    const {
      renderCineStudioSceneClip,
      concatNormalizedClipsWithMusicAndChapters,
      runTechnicalPartQc,
    } = await import('../server/services/cineStudioEngine');

    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'cinestudio-v2-smoke-'));
    try {
      const srcPath = path.join(tmp, 'src_16x9.mp4');
      execFileSync(
        'ffmpeg',
        [
          '-y',
          '-f',
          'lavfi',
          '-i',
          'testsrc2=size=1280x720:rate=24:duration=5',
          '-f',
          'lavfi',
          '-i',
          'sine=frequency=440:sample_rate=48000:duration=5',
          '-c:v',
          'libx264',
          '-preset',
          'ultrafast',
          '-pix_fmt',
          'yuv420p',
          '-c:a',
          'aac',
          '-b:a',
          '128k',
          srcPath,
        ],
        { stdio: 'pipe' }
      );

      const scene: CineStudioSceneClip = {
        id: 'sc_smoke_1',
        partIndex: 0,
        actTitle: 'Hook',
        sourceStartSec: 1,
        sourceDurationSec: 3,
        trimInSec: 0,
        trimOutSec: 0,
        speed: 1,
        transition: 'cut',
        narrationText: '',
        subtitleText: 'El reloj decide tu vida',
        wordTimestamps: estimateWordTimestampsProportional('El reloj decide tu vida', 2.8),
        keepOriginalDialogue: true,
        originalVolume: 1.0,
        focalPanRatio: 0.5,
        audioPeakScore: 0.8,
        cameraCue: 'slow_zoom_in',
        emphasisWords: ['reloj', 'vida'],
      };

      const project = {
        id: 'cs_smoke_test',
        title: 'In Time',
        preferLang: 'ES',
        partCount: 3 as const,
        targetDurationMin: 5 as const,
        aspectRatio: '9:16' as const,
        resolution: '1080p' as const,
        narrativeStyle: 'viral_fast' as const,
        spoilerFree: true,
        colorGrade: 'topaz_4k_crisp' as const,
        subtitlePreset: 'viral_karaoke' as const,
        reframeMode: 'cinematic_hybrid' as const,
        introCardEnabled: false,
        watermarkEnabled: false,
        watermarkText: '',
        musicMood: 'none' as const,
        musicVolume: 0,
        duckingEnabled: true,
        narrationEnabled: false,
        voiceProvider: 'edge' as const,
        voiceId: 'es-ES-AlvaroNeural',
        voiceRate: 1.06,
        exportDualVertical: false,
        showMovieTitle: false,
        showPartNumber: true,
        showProgressBar: false,
        partBannerStyle: 'floating_pill' as const,
        status: 'rendering' as const,
        progressPct: 0,
        statusMessage: '',
        candidatePool: [],
        scenes: [scene],
        outputs: { parts: [] },
        createdAt: Date.now(),
        updatedAt: Date.now(),
      };

      const sceneOut = path.join(tmp, 'scene_1.mp4');
      const rendered = await renderCineStudioSceneClip({
        sourceUrl: srcPath,
        headersArgs: [],
        hlsTimeline: null,
        scene,
        project,
        workDir: tmp,
        outputPath: sceneOut,
      });
      expect(rendered.ok).toBe(true);

      const partOut = path.join(tmp, 'In_Time_Parte_01.mp4');
      await concatNormalizedClipsWithMusicAndChapters({
        clipPaths: [sceneOut],
        outputPath: partOut,
        workDir: tmp,
        normalizeLoudness: { targetLufs: -14, truePeakDb: -1 },
      });

      const qc = await runTechnicalPartQc({
        partNumber: 1,
        fileName: 'In_Time_Parte_01.mp4',
        filePath: partOut,
        targetLufs: -14,
      });
      expect(qc.passed).toBe(true);
      expect(qc.width).toBe(1080);
      expect(qc.height).toBe(1920);
      expect(qc.hasAudio).toBe(true);
      expect(qc.blackFrameDetected).toBe(false);
      expect(qc.silenceDetected).toBe(false);
      expect(qc.durationSec).toBeGreaterThanOrEqual(2.0);
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  }, 30_000);

  it('applies color grade on foreground only in blur modes, uses lighter unsharp, moves files safely, and supports fast QC', async () => {
    const os = await import('os');
    const grade = buildVideoColorGradeFilter('topaz_4k_crisp');
    expect(grade).toContain('unsharp=3:3:0.65:3:3:0.0');

    const hybridGraded = buildFramingVideoFilter({
      aspectRatio: '9:16',
      reframeMode: 'cinematic_hybrid',
      targetW: 1080,
      targetH: 1920,
      vPrep: 'setpts=PTS-STARTPTS',
      pan: 0.5,
      dynamicZoom: false,
      camera: 'static',
      durationSec: 4,
      applyCamera: true,
      fgColorFilter: grade,
    });
    expect(hybridGraded).toContain('scale=96:170');
    expect(hybridGraded).toContain('boxblur=6:1');
    const fgIdx = hybridGraded.indexOf('[fg]');
    const unsharpIdx = hybridGraded.indexOf('unsharp=3:3:0.65:3:3:0.0');
    const overlayIdx = hybridGraded.indexOf('[bgblur][fgsc]overlay=');
    expect(fgIdx).toBeGreaterThan(-1);
    expect(unsharpIdx).toBeGreaterThan(fgIdx);
    expect(overlayIdx).toBeGreaterThan(unsharpIdx);

    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'cinestudio-speed-'));
    try {
      const src = path.join(tmp, 'a.txt');
      const dst = path.join(tmp, 'b.txt');
      fs.writeFileSync(src, 'ok', 'utf8');
      await moveFileCrossDeviceSafe(src, dst);
      expect(fs.existsSync(src)).toBe(false);
      expect(fs.readFileSync(dst, 'utf8')).toBe('ok');

      const fakePart = path.join(tmp, 'part-1.mp4');
      fs.writeFileSync(fakePart, 'placeholder', 'utf8');
      const qc = await runTechnicalPartQc({
        partNumber: 1,
        fileName: 'Part_01.mp4',
        filePath: fakePart,
        targetLufs: -14,
        deepScan: false,
        precomputedIntegrity: {
          ok: true,
          spec: { codec: 'h264', width: 1080, height: 1920, audioCodec: 'aac', hasAudio: true },
          durationSec: 4.5,
          hasFastStart: true,
          sizeBytes: 123456,
        },
      });
      expect(qc.passed).toBe(true);
      expect(qc.width).toBe(1080);
      expect(qc.height).toBe(1920);
      expect(qc.hasAudio).toBe(true);
      expect(qc.durationSec).toBe(4.5);
      expect(qc.blackFrameDetected).toBe(false);
      expect(qc.silenceDetected).toBe(false);
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });
});
