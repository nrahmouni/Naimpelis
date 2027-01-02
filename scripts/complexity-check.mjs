#!/usr/bin/env node
/**
 * Mejora 96 (oleada 10) — Complexity check propio (sin parser TypeScript).
 *
 *typescript-eslint 8.x no soporta TS 7.x en este repo, así que la auditoría
 * de complejidad se hace con heurísticas ligeras sobre el código fuente:
 *
 *  - cyclomatic complexity ≈ 1 + nº de `if|for|while|case|catch|&&|\|\||?\s*:`
 *    por función (heurística por líneas; suficiente para detectar outliers).
 *  - profundidad de anidamiento de llaves.
 *  - número de parámetros en firmas de función/arrow.
 *  - líneas totales (excluyendo blancos y comentarios de línea).
 *
 * Uso:
 *   node scripts/complexity-check.mjs            # warning mode (siempre exit 0)
 *   node scripts/complexity-check.mjs --strict   # exit 1 si hay violaciones
 *
 * Umbral por defecto: funciones con complejidad > 40, anidamiento > 7,
 * parámetros > 7, archivos > 1200 líneas.
 */
import { readFileSync, readdirSync, statSync } from 'fs';
import path from 'path';

const STRICT = process.argv.includes('--strict');
const ROOT = process.cwd();

const THRESHOLDS = {
  complexity: 40,
  depth: 7,
  params: 7,
  lines: 1200,
};

const EXCLUDE_DIRS = new Set([
  'node_modules',
  'dist',
  'dist-server',
  'coverage',
  'public',
  '.git',
  '.agents',
]);

function* walkTsFiles(dir) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (EXCLUDE_DIRS.has(entry.name)) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      yield* walkTsFiles(full);
    } else if (/\.(ts|tsx)$/.test(entry.name) && !entry.name.endsWith('.d.ts')) {
      yield full;
    }
  }
}

/** Devuelve líneas de código "reales" (sin blancos, sin comentarios de línea). */
function codeLines(source) {
  return source
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line.length > 0 && !line.startsWith('//'));
}

/**
 * Complejidad heurística por función: recorre el fuente línea a línea y,
 * cuando encuentra una firma de función/arrow/método, acumula operadores de
 * decisión hasta cerrar la llave de la función (profundidad 0 de nuevo).
 */
function analyzeComplexity(source) {
  const lines = source.split('\n');
  const violations = [];
  let inFunction = false;
  let braceDepth = 0;
  let funcStartDepth = 0;
  let complexity = 1;
  let funcName = '<anonymous>';
  let startLine = 0;

  const decisionRe = /\b(if|for|while|case|catch)\b|\?\s*[^:]+:|&&|\|\|/g;

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    const trimmed = line.trim();
    if (!inFunction) {
      const m = trimmed.match(
        /^(?:export\s+)?(?:async\s+)?(?:function\s+([A-Za-z0-9_$]+)|(?:const|let|var)\s+([A-Za-z0-9_$]+)\s*=\s*(?:async\s*)?\(|([A-Za-z0-9_$]+)\s*\([^)]*\)\s*[:{]|(?:public|private|protected|static)\s+(?:async\s+)?([A-Za-z0-9_$]+)\s*\()/
      );
      if (m) {
        inFunction = true;
        funcName = m[1] || m[2] || m[3] || m[4] || '<anonymous>';
        complexity = 1;
        startLine = i + 1;
        braceDepth = 0;
        funcStartDepth = 0;
        // Contar decisiones y parámetros de esta línea de firma
        const sig = trimmed.slice(0, trimmed.indexOf('{') === -1 ? trimmed.length : trimmed.indexOf('{'));
        complexity += (sig.match(decisionRe) || []).length;
        const paramsMatch = sig.match(/\(([^)]*)\)/);
        if (paramsMatch && paramsMatch[1].trim()) {
          const paramCount = paramsMatch[1]
            .split(',')
            .filter((p) => p.trim() && !p.trim().startsWith('...')).length;
          if (paramCount > THRESHOLDS.params) {
            violations.push({ file: '', line: i + 1, kind: 'params', value: paramCount, funcName });
          }
        }
      }
      continue;
    }
    // Dentro de función: acumular decisiones
    complexity += (line.match(decisionRe) || []).length;
    for (const ch of line) {
      if (ch === '{') braceDepth += 1;
      if (ch === '}') braceDepth -= 1;
    }
    if (braceDepth <= funcStartDepth && /[{]/.test(line) === false && braceDepth === 0) {
      // Cierre de la función
      if (complexity > THRESHOLDS.complexity) {
        violations.push({ file: '', line: startLine, kind: 'complexity', value: complexity, funcName });
      }
      inFunction = false;
    }
  }
  if (inFunction && complexity > THRESHOLDS.complexity) {
    violations.push({ file: '', line: startLine, kind: 'complexity', value: complexity, funcName });
  }
  return violations;
}

function analyzeDepth(source) {
  const violations = [];
  let depth = 0;
  const lines = source.split('\n');
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    // Ignorar llaves dentro de strings/template literals de forma burda:
    // solo cuentas llaves de estructura (balance global).
    for (const ch of line) {
      if (ch === '{') {
        depth += 1;
        if (depth > THRESHOLDS.depth) {
          violations.push({ file: '', line: i + 1, kind: 'depth', value: depth, funcName: '<block>' });
          depth = THRESHOLDS.depth; // no spammar
        }
      }
      if (ch === '}') depth -= 1;
    }
  }
  return violations;
}

function main() {
  const all = [];
  let filesScanned = 0;
  for (const file of walkTsFiles(ROOT)) {
    filesScanned += 1;
    let source;
    try {
      source = readFileSync(file, 'utf8');
    } catch {
      continue;
    }
    const lines = codeLines(source);
    if (lines.length > THRESHOLDS.lines) {
      all.push({ file: path.relative(ROOT, file), line: 1, kind: 'lines', value: lines.length, funcName: '<file>' });
    }
    const viol = [
      ...analyzeComplexity(source).map((v) => ({ ...v, file: path.relative(ROOT, file) })),
      ...analyzeDepth(source).map((v) => ({ ...v, file: path.relative(ROOT, file) })),
    ];
    all.push(...viol);
  }

  const byKind = {};
  for (const v of all) byKind[v.kind] = (byKind[v.kind] || 0) + 1;

  console.log(`[complexity] archivos analizados: ${filesScanned}`);
  console.log(`[complexity] violaciones: ${all.length}`, JSON.stringify(byKind));
  const top = all.sort((a, b) => b.value - a.value).slice(0, 15);
  for (const v of top) {
    console.log(`  ${v.kind}=${v.value} ${v.file}:${v.line} (${v.funcName})`);
  }

  if (STRICT && all.length > 0) {
    console.error('[complexity] MODO ESTRICTO: hay violaciones.');
    process.exit(1);
  }
}

main();