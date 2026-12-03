import React, { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import type { LabCommitSnapshot } from '../../shared/reactLabMerge';
import { CommandPaletteModal, type CommandPaletteItem } from './components/CommandPaletteModal';
import { ShortcutsModal } from './components/ShortcutsModal';
import { AcademyButton, ContextualTabs, StatusLabel } from './components/ui';
import { CHALLENGES_CATALOG } from './data/challengesPart2';
import { createInitialLabState, labExecutionReducer } from './engine/labReducer';
import {
  LAB_SUBVIEWS,
  LEARNING_SUBVIEWS,
  PRIMARY_NAV_SECTIONS,
  PROGRESS_SUBVIEWS,
  resolveInitialTabFromSearch,
  resolveNavigationDestination,
  type PrimarySectionId,
} from './engine/navigationModel';
import { LabExecutionController } from './engine/sandboxRunner';
import {
  useReactLabSync,
  withLearningActivity,
  withStudyTimeAdded,
} from './hooks/useReactLabSync';
import './reactLab.css';
import type { ChallengeScenario, LabTabId, NetworkSimulationMode } from './types';
import { recordLabCompileTiming } from './utils/perfTelemetry';
import { decodeProjectShareHash } from './utils/zipExporter';
import { AdaptiveAutoLearningQuizView } from './views/AdaptiveAutoLearningQuizView';
import { AnalyticsAndHistoryView } from './views/AnalyticsAndHistoryView';
import { ArchitectureLabView } from './views/ArchitectureLabView';
import { BootcampView } from './views/BootcampView';
import { ChallengeLibraryView } from './views/ChallengeLibraryView';
import { DashboardView } from './views/DashboardView';
import { InterviewerModeView } from './views/InterviewerModeView';
import { LabWorkspaceView } from './views/LabWorkspaceView';
import { LearnTabView } from './views/LearnTabView';
import { ProgressSyncView } from './views/ProgressSyncView';
import { ReactLabSelfCheckView } from './views/ReactLabSelfCheckView';
import { SettingsView } from './views/SettingsView';
import { ShortExercisesView } from './views/ShortExercisesView';
import { Simulacro3hView } from './views/Simulacro3hView';
import { StateManagementLabView } from './views/StateManagementLabView';

export interface ReactLabPageProps {
  initialChallengeId?: string;
  initialSubRoute?: 'lab' | 'selfcheck';
  onExitLab?: () => void;
}

const THEME_STORAGE_KEY = 'rtv_rl_theme';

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

  const [theme, setTheme] = useState<'dark' | 'light'>(() => {
    if (typeof window === 'undefined') return 'dark';
    try {
      return window.localStorage.getItem(THEME_STORAGE_KEY) === 'light' ? 'light' : 'dark';
    } catch {
      return 'dark';
    }
  });

  const handleThemeChange = useCallback((next: 'dark' | 'light') => {
    setTheme(next);
    if (typeof window !== 'undefined') {
      try {
        window.localStorage.setItem(THEME_STORAGE_KEY, next);
      } catch {
        // ignore quota errors
      }
    }
  }, []);

  const [isSafeMode, setIsSafeMode] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return new URLSearchParams(window.location.search).get('safe') === '1';
  });
  const [paletteOpen, setPaletteOpen] = useState<boolean>(false);
  const [shortcutsOpen, setShortcutsOpen] = useState<boolean>(false);
  const [activeTab, setActiveTab] = useState<LabTabId>(() => {
    if (typeof window === 'undefined') return 'dashboard';
    return resolveInitialTabFromSearch(window.location.search, initialChallengeId);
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
    setActiveTab('lab');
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

  // Track active study time while practicing challenges inside Workspace
  useEffect(() => {
    if (subRoute !== 'lab' || activeTab !== 'lab') return undefined;
    const id = setInterval(() => {
      updateLabState((prev) => withStudyTimeAdded(prev, 15, activeChallengeId), {
        syncCloud: false,
      });
    }, 15_000);
    return () => clearInterval(id);
  }, [activeChallengeId, activeTab, subRoute, updateLabState]);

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

  const navigateToTab = useCallback((tab: LabTabId) => {
    setSubRoute('lab');
    setActiveTab(tab);
    if (typeof window !== 'undefined' && window.location.pathname.startsWith('/react')) {
      const params = new URLSearchParams(window.location.search);
      params.set('tab', tab);
      if (tab !== 'lab') params.delete('challenge');
      window.history.replaceState({}, '', `/react?${params.toString()}`);
    }
  }, []);

  const navigateToSelfCheck = useCallback(() => {
    setSubRoute('selfcheck');
    if (typeof window !== 'undefined' && window.location.pathname.startsWith('/react')) {
      window.history.replaceState({}, '', '/react/selfcheck');
    }
  }, []);

  const navigateToSection = useCallback(
    (sectionId: PrimarySectionId) => {
      const meta = PRIMARY_NAV_SECTIONS.find((s) => s.id === sectionId);
      if (meta) {
        navigateToTab(meta.defaultTab);
      }
    },
    [navigateToTab]
  );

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
        const nextUrl = `/react?tab=lab&challenge=${encodeURIComponent(target.id)}`;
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
    updateLabState(
      (prev) => {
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
      },
      { immediate: true }
    );
  }, [activeChallenge, updateLabState]);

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
      updateLabState(
        (prev) => {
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
        },
        { immediate: true }
      );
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

  const handleRunAndAudit = useCallback(
    async (overrideFiles?: Record<string, string>) => {
      const controller = controllerRef.current;
      if (!controller) return;
      flushLocalSyncNow();
      const current = execStateRef.current;
      const targetFiles = overrideFiles
        ? new Map(Object.entries(overrideFiles))
        : current.files;
      const runId = `run-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      const startedAt = Date.now();
      dispatch({ type: 'START_COMPILE', runId, startedAt });

      try {
        dispatch({ type: 'ENTER_AST_AUDIT', runId });
        const outcome = await controller.execute({
          runId,
          files: targetFiles,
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
          const score = Math.max(75, 100 - outcome.audit.warnings.length * 5);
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

          const filesRecord = Object.fromEntries(targetFiles.entries());
          updateLabState(
            (prev) => {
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
              const withEvent = withLearningActivity(prev, {
                kind: 'challenge',
                targetId: activeChallenge.id,
                title: `#${String(activeChallenge.number).padStart(2, '0')} ${activeChallenge.title}`,
                score,
                durationSec: Math.max(10, Math.round(outcome.telemetry.totalMs / 1000)),
                passed: true,
                detail: `${outcome.tests.length} tests OK · ${outcome.audit.warnings.length} advertencias AST`,
              });
              return {
                ...withEvent,
                challengeProgress: {
                  ...withEvent.challengeProgress,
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
            },
            { immediate: true }
          );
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

          const filesRecord = Object.fromEntries(targetFiles.entries());
          const passedTests = outcome.tests.filter((t) => t.passed).length;
          const partialScore =
            outcome.tests.length > 0
              ? Math.round((passedTests / outcome.tests.length) * 60)
              : 0;
          updateLabState(
            (prev) => {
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
              const withEvent = withLearningActivity(prev, {
                kind: 'challenge',
                targetId: activeChallenge.id,
                title: `#${String(activeChallenge.number).padStart(2, '0')} ${activeChallenge.title}`,
                score: partialScore,
                durationSec: Math.max(5, Math.round(outcome.telemetry.totalMs / 1000)),
                passed: false,
                detail: outcome.errorMessage || 'Tests o auditoría AST pendientes',
              });
              return {
                ...withEvent,
                challengeProgress: {
                  ...withEvent.challengeProgress,
                  [activeChallenge.id]: {
                    ...existing,
                    attempts: existing.attempts + 1,
                    astWarnings: outcome.audit?.warnings.length || 0,
                    astBlockers: outcome.audit?.blockers.length || 0,
                    lastFiles: filesRecord,
                    updatedAt: Date.now(),
                  },
                },
              };
            },
            { immediate: true }
          );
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
    },
    [activeChallenge, flushLocalSyncNow, networkMode, updateLabState]
  );

  const handleLoadReferenceSolution = useCallback(async () => {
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
    await handleRunAndAudit(activeChallenge.referenceSolutionFiles);
  }, [activeChallenge, handleRunAndAudit]);

  // Global IDE shortcuts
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
        id: 'nav-home',
        group: 'Sección',
        label: 'Ir a Inicio',
        onSelect: () => navigateToTab('dashboard'),
      },
      {
        id: 'nav-bootcamp',
        group: 'Sección',
        label: 'Ir a Mi Aprendizaje · Bootcamp 6 Días',
        onSelect: () => navigateToTab('bootcamp'),
      },
      {
        id: 'nav-learn',
        group: 'Sección',
        label: 'Ir a Currículo y Teoría (Playbooks & Flashcards)',
        onSelect: () => navigateToTab('learn'),
      },
      {
        id: 'nav-challenges',
        group: 'Sección',
        label: 'Ir a Laboratorio · Catálogo de 30 Retos',
        onSelect: () => navigateToTab('challenges'),
      },
      {
        id: 'nav-state-lab',
        group: 'Sección',
        label: 'Ir a Laboratorio · State Management Lab',
        onSelect: () => navigateToTab('state-lab'),
      },
      {
        id: 'nav-arch-lab',
        group: 'Sección',
        label: 'Ir a Laboratorio · Architecture & System Design',
        onSelect: () => navigateToTab('architecture-lab'),
      },
      {
        id: 'nav-mock',
        group: 'Sección',
        label: 'Ir a Mi Aprendizaje · Mock Interviews',
        onSelect: () => navigateToTab('interviewer'),
      },
      {
        id: 'nav-progress',
        group: 'Sección',
        label: 'Ir a Mi Progreso · Competencias y Rendimiento',
        onSelect: () => navigateToTab('analytics'),
      },
      {
        id: 'act-run',
        group: 'Acción',
        label: 'Ejecutar & Auditar proyecto actual',
        shortcut: '⌘Enter',
        onSelect: () => {
          navigateToTab('lab');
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
        id: 'nav-selfcheck',
        group: 'QA',
        label: 'Abrir Auto-verificación del Lab (/react/selfcheck)',
        onSelect: () => navigateToSelfCheck(),
      },
    ];

    for (const fileName of execState.files.keys()) {
      items.push({
        id: `file-${fileName}`,
        group: 'Archivo',
        label: `Abrir ${fileName}`,
        onSelect: () => {
          navigateToTab('lab');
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
          handleSelectChallenge(ch.id);
          navigateToTab('lab');
        },
      });
    }
    return items;
  }, [
    execState.files,
    handleCommitSnapshot,
    handleRunAndAudit,
    handleSelectChallenge,
    navigateToSelfCheck,
    navigateToTab,
  ]);

  const solvedChallengesCount = useMemo(
    () => CHALLENGES_CATALOG.filter((c) => labState.challengeProgress[c.id]?.passed).length,
    [labState.challengeProgress]
  );

  const destination = useMemo(
    () => resolveNavigationDestination(activeTab, subRoute),
    [activeTab, subRoute]
  );

  const syncTone =
    syncStatus.mode === 'saved' || syncStatus.mode === 'cloud'
      ? ('success' as const)
      : syncStatus.mode === 'saving' || syncStatus.mode === 'syncing'
        ? ('accent' as const)
        : syncStatus.mode === 'offline' || syncStatus.mode === 'conflict'
          ? ('warning' as const)
          : syncStatus.mode === 'error'
            ? ('danger' as const)
            : ('neutral' as const);

  return (
    <div
      data-subroute={subRoute}
      className={`rtv-react-lab-root min-h-screen w-full ${
        theme === 'light' ? 'rl-theme-light' : ''
      }`}
    >
      {/* Clean Single-Row Minimal Top Navigation */}
      <header className="rl-header sticky top-0 z-30 px-4 py-2.5 backdrop-blur sm:px-6">
        <div className="mx-auto flex max-w-[1400px] items-center justify-between gap-4">
          {/* Left: Brand Wordmark + Concise Context */}
          <div className="flex items-center gap-3 min-w-0">
            <a
              href="/react"
              onClick={(e) => {
                e.preventDefault();
                navigateToTab('dashboard');
              }}
              className="whitespace-nowrap shrink-0 text-sm font-bold tracking-tight rl-text-primary sm:text-base"
            >
              RiffanTV React Lab
            </a>
            <span className="hidden lg:inline font-mono text-[11px] rl-text-secondary">
              {solvedChallengesCount}/{CHALLENGES_CATALOG.length} retos
            </span>
          </div>

          {/* Center: Four-Section Primary Navigation (Desktop & Tablet) */}
          <nav
            aria-label="Navegación principal"
            className="hidden md:flex items-center gap-1"
          >
            {PRIMARY_NAV_SECTIONS.map((sec) => {
              const isActive = destination.section === sec.id;
              return (
                <button
                  key={sec.id}
                  type="button"
                  onClick={() => navigateToSection(sec.id)}
                  style={
                    isActive
                      ? {
                          backgroundColor: 'var(--rl-accent-soft)',
                          color: 'var(--rl-accent-text)',
                          borderColor: 'var(--rl-accent)',
                        }
                      : {
                          backgroundColor: 'transparent',
                          color: 'var(--rl-text-secondary)',
                          borderColor: 'transparent',
                        }
                  }
                  className="whitespace-nowrap shrink-0 rounded-lg border px-3.5 py-1.5 text-xs font-semibold transition-colors hover:opacity-95"
                >
                  {sec.label}
                </button>
              );
            })}
          </nav>

          {/* Right: Discreet Utilities (Theme Toggle, ⌘K, Sync Status, Exit) */}
          <div className="flex items-center gap-2 shrink-0">
            <div data-testid="lab-sync-status" className="hidden sm:inline-flex items-center gap-1.5">
              <StatusLabel tone={syncTone}>{syncStatus.label}</StatusLabel>
              {syncStatus.mode === 'error' && (
                <button
                  type="button"
                  onClick={() => void syncToCloudNow(labState)}
                  className="text-[11px] underline font-semibold"
                  style={{ color: 'var(--rl-danger-text)' }}
                >
                  Reintentar
                </button>
              )}
            </div>

            <AcademyButton
              variant="ghost"
              size="sm"
              aria-label={`Cambiar a modo ${theme === 'dark' ? 'claro' : 'oscuro'}`}
              onClick={() => handleThemeChange(theme === 'dark' ? 'light' : 'dark')}
            >
              {theme === 'dark' ? 'Claro' : 'Oscuro'}
            </AcademyButton>

            <AcademyButton
              variant="ghost"
              size="sm"
              className="hidden lg:inline-flex font-mono"
              onClick={() => setPaletteOpen(true)}
            >
              ⌘K
            </AcademyButton>

            <AcademyButton
              variant="secondary"
              size="sm"
              aria-label="Volver a RiffanTV"
              onClick={() => {
                if (onExitLab) onExitLab();
                else if (typeof window !== 'undefined') window.location.href = '/';
              }}
            >
              <span className="hidden sm:inline">Volver a RiffanTV</span>
              <span className="sm:hidden">Salir</span>
            </AcademyButton>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-[1400px] px-4 py-5 pb-24 md:pb-8 sm:px-6 space-y-5">
        {/* Safe Mode Banner */}
        {isSafeMode && (
          <div
            style={{ borderColor: 'var(--rl-warning)', backgroundColor: 'var(--rl-warning-soft)' }}
            className="flex flex-wrap items-center justify-between gap-3 rounded-xl border px-4 py-2.5 text-xs"
          >
            <span className="rl-text-primary">
              Modo Seguro (?safe=1): compilación automática desactivada para recuperación sin bloqueos.
            </span>
            <div className="flex items-center gap-2">
              <AcademyButton variant="secondary" size="sm" onClick={handleResetStarter}>
                Restablecer reto actual
              </AcademyButton>
              <AcademyButton
                variant="primary"
                size="sm"
                onClick={() => {
                  setIsSafeMode(false);
                  if (typeof window !== 'undefined') {
                    const url = new URL(window.location.href);
                    url.searchParams.delete('safe');
                    window.history.replaceState({}, '', `${url.pathname}${url.search}`);
                  }
                }}
              >
                Salir de Modo Seguro
              </AcademyButton>
            </div>
          </div>
        )}

        {/* Cross-tab CRDT Merge Banner */}
        {crossTabConflict && (
          <div
            style={{ borderColor: 'var(--rl-warning)', backgroundColor: 'var(--rl-warning-soft)' }}
            className="flex flex-wrap items-center justify-between gap-3 rounded-xl border px-4 py-2.5 text-xs"
          >
            <span className="rl-text-primary">
              Conflicto detectado: otra pestaña guardó progreso más reciente sin perder tests aprobados.
            </span>
            <AcademyButton variant="primary" size="sm" onClick={resolveCrossTabConflict}>
              Fusionar progreso sin pérdidas
            </AcademyButton>
          </div>
        )}

        {/* Contextual Sub-Navigation Inside Modules (Progressive Disclosure) */}
        {destination.section === 'learning' && (
          <ContextualTabs
            ariaLabel="Módulos de Mi Aprendizaje"
            items={LEARNING_SUBVIEWS.map((s) => ({ id: s.id, label: s.label }))}
            activeId={destination.subView}
            onSelect={(subId) => {
              const target = LEARNING_SUBVIEWS.find((s) => s.id === subId);
              if (target) navigateToTab(target.tab);
            }}
          />
        )}

        {destination.section === 'lab' && (
          <ContextualTabs
            ariaLabel="Herramientas de Ingeniería"
            items={LAB_SUBVIEWS.map((s) => ({ id: s.id, label: s.label }))}
            activeId={destination.subView}
            onSelect={(subId) => {
              const target = LAB_SUBVIEWS.find((s) => s.id === subId);
              if (!target) return;
              if (target.tab === 'selfcheck') navigateToSelfCheck();
              else navigateToTab(target.tab);
            }}
          />
        )}

        {destination.section === 'progress' && (
          <ContextualTabs
            ariaLabel="Secciones de Mi Progreso"
            items={PROGRESS_SUBVIEWS.map((s) => ({ id: s.id, label: s.label }))}
            activeId={destination.subView}
            onSelect={(subId) => {
              const target = PROGRESS_SUBVIEWS.find((s) => s.id === subId);
              if (target) navigateToTab(target.tab);
            }}
          />
        )}

        {/* Active View Content */}
        {subRoute === 'selfcheck' ? (
          <ReactLabSelfCheckView
            executionController={controllerRef.current}
            onBackToLab={() => navigateToTab('lab')}
          />
        ) : (
          <>
            {activeTab === 'dashboard' && (
              <DashboardView
                labState={labState}
                challenges={CHALLENGES_CATALOG}
                onNavigateTab={navigateToTab}
                onOpenChallenge={(cid) => {
                  handleSelectChallenge(cid);
                  navigateToTab('lab');
                }}
              />
            )}

            {activeTab === 'challenges' && (
              <ChallengeLibraryView
                challenges={CHALLENGES_CATALOG}
                labState={labState}
                onOpenChallenge={(cid) => {
                  handleSelectChallenge(cid);
                  navigateToTab('lab');
                }}
              />
            )}

            {activeTab === 'bootcamp' && (
              <BootcampView
                labState={labState}
                updateLabState={updateLabState}
                executionController={controllerRef.current}
              />
            )}

            {activeTab === 'state-lab' && (
              <StateManagementLabView
                labState={labState}
                updateLabState={updateLabState}
                executionController={controllerRef.current}
              />
            )}

            {activeTab === 'architecture-lab' && (
              <ArchitectureLabView
                labState={labState}
                updateLabState={updateLabState}
              />
            )}

            {(activeTab === 'analytics' || activeTab === 'history') && (
              <AnalyticsAndHistoryView
                mode={activeTab}
                labState={labState}
                challenges={CHALLENGES_CATALOG}
                onNavigateTab={(t) => navigateToTab(t)}
              />
            )}

            {activeTab === 'settings' && (
              <SettingsView
                challenges={CHALLENGES_CATALOG}
                labState={labState}
                syncStatus={syncStatus}
                cloudError={cloudError}
                storageWarning={storageWarning}
                activeWriteSecret={activeWriteSecret}
                theme={theme}
                onThemeChange={handleThemeChange}
                updateLabState={updateLabState}
                onSyncNow={syncToCloudNow}
                onLinkUserCode={linkUserCode}
                onGoogleCredential={authenticateWithGoogleCredential}
                onImportJson={importJsonState}
                onOpenChallenge={(cid) => {
                  handleSelectChallenge(cid);
                  navigateToTab('lab');
                }}
              />
            )}

            {activeTab === 'learn' && (
              <LearnTabView
                labState={labState}
                updateLabState={updateLabState}
                executionController={controllerRef.current}
                onOpenLabChallenge={(cid) => {
                  handleSelectChallenge(cid);
                  navigateToTab('lab');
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

            {activeTab === 'drills' && (
              <ShortExercisesView
                executionController={controllerRef.current}
                labState={labState}
                updateLabState={updateLabState}
              />
            )}

            {activeTab === 'quiz' && (
              <AdaptiveAutoLearningQuizView
                labState={labState}
                updateLabState={updateLabState}
              />
            )}

            {activeTab === 'interviewer' && (
              <InterviewerModeView
                labState={labState}
                updateLabState={updateLabState}
              />
            )}

            {activeTab === 'simulacro' && (
              <Simulacro3hView
                challenges={CHALLENGES_CATALOG}
                labState={labState}
                updateLabState={updateLabState}
                onJumpToChallenge={(cid) => {
                  handleSelectChallenge(cid);
                  navigateToTab('lab');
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
                  navigateToTab('lab');
                }}
              />
            )}
          </>
        )}
      </main>

      {/* Mobile 4-Item Bottom Navigation Bar */}
      <nav
        aria-label="Navegación móvil"
        style={{
          backgroundColor: 'var(--rl-header-bg)',
          borderTop: '1px solid var(--rl-border)',
        }}
        className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-4 backdrop-blur md:hidden"
      >
        {PRIMARY_NAV_SECTIONS.map((sec) => {
          const isActive = destination.section === sec.id;
          return (
            <button
              key={sec.id}
              type="button"
              onClick={() => navigateToSection(sec.id)}
              style={{
                color: isActive ? 'var(--rl-accent-text)' : 'var(--rl-text-secondary)',
                borderTop: isActive ? '2px solid var(--rl-accent)' : '2px solid transparent',
              }}
              className="flex min-h-[48px] flex-col items-center justify-center px-1 py-2 text-[11px] font-semibold"
            >
              {sec.mobileLabel}
            </button>
          );
        })}
      </nav>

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
