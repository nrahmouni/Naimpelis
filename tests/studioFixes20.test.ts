import { execFile } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { FFMPEG_BIN } from '../server/routes/proxies/proxyUtils';
import { FFPROBE_BIN } from '../server/services/clipFfmpegRenderer';
import {
  signStudioSessionToken,
  verifyStudioSessionToken,
} from '../server/services/creatorStudioAuth';
import {
  analyzeStudioClipSource,
  captureLiveMomentToStudio,
  deleteStudioAsset,
  getStudioAssetFile,
  mapThumbnailsWithTimestamps,
  renderStudioTimelineProject,
  resolveColorGradeFilter,
  saveUploadedStudioAsset,
} from '../server/services/creatorStudioService';
import {
  ensureWavHeaderBuffer,
  isHlsCandidateUrl,
  renderSceneSegmentFast,
} from '../server/services/movieRecapService';
import { COLOR_GRADE_CSS } from '../src/components/studio/studioTypes';

function runExec(
  bin: string,
  args: string[],
  timeoutMs = 25_000
): Promise<{ code: number; stdout: string; stderr: string }> {
  return new Promise((resolve) => {
    execFile(bin, args, { timeout: timeoutMs }, (err, stdout, stderr) => {
      if (err) {
        const e = err as Error & { code?: number };
        resolve({
          code: typeof e.code === 'number' ? e.code : 1,
          stdout: String(stdout || ''),
          stderr: String(stderr || err.message || ''),
        });
        return;
      }
      resolve({ code: 0, stdout: String(stdout || ''), stderr: String(stderr || '') });
    });
  });
}

async function startFixtureServer(
  handler: (req: http.IncomingMessage, res: http.ServerResponse) => void
): Promise<{ origin: string; close: () => Promise<void> }> {
  const server = http.createServer(handler);
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => resolve());
  });
  const addr = server.address();
  const port = typeof addr === 'object' && addr ? addr.port : 0;
  return {
    origin: `http://127.0.0.1:${port}`,
    close: () => new Promise<void>((resolve) => server.close(() => resolve())),
  };
}

