import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { CompilerDiagnostic, ConsoleLogEntry } from '../types';
interface IdeDiffSummary {
  modified: boolean;
  addedLines: number;
  removedLines: number;
}

interface IdeCodeProblem {
  line: number;
  col: number;
  severity: 'error' | 'warning';
  code: string;
  message: string;
  hint?: string;
}

function computeCursorLineCol(code: string, offset: number): { line: number; col: number } {
  const safeOffset = Math.max(0, Math.min(offset, code.length));
  const before = code.slice(0, safeOffset);
  const lines = before.split('\n');
  return { line: lines.length, col: (lines[lines.length - 1]?.length ?? 0) + 1 };
}

function computeLineDiffSummary(base: string, curr: string): IdeDiffSummary {
  if (base === curr) return { modified: false, addedLines: 0, removedLines: 0 };
  const baseLines = base.split('\n');
  const currLines = curr.split('\n');
  const baseSet = new Map<string, number>();
  for (const ln of baseLines) baseSet.set(ln, (baseSet.get(ln) ?? 0) + 1);
  let addedLines = 0;
  for (const ln of currLines) {
    const count = baseSet.get(ln) ?? 0;
    if (count > 0) baseSet.set(ln, count - 1);
    else addedLines += 1;
  }
  let removedLines = 0;
  for (const remaining of baseSet.values()) removedLines += remaining;
  return { modified: true, addedLines, removedLines };
}

function formatBasicIndentation(code: string): string {
  let depth = 0;
  return code
    .split('\n')
    .map((raw) => {
      const trimmed = raw.trim();
      if (!trimmed) return '';
      if (/^[}\])]/.test(trimmed)) depth = Math.max(0, depth - 1);
      const line = `${'  '.repeat(depth)}${trimmed}`;
      const opens = (trimmed.match(/[{[(]/g) ?? []).length;
      const closes = (trimmed.match(/[}\])]/g) ?? []).length;
      depth = Math.max(0, depth + opens - closes);
      return line;
    })
    .join('\n');
}

