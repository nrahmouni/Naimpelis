import { execFile } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';
import JSZip from 'jszip';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { FFMPEG_BIN } from '../server/routes/proxies/proxyUtils';
import {
  buildAssSubtitleDocument,
  buildFocusPanExpression,
  buildFramingVideoFilter,
  detectSafeBlackBarCrop,
  renderCineStudioSceneClip,
  runTechnicalPartQc,
} from '../server/services/cineStudioEngine';
import {
  analyzeAndCreateCineStudioProject,
  buildCineStudioProjectZip,
  buildProjectRepairPrompt,
  buildProjectV3QaReport,
  deleteCineStudioProject,
  getCineStudioProject,
  loadRefPackReferenceSets,
  reimportCorrectedScriptJson,
  resolveSafeProjectFilePath,
  startCineStudioProjectRender,
} from '../server/services/cineStudioProjectService';
import {
  applySrtOffsetAndDrift,
  cleanDialogueSubtitleText,
  computeSha256Hex,
  detectVideoSrtDurationMismatch,
  generateReferencePackV3,
  loadCanonicalSchemaV3Text,
  normalizeReferenceSourceUrl,
  parseSrtToCuesMs,
  previewSrtAlignmentCheckpoints,
  probeVideoTechnicalMeta,
  resolveSafeRefPackArtifactPath,
} from '../server/services/cineStudioReferencePackService';
import { buildCineStudioV2ExampleJson } from '../shared/cineStudioV2';
import {
  buildCineStudioV3MasterPrompt,
  buildCineStudioV3MinimalExample,
  buildCineStudioV3RepairPrompt,
  detectCineStudioJsonSchemaVersion,
  migrateV1ToV3,
  migrateV2ToV3,
  normalizeRefPackProfile,
  validateCineStudioV3Script,
  type CineStudioV3Script,
} from '../shared/cineStudioV3';
import { parseExternalRecapScriptJson } from '../shared/studioChatPrompt';

function execFileAsync(cmd: string, args: string[], timeoutMs = 45_000): Promise<{ stdout: string; stderr: string }> {
  return new Promise((resolve, reject) => {
    execFile(cmd, args, { timeout: timeoutMs, maxBuffer: 10 * 1024 * 1024 }, (err, stdout, stderr) => {
      if (err) {
        reject(new Error(`${cmd} failed: ${err.message}\n${String(stderr).slice(-400)}`));
        return;
      }
      resolve({ stdout: String(stdout), stderr: String(stderr) });
    });
  });
}

async function generateSyntheticMultiSceneVideo(outputPath: string): Promise<void> {
  // 24s synthetic 16:9 640x360 24fps H.264/AAC video with 6 distinct visual/audio scenes:
  // 0-4s: Left bright subject box + 440Hz audio
  // 4-8s: Right bright subject box + 523Hz audio
  // 8-12s: Two subjects left & right + 659Hz audio
  // 12-16s: Moving subject left -> right + 392Hz audio
  // 16-20s: Silent visual scene (contrast shift, near-silent audio)
  // 20-24s: Resolution bright center subject + 330Hz audio
  const filterComplex = [
    'color=c=#182438:s=640x360:d=4:r=24,drawbox=x=80:y=60:w=130:h=220:color=#F5B041@1:t=fill[v0]',
    'color=c=#281938:s=640x360:d=4:r=24,drawbox=x=430:y=60:w=130:h=220:color=#5DADE2@1:t=fill[v1]',
    'color=c=#143326:s=640x360:d=4:r=24,drawbox=x=90:y=70:w=110:h=210:color=#58D68D@1:t=fill,drawbox=x=440:y=70:w=110:h=210:color=#F4D03F@1:t=fill[v2]',
    "color=c=#361C1C:s=640x360:d=4:r=24,drawbox=x='80+90*t':y=80:w=110:h=200:color=#EC7063@1:t=fill[v3]",
    'color=c=#0F172A:s=640x360:d=4:r=24,drawbox=x=250:y=50:w=140:h=240:color=#E5E7EB@1:t=fill[v4]',
    'color=c=#1B263B:s=640x360:d=4:r=24,drawbox=x=240:y=65:w=160:h=220:color=#FACC15@1:t=fill[v5]',
    '[v0][v1][v2][v3][v4][v5]concat=n=6:v=1:a=0,format=yuv420p[vout]',
    'sine=frequency=440:sample_rate=48000:duration=4,volume=0.22[a0]',
    'sine=frequency=523:sample_rate=48000:duration=4,volume=0.24[a1]',
    'sine=frequency=659:sample_rate=48000:duration=4,volume=0.22[a2]',
    'sine=frequency=392:sample_rate=48000:duration=4,volume=0.25[a3]',
    'anullsrc=channel_layout=stereo:sample_rate=48000,atrim=0:4[a4]',
    'sine=frequency=330:sample_rate=48000:duration=4,volume=0.24[a5]',
    '[a0][a1][a2][a3][a4][a5]concat=n=6:v=0:a=1,aformat=channel_layouts=stereo:sample_rates=48000[aout]',
  ].join(';');

  await execFileAsync(FFMPEG_BIN, [
    '-hide_banner',
    '-loglevel',
    'error',
    '-y',
    '-filter_complex',
    filterComplex,
    '-map',
    '[vout]',
    '-map',
    '[aout]',
    '-c:v',
    'libx264',
    '-preset',
    'ultrafast',
    '-crf',
    '24',
    '-c:a',
    'aac',
    '-b:a',
    '128k',
    '-movflags',
    '+faststart',
    outputPath,
  ]);
}

async function generateLetterboxTestVideo(outputPath: string): Promise<void> {
  // 3s 640x360 video with 60px pure black letterbox bars top & bottom -> active region 640x240
  await execFileAsync(FFMPEG_BIN, [
    '-hide_banner',
    '-loglevel',
    'error',
    '-y',
    '-f',
    'lavfi',
    '-i',
    'color=c=#3B82F6:s=640x240:d=3:r=24,pad=640:360:0:60:black,format=yuv420p',
    '-c:v',
    'libx264',
    '-preset',
    'ultrafast',
    '-crf',
    '24',
    outputPath,
  ]);
}

const SAMPLE_SPANISH_SRT_OFFSET = [
  '1',
  '00:00:00,200 --> 00:00:02,800',
  '<i>[Música tensa]</i> — ¿Dónde está el reloj de la niña?',
  '',
  '2',
  '00:00:04,000 --> 00:00:06,900',
  'El guardián cerró la puerta antes del amanecer.',
  '',
  '3',
  '00:00:08,100 --> 00:00:11,000',
  '— ¡No tenemos tiempo! — gritó Sofía en el salón.',
  '',
  '4',
  '00:00:12,200 --> 00:00:15,100',
  'Corrieron por el pasillo sin mirar atrás.',
  '',
  '5',
  '00:00:20,200 --> 00:00:23,000',
  'Al fin recuperaron el año perdido.',
  '',
].join('\n');

