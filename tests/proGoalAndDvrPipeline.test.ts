import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  buildCanonicalWatchMatchKey,
  diffFootballMatchSnapshots,
} from '../server/services/liveGoalStreamService';
import {
  buildClipFfmpegArgs,
  getClipRenderQueueStats,
  parseDemuxedAvPacket,
} from '../server/routes/clipsRoutes';
import {
  computeAudioBaselineStats,
  GoalAudioSyncController,
  isRoarEnergySpike,
} from '../src/utils/goalAudioSpikeDetector';
import {
  HlsSegmentDvrBuffer,
  selectSegmentsForTimeWindow,
  type BufferedHlsSegment,
} from '../src/utils/hlsSegmentDvrBuffer';
import {
  analyzeAudioPeakWindow,
  isBarcelonaOrMadridMenMatch,
  isValidAutoGoalClipId,
  parseHlsPlaylist,
  selectAudioPeakWindowOffsetSec,
} from '../server/services/teamAutoGoalDvrService';
import type { FootballMatchDetails } from '../src/types';

function makeDetails(patch?: Partial<FootballMatchDetails>): FootballMatchDetails {
  return {
    eventId: '12345',
    homeTeam: 'Real Madrid',
    awayTeam: 'FC Barcelona',
    homeShort: 'RMA',
    awayShort: 'FCB',
    homeScore: '0',
    awayScore: '0',
    statusState: 'live',
    statusLabel: "22'",
    stats: [],
    events: [],
    ...patch,
  };
}

describe('Pillar 2A: Server SSE Live Goal & VAR Diff Watcher', () => {
  it('canonicalizes match watch keys deterministically', () => {
    expect(buildCanonicalWatchMatchKey({ fotmobMatchId: 'fm-998877' })).toBe('fm:998877');
    expect(buildCanonicalWatchMatchKey({ eventId: '701234' })).toBe('espn:701234');
    expect(
      buildCanonicalWatchMatchKey({ homeTeam: 'América de Cali', awayTeam: 'Millonarios' })
    ).toBe('teams:am_rica_de_cali__millonarios');
  });

  it('detects live goal on score increment and timeline event', () => {
    const prev = makeDetails({ homeScore: '1', awayScore: '0', statusLabel: "35'" });
    const next = makeDetails({
      homeScore: '2',
      awayScore: '0',
      statusLabel: "36'",
      events: [
        {
          id: 'g2',
          clock: "36'",
          type: 'goal',
          typeLabel: 'Gol',
          playerName: 'Vinícius Jr',
          side: 'home',
        },
      ],
    });
    const diff = diffFootballMatchSnapshots('espn:12345', prev, next, 5000);
    expect(diff.changed).toBe(true);
    expect(diff.disallowedGoalEvents).toHaveLength(0);
    expect(diff.goalEvents).toHaveLength(1);
    expect(diff.goalEvents[0]).toMatchObject({
      clock: "36'",
      teamSide: 'home',
      teamName: 'RMA',
      playerName: 'Vinícius Jr',
      homeScore: 2,
      awayScore: 0,
    });
  });

  it('detects VAR disallowed goal when score drops or VAR disallowed event arrives', () => {
    const prev = makeDetails({ homeScore: '2', awayScore: '1', statusLabel: "78'" });
    const next = makeDetails({
      homeScore: '1',
      awayScore: '1',
      statusLabel: "79'",
      events: [
        {
          id: 'var1',
          clock: "79'",
          type: 'var',
          typeLabel: 'VAR · Gol anulado',
          playerName: 'Mbappé',
          side: 'home',
          detailText: 'Fuera de juego previo',
        },
      ],
    });
    const diff = diffFootballMatchSnapshots('espn:12345', prev, next, 8000);
    expect(diff.changed).toBe(true);
    expect(diff.goalEvents).toHaveLength(0);
    expect(diff.disallowedGoalEvents).toHaveLength(1);
    expect(diff.disallowedGoalEvents[0].previousHomeScore).toBe(2);
    expect(diff.disallowedGoalEvents[0].homeScore).toBe(1);
  });
});

