import { execFile } from 'child_process';
import fs from 'fs';
import http from 'http';
import os from 'os';
import path from 'path';
import JSZip from 'jszip';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { FFMPEG_BIN } from '../server/routes/proxies/proxyUtils';
import {
  buildCineStudioV3MasterPrompt,
  buildCineStudioV3MinimalExample,
} from '../shared/cineStudioV3';
import {
  materializeMediaAssetForCineStudio,
  probeLocalAssetMeta,
  sanitizeMediaUrlForLog,
} from '../server/services/cineStudioMediaCacheService';
import {
  evaluateReferencePackQualityGate,
  parseShowinfoPtsLines,
  computeGrayStatsFromRawBuffer,
} from '../server/services/cineStudioQualityGate';
import {
  generateReferencePackV3,
  computeSha256Hex,
} from '../server/services/cineStudioReferencePackService';
import {
  enqueuePersistedRefPackJob,
  acquireJobLease,
  listQueuedOrStaleRefPackJobs,
  requestCancelPersistedRefPackJob,
  readPersistedRefPackJobSync,
  savePersistedRefPackJob,
} from '../server/services/cineStudioJobQueueService';

function execFileAsync(cmd: string, args: string[], timeoutMs = 120_000): Promise<void> {
  return new Promise((resolve, reject) => {
    execFile(cmd, args, { timeout: timeoutMs, maxBuffer: 10 * 1024 * 1024 }, (err, _out, stderr) => {
      if (err) {
        reject(new Error(`${cmd} failed: ${err.message}\n${String(stderr || '').slice(-400)}`));
        return;
      }
      resolve();
    });
  });
}

