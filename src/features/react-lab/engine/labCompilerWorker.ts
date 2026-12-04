import ts from 'typescript-compiler';
import type { AstAuditReport, CompilerDiagnostic } from '../types';
import { auditProjectAst, normalizeVirtualPath } from './astAuditor';
import { VIRTUAL_AMBIENT_DTS, VIRTUAL_LIB_FILENAME } from './virtualLibs';

export type WorkerRequest =
  | {
      type: 'compile';
      runId: string;
      files: Record<string, string>;
    }
  | {
      type: 'audit_only';
      runId: string;
      files: Record<string, string>;
    };

export type WorkerCompileResponse = {
  type: 'compiled';
  runId: string;
  audit: AstAuditReport;
  diagnostics: CompilerDiagnostic[];
  emittedModules: Record<string, string>;
  compileMs: number;
};

export type WorkerAuditResponse = {
  type: 'audited';
  runId: string;
  audit: AstAuditReport;
  durationMs: number;
};

const COMPILER_OPTIONS: ts.CompilerOptions = {
  target: ts.ScriptTarget.ES2022,
  module: ts.ModuleKind.ESNext,
  moduleResolution: ts.ModuleResolutionKind.Bundler,
  jsx: ts.JsxEmit.ReactJSX,
  strict: true,
  noLib: true,
  noEmit: true,
  skipLibCheck: true,
  allowImportingTsExtensions: true,
  esModuleInterop: true,
  isolatedModules: true,
};

interface VfsEntry {
  version: number;
  text: string;
}

class VirtualLanguageServiceSession {
  private readonly files = new Map<string, VfsEntry>([
    [VIRTUAL_LIB_FILENAME, { version: 1, text: VIRTUAL_AMBIENT_DTS }],
  ]);
  private readonly documentRegistry = ts.createDocumentRegistry();
  private languageService: ts.LanguageService;

  constructor() {
    const host = this.createHost();
    this.languageService = ts.createLanguageService(host, this.documentRegistry);
  }

  private resolveModulePath(spec: string, containingFile: string): ts.ResolvedModule | undefined {
    if (
      spec === 'react' ||
      spec === 'react/jsx-runtime' ||
      spec === 'react-dom/client' ||
      spec === '@lab/test'
    ) {
      return {
        resolvedFileName: VIRTUAL_LIB_FILENAME,
        isExternalLibraryImport: true,
      };
    }

    if (spec.startsWith('./') || spec.startsWith('../')) {
      const baseParts = containingFile.split('/');
      baseParts.pop();
      for (const seg of spec.split('/')) {
        if (!seg || seg === '.') continue;
        if (seg === '..') {
          if (baseParts.length > 1) baseParts.pop();
        } else {
          baseParts.push(seg);
        }
      }
      const base = baseParts.join('/');
      const cands = [
        base,
        `${base}.ts`,
        `${base}.tsx`,
        `${base}/index.ts`,
        `${base}/index.tsx`,
      ];
      for (const c of cands) {
        if (this.files.has(c)) {
          return {
            resolvedFileName: c,
            isExternalLibraryImport: false,
          };
        }
      }
    }
    return undefined;
  }

  private createHost(): ts.LanguageServiceHost {
    return {
      getScriptFileNames: () =>
        Array.from(this.files.keys()).filter(
          (f) => f === VIRTUAL_LIB_FILENAME || f.endsWith('.ts') || f.endsWith('.tsx')
        ),
      getScriptVersion: (fileName) => {
        const norm = fileName.startsWith('/') ? fileName : `/${fileName}`;
        return String(this.files.get(norm)?.version ?? 0);
      },
      getScriptSnapshot: (fileName) => {
        const norm = fileName.startsWith('/') ? fileName : `/${fileName}`;
        const entry = this.files.get(norm);
        if (!entry) return undefined;
        return ts.ScriptSnapshot.fromString(entry.text);
      },
      getCurrentDirectory: () => '/',
      getCompilationSettings: () => COMPILER_OPTIONS,
      getDefaultLibFileName: () => VIRTUAL_LIB_FILENAME,
      fileExists: (fileName) => {
        const norm = fileName.startsWith('/') ? fileName : `/${fileName}`;
        return this.files.has(norm);
      },
      readFile: (fileName) => {
        const norm = fileName.startsWith('/') ? fileName : `/${fileName}`;
        return this.files.get(norm)?.text;
      },
      resolveModuleNames: (moduleNames, containingFile) =>
        moduleNames.map((spec) => this.resolveModulePath(spec, containingFile)),
    };
  }

