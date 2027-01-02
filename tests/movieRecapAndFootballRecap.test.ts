import { describe, expect, it } from 'vitest';
import {
  computePartScenePlan,
  isValidMovieRecapPartKey,
  normalizeDurationMin,
  normalizePartLayout,
  resolveDefaultPartLayoutForDuration,
  sanitizeUserFacingMovieRecapError,
} from '../server/services/movieRecapService';
import { isAllowedPublicOriginHostname } from '../server/utils/ssrfGuard';
import { buildMp4DownloadUrl } from '../src/store/useDriveStore';

describe('Movie Recap & Football Recap Guarantees', () => {
  it('maps 3/5/10 min recap durations to exact default 2/3/4 part layouts', () => {
    expect(resolveDefaultPartLayoutForDuration(3)).toBe('2_parts');
    expect(resolveDefaultPartLayoutForDuration(5)).toBe('3_parts');
    expect(resolveDefaultPartLayoutForDuration(10)).toBe('4_parts');

    expect(normalizeDurationMin('3')).toBe(3);
    expect(normalizeDurationMin(5)).toBe(5);
    expect(normalizeDurationMin(999)).toBe(10);

    expect(normalizePartLayout(undefined, 3)).toBe('2_parts');
    expect(normalizePartLayout(undefined, 5)).toBe('3_parts');
    expect(normalizePartLayout(undefined, 10)).toBe('4_parts');
    expect(normalizePartLayout('5_parts', 10)).toBe('5_parts');

    const p2 = computePartScenePlan(6000, '2_parts', { targetDurationMin: 3 });
    expect(p2).toHaveLength(2);
    const p3 = computePartScenePlan(6000, '3_parts', { targetDurationMin: 5 });
    expect(p3).toHaveLength(3);
    const p4 = computePartScenePlan(6000, '4_parts', { targetDurationMin: 10 });
    expect(p4).toHaveLength(4);
  });

  it('validates .mp4 recap part keys and enforces ?download=1 MP4 download URLs', () => {
    expect(isValidMovieRecapPartKey('master')).toBe(true);
    expect(isValidMovieRecapPartKey('master.mp4')).toBe(true);
    expect(isValidMovieRecapPartKey('part-1')).toBe(true);
    expect(isValidMovieRecapPartKey('part-1.mp4')).toBe(true);
    expect(isValidMovieRecapPartKey('part-9')).toBe(false);

    expect(buildMp4DownloadUrl('/api/clips/movie-recap/job_1/video/master')).toBe(
      '/api/clips/movie-recap/job_1/video/master.mp4?download=1'
    );
    expect(buildMp4DownloadUrl('/api/clips/movie-recap/job_1/video/part-2.mp4')).toBe(
      '/api/clips/movie-recap/job_1/video/part-2.mp4?download=1'
    );
    expect(buildMp4DownloadUrl('/api/clips/match-recap/m1/video')).toBe(
      '/api/clips/match-recap/m1/video?download=1'
    );
  });

  it('sanitizes FFmpeg / 502 / internal proxy URLs from user-facing recap errors', () => {
    const clean = sanitizeUserFacingMovieRecapError(
      'FFmpeg exited 1: HTTP error 502 Bad Gateway http://127.0.0.1:3000/api/hls-proxy?url=secret'
    );
    expect(clean).not.toMatch(/ffmpeg/i);
    expect(clean).not.toMatch(/127\.0\.0\.1/);
    expect(clean).not.toMatch(/502/i);
    expect(clean).not.toMatch(/hls-proxy/i);
    expect(clean.length).toBeGreaterThan(15);
  });

  it('allows the configured PUBLIC_BASE_URL domain plus loopback/private origins (config-driven SSRF guard)', () => {
    // El SSRF guard ya no hardcodea dominios: permite localhost/loopback,
    // el hostname configurado vía PUBLIC_BASE_URL/PUBLIC_DOMAIN y extraDomain.
    expect(isAllowedPublicOriginHostname('127.0.0.1')).toBe(true);
    expect(isAllowedPublicOriginHostname('localhost')).toBe(true);
    expect(isAllowedPublicOriginHostname('evil.example.com')).toBe(false);
    // Dominio configurado explícitamente vía extraDomain:
    expect(isAllowedPublicOriginHostname('tvriffan.aimstudio', 'tvriffan.aimstudio')).toBe(true);
    expect(isAllowedPublicOriginHostname('app.tvriffan.aimstudio', 'tvriffan.aimstudio')).toBe(true);
    expect(isAllowedPublicOriginHostname('app.aimstudio', 'tvriffan.aimstudio')).toBe(false);
  });

  it('supports 4-6 min guided movie recap durations, 4 dramatic acts, and subtitle wrapping', async () => {
    const { wrapSubtitleLines } = await import('../server/services/movieRecapService');
    const { resolveHighlightsDimensions } = await import('../server/services/clipFfmpegRenderer');
    const { compareAutoGoalChronological } = await import('../server/services/teamAutoGoalDvrService');

    expect(normalizeDurationMin(4)).toBe(4);
    expect(normalizeDurationMin(6)).toBe(6);
    expect(normalizeDurationMin(undefined)).toBe(5);
    expect(resolveDefaultPartLayoutForDuration(4)).toBe('4_parts');
    expect(resolveDefaultPartLayoutForDuration(6)).toBe('4_parts');

    const fourActs = computePartScenePlan(6000, '4_parts', { targetDurationMin: 5 });
    expect(fourActs.map((a) => a.actTitle)).toEqual([
      'Planteamiento',
      'Detonante y Nudo',
      'Giro Argumental',
      'Clímax',
    ]);

    const lines = wrapSubtitleLines(
      'Una revelación inesperada cambia por completo el rumbo del protagonista en la historia.',
      42
    );
    expect(lines).toHaveLength(2);
    expect(lines[0].length).toBeLessThanOrEqual(42);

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