describe('CineStudio Pro 3.0 — Schema, Reference Pack V3, QA Gate, Reframing & Real E2E Render', () => {
  let tmpRoot = '';
  let synthVideoPath = '';
  let letterboxVideoPath = '';

  beforeAll(async () => {
    tmpRoot = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'cinestudio-v3-test-'));
    synthVideoPath = path.join(tmpRoot, 'synthetic_movie_24s.mp4');
    letterboxVideoPath = path.join(tmpRoot, 'synthetic_letterbox_3s.mp4');
    await Promise.all([
      generateSyntheticMultiSceneVideo(synthVideoPath),
      generateLetterboxTestVideo(letterboxVideoPath),
    ]);
  }, 60_000);

  afterAll(async () => {
    if (tmpRoot && fs.existsSync(tmpRoot)) {
      await fs.promises.rm(tmpRoot, { recursive: true, force: true }).catch(() => {});
    }
  });

  it('validates schema/cinestudio-v3.schema.json and minimal/full example JSON V3 files cleanly', () => {
    const schemaPath = path.resolve('schema/cinestudio-v3.schema.json');
    const minimalPath = path.resolve('schema/examples/cinestudio-v3.minimal.json');
    const fullPath = path.resolve('schema/examples/cinestudio-v3.full.json');

    const schemaJson = JSON.parse(fs.readFileSync(schemaPath, 'utf8')) as Record<string, unknown>;
    expect(schemaJson.$schema).toContain('2020-12');
    expect(schemaJson.required).toEqual(expect.arrayContaining(['schemaVersion', 'movie', 'parts']));

    const minimalJson = JSON.parse(fs.readFileSync(minimalPath, 'utf8')) as CineStudioV3Script;
    const fullJson = JSON.parse(fs.readFileSync(fullPath, 'utf8')) as CineStudioV3Script;

    expect(detectCineStudioJsonSchemaVersion(minimalJson)).toBe('3.0');
    expect(detectCineStudioJsonSchemaVersion(fullJson)).toBe('3.0');

    const minValidation = validateCineStudioV3Script(minimalJson, {
      sourceDurationSec: 3600,
      validFrameIds: new Set(['F0001', 'F0002', 'F0003', 'F0004', 'F0005', 'F0006']),
      validSceneIds: new Set(['scene_001', 'scene_002', 'scene_003']),
    });
    expect(minValidation.valid).toBe(true);
    expect(minValidation.issues.filter((i) => i.severity === 'error')).toHaveLength(0);

    // Collect every referenceId and sceneId used in full example to simulate real manifest verification
    const fullFrameIds = new Set<string>();
    const fullSceneIds = new Set<string>();
    for (const part of fullJson.parts) {
      for (const seg of part.segments) {
        if (seg.type === 'clip') {
          if (seg.sceneId) fullSceneIds.add(seg.sceneId);
          for (const rid of seg.verification?.referenceIds || []) fullFrameIds.add(rid);
        } else {
          for (const v of seg.visuals) {
            if (v.sceneId) fullSceneIds.add(v.sceneId);
            for (const rid of v.verification?.referenceIds || []) fullFrameIds.add(rid);
          }
        }
      }
    }
    const fullValidation = validateCineStudioV3Script(fullJson, {
      sourceDurationSec: 6600,
      validFrameIds: fullFrameIds,
      validSceneIds: fullSceneIds,
    });
    expect(fullValidation.valid).toBe(true);
    expect(fullValidation.issues.filter((i) => i.severity === 'error')).toHaveLength(0);
    expect(fullValidation.storyCoverage.semanticVerification).toBe('external_ai_declared_only');
    expect(fullValidation.storyCoverage.hasPremise).toBe(true);
    expect(fullValidation.storyCoverage.hasResolutionInLastPart).toBe(true);
  });

  it('maintains full backward compatibility migrating V1 and V2 JSON into V3 cleanly', () => {
    const rawV1 = {
      movie: 'In Time',
      year: '2011',
      style: { aspectLayout: '9:16_centered_black_bars', captionStyle: 'single_word_flash' },
      parts: [
        {
          part: 1,
          hookTitle: 'El tiempo es dinero',
          cliffhanger: '¿Logrará escapar antes de cero?',
          segments: [
            {
              type: 'narrator',
              start: '00:01:05',
              end: '00:01:10',
              text: 'En este mundo dejas de envejecer a los veinticinco.',
              camera: 'slow_zoom',
            },
            {
              type: 'clip',
              start: '00:01:12',
              end: '00:01:17',
              dialogue: 'No tenemos tiempo.',
              reason: 'Diálogo clave',
            },
          ],
        },
      ],
    };

    const migratedV1 = migrateV1ToV3(rawV1);
    expect(migratedV1.schemaVersion).toBe('3.0');
    expect(migratedV1.export?.resolution).toBe('720x1280');
    expect(migratedV1.parts[0].segments[0].id).toBe('p1_s1');
    expect(migratedV1.parts[0].segments[0].type).toBe('narrator');
    if (migratedV1.parts[0].segments[0].type === 'narrator') {
      expect(migratedV1.parts[0].segments[0].visuals[0].verification?.status).toBe('unverified');
    }

    const parsedV1 = parseExternalRecapScriptJson(JSON.stringify(rawV1));
    expect(parsedV1.schemaVersion).toBe('1.0');
    expect(parsedV1.optimizedScriptV3?.schemaVersion).toBe('3.0');
    expect(parsedV1.exportConfig.resolution).toBe('720x1280');

    const v2Example = buildCineStudioV2ExampleJson({ title: 'In Time', year: '2011', lang: 'ES' });
    const migratedV2 = migrateV2ToV3(v2Example);
    expect(migratedV2.schemaVersion).toBe('3.0');
    expect(migratedV2.export?.resolution).toBe('720x1280');
    expect(migratedV2.parts).toHaveLength(1);
    const parsedV2 = parseExternalRecapScriptJson(JSON.stringify(v2Example));
    expect(parsedV2.schemaVersion).toBe('2.0');
    expect(parsedV2.optimizedScriptV3?.schemaVersion).toBe('3.0');
  });

  it('rejects malformed V3 scripts: unknown properties, out-of-range timestamps, fake referenceIds, bad flashforward, chronology regression & TikTok claims', () => {
    const badScript: Record<string, unknown> = {
      schemaVersion: '3.0',
      movie: 'Test Movie',
      year: 2025,
      unknownRootField: true,
      parts: [
        {
          part: 1,
          hookTitle: 'Gancho con fallos',
          unknownPartProp: 'nope',
          tiktok: {
            description:
              'La parte 2 ya está publicada en el perfil para que la veas ya mismo. ' +
              'A'.repeat(260),
            hashtags: ['#cine', '#resumen'],
            pinnedComment: '¿Qué harías tú?',
          },
          segments: [
            {
              // Opening flashforward > 3s (inside 24s video) -> FLASHFORWARD_TOO_LONG
              id: 'p1_s1',
              type: 'clip',
              start: '00:00:18.000',
              end: '00:00:22.500',
              isFlashforward: true,
              dialogue: 'Escena final demasiado larga',
              verification: { status: 'frame_verified', referenceIds: ['F9999'] },
            },
            {
              // Normal shot at 00:00:10..00:00:13
              id: 'p1_s2',
              type: 'narrator',
              text: 'Todo comenzó en el segundo diez de la película.',
              visuals: [
                {
                  start: '00:00:10.000',
                  end: '00:00:13.000',
                  verification: { status: 'frame_verified', referenceIds: [] },
                },
              ],
            },
            {
              // Chronology regression back to 00:00:02 (within 24s video, not opening flashforward)
              id: 'p1_s3',
              type: 'clip',
              start: '00:00:02.000',
              end: '00:00:05.000',
              dialogue: 'Salto atrás cronológico',
              verification: { status: 'unverified', referenceIds: [] },
            },
            {
              // Out of movie range (> 24s)
              id: 'p1_s4',
              type: 'clip',
              start: '00:00:22.000',
              end: '00:00:35.000',
              dialogue: 'Fuera de la duración de la película',
              verification: { status: 'unverified', referenceIds: [] },
            },
          ],
        },
      ],
    };

    const res = validateCineStudioV3Script(badScript, {
      sourceDurationSec: 24,
      validFrameIds: new Set(['F0001', 'F0002']),
      validSceneIds: new Set(['SC001']),
    });
    const codes = new Set(res.issues.map((i) => i.code));
    expect(res.valid).toBe(false);
    expect(codes.has('UNKNOWN_ROOT_PROPERTY')).toBe(true);
    expect(codes.has('UNKNOWN_PART_PROPERTY')).toBe(true);
    expect(codes.has('FAKE_REFERENCE_ID')).toBe(true);
    expect(codes.has('FRAME_VERIFIED_MISSING_IDS')).toBe(true);
    expect(codes.has('FLASHFORWARD_TOO_LONG')).toBe(true);
    expect(codes.has('CHRONOLOGY_VIOLATION')).toBe(true);
    expect(codes.has('TIMESTAMP_OUT_OF_MOVIE_RANGE')).toBe(true);
    expect(codes.has('TIKTOK_DESCRIPTION_TOO_LONG')).toBe(true);
    expect(codes.has('UNVERIFIED_NEXT_PART_CLAIM')).toBe(true);

    // Valid opening flashforward <= 3s MUST pass cleanly
    const validFlashforward = buildCineStudioV3MinimalExample({ movieTitle: 'Test Movie', movieYear: '2025' });
    validFlashforward.parts[0].segments.unshift({
      id: 'p1_s0',
      type: 'clip',
      start: '00:00:20.000',
      end: '00:00:22.400',
      isFlashforward: true,
      dialogue: '¡Corre!',
      verification: { status: 'frame_verified', referenceIds: ['F0009'] },
    });
    const ffRes = validateCineStudioV3Script(validFlashforward, {
      sourceDurationSec: 3600,
      validFrameIds: new Set(['F0001', 'F0002', 'F0003', 'F0009']),
      validSceneIds: new Set(['scene_001', 'scene_002', 'scene_003']),
    });
    expect(ffRes.valid).toBe(true);
    expect(ffRes.stats.flashforwardCount).toBe(1);
  });

  it('blocks path traversal in resolveSafeRefPackArtifactPath and builds Master & Repair prompts accurately', () => {
    const baseDir = path.join(tmpRoot, 'safe_refpack');
    fs.mkdirSync(path.join(baseDir, 'contact_sheets'), { recursive: true });
    fs.writeFileSync(path.join(baseDir, 'contact_sheets', 'sheet_001.jpg'), 'ok');

    expect(resolveSafeRefPackArtifactPath(baseDir, '../etc/passwd')).toBeNull();
    expect(resolveSafeRefPackArtifactPath(baseDir, '/etc/passwd')).toBeNull();
    expect(resolveSafeRefPackArtifactPath(baseDir, 'contact_sheets/../../secret.txt')).toBeNull();
    const okPath = resolveSafeRefPackArtifactPath(baseDir, 'contact_sheets/sheet_001.jpg');
    expect(okPath).toBe(path.join(baseDir, 'contact_sheets', 'sheet_001.jpg'));

    const masterPrompt = buildCineStudioV3MasterPrompt({
      title: 'In Time',
      year: '2011',
      lang: 'ES',
      partCount: 3,
      resolution: '720x1280',
      hasVisualRefPack: true,
      durationMs: 6_540_000,
      fps: 24,
      srtOffsetMs: 500,
      manifestSummary: {
        scenesCount: 40,
        framesCount: 120,
        sheetsCount: 4,
        files: ['PROMPT_MAESTRO.md', 'contact_sheets/sheet_001.jpg'],
      },
    });
    expect(masterPrompt).toContain('720x1280');
    expect(masterPrompt).toContain('schemaVersion');
    expect(masterPrompt).toContain('frame_verified');
    expect(masterPrompt).toContain('contact_sheets');

    const repairPrompt = buildCineStudioV3RepairPrompt({
      movieTitle: 'In Time',
      previousJson: '{"schemaVersion":"3.0"}',
      qaReportJson: '{"issues":[{"code":"UNKNOWN_REFERENCE_ID"}]}',
      lang: 'ES',
    });
    expect(repairPrompt).toContain('UNKNOWN_REFERENCE_ID');
    expect(repairPrompt).toContain('PRESERVA');
  });

  it('aligns Spanish SRT with offset/drift, cleans subtitle tags, and generates Visual Reference Package V3 + volume split + cancellation', async () => {
    const rawCues = parseSrtToCuesMs(SAMPLE_SPANISH_SRT_OFFSET);
    expect(rawCues).toHaveLength(5);
    expect(cleanDialogueSubtitleText(rawCues[0].text)).toBe('¿Dónde está el reloj de la niña?');

    const { alignedCues, alignedSrtText } = applySrtOffsetAndDrift(rawCues, 500, 1.0);
    expect(alignedCues[0].startMs).toBe(700);
    expect(alignedSrtText).toContain('00:00:00,700 --> 00:00:03,300');

    const preview = previewSrtAlignmentCheckpoints(SAMPLE_SPANISH_SRT_OFFSET, 500, 1.0, 24_000);
    expect(preview.totalCues).toBe(5);
    expect(preview.checkpoints.length).toBeGreaterThanOrEqual(3);
    expect(preview.checkpoints[0].text).toContain('niña');

    const meta = await probeVideoTechnicalMeta(synthVideoPath);
    expect(meta.width).toBe(640);
    expect(meta.height).toBe(360);
    expect(meta.durationMs).toBeGreaterThanOrEqual(23_500);
    expect(meta.fps).toBeCloseTo(24, 0);

    // Full Reference Pack V3 generation on the 24s multi-scene synthetic video
    const refWorkDir = path.join(tmpRoot, 'ref_work');
    const refOutDir = path.join(tmpRoot, 'ref_out');
    const pack = await generateReferencePackV3({
      projectId: 'test_proj_v3',
      movieTitle: 'Synthetic V3 Film',
      movieYear: '2026',
      language: 'ES',
      partCount: 3,
      resolution: '720x1280',
      sourceUrl: synthVideoPath,
      workDir: refWorkDir,
      outputDir: refOutDir,
      srtText: SAMPLE_SPANISH_SRT_OFFSET,
      srtOffsetMs: 500,
      srtDriftRatio: 1.0,
      profile: 'detailed',
    });

    expect(fs.existsSync(pack.primaryZipPath)).toBe(true);
    expect(pack.manifest.packVersion).toBe('3.0');
    expect(pack.manifest.counts.frames).toBeGreaterThanOrEqual(6);
    expect(pack.scenes.length).toBeGreaterThanOrEqual(3);

    // Silent scene (16s..20s) MUST still be covered in frames/scenes (never dropped!)
    const coversSilentRange = pack.scenes.some(
      (s) => s.startMs <= 19_000 && s.endMs >= 16_500 && s.referenceFrames.length > 0
    );
    expect(coversSilentRange).toBe(true);

    // Timestamp-to-frame monotonic consistency
    let prevTs = -1;
    for (const sc of pack.scenes) {
      for (const fr of sc.referenceFrames) {
        expect(fr.timestampMs).toBeGreaterThanOrEqual(prevTs);
        expect(fr.timestampMs).toBeLessThanOrEqual(pack.manifest.durationMs + 500);
        prevTs = fr.timestampMs;
      }
    }

    // Verify ZIP entries
    const zipBuf = await fs.promises.readFile(pack.primaryZipPath);
    const zip = await JSZip.loadAsync(zipBuf);
    const entryNames = Object.keys(zip.files);
    expect(entryNames).toContain('PROMPT_MAESTRO.md');
    expect(entryNames).toContain('subtitles.srt');
    expect(entryNames).toContain('subtitles_aligned.srt');
    expect(entryNames).toContain('movie_metadata.json');
    expect(entryNames).toContain('manifest.json');
    expect(entryNames).toContain('scene_index.json');
    expect(entryNames).toContain('scenes.json');
    expect(entryNames).toContain('JSON_V3_SCHEMA.json');
    expect(entryNames).toContain('example_v3.json');
    expect(entryNames.some((n) => n.startsWith('contact_sheets/sheet_'))).toBe(true);

    // Verify chronological volume splitting does NOT drop the ending when budget is tight
    const splitOutDir = path.join(tmpRoot, 'ref_split_out');
    const splitPack = await generateReferencePackV3({
      projectId: 'test_proj_split',
      movieTitle: 'Synthetic Split Film',
      language: 'ES',
      sourceUrl: synthVideoPath,
      workDir: path.join(tmpRoot, 'ref_split_work'),
      outputDir: splitOutDir,
      srtText: SAMPLE_SPANISH_SRT_OFFSET,
      profile: 'detailed',
      budgetMb: 0.05,
    });
    expect(splitPack.volumeZipPaths.length).toBeGreaterThanOrEqual(1);
    const lastVol = splitPack.manifest.splitVolumes[splitPack.manifest.splitVolumes.length - 1];
    expect(lastVol.endMs).toBeGreaterThanOrEqual(20_000);

    // Verify clean AbortController cancellation
    const controller = new AbortController();
    controller.abort();
    await expect(
      generateReferencePackV3({
        projectId: 'test_proj_abort',
        movieTitle: 'Abort Test',
        sourceUrl: synthVideoPath,
        workDir: path.join(tmpRoot, 'ref_abort_work'),
        outputDir: path.join(tmpRoot, 'ref_abort_out'),
        signal: controller.signal,
      })
    ).rejects.toThrow(/cancel/i);
  }, 60_000);

  it('builds safe V3 reframing filters, focus keyframes, black-bar crop detection & UTF-8 safe-zone ASS subtitles', async () => {
    const cropFilter = await detectSafeBlackBarCrop({
      inputPath: letterboxVideoPath,
      seekSec: 0.2,
      sampleDurSec: 2.0,
      srcWidth: 640,
      srcHeight: 360,
    });
    expect(cropFilter).toBeTruthy();
    expect(cropFilter).toMatch(/^crop=\d+:\d+:\d+:\d+$/);

    // Focus keyframes clamped pan expression
    const kfPlan = buildFocusPanExpression({
      focus: {
        type: 'action',
        keyframes: [
          { timeOffsetSec: 0, x: 0.15 },
          { timeOffsetSec: 2.0, x: 0.85 },
        ],
      },
      fallbackPan: 0.5,
      durationSec: 3.0,
    });
    expect(kfPlan.explicitFocus).toBe(true);
    expect(kfPlan.xFracExpr).toContain('if(lt(t');

    // Textual target only -> lowConfidence fallback
    const textOnlyPlan = buildFocusPanExpression({
      focus: { type: 'person', target: 'protagonista mirando el reloj' },
      fallbackPan: 0.5,
      durationSec: 3.0,
    });
    expect(textOnlyPlan.explicitFocus).toBe(false);
    expect(textOnlyPlan.lowConfidence).toBe(true);

    // two_subjects in smart_pan automatically upgrades to cinematic_hybrid (~64% vertical height)
    const twoSubjFilter = buildFramingVideoFilter({
      aspectRatio: '9:16',
      reframeMode: 'smart_pan',
      targetW: 720,
      targetH: 1280,
      vPrep: 'fps=24',
      pan: 0.5,
      dynamicZoom: false,
      durationSec: 4,
      applyCamera: false,
      focus: { type: 'two_subjects', x: 0.5 },
    });
    expect(twoSubjFilter).not.toContain('boxblur=');
    expect(twoSubjFilter).toContain('[vbase]');

    // Test all 5 framing modes generate valid [vbase] graph
    for (const mode of [
      'smart_pan',
      'full_vertical',
      'cinematic_hybrid',
      'letterbox_blur',
      'letterbox_black',
    ] as const) {
      const f = buildFramingVideoFilter({
        aspectRatio: '9:16',
        reframeMode: mode,
        targetW: 720,
        targetH: 1280,
        vPrep: 'fps=24',
        pan: 0.25,
        dynamicZoom: false,
        durationSec: 3.5,
        applyCamera: false,
        focus: { type: 'person', x: 0.22 },
      });
      expect(f).toContain('[vbase]');
    }

    // ASS subtitle generation with Spanish accents/ñ + TikTok safe zone
    const assDoc = buildAssSubtitleDocument({
      cues: [
        {
          startSec: 0,
          endSec: 2.5,
          text: '<i>[Risas]</i> ¿Dónde está la niña del año?',
        },
      ],
      preset: 'viral_karaoke',
      width: 720,
      height: 1280,
      emphasisWords: ['niña'],
      captionsConfig: {
        safeZone: 'tiktok',
        position: 'lower_middle',
        maxWordsPerBlock: 3,
        maxLines: 2,
        respectSafeZone: true,
      },
    });
    expect(assDoc).toContain('¿Dónde');
    expect(assDoc).toContain('niña');
    expect(assDoc).not.toContain('[Risas]');
    expect(assDoc).not.toContain('<i>');
    // TikTok lower_middle safe margin must stay comfortably above bottom UI (~24% of 1280 = 307px)
    const marginMatch = assDoc.match(/Style: Main,[^,]+,\d+,[^,]+,[^,]+,[^,]+,[^,]+,-?\d+,0,0,0,100,100,[^,]+,0,1,[^,]+,[^,]+,2,\d+,\d+,(\d+),1/);
    expect(marginMatch).toBeTruthy();
    if (marginMatch) {
      expect(Number(marginMatch[1])).toBeGreaterThanOrEqual(256);
    }

    // Custom captionsConfig hex colors, fontSize, fontFamily & wrapping without word truncation
    const customAssDoc = buildAssSubtitleDocument({
      cues: [
        {
          startSec: 0.1,
          endSec: 2.6,
          text: 'Primera palabra segunda tercera cuarta quinta',
        },
      ],
      preset: 'viral_karaoke',
      width: 720,
      height: 1280,
      captionsConfig: {
        fontFamily: 'DejaVu Sans',
        fontSize: 54,
        primaryColor: '#FDE047',
        activeColor: '#38BDF8',
        strokeColor: '#111827',
        strokeWidth: 4,
        maxWordsPerBlock: 2,
        maxLines: 2,
        safeZone: 'reels',
        position: 'lower_middle',
        respectSafeZone: true,
      },
    });
    expect(customAssDoc).toContain('DejaVu Sans,54,');
    expect(customAssDoc).toContain('&H0047E0FD');
    expect(customAssDoc).toContain('&H00F8BD38');
    expect(customAssDoc).toContain('&H00271811');
    expect(customAssDoc).toContain('Primera');
    expect(customAssDoc).toContain('quinta');
  });

  it('validates real scene_index referenceFrames IDs via buildProjectV3QaReport and detects black-bar crop in renderCineStudioSceneClip', async () => {
    const qaProjectDir = path.join(tmpRoot, 'qa_refpack_proj');
    const refDir = path.join(qaProjectDir, 'refpack');
    await fs.promises.mkdir(refDir, { recursive: true });
    await fs.promises.writeFile(
      path.join(refDir, 'manifest.json'),
      JSON.stringify({ videoHash: 'hash_real_v3' }),
      'utf8'
    );
    await fs.promises.writeFile(
      path.join(refDir, 'scene_index.json'),
      JSON.stringify([
        {
          sceneId: 'scene_001',
          referenceFrames: [{ frameId: 'f_001' }, { frameId: 'f_002' }],
        },
      ]),
      'utf8'
    );

    const baseProject = {
      id: 'csp_qa_test_1',
      title: 'QA Test',
      preferLang: 'ES',
      partCount: 2,
      targetDurationMin: 2,
      aspectRatio: '9:16',
      resolution: '720p',
      narrativeStyle: 'viral_fast',
      spoilerFree: true,
      colorGrade: 'none',
      subtitlePreset: 'viral_karaoke',
      reframeMode: 'smart_pan',
      introCardEnabled: false,
      watermarkEnabled: false,
      musicMood: 'none',
      musicVolume: 0,
      duckingEnabled: true,
      narrationEnabled: false,
      voiceProvider: 'edge',
      voiceId: 'es-ES-AlvaroNeural',
      voiceRate: 1.0,
      status: 'ready',
      progressPct: 100,
      statusMessage: 'ok',
      candidatePool: [],
      scenes: [],
      outputs: { parts: [] },
      createdAt: Date.now(),
      updatedAt: Date.now(),
    } as unknown as Parameters<typeof buildProjectV3QaReport>[0]['project'];

    const scriptWithValidId: CineStudioV3Script = {
      schemaVersion: '3.0',
      movie: 'QA Test',
      parts: [
        {
          part: 1,
          hookTitle: 'Hook 1',
          segments: [
            {
              id: 'p1_s1',
              type: 'clip',
              start: '00:00:00.200',
              end: '00:00:03.200',
              sceneRefId: 'scene_001',
              verification: { status: 'frame_verified', referenceIds: ['f_001'] },
            },
          ],
        },
      ],
    };

    const validReport = await buildProjectV3QaReport({
      project: baseProject,
      projectDir: qaProjectDir,
      sourceDurationSec: 24,
      rawScriptJson: JSON.stringify(scriptWithValidId),
    });
    expect(
      validReport.issues.some((i) => i.code === 'FAKE_REFERENCE_ID' || i.code === 'FRAME_VERIFIED_MISSING_IDS')
    ).toBe(false);

    const scriptWithFakeId: CineStudioV3Script = {
      ...scriptWithValidId,
      parts: [
        {
          ...scriptWithValidId.parts[0],
          segments: [
            {
              ...scriptWithValidId.parts[0].segments[0],
              verification: { status: 'frame_verified', referenceIds: ['f_999_fake'] },
            },
          ],
        },
      ],
    };
    const fakeReport = await buildProjectV3QaReport({
      project: baseProject,
      projectDir: qaProjectDir,
      sourceDurationSec: 24,
      rawScriptJson: JSON.stringify(scriptWithFakeId),
    });
    expect(fakeReport.issues.some((i) => i.code === 'FAKE_REFERENCE_ID')).toBe(true);

    // renderCineStudioSceneClip should auto-detect and apply black-bar crop on letterboxed input
    const singleOutPath = path.join(tmpRoot, 'letterbox_rendered_clip.mp4');
    const singleWorkDir = path.join(tmpRoot, 'letterbox_work');
    await fs.promises.mkdir(singleWorkDir, { recursive: true });
    const renderRes = await renderCineStudioSceneClip({
      sourceUrl: letterboxVideoPath,
      headersArgs: [],
      hlsTimeline: null,
      scene: {
        id: 'lb_1',
        partIndex: 0,
        actTitle: 'Letterbox test',
        sourceStartSec: 0,
        sourceDurationSec: 2.6,
        trimInSec: 0,
        trimOutSec: 0,
        speed: 1,
        transition: 'cut',
        narrationText: '',
        subtitleText: 'Prueba letterbox',
        keepOriginalDialogue: true,
        narrationDelaySec: 0,
        originalVolume: 1,
        focalPanRatio: 0.5,
        audioPeakScore: 0.5,
        sceneSummary: 'Letterbox test',
      },
      project: baseProject,
      workDir: singleWorkDir,
      outputPath: singleOutPath,
    });
    expect(renderRes.ok).toBe(true);
    expect(renderRes.cropApplied).toBe(true);
  }, 45_000);

  it('renders 3 independent 720x1280 MP4 parts end-to-end with real ffprobe/EBU R128 QC, ZIP export & single-part re-render', async () => {
    const v3Script: CineStudioV3Script = {
      schemaVersion: '3.0',
      movie: 'Synthetic E2E V3',
      year: 2026,
      language: 'es-ES',
      style: {
        aspectRatio: '9:16',
        resolution: '720x1280',
        framing: 'smart_crop',
        colorGrade: 'natural',
        safeZone: 'tiktok',
      },
      captions: {
        style: 'dynamic_karaoke',
        maxWordsPerBlock: 3,
        maxLines: 2,
        position: 'lower_middle',
        respectSafeZone: true,
      },
      audio: {
        normalizeLUFS: -14,
        truePeakDb: -1,
        lufsTolerance: 1.5,
      },
      export: {
        resolution: '720x1280',
        qualityProfile: 'light',
        crf: 24,
        audioBitrateKbps: 128,
        fps: 24,
        separateParts: true,
        includeCombinedVideo: false,
        generateZip: true,
        includeQaReportInZip: true,
        showPartNumber: true,
        partBadgePosition: 'top_minimal',
      },
      parts: [
        {
          part: 1,
          hookTitle: 'El comienzo del misterio',
          storyBeats: [{ beatType: 'premise', summary: 'Presentación del reloj.' }],
          segments: [
            {
              id: 'p1_s1',
              type: 'clip',
              start: '00:00:00.200',
              end: '00:00:03.600',
              dialogue: '¿Dónde está el reloj de la niña?',
              framing: 'smart_crop',
              focus: { type: 'person', x: 0.22 },
              verification: { status: 'unverified', referenceIds: [] },
            },
            {
              id: 'p1_s2',
              type: 'clip',
              start: '00:00:04.100',
              end: '00:00:07.600',
              dialogue: 'El guardián cerró la puerta.',
              framing: 'smart_crop',
              focus: { type: 'person', x: 0.78 },
              verification: { status: 'unverified', referenceIds: [] },
            },
          ],
          cliffhanger: 'Pero algo acechaba detrás de la puerta...',
          tiktok: {
            description: 'Parte 1: el misterio del reloj comienza en el primer segundo.',
            hashtags: ['#cine', '#resumen', '#misterio'],
            pinnedComment: '¿Qué crees que había detrás de la puerta?',
          },
        },
        {
          part: 2,
          hookTitle: 'El giro en el salón',
          storyBeats: [{ beatType: 'conflict', summary: 'Dos personajes discuten y escapan.' }],
          segments: [
            {
              id: 'p2_s1',
              type: 'clip',
              start: '00:00:08.100',
              end: '00:00:11.600',
              dialogue: '¡No tenemos tiempo!',
              framing: 'smart_crop',
              focus: { type: 'two_subjects', x: 0.5 },
              verification: { status: 'unverified', referenceIds: [] },
            },
            {
              id: 'p2_s2',
              type: 'clip',
              start: '00:00:12.100',
              end: '00:00:15.600',
              dialogue: 'Corrieron por el pasillo sin mirar atrás.',
              framing: 'smart_crop',
              focus: {
                type: 'action',
                keyframes: [
                  { timeOffsetSec: 0, x: 0.18 },
                  { timeOffsetSec: 2.5, x: 0.82 },
                ],
              },
              verification: { status: 'unverified', referenceIds: [] },
            },
          ],
          cliffhanger: 'Y entonces todo quedó en silencio absoluto.',
          tiktok: {
            description: 'Parte 2: la huida por el pasillo cambia todas las reglas.',
            hashtags: ['#cine', '#resumen', '#thriller'],
            pinnedComment: '¿Hubieras corrido o te habrías quedado?',
          },
        },
        {
          part: 3,
          hookTitle: 'El desenlace final',
          storyBeats: [
            { beatType: 'climax', summary: 'Silencio tenso antes del final.' },
            { beatType: 'resolution', summary: 'Recuperan el año perdido.' },
          ],
          segments: [
            {
              id: 'p3_s1',
              type: 'clip',
              start: '00:00:16.200',
              end: '00:00:19.600',
              dialogue: 'Silencio antes de la verdad.',
              framing: 'cinematic_hybrid',
              focus: { type: 'wide', x: 0.5 },
              verification: { status: 'unverified', referenceIds: [] },
            },
            {
              id: 'p3_s2',
              type: 'clip',
              start: '00:00:20.200',
              end: '00:00:23.600',
              dialogue: 'Al fin recuperaron el año perdido.',
              framing: 'full_vertical',
              focus: { type: 'person', x: 0.5 },
              verification: { status: 'unverified', referenceIds: [] },
            },
          ],
          tiktok: {
            description: 'Parte 3 final: así termina la historia del reloj perdido.',
            hashtags: ['#cine', '#final', '#resumen'],
            pinnedComment: '¿Te gustó este final? Puntúalo del 1 al 10.',
          },
        },
      ],
    };

    let createdProjectId = '';
    try {
      const project = await analyzeAndCreateCineStudioProject(
        {
          title: 'Synthetic E2E V3',
          preferLang: 'ES',
          partCount: 3,
          resolution: '720x1280',
          aspectRatio: '9:16',
          reframeMode: 'smart_pan',
          exportQualityProfile: 'light',
          narrationEnabled: false,
          musicMood: 'none',
          introCardEnabled: false,
          externalScriptJson: JSON.stringify(v3Script),
          customSrtText: SAMPLE_SPANISH_SRT_OFFSET,
        },
        { internalLocalFilePath: synthVideoPath }
      );
      createdProjectId = project.id;
      expect(project.status).toBe('ready');
      expect(project.resolution).toBe('720p');
      expect(project.schemaVersion).toBe('3.0');
      expect(project.scenes).toHaveLength(6);

      // Start full 3-part render
      await startCineStudioProjectRender(project.id);

      // Wait for render completion
      let finished = await getCineStudioProject(project.id);
      const deadline = Date.now() + 90_000;
      while (finished && finished.status === 'rendering' && Date.now() < deadline) {
        await new Promise((r) => setTimeout(r, 350));
        finished = await getCineStudioProject(project.id);
      }
      expect(finished?.status).toBe('completed');
      if (!finished) {
        throw new Error('Expected finished project to exist');
      }
      expect(finished.outputs.parts).toHaveLength(3);
      expect(finished.errorReport?.postRenderQc).toHaveLength(3);
      const firstQc = finished.errorReport?.postRenderQc?.[0];
      expect(typeof firstQc?.measuredLufs).toBe('number');
      expect(firstQc?.measuredLufs ?? -99).toBeGreaterThan(-22);
      expect(firstQc?.measuredLufs ?? -99).toBeLessThan(-9);
      expect(typeof firstQc?.freezeDetected).toBe('boolean');

      const partPaths = [1, 2, 3].map((n) => resolveSafeProjectFilePath(project.id, `part-${n}.mp4`));
      const partHashesBefore: string[] = [];
      for (let i = 0; i < 3; i += 1) {
        const partPath = partPaths[i];
        expect(partPath).toBeTruthy();
        if (!partPath) continue;
        expect(fs.existsSync(partPath)).toBe(true);
        const qc = await runTechnicalPartQc({
          filePath: partPath,
          partNumber: i + 1,
          expectedWidth: 720,
          expectedHeight: 1280,
          targetLufs: -14,
          maxTruePeakDb: -1.0,
          lufsTolerance: 2.5,
          maxPartSizeMb: 40,
        });
        expect(qc.width).toBe(720);
        expect(qc.height).toBe(1280);
        expect(qc.videoCodec).toBe('h264');
        expect(qc.audioCodec).toBe('aac');
        expect(qc.fileSizeBytes).toBeGreaterThan(10_000);
        expect(qc.durationSec).toBeGreaterThanOrEqual(5.0);
        expect(typeof qc.measuredLufs).toBe('number');
        const measuredLufs = qc.measuredLufs ?? -99;
        expect(measuredLufs).toBeGreaterThan(-22);
        expect(measuredLufs).toBeLessThan(-9);

        const stat = fs.statSync(partPath);
        partHashesBefore.push(`${stat.size}:${stat.mtimeMs}`);
        console.log(
          `[CineStudio V3 E2E] Part ${i + 1}: ${qc.width}x${qc.height} ${qc.videoCodec}/${qc.audioCodec} ` +
            `dur=${qc.durationSec.toFixed(2)}s size=${(qc.fileSizeBytes / (1024 * 1024)).toFixed(2)}MB ` +
            `LUFS=${qc.measuredLufs?.toFixed(2)} TP=${qc.measuredTruePeakDb?.toFixed(2)}dBTP`
        );
      }

      // Verify Repair Prompt builder returns structured prompt
      const repair = await buildProjectRepairPrompt(project.id);
      expect(repair?.prompt).toContain('Synthetic E2E V3');

      // Verify ZIP export includes all 3 parts + qa_report.json + tiktok_seo.json + optimized_script_v3.json
      const zipResult = await buildCineStudioProjectZip(project.id);
      expect(zipResult).toBeTruthy();
      const outZip = await JSZip.loadAsync(zipResult ? zipResult.buffer : Buffer.alloc(0));
      const outNames = Object.keys(outZip.files);
      expect(outNames.filter((n) => n.endsWith('.mp4')).length).toBeGreaterThanOrEqual(3);
      expect(outNames.some((n) => n === 'qa_report.json' || n.endsWith('/qa_report.json'))).toBe(true);
      expect(outNames.some((n) => n === 'tiktok_seo.json' || n.endsWith('/tiktok_seo.json'))).toBe(true);
      expect(
        outNames.some((n) => n === 'optimized_script_v3.json' || n.endsWith('/optimized_script_v3.json'))
      ).toBe(true);

      // Single-part re-render of Part 2 ONLY -> Parts 1 & 3 must stay untouched
      await new Promise((r) => setTimeout(r, 80));
      await startCineStudioProjectRender(project.id, { partNumber: 2 });
      let afterSingle = await getCineStudioProject(project.id);
      const singleDeadline = Date.now() + 60_000;
      while (afterSingle && afterSingle.status === 'rendering' && Date.now() < singleDeadline) {
        await new Promise((r) => setTimeout(r, 300));
        afterSingle = await getCineStudioProject(project.id);
      }
      expect(afterSingle?.status).toBe('completed');
      if (!afterSingle) {
        throw new Error('Expected project after single-part re-render to exist');
      }
      expect(afterSingle.outputs.parts).toHaveLength(3);

      const p1Path = partPaths[0] ?? '';
      const p2Path = partPaths[1] ?? '';
      const p3Path = partPaths[2] ?? '';
      const statP1After = fs.statSync(p1Path);
      const statP2After = fs.statSync(p2Path);
      const statP3After = fs.statSync(p3Path);
      expect(`${statP1After.size}:${statP1After.mtimeMs}`).toBe(partHashesBefore[0]);
      expect(`${statP2After.size}:${statP2After.mtimeMs}`).not.toBe(partHashesBefore[1]);
      expect(`${statP3After.size}:${statP3After.mtimeMs}`).toBe(partHashesBefore[2]);
    } finally {
      if (createdProjectId) {
        await deleteCineStudioProject(createdProjectId).catch(() => {});
      }
    }
  }, 150_000);

  it('handles edge cases: hourless WebVTT/ASS tags, canonical scene_index validation, inverted range rejection, stale cleanup, portrait framing, silent multi-visuals, and 1-part + reimport', async () => {
    // 1. Hourless WebVTT + NOTE/STYLE/REGION + ASS override tags
    const vttInput = [
      'WEBVTT',
      '',
      'NOTE comment ignored',
      'ignore line',
      '',
      'STYLE',
      '::cue { color: white; }',
      '',
      '00:12.500 --> 00:15.200 align:start line:85%',
      '{\\pos(100,200)}<i>Hola</i> mundo',
      '',
    ].join('\n');
    const cues = parseSrtToCuesMs(vttInput);
    expect(cues).toHaveLength(1);
    expect(cues[0].startMs).toBe(12_500);
    expect(cues[0].endMs).toBe(15_200);
    expect(cleanDialogueSubtitleText(cues[0].text)).toBe('Hola mundo');

    // 2. Part number validation: INVALID_PART_NUMBER and DUPLICATE_PART_NUMBER
    const badPartsRes = validateCineStudioV3Script(
      {
        schemaVersion: '3.0',
        movie: 'Parts Edge',
        parts: [
          {
            part: 2,
            hookTitle: 'Dup A',
            segments: [
              { id: 'p2_a', type: 'clip', start: '00:00:01.000', end: '00:00:03.000', verification: { status: 'unverified', referenceIds: [] } },
            ],
          },
          {
            part: 2,
            hookTitle: 'Dup B',
            segments: [
              { id: 'p2_b', type: 'clip', start: '00:00:04.000', end: '00:00:06.000', verification: { status: 'unverified', referenceIds: [] } },
            ],
          },
          {
            part: 9,
            hookTitle: 'Bad num',
            segments: [
              { id: 'p9_a', type: 'clip', start: '00:00:07.000', end: '00:00:09.000', verification: { status: 'unverified', referenceIds: [] } },
            ],
          },
        ],
      },
      { sourceDurationSec: 30 }
    );
    const partIssueCodes = new Set(badPartsRes.issues.map((i) => i.code));
    expect(partIssueCodes.has('DUPLICATE_PART_NUMBER')).toBe(true);
    expect(partIssueCodes.has('INVALID_PART_NUMBER')).toBe(true);

    // 3. Canonical { videoHash, scenes: [...] } scene_index.json loading & QA detection
    const canonicalProjDir = path.join(tmpRoot, 'canonical_qa_proj');
    const canonicalRefDir = path.join(canonicalProjDir, 'refpack');
    await fs.promises.mkdir(canonicalRefDir, { recursive: true });
    await fs.promises.writeFile(
      path.join(canonicalRefDir, 'manifest.json'),
      JSON.stringify({ videoHash: 'hash_canon_v3' }),
      'utf8'
    );
    await fs.promises.writeFile(
      path.join(canonicalRefDir, 'scene_index.json'),
      JSON.stringify({
        videoHash: 'hash_canon_v3',
        scenes: [
          {
            sceneId: 'scene_001',
            referenceFrames: [{ frameId: 'F0001' }, { frameId: 'F0002' }],
          },
        ],
      }),
      'utf8'
    );
    const refSets = await loadRefPackReferenceSets(canonicalProjDir);
    expect(refSets.expectedVideoHash).toBe('hash_canon_v3');
    expect(refSets.validSceneIds?.has('scene_001')).toBe(true);
    expect(refSets.validFrameIds?.has('F0001')).toBe(true);

    // 4. Portrait video framing in cinematic_hybrid uses portrait branch cleanly
    const portraitFilter = buildFramingVideoFilter({
      aspectRatio: '9:16',
      reframeMode: 'cinematic_hybrid',
      targetW: 720,
      targetH: 1280,
      vPrep: 'fps=24',
      pan: 0.5,
      dynamicZoom: false,
      durationSec: 3,
      applyCamera: false,
      sourceWidth: 720,
      sourceHeight: 1280,
    });
    expect(portraitFilter).not.toContain('boxblur=');
    expect(portraitFilter).toContain('force_original_aspect_ratio=increase');

    // 5. Inverted range rejection & stale artifact cleanup in generateReferencePackV3
    const staleOutDir = path.join(tmpRoot, 'stale_ref_out');
    const staleSheetsDir = path.join(staleOutDir, 'contact_sheets');
    await fs.promises.mkdir(staleSheetsDir, { recursive: true });
    await fs.promises.writeFile(path.join(staleSheetsDir, 'sheet_999.jpg'), 'stale');
    await fs.promises.writeFile(path.join(staleOutDir, 'reference_pack_v3_vol99.zip'), 'stale');

    await expect(
      generateReferencePackV3({
        projectId: 'bad_range',
        movieTitle: 'Bad Range',
        sourceUrl: synthVideoPath,
        workDir: path.join(tmpRoot, 'stale_ref_work'),
        outputDir: staleOutDir,
        rangeStartSec: 12,
        rangeEndSec: 5,
      })
    ).rejects.toThrow(/rango/i);

    const regenPack = await generateReferencePackV3({
      projectId: 'clean_regen',
      movieTitle: 'Clean Regen',
      sourceUrl: synthVideoPath,
      workDir: path.join(tmpRoot, 'clean_regen_work'),
      outputDir: staleOutDir,
      rangeStartSec: 0,
      rangeEndSec: 6,
      profile: 'light',
    });
    expect(regenPack.scenes.length).toBeGreaterThanOrEqual(1);
    expect(fs.existsSync(path.join(staleSheetsDir, 'sheet_999.jpg'))).toBe(false);
    expect(fs.existsSync(path.join(staleOutDir, 'reference_pack_v3_vol99.zip'))).toBe(false);

    // 6. Multi-visuals scene render on silent input video (letterboxVideoPath has NO audio stream)
    const silentVisualOut = path.join(tmpRoot, 'silent_multivisual.mp4');
    const silentVisualWork = path.join(tmpRoot, 'silent_multivisual_work');
    await fs.promises.mkdir(silentVisualWork, { recursive: true });
    const silentRes = await renderCineStudioSceneClip({
      sourceUrl: letterboxVideoPath,
      headersArgs: [],
      hlsTimeline: null,
      scene: {
        id: 'silent_mv_1',
        partIndex: 0,
        actTitle: 'Silent Multi Visual',
        sourceStartSec: 0.2,
        sourceDurationSec: 2.2,
        trimInSec: 0,
        trimOutSec: 0,
        speed: 1,
        transition: 'cut',
        narrationText: '',
        subtitleText: 'Sin audio fuente',
        keepOriginalDialogue: true,
        narrationDelaySec: 0,
        originalVolume: 1,
        focalPanRatio: 0.5,
        audioPeakScore: 0.5,
        sceneSummary: 'Silent multi visual test',
        visuals: [
          { startSec: 0.2, durationSec: 1.0, camera: 'static', panRatio: 0.5 },
          { startSec: 1.4, durationSec: 1.1, camera: 'zoom_in', panRatio: 0.5 },
        ],
      },
      project: {
        id: 'csp_silent_mv',
        title: 'Silent MV',
        preferLang: 'ES',
        partCount: 1,
        targetDurationMin: 1,
        aspectRatio: '9:16',
        resolution: '720p',
        narrativeStyle: 'viral_fast',
        spoilerFree: false,
        colorGrade: 'none',
        subtitlePreset: 'viral_karaoke',
        reframeMode: 'smart_pan',
        introCardEnabled: false,
        watermarkEnabled: false,
        watermarkText: 'TEST',
        musicMood: 'none',
        musicVolume: 0,
        duckingEnabled: true,
        narrationEnabled: false,
        voiceProvider: 'edge',
        voiceId: 'es-ES-AlvaroNeural',
        voiceRate: 1.0,
        exportDualVertical: false,
        status: 'ready',
        progressPct: 100,
        statusMessage: 'ok',
        candidatePool: [],
        scenes: [],
        outputs: { parts: [] },
        createdAt: Date.now(),
        updatedAt: Date.now(),
      },
      workDir: silentVisualWork,
      outputPath: silentVisualOut,
    });
    expect(silentRes.ok).toBe(true);
    expect(fs.existsSync(silentVisualOut)).toBe(true);

    // 7. Single-part V3 E2E (1 part + opening flashforward < 3s + short 1.8s clip) + reimport stale MP4 cleanup
    const onePartScript: CineStudioV3Script = {
      schemaVersion: '3.0',
      movie: 'One Part E2E',
      year: 2026,
      export: {
        resolution: '720x1280',
        qualityProfile: 'light',
        separateParts: true,
        includeCombinedVideo: false,
      },
      parts: [
        {
          part: 1,
          hookTitle: 'Gancho flashforward',
          segments: [
            {
              id: 'p1_ff',
              type: 'clip',
              start: '00:00:20.000',
              end: '00:00:21.800',
              isFlashforward: true,
              dialogue: 'Inicio en el futuro',
              verification: { status: 'unverified', referenceIds: [] },
            },
            {
              id: 'p1_s1',
              type: 'clip',
              start: '00:00:00.500',
              end: '00:00:04.200',
              dialogue: 'Escena uno cronológica',
              verification: { status: 'unverified', referenceIds: [] },
            },
          ],
        },
      ],
    };

    let onePartId = '';
    try {
      const onePartProj = await analyzeAndCreateCineStudioProject(
        {
          title: 'One Part E2E',
          preferLang: 'ES',
          partCount: 1,
          resolution: '720x1280',
          aspectRatio: '9:16',
          reframeMode: 'smart_pan',
          exportQualityProfile: 'light',
          narrationEnabled: false,
          musicMood: 'none',
          editorialEvidence: true,
          externalScriptJson: JSON.stringify(onePartScript),
        },
        { internalLocalFilePath: synthVideoPath }
      );
      onePartId = onePartProj.id;
      expect(onePartProj.partCount).toBe(1);
      expect(onePartProj.scenes).toHaveLength(2);

      await startCineStudioProjectRender(onePartId);
      let doneOne = await getCineStudioProject(onePartId);
      const limitAt = Date.now() + 60_000;
      while (doneOne && doneOne.status === 'rendering' && Date.now() < limitAt) {
        await new Promise((r) => setTimeout(r, 300));
        doneOne = await getCineStudioProject(onePartId);
      }
      expect(doneOne?.status).toBe('completed');
      expect(doneOne?.outputs.parts).toHaveLength(1);
      const part1Mp4 = resolveSafeProjectFilePath(onePartId, 'part-1.mp4') ?? '';
      expect(fs.existsSync(part1Mp4)).toBe(true);

      // Reimporting JSON must remove stale part-1.mp4 and reset outputs.parts
      const updatedReimport = await reimportCorrectedScriptJson(onePartId, JSON.stringify(onePartScript));
      expect(updatedReimport?.outputs.parts).toHaveLength(0);
      expect(fs.existsSync(part1Mp4)).toBe(false);
    } finally {
      if (onePartId) {
        await deleteCineStudioProject(onePartId).catch(() => {});
      }
    }
  }, 120_000);

  it('fixes Pack 1 & Pack 2 root causes: profile aliases, URL raw normalization, mismatch blocking, schema integrity, >48 frames without cap, frame_index, coverage_report, and clean ZIP manifest', async () => {
    // 1. Profile normalization & legacy 'light' alias
    expect(normalizeRefPackProfile(undefined)).toBe('balanced');
    expect(normalizeRefPackProfile('balanced')).toBe('balanced');
    expect(normalizeRefPackProfile('compact')).toBe('compact');
    expect(normalizeRefPackProfile('light')).toBe('compact');
    expect(normalizeRefPackProfile('detailed')).toBe('detailed');

    // 2. Local VOD proxy URL normalization strips fragmented remux=1
    expect(
      normalizeReferenceSourceUrl('http://127.0.0.1:3000/api/providers/vod/12345.mp4?remux=1&token=abc')
    ).toBe('http://127.0.0.1:3000/api/providers/vod/12345.mp4?token=abc&raw=1');
    expect(normalizeReferenceSourceUrl('https://cdn.example.com/movie.mp4?remux=1')).toBe(
      'https://cdn.example.com/movie.mp4?remux=1'
    );
    expect(normalizeReferenceSourceUrl('/tmp/local.mp4')).toBe('/tmp/local.mp4');

    // 3. Canonical schema is full Draft 2020-12 JSON, never a 96-byte stub
    const schemaText = loadCanonicalSchemaV3Text();
    expect(Buffer.byteLength(schemaText, 'utf8')).toBeGreaterThan(10_000);
    expect(schemaText).toContain('properties');

    // 4. Severe video-vs-SRT duration mismatch detection (Pack 1 incident: 4.8s vs 23:47)
    const fakePack1Srt = Array.from({ length: 12 }, (_, idx) => {
      const startSec = idx * 120;
      const h = String(Math.floor(startSec / 3600)).padStart(2, '0');
      const m = String(Math.floor((startSec % 3600) / 60)).padStart(2, '0');
      const s = String(startSec % 60).padStart(2, '0');
      return `${idx + 1}\n${h}:${m}:${s},000 --> ${h}:${m}:${String((startSec % 60) + 3).padStart(2, '0')},000\nLinea ${idx + 1}`;
    }).join('\n\n');
    const pack1Cues = parseSrtToCuesMs(fakePack1Srt);
    const mismatch = detectVideoSrtDurationMismatch(4796, pack1Cues);
    expect(mismatch.severe).toBe(true);
    expect(mismatch.reason).toContain('truncado');
    expect(detectVideoSrtDurationMismatch(180_000, parseSrtToCuesMs('1\n00:00:01,000 --> 00:00:04,000\nHola')).severe).toBe(
      false
    );

    // 5. Generate a real 180s synthetic video to prove 48-frame cap is REMOVED (~60 frames at 3s interval + 0.5s refinement)
    const longDir = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'cinestudio-v3-180s-'));
    try {
      const longVideo = path.join(longDir, 'synth_180s.mp4');
      const longOut = path.join(longDir, 'out');
      const longWork = path.join(longDir, 'work');
      await execFileAsync(
        FFMPEG_BIN,
        [
          '-y',
          '-f',
          'lavfi',
          '-i',
          'testsrc=size=320x180:rate=2:duration=180',
          '-f',
          'lavfi',
          '-i',
          'sine=frequency=440:duration=180',
          '-c:v',
          'libx264',
          '-preset',
          'ultrafast',
          '-pix_fmt',
          'yuv420p',
          '-c:a',
          'aac',
          '-b:a',
          '64k',
          '-shortest',
          longVideo,
        ],
        60_000
      );

      const matchingSrt = [
        '1\n00:00:02,000 --> 00:00:06,000\nInicio de prueba de tres minutos.',
        '2\n00:01:30,000 --> 00:01:35,000\nMitad de la secuencia sintética.',
        '3\n00:02:50,000 --> 00:02:55,000\nCierre de la prueba.',
      ].join('\n\n');
      const expectedSrtHash = computeSha256Hex(matchingSrt);

      const t0 = Date.now();
      const res = await generateReferencePackV3({
        projectId: 'proj_no_cap_180s',
        movieTitle: 'Synthetic 180s Test',
        movieYear: '2026',
        language: 'ES',
        sourceUrl: longVideo,
        workDir: longWork,
        outputDir: longOut,
        srtText: matchingSrt,
        profile: 'balanced',
        refineStartSec: 10,
        refineEndSec: 14,
        refineStepSec: 0.5,
        budgetMb: 30,
      });
      const elapsedMs = Date.now() - t0;
      const zipStat = await fs.promises.stat(res.primaryZipPath);
      console.log(
        `[CineStudio V3 RefPack Benchmark] 180s balanced: frames=${res.manifest.counts.frames} sheets=${res.manifest.counts.sheets} zip=${(zipStat.size / 1024).toFixed(1)}KB coverage=${res.coverageReport.coveragePct}% maxGap=${res.coverageReport.maxGapSec}s mode=${res.manifest.sampling.extractionMode} elapsed=${elapsedMs}ms`
      );

      // Must exceed the old 48-frame artificial cap!
      expect(res.manifest.counts.frames).toBeGreaterThan(55);
      expect(res.manifest.profile).toBe('balanced');
      expect(res.manifest.sampling.extractionMode).toBe('sequential_batch');
      expect(res.manifest.sampling.refineStepSec).toBe(0.5);
      expect(res.frameIndex.length).toBe(res.manifest.counts.frames);
      expect(res.frameIndex.some((f) => f.role === 'refined')).toBe(true);
      expect(res.frameIndex[0]).toMatchObject({ row: 0, col: 0, width: 320, height: 180 });
      expect(typeof res.frameIndex[0].isBlack).toBe('boolean');
      expect(typeof res.frameIndex[0].isDuplicate).toBe('boolean');
      expect(typeof res.frameIndex[0].isCreditCandidate).toBe('boolean');
      expect(typeof res.frameIndex[0].lumaMean).toBe('number');

      expect(res.coverageReport.srtOriginalSha256).toBe(expectedSrtHash);
      expect(res.coverageReport.coveragePct).toBeGreaterThan(95);
      expect(res.coverageReport.durationMismatchSevere).toBe(false);

      // External sidecar manifest MUST have real positive compressed ZIP size
      expect(res.manifest.totalSizeBytes).toBe(zipStat.size);
      const sidecarManifest = JSON.parse(await fs.promises.readFile(path.join(longOut, 'manifest.json'), 'utf8')) as {
        totalSizeBytes: number;
        splitVolumes: Array<{ sizeBytes: number }>;
      };
      expect(sidecarManifest.totalSizeBytes).toBe(zipStat.size);
      expect(sidecarManifest.splitVolumes[0].sizeBytes).toBe(zipStat.size);

      // Inside ZIP manifest MUST NOT contain misleading totalSizeBytes: 0 or sizeBytes: 0!
      const zipBuf = await fs.promises.readFile(res.primaryZipPath);
      const loadedZip = await JSZip.loadAsync(zipBuf);
      const insideManifestRaw = await loadedZip.file('manifest.json')!.async('string');
      const insideManifest = JSON.parse(insideManifestRaw) as Record<string, unknown>;
      expect(insideManifest.totalSizeBytes).toBeUndefined();
      expect((insideManifest.splitVolumes as Array<Record<string, unknown>>)[0].sizeBytes).toBeUndefined();
      expect(typeof insideManifest.uncompressedContentBytes).toBe('number');
      expect(loadedZip.file('frame_index.json')).toBeTruthy();
      expect(loadedZip.file('coverage_report.json')).toBeTruthy();
      expect((await loadedZip.file('JSON_V3_SCHEMA.json')!.async('nodebuffer')).length).toBeGreaterThan(10_000);

      // 6. Verify Pack 1 mismatch actually throws inside generateReferencePackV3
      const shortVideo = path.join(longDir, 'short_4s.mp4');
      await execFileAsync(FFMPEG_BIN, [
        '-y',
        '-f',
        'lavfi',
        '-i',
        'color=c=black:s=320x180:d=4.8:r=10',
        '-c:v',
        'libx264',
        '-preset',
        'ultrafast',
        '-pix_fmt',
        'yuv420p',
        shortVideo,
      ]);
      await expect(
        generateReferencePackV3({
          projectId: 'proj_bad_pack1',
          movieTitle: 'Truncated Test',
          sourceUrl: shortVideo,
          workDir: longWork,
          outputDir: path.join(longDir, 'out_bad'),
          srtText: fakePack1Srt,
        })
      ).rejects.toThrow(/truncado|supera/i);
    } finally {
      await fs.promises.rm(longDir, { recursive: true, force: true }).catch(() => {});
    }
  }, 120_000);
});
