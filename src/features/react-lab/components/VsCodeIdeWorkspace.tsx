import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { CompilerDiagnostic, ConsoleLogEntry } from '../types';
import {
  analyzeTypeScriptReactCode,
  applyIdeKeyStroke,
  computeCursorLineCol,
  computeLineDiffSummary,
  formatBasicIndentation,
  type IdeDiffSummary,
} from '../utils/ideCodeAssistant';
import Editor from '@monaco-editor/react';
import type * as MonacoType from 'monaco-editor';
import { ensureMonacoConfigured, syncMonacoProjectModels } from '../engine/monacoSetup';
import { AssessmentModeToggle, SlideDeckContainer } from './AssessmentSlideListViewer';
import { tokenizeCodeLine } from './CodeViewer';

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
    const [sidebarOpen, setSidebarOpen] = useState(true);
    const [activeBottomTab, setActiveBottomTab] = useState<'terminal' | 'tests' | 'problems'>('tests');
    const [activeSidebarView, setActiveSidebarView] = useState<'explorer' | 'search' | 'git' | 'tests'>('explorer');
    const [searchTerm, setSearchTerm] = useState('');
    const [copiedNotice, setCopiedNotice] = useState(false);
    const [cursor, setCursor] = useState<{ line: number; col: number }>({ line: 1, col: 1 });
    const [baselineFiles, setBaselineFiles] = useState<Record<string, string>>(() => ({ ...files }));
    const [editorEngine, setEditorEngine] = useState<'monaco' | 'lite'>(() => {
      if (typeof window === 'undefined') return 'lite';
      return ensureMonacoConfigured() ? 'monaco' : 'lite';
    });
    const [testViewMode, setTestViewMode] = useState<'slide' | 'list'>('slide');
    const [activeTestSlideIdx, setActiveTestSlideIdx] = useState<number>(0);

    const textareaRef = useRef<HTMLTextAreaElement | null>(null);
    const highlightRef = useRef<HTMLPreElement | null>(null);
    const gutterRef = useRef<HTMLDivElement | null>(null);
    const pendingJumpRef = useRef<{ file: string; line: number; col: number } | null>(null);
    const monacoEditorRef = useRef<MonacoType.editor.IStandaloneCodeEditor | null>(null);
    const monacoApiRef = useRef<typeof MonacoType | null>(null);

    const fileList = useMemo(() => Object.keys(files), [files]);
    const currentCode = files[activeFile] || '';
    const codeLines = useMemo(() => currentCode.split('\n'), [currentCode]);
    const lineCount = codeLines.length;

    // Reset baseline snapshot automatically when switching challenges (test spec or file keys change)
    const workspaceSignature = `${fileList.join('|')}::${files['suite.test.ts'] || ''}`;
    const lastSignatureRef = useRef<string>(workspaceSignature);
    useEffect(() => {
      if (lastSignatureRef.current !== workspaceSignature) {
        lastSignatureRef.current = workspaceSignature;
        setBaselineFiles({ ...files });
        setCursor({ line: 1, col: 1 });
      }
    }, [files, workspaceSignature]);

    // Keep Monaco models synchronized across all project files
    useEffect(() => {
      syncMonacoProjectModels(files);
    }, [files]);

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
          if (editorEngine === 'monaco' && monacoEditorRef.current) {
            monacoEditorRef.current.revealPositionInCenter({ lineNumber: pending.line, column: pending.col });
            monacoEditorRef.current.setPosition({ lineNumber: pending.line, column: pending.col });
            monacoEditorRef.current.focus();
            setCursor({ line: pending.line, col: pending.col });
          } else {
            jumpToLocationInTextarea(files[activeFile] || '', pending.line, pending.col);
          }
        });
      }
    }, [activeFile, editorEngine, files, jumpToLocationInTextarea]);

    const handleNavigateToLocation = useCallback(
      (targetFile: string, line: number, col: number) => {
        if (targetFile === activeFile) {
          if (editorEngine === 'monaco' && monacoEditorRef.current) {
            monacoEditorRef.current.revealPositionInCenter({ lineNumber: line, column: col });
            monacoEditorRef.current.setPosition({ lineNumber: line, column: col });
            monacoEditorRef.current.focus();
            setCursor({ line, col });
          } else {
            jumpToLocationInTextarea(currentCode, line, col);
          }
        } else {
          pendingJumpRef.current = { file: targetFile, line, col };
          onSelectFile(targetFile);
        }
      },
      [activeFile, currentCode, editorEngine, jumpToLocationInTextarea, onSelectFile]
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
        setBaselineFiles(prev => ({ ...prev }));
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

    // Syntax-highlighted rows aligned 1:1 with textarea
    const highlightedLines = useMemo(
      () => codeLines.map(ln => tokenizeCodeLine(ln)),
      [codeLines]
    );

    // Combined live TypeScript/React linter + compiler diagnostics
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
      () => problems.filter(p => p.severity === 'error').length,
      [problems]
    );
    const warningCount = useMemo(
      () => problems.filter(p => p.severity === 'warning').length,
      [problems]
    );

    // Synchronize squiggles (error / warning markers) inside Monaco Editor
    useEffect(() => {
      if (!monacoApiRef.current || !monacoEditorRef.current) return;
      const monaco = monacoApiRef.current;
      const model = monacoEditorRef.current.getModel();
      if (!model) return;

      const fileProblems = problems.filter(p => p.file === activeFile);
      const markers: MonacoType.editor.IMarkerData[] = fileProblems.map(p => ({
        severity: p.severity === 'error' ? monaco.MarkerSeverity.Error : monaco.MarkerSeverity.Warning,
        startLineNumber: p.line,
        startColumn: Math.max(1, p.col),
        endLineNumber: p.line,
        endColumn: Math.max(2, p.col + 15),
        message: `[${p.code}] ${p.message}${p.hint ? ` (${p.hint})` : ''}`,
      }));

      monaco.editor.setModelMarkers(model, 'react-lab-linter', markers);
    }, [activeFile, problems]);

    // Source Control diff summaries vs baseline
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

    // Global Workspace Search across all files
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
        return { label: 'TSX', color: 'text-cyan-400 bg-cyan-950/40' };
      }
      if (fname.endsWith('.test.ts') || fname.includes('spec') || fname.includes('test')) {
        return { label: 'TEST', color: 'text-purple-400 bg-purple-950/40' };
      }
      if (fname.endsWith('.ts')) {
        return { label: 'TS', color: 'text-blue-400 bg-blue-950/40' };
      }
      if (fname.endsWith('.json')) {
        return { label: '{}', color: 'text-amber-400 bg-amber-950/40' };
      }
      return { label: 'FILE', color: 'text-gray-400 bg-gray-800' };
    };

    return (
      <div
        className={`rl-vscode-shell flex flex-col rounded-2xl overflow-hidden border border-[#2b3245] shadow-2xl bg-[#0f131a] text-[#cccccc] font-sans ${className}`}
        style={{ minHeight: '600px' }}
      >
        {/* Top Window Chrome */}
        <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-1.5 bg-[#181c25] border-b border-[#2b3245] text-xs select-none">
          <div className="flex items-center gap-2">
            <span className="w-3 h-3 rounded-full bg-[#ff5f56]" />
            <span className="w-3 h-3 rounded-full bg-[#ffbd2e]" />
            <span className="w-3 h-3 rounded-full bg-[#27c93f]" />
            <span className="ml-2 font-mono text-[11px] text-gray-400 hidden sm:inline">
              Visual Studio Code — Engineering Lab [React 19]
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
            <button
              type="button"
              onClick={() => setEditorEngine(e => (e === 'monaco' ? 'lite' : 'monaco'))}
              title={editorEngine === 'monaco' ? 'Cambiar a editor ligero con textarea' : 'Cambiar a Monaco Editor real'}
              className="px-2 py-0.5 rounded bg-[#1e2536] hover:bg-[#2b354d] text-cyan-300 border border-cyan-800/40 font-mono text-[10px] transition-colors flex items-center gap-1"
            >
              <span>{editorEngine === 'monaco' ? '⚡ Monaco' : '📝 Lite'}</span>
            </button>
            <button
              type="button"
              onClick={handleFormatCode}
              title="Formatear indentación (Shift+Alt+F)"
              className="px-2 py-0.5 rounded bg-[#232938] hover:bg-[#2d3548] text-gray-200 border border-[#323b4f] transition-colors"
            >
              Formatear
            </button>
            <button
              type="button"
              onClick={() => void handleCopyCode()}
              className="px-2 py-0.5 rounded bg-[#232938] hover:bg-[#2d3548] text-gray-200 border border-[#323b4f] transition-colors"
            >
              {copiedNotice ? '✓ Copiado' : 'Copiar'}
            </button>
            {referenceFilesAvailable && onLoadReference && (
              <button
                type="button"
                onClick={onLoadReference}
                className="px-2 py-0.5 rounded bg-amber-950/60 border border-amber-500/40 text-amber-200 hover:bg-amber-900/50 transition-colors"
              >
                Cargar Ref Solution
              </button>
            )}
            {onResetStarter && (
              <button
                type="button"
                onClick={handleResetAndRebaseline}
                className="px-2 py-0.5 rounded bg-gray-800 hover:bg-gray-700 text-gray-200 transition-colors"
              >
                Reiniciar Starter
              </button>
            )}
          </div>
        </div>

        {/* Main IDE Body (Activity Bar + Sidebar + Editor) */}
        <div className="flex flex-1 overflow-hidden" style={{ minHeight: '420px' }}>
          {/* Left Activity Bar */}
          <div className="w-12 bg-[#141820] border-r border-[#2b3245] flex flex-col items-center justify-between py-3 select-none shrink-0">
            <div className="flex flex-col items-center gap-3 text-gray-400">
              <button
                type="button"
                aria-label="Explorador de archivos"
                title="Explorer (Archivos)"
                onClick={() => {
                  if (activeSidebarView === 'explorer') setSidebarOpen(v => !v);
                  else {
                    setActiveSidebarView('explorer');
                    setSidebarOpen(true);
                  }
                }}
                className={`p-1.5 rounded-lg transition-colors ${
                  sidebarOpen && activeSidebarView === 'explorer'
                    ? 'text-white bg-blue-600/30 border-l-2 border-blue-500'
                    : 'hover:text-white'
                }`}
              >
                📁
              </button>
              <button
                type="button"
                aria-label="Buscar en workspace"
                title="Buscar en archivos"
                onClick={() => {
                  if (activeSidebarView === 'search') setSidebarOpen(v => !v);
                  else {
                    setActiveSidebarView('search');
                    setSidebarOpen(true);
                  }
                }}
                className={`p-1.5 rounded-lg transition-colors ${
                  sidebarOpen && activeSidebarView === 'search'
                    ? 'text-white bg-blue-600/30 border-l-2 border-blue-500'
                    : 'hover:text-white'
                }`}
              >
                🔍
              </button>
              <button
                type="button"
                aria-label="Control de código fuente"
                title="Control de código fuente (Git Diff)"
                onClick={() => {
                  if (activeSidebarView === 'git') setSidebarOpen(v => !v);
                  else {
                    setActiveSidebarView('git');
                    setSidebarOpen(true);
                  }
                }}
                className={`p-1.5 rounded-lg transition-colors relative ${
                  sidebarOpen && activeSidebarView === 'git'
                    ? 'text-white bg-blue-600/30 border-l-2 border-blue-500'
                    : 'hover:text-white'
                }`}
              >
                🌿
                {modifiedDiffs.length > 0 && (
                  <span className="absolute -top-1 -right-1 flex h-3.5 w-3.5 items-center justify-center rounded-full bg-blue-500 text-[9px] text-white font-bold">
                    {modifiedDiffs.length}
                  </span>
                )}
              </button>
              <button
                type="button"
                aria-label="Explorador de tests Vitest"
                title="Test Explorer (Vitest)"
                onClick={() => {
                  if (activeSidebarView === 'tests') setSidebarOpen(v => !v);
                  else {
                    setActiveSidebarView('tests');
                    setSidebarOpen(true);
                  }
                }}
                className={`p-1.5 rounded-lg transition-colors ${
                  sidebarOpen && activeSidebarView === 'tests'
                    ? 'text-white bg-blue-600/30 border-l-2 border-blue-500'
                    : 'hover:text-white'
                }`}
              >
                🧪
              </button>
            </div>

            <button
              type="button"
              aria-label="Formatear documento activo"
              title="Formatear código"
              onClick={handleFormatCode}
              className="text-gray-400 hover:text-white text-sm p-1"
            >
              ✨
            </button>
          </div>

          {/* Side Bar */}
          {sidebarOpen && (
            <div className="w-56 bg-[#12161f] border-r border-[#2b3245] flex flex-col text-xs shrink-0">
              <div className="flex items-center justify-between px-3 py-2 border-b border-[#2b3245] font-semibold text-[11px] uppercase tracking-wider text-gray-400 select-none">
                <span>
                  {activeSidebarView === 'explorer'
                    ? 'Explorer'
                    : activeSidebarView === 'search'
                      ? 'Search'
                      : activeSidebarView === 'git'
                        ? 'Source Control'
                        : 'Testing'}
                </span>
                <button
                  type="button"
                  aria-label="Cerrar barra lateral"
                  onClick={() => setSidebarOpen(false)}
                  className="hover:text-white text-gray-500"
                >
                  ✕
                </button>
              </div>

              {activeSidebarView === 'explorer' && (
                <div className="p-2 space-y-1 overflow-y-auto flex-1">
                  <div className="text-[10px] uppercase font-bold text-gray-500 px-2 py-1 select-none">
                    ▼ REACT-LAB-PROJECT
                  </div>
                  {fileList.map(fname => {
                    const badge = getFileBadge(fname);
                    const isSelected = activeFile === fname;
                    const isModified = modifiedDiffs.some(m => m.file === fname);
                    return (
                      <button
                        key={fname}
                        type="button"
                        onClick={() => onSelectFile(fname)}
                        className={`w-full flex items-center justify-between px-2 py-1.5 rounded text-left transition-colors font-mono text-[11px] ${
                          isSelected
                            ? 'bg-[#1f2638] text-white border-l-2 border-blue-500 font-semibold'
                            : 'text-gray-400 hover:bg-[#181c25] hover:text-gray-200'
                        }`}
                      >
                        <span className="truncate pr-1">
                          {fname}
                          {isModified ? ' *' : ''}
                        </span>
                        <span className={`text-[9px] px-1 rounded font-bold ${badge.color}`}>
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
                    onChange={e => setSearchTerm(e.target.value)}
                    placeholder="Buscar símbolo o texto..."
                    className="w-full rounded bg-[#0d1017] border border-[#2b3245] px-2.5 py-1.5 text-[11px] text-gray-100 focus:border-blue-500 focus:outline-none"
                  />
                  {!searchTerm.trim() ? (
                    <p className="text-[11px] text-gray-500">
                      Escribe un término para buscar en todos los archivos del reto.
                    </p>
                  ) : searchMatches.length === 0 ? (
                    <p className="text-[11px] text-gray-500">Sin coincidencias para "{searchTerm}".</p>
                  ) : (
                    <div className="space-y-1">
                      <div className="text-[10px] text-gray-400">
                        {searchMatches.length} coincidencia(s):
                      </div>
                      {searchMatches.map((m, idx) => (
                        <button
                          key={`${m.file}-${m.line}-${idx}`}
                          type="button"
                          onClick={() => handleNavigateToLocation(m.file, m.line, m.col)}
                          className="w-full text-left p-1.5 rounded bg-[#181c25] hover:bg-[#1f2638] border border-[#2b3245] space-y-0.5"
                        >
                          <div className="flex justify-between text-[10px] font-mono text-blue-300">
                            <span>{m.file}</span>
                            <span>L{m.line}</span>
                          </div>
                          <div className="text-[10px] font-mono text-gray-300 truncate">{m.preview}</div>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {activeSidebarView === 'git' && (
                <div className="p-2.5 space-y-2.5 overflow-y-auto flex-1">
                  {modifiedDiffs.length === 0 ? (
                    <div className="text-[11px] text-gray-400 leading-relaxed">
                      Árbol de trabajo limpio. Edita cualquier archivo para ver el diff línea a línea.
                    </div>
                  ) : (
                    <div className="space-y-2">
                      <div className="text-[10px] font-semibold text-gray-400 uppercase">
                        Cambios ({modifiedDiffs.length})
                      </div>
                      {modifiedDiffs.map(({ file, diff }) => (
                        <div
                          key={file}
                          className="rounded border border-[#2b3245] bg-[#161a24] p-2 space-y-1.5"
                        >
                          <div className="flex items-center justify-between gap-1">
                            <button
                              type="button"
                              onClick={() => onSelectFile(file)}
                              className="text-[11px] font-mono text-gray-100 hover:underline truncate"
                            >
                              {file}
                            </button>
                            <span className="text-[10px] font-mono shrink-0">
                              <span className="text-emerald-400">+{diff.addedLines}</span>{' '}
                              <span className="text-red-400">-{diff.removedLines}</span>
                            </span>
                          </div>
                          <div className="max-h-28 overflow-y-auto space-y-0.5 font-mono text-[10px] bg-[#0d1017] p-1.5 rounded">
                            {diff.hunks.slice(0, 12).map((hunk, hIdx) => (
                              <div
                                key={hIdx}
                                className={`truncate ${
                                  hunk.kind === 'add' ? 'text-emerald-300' : 'text-red-300'
                                }`}
                              >
                                {hunk.kind === 'add' ? '+' : '-'} {hunk.line}
                              </div>
                            ))}
                          </div>
                          <button
                            type="button"
                            onClick={() => onUpdateFile(file, baselineFiles[file] ?? '')}
                            className="w-full py-1 rounded bg-[#232938] hover:bg-[#2d3548] text-[10px] text-gray-200"
                          >
                            Revertir este archivo
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {activeSidebarView === 'tests' && (
                <div className="p-3 space-y-2 text-xs">
                  <span className="font-semibold text-gray-300 block">Vitest Test Suite:</span>
                  <div className="p-2 bg-[#181c25] rounded border border-[#2b3245] space-y-1">
                    <div className="text-[11px] text-purple-300 font-mono">suite.test.ts</div>
                    <div className="text-[10px] text-gray-400">
                      {testOutput ? `${testOutput.passedCount}/${testOutput.count} pruebas pasadas` : 'Listo para ejecutar'}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={onRunTests}
                    disabled={runningTests}
                    className="w-full py-1.5 bg-blue-600 hover:bg-blue-700 text-white font-semibold rounded text-xs transition-colors"
                  >
                    {runningTests ? 'Ejecutando...' : '▶ Correr Suite'}
                  </button>
                </div>
              )}
            </div>
          )}

          {/* Editor Area */}
          <div className="flex-1 flex flex-col bg-[#0f131a] overflow-hidden min-w-0">
            {/* Editor Open Tabs */}
            <div className="flex items-center justify-between bg-[#12161f] border-b border-[#2b3245] overflow-x-auto no-scrollbar select-none">
              <div className="flex">
                {fileList.map(fname => {
                  const isSelected = activeFile === fname;
                  const badge = getFileBadge(fname);
                  const isModified = modifiedDiffs.some(m => m.file === fname);
                  return (
                    <button
                      key={fname}
                      type="button"
                      onClick={() => onSelectFile(fname)}
                      className={`flex items-center gap-2 px-3.5 py-2 border-r border-[#2b3245] font-mono text-xs transition-colors ${
                        isSelected
                          ? 'bg-[#0f131a] text-white border-t-2 border-t-blue-500 font-semibold'
                          : 'bg-[#141822] text-gray-400 hover:text-gray-200 hover:bg-[#161a26]'
                      }`}
                    >
                      <span className={`text-[10px] ${badge.color.split(' ')[0]}`}>{badge.label}</span>
                      <span>{fname}</span>
                      {isModified && (
                        <span className="w-2 h-2 rounded-full bg-blue-400 ml-0.5" title="Cambios sin guardar" />
                      )}
                    </button>
                  );
                })}
              </div>

              <div className="px-3 shrink-0">
                <button
                  type="button"
                  onClick={onRunTests}
                  disabled={runningTests}
                  className="inline-flex items-center gap-1.5 px-3 py-1 rounded bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold shadow transition-all disabled:opacity-50"
                >
                  <span>▶</span>
                  <span>{runningTests ? 'Corriendo...' : 'Run Tests'}</span>
                </button>
              </div>
            </div>

            {/* Editor Surface: Real Monaco Editor with Worker Language Services, falling back to Syntax Overlay + Textarea */}
            {editorEngine === 'monaco' ? (
              <div className="flex-1 flex overflow-hidden relative min-h-[260px] bg-[#090c12]">
                <Editor
                  height="100%"
                  path={activeFile.startsWith('/') ? activeFile : `/${activeFile}`}
                  defaultLanguage={
                    activeFile.endsWith('.json')
                      ? 'json'
                      : activeFile.endsWith('.html')
                        ? 'html'
                        : activeFile.endsWith('.css')
                          ? 'css'
                          : 'typescript'
                  }
                  value={currentCode}
                  theme="rl-oled-dark"
                  onChange={value => {
                    onUpdateFile(activeFile, value ?? '');
                  }}
                  onMount={(editor, monaco) => {
                    monacoEditorRef.current = editor;
                    monacoApiRef.current = monaco;
                    syncMonacoProjectModels(files);

                    editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.Enter, () => {
                      onRunTests();
                    });
                    editor.addCommand(
                      monaco.KeyMod.Shift | monaco.KeyMod.Alt | monaco.KeyCode.KeyF,
                      () => {
                        handleFormatCode();
                      }
                    );
                    editor.onDidChangeCursorPosition(e => {
                      setCursor({ line: e.position.lineNumber, col: e.position.column });
                    });
                  }}
                  options={{
                    fontSize: 13,
                    lineHeight: 22,
                    tabSize: 2,
                    insertSpaces: true,
                    fontFamily: "'Fira Code', 'Cascadia Code', Menlo, Monaco, Consolas, monospace",
                    fontLigatures: true,
                    minimap: { enabled: false },
                    lineNumbers: 'on',
                    scrollBeyondLastLine: false,
                    wordWrap: 'off',
                    automaticLayout: true,
                    renderLineHighlight: 'all',
                    inlineSuggest: {
                      enabled: true,
                      mode: 'subword',
                    },
                    suggest: {
                      snippetsPreventQuickSuggestions: false,
                      showWords: false,
                      preview: true,
                    },
                    quickSuggestions: {
                      other: true,
                      comments: false,
                      strings: true,
                    },
                    padding: { top: 8, bottom: 8 },
                    smoothScrolling: true,
                    cursorBlinking: 'smooth',
                  }}
                />
              </div>
            ) : (
              <div className="flex-1 flex overflow-hidden relative min-h-[260px]">
                {/* Synchronized Line Numbers Gutter */}
                <div
                  ref={gutterRef}
                  className="w-12 bg-[#0d1017] border-r border-[#2b3245] select-none text-right pr-3 pt-3 font-mono text-xs text-gray-600 overflow-hidden shrink-0"
                >
                  {Array.from({ length: Math.max(15, lineCount) }).map((_, idx) => {
                    const ln = idx + 1;
                    const hasError = problems.some(
                      p => p.file === activeFile && p.line === ln && p.severity === 'error'
                    );
                    return (
                      <div
                        key={ln}
                        style={{ height: '24px', lineHeight: '24px' }}
                        className={
                          hasError
                            ? 'text-red-400 font-bold'
                            : cursor.line === ln
                              ? 'text-gray-200 font-semibold'
                              : ''
                        }
                      >
                        {ln}
                      </div>
                    );
                  })}
                </div>

                {/* Scroll-synchronized syntax highlighter + editable textarea */}
                <div className="relative flex-1 overflow-hidden bg-[#0f131a]">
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
                    onChange={e => {
                      onUpdateFile(activeFile, e.target.value);
                      updateCursorFromTarget(e.currentTarget, e.target.value);
                    }}
                    onKeyDown={handleKeyDown}
                    onKeyUp={e => updateCursorFromTarget(e.currentTarget)}
                    onClick={e => updateCursorFromTarget(e.currentTarget)}
                    onSelect={e => updateCursorFromTarget(e.currentTarget)}
                    onScroll={handleScrollSync}
                    spellCheck={false}
                    autoCapitalize="off"
                    autoCorrect="off"
                    className="relative z-10 w-full h-full p-3 m-0 bg-transparent font-mono text-xs text-transparent caret-[#f8fafc] selection:bg-blue-500/35 resize-none focus:outline-none overflow-auto border-0 whitespace-pre"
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
            )}

            {/* Bottom Integrated Terminal / Test / Problems Panel */}
            <div className="border-t border-[#2b3245] bg-[#12161f] flex flex-col" style={{ height: '235px' }}>
              <div className="flex items-center justify-between gap-4 border-b border-[#2b3245] px-3 py-1 bg-[#161a24] text-xs select-none">
                <div className="flex items-center gap-4 overflow-x-auto no-scrollbar">
                  <button
                    type="button"
                    onClick={() => setActiveBottomTab('tests')}
                    className={`font-semibold pb-1 border-b-2 text-[11px] whitespace-nowrap shrink-0 transition-colors ${
                      activeBottomTab === 'tests'
                        ? 'border-blue-500 text-white'
                        : 'border-transparent text-gray-400 hover:text-gray-200'
                    }`}
                  >
                    TEST RESULTS {testOutput ? `(${testOutput.passedCount}/${testOutput.count})` : ''}
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveBottomTab('terminal')}
                    className={`font-semibold pb-1 border-b-2 text-[11px] whitespace-nowrap shrink-0 transition-colors ${
                      activeBottomTab === 'terminal'
                        ? 'border-blue-500 text-white'
                        : 'border-transparent text-gray-400 hover:text-gray-200'
                    }`}
                  >
                    TERMINAL (VITEST) {logs.length > 0 ? `(${logs.length})` : ''}
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveBottomTab('problems')}
                    className={`font-semibold pb-1 border-b-2 text-[11px] whitespace-nowrap shrink-0 transition-colors ${
                      activeBottomTab === 'problems'
                        ? 'border-blue-500 text-white'
                        : 'border-transparent text-gray-400 hover:text-gray-200'
                    }`}
                  >
                    PROBLEMS ({problems.length})
                  </button>
                </div>
              </div>

              <div className="flex-1 p-3 font-mono text-xs overflow-y-auto bg-[#0d1017]">
                {activeBottomTab === 'tests' && (
                  <div className="space-y-2">
                    {testOutput && testOutput.tests.length > 0 && (
                      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#2b3245] pb-2">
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
                      <div className="text-cyan-300 animate-pulse py-2">
                        Ejecutando suite de pruebas unitarias en sandbox Vitest...
                      </div>
                    ) : testOutput ? (
                      testViewMode === 'slide' && testOutput.tests.length > 0 ? (
                        <SlideDeckContainer
                          items={testOutput.tests}
                          activeIndex={activeTestSlideIdx}
                          onChangeIndex={setActiveTestSlideIdx}
                          getStatus={t => (t.passed ? 'passed' : 'failed')}
                          itemLabel="Test"
                          compact
                          renderItem={(t, idx) => (
                            <div className="rounded-xl border border-[#2b3245] bg-[#141822] p-3 space-y-1.5">
                              <div className="flex items-center justify-between gap-2">
                                <span
                                  className={`text-xs font-bold font-mono px-2 py-0.5 rounded ${
                                    t.passed
                                      ? 'text-emerald-400 bg-emerald-950/60 border border-emerald-800/40'
                                      : 'text-red-400 bg-red-950/60 border border-red-800/40'
                                  }`}
                                >
                                  {t.passed ? '✓ PASS' : '✗ FAIL'}
                                </span>
                                <span className="font-mono text-[10px] text-gray-400">
                                  Aserción #{idx + 1}
                                </span>
                              </div>
                              <div className="text-xs font-semibold text-gray-100">{t.name}</div>
                              {t.message && (
                                <div className="p-2 rounded bg-[#0b0e14] border border-[#232938] font-mono text-[11px] text-red-300 whitespace-pre-wrap leading-relaxed max-h-24 overflow-y-auto">
                                  {t.message}
                                </div>
                              )}
                            </div>
                          )}
                        />
                      ) : (
                        <div className="space-y-1 max-h-44 overflow-y-auto pr-1">
                          {testOutput.tests.map((t, idx) => (
                            <div
                              key={idx}
                              className={`flex items-start gap-2 p-1.5 rounded border border-[#232938] ${
                                t.passed ? 'bg-[#0e161f] text-emerald-300' : 'bg-[#181116] text-red-300'
                              }`}
                            >
                              <span className="font-bold text-xs shrink-0">{t.passed ? '✓' : '✗'}</span>
                              <div className="min-w-0 flex-1">
                                <div className="text-xs font-semibold">{t.name}</div>
                                {t.message && (
                                  <div className="text-[11px] text-gray-400 mt-0.5 whitespace-pre-wrap font-mono">
                                    {t.message}
                                  </div>
                                )}
                              </div>
                            </div>
                          ))}
                        </div>
                      )
                    ) : (
                      <div className="text-gray-400 py-2">
                        Presiona "Run Tests" o Ctrl+Enter para compilar y ejecutar tus pruebas reales en vivo.
                      </div>
                    )}
                  </div>
                )}

                {activeBottomTab === 'terminal' && (
                  <div className="space-y-1 text-gray-300">
                    <div className="text-emerald-400">$ vitest run suite.test.ts</div>
                    {logs.length === 0 ? (
                      <div className="text-gray-400">
                        {testOutput
                          ? `Resumen: ${testOutput.passedCount}/${testOutput.count} aserciones completadas.`
                          : 'Sin salida de consola todavía. Ejecuta los tests para capturar logs del runtime.'}
                      </div>
                    ) : (
                      logs.map(entry => (
                        <div
                          key={entry.id}
                          className={
                            entry.level === 'error'
                              ? 'text-red-300'
                              : entry.level === 'warn'
                                ? 'text-amber-300'
                                : entry.level === 'info'
                                  ? 'text-cyan-300'
                                  : 'text-gray-300'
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
                        ✓ Sin errores sintácticos, violaciones de Rules of Hooks ni fugas de TypeScript.
                      </div>
                    ) : (
                      problems.map(prob => (
                        <button
                          key={prob.id}
                          type="button"
                          onClick={() => handleNavigateToLocation(prob.file, prob.line, prob.col)}
                          className="w-full text-left p-2 rounded bg-[#161a24] hover:bg-[#1f2638] border border-[#2b3245] space-y-0.5 transition-colors"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span
                              className={
                                prob.severity === 'error' ? 'text-red-300 font-semibold' : 'text-amber-300 font-semibold'
                              }
                            >
                              {prob.severity === 'error' ? '⊗' : '⚠'} [{prob.code}] {prob.message}
                            </span>
                            <span className="text-[10px] text-gray-400 shrink-0">
                              {prob.file}:{prob.line}:{prob.col}
                            </span>
                          </div>
                          {prob.hint && (
                            <div className="text-[11px] text-gray-400 pl-4">Sugerencia: {prob.hint}</div>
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

        {/* Bottom Status Bar */}
        <div className="flex items-center justify-between px-3 py-1 bg-[#007acc] text-white text-[11px] font-sans select-none">
          <div className="flex items-center gap-3">
            <span className="flex items-center gap-1 font-semibold">
              <span>🌿</span> main{modifiedDiffs.length > 0 ? '*' : ''}
            </span>
            <button
              type="button"
              onClick={() => setActiveBottomTab('problems')}
              className="hover:underline flex items-center gap-1.5"
              title="Ver panel de problemas"
            >
              <span>⊗ {errorCount}</span>
              <span>⚠ {warningCount}</span>
            </button>
            <span className="hidden sm:inline">
              {editorEngine === 'monaco' ? '⚡ Monaco Engine' : '📝 Lite Mode'} · TypeScript React
            </span>
          </div>

          <div className="flex items-center gap-3 font-mono text-[10px]">
            <span>
              Ln {cursor.line}, Col {cursor.col}
            </span>
            <span>Spaces: 2</span>
            <span>UTF-8</span>
          </div>
        </div>
      </div>
    );
  }
);
VsCodeIdeWorkspace.displayName = 'VsCodeIdeWorkspace';
