import { describe, expect, it } from 'vitest';
import {
  classifyCorrelationBucket,
  classifyTrackFailureStage,
  computeDeployAuditDiff,
  computePercentile,
  detectTrackNeedsRemux,
  formatDeployAuditMarkdown,
  summarizeAuditProviders,
  type DeployAuditTrackRow,
  type DeploySignalAuditSummary,
} from './deploySignalAuditService.ts';

describe('deploySignalAuditService pure analytics', () => {
  it('computes p50 and p95 percentiles cleanly ignoring zero/invalid samples', () => {
    expect(computePercentile([], 0.5)).toBeNull();
    expect(computePercentile([0, -5], 0.5)).toBeNull();
    expect(computePercentile([120, 400, 900, 1500, 4200], 0.5)).toBe(900);
    expect(computePercentile([120, 400, 900, 1500, 4200], 0.95)).toBe(1500);
  });

  it('classifies failure stages across auth, segment, codec, viewer_active, and manifest', () => {
    expect(classifyTrackFailureStage({ status: 'up' })).toBe('none');
    expect(
      classifyTrackFailureStage({ status: 'unknown', failureReason: 'viewer_active_protected' })
    ).toBe('viewer_active');
    expect(
      classifyTrackFailureStage({
        status: 'down',
        httpStatus: 403,
        failureReason: 'seg_http_403_blocked',
      })
    ).toBe('segment');
    expect(
      classifyTrackFailureStage({
        status: 'down',
        httpStatus: 401,
        failureReason: 'http_401_unauthorized',
      })
    ).toBe('auth');
    expect(
      classifyTrackFailureStage({
        status: 'down',
        containerValid: false,
        failureReason: 'invalid_segment_binary',
      })
    ).toBe('segment');
    expect(
      classifyTrackFailureStage({ status: 'degraded', audioOnly: true })
    ).toBe('codec');
    expect(
      classifyTrackFailureStage({
        status: 'down',
        httpStatus: 404,
        failureReason: 'http_404_offline',
      })
    ).toBe('manifest');
  });

  it('detects codecs requiring audio remux or HEVC transcode', () => {
    expect(detectTrackNeedsRemux({ videoCodec: 'h264', audioCodec: 'aac', isHevc: false })).toBe(false);
    expect(detectTrackNeedsRemux({ videoCodec: 'h264', audioCodec: 'mp2', isHevc: false })).toBe(true);
    expect(detectTrackNeedsRemux({ videoCodec: 'h264', audioCodec: 'ec-3', isHevc: false })).toBe(true);
    expect(detectTrackNeedsRemux({ videoCodec: 'hev1.1.6', audioCodec: 'aac', isHevc: false })).toBe(true);
  });

  it('summarizes providers and computes deploy-to-deploy diffs accurately', () => {
    const tracks: DeployAuditTrackRow[] = [
      {
        channelId: 'mplus-champions',
        channelName: 'M+ Liga de Campeones',
        channelGroup: 'champions',
        providerId: 'vod-4k',
        trackLabel: 'VOD 4K',
        sourceUrl: '/api/providers/live/vod-4k/397489.m3u8',
        isCurrentPrimary: true,
        recommendedRank: 1,
        score: 92,
        status: 'up',
        httpStatus: 200,
        failureStage: 'none',
        failureReason: null,
        manifestMs: 1100,
        segmentMs: 420,
        throughputKbps: 12000,
        estimatedBitrateKbps: 6000,
        bufferMarginRatio: 2.0,
        videoCodec: 'h264',
        audioCodec: 'aac',
        needsRemux: false,
        containerValid: true,
        historicalCuts: 0,
        measuredAtMs: 1_700_000_000_000,
      },
      {
        channelId: 'mplus-champions',
        channelName: 'M+ Liga de Campeones',
        channelGroup: 'champions',
        providerId: '24tv',
        trackLabel: '24TV',
        sourceUrl: '/api/providers/live/24tv/182817.m3u8',
        isCurrentPrimary: false,
        recommendedRank: 2,
        score: 5,
        status: 'down',
        httpStatus: 404,
        failureStage: 'manifest',
        failureReason: 'http_404_offline',
        manifestMs: 520,
        segmentMs: null,
        throughputKbps: null,
        estimatedBitrateKbps: null,
        bufferMarginRatio: null,
        videoCodec: null,
        audioCodec: null,
        needsRemux: false,
        containerValid: null,
        historicalCuts: 3,
        measuredAtMs: 1_700_000_000_000,
      },
    ];

    const providers = summarizeAuditProviders(tracks);
    expect(providers['vod-4k'].upPct).toBe(100);
    expect(providers['vod-4k'].p50ManifestMs).toBe(1100);
    expect(providers['24tv'].upPct).toBe(0);
    expect(providers['24tv'].topFailureReasons[0]).toEqual({
      reason: 'http_404_offline',
      count: 1,
    });

    const diff = computeDeployAuditDiff(
      [
        { channelId: 'ch-1', channelName: 'La 1', group: 'tdt', playable: false, bestLatencyMs: null },
        { channelId: 'ch-2', channelName: 'Antena 3', group: 'tdt', playable: true, bestLatencyMs: 3200 },
        { channelId: 'ch-3', channelName: 'DAZN LaLiga', group: 'dazn', playable: true, bestLatencyMs: 800 },
      ],
      1100,
      {
        auditId: 'audit-prev',
        deployId: 'build-prev',
        p50ManifestMs: 900,
        channels: [
          { channelId: 'ch-1', channelName: 'La 1', group: 'tdt', playable: true, bestLatencyMs: 500 },
          { channelId: 'ch-2', channelName: 'Antena 3', group: 'tdt', playable: true, bestLatencyMs: 900 },
          { channelId: 'ch-3', channelName: 'DAZN LaLiga', group: 'dazn', playable: false, bestLatencyMs: null },
        ],
      }
    );

    expect(diff.newlyDownChannels).toHaveLength(1);
    expect(diff.newlyDownChannels[0].channelName).toBe('La 1');
    expect(diff.recoveredChannels).toHaveLength(1);
    expect(diff.recoveredChannels[0].channelName).toBe('DAZN LaLiga');
    expect(diff.regressedLatencyChannels).toHaveLength(1);
    expect(diff.regressedLatencyChannels[0].deltaMs).toBe(2300);
    expect(diff.deltaP50ManifestMs).toBe(200);

    const summary: DeploySignalAuditSummary = {
      id: 'audit-curr',
      deployId: 'build-curr',
      triggerType: 'post-deploy',
      scope: 'tdt+football',
      status: 'completed',
      startedAtMs: 1_700_000_000_000,
      finishedAtMs: 1_700_000_015_000,
      durationMs: 15_000,
      channelsTotal: 1,
      channelsPlayable: 1,
      channelsDegraded: 0,
      channelsDown: 0,
      tracksTotal: 2,
      tracksUp: 1,
      tracksDegraded: 0,
      tracksDown: 1,
      p50ManifestMs: 1100,
      p95ManifestMs: 1100,
      p50SegmentMs: 420,
      p95SegmentMs: 420,
      betterAlternatives: 0,
      providerSummary: providers,
      groupSummary: [],
      diffVsPrev: diff,
      userCorrelation: [],
      createdAtMs: 1_700_000_015_000,
    };

    const md = formatDeployAuditMarkdown(summary, tracks);
    expect(md).toContain('# Auditoría Dinámica de Señales (post-deploy)');
    expect(md).toContain('http_404_offline(1)');
    expect(md).toContain('Antena 3 (900ms -> 3200ms)');
  });

  it('classifies VPS vs client correlation diagnosis buckets properly', () => {
    expect(
      classifyCorrelationBucket({
        userP50TtffMs: 6500,
        userFailovers: 1,
        userRebuffers: 0,
        auditBestManifestMs: 3100,
        auditPlayableTracks: 1,
        auditNeedsRemux: false,
      })
    ).toBe('upstream_slow_or_down');

    expect(
      classifyCorrelationBucket({
        userP50TtffMs: 5200,
        userFailovers: 0,
        userRebuffers: 0,
        auditBestManifestMs: 700,
        auditPlayableTracks: 2,
        auditNeedsRemux: true,
      })
    ).toBe('vps_remux_bottleneck');

    expect(
      classifyCorrelationBucket({
        userP50TtffMs: 2800,
        userFailovers: 3,
        userRebuffers: 0,
        auditBestManifestMs: 800,
        auditPlayableTracks: 2,
        auditNeedsRemux: false,
      })
    ).toBe('slot_or_failover_contention');
  });
});
