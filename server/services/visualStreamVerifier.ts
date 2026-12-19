import os from 'os';
import { spawn } from 'child_process';
import { ENV } from '../config/env.ts';
import {
  CHROME_UA,
  getPreferredUpstreamUa,
  resolveKnownUpstreamReferer,
  unwrapRelaySegmentUrl,
} from '../extractors/httpHelpers.ts';
import { FFMPEG_BIN } from '../routes/proxies/proxyUtils.ts';
import { LruTtlCache } from '../utils/lruCache.ts';
import { logger } from '../utils/logger.ts';
import { validateSafeOutboundUrl } from '../utils/ssrfGuard.ts';
import { streamingFetch } from '../utils/tlsFetch.ts';
import { extractLiveSportsHlsDirect } from '../extractors/sportsExtractor.ts';
import { channelHealthMonitor } from './channelHealthMonitor.ts';
import { getCachedProviderSegmentBufferForVisualProbe } from './providers/xtreamMultiProviderService.ts';
import {
  isPromoTrapStream,
  quarantinePromoTrapStream,
} from './streamStabilityTracker.ts';

export type VisualFeedStatus =
  | 'live_match'
  | 'slate_waiting'
  | 'promo_trap'
  | 'live_broadcast_other'
  | 'unknown';

export interface VisualFrameMetrics {
  frameCount: number;
  frameDiffRatio: number;
  darkRatio: number;
  pitchGreenRatio: number;
  scoreboardHudScore: number;
  colorBarScore: number;
  vividBlueRatio?: number;
  vividGreenRatio?: number;
  promoGreenRatio?: number;
  coolDarkGlowRatio?: number;
  warmChromaticRatio?: number;
  otherChromaticRatio?: number;
  lateralDarkRatio?: number;
}

export interface VisualVerifyResult {
  status: VisualFeedStatus;
  confidence: number;
  reason: string;
  checkedAt: number;
  latencyMs: number;
  metrics?: VisualFrameMetrics;
}

const FRAME_W = 160;
const FRAME_H = 90;
const SINGLE_FRAME_BYTES = FRAME_W * FRAME_H * 3;
const MAX_CONCURRENT_VISUAL_PROBES = 4;
const VISUAL_PROBE_TIMEOUT_MS = 4_200;

const visualHealthCache = new LruTtlCache<string, VisualVerifyResult>(400, 45_000);
let activeVisualProbes = 0;
const visualProbeWaitQueue: Array<() => void> = [];

function acquireVisualProbeSlot(maxWaitMs = 3_400): Promise<boolean> {
  if (activeVisualProbes < MAX_CONCURRENT_VISUAL_PROBES) {
    activeVisualProbes += 1;
    return Promise.resolve(true);
  }
  return new Promise<boolean>((resolve) => {
    let settled = false;
    const grant = () => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      activeVisualProbes += 1;
      resolve(true);
    };
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      const idx = visualProbeWaitQueue.indexOf(grant);
      if (idx >= 0) visualProbeWaitQueue.splice(idx, 1);
      resolve(false);
    }, maxWaitMs);
    visualProbeWaitQueue.push(grant);
  });
}

function releaseVisualProbeSlot(): void {
  activeVisualProbes = Math.max(0, activeVisualProbes - 1);
  if (activeVisualProbes < MAX_CONCURRENT_VISUAL_PROBES) {
    const next = visualProbeWaitQueue.shift();
    if (next) next();
  }
}

function normalizeVisualCacheKey(rawUrl: string): string {
  return String(rawUrl || '').trim();
}

export function getCachedVisualStatus(rawUrl: string): VisualVerifyResult | null {
  const key = normalizeVisualCacheKey(rawUrl);
  if (!key) return null;
  return visualHealthCache.get(key) || null;
}

export function setCachedVisualStatus(rawUrl: string, result: VisualVerifyResult): void {
  const key = normalizeVisualCacheKey(rawUrl);
  if (!key) return;
  visualHealthCache.set(key, result);
}

/**
 * Pure computer-vision analyzer over 160x90 RGB24 frames (1 or 2 frames ~2s apart).
 * Zero external APIs or LLM calls. Detects static "Comenzara pronto" slates,
 * color bars, blackouts, and active football pitch + broadcast scorebug HUDs.
 */
