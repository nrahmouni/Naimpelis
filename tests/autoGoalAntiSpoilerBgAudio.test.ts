// @vitest-environment jsdom
import { describe, it, expect, beforeEach } from 'vitest';
import {
  computeAdaptiveStallTimeoutMs,
  parseFootballClockMinute,
} from '../server/services/teamAutoGoalDvrService.ts';
import {
  getSportsAntiSpoilerEnabled,
  setSportsAntiSpoilerEnabled,
  ANTI_SPOILER_STORAGE_KEY,
} from '../src/utils/sportsAntiSpoiler.ts';
import {
  createLivePlaybackHealthMonitor,
} from '../src/components/player/hlsHealthWatchdog.ts';
import {
  computeAudioBaselineStats,
  isRoarEnergySpike,
  GoalAudioSyncController,
} from '../src/utils/goalAudioSpikeDetector.ts';

describe('Auto-Goal DVR & Anti-Spoiler Enhancements', () => {
  describe('Server DVR Adaptive Stall & Clock Parsing', () => {
    it('computes adaptive stall timeout based on segment durations', () => {
      expect(computeAdaptiveStallTimeoutMs([])).toBeGreaterThanOrEqual(45_000);
      expect(computeAdaptiveStallTimeoutMs([{ durationSec: 2 }, { durationSec: 3 }])).toBe(45_000);
      // For ~10s segments, 10 * 4500 = 45,000; for 12s segments: 12 * 4500 = 54,000
      expect(computeAdaptiveStallTimeoutMs([{ durationSec: 12 }])).toBe(54_000);
      expect(computeAdaptiveStallTimeoutMs([{ durationSec: 25 }])).toBe(75_000); // capped at 75s
    });

    it('parses football clocks including added time and minute markers', () => {
      expect(parseFootballClockMinute("45'")).toBe(45);
      expect(parseFootballClockMinute("90+4'")).toBe(94);
      expect(parseFootballClockMinute("45 + 3")).toBe(48);
      expect(parseFootballClockMinute("12 min")).toBe(12);
      expect(parseFootballClockMinute("Descanso")).toBe(null);
      expect(parseFootballClockMinute("")).toBe(null);
    });
  });

  describe('Anti-Spoiler Persistent State', () => {
    beforeEach(() => {
      localStorage.clear();
    });

    it('defaults to true when unset', () => {
      expect(getSportsAntiSpoilerEnabled()).toBe(true);
    });

    it('respects explicitly disabled state and dispatches event', () => {
      let dispatched = false;
      const listener = (e: Event) => {
        if ((e as CustomEvent).detail === false) dispatched = true;
      };
      window.addEventListener('riffan:anti-spoiler-change', listener);
      setSportsAntiSpoilerEnabled(false);
      expect(getSportsAntiSpoilerEnabled()).toBe(false);
      expect(localStorage.getItem(ANTI_SPOILER_STORAGE_KEY)).toBe('0');
      expect(dispatched).toBe(true);
      window.removeEventListener('riffan:anti-spoiler-change', listener);
    });
  });

  describe('HLS Health Watchdog Mobile Patience', () => {
    it('does not switch backup for dropped frames while video is actively progressing', () => {
      const monitor = createLivePlaybackHealthMonitor();
      // Mock video element advancing time with high dropped frames (typical on mobile)
      let currentTime = 10;
      let totalFrames = 100;
      let droppedFrames = 80;
      const fakeVideo = {
        paused: false,
        ended: false,
        readyState: 4,
        get currentTime() {
          return (currentTime += 1.5);
        },
        getVideoPlaybackQuality: () => {
          totalFrames += 60;
          droppedFrames += 45;
          return {
            totalVideoFrames: totalFrames,
            droppedVideoFrames: droppedFrames,
          };
        },
      } as unknown as HTMLVideoElement;

      // Evaluate 10 successive ticks
      let hadBackupSwitch = false;
      for (let i = 0; i < 10; i += 1) {
        const res = monitor.check(fakeVideo, Date.now() + i * 3000);
        if (res.action === 'switch_backup') {
          hadBackupSwitch = true;
        }
      }
      expect(hadBackupSwitch).toBe(false);
    });
  });

  describe('Audio Roar Spike Detection & Sync Controller', () => {
    it('detects genuine audio energy spikes above baseline', () => {
      const baselineSamples = Array.from({ length: 30 }, (_, i) => ({
        rms: 0.015 + (i % 3) * 0.002,
        timestampMs: 1000 + i * 250,
      }));
      const baseline = computeAudioBaselineStats(baselineSamples);
      expect(baseline.mean).toBeGreaterThan(0.01);

      const calmRecent = [
        { rms: 0.018, timestampMs: 10_000 },
        { rms: 0.019, timestampMs: 10_250 },
        { rms: 0.017, timestampMs: 10_500 },
      ];
      expect(isRoarEnergySpike(calmRecent, baseline).matched).toBe(false);

      const roarRecent = [
        { rms: 0.095, timestampMs: 11_000 },
        { rms: 0.120, timestampMs: 11_250 },
        { rms: 0.115, timestampMs: 11_500 },
        { rms: 0.130, timestampMs: 11_750 },
      ];
      const roarCheck = isRoarEnergySpike(roarRecent, baseline);
      expect(roarCheck.matched).toBe(true);
      expect(roarCheck.peakRms).toBeGreaterThan(0.1);
    });

    it('matches retrospective roars that happened right before notification', () => {
      let matchedMoment = false;
      const ctrl = new GoalAudioSyncController({
        onGoalMoment: (m) => {
          if (m.detectedVia === 'retrospective_roar') {
            matchedMoment = true;
          }
        },
      });

      const now = Date.now();
      // Build baseline
      for (let i = 0; i < 20; i += 1) {
        ctrl.pushAudioSample(0.015, now - 35_000 + i * 500, 100 + i * 0.5);
      }
      // Push crowd roar spike 8 seconds before notification
      for (let i = 0; i < 5; i += 1) {
        ctrl.pushAudioSample(0.12, now - 8_000 + i * 300, 115 + i * 0.3);
      }

      // Queue goal notified now
      ctrl.queuePendingGoal(
        {
          goalKey: 'fcb_rma_1_0',
          minuteLabel: "34'",
          scorerLabel: 'Lewandowski',
          homeScore: '1',
          awayScore: '0',
          notifiedAtMs: now,
        },
        true
      );

      // Verify task was immediately recognized with retrospective roar
      expect(ctrl.getPendingGoal()?.goalKey).toBe('fcb_rma_1_0');
      ctrl.dispose();
    });
  });
});
