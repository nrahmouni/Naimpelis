import { create } from 'zustand';
import type { CatalogMovie } from '../types';
import type {
  AnalyzeCineStudioInput,
  CineStudioAiAssistAction,
  CineStudioAiAssistResult,
  CineStudioAiCapabilityManifest,
  CineStudioProject,
} from '../../shared/cineStudioTypes';

export interface CineStudioStoreState {
  projects: CineStudioProject[];
  activeProject: CineStudioProject | null;
  selectedSceneId: string | null;
  seedMovie: CatalogMovie | null;
  analyzing: boolean;
  copilotLoading: boolean;
  copilotSummary: string | null;
  ttsLoadingSceneId: string | null;
  aiAssistAction: CineStudioAiAssistAction | null;
  aiCapabilities: CineStudioAiCapabilityManifest | null;
  lastAiResult: CineStudioAiAssistResult | null;
  hasUnrenderedChanges: boolean;
  error: string | null;
  historyPast: CineStudioProject[];
  historyFuture: CineStudioProject[];

  setSeedMovie: (movie: CatalogMovie | null) => void;
  loadProjects: () => Promise<void>;
  loadAiCapabilities: () => Promise<void>;
  selectProject: (projectId: string | null) => Promise<void>;
  selectScene: (sceneId: string | null) => void;
  analyzeMovie: (input: AnalyzeCineStudioInput) => Promise<CineStudioProject | null>;
  patchProject: (patch: Partial<CineStudioProject>, pushHistory?: boolean) => Promise<void>;
  deleteProject: (projectId: string) => Promise<void>;
  deleteScene: (sceneId: string) => Promise<void>;
  duplicateScene: (sceneId: string) => Promise<void>;
  moveScene: (sceneId: string, direction: 'up' | 'down' | number) => Promise<void>;
  splitScene: (sceneId: string, splitAtSec?: number) => Promise<void>;
  swapSceneCandidate: (sceneId: string, candidateId: string) => Promise<void>;
  regenerateSceneTts: (sceneId: string) => Promise<void>;
  runCopilotEdit: (instruction: string) => Promise<void>;
  runAiAssist: (
    action: CineStudioAiAssistAction,
    opts?: { sceneId?: string; instruction?: string }
  ) => Promise<CineStudioAiAssistResult | null>;
  startRender: () => Promise<void>;
  cancelRender: () => Promise<void>;
  undo: () => void;
  redo: () => void;
}