export function analyzeVisualFramePair(
  rawBuffer: Buffer,
  width = FRAME_W,
  height = FRAME_H
): {
  status: VisualFeedStatus;
  confidence: number;
  reason: string;
  metrics: VisualFrameMetrics;
} {
  const singleFrameBytes = width * height * 3;
  if (!rawBuffer || rawBuffer.length < singleFrameBytes) {
    return {
      status: 'unknown',
      confidence: 0,
      reason: 'Sin fotogramas decodificados para análisis visual',
      metrics: {
        frameCount: 0,
        frameDiffRatio: 0,
        darkRatio: 0,
        pitchGreenRatio: 0,
        scoreboardHudScore: 0,
        colorBarScore: 0,
      },
    };
  }

  const hasSecondFrame = rawBuffer.length >= singleFrameBytes * 2;
  const frameCount = hasSecondFrame ? 2 : 1;
  const f1 = rawBuffer.subarray(0, singleFrameBytes);
  const f2 = hasSecondFrame ? rawBuffer.subarray(singleFrameBytes, singleFrameBytes * 2) : f1;

  const totalPixels = width * height;
  const pitchYStart = Math.floor(height * 0.2);
  const pitchYEnd = Math.floor(height * 0.92);
  const pitchTotalPixels = Math.max(1, (pitchYEnd - pitchYStart) * width);

  let darkPixels = 0;
  let coolDarkGlowPixels = 0;
  let lateralDarkPixels = 0;
  let warmChromaticPixels = 0;
  let pitchGreenPixels = 0;
  let vividBluePixels = 0;
  let vividGreenPixels = 0;
  let promoGreenPixels = 0;
  let otherChromaticPixels = 0;
  let diffSum = 0;
  let hudEdgeHits = 0;
  let hudSamples = 0;

  // Track column vertical uniformity for SMPTE/EBU color bars detection
  const colUniformHits = new Array<number>(width).fill(0);

  for (let y = 0; y < height; y++) {
    const inPitchZone = y >= pitchYStart && y < pitchYEnd;
    const inHudBand = (y >= 3 && y <= Math.floor(height * 0.18)) || (y >= Math.floor(height * 0.82) && y <= height - 3);

    for (let x = 0; x < width; x++) {
      const idx = (y * width + x) * 3;
      const r = f2[idx];
      const g = f2[idx + 1];
      const b = f2[idx + 2];

      // Perceived luminance (BT.601)
      const lum = 0.299 * r + 0.587 * g + 0.114 * b;
      const chromaDiff = Math.max(r, g, b) - Math.min(r, g, b);
      // Detect synthetic lime/mint waiting-slate green graphics (e.g. "ESPERE POR FAVOR / COMENZARÁ")
      const isSyntheticNeonGreen =
        (g >= 188 && r < 110 && b < 110) ||
        (g >= 155 && g - Math.max(r, b) >= 52 && Math.abs(r - b) <= 45) ||
        (g - Math.max(r, b) > 95 && b < 85);

      // Detect glowing emerald/teal green typical of mobile promo cards like "1001" (saturated digital UI green with low red)
      const isPromoEmeraldGreen =
        !isSyntheticNeonGreen &&
        r <= 42 &&
        g >= 110 &&
        g > r * 2.3 &&
        g >= b + 10 &&
        b >= 40 &&
        b <= 155;

      // Detect vivid cobalt blue AND cyan/sky-blue graphics (e.g. Movistar/DAZN "COMENZARÁ" waiting slate)
      const isVividBlueOrCyan =
        (b >= 145 && b > r + 65 && r < 85) ||
        (b >= 132 && g >= 115 && b > r + 32 && g > r + 18 && r < 140);

      // Detect warm/skin/red/orange/yellow tones common in live studios, crowds, and jerseys
      const isWarmChromatic = r >= 102 && r > b + 20 && r >= g - 12;
      if (isWarmChromatic) {
        warmChromaticPixels += 1;
      }

      const isLateralZone = x < Math.floor(width * 0.22) || x >= Math.floor(width * 0.78);
      if (isLateralZone && (lum < 38 || (lum < 150 && b >= r + 4 && r < 122 && chromaDiff <= 70))) {
        lateralDarkPixels += 1;
      }

      if (lum < 34) {
        darkPixels += 1;
      } else if (isVividBlueOrCyan) {
        vividBluePixels += 1;
      } else if (isSyntheticNeonGreen) {
        vividGreenPixels += 1;
      } else if (isPromoEmeraldGreen) {
        promoGreenPixels += 1;
      } else if (lum < 150 && b >= r + 4 && r < 122 && chromaDiff <= 70) {
        // Cool dark-bluish radial spotlight glow typical of dark waiting slates
        coolDarkGlowPixels += 1;
      } else if (!(lum >= 185 && chromaDiff <= 45)) {
        otherChromaticPixels += 1;
      }

      // Natural turf green heuristic (excludes pure dark #005200 artifacts, synthetic neon lime and 1001 emerald promo logos)
      if (inPitchZone) {
        const isNaturalTurfGreen =
          !isSyntheticNeonGreen &&
          !isPromoEmeraldGreen &&
          g > r + 9 &&
          g > b + 12 &&
          g >= 54 &&
          g <= 198 &&
          r >= 24 &&
          r <= 158 &&
          b >= 18 &&
          b <= 145 &&
          !(r <= 24 && b <= 24 && g >= 62 && g <= 104); // exclude flat decoder 005200 blocks
        if (isNaturalTurfGreen) {
          pitchGreenPixels += 1;
        }
      }

      if (hasSecondFrame) {
        const dr = Math.abs(r - f1[idx]);
        const dg = Math.abs(g - f1[idx + 1]);
        const db = Math.abs(b - f1[idx + 2]);
        diffSum += (dr + dg + db) / (3 * 255);
      }

      // Scoreboard HUD edge density in typical broadcast corners / lower-third
      if (inHudBand && x > 3 && x < width - 3) {
        const inCornerOrTopBar = x <= Math.floor(width * 0.48) || x >= Math.floor(width * 0.62);
        if (inCornerOrTopBar) {
          hudSamples += 1;
          const prevIdx = idx - 3;
          const prevLum =
            0.299 * f2[prevIdx] + 0.587 * f2[prevIdx + 1] + 0.114 * f2[prevIdx + 2];
          if (Math.abs(lum - prevLum) >= 48) {
            hudEdgeHits += 1;
          }
        }
      }

      // Vertical uniformity for color-bar detection
      if (y > 4 && y < height - 4) {
        const aboveIdx = ((y - 1) * width + x) * 3;
        const deltaV =
          Math.abs(r - f2[aboveIdx]) +
          Math.abs(g - f2[aboveIdx + 1]) +
          Math.abs(b - f2[aboveIdx + 2]);
        const sat = Math.max(r, g, b) - Math.min(r, g, b);
        if (deltaV <= 6 && (sat >= 65 || lum >= 220)) {
          colUniformHits[x] += 1;
        }
      }
    }
  }

  const frameDiffRatio = hasSecondFrame ? diffSum / totalPixels : 0.05;
  const darkRatio = darkPixels / totalPixels;
  const coolDarkGlowRatio = coolDarkGlowPixels / totalPixels;
  const warmChromaticRatio = warmChromaticPixels / totalPixels;
  const darkOrCoolSlateRatio = darkRatio + coolDarkGlowRatio;
  const totalLateralPixels = Math.max(1, 2 * Math.floor(width * 0.22) * height);
  const lateralDarkRatio = lateralDarkPixels / totalLateralPixels;
  const pitchGreenRatio = pitchGreenPixels / pitchTotalPixels;
  const vividBlueRatio = vividBluePixels / totalPixels;
  const vividGreenRatio = vividGreenPixels / totalPixels;
  const promoGreenRatio = promoGreenPixels / totalPixels;
  const otherChromaticRatio = otherChromaticPixels / totalPixels;
  const scoreboardHudScore = hudSamples > 0 ? Math.min(1, (hudEdgeHits / hudSamples) * 4.5) : 0;

  let uniformCols = 0;
  for (let x = 0; x < width; x++) {
    if (colUniformHits[x] / Math.max(1, height - 10) >= 0.78) {
      uniformCols += 1;
    }
  }
  const colorBarScore = uniformCols / width;

  const metrics: VisualFrameMetrics = {
    frameCount,
    frameDiffRatio: Number(frameDiffRatio.toFixed(4)),
    darkRatio: Number(darkRatio.toFixed(4)),
    pitchGreenRatio: Number(pitchGreenRatio.toFixed(4)),
    scoreboardHudScore: Number(scoreboardHudScore.toFixed(4)),
    colorBarScore: Number(colorBarScore.toFixed(4)),
    vividBlueRatio: Number(vividBlueRatio.toFixed(4)),
    vividGreenRatio: Number(vividGreenRatio.toFixed(4)),
    promoGreenRatio: Number(promoGreenRatio.toFixed(4)),
    coolDarkGlowRatio: Number(coolDarkGlowRatio.toFixed(4)),
    warmChromaticRatio: Number(warmChromaticRatio.toFixed(4)),
    otherChromaticRatio: Number(otherChromaticRatio.toFixed(4)),
    lateralDarkRatio: Number(lateralDarkRatio.toFixed(4)),
  };

  // 1. Static or lightly-animated waiting slate ("La transmision comenzara pronto", dark+blue, cyan+spotlight, dark+neon-green card, black screen, color bars, frozen feed)
  const isStatic = hasSecondFrame && frameDiffRatio < 0.015;
  if (colorBarScore >= 0.45) {
    return {
      status: 'slate_waiting',
      confidence: 0.94,
      reason: 'Cartel de ajuste / barras de color detectadas',
      metrics,
    };
  }
  if (
    darkOrCoolSlateRatio >= 0.70 &&
    pitchGreenRatio < 0.04 &&
    warmChromaticRatio < 0.018 &&
    vividBlueRatio >= 0.005 &&
    otherChromaticRatio < 0.16 &&
    frameDiffRatio < 0.12
  ) {
    return {
      status: 'slate_waiting',
      confidence: 0.95,
      reason: 'Cartel de espera detectado («La transmisión comenzará pronto»)',
      metrics,
    };
  }
  if (
    darkOrCoolSlateRatio >= 0.65 &&
    pitchGreenRatio < 0.06 &&
    warmChromaticRatio < 0.022 &&
    vividGreenRatio >= 0.006 &&
    otherChromaticRatio < 0.16 &&
    frameDiffRatio < 0.12
  ) {
    return {
      status: 'slate_waiting',
      confidence: 0.96,
      reason: 'Cartel verde de espera detectado («Espere por favor · La transmisión comenzará pronto»)',
      metrics,
    };
  }

  // Detect mobile card promo loop (e.g. "1001" app with centered smartphone, emerald green logo, Arabic phone login prompt)
  const isCenteredCardOrPhoneGraphic =
    lateralDarkRatio >= 0.45 &&
    darkOrCoolSlateRatio >= 0.40 &&
    warmChromaticRatio < 0.038 &&
    pitchGreenRatio < 0.06 &&
    (promoGreenRatio >= 0.0012 || vividGreenRatio >= 0.0015);

  if (
    isCenteredCardOrPhoneGraphic ||
    (
      darkOrCoolSlateRatio >= 0.44 &&
      pitchGreenRatio < 0.055 &&
      warmChromaticRatio < 0.035 &&
      (promoGreenRatio >= 0.0014 || vividGreenRatio >= 0.0018) &&
      otherChromaticRatio < 0.22 &&
      scoreboardHudScore < 0.28 &&
      frameDiffRatio < 0.25
    )
  ) {
    return {
      status: 'promo_trap',
      confidence: 0.98,
      reason: 'Señal trampa o bucle promocional detectado (canal tipo 1001)',
      metrics,
    };
  }
  if (darkRatio >= 0.84 && pitchGreenRatio < 0.03 && otherChromaticRatio < 0.10) {
    return {
      status: 'slate_waiting',
      confidence: 0.92,
      reason: 'Cartel oscuro o pantalla sin emisión deportiva activa',
      metrics,
    };
  }
  if (darkRatio >= 0.88 && pitchGreenRatio < 0.04) {
    return {
      status: 'slate_waiting',
      confidence: 0.9,
      reason: 'Pantalla en negro o sin emisión de vídeo activa',
      metrics,
    };
  }
  if (
    hasSecondFrame &&
    darkRatio >= 0.5 &&
    pitchGreenRatio < 0.14 &&
    warmChromaticRatio < 0.022 &&
    frameDiffRatio < 0.048
  ) {
    return {
      status: 'slate_waiting',
      confidence: 0.93,
      reason: 'Cartel de espera sobre fondo negro detectado (La transmisión comenzará pronto)',
      metrics,
    };
  }
  if (isStatic && warmChromaticRatio < 0.022 && (darkRatio >= 0.36 || pitchGreenRatio < 0.1)) {
    return {
      status: 'slate_waiting',
      confidence: 0.92,
      reason: 'Cartel estático de espera (La transmisión comenzará pronto)',
      metrics,
    };
  }
  if (
    hasSecondFrame &&
    pitchGreenRatio < 0.03 &&
    warmChromaticRatio < 0.022 &&
    frameDiffRatio < 0.024
  ) {
    return {
      status: 'slate_waiting',
      confidence: 0.89,
      reason: 'Cartel de espera o cuenta atrás sin césped ni emisión activa',
      metrics,
    };
  }
  if (isStatic && frameDiffRatio < 0.005) {
    return {
      status: 'slate_waiting',
      confidence: 0.86,
      reason: 'Señal congelada o imagen fija sin movimiento',
      metrics,
    };
  }

  // 2. Active football match detection (pitch grass + motion + broadcast HUD + stadium lighting composition)
  const isMoving = !hasSecondFrame || frameDiffRatio >= 0.015;
  const hasLiveStadiumComposition =
    darkOrCoolSlateRatio < 0.38 ||
    (warmChromaticRatio >= 0.05 && scoreboardHudScore >= 0.20);

  if (
    isMoving &&
    hasLiveStadiumComposition &&
    (pitchGreenRatio >= 0.14 || (pitchGreenRatio >= 0.08 && scoreboardHudScore >= 0.18))
  ) {
    const conf = Math.min(
      0.98,
      0.62 + Math.min(0.24, pitchGreenRatio * 0.65) + Math.min(0.14, scoreboardHudScore * 0.25)
    );
    return {
      status: 'live_match',
      confidence: Number(conf.toFixed(2)),
      reason:
        scoreboardHudScore >= 0.18
          ? 'Partido en directo verificado (césped, movimiento y marcador TV)'
          : 'Partido en directo verificado (terreno de juego en movimiento)',
      metrics,
    };
  }

  // 3. Moving broadcast without turf (previa en estudio, calentamiento, repetición cerrada, anuncios)
  return {
    status: 'live_broadcast_other',
    confidence: 0.68,
    reason: 'Emisión en movimiento (previa, estudio o pausa comercial)',
    metrics,
  };
}

