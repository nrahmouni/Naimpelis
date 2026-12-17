import { describe, expect, it } from 'vitest';
import { isAllowedPublicOriginHostname } from '../server/utils/ssrfGuard';
import { buildMp4DownloadUrl } from '../src/store/useDriveStore';
import { resolveHighlightsDimensions } from '../server/services/clipFfmpegRenderer';
import { compareAutoGoalChronological } from '../server/services/teamAutoGoalDvrService';

describe('Football clips and public origins', () => {
  it('allows explicitly configured origins and rejects unrelated domains', () => {
    expect(isAllowedPublicOriginHostname('tvriffan.aimstudio', 'aimstudio')).toBe(true);
    expect(isAllowedPublicOriginHostname('app.aimstudio', 'aimstudio')).toBe(true);
    expect(isAllowedPublicOriginHostname('tvriffan.ai.studio', 'ai.studio')).toBe(true);
    expect(isAllowedPublicOriginHostname('127.0.0.1')).toBe(true);
    expect(isAllowedPublicOriginHostname('evil.example.com')).toBe(false);
  });

  it('preserves match video download URLs', () => {
    expect(buildMp4DownloadUrl('/api/clips/match-recap/m1/video')).toBe('/api/clips/match-recap/m1/video?download=1');
  });
  it('preserves clip dimensions and goal chronology', () => {
    expect(resolveHighlightsDimensions('16:9', '720p')).toEqual({ width: 1280, height: 720 });
    expect(resolveHighlightsDimensions('16:9', '1080p')).toEqual({ width: 1920, height: 1080 });
    expect(resolveHighlightsDimensions('9:16', '720p')).toEqual({ width: 720, height: 1280 });

    const ordered = [
      { minuteLabel: "68'", homeScore: 2, awayScore: 1, createdAt: 300 },
      { minuteLabel: "45+2'", homeScore: 1, awayScore: 1, createdAt: 200 },
      { minuteLabel: "14'", homeScore: 1, awayScore: 0, createdAt: 100 },
    ].sort(compareAutoGoalChronological);
    expect(ordered.map((g) => g.minuteLabel)).toEqual(["14'", "45+2'", "68'"]);
  });
});
