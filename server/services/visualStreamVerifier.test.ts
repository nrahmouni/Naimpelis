import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { analyzeVisualFramePair } from './visualStreamVerifier.ts';

const W = 160;
const H = 90;

function makeDualFrameBuffer(
  paintPixel: (frameIdx: 0 | 1, x: number, y: number) => [number, number, number]
): Buffer {
  const frameBytes = W * H * 3;
  const buf = Buffer.alloc(frameBytes * 2);
  for (const frameIdx of [0, 1] as const) {
    const offset = frameIdx * frameBytes;
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const [r, g, b] = paintPixel(frameIdx, x, y);
        const i = offset + (y * W + x) * 3;
        buf[i] = r;
        buf[i + 1] = g;
        buf[i + 2] = b;
      }
    }
  }
  return buf;
}

describe('visualStreamVerifier analyzeVisualFramePair', () => {
  it('detects animated dark + blue "ESPERE POR FAVOR / LA TRANSMISION COMENZARA PRONTO" waiting slates even when background dots move', () => {
    const buf = makeDualFrameBuffer((frameIdx, x, y) => {
      // Top-left blue "ESPERE POR FAVOR" pill (~5% pixels vivid blue)
      if (x >= 12 && x <= 44 && y >= 12 && y <= 24) {
        return [8, 88, 240];
      }
      // Center white + blue banner text
      if (x >= 16 && x <= 78 && y >= 42 && y <= 50) {
        return x < 42 ? [242, 244, 248] : [14, 96, 248];
      }
      // Animated shimmering left-side radial dot wave between frames 0 and 1
      if (x < 60 && ((x + y + frameIdx * 7) % 13 === 0)) {
        return [90, 96, 110];
      }
      // Dark textured background (~87% pixels)
      return [6, 8, 12];
    });

    const res = analyzeVisualFramePair(buf, W, H);
    assert.equal(res.status, 'slate_waiting');
    assert.ok(res.confidence >= 0.9);
  });

  it('classifies live stadium football broadcast with pitch green and motion as live_match', () => {
    const buf = makeDualFrameBuffer((frameIdx, x, y) => {
      // Scorebug top-left
      if (y >= 6 && y <= 14 && x >= 10 && x <= 55) {
        return x % 6 < 3 ? [235, 235, 235] : [25, 45, 95];
      }
      // Crowd top band
      if (y < 20) {
        return ((x + frameIdx * 4) % 5 === 0) ? [190, 60, 50] : [70, 65, 60];
      }
      // Moving players on pitch
      if (y >= 35 && y <= 65 && Math.abs(x - (50 + frameIdx * 12)) < 4) {
        return [240, 240, 240];
      }
      // Natural turf green
      return [48 + ((x + frameIdx) % 10), 128 + ((y + frameIdx) % 14), 42];
    });

    const res = analyzeVisualFramePair(buf, W, H);
    assert.equal(res.status, 'live_match');
  });

  it('does not falsely mark bright studio or NHL hockey broadcast as slate_waiting', () => {
    const buf = makeDualFrameBuffer((frameIdx, x, y) => {
      // Arena ice / bright studio + dark boards + colored jerseys moving
      if (y >= 24 && y <= 76) {
        if (Math.abs(x - (60 + frameIdx * 10)) < 6) {
          return [210, 35, 40];
        }
        return [218, 224, 232];
      }
      return [40, 48, 62];
    });

    const res = analyzeVisualFramePair(buf, W, H);
    assert.notEqual(res.status, 'slate_waiting');
  });

  it('detects neon-green on dark-striped "ESPERE POR FAVOR / LA TRANSMISION COMENZARA PRONTO" waiting slates as slate_waiting', () => {
    const buf = makeDualFrameBuffer((frameIdx, x, y) => {
      // Top-left bright green "ESPERE POR FAVOR" pill
      if (x >= 10 && x <= 58 && y >= 4 && y <= 14) {
        return [82, 198, 78];
      }
      // Center white "LA TRANSMISION" / neon green "COMENZARA" text & green diagonal slashes
      if (x >= 28 && x <= 132 && y >= 32 && y <= 41) {
        return [238, 240, 242];
      }
      if ((x >= 24 && x <= 136 && y >= 43 && y <= 55) || (x >= 12 && x <= 20 && y >= 35 && y <= 60)) {
        return [88, 206, 84];
      }
      // Subtle animated dark diagonal background stripes
      const stripe = ((x + y + frameIdx * 2) % 9) === 0;
      return stripe ? [22, 24, 24] : [10, 12, 12];
    });

    const res = analyzeVisualFramePair(buf, W, H);
    assert.equal(res.status, 'slate_waiting');
    assert.ok(res.confidence >= 0.9);
  });

  it('detects cyan/sky-blue on spotlight-glow dark "LA TRANSMISION COMENZARA PRONTO" (Movistar/DAZN) slates even with moving spotlight shimmer', () => {
    const buf = makeDualFrameBuffer((frameIdx, x, y) => {
      // Top-right cyan pill
      if (x >= 106 && x <= 146 && y >= 5 && y <= 14) {
        return [48, 198, 244];
      }
      // White "LA TRANSMISION"
      if (x >= 30 && x <= 122 && y >= 32 && y <= 40) {
        return [240, 244, 248];
      }
      // Bright cyan/sky-blue "COMENZARA" with anti-aliased edges (r ~ 60..95)
      if (x >= 26 && x <= 130 && y >= 42 && y <= 54) {
        return [68, 212, 248];
      }
      // Vertical/radial bluish spotlight beam sweeping gently across frames
      const beamCenter = frameIdx === 0 ? 54 : 62;
      if (Math.abs(x - beamCenter) <= 22) {
        return [44, 62, 92];
      }
      return [12, 16, 24];
    });

    const res = analyzeVisualFramePair(buf, W, H);
    assert.equal(res.status, 'slate_waiting');
    assert.ok(res.confidence >= 0.9);
  });

  it('detects emerald-mint + sky-blue + diagonal blue scanline "ESPERE POR FAVOR / LA TRANSMISION COMENZARA PRONTO" TV slates cleanly', () => {
    const buf = makeDualFrameBuffer((frameIdx, x, y) => {
      // Top-left emerald-mint "ESPERE POR FAVOR" trapezoid
      if (x >= 8 && x <= 44 && y >= 5 && y <= 14) {
        return [62, 224, 122];
      }
      // Bottom-right emerald-mint trapezoid bar
      if (x >= 112 && x <= 152 && y >= 72 && y <= 84) {
        return [48, 206, 114];
      }
      // Center white "LA TRANSMISION", emerald-mint "COMENZARA" & sky-blue "PRONTO"
      if (x >= 32 && x <= 124 && y >= 31 && y <= 38) {
        return [240, 244, 248];
      }
      if (x >= 26 && x <= 134 && y >= 40 && y <= 52) {
        return [58, 214, 116];
      }
      if (x >= 56 && x <= 104 && y >= 54 && y <= 61) {
        return [96, 192, 248];
      }
      // Thin diagonal blue scan lines moving slightly with frame compression
      if (((x * 2 + y + frameIdx) % 14) === 0) {
        return [38, 86, 198];
      }
      // Dark navy/black panel background
      return [9, 13, 21];
    });

    const res = analyzeVisualFramePair(buf, W, H);
    assert.equal(res.status, 'slate_waiting');
    assert.ok(res.confidence >= 0.94);
    assert.ok(res.metrics.pitchGreenRatio < 0.03, `Expected emerald banner not to count as turf grass, got ${res.metrics.pitchGreenRatio}`);
  });

  it('does not flag pre-match warm-lit studio talk show as slate_waiting', () => {
    const buf = makeDualFrameBuffer((frameIdx, x, y) => {
      // Studio desk & presenter with skin tones + warm lights moving
      if (y >= 20 && y <= 62 && x >= 45 && x <= 115) {
        const skinOffset = frameIdx * 4;
        if (Math.abs(x - (80 + skinOffset)) < 16) {
          return [210, 152, 122];
        }
        return [165, 92, 48];
      }
      return [24, 30, 48];
    });

    const res = analyzeVisualFramePair(buf, W, H);
    assert.notEqual(res.status, 'slate_waiting');
  });
});

