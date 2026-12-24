import { execFileSync } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';
import JSZip from 'jszip';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  buildCineStudioV3MasterPrompt,
  buildCineStudioV3MinimalExample,
  resolveExternalSourceVideoUrl,
  resolvePublicSourceVideoUrl,
  validateCineStudioV3Script,
} from '../shared/cineStudioV3';
import { parseExternalRecapScriptJson } from '../shared/studioChatPrompt';
import {
  buildLightweightScriptPackMarkdown,
  buildLightweightScriptPackZip,
  extractSelectiveSegmentPreviews,
  probeLightweightMovieMetadata,
} from '../server/services/cineStudioLightweightService';
import { isTrustedAppApiStreamUrl } from '../server/services/cineStudioProjectService';
import { FFMPEG_BIN } from '../server/routes/proxies/proxyUtils';

const SAMPLE_SRT = `1
00:00:01,000 --> 00:00:03,500
Welcome to the opening sequence.

2
00:00:05,000 --> 00:00:08,500
We are out of time.

3
00:00:10,000 --> 00:00:12,500
The door just locked behind us.
`;

describe('CineStudio Pro 3.0 — Simplified Lightweight Workflow', () => {
  let tmpDir = '';
  let sampleVideoPath = '';

  beforeAll(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cinestudio-lightweight-test-'));
    sampleVideoPath = path.join(tmpDir, 'synthetic_movie.mp4');
    execFileSync(
      FFMPEG_BIN,
      [
        '-y',
        '-hide_banner',
        '-loglevel',
        'error',
        '-f',
        'lavfi',
        '-i',
        'testsrc2=size=640x360:rate=24:duration=14',
        '-f',
        'lavfi',
        '-i',
        'sine=frequency=440:duration=14',
        '-c:v',
        'libx264',
        '-preset',
        'ultrafast',
        '-pix_fmt',
        'yuv420p',
        '-c:a',
        'aac',
        '-shortest',
        sampleVideoPath,
      ],
      { timeout: 20_000 }
    );
  });

  afterAll(() => {
    if (tmpDir && fs.existsSync(tmpDir)) {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('probes movie metadata header-only (duration, FPS, resolution) quickly', async () => {
    const meta = await probeLightweightMovieMetadata({
      title: 'Test Movie',
      year: '2024',
      sourcePathOrUrl: sampleVideoPath,
    });
    expect(meta.probedFromVideo).toBe(true);
    expect(meta.sourceKind).toBe('local_file');
    expect(meta.durationMs).toBeGreaterThanOrEqual(13_000);
    expect(meta.durationMs).toBeLessThanOrEqual(15_000);
    expect(meta.fps).toBeCloseTo(24, 1);
    expect(meta.width).toBe(640);
    expect(meta.height).toBe(360);
  });

  it('generates an instant Lightweight Pack (.ZIP) with ZERO contact sheets and aligned SRT when offset is set', async () => {
    const t0 = Date.now();
    const pack = await buildLightweightScriptPackZip({
      title: 'La Haine',
      year: '1995',
      lang: 'ES',
      partCount: 3,
      targetPartDurationSec: 75,
      resolution: '720x1280',
      durationMs: 5_880_000,
      fps: 24,
      srtText: SAMPLE_SRT,
      srtFileName: 'La_Haine_1995_ES.srt',
      srtOffsetMs: 500,
    });
    const elapsedMs = Date.now() - t0;
    expect(elapsedMs).toBeLessThan(3_000);
    expect(pack.fileName).toContain('CineStudio_LightPack_La_Haine_1995');
    expect(pack.manifest.packType).toBe('lightweight_research');
    expect(pack.manifest.workflow.requiresVisualPack).toBe(false);

    const zip = await JSZip.loadAsync(pack.zipBuffer);
    const names = Object.keys(zip.files).sort();
    expect(names).toContain('README.md');
    expect(names).toContain('PROMPT_MAESTRO.md');
    expect(names).toContain('movie_metadata.json');
    expect(names).toContain('JSON_V3_SCHEMA.json');
    expect(names).toContain('example_v3.json');
    expect(names).toContain('subtitles.srt');
    expect(names).toContain('subtitles_aligned.srt');
    // Strictly ZERO contact sheets or frames
    expect(names.some((n) => n.includes('contact_sheets') || n.endsWith('.jpg'))).toBe(false);

    const promptText = await zip.file('PROMPT_MAESTRO.md')?.async('string');
    expect(promptText).toContain('lightweight_research');
    expect(promptText).toContain('JAMÁS');
    expect(promptText).toContain('research_inferred');

    const exampleText = await zip.file('example_v3.json')?.async('string');
    expect(exampleText).toBeTruthy();
    const parsedExample = JSON.parse(exampleText || '{}') as Record<string, unknown>;
    const validation = validateCineStudioV3Script(parsedExample, {
      sourceDurationSec: 5880,
      hasVisualReferencePack: false,
      strictUnknownProperties: true,
    });
    expect(validation.valid).toBe(true);
    expect(validation.issues.filter((i) => i.severity === 'error')).toHaveLength(0);
  });

  it('rejects fabricated frame_verified claims when no visual reference pack exists', () => {
    const fabricated = buildCineStudioV3MinimalExample({
      title: 'Inception',
      year: '2010',
      lang: 'ES',
      durationMs: 8_880_000,
      mode: 'lightweight_research',
    });
    const firstSeg = fabricated.parts[0].segments[0];
    if (firstSeg.type === 'narrator') {
      firstSeg.visuals[0].verification = {
        status: 'frame_verified',
        referenceIds: ['f0001'],
      };
    }

    const res = validateCineStudioV3Script(fabricated, {
      sourceDurationSec: 8880,
      hasVisualReferencePack: false,
      strictUnknownProperties: true,
    });
    expect(res.valid).toBe(false);
    expect(res.issues.some((i) => i.code === 'FABRICATED_VERIFICATION_CLAIM')).toBe(true);
  });

  it('differentiates verified vs unverified shots accurately when parsing external JSON V3', () => {
    const script = buildCineStudioV3MinimalExample({
      title: 'Interstellar',
      year: '2014',
      lang: 'ES',
      durationMs: 10_140_000,
      mode: 'lightweight_research',
    });
    const parsed = parseExternalRecapScriptJson(JSON.stringify(script));
    expect(parsed.sourceReferenceMode).toBe('lightweight_research');
    expect(parsed.verifiedShotsCount).toBe(0);
    expect(parsed.unverifiedShotsCount).toBe(2);

    const prompt = buildCineStudioV3MasterPrompt({
      title: 'Interstellar',
      year: '2014',
      partCount: 3,
      targetPartDurationSec: 75,
      lang: 'ES',
      hasVisualRefPack: false,
    });
    expect(prompt).toContain('60–90');
    expect(prompt).toContain('720x1280');
  });

  it('extracts selective preview JPEGs ONLY for chosen segments without scanning the whole movie', async () => {
    const outDir = path.join(tmpDir, 'selective_previews');
    const extracted = await extractSelectiveSegmentPreviews({
      sourcePathOrUrl: sampleVideoPath,
      isLocal: true,
      outputDir: outDir,
      segments: [
        { sceneId: 'p1_s1', startSec: 1.0, durationSec: 3.0 },
        { sceneId: 'p1_s2', startSec: 9.0, durationSec: 3.0 },
      ],
    });

    expect(extracted.succeededCount).toBe(2);
    expect(extracted.failedCount).toBe(0);
    expect(extracted.results).toHaveLength(2);
    for (const item of extracted.results) {
      expect(item.ok).toBe(true);
      expect(item.fileName).toMatch(/^sel_p1_s[12]_[a-f0-9]{8}\.jpg$/);
      expect(item.filePath && fs.existsSync(item.filePath)).toBe(true);
      expect((item.byteSize || 0) > 256).toBe(true);
    }
    const producedFiles = fs.readdirSync(outDir);
    expect(producedFiles).toHaveLength(2);
  });

  it('generates a single self-contained Markdown pack (.MD) with all sections, sourceVideoUrl, aligned SRT and safe fences', () => {
    const srtWithMultipleCues = Array.from({ length: 12 }, (_, idx) => {
      const startSec = idx * 10 + 1;
      const endSec = startSec + 3;
      const fmt = (sec: number) => `00:${String(Math.floor(sec / 60)).padStart(2, '0')}:${String(sec % 60).padStart(2, '0')},000`;
      return `${idx + 1}\n${fmt(startSec)} --> ${fmt(endSec)}\nLine ${idx + 1} with dialogue content.`;
    }).join('\n\n');

    const mdPack = buildLightweightScriptPackMarkdown({
      title: 'La Haine',
      year: '1995',
      lang: 'ES',
      partCount: 3,
      targetPartDurationSec: 75,
      resolution: '720x1280',
      durationMs: 5_880_000,
      fps: 24,
      srtText: srtWithMultipleCues,
      srtFileName: 'La_Haine_1995_ES.srt',
      srtOffsetMs: 500,
      sourceVideoUrl: 'https://example.com/movies/la-haine.mp4',
    });

    expect(mdPack.fileName).toBe('CineStudio_LightPack_La_Haine_1995.md');
    expect(mdPack.manifest.packType).toBe('lightweight_research');
    expect(mdPack.manifest.workflow.requiresVisualPack).toBe(false);
    expect(mdPack.manifest.totalSizeBytes).toBe(Buffer.byteLength(mdPack.markdown, 'utf8'));

    expect(mdPack.markdown).toContain('## README.md');
    expect(mdPack.markdown).toContain('## PROMPT_MAESTRO.md');
    expect(mdPack.markdown).toContain('## movie_metadata.json');
    expect(mdPack.markdown).toContain('## JSON_V3_SCHEMA.json');
    expect(mdPack.markdown).toContain('## example_v3.json');
    expect(mdPack.markdown).toContain('## subtitles.srt');
    expect(mdPack.markdown).toContain('## subtitles_aligned.srt');
    expect(mdPack.markdown).toContain('https://example.com/movies/la-haine.mp4');
    expect(mdPack.markdown).toContain('subtitleTimelineSummary');
    expect(mdPack.markdown).toContain('````markdown');

    const mdEn = buildLightweightScriptPackMarkdown({
      title: 'Inception',
      year: '2010',
      lang: 'EN',
      partCount: 3,
      srtText: SAMPLE_SRT,
    });
    expect(mdEn.markdown).toContain('All-in-One Lightweight Pack');
    expect(mdEn.markdown).not.toContain('## subtitles_aligned.srt');
  });

  it('never leaks 127.0.0.1:3000 into prompts or packs — rewrites to publicBaseUrl or omits', () => {
    const localUrl = 'http://127.0.0.1:3000/api/providers/movie-stream/vod-4k/12345.mp4';
    expect(resolvePublicSourceVideoUrl(localUrl, 'https://riffantv.duckdns.org')).toBe(
      'https://riffantv.duckdns.org/api/providers/movie-stream/vod-4k/12345.mp4'
    );
    expect(resolvePublicSourceVideoUrl('/api/belix/stream/743023.m3u8', 'https://riffantv.duckdns.org')).toBe(
      'https://riffantv.duckdns.org/api/belix/stream/743023.m3u8'
    );
    expect(resolvePublicSourceVideoUrl(localUrl, 'http://localhost:3000')).toBeNull();
    expect(resolvePublicSourceVideoUrl(localUrl, '')).toBeNull();

    const rewrittenPack = buildLightweightScriptPackMarkdown({
      title: 'In Time',
      year: '2011',
      lang: 'ES',
      partCount: 4,
      sourceVideoUrl: localUrl,
      publicBaseUrl: 'https://riffantv.duckdns.org',
    });
    expect(rewrittenPack.markdown).not.toContain('127.0.0.1:3000');
    expect(rewrittenPack.markdown).toContain(
      'https://riffantv.duckdns.org/api/providers/movie-stream/vod-4k/12345.mp4'
    );

    const omittedPack = buildLightweightScriptPackMarkdown({
      title: 'In Time',
      year: '2011',
      lang: 'ES',
      partCount: 4,
      sourceVideoUrl: localUrl,
      publicBaseUrl: 'http://127.0.0.1:3000',
    });
    expect(omittedPack.markdown).not.toContain('127.0.0.1:3000');
    expect(omittedPack.markdown).not.toContain('"sourceVideoUrl"');
  });

  it('prefers external web source links (Movidy/Gnula/Vest) and unwraps hls-proxy URLs while blocking Xtream credentials', () => {
    const wrappedHls =
      'https://riffantv.duckdns.org/api/hls-proxy/stream.m3u8?url=https%3A%2F%2Fsj2.ibra.lat%2Fs%3DOK719tateef&referer=https%3A%2F%2Fnupload.my%2F';

    // Prefer clean catalog pageUrl (Movidy/Gnula/SeriesMetro) over embed sourceUrl (e.g. nupload.my)
    expect(
      resolveExternalSourceVideoUrl(wrappedHls, {
        pageUrl: 'https://movidy.work/ver/in-time-2011',
        sourceUrl: 'https://nupload.my/embed/abc',
        gnulaUrl: 'https://gnula.example/in-time',
        publicOrigin: 'https://riffantv.duckdns.org',
      })
    ).toBe('https://movidy.work/ver/in-time-2011');

    // Fall back to catalog Movidy/Gnula/Vest URL over embed sourceUrl and wrapped proxy URL
    expect(
      resolveExternalSourceVideoUrl(wrappedHls, {
        sourceUrl: 'https://nupload.my/embed/abc',
        movidyUrl: 'https://movidy.example/in-time',
        publicOrigin: 'https://riffantv.duckdns.org',
      })
    ).toBe('https://movidy.example/in-time');

    // Use embed sourceUrl when no clean catalog pageUrl or catalog URL exists
    expect(
      resolveExternalSourceVideoUrl(wrappedHls, {
        sourceUrl: 'https://seriesmetro.example/in-time-2011',
        publicOrigin: 'https://riffantv.duckdns.org',
      })
    ).toBe('https://seriesmetro.example/in-time-2011');

    // Unwrap hls-proxy URL when no external page URL is present
    expect(
      resolveExternalSourceVideoUrl(wrappedHls, {
        publicOrigin: 'https://riffantv.duckdns.org',
      })
    ).toBe('https://sj2.ibra.lat/s=OK719tateef');

    // Master prompt itself must unwrap hls-proxy URLs when called directly
    const directPrompt = buildCineStudioV3MasterPrompt({
      title: 'In Time',
      year: '2011',
      partCount: 3,
      targetPartDurationSec: 75,
      lang: 'ES',
      sourceVideoUrl: wrappedHls,
      hasVisualRefPack: false,
    });
    expect(directPrompt).toContain('https://sj2.ibra.lat/s=OK719tateef');
    expect(directPrompt).not.toContain('api/hls-proxy/stream.m3u8');

    // Never leak Xtream credentials
    const credUrl = 'http://portal.example:8080/movie/myuser/mypass/12345.mp4';
    expect(
      resolveExternalSourceVideoUrl(credUrl, {
        publicOrigin: 'https://riffantv.duckdns.org',
      })
    ).toBeNull();

    const mdPack = buildLightweightScriptPackMarkdown({
      title: 'In Time',
      year: '2011',
      lang: 'ES',
      partCount: 4,
      sourceVideoUrl: wrappedHls,
      pageUrl: 'https://movidy.work/ver/in-time-2011',
      sourcePageUrl: 'https://nupload.my/embed/abc',
      publicBaseUrl: 'https://riffantv.duckdns.org',
    });
    expect(mdPack.markdown).toContain('https://movidy.work/ver/in-time-2011');
    expect(mdPack.markdown).not.toContain('api/hls-proxy/stream.m3u8');
  });

  it('allows internal app /api/ stream URLs (relative and local loopback) while blocking metadata or non-api hosts', () => {
    expect(isTrustedAppApiStreamUrl('/api/hls-proxy/stream.m3u8?url=https%3A%2F%2Fcdn.example%2Fa.m3u8')).toBe(true);
    expect(isTrustedAppApiStreamUrl('http://127.0.0.1:3000/api/hls-proxy/stream.m3u8?url=https%3A%2F%2Fcdn.example%2Fa.m3u8')).toBe(true);
    expect(isTrustedAppApiStreamUrl('http://localhost:3000/api/belix/vod/534822.mkv?raw=1')).toBe(true);
    expect(isTrustedAppApiStreamUrl('http://[::1]:3000/api/providers/vod/123.mp4')).toBe(true);
    expect(isTrustedAppApiStreamUrl('http://169.254.169.254/latest/meta-data/')).toBe(false);
    expect(isTrustedAppApiStreamUrl('http://127.0.0.1:5432/api/test')).toBe(false);
    expect(isTrustedAppApiStreamUrl('http://127.0.0.1:3000/admin/secret')).toBe(false);
  });
});
