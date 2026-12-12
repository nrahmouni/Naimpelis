/**
 * Riffan Motion Graphics & Transition Compiler
 *
 * Inspired by Manim Community's parametric rate functions and Lemo-Opuscar's
 * code-driven deterministic scene rendering, engineered for 60fps web/TV SVG
 * and zero-error server-side FFmpeg `xfade` video composition.
 */

export type RiffanMotionTransition =
  | 'fade'
  | 'fadeblack'
  | 'wipeleft'
  | 'wiperight'
  | 'slideup'
  | 'smoothleft'
  | 'dissolve'
  | 'circleopen';

export interface MotionClipSpec {
  id: string;
  durationSec: number;
  transitionOut: RiffanMotionTransition;
  transitionDurationSec?: number;
}

export interface CompiledXfadeSegment {
  fromLabel: string;
  toLabel: string;
  outLabel: string;
  transition: RiffanMotionTransition;
  durationSec: number;
  offsetSec: number;
}

export interface CompiledXfadeGraph {
  filters: string[];
  segments: CompiledXfadeSegment[];
  finalLabel: string;
  totalDurationSec: number;
}

export interface MomentumDataPoint {
  minute: number;
  /** Signed intensity in [-100..100]: positive = home dominance, negative = away dominance */
  delta: number;
  eventKind?: 'goal_home' | 'goal_away' | 'big_chance' | 'card';
}

export interface MomentumSvgGeometry {
  width: number;
  height: number;
  midY: number;
  homeAreaPath: string;
  awayAreaPath: string;
  curvePath: string;
  eventMarkers: Array<{
    x: number;
    y: number;
    minute: number;
    kind: 'goal_home' | 'goal_away' | 'big_chance' | 'card';
  }>;
}

const ALLOWED_XFADE_TRANSITIONS = new Set<RiffanMotionTransition>([
  'fade',
  'fadeblack',
  'wipeleft',
  'wiperight',
  'slideup',
  'smoothleft',
  'dissolve',
  'circleopen',
]);

function clamp01(t: number): number {
  return Math.max(0, Math.min(1, t));
}

function round3(val: number): number {
  return Math.round(val * 1000) / 1000;
}

/** Manim-inspired sigmoid smooth rate function (C-infinity feel) */
export function manimSmooth(t: number, inflection = 10): number {
  const x = clamp01(t);
  const sig = (v: number) => 1 / (1 + Math.exp(-inflection * (v - 0.5)));
  const s0 = sig(0);
  const s1 = sig(1);
  return (sig(x) - s0) / (s1 - s0);
}

/** Manim-inspired symmetric pulse (0 -> 1 -> 0) for highlights & score flashes */
export function manimThereAndBack(t: number): number {
  const x = clamp01(t);
  const mirrored = x < 0.5 ? x * 2 : (1 - x) * 2;
  return manimSmooth(mirrored);
}

/** Editorial Expo-Out easing for crisp OLED card & title reveals */
export function easeOutExpo(t: number): number {
  const x = clamp01(t);
  return x === 1 ? 1 : 1 - Math.pow(2, -10 * x);
}

/** Deterministic damped spring curve settled cleanly at t = 1 */
export function springSettle(t: number, damping = 8, frequency = 12): number {
  const x = clamp01(t);
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  return 1 - Math.exp(-damping * x) * Math.cos(frequency * x);
}

export function sanitizeXfadeTransition(raw: string | undefined): RiffanMotionTransition {
  const candidate = String(raw || 'fade').trim().toLowerCase() as RiffanMotionTransition;
  return ALLOWED_XFADE_TRANSITIONS.has(candidate) ? candidate : 'fade';
}

/**
 * Compile a valid FFmpeg `xfade` filter chain across N video streams `[v0]..[vN-1]`.
 * Guarantees every transition offset is strictly monotonic and never exceeds clip length.
 */
