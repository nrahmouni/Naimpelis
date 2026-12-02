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
    expect(captured).toHaveLength(0); // waits 9.5s for celebration buffer

    vi.advanceTimersByTime(9_600);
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
    vi.advanceTimersByTime(18_500);
    expect(captured).toHaveLength(2);
    expect(captured[1].via).toBe('fallback_timeout');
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
    expect(getClipRenderQueueStats().maxConcurrent).toBe(2);
  });
});