  public syncFiles(normalizedFiles: Map<string, string>): string[] {
    const activeSet = new Set<string>([VIRTUAL_LIB_FILENAME]);
    const userSourceFiles: string[] = [];

    for (const [k, text] of normalizedFiles.entries()) {
      const vfsPath = `/${k}`;
      activeSet.add(vfsPath);
      if (vfsPath.endsWith('.ts') || vfsPath.endsWith('.tsx')) {
        userSourceFiles.push(vfsPath);
      }
      const existing = this.files.get(vfsPath);
      if (!existing) {
        this.files.set(vfsPath, { version: 1, text });
      } else if (existing.text !== text) {
        this.files.set(vfsPath, { version: existing.version + 1, text });
      }
    }

    for (const existingKey of Array.from(this.files.keys())) {
      if (!activeSet.has(existingKey)) {
        this.files.delete(existingKey);
      }
    }

    return userSourceFiles;
  }

  public getDiagnostics(userSourceFiles: string[]): CompilerDiagnostic[] {
    const diagnostics: CompilerDiagnostic[] = [];
    for (const fileName of userSourceFiles) {
      const raw = [
        ...this.languageService.getSyntacticDiagnostics(fileName),
        ...this.languageService.getSemanticDiagnostics(fileName),
      ];
      for (const diag of raw) {
        if (diag.file && diag.file.fileName === VIRTUAL_LIB_FILENAME) continue;
        const message = ts.flattenDiagnosticMessageText(diag.messageText, '\n');
        let line = 1;
        let column = 1;
        let file = normalizeVirtualPath(fileName);
        if (diag.file && typeof diag.start === 'number') {
          file = normalizeVirtualPath(diag.file.fileName);
          const lc = diag.file.getLineAndCharacterOfPosition(diag.start);
          line = lc.line + 1;
          column = lc.character + 1;
        }
        diagnostics.push({
          file,
          line,
          column,
          code: diag.code,
          category: diag.category === ts.DiagnosticCategory.Error ? 'error' : 'warning',
          message,
        });
      }
    }
    return diagnostics;
  }
}

let sharedSession: VirtualLanguageServiceSession | null = null;
function getSession(): VirtualLanguageServiceSession {
  if (!sharedSession) {
    sharedSession = new VirtualLanguageServiceSession();
  }
  return sharedSession;
}

function resolveImportSpecifier(
  fromFile: string,
  specifier: string,
  availableFiles: Set<string>
): string {
  if (!specifier.startsWith('./') && !specifier.startsWith('../')) {
    return specifier;
  }
  const cleanFrom = normalizeVirtualPath(fromFile);
  const parts = cleanFrom.split('/');
  parts.pop();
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
    `${base}/index.ts`,
    `${base}/index.tsx`,
  ];
  for (const c of candidates) {
    if (availableFiles.has(c)) {
      return c;
    }
  }
  return `${base}.ts`;
}

function rewriteRelativeImports(
  filePath: string,
  sourceText: string,
  availableFiles: Set<string>
): string {
  const scriptKind = filePath.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS;
  const sf = ts.createSourceFile(filePath, sourceText, ts.ScriptTarget.Latest, true, scriptKind);
  const edits: Array<{ start: number; end: number; replacement: string }> = [];

  const visit = (node: ts.Node) => {
    if (
      (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) &&
      node.moduleSpecifier &&
      ts.isStringLiteral(node.moduleSpecifier)
    ) {
      const spec = node.moduleSpecifier.text;
      if (spec.startsWith('./') || spec.startsWith('../')) {
        const mapped = resolveImportSpecifier(filePath, spec, availableFiles);
        edits.push({
          start: node.moduleSpecifier.getStart(sf),
          end: node.moduleSpecifier.getEnd(),
          replacement: JSON.stringify(mapped),
        });
      }
    }
    ts.forEachChild(node, visit);
  };

  visit(sf);
  if (edits.length === 0) return sourceText;

  edits.sort((a, b) => b.start - a.start);
  let result = sourceText;
  for (const edit of edits) {
    result = result.slice(0, edit.start) + edit.replacement + result.slice(edit.end);
  }
  return result;
}

/**
 * AST transformer injecting deterministic loop-iteration guards into while/do/for loops
 * so infinite loops fail immediately without freezing the sandbox iframe or host UI.
 */
function createLoopGuardTransformer(): ts.TransformerFactory<ts.SourceFile> {
  return (context: ts.TransformationContext) => {
    const f = context.factory;

    const makeGuardCall = (): ts.Statement => {
      const tickProp = f.createPropertyAccessExpression(
        f.createIdentifier('globalThis'),
        '__LAB_LOOP_TICK'
      );
      return f.createIfStatement(
        f.createStrictEquality(f.createTypeOfExpression(tickProp), f.createStringLiteral('function')),
        f.createExpressionStatement(f.createCallExpression(tickProp, undefined, []))
      );
    };

    const wrapStatement = (stmt: ts.Statement): ts.Block => {
      if (ts.isBlock(stmt)) {
        return f.updateBlock(stmt, [makeGuardCall(), ...stmt.statements]);
      }
      return f.createBlock([makeGuardCall(), stmt], true);
    };

    const visit: ts.Visitor = (node) => {
      const visited = ts.visitEachChild(node, visit, context);
      if (ts.isWhileStatement(visited)) {
        return f.updateWhileStatement(visited, visited.expression, wrapStatement(visited.statement));
      }
      if (ts.isDoStatement(visited)) {
        return f.updateDoStatement(visited, wrapStatement(visited.statement), visited.expression);
      }
      if (ts.isForStatement(visited)) {
        return f.updateForStatement(
          visited,
          visited.initializer,
          visited.condition,
          visited.incrementor,
          wrapStatement(visited.statement)
        );
      }
      if (ts.isForOfStatement(visited)) {
        return f.updateForOfStatement(
          visited,
          visited.awaitModifier,
          visited.initializer,
          visited.expression,
          wrapStatement(visited.statement)
        );
      }
      if (ts.isForInStatement(visited)) {
        return f.updateForInStatement(
          visited,
          visited.initializer,
          visited.expression,
          wrapStatement(visited.statement)
        );
      }
      return visited;
    };

    return (sourceFile) => ts.visitNode(sourceFile, visit) as ts.SourceFile;
  };
}