export function compileFfmpegXfadeChain(clips: MotionClipSpec[]): CompiledXfadeGraph {
  if (clips.length === 0) {
    return {
      filters: [],
      segments: [],
      finalLabel: 'v0',
      totalDurationSec: 0,
    };
  }

  if (clips.length === 1) {
    return {
      filters: [],
      segments: [],
      finalLabel: 'v0',
      totalDurationSec: round3(Math.max(0.5, clips[0].durationSec)),
    };
  }

  const filters: string[] = [];
  const segments: CompiledXfadeSegment[] = [];
  let runningDuration = Math.max(0.8, clips[0].durationSec);
  let prevLabel = 'v0';

  for (let i = 1; i < clips.length; i += 1) {
    const prevClip = clips[i - 1];
    const nextClip = clips[i];
    const nextDur = Math.max(0.8, nextClip.durationSec);
    const maxSafeTrans = Math.min(runningDuration * 0.42, nextDur * 0.42, 1.2);
    const transDur = round3(
      Math.max(0.15, Math.min(prevClip.transitionDurationSec ?? 0.45, maxSafeTrans))
    );
    const offsetSec = round3(Math.max(0.05, runningDuration - transDur));
    const transition = sanitizeXfadeTransition(prevClip.transitionOut);
    const outLabel = i === clips.length - 1 ? 'vout' : `vx${i}`;
    const toLabel = `v${i}`;

    filters.push(
      `[${prevLabel}][${toLabel}]xfade=transition=${transition}:duration=${transDur}:offset=${offsetSec}[${outLabel}]`
    );
    segments.push({
      fromLabel: prevLabel,
      toLabel,
      outLabel,
      transition,
      durationSec: transDur,
      offsetSec,
    });

    runningDuration = round3(offsetSec + nextDur);
    prevLabel = outLabel;
  }

  return {
    filters,
    segments,
    finalLabel: prevLabel,
    totalDurationSec: runningDuration,
  };
}

/**
 * Generate smooth cubic-bezier SVG paths for broadcast live sports momentum charts
 * (Manim-inspired parametric plotting, zero external charting runtime).
 */
export function buildMomentumCurveSvgPath(
  points: MomentumDataPoint[],
  width = 360,
  height = 116
): MomentumSvgGeometry {
  const safeW = Math.max(120, width);
  const safeH = Math.max(60, height);
  const padX = 10;
  const padY = 12;
  const midY = safeH / 2;
  const usableW = safeW - padX * 2;
  const usableHalfH = midY - padY;

  if (points.length === 0) {
    return {
      width: safeW,
      height: safeH,
      midY,
      homeAreaPath: '',
      awayAreaPath: '',
      curvePath: `M ${padX} ${midY} L ${safeW - padX} ${midY}`,
      eventMarkers: [],
    };
  }

  const sorted = [...points].sort((a, b) => a.minute - b.minute);
  const maxMin = Math.max(90, sorted[sorted.length - 1].minute);

  const coords = sorted.map((p) => {
    const x = round3(padX + (Math.max(0, Math.min(maxMin, p.minute)) / maxMin) * usableW);
    const normDelta = Math.max(-100, Math.min(100, p.delta)) / 100;
    const y = round3(midY - normDelta * usableHalfH);
    return { x, y, point: p };
  });

  // Smooth Catmull-Rom-like cubic path
  let curvePath = `M ${coords[0].x} ${coords[0].y}`;
  for (let i = 1; i < coords.length; i += 1) {
    const prev = coords[i - 1];
    const curr = coords[i];
    const cx = round3((prev.x + curr.x) / 2);
    curvePath += ` C ${cx} ${prev.y}, ${cx} ${curr.y}, ${curr.x} ${curr.y}`;
  }

  const firstX = coords[0].x;
  const lastX = coords[coords.length - 1].x;

  // Separate clipped positive (home) and negative (away) area polygons
  const homePts = coords.map((c) => `${c.x} ${Math.min(midY, c.y)}`).join(' L ');
  const awayPts = coords.map((c) => `${c.x} ${Math.max(midY, c.y)}`).join(' L ');

  const homeAreaPath = `M ${firstX} ${midY} L ${homePts} L ${lastX} ${midY} Z`;
  const awayAreaPath = `M ${firstX} ${midY} L ${awayPts} L ${lastX} ${midY} Z`;

  const eventMarkers = coords
    .filter((c): c is typeof c & { point: MomentumDataPoint & { eventKind: NonNullable<MomentumDataPoint['eventKind']> } } =>
      Boolean(c.point.eventKind)
    )
    .map((c) => ({
      x: c.x,
      y: c.y,
      minute: c.point.minute,
      kind: c.point.eventKind,
    }));

  return {
    width: safeW,
    height: safeH,
    midY,
    homeAreaPath,
    awayAreaPath,
    curvePath,
    eventMarkers,
  };
}
