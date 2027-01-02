import { test } from 'vitest';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { parseSeriesMetroCardsFromHtml } from '../server/services/catalogRefreshHelpers/catalogSourceScrapers.ts';
import {
  flushPlaybackDiagnosticsDiskWritesForTests,
  formatPlaybackDiagnosticsMarkdown,
  queryPlaybackDiagnostics,
  recordClientPlaybackTrace,
  recordServerProxySpan,
  resetPlaybackDiagnosticsForTests,
  sanitizeDiagnosticHost,
} from '../server/services/playbackDiagnosticLog.ts';
import {
  generateAndSavePlaybackDiagnosticReport,
  getLatestSavedPlaybackReport,
  getSavedPlaybackReportById,
  listSavedPlaybackReports,
} from '../server/services/playbackDiagnosticReportsStore.ts';

test('Phase 3: SeriesMetro parser extracts both featured hero <article> and full anchor catalog grid without stopping at 1', () => {
  const html = `
    <section class="hero">
      <article class="post featured">
        <a href="/serie/hero-show/">
          <img src="/uploads/hero.jpg" alt="Hero Show" />
          <h2 class="entry-title">Hero Show</h2>
          <span class="year">2026</span>
        </a>
      </article>
    </section>
    <div class="catalog-grid">
      <div class="TPost">
        <a href="/serie/la-casa-nueva/?ref=home">
          <img src="data:image/gif;base64,R0lGODlhAQABAAAAACw=" data-original="https://cdn.seriesmetro.net/posters/casa.webp" alt="La Casa Nueva" />
          <h3>La Casa Nueva</h3>
        </a>
      </div>
      <div class="TPost">
        <a href="https://www3.seriesmetro.net/series/detective-nocturno/">
          <img srcset="//img.seriesmetro.net/detective-300.jpg 300w, //img.seriesmetro.net/detective-600.jpg 600w" alt="Detective Nocturno" />
        </a>
      </div>
      <div class="TPost">
        <a href="/series/page/2/">
          <img src="/uploads/next.jpg" alt="Siguiente" />
        </a>
      </div>
      <div class="TPost">
        <a href="/serie/horizontes-ocultos/">
          <div style="background-image:url('/uploads/horizontes.jpg')"></div>
          <h4>Horizontes Ocultos</h4>
        </a>
      </div>
    </div>
  `;

  const cards = parseSeriesMetroCardsFromHtml(html, 'https://www3.seriesmetro.net', 20);
  assert.equal(cards.length, 4, `Expected 4 valid series cards (not 1), got ${cards.length}`);
  assert.deepEqual(
    cards.map((c) => c.slug),
    ['hero-show', 'la-casa-nueva', 'detective-nocturno', 'horizontes-ocultos']
  );
  assert.equal(cards[1].href, 'https://www3.seriesmetro.net/serie/la-casa-nueva/');
  assert.equal(cards[1].poster, 'https://cdn.seriesmetro.net/posters/casa.webp');
  assert.equal(cards[2].poster, 'https://img.seriesmetro.net/detective-300.jpg');
  assert.equal(cards[3].poster, 'https://www3.seriesmetro.net/uploads/horizontes.jpg');
});

