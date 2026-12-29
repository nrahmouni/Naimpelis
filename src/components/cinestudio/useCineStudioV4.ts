import { useCallback, useEffect, useRef, useState } from 'react';
import { auth, buildAuthHeaders } from '../../firebase';
import type { Input, LlmProvider, MusicMood } from '../../../server/services/cineStudioV4/types';

export interface Metrics {
  views: number;
  likes: number;
  shares: number;
  completionPct: number;
}

export interface ItemQuality {
  lufs?: number;
  truePeakDb?: number;
  avDriftMs?: number;
  width?: number;
  height?: number;
}

export interface StudioItem {
  id: string;
  title: string;
  copy: string;
  score?: number;
  hook?: string;
  previousVersion?: boolean;
  videoUrl?: string;
  coverUrl?: string;
  durationMs?: number;
  error?: string;
  metrics?: Metrics;
  quality?: ItemQuality;
  framing?: 'cinema' | 'smart';
  musicMood?: MusicMood;
}

export interface Project {
  id: string;
  title: string;
  status: 'idle' | 'queued' | 'running' | 'completed' | 'incomplete' | 'failed' | 'cancelled';
  progress: number;
  message: string;
  items: StudioItem[];
  provider?: string;
  llmProvider?: LlmProvider;
  zipUrl?: string;
  scriptUrl?: string;
  matchesUrl?: string;
}

const base = '/api/cinestudio/v4';

async function request<T>(path: string, signal: AbortSignal, body?: unknown): Promise<T> {
  const res = await fetch(base + path, {
    method: body === undefined ? 'GET' : 'POST',
    headers: buildAuthHeaders(body === undefined ? {} : { 'Content-Type': 'application/json' }),
    body: JSON.stringify(body),
    cache: 'no-store',
    signal: AbortSignal.any([signal, AbortSignal.timeout(20000)]),
  });
  const result = await res.json().catch(() => null);
  if (!res.ok || !result) throw new Error(result?.error || 'CineStudio V4 · HTTP ' + res.status);
  return result;
}

export type StudioErrorKind = 'source_not_verified' | 'other';

function classifyStudioError(raw: unknown): StudioErrorKind {
  const message = String(raw ?? '');
  if (/sin fuente verificada|fuente no verificada|source not verified|no source verified/i.test(message)) {
    return 'source_not_verified';
  }
  return 'other';
}

export function useCineStudioV4() {
  const [user, setUser] = useState(auth.currentUser?.uid);
  const [enabled, setEnabled] = useState(false);
  const [project, setProject] = useState<Project>();
  const [history, setHistory] = useState<Project[]>([]);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const [errorKind, setErrorKind] = useState<StudioErrorKind | null>(null);
  const [offline, setOffline] = useState(false);
  const operation = useRef<AbortController | null>(null);
  const running = project?.status === 'queued' || project?.status === 'running';

  useEffect(() => auth.onAuthStateChanged((next) => setUser(next?.uid)), []);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    setEnabled(false);
    setHistory([]);
    setProject(undefined);
    setPending(false);
    setError('');
    setOffline(false);
    void request<{ enabled: boolean }>('/config', signal)
      .then(async (config) => {
        if (!config.enabled || signal.aborted) return;
        const { projects } = await request<{ projects: Project[] }>('/projects', signal);
        if (signal.aborted) return;
        setHistory(projects);
        setProject(projects.find((p) => p.status === 'running' || p.status === 'queued') || projects[0]);
        setEnabled(true);
      })
      .catch(() => {
        /* Keep the V3 workflow when the server does not offer V4. */
      });
    return () => {
      controller.abort();
      operation.current?.abort();
      operation.current = null;
    };
  }, [user]);

  useEffect(() => {
    if (!running || pending || !project) return;
    const controller = new AbortController();
    const { signal } = controller;
    let timer: number;
    async function poll(id: string) {
      try {
        const data = await request<Project>('/projects/' + id + '/status', signal);
        if (signal.aborted || operation.current) return;
        setOffline(false);
        setProject(data);
        if (data.status !== 'running' && data.status !== 'queued') return;
        timer = window.setTimeout(() => void poll(id), document.hidden ? 10000 : 2800);
      } catch {
        if (signal.aborted) return;
        setOffline(true);
        timer = window.setTimeout(() => void poll(id), 7500);
      }
    }
    const id = project.id;
    timer = window.setTimeout(() => void poll(id), 1200);
    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [project?.id, running, pending]);

  const perform = useCallback(async (action: (signal: AbortSignal) => Promise<Project>) => {
    if (operation.current) return;
    const ctrl = new AbortController();
    operation.current = ctrl;
    setPending(true);
    setOffline(false);
    setError('');
    setErrorKind(null);
    try {
      const updated = await action(ctrl.signal);
      if (!ctrl.signal.aborted) setProject(updated);
    } catch (reason) {
      if (!ctrl.signal.aborted) {
        const message = reason instanceof Error ? reason.message : String(reason);
        setError(message);
        setErrorKind(classifyStudioError(message));
      }
    } finally {
      if (operation.current === ctrl) {
        operation.current = null;
        setPending(false);
      }
    }
  }, []);

  useEffect(() => {
    if (project) setHistory((old) => [project, ...old.filter((item) => item.id !== project.id)]);
  }, [project]);

  const select = (id: string) => perform((signal) => request<Project>('/projects/' + id + '/status', signal));
  const run = (input: Input) =>
    perform(async (signal) => {
      const id = crypto.randomUUID();
      const created = await request<Project>('/projects', signal, { ...input, id });
      if (!signal.aborted) setProject(created);
      return request<Project>('/projects/' + created.id + '/generate', signal, {});
    });
  const update = (path: string, body: unknown = {}) =>
    perform((signal) => request<Project>('/projects/' + project!.id + '/' + path, signal, body));

  return { enabled, project, history, select, pending, running, error, errorKind, offline, run, update };
}

export type StudioController = ReturnType<typeof useCineStudioV4>;
