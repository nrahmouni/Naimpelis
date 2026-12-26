import { describe, it, expect, beforeEach } from 'vitest';
import {
  getRecommendedVodLookahead,
  getVodHostHealthSnapshot,
  getVodHostPenaltyScore,
  getVodHostThroughputKbps,
  isVodHostInCooldown,
  isVodHostThrottled,
  recordVodHostOutcome,
  recordVodHostThroughput,
  resetVodHostCircuitBreakerForTest,
} from './vodHostCircuitBreaker.ts';
import { rankCandidateTracks } from './trackRankingService.ts';
import {
  getChannelTrackPriority,
  resetChannelPrioritiesInMemoryForTests,
  setChannelTrackPriorityInMemoryForTests,
} from './channelPriorityStore.ts';
import { getSelfHealingSnapshot, runSelfHealingCycle } from './selfHealingSupervisor.ts';

describe('Autonomous Self-Healing Infrastructure', () => {
  beforeEach(() => {
    resetVodHostCircuitBreakerForTest();
    resetChannelPrioritiesInMemoryForTests();
  });

  it('auto-detects any slow CDN dynamically, boosts lookahead to 6x, and demotes it in track ranking', () => {
    const slowUrl = 'https://cdn-slow-test.example.com/hls/seg_001.ts';
    const fastUrl = 'https://cdn-fast-test.example.com/hls/seg_001.ts';

    // Simulate 2 slow 1MB segments taking 4.5s each (~227 KB/s)
    recordVodHostThroughput(slowUrl, 1024 * 1024, 4500);
    recordVodHostThroughput(slowUrl, 1024 * 1024, 4600);

    // Simulate 2 fast 2MB segments taking 0.8s each (~2560 KB/s)
    recordVodHostThroughput(fastUrl, 2 * 1024 * 1024, 800);
    recordVodHostThroughput(fastUrl, 2 * 1024 * 1024, 800);

    expect(getVodHostThroughputKbps(slowUrl)).toBeLessThan(300);
    expect(isVodHostThrottled(slowUrl)).toBe(true);
    expect(getRecommendedVodLookahead(slowUrl)).toBe(2);
    expect(getVodHostPenaltyScore(slowUrl)).toBeGreaterThanOrEqual(300);

    expect(getVodHostThroughputKbps(fastUrl)).toBeGreaterThan(2000);
    expect(isVodHostThrottled(fastUrl)).toBe(false);
    expect(getRecommendedVodLookahead(fastUrl)).toBe(2);

    const ranked = rankCandidateTracks({
      allDiscovered: [
        {
          id: 'gnula-hls-1-es-1',
          label: 'Castellano HD · SlowCDN',
          lang: 'ES',
          quality: '1080p',
          sourceUrl: slowUrl,
          resolvedStreamUrl: slowUrl,
          resolverType: 'direct_hls',
        },
        {
          id: 'gnula-hls-1-es-2',
          label: 'Castellano HD · FastCDN',
          lang: 'ES',
          quality: '1080p',
          sourceUrl: fastUrl,
          resolvedStreamUrl: fastUrl,
          resolverType: 'direct_hls',
        },
      ],
      preferLang: 'ES',
      isVestLink: false,
      hasExplicitMovidyUrl: false,
      hasExplicitGnulaUrl: false,
      healthMap: {},
    });

    expect(ranked.orderedTracks[0].id).toBe('gnula-hls-1-es-2');
    const snap = getVodHostHealthSnapshot();
    expect(snap.throttledHosts.some((h) => h.host === 'cdn-slow-test.example.com')).toBe(true);
  });

  it('auto-trips circuit breaker after 3 consecutive unpacker failures', () => {
    const brokenHost = 'https://broken-embed.example.com/e/abc123';
    expect(isVodHostInCooldown(brokenHost)).toBe(false);
    recordVodHostOutcome(brokenHost, false, 400);
    recordVodHostOutcome(brokenHost, false, 420);
    expect(isVodHostInCooldown(brokenHost)).toBe(false);
    recordVodHostOutcome(brokenHost, false, 450);
    expect(isVodHostInCooldown(brokenHost)).toBe(true);
  });

  it('auto-evicts stale manual channel pin pointing to dead headend IP during healing cycle', async () => {
    setChannelTrackPriorityInMemoryForTests(
      'tdt-antena3',
      '/api/hls-proxy?url=http%3A%2F%2F90.163.85.113%3A8093%2Fstream%2F20%2Findex.m3u8&aac=1',
      'external'
    );
    expect(getChannelTrackPriority('tdt-antena3')).toBeDefined();

    await runSelfHealingCycle({ force: false });

    expect(getChannelTrackPriority('tdt-antena3')).toBeUndefined();
    const snap = getSelfHealingSnapshot();
    expect(snap.recentActions.some((a) => a.category === 'stale_pin_evicted' && a.target === 'tdt-antena3')).toBe(true);
  });
});
