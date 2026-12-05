import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Check,
  Code2,
  Copy,
  Cpu,
  FileCode2,
  GitBranch,
  Layers,
  Loader2,
  Palette,
  Plus,
  Search,
  ShieldCheck,
  Sparkles,
  Wand2,
} from 'lucide-react';

interface UnslopIssue {
  severity: 'high' | 'medium' | 'low';
  rule: string;
  message: string;
  fixHint: string;
}

interface UnslopAuditResponse {
  score: number;
  grade: 'A' | 'B' | 'C' | 'D';
  issues: UnslopIssue[];
  cleanedCode: string;
}

interface WcagAuditResponse {
  fgHex: string;
  bgHex: string;
  contrastRatio: number;
  passesAA: boolean;
  passesAALarge: boolean;
  passesAAA: boolean;
  concentricRadius: {
    outerRadiusPx: number;
    paddingPx: number;
    innerRadiusPx: number;
    formula: string;
  };
  hardcodedHexes: string[];
  context7Grounding: Array<{
    pkg: string;
    matchedSymbols: string[];
    deprecatedWarnings: string[];
  }>;
}

function svgToDataUrl(svg: string): string {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

async function postJson<T>(url: string, body: Record<string, unknown>, signal?: AbortSignal): Promise<T> {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal,
  });
  const data = (await res.json()) as T & { ok?: boolean; error?: string };
  if (!res.ok) {
    throw new Error(data.error || `Error HTTP ${res.status}`);
  }
  return data;
}

// ============================================================================
// 1. REACT LAB WORKSPACE: UNSLOP + WCAG 2.1 + CONCENTRIC RADIUS + CONTEXT7
// ============================================================================
export interface UnslopWcagContext7PanelProps {
  activeFile: string;
  code: string;
  onApplyCleanedCode?: (cleaned: string) => void;
}

