/**
 * Cinetic Studio integration for Naimpelis / RiffanTV.
 *
 * Adapted from Leonxlnx/cinetic (MIT, Copyright (c) 2026 Leonxlnx).
 * Cinetic Studio 3.1 is an agent skill + Canvas/FFmpeg toolkit, not a web app.
 * This module keeps the Canvas export contract (`window.cinetic`) and compiles
 * an editable HTML film that Naimpelis can preview and render.
 */

export const CINETIC_LICENSE = 'MIT';
export const CINETIC_UPSTREAM = 'https://github.com/Leonxlnx/cinetic';
export const CINETIC_UPSTREAM_VERSION = '3.1.0';

export type CineticAspect = '16:9' | '9:16';
export type CineticMusicMood = 'epic' | 'emotional' | 'dark' | 'pulse';
export type CineticMotion = 'rise' | 'split' | 'orbit' | 'wipe' | 'scale' | 'drift';

export interface CineticPalette {
  bg: string;
  ink: string;
  accent: string;
  muted: string;
}

export interface CineticScene {
  startSec: number;
  endSec: number;
  headline: string;
  subline: string;
  motion: CineticMotion;
}

export interface CineticFilmSpec {
  title: string;
  logline: string;
  brief: string;
  language: string;
  durationSec: number;
  fps: number;
  aspect: CineticAspect;
  palette: CineticPalette;
  musicMood: CineticMusicMood;
  musicQuery: string;
  scenes: CineticScene[];
}

export interface CineticFrameSize {
  width: number;
  height: number;
}

const HEX = /^#([0-9a-fA-F]{6})$/;
const MOTIONS: CineticMotion[] = ['rise', 'split', 'orbit', 'wipe', 'scale', 'drift'];
const MOODS: CineticMusicMood[] = ['epic', 'emotional', 'dark', 'pulse'];
const MAX_HTML_CHARS = 400_000;

export function clampCineticDuration(value: unknown): number {
  const n = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(n)) return 12;
  return Math.min(24, Math.max(8, Math.round(n)));
}

export function normalizeCineticAspect(value: unknown): CineticAspect {
  return value === '9:16' ? '9:16' : '16:9';
}

export function frameSizeForCineticAspect(aspect: CineticAspect): CineticFrameSize {
  return aspect === '9:16' ? { width: 720, height: 1280 } : { width: 1280, height: 720 };
}

export function normalizeCineticMood(value: unknown): CineticMusicMood {
  const raw = String(value || '').trim().toLowerCase();
  return (MOODS as string[]).includes(raw) ? (raw as CineticMusicMood) : 'pulse';
}

export function normalizeCineticMotion(value: unknown): CineticMotion {
  const raw = String(value || '').trim().toLowerCase();
  return (MOTIONS as string[]).includes(raw) ? (raw as CineticMotion) : 'rise';
}