describe('Studio 20 Fixes — Unit & Real-FFmpeg Verification', () => {
  let tmpDir = '';
  let sampleMp4Path = '';
  let sampleMp4Buf = Buffer.alloc(0);
  let sampleWavBuf = Buffer.alloc(0);
  const createdAssetIds: string[] = [];

  beforeAll(async () => {
    tmpDir = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'riffan-studio-fixes20-'));
    sampleMp4Path = path.join(tmpDir, 'sample_12s.mp4');
    const wavPath = path.join(tmpDir, 'bgm_6s.wav');

    // Real 12s H.264 + audible 440Hz AAC MP4
    const mp4Res = await runExec(FFMPEG_BIN, [
      '-y',
      '-f',
      'lavfi',
      '-i',
      'testsrc=size=640x360:rate=25:duration=12',
      '-f',
      'lavfi',
      '-i',
      'sine=frequency=440:sample_rate=44100:duration=12',
      '-c:v',
      'libx264',
      '-preset',
      'ultrafast',
      '-g',
      '25',
      '-pix_fmt',
      'yuv420p',
      '-c:a',
      'aac',
      '-b:a',
      '96k',
      '-movflags',
      '+faststart',
      sampleMp4Path,
    ]);
    expect(mp4Res.code).toBe(0);
    sampleMp4Buf = await fs.promises.readFile(sampleMp4Path);

    // Real audible 6s WAV for BGM amix check
    const wavRes = await runExec(FFMPEG_BIN, [
      '-y',
      '-f',
      'lavfi',
      '-i',
      'sine=frequency=330:sample_rate=44100:duration=6',
      '-ac',
      '2',
      wavPath,
    ]);
    expect(wavRes.code).toBe(0);
    sampleWavBuf = await fs.promises.readFile(wavPath);
  }, 40_000);

  afterAll(async () => {
    for (const id of createdAssetIds) {
      await deleteStudioAsset(id).catch(() => {});
    }
    if (tmpDir) {
      await fs.promises.rm(tmpDir, { recursive: true, force: true }).catch(() => {});
    }
  });

  it('persists fallback session HMAC secret file cleanly when CREATOR_STUDIO_SECRET env is absent', () => {
    const now = Date.now();
    const token = signStudioSessionToken({
      sub: 'uid-owner',
      email: 'naimrahmouni1998@gmail.com',
      name: 'Naim',
      scope: 'creator-studio',
      iat: now,
      exp: now + 60_000,
    });
    expect(verifyStudioSessionToken(token)?.sub).toBe('uid-owner');

    const studioDir =
      process.env.CREATOR_STUDIO_DIR || path.join(os.tmpdir(), 'riffantv-creator-studio');
    if (!process.env.CREATOR_STUDIO_SECRET) {
      const secretFile = path.join(studioDir, '.studio-session-secret');
      expect(fs.existsSync(secretFile)).toBe(true);
      expect(fs.readFileSync(secretFile, 'utf8').trim().length).toBeGreaterThanOrEqual(32);
    }
  });

  it('prepends valid RIFF PCM WAV header for raw audio/L16 TTS bytes and preserves existing RIFF headers', () => {
    const rawPcm = Buffer.alloc(4800, 1); // 0.1s of 24kHz 16-bit mono PCM
    const wrapped = ensureWavHeaderBuffer(rawPcm, 'audio/L16;codec=pcm;rate=24000');
    expect(wrapped.subarray(0, 4).toString('ascii')).toBe('RIFF');
    expect(wrapped.subarray(8, 12).toString('ascii')).toBe('WAVE');
    expect(wrapped.readUInt32LE(24)).toBe(24000);
    expect(wrapped.length).toBe(44 + rawPcm.length);

    const alreadyWav = ensureWavHeaderBuffer(sampleWavBuf, 'audio/wav');
    expect(alreadyWav.equals(sampleWavBuf)).toBe(true);
  });

  it('classifies HLS vs direct VOD URLs accurately (including /api/vod-manifest)', () => {
    expect(isHlsCandidateUrl('https://cdn.example.com/master.m3u8?t=1')).toBe(true);
    expect(isHlsCandidateUrl('/api/hls-proxy?url=https%3A%2F%2Fa.b%2Fc.m3u8')).toBe(true);
    expect(isHlsCandidateUrl('/api/vod-manifest?id=123')).toBe(true);
    expect(isHlsCandidateUrl('https://cdn.example.com/movie.mp4?token=abc')).toBe(false);
    expect(isHlsCandidateUrl('/api/providers/vod/1/movie.mp4')).toBe(false);
  });

  it('maintains parity between CSS monitor filters and FFmpeg export color grades', () => {
    expect(resolveColorGradeFilter('natural')).toBe('');
    expect(resolveColorGradeFilter('cinema')).toContain('contrast=1.12');
    expect(resolveColorGradeFilter('cinema')).toContain('saturation=1.16');
    expect(resolveColorGradeFilter('vivid_sport')).toContain('saturation=1.28');
    expect(resolveColorGradeFilter('noir')).toContain('hue=s=0');

    expect(COLOR_GRADE_CSS.natural).toBe('none');
    expect(COLOR_GRADE_CSS.cinema).toContain('contrast(1.12)');
    expect(COLOR_GRADE_CSS.cinema).toContain('saturate(1.16)');
    expect(COLOR_GRADE_CSS.vivid_sport).toContain('saturate(1.28)');
    expect(COLOR_GRADE_CSS.noir).toContain('grayscale(1)');
  });

  it('recovers from transient HTTP 502 via local range relay retry in renderSceneSegmentFast', async () => {
    let requestCount = 0;
    const srv = await startFixtureServer((req, res) => {
      requestCount += 1;
      // Inject a transient 502 on the very first request to prove relay retry recovers cleanly
      if (requestCount === 1) {
        res.writeHead(502, { 'Content-Type': 'text/plain' });
        res.end('Transient 502 Bad Gateway');
        return;
      }
      const range = req.headers.range;
      if (range) {
        const m = range.match(/bytes=(\d+)-(\d*)/);
        const start = m ? Number(m[1]) : 0;
        const end =
          m && m[2] ? Math.min(sampleMp4Buf.length - 1, Number(m[2])) : sampleMp4Buf.length - 1;
        const chunk = sampleMp4Buf.subarray(start, end + 1);
        res.writeHead(206, {
          'Content-Type': 'video/mp4',
          'Accept-Ranges': 'bytes',
          'Content-Range': `bytes ${start}-${end}/${sampleMp4Buf.length}`,
          'Content-Length': String(chunk.length),
        });
        res.end(chunk);
        return;
      }
      res.writeHead(200, {
        'Content-Type': 'video/mp4',
        'Accept-Ranges': 'bytes',
        'Content-Length': String(sampleMp4Buf.length),
      });
      res.end(sampleMp4Buf);
    });

    try {
      const outScene = path.join(tmpDir, 'scene_retry_recovered.mp4');
      await renderSceneSegmentFast({
        streamUrl: `${srv.origin}/movie.mp4`,
        headersArgs: [],
        hlsTimeline: null,
        speedMode: 'turbo',
        aspectRatio: '16:9',
        startSec: 2,
        durationSec: 4,
        outputPath: outScene,
        workDir: tmpDir,
        badgeText: 'Acto 1/3 · Inicio',
      });

      expect(requestCount).toBeGreaterThanOrEqual(2);
      expect(fs.existsSync(outScene)).toBe(true);
      const decodeRes = await runExec(FFMPEG_BIN, ['-v', 'error', '-i', outScene, '-f', 'null', '-']);
      expect(decodeRes.code).toBe(0);
      expect(decodeRes.stderr.trim()).toBe('');
    } finally {
      await srv.close();
    }
  }, 30_000);

  it('captures direct MP4 live stream fallback cleanly with captureLiveMomentToStudio', async () => {
    const srv = await startFixtureServer((req, res) => {
      const range = req.headers.range;
      if (range) {
        const m = range.match(/bytes=(\d+)-(\d*)/);
        const start = m ? Number(m[1]) : 0;
        const end =
          m && m[2] ? Math.min(sampleMp4Buf.length - 1, Number(m[2])) : sampleMp4Buf.length - 1;
        const chunk = sampleMp4Buf.subarray(start, end + 1);
        res.writeHead(206, {
          'Content-Type': 'video/mp4',
          'Accept-Ranges': 'bytes',
          'Content-Range': `bytes ${start}-${end}/${sampleMp4Buf.length}`,
          'Content-Length': String(chunk.length),
        });
        res.end(chunk);
        return;
      }
      res.writeHead(200, {
        'Content-Type': 'video/mp4',
        'Content-Length': String(sampleMp4Buf.length),
      });
      res.end(sampleMp4Buf);
    });

    try {
      const captured = await captureLiveMomentToStudio({
        streamUrl: `${srv.origin}/live_feed.mp4`,
        durationSec: 10,
        aspectRatio: '16:9',
        title: 'Direct MP4 Moment',
        allowLoopbackForTest: true,
      });
      createdAssetIds.push(captured.id);
      expect(captured.kind).toBe('goal_capture');
      expect(captured.sizeBytes).toBeGreaterThan(1024);
      expect(captured.hasPoster).toBe(true);
    } finally {
      await srv.close();
    }
  }, 30_000);

  it('maps clip filmstrip thumbnails with timestamps and analyzes uploaded MP4 cleanly', async () => {
    const mapped = mapThumbnailsWithTimestamps(['data:image/jpeg;base64,a', 'data:image/jpeg;base64,b'], 10);
    expect(mapped).toEqual([
      { timeSec: 2.5, dataUrl: 'data:image/jpeg;base64,a' },
      { timeSec: 7.5, dataUrl: 'data:image/jpeg;base64,b' },
    ]);

    const uploadedVideo = await saveUploadedStudioAsset({
      buffer: sampleMp4Buf,
      title: 'Clip Test Analysis',
      mimeType: 'video/mp4',
      originalExt: 'mp4',
    });
    createdAssetIds.push(uploadedVideo.id);

    const analysis = await analyzeStudioClipSource({
      sourceKind: 'studio',
      sourceId: uploadedVideo.id,
    });
    expect(analysis.durationSec).toBeGreaterThanOrEqual(10);
    expect(analysis.thumbnails.length).toBeGreaterThan(0);
    expect(typeof analysis.thumbnails[0].timeSec).toBe('number');
    expect(analysis.thumbnails[0].dataUrl.startsWith('data:image/jpeg;base64,')).toBe(true);
  }, 30_000);

  it('rejects missing studio clip IDs before FFmpeg and renders 2.2s intro card + non-crushed BGM amix', async () => {
    await expect(
      renderStudioTimelineProject({
        title: 'Missing Test',
        aspectRatio: '16:9',
        resolution: '576p',
        cropMode: 'letterbox',
        transition: 'cut',
        watermark: false,
        loudnorm: false,
        clips: [
          {
            sourceKind: 'studio',
            sourceId: 'nonexistent_clip_9999',
            label: 'Clip Borrado',
            inSec: 0,
            outSec: 4,
            speed: 1,
            colorGrade: 'natural',
            overlayTitle: '',
            subtitleText: '',
            volume: 1,
          },
        ],
      })
    ).rejects.toThrow(/Faltan archivos en Biblioteca/);

    const videoAsset = await saveUploadedStudioAsset({
      buffer: sampleMp4Buf,
      title: 'Clip Export Src',
      mimeType: 'video/mp4',
      originalExt: 'mp4',
    });
    createdAssetIds.push(videoAsset.id);

    const audioAsset = await saveUploadedStudioAsset({
      buffer: sampleWavBuf,
      title: 'BGM Audible WAV',
      mimeType: 'audio/wav',
      originalExt: 'wav',
    });
    createdAssetIds.push(audioAsset.id);

    const exported = await renderStudioTimelineProject({
      title: 'Proyecto 2.2s Intro BGM',
      aspectRatio: '16:9',
      resolution: '576p',
      cropMode: 'letterbox',
      transition: 'cut',
      watermark: false,
      loudnorm: false,
      introTitleCard: 'TITULO INTRO TEST',
      audioTrackAssetId: audioAsset.id,
      audioMixVolume: 0.65,
      clips: [
        {
          sourceKind: 'studio',
          sourceId: videoAsset.id,
          label: 'Escena 1',
          inSec: 1,
          outSec: 5,
          speed: 1,
          colorGrade: 'cinema',
          overlayTitle: 'GOL EN DIRECTO',
          subtitleText: 'Remate imparable a la escuadra',
          volume: 1,
        },
      ],
    });
    createdAssetIds.push(exported.id);

    // 4s trimmed clip + 2.2s intro slate = ~6.2s
    expect(exported.durationSec).toBeGreaterThanOrEqual(5);

    const foundExport = await getStudioAssetFile(exported.id);
    expect(foundExport).not.toBeNull();
    const outMp4Path = foundExport!.filePath;
    expect(fs.existsSync(outMp4Path)).toBe(true);

    // Full decode & volumedetect sanity check (must not be crushed silent by amix)
    const volRes = await runExec(FFMPEG_BIN, [
      '-v',
      'info',
      '-i',
      outMp4Path,
      '-af',
      'volumedetect',
      '-f',
      'null',
      '-',
    ]);
    expect(volRes.code).toBe(0);
    const meanMatch = volRes.stderr.match(/mean_volume:\s*([-\d.]+)\s*dB/i);
    expect(meanMatch).not.toBeNull();
    expect(Number(meanMatch![1])).toBeGreaterThan(-40);
  }, 45_000);
});