export const UnslopWcagContext7Panel: React.FC<UnslopWcagContext7PanelProps> = ({
  activeFile,
  code,
  onApplyCleanedCode,
}) => {
  const [busy, setBusy] = useState(false);
  const [unslop, setUnslop] = useState<UnslopAuditResponse | null>(null);
  const [wcag, setWcag] = useState<WcagAuditResponse | null>(null);
  const [fgHex, setFgHex] = useState('#F4F4F5');
  const [bgHex, setBgHex] = useState('#0D0E14');
  const [outerRadiusPx, setOuterRadiusPx] = useState(16);
  const [paddingPx, setPaddingPx] = useState(6);
  const [error, setError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const runAudit = useCallback(async () => {
    abortRef.current?.abort();
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    setBusy(true);
    setError(null);
    try {
      const [uRes, wRes] = await Promise.all([
        postJson<UnslopAuditResponse>('/api/studio/unslop/audit', { code }, ctrl.signal),
        postJson<WcagAuditResponse>(
          '/api/studio/wcag-guard/audit',
          { fgHex, bgHex, outerRadiusPx, paddingPx, code },
          ctrl.signal
        ),
      ]);
      if (!ctrl.signal.aborted) {
        setUnslop(uRes);
        setWcag(wRes);
      }
    } catch (err) {
      if (!ctrl.signal.aborted) {
        setError((err as Error)?.message || 'No se pudo completar la auditoría.');
      }
    } finally {
      if (!ctrl.signal.aborted) setBusy(false);
    }
  }, [code, fgHex, bgHex, outerRadiusPx, paddingPx]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void runAudit();
    }, 350);
    return () => {
      window.clearTimeout(timer);
      abortRef.current?.abort();
    };
  }, [runAudit]);

  return (
    <div className="mt-4 pt-4 border-t border-white/[0.08] space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <ShieldCheck className="w-4 h-4 text-cyan-400" />
          <span className="text-xs font-bold text-white">
            Unslop · WCAG 2.1 · Context7 ({activeFile})
          </span>
        </div>
        <div className="flex items-center gap-2">
          {unslop && (
            <span className="font-mono text-xs tabular-nums text-zinc-200">
              Score <strong>{unslop.score}/100</strong> ({unslop.grade})
            </span>
          )}
          <button
            type="button"
            disabled={busy}
            onClick={() => void runAudit()}
            className="h-7 px-2.5 rounded-md bg-white/[0.06] hover:bg-white/[0.12] text-[11px] font-medium text-zinc-200 inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
          >
            {busy ? <Loader2 className="w-3 h-3 animate-spin" /> : <Sparkles className="w-3 h-3 text-cyan-300" />}
            <span>Auditar</span>
          </button>
          {unslop && onApplyCleanedCode && unslop.cleanedCode !== code && (
            <button
              type="button"
              onClick={() => onApplyCleanedCode(unslop.cleanedCode)}
              className="h-7 px-2.5 rounded-md bg-cyan-500 hover:bg-cyan-400 text-zinc-950 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
            >
              <Wand2 className="w-3 h-3" />
              <span>Auto-Limpiar Slop</span>
            </button>
          )}
        </div>
      </div>

      {error && <p className="text-xs text-rose-300">{error}</p>}

      <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5 text-xs">
        {/* Unslop findings */}
        <div className="p-3 rounded-lg bg-[#0C0E16] border border-white/[0.07] space-y-1.5">
          <p className="text-[10px] font-mono uppercase tracking-wider text-zinc-400">
            Anti-Slop Audit ({unslop?.issues.length ?? 0})
          </p>
          {unslop && unslop.issues.length === 0 ? (
            <p className="text-[11px] text-emerald-300">
              Sin patrones AI-slop detectados en el archivo activo.
            </p>
          ) : (
            <ul className="space-y-1.5">
              {(unslop?.issues || []).slice(0, 4).map((iss, i) => (
                <li key={`${iss.rule}-${i}`} className="text-[11px] text-zinc-300 leading-snug">
                  <span className="font-mono text-amber-300">[{iss.severity.toUpperCase()}]</span>{' '}
                  <strong>{iss.rule}:</strong> {iss.message}
                </li>
              ))}
            </ul>
          )}
        </div>

        {/* WCAG + Concentric Radius */}
        <div className="p-3 rounded-lg bg-[#0C0E16] border border-white/[0.07] space-y-2">
          <p className="text-[10px] font-mono uppercase tracking-wider text-zinc-400">
            WCAG 2.1 & Radio Concéntrico
          </p>
          <div className="grid grid-cols-2 gap-1.5 font-mono text-[10px]">
            <label className="flex items-center gap-1 text-zinc-400">
              <span>FG</span>
              <input
                type="color"
                value={fgHex}
                onChange={(e) => setFgHex(e.target.value)}
                className="w-5 h-5 rounded bg-transparent border border-white/10 cursor-pointer"
              />
              <span className="text-zinc-200">{fgHex}</span>
            </label>
            <label className="flex items-center gap-1 text-zinc-400">
              <span>BG</span>
              <input
                type="color"
                value={bgHex}
                onChange={(e) => setBgHex(e.target.value)}
                className="w-5 h-5 rounded bg-transparent border border-white/10 cursor-pointer"
              />
              <span className="text-zinc-200">{bgHex}</span>
            </label>
            <label className="flex items-center justify-between gap-1 text-zinc-400">
              <span>r_out</span>
              <input
                type="number"
                min={0}
                max={48}
                value={outerRadiusPx}
                onChange={(e) => setOuterRadiusPx(Number(e.target.value))}
                className="w-12 px-1 py-0.5 rounded bg-black/50 border border-white/10 text-zinc-100"
              />
            </label>
            <label className="flex items-center justify-between gap-1 text-zinc-400">
              <span>pad</span>
              <input
                type="number"
                min={0}
                max={32}
                value={paddingPx}
                onChange={(e) => setPaddingPx(Number(e.target.value))}
                className="w-12 px-1 py-0.5 rounded bg-black/50 border border-white/10 text-zinc-100"
              />
            </label>
          </div>
          {wcag && (
            <div className="text-[11px] font-mono tabular-nums space-y-0.5 text-zinc-200">
              <div>
                Ratio <strong>{wcag.contrastRatio}:1</strong> ·{' '}
                <span className={wcag.passesAA ? 'text-emerald-300' : 'text-rose-300'}>
                  {wcag.passesAAA ? 'AAA OK' : wcag.passesAA ? 'AA OK' : 'FAIL AA'}
                </span>
              </div>
              <div className="text-[10px] text-cyan-300">{wcag.concentricRadius.formula}</div>
            </div>
          )}
        </div>

        {/* Context7 Symbol Grounding */}
        <div className="p-3 rounded-lg bg-[#0C0E16] border border-white/[0.07] space-y-1.5">
          <p className="text-[10px] font-mono uppercase tracking-wider text-zinc-400">
            Context7 Symbol Grounding
          </p>
          {wcag && wcag.context7Grounding.length > 0 ? (
            <div className="space-y-1.5">
              {wcag.context7Grounding.map((pkg) => (
                <div key={pkg.pkg} className="text-[11px]">
                  <span className="font-mono text-cyan-300">{pkg.pkg}</span>:{' '}
                  <span className="text-zinc-300">
                    {pkg.matchedSymbols.join(', ') || 'Importado'}
                  </span>
                  {pkg.deprecatedWarnings.map((w, i) => (
                    <p key={i} className="text-[10px] text-amber-300 mt-0.5">
                      {w}
                    </p>
                  ))}
                </div>
              ))}
            </div>
          ) : (
            <p className="text-[11px] text-zinc-400">
              Usa símbolos de React 19, Three.js, Zustand o HLS.js en el editor para verificación viva.
            </p>
          )}
        </div>
      </div>
    </div>
  );
};

// ============================================================================
// 2. ARCHITECTURE LAB WORKBENCH: EXCALIDRAW, JSON CRACK, D2, LIKEC4, NAPKIN, SPEC KIT
// ============================================================================
interface SketchNodeItem {
  id: string;
  label: string;
  shape: 'rect' | 'diamond' | 'ellipse';
  x: number;
  y: number;
}

type ArchToolTab = 'excalidraw' | 'jsoncrack' | 'd2' | 'likec4' | 'napkin' | 'speckit';

