import { create } from 'zustand';
import type { CatalogMovie } from '../types';
import type { DriveLibraryItem, RiffanDriveFolderKind } from '../services/googleDriveService';

export type MovieRecapLayoutOption = '2_parts' | '3_parts' | '4_parts' | '5_parts';
export type MovieRecapDurationOption = 2 | 3 | 5 | 8 | 10;
export type MovieRecapStageKey =
  | 'narrative_analysis'
  | 'key_moments'
  | 'subtitles'
  | 'rendering_mp4'
  | 'completed';

export interface MovieRecapPartClient {
  partIndex: number;
  partKey: string;
  title: string;
  chapterTitle?: string;
  startSec?: number;
  endSec?: number;
  durationSec?: number;
  status: 'pending' | 'rendering' | 'ready' | 'failed';
  videoUrl?: string;
  fileName?: string;
  sizeBytes?: number;
  error?: string;
}

export interface MovieRecapJobClient {
  id: string;
  title: string;
  poster?: string;
  year?: string;
  status: 'queued' | 'analyzing' | 'rendering' | 'stitching' | 'completed' | 'failed' | 'cancelled';
  stageKey?: MovieRecapStageKey;
  statusMessage?: string;
  progressPct: number;
  targetDurationMin?: MovieRecapDurationOption;
  partLayout?: MovieRecapLayoutOption;
  aspectRatio?: '16:9' | '9:16' | '1:1';
  turboMode?: boolean;
  masterVideoUrl?: string;
  masterFileName?: string;
  parts: MovieRecapPartClient[];
  error?: string;
  createdAt: number;
  updatedAt?: number;
}

export interface ServerMatchRecapClient {
  id: string;
  matchKey?: string;
  title: string;
  scoreLabel?: string;
  competition?: string;
  durationSec?: number;
  videoUrl: string;
  thumbnailUrl?: string;
  createdAt: number;
}

export interface DriveUploadItem {
  id: string;
  fileName: string;
  folderKind: RiffanDriveFolderKind;
  progressPct: number;
  status: 'uploading' | 'done' | 'error';
  error?: string;
}

export interface DriveConfirmPrompt {
  id: string;
  title: string;
  message: string;
  resolve: (confirmed: boolean) => void;
}

export function buildMp4DownloadUrl(videoUrl: string, fileName?: string): string {
  if (!videoUrl) return '';
  try {
    const u = new URL(videoUrl, typeof window !== 'undefined' ? window.location.origin : 'https://riffantv.local');
    u.searchParams.set('download', '1');
    if (fileName) u.searchParams.set('filename', fileName);
    return u.pathname.startsWith('/') && videoUrl.startsWith('/')
      ? `${u.pathname}${u.search}`
      : u.toString();
  } catch {
    return videoUrl;
  }
}

export interface DriveStoreState {
  isConnected: boolean;
  isConnecting: boolean;
  needsAuth: boolean;
  authError: string | null;
  userEmail: string | null;
  userName: string | null;
  userPhoto: string | null;
  autoSaveToDrive: boolean;
  libraryItems: DriveLibraryItem[];
  loadingLibrary: boolean;
  uploads: DriveUploadItem[];
  matchRecaps: ServerMatchRecapClient[];
  movieRecapJobs: MovieRecapJobClient[];
  movieRecapModalOpen: boolean;
  movieRecapSeed: CatalogMovie | null;
  pendingConfirm: DriveConfirmPrompt | null;

  connectDrive: () => Promise<boolean>;
  disconnectDrive: () => Promise<void>;
  setAutoSaveToDrive: (enabled: boolean) => void;
  refreshDriveLibrary: () => Promise<void>;
  refreshMatchRecaps: () => Promise<void>;
  refreshMovieRecapJobs: () => Promise<void>;
  mintPlaybackUrl: (fileId: string, fileName?: string, mimeType?: string) => Promise<string>;
  shareDriveItemAnyone: (fileId: string) => Promise<string | null>;
  deleteDriveLibraryItem: (fileId: string) => Promise<boolean>;
  uploadBlobToDrive: (params: {
    blob: Blob;
    fileName: string;
    folderKind: RiffanDriveFolderKind;
    mimeType?: string;
  }) => Promise<DriveLibraryItem | null>;
  uploadUrlToDrive: (params: {
    url: string;
    fileName: string;
    folderKind: RiffanDriveFolderKind;
  }) => Promise<DriveLibraryItem | null>;
  generateMatchRecap: (params: {
    matchKey: string;
    title: string;
    scoreLabel?: string;
  }) => Promise<ServerMatchRecapClient | null>;
  openMovieRecapModal: (seed: CatalogMovie | null) => void;
  closeMovieRecapModal: () => void;
  startMovieRecap: (params: Record<string, unknown>) => Promise<MovieRecapJobClient | null>;
  cancelMovieRecap: (jobId: string) => Promise<MovieRecapJobClient | null>;
  retryMovieRecapPart: (jobId: string, partKey: string) => Promise<MovieRecapJobClient | null>;
  deleteMovieRecap: (jobId: string) => Promise<boolean>;
  subscribeMovieRecapStream: (
    jobId: string,
    onUpdate: (job: MovieRecapJobClient) => void
  ) => () => void;
  resolvePendingConfirm: (confirmed: boolean) => void;
}