describe('Pillar 2B: Crowd & Narrator Audio Roar Spike Detector', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('computes baseline RMS stats and detects sustained roar spike above rolling baseline', () => {
    const baseSamples = Array.from({ length: 20 }, (_, i) => ({
      rms: 0.04 + (i % 3) * 0.004,
      timestampMs: 1000 + i * 250,
    }));
    const stats = computeAudioBaselineStats(baseSamples);
    expect(stats.mean).toBeCloseTo(0.044, 2);

    const quietWindow = [
      { rms: 0.045, timestampMs: 10_000 },
      { rms: 0.047, timestampMs: 10_250 },
      { rms: 0.043, timestampMs: 10_500 },
    ];
    expect(isRoarEnergySpike(quietWindow, stats).matched).toBe(false);

    const roarWindow = [
      { rms: 0.05, timestampMs: 11_000 },
      { rms: 0.14, timestampMs: 11_250 },
      { rms: 0.19, timestampMs: 11_500 },
      { rms: 0.22, timestampMs: 11_750 },
    ];
    const roarCheck = isRoarEnergySpike(roarWindow, stats);
    expect(roarCheck.matched).toBe(true);
    expect(roarCheck.peakRms).toBeCloseTo(0.22, 3);
    expect(roarCheck.triggerTimestampMs).toBe(11_750);
  });

  it('locks exact roar peak timestamp and also supports VAR cancellation & muted fallback', () => {
    vi.useFakeTimers();
    vi.setSystemTime(100_000);
    const captured: Array<{ via: string; ts: number }> = [];

    const ctrl = new GoalAudioSyncController({
      fallbackCaptureDelayMs: 22_000,
      onGoalMoment: (m) => {
        captured.push({ via: m.detectedVia, ts: m.momentTimestampMs });
      },
    });

    for (let i = 0; i < 20; i++) {
      ctrl.pushAudioSample(0.035, 100_000 + i * 250);
    }

    ctrl.queuePendingGoal(
      {
        goalKey: 'g1',
        minuteLabel: "44'",
        scorerLabel: 'Lamine Yamal',
        homeScore: '1',
        awayScore: '0',
        notifiedAtMs: 105_000,
      },
      true
    );

    // Feed crowd/narrator roar
    ctrl.pushAudioSample(0.16, 112_000);
    ctrl.pushAudioSample(0.21, 112_250);
    ctrl.pushAudioSample(0.24, 112_500);
    expect(captured).toHaveLength(0); // waits 10s for celebration buffer

    vi.advanceTimersByTime(10_100);
    expect(captured).toHaveLength(1);
    expect(captured[0]).toEqual({ via: 'audio_roar', ts: 112_500 });

    // Queue another goal and cancel by VAR
    ctrl.queuePendingGoal(
      {
        goalKey: 'g2',
        minuteLabel: "61'",
        homeScore: '2',
        awayScore: '0',
        notifiedAtMs: 125_000,
      },
      true
    );
    expect(ctrl.cancelPendingGoalByVar()).toBe(true);
    vi.advanceTimersByTime(30_000);
    expect(captured).toHaveLength(1);

    // Muted stream falls back automatically
    ctrl.queuePendingGoal(
      {
        goalKey: 'g3',
        minuteLabel: "75'",
        homeScore: '2',
        awayScore: '0',
        notifiedAtMs: 160_000,
      },
      false
    );
    vi.advanceTimersByTime(22_500);
    expect(captured).toHaveLength(2);
    expect(captured[1].via).toBe('fallback_timeout');
    ctrl.dispose();
  });

  it('matches 20s retrospective broadcast roar peaks, propagates mediaTimeSec, and processes FIFO multi-goal queue with metadata updates', () => {
    vi.useFakeTimers();
    vi.setSystemTime(200_000);
    const captured: Array<{
      goalKey: string;
      via: string;
      ts: number;
      mediaSec?: number;
      scorer?: string;
      minute: string;
    }> = [];

    const ctrl = new GoalAudioSyncController({
      postRoarDelayMs: 9_500,
      fallbackCaptureDelayMs: 34_000,
      onGoalMoment: (m) => {
        captured.push({
          goalKey: m.task.goalKey,
          via: m.detectedVia,
          ts: m.momentTimestampMs,
          mediaSec: m.momentMediaTimeSec,
          scorer: m.task.scorerLabel,
          minute: m.task.minuteLabel,
        });
      },
    });

    // Establish baseline before scoreboard alert
    for (let i = 0; i < 16; i++) {
      ctrl.pushAudioSample(0.032, 200_000 + i * 250, 120 + i * 0.25);
    }

    // Roar happens BEFORE scoreboard SSE notifies (stream ahead / fast audio)
    ctrl.pushAudioSample(0.17, 205_000, 125.0);
    ctrl.pushAudioSample(0.23, 205_250, 125.25);
    ctrl.pushAudioSample(0.26, 205_500, 125.5);

    // Advance 4 seconds before scoreboard pushes Goal 1, plus queue Goal 2 right after
    vi.setSystemTime(209_500);
    ctrl.queuePendingGoal(
      {
        goalKey: 'g_retro',
        minuteLabel: "31'",
        scorerLabel: 'Raphinha',
        homeScore: '1',
        awayScore: '0',
        notifiedAtMs: 209_500,
      },
      true
    );
    ctrl.queuePendingGoal(
      {
        goalKey: 'g_second',
        minuteLabel: "32'",
        homeScore: '2',
        awayScore: '0',
        notifiedAtMs: 209_600,
      },
      true
    );
    ctrl.updatePendingGoalMetadata('g_second', {
      scorerLabel: 'Pedri (FCB)',
      minuteLabel: "32'",
    });

    // Remaining wait is 9500 - (209500 - 205500) = 5500ms
    vi.advanceTimersByTime(5_600);
    expect(captured).toHaveLength(1);
    expect(captured[0]).toEqual({
      goalKey: 'g_retro',
      via: 'retrospective_roar',
      ts: 205_500,
      mediaSec: 125.5,
      scorer: 'Raphinha',
      minute: "31'",
    });

    // Second goal should now be active in queue; feed roar for Goal 2
    const now2 = Date.now();
    ctrl.pushAudioSample(0.18, now2 + 500, 145.0);
    ctrl.pushAudioSample(0.25, now2 + 750, 145.25);
    ctrl.pushAudioSample(0.21, now2 + 1_000, 145.5);

    vi.advanceTimersByTime(10_000);
    expect(captured).toHaveLength(2);
    expect(captured[1]).toEqual({
      goalKey: 'g_second',
      via: 'audio_roar',
      ts: now2 + 750,
      mediaSec: 145.25,
      scorer: 'Pedri (FCB)',
      minute: "32'",
    });
    ctrl.dispose();
  });
});