export const useCineStudioStore = create<CineStudioStoreState>((set, get) => ({
  projects: [],
  activeProject: null,
  selectedSceneId: null,
  seedMovie: null,
  analyzing: false,
  copilotLoading: false,
  copilotSummary: null,
  ttsLoadingSceneId: null,
  aiAssistAction: null,
  aiCapabilities: null,
  lastAiResult: null,
  hasUnrenderedChanges: false,
  error: null,
  historyPast: [],
  historyFuture: [],

  setSeedMovie: (seedMovie) => set({ seedMovie }),

  loadProjects: async () => {
    try {
      const res = await fetch('/api/cinestudio/projects');
      if (!res.ok) return;
      const data = (await res.json()) as { projects?: CineStudioProject[] };
      const projects = Array.isArray(data.projects) ? data.projects : [];
      set((state) => ({
        projects,
        activeProject:
          state.activeProject
            ? projects.find((p) => p.id === state.activeProject?.id) ?? state.activeProject
            : projects[0] ?? null,
      }));
    } catch {
      // ignore network errors
    }
  },

  loadAiCapabilities: async () => {
    try {
      const res = await fetch('/api/cinestudio/ai/capabilities');
      if (!res.ok) return;
      const data = (await res.json()) as CineStudioAiCapabilityManifest;
      set({ aiCapabilities: data });
    } catch {
      // ignore
    }
  },

  selectProject: async (projectId) => {
    if (!projectId) {
      set({ activeProject: null, selectedSceneId: null, historyPast: [], historyFuture: [] });
      return;
    }
    const local = get().projects.find((p) => p.id === projectId) ?? null;
    if (local) {
      set({
        activeProject: local,
        selectedSceneId: local.scenes[0]?.id ?? null,
        hasUnrenderedChanges: false,
        historyPast: [],
        historyFuture: [],
      });
    }
    try {
      const res = await fetch(`/api/cinestudio/projects/${encodeURIComponent(projectId)}`);
      if (!res.ok) return;
      const data = (await res.json()) as { project?: CineStudioProject };
      if (data.project) {
        set({
          activeProject: data.project,
          selectedSceneId: data.project.scenes[0]?.id ?? null,
        });
      }
    } catch {
      // ignore
    }
  },

  selectScene: (selectedSceneId) => set({ selectedSceneId }),

  analyzeMovie: async (input) => {
    set({ analyzing: true, error: null });
    try {
      const res = await fetch('/api/cinestudio/analyze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(input),
      });
      const data = (await res.json()) as { project?: CineStudioProject; error?: string };
      if (!res.ok || !data.project) {
        set({ analyzing: false, error: data.error || 'No se pudo analizar el proyecto.' });
        return null;
      }
      const proj = data.project;
      set((state) => ({
        analyzing: false,
        activeProject: proj,
        selectedSceneId: proj.scenes[0]?.id ?? null,
        projects: [proj, ...state.projects.filter((p) => p.id !== proj.id)],
        hasUnrenderedChanges: true,
        historyPast: [],
        historyFuture: [],
      }));
      return proj;
    } catch (err) {
      set({
        analyzing: false,
        error: err instanceof Error ? err.message : 'Error analizando la película.',
      });
      return null;
    }
  },

  patchProject: async (patch, pushHistory = true) => {
    const cur = get().activeProject;
    if (!cur) return;
    const updated: CineStudioProject = { ...cur, ...patch, updatedAt: Date.now() };
    set((state) => ({
      activeProject: updated,
      projects: state.projects.map((p) => (p.id === updated.id ? updated : p)),
      hasUnrenderedChanges: true,
      historyPast: pushHistory ? [...state.historyPast.slice(-19), cur] : state.historyPast,
      historyFuture: pushHistory ? [] : state.historyFuture,
    }));
    try {
      await fetch(`/api/cinestudio/projects/${encodeURIComponent(cur.id)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(patch),
      });
    } catch {
      // optimistic local update remains valid
    }
  },

  deleteProject: async (projectId) => {
    set((state) => {
      const next = state.projects.filter((p) => p.id !== projectId);
      return {
        projects: next,
        activeProject: state.activeProject?.id === projectId ? next[0] ?? null : state.activeProject,
      };
    });
    try {
      await fetch(`/api/cinestudio/projects/${encodeURIComponent(projectId)}`, { method: 'DELETE' });
    } catch {
      // ignore
    }
  },

  deleteScene: async (sceneId) => {
    const cur = get().activeProject;
    if (!cur) return;
    const scenes = cur.scenes.filter((s) => s.id !== sceneId);
    await get().patchProject({ scenes });
    if (get().selectedSceneId === sceneId) {
      set({ selectedSceneId: scenes[0]?.id ?? null });
    }
  },

  duplicateScene: async (sceneId) => {
    const cur = get().activeProject;
    if (!cur) return;
    const idx = cur.scenes.findIndex((s) => s.id === sceneId);
    if (idx === -1) return;
    const copy = {
      ...cur.scenes[idx],
      id: `${cur.scenes[idx].id}-copy-${Date.now().toString(36)}`,
    };
    const scenes = [...cur.scenes.slice(0, idx + 1), copy, ...cur.scenes.slice(idx + 1)];
    await get().patchProject({ scenes });
    set({ selectedSceneId: copy.id });
  },

  moveScene: async (sceneId, direction) => {
    const cur = get().activeProject;
    if (!cur) return;
    const idx = cur.scenes.findIndex((s) => s.id === sceneId);
    if (idx === -1) return;
    const targetIdx =
      typeof direction === 'number'
        ? Math.max(0, Math.min(cur.scenes.length - 1, direction))
        : direction === 'up'
        ? Math.max(0, idx - 1)
        : Math.min(cur.scenes.length - 1, idx + 1);
    if (targetIdx === idx) return;
    const scenes = [...cur.scenes];
    const [moved] = scenes.splice(idx, 1);
    scenes.splice(targetIdx, 0, moved);
    await get().patchProject({ scenes });
  },

  splitScene: async (sceneId, splitAtSec) => {
    const cur = get().activeProject;
    if (!cur) return;
    const idx = cur.scenes.findIndex((s) => s.id === sceneId);
    if (idx === -1) return;
    const target = cur.scenes[idx];
    const dur = Math.max(2, target.trimOutSec - target.trimInSec);
    const mid = splitAtSec ?? target.trimInSec + dur / 2;
    const first = { ...target, trimOutSec: mid };
    const second = {
      ...target,
      id: `${target.id}-split-${Date.now().toString(36)}`,
      trimInSec: mid,
    };
    const scenes = [...cur.scenes.slice(0, idx), first, second, ...cur.scenes.slice(idx + 1)];
    await get().patchProject({ scenes });
  },

  swapSceneCandidate: async (sceneId, candidateId) => {
    const cur = get().activeProject;
    if (!cur) return;
    const cand = cur.candidatePool.find((c) => c.id === candidateId);
    if (!cand) return;
    const scenes = cur.scenes.map((s) =>
      s.id === sceneId
        ? {
            ...s,
            sourceStartSec: cand.startSec,
            sourceDurationSec: cand.durationSec,
            trimInSec: 0,
            trimOutSec: cand.durationSec,
            thumbnailDataUrl: cand.thumbnailDataUrl || s.thumbnailDataUrl,
            focalPanRatio: cand.focalPanRatio,
          }
        : s
    );
    await get().patchProject({ scenes });
  },

  regenerateSceneTts: async (sceneId) => {
    const cur = get().activeProject;
    if (!cur) return;
    set({ ttsLoadingSceneId: sceneId });
    try {
      const res = await fetch(
        `/api/cinestudio/projects/${encodeURIComponent(cur.id)}/scenes/${encodeURIComponent(sceneId)}/tts`,
        { method: 'POST' }
      );
      if (res.ok) {
        const data = (await res.json()) as { project?: CineStudioProject };
        if (data.project) {
          set((state) => ({
            activeProject: data.project,
            projects: state.projects.map((p) => (p.id === data.project?.id ? data.project : p)),
          }));
        }
      }
    } finally {
      set({ ttsLoadingSceneId: null });
    }
  },

  runCopilotEdit: async (instruction) => {
    const cur = get().activeProject;
    if (!cur || !instruction.trim()) return;
    set({ copilotLoading: true, error: null });
    try {
      const res = await fetch(`/api/cinestudio/projects/${encodeURIComponent(cur.id)}/copilot`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ instruction }),
      });
      const data = (await res.json()) as {
        project?: CineStudioProject;
        summary?: string;
        error?: string;
      };
      if (res.ok && data.project) {
        set((state) => ({
          activeProject: data.project,
          projects: state.projects.map((p) => (p.id === data.project?.id ? data.project : p)),
          copilotSummary: data.summary || 'Ajuste aplicado en el timeline.',
          hasUnrenderedChanges: true,
        }));
      } else {
        set({ error: data.error || 'No se pudo aplicar la instrucción.' });
      }
    } catch {
      set({ error: 'Error conectando con el copiloto de edición.' });
    } finally {
      set({ copilotLoading: false });
    }
  },

  runAiAssist: async (action, opts) => {
    const cur = get().activeProject;
    if (!cur) return null;
    set({ aiAssistAction: action, error: null });
    try {
      const res = await fetch(`/api/cinestudio/projects/${encodeURIComponent(cur.id)}/ai-assist`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action, sceneId: opts?.sceneId, instruction: opts?.instruction }),
      });
      const data = (await res.json()) as CineStudioAiAssistResult & { error?: string };
      if (!res.ok || !data.project) {
        set({ error: data.error || 'Error ejecutando asistencia IA.' });
        return null;
      }
      set((state) => ({
        activeProject: data.project,
        projects: state.projects.map((p) => (p.id === data.project.id ? data.project : p)),
        lastAiResult: data,
        hasUnrenderedChanges: true,
      }));
      return data;
    } catch {
      set({ error: 'No se pudo completar la acción IA.' });
      return null;
    } finally {
      set({ aiAssistAction: null });
    }
  },

  startRender: async () => {
    const cur = get().activeProject;
    if (!cur) return;
    set({ error: null });
    try {
      const res = await fetch(`/api/cinestudio/projects/${encodeURIComponent(cur.id)}/render`, {
        method: 'POST',
      });
      const data = (await res.json()) as { project?: CineStudioProject; error?: string };
      if (res.ok && data.project) {
        set((state) => ({
          activeProject: data.project,
          projects: state.projects.map((p) => (p.id === data.project?.id ? data.project : p)),
          hasUnrenderedChanges: false,
        }));
      } else {
        set({ error: data.error || 'No se pudo iniciar el renderizado.' });
      }
    } catch {
      set({ error: 'Error iniciando renderizado.' });
    }
  },

  cancelRender: async () => {
    const cur = get().activeProject;
    if (!cur) return;
    try {
      await fetch(`/api/cinestudio/projects/${encodeURIComponent(cur.id)}/cancel`, {
        method: 'POST',
      });
      await get().selectProject(cur.id);
    } catch {
      // ignore
    }
  },

  undo: () =>
    set((state) => {
      if (state.historyPast.length === 0 || !state.activeProject) return state;
      const previous = state.historyPast[state.historyPast.length - 1];
      return {
        activeProject: previous,
        projects: state.projects.map((p) => (p.id === previous.id ? previous : p)),
        historyPast: state.historyPast.slice(0, -1),
        historyFuture: [state.activeProject, ...state.historyFuture.slice(0, 19)],
        hasUnrenderedChanges: true,
      };
    }),

  redo: () =>
    set((state) => {
      if (state.historyFuture.length === 0 || !state.activeProject) return state;
      const next = state.historyFuture[0];
      return {
        activeProject: next,
        projects: state.projects.map((p) => (p.id === next.id ? next : p)),
        historyPast: [...state.historyPast.slice(-19), state.activeProject],
        historyFuture: state.historyFuture.slice(1),
        hasUnrenderedChanges: true,
      };
    }),
}));