function cleanText(value: unknown, fallback: string, max = 140): string {
  const text = String(value ?? '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!text) return fallback;
  return text.slice(0, max);
}

function cleanHex(value: unknown, fallback: string): string {
  const raw = String(value || '').trim();
  return HEX.test(raw) ? raw.toLowerCase() : fallback;
}

export function extractJsonObject(raw: string): unknown {
  const text = String(raw || '').trim();
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const source = (fenced ? fenced[1] : text).trim();
  const start = source.indexOf('{');
  const end = source.lastIndexOf('}');
  if (start < 0 || end <= start) {
    throw new Error('La IA no devolvió un objeto JSON.');
  }
  return JSON.parse(source.slice(start, end + 1));
}

function defaultPalette(): CineticPalette {
  return { bg: '#07080d', ink: '#f4f1ea', accent: '#7c5cff', muted: '#9aa3b5' };
}

function layoutScenes(
  scenes: Array<Partial<CineticScene>>,
  durationSec: number,
  fallbackHeadline: string
): CineticScene[] {
  const cleaned = scenes
    .map((scene, index) => ({
      headline: cleanText(scene.headline, index === 0 ? fallbackHeadline : 'Sigue la idea', 96),
      subline: cleanText(scene.subline, '', 110),
      motion: normalizeCineticMotion(scene.motion),
    }))
    .filter((scene) => scene.headline.length > 0)
    .slice(0, 6);

  const rows = cleaned.length >= 3 ? cleaned : [
    { headline: fallbackHeadline, subline: 'La idea entra en movimiento', motion: 'rise' as const },
    { headline: 'El cambio se ve', subline: 'Una acción, una consecuencia', motion: 'wipe' as const },
    { headline: 'Quédate con esto', subline: fallbackHeadline, motion: 'scale' as const },
  ];

  const slice = durationSec / rows.length;
  return rows.map((scene, index) => ({
    ...scene,
    startSec: Number((index * slice).toFixed(3)),
    endSec: Number(((index === rows.length - 1 ? durationSec : (index + 1) * slice)).toFixed(3)),
  }));
}

export function buildFallbackCineticFilm(input: {
  brief: string;
  language?: string;
  durationSec?: number;
  aspect?: CineticAspect;
}): CineticFilmSpec {
  const brief = cleanText(input.brief, 'Una idea en movimiento', 280);
  const durationSec = clampCineticDuration(input.durationSec ?? 12);
  const aspect = normalizeCineticAspect(input.aspect);
  const language = cleanText(input.language, 'es', 8);
  const rawTitle = brief.split(/[.!?]/)[0]?.trim() || 'Película Cinetic';
  const title = rawTitle.length <= 72 ? rawTitle : rawTitle.slice(0, 72).replace(/\s+\S*$/, '') || rawTitle.slice(0, 72);
  const words = brief.split(' ').filter(Boolean);
  const mid = words.slice(0, 6).join(' ') || title;
  return {
    title,
    logline: brief,
    brief,
    language,
    durationSec,
    fps: 24,
    aspect,
    palette: defaultPalette(),
    musicMood: 'pulse',
    musicQuery: 'cinematic pulse underscore',
    scenes: layoutScenes(
      [
        { headline: title, subline: 'Cinetic · de la idea al plano', motion: 'rise' },
        { headline: mid, subline: brief.slice(0, 90), motion: 'orbit' },
        { headline: 'Míralo otra vez', subline: 'El código queda listo para cambiarlo', motion: 'scale' },
      ],
      durationSec,
      title
    ),
  };
}

export function parseCineticFilmJson(
  raw: string,
  opts: { brief: string; language?: string; durationSec?: number; aspect?: CineticAspect }
): CineticFilmSpec {
  const parsed = extractJsonObject(raw) as Record<string, unknown>;
  const fallback = buildFallbackCineticFilm(opts);
  const durationSec = clampCineticDuration(parsed.durationSec ?? opts.durationSec ?? fallback.durationSec);
  const aspect = normalizeCineticAspect(parsed.aspect ?? opts.aspect ?? fallback.aspect);
  const paletteRaw = parsed.palette && typeof parsed.palette === 'object' ? (parsed.palette as Record<string, unknown>) : {};
  const scenesRaw = Array.isArray(parsed.scenes) ? (parsed.scenes as Array<Record<string, unknown>>) : [];
  const title = cleanText(parsed.title, fallback.title, 80);
  return {
    title,
    logline: cleanText(parsed.logline, fallback.logline, 220),
    brief: cleanText(opts.brief, fallback.brief, 280),
    language: cleanText(parsed.language ?? opts.language, fallback.language, 8),
    durationSec,
    fps: 24,
    aspect,
    palette: {
      bg: cleanHex(paletteRaw.bg, fallback.palette.bg),
      ink: cleanHex(paletteRaw.ink, fallback.palette.ink),
      accent: cleanHex(paletteRaw.accent, fallback.palette.accent),
      muted: cleanHex(paletteRaw.muted, fallback.palette.muted),
    },
    musicMood: normalizeCineticMood(parsed.musicMood),
    musicQuery: cleanText(parsed.musicQuery, fallback.musicQuery, 80),
    scenes: layoutScenes(
      scenesRaw.map((scene) => ({
        headline: typeof scene.headline === 'string' ? scene.headline : undefined,
        subline: typeof scene.subline === 'string' ? scene.subline : undefined,
        motion: typeof scene.motion === 'string' ? (scene.motion as CineticMotion) : undefined,
      })),
      durationSec,
      title
    ),
  };
}

export function buildCineticDirectorPrompt(language: string): string {
  return [
    'You are Cinetic Studio, a motion-design director.',
    'Turn a short brief into a kinetic typography film spec.',
    'Return ONLY JSON with keys: title, logline, durationSec, aspect, palette{bg,ink,accent,muted}, musicMood, musicQuery, scenes[].',
    'palette colors must be #RRGGBB. musicMood is epic|emotional|dark|pulse.',
    'scenes: 3 to 5 items with headline, subline, motion (rise|split|orbit|wipe|scale|drift).',
    'Headlines stay short, sans-serif, one readable line. Make the idea visible without sound.',
    `Write on-screen copy in language "${language}".`,
    'Do not mention cameras, dashboards, or UI mockups unless the brief asks for them.',
  ].join(' ');
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function compileCineticHtml(spec: CineticFilmSpec): string {
  const frame = frameSizeForCineticAspect(spec.aspect);
  const frames = Math.max(1, Math.round(spec.durationSec * spec.fps));
  const payload = JSON.stringify(spec);
  return `<!DOCTYPE html>
<html lang="${escapeHtml(spec.language || 'es')}">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${escapeHtml(spec.title)}</title>
  <style>
    html, body { margin: 0; background: ${spec.palette.bg}; color: ${spec.palette.ink}; font-family: Inter, "Noto Sans", sans-serif; }
    canvas { display: block; width: 100%; height: auto; background: ${spec.palette.bg}; }
  </style>
</head>
<body>
  <canvas id="stage" width="${frame.width}" height="${frame.height}"></canvas>
  <script>
  /* Cinetic Canvas contract — MIT Leonxlnx/cinetic. Edit freely, keep window.cinetic.draw. */
  const SPEC = ${payload};
  const canvas = document.getElementById('stage');
  const ctx = canvas.getContext('2d');
  const FPS = SPEC.fps || 24;
  const FRAMES = Math.max(1, Math.round((SPEC.durationSec || 12) * FPS));
  const W = canvas.width, H = canvas.height;
  const renderMode = new URLSearchParams(location.search).get('cinetic') === 'render';

  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function ease(t) { return 1 - Math.pow(1 - clamp(t, 0, 1), 3); }
  function sceneAt(time) {
    return SPEC.scenes.find((s) => time >= s.startSec && time < s.endSec) || SPEC.scenes[SPEC.scenes.length - 1];
  }
  function wrapLine(text, maxWidth, size) {
    ctx.font = '500 ' + size + 'px Inter, "Noto Sans", sans-serif';
    const words = String(text || '').split(/\\s+/).filter(Boolean);
    const lines = [];
    let line = '';
    for (const word of words) {
      const next = line ? line + ' ' + word : word;
      if (ctx.measureText(next).width > maxWidth && line) { lines.push(line); line = word; }
      else line = next;
    }
    if (line) lines.push(line);
    return lines.slice(0, 4);
  }
  function drawGround(time) {
    ctx.fillStyle = SPEC.palette.bg;
    ctx.fillRect(0, 0, W, H);
    const g = ctx.createRadialGradient(W * 0.5, H * 0.42, 20, W * 0.5, H * 0.5, Math.max(W, H) * 0.62);
    g.addColorStop(0, SPEC.palette.accent + '33');
    g.addColorStop(1, SPEC.palette.bg);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
    ctx.save();
    ctx.translate(W * 0.5, H * 0.5);
    ctx.rotate(time * 0.12);
    ctx.strokeStyle = SPEC.palette.accent + '55';
    ctx.lineWidth = 1.25;
    for (let i = 0; i < 3; i++) {
      ctx.beginPath();
      ctx.ellipse(0, 0, W * (0.18 + i * 0.08), H * (0.12 + i * 0.05), 0, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
    for (let i = 0; i < 28; i++) {
      const px = ((i * 97) % W) + Math.sin(time * 0.7 + i) * 12;
      const py = ((i * 53) % H) + Math.cos(time * 0.5 + i) * 10;
      ctx.fillStyle = SPEC.palette.muted + '66';
      ctx.fillRect(px, py, 2, 2);
    }
  }
  function drawType(scene, local, motion) {
    let titleSize = Math.round(Math.min(W, H) * 0.072);
    let lines = wrapLine(scene.headline, W * 0.82, titleSize);
    while (lines.length > 3 && titleSize > 28) {
      titleSize -= 2;
      lines = wrapLine(scene.headline, W * 0.82, titleSize);
    }
    const subSize = Math.round(titleSize * 0.38);
    const enter = ease(local / 0.28);
    const leave = local > 0.82 ? 1 - ease((local - 0.82) / 0.18) : 1;
    const alpha = enter * leave;
    let dx = 0, dy = 0, scale = 1;
    if (motion === 'rise') dy = (1 - enter) * 46;
    if (motion === 'split') dx = (1 - enter) * 80;
    if (motion === 'scale') scale = 0.86 + enter * 0.14;
    if (motion === 'wipe') dx = (1 - enter) * -W * 0.18;
    if (motion === 'drift') dx = Math.sin(local * Math.PI) * 18;
    if (motion === 'orbit') dy = Math.sin(local * Math.PI * 2) * 10;
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(W / 2 + dx, H / 2 + dy);
    ctx.scale(scale, scale);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = SPEC.palette.ink;
    lines.forEach((line, i) => {
      ctx.font = '500 ' + titleSize + 'px Inter, "Noto Sans", sans-serif';
      ctx.fillText(line, 0, (i - (lines.length - 1) / 2) * titleSize * 1.12 - subSize);
    });
    if (scene.subline) {
      ctx.fillStyle = SPEC.palette.muted;
      ctx.font = '400 ' + subSize + 'px Inter, "Noto Sans", sans-serif';
      ctx.fillText(scene.subline, 0, titleSize * 1.15);
    }
    ctx.restore();
    ctx.fillStyle = SPEC.palette.accent;
    ctx.fillRect(W * 0.5 - 36, H * 0.78, 72 * enter, 3);
  }
  function draw(time, index) {
    const t = typeof time === 'number' ? time : (index || 0) / FPS;
    const scene = sceneAt(t);
    const span = Math.max(0.001, scene.endSec - scene.startSec);
    const local = clamp((t - scene.startSec) / span, 0, 1);
    drawGround(t);
    drawType(scene, local, scene.motion);
    ctx.fillStyle = SPEC.palette.muted;
    ctx.font = '400 16px Inter, "Noto Sans", sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(SPEC.title, 28, H - 28);
  }

  window.cinetic = {
    canvas,
    fps: FPS,
    frames: FRAMES,
    width: W,
    height: H,
    cuts: SPEC.scenes.map((s) => Math.round(s.startSec * FPS)),
    draw,
    ready: Promise.resolve(),
  };

  if (!renderMode) {
    const started = performance.now();
    const tick = (now) => {
      const t = ((now - started) / 1000) % (FRAMES / FPS);
      draw(t, Math.floor(t * FPS));
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  } else {
    draw(0, 0);
  }
  </script>
</body>
</html>`;
}

export function validateCineticHtml(html: string): string {
  const source = String(html || '');
  if (source.trim().length < 80) {
    throw new Error('El código de animación es demasiado corto.');
  }
  if (source.length > MAX_HTML_CHARS) {
    throw new Error('El código de animación supera el límite permitido.');
  }
  if (!/window\.cinetic/.test(source) || !/\bdraw\s*\(/.test(source)) {
    throw new Error('El código debe exponer window.cinetic.draw para previsualizar y exportar.');
  }
  if (/<script[^>]+src\s*=\s*['"]https?:/i.test(source)) {
    throw new Error('El código no puede cargar scripts remotos.');
  }
  if (/\b(?:fetch|XMLHttpRequest|WebSocket|importScripts)\s*\(/.test(source)) {
    throw new Error('El código de animación no puede abrir red.');
  }
  return source;
}

export function musicFileForMood(mood: CineticMusicMood): string {
  if (mood === 'emotional') return 'emotional_drama.mp3';
  if (mood === 'dark') return 'dark_thriller.mp3';
  return 'epic_tension.mp3';
}
