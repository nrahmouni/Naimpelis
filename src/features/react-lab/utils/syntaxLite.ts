import type { AstAuditReport, DependencyEdge } from '../types';

function normPath(raw: string): string {
  return String(raw || '')
    .trim()
    .replace(/\\/g, '/')
    .replace(/^\/+/, '')
    .replace(/^\.\//, '');
}

function resolveRel(fromFile: string, spec: string, keys: Set<string>): string | null {
  if (!spec.startsWith('./') && !spec.startsWith('../')) return null;
  const parts = normPath(fromFile).split('/');
  parts.pop();
  for (const seg of spec.split('/')) {
    if (!seg || seg === '.') continue;
    if (seg === '..') {
      if (parts.length > 0) parts.pop();
    } else {
      parts.push(seg);
    }
  }
  const base = parts.join('/');
  const candidates = [
    base,
    `${base}.ts`,
    `${base}.tsx`,
    `${base}/index.ts`,
    `${base}/index.tsx`,
  ];
  for (const c of candidates) {
    if (keys.has(c)) return c;
  }
  return null;
}

/**
 * Lightweight zero-dependency live syntax & dependency preview for the IDE main thread.
 * Keeps `typescript-compiler` isolated strictly inside the lazy Web Worker chunk.
 */
export function buildLightAstPreview(files: Map<string, string>): AstAuditReport {
  const normalized = new Map<string, string>();
  const fileLineCounts: Record<string, number> = {};

  for (const [k, v] of files.entries()) {
    const clean = normPath(k);
    if (!clean.endsWith('.ts') && !clean.endsWith('.tsx')) continue;
    normalized.set(clean, v);
    fileLineCounts[clean] = v.length === 0 ? 1 : v.split('\n').length;
  }

  const allKeys = new Set(normalized.keys());
  const nodes = Array.from(allKeys).filter((n) => !n.endsWith('.test.ts') && !n.endsWith('.test.tsx')).sort();
  const edges: DependencyEdge[] = [];
  const importRe = /(?:import|export)\s+(?:[^'"]*?\sfrom\s*)?['"]([^'"]+)['"]/g;

  for (const n of nodes) {
    const src = normalized.get(n) || '';
    importRe.lastIndex = 0;
    let m: RegExpExecArray | null = importRe.exec(src);
    while (m) {
      const resolved = resolveRel(n, m[1], allKeys);
      if (resolved && !resolved.endsWith('.test.ts') && !resolved.endsWith('.test.tsx')) {
        edges.push({ from: n, to: resolved });
      }
      m = importRe.exec(src);
    }
  }

  return {
    passed: true,
    blockers: [],
    warnings: [],
    graph: { nodes, edges, cycles: [] },
    metrics: {
      fileLineCounts,
      maxViewComplexity: 1,
      durationMs: 1,
    },
  };
}
