import { afterEach, describe, expect, it } from 'vitest';
import {
  buildGroupSummaries,
  classifyBenchmarkChannelGroup,
  computeLatencyJitterAndP95,
  inspectSegmentContainerValidity,
  scoreTrackBenchmark,
  sortTracksForBenchmarkRecommendation,
} from '../server/services/channelBenchmarkScoring.ts';
import {
  isManualPriorityChannelTrack,
  resetChannelPrioritiesInMemoryForTests,
  setChannelTrackPriorityInMemoryForTests,
} from '../server/services/channelPriorityStore.ts';
import { isRemovedLaligaTrackSignal, sortTdtTracksForProfile } from '../server/routes/iptv.ts';
import type { ChannelBenchmarkEntry, TrackBenchmarkMetrics } from '../src/shared/channelBenchmarkTypes.ts';
import type { SpanishTdtChannel } from '../src/typesMediaAndSports.ts';

function makeTrackMetric(overrides: Partial<TrackBenchmarkMetrics> = {}): TrackBenchmarkMetrics {
  return {
    trackId: 't1',
    label: 'Signal 1',
    quality: '1080p',
    lang: 'ES',
    sourceUrl: '/api/providers/live/24tv/182848.m3u8',
    providerId: '24tv',
    providerName: '24TV',
    isCurrentPrimary: false,
    isManualPriority: false,
    recommendedRank: 1,
    score: 80,
    status: 'up',
    continuityScore: 100,
    continuityProbes: 2,
    continuityOk: 2,
    failCount: 0,
    qoeRebuffers: 0,
    qoeFailures: 0,
    historicalCuts: 0,
    audioOnly: false,
    isHevc: false,
    verdict: 'Estable',
    measuredAt: Date.now(),
    ...overrides,
  };
}