describe('CineStudio Pro 3.0 — Definitive Engine Reliability, Quality Gate & >90m Benchmark', () => {
  let tmpRoot = '';
  let cacheRoot = '';

  beforeAll(async () => {
    tmpRoot = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'cinestudio-rel-'));
    cacheRoot = path.join(tmpRoot, 'cache');
    await fs.promises.mkdir(cacheRoot, { recursive: true });
  });

  afterAll(async () => {
    if (tmpRoot) {
      await fs.promises.rm(tmpRoot, { recursive: true, force: true }).catch(() => {});
    }
  });

  it('BLOCKS exact "In Time" production failure (80 frames covering 00:00:00..00:03:57 on 109m movie) fail-closed', () => {
    const durationMs = 6_556_832; // 109m 16s
    const fake80Frames = Array.from({ length: 80 }, (_, idx) => ({
      frameId: `f_${String(idx + 1).padStart(4, '0')}`,
      timestampMs: idx * 3000, // 0..237s (00:03:57)
      sheetFile: `contact_sheets/sheet_${String(Math.floor(idx / 16) + 1).padStart(3, '0')}.jpg`,
      x: (idx % 4) * 320,
      y: Math.floor((idx % 16) / 4) * 180,
      width: 320,
      height: 180,
      isBlackCandidate: false,
      isFadeCandidate: false,
    }));
    const verifiedSheets: Record<string, { width: number; height: number; validJpeg: boolean; sizeBytes: number }> = {};
    for (let s = 1; s <= 5; s += 1) {
      verifiedSheets[`contact_sheets/sheet_${String(s).padStart(3, '0')}.jpg`] = {
        width: 1280,
        height: 720,
        validJpeg: true,
        sizeBytes: 95_000,
      };
    }

    const gate = evaluateReferencePackQualityGate({
      profile: 'balanced',
      targetIntervalSec: 3,
      movieDurationMs: durationMs,
      rangeStartMs: 0,
      rangeEndMs: durationMs,
      frames: fake80Frames,
      verifiedSheets,
      verifiedZipVolumesCount: 1,
      zipIntegrityPassed: true,
      schemaValid: true,
      exampleValid: true,
      failedChunksCount: 27,
      documentedBlackFadeWindows: [],
      isPartialUserRange: false,
    });

    expect(gate.passed).toBe(false);
    expect(gate.status).toBe('incomplete');
    expect(gate.metrics.coveragePct).toBeLessThan(5);
    expect(gate.metrics.endGapSec).toBeGreaterThan(6000);
    expect(gate.metrics.quarters.find((q) => q.quarter === 'development')?.validFramesCount).toBe(0);
    expect(gate.metrics.quarters.find((q) => q.quarter === 'climax')?.validFramesCount).toBe(0);
    expect(gate.metrics.quarters.find((q) => q.quarter === 'ending')?.validFramesCount).toBe(0);
    expect(gate.reasons.length).toBeGreaterThanOrEqual(3);
  });

  it('fixes V3 Master Prompt 100s vs 60-90s contradiction, real metadata example, URL redaction & showinfo/gray parsers', () => {
    const prompt = buildCineStudioV3MasterPrompt({
      movieTitle: 'In Time',
      movieYear: '2011',
      durationMs: 6_556_832,
      fps: 23.976,
      partCount: 3,
      lang: 'ES',
    });
    expect(prompt).toContain('60–90 s');
    expect(prompt).not.toContain('~100 s');
    expect(prompt).toContain('720x1280');

    const example = buildCineStudioV3MinimalExample({
      title: 'In Time',
      year: '2011',
      lang: 'ES',
      durationMs: 6_556_832,
      fps: 23.976,
      videoId: 'proj_intime_real',
      videoHash: 'abc123def456',
      srtOffsetMs: 0,
      sampleStartMs: 3000,
      sampleSceneId: 'scene_001',
      sampleFrameId: 'f_0002',
    });
    expect(example.sourceReference?.videoId).toBe('proj_intime_real');
    expect(example.sourceReference?.videoId).not.toBe('sample_video_001');
    expect(example.sourceReference?.fps).toBe(23.976);
    expect(example.export.resolution).toBe('720x1280');
    expect(example.style.colorGrade).toBe('none');

    const safeUrl = sanitizeMediaUrlForLog(
      'https://vod.example.com/secretToken1234567890abcdef/movie.mp4?token=my_secret_key&exp=99999'
    );
    expect(safeUrl).not.toContain('my_secret_key');
    expect(safeUrl).not.toContain('secretToken1234567890abcdef');

    // Verify carriage-return prefixed showinfo lines & fractional PTS parsing
    const sampleStderr =
      'frame=1 fps=0\r[Parsed_showinfo_2 @ 0x1] n: 0 pts: 0 pts_time:0.0417083 pos:100\r\n' +
      '[Parsed_showinfo_2 @ 0x1] n: 1 pts: 72072 pts_time:3.003 pos:200\n';
    const parsedPts = parseShowinfoPtsLines(sampleStderr, 10);
    expect(parsedPts).toHaveLength(2);
    expect(parsedPts[0].absMs).toBe(10_042);
    expect(parsedPts[1].absMs).toBe(13_003);

    // Verify raw 16x9 grayscale telemetry parser
    const buf = Buffer.alloc(16 * 9 * 2);
    buf.fill(4, 0, 144); // pure black frame
    buf.fill(180, 144, 288); // bright frame
    const stats = computeGrayStatsFromRawBuffer(buf, 16, 9);
    expect(stats).toHaveLength(2);
    expect(stats[0].lumaMean).toBe(4);
    expect(stats[1].lumaMean).toBe(180);
  });

  it('handles fractional FPS (23.976) + non-zero start_time, singleflight HTTP caching, disk guard & HTTP 500 errors cleanly', async () => {
    // 1. Fractional 23.976 FPS + non-zero start_time (5.0s) video
    const fracVideo = path.join(tmpRoot, 'fractional_23976_offset.mp4');
    await execFileAsync(FFMPEG_BIN, [
      '-y',
      '-f',
      'lavfi',
      '-i',
      'testsrc2=duration=12:size=320x180:rate=24000/1001',
      '-output_ts_offset',
      '5.0',
      '-c:v',
      'libx264',
      '-preset',
      'ultrafast',
      '-pix_fmt',
      'yuv420p',
      '-movflags',
      '+faststart',
      fracVideo,
    ]);
    const meta = await probeLocalAssetMeta(fracVideo);
    expect(meta.fps).toBeGreaterThan(23.5);
    expect(meta.fps).toBeLessThan(24.5);
    expect(meta.durationMs).toBeGreaterThanOrEqual(11_000);
    expect(meta.durationMs).toBeLessThanOrEqual(13_500);

    // 2. Local HTTP server WITHOUT Range support + 500 error route to verify singleflight & failure handling
    const fileBuf = await fs.promises.readFile(fracVideo);
    let movieHits = 0;
    const server = http.createServer((req, res) => {
      if (req.url === '/movie.mp4') {
        movieHits += 1;
        // Intentionally ignore Range header & respond 200 full stream (exact real IPTV/VOD behavior!)
        res.writeHead(200, {
          'Content-Type': 'video/mp4',
          'Content-Length': String(fileBuf.length),
        });
        res.end(fileBuf);
        return;
      }
      if (req.url === '/broken.mp4') {
        res.writeHead(500, { 'Content-Type': 'text/plain' });
        res.end('Upstream error');
        return;
      }
      res.writeHead(404);
      res.end();
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const addr = server.address();
    const port = typeof addr === 'object' && addr ? addr.port : 0;

    try {
      const httpCacheRoot = path.join(tmpRoot, 'http_cache');
      const movieUrl = `http://127.0.0.1:${port}/movie.mp4`;

      // Singleflight: 2 concurrent callers MUST trigger ONLY 1 HTTP download!
      const [m1, m2] = await Promise.all([
        materializeMediaAssetForCineStudio({ sourceUrl: movieUrl, cacheRootDir: httpCacheRoot }),
        materializeMediaAssetForCineStudio({ sourceUrl: movieUrl, cacheRootDir: httpCacheRoot }),
      ]);
      try {
        expect(movieHits).toBe(1);
        expect(fs.existsSync(m1.localFilePath)).toBe(true);
        expect(m1.localFilePath).toBe(m2.localFilePath);
        expect(m1.meta.durationMs).toBeGreaterThanOrEqual(11_000);
      } finally {
        m1.releaseLock();
        m2.releaseLock();
      }

      // Warm cache hit on 3rd call: STILL only 1 HTTP hit!
      const m3 = await materializeMediaAssetForCineStudio({ sourceUrl: movieUrl, cacheRootDir: httpCacheRoot });
      try {
        expect(movieHits).toBe(1);
        expect(m3.cacheHit).toBe(true);
      } finally {
        m3.releaseLock();
      }

      // HTTP 500 error fails cleanly without hanging
      await expect(
        materializeMediaAssetForCineStudio({
          sourceUrl: `http://127.0.0.1:${port}/broken.mp4`,
          cacheRootDir: httpCacheRoot,
          maxRetries: 1,
        })
      ).rejects.toThrow(/500|HTTP|origen/i);

      // Disk space guard rejects before downloading when free disk < minFreeDiskBytes
      await expect(
        materializeMediaAssetForCineStudio({
          sourceUrl: `http://127.0.0.1:${port}/movie.mp4?fresh=1`,
          cacheRootDir: httpCacheRoot,
          minFreeDiskBytes: 999 * 1024 * 1024 * 1024 * 1024, // 999 TB
        })
      ).rejects.toThrow(/espacio libre|disco/i);
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  }, 60_000);

  it('recovers stale worker leases & persists cooperative cancellation in persistent queue', async () => {
    const testProjId = `qtest_${Date.now().toString(36)}`;
    const { record } = await enqueuePersistedRefPackJob({
      projectId: testProjId,
      payload: { profile: 'balanced' },
    });
    const leased = await acquireJobLease(record);
    // Simulate container crash by backdating leaseExpiresAt in the past
    await savePersistedRefPackJob({
      ...leased,
      leaseExpiresAt: Date.now() - 5_000,
    });
    const staleList = await listQueuedOrStaleRefPackJobs();
    expect(staleList.some((j) => j.projectId === testProjId)).toBe(true);

    // Cooperative cancel
    await requestCancelPersistedRefPackJob(testProjId);
    const afterCancel = readPersistedRefPackJobSync(testProjId);
    expect(afterCancel?.cancelRequested).toBe(true);
  });

  it('benchmarks FULL >90-MINUTE (92m / 5520s) synthetic movie cold vs warm frame cache (SRT swap) & verifies full coverage, distinct visual zones & split ZIP', async () => {
    // Generate a REAL 92-minute (5,520s) H.264 MP4 container with 4 distinct visual acts (colors + motion)
    // Start (0..23m blue/red), Development (23..46m green), Climax (46..69m yellow), Ending (69..92m magenta)
    const video92m = path.join(tmpRoot, 'synthetic_92min_4acts.mp4');
    const genStart = Date.now();
    await execFileAsync(
      FFMPEG_BIN,
      [
        '-y',
        '-f',
        'lavfi',
        '-i',
        'color=c=0x1e40af:s=320x180:d=1380:r=2',
        '-f',
        'lavfi',
        '-i',
        'color=c=0x15803d:s=320x180:d=1380:r=2',
        '-f',
        'lavfi',
        '-i',
        'color=c=0xca8a04:s=320x180:d=1380:r=2',
        '-f',
        'lavfi',
        '-i',
        'color=c=0x9333ea:s=320x180:d=1380:r=2',
        '-filter_complex',
        '[0:v][1:v][2:v][3:v]concat=n=4:v=1:a=0,format=yuv420p[v]',
        '-map',
        '[v]',
        '-c:v',
        'libx264',
        '-preset',
        'ultrafast',
        '-g',
        '4',
        '-crf',
        '32',
        '-movflags',
        '+faststart',
        video92m,
      ],
      120_000
    );
    const synthGenMs = Date.now() - genStart;
    const videoStat = await fs.promises.stat(video92m);

    const srtA = [
      '1\n00:00:10,000 --> 00:00:15,000\nActo 1: Inicio de la película de 92 minutos.',
      '2\n00:35:00,000 --> 00:35:06,000\nActo 2: Desarrollo y conflicto principal.',
      '3\n01:05:00,000 --> 01:05:06,000\nActo 3: Clímax en el tercer cuarto.',
      '4\n01:30:50,000 --> 01:30:58,000\nActo 4: Desenlace y cierre definitivo.',
    ].join('\n\n');

    const srtB = [
      '1\n00:00:12,000 --> 00:00:16,000\nSRT alternativo editado — debe reutilizar caché de fotogramas sin decodificar.',
      '2\n00:45:00,000 --> 00:45:05,000\nMitad de película con subtítulo corregido.',
      '3\n01:31:00,000 --> 01:31:08,000\nFinal confirmado con subtítulo alternativo.',
    ].join('\n\n');

    const coldWork = path.join(tmpRoot, 'bench92_cold_work');
    const coldOut = path.join(tmpRoot, 'bench92_cold_out');
    const coldCkpt = path.join(tmpRoot, 'bench92_ckpt');

    const rssBefore = process.memoryUsage().rss;
    const tCold0 = Date.now();
    const coldRes = await generateReferencePackV3({
      projectId: 'bench_92m_cold',
      movieTitle: 'Benchmark 92 Minutos',
      movieYear: '2026',
      language: 'ES',
      partCount: 3,
      resolution: '720x1280',
      sourceUrl: video92m,
      workDir: coldWork,
      outputDir: coldOut,
      checkpointDir: coldCkpt,
      cacheRootDir: cacheRoot,
      srtText: srtA,
      profile: 'balanced',
      budgetMb: 30,
      ffmpegThreads: 2,
    });
    const coldElapsedMs = Date.now() - tCold0;
    const rssAfterCold = process.memoryUsage().rss;

    // Must pass fail-closed Quality Gate with >=95% coverage across ALL 4 quarters!
    expect(coldRes.qualityGate.passed).toBe(true);
    expect(coldRes.qualityGate.status).toBe('ready');
    expect(coldRes.manifest.counts.frames).toBeGreaterThanOrEqual(1700);
    expect(coldRes.coverageReport.coveragePct).toBeGreaterThanOrEqual(95);
    expect(coldRes.coverageReport.maxUnexcusedGapSec).toBeLessThanOrEqual(5);
    expect(coldRes.coverageReport.processedUpToMs).toBeGreaterThanOrEqual(5_500_000);
    expect(coldRes.coverageReport.srtOriginalSha256).toBe(computeSha256Hex(srtA));
    for (const q of coldRes.coverageReport.quarters) {
      expect(q.validFramesCount).toBeGreaterThan(200);
      expect(q.coveragePct).toBeGreaterThanOrEqual(95);
    }

    // Verify visual content genuinely varies between start (blue dark luma) and climax (yellow bright luma)!
    const firstActFrame = coldRes.frames.find((f) => f.timestampMs > 60_000 && f.timestampMs < 600_000);
    const climaxActFrame = coldRes.frames.find((f) => f.timestampMs > 3_000_000 && f.timestampMs < 3_600_000);
    expect(firstActFrame).toBeTruthy();
    expect(climaxActFrame).toBeTruthy();
    expect(Math.abs((firstActFrame?.lumaMean ?? 0) - (climaxActFrame?.lumaMean ?? 0))).toBeGreaterThan(25);

    // Verify ZIP integrity & README/schema/metadata
    const loadedZip = await JSZip.loadAsync(await fs.promises.readFile(coldRes.primaryZipPath));
    expect(loadedZip.file('README.md')).toBeTruthy();
    expect(loadedZip.file('PROMPT_MAESTRO.md')).toBeTruthy();
    expect(loadedZip.file('JSON_V3_SCHEMA.json')).toBeTruthy();
    expect(loadedZip.file('coverage_report.json')).toBeTruthy();

    // WARM CACHE RUN WITH DIFFERENT SRT: MUST reuse frame cache (frameCacheHit=true, 0 decode!)
    const warmWork = path.join(tmpRoot, 'bench92_warm_work');
    const warmOut = path.join(tmpRoot, 'bench92_warm_out');
    const tWarm0 = Date.now();
    const warmRes = await generateReferencePackV3({
      projectId: 'bench_92m_warm',
      movieTitle: 'Benchmark 92 Minutos',
      movieYear: '2026',
      language: 'ES',
      partCount: 3,
      resolution: '720x1280',
      sourceUrl: video92m,
      workDir: warmWork,
      outputDir: warmOut,
      cacheRootDir: cacheRoot,
      srtText: srtB,
      profile: 'balanced',
      budgetMb: 30,
      ffmpegThreads: 2,
    });
    const warmElapsedMs = Date.now() - tWarm0;

    expect(warmRes.qualityGate.passed).toBe(true);
    expect(warmRes.coverageReport.cacheStatus.frameCacheHit).toBe(true);
    expect(warmRes.coverageReport.extractionMode).toBe('cache_hit');
    expect(warmRes.coverageReport.srtOriginalSha256).toBe(computeSha256Hex(srtB));
    expect(warmRes.coverageReport.srtOriginalSha256).not.toBe(coldRes.coverageReport.srtOriginalSha256);

    // Tight budget (2 MB) split volumes check on the SAME warm cache -> multi-volume ZIP preserving ending!
    const splitOut = path.join(tmpRoot, 'bench92_split_out');
    const splitRes = await generateReferencePackV3({
      projectId: 'bench_92m_split',
      movieTitle: 'Benchmark 92 Minutos',
      language: 'ES',
      sourceUrl: video92m,
      workDir: path.join(tmpRoot, 'bench92_split_work'),
      outputDir: splitOut,
      cacheRootDir: cacheRoot,
      srtText: srtB,
      profile: 'balanced',
      budgetMb: 2,
      ffmpegThreads: 2,
    });
    expect(splitRes.qualityGate.passed).toBe(true);
    expect(splitRes.volumeZipPaths.length).toBeGreaterThanOrEqual(2);
    const lastVol = splitRes.manifest.splitVolumes[splitRes.manifest.splitVolumes.length - 1];
    expect(lastVol.endMs).toBeGreaterThanOrEqual(5_500_000);

    console.log(
      `[BENCHMARK 92-MIN (5520s)] synthGen=${synthGenMs}ms file=${(videoStat.size / (1024 * 1024)).toFixed(2)}MB | ` +
        `COLD=${(coldElapsedMs / 1000).toFixed(2)}s (extract=${(coldRes.coverageReport.phaseTimingsMs.extractionMs / 1000).toFixed(2)}s mosaics=${(coldRes.coverageReport.phaseTimingsMs.mosaicsMs / 1000).toFixed(2)}s pack=${(coldRes.coverageReport.phaseTimingsMs.packagingMs / 1000).toFixed(2)}s) ` +
        `frames=${coldRes.manifest.counts.frames} sheets=${coldRes.manifest.counts.sheets} cov=${coldRes.coverageReport.coveragePct}% maxGap=${coldRes.coverageReport.maxGapSec}s zip=${(coldRes.manifest.totalSizeBytes / (1024 * 1024)).toFixed(2)}MB | ` +
        `WARM(new SRT)=${(warmElapsedMs / 1000).toFixed(2)}s frameCacheHit=${warmRes.coverageReport.cacheStatus.frameCacheHit} | ` +
        `SPLIT(2MB)=${splitRes.volumeZipPaths.length} vols | rssPeak=${(Math.max(rssBefore, rssAfterCold) / (1024 * 1024)).toFixed(1)}MB`
    );
  }, 240_000);

  it('measures real 1080p 24fps H.264 single-pass decode & extraction speed (120s clip -> realistic 109m throughput projection)', async () => {
    const hd120 = path.join(tmpRoot, 'hd_1080p_24fps_120s.mp4');
    await execFileAsync(
      FFMPEG_BIN,
      [
        '-y',
        '-f',
        'lavfi',
        '-i',
        'testsrc2=duration=120:size=1920x1080:rate=24',
        '-c:v',
        'libx264',
        '-preset',
        'ultrafast',
        '-crf',
        '28',
        '-pix_fmt',
        'yuv420p',
        '-movflags',
        '+faststart',
        hd120,
      ],
      120_000
    );
    const hdStat = await fs.promises.stat(hd120);
    const t0 = Date.now();
    const res = await generateReferencePackV3({
      projectId: 'bench_1080p_120s',
      movieTitle: '1080p Throughput Probe',
      language: 'ES',
      sourceUrl: hd120,
      workDir: path.join(tmpRoot, 'hd_work'),
      outputDir: path.join(tmpRoot, 'hd_out'),
      cacheRootDir: path.join(tmpRoot, 'hd_cache'),
      profile: 'balanced',
      budgetMb: 30,
      ffmpegThreads: 2,
    });
    const elapsedMs = Date.now() - t0;
    const speedX = 120 / (elapsedMs / 1000);
    const projected109mSec = 6557 / speedX;

    expect(res.qualityGate.passed).toBe(true);
    expect(res.coverageReport.coveragePct).toBeGreaterThanOrEqual(95);
    expect(res.manifest.counts.frames).toBeGreaterThanOrEqual(38);

    console.log(
      `[BENCHMARK 1080p 24fps 120s] file=${(hdStat.size / (1024 * 1024)).toFixed(2)}MB elapsed=${(elapsedMs / 1000).toFixed(2)}s ` +
        `(extract=${(res.coverageReport.phaseTimingsMs.extractionMs / 1000).toFixed(2)}s mosaics=${(res.coverageReport.phaseTimingsMs.mosaicsMs / 1000).toFixed(2)}s) ` +
        `frames=${res.manifest.counts.frames} speed=${speedX.toFixed(1)}x projected_109m=${(projected109mSec / 60).toFixed(1)}min`
    );
  }, 180_000);
});