function applyIdeKeyStroke(
  code: string,
  start: number,
  end: number,
  key: string,
  shiftKey: boolean
): { handled: boolean; nextCode: string; nextSelectionStart: number; nextSelectionEnd: number } {
  if (key === 'Tab') {
    if (!shiftKey) {
      const nextCode = `${code.slice(0, start)}  ${code.slice(end)}`;
      return { handled: true, nextCode, nextSelectionStart: start + 2, nextSelectionEnd: start + 2 };
    }
    const lineStart = code.lastIndexOf('\n', Math.max(0, start - 1)) + 1;
    if (code.slice(lineStart, lineStart + 2) === '  ') {
      const nextCode = `${code.slice(0, lineStart)}${code.slice(lineStart + 2)}`;
      const pos = Math.max(lineStart, start - 2);
      return { handled: true, nextCode, nextSelectionStart: pos, nextSelectionEnd: pos };
    }
    return { handled: true, nextCode: code, nextSelectionStart: start, nextSelectionEnd: end };
  }
  if (key === 'Enter') {
    const lineStart = code.lastIndexOf('\n', Math.max(0, start - 1)) + 1;
    const currentLine = code.slice(lineStart, start);
    const indent = currentLine.match(/^\s*/)?.[0] ?? '';
    const extra = /[{[(]\s*$/.test(currentLine) ? '  ' : '';
    const insert = `\n${indent}${extra}`;
    const nextCode = `${code.slice(0, start)}${insert}${code.slice(end)}`;
    const pos = start + insert.length;
    return { handled: true, nextCode, nextSelectionStart: pos, nextSelectionEnd: pos };
  }
  return { handled: false, nextCode: code, nextSelectionStart: start, nextSelectionEnd: end };
}

function analyzeTypeScriptReactCode(code: string, _filename: string): IdeCodeProblem[] {
  const results: IdeCodeProblem[] = [];
  const lines = code.split('\n');
  lines.forEach((ln, idx) => {
    const lineNo = idx + 1;
    const anyMatch = ln.match(/:\s*any\b/);
    if (anyMatch) {
      results.push({
        line: lineNo,
        col: (anyMatch.index ?? 0) + 1,
        severity: 'warning',
        code: 'TS-ANY',
        message: 'Evita usar tipo `any` explícito en TypeScript estricto.',
        hint: 'Usa `unknown` o define una interfaz/union concreta.',
      });
    }
    if (/dangerouslySetInnerHTML/.test(ln)) {
      results.push({
        line: lineNo,
        col: Math.max(1, ln.indexOf('dangerouslySetInnerHTML') + 1),
        severity: 'error',
        code: 'SEC-XSS',
        message: 'Uso de dangerouslySetInnerHTML detectado.',
        hint: 'Renderiza JSX seguro o sanitiza el contenido.',
      });
    }
  });
  return results;
}
import { AssessmentModeToggle, SlideDeckContainer } from '../reactLabCoreBundle';
import { tokenizeCodeLine } from '../reactLabCoreBundle';

interface VsCodeIdeWorkspaceProps {
  files: Record<string, string>;
  activeFile: string;
  onSelectFile: (filename: string) => void;
  onUpdateFile: (filename: string, content: string) => void;
  onResetStarter?: () => void;
  onLoadReference?: () => void;
  onRunTests: () => void;
  runningTests: boolean;
  referenceFilesAvailable?: boolean;
  testOutput?: {
    passed: boolean;
    count: number;
    passedCount: number;
    failedCount: number;
    tests: Array<{ name: string; passed: boolean; message?: string }>;
  } | null;
  logs?: ConsoleLogEntry[];
  diagnostics?: CompilerDiagnostic[];
  className?: string;
}

interface UnifiedProblem {
  id: string;
  file: string;
  line: number;
  col: number;
  severity: 'error' | 'warning';
  code: string;
  message: string;
  hint?: string;
}

interface SearchMatch {
  file: string;
  line: number;
  col: number;
  preview: string;
}

const TOKEN_CLASSES: Record<string, string> = {
  keyword: 'text-pink-400 font-semibold',
  hook: 'text-cyan-300 font-semibold',
  angular: 'text-red-400 font-semibold',
  type: 'text-amber-300 font-medium',
  tag: 'text-violet-400 font-semibold',
  string: 'text-emerald-300',
  number: 'text-blue-300',
  comment: 'text-slate-500 italic',
  operator: 'text-[#e2e8f0]',
  text: 'text-[#e2e8f0]',
};

function offsetFromLineCol(code: string, line: number, col: number): number {
  const lines = code.split('\n');
  let offset = 0;
  const maxLine = Math.max(1, Math.min(line, lines.length));
  for (let i = 0; i < maxLine - 1; i += 1) {
    offset += (lines[i]?.length ?? 0) + 1;
  }
  const targetLineLen = lines[maxLine - 1]?.length ?? 0;
  return offset + Math.max(0, Math.min(col - 1, targetLineLen));
}

export const VsCodeIdeWorkspace: React.FC<VsCodeIdeWorkspaceProps> = memo(
  ({
    files,
    activeFile,
    onSelectFile,
    onUpdateFile,
    onResetStarter,
    onLoadReference,
    onRunTests,
    runningTests,
    referenceFilesAvailable,
    testOutput,
    logs = [],
    diagnostics = [],
    className = '',
  }) => {
    const [sidebarOpen, setSidebarOpen] = useState<boolean>(() =>
      typeof window !== 'undefined' ? window.innerWidth >= 900 : true
    );
    const [activeBottomTab, setActiveBottomTab] = useState<'tests' | 'terminal' | 'problems'>('tests');
    const [bottomExpanded, setBottomExpanded] = useState<boolean>(false);
    const [activeSidebarView, setActiveSidebarView] = useState<'explorer' | 'search' | 'git' | 'tests'>('explorer');
    const [searchTerm, setSearchTerm] = useState('');
    const [copiedNotice, setCopiedNotice] = useState(false);
    const [cursor, setCursor] = useState<{ line: number; col: number }>({ line: 1, col: 1 });
    const [baselineFiles, setBaselineFiles] = useState<Record<string, string>>(() => ({ ...files }));
    const [testViewMode, setTestViewMode] = useState<'slide' | 'list'>('slide');
    const [activeTestSlideIdx, setActiveTestSlideIdx] = useState<number>(0);

    const textareaRef = useRef<HTMLTextAreaElement | null>(null);
    const highlightRef = useRef<HTMLPreElement | null>(null);
    const gutterRef = useRef<HTMLDivElement | null>(null);
    const pendingJumpRef = useRef<{ file: string; line: number; col: number } | null>(null);

    const fileList = useMemo(() => Object.keys(files), [files]);
    const currentCode = files[activeFile] || '';
    const codeLines = useMemo(() => currentCode.split('\n'), [currentCode]);
    const lineCount = codeLines.length;

    const workspaceSignature = `${fileList.join('|')}::${files['suite.test.ts'] || ''}`;
    const lastSignatureRef = useRef<string>(workspaceSignature);
    useEffect(() => {
      if (lastSignatureRef.current !== workspaceSignature) {
        lastSignatureRef.current = workspaceSignature;
        setBaselineFiles({ ...files });
        setCursor({ line: 1, col: 1 });
        setActiveTestSlideIdx(0);
      }
    }, [files, workspaceSignature]);

    useEffect(() => {
      if (testOutput && !testOutput.passed) {
        const firstFailIdx = testOutput.tests.findIndex((t) => !t.passed);
        if (firstFailIdx >= 0) setActiveTestSlideIdx(firstFailIdx);
      }
    }, [testOutput]);

    const jumpToLocationInTextarea = useCallback(
      (code: string, line: number, col: number) => {
        const ta = textareaRef.current;
        if (!ta) return;
        const offset = offsetFromLineCol(code, line, col);
        ta.focus();
        ta.setSelectionRange(offset, offset);
        const top = Math.max(0, (line - 4) * 24);
        ta.scrollTop = top;
        if (highlightRef.current) highlightRef.current.scrollTop = top;
        if (gutterRef.current) gutterRef.current.scrollTop = top;
        setCursor({ line, col });
      },
      []
    );

    useEffect(() => {
      const pending = pendingJumpRef.current;
      if (pending && pending.file === activeFile) {
        pendingJumpRef.current = null;
        requestAnimationFrame(() => {
          jumpToLocationInTextarea(files[activeFile] || '', pending.line, pending.col);
        });
      }
    }, [activeFile, files, jumpToLocationInTextarea]);

    const handleNavigateToLocation = useCallback(
      (targetFile: string, line: number, col: number) => {
        if (targetFile === activeFile) {
          jumpToLocationInTextarea(currentCode, line, col);
        } else {
          pendingJumpRef.current = { file: targetFile, line, col };
          onSelectFile(targetFile);
        }
        if (typeof window !== 'undefined' && window.innerWidth < 768) {
          setSidebarOpen(false);
        }
      },
      [activeFile, currentCode, jumpToLocationInTextarea, onSelectFile]
    );

    const handleScrollSync = useCallback((e: React.UIEvent<HTMLTextAreaElement>) => {
      const ta = e.currentTarget;
      if (highlightRef.current) {
        highlightRef.current.scrollTop = ta.scrollTop;
        highlightRef.current.scrollLeft = ta.scrollLeft;
      }
      if (gutterRef.current) {
        gutterRef.current.scrollTop = ta.scrollTop;
      }
    }, []);

    const updateCursorFromTarget = useCallback(
      (target: HTMLTextAreaElement, sourceCode?: string) => {
        const next = computeCursorLineCol(sourceCode ?? target.value, target.selectionStart);
        setCursor(next);
      },
      []
    );

    const handleFormatCode = useCallback(() => {
      const formatted = formatBasicIndentation(currentCode);
      if (formatted !== currentCode) {
        onUpdateFile(activeFile, formatted);
      }
    }, [activeFile, currentCode, onUpdateFile]);

    const handleCopyCode = useCallback(async () => {
      try {
        await navigator.clipboard.writeText(currentCode);
        setCopiedNotice(true);
        setTimeout(() => setCopiedNotice(false), 1800);
      } catch {
        setCopiedNotice(false);
      }
    }, [currentCode]);

    const handleResetAndRebaseline = useCallback(() => {
      if (!onResetStarter) return;
      onResetStarter();
      setTimeout(() => {
        setBaselineFiles((prev) => ({ ...prev }));
      }, 0);
    }, [onResetStarter]);

    const handleKeyDown = useCallback(
      (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
        if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
          e.preventDefault();
          onRunTests();
          return;
        }

        if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'f') {
          e.preventDefault();
          handleFormatCode();
          return;
        }

        const target = e.currentTarget;
        const start = target.selectionStart;
        const end = target.selectionEnd;
        const stroke = applyIdeKeyStroke(currentCode, start, end, e.key, e.shiftKey);
        if (!stroke.handled) return;

        e.preventDefault();
        if (stroke.nextCode !== currentCode) {
          onUpdateFile(activeFile, stroke.nextCode);
        }
        requestAnimationFrame(() => {
          if (!textareaRef.current) return;
          textareaRef.current.selectionStart = stroke.nextSelectionStart;
          textareaRef.current.selectionEnd = stroke.nextSelectionEnd;
          setCursor(computeCursorLineCol(stroke.nextCode, stroke.nextSelectionStart));
        });
      },
      [activeFile, currentCode, handleFormatCode, onRunTests, onUpdateFile]
    );

    const highlightedLines = useMemo(
      () => codeLines.map((ln) => tokenizeCodeLine(ln)),
      [codeLines]
    );

    const problems = useMemo<UnifiedProblem[]>(() => {
      const items: UnifiedProblem[] = [];

      for (const diag of diagnostics) {
        items.push({
          id: `comp-${diag.file}-${diag.line}-${diag.column}-${diag.code}`,
          file: diag.file,
          line: diag.line,
          col: diag.column,
          severity: diag.category,
          code: `TS${diag.code}`,
          message: diag.message,
        });
      }

      for (const [fname, content] of Object.entries(files)) {
        const live = analyzeTypeScriptReactCode(content, fname);
        for (const item of live) {
          items.push({
            id: `lint-${fname}-${item.line}-${item.col}-${item.code}`,
            file: fname,
            line: item.line,
            col: item.col,
            severity: item.severity,
            code: item.code,
            message: item.message,
            hint: item.hint,
          });
        }
      }

      return items;
    }, [diagnostics, files]);

    const errorCount = useMemo(
      () => problems.filter((p) => p.severity === 'error').length,
      [problems]
    );
    const warningCount = useMemo(
      () => problems.filter((p) => p.severity === 'warning').length,
      [problems]
    );

    const modifiedDiffs = useMemo<Array<{ file: string; diff: IdeDiffSummary }>>(() => {
      const changed: Array<{ file: string; diff: IdeDiffSummary }> = [];
      for (const fname of fileList) {
        const base = baselineFiles[fname] ?? '';
        const curr = files[fname] ?? '';
        const diff = computeLineDiffSummary(base, curr);
        if (diff.modified) {
          changed.push({ file: fname, diff });
        }
      }
      return changed;
    }, [baselineFiles, fileList, files]);

    const searchMatches = useMemo<SearchMatch[]>(() => {
      const q = searchTerm.trim().toLowerCase();
      if (!q) return [];
      const matches: SearchMatch[] = [];
      for (const fname of fileList) {
        const lines = (files[fname] || '').split('\n');
        for (let idx = 0; idx < lines.length; idx += 1) {
          const ln = lines[idx]!;
          const pos = ln.toLowerCase().indexOf(q);
          if (pos !== -1) {
            matches.push({
              file: fname,
              line: idx + 1,
              col: pos + 1,
              preview: ln.trim() || '(línea vacía)',
            });
            if (matches.length >= 40) return matches;
          }
        }
      }
      return matches;
    }, [fileList, files, searchTerm]);

    const getFileBadge = (fname: string) => {
      if (fname.endsWith('.tsx') || fname.endsWith('.jsx')) {
        return { label: 'TSX', color: 'text-cyan-300 bg-cyan-950/50' };
      }
      if (fname.endsWith('.test.ts') || fname.includes('spec') || fname.includes('test')) {
        return { label: 'TEST', color: 'text-violet-300 bg-violet-950/50' };
      }
      if (fname.endsWith('.ts')) {
        return { label: 'TS', color: 'text-blue-300 bg-blue-950/50' };
      }
      if (fname.endsWith('.json')) {
        return { label: '{}', color: 'text-amber-300 bg-amber-950/50' };
      }
      return { label: 'FILE', color: 'text-slate-300 bg-slate-800' };
    };

    const bottomPanelHeight = bottomExpanded
      ? '380px'
      : testOutput && !testOutput.passed
        ? '290px'
        : '230px';

    return (
      <div
        className={`rl-vscode-shell flex flex-col rounded-2xl overflow-hidden border border-[#2b3245] shadow-2xl bg-[#0b0f17] text-[#e2e8f0] font-sans ${className}`}
        style={{ minHeight: '560px' }}
      >
        {/* Top IDE Bar (RiffanTV themed, touch-safe on mobile) */}
        <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 bg-[#131824] border-b border-[#262e42] text-xs select-none">
          <div className="flex items-center gap-2 min-w-0">
            <button
              type="button"
              onClick={() => setSidebarOpen((v) => !v)}
              aria-label={sidebarOpen ? 'Ocultar explorador de archivos' : 'Mostrar explorador de archivos'}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#2d364d] bg-[#192030] px-2.5 py-1 text-[11px] font-medium text-slate-200 hover:border-violet-500/60 transition-colors"
            >
              <span>{sidebarOpen ? '◧' : '☰'}</span>
              <span className="hidden sm:inline">Archivos ({fileList.length})</span>
            </button>
            <span className="hidden md:inline font-mono text-[11px] text-slate-400 truncate">
              RiffanTV Studio IDE · TypeScript Strict
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
            <button
              type="button"
              onClick={handleFormatCode}
              title="Formatear indentación (Shift+Alt+F)"
              className="px-2.5 py-1 rounded-lg bg-[#192030] hover:bg-[#232c42] text-slate-200 border border-[#2d364d] transition-colors whitespace-nowrap"
            >
              Formatear
            </button>
            <button
              type="button"
              onClick={() => void handleCopyCode()}
              className="px-2.5 py-1 rounded-lg bg-[#192030] hover:bg-[#232c42] text-slate-200 border border-[#2d364d] transition-colors whitespace-nowrap"
            >
              {copiedNotice ? '✓ Copiado' : 'Copiar'}
            </button>
            {referenceFilesAvailable && onLoadReference && (
              <button
                type="button"
                onClick={onLoadReference}
                className="px-2.5 py-1 rounded-lg bg-amber-950/60 border border-amber-500/40 text-amber-200 hover:bg-amber-900/50 transition-colors whitespace-nowrap"
              >
                Solución Ref.
              </button>
            )}
            {onResetStarter && (
              <button
                type="button"
                onClick={handleResetAndRebaseline}
                className="px-2.5 py-1 rounded-lg bg-[#192030] hover:bg-[#232c42] text-slate-200 border border-[#2d364d] transition-colors whitespace-nowrap"
              >
                Reiniciar
              </button>
            )}
          </div>
        </div>

        {/* Main IDE Body (Responsive Activity Rail + Collapsible Explorer + Full-Width Editor) */}
        <div className="relative flex flex-1 overflow-hidden" style={{ minHeight: '380px' }}>
          {/* Desktop Activity Rail */}
          <div className="hidden md:flex w-11 bg-[#101520] border-r border-[#262e42] flex-col items-center justify-between py-2.5 select-none shrink-0">
            <div className="flex flex-col items-center gap-2 text-slate-400">
              {(
                [
                  { id: 'explorer', label: 'Explorador de archivos', icon: '📁' },
                  { id: 'search', label: 'Buscar en workspace', icon: '🔍' },
                  { id: 'git', label: 'Control de cambios', icon: '🌿' },
                  { id: 'tests', label: 'Suite de tests', icon: '🧪' },
                ] as const
              ).map((item) => {
                const isActive = sidebarOpen && activeSidebarView === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    aria-label={item.label}
                    title={item.label}
                    onClick={() => {
                      if (activeSidebarView === item.id) setSidebarOpen((v) => !v);
                      else {
                        setActiveSidebarView(item.id);
                        setSidebarOpen(true);
                      }
                    }}
                    className={`relative p-2 rounded-lg transition-colors ${
                      isActive
                        ? 'text-white bg-violet-600/25 ring-1 ring-violet-500/60'
                        : 'hover:text-white hover:bg-white/5'
                    }`}
                  >
                    {item.icon}
                    {item.id === 'git' && modifiedDiffs.length > 0 && (
                      <span className="absolute -top-1 -right-1 flex h-3.5 w-3.5 items-center justify-center rounded-full bg-violet-500 text-[9px] text-white font-bold">
                        {modifiedDiffs.length}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Collapsible Side Bar (Overlays cleanly on mobile < md, docks cleanly on desktop) */}
          {sidebarOpen && (
            <div className="absolute inset-y-0 left-0 z-20 w-64 md:static md:w-56 bg-[#101520] border-r border-[#262e42] flex flex-col text-xs shrink-0 shadow-2xl md:shadow-none">
              <div className="flex items-center justify-between px-3 py-2 border-b border-[#262e42] font-semibold text-[11px] uppercase tracking-wider text-slate-400 select-none">
                <span>
                  {activeSidebarView === 'explorer'
                    ? 'Archivos'
                    : activeSidebarView === 'search'
                      ? 'Buscar'
                      : activeSidebarView === 'git'
                        ? 'Cambios'
                        : 'Testing'}
                </span>
                <button
                  type="button"
                  aria-label="Cerrar barra lateral"
                  onClick={() => setSidebarOpen(false)}
                  className="hover:text-white text-slate-400 px-1.5 py-0.5 rounded"
                >
                  ✕
                </button>
              </div>

              {activeSidebarView === 'explorer' && (
                <div className="p-2 space-y-1 overflow-y-auto flex-1">
                  {fileList.map((fname) => {
                    const badge = getFileBadge(fname);
                    const isSelected = activeFile === fname;
                    const isModified = modifiedDiffs.some((m) => m.file === fname);
                    return (
                      <button
                        key={fname}
                        type="button"
                        onClick={() => {
                          onSelectFile(fname);
                          if (typeof window !== 'undefined' && window.innerWidth < 768) {
                            setSidebarOpen(false);
                          }
                        }}
                        className={`w-full flex items-center justify-between px-2.5 py-2 rounded-lg text-left transition-colors font-mono text-[11px] ${
                          isSelected
                            ? 'bg-violet-600/20 text-white ring-1 ring-violet-500/50 font-semibold'
                            : 'text-slate-300 hover:bg-[#192030] hover:text-white'
                        }`}
                      >
                        <span className="truncate pr-2">
                          {fname}
                          {isModified ? ' *' : ''}
                        </span>
                        <span className={`text-[9px] px-1.5 py-0.5 rounded font-bold shrink-0 ${badge.color}`}>
                          {badge.label}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}

              {activeSidebarView === 'search' && (
                <div className="p-2.5 space-y-2.5 overflow-y-auto flex-1">
                  <input
                    type="search"
                    aria-label="Buscar texto en archivos del editor"
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                    placeholder="Buscar símbolo o texto..."
                    className="w-full rounded-lg bg-[#0b0f17] border border-[#262e42] px-2.5 py-1.5 text-[11px] text-slate-100 focus:border-violet-500 focus:outline-none"
                  />
                  {!searchTerm.trim() ? (
                    <p className="text-[11px] text-slate-400">
                      Escribe un término para buscar en todos los archivos.
                    </p>
                  ) : searchMatches.length === 0 ? (
                    <p className="text-[11px] text-slate-400">Sin coincidencias para "{searchTerm}".</p>
                  ) : (
                    <div className="space-y-1">
                      {searchMatches.map((m, idx) => (
                        <button
                          key={`${m.file}-${m.line}-${idx}`}
                          type="button"
                          onClick={() => handleNavigateToLocation(m.file, m.line, m.col)}
                          className="w-full text-left p-2 rounded-lg bg-[#161c2a] hover:bg-[#1d2538] border border-[#262e42] space-y-0.5"
                        >
                          <div className="flex justify-between text-[10px] font-mono text-cyan-300">
                            <span className="truncate">{m.file}</span>
                            <span>L{m.line}</span>
                          </div>
                          <div className="text-[10px] font-mono text-slate-300 truncate">{m.preview}</div>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {activeSidebarView === 'git' && (
                <div className="p-2.5 space-y-2.5 overflow-y-auto flex-1">
                  {modifiedDiffs.length === 0 ? (
                    <div className="text-[11px] text-slate-400 leading-relaxed">
                      Sin cambios locales respecto al punto inicial.
                    </div>
                  ) : (
                    <div className="space-y-2">
                      {modifiedDiffs.map(({ file, diff }) => (
                        <div
                          key={file}
                          className="rounded-lg border border-[#262e42] bg-[#161c2a] p-2 space-y-1.5"
                        >
                          <div className="flex items-center justify-between gap-1">
                            <button
                              type="button"
                              onClick={() => onSelectFile(file)}
                              className="text-[11px] font-mono text-slate-100 hover:underline truncate"
                            >
                              {file}
                            </button>
                            <span className="text-[10px] font-mono shrink-0">
                              <span className="text-emerald-400">+{diff.addedLines}</span>{' '}
                              <span className="text-red-400">-{diff.removedLines}</span>
                            </span>
                          </div>
                          <button
                            type="button"
                            onClick={() => onUpdateFile(file, baselineFiles[file] ?? '')}
                            className="w-full py-1 rounded bg-[#232c42] hover:bg-[#2c3752] text-[10px] text-slate-200"
                          >
                            Revertir archivo
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {activeSidebarView === 'tests' && (
                <div className="p-3 space-y-2.5 text-xs">
                  <div className="p-2.5 bg-[#161c2a] rounded-lg border border-[#262e42] space-y-1">
                    <div className="text-[11px] text-violet-300 font-mono">suite.test.ts</div>
                    <div className="text-[11px] text-slate-400">
                      {testOutput ? `${testOutput.passedCount}/${testOutput.count} pruebas pasadas` : 'Listo para ejecutar'}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={onRunTests}
                    disabled={runningTests}
                    className="w-full py-2 bg-violet-600 hover:bg-violet-500 text-white font-semibold rounded-lg text-xs transition-colors"
                  >
                    {runningTests ? 'Ejecutando...' : '▶ Correr Suite'}
                  </button>
                </div>
              )}
            </div>
          )}

          {/* Editor Column */}
          <div className="flex-1 flex flex-col bg-[#0b0f17] overflow-hidden min-w-0">
            {/* File Tabs + Run CTA Bar */}
            <div className="flex items-center justify-between gap-2 bg-[#101520] border-b border-[#262e42] px-2 py-1 select-none">
              {/* Mobile Quick File Switcher + Scrollable Tabs */}
              <div className="flex items-center gap-1 overflow-x-auto no-scrollbar min-w-0">
                {fileList.map((fname) => {
                  const isSelected = activeFile === fname;
                  const badge = getFileBadge(fname);
                  const isModified = modifiedDiffs.some((m) => m.file === fname);
                  return (
                    <button
                      key={fname}
                      type="button"
                      onClick={() => onSelectFile(fname)}
                      className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg font-mono text-xs transition-colors whitespace-nowrap shrink-0 ${
                        isSelected
                          ? 'bg-[#192030] text-white ring-1 ring-violet-500/60 font-semibold'
                          : 'text-slate-400 hover:text-slate-200 hover:bg-white/5'
                      }`}
                    >
                      <span className={`text-[9px] px-1 rounded ${badge.color}`}>{badge.label}</span>
                      <span>{fname}</span>
                      {isModified && (
                        <span className="w-1.5 h-1.5 rounded-full bg-cyan-400" title="Cambios sin guardar" />
                      )}
                    </button>
                  );
                })}
              </div>

              <button
                type="button"
                onClick={onRunTests}
                disabled={runningTests}
                data-testid="ide-run-tests-btn"
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-gradient-to-r from-[#7C3AED] to-[#3B82F6] hover:opacity-95 text-white text-xs font-semibold shadow-md transition-opacity disabled:opacity-50 whitespace-nowrap shrink-0"
              >
                <span>▶</span>
                <span>{runningTests ? 'Corriendo...' : 'Run Tests'}</span>
              </button>
            </div>

            {/* Syntax-Highlighted Editor Surface (100% Native Touch & Desktop Keyboard Compatible) */}
            <div className="flex-1 flex overflow-hidden relative min-h-[260px] bg-[#090d14]">
              <div
                ref={gutterRef}
                className="w-11 bg-[#0c111b] border-r border-[#262e42] select-none text-right pr-2.5 pt-3 font-mono text-xs text-slate-600 overflow-hidden shrink-0"
              >
                {Array.from({ length: Math.max(15, lineCount) }).map((_, idx) => {
                  const ln = idx + 1;
                  const hasError = problems.some(
                    (p) => p.file === activeFile && p.line === ln && p.severity === 'error'
                  );
                  return (
                    <div
                      key={ln}
                      style={{ height: '24px', lineHeight: '24px' }}
                      className={
                        hasError
                          ? 'text-red-400 font-bold'
                          : cursor.line === ln
                            ? 'text-slate-200 font-semibold'
                            : ''
                      }
                    >
                      {ln}
                    </div>
                  );
                })}
              </div>

              <div className="relative flex-1 overflow-hidden bg-[#090d14]">
                <pre
                  ref={highlightRef}
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 overflow-hidden m-0 p-3 font-mono text-xs whitespace-pre"
                  style={{
                    lineHeight: '24px',
                    tabSize: 2,
                    letterSpacing: 'normal',
                    wordSpacing: 'normal',
                  }}
                >
                  {highlightedLines.map((tokens, idx) => (
                    <div
                      key={idx}
                      style={{ height: '24px', lineHeight: '24px' }}
                      className={cursor.line === idx + 1 ? 'bg-white/[0.03]' : ''}
                    >
                      {tokens.length === 0
                        ? '\u200B'
                        : tokens.map((tok, tIdx) => (
                            <span key={tIdx} className={TOKEN_CLASSES[tok.type] || 'text-[#e2e8f0]'}>
                              {tok.value}
                            </span>
                          ))}
                    </div>
                  ))}
                </pre>

                <textarea
                  ref={textareaRef}
                  aria-label={`Editor VS Code ${activeFile}`}
                  value={currentCode}
                  wrap="off"
                  onChange={(e) => {
                    onUpdateFile(activeFile, e.target.value);
                    updateCursorFromTarget(e.currentTarget, e.target.value);
                  }}
                  onKeyDown={handleKeyDown}
                  onKeyUp={(e) => updateCursorFromTarget(e.currentTarget)}
                  onClick={(e) => updateCursorFromTarget(e.currentTarget)}
                  onSelect={(e) => updateCursorFromTarget(e.currentTarget)}
                  onScroll={handleScrollSync}
                  spellCheck={false}
                  autoCapitalize="off"
                  autoCorrect="off"
                  className="relative z-10 w-full h-full p-3 m-0 bg-transparent font-mono text-xs text-transparent caret-[#4CC9F0] selection:bg-violet-500/35 resize-none focus:outline-none overflow-auto border-0 whitespace-pre"
                  style={{
                    lineHeight: '24px',
                    tabSize: 2,
                    letterSpacing: 'normal',
                    wordSpacing: 'normal',
                    WebkitTextFillColor: 'transparent',
                  }}
                />
              </div>
            </div>

            {/* Bottom Integrated Test / Terminal / Problems Panel */}
            <div
              className="border-t border-[#262e42] bg-[#101520] flex flex-col transition-[height] duration-150"
              style={{ height: bottomPanelHeight }}
            >
              <div className="flex items-center justify-between gap-2 border-b border-[#262e42] px-3 py-1.5 bg-[#131824] text-xs select-none">
                <div className="flex items-center gap-3 overflow-x-auto no-scrollbar min-w-0">
                  <button
                    type="button"
                    onClick={() => setActiveBottomTab('tests')}
                    className={`font-semibold pb-1 border-b-2 text-[11px] whitespace-nowrap shrink-0 transition-colors ${
                      activeBottomTab === 'tests'
                        ? 'border-cyan-400 text-white'
                        : 'border-transparent text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    TESTS {testOutput ? `(${testOutput.passedCount}/${testOutput.count})` : ''}
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveBottomTab('terminal')}
                    className={`font-semibold pb-1 border-b-2 text-[11px] whitespace-nowrap shrink-0 transition-colors ${
                      activeBottomTab === 'terminal'
                        ? 'border-cyan-400 text-white'
                        : 'border-transparent text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    TERMINAL {logs.length > 0 ? `(${logs.length})` : ''}
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveBottomTab('problems')}
                    className={`font-semibold pb-1 border-b-2 text-[11px] whitespace-nowrap shrink-0 transition-colors ${
                      activeBottomTab === 'problems'
                        ? 'border-cyan-400 text-white'
                        : 'border-transparent text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    PROBLEMAS ({problems.length})
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => setBottomExpanded((v) => !v)}
                  aria-label={bottomExpanded ? 'Contraer panel inferior' : 'Expandir panel inferior'}
                  className="text-[11px] font-mono text-slate-400 hover:text-white px-2 py-0.5 rounded bg-[#192030] border border-[#262e42] shrink-0"
                >
                  {bottomExpanded ? '▼ Compactar' : '▲ Expandir'}
                </button>
              </div>

              <div className="flex-1 p-3 pb-8 font-mono text-xs overflow-y-auto bg-[#0b0f17]">
                {activeBottomTab === 'tests' && (
                  <div className="space-y-2.5">
                    {testOutput && testOutput.tests.length > 0 && (
                      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#262e42] pb-2">
                        <div
                          className={`flex items-center gap-1.5 font-bold text-xs ${
                            testOutput.passed ? 'text-emerald-400' : 'text-red-400'
                          }`}
                        >
                          <span>{testOutput.passed ? '✓ PASS' : '✗ FAIL'}</span>
                          <span>
                            {testOutput.passedCount}/{testOutput.count} pruebas pasadas
                          </span>
                        </div>
                        <AssessmentModeToggle
                          mode={testViewMode}
                          onChangeMode={setTestViewMode}
                          compact
                        />
                      </div>
                    )}

                    {runningTests ? (
                      <div className="text-cyan-300 py-2">
                        Compilando y ejecutando suite Vitest en sandbox aislado...
                      </div>
                    ) : testOutput ? (
                      testViewMode === 'slide' && testOutput.tests.length > 0 ? (
                        <SlideDeckContainer
                          items={testOutput.tests}
                          activeIndex={activeTestSlideIdx}
                          onChangeIndex={setActiveTestSlideIdx}
                          getStatus={(t) => (t.passed ? 'passed' : 'failed')}
                          itemLabel="Test"
                          compact
                          renderItem={(t, idx) => (
                            <div className="rounded-xl border border-[#262e42] bg-[#131824] p-3 space-y-2">
                              <div className="flex items-center justify-between gap-2">
                                <span
                                  className={`text-xs font-bold font-mono px-2 py-0.5 rounded ${
                                    t.passed
                                      ? 'text-emerald-300 bg-emerald-950/60 border border-emerald-700/40'
                                      : 'text-red-300 bg-red-950/60 border border-red-700/40'
                                  }`}
                                >
                                  {t.passed ? '✓ PASS' : '✗ FAIL'}
                                </span>
                                <span className="font-mono text-[10px] text-slate-400">
                                  Test #{idx + 1}
                                </span>
                              </div>
                              <div className="text-xs font-sans font-semibold text-slate-100 break-words">
                                {t.name}
                              </div>
                              {t.message && (
                                <div className="p-2.5 rounded-lg bg-[#090d14] border border-red-900/40 font-mono text-[11px] text-red-300 whitespace-pre-wrap break-words leading-relaxed max-h-48 overflow-y-auto">
                                  {t.message}
                                </div>
                              )}
                            </div>
                          )}
                        />
                      ) : (
                        <div className="space-y-1.5 pr-1">
                          {testOutput.tests.map((t, idx) => (
                            <div
                              key={idx}
                              className={`flex items-start gap-2 p-2 rounded-lg border border-[#232938] ${
                                t.passed ? 'bg-[#0e161f] text-emerald-300' : 'bg-[#181116] text-red-300'
                              }`}
                            >
                              <span className="font-bold text-xs shrink-0">{t.passed ? '✓' : '✗'}</span>
                              <div className="min-w-0 flex-1">
                                <div className="text-xs font-sans font-semibold break-words">{t.name}</div>
                                {t.message && (
                                  <div className="text-[11px] text-slate-300 mt-1 whitespace-pre-wrap break-words font-mono">
                                    {t.message}
                                  </div>
                                )}
                              </div>
                            </div>
                          ))}
                        </div>
                      )
                    ) : (
                      <div className="text-slate-400 font-sans py-2">
                        Pulsa <strong className="text-slate-200">Run Tests</strong> (o Ctrl+Enter) para compilar y validar tu código en el sandbox.
                      </div>
                    )}
                  </div>
                )}

                {activeBottomTab === 'terminal' && (
                  <div className="space-y-1 text-slate-300 break-words">
                    <div className="text-emerald-400">$ vitest run suite.test.ts</div>
                    {logs.length === 0 ? (
                      <div className="text-slate-400">
                        {testOutput
                          ? `Resumen: ${testOutput.passedCount}/${testOutput.count} aserciones completadas.`
                          : 'Sin salida de consola todavía.'}
                      </div>
                    ) : (
                      logs.map((entry) => (
                        <div
                          key={entry.id}
                          className={
                            entry.level === 'error'
                              ? 'text-red-300'
                              : entry.level === 'warn'
                                ? 'text-amber-300'
                                : entry.level === 'info'
                                  ? 'text-cyan-300'
                                  : 'text-slate-300'
                          }
                        >
                          [{entry.level}] {entry.text}
                        </div>
                      ))
                    )}
                  </div>
                )}

                {activeBottomTab === 'problems' && (
                  <div className="space-y-1.5">
                    {problems.length === 0 ? (
                      <div className="text-emerald-300">
                        ✓ Sin errores sintácticos, violaciones de Hooks ni fugas TypeScript.
                      </div>
                    ) : (
                      problems.map((prob) => (
                        <button
                          key={prob.id}
                          type="button"
                          onClick={() => handleNavigateToLocation(prob.file, prob.line, prob.col)}
                          className="w-full text-left p-2 rounded-lg bg-[#131824] hover:bg-[#192030] border border-[#262e42] space-y-0.5 transition-colors"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span
                              className={`break-words ${
                                prob.severity === 'error' ? 'text-red-300 font-semibold' : 'text-amber-300 font-semibold'
                              }`}
                            >
                              {prob.severity === 'error' ? '⊗' : '⚠'} [{prob.code}] {prob.message}
                            </span>
                            <span className="text-[10px] text-slate-400 shrink-0">
                              {prob.file}:{prob.line}:{prob.col}
                            </span>
                          </div>
                          {prob.hint && (
                            <div className="text-[11px] text-slate-400 pl-3 font-sans">Sugerencia: {prob.hint}</div>
                          )}
                        </button>
                      ))
                    )}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* Bottom Status Bar (RiffanTV Brand Accent Gradient) */}
        <div className="flex items-center justify-between gap-2 px-3 py-1.5 bg-gradient-to-r from-[#5B21B6] via-[#4F46E5] to-[#2563EB] text-white text-[11px] font-sans select-none">
          <div className="flex items-center gap-3 min-w-0">
            <span className="font-semibold truncate">
              main{modifiedDiffs.length > 0 ? '*' : ''}
            </span>
            <button
              type="button"
              onClick={() => setActiveBottomTab('problems')}
              className="hover:underline flex items-center gap-1.5 shrink-0"
              title="Ver panel de problemas"
            >
              <span>⊗ {errorCount}</span>
              <span>⚠ {warningCount}</span>
            </button>
            <span className="hidden sm:inline truncate opacity-90">
              TypeScript Strict · Sandbox TSX
            </span>
          </div>

          <div className="flex items-center gap-2.5 font-mono text-[10px] tabular-nums shrink-0">
            <span>
              Ln {cursor.line}, Col {cursor.col}
            </span>
            <span className="hidden sm:inline">UTF-8</span>
          </div>
        </div>
      </div>
    );
  }
);
VsCodeIdeWorkspace.displayName = 'VsCodeIdeWorkspace';
