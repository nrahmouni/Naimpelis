import { create } from 'zustand';
import type { CatalogMovie } from '../types';
import type {
  AnalyzeCineStudioInput,
  CineStudioAiAssistAction,
  CineStudioAiAssistResult,
  CineStudioAiCapabilityManifest,
  CineStudioDubbingVariant,
  CineStudioErrorReportIssue,
  CineStudioProject,
  CineStudioReframeMode,
  CineStudioSceneClip,
} from '../../shared/cineStudioTypes';
import type { CineStudioSourceOption } from '../../shared/cineStudioSourceResolver';

export interface CineStudioSyncCheckResult {
  earlyUrl: string;
  lateUrl: string;
  earlySec: number;
  lateSec: number;
  earlyLine: string;
  lateLine: string;
}

interface CineStudioState {
  projects: CineStudioProject[];
  activeProject: CineStudioProject | null;
  selectedSceneId: string | null;
  seedMovie: CatalogMovie | null;
  analyzing: boolean;
  copilotLoading: boolean;
  aiAssistAction: CineStudioAiAssistAction | null;
  aiCapabilities: CineStudioAiCapabilityManifest | null;
  lastAiResult: Omit<CineStudioAiAssistResult, 'project'> | null;
  ttsLoadingSceneId: string | null;
  reimportingJson: boolean;
  savingPatch: boolean;
  hasUnrenderedChanges: boolean;
  renderStarting: boolean;
  renderRequestedPart: number | null;
  renderError: string | null;
  renderBlockedIssues: CineStudioErrorReportIssue[];
  renderCanOverride: boolean;
  sourcesLoading: boolean;
  switchingSource: boolean;
  sourceSwitchError: string | null;
  calibratingSrt: boolean;
  syncCheckLoading: boolean;
  syncCheckResult: CineStudioSyncCheckResult | null;
  normalizingFraming: boolean;
  adaptingVoiceAccent: boolean;
  hookBRenderingPart: number | null;
  coverExportingPart: number | null;
  renderingViralClipId: string | null;
  error: string | null;
  copilotSummary: string | null;
  historyPast: CineStudioProject[];
  historyFuture: CineStudioProject[];

  setSeedMovie: (movie: CatalogMovie | null) => void;
  setError: (err: string | null) => void;
  selectScene: (sceneId: string | null) => void;
  loadProjects: () => Promise<void>;
  selectProject: (projectId: string) => Promise<void>;
  analyzeMovie: (input: AnalyzeCineStudioInput) => Promise<CineStudioProject | null>;
  patchProject: (patch: Partial<CineStudioProject>, pushUndo?: boolean) => Promise<void>;
  undo: () => Promise<void>;
  redo: () => Promise<void>;
  swapSceneCandidate: (sceneId: string, candidateId: string) => Promise<void>;
  moveScene: (sceneId: string, direction: 'left' | 'right') => Promise<void>;
  duplicateScene: (sceneId: string) => Promise<void>;
  splitScene: (sceneId: string) => Promise<void>;
  deleteScene: (sceneId: string) => Promise<void>;
  regenerateSceneTts: (
    sceneId: string,
    payload: { narrationText?: string; subtitleText?: string; voiceId?: string; voiceRate?: number }
  ) => Promise<boolean>;
  runCopilotEdit: (instruction: string) => Promise<string | null>;
  loadAiCapabilities: () => Promise<void>;
  runAiAssist: (
    action: CineStudioAiAssistAction,
    opts?: { sceneId?: string; instruction?: string }
  ) => Promise<CineStudioAiAssistResult | null>;
  reimportScriptJson: (rawJson: string) => Promise<boolean>;
  fetchProjectSources: (opts?: {
    preferLang?: string;
    forceRefresh?: boolean;
  }) => Promise<CineStudioSourceOption[]>;
  switchProjectSource: (opts: {
    preferLang?: string;
    directUrl?: string;
    sourceLabel?: string;
    sourceProvider?: string;
    singleLanguageOnly?: boolean;
  }) => Promise<{ ok: boolean; error?: string; label?: string }>;
  autoCalibrateSrt: (opts: {
    projectId?: string;
    srtText?: string;
    sourceUrl?: string;
    directUrl?: string;
    preferLang?: string;
    audioStreamIndex?: number;
    videoDurationSec?: number;
  }) => Promise<{
    ok: boolean;
    srtOffsetMs?: number;
    srtDriftRatio?: number;
    syncConfidence?: number;
    earlyOffsetMs?: number;
    lateOffsetMs?: number;
    warning?: string;
    error?: string;
  }>;
  checkSyncTwoPoint: (srtText?: string) => Promise<{ ok: boolean; error?: string }>;
  clearSyncCheckResult: () => void;
  normalizeFraming: (framingMode?: CineStudioReframeMode) => Promise<{ ok: boolean; error?: string }>;
  adaptVoiceAccent: (targetVariant?: CineStudioDubbingVariant) => Promise<{ ok: boolean; error?: string }>;
  renderPartHookB: (
    partNumber: number,
    override?: { hookTitle?: string; text?: string; emotion?: string }
  ) => Promise<{ ok: boolean; usedCachedTail?: boolean; error?: string }>;
  exportPartCoverPng: (
    partNumber: number
  ) => Promise<{ ok: boolean; coverPngUrl?: string; coverPngFileName?: string; error?: string }>;
  renderViralClip: (
    clipId: string
  ) => Promise<{ ok: boolean; renderedCount?: number; error?: string }>;
  startRender: (opts?: {
    partNumber?: number;
    renderScope?: 'parts' | 'viral_clips' | 'all';
    ignoreBlockingErrors?: boolean;
  }) => Promise<void>;
  cancelRender: () => Promise<void>;
  deleteProject: (projectId: string) => Promise<boolean>;
}

