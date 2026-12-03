import React, { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import type { LabCommitSnapshot } from '../../shared/reactLabMerge';
import { CHALLENGES_CATALOG } from './data/challengesPart2';
import { createInitialLabState, labExecutionReducer } from './engine/labReducer';
import { LabExecutionController } from './engine/sandboxRunner';
import { useReactLabSync } from './hooks/useReactLabSync';
import type { ChallengeScenario, LabTabId, NetworkSimulationMode } from './types';
import { LabWorkspaceView } from './views/LabWorkspaceView';
import { LearnTabView } from './views/LearnTabView';
import { ProgressSyncView } from './views/ProgressSyncView';
import { ReactLabSelfCheckView } from './views/ReactLabSelfCheckView';
import { Simulacro3hView } from './views/Simulacro3hView';
import { CommandPaletteModal, type CommandPaletteItem } from './components/CommandPaletteModal';
import { ShortcutsModal } from './components/ShortcutsModal';
import { recordLabCompileTiming } from './utils/perfTelemetry';
import { decodeProjectShareHash } from './utils/zipExporter';
import './reactLab.css';

export interface ReactLabPageProps {
  initialChallengeId?: string;
  initialSubRoute?: 'lab' | 'selfcheck';
  onExitLab?: () => void;
}

function resolveChallenge(id?: string): ChallengeScenario {
  if (id) {
    const found = CHALLENGES_CATALOG.find((c) => c.id === id);
    if (found) return found;
  }
  return CHALLENGES_CATALOG[0];
}

export const ReactLabPage: React.FC<ReactLabPageProps> = ({
  initialChallengeId,
  initialSubRoute = 'lab',
  onExitLab,
}) => {
  const {
    labState,
    syncStatus,
    cloudError,
    storageWarning,
    activeWriteSecret,
    crossTabConflict,
    updateLabState,
    syncToCloudNow,
    linkUserCode,
    authenticateWithGoogleCredential,
    importJsonState,
    resolveCrossTabConflict,
    flushLocalSyncNow,
  } = useReactLabSync();

  const [isSafeMode, setIsSafeMode] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return new URLSearchParams(window.location.search).get('safe') === '1';
  });
  const [paletteOpen, setPaletteOpen] = useState<boolean>(false);
  const [shortcutsOpen, setShortcutsOpen] = useState<boolean>(false);
  const [activeTab, setActiveTab] = useState<LabTabId>(() => {
    if (typeof window === 'undefined') return 'learn';
    const params = new URLSearchParams(window.location.search);
    const tabParam = params.get('tab');
    if (tabParam === 'learn' || tabParam === 'lab' || tabParam === 'simulacro' || tabParam === 'progress') {
      return tabParam;
    }
    const hasChallenge = params.has('challenge');
    return hasChallenge ? 'lab' : 'learn';
  });
  const [subRoute, setSubRoute] = useState<'lab' | 'selfcheck'>(initialSubRoute);
  useEffect(() => {
    setSubRoute(initialSubRoute);
  }, [initialSubRoute]);
  const [activeChallengeId, setActiveChallengeId] = useState<string>(
    () => resolveChallenge(initialChallengeId).id
  );
  const [networkMode, setNetworkMode] = useState<NetworkSimulationMode>('fast');

  const activeChallenge = useMemo(
    () => resolveChallenge(activeChallengeId),
    [activeChallengeId]
  );

  const [execState, dispatch] = useReducer(
    labExecutionReducer,
    activeChallenge,
    (challenge) => {
      const saved = labState.challengeProgress[challenge.id]?.lastFiles;
      const files =
        saved && Object.keys(saved).length > 0 ? saved : challenge.starterFiles;
      const firstEditable =
        Object.keys(files).find((k) => k.startsWith('domain/')) ||
        Object.keys(files)[0] ||
        'App.tsx';
      return createInitialLabState(challenge.id, files, firstEditable);
    }
  );

  const controllerRef = useRef<LabExecutionController | null>(null);
  if (!controllerRef.current) {
    controllerRef.current = new LabExecutionController();
  }
  const iframeContainerRef = useRef<HTMLDivElement | null>(null);
  const execStateRef = useRef(execState);
  execStateRef.current = execState;

  useEffect(() => {
    const ctrl = controllerRef.current;
    if (!isSafeMode) {
      ctrl?.warmUp();
    }
    return () => {
      ctrl?.cancel();
      ctrl?.terminateActiveWorker();
    };
  }, [isSafeMode]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const shared = decodeProjectShareHash(window.location.hash);
    if (!shared) return;
    const target = resolveChallenge(shared.challengeId);
    setActiveChallengeId(target.id);
    const mergedFiles = { ...target.starterFiles, ...shared.files };
    const firstEditable =
      Object.keys(mergedFiles).find((k) => k.startsWith('domain/')) ||
      Object.keys(mergedFiles)[0] ||
      'App.tsx';
    dispatch({
      type: 'LOAD_CHALLENGE',
      challengeId: target.id,
      files: mergedFiles,
      activeFile: firstEditable,
    });
  }, []);

  // Auto-save working files into persisted state (debounced inside updateLabState)
  const lastSavedSignatureRef = useRef<string>('');
  useEffect(() => {
    if (execState.status !== 'editing') return;
    const filesRecord = Object.fromEntries(execState.files.entries());
    const signature = `${execState.challengeId}:${JSON.stringify(filesRecord)}`;
    if (signature === lastSavedSignatureRef.current) return;
    lastSavedSignatureRef.current = signature;

    updateLabState((prev) => {
      const existing = prev.challengeProgress[execState.challengeId] || {
        challengeId: execState.challengeId,
        passed: false,
        bestScore: 0,
        bestTimeMs: null,
        attempts: 0,
        astWarnings: 0,
        astBlockers: 0,
        lastFiles: {},
        commits: [],
        updatedAt: Date.now(),
      };
      return {
        ...prev,
        challengeProgress: {
          ...prev.challengeProgress,
          [execState.challengeId]: {
            ...existing,
            lastFiles: filesRecord,
            updatedAt: Date.now(),
          },
        },
      };
    });
  }, [execState, updateLabState]);

  const handleSelectChallenge = useCallback(
    (challengeId: string) => {
      const target = resolveChallenge(challengeId);
      setActiveChallengeId(target.id);
      const saved = labState.challengeProgress[target.id]?.lastFiles;
      const files =
        saved && Object.keys(saved).length > 0 ? saved : target.starterFiles;
      const firstEditable =
        Object.keys(files).find((k) => k.startsWith('domain/')) ||
        Object.keys(files)[0] ||
        'App.tsx';
      dispatch({
        type: 'LOAD_CHALLENGE',
        challengeId: target.id,
        files,
        activeFile: firstEditable,
      });
      if (typeof window !== 'undefined' && window.location.pathname.startsWith('/react')) {
        const nextUrl = `/react?challenge=${encodeURIComponent(target.id)}`;
        window.history.replaceState({}, '', nextUrl);
      }
    },
    [labState.challengeProgress]
  );

  const handleResetStarter = useCallback(() => {
    const firstEditable =
      Object.keys(activeChallenge.starterFiles).find((k) => k.startsWith('domain/')) ||
      Object.keys(activeChallenge.starterFiles)[0] ||
      'App.tsx';
    dispatch({
      type: 'LOAD_CHALLENGE',
      challengeId: activeChallenge.id,
      files: activeChallenge.starterFiles,
      activeFile: firstEditable,
    });
    updateLabState((prev) => {
      const existing = prev.challengeProgress[activeChallenge.id];
      if (!existing) return prev;
      return {
        ...prev,
        challengeProgress: {
          ...prev.challengeProgress,
          [activeChallenge.id]: {
            ...existing,
            lastFiles: { ...activeChallenge.starterFiles },
            updatedAt: Date.now(),
          },
        },
      };
    });
  }, [activeChallenge, updateLabState]);

  const handleLoadReferenceSolution = useCallback(() => {
    const firstEditable =
      Object.keys(activeChallenge.referenceSolutionFiles).find((k) => k.startsWith('domain/')) ||
      Object.keys(activeChallenge.referenceSolutionFiles)[0] ||
      'App.tsx';
    dispatch({
      type: 'LOAD_CHALLENGE',
      challengeId: activeChallenge.id,
      files: activeChallenge.referenceSolutionFiles,
      activeFile: firstEditable,
    });
  }, [activeChallenge]);

  const handleCommitSnapshot = useCallback(
    (message: string) => {
      const current = execStateRef.current;
      const filesRecord = Object.fromEntries(current.files.entries());
      const passed = current.status === 'passed';
      const score = current.status === 'passed' ? current.score : 0;
      const snapshot: LabCommitSnapshot = {
        id: `cm-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        challengeId: current.challengeId,
        message,
        createdAt: Date.now(),
        passed,
        score,
        files: filesRecord,
      };
      updateLabState((prev) => {
        const existing = prev.challengeProgress[current.challengeId] || {
          challengeId: current.challengeId,
          passed: false,
          bestScore: 0,
          bestTimeMs: null,
          attempts: 0,
          astWarnings: 0,
          astBlockers: 0,
          lastFiles: filesRecord,
          commits: [],
          updatedAt: Date.now(),
        };
        return {
          ...prev,
          challengeProgress: {
            ...prev.challengeProgress,
            [current.challengeId]: {
              ...existing,
              lastFiles: filesRecord,
              commits: [snapshot, ...existing.commits].slice(0, 30),
              updatedAt: Date.now(),
            },
          },
        };
      });
    },
    [updateLabState]
  );

  const handleRestoreSnapshot = useCallback(
    (files: Record<string, string>) => {
      const firstEditable =
        Object.keys(files).find((k) => k.startsWith('domain/')) ||
        Object.keys(files)[0] ||
        'App.tsx';
      dispatch({
        type: 'LOAD_CHALLENGE',
        challengeId: activeChallenge.id,
        files,
        activeFile: firstEditable,
      });
    },
    [activeChallenge.id]
  );

  const handleRunAndAudit = useCallback(async () => {
    const controller = controllerRef.current;
    if (!controller) return;
    flushLocalSyncNow();
    const current = execStateRef.current;
    const runId = `run-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const startedAt = Date.now();
    dispatch({ type: 'START_COMPILE', runId, startedAt });

    try {
      dispatch({ type: 'ENTER_AST_AUDIT', runId });
      const outcome = await controller.execute({
        runId,
        files: current.files,
        entryFile: activeChallenge.entryFile,
        testFile: activeChallenge.testFile,
        hiddenTestCode: activeChallenge.hiddenTests,
        networkMode,
        iframeContainer: iframeContainerRef.current,
        onAstReady: (audit, diagnostics) => {
          dispatch({ type: 'START_TESTING', runId, audit, diagnostics });
        },
      });
      recordLabCompileTiming(outcome.telemetry.compileMs);

      if (outcome.ok) {
        const score = Math.max(
          75,
          100 - outcome.audit.warnings.length * 5
        );
        dispatch({
          type: 'FINISH_PASSED',
          runId,
          audit: outcome.audit,
          diagnostics: outcome.diagnostics,
          tests: outcome.tests,
          logs: outcome.logs,
          telemetry: outcome.telemetry,
          score,
        });

        const filesRecord = Object.fromEntries(current.files.entries());
        updateLabState((prev) => {
          const existing = prev.challengeProgress[activeChallenge.id] || {
            challengeId: activeChallenge.id,
            passed: false,
            bestScore: 0,
            bestTimeMs: null,
            attempts: 0,
            astWarnings: 0,
            astBlockers: 0,
            lastFiles: filesRecord,
            commits: [],
            updatedAt: Date.now(),
          };
          const bestTime =
            existing.bestTimeMs === null
              ? outcome.telemetry.totalMs
              : Math.min(existing.bestTimeMs, outcome.telemetry.totalMs);
          return {
            ...prev,
            challengeProgress: {
              ...prev.challengeProgress,
              [activeChallenge.id]: {
                ...existing,
                passed: true,
                bestScore: Math.max(existing.bestScore, score),
                bestTimeMs: bestTime,
                attempts: existing.attempts + 1,
                astWarnings: outcome.audit.warnings.length,
                astBlockers: 0,
                lastFiles: filesRecord,
                updatedAt: Date.now(),
              },
            },
          };
        });
      } else {
        dispatch({
          type: 'FINISH_ERROR',
          runId,
          reason: outcome.reason || 'runtime_error',
          errorMessage: outcome.errorMessage || 'Error de ejecución',
          diagnostics: outcome.diagnostics,
          audit: outcome.audit,
          tests: outcome.tests,
          logs: outcome.logs,
          telemetry: outcome.telemetry,
        });

        const filesRecord = Object.fromEntries(current.files.entries());
        updateLabState((prev) => {
          const existing = prev.challengeProgress[activeChallenge.id] || {
            challengeId: activeChallenge.id,
            passed: false,
            bestScore: 0,
            bestTimeMs: null,
            attempts: 0,
            astWarnings: 0,
            astBlockers: 0,
            lastFiles: filesRecord,
            commits: [],
            updatedAt: Date.now(),
          };
          return {
            ...prev,
            challengeProgress: {
              ...prev.challengeProgress,
              [activeChallenge.id]: {
                ...existing,
                attempts: existing.attempts + 1,
                astWarnings: outcome.audit.warnings.length,
                astBlockers: outcome.audit.blockers.length,
                lastFiles: filesRecord,
                updatedAt: Date.now(),
              },
            },
          };
        });
      }
    } catch (err) {
      if (err instanceof Error && err.message === 'Cancelled') return;
      dispatch({
        type: 'FINISH_ERROR',
        runId,
        reason: 'runtime_error',
        errorMessage: err instanceof Error ? err.message : 'Fallo interno del ejecutor',
        diagnostics: [],
        audit: null,
        tests: [],
        logs: [],
        telemetry: {
          compileMs: 0,
          testMs: 0,
          totalMs: Date.now() - startedAt,
          renderCounts: {},
          networkMode,
        },
      });
    }
  }, [activeChallenge, flushLocalSyncNow, networkMode, updateLabState]);

  // Global IDE shortcuts (Ctrl/Cmd+K, ?, Ctrl/Cmd+Enter & Ctrl/Cmd+S)
  useEffect(() => {
    const onKeyDown = (ev: KeyboardEvent) => {
      const targetTag = (ev.target as HTMLElement | null)?.tagName;
      const inEditable = targetTag === 'INPUT' || targetTag === 'TEXTAREA' || targetTag === 'SELECT';
      const mod = ev.metaKey || ev.ctrlKey;

      if (mod && ev.key.toLowerCase() === 'k') {
        ev.preventDefault();
        setPaletteOpen((v) => !v);
        return;
      }
      if (!mod && ev.key === '?' && !inEditable) {
        ev.preventDefault();
        setShortcutsOpen((v) => !v);
        return;
      }
      if (activeTab !== 'lab' || !mod) return;
      if (ev.key === 'Enter') {
        ev.preventDefault();
        void handleRunAndAudit();
      } else if (ev.key.toLowerCase() === 's') {
        ev.preventDefault();
        handleCommitSnapshot(`Snapshot ${execStateRef.current.activeFile}`);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeTab, handleCommitSnapshot, handleRunAndAudit]);

  const commandItems: CommandPaletteItem[] = useMemo(() => {
    const items: CommandPaletteItem[] = [
      {
        id: 'act-run',
        group: 'Acción',
        label: 'Ejecutar & Auditar proyecto actual',
        shortcut: '⌘Enter',
        onSelect: () => {
          setActiveTab('lab');
          void handleRunAndAudit();
        },
      },
      {
        id: 'act-save',
        group: 'Acción',
        label: 'Guardar Snapshot manual (Commit)',
        shortcut: '⌘S',
        onSelect: () => handleCommitSnapshot(`Snapshot ${execStateRef.current.activeFile}`),
      },
      {
        id: 'act-shortcuts',
        group: 'Ayuda',
        label: 'Ver atajos de teclado',
        shortcut: '?',
        onSelect: () => setShortcutsOpen(true),
      },
      {
        id: 'nav-learn',
        group: 'Sección',
        label: 'Ir a Aprender (Diagnóstico, Playbooks, Flashcards, Smells)',
        onSelect: () => {
          setSubRoute('lab');
          setActiveTab('learn');
        },
      },
      {
        id: 'nav-simulacro',
        group: 'Sección',
        label: 'Ir a Simulacro Cronometrado 3h',
        onSelect: () => {
          setSubRoute('lab');
          setActiveTab('simulacro');
        },
      },
      {
        id: 'nav-progress',
        group: 'Sección',
        label: 'Ir a Progreso, Radar & Sync',
        onSelect: () => {
          setSubRoute('lab');
          setActiveTab('progress');
        },
      },
      {
        id: 'nav-selfcheck',
        group: 'QA',
        label: 'Abrir Auto-verificación del Lab (/react/selfcheck)',
        onSelect: () => setSubRoute('selfcheck'),
      },
    ];

    for (const fileName of execState.files.keys()) {
      items.push({
        id: `file-${fileName}`,
        group: 'Archivo',
        label: `Abrir ${fileName}`,
        onSelect: () => {
          setSubRoute('lab');
          setActiveTab('lab');
          dispatch({ type: 'SELECT_FILE', file: fileName });
        },
      });
    }

    for (const ch of CHALLENGES_CATALOG) {
      items.push({
        id: `ch-${ch.id}`,
        group: 'Reto',
        label: `#${String(ch.number).padStart(2, '0')} ${ch.title}`,
        onSelect: () => {
          setSubRoute('lab');
          handleSelectChallenge(ch.id);
          setActiveTab('lab');
        },
      });
    }
    return items;
  }, [execState.files, handleCommitSnapshot, handleRunAndAudit, handleSelectChallenge]);

  const solvedChallengesCount = useMemo(
    () => CHALLENGES_CATALOG.filter((c) => labState.challengeProgress[c.id]?.passed).length,
    [labState.challengeProgress]
  );

  return (
    <div
      data-subroute={subRoute}
      className="rtv-react-lab-root min-h-screen w-full bg-[#000000] text-[#F5F5F5]"
    >
      {/* Strict 3-Zone Top Navigation Contract */}
      <header className="sticky top-0 z-30 border-b border-[#1F1F1F] bg-[#000000]/95 px-4 py-3 backdrop-blur sm:px-6">
        <div className="mx-auto flex max-w-[1440px] items-center justify-between gap-8">
          <a
            href="/react"
            onClick={(e) => {
              e.preventDefault();
              setSubRoute('lab');
              setActiveTab('lab');
            }}
            className="whitespace-nowrap shrink-0 text-base font-bold tracking-tight text-[#F5F5F5]"
          >
            RiffanTV React Lab
          </a>

          <nav
            aria-label="Navegación principal del laboratorio"
            className="flex items-center gap-5 overflow-x-auto no-scrollbar"
          >
            {(
              [
                { id: 'learn', label: 'Aprender' },
                { id: 'lab', label: 'Laboratorio' },
                { id: 'simulacro', label: 'Simulacro 3h' },
                { id: 'progress', label: 'Progreso y Sync' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  setSubRoute('lab');
                  setActiveTab(tab.id);
                  if (typeof window !== 'undefined' && window.location.pathname.startsWith('/react')) {
                    const params = new URLSearchParams(window.location.search);
                    params.set('tab', tab.id);
                    window.history.replaceState({}, '', `/react?${params.toString()}`);
                  }
                }}
                className={`whitespace-nowrap shrink-0 border-b-2 py-1 text-sm font-medium transition-colors ${
                  subRoute === 'lab' && activeTab === tab.id
                    ? 'border-[#F5F5F5] text-[#F5F5F5]'
                    : 'border-transparent text-[#A3A3A3] hover:text-[#F5F5F5]'
                }`}
              >
                {tab.label}
              </button>
            ))}
            <button
              type="button"
              onClick={() => {
                setSubRoute('selfcheck');
                if (typeof window !== 'undefined' && window.location.pathname.startsWith('/react')) {
                  window.history.replaceState({}, '', '/react/selfcheck');
                }
              }}
              className={`whitespace-nowrap shrink-0 border-b-2 py-1 text-sm font-medium transition-colors ${
                subRoute === 'selfcheck'
                  ? 'border-[#10B981] text-[#10B981]'
                  : 'border-transparent text-[#A3A3A3] hover:text-[#F5F5F5]'
              }`}
            >
              Auto-verificación
            </button>
          </nav>

          <div className="shrink-0">
            <button
              type="button"
              onClick={() => {
                if (onExitLab) onExitLab();
                else if (typeof window !== 'undefined') window.location.href = '/';
              }}
              className="whitespace-nowrap shrink-0 rounded-md border border-[#1F1F1F] bg-[#0A0A0A] px-3.5 py-1.5 text-xs font-medium text-[#F5F5F5] hover:border-[#404040]"
            >
              Volver a RiffanTV
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-[1440px] px-4 py-5 sm:px-6">
        {subRoute === 'selfcheck' ? (
          <ReactLabSelfCheckView
            executionController={controllerRef.current}
            onBackToLab={() => {
              setSubRoute('lab');
              if (typeof window !== 'undefined' && window.location.pathname === '/react/selfcheck') {
                window.history.replaceState({}, '', '/react');
              }
            }}
          />
        ) : (
          <>
        {/* Quiet Workspace Metadata & Sync Strip */}
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3 text-xs text-[#A3A3A3]">
          <div className="flex flex-wrap items-center gap-2">
            <span>Entorno de Entrevista Técnica 3h</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums text-[#F5F5F5]">
              {solvedChallengesCount}/{CHALLENGES_CATALOG.length} retos aprobados
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-mono text-[#F5F5F5]">{labState.userCode}</span>
            <span aria-hidden="true">·</span>
            <span
              data-testid="lab-sync-status"
              className={
                syncStatus.mode === 'cloud'
                  ? 'text-[#10B981]'
                  : syncStatus.mode === 'conflict'
                    ? 'text-[#F59E0B]'
                    : syncStatus.mode === 'offline'
                      ? 'text-[#EF4444]'
                      : 'text-[#A3A3A3]'
              }
            >
              Sync: {syncStatus.label}
            </span>
          </div>
        </div>

        {isSafeMode && (
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#F59E0B]/50 bg-[#0A0A0A] px-4 py-2.5 text-xs">
            <span className="text-[#F5F5F5]">
              Modo Seguro (?safe=1): compilación automática desactivada para recuperación sin bloqueos.
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleResetStarter}
                className="rounded border border-[#1F1F1F] bg-[#000000] px-3 py-1 text-[#F5F5F5] hover:border-[#404040]"
              >
                Restablecer reto actual
              </button>
              <button
                type="button"
                onClick={() => {
                  setIsSafeMode(false);
                  if (typeof window !== 'undefined') {
                    const url = new URL(window.location.href);
                    url.searchParams.delete('safe');
                    window.history.replaceState({}, '', `${url.pathname}${url.search}`);
                  }
                }}
                className="rounded bg-[#F5F5F5] px-3 py-1 font-semibold text-[#000000]"
              >
                Salir de Modo Seguro
              </button>
            </div>
          </div>
        )}

        {crossTabConflict && (
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#F59E0B]/50 bg-[#0A0A0A] px-4 py-2.5 text-xs">
            <span className="text-[#F5F5F5]">
              Conflicto detectado: otra pestaña guardó progreso más reciente sin perder tests aprobados.
            </span>
            <button
              type="button"
              onClick={resolveCrossTabConflict}
              className="rounded bg-[#F59E0B] px-3 py-1 font-semibold text-[#000000]"
            >
              Fusionar progreso sin pérdidas
            </button>
          </div>
        )}

        {activeTab === 'learn' && (
          <LearnTabView
            labState={labState}
            updateLabState={updateLabState}
            executionController={controllerRef.current}
            onOpenLabChallenge={(cid) => {
              handleSelectChallenge(cid);
              setActiveTab('lab');
            }}
          />
        )}

        {activeTab === 'lab' && (
          <LabWorkspaceView
            challenges={CHALLENGES_CATALOG}
            activeChallenge={activeChallenge}
            execState={execState}
            dispatch={dispatch}
            labState={labState}
            networkMode={networkMode}
            onNetworkModeChange={setNetworkMode}
            onSelectChallenge={handleSelectChallenge}
            onRunAndAudit={() => void handleRunAndAudit()}
            onCommitSnapshot={handleCommitSnapshot}
            onRestoreSnapshot={handleRestoreSnapshot}
            onResetStarter={handleResetStarter}
            onLoadReferenceSolution={handleLoadReferenceSolution}
            onOpenCommandPalette={() => setPaletteOpen(true)}
            onOpenShortcuts={() => setShortcutsOpen(true)}
            iframeContainerRef={iframeContainerRef}
          />
        )}

        {activeTab === 'simulacro' && (
          <Simulacro3hView
            challenges={CHALLENGES_CATALOG}
            labState={labState}
            updateLabState={updateLabState}
            onJumpToChallenge={(cid) => {
              handleSelectChallenge(cid);
              setActiveTab('lab');
            }}
          />
        )}

        {activeTab === 'progress' && (
          <ProgressSyncView
            challenges={CHALLENGES_CATALOG}
            labState={labState}
            syncStatus={syncStatus}
            cloudError={cloudError}
            storageWarning={storageWarning}
            activeWriteSecret={activeWriteSecret}
            updateLabState={updateLabState}
            onSyncNow={syncToCloudNow}
            onLinkUserCode={linkUserCode}
            onGoogleCredential={authenticateWithGoogleCredential}
            onImportJson={importJsonState}
            onOpenChallenge={(cid) => {
              handleSelectChallenge(cid);
              setActiveTab('lab');
            }}
          />
        )}
          </>
        )}
      </main>

      <CommandPaletteModal
        open={paletteOpen}
        items={commandItems}
        onClose={() => setPaletteOpen(false)}
      />
      <ShortcutsModal
        open={shortcutsOpen}
        onClose={() => setShortcutsOpen(false)}
      />
    </div>
  );
};

export default ReactLabPage;