test('Phase 4: playbackDiagnosticLog persists JSONL traces + server spans, strips secrets, hydrates after restart, and formats Markdown', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'riffan-diag-test-'));
  try {
    resetPlaybackDiagnosticsForTests(tmpDir);

    assert.equal(
      sanitizeDiagnosticHost('https://user:pass@cdn.example.com/live/ch1.m3u8?token=SECRET123'),
      'cdn.example.com'
    );
    assert.equal(
      sanitizeDiagnosticHost('/api/hls-proxy?url=https%3A%2F%2Forigin.example.org%2Fstream.m3u8%3Fkey%3Dabc'),
      'origin.example.org'
    );

    recordClientPlaybackTrace({
      traceId: 'pb-test-001',
      sessionStage: 'playing',
      outcome: 'playing',
      contentType: 'live',
      trigger: 'tdt_channel_click',
      channelId: 'tdt-la1',
      title: 'La 1 HD',
      platform: 'web',
      deviceSummary: 'Chrome/Windows cores=8',
      network: { effectiveType: '4g', downlinkMbps: 25, rttMs: 32 },
      trackCount: 3,
      initialTrackIndex: 0,
      finalTrackIndex: 0,
      activeTrackLabel: 'RTVE Directo',
      sourceHost: 'https://rtvelivestream.rtve.es/rtvesec/la1/la1_main.m3u8?secret=nope',
      proxyEndpoint: 'hls-proxy',
      routeMode: 'turbostream-direct',
      turboEdge: true,
      turboCache: 'hit',
      turboIntegrity: 'verified-container',
      resolution: '1920x1080',
      ttffFromClickMs: 640,
      ttffFromLoadMs: 590,
      firstPresentedFrameMs: 690,
      manifestLoadMs: 85,
      levelLoadMs: 62,
      firstFragLoadMs: 140,
      rebufferCount: 0,
      totalRebufferMs: 0,
      failoverCount: 0,
      errorCount: 0,
      events: [
        { tMs: 0, deltaMs: 0, phase: 'user_click', detail: { trigger: 'tdt_channel_click' } },
        { tMs: 85, deltaMs: 85, phase: 'manifest_loaded', detail: { route: 'turbostream-direct', edge: true, cache: 'hit' } },
        { tMs: 640, deltaMs: 555, phase: 'playing_first_time', detail: { ttffFromClickMs: 640 } },
      ],
    });

    recordServerProxySpan({
      traceId: 'pb-test-001',
      endpoint: 'hls-proxy',
      method: 'GET',
      isRange: true,
      isHead: false,
      targetUrlOrHost: 'https://origin.example.net/live/stream.m3u8?token=HIDDEN',
      routeMode: 'turbostream-direct',
      turboEdge: true,
      turboCache: 'hit',
      statusCode: 200,
      totalMs: 1450,
      bytes: 2048,
    });

    await flushPlaybackDiagnosticsDiskWritesForTests();

    const jsonlPath = path.join(tmpDir, 'playback-traces.jsonl');
    const rawDisk = fs.readFileSync(jsonlPath, 'utf8');
    assert.ok(!rawDisk.includes('SECRET123') && !rawDisk.includes('HIDDEN') && !rawDisk.includes('secret=nope'));

    // Simulate process restart and verify hydration from JSONL on disk
    resetPlaybackDiagnosticsForTests(tmpDir);
    const report = queryPlaybackDiagnostics({ hours: 24, limit: 20 });
    assert.equal(report.summary.totalTraces, 1);
    assert.equal(report.summary.ttffFromClickMs.p50, 640);
    assert.equal(report.summary.firstPresentedFrameMs.p50, 690);
    assert.equal(report.traces[0].sourceHost, 'rtvelivestream.rtve.es');
    assert.equal(report.serverSpansSummary.totalSpans, 1);
    assert.equal(report.serverSpansSummary.recentSlowOrFailedSpans.length, 1);

    const md = formatPlaybackDiagnosticsMarkdown(report);
    assert.ok(md.includes('La 1 HD'));
    assert.ok(md.includes('turbostream-direct'));
    assert.ok(md.includes('playing_first_time'));

    // Verify automatic saved reports snapshot, listing, latest lookup, and disk persistence
    const saved = await generateAndSavePlaybackDiagnosticReport({
      triggerType: 'auto-hourly',
      windowHours: 24,
      limit: 20,
      onlyIfTracesPresent: true,
    });
    assert.ok(saved && saved.id.startsWith('rep-'));
    assert.equal(saved.totalTraces, 1);
    assert.equal(saved.p50TtffMs, 640);

    const list = await listSavedPlaybackReports(10);
    assert.equal(list.length, 1);
    assert.equal(list[0].id, saved.id);
    assert.equal(list[0].triggerType, 'auto-hourly');

    const latest = await getLatestSavedPlaybackReport();
    assert.ok(latest && latest.id === saved.id && latest.markdown.includes('La 1 HD'));

    const fetched = await getSavedPlaybackReportById(saved.id);
    assert.ok(fetched && fetched.id === saved.id);
    assert.equal(await getSavedPlaybackReportById('../etc/passwd'), null);
    assert.ok(fs.existsSync(path.join(tmpDir, 'reports', 'latest-report.md')));
  } finally {
    resetPlaybackDiagnosticsForTests(null);
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
