import ts from 'typescript-compiler';
import type {
  AstAuditReport,
  AstFinding,
  DependencyEdge,
  DependencyGraphReport,
} from '../types';

const FORBIDDEN_DOMAIN_DOM_GLOBALS = new Set([
  'window',
  'document',
  'localStorage',
  'sessionStorage',
  'navigator',
]);

const ASYNC_OR_EFFECTFUL_IDENTIFIERS = new Set([
  'fetch',
  'Promise',
  'setTimeout',
  'setInterval',
  'requestAnimationFrame',
  'AbortController',
  'addEventListener',
  'removeEventListener',
  'subscribe',
  'matchMedia',
  'IntersectionObserver',
  'ResizeObserver',
  'MutationObserver',
  'Worker',
  'WebSocket',
]);

export function normalizeVirtualPath(rawPath: string): string {
  const clean = String(rawPath || '')
    .trim()
    .replace(/\\/g, '/')
    .replace(/^\/+/, '')
    .replace(/^\.\//, '');
  return clean;
}

function isDomainFile(filePath: string): boolean {
  const norm = normalizeVirtualPath(filePath);
  return norm.startsWith('domain/') || norm.includes('/domain/');
}

function isTestFile(filePath: string): boolean {
  const norm = normalizeVirtualPath(filePath);
  return norm.endsWith('.test.ts') || norm.endsWith('.test.tsx');
}

function isTsxViewFile(filePath: string): boolean {
  const norm = normalizeVirtualPath(filePath);
  return norm.endsWith('.tsx') && !isTestFile(norm);
}

function resolveRelativeModulePath(
  fromFile: string,
  specifier: string,
  allFiles: Set<string>
): string | null {
  if (!specifier.startsWith('./') && !specifier.startsWith('../')) {
    return null;
  }
  const normFrom = normalizeVirtualPath(fromFile);
  const parts = normFrom.split('/');
  parts.pop(); // remove filename
  for (const seg of specifier.split('/')) {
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
    `${base}.js`,
    `${base}.jsx`,
    `${base}/index.ts`,
    `${base}/index.tsx`,
  ];
  for (const cand of candidates) {
    if (allFiles.has(cand)) return cand;
  }
  return base;
}

function detectCommentsDisablingTs(
  filePath: string,
  sourceText: string,
  findings: AstFinding[]
): void {
  const scanner = ts.createScanner(ts.ScriptTarget.Latest, false);
  scanner.setText(sourceText);
  const sfForLines = ts.createSourceFile(filePath, sourceText, ts.ScriptTarget.Latest, false);

  const posToLineCol = (pos: number): { line: number; column: number } => {
    const lc = sfForLines.getLineAndCharacterOfPosition(pos);
    return {
      line: lc.line + 1,
      column: lc.character + 1,
    };
  };

  let token = scanner.scan();
  while (token !== ts.SyntaxKind.EndOfFileToken) {
    if (
      token === ts.SyntaxKind.SingleLineCommentTrivia ||
      token === ts.SyntaxKind.MultiLineCommentTrivia
    ) {
      const commentText = scanner.getTokenText();
      if (
        commentText.includes('@ts-ignore') ||
        commentText.includes('@ts-expect-error') ||
        commentText.includes('@ts-nocheck')
      ) {
        const { line, column } = posToLineCol(scanner.getTokenPos());
        findings.push({
          rule: 'no-ts-ignore',
          severity: 'blocker',
          file: filePath,
          line,
          column,
          message:
            'Directiva de supresión de TypeScript (@ts-ignore / @ts-expect-error / @ts-nocheck) prohibida.',
        });
      }
    }
    token = scanner.scan();
  }
}

function collectShadowedBindingNames(node: ts.Node): Set<string> {
  const names = new Set<string>();
  const addBindingName = (b: ts.BindingName | undefined) => {
    if (!b) return;
    if (ts.isIdentifier(b)) {
      names.add(b.text);
    } else if (ts.isObjectBindingPattern(b) || ts.isArrayBindingPattern(b)) {
      for (const el of b.elements) {
        if (ts.isBindingElement(el)) addBindingName(el.name);
      }
    }
  };

  if (
    ts.isFunctionDeclaration(node) ||
    ts.isFunctionExpression(node) ||
    ts.isArrowFunction(node) ||
    ts.isMethodDeclaration(node)
  ) {
    for (const p of node.parameters) addBindingName(p.name);
  } else if (ts.isSourceFile(node) || ts.isBlock(node)) {
    const stmts = node.statements;
    for (const st of stmts) {
      if (ts.isVariableStatement(st)) {
        for (const decl of st.declarationList.declarations) {
          addBindingName(decl.name);
        }
      } else if (ts.isFunctionDeclaration(st) && st.name) {
        names.add(st.name.text);
      }
    }
  }
  return names;
}

function isIdentifierFreeReference(id: ts.Identifier): boolean {
  const parent = id.parent;
  if (!parent) return true;
  if (ts.isPropertyAccessExpression(parent) && parent.name === id) return false;
  if (ts.isPropertyAssignment(parent) && parent.name === id) return false;
  if (ts.isPropertySignature(parent) && parent.name === id) return false;
  if (ts.isMethodDeclaration(parent) && parent.name === id) return false;
  if (ts.isMethodSignature(parent) && parent.name === id) return false;
  if (ts.isParameter(parent) && parent.name === id) return false;
  if (ts.isVariableDeclaration(parent) && parent.name === id) return false;
  if (ts.isBindingElement(parent) && (parent.name === id || parent.propertyName === id)) return false;
  if (ts.isImportSpecifier(parent) || ts.isImportClause(parent)) return false;
  if (ts.isTypeReferenceNode(parent) || ts.isQualifiedName(parent)) return false;
  if (ts.isInterfaceDeclaration(parent) || ts.isTypeAliasDeclaration(parent)) return false;
  return true;
}

function calculateCyclomaticComplexity(fnNode: ts.Node): number {
  let complexity = 1;
  const walk = (n: ts.Node) => {
    if (
      n !== fnNode &&
      (ts.isFunctionDeclaration(n) ||
        ts.isFunctionExpression(n) ||
        ts.isArrowFunction(n) ||
        ts.isMethodDeclaration(n))
    ) {
      return; // do not double count nested functions into outer function
    }
    if (
      ts.isIfStatement(n) ||
      ts.isConditionalExpression(n) ||
      ts.isForStatement(n) ||
      ts.isForInStatement(n) ||
      ts.isForOfStatement(n) ||
      ts.isWhileStatement(n) ||
      ts.isDoStatement(n) ||
      ts.isCaseClause(n) ||
      ts.isCatchClause(n)
    ) {
      complexity += 1;
    } else if (ts.isBinaryExpression(n)) {
      const op = n.operatorToken.kind;
      if (
        op === ts.SyntaxKind.AmpersandAmpersandToken ||
        op === ts.SyntaxKind.BarBarToken ||
        op === ts.SyntaxKind.QuestionQuestionToken
      ) {
        complexity += 1;
      }
    }
    ts.forEachChild(n, walk);
  };
  ts.forEachChild(fnNode, walk);
  return complexity;
}

function getFunctionLabel(fnNode: ts.Node): string {
  if (ts.isFunctionDeclaration(fnNode) && fnNode.name) return fnNode.name.text;
  if (ts.isMethodDeclaration(fnNode) && ts.isIdentifier(fnNode.name)) return fnNode.name.text;
  if (fnNode.parent && ts.isVariableDeclaration(fnNode.parent) && ts.isIdentifier(fnNode.parent.name)) {
    return fnNode.parent.name.text;
  }
  return 'anonymous';
}

function inspectTrivialDerivedStateUseEffect(
  call: ts.CallExpression,
  sourceFile: ts.SourceFile,
  filePath: string,
  findings: AstFinding[]
): void {
  const callee = call.expression;
  const isUseEffect =
    (ts.isIdentifier(callee) && callee.text === 'useEffect') ||
    (ts.isPropertyAccessExpression(callee) &&
      ts.isIdentifier(callee.expression) &&
      callee.expression.text === 'React' &&
      callee.name.text === 'useEffect');
  if (!isUseEffect) return;

  const callback = call.arguments[0];
  const depsArg = call.arguments[1];
  if (!callback || (!ts.isArrowFunction(callback) && !ts.isFunctionExpression(callback))) {
    return;
  }
  if (!depsArg || !ts.isArrayLiteralExpression(depsArg) || depsArg.elements.length === 0) {
    return;
  }

  let hasStateSetterCall = false;
  let hasReturnCleanup = false;
  let hasAsyncOrEffectfulCall = false;

  const inspectEffectBody = (node: ts.Node) => {
    if (ts.isReturnStatement(node) && node.expression) {
      hasReturnCleanup = true;
    }
    if (ts.isAwaitExpression(node)) {
      hasAsyncOrEffectfulCall = true;
    }
    if (ts.isNewExpression(node) && ts.isIdentifier(node.expression)) {
      if (ASYNC_OR_EFFECTFUL_IDENTIFIERS.has(node.expression.text)) {
        hasAsyncOrEffectfulCall = true;
      }
    }
    if (ts.isCallExpression(node)) {
      const expr = node.expression;
      const fnName = ts.isIdentifier(expr)
        ? expr.text
        : ts.isPropertyAccessExpression(expr)
          ? expr.name.text
          : '';
      if (ASYNC_OR_EFFECTFUL_IDENTIFIERS.has(fnName)) {
        hasAsyncOrEffectfulCall = true;
      }
      if (
        ts.isPropertyAccessExpression(expr) &&
        ts.isIdentifier(expr.expression) &&
        (expr.expression.text === 'window' ||
          expr.expression.text === 'document' ||
          expr.expression.text === 'controller')
      ) {
        hasAsyncOrEffectfulCall = true;
      }
      if (/^set[A-Z]/.test(fnName)) {
        hasStateSetterCall = true;
      }
    }
    ts.forEachChild(node, inspectEffectBody);
  };

  inspectEffectBody(callback.body);

  if (hasStateSetterCall && !hasReturnCleanup && !hasAsyncOrEffectfulCall) {
    const pos = sourceFile.getLineAndCharacterOfPosition(call.getStart(sourceFile));
    findings.push({
      rule: 'derived-state-useeffect',
      severity: 'blocker',
      file: filePath,
      line: pos.line + 1,
      column: pos.character + 1,
      message:
        'useEffect usado para sincronizar estado derivado trivial (calcúlalo directamente con const / useMemo en render).',
    });
  }
}

export function buildDependencyGraph(files: Map<string, string>): DependencyGraphReport {
  const normFiles = new Map<string, string>();
  for (const [k, v] of files.entries()) {
    const norm = normalizeVirtualPath(k);
    if (!isTestFile(norm) && (norm.endsWith('.ts') || norm.endsWith('.tsx'))) {
      normFiles.set(norm, v);
    }
  }

  const allKeys = new Set(normFiles.keys());
  const nodes = Array.from(allKeys).sort();
  const edges: DependencyEdge[] = [];
  const adj = new Map<string, string[]>();

  for (const n of nodes) adj.set(n, []);

  for (const [filePath, source] of normFiles.entries()) {
    const sf = ts.createSourceFile(filePath, source, ts.ScriptTarget.Latest, true);
    const visit = (node: ts.Node) => {
      if (
        (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) &&
        node.moduleSpecifier &&
        ts.isStringLiteral(node.moduleSpecifier)
      ) {
        const resolved = resolveRelativeModulePath(
          filePath,
          node.moduleSpecifier.text,
          allKeys
        );
        if (resolved && allKeys.has(resolved)) {
          edges.push({ from: filePath, to: resolved });
          adj.get(filePath)?.push(resolved);
        }
      }
      ts.forEachChild(node, visit);
    };
    visit(sf);
  }

  // 3-color DFS cycle detection
  const color = new Map<string, 0 | 1 | 2>();
  for (const n of nodes) color.set(n, 0);
  const stack: string[] = [];
  const cycles: string[][] = [];

  const dfs = (u: string) => {
    color.set(u, 1);
    stack.push(u);
    for (const v of adj.get(u) || []) {
      const c = color.get(v) ?? 0;
      if (c === 1) {
        const idx = stack.indexOf(v);
        if (idx >= 0) {
          cycles.push([...stack.slice(idx), v]);
        }
      } else if (c === 0) {
        dfs(v);
      }
    }
    stack.pop();
    color.set(u, 2);
  };

  for (const n of nodes) {
    if (color.get(n) === 0) dfs(n);
  }

  return { nodes, edges, cycles };
}

export function auditProjectAst(rawFiles: Map<string, string> | Record<string, string>): AstAuditReport {
  const start = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const files = new Map<string, string>();
  const entries = rawFiles instanceof Map ? Array.from(rawFiles.entries()) : Object.entries(rawFiles);
  for (const [k, v] of entries) {
    files.set(normalizeVirtualPath(k), v);
  }

  const findings: AstFinding[] = [];
  const fileLineCounts: Record<string, number> = {};
  let maxViewComplexity = 1;

  for (const [filePath, sourceText] of files.entries()) {
    if (!filePath.endsWith('.ts') && !filePath.endsWith('.tsx')) continue;

    const scriptKind = filePath.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS;
    const sf = ts.createSourceFile(filePath, sourceText, ts.ScriptTarget.Latest, true, scriptKind);
    const totalLines = sf.getLineAndCharacterOfPosition(sf.getEnd()).line + 1;
    fileLineCounts[filePath] = totalLines;

    detectCommentsDisablingTs(filePath, sourceText, findings);

    const testFile = isTestFile(filePath);
    const domainFile = isDomainFile(filePath);
    const viewFile = isTsxViewFile(filePath);

    if (viewFile && totalLines > 130) {
      findings.push({
        rule: 'monolithic-component',
        severity: 'blocker',
        file: filePath,
        line: totalLines,
        column: 1,
        message: `Componente de vista monolítico (${totalLines} líneas > 130 máx). Separa lógica en domain/ y hooks/.`,
      });
    }

    const walk = (node: ts.Node, scopeShadowStack: Set<string>[]) => {
      // 1. Explicit `any` keyword (`SyntaxKind.AnyKeyword`)
      if (!testFile && node.kind === ts.SyntaxKind.AnyKeyword) {
        const pos = sf.getLineAndCharacterOfPosition(node.getStart(sf));
        findings.push({
          rule: 'no-explicit-any',
          severity: 'blocker',
          file: filePath,
          line: pos.line + 1,
          column: pos.character + 1,
          message: 'Uso explícito de `any` prohibido. Usa tipos estrictos, genéricos o `unknown` + type guards.',
        });
      }

      // 2. Domain layer import/re-export boundary (allows `import type` / `export type`, blocks runtime React/hooks/components)
      const isForbiddenLayerSpecifier = (spec: string): boolean =>
        spec === 'react' ||
        spec === 'react-dom' ||
        spec.startsWith('react/') ||
        spec.startsWith('react-dom/') ||
        spec.includes('/hooks/') ||
        spec.includes('/components/');

      if (
        domainFile &&
        ts.isImportDeclaration(node) &&
        !node.importClause?.isTypeOnly &&
        ts.isStringLiteral(node.moduleSpecifier)
      ) {
        const spec = node.moduleSpecifier.text;
        if (isForbiddenLayerSpecifier(spec)) {
          const pos = sf.getLineAndCharacterOfPosition(node.getStart(sf));
          findings.push({
            rule: 'domain-layer-boundary',
            severity: 'blocker',
            file: filePath,
            line: pos.line + 1,
            column: pos.character + 1,
            message: `Violación de Clean Architecture: archivo en domain/ importa "${spec}". El dominio debe ser TypeScript puro.`,
          });
        }
      }

      if (
        domainFile &&
        ts.isExportDeclaration(node) &&
        !node.isTypeOnly &&
        node.moduleSpecifier &&
        ts.isStringLiteral(node.moduleSpecifier)
      ) {
        const spec = node.moduleSpecifier.text;
        if (isForbiddenLayerSpecifier(spec)) {
          const pos = sf.getLineAndCharacterOfPosition(node.getStart(sf));
          findings.push({
            rule: 'domain-layer-boundary',
            severity: 'blocker',
            file: filePath,
            line: pos.line + 1,
            column: pos.character + 1,
            message: `Violación de Clean Architecture: re-export prohibido "${spec}" desde domain/.`,
          });
        }
      }

      if (
        domainFile &&
        ts.isCallExpression(node) &&
        node.expression.kind === ts.SyntaxKind.ImportKeyword &&
        node.arguments.length > 0 &&
        ts.isStringLiteral(node.arguments[0])
      ) {
        const spec = node.arguments[0].text;
        if (isForbiddenLayerSpecifier(spec)) {
          const pos = sf.getLineAndCharacterOfPosition(node.getStart(sf));
          findings.push({
            rule: 'domain-layer-boundary',
            severity: 'blocker',
            file: filePath,
            line: pos.line + 1,
            column: pos.character + 1,
            message: `Violación de Clean Architecture: import('${spec}') dinámico prohibido en domain/.`,
          });
        }
      }

      // 3. Domain DOM global boundary
      if (domainFile && ts.isIdentifier(node) && FORBIDDEN_DOMAIN_DOM_GLOBALS.has(node.text)) {
        const isShadowed = scopeShadowStack.some((s) => s.has(node.text));
        if (!isShadowed && isIdentifierFreeReference(node)) {
          const pos = sf.getLineAndCharacterOfPosition(node.getStart(sf));
          findings.push({
            rule: 'domain-dom-boundary',
            severity: 'blocker',
            file: filePath,
            line: pos.line + 1,
            column: pos.character + 1,
            message: `Violación de frontera en domain/: acceso directo al global DOM "${node.text}".`,
          });
        }
      }

      // 4. View .tsx rules: trivial derived-state useEffect & cyclomatic complexity
      if (viewFile) {
        if (ts.isCallExpression(node)) {
          inspectTrivialDerivedStateUseEffect(node, sf, filePath, findings);
        }
        if (
          ts.isFunctionDeclaration(node) ||
          ts.isFunctionExpression(node) ||
          ts.isArrowFunction(node) ||
          ts.isMethodDeclaration(node)
        ) {
          const cc = calculateCyclomaticComplexity(node);
          if (cc > maxViewComplexity) maxViewComplexity = cc;
          if (cc > 6) {
            const pos = sf.getLineAndCharacterOfPosition(node.getStart(sf));
            findings.push({
              rule: 'cyclomatic-complexity',
              severity: 'blocker',
              file: filePath,
              line: pos.line + 1,
              column: pos.character + 1,
              message: `Complejidad ciclomática excesiva (${cc} > 6) en vista "${getFunctionLabel(node)}". Extrae lógica pura a domain/.`,
            });
          }
        }
      }

      const newBindings = collectShadowedBindingNames(node);
      const nextStack =
        newBindings.size > 0 ? [...scopeShadowStack, newBindings] : scopeShadowStack;
      ts.forEachChild(node, (child) => walk(child, nextStack));
    };

    try {
      walk(sf, []);
    } catch {
      // Isolate unexpected AST traversal failure on malformed syntax
    }
  }

  const graph = buildDependencyGraph(files);
  for (const cycle of graph.cycles) {
    findings.push({
      rule: 'cyclic-dependencies',
      severity: 'blocker',
      file: cycle[0],
      line: 1,
      column: 1,
      message: `Ciclo de dependencias detectado: ${cycle.join(' -> ')}`,
    });
  }

  const blockers = findings.filter((f) => f.severity === 'blocker');
  const warnings = findings.filter((f) => f.severity === 'warning');
  const durationMs = Math.max(
    1,
    Math.round((typeof performance !== 'undefined' ? performance.now() : Date.now()) - start)
  );

  return {
    passed: blockers.length === 0,
    blockers,
    warnings,
    graph,
    metrics: {
      fileLineCounts,
      maxViewComplexity,
      durationMs,
    },
  };
}