describe('Pillar 1 & 4: Raw HLS Segment Ring Buffer (600s DVR)', () => {
  it('selects deduplicated SN-ordered segments overlapping requested window & builds MPEG-TS blob', async () => {
    const now = Date.now();
    const buf = new HlsSegmentDvrBuffer('https://cdn.example/live.m3u8', 600);
    const makeTsPacket = (seed: number) => {
      const b = new Uint8Array(376);
      b[0] = 0x47;
      b[188] = 0x47;
      b[3] = seed;
      return b;
    };

    for (let i = 0; i < 12; i++) {
      const bytes = makeTsPacket(i);
      const seg: BufferedHlsSegment = {
        id: `seg_${i}`,
        sn: 100 + i,
        type: 'main',
        level: 0,
        trackKey: 'main:0',
        startSec: i * 5,
        durationSec: 5,
        receivedAtMs: now - (11 - i) * 5000,
        bytes,
        isMpegTs: true,
        byteLength: bytes.byteLength,
      };
      buf.ingestSegment(seg);
    }

    expect(buf.getBufferedSeconds()).toBe(60);
    expect(buf.hasMediaTime(22)).toBe(true);
    expect(buf.getMediaRange()).toEqual({ startSec: 0, endSec: 60 });

    const extracted = await buf.extractWindowBlob({
      centerTimestampMs: now - 20_000,
      preSec: 10,
      postSec: 10,
    });
    expect(extracted.inputFormat).toBe('ts');
    expect(extracted.mimeType).toBe('video/mp2t');
    expect(extracted.blob.size).toBeGreaterThanOrEqual(376 * 3);

    // Media-clock centerMediaTimeSec windowing ignores receivedAtMs download jitter
    const byMediaCenter = await buf.extractWindowBlob({
      centerMediaTimeSec: 32,
      preSec: 15, // winStartMedia = 17s -> first matched segment starts at 15s -> offset ~2s
      postSec: 10,
    });
    expect(byMediaCenter.inputFormat).toBe('ts');
    expect(byMediaCenter.startOffsetSec).toBeCloseTo(2, 1);

    // Explicit targetMediaTimeSec DVR seek offset calculation
    const byTargetDvr = await buf.extractWindowBlob({
      targetMediaTimeSec: 17,
      durationSec: 25,
    });
    expect(byTargetDvr.startOffsetSec).toBeCloseTo(2, 1);

    const list = selectSegmentsForTimeWindow([], 0, 10_000);
    expect(list).toEqual([]);
    buf.dispose();
  });
});

