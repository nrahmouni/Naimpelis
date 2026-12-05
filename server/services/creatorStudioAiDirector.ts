import crypto from 'crypto';
import { Type } from '@google/genai';
import {
  extractErrorDetails,
  generateContentWithResilience,
  getGenAiClient,
  parseGeminiJson,
  scrubPiiForAi,
} from '../routes/aiStudio/shared.ts';
import { assertSafeProxyUrl, safeFetchFollowingRedirects } from '../utils/ssrfGuard.ts';
import { sanitizeClipText } from './clipFfmpegRenderer.ts';

export type StudioAiDirectorCategory =
  | 'movie_recap'
  | 'series_recap'
  | 'football_highlights'
  | 'viral_reel'
  | 'custom_video';

export type StudioAiDirectorTone =
  | 'epic'
  | 'analytical'
  | 'entertaining'
  | 'documentary'
  | 'fast_reel';

export interface StudioAiScenePlan {
  order: number;
  label: string;
  durationSec: number;
  overlayTitle: string;
  subtitleLine: string;
  voiceoverScript: string;
  editingTip: string;
  suggestedSpeed: 0.75 | 1 | 1.25 | 1.5;
  colorGrade: 'natural' | 'cinema' | 'vivid_sport' | 'noir';
}

export interface StudioAiDirectorPlan {
  projectTitle: string;
  hookLine: string;
  introTitleCard: string;
  aspectRatio: '16:9' | '9:16' | '1:1';
  recommendedTransition: 'cut' | 'fade';
  scenes: StudioAiScenePlan[];
  hashtags: string[];
}

export async function generateStudioDirectorPlan(input: {
  prompt: string;
  category: StudioAiDirectorCategory;
  tone: StudioAiDirectorTone;
  targetDurationSec: number;
  aspectRatio: '16:9' | '9:16' | '1:1';
  referenceTitle?: string;
}): Promise<StudioAiDirectorPlan> {
  const ai = getGenAiClient();
  const safePrompt = sanitizeClipText(input.prompt, 420);
  if (!safePrompt || safePrompt.length < 3) {
    throw new Error('Describe la idea o temática del vídeo para el Director IA.');
  }
  const targetDur = Math.max(15, Math.min(600, Math.round(input.targetDurationSec || 60)));
  const refLine = input.referenceTitle
    ? `Título o partido de referencia seleccionado en catálogo: "${sanitizeClipText(input.referenceTitle, 120)}".`
    : '';

  try {
    const response = await generateContentWithResilience(ai, {
      model: 'gemini-3.1-flash-lite',
      contents:
        `Crea un guion de montaje profesional listo para editar en un NLE.\n` +
        `Categoría: ${input.category}. Tono narrativo: ${input.tone}. Formato objetivo: ${input.aspectRatio}. Duración total aproximada: ${targetDur} segundos.\n` +
        `${refLine}\n` +
        `Instrucción del creador: "${safePrompt}"\n\n` +
        `Devuelve entre 3 y 8 bloques/escenas cronológicas con títulos breves para sobreimpresión (overlayTitle <= 38 chars), ` +
        `líneas de subtítulo impactantes (subtitleLine <= 78 chars), texto de locución (voiceoverScript), consejo de edición, velocidad sugerida y gradación de color.`,
      config: {
        systemInstruction:
          'Eres un director creativo y montador jefe de televisión, cine y deporte en español. Responde estrictamente en JSON válido según el esquema.',
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            projectTitle: { type: Type.STRING },
            hookLine: { type: Type.STRING },
            introTitleCard: { type: Type.STRING },
            recommendedTransition: { type: Type.STRING },
            scenes: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  order: { type: Type.INTEGER },
                  label: { type: Type.STRING },
                  durationSec: { type: Type.INTEGER },
                  overlayTitle: { type: Type.STRING },
                  subtitleLine: { type: Type.STRING },
                  voiceoverScript: { type: Type.STRING },
                  editingTip: { type: Type.STRING },
                  suggestedSpeed: { type: Type.NUMBER },
                  colorGrade: { type: Type.STRING },
                },
              },
            },
            hashtags: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
            },
          },
        },
      },
    });

    const parsed = parseGeminiJson<Partial<StudioAiDirectorPlan>>(response.text || '{}', {});
    const scenesRaw = Array.isArray(parsed.scenes) ? parsed.scenes : [];
    const allowedSpeeds = [0.75, 1, 1.25, 1.5] as const;
    const allowedGrades = ['natural', 'cinema', 'vivid_sport', 'noir'] as const;

    const scenes: StudioAiScenePlan[] = scenesRaw.slice(0, 10).map((s, idx) => {
      const spRaw = Number(s?.suggestedSpeed || 1);
      const suggestedSpeed = allowedSpeeds.reduce((prev, cur) =>
        Math.abs(cur - spRaw) < Math.abs(prev - spRaw) ? cur : prev
      );
      const gradeRaw = String(s?.colorGrade || 'cinema').trim();
      const colorGrade = (allowedGrades as readonly string[]).includes(gradeRaw)
        ? (gradeRaw as StudioAiScenePlan['colorGrade'])
        : 'cinema';
      return {
        order: idx + 1,
        label: sanitizeClipText(String(s?.label || `Escena ${idx + 1}`), 42) || `Escena ${idx + 1}`,
        durationSec: Math.max(4, Math.min(180, Math.round(Number(s?.durationSec || 12)))),
        overlayTitle: sanitizeClipText(String(s?.overlayTitle || ''), 40),
        subtitleLine: sanitizeClipText(String(s?.subtitleLine || ''), 82),
        voiceoverScript: String(s?.voiceoverScript || '').trim().slice(0, 260),
        editingTip: String(s?.editingTip || '').trim().slice(0, 180),
        suggestedSpeed,
        colorGrade,
      };
    });

    return {
      projectTitle: sanitizeClipText(String(parsed.projectTitle || input.referenceTitle || 'Proyecto Studio Pro'), 56),
      hookLine: String(parsed.hookLine || '').trim().slice(0, 160),
      introTitleCard: sanitizeClipText(String(parsed.introTitleCard || parsed.projectTitle || 'RIFFAN STUDIO'), 44),
      aspectRatio: input.aspectRatio,
      recommendedTransition: parsed.recommendedTransition === 'fade' ? 'fade' : 'cut',
      scenes,
      hashtags: Array.isArray(parsed.hashtags)
        ? parsed.hashtags.map((h) => String(h || '').trim()).filter(Boolean).slice(0, 8)
        : [],
    };
  } catch (err) {
    const details = extractErrorDetails(err);
    throw new Error(details.message || 'No se pudo generar el plan de dirección IA.');
  }
}

// ============================================================================
// CONSOLIDATED BLOCK A–F ENGINES (0€ Deterministic + SSRF-Guarded Network)
// ============================================================================