function getTrustedLocalOrigin(): string {
  const port = Number(ENV.port) || 3000;
  return `http://127.0.0.1:${port}`;
}

const ALLOWED_LOCAL_PROXY_PREFIXES = [
  '/api/hls-proxy',
  '/api/providers/live/',
  '/api/dvb-live/',
  '/api/iptv/live/',
  '/api/belix/stream/',
  '/api/futbolvivo/live/',
  '/api/vod-manifest/',
];

async function resolveSafeVisualProbeTarget(
  rawUrl: string
): Promise<{ probeUrl: string; headers: Record<string, string>; encrypted?: boolean } | null> {
  let clean = String(rawUrl || '').trim();
  if (!clean) return null;

  const localOrigin = getTrustedLocalOrigin();
  const localhostOrigin = `http://localhost:${Number(ENV.port) || 3000}`;
  if (clean.startsWith(`${localOrigin}/api/`)) {
    clean = clean.slice(localOrigin.length);
  } else if (clean.startsWith(`${localhostOrigin}/api/`)) {
    clean = clean.slice(localhostOrigin.length);
  }

  if (clean.startsWith('/api/')) {
    const allowedPrefix = ALLOWED_LOCAL_PROXY_PREFIXES.some((p) => clean.startsWith(p));
    if (!allowedPrefix) return null;

    if (clean.startsWith('/api/hls-proxy')) {
      try {
        const parsed = new URL(clean, 'http://localhost');
        const innerUrl = parsed.searchParams.get('url') || '';
        const innerRef = parsed.searchParams.get('referer') || '';
        if (innerUrl) {
          const check = await validateSafeOutboundUrl(innerUrl);
          if (!check.safe) return null;
          if (innerRef) {
            const refCheck = await validateSafeOutboundUrl(innerRef).catch(() => null);
            if (!refCheck || !refCheck.safe) {
              // Drop invalid referer but keep validated stream URL
            }
          }
        }
      } catch {
        return null;
      }
    }

    const cleanWithProbe = clean.includes('probe=1')
      ? clean
      : `${clean}${clean.includes('?') ? '&' : '?'}probe=1`;
    return {
      probeUrl: `${getTrustedLocalOrigin()}${cleanWithProbe}`,
      headers: {
        'User-Agent': CHROME_UA,
        'x-riffan-probe': '1',
        Accept: '*/*',
      },
    };
  }

  const check = await validateSafeOutboundUrl(clean);
  if (!check.safe) return null;

  const ref = resolveKnownUpstreamReferer(check.url.href) || `${check.url.origin}/`;
  return {
    probeUrl: check.url.href,
    headers: {
      'User-Agent': getPreferredUpstreamUa(check.url.href),
      Referer: ref,
      Accept: '*/*',
    },
  };
}

