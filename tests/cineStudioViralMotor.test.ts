import { execFile } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';
import JSZip from 'jszip';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { FFMPEG_BIN } from '../server/routes/proxies/proxyUtils';
import {
  ensureCineStudioSfxAssets,
  extractCoverFrameWithBannerPng,
  probeSceneFrameHealth,
  renderViralClipStandalone,
  verifyRenderedMp4Integrity,
} from '../server/services/cineStudioEngine';
import { buildLightweightScriptPackMarkdownAsync } from '../server/services/cineStudioLightweightService';
import {
  analyzeAndCreateCineStudioProject,
  buildCineStudioProjectZip,
  deleteCineStudioProject,
  exportProjectPartCoverPng,
  getCineStudioProject,
  getCineStudioProjectDir,
  renderProjectPartHookB,
  renderProjectViralClips,
  resolveSafeProjectFilePath,
  startCineStudioProjectRender,
} from '../server/services/cineStudioProjectService';
import {
  extractSrtDialoguePeaks,
  parseSrtCuesRobust,
} from '../server/services/srtAutoCalibrationService';
import {
  buildCineStudioV3MasterPrompt,
  validateCineStudioV3Script,
  type CineStudioV3Script,
} from '../shared/cineStudioV3';
import { parseExternalRecapScriptJson } from '../shared/studioChatPrompt';

function execFileAsync(
  cmd: string,
  args: string[],
  timeoutMs = 45_000
): Promise<{ stdout: string; stderr: string }> {
  return new Promise((resolve, reject) => {
    execFile(cmd, args, { timeout: timeoutMs, maxBuffer: 10 * 1024 * 1024 }, (err, stdout, stderr) => {
      if (err) {
        reject(new Error(`${cmd} failed: ${err.message}\n${String(stderr).slice(-350)}`));
        return;
      }
      resolve({ stdout: String(stdout), stderr: String(stderr) });
    });
  });
}