describe('Channel benchmark classifier, scorer, and priority overrides', () => {
  afterEach(() => {
    resetChannelPrioritiesInMemoryForTests();
  });

  it('classifies LaLiga/Movistar+, Champions, DAZN España, and TDT channels accurately', () => {
    expect(classifyBenchmarkChannelGroup({ id: 'mplus-laliga', name: 'M+ LaLiga TV' })).toBe('laliga_movistar');
    expect(classifyBenchmarkChannelGroup({ id: 'mplus-1', name: 'Movistar Plus+' })).toBe('laliga_movistar');
    expect(classifyBenchmarkChannelGroup({ id: 'mplus-champions', name: 'M+ Liga de Campeones' })).toBe('champions');
    expect(classifyBenchmarkChannelGroup({ id: 'mplus-champions-2', name: 'M+ Liga de Campeones 2' })).toBe('champions');
    expect(classifyBenchmarkChannelGroup({ id: 'dazn-laliga', name: 'DAZN LaLiga', category: 'dazn' })).toBe('dazn');
    expect(classifyBenchmarkChannelGroup({ id: 'dazn-1', name: 'DAZN 1 España' })).toBe('dazn');
    expect(classifyBenchmarkChannelGroup({ id: 'tdt-la1', name: 'La 1' })).toBe('tdt');
    expect(classifyBenchmarkChannelGroup({ id: 'cat-tv3', name: 'TV3' })).toBe('tdt');
    expect(classifyBenchmarkChannelGroup({ id: 'intl-bbc', name: 'BBC World' })).toBeNull();
  });

  it('validates MPEG-TS 0x47 sync bytes, fMP4 boxes, and rejects HTML/corrupt payloads', () => {
    const validTs = new Uint8Array(400);
    validTs[0] = 0x47;
    validTs[188] = 0x47;
    expect(inspectSegmentContainerValidity(validTs)).toBe(true);

    const corruptTs = new Uint8Array(400);
    corruptTs[0] = 0x47;
    corruptTs[188] = 0x00;
    expect(inspectSegmentContainerValidity(corruptTs)).toBe(false);

    const validMp4 = new Uint8Array(256);
    validMp4[4] = 'm'.charCodeAt(0);
    validMp4[5] = 'o'.charCodeAt(0);
    validMp4[6] = 'o'.charCodeAt(0);
    validMp4[7] = 'f'.charCodeAt(0);
    expect(inspectSegmentContainerValidity(validMp4)).toBe(true);

    const htmlBuf = Buffer.from('<html><body>502 Bad Gateway</body></html>'.repeat(10));
    expect(inspectSegmentContainerValidity(htmlBuf)).toBe(false);
  });

  it('computes jitter and p95 latency and penalizes stalled live encoders and low buffer margins', () => {
    const stats = computeLatencyJitterAndP95([210, 240, 190, 980]);
    expect(stats.jitterMs).toBe(790);
    expect(stats.p95LatencyMs).toBeGreaterThanOrEqual(240);

    const liveVerified = scoreTrackBenchmark({
      status: 'up',
      manifestMs: 280,
      segmentMs: 210,
      bufferMarginRatio: 3.4,
      continuityProbes: 6,
      continuityOk: 6,
      probeRounds: 3,
      probeRoundsOk: 3,
      jitterMs: 85,
      sequenceAdvanced: true,
      containerValid: true,
      failCount: 0,
      qoeRebuffers: 0,
      qoeFailures: 0,
      historicalCuts: 0,
      audioOnly: false,
      isHevc: false,
      quality: '1080p',
    });

    const stalledStream = scoreTrackBenchmark({
      status: 'degraded',
      manifestMs: 320,
      segmentMs: 250,
      bufferMarginRatio: 2.5,
      continuityProbes: 6,
      continuityOk: 6,
      probeRounds: 3,
      probeRoundsOk: 3,
      jitterMs: 90,
      sequenceAdvanced: false,
      sequenceStalled: true,
      containerValid: true,
      failCount: 0,
      qoeRebuffers: 0,
      qoeFailures: 0,
      historicalCuts: 0,
      audioOnly: false,
      isHevc: false,
    });

    const lowMarginStream = scoreTrackBenchmark({
      status: 'up',
      manifestMs: 600,
      segmentMs: 1400,
      bufferMarginRatio: 0.85,
      continuityProbes: 4,
      continuityOk: 4,
      probeRounds: 3,
      probeRoundsOk: 3,
      jitterMs: 400,
      sequenceAdvanced: true,
      containerValid: true,
      failCount: 0,
      qoeRebuffers: 0,
      qoeFailures: 0,
      historicalCuts: 0,
      audioOnly: false,
      isHevc: false,
    });

    expect(liveVerified.score).toBeGreaterThanOrEqual(92);
    expect(liveVerified.verdict).toBe('Óptima · vivo verificado');
    expect(stalledStream.verdict).toBe('Stream congelado (sin avance)');
    expect(stalledStream.score).toBeLessThan(liveVerified.score - 35);
    expect(lowMarginStream.verdict).toContain('Margen bajo');
    expect(lowMarginStream.score).toBeLessThan(liveVerified.score - 20);
  });

  it('ranks zero-cut fast H.264/AAC streams above slow, cut-prone, HEVC, audio-only, or down streams', () => {
    const optimal = scoreTrackBenchmark({
      status: 'up',
      manifestMs: 420,
      segmentMs: 310,
      throughputKbps: 2600,
      continuityProbes: 2,
      continuityOk: 2,
      failCount: 0,
      qoeRebuffers: 0,
      qoeFailures: 0,
      historicalCuts: 0,
      audioOnly: false,
      isHevc: false,
      quality: '1080p',
    });

    const unstableWithCuts = scoreTrackBenchmark({
      status: 'up',
      manifestMs: 750,
      segmentMs: 650,
      throughputKbps: 1500,
      continuityProbes: 2,
      continuityOk: 2,
      failCount: 1,
      qoeRebuffers: 4,
      qoeFailures: 2,
      historicalCuts: 4,
      audioOnly: false,
      isHevc: false,
      quality: '1080p',
    });

    const hevcStream = scoreTrackBenchmark({
      status: 'up',
      manifestMs: 620,
      segmentMs: 500,
      throughputKbps: 2200,
      continuityProbes: 2,
      continuityOk: 2,
      failCount: 0,
      qoeRebuffers: 0,
      qoeFailures: 0,
      historicalCuts: 0,
      audioOnly: false,
      isHevc: true,
      quality: '4K HEVC',
    });

    const audioOnly = scoreTrackBenchmark({
      status: 'degraded',
      manifestMs: 400,
      continuityProbes: 1,
      continuityOk: 1,
      failCount: 0,
      qoeRebuffers: 0,
      qoeFailures: 0,
      historicalCuts: 0,
      audioOnly: true,
      isHevc: false,
    });

    const downStream = scoreTrackBenchmark({
      status: 'down',
      httpStatus: 502,
      continuityProbes: 1,
      continuityOk: 0,
      failCount: 2,
      qoeRebuffers: 0,
      qoeFailures: 1,
      historicalCuts: 2,
      audioOnly: false,
      isHevc: false,
    });

    expect(optimal.score).toBeGreaterThanOrEqual(86);
    expect(optimal.verdict).toBe('Óptima · 0 cortes');
    expect(optimal.score).toBeGreaterThan(hevcStream.score);
    expect(hevcStream.score).toBeGreaterThan(unstableWithCuts.score);
    expect(unstableWithCuts.verdict).toContain('Inestable');
    expect(audioOnly.score).toBeLessThanOrEqual(35);
    expect(downStream.score).toBeLessThanOrEqual(12);
    expect(downStream.verdict).toBe('Caído HTTP 502');

    const sorted = sortTracksForBenchmarkRecommendation([
      makeTrackMetric({ trackId: 'down', score: downStream.score, status: 'down' }),
      makeTrackMetric({ trackId: 'cuts', score: unstableWithCuts.score }),
      makeTrackMetric({ trackId: 'opt', score: optimal.score }),
    ]);
    expect(sorted.map((t) => t.trackId)).toEqual(['opt', 'cuts', 'down']);
  });

  it('builds group provider rankings ordered by avgScore and tracks cuts', () => {
    const entry: ChannelBenchmarkEntry = {
      channelId: 'mplus-laliga',
      dial: 54,
      name: 'M+ LaLiga',
      network: 'Movistar+',
      category: 'deportes',
      group: 'laliga_movistar',
      currentPrimaryUrl: '/api/providers/live/vod-4k/397519.m3u8',
      currentPrimaryLabel: 'VOD 4K',
      currentPrimaryScore: 55,
      recommendedUrl: '/api/providers/live/24tv/182848.m3u8',
      recommendedLabel: '24TV',
      recommendedScore: 93,
      hasBetterAlternative: true,
      totalTracks: 2,
      upTracks: 1,
      degradedTracks: 1,
      downTracks: 0,
      totalCuts: 3,
      bestTrackLatencyMs: 390,
      tracks: [
        makeTrackMetric({
          providerId: '24tv',
          providerName: '24TV',
          score: 93,
          manifestMs: 390,
          historicalCuts: 0,
          status: 'up',
        }),
        makeTrackMetric({
          providerId: 'vod-4k',
          providerName: 'VOD 4K',
          score: 55,
          manifestMs: 2400,
          historicalCuts: 3,
          status: 'degraded',
        }),
      ],
      measuredAt: Date.now(),
    };

    const summaries = buildGroupSummaries([entry]);
    const laliga = summaries.find((s) => s.group === 'laliga_movistar');
    expect(laliga).toBeDefined();
    expect(laliga?.betterAlternativesCount).toBe(1);
    expect(laliga?.totalCuts).toBe(3);
    expect(laliga?.topProviders[0]?.providerId).toBe('24tv');
    expect(laliga?.topProviders[1]?.providerId).toBe('vod-4k');
  });

  it('puts manually pinned track at index 0 in sortTdtTracksForProfile while keeping down tracks demoted', () => {
    const tracks: SpanishTdtChannel['channels'] = [
      {
        id: 't-vod4k',
        label: 'LaLiga · VOD 4K',
        quality: '1080p',
        lang: 'ES',
        sourceUrl: '/api/providers/live/vod-4k/397519.m3u8',
        health: { status: 'up', latencyMs: 700 },
      },
      {
        id: 't-24tv',
        label: 'LaLiga · 24TV',
        quality: '1080p',
        lang: 'ES',
        sourceUrl: '/api/providers/live/24tv/182848.m3u8',
        health: { status: 'up', latencyMs: 350 },
      },
      {
        id: 't-shark',
        label: 'LaLiga · Shark Pro',
        quality: '1080p',
        lang: 'ES',
        sourceUrl: '/api/providers/live/shark-pro/742788.m3u8',
        health: { status: 'down', latencyMs: 5000 },
      },
    ];

    setChannelTrackPriorityInMemoryForTests(
      'mplus-laliga',
      '/api/providers/live/24tv/182848.m3u8',
      '24tv'
    );
    expect(isManualPriorityChannelTrack('mplus-laliga', '/api/providers/live/24tv/182848.m3u8')).toBe(true);

    const ordered = sortTdtTracksForProfile(tracks, 'mplus-laliga', {
      isTvClient: false,
      belixActive: false,
    });
    expect(ordered[0].id).toBe('t-24tv');

    // If manually pinned track goes down, it must NOT remain #1 ahead of healthy signals
    setChannelTrackPriorityInMemoryForTests(
      'mplus-laliga',
      '/api/providers/live/shark-pro/742788.m3u8',
      'shark-pro'
    );
    const orderedWhenPinnedDown = sortTdtTracksForProfile(tracks, 'mplus-laliga', {
      isTvClient: false,
      belixActive: false,
    });
    expect(orderedWhenPinnedDown[0].id).not.toBe('t-shark');
  });

  it('flags removed shark-pro/729724 track only on dazn-laliga and mplus-laliga', () => {
    expect(
      isRemovedLaligaTrackSignal('dazn-laliga', {
        id: 'daznll-sharkpro',
        label: 'Señal 3 LaLiga Directo FHD · Shark Pro',
        sourceUrl: '/api/providers/live/shark-pro/729724.m3u8',
      })
    ).toBe(true);
    expect(
      isRemovedLaligaTrackSignal('mplus-laliga', {
        id: 'mlaliga-sharkpro',
        sourceUrl: '/api/providers/live/shark-pro/729724.m3u8',
      })
    ).toBe(true);
    expect(
      isRemovedLaligaTrackSignal('mplus-hypermotion', {
        id: 'mhyper-sharkpro-alt',
        sourceUrl: '/api/providers/live/shark-pro/729724.m3u8',
      })
    ).toBe(false);
  });

  it('demotes sluggish (>2800ms) or rebuffering up tracks below fast healthy tracks in sortTdtTracksForProfile', () => {
    const now = Date.now();
    const tracks: SpanishTdtChannel['channels'] = [
      {
        id: 'slow-lagging',
        label: 'La 1 · VOD 4K',
        quality: '1080p',
        lang: 'ES',
        sourceUrl: '/api/providers/live/vod-4k/397609.m3u8',
        health: { status: 'up', latencyMs: 3200, qoeRebuffers: 3, checkedAt: now },
      },
      {
        id: 'fast-clean',
        label: 'La 1 · 24TV',
        quality: '1080p',
        lang: 'ES',
        sourceUrl: '/api/providers/live/24tv/999001.m3u8',
        health: { status: 'up', latencyMs: 260, qoeRebuffers: 0, checkedAt: now },
      },
    ];
    const ordered = sortTdtTracksForProfile(tracks, 'tdt-la1', {
      isTvClient: false,
      belixActive: false,
    });
    expect(ordered[0].id).toBe('fast-clean');
  });
});
