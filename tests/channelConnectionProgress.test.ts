import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { estimateConnectionProgress, advanceConnectionProgress } from '../src/components/player/ChannelConnectionProgress';

describe('estimated live connection progress', () => {
  it('advances with time but never claims readiness', () => {
    expect(estimateConnectionProgress(0,'connecting')).toBe(8);
    expect(estimateConnectionProgress(1000,'connecting')).toBeGreaterThan(8);
    expect(estimateConnectionProgress(100000,'connecting')).toBe(94);
  });
  it('reflects the actual pipeline phase without reaching 100', () => {
    expect(estimateConnectionProgress(0,'buffering')).toBe(62);
    expect(estimateConnectionProgress(0,'switching')).toBe(24);
    for (const phase of ['connecting','buffering','switching','recovering','reconnecting'] as const) {
      expect(estimateConnectionProgress(600000,phase)).toBeLessThan(100);
    }
  });
});


describe('live playback recovery ownership', () => {
  it('does not allow the connection overlay to time out an ongoing live session', () => {
    const overlays = readFileSync('src/components/player/PlayerStageOverlays.tsx', 'utf8');
    const player = readFileSync('src/components/NativeCinemaPlayer.tsx', 'utf8');
    expect(overlays).toContain('onTimeout={videoState.isLive && !isExtracting ? undefined : onLiveConnectionTimeout}');
    expect(player).toContain('if (videoState.isLive && !isExtracting) return;');
  });
  it('retires startup recovery after decoding and does not warm neighbors while viewing', () => {
    const engine = readFileSync('src/components/player/useHlsPlaybackEngine.ts', 'utf8');
    expect(engine).toContain('hlsRef.current !== hls || (videoState.isLive && decodedLive)');
    expect(engine).not.toContain('triggerBackgroundZappingWarmup');
  });
});