async function resolveLatestHlsSegmentForVisualProbe(
  playlistUrl: string,
  headers: Record<string, string>,
  isLocal: boolean,
  depth = 0
): Promise<{ inputUrl: string; encrypted: boolean } | null> {
  if (depth > 2) return null;
  try {
    const playlistTimeoutMs = isLocal && playlistUrl.includes('/api/futbolvivo/') ? 2_600 : 1_800;
    const res = isLocal
      ? await fetch(playlistUrl, { headers, signal: AbortSignal.timeout(playlistTimeoutMs) })
      : await streamingFetch(playlistUrl, { headers, timeoutMs: 1_800 });
    if (!res.ok) return null;
    const text = await res.text();
    if (!text.includes('#EXTM3U')) return null;
    if (/#EXT-X-KEY:/i.test(text)) {
      return { inputUrl: playlistUrl, encrypted: true };
    }

    const lines = text
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter((l) => l && !l.startsWith('#'));
    if (lines.length === 0) return null;

    if (text.includes('#EXT-X-STREAM-INF')) {
      const subUrl = new URL(lines[0], res.url || playlistUrl).href;
      if (!isLocal) {
        const subSafe = await validateSafeOutboundUrl(subUrl);
        if (!subSafe.safe) return null;
      }
      return resolveLatestHlsSegmentForVisualProbe(subUrl, headers, isLocal, depth + 1);
    }

    const latestSegAbs = new URL(lines[lines.length - 1], res.url || playlistUrl).href;
    const unwrappedLatest = unwrapRelaySegmentUrl(latestSegAbs, headers.Referer || '');
    if (unwrappedLatest.url !== latestSegAbs) {
      const safeSeg = await validateSafeOutboundUrl(unwrappedLatest.url);
      if (safeSeg.safe) {
        return { inputUrl: safeSeg.url.href, encrypted: false };
      }
    }

    // Return the playlist URL directly when accessible so ffmpeg grabs 2 frames across the live tail
    return { inputUrl: res.url || playlistUrl, encrypted: false };
  } catch {
    return null;
  }
}