export const ArchitectureWorkbenchTabs: React.FC = () => {
  const [tab, setTab] = useState<ArchToolTab>('excalidraw');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const copyText = (id: string, text: string) => {
    void navigator.clipboard?.writeText(text).then(() => {
      setCopiedId(id);
      window.setTimeout(() => setCopiedId((cur) => (cur === id ? null : cur)), 1800);
    });
  };

  // --- Excalidraw Drag & Drop State ---
  const [nodes, setNodes] = useState<SketchNodeItem[]>([
    { id: 'client', label: 'Riffan SPA', shape: 'rect', x: 36, y: 80 },
    { id: 'gateway', label: 'Express API', shape: 'diamond', x: 245, y: 80 },
    { id: 'ffmpeg', label: 'FFmpeg Queue', shape: 'ellipse', x: 455, y: 80 },
  ]);
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const dragOffsetRef = useRef({ dx: 0, dy: 0 });
  const canvasBoxRef = useRef<HTMLDivElement | null>(null);
  const [sketchCompiled, setSketchCompiled] = useState<{ d2Script: string; reactBlueprint: string } | null>(null);
  const [sketchBusy, setSketchBusy] = useState(false);

  const compileSketch = async () => {
    setSketchBusy(true);
    try {
      const edges = nodes.slice(0, -1).map((n, i) => ({
        from: n.id,
        to: nodes[i + 1].id,
        label: i === 0 ? 'REST/SSE' : 'spawn argv',
      }));
      const res = await postJson<{ d2Script: string; reactBlueprint: string }>(
        '/api/studio/excalidraw/compile',
        { nodes, edges }
      );
      setSketchCompiled(res);
    } finally {
      setSketchBusy(false);
    }
  };

  // --- JSON Crack State ---
  const [jsonInput, setJsonInput] = useState(
    `{\n  "platform": "Riffan TV",\n  "watchdog": { "mode": "rune-quiet", "audioRmsThreshold": 0.004 },\n  "studio": { "targetLufs": -14, "privacy": "owner-with-local-preview" },\n  "webgl": { "lazyChunk": "vendor-3d", "fallback": "2D" }\n}`
  );
  const [jsonSearch, setJsonSearch] = useState('watchdog');
  const [jsonGraph, setJsonGraph] = useState<{ format: string; nodeCount: number; matchCount: number; svg: string } | null>(null);

  useEffect(() => {
    if (tab !== 'jsoncrack') return;
    const ctrl = new AbortController();
    const t = window.setTimeout(() => {
      void postJson<{ format: string; nodeCount: number; matchCount: number; svg: string }>(
        '/api/studio/jsoncrack/graph',
        { raw: jsonInput, searchQuery: jsonSearch },
        ctrl.signal
      )
        .then(setJsonGraph)
        .catch(() => {});
    }, 220);
    return () => {
      window.clearTimeout(t);
      ctrl.abort();
    };
  }, [tab, jsonInput, jsonSearch]);

  // --- D2 Diagram State ---
  const [d2Script, setD2Script] = useState(
    `viewer: Cliente Web/TV\nwatchdog: Rune Watchdog\napi: Express + Duck.ai\nffmpeg: FFmpeg -14 LUFS\nviewer -> watchdog: HLS Monitor\nviewer -> api: Prompts limpios\napi -> ffmpeg: Render argv`
  );
  const [d2Result, setD2Result] = useState<{ svg: string; nodeCount: number; edgeCount: number } | null>(null);

  useEffect(() => {
    if (tab !== 'd2') return;
    const ctrl = new AbortController();
    const t = window.setTimeout(() => {
      void postJson<{ svg: string; nodeCount: number; edgeCount: number }>(
        '/api/studio/d2/compile',
        { script: d2Script },
        ctrl.signal
      )
        .then(setD2Result)
        .catch(() => {});
    }, 220);
    return () => {
      window.clearTimeout(t);
      ctrl.abort();
    };
  }, [tab, d2Script]);

  // --- LikeC4 State ---
  const [c4Level, setC4Level] = useState<'C1' | 'C2' | 'C3' | 'C4'>('C2');
  const [c4Focus, setC4Focus] = useState('Riffan TV');
  const [c4Result, setC4Result] = useState<{ title: string; dsl: string; svg: string } | null>(null);

  useEffect(() => {
    if (tab !== 'likec4') return;
    const ctrl = new AbortController();
    void postJson<{ title: string; dsl: string; svg: string }>(
      '/api/studio/likec4/model',
      { level: c4Level, focus: c4Focus },
      ctrl.signal
    )
      .then(setC4Result)
      .catch(() => {});
    return () => ctrl.abort();
  }, [tab, c4Level, c4Focus]);

  // --- Napkin AI State ---
  const [napkinText, setNapkinText] = useState(
    'Capturar directo -> Limpiar PII -> Masterizar -14 LUFS -> Quemar subtítulos -> Exportar MP4'
  );
  const [napkinLayout, setNapkinLayout] = useState<'timeline' | 'funnel' | 'mindmap' | 'venn' | 'matrix' | 'flowchart'>('timeline');
  const [napkinSvg, setNapkinSvg] = useState<string>('');

  useEffect(() => {
    if (tab !== 'napkin') return;
    const ctrl = new AbortController();
    const t = window.setTimeout(() => {
      void postJson<{ svg: string }>(
        '/api/studio/napkin/diagram',
        { text: napkinText, layout: napkinLayout },
        ctrl.signal
      )
        .then((res) => setNapkinSvg(res.svg))
        .catch(() => {});
    }, 220);
    return () => {
      window.clearTimeout(t);
      ctrl.abort();
    };
  }, [tab, napkinText, napkinLayout]);

  // --- Spec Kit State ---
  const [specIdea, setSpecIdea] = useState('Estadio táctico 3D WebGL con fallback 2D automático');
  const [specResult, setSpecResult] = useState<{ specMd: string; planMd: string; tasksMd: string } | null>(null);
  const [specBusy, setSpecBusy] = useState(false);

  const generateSpecKit = useCallback(async () => {
    setSpecBusy(true);
    try {
      const res = await postJson<{ specMd: string; planMd: string; tasksMd: string }>(
        '/api/studio/spec-kit/generate',
        { idea: specIdea }
      );
      setSpecResult(res);
    } finally {
      setSpecBusy(false);
    }
  }, [specIdea]);

  useEffect(() => {
    if (tab === 'speckit' && !specResult) {
      void generateSpecKit();
    }
  }, [tab, specResult, generateSpecKit]);

  return (
    <section className="rl-card rounded-2xl p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.08] pb-3">
        <div>
          <h2 className="text-sm font-bold text-white">
            Suite de Arquitectura Visual & Diagramas
          </h2>
          <p className="text-xs text-slate-400">
            Excalidraw · JSON Crack · D2 Diagram · LikeC4 (C1–C4) · Napkin AI (6 layouts) · Spec Kit
          </p>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {(
            [
              ['excalidraw', 'Excalidraw'],
              ['jsoncrack', 'JSON Crack'],
              ['d2', 'D2 Diagram'],
              ['likec4', 'LikeC4'],
              ['napkin', 'Napkin AI'],
              ['speckit', 'Spec Kit'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              className={`h-8 px-3 rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
                tab === id
                  ? 'bg-cyan-500 text-zinc-950'
                  : 'bg-white/[0.05] hover:bg-white/[0.1] text-zinc-300'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* EXCALIDRAW */}
      {tab === 'excalidraw' && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              {(['rect', 'diamond', 'ellipse'] as const).map((shape) => (
                <button
                  key={shape}
                  type="button"
                  onClick={() =>
                    setNodes((prev) => [
                      ...prev.slice(0, 11),
                      {
                        id: `mod_${prev.length + 1}`,
                        label: shape === 'diamond' ? 'Gateway' : shape === 'ellipse' ? 'Store' : `Servicio ${prev.length + 1}`,
                        shape,
                        x: 40 + (prev.length % 4) * 140,
                        y: 45 + Math.floor(prev.length / 4) * 90,
                      },
                    ])
                  }
                  className="h-8 px-2.5 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] text-xs text-zinc-200 inline-flex items-center gap-1 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>{shape === 'rect' ? 'Módulo' : shape === 'diamond' ? 'Decisión' : 'Datos'}</span>
                </button>
              ))}
            </div>
            <button
              type="button"
              disabled={sketchBusy}
              onClick={() => void compileSketch()}
              className="h-8 px-3.5 rounded-lg bg-violet-600 hover:bg-violet-500 text-xs font-semibold text-white inline-flex items-center gap-1.5 cursor-pointer"
            >
              {sketchBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Code2 className="w-3.5 h-3.5" />}
              <span>Compilar a D2 + React</span>
            </button>
          </div>

          <div
            ref={canvasBoxRef}
            onPointerMove={(e) => {
              if (!draggingId || !canvasBoxRef.current) return;
              const rect = canvasBoxRef.current.getBoundingClientRect();
              const nx = Math.max(8, Math.min(rect.width - 138, e.clientX - rect.left - dragOffsetRef.current.dx));
              const ny = Math.max(8, Math.min(rect.height - 54, e.clientY - rect.top - dragOffsetRef.current.dy));
              setNodes((prev) => prev.map((n) => (n.id === draggingId ? { ...n, x: Math.round(nx), y: Math.round(ny) } : n)));
            }}
            onPointerUp={() => setDraggingId(null)}
            onPointerLeave={() => setDraggingId(null)}
            className="relative h-[260px] rounded-xl bg-[#090A0F] border border-white/[0.08] overflow-hidden select-none touch-none"
          >
            <svg className="pointer-events-none absolute inset-0 w-full h-full">
              {nodes.slice(0, -1).map((n, i) => {
                const next = nodes[i + 1];
                return (
                  <line
                    key={`${n.id}-${next.id}`}
                    x1={n.x + 65}
                    y1={n.y + 22}
                    x2={next.x + 65}
                    y2={next.y + 22}
                    stroke="#38BDF8"
                    strokeOpacity={0.55}
                    strokeWidth={2}
                    strokeDasharray="5 4"
                  />
                );
              })}
            </svg>
            {nodes.map((node) => (
              <div
                key={node.id}
                onPointerDown={(e) => {
                  const box = e.currentTarget.getBoundingClientRect();
                  dragOffsetRef.current = { dx: e.clientX - box.left, dy: e.clientY - box.top };
                  setDraggingId(node.id);
                }}
                style={{ left: node.x, top: node.y }}
                className={`absolute w-[130px] h-[44px] px-2 flex items-center justify-center text-xs font-semibold text-white cursor-grab active:cursor-grabbing border ${
                  node.shape === 'ellipse'
                    ? 'rounded-full bg-emerald-950/80 border-emerald-400/60'
                    : node.shape === 'diamond'
                      ? 'rounded-md bg-violet-950/80 border-violet-400/60'
                      : 'rounded-lg bg-[#141826] border-cyan-400/50'
                }`}
              >
                <span className="truncate">{node.label}</span>
              </div>
            ))}
            <span className="pointer-events-none absolute bottom-2 right-3 text-[10px] font-mono text-zinc-500">
              Arrastra nodos con ratón o dedo
            </span>
          </div>

          {sketchCompiled && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <pre className="p-3 rounded-lg bg-[#090A0F] border border-white/[0.08] text-[11px] font-mono text-cyan-200 overflow-x-auto">
                {sketchCompiled.d2Script}
              </pre>
              <pre className="p-3 rounded-lg bg-[#090A0F] border border-white/[0.08] text-[11px] font-mono text-emerald-200 overflow-x-auto">
                {sketchCompiled.reactBlueprint}
              </pre>
            </div>
          )}
        </div>
      )}

      {/* JSON CRACK */}
      {tab === 'jsoncrack' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="space-y-2">
            <div className="flex items-center gap-2">
              <div className="relative flex-1">
                <Search className="w-3.5 h-3.5 text-zinc-500 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={jsonSearch}
                  onChange={(e) => setJsonSearch(e.target.value)}
                  placeholder="Resaltar nodos en amarillo #FACC15..."
                  className="w-full h-8 pl-8 pr-3 rounded-lg bg-[#090A0F] border border-white/[0.1] text-xs text-white outline-none focus:border-amber-400/70"
                />
              </div>
              {jsonGraph && (
                <span className="text-[11px] font-mono tabular-nums text-amber-300">
                  {jsonGraph.format.toUpperCase()} · {jsonGraph.matchCount}/{jsonGraph.nodeCount}
                </span>
              )}
            </div>
            <textarea
              value={jsonInput}
              onChange={(e) => setJsonInput(e.target.value)}
              rows={10}
              spellCheck={false}
              aria-label="Entrada JSON, YAML o .env"
              className="w-full p-3 rounded-lg bg-[#090A0F] border border-white/[0.08] font-mono text-xs text-zinc-200 outline-none focus:border-cyan-400/60"
            />
          </div>
          <div className="rounded-xl bg-[#090A0F] border border-white/[0.08] p-2 overflow-auto max-h-[340px]">
            {jsonGraph?.svg ? (
              <img
                src={svgToDataUrl(jsonGraph.svg)}
                alt="Grafo interactivo JSON Crack"
                className="w-full h-auto"
              />
            ) : (
              <p className="text-xs text-zinc-500 p-4">Generando grafo...</p>
            )}
          </div>
        </div>
      )}

      {/* D2 DIAGRAM */}
      {tab === 'd2' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs text-zinc-400">
              <span className="font-mono">DSL D2 (nodo -&gt; destino: etiqueta)</span>
              {d2Result && (
                <span className="font-mono tabular-nums text-cyan-300">
                  {d2Result.nodeCount} nodos · {d2Result.edgeCount} aristas
                </span>
              )}
            </div>
            <textarea
              value={d2Script}
              onChange={(e) => setD2Script(e.target.value)}
              rows={9}
              spellCheck={false}
              aria-label="Código DSL D2"
              className="w-full p-3 rounded-lg bg-[#090A0F] border border-white/[0.08] font-mono text-xs text-zinc-200 outline-none focus:border-cyan-400/60"
            />
          </div>
          <div className="rounded-xl bg-[#090A0F] border border-white/[0.08] p-2 overflow-auto">
            {d2Result?.svg && (
              <img src={svgToDataUrl(d2Result.svg)} alt="Diagrama D2 compilado" className="w-full h-auto" />
            )}
          </div>
        </div>
      )}

      {/* LIKEC4 */}
      {tab === 'likec4' && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              {(['C1', 'C2', 'C3', 'C4'] as const).map((lvl) => (
                <button
                  key={lvl}
                  type="button"
                  onClick={() => setC4Level(lvl)}
                  className={`h-8 px-3 rounded-lg font-mono text-xs font-bold cursor-pointer ${
                    c4Level === lvl ? 'bg-violet-600 text-white' : 'bg-white/[0.06] text-zinc-300 hover:text-white'
                  }`}
                >
                  {lvl}
                </button>
              ))}
            </div>
            <input
              type="text"
              value={c4Focus}
              onChange={(e) => setC4Focus(e.target.value)}
              aria-label="Sistema foco LikeC4"
              className="h-8 px-3 rounded-lg bg-[#090A0F] border border-white/[0.1] text-xs text-white outline-none"
            />
          </div>
          {c4Result && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
              <div className="rounded-xl bg-[#090A0F] border border-white/[0.08] p-2">
                <p className="px-2 pb-1 text-[11px] font-mono text-cyan-300">{c4Result.title}</p>
                <img src={svgToDataUrl(c4Result.svg)} alt={c4Result.title} className="w-full h-auto" />
              </div>
              <pre className="p-3 rounded-xl bg-[#090A0F] border border-white/[0.08] font-mono text-xs text-zinc-300 overflow-x-auto">
                {c4Result.dsl}
              </pre>
            </div>
          )}
        </div>
      )}

      {/* NAPKIN AI */}
      {tab === 'napkin' && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-1.5">
            {(['timeline', 'funnel', 'mindmap', 'venn', 'matrix', 'flowchart'] as const).map((layout) => (
              <button
                key={layout}
                type="button"
                onClick={() => setNapkinLayout(layout)}
                className={`h-7 px-2.5 rounded-md font-mono text-[11px] uppercase cursor-pointer ${
                  napkinLayout === layout
                    ? 'bg-cyan-500 text-zinc-950 font-bold'
                    : 'bg-white/[0.06] text-zinc-300 hover:text-white'
                }`}
              >
                {layout}
              </button>
            ))}
          </div>
          <input
            type="text"
            value={napkinText}
            onChange={(e) => setNapkinText(e.target.value)}
            aria-label="Pasos para diagrama Napkin AI"
            className="w-full h-9 px-3 rounded-lg bg-[#090A0F] border border-white/[0.1] text-xs text-white outline-none focus:border-cyan-400/60"
          />
          {napkinSvg && (
            <div className="rounded-xl bg-[#090A0F] border border-white/[0.08] p-2">
              <img src={svgToDataUrl(napkinSvg)} alt={`Diagrama ${napkinLayout}`} className="w-full h-auto" />
            </div>
          )}
        </div>
      )}

      {/* SPEC KIT */}
      {tab === 'speckit' && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="text"
              value={specIdea}
              onChange={(e) => setSpecIdea(e.target.value)}
              placeholder="Idea o funcionalidad a especificar..."
              className="flex-1 min-w-[220px] h-9 px-3 rounded-lg bg-[#090A0F] border border-white/[0.1] text-xs text-white outline-none"
            />
            <button
              type="button"
              disabled={specBusy}
              onClick={() => void generateSpecKit()}
              className="h-9 px-3.5 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-zinc-950 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              {specBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <FileCode2 className="w-3.5 h-3.5" />}
              <span>Generar spec / plan / tasks</span>
            </button>
          </div>
          {specResult && (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              {(
                [
                  ['spec', 'spec.md', specResult.specMd],
                  ['plan', 'plan.md', specResult.planMd],
                  ['tasks', 'tasks.md', specResult.tasksMd],
                ] as const
              ).map(([id, file, content]) => (
                <div key={id} className="rounded-xl bg-[#090A0F] border border-white/[0.08] p-3 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-xs font-bold text-cyan-300">{file}</span>
                    <button
                      type="button"
                      onClick={() => copyText(id, content)}
                      className="h-6 px-2 rounded bg-white/[0.06] hover:bg-white/[0.12] text-[10px] text-zinc-200 inline-flex items-center gap-1 cursor-pointer"
                    >
                      {copiedId === id ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                      <span>{copiedId === id ? 'Copiado' : 'Copiar'}</span>
                    </button>
                  </div>
                  <pre className="text-[11px] font-mono text-zinc-300 whitespace-pre-wrap leading-relaxed">
                    {content}
                  </pre>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </section>
  );
};

// ============================================================================
// 3. DESIGN SYSTEM SHOWCASE: UI TOOLS + STITCH SKILLS + WCAG CONCENTRIC GUARD
// ============================================================================
export const DesignSystemToolsBench: React.FC = () => {
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // UI Tools state
  const [accentHex, setAccentHex] = useState('#3B82F6');
  const [pattern, setPattern] = useState<'dots' | 'grid' | 'isometric'>('dots');
  const [uiTokens, setUiTokens] = useState<{
    opticalShadowCss: string;
    meshGradientCss: string;
    svgPattern: string;
  } | null>(null);

  // Stitch Skills state
  const [compName, setCompName] = useState('BroadcastTelemetryCard');
  const [compLayout, setCompLayout] = useState<'card' | 'kpi-strip' | 'split-panel'>('kpi-strip');
  const [compPrompt, setCompPrompt] = useState('Panel de telemetría -14 LUFS y FPS');
  const [stitchRes, setStitchRes] = useState<{ componentName: string; tsx: string; checklist: string[] } | null>(null);

  // WCAG & Concentric Radius state
  const [fgHex, setFgHex] = useState('#F4F4F5');
  const [bgHex, setBgHex] = useState('#090A0F');
  const [outerRadiusPx, setOuterRadiusPx] = useState(20);
  const [paddingPx, setPaddingPx] = useState(8);
  const [wcagRes, setWcagRes] = useState<WcagAuditResponse | null>(null);

  const copySnippet = (id: string, value: string) => {
    void navigator.clipboard?.writeText(value).then(() => {
      setCopiedId(id);
      window.setTimeout(() => setCopiedId((cur) => (cur === id ? null : cur)), 1800);
    });
  };

  useEffect(() => {
    const ctrl = new AbortController();
    void postJson<{ opticalShadowCss: string; meshGradientCss: string; svgPattern: string }>(
      '/api/studio/ui-tools/generate',
      { accentHex, pattern },
      ctrl.signal
    )
      .then(setUiTokens)
      .catch(() => {});
    return () => ctrl.abort();
  }, [accentHex, pattern]);

  useEffect(() => {
    const ctrl = new AbortController();
    void postJson<WcagAuditResponse>(
      '/api/studio/wcag-guard/audit',
      { fgHex, bgHex, outerRadiusPx, paddingPx },
      ctrl.signal
    )
      .then(setWcagRes)
      .catch(() => {});
    return () => ctrl.abort();
  }, [fgHex, bgHex, outerRadiusPx, paddingPx]);

  const compileStitch = useCallback(async () => {
    const res = await postJson<{ componentName: string; tsx: string; checklist: string[] }>(
      '/api/studio/stitch-skills/compile',
      { name: compName, layout: compLayout, prompt: compPrompt }
    );
    setStitchRes(res);
  }, [compName, compLayout, compPrompt]);

  useEffect(() => {
    void compileStitch().catch(() => {});
  }, [compileStitch]);

  const innerRadiusPx = wcagRes?.concentricRadius.innerRadiusPx ?? Math.max(0, outerRadiusPx - paddingPx);

  return (
    <section className="space-y-6 animate-fade-in">
      {/* Row 1: UI Tools + WCAG Concentric Guard */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="p-5 rounded-2xl bg-[#11131C] border border-white/[0.08] space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Palette className="w-4 h-4 text-cyan-400" />
              <h3 className="text-sm font-bold text-white">UI Tools · Sombras Ópticas & Mesh CSS</h3>
            </div>
            <div className="flex items-center gap-2">
              <input
                type="color"
                value={accentHex}
                onChange={(e) => setAccentHex(e.target.value)}
                aria-label="Color acento UI Tools"
                className="w-7 h-7 rounded bg-transparent border border-white/15 cursor-pointer"
              />
              <span className="font-mono text-xs text-zinc-300">{accentHex}</span>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            {(['dots', 'grid', 'isometric'] as const).map((p) => (
              <button
                key={p}
                type="button"
                onClick={() => setPattern(p)}
                className={`h-7 px-3 rounded-md font-mono text-[11px] uppercase cursor-pointer ${
                  pattern === p ? 'bg-cyan-500 text-zinc-950 font-bold' : 'bg-white/[0.06] text-zinc-300'
                }`}
              >
                {p}
              </button>
            ))}
          </div>

          {uiTokens && (
            <div className="space-y-3">
              <div
                className="h-24 rounded-xl border border-white/[0.1] flex items-center justify-center text-xs font-mono text-white"
                style={{
                  backgroundImage: `url("${svgToDataUrl(uiTokens.svgPattern)}")`,
                  backgroundColor: '#090A0F',
                }}
              >
                <span>Previsualización patrón SVG ({pattern})</span>
              </div>
              <div className="space-y-2">
                {(
                  [
                    ['shadow', 'Optical Shadow CSS', uiTokens.opticalShadowCss],
                    ['mesh', 'Mesh Gradient CSS', uiTokens.meshGradientCss],
                  ] as const
                ).map(([id, label, css]) => (
                  <div key={id} className="p-2.5 rounded-lg bg-[#090A0F] border border-white/[0.07] space-y-1">
                    <div className="flex items-center justify-between">
                      <span className="text-[10px] font-mono uppercase text-zinc-400">{label}</span>
                      <button
                        type="button"
                        onClick={() => copySnippet(id, css)}
                        className="text-[10px] font-mono text-cyan-300 hover:text-cyan-200 inline-flex items-center gap-1 cursor-pointer"
                      >
                        {copiedId === id ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                        <span>{copiedId === id ? 'Copiado' : 'Copiar'}</span>
                      </button>
                    </div>
                    <p className="font-mono text-[11px] text-zinc-300 break-all">{css}</p>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* WCAG 2.1 + Concentric Radius Live Guard */}
        <div className="p-5 rounded-2xl bg-[#11131C] border border-white/[0.08] space-y-4">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-emerald-400" />
            <h3 className="text-sm font-bold text-white">WCAG 2.1 & Guard de Radio Concéntrico</h3>
          </div>

          <div className="grid grid-cols-2 gap-3 text-xs font-mono">
            <label className="p-2.5 rounded-lg bg-[#090A0F] border border-white/[0.08] flex items-center justify-between">
              <span className="text-zinc-400">Texto FG</span>
              <div className="flex items-center gap-1.5">
                <input type="color" value={fgHex} onChange={(e) => setFgHex(e.target.value)} className="w-6 h-6 cursor-pointer" />
                <span className="text-zinc-200">{fgHex}</span>
              </div>
            </label>
            <label className="p-2.5 rounded-lg bg-[#090A0F] border border-white/[0.08] flex items-center justify-between">
              <span className="text-zinc-400">Fondo BG</span>
              <div className="flex items-center gap-1.5">
                <input type="color" value={bgHex} onChange={(e) => setBgHex(e.target.value)} className="w-6 h-6 cursor-pointer" />
                <span className="text-zinc-200">{bgHex}</span>
              </div>
            </label>
            <label className="p-2.5 rounded-lg bg-[#090A0F] border border-white/[0.08] space-y-1">
              <div className="flex justify-between text-zinc-400">
                <span>r_outer</span>
                <span className="text-cyan-300 tabular-nums">{outerRadiusPx}px</span>
              </div>
              <input
                type="range"
                min={4}
                max={40}
                value={outerRadiusPx}
                onChange={(e) => setOuterRadiusPx(Number(e.target.value))}
                className="w-full accent-cyan-400"
              />
            </label>
            <label className="p-2.5 rounded-lg bg-[#090A0F] border border-white/[0.08] space-y-1">
              <div className="flex justify-between text-zinc-400">
                <span>padding</span>
                <span className="text-violet-300 tabular-nums">{paddingPx}px</span>
              </div>
              <input
                type="range"
                min={0}
                max={24}
                value={paddingPx}
                onChange={(e) => setPaddingPx(Number(e.target.value))}
                className="w-full accent-violet-400"
              />
            </label>
          </div>

          {/* Live Nested Preview */}
          <div
            className="border border-white/20 transition-all"
            style={{
              backgroundColor: bgHex,
              borderRadius: `${outerRadiusPx}px`,
              padding: `${paddingPx}px`,
            }}
          >
            <div
              className="p-4 border border-white/15 flex items-center justify-between gap-3"
              style={{
                borderRadius: `${innerRadiusPx}px`,
                color: fgHex,
                backgroundColor: 'rgba(255,255,255,0.04)',
              }}
            >
              <div>
                <p className="text-sm font-bold">Muestra tipográfica WCAG 2.1</p>
                <p className="text-xs opacity-80 font-mono">
                  {wcagRes?.concentricRadius.formula || `r_inner = max(0, ${outerRadiusPx} - ${paddingPx}) = ${innerRadiusPx}px`}
                </p>
              </div>
              {wcagRes && (
                <div className="text-right font-mono tabular-nums">
                  <p className="text-lg font-bold">{wcagRes.contrastRatio}:1</p>
                  <p className={`text-[10px] font-bold ${wcagRes.passesAA ? 'text-emerald-400' : 'text-rose-400'}`}>
                    {wcagRes.passesAAA ? 'AAA PASS' : wcagRes.passesAA ? 'AA PASS' : 'AA FAIL'}
                  </p>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Row 2: Stitch Skills React+Tailwind Compiler */}
      <div className="p-5 rounded-2xl bg-[#11131C] border border-white/[0.08] space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Cpu className="w-4 h-4 text-violet-400" />
            <h3 className="text-sm font-bold text-white">Stitch Skills · Compilador React + Tailwind + ARIA</h3>
          </div>
          <div className="flex items-center gap-1.5">
            {(['card', 'kpi-strip', 'split-panel'] as const).map((layout) => (
              <button
                key={layout}
                type="button"
                onClick={() => setCompLayout(layout)}
                className={`h-7 px-2.5 rounded-md font-mono text-[11px] cursor-pointer ${
                  compLayout === layout ? 'bg-violet-600 text-white font-bold' : 'bg-white/[0.06] text-zinc-300'
                }`}
              >
                {layout}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
          <input
            type="text"
            value={compName}
            onChange={(e) => setCompName(e.target.value)}
            placeholder="Nombre del componente"
            className="h-9 px-3 rounded-lg bg-[#090A0F] border border-white/[0.1] font-mono text-xs text-white outline-none"
          />
          <input
            type="text"
            value={compPrompt}
            onChange={(e) => setCompPrompt(e.target.value)}
            placeholder="Propósito del componente..."
            className="sm:col-span-2 h-9 px-3 rounded-lg bg-[#090A0F] border border-white/[0.1] text-xs text-white outline-none"
          />
        </div>

        {stitchRes && (
          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap gap-2 text-[11px] text-emerald-300">
                {stitchRes.checklist.map((item, i) => (
                  <span key={i} className="inline-flex items-center gap-1">
                    <Layers className="w-3 h-3" /> {item}
                  </span>
                ))}
              </div>
              <button
                type="button"
                onClick={() => copySnippet('stitch', stitchRes.tsx)}
                className="h-7 px-3 rounded-md bg-white/[0.07] hover:bg-white/[0.14] text-xs text-zinc-100 inline-flex items-center gap-1.5 cursor-pointer"
              >
                {copiedId === 'stitch' ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copiedId === 'stitch' ? 'TSX Copiado' : 'Copiar TSX'}</span>
              </button>
            </div>
            <pre className="p-3 rounded-xl bg-[#090A0F] border border-white/[0.08] font-mono text-[11px] text-cyan-100 overflow-x-auto max-h-[260px]">
              {stitchRes.tsx}
            </pre>
          </div>
        )}
      </div>
    </section>
  );
};