let activeEventSource: EventSource | null = null;
let pollFallbackTimer: number | null = null;
let watchdogTimer: number | null = null;
let visibilityHandler: (() => void) | null = null;

function stopProjectStream() {
  if (activeEventSource) {
    activeEventSource.close();
    activeEventSource = null;
  }
  if (pollFallbackTimer !== null) {
    window.clearInterval(pollFallbackTimer);
    pollFallbackTimer = null;
  }
  if (watchdogTimer !== null) {
    window.clearInterval(watchdogTimer);
    watchdogTimer = null;
  }
  if (visibilityHandler && typeof document !== 'undefined') {
    document.removeEventListener('visibilitychange', visibilityHandler);
    visibilityHandler = null;
  }
}

export const useCineStudioStore = create<CineStudioState>((set, get) => {
  const applyProjectState = (project: CineStudioProject) => {
    set((state) => {
      const exists = state.projects.some((p) => p.id === project.id);
      const nextProjects = exists
        ? state.projects.map((p) => (p.id === project.id ? project : p))
        : [project, ...state.projects];
      const isTargetActive = state.activeProject?.id === project.id || !state.activeProject;
      const currentSceneValid =
        state.selectedSceneId && project.scenes.some((s) => s.id === state.selectedSceneId);
      const stillAnalyzing = project.status === 'analyzing';
      const nextError =
        isTargetActive && project.status === 'failed'
          ? project.error || project.statusMessage || 'Error exportando el vídeo'
          : isTargetActive && (project.status === 'rendering' || project.status === 'completed')
            ? null
            : state.error;
      const nextRenderError =
        isTargetActive && project.status === 'failed'
          ? project.error || project.statusMessage || 'Error exportando el vídeo'
          : isTargetActive && (project.status === 'rendering' || project.status === 'completed')
            ? null
            : state.renderError;
      return {
        projects: nextProjects,
        activeProject: isTargetActive ? project : state.activeProject,
        selectedSceneId: currentSceneValid ? state.selectedSceneId : project.scenes[0]?.id || null,
        analyzing: state.activeProject?.id === project.id ? stillAnalyzing : state.analyzing,
        hasUnrenderedChanges:
          state.activeProject?.id === project.id &&
          (project.status === 'rendering' ||
            (state.activeProject.status === 'rendering' && project.status === 'completed'))
            ? false
            : state.hasUnrenderedChanges,
        error: nextError,
        renderError: nextRenderError,
        ...(isTargetActive && (project.status === 'rendering' || project.status === 'completed')
          ? { renderBlockedIssues: [], renderCanOverride: false }
          : {}),
      };
    });
  };

  const subscribeStream = (projectId: string, waitForReady = false) => {
    stopProjectStream();
    if (typeof window === 'undefined') return;

    const isTerminal = (status: CineStudioProject['status']) =>
      status === 'completed' ||
      status === 'failed' ||
      status === 'cancelled' ||
      (waitForReady && status === 'ready');

    let lastEventAt = Date.now();
    let pollInFlight = false;

    const pollOnce = async () => {
      if (pollInFlight) return;
      pollInFlight = true;
      try {
        const res = await fetch(`/api/cinestudio/projects/${encodeURIComponent(projectId)}`, {
          cache: 'no-store',
        });
        if (!res.ok) return;
        const json = (await res.json()) as { project?: CineStudioProject };
        if (json.project) {
          lastEventAt = Date.now();
          applyProjectState(json.project);
          if (isTerminal(json.project.status)) {
            stopProjectStream();
          }
        }
      } catch {
        // ignore transient polling error
      } finally {
        pollInFlight = false;
      }
    };

    const startPolling = () => {
      if (pollFallbackTimer !== null) return;
      pollFallbackTimer = window.setInterval(() => {
        void pollOnce();
      }, 1500);
    };

    if (typeof document !== 'undefined') {
      visibilityHandler = () => {
        if (document.visibilityState === 'visible') {
          void pollOnce();
        }
      };
      document.addEventListener('visibilitychange', visibilityHandler);
    }

    if (typeof EventSource === 'undefined') {
      startPolling();
      return;
    }

    const es = new EventSource(`/api/cinestudio/projects/${encodeURIComponent(projectId)}/stream`);
    activeEventSource = es;

    const handleProjectPayload = (raw: string) => {
      try {
        const parsed = JSON.parse(raw) as CineStudioProject;
        if (parsed && parsed.id === projectId) {
          lastEventAt = Date.now();
          applyProjectState(parsed);
          if (isTerminal(parsed.status)) {
            stopProjectStream();
          }
        }
      } catch {
        // ignore malformed chunk
      }
    };

    es.addEventListener('project', (evt) => {
      handleProjectPayload((evt as MessageEvent).data);
    });

    es.onerror = () => {
      if (activeEventSource === es) {
        es.close();
        activeEventSource = null;
      }
      startPolling();
    };

    // Backup watchdog for mobile 4G/5G networks where EventSource can silently stall without firing onerror.
    watchdogTimer = window.setInterval(() => {
      if (Date.now() - lastEventAt >= 3500) {
        void pollOnce();
      }
    }, 4000);
  };

  const syncPatchToServer = async (projectId: string, patch: Partial<CineStudioProject>) => {
    set({ savingPatch: true });
    try {
      const res = await fetch(`/api/cinestudio/projects/${encodeURIComponent(projectId)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(patch),
      });
      if (res.ok) {
        const json = (await res.json()) as { project?: CineStudioProject };
        if (json.project) applyProjectState(json.project);
      } else {
        const json = (await res.json().catch(() => ({}))) as { error?: string };
        if (json.error) set({ error: json.error });
      }
    } finally {
      set({ savingPatch: false });
    }
  };

  return {
    projects: [],
    activeProject: null,
    selectedSceneId: null,
    seedMovie: null,
    analyzing: false,
    copilotLoading: false,
    aiAssistAction: null,
    aiCapabilities: null,
    lastAiResult: null,
    ttsLoadingSceneId: null,
    reimportingJson: false,
    savingPatch: false,
    hasUnrenderedChanges: false,
    renderStarting: false,
    renderRequestedPart: null,
    renderError: null,
    renderBlockedIssues: [],
    renderCanOverride: false,
    sourcesLoading: false,
    switchingSource: false,
    sourceSwitchError: null,
    calibratingSrt: false,
    syncCheckLoading: false,
    syncCheckResult: null,
    normalizingFraming: false,
    adaptingVoiceAccent: false,
    hookBRenderingPart: null,
    coverExportingPart: null,
    renderingViralClipId: null,
    error: null,
    copilotSummary: null,
    historyPast: [],
    historyFuture: [],

    setSeedMovie: (movie) => set({ seedMovie: movie }),
    setError: (err) => set({ error: err, ...(err === null ? { renderError: null, renderBlockedIssues: [], renderCanOverride: false } : {}) }),
    selectScene: (sceneId) => set({ selectedSceneId: sceneId }),

    loadAiCapabilities: async () => {
      try {
        const res = await fetch('/api/cinestudio/ai/capabilities');
        if (!res.ok) return;
        const json = (await res.json()) as { capabilities?: CineStudioAiCapabilityManifest };
        if (json.capabilities) {
          set({ aiCapabilities: json.capabilities });
        }
      } catch {
        // ignore capabilities fetch failures
      }
    },

    loadProjects: async () => {
      try {
        const res = await fetch('/api/cinestudio/projects');
        if (!res.ok) return;
        const json = (await res.json()) as { projects?: CineStudioProject[] };
        const list = Array.isArray(json.projects) ? json.projects : [];
        set((state) => {
          const active =
            (state.activeProject && list.find((p) => p.id === state.activeProject?.id)) ||
            state.activeProject ||
            list[0] ||
            null;
          const sceneId =
            state.selectedSceneId && active?.scenes.some((s) => s.id === state.selectedSceneId)
              ? state.selectedSceneId
              : active?.scenes[0]?.id || null;
          return {
            projects: list,
            activeProject: active,
            selectedSceneId: sceneId,
          };
        });
      } catch {
        // ignore load failures
      }
    },

    selectProject: async (projectId) => {
      stopProjectStream();
      set({
        historyPast: [],
        historyFuture: [],
        hasUnrenderedChanges: false,
        error: null,
        sourceSwitchError: null,
        syncCheckResult: null,
        copilotSummary: null,
      });
      const local = get().projects.find((p) => p.id === projectId);
      if (local) {
        set({
          activeProject: local,
          selectedSceneId: local.scenes[0]?.id || null,
          error: local.status === 'failed' ? local.error || local.statusMessage || 'Error exportando el vídeo' : null,
        });
      }
      try {
        const res = await fetch(`/api/cinestudio/projects/${encodeURIComponent(projectId)}`, {
          cache: 'no-store',
        });
        if (res.ok) {
          const json = (await res.json()) as { project?: CineStudioProject };
          if (json.project) {
            applyProjectState(json.project);
            if (json.project.status === 'rendering' || json.project.status === 'analyzing') {
              subscribeStream(json.project.id, json.project.status === 'analyzing');
            }
          }
        }
      } catch {
        // ignore
      }
    },

    analyzeMovie: async (input) => {
      stopProjectStream();
      set({
        analyzing: true,
        hasUnrenderedChanges: false,
        error: null,
        syncCheckResult: null,
        copilotSummary: null,
        historyPast: [],
        historyFuture: [],
      });
      try {
        const res = await fetch('/api/cinestudio/projects/analyze', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(input),
        });
        const json = (await res.json().catch(() => ({}))) as {
          project?: CineStudioProject;
          error?: string;
        };
        if (!res.ok || !json.project) {
          set({ analyzing: false, error: json.error || 'No se pudo analizar la película' });
          return null;
        }
        const proj = json.project;
        set((state) => ({
          analyzing: proj.status === 'analyzing',
          projects: [proj, ...state.projects.filter((p) => p.id !== proj.id)],
          activeProject: proj,
          selectedSceneId: proj.scenes[0]?.id || null,
        }));
        if (proj.status === 'analyzing') {
          subscribeStream(proj.id, true);
        }
        return proj;
      } catch (err) {
        set({
          analyzing: false,
          error: (err as Error)?.message || 'Error conectando con CineStudio Pro',
        });
        return null;
      }
    },

    patchProject: async (patch, pushUndo = true) => {
      const curr = get().activeProject;
      if (!curr) return;
      const next: CineStudioProject = {
        ...curr,
        ...patch,
        updatedAt: Date.now(),
      };
      set((state) => ({
        activeProject: next,
        projects: state.projects.map((p) => (p.id === next.id ? next : p)),
        hasUnrenderedChanges: state.hasUnrenderedChanges || curr.status === 'completed',
        historyPast: pushUndo ? [...state.historyPast.slice(-24), curr] : state.historyPast,
        historyFuture: pushUndo ? [] : state.historyFuture,
      }));
      await syncPatchToServer(curr.id, patch);
    },

    undo: async () => {
      const { historyPast, activeProject, historyFuture } = get();
      if (historyPast.length === 0 || !activeProject) return;
      const previous = historyPast[historyPast.length - 1];
      set({
        activeProject: previous,
        projects: get().projects.map((p) => (p.id === previous.id ? previous : p)),
        hasUnrenderedChanges: get().hasUnrenderedChanges || activeProject.status === 'completed',
        historyPast: historyPast.slice(0, -1),
        historyFuture: [activeProject, ...historyFuture.slice(0, 24)],
      });
      await syncPatchToServer(previous.id, previous);
    },

    redo: async () => {
      const { historyFuture, activeProject, historyPast } = get();
      if (historyFuture.length === 0 || !activeProject) return;
      const next = historyFuture[0];
      set({
        activeProject: next,
        projects: get().projects.map((p) => (p.id === next.id ? next : p)),
        hasUnrenderedChanges: get().hasUnrenderedChanges || activeProject.status === 'completed',
        historyPast: [...historyPast.slice(-24), activeProject],
        historyFuture: historyFuture.slice(1),
      });
      await syncPatchToServer(next.id, next);
    },

    swapSceneCandidate: async (sceneId, candidateId) => {
      const proj = get().activeProject;
      if (!proj) return;
      const cand = proj.candidatePool.find((c) => c.id === candidateId);
      if (!cand) return;
      const updatedScenes = proj.scenes.map((sc) =>
        sc.id === sceneId
          ? {
              ...sc,
              sourceStartSec: cand.startSec,
              sourceDurationSec: Math.max(sc.sourceDurationSec, cand.durationSec),
              focalPanRatio: cand.focalPanRatio,
              thumbnailDataUrl: cand.thumbnailDataUrl || sc.thumbnailDataUrl,
              audioPeakScore: cand.audioPeakScore,
              trimInSec: 0,
              trimOutSec: 0,
            }
          : sc
      );
      await get().patchProject({ scenes: updatedScenes }, true);
    },

    moveScene: async (sceneId, direction) => {
      const proj = get().activeProject;
      if (!proj) return;
      const idx = proj.scenes.findIndex((s) => s.id === sceneId);
      if (idx < 0) return;
      const swapIdx = direction === 'left' ? idx - 1 : idx + 1;
      if (swapIdx < 0 || swapIdx >= proj.scenes.length) return;
      const next = [...proj.scenes];
      const [moved] = next.splice(idx, 1);
      next.splice(swapIdx, 0, moved);
      await get().patchProject({ scenes: next }, true);
    },

    duplicateScene: async (sceneId) => {
      const proj = get().activeProject;
      if (!proj) return;
      const idx = proj.scenes.findIndex((s) => s.id === sceneId);
      if (idx < 0) return;
      const orig = proj.scenes[idx];
      if (proj.editorialEvidence) {
        const nextUnused = proj.candidatePool.find(
          (cand) => !proj.scenes.some((sc) => Math.abs(sc.sourceStartSec - cand.startSec) < 3)
        );
        if (nextUnused) {
          const clone: CineStudioSceneClip = {
            ...orig,
            id: `sc_${Date.now().toString(36)}`,
            actTitle: `${orig.actTitle} (Copia)`,
            sourceStartSec: nextUnused.startSec,
            sourceDurationSec: Math.min(orig.sourceDurationSec, nextUnused.durationSec),
            trimInSec: 0,
            trimOutSec: 0,
            thumbnailDataUrl: nextUnused.thumbnailDataUrl || orig.thumbnailDataUrl,
            focalPanRatio: nextUnused.focalPanRatio,
            audioPeakScore: nextUnused.audioPeakScore,
          };
          const next = [...proj.scenes];
          next.splice(idx + 1, 0, clone);
          next.sort((a, b) => a.sourceStartSec - b.sourceStartSec);
          set({ selectedSceneId: clone.id });
          await get().patchProject({ scenes: next }, true);
          return;
        }
        await get().splitScene(sceneId);
        return;
      }
      const clone: CineStudioSceneClip = {
        ...orig,
        id: `sc_${Date.now().toString(36)}`,
        actTitle: `${orig.actTitle} (Copia)`,
      };
      const next = [...proj.scenes];
      next.splice(idx + 1, 0, clone);
      set({ selectedSceneId: clone.id });
      await get().patchProject({ scenes: next }, true);
    },

    splitScene: async (sceneId) => {
      const proj = get().activeProject;
      if (!proj) return;
      const idx = proj.scenes.findIndex((s) => s.id === sceneId);
      if (idx < 0) return;
      const orig = proj.scenes[idx];
      const usableDur = Math.max(6, orig.sourceDurationSec - orig.trimInSec - orig.trimOutSec);
      const half = Math.max(3, Math.round(usableDur / 2));
      const first: CineStudioSceneClip = {
        ...orig,
        sourceDurationSec: half,
        trimInSec: 0,
        trimOutSec: 0,
      };
      const second: CineStudioSceneClip = {
        ...orig,
        id: `sc_${Date.now().toString(36)}_b`,
        sourceStartSec: orig.sourceStartSec + orig.trimInSec + half,
        sourceDurationSec: Math.max(3, usableDur - half),
        trimInSec: 0,
        trimOutSec: 0,
        narrationText: '',
        subtitleText: orig.subtitleText,
        narrationAudioFile: undefined,
        narrationAudioUrl: undefined,
        wordTimestamps: [],
      };
      const next = [...proj.scenes];
      next.splice(idx, 1, first, second);
      await get().patchProject({ scenes: next }, true);
    },

    deleteScene: async (sceneId) => {
      const proj = get().activeProject;
      if (!proj || proj.scenes.length <= 1) return;
      const next = proj.scenes.filter((s) => s.id !== sceneId);
      if (get().selectedSceneId === sceneId) {
        set({ selectedSceneId: next[0]?.id || null });
      }
      await get().patchProject({ scenes: next }, true);
    },

    regenerateSceneTts: async (sceneId, payload) => {
      const proj = get().activeProject;
      if (!proj) return false;
      set({ ttsLoadingSceneId: sceneId, error: null });
      try {
        const res = await fetch(
          `/api/cinestudio/projects/${encodeURIComponent(proj.id)}/scenes/${encodeURIComponent(sceneId)}/tts`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload),
          }
        );
        const json = (await res.json().catch(() => ({}))) as {
          project?: CineStudioProject;
          error?: string;
        };
        if (!res.ok || !json.project) {
          set({ error: json.error || 'No se pudo regenerar la locución' });
          return false;
        }
        applyProjectState(json.project);
        if (proj.status === 'completed') {
          set({ hasUnrenderedChanges: true });
        }
        return true;
      } finally {
        set({ ttsLoadingSceneId: null });
      }
    },

    runCopilotEdit: async (instruction) => {
      const proj = get().activeProject;
      if (!proj || !instruction.trim()) return null;
      set((state) => ({
        copilotLoading: true,
        error: null,
        historyPast: [...state.historyPast.slice(-24), proj],
        historyFuture: [],
      }));
      try {
        const res = await fetch(`/api/cinestudio/projects/${encodeURIComponent(proj.id)}/copilot`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ instruction }),
        });
        const json = (await res.json().catch(() => ({}))) as {
          project?: CineStudioProject;
          summary?: string;
          error?: string;
        };
        if (!res.ok || !json.project) {
          set({ copilotLoading: false, error: json.error || 'El Copiloto no pudo aplicar el cambio' });
          return null;
        }
        applyProjectState(json.project);
        set({
          copilotLoading: false,
          copilotSummary: json.summary || 'Edición aplicada',
          hasUnrenderedChanges: get().hasUnrenderedChanges || proj.status === 'completed',
        });
        return json.summary || null;
      } catch (err) {
        set({ copilotLoading: false, error: (err as Error)?.message || 'Error aplicando edición local' });
        return null;
      }
    },

    runAiAssist: async (action, opts) => {
      const proj = get().activeProject;
      if (!proj) return null;
      set((state) => ({
        aiAssistAction: action,
        error: null,
        historyPast: [...state.historyPast.slice(-24), proj],
        historyFuture: [],
      }));
      try {
        const res = await fetch(
          `/api/cinestudio/projects/${encodeURIComponent(proj.id)}/ai-assist`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              action,
              ...(opts?.sceneId ? { sceneId: opts.sceneId } : {}),
              ...(opts?.instruction ? { instruction: opts.instruction } : {}),
            }),
          }
        );
        const json = (await res.json().catch(() => ({}))) as Partial<CineStudioAiAssistResult> & {
          error?: string;
        };
        if (!res.ok || !json.project) {
          set({
            aiAssistAction: null,
            error: json.error || 'No se pudo ejecutar la herramienta local',
          });
          return null;
        }
        applyProjectState(json.project);
        const metaResult: Omit<CineStudioAiAssistResult, 'project'> = {
          action: json.action || action,
          fallbackUsed: Boolean(json.fallbackUsed),
          fallbackReason: json.fallbackReason,
          model: json.model || 'deterministic-nle',
          durationMs: typeof json.durationMs === 'number' ? json.durationMs : 0,
          summary: json.summary || 'Ajuste aplicado',
          generatedText: json.generatedText,
          items: json.items,
        };
        set({
          aiAssistAction: null,
          lastAiResult: metaResult,
          copilotSummary: metaResult.summary,
          hasUnrenderedChanges: get().hasUnrenderedChanges || proj.status === 'completed',
        });
        return { ...metaResult, project: json.project };
      } catch (err) {
        set({
          aiAssistAction: null,
          error: (err as Error)?.message || 'Error ejecutando la herramienta local en CineStudio',
        });
        return null;
      }
    },

    reimportScriptJson: async (rawJson) => {
      const proj = get().activeProject;
      const trimmed = rawJson.trim();
      if (!proj || !trimmed) return false;
      set((state) => ({
        reimportingJson: true,
        error: null,
        historyPast: [...state.historyPast.slice(-24), proj],
        historyFuture: [],
      }));
      try {
        const res = await fetch(
          `/api/cinestudio/projects/${encodeURIComponent(proj.id)}/reimport-json`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ externalScriptJson: trimmed }),
          }
        );
        const json = (await res.json().catch(() => ({}))) as {
          project?: CineStudioProject;
          error?: string;
        };
        if (!res.ok || !json.project) {
          set({
            reimportingJson: false,
            error: json.error || 'No se pudo importar el JSON corregido',
          });
          return false;
        }
        applyProjectState(json.project);
        set({
          reimportingJson: false,
          hasUnrenderedChanges: true,
          copilotSummary: 'JSON corregido aplicado con caché de locuciones preservado.',
        });
        return true;
      } catch (err) {
        set({
          reimportingJson: false,
          error: (err as Error)?.message || 'Error conectando para reimportar el JSON',
        });
        return false;
      }
    },

    fetchProjectSources: async (opts) => {
      const proj = get().activeProject;
      if (!proj) return [];
      set({ sourcesLoading: true, sourceSwitchError: null });
      try {
        const qs = new URLSearchParams();
        if (opts?.preferLang) qs.set('preferLang', opts.preferLang);
        if (opts?.forceRefresh) qs.set('refresh', '1');
        const res = await fetch(
          `/api/cinestudio/projects/${encodeURIComponent(proj.id)}/sources${qs.toString() ? `?${qs.toString()}` : ''}`,
          { cache: 'no-store' }
        );
        const json = (await res.json().catch(() => ({}))) as {
          project?: CineStudioProject;
          availableSources?: CineStudioSourceOption[];
          failureReason?: string;
          error?: string;
        };
        if (json.project) applyProjectState(json.project);
        if (!res.ok) {
          set({ sourceSwitchError: json.error || 'No se pudieron consultar los servidores disponibles.' });
          return [];
        }
        const list = Array.isArray(json.availableSources) ? json.availableSources : [];
        if (list.length === 0 && json.failureReason) {
          set({ sourceSwitchError: json.failureReason });
        }
        return list;
      } catch (err) {
        set({
          sourceSwitchError:
            (err as Error)?.message || 'Error consultando servidores compatibles.',
        });
        return [];
      } finally {
        set({ sourcesLoading: false });
      }
    },

    switchProjectSource: async (opts) => {
      const proj = get().activeProject;
      if (!proj || get().switchingSource) {
        return { ok: false, error: 'Operación en curso.' };
      }
      set({ switchingSource: true, sourceSwitchError: null });
      try {
        const res = await fetch(
          `/api/cinestudio/projects/${encodeURIComponent(proj.id)}/source`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(opts),
          }
        );
        const json = (await res.json().catch(() => ({}))) as {
          project?: CineStudioProject;
          activeSource?: { label?: string };
          error?: string;
        };
        if (!res.ok || !json.project) {
          const msg = json.error || 'No se pudo cambiar la fuente de vídeo.';
          set({ sourceSwitchError: msg });
          return { ok: false, error: msg };
        }
        applyProjectState(json.project);
        set({ sourceSwitchError: null });
        return { ok: true, label: json.activeSource?.label };
      } catch (err) {
        const msg =
          (err as Error)?.message || 'Error conectando para cambiar la fuente de vídeo.';
        set({ sourceSwitchError: msg });
        return { ok: false, error: msg };
      } finally {
        set({ switchingSource: false });
      }
    },

    autoCalibrateSrt: async (opts) => {
      if (get().calibratingSrt) {
        return { ok: false, error: 'Calibración en curso.' };
      }
      set({ calibratingSrt: true });
      try {
        const res = await fetch('/api/cinestudio/srt-auto-calibrate', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(opts),
        });
        const json = (await res.json().catch(() => ({}))) as {
          ok?: boolean;
          srtOffsetMs?: number;
          srtDriftRatio?: number;
          syncConfidence?: number;
          earlyOffsetMs?: number;
          lateOffsetMs?: number;
          warning?: string;
          project?: CineStudioProject;
          error?: string;
        };
        if (!res.ok || !json.ok) {
          return {
            ok: false,
            error: json.error || 'No se pudo auto-calibrar el archivo .SRT.',
          };
        }
        if (json.project) applyProjectState(json.project);
        return {
          ok: true,
          srtOffsetMs: json.srtOffsetMs,
          srtDriftRatio: json.srtDriftRatio,
          syncConfidence: json.syncConfidence,
          earlyOffsetMs: json.earlyOffsetMs,
          lateOffsetMs: json.lateOffsetMs,
          warning: json.warning,
        };
      } catch (err) {
        return {
          ok: false,
          error: (err as Error)?.message || 'Error conectando para calibrar SRT.',
        };
      } finally {
        set({ calibratingSrt: false });
      }
    },

    checkSyncTwoPoint: async (srtText) => {
      const proj = get().activeProject;
      if (!proj || get().syncCheckLoading) {
        return { ok: false, error: 'Operación en curso.' };
      }
      set({ syncCheckLoading: true });
      try {
        const res = await fetch(
          `/api/cinestudio/projects/${encodeURIComponent(proj.id)}/check-sync-2pt`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(srtText ? { srtText } : {}),
          }
        );
        const json = (await res.json().catch(() => ({}))) as Partial<CineStudioSyncCheckResult> & {
          ok?: boolean;
          error?: string;
        };
        if (!res.ok || !json.ok || !json.earlyUrl || !json.lateUrl) {
          return {
            ok: false,
            error: json.error || 'No se pudieron generar los clips de comprobación de sincronía.',
          };
        }
        set({
          syncCheckResult: {
            earlyUrl: json.earlyUrl,
            lateUrl: json.lateUrl,
            earlySec: Number(json.earlySec || 0),
            lateSec: Number(json.lateSec || 0),
            earlyLine: String(json.earlyLine || ''),
            lateLine: String(json.lateLine || ''),
          },
        });
        return { ok: true };
      } catch (err) {
        return {
          ok: false,
          error: (err as Error)?.message || 'Error generando comprobación de sincronía.',
        };
      } finally {
        set({ syncCheckLoading: false });
      }
    },

    clearSyncCheckResult: () => set({ syncCheckResult: null }),

    normalizeFraming: async (framingMode) => {
      const proj = get().activeProject;
      if (!proj || get().normalizingFraming) {
        return { ok: false, error: 'Operación en curso.' };
      }
      set({ normalizingFraming: true });
      try {
        const res = await fetch(
          `/api/cinestudio/projects/${encodeURIComponent(proj.id)}/normalize-framing`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(framingMode ? { framingMode } : {}),
          }
        );
        const json = (await res.json().catch(() => ({}))) as {
          ok?: boolean;
          project?: CineStudioProject;
          error?: string;
        };
        if (!res.ok || !json.ok || !json.project) {
          return { ok: false, error: json.error || 'No se pudo unificar el encuadre.' };
        }
        applyProjectState(json.project);
        set({ hasUnrenderedChanges: json.project.status === 'completed' ? true : get().hasUnrenderedChanges });
        return { ok: true };
      } catch (err) {
        return { ok: false, error: (err as Error)?.message || 'Error unificando el encuadre.' };
      } finally {
        set({ normalizingFraming: false });
      }
    },

    adaptVoiceAccent: async (targetVariant) => {
      const proj = get().activeProject;
      if (!proj || get().adaptingVoiceAccent) {
        return { ok: false, error: 'Operación en curso.' };
      }
      set({ adaptingVoiceAccent: true });
      try {
        const res = await fetch(
          `/api/cinestudio/projects/${encodeURIComponent(proj.id)}/adapt-voice-accent`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(targetVariant ? { targetVariant } : {}),
          }
        );
        const json = (await res.json().catch(() => ({}))) as {
          ok?: boolean;
          project?: CineStudioProject;
          error?: string;
        };
        if (!res.ok || !json.ok || !json.project) {
          return { ok: false, error: json.error || 'No se pudo adaptar la voz al acento.' };
        }
        applyProjectState(json.project);
        set({ hasUnrenderedChanges: json.project.status === 'completed' ? true : get().hasUnrenderedChanges });
        return { ok: true };
      } catch (err) {
        return { ok: false, error: (err as Error)?.message || 'Error adaptando la voz.' };
      } finally {
        set({ adaptingVoiceAccent: false });
      }
    },

    renderPartHookB: async (partNumber, override) => {
      const proj = get().activeProject;
      if (!proj || get().hookBRenderingPart !== null) {
        return { ok: false, error: 'Renderizado de Gancho B en curso.' };
      }
      set({ hookBRenderingPart: partNumber, error: null });
      try {
        const res = await fetch(
          `/api/cinestudio/projects/${encodeURIComponent(proj.id)}/parts/${partNumber}/render-hook-b`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(override || {}),
          }
        );
        const json = (await res.json().catch(() => ({}))) as {
          ok?: boolean;
          project?: CineStudioProject;
          usedCachedTail?: boolean;
          error?: string;
        };
        if (!res.ok || !json.ok || !json.project) {
          return { ok: false, error: json.error || 'No se pudo generar el MP4 con Gancho B.' };
        }
        applyProjectState(json.project);
        return { ok: true, usedCachedTail: Boolean(json.usedCachedTail) };
      } catch (err) {
        return { ok: false, error: (err as Error)?.message || 'Error generando Gancho B.' };
      } finally {
        set({ hookBRenderingPart: null });
      }
    },

    exportPartCoverPng: async (partNumber) => {
      const proj = get().activeProject;
      if (!proj || get().coverExportingPart !== null) {
        return { ok: false, error: 'Exportación de portada en curso.' };
      }
      set({ coverExportingPart: partNumber, error: null });
      try {
        const res = await fetch(
          `/api/cinestudio/projects/${encodeURIComponent(proj.id)}/parts/${partNumber}/cover-png`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({}),
          }
        );
        const json = (await res.json().catch(() => ({}))) as {
          ok?: boolean;
          project?: CineStudioProject;
          coverPngUrl?: string;
          coverPngFileName?: string;
          error?: string;
        };
        if (!res.ok || !json.ok || !json.project) {
          return { ok: false, error: json.error || 'No se pudo exportar la portada PNG.' };
        }
        applyProjectState(json.project);
        return {
          ok: true,
          coverPngUrl: json.coverPngUrl,
          coverPngFileName: json.coverPngFileName,
        };
      } catch (err) {
        return { ok: false, error: (err as Error)?.message || 'Error generando portada PNG.' };
      } finally {
        set({ coverExportingPart: null });
      }
    },

    renderViralClip: async (clipId) => {
      const proj = get().activeProject;
      if (!proj || get().renderingViralClipId !== null) {
        return { ok: false, error: 'Renderizado de clip viral en curso.' };
      }
      set({ renderingViralClipId: clipId, error: null });
      try {
        const res = await fetch(
          `/api/cinestudio/projects/${encodeURIComponent(proj.id)}/viral-clips/${encodeURIComponent(clipId)}/render`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({}),
          }
        );
        const json = (await res.json().catch(() => ({}))) as {
          ok?: boolean;
          project?: CineStudioProject;
          rendered?: unknown[];
          error?: string;
        };
        if (!res.ok || !json.ok || !json.project) {
          return { ok: false, error: json.error || 'No se pudo renderizar el clip viral.' };
        }
        applyProjectState(json.project);
        return {
          ok: true,
          renderedCount: Array.isArray(json.rendered) ? json.rendered.length : 1,
        };
      } catch (err) {
        return { ok: false, error: (err as Error)?.message || 'Error renderizando el clip viral.' };
      } finally {
        set({ renderingViralClipId: null });
      }
    },

    startRender: async (opts) => {
      const proj = get().activeProject;
      if (!proj || get().renderStarting) return;
      const requestedPart = typeof opts?.partNumber === 'number' ? opts.partNumber : null;
      set({
        renderStarting: true,
        renderRequestedPart: requestedPart,
        renderError: null,
        renderBlockedIssues: [],
        renderCanOverride: false,
        error: null,
      });
      try {
        const res = await fetch(`/api/cinestudio/projects/${encodeURIComponent(proj.id)}/render`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            ...(typeof opts?.partNumber === 'number' ? { partNumber: opts.partNumber } : {}),
            ...(opts?.renderScope ? { renderScope: opts.renderScope } : {}),
            ...(opts?.ignoreBlockingErrors ? { ignoreBlockingErrors: true } : {}),
          }),
        });
        const json = (await res.json().catch(() => ({}))) as {
          project?: CineStudioProject;
          error?: string;
          blockingIssues?: CineStudioErrorReportIssue[];
          canOverride?: boolean;
        };
        if (!res.ok || !json.project) {
          const errMsg =
            json.error ||
            `No se pudo iniciar la exportación MP4 (HTTP ${res.status}).`;
          set({
            error: errMsg,
            renderError: errMsg,
            renderBlockedIssues: Array.isArray(json.blockingIssues) ? json.blockingIssues : [],
            renderCanOverride: Boolean(json.canOverride),
          });
          return;
        }
        applyProjectState(json.project);
        subscribeStream(json.project.id);
      } catch (err) {
        const errMsg =
          (err as Error)?.message ||
          'No se pudo conectar con el servidor para iniciar la exportación MP4.';
        set({
          error: errMsg,
          renderError: errMsg,
          renderBlockedIssues: [],
          renderCanOverride: false,
        });
      } finally {
        set({ renderStarting: false });
      }
    },

    cancelRender: async () => {
      const proj = get().activeProject;
      if (!proj) return;
      stopProjectStream();
      const res = await fetch(`/api/cinestudio/projects/${encodeURIComponent(proj.id)}/cancel`, {
        method: 'POST',
      });
      const json = (await res.json().catch(() => ({}))) as { project?: CineStudioProject };
      if (json.project) applyProjectState(json.project);
    },

    deleteProject: async (projectId) => {
      if (get().activeProject?.id === projectId) {
        stopProjectStream();
      }
      const res = await fetch(`/api/cinestudio/projects/${encodeURIComponent(projectId)}`, {
        method: 'DELETE',
      });
      if (!res.ok) return false;
      set((state) => {
        const remaining = state.projects.filter((p) => p.id !== projectId);
        const nextActive =
          state.activeProject?.id === projectId ? remaining[0] || null : state.activeProject;
        return {
          projects: remaining,
          activeProject: nextActive,
          selectedSceneId: nextActive?.scenes[0]?.id || null,
        };
      });
      return true;
    },
  };
});