describe('Pillar 3: Clips Pipeline Queue, Demuxed RFAV, Scorebug & Format Filters', () => {
  it('parses RFAV combined video+audio packet cleanly', () => {
    const vid = Buffer.from('VIDEO_BYTES_1234');
    const aud = Buffer.from('AUDIO_BYTES_56789');
    const header = Buffer.alloc(16);
    header.write('RFAV', 0, 'ascii');
    header.writeUInt32BE(vid.length, 4);
    header.writeUInt32BE(aud.length, 8);
    const pkt = Buffer.concat([header, vid, aud]);

    const parsed = parseDemuxedAvPacket(pkt);
    expect(parsed.videoBuffer.toString()).toBe('VIDEO_BYTES_1234');
    expect(parsed.audioBuffer?.toString()).toBe('AUDIO_BYTES_56789');

    const rawOnly = parseDemuxedAvPacket(vid);
    expect(rawOnly.videoBuffer.toString()).toBe('VIDEO_BYTES_1234');
    expect(rawOnly.audioBuffer).toBeNull();
  });

  it('builds FFmpeg filters for 9:16 and 16:9 with MPEG-TS input, offset trim, logo & broadcast scorebug', () => {
    const argsVertical = buildClipFfmpegArgs({
      inputPath: '/tmp/in.ts',
      inputFormat: 'ts',
      outputPath: '/tmp/out.mp4',
      aspect: '9:16',
      alreadyWatermarked: false,
      hasLogoMark: true,
      clipTitle: 'Gol Yamal',
      scoreLabel: "FCB 2 - 1 RMA · 64'",
      sseofSec: null,
      startOffsetSec: 3.5,
      durationSec: 28,
    });

    expect(argsVertical).toContain('-f');
    expect(argsVertical).toContain('mpegts');
    expect(argsVertical).toContain('-ss');
    expect(argsVertical).toContain('3.50');
    expect(argsVertical).toContain('-t');
    expect(argsVertical).toContain('28');
    const vfVertical = argsVertical[argsVertical.indexOf('-filter_complex') + 1];
    expect(vfVertical).toContain('576:1024');
    expect(vfVertical).toContain('FCB 2 - 1 RMA · 64’');
    expect(vfVertical).toContain(',null[vout]');

    const argsHorizontal = buildClipFfmpegArgs({
      inputPath: '/tmp/in.mp4',
      audioInputPath: '/tmp/aud.mp4',
      inputFormat: 'fmp4',
      outputPath: '/tmp/out2.mp4',
      aspect: '16:9',
      alreadyWatermarked: false,
      hasLogoMark: false,
      clipTitle: '',
      scoreLabel: "AME 1 - 0 MIL · 45'",
      sseofSec: null,
      durationSec: 28,
    });
    expect(argsHorizontal).toContain('1:a?');
    const vfHoriz = argsHorizontal[argsHorizontal.indexOf('-filter_complex') + 1];
    expect(vfHoriz).toContain('1024:576');
    expect(vfHoriz).toContain('AME 1 - 0 MIL · 45’');
    expect(vfHoriz).toContain(',null[vout]');
    expect(getClipRenderQueueStats().maxConcurrent).toBe(1);
  });
});