export const useDriveStore = create<DriveStoreState>((set, get) => ({
  isConnected: false,
  isConnecting: false,
  needsAuth: false,
  authError: null,
  userEmail: null,
  userName: null,
  userPhoto: null,
  autoSaveToDrive: false,
  libraryItems: [],
  loadingLibrary: false,
  uploads: [],
  matchRecaps: [],
  movieRecapJobs: [],
  movieRecapModalOpen: false,
  movieRecapSeed: null,
  pendingConfirm: null,

  connectDrive: async () => {
    set({ isConnecting: true, authError: null });
    try {
      const res = await fetch('/api/drive/status');
      if (res.ok) {
        const data = (await res.json()) as {
          connected?: boolean;
          email?: string;
          name?: string;
          photo?: string;
        };
        if (data.connected) {
          set({
            isConnected: true,
            isConnecting: false,
            needsAuth: false,
            userEmail: data.email || null,
            userName: data.name || null,
            userPhoto: data.photo || null,
          });
          return true;
        }
      }
      set({
        isConnecting: false,
        needsAuth: true,
        authError: 'Inicia sesión con Google para vincular tu biblioteca de Google Drive.',
      });
      return false;
    } catch {
      set({ isConnecting: false, authError: 'No se pudo verificar la conexión con Google Drive.' });
      return false;
    }
  },

  disconnectDrive: async () => {
    set({
      isConnected: false,
      userEmail: null,
      userName: null,
      userPhoto: null,
      libraryItems: [],
    });
  },

  setAutoSaveToDrive: (autoSaveToDrive) => set({ autoSaveToDrive }),

  refreshDriveLibrary: async () => {
    set({ loadingLibrary: true });
    try {
      const res = await fetch('/api/drive/library');
      if (res.ok) {
        const data = (await res.json()) as { items?: DriveLibraryItem[] };
        set({ libraryItems: Array.isArray(data.items) ? data.items : [] });
      }
    } catch {
      // ignore
    } finally {
      set({ loadingLibrary: false });
    }
  },

  refreshMatchRecaps: async () => {
    try {
      const res = await fetch('/api/recaps/matches');
      if (res.ok) {
        const data = (await res.json()) as { recaps?: ServerMatchRecapClient[] };
        set({ matchRecaps: Array.isArray(data.recaps) ? data.recaps : [] });
      }
    } catch {
      // ignore
    }
  },

  refreshMovieRecapJobs: async () => {
    try {
      const res = await fetch('/api/recaps/movies');
      if (res.ok) {
        const data = (await res.json()) as { jobs?: MovieRecapJobClient[] };
        set({ movieRecapJobs: Array.isArray(data.jobs) ? data.jobs : [] });
      }
    } catch {
      // ignore
    }
  },

  mintPlaybackUrl: async (fileId, fileName, mimeType) => {
    const params = new URLSearchParams();
    if (fileName) params.set('name', fileName);
    if (mimeType) params.set('mimeType', mimeType);
    return `/api/drive/stream/${encodeURIComponent(fileId)}?${params.toString()}`;
  },

  shareDriveItemAnyone: async (fileId) => {
    try {
      const res = await fetch(`/api/drive/files/${encodeURIComponent(fileId)}/share`, {
        method: 'POST',
      });
      if (!res.ok) return null;
      const data = (await res.json()) as { webViewLink?: string; url?: string };
      return data.webViewLink || data.url || null;
    } catch {
      return null;
    }
  },

  deleteDriveLibraryItem: async (fileId) => {
    try {
      const res = await fetch(`/api/drive/files/${encodeURIComponent(fileId)}`, {
        method: 'DELETE',
      });
      if (res.ok) {
        set((state) => ({
          libraryItems: state.libraryItems.filter((item) => item.id !== fileId),
        }));
        return true;
      }
      return false;
    } catch {
      return false;
    }
  },

  uploadBlobToDrive: async ({ blob, fileName, folderKind }) => {
    const uploadId = `up-${Date.now()}`;
    set((state) => ({
      uploads: [
        { id: uploadId, fileName, folderKind, progressPct: 25, status: 'uploading' },
        ...state.uploads,
      ],
    }));
    try {
      const form = new FormData();
      form.append('file', blob, fileName);
      form.append('folderKind', folderKind);
      const res = await fetch('/api/drive/upload', { method: 'POST', body: form });
      if (!res.ok) throw new Error('Upload failed');
      const data = (await res.json()) as { item?: DriveLibraryItem };
      set((state) => ({
        uploads: state.uploads.map((u) =>
          u.id === uploadId ? { ...u, progressPct: 100, status: 'done' } : u
        ),
        libraryItems: data.item ? [data.item, ...state.libraryItems] : state.libraryItems,
      }));
      return data.item ?? null;
    } catch {
      set((state) => ({
        uploads: state.uploads.map((u) =>
          u.id === uploadId ? { ...u, status: 'error', error: 'Error subiendo a Drive' } : u
        ),
      }));
      return null;
    }
  },

  uploadUrlToDrive: async ({ url, fileName, folderKind }) => {
    try {
      const res = await fetch('/api/drive/upload-url', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url, fileName, folderKind }),
      });
      if (!res.ok) return null;
      const data = (await res.json()) as { item?: DriveLibraryItem };
      if (data.item) {
        set((state) => ({ libraryItems: [data.item as DriveLibraryItem, ...state.libraryItems] }));
      }
      return data.item ?? null;
    } catch {
      return null;
    }
  },

  generateMatchRecap: async (params) => {
    try {
      const res = await fetch('/api/recaps/matches/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(params),
      });
      if (!res.ok) return null;
      const data = (await res.json()) as { recap?: ServerMatchRecapClient };
      if (data.recap) {
        set((state) => ({
          matchRecaps: [data.recap as ServerMatchRecapClient, ...state.matchRecaps],
        }));
      }
      return data.recap ?? null;
    } catch {
      return null;
    }
  },

  openMovieRecapModal: (movieRecapSeed) => set({ movieRecapModalOpen: true, movieRecapSeed }),
  closeMovieRecapModal: () => set({ movieRecapModalOpen: false }),

  startMovieRecap: async (params) => {
    try {
      const res = await fetch('/api/recaps/movies/start', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(params),
      });
      if (!res.ok) return null;
      const data = (await res.json()) as { job?: MovieRecapJobClient };
      if (data.job) {
        set((state) => ({
          movieRecapJobs: [data.job as MovieRecapJobClient, ...state.movieRecapJobs],
        }));
      }
      return data.job ?? null;
    } catch {
      return null;
    }
  },

  cancelMovieRecap: async (jobId) => {
    try {
      const res = await fetch(`/api/recaps/movies/${encodeURIComponent(jobId)}/cancel`, {
        method: 'POST',
      });
      if (!res.ok) return null;
      const data = (await res.json()) as { job?: MovieRecapJobClient };
      if (data.job) {
        set((state) => ({
          movieRecapJobs: state.movieRecapJobs.map((j) => (j.id === jobId ? data.job! : j)),
        }));
      }
      return data.job ?? null;
    } catch {
      return null;
    }
  },

  retryMovieRecapPart: async (jobId, partKey) => {
    try {
      const res = await fetch(
        `/api/recaps/movies/${encodeURIComponent(jobId)}/parts/${encodeURIComponent(partKey)}/retry`,
        { method: 'POST' }
      );
      if (!res.ok) return null;
      const data = (await res.json()) as { job?: MovieRecapJobClient };
      if (data.job) {
        set((state) => ({
          movieRecapJobs: state.movieRecapJobs.map((j) => (j.id === jobId ? data.job! : j)),
        }));
      }
      return data.job ?? null;
    } catch {
      return null;
    }
  },

  deleteMovieRecap: async (jobId) => {
    try {
      await fetch(`/api/recaps/movies/${encodeURIComponent(jobId)}`, { method: 'DELETE' });
      set((state) => ({
        movieRecapJobs: state.movieRecapJobs.filter((j) => j.id !== jobId),
      }));
      return true;
    } catch {
      return false;
    }
  },

  subscribeMovieRecapStream: (jobId, onUpdate) => {
    if (typeof window === 'undefined' || !jobId) return () => {};
    let closed = false;
    const poll = window.setInterval(async () => {
      if (closed) return;
      try {
        const res = await fetch(`/api/recaps/movies/${encodeURIComponent(jobId)}`);
        if (!res.ok) return;
        const data = (await res.json()) as { job?: MovieRecapJobClient };
        if (data.job && !closed) {
          onUpdate(data.job);
          set((state) => ({
            movieRecapJobs: state.movieRecapJobs.map((j) => (j.id === jobId ? data.job! : j)),
          }));
          if (
            data.job.status === 'completed' ||
            data.job.status === 'failed' ||
            data.job.status === 'cancelled'
          ) {
            window.clearInterval(poll);
          }
        }
      } catch {
        // ignore transient poll failures
      }
    }, 3000);

    return () => {
      closed = true;
      window.clearInterval(poll);
    };
  },

  resolvePendingConfirm: (confirmed) => {
    const cur = get().pendingConfirm;
    if (cur) {
      cur.resolve(confirmed);
      set({ pendingConfirm: null });
    }
  },
}));
