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

  it('allows both tvriffan.aimstudio and tvriffan.ai.studio public origins', () => {
    expect(isAllowedPublicOriginHostname('tvriffan.aimstudio')).toBe(true);
    expect(isAllowedPublicOriginHostname('app.aimstudio')).toBe(true);
    expect(isAllowedPublicOriginHostname('tvriffan.ai.studio')).toBe(true);
    expect(isAllowedPublicOriginHostname('127.0.0.1')).toBe(true);
    expect(isAllowedPublicOriginHostname('evil.example.com')).toBe(false);
  });
});
