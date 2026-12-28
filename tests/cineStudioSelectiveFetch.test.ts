import { createServer } from 'node:http';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { describe, expect, it } from 'vitest';
import {
  discardNonSeekableMirrors,
  downloadSelectiveWindows,
  mergeNearbyWindows,
  parseAcceptRanges,
  mirrorAllowsSelectiveFetch,
  probeHttpRangeSupport,
  probeSeekCapability,
  rankMirrorsBySeekability,
  remapSrtToLocalTimeline,
  shouldUseSelectiveFetch,
  windowsFromSrt,
} from '../server/services/cineStudioV4/selectiveFetch.ts';

const srt = `1
00:00:02,000 --> 00:00:05,000
hola

2
00:00:06,000 --> 00:00:08,000
cerca

3
00:00:40,000 --> 00:00:44,000
lejos
`;

describe('CineStudio SRT selective fetch', () => {
  it('builds scene windows from a synced SRT and merges nearby gaps', () => {
    const windows = windowsFromSrt(srt, 60_000, 500);
    expect(windows).toHaveLength(3);
    const merged = mergeNearbyWindows(windows, 2000);
    expect(merged).toHaveLength(2);
    expect(merged[0].startMs).toBeLessThanOrEqual(1500);
    expect(merged[0].endMs).toBeGreaterThanOrEqual(8500);
    expect(merged[1].startMs).toBeGreaterThan(30_000);
    expect(shouldUseSelectiveFetch(merged, 120_000)).toBe(true);
    expect(shouldUseSelectiveFetch(merged, 20_000)).toBe(false);
  });

  it('detects Accept-Ranges / 206 and discards sequential-only mirrors when a seekable one exists', () => {
    expect(parseAcceptRanges({ 'accept-ranges': 'bytes' }, 200)).toBe(true);
    expect(parseAcceptRanges({}, 206)).toBe(true);
    expect(parseAcceptRanges({}, 200)).toBe(false);

    const ranked = rankMirrorsBySeekability([
      { id: 'seq', seekable: false, rangeSupported: false, httpRange: false, priority: 0 },
      { id: 'seek', seekable: true, rangeSupported: true, httpRange: true, priority: 2 },
    ]);
    expect(ranked[0].id).toBe('seek');
    expect(discardNonSeekableMirrors(ranked).map((row) => row.id)).toEqual(['seek']);
    expect(discardNonSeekableMirrors([{ id: 'only', seekable: false, priority: 1 }])).toHaveLength(1);
  });

  it('marks a 200 non-Range mirror sequential-only and ranks a 206 Range mirror strictly ahead', async () => {
    const server = createServer((req, res) => {
      if (req.url === '/range.mp4') {
        res.setHeader('accept-ranges', 'bytes');
        if (req.headers.range) {
          res.statusCode = 206;
          res.setHeader('content-range', 'bytes 0-1/8');
          res.end('ab');
          return;
        }
        res.end('abcdefgh');
        return;
      }
      res.statusCode = 200;
      res.end('no-range');
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const address = server.address();
    const port = typeof address === 'object' && address ? address.port : 0;
    const signal = new AbortController().signal;
    try {
      const sequential = await probeSeekCapability({
        url: `http://127.0.0.1:${port}/plain.mp4`,
        inputArgs: ['-i', `http://127.0.0.1:${port}/plain.mp4`],
        durationSec: 120,
        signal,
      });
      expect(sequential.rangeSupported).toBe(false);
      expect(sequential.httpRange).toBe(false);
      expect(sequential.seekable).toBe(false);
      expect(sequential.method).toBe('sequential');
      expect(
        mirrorAllowsSelectiveFetch({
          ...sequential,
          url: `http://127.0.0.1:${port}/plain.mp4`,
        }),
      ).toBe(false);

      const ranged = await probeSeekCapability({
        url: `http://127.0.0.1:${port}/range.mp4`,
        inputArgs: ['-i', `http://127.0.0.1:${port}/range.mp4`],
        durationSec: 120,
        signal,
      });
      expect(ranged.rangeSupported).toBe(true);
      expect(ranged.seekable).toBe(true);
      expect(ranged.method).toBe('http-range');
      expect(mirrorAllowsSelectiveFetch({ ...ranged, url: `http://127.0.0.1:${port}/range.mp4` })).toBe(true);

      const ranked = rankMirrorsBySeekability([
        { id: 'plain-200', seekable: sequential.seekable, rangeSupported: sequential.rangeSupported, httpRange: sequential.httpRange, priority: 0 },
        { id: 'range-206', seekable: ranged.seekable, rangeSupported: ranged.rangeSupported, httpRange: ranged.httpRange, priority: 3 },
      ]);
      expect(ranked.map((row) => row.id)).toEqual(['range-206', 'plain-200']);
    } finally {
      await new Promise<void>((resolve, reject) => server.close((err) => (err ? reject(err) : resolve())));
    }
  });

  it('probes HTTP Range support and remaps SRT onto the concatenated timeline', async () => {
    const server = createServer((req, res) => {
      if (req.url === '/range.mp4') {
        res.setHeader('accept-ranges', 'bytes');
        if (req.headers.range) {
          res.statusCode = 206;
          res.setHeader('content-range', 'bytes 0-1/8');
          res.end('ab');
          return;
        }
        res.end('abcdefgh');
        return;
      }
      res.statusCode = 200;
      res.end('no-range');
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const address = server.address();
    const port = typeof address === 'object' && address ? address.port : 0;
    try {
      await expect(probeHttpRangeSupport(`http://127.0.0.1:${port}/range.mp4`)).resolves.toBe(true);
      await expect(probeHttpRangeSupport(`http://127.0.0.1:${port}/plain.mp4`)).resolves.toBe(false);
    } finally {
      await new Promise<void>((resolve, reject) => server.close((err) => (err ? reject(err) : resolve())));
    }

    const remapped = remapSrtToLocalTimeline(srt, [
      { origStartMs: 1500, origEndMs: 8500, localStartMs: 0 },
      { origStartMs: 39500, origEndMs: 44500, localStartMs: 7000 },
    ]);
    expect(remapped).toContain('00:00:00,500 --> 00:00:03,500');
    expect(remapped).toContain('lejos');
  });

  it('extracts only the requested windows from a real FFmpeg file', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'cine-selective-'));
    const movie = join(dir, 'movie.mp4');
    const output = join(dir, 'selective.mkv');
    try {
      execFileSync(
        'ffmpeg',
        [
          '-y',
          '-v',
          'error',
          '-f',
          'lavfi',
          '-i',
          'testsrc2=size=160x90:rate=8:duration=12',
          '-f',
          'lavfi',
          '-i',
          'sine=frequency=440:sample_rate=48000:duration=12',
          '-c:v',
          'libx264',
          '-preset',
          'ultrafast',
          '-pix_fmt',
          'yuv420p',
          '-c:a',
          'aac',
          '-shortest',
          movie,
        ],
        { timeout: 30_000 },
      );
      const extracted = await downloadSelectiveWindows({
        inputArgs: ['-i', movie],
        windows: [
          { startMs: 1000, endMs: 3000 },
          { startMs: 8000, endMs: 10_000 },
        ],
        videoIndex: 0,
        audioIndex: 1,
        workDir: join(dir, 'wins'),
        outputPath: output,
        signal: new AbortController().signal,
      });
      expect(extracted.timeMap).toHaveLength(2);
      expect(extracted.durationMs).toBe(4000);
      const probe = execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', output], {
        encoding: 'utf8',
      });
      expect(Number(probe)).toBeGreaterThan(3.2);
      expect(Number(probe)).toBeLessThan(5.2);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});
