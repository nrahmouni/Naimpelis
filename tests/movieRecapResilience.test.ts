import { execFile } from 'child_process';
import fs from 'fs';
import http from 'http';
import os from 'os';
import path from 'path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { FFMPEG_BIN } from '../server/routes/proxies/proxyUtils';
import { FFPROBE_BIN } from '../server/services/clipFfmpegRenderer';
import {
  buildOrderedRecapCandidatesFromExtraction,
  buildStreamCandidateFromUrl,
  extractRecapFailureDiagnostics,
  probeRecapStreamCandidateHealth,
  RecapStageError,
  renderSceneSegmentFast,
  renderSceneWithSourceFailover,
  sanitizeUserFacingMovieRecapError,
} from '../server/services/movieRecapService';

function runExec(bin: string, args: string[], timeoutMs = 20_000): Promise<{ code: number; stdout: string; stderr: string }> {
  return new Promise((resolve, reject) => {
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

describe('Movie Recap Resilience, Probe-to-Render Parity & Mobile Studio UI', () => {
  let tmpDir = '';
  let sampleMp4Path = '';
  let sampleMp4Buf = Buffer.alloc(0);
  let sampleTsSegBuf = Buffer.alloc(0);

  beforeAll(async () => {
    tmpDir = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'riffan-recap-resilience-'));
    sampleMp4Path = path.join(tmpDir, 'movie_320s.mp4');
    const tsPath = path.join(tmpDir, 'seg.ts');

    // Generate real fast 310s H.264 + AAC MP4 (fast low-fps black+tone, ~200KB, encodes in <1s)
    const mp4Res = await runExec(FFMPEG_BIN, [
      '-y',
      '-f',
      'lavfi',
      '-i',
      'color=c=0x112244:s=320x180:r=2:d=310',
      '-f',
      'lavfi',
      '-i',
      'anullsrc=r=44100:cl=mono:d=310',
      '-c:v',
      'libx264',
      '-preset',
      'ultrafast',
      '-g',
      '10',
      '-pix_fmt',
      'yuv420p',
      '-c:a',
      'aac',
      '-b:a',
      '32k',
      '-movflags',
      '+faststart',
      sampleMp4Path,
    ]);
    expect(mp4Res.code).toBe(0);
    sampleMp4Buf = await fs.promises.readFile(sampleMp4Path);

    const tsRes = await runExec(FFMPEG_BIN, [
      '-y',
      '-f',
      'lavfi',
      '-i',
      'color=c=0x223355:s=320x180:r=10:d=8',
      '-f',
      'lavfi',
      '-i',
      'anullsrc=r=44100:cl=mono:d=8',
      '-c:v',
      'libx264',
      '-preset',
      'ultrafast',
      '-pix_fmt',
      'yuv420p',
      '-c:a',
      'aac',
      '-b:a',
      '32k',
      '-f',
      'mpegts',
      tsPath,
    ]);
    expect(tsRes.code).toBe(0);
    sampleTsSegBuf = await fs.promises.readFile(tsPath);
  }, 30_000);

  afterAll(async () => {
    if (tmpDir) {
      await fs.promises.rm(tmpDir, { recursive: true, force: true }).catch(() => {});
    }
  });

  it('rejects candidates that pass start byte-range but 403 on mid-file Range seek, with Referer & UA parity', async () => {
    const seenHeaders: Array<{ range?: string; referer?: string; ua?: string }> = [];
    const badSrv = await startFixtureServer((req, res) => {
      const range = req.headers.range;
      seenHeaders.push({
        range: typeof range === 'string' ? range : undefined,
        referer: typeof req.headers.referer === 'string' ? req.headers.referer : undefined,
        ua: typeof req.headers['user-agent'] === 'string' ? req.headers['user-agent'] : undefined,
      });

      if (range) {
        const m = range.match(/bytes=(\d+)-(\d*)/);
        const start = m ? Number(m[1]) : 0;
        const end = m && m[2] ? Math.min(sampleMp4Buf.length - 1, Number(m[2])) : sampleMp4Buf.length - 1;
        // Reject mid-file seeks >= 30% with 403 Forbidden (simulating CDN hotlink/token mid-seek block)
        if (start >= Math.floor(sampleMp4Buf.length * 0.3)) {
          res.writeHead(403, { 'Content-Type': 'text/plain' });
          res.end('403 Forbidden mid-seek');
          return;
        }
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

    const goodSrv = await startFixtureServer((req, res) => {
      // Enforce Referer and custom User-Agent parity
      if (req.headers.referer !== 'https://partner.video.example/watch' || req.headers['user-agent'] !== 'RiffanParityUA/1.0') {
        res.writeHead(403, { 'Content-Type': 'text/plain' });
        res.end('Missing expected Referer/UA');
        return;
      }
      const range = req.headers.range;
      if (range) {
        const m = range.match(/bytes=(\d+)-(\d*)/);
        const start = m ? Number(m[1]) : 0;
        const end = m && m[2] ? Math.min(sampleMp4Buf.length - 1, Number(m[2])) : sampleMp4Buf.length - 1;
        const chunk = sampleMp4Buf.subarray(start, end + 1);
        res.writeHead(206, {
          'Content-Type': 'video/mp4',
          'Accept-Ranges': 'bytes',
          'Content-Range': `bytes ${start}-${end}/${sampleMp4Buf.length}`,
          'Content-Length': String(chunk.length),
        });
        if (req.method === 'HEAD') res.end();
        else res.end(chunk);
        return;
      }
      res.writeHead(200, {
        'Content-Type': 'video/mp4',
        'Accept-Ranges': 'bytes',
        'Content-Length': String(sampleMp4Buf.length),
      });
      if (req.method === 'HEAD') res.end();
      else res.end(sampleMp4Buf);
    });

    try {
      const badCand = buildStreamCandidateFromUrl(`${badSrv.origin}/in-time.mp4`, 'ES', {
        Referer: 'https://partner.video.example/watch',
        'User-Agent': 'RiffanParityUA/1.0',
      })!;
      const badHealth = await probeRecapStreamCandidateHealth(badCand);
      expect(badHealth.healthy).toBe(false);
      expect(badHealth.httpStatus).toBe(403);
      expect(seenHeaders.some((h) => h.referer === 'https://partner.video.example/watch' && h.ua === 'RiffanParityUA/1.0')).toBe(true);

      const goodCand = buildStreamCandidateFromUrl(`${goodSrv.origin}/in-time.mp4`, 'ES', {
        Referer: 'https://partner.video.example/watch',
        'User-Agent': 'RiffanParityUA/1.0',
      })!;
      const goodHealth = await probeRecapStreamCandidateHealth(goodCand);
      expect(goodHealth.healthy).toBe(true);
      expect(goodHealth.durationSec).toBeGreaterThanOrEqual(300);
    } finally {
      await badSrv.close();
      await goodSrv.close();
    }
  }, 25_000);

  it('fails over cleanly on HLS 502 mid-segment, renders Turbo 16:9 with subtitles via MP4 relay, and passes ffprobe + full ffmpeg decode', async () => {
    const hlsBadSrv = await startFixtureServer((req, res) => {
      if (req.url === '/master.m3u8') {
        const lines = [
          '#EXTM3U',
          '#EXT-X-VERSION:3',
          '#EXT-X-TARGETDURATION:10',
          '#EXTINF:30.0,',
          '/seg0.ts',
          '#EXTINF:30.0,',
          '/seg1.ts',
          '#EXTINF:30.0,',
          '/seg2.ts',
          '#EXTINF:30.0,',
          '/seg3.ts',
          '#EXTINF:30.0,',
          '/seg4.ts',
          '#EXT-X-ENDLIST',
        ].join('\n');
        res.writeHead(200, { 'Content-Type': 'application/vnd.apple.mpegurl' });
        res.end(lines);
        return;
      }
      if (req.url === '/seg1.ts') {
        // Return 502 mid-playlist to simulate Scene 1 segment failure at 20%
        res.writeHead(502, { 'Content-Type': 'text/plain' });
        res.end('502 Bad Gateway on seg1');
        return;
      }
      res.writeHead(200, { 'Content-Type': 'video/mp2t', 'Content-Length': String(sampleTsSegBuf.length) });
      res.end(sampleTsSegBuf);
    });

    const healthyMp4Srv = await startFixtureServer((req, res) => {
      if (req.headers.referer !== 'https://cdn.good.example/') {
        res.writeHead(403);
        res.end('Forbidden');
        return;
      }
      const range = req.headers.range;
      if (range) {
        const m = range.match(/bytes=(\d+)-(\d*)/);
        const start = m ? Number(m[1]) : 0;
        const end = m && m[2] ? Math.min(sampleMp4Buf.length - 1, Number(m[2])) : sampleMp4Buf.length - 1;
        const chunk = sampleMp4Buf.subarray(start, end + 1);
        res.writeHead(206, {
          'Content-Type': 'video/mp4',
          'Accept-Ranges': 'bytes',
          'Content-Range': `bytes ${start}-${end}/${sampleMp4Buf.length}`,
          'Content-Length': String(chunk.length),
        });
        if (req.method === 'HEAD') res.end();
        else res.end(chunk);
        return;
      }
      res.writeHead(200, {
        'Content-Type': 'video/mp4',
        'Accept-Ranges': 'bytes',
        'Content-Length': String(sampleMp4Buf.length),
      });
      if (req.method === 'HEAD') res.end();
      else res.end(sampleMp4Buf);
    });

    try {
      const hlsCand = buildStreamCandidateFromUrl(`${hlsBadSrv.origin}/master.m3u8`, 'ES')!;
      const mp4Cand = buildStreamCandidateFromUrl(`${healthyMp4Srv.origin}/in-time-good.mp4`, 'ES', {
        Referer: 'https://cdn.good.example/',
      })!;

      // Even if a pre-resolved HLS timeline is passed into renderSceneWithSourceFailover, seg1 502 must fail over to mp4Cand
      const fakeStaleHlsTimeline = {
        initUrl: null,
        totalDurationSec: 150,
        headers: hlsCand.headers,
        isLocal: false,
        segments: [
          { url: `${hlsBadSrv.origin}/seg0.ts`, startSec: 0, durationSec: 30 },
          { url: `${hlsBadSrv.origin}/seg1.ts`, startSec: 30, durationSec: 30 },
          { url: `${hlsBadSrv.origin}/seg2.ts`, startSec: 60, durationSec: 30 },
          { url: `${hlsBadSrv.origin}/seg3.ts`, startSec: 90, durationSec: 30 },
        ],
      };

      const outMp4 = path.join(tmpDir, 'scene1_turbo_failover.mp4');
      await renderSceneWithSourceFailover({
        candidates: [
          { cand: hlsCand, hlsTimeline: fakeStaleHlsTimeline },
          { cand: mp4Cand, hlsTimeline: null },
        ],
        speedMode: 'turbo',
        aspectRatio: '16:9',
        startSec: 35,
        durationSec: 10,
        outputPath: outMp4,
        workDir: tmpDir,
        badgeText: 'Acto 1/3 · Inicio',
        subtitleCues: [{ text: 'Subtítulo de prueba en Turbo Rápido', startOffsetSec: 0.5, endOffsetSec: 8 }],
      });

      expect(fs.existsSync(outMp4)).toBe(true);
      expect(fs.statSync(outMp4).size).toBeGreaterThan(4096);

      // Objective FFprobe verification
      const probeRes = await runExec(FFPROBE_BIN, [
        '-v',
        'error',
        '-select_streams',
        'v:0',
        '-show_entries',
        'stream=codec_name,width,height,nb_frames',
        '-show_entries',
        'format=duration',
        '-of',
        'json',
        outMp4,
      ]);
      expect(probeRes.code).toBe(0);
      const parsedProbe = JSON.parse(probeRes.stdout) as {
        streams?: Array<{ codec_name?: string; width?: number; height?: number; nb_frames?: string }>;
        format?: { duration?: string };
      };
      expect(parsedProbe.streams?.[0]?.codec_name).toBe('h264');
      expect(parsedProbe.streams?.[0]?.width).toBe(320);
      expect(Number(parsedProbe.format?.duration || 0)).toBeGreaterThan(4);

      // Full decode verification with ffmpeg -v error -i out.mp4 -f null -
      const decodeRes = await runExec(FFMPEG_BIN, ['-v', 'error', '-i', outMp4, '-f', 'null', '-']);
      expect(decodeRes.code).toBe(0);
      expect(decodeRes.stderr.trim()).toBe('');
    } finally {
      await hlsBadSrv.close();
      await healthyMp4Srv.close();
    }
  }, 30_000);

  it('preserves structured failedStage, HTTP status, and scrubbed diagnostics when all candidates fail with 502', async () => {
    const failSrv = await startFixtureServer((_req, res) => {
      res.writeHead(502, { 'Content-Type': 'text/plain' });
      res.end('Upstream CDN 502 Bad Gateway');
    });

    try {
      const deadCand = buildStreamCandidateFromUrl(`${failSrv.origin}/dead.mp4`, 'ES')!;
      let caughtErr: unknown = null;
      try {
        await renderSceneWithSourceFailover({
          candidates: [{ cand: deadCand, hlsTimeline: null }],
          speedMode: 'turbo',
          aspectRatio: '16:9',
          startSec: 20,
          durationSec: 10,
          outputPath: path.join(tmpDir, 'never.mp4'),
          workDir: tmpDir,
          badgeText: 'Acto 1/3',
        });
      } catch (err) {
        caughtErr = err;
      }

      expect(caughtErr).toBeInstanceOf(RecapStageError);
      const diag = extractRecapFailureDiagnostics(caughtErr, 'scene_copy', deadCand.candidateLabel);
      expect(diag.failedStage).toBe('scene_copy');
      expect(diag.failureHttpStatus).toBe(502);
      expect(diag.failureDetail).not.toMatch(/127\.0\.0\.1/);

      const sanitized = sanitizeUserFacingMovieRecapError((caughtErr as Error).message);
      expect(sanitized).not.toMatch(/502|127\.0\.0\.1|ffmpeg/i);
    } finally {
      await failSrv.close();
    }
  }, 20_000);

  it('renders distinct failed-state panel (no progress bar), full error, retry/source controls, and non-clipped mobile layout markup', async () => {
    const React = await import('react');
    const { renderToStaticMarkup } = await import('react-dom/server');
    const { StudioInspectorAndRecaps } = await import('../src/components/studio/StudioInspectorAndRecaps');

    const longError =
      'La señal de vídeo temporal de esta película no respondió correctamente. Cambia de servidor o vuelve a intentarlo.';

    const html = renderToStaticMarkup(
      React.createElement(StudioInspectorAndRecaps, {
        activeTab: 'recaps',
        onChangeTab: () => {},
        selectedClip: null,
        clipsCount: 0,
        onUpdateSelectedClip: () => {},
        onApplyGradeToAllClips: () => {},
        aiPlan: null,
        aiLoading: false,
        aiSeedTitle: 'In Time',
        onGenerateAiDirector: async () => {},
        onApplyAiPlanToTimeline: () => {},
        vodRecapSeed: { title: 'In Time' },
        activeMovieRecapJob: {
          id: 'mrecap_test_fail',
          title: 'In Time',
          preferLang: 'ES',
          layout: '3_parts',
          speedMode: 'turbo',
          targetDurationMin: 4,
          aspectRatio: '16:9',
          spoilerFree: true,
          narrationEnabled: true,
          status: 'failed',
          progressPct: 20,
          statusMessage: longError,
          error: longError,
          failedStage: 'scene_copy',
          failureHttpStatus: 502,
          failureFfmpegCode: 1,
          failureCandidateLabel: 'cdn.example.com/in-time.mp4',
          failureDetail: 'Upstream HTTP 502 on Range seek',
          sourceDurationSec: 5400,
          totalTargetSec: 240,
          createdAt: Date.now(),
          updatedAt: Date.now(),
          hasPoster: false,
          parts: [],
          masterStatus: 'error',
          masterDurationSec: 0,
          masterFileName: 'In_Time.mp4',
        },
        onLaunchMovieRecap: async () => {},
        matchRecapSeed: null,
        matchRecapBusy: false,
        onLaunchMatchRecap: async () => {},
        exportSettings: {
          title: 'Proyecto',
          aspectRatio: '16:9',
          resolution: '720p',
          cropMode: 'letterbox',
          transition: 'cut',
          watermark: true,
          loudnorm: true,
          introTitleCard: '',
          audioTrackAssetId: '',
          audioMixVolume: 0.25,
        },
        onUpdateExportSettings: () => {},
        audioAssets: [],
        renderBusy: false,
        lastExportedAsset: null,
        onRenderMaster: async () => {},
        buildAssetUrl: () => '/api/studio/media/1/video.mp4',
        onPublishShareLink: async () => {},
        onUploadAssetToDrive: async () => {},
        publishedShareUrl: null,
      })
    );

    expect(html).toContain('data-testid="movie-recap-failed-panel"');
    expect(html).toContain('data-testid="movie-recap-error-message"');
    expect(html).toContain(longError);
    expect(html).toContain('HTTP 502');
    expect(html).toContain('FFmpeg #1');
    expect(html).toContain('Copia rápida');
    expect(html).toContain('Detalles técnicos');
    expect(html).toContain('Reintentar');
    expect(html).toContain('Cambiar fuente');
    // Must NEVER mask failed job behind a running violet progress bar
    expect(html).not.toContain('bg-violet-500 transition-all');
    // Non-truncating 4-tab bar markup
    expect(html).toContain('>Resúmenes</span>');
    expect(html).toContain('flex-col sm:flex-row');

    const repoRoot = path.resolve(__dirname, '..');
    const creatorPage = fs.readFileSync(
      path.join(repoRoot, 'src/components/studio/CreatorStudioPage.tsx'),
      'utf8'
    );
    expect(creatorPage).toContain('<span className="sm:hidden">Estudio Pro</span>');
    expect(creatorPage).toContain('attachRecapSubscription');
    expect(creatorPage).toContain('matchingLiveUrl');
  });

  it('prioritizes ES resolvedStreamUrl and extracted HLS ahead of foreign MKVs and ignores raw base64 tracks', () => {
    const ordered = buildOrderedRecapCandidatesFromExtraction({
      title: 'En busca del saco mágico',
      preferLang: 'ES',
      extracted: {
        streamUrl: '/api/hls-proxy/stream.m3u8?url=https%3A%2F%2Fsv5.ibra.lat%2Fmaster.m3u8',
        resolvedLang: 'ES',
        tracks: [
          {
            id: 'movidy-es',
            lang: 'ES',
            resolverType: 'movidy_embed',
            sourceUrl: 'aHR0cHM6Ly9udXBsb2FkLm15L3dhdGNoL2FiYzEyMw==',
            resolvedStreamUrl: '/api/hls-proxy/stream.m3u8?url=https%3A%2F%2Fsv5.ibra.lat%2Fmaster.m3u8',
          },
          {
            id: 'movidy-lat',
            lang: 'LAT',
            resolverType: 'movidy_embed',
            sourceUrl: 'aHR0cHM6Ly9udXBsb2FkLm15L3dhdGNoL2Zha2Ux',
            resolvedStreamUrl: '',
          },
          {
            id: 'provider-vod4k-ar',
            lang: 'AR',
            resolverType: 'direct_mp4',
            sourceUrl: '/api/providers/vod/vod-4k/530850.mkv',
            resolvedStreamUrl: '/api/providers/vod/vod-4k/530850.mkv',
          },
        ],
      },
      preplay: {
        success: true,
        resolvedStreamUrl: '/api/providers/vod/vod-4k/530850.mkv',
        backupStreamUrl: '/api/providers/vod/vod-4k/1058590.mkv',
      },
    });

    expect(ordered.length).toBe(3);
    expect(ordered[0].streamUrl).toContain('/api/hls-proxy/stream.m3u8');
    expect(ordered[0].resolvedLang).toBe('ES');
    expect(ordered.some((c) => c.streamUrl.includes('aHR0cHM6'))).toBe(false);
    expect(ordered[1].streamUrl).toContain('/api/providers/vod/vod-4k/530850.mkv');
  });

  it('recovers from transient 502s during HLS segment prefetch and renders valid scene MP4s in both turbo and hd modes', async () => {
    const segHits: Record<number, number> = {};
    const hlsSrv = await startFixtureServer((req, res) => {
      const m = req.url?.match(/\/seg(\d+)\.ts/);
      if (m) {
        const idx = Number(m[1]);
        segHits[idx] = (segHits[idx] || 0) + 1;
        // Inject transient 502 on first 2 attempts of seg1 to prove bounded-concurrency 4x retry recovers
        if (idx === 1 && segHits[idx] <= 2) {
          res.writeHead(502, { 'Content-Type': 'text/plain' });
          res.end('502 Bad Gateway');
          return;
        }
        res.writeHead(200, { 'Content-Type': 'video/mp2t', 'Content-Length': String(sampleTsSegBuf.length) });
        res.end(sampleTsSegBuf);
        return;
      }
      if (req.url === '/master.m3u8') {
        const lines = ['#EXTM3U', '#EXT-X-VERSION:3', '#EXT-X-TARGETDURATION:9'];
        for (let i = 0; i < 20; i += 1) {
          lines.push('#EXTINF:8.000,', `/seg${i}.ts`);
        }
        lines.push('#EXT-X-ENDLIST');
        res.writeHead(200, { 'Content-Type': 'application/vnd.apple.mpegurl' });
        res.end(lines.join('\n'));
        return;
      }
      res.writeHead(404).end();
    });

    try {
      const cand = buildStreamCandidateFromUrl(`${hlsSrv.origin}/master.m3u8`, 'ES');
      expect(cand).not.toBeNull();
      const probe = await probeRecapStreamCandidateHealth(cand!);
      expect(probe.healthy).toBe(true);
      expect(probe.hlsTimeline).not.toBeNull();

      const outTurbo = path.join(tmpDir, 'hls_retry_turbo.mp4');
      await renderSceneSegmentFast({
        streamUrl: cand!.streamUrl,
        headers: cand!.headers,
        headersArgs: cand!.headersArgs,
        hlsTimeline: probe.hlsTimeline,
        speedMode: 'turbo',
        aspectRatio: '16:9',
        startSec: 4,
        durationSec: 8,
        outputPath: outTurbo,
        workDir: tmpDir,
        badgeText: 'Acto 1/3 · Inicio',
      });
      expect(segHits[1]).toBeGreaterThanOrEqual(3);
      expect(fs.existsSync(outTurbo)).toBe(true);
      expect(fs.statSync(outTurbo).size).toBeGreaterThan(4096);

      const outHd = path.join(tmpDir, 'hls_retry_hd.mp4');
      await renderSceneSegmentFast({
        streamUrl: cand!.streamUrl,
        headers: cand!.headers,
        headersArgs: cand!.headersArgs,
        hlsTimeline: probe.hlsTimeline,
        speedMode: 'hd',
        aspectRatio: '16:9',
        startSec: 4,
        durationSec: 8,
        outputPath: outHd,
        workDir: tmpDir,
        badgeText: 'Acto 1/3 · Inicio',
      });
      expect(fs.existsSync(outHd)).toBe(true);
      expect(fs.statSync(outHd).size).toBeGreaterThan(4096);
    } finally {
      await hlsSrv.close();
    }
  }, 45_000);
});