function decodeTwoSmallRgbFrames(
  inputUrl: string,
  headers: Record<string, string>
): Promise<Buffer | null> {
  return new Promise((resolve) => {
    const headerLines = Object.entries(headers)
      .filter(([k, v]) => k && v && !/[\r\n]/.test(k) && !/[\r\n]/.test(v))
      .map(([k, v]) => `${k}: ${v}`)
      .join('\r\n');

    const args: string[] = ['-y', '-loglevel', 'error', '-threads', '1'];
    if (headerLines) {
      args.push('-headers', `${headerLines}\r\n`);
    }
    const isHlsInput =
      /\.m3u8(\?|$)|\/api\/(?:providers\/live|hls-proxy|dvb-live|iptv\/live|belix\/stream|futbolvivo\/(?:live|sub))/i.test(
        inputUrl
      );
    args.push('-rw_timeout', '2600000');
    if (isHlsInput) {
      args.push('-live_start_index', '-2');
    }
    args.push(
      '-i',
      inputUrl,
      '-t',
      '1.7',
      '-vf',
      `fps=1.2,scale=${FRAME_W}:${FRAME_H}:flags=fast_bilinear`,
      '-vframes',
      '2',
      '-f',
      'rawvideo',
      '-pix_fmt',
      'rgb24',
      'pipe:1'
    );

    const child = spawn(FFMPEG_BIN, args, { stdio: ['ignore', 'pipe', 'pipe'] });
    try {
      if (child.pid) os.setPriority(child.pid, 15);
    } catch {
      // ignore
    }
    const chunks: Buffer[] = [];
    let totalBytes = 0;
    let settled = false;

    const finish = (buf: Buffer | null) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(buf);
    };

    const timer = setTimeout(() => {
      try {
        child.kill('SIGKILL');
      } catch {
        // ignore
      }
      const partial = Buffer.concat(chunks);
      finish(partial.length >= SINGLE_FRAME_BYTES ? partial : null);
    }, VISUAL_PROBE_TIMEOUT_MS);

    child.stdout?.on('data', (chunk: Buffer) => {
      totalBytes += chunk.byteLength;
      chunks.push(chunk);
      if (totalBytes >= SINGLE_FRAME_BYTES * 2) {
        try {
          child.kill('SIGKILL');
        } catch {
          // ignore
        }
        finish(Buffer.concat(chunks).subarray(0, SINGLE_FRAME_BYTES * 2));
      }
    });

    child.on('error', () => finish(null));
    child.on('close', () => {
      const full = Buffer.concat(chunks);
      finish(full.length >= SINGLE_FRAME_BYTES ? full : null);
    });
  });
}