export function compileVirtualProjectSync(
  runId: string,
  rawFiles: Record<string, string>
): WorkerCompileResponse {
  const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const files = new Map<string, string>();
  for (const [k, v] of Object.entries(rawFiles)) {
    files.set(normalizeVirtualPath(k), v);
  }

  // 1. Run Pure TypeScript AST Architecture Audit on user project files only
  const auditFiles = new Map<string, string>();
  for (const [k, v] of files.entries()) {
    if (k !== '__hidden_suite.test.ts') {
      auditFiles.set(k, v);
    }
  }
  const audit = auditProjectAst(auditFiles);

  // 2. Run Incremental TypeScript LanguageService Diagnostics
  const session = getSession();
  const userSourceFiles = session.syncFiles(files);
  const diagnostics = session.getDiagnostics(userSourceFiles);

  // 3. Emit ESM JavaScript per virtual module with relative import rewriting + AST loop guard
  const availableKeys = new Set(files.keys());
  const emittedModules: Record<string, string> = {};
  const loopGuardTransformer = createLoopGuardTransformer();

  for (const [filePath, sourceText] of files.entries()) {
    if (!filePath.endsWith('.ts') && !filePath.endsWith('.tsx')) continue;
    const rewritten = rewriteRelativeImports(filePath, sourceText, availableKeys);
    const transpiled = ts.transpileModule(rewritten, {
      fileName: filePath,
      reportDiagnostics: false,
      compilerOptions: {
        target: ts.ScriptTarget.ES2022,
        module: ts.ModuleKind.ESNext,
        jsx: ts.JsxEmit.ReactJSX,
        strict: true,
        sourceMap: false,
        removeComments: false,
      },
      transformers: {
        before: [loopGuardTransformer],
      },
    });
    emittedModules[filePath] = transpiled.outputText;
  }

  const compileMs = Math.max(
    1,
    Math.round((typeof performance !== 'undefined' ? performance.now() : Date.now()) - t0)
  );

  return {
    type: 'compiled',
    runId,
    audit,
    diagnostics,
    emittedModules,
    compileMs,
  };
}

// Web Worker message listener when executed inside a Worker context
if (
  typeof self !== 'undefined' &&
  typeof (self as unknown as { document?: unknown }).document === 'undefined' &&
  typeof self.addEventListener === 'function'
) {
  const emptyAuditReport = (): AstAuditReport => ({
    passed: true,
    blockers: [],
    warnings: [],
    graph: { nodes: [], edges: [], cycles: [] },
    metrics: { fileLineCounts: {}, maxViewComplexity: 1, durationMs: 1 },
  });

  self.addEventListener('message', (event: MessageEvent<WorkerRequest>) => {
    const payload = event.data;
    if (!payload) return;
    if (payload.type === 'compile') {
      try {
        const response = compileVirtualProjectSync(payload.runId, payload.files);
        self.postMessage(response);
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        const fallback: WorkerCompileResponse = {
          type: 'compiled',
          runId: payload.runId,
          audit: emptyAuditReport(),
          diagnostics: [
            {
              file: 'compiler',
              line: 1,
              column: 1,
              code: 9001,
              category: 'error',
              message: `Error interno de compilación: ${msg}`,
            },
          ],
          emittedModules: {},
          compileMs: 1,
        };
        self.postMessage(fallback);
      }
      return;
    }
    if (payload.type === 'audit_only') {
      const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
      try {
        const audit = auditProjectAst(payload.files);
        const response: WorkerAuditResponse = {
          type: 'audited',
          runId: payload.runId,
          audit,
          durationMs: Math.max(
            1,
            Math.round((typeof performance !== 'undefined' ? performance.now() : Date.now()) - t0)
          ),
        };
        self.postMessage(response);
      } catch {
        self.postMessage({
          type: 'audited',
          runId: payload.runId,
          audit: emptyAuditReport(),
          durationMs: 1,
        } satisfies WorkerAuditResponse);
      }
    }
  });
}
