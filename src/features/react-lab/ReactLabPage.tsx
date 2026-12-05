import React, { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import { RiffanAnimatedLogo } from '../../components/ui/RiffanIcons';
import type { LabCommitSnapshot } from '../../shared/reactLabMerge';
import {
  CommandPaletteModal,
  type CommandPaletteItem,
} from './reactLabCoreBundle';
import { ShortcutsModal } from './reactLabCoreBundle';
import { AcademyButton, ContextualTabs, StatusLabel } from './reactLabCoreBundle';
import { CHALLENGES_CATALOG } from './reactLabCoreBundle';
import { createInitialLabState, labExecutionReducer } from './engine/labReducer';
import {
  buildReactLabUrl,
  LIBRARY_PRACTICE_ITEMS,
  parseReactLabPath,
  resolveTopAcademyPage,
  TOP_ACADEMY_NAV,
  type BootcampRouteMode,
  type BootcampStageSlug,
  type TopAcademyPageId,
} from './engine/navigationModel';
import { LabExecutionController } from './engine/sandboxRunner';
import {
  useReactLabSync,
  withLearningActivity,
  withStudyTimeAdded,
} from './hooks/useReactLabSync';
import './reactLab.css';
import type { ChallengeScenario, LabTabId, NetworkSimulationMode } from './types';

function recordLabCompileTiming(_ms: number): void {
  // lightweight no-op telemetry hook
}

function decodeProjectShareHash(hash: string): { challengeId?: string; files?: Record<string, string> } | null {
  try {
    const raw = String(hash || '').replace(/^#/, '');
    if (!raw.startsWith('rl=')) return null;
    const json = decodeURIComponent(atob(raw.slice(3)));
    const parsed = JSON.parse(json) as { challengeId?: string; files?: Record<string, string> };
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch {
    return null;
  }
}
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
export const QUIET_MODE_STORAGE_KEY = 'rtv_rl_quiet_mode';
export const HIGH_CONTRAST_STORAGE_KEY = 'rtv_rl_high_contrast';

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

  const [quietMode, setQuietMode] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    try {
      return window.localStorage.getItem(QUIET_MODE_STORAGE_KEY) === '1';
    } catch {
      return false;
    }
  });

  const [highContrast, setHighContrast] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    try {
      return window.localStorage.getItem(HIGH_CONTRAST_STORAGE_KEY) === '1';
    } catch {
      return false;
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

  const handleQuietModeChange = useCallback((next: boolean) => {
    setQuietMode(next);
    if (typeof window !== 'undefined') {
      try {
        window.localStorage.setItem(QUIET_MODE_STORAGE_KEY, next ? '1' : '0');
      } catch {
        // ignore quota errors
      }
    }
  }, []);

  const handleHighContrastChange = useCallback((next: boolean) => {
    setHighContrast(next);
    if (typeof window !== 'undefined') {
      try {
        window.localStorage.setItem(HIGH_CONTRAST_STORAGE_KEY, next ? '1' : '0');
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

  const initialRoute = useMemo(() => {
    if (typeof window === 'undefined') {
      return parseReactLabPath('/react', '', initialChallengeId);
    }
    return parseReactLabPath(
      window.location.pathname,
      window.location.search,
      initialChallengeId
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const [activeTab, setActiveTab] = useState<LabTabId>(() => initialRoute.tab);
  const [subRoute, setSubRoute] = useState<'lab' | 'selfcheck'>(() =>
    initialSubRoute === 'selfcheck' ? 'selfcheck' : initialRoute.subRoute
  );
  const [bootcampMode, setBootcampMode] = useState<BootcampRouteMode>(
    () => initialRoute.bootcampMode
  );
  const [bootcampDay, setBootcampDay] = useState<(1 | 2 | 3 | 4 | 5 | 6) | undefined>(
    () => initialRoute.bootcampDay
  );
  const [bootcampStage, setBootcampStage] = useState<BootcampStageSlug | undefined>(
    () => initialRoute.bootcampStage
  );

  useEffect(() => {
    if (initialSubRoute === 'selfcheck') {
      setSubRoute('selfcheck');
    }
  }, [initialSubRoute]);

  const [activeChallengeId, setActiveChallengeId] = useState<string>(
    () => resolveChallenge(initialRoute.challengeId || initialChallengeId).id
  );
  const [networkMode, setNetworkMode] = useState<NetworkSimulationMode>('fast');

  const labStateRef = useRef(labState);
  labStateRef.current = labState;
  const activeChallengeIdRef = useRef(activeChallengeId);
  activeChallengeIdRef.current = activeChallengeId;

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

  const navigateReactRoute = useCallback(
    (
      next: {
        tab: LabTabId;
        subRoute?: 'lab' | 'selfcheck';
        bootcampMode?: BootcampRouteMode;
        bootcampDay?: 1 | 2 | 3 | 4 | 5 | 6;
        bootcampStage?: BootcampStageSlug;
        challengeId?: string;
      },
      opts?: { replace?: boolean }
    ) => {
      const nextSubRoute = next.subRoute ?? 'lab';
      const nextMode = next.bootcampMode ?? 'overview';
      setSubRoute(nextSubRoute);
      setActiveTab(next.tab);
      setBootcampMode(nextMode);
      setBootcampDay(next.bootcampDay);
      setBootcampStage(next.bootcampStage);

      if (typeof window !== 'undefined' && window.location.pathname.startsWith('/react')) {
        const targetUrl = buildReactLabUrl({
          tab: next.tab,
          subRoute: nextSubRoute,
          bootcampMode: nextMode,
          bootcampDay: next.bootcampDay,
          bootcampStage: next.bootcampStage,
          challengeId: next.challengeId,
        });
        const currentUrl = `${window.location.pathname}${window.location.search}`;
        if (currentUrl !== targetUrl) {
          if (opts?.replace) {
            window.history.replaceState({}, '', targetUrl);
          } else {
            window.history.pushState({}, '', targetUrl);
          }
        }
      }
    },
    []
  );

  // Sync browser Back / Forward across /react/* sub-pages without leaving /react
  useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    const onPopState = () => {
      if (!window.location.pathname.startsWith('/react')) return;
      const parsed = parseReactLabPath(
        window.location.pathname,
        window.location.search,
        activeChallengeIdRef.current
      );
      setSubRoute(parsed.subRoute);
      setActiveTab(parsed.tab);
      setBootcampMode(parsed.bootcampMode);
      setBootcampDay(parsed.bootcampDay);
      setBootcampStage(parsed.bootcampStage);
      if (parsed.challengeId && parsed.challengeId !== activeChallengeIdRef.current) {
        const target = resolveChallenge(parsed.challengeId);
        setActiveChallengeId(target.id);
        const saved = labStateRef.current.challengeProgress[target.id]?.lastFiles;
        const files = saved && Object.keys(saved).length > 0 ? saved : target.starterFiles;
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
      }
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const navigateToTab = useCallback(
    (tab: LabTabId) => {
      navigateReactRoute({
        tab,
        subRoute: 'lab',
        challengeId: tab === 'lab' ? activeChallengeIdRef.current : undefined,
      });
    },
    [navigateReactRoute]
  );

  const navigateToSelfCheck = useCallback(() => {
    navigateReactRoute({ tab: 'lab', subRoute: 'selfcheck' });
  }, [navigateReactRoute]);

  const navigateToTopPage = useCallback(
    (pageId: TopAcademyPageId) => {
      if (pageId === 'home') {
        navigateReactRoute({ tab: 'dashboard' });
      } else if (pageId === 'bootcamp') {
        navigateReactRoute({ tab: 'bootcamp', bootcampMode: 'overview' });
      } else if (pageId === 'simulacro') {
        navigateReactRoute({ tab: 'simulacro' });
      } else {
        navigateReactRoute({ tab: 'challenges' });
      }
    },
    [navigateReactRoute]
  );

  const handleOpenBootcampDay = useCallback(
    (day: 1 | 2 | 3 | 4 | 5 | 6, stage?: BootcampStageSlug) => {
      navigateReactRoute({
        tab: 'bootcamp',
        bootcampMode: 'session',
        bootcampDay: day,
        bootcampStage: stage,
      });
    },
    [navigateReactRoute]
  );

  const handleBootcampRouteChange = useCallback(
    (next: {
      mode: BootcampRouteMode;
      day?: 1 | 2 | 3 | 4 | 5 | 6;
      stage?: BootcampStageSlug;
    }) => {
      navigateReactRoute({
        tab: 'bootcamp',
        bootcampMode: next.mode,
        bootcampDay: next.day,
        bootcampStage: next.stage,
      });
    },
    [navigateReactRoute]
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
      navigateReactRoute({ tab: 'lab', challengeId: target.id });
    },
    [labState.challengeProgress, navigateReactRoute]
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
        onSelect: () => navigateToTopPage('home'),
      },
      {
        id: 'nav-bootcamp',
        group: 'Sección',
        label: 'Ir a Campus Bootcamp 6 Días',
        onSelect: () => navigateToTopPage('bootcamp'),
      },
      {
        id: 'nav-simulacro',
        group: 'Sección',
        label: 'Ir a Simulacro Técnico 3 Horas',
        onSelect: () => navigateToTopPage('simulacro'),
      },
      {
        id: 'nav-learn',
        group: 'Sección',
        label: 'Ir a Playbooks y Flashcards',
        onSelect: () => navigateToTab('learn'),
      },
      {
        id: 'nav-challenges',
        group: 'Sección',
        label: 'Ir a Catálogo de 30 Retos',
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
    navigateToTopPage,
  ]);

  const topPage = useMemo(
    () => resolveTopAcademyPage(activeTab, subRoute),
    [activeTab, subRoute]
  );

  const activeLibraryItemId = useMemo(() => {
    const targetKey: LabTabId | 'selfcheck' = subRoute === 'selfcheck' ? 'selfcheck' : activeTab;
    const match = LIBRARY_PRACTICE_ITEMS.find(
      (item) =>
        item.tab === targetKey ||
        (item.relatedTabs && item.relatedTabs.includes(targetKey))
    );
    return match ? match.id : 'challenges';
  }, [activeTab, subRoute]);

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
      } ${quietMode ? 'rl-quiet-mode' : ''} ${highContrast ? 'rl-high-contrast' : ''}`}
    >
      {/* Clean 3-Zone RiffanTV Academy Header */}
      <header className="rl-header sticky top-0 z-30 px-3 py-2 backdrop-blur sm:px-6">
        <div className="mx-auto flex max-w-[1440px] items-center justify-between gap-3">
          {/* Zone 1: Authentic RiffanTV Logo + React Lab Context */}
          <a
            href="/react"
            onClick={(e) => {
              e.preventDefault();
              navigateToTopPage('home');
            }}
            className="inline-flex items-center gap-2 whitespace-nowrap shrink-0"
          >
            <RiffanAnimatedLogo width={114} height={32} animate="none" />
            <span className="text-sm font-bold tracking-tight rl-text-primary sm:text-base">
              React Lab
            </span>
          </a>

          {/* Zone 2: 4 Clean Top-Level Academy Pages */}
          <nav
            aria-label="Navegación principal"
            className="hidden md:flex items-center gap-1.5"
          >
            {TOP_ACADEMY_NAV.map((item) => {
              const isActive = topPage === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => navigateToTopPage(item.id)}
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
                  {item.label}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: Discreet Utilities */}
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <div data-testid="lab-sync-status" className="hidden xl:inline-flex items-center gap-1.5">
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

      <main
        className={`mx-auto max-w-[1440px] px-3 sm:px-6 py-5 space-y-5 ${
          topPage === 'simulacro' ? 'pb-8' : 'pb-24 md:pb-8'
        }`}
      >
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

        {/* Contextual Sub-Navigation ONLY inside Biblioteca y Progreso (6 consolidated tabs + compact sub-switcher) */}
        {topPage === 'library' && (
          <div className="space-y-2.5">
            <ContextualTabs
              ariaLabel="Herramientas de Biblioteca y Progreso"
              items={LIBRARY_PRACTICE_ITEMS.map((item) => ({ id: item.id, label: item.label }))}
              activeId={activeLibraryItemId}
              onSelect={(itemId) => {
                const target = LIBRARY_PRACTICE_ITEMS.find((item) => item.id === itemId);
                if (!target) return;
                if (target.tab === 'selfcheck') navigateToSelfCheck();
                else navigateToTab(target.tab);
              }}
            />

            {activeLibraryItemId === 'curriculum' && (
              <div className="flex flex-wrap items-center gap-1.5 text-xs">
                {(
                  [
                    { tab: 'learn', label: 'Playbooks y Flashcards SM-2' },
                    { tab: 'drills', label: 'Práctica Corta (370)' },
                    { tab: 'quiz', label: 'Quiz Adaptativo' },
                    { tab: 'interviewer', label: 'Mock Interviews' },
                  ] as const
                ).map((sub) => (
                  <button
                    key={sub.tab}
                    type="button"
                    onClick={() => navigateToTab(sub.tab)}
                    className={`rounded-md border px-2.5 py-1 text-[11px] font-medium whitespace-nowrap transition-colors ${
                      activeTab === sub.tab ? 'rl-pill-btn-active' : 'rl-pill-btn'
                    }`}
                  >
                    {sub.label}
                  </button>
                ))}
              </div>
            )}

            {activeLibraryItemId === 'state-lab' && (
              <div className="flex flex-wrap items-center gap-1.5 text-xs">
                {(
                  [
                    { tab: 'state-lab', label: 'State Management Lab' },
                    { tab: 'architecture-lab', label: 'Architecture & ADR Lab' },
                  ] as const
                ).map((sub) => (
                  <button
                    key={sub.tab}
                    type="button"
                    onClick={() => navigateToTab(sub.tab)}
                    className={`rounded-md border px-2.5 py-1 text-[11px] font-medium whitespace-nowrap transition-colors ${
                      activeTab === sub.tab ? 'rl-pill-btn-active' : 'rl-pill-btn'
                    }`}
                  >
                    {sub.label}
                  </button>
                ))}
              </div>
            )}

            {activeLibraryItemId === 'overview' && (
              <div className="flex flex-wrap items-center gap-1.5 text-xs">
                <button
                  type="button"
                  onClick={() => navigateToTab('analytics')}
                  className={`rounded-md border px-2.5 py-1 text-[11px] font-medium whitespace-nowrap transition-colors ${
                    subRoute !== 'selfcheck' && activeTab === 'analytics'
                      ? 'rl-pill-btn-active'
                      : 'rl-pill-btn'
                  }`}
                >
                  Competencias y Repaso SM-2
                </button>
                <button
                  type="button"
                  onClick={() => navigateToTab('history')}
                  className={`rounded-md border px-2.5 py-1 text-[11px] font-medium whitespace-nowrap transition-colors ${
                    subRoute !== 'selfcheck' && activeTab === 'history'
                      ? 'rl-pill-btn-active'
                      : 'rl-pill-btn'
                  }`}
                >
                  Historial de Intentos
                </button>
                <button
                  type="button"
                  onClick={() => navigateToSelfCheck()}
                  className={`rounded-md border px-2.5 py-1 text-[11px] font-medium whitespace-nowrap transition-colors ${
                    subRoute === 'selfcheck' ? 'rl-pill-btn-active' : 'rl-pill-btn'
                  }`}
                >
                  Diagnóstico del Motor (SC-01..10)
                </button>
              </div>
            )}
          </div>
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
                onOpenBootcampDay={handleOpenBootcampDay}
                onOpenSimulacro={() => navigateToTopPage('simulacro')}
                onOpenChallenge={(cid) => {
                  handleSelectChallenge(cid);
                }}
              />
            )}

            {activeTab === 'challenges' && (
              <ChallengeLibraryView
                challenges={CHALLENGES_CATALOG}
                labState={labState}
                onOpenChallenge={(cid) => {
                  handleSelectChallenge(cid);
                }}
              />
            )}

            {activeTab === 'bootcamp' && (
              <BootcampView
                labState={labState}
                updateLabState={updateLabState}
                executionController={controllerRef.current}
                routeMode={bootcampMode}
                routeDay={bootcampDay}
                routeStage={bootcampStage}
                onRouteChange={handleBootcampRouteChange}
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
                quietMode={quietMode}
                onQuietModeChange={handleQuietModeChange}
                highContrast={highContrast}
                onHighContrastChange={handleHighContrastChange}
                updateLabState={updateLabState}
                onSyncNow={syncToCloudNow}
                onLinkUserCode={linkUserCode}
                onGoogleCredential={authenticateWithGoogleCredential}
                onImportJson={importJsonState}
                onOpenChallenge={(cid) => {
                  handleSelectChallenge(cid);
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
                executionController={controllerRef.current}
                updateLabState={updateLabState}
                onExitSimulacro={() => navigateToTopPage('home')}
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
                }}
              />
            )}
          </>
        )}
      </main>

      {/* Mobile 4-Item Bottom Navigation Bar (hidden during 3h exam workstation for full-screen focus) */}
      {topPage !== 'simulacro' && (
        <nav
          aria-label="Navegación móvil"
          style={{
            backgroundColor: 'var(--rl-header-bg)',
            borderTop: '1px solid var(--rl-border)',
          }}
          className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-4 backdrop-blur md:hidden"
        >
          {TOP_ACADEMY_NAV.map((item) => {
            const isActive = topPage === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => navigateToTopPage(item.id)}
                style={{
                  color: isActive ? 'var(--rl-accent-text)' : 'var(--rl-text-secondary)',
                  borderTop: isActive ? '2px solid var(--rl-accent)' : '2px solid transparent',
                }}
                className="flex min-h-[48px] flex-col items-center justify-center px-1 py-2 text-[11px] font-semibold"
              >
                {item.mobileLabel}
              </button>
            );
          })}
        </nav>
      )}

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