function decodeTwoSmallRgbFramesFromBuffer(mpegTsBuf: Buffer): Promise<Buffer | null> {
  if (!mpegTsBuf || mpegTsBuf.length < 4096) return Promise.resolve(null);
  return new Promise((resolve) => {
    const args: string[] = [
      '-y',
      '-loglevel',
      'error',
      '-threads',
      '1',
      '-f',
      'mpegts',
      '-i',
      'pipe:0',
      '-t',
      '2.0',
      '-vf',
      `fps=1.2,scale=${FRAME_W}:${FRAME_H}:flags=fast_bilinear`,
      '-vframes',
      '2',
      '-f',
      'rawvideo',
      '-pix_fmt',
      'rgb24',
      'pipe:1',
    ];

    const child = spawn(FFMPEG_BIN, args, { stdio: ['pipe', 'pipe', 'pipe'] });
    try {
      if (child.pid) os.setPriority(child.pid, 15);
    } catch {
      // ignore
    }
    const chunks: Buffer[] = [];
    let totalBytes = 0;
    let settled = false;

    const finish = (buf: Buffer | null) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(buf);
    };

    const timer = setTimeout(() => {
      try {
        child.kill('SIGKILL');
      } catch {
        // ignore
      }
      const partial = Buffer.concat(chunks);
      finish(partial.length >= SINGLE_FRAME_BYTES ? partial : null);
    }, 3_200);

    child.stdout?.on('data', (chunk: Buffer) => {
      totalBytes += chunk.byteLength;
      chunks.push(chunk);
      if (totalBytes >= SINGLE_FRAME_BYTES * 2) {
        try {
          child.kill('SIGKILL');
        } catch {
          // ignore
        }
        finish(Buffer.concat(chunks).subarray(0, SINGLE_FRAME_BYTES * 2));
      }
    });

    child.on('error', () => finish(null));
    child.on('close', () => {
      const full = Buffer.concat(chunks);
      finish(full.length >= SINGLE_FRAME_BYTES ? full : null);
    });

    child.stdin?.on('error', () => {});
    child.stdin?.end(mpegTsBuf);
  });
}

