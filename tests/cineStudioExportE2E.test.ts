import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import express from 'express';
import http from 'http';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { spawnSync } from 'child_process';
import { registerCineStudioRoutes } from '../server/routes/cineStudioRoutes.ts';
import {
  analyzeAndCreateCineStudioProject,
  deleteCineStudioProject,
  getCineStudioProject,
} from '../server/services/cineStudioProjectService.ts';
import { runTechnicalPartQc } from '../server/services/cineStudioEngine.ts';
import type { CineStudioProject } from '../shared/cineStudioTypes.ts';

function generateSyntheticMovie(outputPath: string, durationSec: number): boolean {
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

describe('CineStudio Pro MP4 Export E2E (3 parts + Re-render P1 + Downloads + Explicit Errors)', () => {
  let tmpDir = '';
  let synthVideoPath = '';
  let server: http.Server | null = null;
  let baseUrl = '';
  const createdIds: string[] = [];

  beforeAll(async () => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cinestudio-export-e2e-'));
    synthVideoPath = path.join(tmpDir, 'synthetic_movie.mp4');
    const ok = generateSyntheticMovie(synthVideoPath, 26);
    if (!ok) {
      throw new Error('FFmpeg failed to generate synthetic test movie');
    }

    const app = express();
    app.use(express.json({ limit: '5mb' }));
    registerCineStudioRoutes(app);

    server = http.createServer(app);
    await new Promise<void>((resolve) => {
      server!.listen(0, '127.0.0.1', () => resolve());
    });
    const addr = server.address();
    if (!addr || typeof addr === 'string') {
      throw new Error('Failed to bind ephemeral HTTP port');
    }
    baseUrl = `http://127.0.0.1:${addr.port}`;
  }, 30_000);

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

  async function waitForRenderCompletion(projectId: string, timeoutMs = 120_000): Promise<{
    project: CineStudioProject;
    sawPerPartProgress: boolean;
  }> {
    const deadline = Date.now() + timeoutMs;
    let sawPerPartProgress = false;
    while (Date.now() < deadline) {
      const res = await fetch(`${baseUrl}/api/cinestudio/projects/${encodeURIComponent(projectId)}`);
      expect(res.ok).toBe(true);
      const data = (await res.json()) as { project: CineStudioProject };
      const proj = data.project;
      if (proj.partRenderProgress && proj.partRenderProgress.length > 0) {
        sawPerPartProgress = true;
      }
      if (proj.status === 'completed' || proj.status === 'failed' || proj.status === 'cancelled') {
        return { project: proj, sawPerPartProgress };
      }
      await new Promise((r) => setTimeout(r, 300));
    }
    throw new Error(`Timed out waiting for render of ${projectId}`);
  }

  it('exports all 3 MP4 parts with overlapping shots + unverified lightweight refs, enables individual HTTP downloads, and supports Re-render P1', async () => {
    // Reproduces real lightweight external V3 JSON: editorialEvidence=true, unverified/research_inferred shots,
    // multi-visual narrator block, and intentional slight source overlap between shots.
    const v3Script = {
      schemaVersion: '3.0',
      movie: 'Export E2E Test Movie',
      language: 'es',
      sourceReference: {
        mode: 'lightweight_research',
        hasVisualReferencePack: false,
      },
      qualityGate: {
        strictChronology: true,
        requireVerifiedFrames: false,
      },
      parts: [
        {
          part: 1,
          hookTitle: 'Parte 1 · El comienzo',
          targetDuration: 65,
          segments: [
            {
              id: 'p1_n1',
              type: 'narrator',
              text: 'Todo empieza en un instante decisivo.',
              emotion: 'intrigue',
              visuals: [
                {
                  start: '00:00:01.000',
                  end: '00:00:03.500',
                  camera: 'slow_zoom',
                  framing: 'smart_pan',
                  verification: { status: 'research_inferred', referenceIds: [] },
                },
                {
                  start: '00:00:04.500',
                  end: '00:00:06.500',
                  camera: 'static',
                  framing: 'smart_pan',
                  verification: { status: 'srt_inferred', referenceIds: [] },
                },
              ],
            },
            {
              id: 'p1_c1',
              type: 'clip',
              // Intentionally overlaps p1_n1's second visual slightly (warning, NOT a fatal blocker!)
              start: '00:00:05.500',
              end: '00:00:08.500',
              dialogue: 'Escena clave uno.',
              verification: { status: 'unverified', referenceIds: [] },
            },
          ],
          cliffhanger: 'Pero nadie imaginaba lo que venía después.',
          tiktok: {
            description: 'Parte 1 del resumen.',
            hashtags: ['#cine', '#resumen', '#parte1'],
            pinnedComment: '¿La viste?',
          },
        },
        {
          part: 2,
          hookTitle: 'Parte 2 · El giro',
          targetDuration: 65,
          segments: [
            {
              id: 'p2_n1',
              type: 'narrator',
              text: 'La tensión escala rápidamente.',
              emotion: 'tension',
              visuals: [
                {
                  start: '00:00:09.000',
                  end: '00:00:12.000',
                  camera: 'static',
                  framing: 'smart_pan',
                  verification: { status: 'unverified', referenceIds: [] },
                },
              ],
            },
            {
              id: 'p2_c1',
              type: 'clip',
              start: '00:00:12.200',
              end: '00:00:15.200',
              dialogue: 'Escena clave dos.',
              verification: { status: 'unverified', referenceIds: [] },
            },
          ],
          cliffhanger: 'Todo cambia en el acto final.',
          tiktok: {
            description: 'Parte 2 del resumen.',
            hashtags: ['#cine', '#resumen', '#parte2'],
            pinnedComment: 'Comenta tu teoría.',
          },
        },
        {
          part: 3,
          hookTitle: 'Parte 3 · El desenlace',
          targetDuration: 65,
          segments: [
            {
              id: 'p3_n1',
              type: 'narrator',
              text: 'Así concluye la historia.',
              emotion: 'dramatic',
              visuals: [
                {
                  start: '00:00:16.000',
                  end: '00:00:19.000',
                  camera: 'static',
                  framing: 'smart_pan',
                  verification: { status: 'research_inferred', referenceIds: [] },
                },
              ],
            },
            {
              id: 'p3_c1',
              type: 'clip',
              start: '00:00:19.500',
              end: '00:00:22.500',
              dialogue: 'Escena final.',
              verification: { status: 'unverified', referenceIds: [] },
            },
          ],
          cliffhanger: '¿Qué te pareció el final?',
          tiktok: {
            description: 'Parte final del resumen.',
            hashtags: ['#cine', '#resumen', '#parte3'],
            pinnedComment: 'Deja tu nota del 1 al 10.',
          },
        },
      ],
    };

    const project = await analyzeAndCreateCineStudioProject(
      {
        title: 'Export E2E Test Movie',
        preferLang: 'ES',
        partCount: 3,
        resolution: '720x1280',
        aspectRatio: '9:16',
        reframeMode: 'smart_pan',
        exportQualityProfile: 'light',
        narrationEnabled: false,
        musicMood: 'none',
        introCardEnabled: false,
        editorialEvidence: true,
        externalScriptJson: JSON.stringify(v3Script),
      },
      { internalLocalFilePath: synthVideoPath }
    );
    createdIds.push(project.id);
    expect(project.status).toBe('ready');
    expect(project.scenes).toHaveLength(6);

    // 1. Trigger full 3-part export via real HTTP POST /render
    const renderRes = await fetch(
      `${baseUrl}/api/cinestudio/projects/${encodeURIComponent(project.id)}/render`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      }
    );
    expect(renderRes.status).toBe(202);
    const renderJson = (await renderRes.json()) as { ok: boolean; project: CineStudioProject };
    expect(renderJson.ok).toBe(true);
    expect(renderJson.project.status).toBe('rendering');
    expect(renderJson.project.partRenderProgress).toHaveLength(3);

    const { project: completed, sawPerPartProgress } = await waitForRenderCompletion(project.id);
    expect(sawPerPartProgress).toBe(true);
    expect(completed.status).toBe('completed');
    expect(completed.outputs.parts).toHaveLength(3);
    expect(completed.partRenderProgress?.every((p) => p.status === 'completed' && p.progressPct === 100)).toBe(true);

    // 2. Verify individual HTTP download of all 3 MP4s and validate each MP4 with ffprobe
    const downloadedSizes: number[] = [];
    for (const part of completed.outputs.parts) {
      const dlRes = await fetch(`${baseUrl}${part.videoUrl}`);
      expect(dlRes.status).toBe(200);
      expect(dlRes.headers.get('content-type') || '').toContain('video/mp4');
      const buf = Buffer.from(await dlRes.arrayBuffer());
      expect(buf.length).toBeGreaterThan(10_000);
      downloadedSizes.push(buf.length);

      const savedCopy = path.join(tmpDir, `downloaded_${part.partKey}.mp4`);
      fs.writeFileSync(savedCopy, buf);
      const qc = await runTechnicalPartQc({
        filePath: savedCopy,
        partNumber: part.partIndex + 1,
        expectedWidth: 720,
        expectedHeight: 1280,
        targetLufs: -14,
        maxTruePeakDb: -1.0,
        lufsTolerance: 3.0,
        maxPartSizeMb: 40,
      });
      expect(qc.width).toBe(720);
      expect(qc.height).toBe(1280);
      expect(qc.videoCodec).toBe('h264');
      expect(qc.audioCodec).toBe('aac');
    }

    // 3. Trigger Re-render P1 via real HTTP POST /render { partNumber: 1 }
    const p1BeforeUrl = completed.outputs.parts[0].videoUrl;
    const p1BeforeBuf = Buffer.from(await (await fetch(`${baseUrl}${p1BeforeUrl}`)).arrayBuffer());
    expect(p1BeforeBuf.length).toBeGreaterThan(10_000);

    const rerenderRes = await fetch(
      `${baseUrl}/api/cinestudio/projects/${encodeURIComponent(project.id)}/render`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ partNumber: 1 }),
      }
    );
    expect(rerenderRes.status).toBe(202);
    const rerenderJson = (await rerenderRes.json()) as { ok: boolean; project: CineStudioProject };
    expect(rerenderJson.project.partRenderProgress?.[0]?.status).toBe('queued');
    expect(rerenderJson.project.partRenderProgress?.[1]?.status).toBe('completed');
    expect(rerenderJson.project.partRenderProgress?.[2]?.status).toBe('completed');

    const { project: afterP1 } = await waitForRenderCompletion(project.id);
    expect(afterP1.status).toBe('completed');
    expect(afterP1.outputs.parts).toHaveLength(3);

    // All 3 parts remain downloadable after Re-render P1
    for (let i = 0; i < 3; i += 1) {
      const part = afterP1.outputs.parts[i];
      const dlRes = await fetch(`${baseUrl}${part.videoUrl}`);
      expect(dlRes.status).toBe(200);
      const buf = Buffer.from(await dlRes.arrayBuffer());
      expect(buf.length).toBeGreaterThan(10_000);
      if (i > 0) {
        expect(buf.length).toBe(downloadedSizes[i]);
      }
    }
  }, 150_000);

  it('returns explicit structured HTTP 422 error when Quality Gate blocks a fabricated verification claim', async () => {
    const fabricatedScript = {
      schemaVersion: '3.0',
      movie: 'Fabricated Ref Movie',
      language: 'es',
      sourceReference: {
        mode: 'lightweight_research',
        hasVisualReferencePack: false,
      },
      parts: [
        {
          part: 1,
          hookTitle: 'Parte 1',
          targetDuration: 65,
          segments: [
            {
              id: 'p1_c1',
              type: 'clip',
              start: '00:00:01.000',
              end: '00:00:05.000',
              dialogue: 'Hola.',
              verification: { status: 'frame_verified', referenceIds: ['f_fake_001'] },
            },
          ],
          cliffhanger: 'Fin.',
          tiktok: {
            description: 'Test',
            hashtags: ['#cine'],
            pinnedComment: 'Test',
          },
        },
      ],
    };

    const project = await analyzeAndCreateCineStudioProject(
      {
        title: 'Fabricated Ref Movie',
        preferLang: 'ES',
        partCount: 1,
        resolution: '720x1280',
        aspectRatio: '9:16',
        reframeMode: 'smart_pan',
        exportQualityProfile: 'light',
        narrationEnabled: false,
        musicMood: 'none',
        introCardEnabled: false,
        editorialEvidence: true,
        externalScriptJson: JSON.stringify(fabricatedScript),
      },
      { internalLocalFilePath: synthVideoPath }
    );
    createdIds.push(project.id);

    const res = await fetch(
      `${baseUrl}/api/cinestudio/projects/${encodeURIComponent(project.id)}/render`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      }
    );
    expect(res.status).toBe(422);
    const body = (await res.json()) as {
      ok: boolean;
      code?: string;
      error?: string;
      blockingIssues?: Array<{ code: string }>;
      canOverride?: boolean;
    };
    expect(body.ok).toBe(false);
    expect(body.code).toBe('QUALITY_GATE_BLOCKED');
    expect(body.error).toContain('FABRICATED_VERIFICATION_CLAIM');
    expect(body.blockingIssues?.some((i) => i.code === 'FABRICATED_VERIFICATION_CLAIM')).toBe(true);
    expect(body.canOverride).toBe(false);

    // Ensure project did NOT get stuck in rendering
    const reloaded = await getCineStudioProject(project.id);
    expect(reloaded?.status).toBe('ready');
  }, 60_000);
});