async function createSynthetic24sMovie(outputPath: string): Promise<void> {
  const filterComplex = [
    'color=c=#1E293B:s=640x360:d=6:r=24,drawbox=x=90:y=60:w=140:h=220:color=#F59E0B@1:t=fill[v0]',
    'color=c=#0F172A:s=640x360:d=6:r=24,drawbox=x=390:y=60:w=140:h=220:color=#38BDF8@1:t=fill[v1]',
    'color=c=#000000:s=640x360:d=4:r=24[v2]',
    'color=c=#27162E:s=640x360:d=8:r=24,drawbox=x=240:y=55:w=160:h=240:color=#F43F5E@1:t=fill[v3]',
    '[v0][v1][v2][v3]concat=n=4:v=1:a=0,format=yuv420p[vout]',
    'sine=frequency=440:sample_rate=48000:duration=6,volume=0.25[a0]',
    'sine=frequency=523:sample_rate=48000:duration=6,volume=0.25[a1]',
    'anullsrc=channel_layout=stereo:sample_rate=48000,atrim=0:4[a2]',
    'sine=frequency=392:sample_rate=48000:duration=8,volume=0.28[a3]',
    '[a0][a1][a2][a3]concat=n=4:v=0:a=1,aformat=channel_layouts=stereo:sample_rates=48000[aout]',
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

function buildLongDenseSrt(): string {
  const lines: string[] = [];
  let idx = 1;
  // Dense dramatic exchange around 45s-75s
  const burstTimes = [45, 47, 49, 51, 53, 56, 59, 62, 65, 68, 71];
  for (const t of burstTimes) {
    const startH = `00:${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')},000`;
    const endT = t + 1;
    const endH = `00:${String(Math.floor(endT / 60)).padStart(2, '0')}:${String(endT % 60).padStart(2, '0')},600`;
    lines.push(`${idx++}\n${startH} --> ${endH}\n¡No abras esa puerta ahora! ¿Me oyes?!`);
  }
  // Sparse lines later up to 240s
  for (const t of [120, 150, 190, 235]) {
    const startH = `00:${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')},000`;
    const endT = t + 2;
    const endH = `00:${String(Math.floor(endT / 60)).padStart(2, '0')}:${String(endT % 60).padStart(2, '0')},500`;
    lines.push(`${idx++}\n${startH} --> ${endH}\nTodo ha terminado en silencio.`);
  }
  return lines.join('\n\n');
}

describe('CineStudio Pro 3.0 — Viral Motor (Hook A/B, Top 3 Clips, SFX, Cover PNG & Dialogue Peaks)', () => {
  let tmpRoot = '';
  let synthMoviePath = '';

  beforeAll(async () => {
    tmpRoot = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'cinestudio-viral-motor-'));
    synthMoviePath = path.join(tmpRoot, 'synth_24s.mp4');
    await createSynthetic24sMovie(synthMoviePath);
  }, 60_000);

  afterAll(async () => {
    if (tmpRoot && fs.existsSync(tmpRoot)) {
      await fs.promises.rm(tmpRoot, { recursive: true, force: true }).catch(() => {});
    }
  });

  it('validates & parses V3 viralClips[], alternateHook, revealComment and exportProfile without breaking compatibility', () => {
    const v3ViralScript: CineStudioV3Script = {
      schemaVersion: '3.0',
      movie: 'El Misterio del Tiempo',
      year: 2025,
      language: 'es-ES',
      export: {
        resolution: '720x1280',
        exportProfile: 'viral_growth_55s',
        endingMode: 'cliffhanger_cut',
        cliffhangerMode: 'metadata',
        hideMovieTitleInSeo: true,
        separateParts: true,
        includeCombinedVideo: false,
      },
      parts: [
        {
          part: 1,
          hookTitle: 'Nadie esperaba lo que escondía la caja',
          alternateHook: {
            hookTitle: 'Abrió la caja prohibida y perdió todo',
            text: 'Solo tenía tres segundos para decidir si abría la caja antes de que sonara la alarma.',
            emotion: 'urgency',
            emphasisWords: ['tres', 'alarma'],
            visuals: [
              {
                start: '00:00:01.000',
                end: '00:00:05.000',
                camera: 'zoom_in',
                framing: 'smart_crop',
                verification: { status: 'unverified', referenceIds: [] },
              },
            ],
          },
          segments: [
            {
              id: 'p1_s1',
              type: 'narrator',
              text: 'Todo comenzó cuando encontró la llave dorada bajo el suelo.',
              emotion: 'intrigue',
              visuals: [
                {
                  start: '00:00:00.500',
                  end: '00:00:05.000',
                  camera: 'slow_zoom',
                  framing: 'smart_crop',
                  verification: { status: 'unverified', referenceIds: [] },
                },
              ],
            },
            {
              id: 'p1_s2',
              type: 'clip',
              start: '00:00:06.200',
              end: '00:00:11.000',
              dialogue: 'No tenemos otra salida.',
              framing: 'smart_crop',
              verification: { status: 'unverified', referenceIds: [] },
            },
          ],
          cliffhanger: 'Pero la puerta se cerró desde fuera.',
          tiktok: {
            description: 'La decisión más peligrosa de su vida en menos de un minuto.',
            hashtags: ['#cine', '#suspense', '#viral', '#fyp', '#storytime'],
            pinnedComment: '¿Habrías abierto la caja o hubieras escapado?',
            revealComment: 'Título de la película: El Misterio del Tiempo (2025).',
          },
        },
      ],
      viralClips: [
        {
          id: 'vc_1',
          rank: 1,
          title: 'La trampa en el sótano',
          viralAngle: 'Tensión máxima',
          hookTitle: 'Nadie sobrevivió a esa llamada',
          cuts: [
            {
              start: '00:00:06.200',
              end: '00:00:11.500',
              dialogue: '¡Corre antes de que apague las luces!',
              playbackRate: 1.04,
              verification: { status: 'unverified', referenceIds: [] },
            },
            {
              start: '00:00:16.500',
              end: '00:00:22.000',
              dialogue: 'Ya es demasiado tarde para volver atrás.',
              playbackRate: 1.04,
              verification: { status: 'unverified', referenceIds: [] },
            },
          ],
          endingMode: 'peak_cut',
          tiktok: {
            description: 'Esta escena sin contexto te deja sin aire.',
            hashtags: ['#escena', '#suspense', '#cine', '#viral', '#tiktok'],
            pinnedComment: '¿Qué habrías hecho en su lugar?',
            revealComment: 'Película: El Misterio del Tiempo.',
          },
        },
      ],
    };

    const validation = validateCineStudioV3Script(v3ViralScript, {
      sourceDurationSec: 24,
      hasVisualReferencePack: false,
      strictUnknownProperties: true,
    });
    expect(validation.valid).toBe(true);
    expect(validation.issues.filter((i) => i.severity === 'error')).toHaveLength(0);

    const parsed = parseExternalRecapScriptJson(JSON.stringify(v3ViralScript));
    expect(parsed.exportProfile).toBe('viral_growth_55s');
    expect(parsed.endingMode).toBe('cliffhanger_cut');
    expect(parsed.hideMovieTitleInSeo).toBe(true);
    expect(parsed.parts[0].alternateHook?.hookTitle).toBe('Abrió la caja prohibida y perdió todo');
    expect(parsed.parts[0].tiktok?.revealComment).toContain('El Misterio del Tiempo');
    expect(parsed.viralClips).toHaveLength(1);
    expect(parsed.viralClips?.[0].cuts).toHaveLength(2);

    const prompt = buildCineStudioV3MasterPrompt({
      title: 'El Misterio del Tiempo',
      year: '2025',
      partCount: 4,
      exportProfile: 'viral_growth_55s',
      includeViralClips: true,
      viralClipCount: 3,
      includeHookB: true,
      hideMovieTitleInSeo: true,
      targetPartDurationSec: 55,
      lang: 'ES',
      hasVisualRefPack: false,
    });
    expect(prompt).toContain('viralClips');
    expect(prompt).toContain('alternateHook');
    expect(prompt).toContain('revealComment');
    expect(prompt).toContain('50–60');
  });

  it('extracts SRT dialogue peaks and embeds them into async LightPack Markdown without 127.0.0.1 leaks', async () => {
    const denseSrt = buildLongDenseSrt();
    const cues = parseSrtCuesRobust(denseSrt);
    const peaks = extractSrtDialoguePeaks(cues, { durationSec: 240, maxPeaks: 5 });
    expect(peaks.length).toBeGreaterThanOrEqual(1);
    expect(peaks[0].startSec).toBeGreaterThanOrEqual(40);
    expect(peaks[0].startSec).toBeLessThanOrEqual(75);
    expect(peaks[0].cueCount).toBeGreaterThanOrEqual(3);

    const mdPack = await buildLightweightScriptPackMarkdownAsync({
      title: 'Prueba Viral',
      year: '2025',
      lang: 'ES',
      partCount: 4,
      exportProfile: 'viral_growth_55s',
      includeViralClips: true,
      viralClipCount: 3,
      includeHookB: true,
      hideMovieTitleInSeo: true,
      targetPartDurationSec: 55,
      durationMs: 240_000,
      fps: 24,
      srtText: denseSrt,
      sourcePathOrUrl: synthMoviePath,
      publicBaseUrl: 'https://riffantv.duckdns.org',
    });

    expect(mdPack.markdown).toContain('dialoguePeaks');
    expect(mdPack.markdown).toContain('viral_growth_55s');
    expect(mdPack.markdown).toContain('viralClips');
    expect(mdPack.markdown).not.toContain('127.0.0.1:3000');
  });

  it('synthesizes SFX assets, checks frame health, renders standalone viral clip & exports PNG cover', async () => {
    const sfx = await ensureCineStudioSfxAssets();
    expect(fs.existsSync(sfx.hookBoomPath)).toBe(true);
    expect(fs.existsSync(sfx.whooshPath)).toBe(true);
    expect(fs.existsSync(sfx.riserPath)).toBe(true);
    expect(fs.statSync(sfx.hookBoomPath).size).toBeGreaterThan(1000);

    const brightHealth = await probeSceneFrameHealth(synthMoviePath, 1.0);
    const darkHealth = await probeSceneFrameHealth(synthMoviePath, 13.0);
    expect(brightHealth.yavg ?? 0).toBeGreaterThan(25);
    expect(darkHealth.yavg ?? 99).toBeLessThan(20);

    const vcOutPath = path.join(tmpRoot, 'standalone_viral_01.mp4');
    const vcRes = await renderViralClipStandalone({
      clip: {
        id: 'vc_standalone',
        rank: 1,
        title: 'Escena explosiva',
        viralAngle: 'Tensión',
        hookTitle: 'Nadie esperaba esto',
        cuts: [
          {
            startSec: 0.5,
            endSec: 5.5,
            dialogue: '¡Cuidado con esa caja!',
            playbackRate: 1.04,
          },
          {
            startSec: 16.5,
            endSec: 21.5,
            dialogue: 'Ya no hay salida posible.',
            playbackRate: 1.04,
          },
        ],
        endingMode: 'peak_cut',
      },
      project: {
        id: 'csp_vc_standalone',
        title: 'Standalone Test',
        preferLang: 'ES',
        partCount: 1,
        targetDurationMin: 4,
        aspectRatio: '9:16',
        resolution: '720p',
        narrativeStyle: 'viral_fast',
        spoilerFree: true,
        colorGrade: 'none',
        subtitlePreset: 'viral_karaoke',
        reframeMode: 'smart_pan',
        introCardEnabled: false,
        watermarkEnabled: false,
        watermarkText: '',
        musicMood: 'none',
        musicVolume: 0,
        duckingEnabled: true,
        narrationEnabled: false,
        voiceProvider: 'edge',
        voiceId: 'es-ES-AlvaroNeural',
        voiceRate: 1.08,
        exportDualVertical: false,
        sfxEnabled: true,
        sfxVolume: 0.28,
        exportQualityProfile: 'light',
        status: 'ready',
        progressPct: 100,
        statusMessage: 'ok',
        candidatePool: [],
        scenes: [],
        outputs: { parts: [] },
        createdAt: Date.now(),
        updatedAt: Date.now(),
      },
      sourceUrl: synthMoviePath,
      headersArgs: [],
      hlsTimeline: null,
      dialogueCues: [],
      workDir: path.join(tmpRoot, 'vc_work'),
      outputPath: vcOutPath,
    });
    expect(vcRes.ok).toBe(true);
    expect(vcRes.width).toBe(720);
    expect(vcRes.height).toBe(1280);
    expect(vcRes.durationSec).toBeGreaterThan(3.0);

    const coverPngPath = path.join(tmpRoot, 'cover_part_01.png');
    const coverOk = await extractCoverFrameWithBannerPng({
      mp4Path: vcOutPath,
      outputPngPath: coverPngPath,
      hookTitle: 'Nadie esperaba esto',
      partNumber: 1,
      totalParts: 4,
      preferLang: 'ES',
    });
    expect(coverOk).toBe(true);
    const pngBytes = fs.readFileSync(coverPngPath);
    expect(pngBytes.length).toBeGreaterThan(2048);
    expect(pngBytes.subarray(0, 4).toString('hex')).toBe('89504e47');
  }, 60_000);

  it('renders Part 1 with cached tail, builds Hook B via cached tail, exports Cover PNG, renders Viral Clip, and organizes ZIP folders', async () => {
    const v3Script: CineStudioV3Script = {
      schemaVersion: '3.0',
      movie: 'Motor Viral E2E',
      year: 2026,
      language: 'es-ES',
      export: {
        resolution: '720x1280',
        qualityProfile: 'light',
        exportProfile: 'viral_growth_55s',
        endingMode: 'cliffhanger_cut',
        hideMovieTitleInSeo: true,
        separateParts: true,
        includeCombinedVideo: false,
        generateZip: true,
      },
      parts: [
        {
          part: 1,
          hookTitle: 'Gancho A explosivo',
          alternateHook: {
            hookTitle: 'Gancho B alternativo A/B',
            text: '¿Qué harías si quedaran tres segundos?',
            emotion: 'urgency',
            visuals: [
              {
                start: '00:00:00.500',
                end: '00:00:05.000',
                camera: 'zoom_in',
                framing: 'smart_crop',
                verification: { status: 'unverified', referenceIds: [] },
              },
            ],
          },
          segments: [
            {
              id: 'p1_s1',
              type: 'clip',
              start: '00:00:00.500',
              end: '00:00:05.000',
              dialogue: 'Escena de apertura.',
              framing: 'smart_crop',
              verification: { status: 'unverified', referenceIds: [] },
            },
            {
              id: 'p1_s2',
              type: 'clip',
              start: '00:00:06.500',
              end: '00:00:11.000',
              dialogue: 'Segunda escena para la cola.',
              framing: 'smart_crop',
              verification: { status: 'unverified', referenceIds: [] },
            },
          ],
          tiktok: {
            description: 'Resumen viral de prueba.',
            hashtags: ['#cine', '#viral', '#fyp', '#suspense', '#resumen'],
            pinnedComment: '¿Qué opinas?',
            revealComment: 'Título: Motor Viral E2E.',
          },
        },
      ],
      viralClips: [
        {
          id: 'vc_1',
          rank: 1,
          title: 'Clímax en el sótano',
          viralAngle: 'Shock',
          hookTitle: 'No mires atrás',
          cuts: [
            {
              start: '00:00:16.500',
              end: '00:00:22.500',
              dialogue: 'Momento clave del clímax.',
              playbackRate: 1.04,
              verification: { status: 'unverified', referenceIds: [] },
            },
          ],
          endingMode: 'peak_cut',
          tiktok: {
            description: 'Clip viral independiente.',
            hashtags: ['#escena', '#cine', '#viral', '#fyp', '#thriller'],
            pinnedComment: '¿Lo viste venir?',
            revealComment: 'Película: Motor Viral E2E.',
          },
        },
      ],
    };

    let projectId = '';
    try {
      const proj = await analyzeAndCreateCineStudioProject(
        {
          title: 'Motor Viral E2E',
          preferLang: 'ES',
          partCount: 1,
          resolution: '720x1280',
          aspectRatio: '9:16',
          reframeMode: 'smart_pan',
          exportQualityProfile: 'light',
          exportProfile: 'viral_growth_55s',
          narrationEnabled: false,
          musicMood: 'none',
          introCardEnabled: false,
          externalScriptJson: JSON.stringify(v3Script),
        },
        { internalLocalFilePath: synthMoviePath }
      );
      projectId = proj.id;

      await startCineStudioProjectRender(projectId);
      let done = await getCineStudioProject(projectId);
      const deadline = Date.now() + 90_000;
      while (done && done.status === 'rendering' && Date.now() < deadline) {
        await new Promise((r) => setTimeout(r, 300));
        done = await getCineStudioProject(projectId);
      }
      expect(done?.status).toBe('completed');
      expect(done?.outputs.parts).toHaveLength(1);

      expect(resolveSafeProjectFilePath(projectId, 'part-1_tail.mp4')).toBeNull();
      const tailPath = path.join(getCineStudioProjectDir(projectId), 'part-1_tail.mp4');
      expect(fs.existsSync(tailPath)).toBe(true);

      // Fast Hook B render reusing cached tail
      const hookBRes = await renderProjectPartHookB(projectId, 1);
      expect(hookBRes).toBeTruthy();
      expect(hookBRes?.usedCachedTail).toBe(true);
      expect(hookBRes?.part.hookBVideoUrl).toContain('part-1-hookb.mp4');
      const hookBPath = resolveSafeProjectFilePath(projectId, 'part-1-hookb.mp4') ?? '';
      expect(fs.existsSync(hookBPath)).toBe(true);
      const hookBCheck = await verifyRenderedMp4Integrity(hookBPath, 1.5);
      expect(hookBCheck.ok).toBe(true);

      // Cover PNG export
      const coverRes = await exportProjectPartCoverPng(projectId, 1);
      expect(coverRes?.coverPngUrl).toContain('cover-part-1.png');
      const coverPath = resolveSafeProjectFilePath(projectId, 'cover-part-1.png') ?? '';
      expect(fs.existsSync(coverPath)).toBe(true);

      // Viral clip render
      const vcRes = await renderProjectViralClips(projectId, 'vc_1');
      expect(vcRes?.rendered).toHaveLength(1);
      expect(vcRes?.rendered[0].videoUrl).toContain('viral-clip-1.mp4');

      // Organized ZIP structure (/resumen/ + /clips_virales/)
      const zipOut = await buildCineStudioProjectZip(projectId);
      expect(zipOut).toBeTruthy();
      const zip = await JSZip.loadAsync(zipOut ? zipOut.buffer : Buffer.alloc(0));
      const names = Object.keys(zip.files);
      expect(names.some((n) => n.includes('/resumen/') && n.endsWith('.mp4'))).toBe(true);
      expect(names.some((n) => n.includes('/resumen/') && n.includes('HookB.mp4'))).toBe(true);
      expect(names.some((n) => n.includes('/resumen/') && n.endsWith('.png'))).toBe(true);
      expect(names.some((n) => n.includes('/clips_virales/') && n.endsWith('.mp4'))).toBe(true);
      expect(names.some((n) => n.endsWith('/qa_report.json'))).toBe(true);
      expect(names.some((n) => n.endsWith('/tiktok_seo.json'))).toBe(true);
    } finally {
      if (projectId) {
        await deleteCineStudioProject(projectId).catch(() => {});
      }
    }
  }, 150_000);
});