describe('Pillar 5: 24/7 Server Auto-Goal DVR (FC Barcelona Spain & Real Madrid)', () => {
  it('strictly filters FC Barcelona (Spain men) and Real Madrid matches while excluding Barcelona SC, youth, women, and basketball', () => {
    expect(
      isBarcelonaOrMadridMenMatch({
        homeTeam: 'FC Barcelona',
        awayTeam: 'Atlético de Madrid',
        leagueName: 'LaLiga EA Sports',
      })
    ).toBe(true);
    expect(
      isBarcelonaOrMadridMenMatch({
        homeTeam: 'Arsenal',
        awayTeam: 'Real Madrid',
        leagueName: 'UEFA Champions League',
      })
    ).toBe(true);
    expect(
      isBarcelonaOrMadridMenMatch({
        homeTeam: 'Barcelona SC',
        awayTeam: 'Emelec',
        leagueName: 'LigaPro Ecuador',
      })
    ).toBe(false);
    expect(
      isBarcelonaOrMadridMenMatch({
        homeTeam: 'FC Barcelona Femenino',
        awayTeam: 'Real Madrid Femenino',
        leagueName: 'Liga F',
      })
    ).toBe(false);
    expect(
      isBarcelonaOrMadridMenMatch({
        homeTeam: 'Real Madrid Castilla',
        awayTeam: 'Barça Atlètic',
        leagueName: 'Primera Federación',
      })
    ).toBe(false);
    expect(
      isBarcelonaOrMadridMenMatch({
        homeTeam: 'Real Madrid Baloncesto',
        awayTeam: 'FC Barcelona Basket',
        leagueName: 'Liga Endesa',
      })
    ).toBe(false);
  });

  it('parses HLS master and media playlists cleanly and resolves relative URLs', () => {
    const master = `#EXTM3U
#EXT-X-STREAM-INF:BANDWIDTH=1200000,RESOLUTION=1280x720
720p/stream.m3u8
#EXT-X-STREAM-INF:BANDWIDTH=3500000,RESOLUTION=1920x1080
1080p/stream.m3u8`;
    const parsedMaster = parseHlsPlaylist(master, 'https://cdn.example.com/live/master.m3u8');
    expect(parsedMaster.isMaster).toBe(true);
    expect(parsedMaster.variants).toHaveLength(2);
    expect(parsedMaster.variants[1].url).toBe('https://cdn.example.com/live/1080p/stream.m3u8');

    const media = `#EXTM3U
#EXT-X-MEDIA-SEQUENCE:410
#EXT-X-MAP:URI="init.mp4"
#EXTINF:5.000,
seg410.ts
#EXTINF:4.500,
seg411.ts`;
    const parsedMedia = parseHlsPlaylist(media, 'https://cdn.example.com/live/1080p/stream.m3u8');
    expect(parsedMedia.isMaster).toBe(false);
    expect(parsedMedia.initMapUrl).toBe('https://cdn.example.com/live/1080p/init.mp4');
    expect(parsedMedia.segments).toEqual([
      { sn: 410, durationSec: 5, url: 'https://cdn.example.com/live/1080p/seg410.ts' },
      { sn: 411, durationSec: 4.5, url: 'https://cdn.example.com/live/1080p/seg411.ts' },
    ]);
  });

  it('aligns 28s clip window around server FFmpeg audio roar peak and validates clip IDs safely', () => {
    const samples: Array<{ timeSec: number; rmsDb: number }> = [];
    for (let t = 0; t <= 55; t += 1) {
      const isRoar = t >= 34 && t <= 37;
      samples.push({ timeSec: t, rmsDb: isRoar ? -10 : -28 });
    }
    const offset = selectAudioPeakWindowOffsetSec(samples, 55, 28);
    // Peak ~35s -> window starts at 35 - 18 = 17s
    expect(offset).toBeGreaterThanOrEqual(16);
    expect(offset).toBeLessThanOrEqual(19);

    expect(isValidAutoGoalClipId('bg_1733140000_ab12cd34')).toBe(true);
    expect(isValidAutoGoalClipId('../secret')).toBe(false);
    expect(isValidAutoGoalClipId('bad/id')).toBe(false);
  });

  it('ignores pre-goal ambient spikes using earliestPlausibleTimeSec and waits for full 10s celebration tail', () => {
    const samples: Array<{ timeSec: number; rmsDb: number }> = [];
    // Simulated 90s buffer: early loud foul at t=22s, delayed IPTV goal roar at t=72s
    for (let t = 0; t <= 90; t += 1) {
      const isEarlyFoul = t >= 21 && t <= 23;
      const isGoalRoar = t >= 71 && t <= 76;
      samples.push({ timeSec: t, rmsDb: isGoalRoar ? -9 : isEarlyFoul ? -13 : -28 });
    }

    // Suppose goal alert happened ~50s into buffer -> earliestPlausible = 35s
    const readyAnalysis = analyzeAudioPeakWindow(samples, 90, 28, 35);
    expect(readyAnalysis.confident).toBe(true);
    expect(readyAnalysis.peakTimeSec).toBeGreaterThanOrEqual(71);
    expect(readyAnalysis.peakTimeSec).toBeLessThanOrEqual(76);
    expect(readyAnalysis.tailAfterPeakSec).toBeGreaterThanOrEqual(14);
    expect(readyAnalysis.offsetSec).toBeGreaterThanOrEqual(53);

    // If totalDuration is only 77s (only 4s after roar at 73s), tailAfterPeakSec < 9.5 tells scheduler to wait!
    const earlyCheck = analyzeAudioPeakWindow(samples.slice(0, 78), 77, 28, 35);
    expect(earlyCheck.confident).toBe(true);
    expect(earlyCheck.tailAfterPeakSec).toBeLessThan(9.5);

    expect(
      isBarcelonaOrMadridMenMatch({
        homeTeam: 'FC Barça',
        awayTeam: 'Sevilla',
        leagueName: 'LaLiga',
      })
    ).toBe(true);
  });

  it('catches quieter away-goal narrator surges via local 12s contrast while rejecting flat continuous noise', () => {
    // 1) Continuous flat loud stadium music/chants -> no false roar lock
    const flatSamples = Array.from({ length: 60 }, (_, t) => ({
      timeSec: t,
      rmsDb: -16 + (t % 2) * 0.4,
    }));
    const flatResult = analyzeAudioPeakWindow(flatSamples, 60, 28, 10);
    expect(flatResult.confident).toBe(false);
    expect(flatResult.peakTimeSec).toBeNull();

    // 2) Preceding quiet play (-28 dB for 12s) followed by moderate away-goal surge (-22 dB)
    const awayGoalSamples: Array<{ timeSec: number; rmsDb: number }> = [];
    for (let t = 0; t <= 70; t += 1) {
      let rmsDb = -26;
      if (t >= 34 && t <= 47) rmsDb = -30; // quiet tactical build-up
      if (t >= 49 && t <= 53) rmsDb = -22; // away-goal narrator/crowd surge (~2.5x amplitude vs -30 dB)
      awayGoalSamples.push({ timeSec: t, rmsDb });
    }
    const awayAnalysis = analyzeAudioPeakWindow(awayGoalSamples, 70, 28, 25);
    expect(awayAnalysis.confident).toBe(true);
    expect(awayAnalysis.peakTimeSec).toBeGreaterThanOrEqual(49);
    expect(awayAnalysis.peakTimeSec).toBeLessThanOrEqual(53);
    expect(awayAnalysis.tailAfterPeakSec).toBeGreaterThanOrEqual(17);
  });
});
