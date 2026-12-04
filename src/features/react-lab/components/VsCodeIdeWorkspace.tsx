import React, { memo, useCallback, useState } from 'react';
import { AcademyButton } from './ui';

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
  className?: string;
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
    className = '',
  }) => {
    const [sidebarOpen, setSidebarOpen] = useState(true);
    const [activeBottomTab, setActiveBottomTab] = useState<'terminal' | 'tests' | 'problems' | 'output'>('tests');
    const [activeSidebarView, setActiveSidebarView] = useState<'explorer' | 'search' | 'git' | 'tests'>('explorer');

    const fileList = Object.keys(files);
    const currentCode = files[activeFile] || '';
    const lineCount = currentCode.split('\n').length;

    const handleKeyDown = useCallback(
      (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
        // Tab indentation support
        if (e.key === 'Tab') {
          e.preventDefault();
          const target = e.currentTarget;
          const start = target.selectionStart;
          const end = target.selectionEnd;
          const updated = currentCode.substring(0, start) + '  ' + currentCode.substring(end);
          onUpdateFile(activeFile, updated);
          setTimeout(() => {
            target.selectionStart = target.selectionEnd = start + 2;
          }, 0);
        }

        // Ctrl + Enter to run tests
        if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
          e.preventDefault();
          onRunTests();
        }
      },
      [activeFile, currentCode, onRunTests, onUpdateFile]
    );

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
        className={`flex flex-col rounded-2xl overflow-hidden border border-[#2b3245] shadow-2xl bg-[#0f131a] text-[#cccccc] font-sans select-none ${className}`}
        style={{ minHeight: '580px' }}
      >
        {/* Top Window Chrome (VS Code Title Bar) */}
        <div className="flex items-center justify-between px-3 py-1.5 bg-[#181c25] border-b border-[#2b3245] text-xs">
          <div className="flex items-center gap-2">
            <span className="w-3 h-3 rounded-full bg-[#ff5f56]" />
            <span className="w-3 h-3 rounded-full bg-[#ffbd2e]" />
            <span className="w-3 h-3 rounded-full bg-[#27c93f]" />
            <span className="ml-2 font-mono text-[11px] text-gray-400 hidden sm:inline">
              Visual Studio Code — Engineering Lab [React 19 Workspace]
            </span>
          </div>

          <div className="flex items-center gap-2 text-[11px]">
            {referenceFilesAvailable && onLoadReference && (
              <button
                type="button"
                onClick={onLoadReference}
                className="px-2 py-0.5 rounded bg-amber-950/40 border border-amber-500/40 text-amber-300 hover:bg-amber-900/40 transition-colors"
              >
                Cargar Ref Solution
              </button>
            )}
            {onResetStarter && (
              <button
                type="button"
                onClick={onResetStarter}
                className="px-2 py-0.5 rounded bg-gray-800 hover:bg-gray-700 text-gray-300 transition-colors"
              >
                Reiniciar Starter
              </button>
            )}
          </div>
        </div>

        {/* Main IDE Body (Activity Bar + Sidebar + Editor) */}
        <div className="flex flex-1 overflow-hidden" style={{ minHeight: '420px' }}>
          {/* 1. Left Activity Bar (48px) */}
          <div className="w-12 bg-[#141820] border-r border-[#2b3245] flex flex-col items-center justify-between py-3">
            <div className="flex flex-col items-center gap-4 text-gray-400">
              <button
                type="button"
                title="Explorer (Archivos)"
                onClick={() => {
                  if (activeSidebarView === 'explorer') setSidebarOpen(!sidebarOpen);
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
                title="Buscar en archivos"
                onClick={() => {
                  setActiveSidebarView('search');
                  setSidebarOpen(true);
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
                title="Control de código fuente (Git)"
                onClick={() => {
                  setActiveSidebarView('git');
                  setSidebarOpen(true);
                }}
                className={`p-1.5 rounded-lg transition-colors relative ${
                  sidebarOpen && activeSidebarView === 'git'
                    ? 'text-white bg-blue-600/30 border-l-2 border-blue-500'
                    : 'hover:text-white'
                }`}
              >
                🌿
                <span className="absolute -top-1 -right-1 flex h-3.5 w-3.5 items-center justify-center rounded-full bg-blue-500 text-[9px] text-white font-bold">
                  1
                </span>
              </button>
              <button
                type="button"
                title="Test Explorer (Vitest)"
                onClick={() => {
                  setActiveSidebarView('tests');
                  setSidebarOpen(true);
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

            <div className="text-gray-400 hover:text-white cursor-pointer text-sm">
              ⚙️
            </div>
          </div>

          {/* 2. Side Bar (Explorer / Search) */}
          {sidebarOpen && (
            <div className="w-52 bg-[#12161f] border-r border-[#2b3245] flex flex-col text-xs">
              <div className="flex items-center justify-between px-3 py-2 border-b border-[#2b3245] font-semibold text-[11px] uppercase tracking-wider text-gray-400">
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
                  onClick={() => setSidebarOpen(false)}
                  className="hover:text-white text-gray-500"
                >
                  ✕
                </button>
              </div>

              {activeSidebarView === 'explorer' ? (
                <div className="p-2 space-y-1 overflow-y-auto">
                  <div className="text-[10px] uppercase font-bold text-gray-500 px-2 py-1">
                    ▼ REACT-LAB-PROJECT
                  </div>
                  {fileList.map((fname) => {
                    const badge = getFileBadge(fname);
                    const isSelected = activeFile === fname;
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
                        <span className="truncate pr-1">{fname}</span>
                        <span className={`text-[9px] px-1 rounded font-bold ${badge.color}`}>
                          {badge.label}
                        </span>
                      </button>
                    );
                  })}
                  <div className="pt-2 border-t border-[#2b3245] mt-2 text-[10px] text-gray-500 px-2">
                    package.json (React 19, TypeScript)
                  </div>
                </div>
              ) : activeSidebarView === 'tests' ? (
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
              ) : (
                <div className="p-3 text-xs text-gray-500">
                  Vista rápida de {activeSidebarView}.
                </div>
              )}
            </div>
          )}

          {/* 3. Editor Area */}
          <div className="flex-1 flex flex-col bg-[#0f131a] overflow-hidden">
            {/* Editor Open Tabs */}
            <div className="flex items-center justify-between bg-[#12161f] border-b border-[#2b3245] overflow-x-auto no-scrollbar">
              <div className="flex">
                {fileList.map((fname) => {
                  const isSelected = activeFile === fname;
                  const badge = getFileBadge(fname);
                  return (
                    <div
                      key={fname}
                      onClick={() => onSelectFile(fname)}
                      className={`flex items-center gap-2 px-3.5 py-2 border-r border-[#2b3245] font-mono text-xs cursor-pointer transition-colors ${
                        isSelected
                          ? 'bg-[#0f131a] text-white border-t-2 border-t-blue-500 font-semibold'
                          : 'bg-[#141822] text-gray-400 hover:text-gray-200 hover:bg-[#161a26]'
                      }`}
                    >
                      <span className={`text-[10px] ${badge.color.split(' ')[0]}`}>
                        {badge.label}
                      </span>
                      <span>{fname}</span>
                      <span className="w-2 h-2 rounded-full bg-blue-400/40 ml-1" title="Unsaved changes" />
                    </div>
                  );
                })}
              </div>

              {/* Quick Run Action Button in Editor Header */}
              <div className="pr-3">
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

            {/* Editor Surface with Line Numbers Gutter */}
            <div className="flex-1 flex overflow-hidden relative">
              {/* Line Numbers Gutter */}
              <div className="w-12 bg-[#0d1017] border-r border-[#2b3245] select-none text-right pr-3 pt-3 font-mono text-xs text-gray-600 leading-relaxed overflow-hidden">
                {Array.from({ length: Math.max(15, lineCount) }).map((_, idx) => (
                  <div key={idx} className="h-6">
                    {idx + 1}
                  </div>
                ))}
              </div>

              {/* Code TextArea Editor */}
              <textarea
                aria-label={`Editor VS Code ${activeFile}`}
                value={currentCode}
                onChange={(e) => onUpdateFile(activeFile, e.target.value)}
                onKeyDown={handleKeyDown}
                spellCheck={false}
                className="flex-1 p-3 bg-transparent font-mono text-xs text-[#f1f5f9] leading-relaxed resize-none focus:outline-none overflow-auto border-0"
                style={{
                  lineHeight: '24px',
                  tabSize: 2,
                }}
              />
            </div>

            {/* 4. Bottom Integrated Terminal / Test Panel */}
            <div className="border-t border-[#2b3245] bg-[#12161f] flex flex-col" style={{ height: '170px' }}>
              <div className="flex items-center justify-between border-b border-[#2b3245] px-3 py-1 bg-[#161a24] text-xs">
                <div className="flex gap-4">
                  <button
                    type="button"
                    onClick={() => setActiveBottomTab('tests')}
                    className={`font-semibold pb-1 border-b-2 text-[11px] transition-colors ${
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
                    className={`font-semibold pb-1 border-b-2 text-[11px] transition-colors ${
                      activeBottomTab === 'terminal'
                        ? 'border-blue-500 text-white'
                        : 'border-transparent text-gray-400 hover:text-gray-200'
                    }`}
                  >
                    TERMINAL (VITEST)
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveBottomTab('problems')}
                    className={`font-semibold pb-1 border-b-2 text-[11px] transition-colors ${
                      activeBottomTab === 'problems'
                        ? 'border-blue-500 text-white'
                        : 'border-transparent text-gray-400 hover:text-gray-200'
                    }`}
                  >
                    PROBLEMS (0)
                  </button>
                </div>

                <div className="flex items-center gap-2 text-[11px] text-gray-400 font-mono">
                  <span>node v22.23.5</span>
                  <span>·</span>
                  <span>vitest v2.1.8</span>
                </div>
              </div>

              {/* Panel Content Body */}
              <div className="flex-1 p-3 font-mono text-xs overflow-y-auto bg-[#0d1017]">
                {activeBottomTab === 'tests' && (
                  <div className="space-y-1.5">
                    {runningTests ? (
                      <div className="text-cyan-400 animate-pulse">
                        ⏳ Ejecutando suite de pruebas unitarias en sandbox Vitest...
                      </div>
                    ) : testOutput ? (
                      <div className="space-y-2">
                        <div
                          className={`flex items-center gap-2 font-bold ${
                            testOutput.passed ? 'text-emerald-400' : 'text-red-400'
                          }`}
                        >
                          <span>{testOutput.passed ? '✓ PASS' : '✗ FAIL'}</span>
                          <span>
                            {testOutput.passedCount} pasadas, {testOutput.failedCount} fallidas de {testOutput.count}
                          </span>
                        </div>
                        <div className="space-y-1">
                          {testOutput.tests.map((t, idx) => (
                            <div
                              key={idx}
                              className={`flex items-start gap-2 ${
                                t.passed ? 'text-emerald-300' : 'text-red-300'
                              }`}
                            >
                              <span>{t.passed ? '✓' : '✗'}</span>
                              <div>
                                <span>{t.name}</span>
                                {t.message && (
                                  <div className="text-[11px] text-gray-400 pl-4">
                                    {t.message}
                                  </div>
                                )}
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    ) : (
                      <div className="text-gray-500">
                        Presiona "Run Tests" o Ctrl+Enter para compilar y ejecutar tus pruebas en vivo.
                      </div>
                    )}
                  </div>
                )}

                {activeBottomTab === 'terminal' && (
                  <div className="space-y-1 text-gray-300">
                    <div className="text-emerald-400">$ vitest run suite.test.ts</div>
                    <div className="text-gray-400">
                      Runtimes: Node.js v22.23.5 (SwiftShader Headless Chromium).
                    </div>
                    <div className="text-gray-400">
                      Entorno de ejecución de tests determinista y seguro.
                    </div>
                  </div>
                )}

                {activeBottomTab === 'problems' && (
                  <div className="text-gray-500">
                    No se han detectado errores sintácticos ni violaciones de TypeScript.
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* Bottom Status Bar (VS Code Status Bar) */}
        <div className="flex items-center justify-between px-3 py-1 bg-[#007acc] text-white text-[11px] font-sans">
          <div className="flex items-center gap-3">
            <span className="flex items-center gap-1 font-semibold">
              <span>🌿</span> main*
            </span>
            <span>⊗ 0  ⚠ 0</span>
            <span className="hidden sm:inline">TypeScript React (TSX)</span>
          </div>

          <div className="flex items-center gap-3 font-mono text-[10px]">
            <span>Ln {lineCount}, Col 1</span>
            <span>Spaces: 2</span>
            <span>UTF-8</span>
            <span>Prettier ✓</span>
          </div>
        </div>
      </div>
    );
  }
);
VsCodeIdeWorkspace.displayName = 'VsCodeIdeWorkspace';