function recordPromoTrapIfDetected(
  analyzed: ReturnType<typeof analyzeVisualFramePair>,
  sourceUrl: string,
  resolvedUrl: string,
  meta?: { providerId?: string; streamId?: string }
): void {
  if (analyzed.status !== 'promo_trap') return;
  const targetKey =
    meta?.providerId && meta?.streamId
      ? `${meta.providerId}:${meta.streamId}`
      : sourceUrl || resolvedUrl;
  quarantinePromoTrapStream(targetKey, analyzed.reason, {
    providerId: meta?.providerId,
    streamId: meta?.streamId,
    sourceUrl: sourceUrl || resolvedUrl,
  });
  if (!process.env.VITEST) {
    if (sourceUrl) {
      channelHealthMonitor.recordPlaybackFeedback(sourceUrl, { failed: true });
    }
    if (resolvedUrl && resolvedUrl !== sourceUrl) {
      channelHealthMonitor.recordPlaybackFeedback(resolvedUrl, { failed: true });
    }
  }
}

export async function probeVisualStreamHealth(opts: {
  sourceUrl: string;
  resolvedStreamUrl?: string;
  resolverType?: string;
  force?: boolean;
}): Promise<VisualVerifyResult> {
  const startedAt = Date.now();
  const rawUrl = String(opts.resolvedStreamUrl || opts.sourceUrl || '').trim();
  const cacheKey = normalizeVisualCacheKey(opts.sourceUrl || rawUrl);

  const isRbtvSignedCdn =
    /\/cfall\/s\d+\//i.test(rawUrl) ||
    /fhlsport\d+\./i.test(rawUrl) ||
    /(?:cdq805neth|c6v3rich82xy8wdiscussion|4kjwn7originaltyd4e7consist)\.xyz/i.test(rawUrl);

  if (!rawUrl || opts.resolverType === 'youtube' || opts.resolverType === 'web_embed' || isRbtvSignedCdn) {
    return {
      status: 'unknown',
      confidence: 0,
      reason: isRbtvSignedCdn
        ? 'Señal RBTV+ validada por fotograma H.264 directo'
        : 'Señal no compatible con análisis de vídeo directo',
      checkedAt: Date.now(),
      latencyMs: 0,
    };
  }

  if (isPromoTrapStream(opts.sourceUrl) || isPromoTrapStream(rawUrl)) {
    const trapRes: VisualVerifyResult = {
      status: 'promo_trap',
      confidence: 0.99,
      reason: 'Señal promocional en cuarentena (canal tipo 1001)',
      checkedAt: Date.now(),
      latencyMs: Date.now() - startedAt,
    };
    setCachedVisualStatus(cacheKey, trapRes);
    return trapRes;
  }

  if (!opts.force) {
    const cached = getCachedVisualStatus(cacheKey) || getCachedVisualStatus(rawUrl);
    if (cached) {
      return cached;
    }
  }

  if (process.env.VITEST) {
    return {
      status: 'unknown',
      confidence: 0,
      reason: 'Test mode skip',
      checkedAt: Date.now(),
      latencyMs: 0,
    };
  }

  // Zero-extra-connection inspection for active Xtream feeds (/api/providers/live/:providerId/:streamId):
  // Read the ALREADY-BUFFERED .ts segment from RAM instead of opening a competing upstream socket.
  const provLiveMatch = rawUrl.match(
    /(?:^|https?:\/\/[^/]+)\/api\/providers\/live\/([^/]+)\/([^.?/]+)/i
  );
  if (provLiveMatch) {
    const providerId = decodeURIComponent(provLiveMatch[1]);
    const streamId = decodeURIComponent(provLiveMatch[2]);
    const ramBuf = getCachedProviderSegmentBufferForVisualProbe(providerId, streamId);
    if (!ramBuf) {
      return {
        status: 'unknown',
        confidence: 0,
        reason: 'Esperando primer segmento en búfer RAM Xtream (sin doble conexión)',
        checkedAt: Date.now(),
        latencyMs: Date.now() - startedAt,
      };
    }

    const acquiredSlot = await acquireVisualProbeSlot(3_400);
    if (!acquiredSlot) {
      return {
        status: 'unknown',
        confidence: 0,
        reason: 'Cola de análisis visual agotada temporalmente',
        checkedAt: Date.now(),
        latencyMs: Date.now() - startedAt,
      };
    }
    try {
      const frameBuf = await decodeTwoSmallRgbFramesFromBuffer(ramBuf);
      if (!frameBuf) {
        return {
          status: 'unknown',
          confidence: 0,
          reason: 'Segmento RAM aún sin fotogramas clave suficientes',
          checkedAt: Date.now(),
          latencyMs: Date.now() - startedAt,
        };
      }
      const analyzed = analyzeVisualFramePair(frameBuf);
      recordPromoTrapIfDetected(analyzed, opts.sourceUrl, rawUrl, { providerId, streamId });
      const result: VisualVerifyResult = {
        status: analyzed.status,
        confidence: analyzed.confidence,
        reason: analyzed.reason,
        checkedAt: Date.now(),
        latencyMs: Date.now() - startedAt,
        metrics: analyzed.metrics,
      };
      setCachedVisualStatus(cacheKey, result);
      if (rawUrl !== cacheKey) setCachedVisualStatus(rawUrl, result);
      return result;
    } finally {
      releaseVisualProbeSlot();
    }
  }

  const acquired = await acquireVisualProbeSlot(4_200);
  if (!acquired) {
    return {
      status: 'unknown',
      confidence: 0,
      reason: 'Cola de análisis visual agotada temporalmente',
      checkedAt: Date.now(),
      latencyMs: Date.now() - startedAt,
    };
  }

  try {
    const target = await resolveSafeVisualProbeTarget(rawUrl);
    if (!target) {
      return {
        status: 'unknown',
        confidence: 0,
        reason: 'Origen no verificable por sonda visual',
        checkedAt: Date.now(),
        latencyMs: Date.now() - startedAt,
      };
    }

    const isLocal = target.probeUrl.startsWith(getTrustedLocalOrigin());
    const looksLikeSportsPortal =
      !isLocal &&
      !/\.m3u8(\?|$)/i.test(target.probeUrl) &&
      (opts.resolverType === 'sports_channel' ||
        /\.(php|html?)(\?|$)/i.test(target.probeUrl) ||
        /(?:streamxhd|footunder|tilinhd|rojadirect)/i.test(target.probeUrl));

    if (looksLikeSportsPortal) {
      const extracted = await extractLiveSportsHlsDirect(
        target.probeUrl,
        AbortSignal.timeout(2_500)
      ).catch(() => null);
      if (extracted?.isBrokenGreenFeed) {
        const res: VisualVerifyResult = {
          status: 'slate_waiting',
          confidence: 0.96,
          reason: 'Señal rota o pantalla de espera sin vídeo activo',
          checkedAt: Date.now(),
          latencyMs: Date.now() - startedAt,
        };
        setCachedVisualStatus(cacheKey, res);
        return res;
      }
      if (!extracted?.streamUrl) {
        return {
          status: 'unknown',
          confidence: 0,
          reason: 'No se pudo resolver flujo HLS directo desde el portal deportivo',
          checkedAt: Date.now(),
          latencyMs: Date.now() - startedAt,
        };
      }
      const extractedCheck = await validateSafeOutboundUrl(extracted.streamUrl);
      if (!extractedCheck.safe) {
        return {
          status: 'unknown',
          confidence: 0,
          reason: 'Flujo resuelto fuera de ruta segura',
          checkedAt: Date.now(),
          latencyMs: Date.now() - startedAt,
        };
      }
      target.probeUrl = extractedCheck.url.href;
      if (extracted.referer) {
        target.headers.Referer = extracted.referer;
      }
    }

    let ffmpegInputUrl = target.probeUrl;

    if (/\.m3u8(\?|$)/i.test(target.probeUrl) || isLocal) {
      const playlistCheck = await resolveLatestHlsSegmentForVisualProbe(
        target.probeUrl,
        target.headers,
        isLocal
      );
      if (!playlistCheck) {
        return {
          status: 'unknown',
          confidence: 0,
          reason: 'Manifiesto HLS no disponible para sonda visual en este instante',
          checkedAt: Date.now(),
          latencyMs: Date.now() - startedAt,
        };
      }
      if (playlistCheck.encrypted) {
        const res: VisualVerifyResult = {
          status: 'unknown',
          confidence: 0,
          reason: 'Stream cifrado (#EXT-X-KEY); análisis omitido sin corte',
          checkedAt: Date.now(),
          latencyMs: Date.now() - startedAt,
        };
        setCachedVisualStatus(cacheKey, res);
        return res;
      }
      if (playlistCheck.inputUrl) {
        ffmpegInputUrl = playlistCheck.inputUrl;
      }
    }

    const frameBuf = await decodeTwoSmallRgbFrames(
      ffmpegInputUrl,
      isLocal ? {} : target.headers
    );
    if (!frameBuf) {
      return {
        status: 'unknown',
        confidence: 0,
        reason: 'No se pudieron extraer fotogramas dentro del presupuesto de tiempo',
        checkedAt: Date.now(),
        latencyMs: Date.now() - startedAt,
      };
    }

    const analyzed = analyzeVisualFramePair(frameBuf);
    recordPromoTrapIfDetected(analyzed, opts.sourceUrl, rawUrl);
    const result: VisualVerifyResult = {
      status: analyzed.status,
      confidence: analyzed.confidence,
      reason: analyzed.reason,
      checkedAt: Date.now(),
      latencyMs: Date.now() - startedAt,
      metrics: analyzed.metrics,
    };
    setCachedVisualStatus(cacheKey, result);
    if (rawUrl !== cacheKey) {
      setCachedVisualStatus(rawUrl, result);
    }
    return result;
  } catch (err) {
    logger.debug({ err: (err as Error)?.message }, 'visual_stream_probe_skipped');
    return {
      status: 'unknown',
      confidence: 0,
      reason: 'Sonda visual omitida',
      checkedAt: Date.now(),
      latencyMs: Date.now() - startedAt,
    };
  } finally {
    releaseVisualProbeSlot();
  }
}