function escapeXml(str: string): string {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

// --- 1. Unslop Frontend Auditor ---
export interface UnslopIssue {
  id: string;
  severity: 'high' | 'medium' | 'low';
  rule: string;
  message: string;
  fixHint: string;
}

export function auditAndUnslopFrontendArtifact(codeRaw: string): {
  score: number;
  grade: 'A' | 'B' | 'C' | 'D';
  issues: UnslopIssue[];
  cleanedCode: string;
} {
  const code = String(codeRaw || '').slice(0, 40_000);
  const issues: UnslopIssue[] = [];
  let penalty = 0;

  const check = (
    regex: RegExp,
    id: string,
    severity: UnslopIssue['severity'],
    rule: string,
    message: string,
    fixHint: string,
    pts: number
  ) => {
    const matches = code.match(regex);
    if (matches && matches.length > 0) {
      penalty += pts;
      issues.push({ id, severity, rule, message: `${message} (${matches.length})`, fixHint });
    }
  };

  check(
    /\bborder-l-4\b/g,
    'thick-left-border',
    'high',
    'No Thick Accent Stripes',
    'Detectado borde izquierdo grueso border-l-4 típico de plantilla genérica',
    'Sustituye por border border-white/[0.08] y jerarquía tipográfica',
    18
  );
  check(
    /\banimate-pulse\b/g,
    'decorative-pulse',
    'medium',
    'No Decorative Pulsing Dots',
    'Uso de animate-pulse en elementos no skeleton',
    'Reserva animate-pulse solo para skeletons de carga',
    14
  );
  check(
    /\bbackdrop-blur(?:-[a-z0-9]+)?\b/g,
    'backdrop-blur-abuse',
    'medium',
    'WebGL & GPU Safe Surfaces',
    'Uso de backdrop-blur costoso en GPU/WebGL',
    'Usa superficies sólidas bg-[#0C0C10]/94 para 60 FPS constantes',
    12
  );
  const pillCount = (code.match(/\brounded-full\b/g) || []).length;
  if (pillCount > 4) {
    penalty += 16;
    issues.push({
      id: 'pill-soup',
      severity: 'high',
      rule: 'Zero-Pill Metadata Discipline',
      message: `Exceso de cápsulas rounded-full (${pillCount} apariciones)`,
      fixHint: 'Sustituye metadatos en cápsula por texto limpio separado con · o /',
    });
  }
  const hardcodedHexCount = (code.match(/#[0-9a-fA-F]{6}\b/g) || []).length;
  if (hardcodedHexCount > 8) {
    penalty += 10;
    issues.push({
      id: 'hardcoded-hex',
      severity: 'low',
      rule: 'Design Token Discipline',
      message: `${hardcodedHexCount} colores hexadecimales literales encontrados`,
      fixHint: 'Centraliza tokens en variables CSS (--bg-obsidian, --bg-surface, --brand-primary)',
    });
  }
  if (/\d+%|\d+\s*ms|\d+:\d+/.test(code) && !/\btabular-nums\b/.test(code)) {
    penalty += 10;
    issues.push({
      id: 'missing-tabular-nums',
      severity: 'medium',
      rule: 'Tabular Telemetry Numerals',
      message: 'Métricas numéricas sin clase tabular-nums',
      fixHint: 'Añade tabular-nums para evitar saltos horizontales al actualizar contadores',
    });
  }

  const score = Math.max(12, Math.min(100, 100 - penalty));
  const grade: 'A' | 'B' | 'C' | 'D' = score >= 90 ? 'A' : score >= 75 ? 'B' : score >= 55 ? 'C' : 'D';
  const cleanedCode = code
    .replace(/\bborder-l-4\b/g, 'border border-white/[0.08]')
    .replace(/\banimate-pulse\b/g, '')
    .replace(/\bbackdrop-blur(?:-[a-z0-9]+)?\b/g, 'bg-[#0C0C10]/95');

  return { score, grade, issues, cleanedCode };
}

// --- 2. WCAG 2.1 + Concentric Radius Math + Context7 Grounding ---
function hexToRgb(hexRaw: string): [number, number, number] {
  const clean = String(hexRaw || '').trim().replace(/^#/, '');
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean.padEnd(6, '0').slice(0, 6);
  const num = parseInt(full, 16);
  if (!Number.isFinite(num)) return [255, 255, 255];
  return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
}

function relativeLuminance([r, g, b]: [number, number, number]): number {
  const toLin = (c: number) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * toLin(r) + 0.7152 * toLin(g) + 0.0722 * toLin(b);
}

const KNOWN_STACK_SYMBOLS: Record<string, string[]> = {
  react: ['useState', 'useEffect', 'useMemo', 'useCallback', 'useRef', 'useTransition', 'lazy', 'Suspense'],
  three: ['WebGLRenderer', 'PerspectiveCamera', 'Scene', 'PMREMGenerator', 'MeshStandardMaterial', 'InstancedMesh'],
  '@google/genai': ['GoogleGenAI', 'Type', 'Modality'],
  zustand: ['create'],
  'hls.js': ['Hls'],
};

export function auditDesignTokensAndWcagContrast(input: {
  fgHex: string;
  bgHex: string;
  outerRadiusPx?: number;
  paddingPx?: number;
  code?: string;
}) {
  const fgLum = relativeLuminance(hexToRgb(input.fgHex || '#F4F4F5'));
  const bgLum = relativeLuminance(hexToRgb(input.bgHex || '#09090D'));
  const lighter = Math.max(fgLum, bgLum);
  const darker = Math.min(fgLum, bgLum);
  const contrastRatio = Number(((lighter + 0.05) / (darker + 0.05)).toFixed(2));

  const outerRadiusPx = Math.max(0, Math.min(64, Number(input.outerRadiusPx ?? 16)));
  const paddingPx = Math.max(0, Math.min(48, Number(input.paddingPx ?? 6)));
  const innerRadiusPx = Math.max(0, outerRadiusPx - paddingPx);

  const code = String(input.code || '').slice(0, 30_000);
  const hardcodedHexes = Array.from(new Set(code.match(/#[0-9a-fA-F]{6}\b/g) || [])).slice(0, 16);

  // Context7 symbol grounding verification
  const groundedPackages: Array<{ pkg: string; matchedSymbols: string[]; deprecatedWarnings: string[] }> = [];
  for (const [pkg, symbols] of Object.entries(KNOWN_STACK_SYMBOLS)) {
    const matched = symbols.filter((sym) => new RegExp(`\\b${sym}\\b`).test(code));
    if (matched.length > 0 || code.includes(pkg)) {
      const deprecatedWarnings: string[] = [];
      if (/gemini-1\.5|gemini-2\.0/.test(code)) {
        deprecatedWarnings.push('Evita modelos legacy gemini-1.5/2.0; usa gemini-3.1-flash-lite o gemini-4-hydrogen.');
      }
      if (/react-dom\/client/.test(code) && /ReactDOM\.render\b/.test(code)) {
        deprecatedWarnings.push('ReactDOM.render está obsoleto en React 19; usa createRoot.');
      }
      groundedPackages.push({ pkg, matchedSymbols: matched, deprecatedWarnings });
    }
  }

  return {
    fgHex: input.fgHex,
    bgHex: input.bgHex,
    contrastRatio,
    passesAA: contrastRatio >= 4.5,
    passesAALarge: contrastRatio >= 3.0,
    passesAAA: contrastRatio >= 7.0,
    concentricRadius: {
      outerRadiusPx,
      paddingPx,
      innerRadiusPx,
      formula: `r_inner = max(0, ${outerRadiusPx} - ${paddingPx}) = ${innerRadiusPx}px`,
    },
    hardcodedHexes,
    context7Grounding: groundedPackages,
  };
}

// --- 3. Stitch Skills Component Compiler ---
export function compileStitchSkillToReactComponent(input: {
  name: string;
  layout: 'card' | 'kpi-strip' | 'split-panel';
  prompt: string;
}): { componentName: string; tsx: string; checklist: string[] } {
  const safeName =
    String(input.name || 'ObsidianPanel')
      .replace(/[^a-zA-Z0-9]/g, '')
      .replace(/^[0-9]+/, '') || 'ObsidianPanel';
  const componentName = safeName.charAt(0).toUpperCase() + safeName.slice(1);
  const safeTitle = sanitizeClipText(input.prompt || 'Panel Broadcast Pro', 64);

  const tsx =
    input.layout === 'kpi-strip'
      ? `import React from 'react';

export interface ${componentName}Props {
  metrics: Array<{ label: string; value: string; delta: string }>;
}

export const ${componentName}: React.FC<${componentName}Props> = ({ metrics }) => (
  <section
    aria-label="${safeTitle}"
    className="grid grid-cols-1 sm:grid-cols-3 gap-3 rounded-xl bg-[#0D0E14] border border-white/[0.08] p-4"
  >
    {metrics.map((item) => (
      <div key={item.label} className="rounded-lg bg-white/[0.03] border border-white/[0.06] p-3">
        <p className="text-[11px] uppercase tracking-wider text-zinc-400">{item.label}</p>
        <p className="mt-1 text-2xl font-display font-bold text-white tabular-nums">{item.value}</p>
        <p className="mt-0.5 text-xs text-emerald-400 tabular-nums">{item.delta}</p>
      </div>
    ))}
  </section>
);`
      : `import React from 'react';

export interface ${componentName}Props {
  title?: string;
  subtitle?: string;
  onAction?: () => void;
}

export const ${componentName}: React.FC<${componentName}Props> = ({
  title = '${safeTitle}',
  subtitle = 'Superficie Obsidian AA con radio concéntrico y foco accesible.',
  onAction,
}) => (
  <article className="rounded-2xl bg-[#0D0E14] border border-white/[0.08] p-4 space-y-3 text-white">
    <header className="flex items-start justify-between gap-3">
      <div className="min-w-0">
        <h3 className="text-base font-display font-bold tracking-tight truncate">{title}</h3>
        <p className="text-xs text-zinc-400 mt-0.5">{subtitle}</p>
      </div>
      {onAction && (
        <button
          type="button"
          onClick={onAction}
          className="px-3.5 py-2 rounded-lg bg-[#3B82F6] hover:bg-[#2563EB] text-xs font-semibold text-white cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
        >
          Ejecutar
        </button>
      )}
    </header>
  </article>
);`;

  return {
    componentName,
    tsx,
    checklist: [
      'WCAG AA >= 4.5:1 sobre fondo Obsidian #0D0E14',
      'Zero-pill metadata + tabular-nums en métricas',
      'Radio concéntrico (outer 16px / inner 10px) y focus-visible accesible',
    ],
  };
}

// --- 4. UI Tools Token & SVG Pattern Generator ---
export function generateUiToolsDesignTokens(input: {
  accentHex?: string;
  pattern?: 'dots' | 'grid' | 'isometric';
}) {
  const accent = /^#[0-9a-fA-F]{6}$/.test(String(input.accentHex || ''))
    ? String(input.accentHex)
    : '#3B82F6';
  const [r, g, b] = hexToRgb(accent);
  const pattern = input.pattern === 'grid' || input.pattern === 'isometric' ? input.pattern : 'dots';

  const opticalShadowCss = `box-shadow: 0 1px 1px rgba(0,0,0,0.28), 0 4px 10px rgba(0,0,0,0.34), 0 18px 40px rgba(${r},${g},${b},0.16), inset 0 1px 0 rgba(255,255,255,0.08);`;
  const meshGradientCss = `background: radial-gradient(at 18% 12%, rgba(${r},${g},${b},0.28) 0px, transparent 52%), radial-gradient(at 84% 82%, rgba(16,185,129,0.16) 0px, transparent 48%), #09090D;`;

  const svgPattern =
    pattern === 'grid'
      ? `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24"><path d="M24 0H0V24" fill="none" stroke="${accent}" stroke-opacity="0.22" stroke-width="1"/></svg>`
      : pattern === 'isometric'
      ? `<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 32 32"><path d="M16 0L32 8V24L16 32L0 24V8Z" fill="none" stroke="${accent}" stroke-opacity="0.24" stroke-width="1"/></svg>`
      : `<svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 18 18"><circle cx="2" cy="2" r="1.4" fill="${accent}" fill-opacity="0.34"/></svg>`;

  return { accent, pattern, opticalShadowCss, meshGradientCss, svgPattern };
}

// --- 5. Excalidraw Architecture Sketch Compiler ---
export interface SketchNode {
  id: string;
  label: string;
  shape: 'rect' | 'diamond' | 'ellipse';
  x: number;
  y: number;
}
export interface SketchEdge {
  from: string;
  to: string;
  label?: string;
}

export function compileExcalidrawSketchToArchitecture(nodes: SketchNode[], edges: SketchEdge[]) {
  const safeNodes = (Array.isArray(nodes) ? nodes : []).slice(0, 24);
  const safeEdges = (Array.isArray(edges) ? edges : []).slice(0, 48);
  const d2Lines = safeNodes.map((n) => `${n.id}: ${sanitizeClipText(n.label, 32)}`);
  for (const e of safeEdges) {
    d2Lines.push(e.label ? `${e.from} -> ${e.to}: ${sanitizeClipText(e.label, 24)}` : `${e.from} -> ${e.to}`);
  }
  const reactBlueprint = `// Arquitectura compilada desde Excalidraw (${safeNodes.length} módulos, ${safeEdges.length} flujos)\nexport const ARCHITECTURE_NODES = ${JSON.stringify(
    safeNodes.map((n) => ({ id: n.id, role: n.shape === 'diamond' ? 'gateway' : n.shape === 'ellipse' ? 'store' : 'service', label: n.label })),
    null,
    2
  )} as const;`;
  return { d2Script: d2Lines.join('\n'), reactBlueprint, nodeCount: safeNodes.length, edgeCount: safeEdges.length };
}

// --- 6. JSON Crack (JSON / YAML / .env Autodetect + #FACC15 Search Highlight) ---
export function parseJsonYamlOrEnvConfig(rawInput: string): {
  format: 'json' | 'yaml' | 'env';
  parsed: Record<string, unknown>;
} {
  const raw = String(rawInput || '').trim().slice(0, 32_000);
  if (!raw) return { format: 'json', parsed: {} };

  if (raw.startsWith('{') || raw.startsWith('[')) {
    try {
      const val = JSON.parse(raw) as unknown;
      return {
        format: 'json',
        parsed: typeof val === 'object' && val !== null && !Array.isArray(val) ? (val as Record<string, unknown>) : { root: val },
      };
    } catch {
      // fall through
    }
  }

  const lines = raw.split(/\r?\n/).filter((l) => l.trim() && !l.trim().startsWith('#'));
  const looksEnv = lines.length > 0 && lines.every((l) => /^[A-Za-z_][A-Za-z0-9_]*\s*=/.test(l.trim()));
  if (looksEnv) {
    const out: Record<string, unknown> = {};
    for (const line of lines) {
      const eq = line.indexOf('=');
      if (eq > 0) {
        out[line.slice(0, eq).trim()] = line.slice(eq + 1).trim().replace(/^["']|["']$/g, '');
      }
    }
    return { format: 'env', parsed: out };
  }

  // Lightweight safe YAML key: value parser (up to 2 indentation levels)
  const out: Record<string, unknown> = {};
  let currentSection: Record<string, unknown> | null = null;
  for (const line of lines) {
    const indent = line.length - line.trimStart().length;
    const colonIdx = line.indexOf(':');
    if (colonIdx <= 0) continue;
    const key = line.slice(0, colonIdx).trim();
    const val = line.slice(colonIdx + 1).trim();
    if (indent === 0) {
      if (!val) {
        const child: Record<string, unknown> = {};
        out[key] = child;
        currentSection = child;
      } else {
        out[key] = val.replace(/^["']|["']$/g, '');
        currentSection = null;
      }
    } else if (currentSection) {
      currentSection[key] = val.replace(/^["']|["']$/g, '');
    } else {
      out[key] = val.replace(/^["']|["']$/g, '');
    }
  }
  return { format: 'yaml', parsed: out };
}

export function buildJsonCrackGraphSvg(rawInput: string, searchQuery = '') {
  const { format, parsed } = parseJsonYamlOrEnvConfig(rawInput);
  const query = String(searchQuery || '').trim().toLowerCase();
  const nodes: Array<{ id: string; parentId: string | null; key: string; value: string; depth: number; matched: boolean }> = [];

  const visit = (obj: Record<string, unknown>, parentId: string | null, depth: number) => {
    if (nodes.length >= 28 || depth > 3) return;
    for (const [k, v] of Object.entries(obj)) {
      if (nodes.length >= 28) break;
      const id = `n-${nodes.length}`;
      const isObj = typeof v === 'object' && v !== null && !Array.isArray(v);
      const valStr = isObj ? `{${Object.keys(v as Record<string, unknown>).length} keys}` : String(v ?? '');
      const matched = Boolean(query && (`${k} ${valStr}`).toLowerCase().includes(query));
      nodes.push({ id, parentId, key: k.slice(0, 22), value: valStr.slice(0, 26), depth, matched });
      if (isObj) {
        visit(v as Record<string, unknown>, id, depth + 1);
      }
    }
  };

  visit(parsed, null, 0);

  const rowH = 44;
  const colW = 210;
  const height = Math.max(180, nodes.length * rowH + 36);
  const width = 660;
  const posMap = new Map<string, { x: number; y: number }>();

  const svgParts: string[] = [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="100%" height="${height}">`,
    `<rect width="${width}" height="${height}" rx="12" fill="#090A0F"/>`,
  ];

  nodes.forEach((node, idx) => {
    const x = 18 + node.depth * colW;
    const y = 18 + idx * rowH;
    posMap.set(node.id, { x, y });
  });

  for (const node of nodes) {
    if (!node.parentId) continue;
    const p = posMap.get(node.parentId);
    const c = posMap.get(node.id);
    if (!p || !c) continue;
    svgParts.push(
      `<path d="M ${p.x + 178} ${p.y + 16} C ${p.x + 198} ${p.y + 16}, ${c.x - 16} ${c.y + 16}, ${c.x} ${c.y + 16}" fill="none" stroke="#3B82F6" stroke-opacity="0.45" stroke-width="1.5"/>`
    );
  }

  for (const node of nodes) {
    const pos = posMap.get(node.id);
    if (!pos) continue;
    const stroke = node.matched ? '#FACC15' : 'rgba(255,255,255,0.14)';
    const fill = node.matched ? 'rgba(250,204,21,0.16)' : '#12141E';
    svgParts.push(
      `<g transform="translate(${pos.x},${pos.y})">`,
      `<rect width="178" height="32" rx="8" fill="${fill}" stroke="${stroke}" stroke-width="${node.matched ? 2 : 1}"/>`,
      `<text x="10" y="13" fill="${node.matched ? '#FACC15' : '#93C5FD'}" font-size="10" font-family="monospace" font-weight="700">${escapeXml(node.key)}</text>`,
      `<text x="10" y="25" fill="#E4E4E7" font-size="10" font-family="monospace">${escapeXml(node.value)}</text>`,
      `</g>`
    );
  }

  svgParts.push('</svg>');
  return {
    format,
    nodeCount: nodes.length,
    matchCount: nodes.filter((n) => n.matched).length,
    svg: svgParts.join(''),
  };
}

// --- 7. D2 Diagram Compiler (Safe Regex) ---
export function compileD2ScriptToSvg(scriptRaw: string): { svg: string; nodeCount: number; edgeCount: number } {
  const lines = String(scriptRaw || '').slice(0, 8_000).split(/\r?\n/).slice(0, 40);
  const nodeMap = new Map<string, string>();
  const edges: Array<{ from: string; to: string; label: string }> = [];

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const arrowMatch = /^([A-Za-z0-9_.\- ]{1,32})->([A-Za-z0-9_.\- ]{1,32})(?::\s*([^{>-]{1,36}))?$/.exec(trimmed);
    if (arrowMatch) {
      const from = arrowMatch[1].trim();
      const to = arrowMatch[2].trim();
      const label = (arrowMatch[3] || '').trim();
      if (!nodeMap.has(from)) nodeMap.set(from, from);
      if (!nodeMap.has(to)) nodeMap.set(to, to);
      edges.push({ from, to, label });
      continue;
    }
    const defMatch = /^([A-Za-z0-9_.\- ]{1,32}):\s*([^{>-]{1,42})$/.exec(trimmed);
    if (defMatch) {
      nodeMap.set(defMatch[1].trim(), defMatch[2].trim());
    }
  }

  const nodeIds = Array.from(nodeMap.keys()).slice(0, 16);
  const cols = Math.min(3, Math.max(1, nodeIds.length));
  const rows = Math.max(1, Math.ceil(nodeIds.length / cols));
  const width = 660;
  const height = Math.max(200, rows * 92 + 36);
  const coords = new Map<string, { x: number; y: number }>();

  nodeIds.forEach((id, i) => {
    const col = i % cols;
    const row = Math.floor(i / cols);
    coords.set(id, { x: 26 + col * 212, y: 26 + row * 88 });
  });

  const parts: string[] = [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="100%" height="${height}">`,
    `<defs><marker id="d2-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse"><path d="M 0 0 L 10 5 L 0 10 z" fill="#60A5FA"/></marker></defs>`,
    `<rect width="${width}" height="${height}" rx="12" fill="#090A0F"/>`,
  ];

  for (const edge of edges) {
    const a = coords.get(edge.from);
    const b = coords.get(edge.to);
    if (!a || !b) continue;
    const x1 = a.x + 88;
    const y1 = a.y + 24;
    const x2 = b.x + 88;
    const y2 = b.y + 24;
    parts.push(`<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="#60A5FA" stroke-width="1.6" stroke-opacity="0.7" marker-end="url(#d2-arrow)"/>`);
    if (edge.label) {
      parts.push(`<text x="${(x1 + x2) / 2}" y="${(y1 + y2) / 2 - 5}" text-anchor="middle" fill="#A1A1AA" font-size="9" font-family="sans-serif">${escapeXml(edge.label)}</text>`);
    }
  }

  for (const id of nodeIds) {
    const c = coords.get(id)!;
    const label = nodeMap.get(id) || id;
    parts.push(
      `<g transform="translate(${c.x},${c.y})">`,
      `<rect width="176" height="48" rx="10" fill="#131622" stroke="rgba(96,165,250,0.45)" stroke-width="1.2"/>`,
      `<text x="88" y="28" text-anchor="middle" fill="#F4F4F5" font-size="11" font-family="sans-serif" font-weight="600">${escapeXml(label.slice(0, 24))}</text>`,
      `</g>`
    );
  }
  parts.push('</svg>');

  return { svg: parts.join(''), nodeCount: nodeIds.length, edgeCount: edges.length };
}

// --- 8. LikeC4 C1–C4 Architecture Model ---
export function buildLikeC4ArchitectureModel(level: 'C1' | 'C2' | 'C3' | 'C4', focus = 'Riffan TV') {
  const safeFocus = sanitizeClipText(focus, 32) || 'Riffan TV';
  const templates: Record<'C1' | 'C2' | 'C3' | 'C4', { title: string; script: string }> = {
    C1: {
      title: `C1 Context · ${safeFocus}`,
      script: `viewer: Espectador Web/TV\ncreator: Creador Studio Pro\nsystem: ${safeFocus} Platform\nfirebase: Firebase Auth/DB\nviewer -> system: Streaming + Juegos\ncreator -> system: NLE + FFmpeg\nsystem -> firebase: Sesion + Sync`,
    },
    C2: {
      title: `C2 Containers · ${safeFocus}`,
      script: `spa: React 19 Vite SPA\nexpress: Node Express API\nffmpeg: FFmpeg Worker Queue\nwebgl: Lazy vendor-3d Three.js\nspa -> express: REST + SSE\nexpress -> ffmpeg: Spawn argv\nspa -> webgl: Dynamic Import`,
    },
    C3: {
      title: `C3 Components · ${safeFocus}`,
      script: `watchdog: Rune HLS Watchdog\nscrubber: Duck.ai PII Scrubber\ndirector: OpenMontage 7-Phase\nauth: Owner HMAC Guard\nwatchdog -> spa: Quiet Nudge\nscrubber -> director: Clean Prompts\nauth -> director: Access Control`,
    },
    C4: {
      title: `C4 Code · ${safeFocus}`,
      script: `assertUrl: ssrfGuard.assertSafeProxyUrl\nspawnBin: clipFfmpegRenderer.spawn\nscrubPii: shared.scrubPiiForAi\nassertUrl -> spawnBin: Validated URL\nscrubPii -> assertUrl: Zero-PII Flow`,
    },
  };
  const chosen = templates[level] || templates.C2;
  const compiled = compileD2ScriptToSvg(chosen.script);
  return { level, title: chosen.title, dsl: chosen.script, svg: compiled.svg };
}

// --- 9. Spec Kit Generator ---
export function generateSpecKitArtifacts(ideaRaw: string) {
  const idea = sanitizeClipText(ideaRaw || 'Módulo Interactivo Broadcast', 160);
  const specMd = `# Spec · ${idea}\n\n## Problema\nLos usuarios necesitan operar "${idea}" con latencia <200ms y sin degradar el bundle inicial.\n\n## Requisitos Funcionales\n- Carga diferida bajo demanda (lazy chunk)\n- Accesibilidad WCAG AA (>=4.5:1) y navegación por teclado\n- Limpieza estricta de timers, WebGL y listeners en unmount`;
  const planMd = `# Plan Técnico · ${idea}\n\n1. Definir contrato TypeScript estricto (sin \`any\`).\n2. Implementar motor determinista + validación de entrada en servidor.\n3. Integrar vista modular en UI Obsidian con estado de error y fallback.`;
  const tasksMd = `# Tasks · ${idea}\n\n- [ ] Crear contrato de tipos y validador\n- [ ] Implementar endpoint seguro con rate-limit\n- [ ] Conectar UI lazy y verificar \`tsc --noEmit\` + \`npm run build\``;
  return { idea, specMd, planMd, tasksMd };
}

// --- 10. Napkin AI Visual SVG Generator (6 Layouts) ---
export function generateNapkinDiagramSvg(
  textRaw: string,
  layout: 'timeline' | 'funnel' | 'mindmap' | 'venn' | 'matrix' | 'flowchart'
) {
  const items = String(textRaw || 'Capturar señal, Limpiar audio, Montar timeline, Publicar')
    .split(/[\n,.;→>-]+/)
    .map((s) => s.trim())
    .filter(Boolean)
    .slice(0, 5);
  const steps = items.length > 0 ? items : ['Entrada', 'Proceso', 'Salida'];
  const colors = ['#3B82F6', '#06B6D4', '#10B981', '#F59E0B', '#A855F7'];
  const w = 640;
  const h = 220;
  const parts = [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="100%" height="${h}">`,
    `<rect width="${w}" height="${h}" rx="12" fill="#090A0F"/>`,
  ];

  if (layout === 'funnel') {
    steps.forEach((s, i) => {
      const bw = 480 - i * 72;
      const x = (w - bw) / 2;
      const y = 22 + i * 36;
      parts.push(`<rect x="${x}" y="${y}" width="${bw}" height="28" rx="6" fill="${colors[i % colors.length]}" fill-opacity="0.22" stroke="${colors[i % colors.length]}"/>`);
      parts.push(`<text x="${w / 2}" y="${y + 18}" text-anchor="middle" fill="#F4F4F5" font-size="11" font-family="sans-serif">${escapeXml(s.slice(0, 34))}</text>`);
    });
  } else if (layout === 'venn') {
    const centers = [
      { cx: 245, cy: 112 },
      { cx: 395, cy: 112 },
      { cx: 320, cy: 74 },
    ];
    steps.slice(0, 3).forEach((s, i) => {
      const c = centers[i];
      parts.push(`<circle cx="${c.cx}" cy="${c.cy}" r="64" fill="${colors[i]}" fill-opacity="0.18" stroke="${colors[i]}" stroke-width="1.5"/>`);
      parts.push(`<text x="${c.cx}" y="${c.cy + 4}" text-anchor="middle" fill="#F4F4F5" font-size="11" font-family="sans-serif">${escapeXml(s.slice(0, 18))}</text>`);
    });
  } else if (layout === 'mindmap') {
    parts.push(`<rect x="245" y="88" width="150" height="44" rx="22" fill="#3B82F6" fill-opacity="0.25" stroke="#60A5FA"/>`);
    parts.push(`<text x="320" y="114" text-anchor="middle" fill="#FFFFFF" font-size="11" font-weight="700" font-family="sans-serif">${escapeXml(steps[0].slice(0, 18))}</text>`);
    const branches = steps.slice(1);
    branches.forEach((s, i) => {
      const angle = (i / Math.max(1, branches.length)) * Math.PI * 2 - Math.PI / 4;
      const bx = Math.round(320 + Math.cos(angle) * 200);
      const by = Math.round(110 + Math.sin(angle) * 72);
      parts.push(`<line x1="320" y1="110" x2="${bx}" y2="${by}" stroke="${colors[(i + 1) % colors.length]}" stroke-opacity="0.6"/>`);
      parts.push(`<rect x="${bx - 68}" y="${by - 16}" width="136" height="32" rx="8" fill="#131622" stroke="${colors[(i + 1) % colors.length]}"/>`);
      parts.push(`<text x="${bx}" y="${by + 4}" text-anchor="middle" fill="#E4E4E7" font-size="10" font-family="sans-serif">${escapeXml(s.slice(0, 18))}</text>`);
    });
  } else if (layout === 'matrix') {
    const cells = [
      { x: 40, y: 22 },
      { x: 332, y: 22 },
      { x: 40, y: 116 },
      { x: 332, y: 116 },
    ];
    steps.slice(0, 4).forEach((s, i) => {
      const cell = cells[i];
      parts.push(`<rect x="${cell.x}" y="${cell.y}" width="268" height="80" rx="10" fill="#131622" stroke="${colors[i]}" stroke-opacity="0.6"/>`);
      parts.push(`<text x="${cell.x + 14}" y="${cell.y + 30}" fill="${colors[i]}" font-size="10" font-family="monospace">Q${i + 1}</text>`);
      parts.push(`<text x="${cell.x + 14}" y="${cell.y + 52}" fill="#F4F4F5" font-size="12" font-family="sans-serif">${escapeXml(s.slice(0, 28))}</text>`);
    });
  } else {
    // timeline or flowchart
    const gap = Math.floor((w - 56) / Math.max(1, steps.length));
    parts.push(`<line x1="36" y1="110" x2="${w - 36}" y2="110" stroke="rgba(255,255,255,0.18)" stroke-width="2"/>`);
    steps.forEach((s, i) => {
      const cx = 36 + gap * i + gap / 2;
      parts.push(`<circle cx="${cx}" cy="110" r="14" fill="${colors[i % colors.length]}" fill-opacity="0.28" stroke="${colors[i % colors.length]}" stroke-width="1.6"/>`);
      parts.push(`<text x="${cx}" y="114" text-anchor="middle" fill="#FFFFFF" font-size="10" font-family="monospace" font-weight="700">${i + 1}</text>`);
      parts.push(`<text x="${cx}" y="${i % 2 === 0 ? 74 : 154}" text-anchor="middle" fill="#E4E4E7" font-size="10.5" font-family="sans-serif">${escapeXml(s.slice(0, 20))}</text>`);
    });
  }

  parts.push('</svg>');
  return { layout, stepsCount: steps.length, svg: parts.join('') };
}

// --- 11. Block B: OpenMontage 6-Agent / 7-Phase Pipeline + Superpowers + Generalist + Ad Studio ---
export function generateOpenMontagePlan(input: {
  prompt: string;
  aspectRatio?: '16:9' | '9:16' | '1:1';
  durationSec?: number;
}) {
  const scrubbed = scrubPiiForAi(input.prompt || 'Resumen deportivo broadcast');
  const topic = sanitizeClipText(scrubbed.sanitized, 120) || 'Producción Broadcast';
  const aspectRatio = input.aspectRatio || '9:16';
  const totalSec = Math.max(15, Math.min(300, Math.round(Number(input.durationSec) || 45)));
  const perScene = Math.max(5, Math.round(totalSec / 4));

  const agents = [
    { id: 'story', name: 'Story Architect', status: 'done' as const, output: `Hook y estructura de 4 actos para "${topic}"` },
    { id: 'visual', name: 'Visual Director', status: 'done' as const, output: `Encuadre ${aspectRatio} + color grade dinámico` },
    { id: 'pacing', name: 'Rhythm Cutter', status: 'done' as const, output: `Cortes cada ${perScene}s con ritmo de retención` },
    { id: 'audio', name: 'LUFS Sound Engineer', status: 'done' as const, output: 'Normalización broadcast -14 LUFS + denoise' },
    { id: 'captions', name: 'Concat Subtitler', status: 'done' as const, output: 'Subtítulos quemados de alto contraste' },
    { id: 'qa', name: 'Broadcast QA', status: 'done' as const, output: 'Verificación de safe-zones y sync A/V' },
  ];

  const phases = [
    '1. Brief & PII Scrub',
    '2. Beat Sheet',
    '3. Shot Selection',
    '4. Voice Prosody',
    '5. -14 LUFS Mastering',
    '6. Concat Captions',
    '7. Master MP4 Export',
  ];

  const scenes: StudioAiScenePlan[] = [
    {
      order: 1,
      label: '01 · Hook Inicial',
      durationSec: Math.max(5, Math.round(perScene * 0.75)),
      overlayTitle: topic.slice(0, 32).toUpperCase(),
      subtitleLine: 'Atención en los primeros 3 segundos: la jugada clave.',
      voiceoverScript: `[gasp] Arrancamos fuerte con ${topic}. Mira este detalle clave.`,
      editingTip: 'Corte en impacto sonoro + zoom suave 1.05x',
      suggestedSpeed: 1,
      colorGrade: 'vivid_sport',
    },
    {
      order: 2,
      label: '02 · Contexto Táctico',
      durationSec: perScene,
      overlayTitle: 'CLAVE DEL MOMENTO',
      subtitleLine: 'Ritmo sostenido y datos claros en pantalla.',
      voiceoverScript: `Aquí es donde cambia el ritmo por completo en ${topic}.`,
      editingTip: 'Plano medio con subtítulo centrado en zona segura',
      suggestedSpeed: 1,
      colorGrade: 'cinema',
    },
    {
      order: 3,
      label: '03 · Clímax & Reacción',
      durationSec: perScene,
      overlayTitle: 'MOMENTO DECISIVO',
      subtitleLine: 'Cámara lenta controlada para maximizar impacto.',
      voiceoverScript: `[cheer] Qué definición espectacular. Todo encaja al milímetro.`,
      editingTip: 'Baja velocidad a 0.75x y refuerza ambiente -14 LUFS',
      suggestedSpeed: 0.75,
      colorGrade: 'vivid_sport',
    },
    {
      order: 4,
      label: '04 · Cierre & CTA',
      durationSec: Math.max(5, Math.round(perScene * 0.8)),
      overlayTitle: 'RIFFAN STUDIO PRO',
      subtitleLine: 'Guarda el clip y comparte tu versión.',
      voiceoverScript: `Resumen cerrado y listo para publicar en formato ${aspectRatio}.`,
      editingTip: 'Fade-out de audio limpio 0.4s',
      suggestedSpeed: 1,
      colorGrade: 'natural',
    },
  ];

  return {
    projectTitle: topic.slice(0, 48),
    aspectRatio,
    piiRedactedCount: scrubbed.redactedCount,
    agents,
    phases,
    scenes,
  };
}

export function orchestrateSuperpowersSwarm(goalRaw: string) {
  const scrubbed = scrubPiiForAi(goalRaw || 'Optimizar pipeline de vídeo y UI');
  return {
    goal: sanitizeClipText(scrubbed.sanitized, 180),
    piiRedactedCount: scrubbed.redactedCount,
    dag: [
      { step: 1, agent: 'Spec Architect', dependsOn: [], status: 'ready', deliverable: 'Contrato tipado y límites de latencia' },
      { step: 2, agent: 'Security Sentinel', dependsOn: [1], status: 'ready', deliverable: 'Validación SSRF, argv-only y scrub PII' },
      { step: 3, agent: 'Media & 3D Worker', dependsOn: [1], status: 'ready', deliverable: 'Render FFmpeg -14 LUFS y WebGL lazy' },
      { step: 4, agent: 'QA & WCAG Gate', dependsOn: [2, 3], status: 'ready', deliverable: 'Verificación TypeScript + contraste AA' },
    ],
  };
}

export function runCreatorGeneralistCommand(commandRaw: string, promptRaw: string) {
  const cmd = String(commandRaw || '/hook').trim().toLowerCase();
  const scrubbed = scrubPiiForAi(promptRaw || '');
  const clean = sanitizeClipText(scrubbed.sanitized, 220) || 'Contenido Riffan TV';
  const outputs: Record<string, string> = {
    '/hook': `3 Hooks de retención para "${clean}":\n1. "Nadie esperaba este giro en el segundo 4..."\n2. "El detalle táctico que cambia todo en ${clean}."\n3. "Así se ve en 3D y audio maestro -14 LUFS."`,
    '/shorts': `Escaleta Short 9:16 para "${clean}":\n00-04s Hook visual\n04-18s Desarrollo con subtítulos Concat\n18-28s Clímax 0.75x\n28-35s Cierre + CTA`,
    '/seo': `Título SEO: ${clean} | Análisis y Highlights HD\nHashtags: #RiffanTV #Broadcast #Highlights #StudioPro`,
    '/scrub': `Texto saneado (Zero-Trace Duck.ai): ${scrubbed.sanitized}\nElementos PII redactados: ${scrubbed.redactedCount}`,
  };
  return {
    command: cmd,
    piiRedactedCount: scrubbed.redactedCount,
    result: outputs[cmd] || outputs['/hook'],
  };
}

export function generateAdCampaignBrief(input: {
  brand: string;
  product: string;
  platform?: 'reels' | 'tiktok' | 'youtube' | 'tv';
}) {
  const brand = sanitizeClipText(input.brand || 'Riffan Studio', 48);
  const product = sanitizeClipText(input.product || 'Broadcast Suite', 64);
  const platform = input.platform || 'reels';
  return {
    brand,
    product,
    platform,
    aspectRatio: platform === 'youtube' || platform === 'tv' ? '16:9' : '9:16',
    hooks: [
      `${brand}: produce ${product} en menos de 60 segundos.`,
      `De señal en directo a clip maestro -14 LUFS sin fricción.`,
    ],
    storyboard: [
      { beat: '0-3s Hook', visual: 'Transición 3D PBR del logotipo + titular en alto contraste' },
      { beat: '3-12s Prueba', visual: 'Demostración real en tiempo real del flujo de trabajo' },
      { beat: '12-18s Cierre', visual: 'Tarjeta final limpia + CTA directa' },
    ],
  };
}

// --- 12. Block C: Chatterbox Expressive TTS Prosody + Perth Watermark ---
export function computeChatterboxProsodyAndWatermark(input: {
  text: string;
  exaggeration?: number;
  cfgWeight?: number;
}) {
  const scrubbed = scrubPiiForAi(input.text || '');
  const rawText = scrubbed.sanitized.slice(0, 1200);
  const exaggeration = Math.max(0.1, Math.min(1.5, Number(input.exaggeration ?? 0.65)));
  const cfgWeight = Math.max(0.1, Math.min(1.0, Number(input.cfgWeight ?? 0.5)));

  const tagMap: Record<string, { pitch: number; rate: number; energy: number }> = {
    laugh: { pitch: 1.18, rate: 1.08, energy: 0.92 },
    sigh: { pitch: 0.86, rate: 0.84, energy: 0.45 },
    gasp: { pitch: 1.24, rate: 1.12, energy: 0.95 },
    whisper: { pitch: 0.92, rate: 0.88, energy: 0.32 },
    cheer: { pitch: 1.22, rate: 1.14, energy: 1.0 },
  };

  const detectedTags: string[] = [];
  const segments: Array<{ text: string; tag: string | null; pitch: number; rate: number; energy: number }> = [];
  const tokenRegex = /\[(laugh|sigh|gasp|whisper|cheer)\]/gi;
  let lastIndex = 0;
  let activeTag: string | null = null;
  let match: RegExpExecArray | null = null;

  while ((match = tokenRegex.exec(rawText)) !== null) {
    const chunk = rawText.slice(lastIndex, match.index).trim();
    if (chunk) {
      const mod = activeTag ? tagMap[activeTag] : { pitch: 1, rate: 1, energy: 0.72 };
      segments.push({
        text: chunk,
        tag: activeTag,
        pitch: Number((1 + (mod.pitch - 1) * exaggeration).toFixed(2)),
        rate: Number((1 + (mod.rate - 1) * cfgWeight).toFixed(2)),
        energy: mod.energy,
      });
    }
    activeTag = match[1].toLowerCase();
    detectedTags.push(`[${activeTag}]`);
    lastIndex = match.index + match[0].length;
  }

  const tail = rawText.slice(lastIndex).trim();
  if (tail) {
    const mod = activeTag ? tagMap[activeTag] : { pitch: 1, rate: 1, energy: 0.72 };
    segments.push({
      text: tail,
      tag: activeTag,
      pitch: Number((1 + (mod.pitch - 1) * exaggeration).toFixed(2)),
      rate: Number((1 + (mod.rate - 1) * cfgWeight).toFixed(2)),
      energy: mod.energy,
    });
  }

  const digest = crypto
    .createHash('sha256')
    .update(`perth-v1:${rawText}:${exaggeration}:${cfgWeight}`)
    .digest('hex')
    .slice(0, 16)
    .toUpperCase();

  return {
    cleanScript: rawText.replace(tokenRegex, '').replace(/\s+/g, ' ').trim(),
    detectedTags,
    exaggeration,
    cfgWeight,
    perthWatermarkId: `PERTH-WM-${digest}`,
    segments,
    piiRedactedCount: scrubbed.redactedCount,
  };
}

// --- 13. Block E: GameAnything 60 FPS Spec Generator ---
export interface GameAnythingSpec {
  title: string;
  genre: 'shooter' | 'dodge' | 'collector';
  playerLabel: string;
  enemyLabel: string;
  collectibleLabel: string;
  bossName: string;
  colors: { bg: string; player: string; enemy: string; collectible: string; accent: string };
  physics: { playerSpeed: number; hazardSpeed: number; gravity: number };
}

export function generateGameAnythingSpec(promptRaw: string): GameAnythingSpec {
  const clean = sanitizeClipText(promptRaw || 'Nave espacial contra asteroides', 120);
  const low = clean.toLowerCase();

  const isSoccer = /futbol|fútbol|balon|balón|gol|estadio|portero/.test(low);
  const isDodge = /esquiv|dodge|lava|lluvia|obstac|runner|coche|f1/.test(low);
  const isCollector = /recog|moneda|estrella|fruta|gema|tesoro|collect/.test(low);

  const genre: GameAnythingSpec['genre'] = isDodge ? 'dodge' : isCollector ? 'collector' : 'shooter';

  if (isSoccer) {
    return {
      title: clean.slice(0, 34) || 'Estadio Blitz 60 FPS',
      genre: 'collector',
      playerLabel: 'Delantero',
      enemyLabel: 'Defensa',
      collectibleLabel: 'Balón Oro',
      bossName: 'Portero Titán',
      colors: { bg: '#07140E', player: '#34D399', enemy: '#F43F5E', collectible: '#FACC15', accent: '#10B981' },
      physics: { playerSpeed: 370, hazardSpeed: 215, gravity: 0 },
    };
  }

  return {
    title: clean.slice(0, 34) || 'Neon Nova 60 FPS',
    genre,
    playerLabel: genre === 'dodge' ? 'Piloto' : 'Nave',
    enemyLabel: genre === 'dodge' ? 'Barrera' : 'Dron',
    collectibleLabel: 'Cristal',
    bossName: 'Núcleo Omega',
    colors: {
      bg: '#080A12',
      player: '#38BDF8',
      enemy: '#FB7185',
      collectible: '#FACC15',
      accent: '#3B82F6',
    },
    physics: {
      playerSpeed: 360,
      hazardSpeed: genre === 'dodge' ? 245 : 195,
      gravity: genre === 'dodge' ? 120 : 0,
    },
  };
}

// --- 14. Block F: SSRF-Guarded yt-dlp Inspector, MDM 5x Planner & Scrapling Markdown ---
export async function inspectYtDlpMediaUrl(rawUrl: string) {
  const safeUrl = await assertSafeProxyUrl(rawUrl);
  const host = safeUrl.hostname.toLowerCase();
  const isKnownPlatform = /youtube\.com|youtu\.be|vimeo\.com|twitch\.tv|dailymotion\.com|streamable\.com/.test(host);

  let contentType = '';
  let contentLength = 0;
  let acceptRanges = false;
  let status = 0;

  try {
    const { response } = await safeFetchFollowingRedirects(safeUrl.toString(), {
      method: 'HEAD',
      signal: AbortSignal.timeout(5000),
    });
    status = response.status;
    contentType = response.headers.get('content-type') || '';
    contentLength = Number(response.headers.get('content-length') || 0);
    acceptRanges = (response.headers.get('accept-ranges') || '').toLowerCase().includes('bytes');
  } catch {
    // Some hosts reject HEAD; fall back safely to URL metadata
  }

  const isDirectMedia =
    /\.(?:mp4|webm|m3u8|mp3|wav|mov)(?:[?#]|$)/i.test(safeUrl.pathname) ||
    /^(?:video|audio)\//i.test(contentType) ||
    /mpegurl/i.test(contentType);

  return {
    url: safeUrl.toString(),
    host,
    status,
    contentType: contentType || (isDirectMedia ? 'video/mp4' : 'text/html'),
    contentLengthBytes: Number.isFinite(contentLength) ? contentLength : 0,
    acceptRanges,
    isDirectMedia,
    isKnownPlatform,
    recommendedPipeline: isDirectMedia
      ? acceptRanges
        ? 'mdm_5x_parallel_range'
        : 'direct_studio_import'
      : 'yt_dlp_metadata_or_scrapling',
  };
}

export async function planMdmSegmentedDownload(rawUrl: string, requestedSegments = 5) {
  const inspected = await inspectYtDlpMediaUrl(rawUrl);
  const segments = Math.max(1, Math.min(8, Math.round(Number(requestedSegments) || 5)));
  const totalBytes = inspected.contentLengthBytes > 0 ? inspected.contentLengthBytes : 10 * 1024 * 1024;
  const chunkSize = Math.ceil(totalBytes / segments);
  const plan = Array.from({ length: segments }, (_, i) => {
    const start = i * chunkSize;
    const end = Math.min(totalBytes - 1, (i + 1) * chunkSize - 1);
    return {
      segment: i + 1,
      rangeHeader: `bytes=${start}-${end}`,
      bytes: Math.max(0, end - start + 1),
    };
  });
  return {
    ...inspected,
    segments,
    supportsParallelRanges: inspected.acceptRanges,
    plan,
  };
}

export async function extractScraplingMarkdown(rawUrl: string) {
  const safeUrl = await assertSafeProxyUrl(rawUrl);
  const { response, finalUrl } = await safeFetchFollowingRedirects(safeUrl.toString(), {
    method: 'GET',
    headers: { 'User-Agent': 'RiffanStudioBot/1.0 (+https://tvriffan.ai.studio)' },
    signal: AbortSignal.timeout(7000),
  });

  if (!response.ok) {
    throw new Error(`El origen respondió HTTP ${response.status}.`);
  }
  const rawHtml = (await response.text()).slice(0, 260_000);
  const titleMatch = /<title[^>]*>([^<]{1,180})<\/title>/i.exec(rawHtml);
  const title = (titleMatch?.[1] || safeUrl.hostname).replace(/\s+/g, ' ').trim();

  const cleaned = rawHtml
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, ' ')
    .replace(/<h([1-3])[^>]*>([\s\S]*?)<\/h\1>/gi, '\n\n## $2\n\n')
    .replace(/<(?:p|li|br|div|tr)[^>]*>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  const scrubbed = scrubPiiForAi(cleaned.slice(0, 8000));
  return {
    url: finalUrl,
    title,
    wordCount: scrubbed.sanitized.split(/\s+/).filter(Boolean).length,
    piiRedactedCount: scrubbed.redactedCount,
    markdown: `# ${title}\n\n${scrubbed.sanitized}`,
  };
}

